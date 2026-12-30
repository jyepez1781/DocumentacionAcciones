export type RoleId = 
  | 'admin'
  | 'creator'
  | 'developer'
  | 'reviewer'
  | 'authorizer'
  | 'verifier'
  | 'auditor'
  | 'quality_config';

export interface PermissionItem {
  id: string;
  name: string;
  category: string;
}

export interface SystemRole {
  id: RoleId;
  name: string;
  description: string;
  permissions: string[];
  isActive: boolean;
  order: number;
}

export interface User {
  id: string;
  name: string;
  email: string;
  roles: RoleId[];
  jobTitle: string;
  department: string;
  departmentCode?: string; // Código/abreviatura del área o departamento (ej. SI, GC, OP)
  country: string;
  avatarUrl?: string;
  isActive: boolean;
}

export type ActionTypeId = 'mejora' | 'preventiva' | 'correctiva' | string;

export interface ActionTypeConfig {
  id: ActionTypeId;
  code: string; // Prefijo de folio: AM, AP, AC
  name: string; // Ej. Acción de Mejora, Acción Preventiva, Acción Correctiva
  shortName: string; // Ej. Mejora, Preventiva, Correctiva
  description: string;
  documentCode: string; // Ej. FR-GC-26, FR-GC-25, FR-GC-07
  documentRevision: string; // Ej. REV. 00
  badgeColor: 'orange' | 'blue' | 'rose' | 'emerald' | 'purple' | 'slate';
  isActive: boolean;
  hasCustomTemplate: boolean; // true si el sistema tiene su formato propio (AM, AP y AC)
  order: number;
}

export type ActionStatus =
  | 'borrador'
  | 'enviado_revision'
  | 'en_correccion'
  | 'revisado'
  | 'pendiente_autorizacion'
  | 'autorizado'
  | 'rechazado'
  | 'en_implementacion'
  | 'pendiente_evaluacion'
  | 'en_evaluacion'
  | 'efectiva'
  | 'parcialmente_efectiva'
  | 'no_efectiva'
  | 'cerrada'
  | 'cancelada';

export type ActivityStatus =
  | 'pendiente'
  | 'en_curso'
  | 'bloqueada'
  | 'completada'
  | 'cancelada'
  | 'vencida';

export type BenefitType =
  | 'Operativo'
  | 'Económico'
  | 'Calidad'
  | 'Seguridad'
  | 'Cumplimiento'
  | 'Ambiental'
  | 'Reducción de papel'
  | 'Servicio'
  | 'Otro'
  | string;

export interface BenefitItem {
  id: string;
  description: string;
  type: BenefitType;
  indicator: string;
  expectedValue: string;
  unit: string;
  expectedEvidence: string;
}

export interface ActivityAttachment {
  id: string;
  name: string;
  size: string;
  uploadedAt: string;
  uploadedBy: string;
  url?: string;
}

export interface ActivityComment {
  id: string;
  author: string;
  text: string;
  createdAt: string;
}

export interface ActivityItem {
  id: string;
  consecutiveNumber: number;
  activity: string;
  description: string;
  responsible: string;
  collaborators?: string[];
  plannedStartDate: string;
  plannedEndDate: string;
  realStartDate?: string;
  realEndDate?: string;
  progressPercentage: number; // 0 - 100
  status: ActivityStatus;
  priority: 'Baja' | 'Media' | 'Alta' | 'Crítica';
  dependencies?: string[];
  attachments: ActivityAttachment[];
  comments: ActivityComment[];
  delayReason?: string;
  updatedBy: string;
  updatedAt: string;
}

export interface ElectronicSignature {
  id: string;
  stage:
    | 'propuesta'
    | 'auditado' // Correctiva: auditado o responsable del área
    | 'revision'
    | 'autorizacion'
    | 'implementacion_cierre'
    | 'seguimiento_1' // Correctiva: primera y segunda evaluación y seguimiento
    | 'seguimiento_2'
    | 'evaluacion_efectividad';
  userId: string;
  userName: string;
  jobTitle: string;
  signedAt: string;
  timeZone: string;
  decision: 'Propuesta' | 'Revisado y Aprobado' | 'Autorizado' | 'Rechazado' | 'Implementación Concluida' | 'Efectividad Verificada'
    | 'Enterado' | 'Seguimiento: Cumple' | 'Seguimiento: No cumple';
  comment?: string;
  ipAddress?: string;
  contentHash: string; // SHA-256 simulation
  versionNumber: string;
  qrPayload: string;
  verificationCode: string;
}

export type EffectivenessResult =
  | 'Efectiva'
  | 'Parcialmente efectiva'
  | 'No efectiva'
  | 'Pendiente de nueva medición';

export interface EffectivenessEvaluation {
  description: string;
  result: EffectivenessResult;
  evaluatedIndicators: string;
  expectedValue: string;
  obtainedValue: string;
  evidencesSummary: string;
  evaluationDate: string;
  verifierName: string;
  verifierSignature?: ElectronicSignature;
  observations?: string;
  recommendations?: string;
  complementaryActionRequired: boolean;
  complementaryActionFolio?: string;
  nextReviewDate?: string;
  /** Correctiva: "No conformidad cerrada", Sí o No. */
  nonConformityClosed?: boolean;
}

/** Correctiva: bloque "Evaluación y seguimiento". Se registra firmado; la fecha y quién validó salen de la firma. */
export interface FollowUp {
  position: 1 | 2;
  description: string;
  /** Nombre o enlace de la evidencia anexa. */
  evidence?: string;
  complies: boolean;
  signature?: ElectronicSignature;
}

export interface ChangeRequest {
  id: string;
  actionId: string;
  affectedSection: string; // e.g. "1.0 Situación actual", "3.0 Beneficios"
  previousValue: string;
  proposedValue: string;
  justification: string;
  requesterId: string;
  requesterName: string;
  requestedAt: string;
  approverId?: string;
  approverName?: string;
  resolvedAt?: string;
  status: 'pendiente' | 'aprobada' | 'rechazada';
  resolutionNotes?: string;
  evidenceName?: string;
}

export interface ActionObserver {
  userId: string;
  userName: string;
  userEmail: string;
  userDepartment: string;
  role: 'observador';
  sharedByUserId: string;
  sharedByUserName: string;
  sharedAt: string;
  note?: string;
}

export interface SignatureRequest {
  id: string;
  stage: ElectronicSignature['stage'];
  userId: string;
  userName: string;
  userJobTitle: string;
  userDepartment: string;
  requestedByUserId: string;
  requestedByUserName: string;
  requestedAt: string;
  status: 'pendiente' | 'firmado' | 'rechazado';
  signedAt?: string;
  note?: string;
}

export interface ImprovementAction {
  id: string;
  folio: string; // e.g., ECU-SI-AM-26-001, ECU-SI-AP-26-001, ECU-SI-AC-26-001
  actionType?: ActionTypeId; // defaults to 'mejora' for backward compatibility
  actionTypeCode?: string; // e.g., 'AM', 'AP', 'AC'
  title: string;
  process: string; // e.g., CALIFICACIÓN DE PROVEEDORES
  status: ActionStatus;
  createdAt: string;
  createdByUserId?: string;
  recordVersion: string; // e.g., "1.0"
  documentCode: string; // e.g., FR-GC-26
  documentRevision: string; // e.g., REV. 00
  country: string; // e.g., ECU
  area: string; // e.g., SI (Sistemas)
  site: string; // e.g., Quito / Guayaquil / Matriz
  tags: string[];

  // 1.0 Descripción de la situación actual
  section1: {
    date: string;
    description: string;
    relatedProcesses: string[];
    area: string;
    site: string;
    proponentName: string;
    proponentJobTitle: string;
    signature?: ElectronicSignature;
    attachments: ActivityAttachment[];
    keywords: string[];
  };

  // 2.0 Situación propuesta o deseada
  section2: {
    description: string;
    expectedObjective: string;
    scope: string;
    expectedResult: string;
    attachments: ActivityAttachment[];
    reviewComments?: string;
  };

  // 3.0 Beneficios a obtener
  section3: {
    benefitsSummaryText: string;
    items: BenefitItem[];
  };

  // 4.0 Autorización de la acción de mejora
  section4: {
    decision: 'SI' | 'NO' | null;
    whyJustification: string;
    authorizerName: string;
    authorizerJobTitle: string;
    signature?: ElectronicSignature;
    authorizedAt?: string;
    observations?: string;
    returnHistory: Array<{
      date: string;
      returnedBy: string;
      reason: string;
    }>;
    rejectionReason?: string;
  };

  // 5.0 Implementación de la acción
  section5: {
    activities: ActivityItem[];
    generalProgress: number; // percentage computed
    implementationSignature?: ElectronicSignature;
  };

  // 6.0 Evaluación de la efectividad
  section6?: EffectivenessEvaluation;

  // Solo correctiva (FR-GC-07)
  auditeeSignature?: ElectronicSignature;
  followUps?: FollowUp[];

  // Campos propios de cada formato: ver FormatData en services/actionFormats.ts
  customData?: Record<string, any>;

  // Metadata, Sharing, Signature Requests & Relations
  sharedWith?: ActionObserver[];
  signatureRequests?: SignatureRequest[];
  parentActionFolio?: string;
  complementaryActions?: string[];
  changeRequests: ChangeRequest[];
  historyLogs: Array<{
    date: string;
    userName: string;
    action: string;
    details: string;
  }>;
}

export interface CatalogItem {
  id: string;
  code: string;
  name: string;
  description?: string;
  isActive: boolean;
  order?: number;
}

/** Proceso que una persona creó para usarlo en sus acciones. */
export interface UserProcess {
  id: string;
  userId: string;
  name: string;
}

/** Foliación de un año que ya no está en uso. */
export interface FolioYear {
  year: string;
  countryCode: string;
  prefix: string;
  areaSequences: Record<string, number>;
  typeAreaSequences: Record<string, number>;
  closedAt: string;
}

export interface FolioConfig {
  countryCode: string;
  areaCode: string;
  prefix: string;
  year: string;
  currentSequence: number;
  areaSequences: Record<string, number>; // Secuencial base (AM) por área
  typeAreaSequences?: Record<string, number>; // Secuencial independiente por [TIPO]::[ÁREA] (ej. AP::SI, AC::CO)
  formatPattern: string; // [PAÍS]-[ÁREA]-[TIPO]-[AÑO]-[SECUENCIAL]
  history?: FolioYear[]; // Años anteriores, del más reciente al más antiguo
}

export interface AuditRecord {
  id: string;
  timestamp: string;
  userId: string;
  userName: string;
  userRole: string;
  action: string;
  entity: string;
  entityId: string;
  details: string;
  ipAddress: string;
  hash?: string;
}

export interface SystemNotification {
  id: string;
  userId: string;
  title: string;
  message: string;
  actionFolio?: string;
  type: 'info' | 'success' | 'warning' | 'danger';
  createdAt: string;
  isRead: boolean;
  linkSection?: string;
}
