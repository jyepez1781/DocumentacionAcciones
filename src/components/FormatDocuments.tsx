import React, { useState } from 'react';
import { ElectronicSignature, ImprovementAction } from '../types';
import { db } from '../services/db';
import { formatData, formatDay, formatOf, formatSignedDay, preventiveSchedule } from '../services/actionFormats';
import { SignatureStamp } from './SignatureStamp';

/** Firma en un formato impreso: el sello solo aparece si alguien firmó. */
export const PrintedSignature: React.FC<{ signature?: ElectronicSignature; stageName: string }> = ({ signature, stageName }) =>
  signature
    ? <SignatureStamp signature={signature} signerName={signature.userName} stageName={stageName} />
    : <span className="text-[10px] text-slate-500 italic print:hidden">Pendiente de firma</span>;

const Logo: React.FC = () => (
  <div className="w-40">
    <div className="text-2xl font-black text-[#E85D04] tracking-tight uppercase leading-none">carso</div>
    <div className="bg-[#1A1A1A] text-white text-[7.5px] font-bold px-1.5 py-0.5 mt-1 uppercase text-center">
      INFRAESTRUCTURA Y CONSTRUCCION S.A.
    </div>
  </div>
);

const Box: React.FC<{ checked: boolean; label: string }> = ({ checked, label }) => (
  <span className="inline-flex items-center gap-1.5 font-bold">
    {label}
    <span className="w-4 h-4 border border-slate-900 bg-white inline-flex items-center justify-center">{checked ? 'X' : ''}</span>
  </span>
);

const YesNo: React.FC<{ value?: boolean }> = ({ value }) => (
  <span className="inline-flex gap-5"><Box label="SI" checked={value === true} /><Box label="NO" checked={value === false} /></span>
);

const Heading: React.FC<{ title: string; date?: string }> = ({ title, date }) => (
  <div className="flex justify-between gap-4 font-bold">
    <span>{title}</span>
    <span className="shrink-0">Fecha: <span className="font-normal">{date || '____________'}</span></span>
  </div>
);

const MIN_ACTIVITY_ROWS = 7;

/** FR-GC-07 */
export const CorrectiveDocument: React.FC<{ action: ImprovementAction }> = ({ action }) => {
  const data = formatData(action);
  const { activities } = action.section5;
  const cell = 'border border-slate-900 px-1.5 py-1';
  const block = 'border-x border-b border-slate-900 p-2 space-y-2 break-inside-avoid';
  return (
    <div className="max-w-[850px] mx-auto bg-white p-6 sm:p-10 shadow-lg border border-slate-300 print:shadow-none print:border-none print:p-0 print:max-w-none text-[11px] text-slate-900">
      <div className="grid grid-cols-4 border border-slate-900">
        <div className="p-3 border-r border-slate-900"><Logo /></div>
        <h1 className="col-span-3 flex items-center justify-center text-lg font-black">ACCIÓN CORRECTIVA</h1>
      </div>

      <div className="border border-slate-900 mt-2 p-2 space-y-1.5">
        <div className="text-right"><strong>Folio:</strong> {action.folio}</div>
        <div className="flex justify-between gap-6">
          <span><strong>Motivo de la Acción:</strong> {data.motivo}</span>
          <span><strong>Proceso:</strong> {action.process}</span>
        </div>
      </div>

      <div className={block}>
        <Heading title="DESCRIPCIÓN DEL PROBLEMA, PROBLEMA POTENCIAL O NO CONFORMIDAD" date={action.section1.date} />
        <p className="whitespace-pre-wrap min-h-12">{action.section1.description}</p>
        <div className="grid grid-cols-2 gap-4">
          <div className="space-y-1">
            <div><strong>Detectó / Auditor:</strong> {data.detectadoPor || action.section1.proponentName}</div>
            <PrintedSignature signature={action.section1.signature} stageName="Detectó / Auditor" />
          </div>
          <div className="space-y-1">
            <div><strong>Auditado/Responsable del Área:</strong> {data.auditado}</div>
            {(data.auditadoUserId || action.auditeeSignature)
              && <PrintedSignature signature={action.auditeeSignature} stageName="Auditado" />}
          </div>
        </div>
      </div>

      <div className={block}>
        <Heading title="CORRECCIÓN INMEDIATA" date={formatDay(data.fechaCorreccion)} />
        <p className="whitespace-pre-wrap min-h-10">{data.correccionInmediata}</p>
      </div>
      <div className="border-x border-b border-slate-900 px-2 py-1 flex flex-wrap items-center gap-x-5 gap-y-1">
        <span>¿Requiere una acción correctiva?</span>
        <YesNo value={data.requiereAccion ? data.requiereAccion === 'SI' : undefined} />
        <span className="text-[9px]">En caso que tache en No, dar seguimiento a la implementación de la corrección</span>
      </div>
      <div className="border-x border-b border-slate-900 flex">
        <div className="w-28 shrink-0 bg-[#FFFF99] border-r border-slate-900 p-1.5 font-bold text-center">Justificación</div>
        <p className="p-1.5 whitespace-pre-wrap">{data.justificacion}</p>
      </div>

      <div className={block}>
        <div className="font-bold">CAUSA RAÍZ DEL PROBLEMA (Anexar Resultado de Análisis e Incluir todas las causas raíces encontradas)</div>
        <p className="whitespace-pre-wrap min-h-12">{data.causaRaiz}</p>
        {data.causaRaizAnexo && <p><strong>Anexo:</strong> {data.causaRaizAnexo}</p>}
      </div>

      <table className="w-full border-collapse mt-1">
        <thead>
          <tr className="bg-[#FFFF99]">
            <th className={cell} colSpan={2}>ACTIVIDADES</th>
            <th className={`${cell} w-44`}>RESPONSABLE</th>
            <th className={`${cell} w-36`}>FECHA COMPROMISO</th>
          </tr>
        </thead>
        <tbody>
          {Array.from({ length: Math.max(MIN_ACTIVITY_ROWS, activities.length) }, (_, i) => (
            <tr key={i} className="break-inside-avoid">
              <td className={`${cell} w-8 text-center font-bold`}>{i + 1}</td>
              <td className={cell}>{activities[i]?.activity}</td>
              <td className={cell}>{activities[i]?.responsible}</td>
              <td className={`${cell} text-center`}>{formatDay(activities[i]?.plannedEndDate)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      {[1, 2].map((position) => {
        const followUp = action.followUps?.find((f) => f.position === position);
        return (
          <div key={position} className={block}>
            <Heading title="EVALUACIÓN Y SEGUIMIENTO (Anexar Evidencia de Seguimiento):" date={formatSignedDay(followUp?.signature?.signedAt)} />
            <p className="whitespace-pre-wrap min-h-6">{followUp?.description}</p>
            {followUp?.evidence && <p><strong>Evidencia:</strong> {followUp.evidence}</p>}
            <div className="flex items-end justify-between gap-4">
              <div className="space-y-1">
                <div><strong>Validó:</strong> {followUp?.signature?.userName}</div>
                {followUp && <PrintedSignature signature={followUp.signature} stageName="Validó" />}
              </div>
              <div className="text-center space-y-1"><div className="font-bold">CUMPLE</div><YesNo value={followUp?.complies} /></div>
            </div>
          </div>
        );
      })}

      <div className="border-x border-b border-slate-900 bg-[#FFFF99] grid grid-cols-4 break-inside-avoid">
        <div className="p-2 border-r border-slate-900 text-center space-y-1.5">
          <div className="font-bold">EFECTIVA</div>
          <YesNo value={action.section6 ? action.section6.result === 'Efectiva' : undefined} />
        </div>
        <div className="p-2 border-r border-slate-900 text-center space-y-1.5">
          <div className="font-bold">NO CONFORMIDAD CERRADA</div>
          <YesNo value={action.section6?.nonConformityClosed} />
        </div>
        <div className="col-span-2 p-2 space-y-1">
          <div><strong>Fecha:</strong> {formatSignedDay(action.section6?.verifierSignature?.signedAt)}</div>
          <div><strong>VALIDÓ:</strong> {action.section6?.verifierSignature?.userName}</div>
          {action.section6?.verifierSignature && <PrintedSignature signature={action.section6.verifierSignature} stageName="Validó" />}
        </div>
      </div>
      <div className="flex justify-between font-bold mt-1"><span>{action.documentRevision}</span><span>{action.documentCode}</span></div>
    </div>
  );
};

/** FR-GC-25: una fila por cada acción preventiva que el usuario puede ver. */
export const PreventiveLog: React.FC = () => {
  const [year, setYear] = useState('');
  const meta = db.getActionTypeMeta('preventiva');
  const all = db.getVisibleActionsForUser(db.getActions(), db.getCurrentUser())
    .filter((a) => formatOf(a) === 'preventiva')
    .sort((a, b) => a.folio.localeCompare(b.folio));
  const yearOf = (a: ImprovementAction) => formatSignedDay(a.createdAt).slice(-4);
  const years = [...new Set(all.map(yearOf))].sort().reverse();
  const rows = all.filter((a) => !year || yearOf(a) === year);
  const cell = 'border border-slate-900 px-1.5 py-1.5 align-top';
  return (
    <div className="bg-white p-6 shadow-lg border border-slate-300 print:shadow-none print:border-none print:p-0 text-[10px] text-slate-900 overflow-x-auto print:overflow-visible">
      <style>{'@media print { @page { size: letter landscape; margin: 10mm; } }'}</style>
      <label className="flex items-center gap-2 mb-4 text-xs font-semibold print:hidden">
        Año
        <select value={year} onChange={(e) => setYear(e.target.value)} className="px-2 py-1 border border-slate-300 rounded bg-white">
          <option value="">Todos</option>
          {years.map((y) => <option key={y}>{y}</option>)}
        </select>
      </label>
      <div className="flex items-center justify-between mb-3">
        <Logo />
        <h1 className="text-base font-black">BITÁCORA DE ACCIONES PREVENTIVAS</h1>
        <div className="text-right"><div>{meta.documentCode}</div><div className="mt-2">{meta.documentRevision}</div></div>
      </div>
      <table className="w-full border-collapse">
        <thead>
          <tr className="bg-[#17375E] text-white">
            {['Referencia', 'Causa Potencial o Motivo de la Acción', 'Proceso', 'Acción a Tomar', 'Responsable', 'Fecha de Inicio',
              '% Avance', 'Fecha Compromiso', 'Fecha de Cierre de la Acción', 'Evaluación de eficacia', 'Evaluó',
            ].map((title) => <th key={title} className={cell}>{title}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((a) => {
            const schedule = preventiveSchedule(a);
            const evaluation = a.section6?.verifierSignature ? a.section6 : undefined;
            return (
              <tr key={a.id} className="break-inside-avoid">
                <td className={`${cell} font-mono`}>{a.folio}</td>
                <td className={cell}>{a.section1.description}</td>
                <td className={cell}>{a.process}</td>
                <td className={cell}>{a.section2.description}</td>
                <td className={cell}>{schedule.responsible}</td>
                <td className={cell}>{formatDay(schedule.startDate)}</td>
                <td className={`${cell} text-center`}>{a.section5.generalProgress}%</td>
                <td className={cell}>{formatDay(schedule.dueDate)}</td>
                <td className={cell}>{formatSignedDay(schedule.closedAt)}</td>
                <td className={cell}>{evaluation && `${evaluation.result}. ${evaluation.description}`}</td>
                <td className={cell}>{evaluation?.verifierName}</td>
              </tr>
            );
          })}
          {rows.length === 0 && <tr><td colSpan={11} className={`${cell} text-center`}>No hay acciones preventivas.</td></tr>}
        </tbody>
      </table>
    </div>
  );
};
