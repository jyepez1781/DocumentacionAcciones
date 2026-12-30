import { createHash, randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import type {
  ActivityAttachment,
  ActivityItem,
  ElectronicSignature,
  ImprovementAction,
  User,
} from '../src/types';
import type { AccessPolicy } from '../src/services/accessPolicy';
import {
  applyChangedSection, formatData, formatOf, isFormatDataValid, missingForReview, statusAfterReview,
} from '../src/services/actionFormats';
import { StoreError } from './errors';

/**
 * Decide qué parte de un cambio enviado por el navegador se acepta. Se parte de la acción
 * guardada y se le aplican solo los cambios que el usuario puede hacer; los autores, las fechas,
 * las versiones y las firmas los pone siempre el servidor.
 */
export interface RuleContext {
  policy: AccessPolicy;
  user: User;
  users: User[];
}

const deny = (message: string): never => {
  throw new StoreError(403, message);
};
const invalid = (message: string): never => {
  throw new StoreError(400, message);
};

const words = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

const plain = <T>(value: T): T => (value === undefined ? value : JSON.parse(JSON.stringify(value)));
const same = (a: unknown, b: unknown) => isDeepStrictEqual(plain(a), plain(b));
const TIME_ZONE = 'America/Guayaquil';
const historyDate = () => new Date().toISOString().slice(0, 16).replace('T', ' ');
const byId = <T extends { id: string }>(list: T[]) => new Map(list.map((item) => [item.id, item]));

/** Rechaza solicitudes mal formadas antes de aplicar las reglas. */
export function checkShape(a: ImprovementAction): void {
  const lists = [
    a.historyLogs, a.changeRequests, a.section3?.items, a.section4?.returnHistory, a.section5?.activities,
    a.sharedWith ?? [], a.signatureRequests ?? [], a.section1?.attachments ?? [], a.section2?.attachments ?? [],
  ];
  const isObjectList = (list: unknown) =>
    Array.isArray(list) && list.every((item) => item !== null && typeof item === 'object');
  const activitiesOk = () => a.section5.activities.every((t) =>
    typeof t.id === 'string' && Number.isFinite(t.progressPercentage) && t.progressPercentage >= 0
    && t.progressPercentage <= 100 && isObjectList(t.comments ?? []) && isObjectList(t.attachments ?? []));
  if (!a.section1 || !a.section2 || typeof a.folio !== 'string' || !a.folio || !lists.every(isObjectList) || !activitiesOk()
    || !isFormatDataValid(a.customData)) {
    invalid('La acción está incompleta o tiene datos no válidos.');
  }
}

/** Contenido de las secciones 1.0 a 3.0, el que protege la autorización. */
const contentOf = (a: ImprovementAction) => ({
  title: a.title,
  process: a.process,
  site: a.site,
  tags: a.tags ?? [],
  customData: a.customData ?? {},
  section1: {
    date: a.section1.date,
    description: a.section1.description,
    relatedProcesses: a.section1.relatedProcesses ?? [],
    area: a.section1.area,
    site: a.section1.site,
    keywords: a.section1.keywords ?? [],
    attachments: a.section1.attachments ?? [],
  },
  section2: {
    description: a.section2.description,
    expectedObjective: a.section2.expectedObjective,
    scope: a.section2.scope,
    expectedResult: a.section2.expectedResult,
    attachments: a.section2.attachments ?? [],
  },
  section3: { benefitsSummaryText: a.section3.benefitsSummaryText, items: a.section3.items },
});

const signaturesOf = (a: ImprovementAction) => [
  a.section1.signature, a.auditeeSignature, ...(a.followUps ?? []), a.section4.signature, a.section5.implementationSignature, a.section6?.verifierSignature,
];

function mergeAttachments(current: ActivityAttachment[], incoming: ActivityAttachment[], user: User): ActivityAttachment[] {
  const known = byId(current);
  return incoming.map((file) =>
    known.get(file.id) ?? { id: file.id, name: file.name, size: file.size, uploadedAt: new Date().toISOString(), uploadedBy: user.name });
}

function applyContent(ctx: RuleContext, next: ImprovementAction, incoming: ImprovementAction): void {
  const { user } = ctx;
  const content = plain(contentOf(incoming));
  const auditeeId = content.customData.auditadoUserId;
  if (auditeeId && formatOf(next) === 'correctiva') {
    const auditee = ctx.users.find((u) => u.id === auditeeId);
    if (!auditee || !ctx.policy.canBeAskedToSign(auditee, 'auditado')) {
      invalid('La persona elegida como Auditado / Responsable del área no existe o está inactiva.');
    }
    content.customData.auditado = auditee!.name;
  }
  if (typeof content.process !== 'string' || !content.process.trim()) invalid('Indique el proceso relacionado con la acción.');
  next.title = content.title;
  next.process = content.process;
  next.site = content.site;
  next.tags = content.tags;
  next.customData = content.customData;
  next.section1 = {
    ...next.section1,
    ...content.section1,
    attachments: mergeAttachments(next.section1.attachments, content.section1.attachments, user),
  };
  next.section2 = {
    ...next.section2,
    ...content.section2,
    attachments: mergeAttachments(next.section2.attachments, content.section2.attachments, user),
  };
  next.section3 = content.section3;
}

/** Agrega las solicitudes de firma nuevas; las ya registradas no se modifican. */
function addSignatureRequests(
  ctx: RuleContext, next: ImprovementAction, incoming: ImprovementAction, automaticStage?: ElectronicSignature['stage']
): void {
  const existing = next.signatureRequests ?? [];
  const known = byId(existing);
  const added = (incoming.signatureRequests ?? []).filter((r) => !known.has(r.id));
  if (added.length === 0) return;
  if (added.some((r) => r.stage !== automaticStage) && !ctx.policy.canShareAction(next, ctx.user)) {
    deny('No tiene permiso para solicitar firmas en esta acción.');
  }
  const requests = added.map((request) => {
    const target = ctx.users.find((u) => u.id === request.userId);
    if (!target || !ctx.policy.canBeAskedToSign(target, request.stage)) {
      return invalid(`${target?.name ?? 'El usuario'} no tiene un rol que le permita firmar esa etapa.`);
    }
    return {
      id: request.id,
      stage: request.stage,
      userId: target.id,
      userName: target.name,
      userJobTitle: target.jobTitle,
      userDepartment: ctx.policy.getUserAreaInfo(target).name,
      requestedByUserId: ctx.user.id,
      requestedByUserName: ctx.user.name,
      requestedAt: new Date().toISOString(),
      status: 'pendiente' as const,
      note: request.note,
    };
  });
  next.signatureRequests = [...existing, ...requests];
  const authorizer = requests.find((r) => r.stage === 'autorizacion');
  if (authorizer && !next.section4.signature) {
    next.section4.authorizerName = authorizer.userName;
    next.section4.authorizerJobTitle = authorizer.userJobTitle;
  }
}

function applyObservers(ctx: RuleContext, next: ImprovementAction, incoming: ImprovementAction): void {
  const existing = next.sharedWith ?? [];
  const wanted = new Set((incoming.sharedWith ?? []).map((o) => o.userId));
  const kept = existing.filter((o) => wanted.has(o.userId));
  const added = (incoming.sharedWith ?? []).filter((o) => !existing.some((e) => e.userId === o.userId));
  if (added.length === 0 && kept.length === existing.length) return;
  if (!ctx.policy.canShareAction(next, ctx.user)) deny('No tiene permiso para compartir esta acción.');
  next.sharedWith = [...kept, ...added.map((observer) => {
    const target = ctx.users.find((u) => u.id === observer.userId && u.isActive);
    if (!target) return invalid('El usuario con quien desea compartir no existe o está inactivo.');
    return {
      userId: target.id,
      userName: target.name,
      userEmail: target.email,
      userDepartment: ctx.policy.getUserAreaInfo(target).name,
      role: 'observador' as const,
      sharedByUserId: ctx.user.id,
      sharedByUserName: ctx.user.name,
      sharedAt: new Date().toISOString(),
      note: observer.note,
    };
  })];
}

/** Solicitudes de cambio: crear, aprobar (aplica el valor y sube la versión) o rechazar. */
function applyChangeRequests(ctx: RuleContext, next: ImprovementAction, incoming: ImprovementAction): void {
  const { policy, user } = ctx;
  const known = byId(next.changeRequests);
  for (const request of incoming.changeRequests) {
    const existing = known.get(request.id);
    if (!existing) {
      if (!policy.canRequestChanges(next, user)) deny('No tiene permiso para solicitar cambios en esta acción.');
      next.changeRequests.push({
        id: request.id,
        actionId: next.id,
        affectedSection: request.affectedSection,
        previousValue: request.previousValue,
        proposedValue: request.proposedValue,
        justification: request.justification,
        evidenceName: request.evidenceName,
        requesterId: user.id,
        requesterName: user.name,
        requestedAt: new Date().toISOString(),
        status: 'pendiente',
      });
    } else if (existing.status === 'pendiente' && request.status !== 'pendiente') {
      if (!policy.canApproveChanges(next, user)) deny('No tiene permiso para resolver solicitudes de cambio.');
      if (!policy.canResolveChangeRequest(existing, user)) deny('Quien solicita un cambio no puede aprobarlo ni rechazarlo.');
      existing.status = request.status === 'aprobada' ? 'aprobada' : 'rechazada';
      existing.approverId = user.id;
      existing.approverName = user.name;
      existing.resolvedAt = new Date().toISOString();
      existing.resolutionNotes = request.resolutionNotes;
      if (existing.status !== 'aprobada') continue;
      next.recordVersion = ((parseFloat(next.recordVersion) || 1) + 1).toFixed(1);
      applyChangedSection(next, existing.affectedSection, existing.proposedValue);
    }
  }
}

function applyActivities(ctx: RuleContext, next: ImprovementAction, incoming: ImprovementAction): void {
  const edited = ({ updatedAt: _at, updatedBy: _by, ...rest }: ActivityItem) => ({
    ...rest, comments: rest.comments ?? [], attachments: rest.attachments ?? [],
  });
  const current = next.section5.activities;
  if (same(current.map(edited), incoming.section5.activities.map(edited))) return;
  if (!ctx.policy.canManageActivities(next, ctx.user)) {
    deny('No tiene permiso para modificar las actividades, o la implementación ya está firmada.');
  }
  const known = byId(current);
  const now = new Date().toISOString();
  const activities = incoming.section5.activities.map((activity, index): ActivityItem => {
    const before = known.get(activity.id);
    if (before && same(edited(before), edited(activity))) return before;
    const comments = before?.comments ?? [];
    const knownComments = byId(comments);
    return {
      ...activity,
      consecutiveNumber: index + 1,
      attachments: mergeAttachments(before?.attachments ?? [], activity.attachments ?? [], ctx.user),
      comments: [
        ...comments,
        ...(activity.comments ?? []).filter((c) => !knownComments.has(c.id))
          .map((c) => ({ id: c.id, text: c.text, author: ctx.user.name, createdAt: now })),
      ],
      updatedBy: ctx.user.name,
      updatedAt: now,
    };
  });
  const total = activities.reduce((sum, a) => sum + a.progressPercentage, 0);
  next.section5 = {
    ...next.section5,
    activities,
    generalProgress: activities.length > 0 ? Math.round(total / activities.length) : 0,
  };
}

/** La correctiva enviada a revisión queda en espera de la firma del auditado, si es usuario del sistema. */
function requestAuditeeSignature(ctx: RuleContext, next: ImprovementAction): void {
  const auditee = ctx.users.find((u) => u.id === formatData(next).auditadoUserId);
  if (formatOf(next) !== 'correctiva' || next.auditeeSignature) return;
  // Si en la corrección se cambió de auditado, la solicitud al anterior ya no aplica.
  next.signatureRequests = (next.signatureRequests ?? []).filter((r) =>
    r.stage !== 'auditado' || r.status !== 'pendiente' || r.userId === auditee?.id);
  const requests = next.signatureRequests;
  if (!auditee) return;
  if (requests.some((r) => r.stage === 'auditado' && r.userId === auditee.id && r.status === 'pendiente')) return;
  next.signatureRequests = [...requests, {
    id: `sigreq-aud-${randomUUID()}`,
    stage: 'auditado',
    userId: auditee.id,
    userName: auditee.name,
    userJobTitle: auditee.jobTitle,
    userDepartment: ctx.policy.getUserAreaInfo(auditee).name,
    requestedByUserId: ctx.user.id,
    requestedByUserName: ctx.user.name,
    requestedAt: new Date().toISOString(),
    status: 'pendiente',
    note: 'Firma del Auditado / Responsable del área.',
  }];
}

/** La fila de la bitácora ya trae acción, responsable y fechas: con ellas empieza el seguimiento del avance. */
function addPreventiveActivity(next: ImprovementAction, user: User): void {
  const data = formatData(next);
  if (formatOf(next) !== 'preventiva' || next.section5.activities.length > 0 || !data.responsable) return;
  next.section5.activities = [{
    id: `act-${randomUUID()}`,
    consecutiveNumber: 1,
    activity: next.section2.description,
    description: '',
    responsible: data.responsable,
    plannedStartDate: data.fechaInicio ?? '',
    plannedEndDate: data.fechaCompromiso ?? '',
    progressPercentage: 0,
    status: 'pendiente',
    priority: 'Media',
    attachments: [],
    comments: [],
    updatedBy: user.name,
    updatedAt: new Date().toISOString(),
  }];
}

/** Cambios de estado que no son una firma. Los demás solo ocurren al firmar. */
function applyStatus(ctx: RuleContext, next: ImprovementAction, incoming: ImprovementAction): void {
  const { policy, user } = ctx;
  const from = next.status;
  const to = incoming.status;
  if (from === to) return;

  if (to === 'enviado_revision') {
    if (!policy.canSendToReview(next, user)) deny('No tiene permiso para enviar esta acción a revisión.');
    if (!next.section1.signature) deny('La propuesta debe estar firmada antes de enviarla a revisión.');
    const missing = missingForReview(next);
    if (missing.length > 0) invalid(`Falta completar: ${missing.join(', ')}.`);
    requestAuditeeSignature(ctx, next);
  } else if (from === 'enviado_revision' && (to === statusAfterReview(next) || to === 'en_correccion')) {
    const check = policy.canSignStage(next, 'revision', user);
    if (!check.allowed) deny(check.reason!);
    if (to !== 'en_correccion') {
      if (!next.section1.signature) deny('El proponente debe firmar la propuesta antes de aprobar la revisión.');
      const now = new Date();
      next.signatureRequests = (next.signatureRequests ?? []).map((r) =>
        r.stage === 'revision' && r.status === 'pendiente' ? { ...r, status: 'firmado', signedAt: now.toISOString() } : r);
      next.section2.reviewComments = `Revisado y conforme por ${user.name} el ${now.toLocaleDateString('es-EC', { timeZone: TIME_ZONE })}`;
      if (to === 'en_implementacion') addPreventiveActivity(next, user);
    } else {
      const added = incoming.section4.returnHistory.slice(next.section4.returnHistory.length);
      const reason = String(added.at(-1)?.reason ?? '').trim();
      if (!reason) invalid('El motivo de devolución para corrección es obligatorio.');
      next.section4.returnHistory.push({ date: historyDate(), returnedBy: user.name, reason });
    }
  } else if (to === 'en_evaluacion') {
    if (!policy.canRegisterEvaluation(next, user)) {
      deny('No puede registrar la evaluación: revise su rol y que las actividades estén al 100%.');
    }
    if (!incoming.section6) return invalid('Falta la evaluación de efectividad.');
    if (!Object.hasOwn(EFFECTIVENESS_STATUS, incoming.section6.result)) return invalid('El resultado de la evaluación no es válido.');
    const isCorrective = formatOf(next) === 'correctiva';
    if (isCorrective && (!['Efectiva', 'No efectiva'].includes(incoming.section6.result)
      || typeof incoming.section6.nonConformityClosed !== 'boolean')) {
      invalid('Indique Sí o No en "Efectiva" y en "No conformidad cerrada".');
    }
    next.section6 = {
      ...incoming.section6,
      nonConformityClosed: isCorrective ? incoming.section6.nonConformityClosed : undefined,
      verifierName: user.name,
      verifierSignature: undefined,
    };
  } else {
    deny('Ese cambio de estado no está permitido.');
  }
  next.status = to;
}

function appendHistory(next: ImprovementAction, incoming: ImprovementAction, knownCount: number, user: User): void {
  for (const entry of incoming.historyLogs.slice(knownCount)) {
    // Solo el servidor registra firmas en el historial.
    if (words(String(entry.action ?? '')).startsWith('firma')) invalid('El historial contiene un registro no válido.');
    next.historyLogs.push({
      date: historyDate(), userName: user.name, action: String(entry.action ?? ''), details: String(entry.details ?? ''),
    });
  }
}

/** Resume qué partes cambiaron, para la pista de auditoría. */
export function describeChanges(before: ImprovementAction, after: ImprovementAction): string {
  const a = contentOf(before);
  const b = contentOf(after);
  const parts: Array<[string, unknown, unknown]> = [
    ['datos generales', [a.title, a.process, a.site, a.tags, a.customData], [b.title, b.process, b.site, b.tags, b.customData]],
    ['sección 1.0', a.section1, b.section1],
    ['sección 2.0', a.section2, b.section2],
    ['sección 3.0', a.section3, b.section3],
    ['actividades', before.section5.activities, after.section5.activities],
    ['evaluación', before.section6, after.section6],
    ['observadores', before.sharedWith, after.sharedWith],
    ['solicitudes de firma', before.signatureRequests, after.signatureRequests],
    ['solicitudes de cambio', before.changeRequests, after.changeRequests],
    ['firma de la propuesta retirada', Boolean(before.section1.signature), Boolean(after.section1.signature)],
    ['firma del auditado retirada', Boolean(before.auditeeSignature), Boolean(after.auditeeSignature)],
  ];
  const changed = parts.filter(([, x, y]) => !same(x, y)).map(([name]) => name);
  if (before.status !== after.status) changed.unshift(`estado ${before.status} a ${after.status}`);
  return changed.join(', ');
}

/** Devuelve la acción que se debe guardar, o null si no hay ningún cambio. */
export function applyUpdate(ctx: RuleContext, current: ImprovementAction, incoming: ImprovementAction): ImprovementAction | null {
  const { policy, user } = ctx;
  if (!policy.getActionRelationForUser(current, user).canView) deny('No tiene acceso a esta acción.');
  if (policy.isReadOnlyObserver(current, user)) deny('Su acceso en esta acción es de solo lectura (Observador).');
  if (!same(signaturesOf(current), signaturesOf(incoming))) deny('Las firmas solo se registran con el PIN del firmante.');
  const decisionOf = ({ section4: s }: ImprovementAction) =>
    [s.decision, s.whyJustification, s.observations ?? null, s.rejectionReason ?? null];
  if (!same(decisionOf(current), decisionOf(incoming))) deny('La decisión de autorización solo se registra al firmarla.');

  const next = structuredClone(current);
  applyChangeRequests(ctx, next, incoming);
  // Al aprobar una solicitud de cambio, el contenido puede llegar con o sin el valor ya aplicado.
  const sent = contentOf(incoming);
  if (!same(contentOf(current), sent) && !same(contentOf(next), sent)) {
    const check = policy.canEditSection1To4(current, user);
    if (!check.allowed) deny(check.reason!);
    applyContent(ctx, next, incoming);
    // Las firmas certificaban el texto anterior: hay que volver a firmar.
    next.section1.signature = undefined;
    next.auditeeSignature = undefined;
  }
  applyActivities(ctx, next, incoming);
  applyObservers(ctx, next, incoming);
  const automaticStage = incoming.status === current.status ? undefined
    : incoming.status === 'enviado_revision' ? 'revision'
    : incoming.status === 'pendiente_autorizacion' ? 'autorizacion' : undefined;
  applyStatus(ctx, next, incoming);
  if (next.status !== 'en_evaluacion' || current.status === 'en_evaluacion') {
    if (!same(current.section6, incoming.section6)) deny('La evaluación de efectividad no se puede modificar en este estado.');
  }
  addSignatureRequests(ctx, next, incoming, automaticStage);

  if (same(next, current)) return null;
  appendHistory(next, incoming, current.historyLogs.length, user);
  return next;
}

/** Acción nueva. `parent` es la acción de origen si es complementaria. */
export function prepareNew(ctx: RuleContext, incoming: ImprovementAction, parent?: ImprovementAction): ImprovementAction {
  const { policy, user } = ctx;
  if (parent) {
    if (!policy.canCreateComplementary(parent, user)) deny('No tiene permiso para crear una acción complementaria.');
  } else if (!policy.canCreateAction(user)) {
    deny('No tiene permiso para crear acciones.');
  }
  if (incoming.status !== 'borrador') invalid('Guarde la acción y fírmela antes de enviarla a revisión.');

  const next: ImprovementAction = {
    ...incoming,
    status: 'borrador',
    createdAt: new Date().toISOString(),
    createdByUserId: user.id,
    recordVersion: '1.0',
    parentActionFolio: parent?.folio,
    complementaryActions: undefined,
    section1: { ...incoming.section1, proponentName: user.name, proponentJobTitle: user.jobTitle, signature: undefined, attachments: [] },
    section2: { ...incoming.section2, reviewComments: undefined, attachments: [] },
    section4: {
      decision: null,
      whyJustification: '',
      authorizerName: incoming.section4.authorizerName,
      authorizerJobTitle: incoming.section4.authorizerJobTitle,
      returnHistory: [],
    },
    section5: { activities: [], generalProgress: 0 },
    section6: undefined,
    auditeeSignature: undefined,
    followUps: undefined,
    sharedWith: [],
    signatureRequests: [],
    changeRequests: [],
    historyLogs: [],
  };
  applyContent(ctx, next, incoming);
  addSignatureRequests(ctx, next, incoming);
  appendHistory(next, incoming, 0, user);
  return next;
}

export interface SignatureInput {
  stage: ElectronicSignature['stage'];
  comment?: string;
  /** Solo para la autorización. */
  decision?: 'SI' | 'NO';
  justification?: string;
  /** Solo para los seguimientos de la correctiva. */
  followUp?: { description?: string; evidence?: string; complies?: boolean };
}

const EFFECTIVENESS_STATUS = {
  'Efectiva': 'efectiva',
  'Parcialmente efectiva': 'parcialmente_efectiva',
  'No efectiva': 'no_efectiva',
} as const;

/** Registra la firma y el cambio de estado que produce. El PIN ya debe estar verificado. */
export function applySignature(
  ctx: RuleContext, current: ImprovementAction, input: SignatureInput, ip: string
): ImprovementAction {
  const { policy, user } = ctx;
  const { stage } = input;
  const check = policy.canSignStage(current, stage, user);
  if (!check.allowed) deny(check.reason!);

  const next = structuredClone(current);
  const now = new Date();
  const signedAt = now.toISOString();
  const today = signedAt.slice(0, 10);

  let decision: ElectronicSignature['decision'];
  if (stage === 'propuesta') decision = 'Propuesta';
  else if (stage === 'implementacion_cierre') decision = 'Implementación Concluida';
  else if (stage === 'evaluacion_efectividad') decision = 'Efectividad Verificada';
  else if (stage === 'auditado') decision = 'Enterado';
  else if (stage === 'seguimiento_1' || stage === 'seguimiento_2') {
    const description = String(input.followUp?.description ?? '').trim();
    const complies = input.followUp?.complies;
    if (!description) return invalid('Describa la evaluación y seguimiento.');
    if (typeof complies !== 'boolean') return invalid('Indique si cumple, Sí o No.');
    decision = complies ? 'Seguimiento: Cumple' : 'Seguimiento: No cumple';
    next.followUps = [...(next.followUps ?? []), {
      position: stage === 'seguimiento_1' ? 1 : 2,
      description,
      evidence: String(input.followUp?.evidence ?? '').trim() || undefined,
      complies,
    }];
  } else if (stage === 'autorizacion') {
    const justification = String(input.justification ?? '').trim();
    if (input.decision !== 'SI' && input.decision !== 'NO') return invalid('Debe indicar la decisión, Sí o No.');
    if (!justification) return invalid('La justificación de la decisión es obligatoria.');
    decision = input.decision === 'SI' ? 'Autorizado' : 'Rechazado';
    next.section4 = {
      ...next.section4,
      decision: input.decision,
      whyJustification: justification,
      authorizerName: user.name,
      authorizerJobTitle: user.jobTitle,
      authorizedAt: signedAt,
      rejectionReason: input.decision === 'NO' ? justification : undefined,
    };
  } else return invalid('Esa etapa no se firma de esta forma.');

  const contentHash = createHash('sha256').update(JSON.stringify({
    folio: next.folio,
    version: next.recordVersion,
    stage,
    decision,
    signerId: user.id,
    signerName: user.name,
    timestamp: signedAt,
    content: contentOf(next),
    authorization: [next.section4.decision, next.section4.whyJustification],
    activities: next.section5.activities,
    evaluation: next.section6,
    followUps: next.followUps,
  })).digest('hex');
  const signature: ElectronicSignature = {
    id: `sig-${randomUUID()}`,
    stage,
    userId: user.id,
    userName: user.name,
    jobTitle: user.jobTitle,
    signedAt,
    timeZone: 'America/Guayaquil (UTC-5)',
    decision,
    comment: String(input.comment ?? '').trim() || undefined,
    ipAddress: ip,
    contentHash,
    versionNumber: next.recordVersion,
    qrPayload: `VALID-CARSO|${next.folio}|${user.name}|${stage.toUpperCase()}|${today}|${next.documentCode}-${next.documentRevision}`,
    verificationCode: `CARSO-${user.name.split(' ')[0]}-${contentHash.slice(0, 10).toUpperCase()}`,
  };

  if (stage === 'propuesta') {
    next.section1.signature = signature;
  } else if (stage === 'auditado') {
    next.auditeeSignature = signature;
  } else if (stage === 'seguimiento_1' || stage === 'seguimiento_2') {
    next.followUps!.at(-1)!.signature = signature;
  } else if (stage === 'autorizacion') {
    next.section4.signature = signature;
    next.status = input.decision === 'SI' ? 'en_implementacion' : 'rechazado';
  } else if (stage === 'implementacion_cierre') {
    next.section5.implementationSignature = signature;
    next.status = 'pendiente_evaluacion';
  } else {
    const evaluation = next.section6!;
    next.section6 = {
      ...evaluation,
      verifierSignature: signature,
      verifierName: user.name,
      evaluationDate: now.toLocaleDateString('es-EC', { timeZone: TIME_ZONE, day: 'numeric', month: 'long', year: 'numeric' }),
    };
    next.status = evaluation.nonConformityClosed
      ? 'cerrada'
      : EFFECTIVENESS_STATUS[evaluation.result as keyof typeof EFFECTIVENESS_STATUS] ?? 'cerrada';
  }

  next.signatureRequests = (next.signatureRequests ?? []).map((r) =>
    r.stage === stage && r.status === 'pendiente' ? { ...r, status: 'firmado', signedAt } : r);
  next.historyLogs.push({
    date: historyDate(),
    userName: user.name,
    action: `Firma Electrónica: ${decision}`,
    details: `Firmado por ${user.name} (${user.jobTitle}). Hash: ${contentHash.slice(0, 16)}...`,
  });
  return next;
}
