import type { SystemNotification } from '../src/types';
import type { Dataset } from '../src/types/state';
import {
  ADDITIONAL_ACTIONS,
  INITIAL_ACTION_TYPES,
  INITIAL_AREAS,
  INITIAL_AUDIT_LOGS,
  INITIAL_BENEFIT_TYPES,
  INITIAL_DOCUMENT_INFO,
  INITIAL_FOLIO_CONFIG,
  INITIAL_PROCESSES,
  INITIAL_ROLES,
  INITIAL_SITES,
  INITIAL_USERS,
  OFFICIAL_PDF_ACTION,
} from '../src/services/seedData';

const initialNotifications = (): SystemNotification[] => [
  {
    id: 'notif-1',
    userId: 'user-jorge',
    title: 'Acción Pendiente de Autorización',
    message: 'La acción ECU-TH-AM-26-003 requiere su revisión y decisión Sí/No.',
    actionFolio: 'ECU-TH-AM-26-003',
    type: 'warning',
    createdAt: new Date().toISOString(),
    isRead: false,
  },
  {
    id: 'notif-2',
    userId: 'user-carlos',
    title: 'Actividades Asignadas en Implementación',
    message: 'Se han asignado nuevas actividades en ECU-PR-AM-26-002.',
    actionFolio: 'ECU-PR-AM-26-002',
    type: 'info',
    createdAt: new Date().toISOString(),
    isRead: false,
  },
];

export const initialDataset = (): Dataset => ({
  actions: [OFFICIAL_PDF_ACTION, ...ADDITIONAL_ACTIONS],
  users: INITIAL_USERS,
  roles: INITIAL_ROLES,
  processes: INITIAL_PROCESSES,
  areas: INITIAL_AREAS,
  sites: INITIAL_SITES,
  benefitTypes: INITIAL_BENEFIT_TYPES,
  actionTypes: INITIAL_ACTION_TYPES,
  folioConfig: INITIAL_FOLIO_CONFIG,
  documentInfo: INITIAL_DOCUMENT_INFO,
  auditLogs: INITIAL_AUDIT_LOGS,
  notifications: initialNotifications(),
});

const LEGACY_KEYS: Record<keyof Dataset, string> = {
  actions: 'sgam_actions_v1',
  users: 'sgam_users_v1',
  roles: 'sgam_roles_v1',
  processes: 'sgam_processes_v1',
  areas: 'sgam_areas_v1',
  sites: 'sgam_sites_v1',
  benefitTypes: 'sgam_benefit_types_v1',
  actionTypes: 'sgam_action_types_v1',
  folioConfig: 'sgam_folio_config_v1',
  documentInfo: 'sgam_doc_info_v1',
  auditLogs: 'sgam_audit_logs_v1',
  notifications: 'sgam_notifications_v1',
};

/** Convierte la copia exportada del navegador (versión anterior, localStorage). */
export function datasetFromBrowserExport(exported: Record<string, any>): Dataset {
  if (!Array.isArray(exported?.[LEGACY_KEYS.actions])) {
    throw new Error(`El archivo no contiene "${LEGACY_KEYS.actions}"; no parece una exportación del SGAD.`);
  }
  const data: any = initialDataset();
  for (const [field, key] of Object.entries(LEGACY_KEYS)) {
    if (exported[key] !== undefined) data[field] = exported[key];
  }
  // La versión anterior completaba los secuenciales ausentes con los valores iniciales.
  data.folioConfig = {
    ...INITIAL_FOLIO_CONFIG,
    ...data.folioConfig,
    areaSequences: { ...INITIAL_FOLIO_CONFIG.areaSequences, ...data.folioConfig.areaSequences },
    typeAreaSequences: { ...INITIAL_FOLIO_CONFIG.typeAreaSequences, ...data.folioConfig.typeAreaSequences },
  };
  return data;
}
