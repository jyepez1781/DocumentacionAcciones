import React, { useState } from 'react';
import { ImprovementAction, User } from '../types';
import { db } from '../services/db';
import {
  Share2,
  X,
  Search,
  Eye,
  UserPlus,
  Trash2,
  Building2,
  Check,
  ShieldAlert,
} from 'lucide-react';

interface ShareActionModalProps {
  isOpen: boolean;
  onClose: () => void;
  action: ImprovementAction;
  currentUser: User;
  onActionUpdated: (updated: ImprovementAction) => void;
}

export const ShareActionModal: React.FC<ShareActionModalProps> = ({
  isOpen,
  onClose,
  action,
  currentUser,
  onActionUpdated,
}) => {
  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState('all');
  const [selectedUserIds, setSelectedUserIds] = useState<string[]>([]);
  const [note, setNote] = useState('');

  if (!isOpen) return null;

  const allUsers = db.getUsers().filter((u) => u.isActive);
  const currentObservers = action.sharedWith || [];
  const observerIds = new Set(currentObservers.map((o) => o.userId));

  const distinctDepts = Array.from(
    new Set(allUsers.map((u) => db.getUserAreaInfo(u).name))
  ).sort();

  const candidateUsers = allUsers.filter((u) => {
    if (observerIds.has(u.id)) return false;
    const areaInfo = db.getUserAreaInfo(u);
    const matchesSearch =
      search.trim() === '' ||
      u.name.toLowerCase().includes(search.toLowerCase()) ||
      u.email.toLowerCase().includes(search.toLowerCase()) ||
      u.jobTitle.toLowerCase().includes(search.toLowerCase()) ||
      areaInfo.name.toLowerCase().includes(search.toLowerCase());
    const matchesDept = deptFilter === 'all' || areaInfo.name === deptFilter;
    return matchesSearch && matchesDept;
  });

  const toggleSelectUser = (userId: string) => {
    setSelectedUserIds((prev) =>
      prev.includes(userId) ? prev.filter((id) => id !== userId) : [...prev, userId]
    );
  };

  const handleShare = () => {
    if (selectedUserIds.length === 0) return;
    const targetUsers = allUsers.filter((u) => selectedUserIds.includes(u.id));
    const updated = db.shareActionWithUsers(action.id, targetUsers, currentUser, note);
    if (updated) {
      onActionUpdated(updated);
    }
    setSelectedUserIds([]);
    setNote('');
  };

  const handleRevoke = (observerUserId: string) => {
    const updated = db.removeActionObserver(action.id, observerUserId, currentUser);
    if (updated) {
      onActionUpdated(updated);
    }
  };

  const actionDept = db.getActionDepartmentInfo(action);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-150">
      <div className="w-full max-w-2xl bg-white rounded-xl shadow-2xl border border-slate-200 overflow-hidden max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <Share2 className="w-4 h-4 text-orange-400" />
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider">
                Compartir Acción de Mejora · {action.folio}
              </h3>
              <p className="text-[11px] text-slate-300 mt-0.5 truncate max-w-md">
                {action.title}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-5 overflow-y-auto flex-1">
          {/* Info banner */}
          <div className="p-3 bg-blue-50 border border-blue-200 rounded-lg text-xs text-blue-900 flex items-start gap-2.5">
            <Eye className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
            <div>
              <strong>Modo Observador (Solo lectura):</strong> Los usuarios seleccionados de cualquier departamento podrán consultar esta acción de mejora, sus avances, evidencias y formato oficial en su bloque de <em>Acciones Compartidas Conmigo</em>, sin permisos de edición ni firma.
              <div className="text-[11px] text-blue-700 mt-1">
                Departamento origen de la acción: <strong>[{actionDept.code}] {actionDept.name}</strong>
              </div>
            </div>
          </div>

          {/* Add observers section */}
          <div className="space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <label className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                <UserPlus className="w-4 h-4 text-orange-600" />
                <span>Agregar 1 o más Observadores</span>
              </label>
              {selectedUserIds.length > 0 && (
                <span className="text-[11px] font-bold text-orange-700 bg-orange-50 px-2 py-0.5 rounded border border-orange-200">
                  {selectedUserIds.length} usuario(s) seleccionado(s)
                </span>
              )}
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Buscar por nombre, correo, cargo o departamento..."
                  className="w-full text-xs pl-8 pr-3 py-2 border border-slate-300 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-orange-500"
                />
              </div>
              <select
                value={deptFilter}
                onChange={(e) => setDeptFilter(e.target.value)}
                className="w-full sm:w-52 text-xs px-2.5 py-2 border border-slate-300 rounded-lg bg-white"
              >
                <option value="all">Todos los departamentos</option>
                {distinctDepts.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>

            {/* Candidate list */}
            <div className="border border-slate-200 rounded-xl divide-y divide-slate-100 max-h-52 overflow-y-auto bg-slate-50/40">
              {candidateUsers.map((u) => {
                const isSelected = selectedUserIds.includes(u.id);
                const areaInfo = db.getUserAreaInfo(u);
                const hasDeptAccess = db.doesActionBelongToUserDepartment(action, u);

                return (
                  <label
                    key={u.id}
                    className={`p-2.5 flex items-center justify-between gap-3 cursor-pointer transition-colors ${
                      isSelected ? 'bg-orange-50' : 'hover:bg-white'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => toggleSelectUser(u.id)}
                        className="rounded text-orange-600 focus:ring-orange-500 cursor-pointer"
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-900 truncate flex items-center gap-1.5">
                          <span>{u.name}</span>
                          {hasDeptAccess && (
                            <span className="text-[9.5px] font-medium bg-slate-100 text-slate-600 px-1.5 py-0.2 rounded">
                              Mismo depto.
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate">
                          {u.jobTitle} · {u.email}
                        </div>
                      </div>
                    </div>
                    <span className="text-[10px] font-semibold bg-slate-100 text-slate-700 px-2 py-0.5 rounded border border-slate-200 shrink-0">
                      [{areaInfo.code}] {areaInfo.name}
                    </span>
                  </label>
                );
              })}

              {candidateUsers.length === 0 && (
                <div className="p-6 text-center text-xs text-slate-400 italic">
                  No hay más usuarios disponibles para agregar con los filtros actuales.
                </div>
              )}
            </div>

            {/* Note & submit */}
            <div className="flex flex-col sm:flex-row gap-2 pt-1">
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Mensaje o motivo opcional para los observadores..."
                className="flex-1 text-xs px-3 py-2 border border-slate-300 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-orange-500"
              />
              <button
                type="button"
                disabled={selectedUserIds.length === 0}
                onClick={handleShare}
                className="px-4 py-2 text-xs font-bold text-white bg-orange-600 hover:bg-orange-700 disabled:opacity-40 rounded-lg shadow-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer shrink-0"
              >
                <Check className="w-4 h-4" />
                <span>Compartir ({selectedUserIds.length})</span>
              </button>
            </div>
          </div>

          {/* Current observers */}
          <div className="pt-3 border-t border-slate-200 space-y-2.5">
            <h4 className="text-xs font-bold text-slate-800 flex items-center justify-between">
              <span className="flex items-center gap-1.5">
                <Eye className="w-4 h-4 text-slate-600" />
                <span>Observadores Actuales ({currentObservers.length})</span>
              </span>
            </h4>

            {currentObservers.length > 0 ? (
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl bg-white">
                {currentObservers.map((obs) => (
                  <div
                    key={obs.userId}
                    className="p-3 flex items-start justify-between gap-3"
                  >
                    <div className="space-y-0.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-bold text-slate-900">
                          {obs.userName}
                        </span>
                        <span className="text-[10px] font-bold bg-blue-50 text-blue-700 px-1.5 py-0.2 rounded border border-blue-200">
                          Observador
                        </span>
                        <span className="text-[10px] text-slate-500 flex items-center gap-1">
                          <Building2 className="w-3 h-3" />
                          {obs.userDepartment}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500">
                        Compartido por <strong>{obs.sharedByUserName}</strong> el{' '}
                        {new Date(obs.sharedAt).toLocaleDateString('es-EC')}
                      </div>
                      {obs.note && (
                        <div className="text-[11px] text-slate-600 italic bg-slate-50 px-2 py-1 rounded border border-slate-100 mt-1">
                          “{obs.note}”
                        </div>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => handleRevoke(obs.userId)}
                      className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer shrink-0"
                      title="Quitar acceso de observador"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <div className="p-5 text-center bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-400 flex flex-col items-center gap-1">
                <ShieldAlert className="w-5 h-5 text-slate-300" />
                <span>Aún no se ha compartido esta acción con observadores externos.</span>
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 text-xs font-bold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg cursor-pointer"
          >
            Cerrar
          </button>
        </div>
      </div>
    </div>
  );
};
