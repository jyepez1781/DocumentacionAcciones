import React, { useState } from 'react';
import { GitPullRequest, AlertCircle, X, Check } from 'lucide-react';
import { User, ImprovementAction, ChangeRequest } from '../types';
import { generateUUID } from '../services/crypto';

interface ChangeRequestModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (request: ChangeRequest) => void;
  currentUser: User;
  action: ImprovementAction;
}

export const ChangeRequestModal: React.FC<ChangeRequestModalProps> = ({
  isOpen,
  onClose,
  onSubmit,
  currentUser,
  action,
}) => {
  const [affectedSection, setAffectedSection] = useState('1.0 Descripción de la situación actual');
  const [previousValue, setPreviousValue] = useState(action.section1.description);
  const [proposedValue, setProposedValue] = useState('');
  const [justification, setJustification] = useState('');
  const [evidenceName, setEvidenceName] = useState('');
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleSectionChange = (section: string) => {
    setAffectedSection(section);
    if (section.startsWith('1.0')) {
      setPreviousValue(action.section1.description);
    } else if (section.startsWith('2.0')) {
      setPreviousValue(action.section2.description);
    } else if (section.startsWith('3.0')) {
      setPreviousValue(action.section3.benefitsSummaryText);
    } else if (section.startsWith('4.0')) {
      setPreviousValue(action.section4.whyJustification);
    } else {
      setPreviousValue('Sección general / actividades');
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!proposedValue.trim()) {
      setError('Debe ingresar el valor o texto propuesto.');
      return;
    }
    if (!justification.trim()) {
      setError('La justificación técnica de la solicitud de cambio es obligatoria.');
      return;
    }

    const newReq: ChangeRequest = {
      id: `cr-${generateUUID()}`,
      actionId: action.id,
      affectedSection,
      previousValue,
      proposedValue: proposedValue.trim(),
      justification: justification.trim(),
      requesterId: currentUser.id,
      requesterName: currentUser.name,
      requestedAt: new Date().toISOString(),
      status: 'pendiente',
      evidenceName: evidenceName.trim() || undefined,
    };

    onSubmit(newReq);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-150">
      <div className="w-full max-w-xl bg-white rounded-xl shadow-2xl border border-slate-200 overflow-hidden">
        
        {/* Header */}
        <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="p-1.5 bg-blue-500 rounded-lg text-white">
              <GitPullRequest className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold tracking-tight">
                Solicitud Formal de Cambio Controlado
              </h3>
              <p className="text-[11px] text-slate-300">
                Folio: {action.folio} · Versión actual: {action.recordVersion}
              </p>
            </div>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-white transition-colors">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Notice */}
        <div className="p-3 bg-blue-50 border-b border-blue-200 text-xs text-blue-900 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 text-blue-600" />
          <span>
            Las secciones autorizadas y firmadas no admiten edición directa. Esta solicitud creará una nueva versión documental ({action.recordVersion} → v2.0) sujeta a nueva aprobación.
          </span>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-5 space-y-4 max-h-[75vh] overflow-y-auto">
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Sección Afectada:
            </label>
            <select
              value={affectedSection}
              onChange={(e) => handleSectionChange(e.target.value)}
              className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg bg-white focus:outline-hidden focus:ring-2 focus:ring-blue-500"
            >
              <option value="1.0 Descripción de la situación actual">1.0 Descripción de la situación actual</option>
              <option value="2.0 Situación propuesta o deseada">2.0 Situación propuesta o deseada</option>
              <option value="3.0 Beneficios a obtener">3.0 Beneficios a obtener</option>
              <option value="4.0 Justificación de autorización">4.0 Justificación de autorización</option>
              <option value="5.0 Cronograma / Alcance de actividades">5.0 Cronograma / Alcance de actividades</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Valor Actual en Formato Firmado:
            </label>
            <textarea
              readOnly
              value={previousValue}
              rows={3}
              className="w-full text-xs p-2.5 bg-slate-100 border border-slate-200 rounded-lg text-slate-600 focus:outline-hidden resize-none"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-800 mb-1">
              Nuevo Valor Propuesto:
            </label>
            <textarea
              value={proposedValue}
              onChange={(e) => setProposedValue(e.target.value)}
              rows={3}
              required
              placeholder="Describa el contenido exacto propuesto a sustituir..."
              className="w-full text-xs p-2.5 border border-slate-300 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-800 mb-1">
              Justificación Técnica del Cambio:
            </label>
            <textarea
              value={justification}
              onChange={(e) => setJustification(e.target.value)}
              rows={2}
              required
              placeholder="Indique la causa raíz, nuevo requisito o justificación que sustenta la modificación..."
              className="w-full text-xs p-2.5 border border-slate-300 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Documento de Evidencia / Anexo de Respaldo:
            </label>
            <input
              type="text"
              value={evidenceName}
              onChange={(e) => setEvidenceName(e.target.value)}
              placeholder="Ej. Anexo_Informe_Modificacion_Tecnica_2026.pdf"
              className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-blue-500"
            />
          </div>

          {error && (
            <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-700">
              {error}
            </div>
          )}

          {/* Footer actions */}
          <div className="pt-2 flex items-center justify-end gap-2 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="px-5 py-2 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-lg shadow-xs flex items-center gap-1.5 transition-colors"
            >
              <Check className="w-4 h-4" />
              <span>Enviar Solicitud a Aprobación</span>
            </button>
          </div>
        </form>

      </div>
    </div>
  );
};
