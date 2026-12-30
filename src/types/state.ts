import type {
  ActionTypeConfig,
  AuditRecord,
  CatalogItem,
  FolioConfig,
  ImprovementAction,
  SystemNotification,
  SystemRole,
  User,
  UserProcess,
} from './index';

export interface DocumentInfo {
  documentCode: string;
  documentRevision: string;
  institutionName: string;
  title: string;
}

/** Conjunto completo de datos del sistema. */
export interface Dataset {
  actions: ImprovementAction[];
  users: User[];
  roles: SystemRole[];
  areas: CatalogItem[];
  sites: CatalogItem[];
  benefitTypes: CatalogItem[];
  actionTypes: ActionTypeConfig[];
  folioConfig: FolioConfig;
  documentInfo: DocumentInfo;
  auditLogs: AuditRecord[];
  notifications: SystemNotification[];
}

/** Lo que entrega el servidor al abrir la aplicación. */
export interface SystemState extends Dataset {
  /** Versión de cada acción, para detectar ediciones simultáneas. */
  versions: Record<string, number>;
  /** Los procesos que creó el usuario de la sesión. */
  processes: UserProcess[];
  /** Usuario de la sesión. */
  currentUserId: string;
}

/** Datos de la sesión iniciada. */
export interface SessionInfo {
  userId: string;
  userName: string;
  /** Debe crear su contraseña o su PIN antes de continuar. */
  setupRequired: boolean;
  needsPin: boolean;
}
