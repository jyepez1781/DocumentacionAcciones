import React from 'react';
import { Printer, Download, ArrowLeft, Shield, CheckCircle, FileText } from 'lucide-react';
import { ImprovementAction } from '../types';
import { db } from '../services/db';
import { formatOf } from '../services/actionFormats';
import { CorrectiveDocument, ImprovementDocument, PreventiveLog } from './FormatDocuments';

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

      {/* Cada formato, con la disposición de su archivo original */}
      {format === 'preventiva' && <PreventiveLog />}
      {format === 'correctiva' && <CorrectiveDocument action={action} />}
      {format === 'mejora' && <ImprovementDocument action={action} />}
    </div>
  );
};
