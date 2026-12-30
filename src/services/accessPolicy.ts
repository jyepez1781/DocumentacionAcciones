import type {
  ActionObserver,
  CatalogItem,
  ChangeRequest,
  ElectronicSignature,
  ImprovementAction,
  RoleId,
  SystemRole,
  User,
} from '../types';
import { formatData, formatOf, isCorrectionOnly } from './actionFormats';

/**
 * Reglas de acceso, únicas para el navegador y el servidor. El navegador las usa para
 * mostrar u ocultar opciones; el servidor, para aceptar o rechazar cada cambio.
 */
export abstract class AccessPolicy {
  public abstract getRoles(): SystemRole[];
  public abstract getAreas(): CatalogItem[];

  public getActiveRoleIds(user: User): RoleId[] {
    if (!user || user.isActive === false) return [];
    const roles = this.getRoles();
    return roles
      .filter((r) => r.isActive && user.roles.includes(r.id))
      .map((r) => r.id);
  }

  public hasActiveRole(user: User, roleId: RoleId): boolean {
    return this.getActiveRoleIds(user).includes(roleId);
  }

  public hasPermission(user: User, permissionId: string): boolean {
    if (!user || user.isActive === false) return false;
    const activeRoles = this.getRoles().filter(
      (r) => r.isActive && user.roles.includes(r.id)
    );
    return activeRoles.some((r) => r.permissions.includes(permissionId));
  }

  public canCreateAction(user: User): boolean {
    return this.hasPermission(user, 'crear_acciones');
  }

  public canAdminCatalogs(user: User): boolean {
    return this.hasPermission(user, 'administrar_catalogos');
  }

  public canAdminUsersAndRoles(user: User): boolean {
    return this.hasPermission(user, 'administrar_usuarios');
  }

  public canAccessConfig(user: User): boolean {
    return this.canAdminCatalogs(user) || this.canAdminUsersAndRoles(user);
  }

  public canViewAudit(user: User): boolean {
    return this.hasPermission(user, 'consultar_auditoria');
  }

  public canExportData(user: User): boolean {
    return this.hasPermission(user, 'exportar_datos');
  }

  public canPrintOfficial(user: User): boolean {
    return this.hasPermission(user, 'imprimir_oficial');
  }

  private normalizeText(val: string | undefined): string {
    return (val || '')
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
  }

  public getUserAreaInfo(user: User): { code: string; name: string } {
    const areas = this.getAreas();
    if (user.departmentCode) {
      const byCode = areas.find((a) => a.code.trim().toUpperCase() === user.departmentCode!.trim().toUpperCase());
      if (byCode) return { code: byCode.code.trim().toUpperCase(), name: byCode.name };
    }

    const normDept = this.normalizeText(user.department);
    if (normDept) {
      const exact = areas.find(
        (a) =>
          this.normalizeText(a.code) === normDept ||
          this.normalizeText(a.name) === normDept ||
          normDept.includes(this.normalizeText(a.name)) ||
          this.normalizeText(a.name).includes(normDept)
      );
      if (exact) return { code: exact.code.trim().toUpperCase(), name: exact.name };

      // Legacy aliases
      if (normDept.includes('calidad')) {
        const gc = areas.find((a) => a.code === 'GC');
        if (gc) return { code: 'GC', name: gc.name };
      }
      if (normDept.includes('sistema') || normDept.split(/\s+/).includes('ti')) {
        const si = areas.find((a) => a.code === 'SI');
        if (si) return { code: 'SI', name: si.name };
      }
    }

    return {
      code: (user.departmentCode || user.department || 'GEN').trim().toUpperCase(),
      name: user.department || 'General',
    };
  }

  public getActionDepartmentInfo(action: ImprovementAction): { code: string; name: string } {
    const areas = this.getAreas();
    const actionCode = (action.area || '').trim().toUpperCase();
    const matched = areas.find((a) => a.code.trim().toUpperCase() === actionCode);
    if (matched) {
      return { code: matched.code.trim().toUpperCase(), name: matched.name };
    }
    const normSec1 = this.normalizeText(action.section1.area);
    const byName = areas.find((a) => this.normalizeText(a.name) === normSec1);
    if (byName) {
      return { code: byName.code.trim().toUpperCase(), name: byName.name };
    }
    return {
      code: actionCode || 'GEN',
      name: action.section1.area || actionCode || 'General',
    };
  }

  public doesActionBelongToUserDepartment(action: ImprovementAction, user: User): boolean {
    const userArea = this.getUserAreaInfo(user);
    const actionArea = this.getActionDepartmentInfo(action);
    if (userArea.code && actionArea.code && userArea.code === actionArea.code) {
      return true;
    }
    const normUserDept = this.normalizeText(user.department);
    const normActionDept = this.normalizeText(actionArea.name);
    const normActionSec1 = this.normalizeText(action.section1.area);
    return Boolean(
      normUserDept &&
        (normUserDept === normActionDept || normUserDept === normActionSec1)
    );
  }

  public isUserCreator(action: ImprovementAction, user: User): boolean {
    if (action.section1.signature?.userId === user.id) return true;
    // El nombre solo identifica al proponente en registros antiguos, sin identificador.
    if (action.createdByUserId) return action.createdByUserId === user.id;
    return this.matchesUserName(action.section1.proponentName, user);
  }

  /** Compara por palabras completas: "Ana" no coincide con "Mariana". Un nombre de una sola palabra debe ser idéntico. */
  private matchesUserName(targetName: string | undefined, user: User): boolean {
    const target = this.normalizeText(targetName).split(/\s+/).filter(Boolean);
    const own = this.normalizeText(user.name).split(/\s+/).filter(Boolean);
    if (target.length === 0 || own.length === 0) return false;
    if (target.join(' ') === own.join(' ')) return true;
    const [short, long] = target.length <= own.length ? [target, own] : [own, target];
    return short.length >= 2 && short.every((word) => long.includes(word));
  }

  public getActionRelationForUser(action: ImprovementAction, user: User): {
    canView: boolean;
    isAdminOrAuditor: boolean;
    isCreator: boolean;
    isSameDepartment: boolean;
    isSignatureRequestedPending: boolean;
    isParticipantOrSigner: boolean;
    isObserver: boolean;
    observerRecord?: ActionObserver;
    pendingSignatureStages: ElectronicSignature['stage'][];
    bucket: 'mine' | 'shared' | 'global_only' | 'none';
  } {
    const isAdminOrAuditor =
      this.hasActiveRole(user, 'admin') ||
      this.hasActiveRole(user, 'auditor') ||
      this.hasPermission(user, 'consultar_auditoria');
    const isCreator = this.isUserCreator(action, user);
    const isSameDepartment = this.doesActionBelongToUserDepartment(action, user);

    const sigRequests = action.signatureRequests || [];
    const userSigRequests = sigRequests.filter((sr) => sr.userId === user.id);
    const pendingReqs = userSigRequests.filter((sr) => sr.status === 'pendiente');

    const pendingStagesSet = new Set<ElectronicSignature['stage']>(
      pendingReqs.map((r) => r.stage)
    );

    // Implicit signature request when stage is pending and user is the designated/roled signer
    if (
      action.status === 'pendiente_autorizacion' &&
      !action.section4.signature &&
      (this.matchesUserName(action.section4.authorizerName, user) || this.hasActiveRole(user, 'authorizer'))
    ) {
      pendingStagesSet.add('autorizacion');
    }
    if (
      action.status === 'enviado_revision' &&
      this.hasActiveRole(user, 'reviewer') &&
      sigRequests.some((r) => r.stage === 'revision' && r.userId === user.id && r.status === 'pendiente')
    ) {
      pendingStagesSet.add('revision');
    }
    if (
      action.status === 'en_implementacion' &&
      !action.section5.implementationSignature &&
      this.hasActiveRole(user, 'developer') &&
      (sigRequests.some((r) => r.stage === 'implementacion_cierre' && r.userId === user.id && r.status === 'pendiente') ||
        action.section5.activities.some(
          (act) =>
            this.matchesUserName(act.responsible, user) ||
            (act.collaborators || []).some((c) => this.matchesUserName(c, user))
        ))
    ) {
      pendingStagesSet.add('implementacion_cierre');
    }
    if (
      (action.status === 'pendiente_evaluacion' || action.status === 'en_evaluacion') &&
      !action.section6?.verifierSignature &&
      ((action.section6?.verifierName && this.matchesUserName(action.section6.verifierName, user)) ||
        sigRequests.some((r) => r.stage === 'evaluacion_efectividad' && r.userId === user.id && r.status === 'pendiente'))
    ) {
      pendingStagesSet.add('evaluacion_efectividad');
    }

    const signedByUser =
      action.section1.signature?.userId === user.id ||
      action.auditeeSignature?.userId === user.id ||
      (action.followUps ?? []).some((f) => f.signature?.userId === user.id) ||
      action.section4.signature?.userId === user.id ||
      action.section5.implementationSignature?.userId === user.id ||
      action.section6?.verifierSignature?.userId === user.id ||
      (action.section4.signature && this.matchesUserName(action.section4.authorizerName, user)) ||
      (action.section6?.verifierSignature && this.matchesUserName(action.section6.verifierName, user));

    const involvedInActivities = action.section5.activities.some(
      (act) =>
        this.matchesUserName(act.responsible, user) ||
        (act.collaborators || []).some((c) => this.matchesUserName(c, user))
    );

    const isSignatureRequestedPending = pendingStagesSet.size > 0;
    const isParticipantOrSigner = Boolean(
      signedByUser ||
        userSigRequests.length > 0 ||
        isSignatureRequestedPending ||
        involvedInActivities
    );

    const observerRecord = (action.sharedWith || []).find((obs) => obs.userId === user.id);
    const isObserver = Boolean(observerRecord);

    const isMine = isCreator || isSameDepartment || isParticipantOrSigner;
    const canView =
      this.hasPermission(user, 'ver_acciones') && (isMine || isObserver || isAdminOrAuditor);

    let bucket: 'mine' | 'shared' | 'global_only' | 'none' = 'none';
    if (isMine) bucket = 'mine';
    else if (isObserver) bucket = 'shared';
    else if (isAdminOrAuditor) bucket = 'global_only';

    return {
      canView,
      isAdminOrAuditor,
      isCreator,
      isSameDepartment,
      isSignatureRequestedPending,
      isParticipantOrSigner,
      isObserver,
      observerRecord,
      pendingSignatureStages: Array.from(pendingStagesSet),
      bucket,
    };
  }

  public getVisibleActionsForUser(actions: ImprovementAction[], user: User): ImprovementAction[] {
    return actions.filter((a) => this.getActionRelationForUser(a, user).canView);
  }

  public isReadOnlyObserver(action: ImprovementAction, user: User): boolean {
    const rel = this.getActionRelationForUser(action, user);
    if (this.hasActiveRole(user, 'admin')) return false;
    if (rel.isObserver && !rel.isCreator && !rel.isSameDepartment && !rel.isParticipantOrSigner) {
      return true;
    }
    return false;
  }

  public canShareAction(action: ImprovementAction, user: User): boolean {
    const rel = this.getActionRelationForUser(action, user);
    if (this.hasActiveRole(user, 'admin')) return true;
    return rel.canView && (rel.isCreator || rel.isSameDepartment || rel.isParticipantOrSigner);
  }

  // --- WORKFLOW HELPERS ---
  /** Indica si se le puede pedir firmar la etapa. Una solicitud de firma da acceso a la acción, pero no reemplaza al permiso del rol. */
  public canBeAskedToSign(user: User, stage: ElectronicSignature['stage']): boolean {
    const required: Partial<Record<ElectronicSignature['stage'], string>> = {
      revision: 'revisar_calidad',
      autorizacion: 'autorizar_directivo',
      implementacion_cierre: 'gestionar_actividades',
      evaluacion_efectividad: 'verificar_efectividad',
      // Basta con que pueda ver acciones: firma como responsable del área, no como proponente.
      auditado: 'ver_acciones',
      seguimiento_1: 'verificar_efectividad',
      seguimiento_2: 'verificar_efectividad',
    };
    const permission = required[stage];
    return user.isActive && (permission ? this.hasPermission(user, permission) : this.canSignProposals(user));
  }

  private canSignProposals(user: User): boolean {
    return this.hasPermission(user, 'crear_acciones') || this.hasPermission(user, 'firmar_electronica');
  }

  private countPendingActivities(action: ImprovementAction): number {
    return action.section5.activities.filter((a) => a.progressPercentage < 100 && a.status !== 'cancelada').length;
  }

  /** Actividades al 100%. Sin actividades solo se cierra la correctiva que no requiere acción correctiva. */
  private isImplementationComplete(action: ImprovementAction): boolean {
    return this.countPendingActivities(action) === 0
      && (action.section5.activities.length > 0 || isCorrectionOnly(action));
  }

  /** Permiso de rol más acceso a la acción, sin ser solo observador. */
  private canActOn(action: ImprovementAction, user: User, permissionId: string): boolean {
    return (
      this.hasPermission(user, permissionId) &&
      this.getActionRelationForUser(action, user).canView &&
      !this.isReadOnlyObserver(action, user)
    );
  }

  public canSendToReview(action: ImprovementAction, user: User): boolean {
    return (
      (action.status === 'borrador' || action.status === 'en_correccion') &&
      this.canActOn(action, user, 'enviar_revision')
    );
  }

  /** Las actividades quedan fijas al firmarse el cierre de la implementación. */
  public canManageActivities(action: ImprovementAction, user: User): boolean {
    return (
      action.status !== 'cerrada' &&
      action.status !== 'cancelada' &&
      !action.section5.implementationSignature &&
      this.canActOn(action, user, 'gestionar_actividades')
    );
  }

  public canRegisterEvaluation(action: ImprovementAction, user: User): boolean {
    const isReady =
      action.status === 'pendiente_evaluacion' ||
      (action.status === 'en_implementacion' && this.isImplementationComplete(action));
    const hasFollowUp = formatOf(action) !== 'correctiva' || (action.followUps ?? []).length > 0;
    return isReady && hasFollowUp && !action.section6 && this.canActOn(action, user, 'verificar_efectividad');
  }

  public canRequestChanges(action: ImprovementAction, user: User): boolean {
    return this.canActOn(action, user, 'solicitar_cambios');
  }

  public canApproveChanges(action: ImprovementAction, user: User): boolean {
    return this.canActOn(action, user, 'aprobar_cambios');
  }

  /** Quien pide un cambio no lo resuelve, salvo un administrador. */
  public canResolveChangeRequest(request: ChangeRequest, user: User): boolean {
    return request.requesterId !== user.id || this.hasActiveRole(user, 'admin');
  }

  public canCreateComplementary(action: ImprovementAction, user: User): boolean {
    const result = action.section6?.result;
    return (
      (result === 'Parcialmente efectiva' || result === 'No efectiva') &&
      this.canActOn(action, user, 'crear_complementaria')
    );
  }

  public canDeleteDraft(action: ImprovementAction, user: User): boolean {
    return (
      this.canActOn(action, user, 'eliminar_borradores') &&
      (this.isUserCreator(action, user) || this.hasActiveRole(user, 'admin'))
    );
  }

  public canEditSection1To4(action: ImprovementAction, user: User): { allowed: boolean; reason?: string } {
    if (this.isReadOnlyObserver(action, user)) {
      return { allowed: false, reason: 'Su acceso en esta acción es de solo lectura (Observador).' };
    }

    if (action.status === 'cerrada' || action.status === 'cancelada') {
      return { allowed: false, reason: 'El registro está cerrado o cancelado. Requiere solicitud formal de reapertura.' };
    }

    if (action.section4.decision === 'SI' || action.section4.signature) {
      return { 
        allowed: false, 
        reason: 'Las secciones 1.0 a 4.0 están bloqueadas por firma de autorización. Modificaciones requieren una Solicitud Formal de Cambio.' 
      };
    }

    if (action.status === 'borrador' || action.status === 'en_correccion') {
      const hasEditPerm = this.hasPermission(user, 'editar_borradores');
      const isCreatorOrDept =
        (hasEditPerm && (this.isUserCreator(action, user) || this.doesActionBelongToUserDepartment(action, user))) ||
        (this.hasActiveRole(user, 'admin') && hasEditPerm);
      if (!isCreatorOrDept) {
        return { allowed: false, reason: 'Su rol actual no tiene permiso para editar este borrador o devolución.' };
      }
      return { allowed: true };
    }

    return { allowed: false, reason: 'La acción está en flujo de revisión o autorización.' };
  }

  public canSignStage(action: ImprovementAction, stage: ElectronicSignature['stage'], user: User): { allowed: boolean; reason?: string } {
    if (user.isActive === false) {
      return { allowed: false, reason: 'Usuario inactivo en el sistema.' };
    }
    const rel = this.getActionRelationForUser(action, user);
    if (!rel.canView) {
      return { allowed: false, reason: 'No tiene acceso a esta acción.' };
    }
    const hasExplicitSigReq = (action.signatureRequests || []).some(
      (sr) => sr.userId === user.id && sr.stage === stage && sr.status === 'pendiente'
    );

    if (this.isReadOnlyObserver(action, user) && !hasExplicitSigReq) {
      return { allowed: false, reason: 'Su rol en esta acción es únicamente Observador (solo lectura).' };
    }

    // Stage-specific permission & segregation of duties checks
    switch (stage) {
      case 'propuesta': {
        if (!this.canSignProposals(user)) {
          return { allowed: false, reason: 'Su rol no tiene permiso para firmar la propuesta.' };
        }
        if (action.status === 'cerrada' || action.status === 'cancelada') {
          return { allowed: false, reason: 'El registro está cerrado o cancelado.' };
        }
        if (action.section1.signature) {
          return { allowed: false, reason: 'La etapa de propuesta ya se encuentra firmada.' };
        }
        return { allowed: true };
      }
      case 'auditado': {
        if (formatOf(action) !== 'correctiva') {
          return { allowed: false, reason: 'Este formato no tiene firma de auditado.' };
        }
        if (formatData(action).auditadoUserId !== user.id) {
          return { allowed: false, reason: 'Solo firma la persona registrada como Auditado / Responsable del área.' };
        }
        if (['borrador', 'en_correccion', 'cerrada', 'cancelada'].includes(action.status)) {
          return { allowed: false, reason: 'El auditado firma después de que la acción se envía a revisión y antes de su cierre.' };
        }
        if (action.auditeeSignature) {
          return { allowed: false, reason: 'El auditado ya firmó.' };
        }
        return { allowed: true };
      }
      case 'seguimiento_1':
      case 'seguimiento_2': {
        if (formatOf(action) !== 'correctiva') {
          return { allowed: false, reason: 'Este formato no tiene bloques de evaluación y seguimiento.' };
        }
        if (!this.hasPermission(user, 'verificar_efectividad')) {
          return { allowed: false, reason: 'Su rol no tiene permiso para validar el seguimiento.' };
        }
        if (action.status !== 'en_implementacion' && action.status !== 'pendiente_evaluacion') {
          return { allowed: false, reason: 'El seguimiento se registra durante la implementación o antes de evaluar la efectividad.' };
        }
        if ((action.followUps ?? []).length !== (stage === 'seguimiento_1' ? 0 : 1)) {
          return { allowed: false, reason: 'Los seguimientos se registran en orden y una sola vez.' };
        }
        return { allowed: true };
      }
      case 'revision': {
        if (!this.hasPermission(user, 'revisar_calidad')) {
          return { allowed: false, reason: 'Su rol no tiene permiso de Revisión de Calidad para emitir esta firma.' };
        }
        if (action.status !== 'enviado_revision') {
          return { allowed: false, reason: 'La acción no está en estado Enviado a Revisión.' };
        }
        return { allowed: true };
      }
      case 'autorizacion': {
        if (!this.hasPermission(user, 'autorizar_directivo')) {
          return { allowed: false, reason: 'Su rol no tiene permiso de Autorización Directiva para firmar la decisión.' };
        }
        if (action.status !== 'pendiente_autorizacion') {
          return { allowed: false, reason: 'La acción no está pendiente de autorización.' };
        }
        // Segregation of duties: Proponent cannot authorize own action unless admin exception
        if (rel.isCreator && !this.hasActiveRole(user, 'admin')) {
          return { allowed: false, reason: 'Principio de segregación de funciones: El proponente no puede autorizar su propia acción de mejora.' };
        }
        if (action.section4.signature) {
          return { allowed: false, reason: 'La etapa de autorización ya ha sido firmada.' };
        }
        return { allowed: true };
      }
      case 'implementacion_cierre': {
        if (!this.hasPermission(user, 'gestionar_actividades')) {
          return { allowed: false, reason: 'Su rol no tiene permiso para gestionar y cerrar implementación.' };
        }
        if (action.status !== 'en_implementacion') {
          return { allowed: false, reason: 'La acción debe estar en estado En Implementación.' };
        }
        // Verify all mandatory activities are 100%
        const pending = this.countPendingActivities(action);
        if (pending > 0) {
          return { allowed: false, reason: `Existen ${pending} actividad(es) con avance menor al 100%. Deben completarse antes de firmar.` };
        }
        if (!this.isImplementationComplete(action)) {
          return { allowed: false, reason: 'Registre al menos una actividad antes de cerrar la implementación.' };
        }
        return { allowed: true };
      }
      case 'evaluacion_efectividad': {
        if (!this.hasPermission(user, 'verificar_efectividad')) {
          return { allowed: false, reason: 'Su rol no tiene permiso para verificar efectividad.' };
        }
        if (action.status !== 'pendiente_evaluacion' && action.status !== 'en_evaluacion') {
          return { allowed: false, reason: 'La acción debe estar lista para evaluación de efectividad.' };
        }
        if (!action.section6) {
          return { allowed: false, reason: 'Primero debe registrarse la evaluación de efectividad.' };
        }
        if (action.section6.verifierSignature) {
          return { allowed: false, reason: 'La evaluación de efectividad ya se encuentra firmada.' };
        }
        return { allowed: true };
      }
      default:
        return { allowed: false, reason: 'Etapa no válida.' };
    }
  }
}

/** Reglas aplicadas sobre roles y áreas ya leídos. */
export class SnapshotPolicy extends AccessPolicy {
  constructor(private roles: SystemRole[], private areas: CatalogItem[]) {
    super();
  }

  public getRoles(): SystemRole[] {
    return this.roles;
  }

  public getAreas(): CatalogItem[] {
    return this.areas;
  }
}
