import React from 'react';
import { Printer, Download, ArrowLeft, Shield, CheckCircle, FileText } from 'lucide-react';
import { ImprovementAction } from '../types';
import { db } from '../services/db';
import { formatDay, formatOf } from '../services/actionFormats';
import { CorrectiveDocument, PreventiveLog, PrintedSignature } from './FormatDocuments';

interface OfficialDocumentViewProps {
  action: ImprovementAction;
  onBack?: () => void;
}

export const OfficialDocumentView: React.FC<OfficialDocumentViewProps> = ({
  action,
  onBack,
}) => {
  const actionTypeMeta = db.getActionTypeMeta(action);
  const format = formatOf(action);
  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="space-y-6">
      {/* Top action bar (hidden on print) */}
      <div className="flex flex-wrap items-center justify-between gap-4 p-4 bg-white border border-slate-200 rounded-xl shadow-xs print:hidden">
        <div className="flex items-center gap-3">
          {onBack && (
            <button
              onClick={onBack}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Volver a la ficha</span>
            </button>
          )}
          <div>
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <FileText className="w-4 h-4 text-orange-600" />
              {format === 'preventiva' ? `Bitácora de Acciones Preventivas: ${actionTypeMeta.documentCode}` : `Formato Oficial: ${action.documentCode} - ${action.folio}`}
            </h2>
            <p className="text-xs text-slate-500">
              {format === 'preventiva' ? 'Todas las acciones preventivas a las que tiene acceso' : 'Vista para imprimir'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={handlePrint}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg shadow-xs transition-colors"
          >
            <Printer className="w-4 h-4" />
            <span>Imprimir Formato Oficial</span>
          </button>
        </div>
      </div>

      {/* Legal & Security Banner (hidden on print) */}
      <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-800 flex items-center justify-between gap-3 print:hidden">
        <div className="flex items-center gap-2">
          <Shield className="w-4 h-4 text-amber-600 shrink-0" />
          <span>
            <strong>Aviso de Cumplimiento:</strong> Este documento digital incorpora sellos de firma electrónica y marcas de integridad. Conforme a las directrices de la organización, el mecanismo de firma está sujeto a validación por las áreas Legal, Cumplimiento y Seguridad de la Información.
          </span>
        </div>
        <span className="text-[11px] font-mono shrink-0 bg-white px-2 py-0.5 rounded border border-amber-200 text-amber-900">
          Código: {action.documentCode} {action.documentRevision}
        </span>
      </div>

      {/* OFFICIAL DOCUMENT CONTAINER (replicates the PDF) */}
      {format === 'preventiva' && <PreventiveLog />}
      {format === 'correctiva' && <CorrectiveDocument action={action} />}
      {format === 'mejora' && <div className="max-w-[850px] mx-auto bg-white p-6 sm:p-10 shadow-lg border border-slate-300 print:shadow-none print:border-none print:p-0 print:m-0 print:max-w-none text-slate-900 font-sans text-xs">
        
        {/* ================= PAGE 1 ================= */}
        <div className="min-h-[1050px] border-2 border-slate-900 p-0 flex flex-col justify-between print:min-h-0 print:break-after-page">
          <div>
            {/* Header Box: Carso Logo + Title + Folio */}
            <div className="grid grid-cols-12 border-b-2 border-slate-900">
              
              {/* Logo Carso */}
              <div className="col-span-4 p-3 border-r-2 border-slate-900 flex flex-col justify-center items-start">
                <div className="text-2xl font-black text-[#E85D04] tracking-tight uppercase leading-none">
                  carso
                </div>
                <div className="w-full bg-[#1A1A1A] text-white text-[7.5px] font-bold px-1.5 py-0.5 mt-1 tracking-wider uppercase text-center">
                  INFRAESTRUCTURA Y CONSTRUCCION S.A.
                </div>
              </div>

              {/* Title & Process */}
              <div className="col-span-5 p-2 text-center flex flex-col justify-center border-r-2 border-slate-900">
                <h1 className="text-base font-black tracking-wide uppercase text-slate-900">
                  {actionTypeMeta.name.toUpperCase()}
                </h1>
                <div className="mt-1 text-left">
                  <span className="font-bold text-[10px] block text-slate-700">PROCESO(S):</span>
                  <span className="font-bold text-[11px] text-slate-900 uppercase">
                    {[action.process, ...action.section1.relatedProcesses.filter((p) => p !== action.process)].join(', ')}
                  </span>
                </div>
              </div>

              {/* Folio */}
              <div className="col-span-3 p-2 flex flex-col justify-center bg-slate-50">
                <span className="font-bold text-[10px] text-slate-700">FOLIO:</span>
                <span className="text-sm font-extrabold text-slate-900 font-mono tracking-tight">
                  {action.folio}
                </span>
              </div>
            </div>

            {/* 1.0 DESCRIPCION DE LA SITUACIÓN ACTUAL */}
            <div className="border-b-2 border-slate-900">
              <div className="bg-[#FEF08A] px-2 py-1 font-bold text-[11px] flex items-center justify-between border-b border-slate-900">
                <span>1.0.- DESCRIPCION DE LA SITUACIÓN ACTUAL <span className="text-[9.5px] font-normal">(Anexar hojas en caso de ser necesario)</span></span>
                <span className="text-[10px] uppercase font-mono">
                  FECHA: {action.section1.date}
                </span>
              </div>
              <div className="p-2.5 text-[11px] leading-relaxed text-justify min-h-[75px]">
                {action.section1.description}
              </div>

              {/* Proponent & Signature block */}
              <div className="grid grid-cols-12 border-t border-slate-900 min-h-[60px]">
                <div className="col-span-6 p-2 border-r-2 border-slate-900 flex flex-col justify-between">
                  <span className="text-[10px] font-bold text-slate-700">Propone Acción:</span>
                  <span className="font-bold text-xs uppercase text-slate-900 mt-1">
                    {action.section1.proponentName}
                  </span>
                </div>
                <div className="col-span-6 p-1.5 flex items-center justify-between">
                  <span className="text-[10px] font-bold text-slate-700 self-start">Firma:</span>
                  <div className="ml-auto">
                    <PrintedSignature signature={action.section1.signature} stageName="Propuesta" />
                  </div>
                </div>
              </div>
            </div>

            {/* 2.0 SITUACIÓN PROPUESTA O DESEADA */}
            <div className="border-b-2 border-slate-900">
              <div className="bg-[#FEF08A] px-2 py-1 font-bold text-[11px] border-b border-slate-900">
                2.0.- SITUACIÓN PROPUESTA O DESEADA <span className="text-[9.5px] font-normal">(Anexar hojas en caso de ser necesario)</span>
              </div>
              <div className="p-2.5 text-[11px] leading-relaxed text-justify min-h-[85px]">
                {action.section2.description}
              </div>
            </div>

            {/* 3.0 BENEFICIOS A OBTENER */}
            <div className="border-b-2 border-slate-900">
              <div className="bg-[#FEF08A] px-2 py-1 font-bold text-[11px] border-b border-slate-900">
                3.0.- BENEFICIOS A OBTENER <span className="text-[9.5px] font-normal">(Anexar hojas en caso de ser necesario)</span>
              </div>
              <div className="p-2.5 text-[11px] leading-relaxed text-justify min-h-[65px]">
                {action.section3.benefitsSummaryText}
              </div>
            </div>

            {/* 4.0 AUTORIZACIÓN DE LA ACCIÓN DE MEJORA */}
            <div className="border-b-2 border-slate-900">
              <div className="bg-[#FEF08A] px-2 py-1 font-bold text-[11px] flex items-center justify-between border-b border-slate-900">
                <span>4.0.- AUTORIZACIÓN DE LA ACCIÓN DE MEJORA</span>
                
                {/* SI / NO checkboxes */}
                <div className="flex items-center gap-4 text-xs font-black">
                  <label className="flex items-center gap-1.5 cursor-default">
                    <span className={`w-4 h-4 border border-slate-900 flex items-center justify-center font-bold text-xs ${action.section4.decision === 'SI' ? 'bg-slate-900 text-white' : 'bg-white'}`}>
                      {action.section4.decision === 'SI' ? '✓' : ''}
                    </span>
                    <span>SI</span>
                  </label>
                  <label className="flex items-center gap-1.5 cursor-default">
                    <span className={`w-4 h-4 border border-slate-900 flex items-center justify-center font-bold text-xs ${action.section4.decision === 'NO' ? 'bg-slate-900 text-white' : 'bg-white'}`}>
                      {action.section4.decision === 'NO' ? '✓' : ''}
                    </span>
                    <span>NO</span>
                  </label>
                </div>
              </div>

              {/* ¿POR QUÉ? */}
              <div className="px-2 pt-1.5 font-bold text-[10px] text-slate-800">
                ¿POR QUÉ?
              </div>
              <div className="p-2.5 pt-1 text-[11px] leading-relaxed text-justify min-h-[70px]">
                {action.section4.whyJustification || '(Pendiente de registro de justificación por parte del autorizador)'}
              </div>

              {/* Authorizer & Signature block */}
              <div className="grid grid-cols-12 border-t border-slate-900 min-h-[60px]">
                <div className="col-span-6 p-2 border-r-2 border-slate-900 flex flex-col justify-between">
                  <span className="text-[10px] font-bold text-slate-700">Autorizo:</span>
                  <span className="font-bold text-xs uppercase text-slate-900 mt-1">
                    {action.section4.authorizerName}
                  </span>
                </div>
                <div className="col-span-6 p-1.5 flex items-center justify-between">
                  <span className="text-[10px] font-bold text-slate-700 self-start">Firma:</span>
                  <div className="ml-auto">
                    <PrintedSignature signature={action.section4.signature} stageName="Autorización" />
                  </div>
                </div>
              </div>
            </div>

            {/* 5.0 IMPLEMENTACIÓN DE LA ACCIÓN */}
            <div>
              <div className="bg-[#FEF08A] px-2 py-1 font-bold text-[11px] border-b border-slate-900">
                5.0.- IMPLEMENTACIÓN DE LA ACCIÓN <span className="text-[9.5px] font-normal">(Anexar hojas en caso de ser necesario)</span>
              </div>
              
              {/* Dynamic Activities Table (matching PDF format) */}
              <div className="w-full">
                <table className="w-full border-collapse text-[10.5px]">
                  <thead>
                    <tr className="border-b border-slate-900 bg-slate-50 font-bold">
                      <th className="w-10 p-1.5 text-center border-r border-slate-900">No.</th>
                      <th className="p-1.5 text-left border-r border-slate-900">Actividad</th>
                      <th className="w-40 p-1.5 text-center border-r border-slate-900">Responsable</th>
                      <th className="w-28 p-1.5 text-center">Fecha</th>
                    </tr>
                  </thead>
                  <tbody>
                    {action.section5.activities.map((act, index) => (
                      <tr key={act.id || index} className="border-b border-slate-900 last:border-b-0">
                        <td className="p-2 text-center font-bold border-r border-slate-900 align-top">
                          {act.consecutiveNumber}
                        </td>
                        <td className="p-2 text-left border-r border-slate-900 align-top leading-snug">
                          {act.activity}
                        </td>
                        <td className="p-2 text-center border-r border-slate-900 align-top font-medium">
                          {act.responsible}
                        </td>
                        <td className="p-2 text-center font-mono align-top whitespace-nowrap">
                          {formatDay(act.plannedEndDate) || 'Pendiente'}
                        </td>
                      </tr>
                    ))}
                    {action.section5.activities.length === 0 && (
                      <tr>
                        <td colSpan={4} className="p-4 text-center text-slate-400 italic">
                          No se han registrado actividades de implementación aún.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>

        {/* ================= PAGE 2 (Separated for Print) ================= */}
        <div className="mt-8 print:mt-0 min-h-[900px] border-2 border-slate-900 p-0 flex flex-col justify-between">
          <div>
            {/* 6.0 EVALUACIÓN DE LA EFECTIVIDAD */}
            <div className="border-b-2 border-slate-900">
              <div className="bg-[#FEF08A] px-2 py-1 font-bold text-[11px] border-b border-slate-900">
                6.0.- EVALUACIÓN DE LA EFECTIVIDAD DE LA ACCIÓN DE MEJORA <span className="text-[9.5px] font-normal">(Anexar hojas en caso de ser necesario)</span>
              </div>
              <div className="p-3 text-[11px] leading-relaxed text-justify min-h-[140px]">
                {action.section6?.description || '(Evaluación de efectividad pendiente de ejecución)'}
              </div>

              {/* Verifier header and date */}
              <div className="grid grid-cols-12 border-t border-slate-900">
                <div className="col-span-8 p-2 border-r-2 border-slate-900 flex flex-col justify-between">
                  <span className="text-[10px] font-bold text-slate-700">VERIFICO: NOMBRE Y FIRMA</span>
                  <span className="font-bold text-xs uppercase text-slate-900 mt-1">
                    {action.section6?.verifierName}
                  </span>
                </div>
                <div className="col-span-4 p-2 bg-slate-50 flex flex-col justify-between">
                  <span className="text-[10px] font-bold text-slate-700">FECHA</span>
                  <span className="font-bold text-xs text-slate-900 font-mono mt-1">
                    {action.section6?.evaluationDate}
                  </span>
                </div>
              </div>

              {/* Verifier signature stamp block */}
              <div className="p-3 border-t border-slate-900 flex items-center justify-end">
                <PrintedSignature signature={action.section6?.verifierSignature} stageName="Verificación de Efectividad" />
              </div>
            </div>
          </div>

          {/* Footer Document Code & Revision (as in PDF page 2) */}
          <div className="border-t-2 border-slate-900 p-2.5 flex items-center justify-between font-mono font-bold text-xs bg-slate-50">
            <span>{action.documentCode}</span>
            <span>{action.documentRevision}</span>
          </div>
        </div>

      </div>}
    </div>
  );
};
