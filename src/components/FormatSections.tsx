import React, { useState } from 'react';
import { ElectronicSignature, ImprovementAction, User } from '../types';
import { SignatureRequestBody, db } from '../services/db';
import { formatData, formatDay, formatSignedDay, preventiveSchedule } from '../services/actionFormats';
import { Field, FormatSection, ReadValue, YesNoField } from './FormFields';
import { SignatureStamp } from './SignatureStamp';

type SignStage = (
  stage: ElectronicSignature['stage'],
  title: string,
  decision: ElectronicSignature['decision'],
  summary: string,
  followUp?: SignatureRequestBody['followUp'],
) => void;

interface SectionsProps {
  action: ImprovementAction;
  currentUser: User;
  isReadOnly: boolean;
  onSign: SignStage;
}

interface SignatureLineProps {
  label: string;
  name?: string;
  signature?: ElectronicSignature;
  canSign: boolean;
  onSign: () => void;
  pendingText?: string;
}

const SignatureLine: React.FC<SignatureLineProps> = ({ label, name, signature, canSign, onSign, pendingText = 'Pendiente de firma' }) => (
  <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-200">
    <div className="text-xs">
      <div className="text-slate-500">{label}</div>
      <div className="font-bold text-slate-900 uppercase">{name || 'Sin registrar'}</div>
    </div>
    {signature ? (
      <SignatureStamp signature={signature} signerName={signature.userName} stageName={label} />
    ) : canSign ? (
      <button
        onClick={onSign}
        className="px-4 py-2 text-xs font-bold text-white bg-slate-900 hover:bg-slate-800 rounded-lg shadow-xs cursor-pointer"
      >
        Firmar
      </button>
    ) : (
      <span className="text-xs text-slate-500 italic">{pendingText}</span>
    )}
  </div>
);

/** Datos que se llenaron con la plantilla general, antes de que el tipo tuviera su propio formato. */
const EarlierTemplateData: React.FC<{ action: ImprovementAction; includeProposal: boolean }> = ({ action, includeProposal }) => {
  const proposal = includeProposal ? action.section2.description : '';
  const benefits = [
    action.section3.benefitsSummaryText,
    ...action.section3.items.map((b) => `• ${b.description} (${b.indicator}: ${b.expectedValue} ${b.unit})`),
  ].filter(Boolean).join('\n');
  const authorization = action.section4.signature
    ? `${action.section4.decision} · ${action.section4.authorizerName}: ${action.section4.whyJustification}` : '';
  if (!proposal && !benefits && !authorization) return null;
  return (
    <details className="p-4 bg-white border border-slate-200 rounded-xl text-xs">
      <summary className="font-bold text-slate-700 cursor-pointer">Datos registrados con la plantilla anterior</summary>
      <div className="space-y-3 mt-3">
        {proposal && <ReadValue label="Situación propuesta" value={proposal} />}
        {benefits && <ReadValue label="Beneficios" value={benefits} />}
        {authorization && <ReadValue label="Autorización" value={authorization} />}
      </div>
    </details>
  );
};

export const PreventiveSections: React.FC<SectionsProps> = ({ action, currentUser, isReadOnly, onSign }) => {
  const schedule = preventiveSchedule(action);
  return (
    <>
      <FormatSection title="Fila de la bitácora de acciones preventivas" aside={`Fecha: ${action.section1.date}`}>
        <ReadValue label="Causa potencial o motivo de la acción" value={action.section1.description} />
        <ReadValue label="Acción a tomar" value={action.section2.description} />
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          <ReadValue label="Responsable" value={schedule.responsible} />
          <ReadValue label="Fecha de inicio" value={formatDay(schedule.startDate)} />
          <ReadValue label="% Avance" value={`${action.section5.generalProgress}%`} />
          <ReadValue label="Fecha compromiso" value={formatDay(schedule.dueDate)} />
          <ReadValue label="Fecha de cierre" value={formatSignedDay(schedule.closedAt)} />
        </div>
        <SignatureLine
          label="Registró" name={action.section1.proponentName} signature={action.section1.signature}
          canSign={!isReadOnly && db.canSignStage(action, 'propuesta', currentUser).allowed}
          onSign={() => onSign('propuesta', 'Registro de Acción Preventiva', 'Propuesta', action.section1.description)}
        />
      </FormatSection>
      <EarlierTemplateData action={action} includeProposal={false} />
    </>
  );
};

/** Formulario de un bloque "Evaluación y seguimiento"; se guarda al firmarlo. */
const FollowUpForm: React.FC<{ onValidate: (followUp: NonNullable<SignatureRequestBody['followUp']>) => void }> = ({ onValidate }) => {
  const [description, setDescription] = useState('');
  const [evidence, setEvidence] = useState('');
  const [complies, setComplies] = useState<boolean | null>(null);
  return (
    <div className="space-y-4">
      <Field label="Evaluación y seguimiento" required rows={3} value={description} onChange={setDescription} />
      <Field label="Evidencia de seguimiento: nombre o enlace del documento" value={evidence} onChange={setEvidence} />
      <YesNoField label="Cumple" value={complies} onChange={setComplies} />
      <button
        onClick={() => onValidate({ description: description.trim(), evidence: evidence.trim(), complies: complies! })}
        disabled={!description.trim() || complies === null}
        className="px-4 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 rounded-lg shadow-xs cursor-pointer disabled:cursor-not-allowed"
      >
        Validar y firmar
      </button>
    </div>
  );
};

export const CorrectiveSections: React.FC<SectionsProps> = ({ action, currentUser, isReadOnly, onSign }) => {
  const data = formatData(action);
  const canSign = (stage: ElectronicSignature['stage']) => !isReadOnly && db.canSignStage(action, stage, currentUser).allowed;
  const detectedBy = data.detectadoPor || action.section1.proponentName;
  return (
    <>
      <FormatSection title="Descripción del problema, problema potencial o no conformidad" aside={`Fecha: ${action.section1.date}`}>
        <ReadValue label="Motivo de la acción" value={data.motivo} />
        <ReadValue label="Descripción" value={action.section1.description} />
        <SignatureLine
          label="Detectó / Auditor" name={detectedBy} signature={action.section1.signature} canSign={canSign('propuesta')}
          onSign={() => onSign('propuesta', 'Detectó / Auditor', 'Propuesta', action.section1.description)}
        />
        <SignatureLine
          label="Auditado / Responsable del área" name={data.auditado} signature={action.auditeeSignature}
          canSign={canSign('auditado')}
          onSign={() => onSign('auditado', 'Auditado / Responsable del Área', 'Enterado', action.section1.description)}
          pendingText={data.auditadoUserId ? 'Firma al enviarse a revisión' : 'Sin firma en el sistema'}
        />
      </FormatSection>

      <FormatSection title="Corrección inmediata" aside={data.fechaCorreccion && `Fecha: ${formatDay(data.fechaCorreccion)}`}>
        <ReadValue value={data.correccionInmediata} />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <ReadValue
            label="¿Requiere una acción correctiva?"
            value={data.requiereAccion === 'NO' ? 'No. Se da seguimiento a la implementación de la corrección.' : data.requiereAccion && 'Sí'}
          />
          <ReadValue label="Justificación" value={data.justificacion} />
        </div>
      </FormatSection>

      {data.requiereAccion !== 'NO' && (
        <FormatSection title="Causa raíz del problema">
          <ReadValue value={data.causaRaiz} />
          <ReadValue label="Resultado del análisis" value={data.causaRaizAnexo} />
        </FormatSection>
      )}

      <EarlierTemplateData action={action} includeProposal />

      {([1, 2] as const).map((position) => {
        const followUp = action.followUps?.find((f) => f.position === position);
        const stage = `seguimiento_${position}` as const;
        const title = `Evaluación y seguimiento ${position}`;
        if (!followUp && !canSign(stage)) {
          return position === 1 || action.followUps?.length ? (
            <FormatSection key={position} title={title}>
              <p className="text-xs text-slate-500">
                Se registra durante la implementación o al concluirla, por quien valida la efectividad.
              </p>
            </FormatSection>
          ) : null;
        }
        return (
          <FormatSection key={position} title={title} aside={followUp && `Cumple: ${followUp.complies ? 'SÍ' : 'NO'}`}>
            {followUp ? (
              <>
                <ReadValue value={followUp.description} />
                <ReadValue label="Evidencia de seguimiento" value={followUp.evidence} />
                <SignatureLine
                  label="Validó" name={followUp.signature?.userName} signature={followUp.signature}
                  canSign={false} onSign={() => {}}
                />
              </>
            ) : (
              <FollowUpForm
                onValidate={(value) => onSign(
                  stage, title, value.complies ? 'Seguimiento: Cumple' : 'Seguimiento: No cumple', value.description, value)}
              />
            )}
          </FormatSection>
        );
      })}
    </>
  );
};
