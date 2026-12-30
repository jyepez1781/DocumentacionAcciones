import type { ActionStatus, ActionTypeId, ImprovementAction } from '../types';

/**
 * Qué pide cada formato institucional. Lo usan las pantallas y el servidor.
 *  - mejora: FR-GC-26 (también los tipos que agregue un administrador)
 *  - preventiva: FR-GC-25, una fila de la bitácora
 *  - correctiva: FR-GC-07
 */
export type FormatId = 'mejora' | 'preventiva' | 'correctiva';

/** Datos propios de cada formato. Se guardan en `customData`, siempre como texto. */
export interface FormatData {
  // Correctiva
  motivo?: string;
  detectadoPor?: string;
  /** Auditado o responsable del área: quien firma como enterado. */
  auditado?: string;
  auditadoUserId?: string;
  correccionInmediata?: string;
  fechaCorreccion?: string;
  requiereAccion?: 'SI' | 'NO' | '';
  justificacion?: string;
  causaRaiz?: string;
  causaRaizAnexo?: string;
  // Preventiva
  responsable?: string;
  fechaInicio?: string;
  fechaCompromiso?: string;
}

const FORMAT_FIELDS: Array<keyof FormatData> = [
  'motivo', 'detectadoPor', 'auditado', 'auditadoUserId', 'correccionInmediata', 'fechaCorreccion', 'requiereAccion',
  'justificacion', 'causaRaiz', 'causaRaizAnexo', 'responsable', 'fechaInicio', 'fechaCompromiso',
];
const DATE_FIELDS: Array<keyof FormatData> = ['fechaCorreccion', 'fechaInicio', 'fechaCompromiso'];

export function formatOfType(typeId?: ActionTypeId): FormatId {
  return typeId === 'preventiva' || typeId === 'correctiva' ? typeId : 'mejora';
}

const TYPE_BY_CODE: Record<string, ActionTypeId> = { AP: 'preventiva', AC: 'correctiva' };
export const formatOf = (action: ImprovementAction): FormatId =>
  formatOfType(action.actionType || TYPE_BY_CODE[action.actionTypeCode ?? '']);

export const formatData = (action: ImprovementAction): FormatData => (action.customData ?? {}) as FormatData;

/** Comprueba que los datos propios del formato sean texto y las fechas, fechas. */
export function isFormatDataValid(data: unknown): boolean {
  if (data === undefined || data === null) return true;
  if (typeof data !== 'object' || Array.isArray(data)) return false;
  const values = data as Record<string, unknown>;
  return FORMAT_FIELDS.every((key) => values[key] === undefined || typeof values[key] === 'string')
    && DATE_FIELDS.every((key) => !values[key] || /^\d{4}-\d{2}-\d{2}$/.test(values[key] as string))
    && ['SI', 'NO', '', undefined].includes(values.requiereAccion as string | undefined);
}

/** Solo el FR-GC-26 tiene la sección de autorización Sí/No. */
export const requiresAuthorization = (action: ImprovementAction): boolean => formatOf(action) === 'mejora';

/** Estado al que pasa la acción cuando Calidad aprueba la revisión. */
export const statusAfterReview = (action: ImprovementAction): ActionStatus =>
  requiresAuthorization(action) ? 'pendiente_autorizacion' : 'en_implementacion';

/** Correctiva marcada con "No requiere acción correctiva": solo se da seguimiento a la corrección inmediata. */
export const isCorrectionOnly = (action: ImprovementAction): boolean =>
  formatOf(action) === 'correctiva' && formatData(action).requiereAccion === 'NO';

/** El contenido ya no se edita directamente: los cambios van por solicitud. */
export const isContentLocked = (action: ImprovementAction): boolean =>
  action.section4.decision === 'SI' || Boolean(action.section4.signature)
  || !['borrador', 'en_correccion', 'enviado_revision', 'pendiente_autorizacion'].includes(action.status);

/** Campos del formato que faltan para poder enviar la acción a revisión. */
export function missingForReview(action: ImprovementAction): string[] {
  const data = formatData(action);
  const required: Array<[string, string | undefined]> = {
    mejora: (): Array<[string, string | undefined]> => [
      ['Descripción de la situación actual', action.section1.description],
      ['Situación propuesta o deseada', action.section2.description],
      ['Beneficios a obtener', action.section3.benefitsSummaryText],
    ],
    preventiva: (): Array<[string, string | undefined]> => [
      ['Causa potencial o motivo de la acción', action.section1.description],
      ['Acción a tomar', action.section2.description],
      ['Responsable', data.responsable],
      ['Fecha de inicio', data.fechaInicio],
      ['Fecha compromiso', data.fechaCompromiso],
    ],
    correctiva: (): Array<[string, string | undefined]> => [
      ['Motivo de la acción', data.motivo],
      ['Descripción del problema', action.section1.description],
      ['Detectó / Auditor', data.detectadoPor],
      ['Auditado / Responsable del área', data.auditado],
      ['Corrección inmediata', data.correccionInmediata],
      ['Fecha de la corrección inmediata', data.fechaCorreccion],
      ['¿Requiere una acción correctiva?', data.requiereAccion],
      ...(data.requiereAccion === 'NO' ? [['Justificación', data.justificacion] as [string, string | undefined]] : []),
      ...(data.requiereAccion === 'SI' ? [['Causa raíz del problema', data.causaRaiz] as [string, string | undefined]] : []),
    ],
  }[formatOf(action)]();
  return required.filter(([, value]) => !value?.trim()).map(([label]) => label);
}

interface ChangeableSection {
  /** Texto con el que empieza `affectedSection` en la solicitud de cambio. */
  key: string;
  label: string;
  formats: FormatId[];
  get: (action: ImprovementAction) => string;
  set: (action: ImprovementAction, value: string) => void;
}

const customSection = (key: string, field: keyof FormatData): ChangeableSection => ({
  key,
  label: key,
  formats: ['correctiva'],
  get: (a) => formatData(a)[field] ?? '',
  set: (a, value) => { a.customData = { ...a.customData, [field]: value }; },
});

const description = (label: string, formats: FormatId[]): ChangeableSection => ({
  key: '1.0', label, formats,
  get: (a) => a.section1.description,
  set: (a, value) => { a.section1.description = value; },
});
const proposal = (label: string, formats: FormatId[]): ChangeableSection => ({
  key: '2.0', label, formats,
  get: (a) => a.section2.description,
  set: (a, value) => { a.section2.description = value; },
});

const CHANGEABLE_SECTIONS: ChangeableSection[] = [
  description('1.0 Descripción de la situación actual', ['mejora']),
  description('1.0 Causa potencial o motivo de la acción', ['preventiva']),
  description('1.0 Descripción del problema', ['correctiva']),
  proposal('2.0 Situación propuesta o deseada', ['mejora']),
  proposal('2.0 Acción a tomar', ['preventiva']),
  {
    key: '3.0', label: '3.0 Beneficios a obtener', formats: ['mejora'],
    get: (a) => a.section3.benefitsSummaryText,
    set: (a, value) => { a.section3.benefitsSummaryText = value; },
  },
  customSection('Motivo de la acción', 'motivo'),
  customSection('Corrección inmediata', 'correccionInmediata'),
  customSection('Causa raíz', 'causaRaiz'),
];

export const changeableSections = (action: ImprovementAction): ChangeableSection[] =>
  CHANGEABLE_SECTIONS.filter((s) => s.formats.includes(formatOf(action)));

/** Aplica el valor de una solicitud de cambio aprobada. */
export function applyChangedSection(action: ImprovementAction, affectedSection: string, value: string): void {
  CHANGEABLE_SECTIONS.find((s) => affectedSection.startsWith(s.key))?.set(action, value);
}

/** Datos de una fila de la bitácora. Con actividades registradas, mandan sus responsables y fechas. */
export function preventiveSchedule(action: ImprovementAction) {
  const data = formatData(action);
  const { activities } = action.section5;
  const dates = (key: 'plannedStartDate' | 'plannedEndDate') => activities.map((t) => t[key]).filter(Boolean).sort();
  return {
    responsible: [...new Set(activities.map((t) => t.responsible))].join(', ') || data.responsable || '',
    startDate: dates('plannedStartDate')[0] ?? data.fechaInicio ?? '',
    dueDate: dates('plannedEndDate').at(-1) ?? data.fechaCompromiso ?? '',
    closedAt: action.section5.implementationSignature?.signedAt ?? action.section6?.verifierSignature?.signedAt,
  };
}

/** Fecha "2026-03-24" como "24/03/2026", sin que la zona horaria la cambie de día. */
export const formatDay = (value?: string): string => (value ? value.slice(0, 10).split('-').reverse().join('/') : '');
/** Momento de una firma, en el día de Ecuador. */
export const formatSignedDay = (value?: string): string =>
  value ? new Date(value).toLocaleDateString('es-EC', { timeZone: 'America/Guayaquil', day: '2-digit', month: '2-digit', year: 'numeric' }) : '';
