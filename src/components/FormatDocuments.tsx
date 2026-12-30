import React, { useState } from 'react';
import { ElectronicSignature, ImprovementAction } from '../types';
import { db } from '../services/db';
import { formatData, formatDay, formatOf, formatSignedDay, preventiveSchedule } from '../services/actionFormats';

/** Los impresos no llevan sello: en el espacio de firma va el nombre de quien firmó. En pantalla se avisa si falta. */
const Pending: React.FC<{ signature?: ElectronicSignature }> = ({ signature }) =>
  signature ? null : <span className="text-[10px] text-slate-500 italic print:hidden"> Pendiente de firma</span>;

const Logo: React.FC = () => <img src="/assets/logo-carso.png" alt="Carso Infraestructura y Construcción" className="w-40" />;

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

const MIN_IMPROVEMENT_ROWS = 3;

/** FR-GC-26 */
export const ImprovementDocument: React.FC<{ action: ImprovementAction }> = ({ action }) => {
  const { section1, section4, section6 } = action;
  const { activities } = action.section5;
  const band = 'bg-[#FFFF99] border-y border-slate-900 px-2 py-1 font-bold break-after-avoid';
  const text = 'px-2 py-1 whitespace-pre-wrap text-justify';
  const cell = 'border border-slate-900 px-1.5 py-1 align-top';
  const annex = '(Anexar hojas en caso de ser necesario)';
  const signer = (label: string, name: string | undefined, signature: ElectronicSignature | undefined) => (
    <div className="grid grid-cols-2 border-t border-slate-900 min-h-10 break-inside-avoid">
      <div className="px-2 py-1 border-r border-slate-900">{label} <strong className="uppercase">{name}</strong></div>
      <div className="px-2 py-1">Firma: <strong className="uppercase">{signature?.userName}</strong><Pending signature={signature} /></div>
    </div>
  );
  return (
    <div className="max-w-[850px] mx-auto bg-white p-6 sm:p-10 shadow-lg border border-slate-300 print:shadow-none print:border-none print:p-0 print:max-w-none text-[11px] leading-snug text-slate-900 font-[Arial,sans-serif]">
      <div className="border-2 border-slate-900">
        <div className="grid grid-cols-10">
          <div className="col-span-3 p-2 border-r border-slate-900 flex items-center"><Logo /></div>
          <div className="col-span-7">
            <h1 className="py-3 text-center text-lg font-black border-b border-slate-900">ACCION DE MEJORA</h1>
            <div className="grid grid-cols-3">
              <div className="col-span-2 px-2 py-1 border-r border-slate-900">
                <strong>PROCESO(S):</strong>{' '}
                {[action.process, ...section1.relatedProcesses.filter((p) => p !== action.process)].join(', ')}
              </div>
              <div className="px-2 py-1"><strong>FOLIO:</strong> {action.folio}</div>
            </div>
          </div>
        </div>

        <div className={`${band} flex justify-between gap-4 mt-1.5`}>
          <span>1.0.- DESCRIPCION DE LA SITUACIÓN ACTUAL {annex}</span>
          <span className="shrink-0">FECHA: <span className="font-normal">{section1.date}</span></span>
        </div>
        <p className={`${text} min-h-16`}>{section1.description}</p>
        {signer('Propone Acción:', section1.proponentName, section1.signature)}

        <div className={band}>2.0.- SITUACIÓN PROPUESTA O DESEADA {annex}</div>
        <p className={`${text} min-h-16`}>{action.section2.description}</p>

        <div className={band}>3.0.- BENEFICIOS A OBTENER {annex}</div>
        <p className={`${text} min-h-14`}>{action.section3.benefitsSummaryText}</p>

        <div className={`${band} flex justify-between gap-4`}>
          <span>4.0.- AUTORIZACIÓN DE LA ACCIÓN DE MEJORA<br />¿POR QUÉ?</span>
          <span className="pr-10"><YesNo value={section4.decision ? section4.decision === 'SI' : undefined} /></span>
        </div>
        <p className={`${text} min-h-14`}>{section4.whyJustification}</p>
        {signer('Autorizo:', section4.authorizerName, section4.signature)}

        <div className={band}>5.0.- IMPLEMENTACIÓN DE LA ACCIÓN {annex}</div>
        <table className="w-full border-collapse my-1.5">
          <thead>
            <tr>
              <th className={`${cell} w-9 font-normal`}>No.</th>
              <th className={`${cell} text-left font-normal`}>Actividad</th>
              <th className={`${cell} w-36 font-normal`}>Responsable</th>
              <th className={`${cell} w-24 font-normal`}>Fecha</th>
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: Math.max(MIN_IMPROVEMENT_ROWS, activities.length) }, (_, i) => (
              <tr key={i} className="h-6 break-inside-avoid">
                <td className={`${cell} text-center`}>{activities[i] && i + 1}</td>
                <td className={cell}>{activities[i]?.activity}</td>
                <td className={cell}>{activities[i]?.responsible}</td>
                <td className={`${cell} text-center`}>{formatDay(activities[i]?.plannedEndDate)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="break-inside-avoid">
          <div className={band}>6.0.- EVALUACIÓN DE LA EFECTIVIDAD DE LA ACCIÓN DE MEJORA {annex}</div>
          <p className={`${text} min-h-12`}>{section6 && `${section6.result}. ${section6.description}`}</p>
          <div className="grid grid-cols-3 border-t border-slate-900">
            <div className="col-span-2 px-2 py-1 border-r border-slate-900 min-h-10">
              VERIFICO: NOMBRE Y FIRMA <strong className="uppercase">{section6?.verifierSignature?.userName}</strong>
              <Pending signature={section6?.verifierSignature} />
            </div>
            <div className="px-2 py-1">FECHA {section6?.verifierSignature && section6.evaluationDate}</div>
          </div>
        </div>
      </div>
      <div className="flex justify-between mt-1"><span>{action.documentCode}</span><span>{action.documentRevision}</span></div>
    </div>
  );
};

/** FR-GC-07 */
export const CorrectiveDocument: React.FC<{ action: ImprovementAction }> = ({ action }) => {
  const data = formatData(action);
  const { activities } = action.section5;
  const cell = 'border border-slate-900 px-1.5 py-0.5';
  const block = 'border-x border-b border-slate-900 px-2 py-1 space-y-1 break-inside-avoid';
  return (
    <div className="max-w-[850px] mx-auto bg-white p-6 sm:p-10 shadow-lg border border-slate-300 print:shadow-none print:border-none print:p-0 print:max-w-none text-[11px] leading-snug text-slate-900 font-[Arial,sans-serif]">
      <div className="grid grid-cols-4 border border-slate-900">
        <div className="p-2 border-r border-slate-900"><Logo /></div>
        <h1 className="col-span-3 flex items-center justify-center text-lg font-black">ACCIÓN CORRECTIVA</h1>
      </div>

      <div className="border border-slate-900 mt-1.5 px-2 py-1 space-y-1">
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
          <div><strong>Detectó / Auditor:</strong> {data.detectadoPor || action.section1.proponentName}<Pending signature={action.section1.signature} /></div>
          <div>
            <strong>Auditado/Responsable del Área:</strong> {data.auditado}
            {data.auditadoUserId && <Pending signature={action.auditeeSignature} />}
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
              <div><strong>Validó:</strong> {followUp?.signature?.userName}</div>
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
        <div className="col-span-2 px-2 py-1 flex items-center justify-between gap-2">
          <div className="space-y-1">
            <div><strong>Fecha:</strong> {formatSignedDay(action.section6?.verifierSignature?.signedAt)}</div>
            <div><strong>VALIDÓ:</strong> {action.section6?.verifierSignature?.userName}</div>
          </div>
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
  // La hoja original trae 15 filas: se completa con filas vacías sin pasar a otra página.
  const lines = rows.reduce((sum, a) => sum + Math.max(
    2, Math.ceil(a.section1.description.length / 24), Math.ceil(a.section2.description.length / 30),
    Math.ceil((a.section6?.description.length ?? 0) / 26)), 0);
  const blankRows = Math.max(0, Math.floor((30 - lines) / 2));
  const cell = 'border border-slate-900 px-1.5 py-1 align-top';
  return (
    <div className="bg-white p-6 shadow-lg border border-slate-300 print:shadow-none print:border-none print:p-0 text-[10px] leading-snug text-slate-900 font-[Arial,sans-serif] overflow-x-auto print:overflow-visible">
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
          {Array.from({ length: blankRows }, (_, i) => (
            <tr key={`vacia-${i}`} className="h-9 break-inside-avoid">
              {Array.from({ length: 11 }, (_, j) => <td key={j} className={cell} />)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};
