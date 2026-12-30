import type { PoolConnection } from 'mysql2/promise';
import type { ActivityAttachment, ElectronicSignature, ImprovementAction } from '../src/types';
import { Row, insertRows, run, selectRows, updateRow } from './database';

// --- Conversión de valores ---
const toDate = (value: string): Date => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) throw new Error(`Fecha no válida: "${value}"`);
  return date;
};
const toDateOrNull = (value?: string) => (value ? toDate(value) : null);
const iso = (value: Date | null): string | undefined => (value ? value.toISOString() : undefined);
const opt = <T>(value: T | null): T | undefined => value ?? undefined;
const json = (value: unknown) => (value === undefined ? null : JSON.stringify(value));
// MySQL devuelve JSON ya convertido; MariaDB lo devuelve como texto.
const parseJson = (value: any) => (typeof value === 'string' ? JSON.parse(value) : opt(value));

const CHILD_TABLES = [
  'action_signatures',
  'action_attachments',
  'action_benefits',
  'action_returns',
  'action_activities', // borra en cascada sus adjuntos y comentarios
  'action_evaluations',
  'action_followups',
  'action_observers',
  'action_signature_requests',
  'action_change_requests',
  'action_history',
];

function toActionRow(a: ImprovementAction): Row {
  return {
    id: a.id,
    folio: a.folio,
    action_type_id: a.actionType || null,
    action_type_code: a.actionTypeCode ?? null,
    title: a.title,
    process: a.process,
    status: a.status,
    created_at: toDate(a.createdAt),
    created_by_user_id: a.createdByUserId ?? null,
    record_version: a.recordVersion,
    document_code: a.documentCode,
    document_revision: a.documentRevision,
    country: a.country,
    area: a.area,
    site: a.site,
    tags: json(a.tags ?? []),
    custom_data: json(a.customData),
    parent_action_folio: a.parentActionFolio ?? null,
    complementary_actions: json(a.complementaryActions),
    s1_date: a.section1.date,
    s1_description: a.section1.description,
    s1_related_processes: json(a.section1.relatedProcesses ?? []),
    s1_area: a.section1.area,
    s1_site: a.section1.site,
    s1_proponent_name: a.section1.proponentName,
    s1_proponent_job_title: a.section1.proponentJobTitle,
    s1_keywords: json(a.section1.keywords ?? []),
    s2_description: a.section2.description,
    s2_expected_objective: a.section2.expectedObjective,
    s2_scope: a.section2.scope,
    s2_expected_result: a.section2.expectedResult,
    s2_review_comments: a.section2.reviewComments ?? null,
    s3_benefits_summary: a.section3.benefitsSummaryText,
    s4_decision: a.section4.decision,
    s4_why_justification: a.section4.whyJustification,
    s4_authorizer_name: a.section4.authorizerName,
    s4_authorizer_job_title: a.section4.authorizerJobTitle,
    s4_authorized_at: toDateOrNull(a.section4.authorizedAt),
    s4_observations: a.section4.observations ?? null,
    s4_rejection_reason: a.section4.rejectionReason ?? null,
    s5_general_progress: a.section5.generalProgress,
  };
}

const attachmentRow = (keys: Row, f: ActivityAttachment, position: number): Row => ({
  ...keys,
  position,
  id: f.id,
  name: f.name,
  size: f.size,
  uploaded_at: toDate(f.uploadedAt),
  uploaded_by: f.uploadedBy,
  url: f.url ?? null,
});

const attachmentFrom = (r: Row): ActivityAttachment => ({
  id: r.id,
  name: r.name,
  size: r.size,
  uploadedAt: r.uploaded_at.toISOString(),
  uploadedBy: r.uploaded_by,
  url: opt(r.url),
});

async function insertChildren(conn: PoolConnection, a: ImprovementAction): Promise<void> {
  const action_id = a.id;

  const signatures: Array<[string, ElectronicSignature | undefined]> = [
    ['propuesta', a.section1.signature],
    ['auditado', a.auditeeSignature],
    ['autorizacion', a.section4.signature],
    ['implementacion_cierre', a.section5.implementationSignature],
    ...(a.followUps ?? []).map((f): [string, ElectronicSignature | undefined] => [`seguimiento_${f.position}`, f.signature]),
    ['evaluacion_efectividad', a.section6?.verifierSignature],
  ];
  await insertRows(conn, 'action_signatures', signatures.flatMap(([slot, s]) => (s ? [{
    action_id,
    slot,
    id: s.id,
    stage: s.stage,
    user_id: s.userId,
    user_name: s.userName,
    job_title: s.jobTitle,
    signed_at: toDate(s.signedAt),
    time_zone: s.timeZone,
    decision: s.decision,
    comment: s.comment ?? null,
    ip_address: s.ipAddress ?? null,
    content_hash: s.contentHash,
    version_number: s.versionNumber,
    qr_payload: s.qrPayload,
    verification_code: s.verificationCode,
  }] : [])));

  await insertRows(conn, 'action_attachments', [
    ...(a.section1.attachments ?? []).map((f, i) => attachmentRow({ action_id, section: 1 }, f, i)),
    ...(a.section2.attachments ?? []).map((f, i) => attachmentRow({ action_id, section: 2 }, f, i)),
  ]);

  await insertRows(conn, 'action_benefits', a.section3.items.map((b, position) => ({
    action_id,
    position,
    id: b.id,
    description: b.description,
    type: b.type,
    indicator: b.indicator,
    expected_value: b.expectedValue,
    unit: b.unit,
    expected_evidence: b.expectedEvidence,
  })));

  await insertRows(conn, 'action_returns', (a.section4.returnHistory ?? []).map((r, position) => ({
    action_id,
    position,
    date: r.date,
    returned_by: r.returnedBy,
    reason: r.reason,
  })));

  const activities = a.section5.activities;
  await insertRows(conn, 'action_activities', activities.map((t, position) => ({
    action_id,
    position,
    id: t.id,
    consecutive_number: t.consecutiveNumber,
    activity: t.activity,
    description: t.description,
    responsible: t.responsible,
    collaborators: json(t.collaborators),
    planned_start_date: t.plannedStartDate || null,
    planned_end_date: t.plannedEndDate || null,
    real_start_date: t.realStartDate || null,
    real_end_date: t.realEndDate || null,
    progress_percentage: t.progressPercentage,
    status: t.status,
    priority: t.priority,
    dependencies: json(t.dependencies),
    delay_reason: t.delayReason ?? null,
    updated_by: t.updatedBy,
    updated_at: toDate(t.updatedAt),
  })));
  await insertRows(conn, 'activity_attachments', activities.flatMap((t, activity_position) =>
    (t.attachments ?? []).map((f, i) => attachmentRow({ action_id, activity_position }, f, i))));
  await insertRows(conn, 'activity_comments', activities.flatMap((t, activity_position) =>
    (t.comments ?? []).map((c, position) => ({
      action_id,
      activity_position,
      position,
      id: c.id,
      author: c.author,
      text: c.text,
      created_at: toDate(c.createdAt),
    }))));

  const e = a.section6;
  if (e) {
    await insertRows(conn, 'action_evaluations', [{
      action_id,
      description: e.description,
      result: e.result,
      evaluated_indicators: e.evaluatedIndicators,
      expected_value: e.expectedValue,
      obtained_value: e.obtainedValue,
      evidences_summary: e.evidencesSummary,
      evaluation_date: e.evaluationDate,
      verifier_name: e.verifierName,
      observations: e.observations ?? null,
      recommendations: e.recommendations ?? null,
      complementary_action_required: Boolean(e.complementaryActionRequired),
      complementary_action_folio: e.complementaryActionFolio ?? null,
      next_review_date: e.nextReviewDate ?? null,
      non_conformity_closed: e.nonConformityClosed ?? null,
    }]);
  }
  await insertRows(conn, 'action_followups', (a.followUps ?? []).map((f) => ({
    action_id,
    position: f.position,
    description: f.description,
    evidence: f.evidence ?? null,
    complies: f.complies,
  })));

  await insertRows(conn, 'action_observers', (a.sharedWith ?? []).map((o, position) => ({
    action_id,
    position,
    user_id: o.userId,
    user_name: o.userName,
    user_email: o.userEmail,
    user_department: o.userDepartment,
    role: o.role,
    shared_by_user_id: o.sharedByUserId,
    shared_by_user_name: o.sharedByUserName,
    shared_at: toDate(o.sharedAt),
    note: o.note ?? null,
  })));

  await insertRows(conn, 'action_signature_requests', (a.signatureRequests ?? []).map((r, position) => ({
    action_id,
    position,
    id: r.id,
    stage: r.stage,
    user_id: r.userId,
    user_name: r.userName,
    user_job_title: r.userJobTitle,
    user_department: r.userDepartment,
    requested_by_user_id: r.requestedByUserId,
    requested_by_user_name: r.requestedByUserName,
    requested_at: toDate(r.requestedAt),
    status: r.status,
    signed_at: toDateOrNull(r.signedAt),
    note: r.note ?? null,
  })));

  await insertRows(conn, 'action_change_requests', (a.changeRequests ?? []).map((c, position) => ({
    action_id,
    position,
    id: c.id,
    affected_section: c.affectedSection,
    previous_value: c.previousValue,
    proposed_value: c.proposedValue,
    justification: c.justification,
    requester_id: c.requesterId,
    requester_name: c.requesterName,
    requested_at: toDate(c.requestedAt),
    approver_id: c.approverId ?? null,
    approver_name: c.approverName ?? null,
    resolved_at: toDateOrNull(c.resolvedAt),
    status: c.status,
    resolution_notes: c.resolutionNotes ?? null,
    evidence_name: c.evidenceName ?? null,
  })));

  await insertRows(conn, 'action_history', (a.historyLogs ?? []).map((h, position) => ({
    action_id,
    position,
    date: h.date,
    user_name: h.userName,
    action: h.action,
    details: h.details,
  })));
}

export async function insertAction(conn: PoolConnection, action: ImprovementAction): Promise<void> {
  await insertRows(conn, 'actions', [toActionRow(action)]);
  await insertChildren(conn, action);
}

/** La fila principal debe estar bloqueada (FOR UPDATE) por quien llama. */
export async function updateAction(conn: PoolConnection, action: ImprovementAction): Promise<void> {
  const { id, ...row } = toActionRow(action);
  await updateRow(conn, 'actions', row, id);
  await run(conn, 'UPDATE actions SET row_version = row_version + 1 WHERE id = ?', [id]);
  for (const table of CHILD_TABLES) {
    await run(conn, 'DELETE FROM ?? WHERE action_id = ?', [table, action.id]);
  }
  await insertChildren(conn, action);
}

/** Lee todas las acciones, o solo la indicada en `id`. */
export async function loadActions(
  conn: PoolConnection,
  id?: string
): Promise<{ actions: ImprovementAction[]; versions: Record<string, number> }> {
  const params = id === undefined ? [] : [id];
  const filter = id === undefined ? '' : 'WHERE action_id = ?';
  const rows = await selectRows(conn, `SELECT * FROM actions ${id === undefined ? '' : 'WHERE id = ?'} ORDER BY seq DESC`, params);

  const childrenOf = async (table: string, order: string, key: (r: Row) => string = (r) => r.action_id) => {
    const groups = new Map<string, Row[]>();
    for (const r of await selectRows(conn, `SELECT * FROM ${table} ${filter} ORDER BY action_id, ${order}`, params)) {
      const k = key(r);
      const group = groups.get(k);
      if (group) group.push(r);
      else groups.set(k, [r]);
    }
    return (k: string) => groups.get(k) ?? [];
  };
  const activityKey = (r: Row) => `${r.action_id}|${r.activity_position}`;

  const signatures = await childrenOf('action_signatures', 'slot');
  const attachments = await childrenOf('action_attachments', 'section, position');
  const benefits = await childrenOf('action_benefits', 'position');
  const returns = await childrenOf('action_returns', 'position');
  const activities = await childrenOf('action_activities', 'position');
  const activityFiles = await childrenOf('activity_attachments', 'activity_position, position', activityKey);
  const activityComments = await childrenOf('activity_comments', 'activity_position, position', activityKey);
  const evaluations = await childrenOf('action_evaluations', 'action_id');
  const followUps = await childrenOf('action_followups', 'position');
  const observers = await childrenOf('action_observers', 'position');
  const signatureRequests = await childrenOf('action_signature_requests', 'position');
  const changeRequests = await childrenOf('action_change_requests', 'position');
  const history = await childrenOf('action_history', 'position');

  const versions: Record<string, number> = {};
  const actions = rows.map((r): ImprovementAction => {
    versions[r.id] = r.row_version;

    const signature = (slot: string): ElectronicSignature | undefined => {
      const s = signatures(r.id).find((x) => x.slot === slot);
      return s && {
        id: s.id,
        stage: s.stage,
        userId: s.user_id,
        userName: s.user_name,
        jobTitle: s.job_title,
        signedAt: s.signed_at.toISOString(),
        timeZone: s.time_zone,
        decision: s.decision,
        comment: opt(s.comment),
        ipAddress: opt(s.ip_address),
        contentHash: s.content_hash,
        versionNumber: s.version_number,
        qrPayload: s.qr_payload,
        verificationCode: s.verification_code,
      };
    };
    const files = (section: number) => attachments(r.id).filter((f) => f.section === section).map(attachmentFrom);
    const e = evaluations(r.id)[0];

    return {
      id: r.id,
      folio: r.folio,
      actionType: opt(r.action_type_id),
      actionTypeCode: opt(r.action_type_code),
      title: r.title,
      process: r.process,
      status: r.status,
      createdAt: r.created_at.toISOString(),
      createdByUserId: opt(r.created_by_user_id),
      recordVersion: r.record_version,
      documentCode: r.document_code,
      documentRevision: r.document_revision,
      country: r.country,
      area: r.area,
      site: r.site,
      tags: parseJson(r.tags),
      customData: parseJson(r.custom_data),
      parentActionFolio: opt(r.parent_action_folio),
      complementaryActions: parseJson(r.complementary_actions),
      section1: {
        date: r.s1_date,
        description: r.s1_description,
        relatedProcesses: parseJson(r.s1_related_processes),
        area: r.s1_area,
        site: r.s1_site,
        proponentName: r.s1_proponent_name,
        proponentJobTitle: r.s1_proponent_job_title,
        signature: signature('propuesta'),
        attachments: files(1),
        keywords: parseJson(r.s1_keywords),
      },
      section2: {
        description: r.s2_description,
        expectedObjective: r.s2_expected_objective,
        scope: r.s2_scope,
        expectedResult: r.s2_expected_result,
        attachments: files(2),
        reviewComments: opt(r.s2_review_comments),
      },
      section3: {
        benefitsSummaryText: r.s3_benefits_summary,
        items: benefits(r.id).map((b) => ({
          id: b.id,
          description: b.description,
          type: b.type,
          indicator: b.indicator,
          expectedValue: b.expected_value,
          unit: b.unit,
          expectedEvidence: b.expected_evidence,
        })),
      },
      section4: {
        decision: r.s4_decision,
        whyJustification: r.s4_why_justification,
        authorizerName: r.s4_authorizer_name,
        authorizerJobTitle: r.s4_authorizer_job_title,
        signature: signature('autorizacion'),
        authorizedAt: iso(r.s4_authorized_at),
        observations: opt(r.s4_observations),
        returnHistory: returns(r.id).map((x) => ({ date: x.date, returnedBy: x.returned_by, reason: x.reason })),
        rejectionReason: opt(r.s4_rejection_reason),
      },
      section5: {
        activities: activities(r.id).map((t) => ({
          id: t.id,
          consecutiveNumber: t.consecutive_number,
          activity: t.activity,
          description: t.description,
          responsible: t.responsible,
          collaborators: parseJson(t.collaborators),
          plannedStartDate: t.planned_start_date ?? '',
          plannedEndDate: t.planned_end_date ?? '',
          realStartDate: opt(t.real_start_date),
          realEndDate: opt(t.real_end_date),
          progressPercentage: Number(t.progress_percentage),
          status: t.status,
          priority: t.priority,
          dependencies: parseJson(t.dependencies),
          attachments: activityFiles(`${r.id}|${t.position}`).map(attachmentFrom),
          comments: activityComments(`${r.id}|${t.position}`).map((c) => ({
            id: c.id,
            author: c.author,
            text: c.text,
            createdAt: c.created_at.toISOString(),
          })),
          delayReason: opt(t.delay_reason),
          updatedBy: t.updated_by,
          updatedAt: t.updated_at.toISOString(),
        })),
        generalProgress: Number(r.s5_general_progress),
        implementationSignature: signature('implementacion_cierre'),
      },
      section6: e && {
        description: e.description,
        result: e.result,
        evaluatedIndicators: e.evaluated_indicators,
        expectedValue: e.expected_value,
        obtainedValue: e.obtained_value,
        evidencesSummary: e.evidences_summary,
        evaluationDate: e.evaluation_date,
        verifierName: e.verifier_name,
        verifierSignature: signature('evaluacion_efectividad'),
        observations: opt(e.observations),
        recommendations: opt(e.recommendations),
        complementaryActionRequired: Boolean(e.complementary_action_required),
        complementaryActionFolio: opt(e.complementary_action_folio),
        nextReviewDate: opt(e.next_review_date),
        nonConformityClosed: e.non_conformity_closed === null ? undefined : Boolean(e.non_conformity_closed),
      },
      auditeeSignature: signature('auditado'),
      followUps: followUps(r.id).length === 0 ? undefined : followUps(r.id).map((f) => ({
        position: f.position,
        description: f.description,
        evidence: opt(f.evidence),
        complies: Boolean(f.complies),
        signature: signature(`seguimiento_${f.position}`),
      })),
      sharedWith: observers(r.id).map((o) => ({
        userId: o.user_id,
        userName: o.user_name,
        userEmail: o.user_email,
        userDepartment: o.user_department,
        role: o.role,
        sharedByUserId: o.shared_by_user_id,
        sharedByUserName: o.shared_by_user_name,
        sharedAt: o.shared_at.toISOString(),
        note: opt(o.note),
      })),
      signatureRequests: signatureRequests(r.id).map((s) => ({
        id: s.id,
        stage: s.stage,
        userId: s.user_id,
        userName: s.user_name,
        userJobTitle: s.user_job_title,
        userDepartment: s.user_department,
        requestedByUserId: s.requested_by_user_id,
        requestedByUserName: s.requested_by_user_name,
        requestedAt: s.requested_at.toISOString(),
        status: s.status,
        signedAt: iso(s.signed_at),
        note: opt(s.note),
      })),
      changeRequests: changeRequests(r.id).map((c) => ({
        id: c.id,
        actionId: r.id,
        affectedSection: c.affected_section,
        previousValue: c.previous_value,
        proposedValue: c.proposed_value,
        justification: c.justification,
        requesterId: c.requester_id,
        requesterName: c.requester_name,
        requestedAt: c.requested_at.toISOString(),
        approverId: opt(c.approver_id),
        approverName: opt(c.approver_name),
        resolvedAt: iso(c.resolved_at),
        status: c.status,
        resolutionNotes: opt(c.resolution_notes),
        evidenceName: opt(c.evidence_name),
      })),
      historyLogs: history(r.id).map((h) => ({
        date: h.date,
        userName: h.user_name,
        action: h.action,
        details: h.details,
      })),
    };
  });

  return { actions, versions };
}
