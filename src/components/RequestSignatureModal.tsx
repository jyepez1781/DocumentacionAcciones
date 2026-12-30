import React, { useState } from 'react';
import { ElectronicSignature, ImprovementAction, User } from '../types';
import { db } from '../services/db';
import { formatOf } from '../services/actionFormats';
import { ShieldCheck, X, Search, Send, CheckCircle2, Clock } from 'lucide-react';

interface RequestSignatureModalProps {
  isOpen: boolean;
  onClose: () => void;
  action: ImprovementAction;
  currentUser: User;
  onActionUpdated: (updated: ImprovementAction) => void;
}

type StageOption = { value: ElectronicSignature['stage']; label: string };

/** Etapas que se pueden solicitar en cada formato. Al auditado se le pide la firma al enviar a revisión. */
const stageOptions = (action: ImprovementAction): StageOption[] => {
  const format = formatOf(action);
  return [
    { value: 'propuesta', label: format === 'correctiva' ? 'Detectó / Auditor' : 'Propuesta de Acción' },
    { value: 'revision', label: 'Revisión Técnica / Calidad' },
    ...(format === 'mejora' || action.status === 'pendiente_autorizacion'
      ? [{ value: 'autorizacion', label: '4.0 Autorización Directiva' } as const] : []),
    { value: 'implementacion_cierre', label: 'Cierre de Implementación' },
    ...(format === 'correctiva' ? [
      { value: 'seguimiento_1', label: 'Primera Evaluación y Seguimiento' } as const,
      { value: 'seguimiento_2', label: 'Segunda Evaluación y Seguimiento' } as const,
    ] : []),
    { value: 'evaluacion_efectividad', label: 'Evaluación de Efectividad' },
  ];
};

export const RequestSignatureModal: React.FC<RequestSignatureModalProps> = ({
  isOpen,
  onClose,
  action,
  currentUser,
  onActionUpdated,
}) => {
  const defaultStage: ElectronicSignature['stage'] =
    action.status === 'borrador' || action.status === 'en_correccion'
      ? 'propuesta'
      : action.status === 'enviado_revision'
      ? 'revision'
      : action.status === 'pendiente_autorizacion'
      ? 'autorizacion'
      : action.status === 'en_implementacion'
      ? 'implementacion_cierre'
      : 'evaluacion_efectividad';

  const [stage, setStage] = useState<ElectronicSignature['stage']>(defaultStage);
  const [search, setSearch] = useState('');
  const [selectedUserIds, setSelectedUserIds] = useState<string[]>([]);
  const [note, setNote] = useState('');

  if (!isOpen) return null;

  // Solo quienes tienen un rol que permite firmar la etapa elegida.
  const allUsers = db.getUsers().filter((u) => db.canBeAskedToSign(u, stage));
  const existingReqs = action.signatureRequests || [];

  const filteredUsers = allUsers.filter((u) => {
    const areaInfo = db.getUserAreaInfo(u);
    return (
      search.trim() === '' ||
      u.name.toLowerCase().includes(search.toLowerCase()) ||
      u.jobTitle.toLowerCase().includes(search.toLowerCase()) ||
      areaInfo.name.toLowerCase().includes(search.toLowerCase())
    );
  });

  const toggleUser = (id: string) => {
    setSelectedUserIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedUserIds.length === 0) return;
    const targets = allUsers.filter((u) => selectedUserIds.includes(u.id));
    const updated = db.requestSignatureFromUsers(action.id, stage, targets, currentUser, note);
    if (updated) {
      onActionUpdated(updated);
    }
    setSelectedUserIds([]);
    setNote('');
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-150">
      <div className="w-full max-w-xl bg-white rounded-xl shadow-2xl border border-slate-200 overflow-hidden max-h-[90vh] flex flex-col">
        <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-orange-400" />
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider">
                Solicitar Firma Electrónica · {action.folio}
              </h3>
              <p className="text-[11px] text-slate-300 mt-0.5">
                Los firmantes convocados obtendrán acceso directo a esta acción aunque pertenezcan a otro departamento.
              </p>
            </div>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-white cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 overflow-y-auto flex-1">
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Etapa de Firma Solicitada:
            </label>
            <select
              value={stage}
              onChange={(e) => {
                setStage(e.target.value as ElectronicSignature['stage']);
                setSelectedUserIds([]);
              }}
              className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg bg-white font-semibold"
            >
              {stageOptions(action).map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-bold text-slate-700">
              Seleccionar Firmante(s): *
            </label>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar funcionario por nombre, cargo o departamento..."
                className="w-full text-xs pl-8 pr-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>

            <div className="border border-slate-200 rounded-xl divide-y divide-slate-100 max-h-48 overflow-y-auto bg-slate-50/40">
              {filteredUsers.map((u) => {
                const areaInfo = db.getUserAreaInfo(u);
                const alreadyReq = existingReqs.find(
                  (r) => r.userId === u.id && r.stage === stage
                );
                const isSelected = selectedUserIds.includes(u.id);

                return (
                  <label
                    key={u.id}
                    className={`p-2.5 flex items-center justify-between gap-2 cursor-pointer ${
                      isSelected ? 'bg-orange-50' : 'hover:bg-white'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <input
                        type="checkbox"
                        disabled={alreadyReq?.status === 'pendiente'}
                        checked={isSelected}
                        onChange={() => toggleUser(u.id)}
                        className="rounded text-orange-600 focus:ring-orange-500 cursor-pointer"
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-900 truncate flex items-center gap-1.5">
                          <span>{u.name}</span>
                          {alreadyReq && (
                            <span
                              className={`text-[9.5px] px-1.5 py-0.2 rounded inline-flex items-center gap-1 ${
                                alreadyReq.status === 'firmado'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : 'bg-amber-100 text-amber-800'
                              }`}
                            >
                              {alreadyReq.status === 'firmado' ? (
                                <>
                                  <CheckCircle2 className="w-2.5 h-2.5" /> Firmado
                                </>
                              ) : (
                                <>
                                  <Clock className="w-2.5 h-2.5" /> Ya solicitada
                                </>
                              )}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate">
                          {u.jobTitle}
                        </div>
                      </div>
                    </div>
                    <span className="text-[10px] font-semibold bg-slate-100 text-slate-700 px-2 py-0.5 rounded border border-slate-200 shrink-0">
                      [{areaInfo.code}] {areaInfo.name}
                    </span>
                  </label>
                );
              })}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Nota para el firmante (Opcional):
            </label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Ej. Favor revisar y emitir firma de autorización..."
              className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg"
            />
          </div>

          <div className="pt-2 border-t border-slate-100 flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={selectedUserIds.length === 0}
              className="px-4 py-2 text-xs font-bold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-40 rounded-lg flex items-center gap-1.5 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5 text-orange-400" />
              <span>Enviar Solicitud de Firma ({selectedUserIds.length})</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
