import React, { useState } from 'react';
import { ImprovementAction, User } from '../types';
import { db } from '../services/db';
import { getActionTypeBadgeClasses } from '../services/actionTypeUtils';
import { 
  Inbox, 
  CheckCircle, 
  ShieldCheck, 
  Wrench, 
  CheckCheck, 
  Clock, 
  ArrowRight,
  Filter,
  AlertCircle
} from 'lucide-react';

interface TaskBasketsProps {
  actions: ImprovementAction[];
  currentUser: User;
  onSelectAction: (action: ImprovementAction) => void;
}

type BasketType = 'mis_tareas' | 'revision' | 'autorizacion' | 'implementacion' | 'verificacion';

export const TaskBaskets: React.FC<TaskBasketsProps> = ({
  actions,
  currentUser,
  onSelectAction,
}) => {
  const [activeBasket, setActiveBasket] = useState<BasketType>('mis_tareas');
  const [typeFilter, setTypeFilter] = useState<string>('all');

  const actionTypes = db.getActionTypes();
  const visibleActions = db
    .getVisibleActionsForUser(actions, currentUser)
    .filter((a) => typeFilter === 'all' || db.getActionTypeMeta(a).id === typeFilter);

  // Filter actions according to each basket
  const revisionActions = visibleActions.filter((a) => a.status === 'enviado_revision' || a.status === 'en_correccion');
  const autorizacionActions = visibleActions.filter((a) => a.status === 'pendiente_autorizacion');
  const implementacionActions = visibleActions.filter((a) => a.status === 'en_implementacion');
  const verificacionActions = visibleActions.filter((a) => a.status === 'pendiente_evaluacion' || a.status === 'en_evaluacion');

  // "Mis tareas pendientes" depends on currentUser role AND explicit signature requests
  const misTareasActions = visibleActions.filter((a) => {
    const rel = db.getActionRelationForUser(a, currentUser);
    if (rel.isSignatureRequestedPending) return true;
    if (db.isReadOnlyObserver(a, currentUser)) return false;

    // If user can authorize and status is pendiente_autorizacion
    if (db.hasPermission(currentUser, 'autorizar_directivo') && a.status === 'pendiente_autorizacion') return true;
    // If user can review and status is enviado_revision
    if (db.hasPermission(currentUser, 'revisar_calidad') && a.status === 'enviado_revision') return true;
    // If user can verify effectiveness and status is pendiente_evaluacion
    if (db.hasPermission(currentUser, 'verificar_efectividad') && (a.status === 'pendiente_evaluacion' || a.status === 'en_evaluacion')) return true;
    // If user can manage activities and status is en_implementacion
    if (db.hasPermission(currentUser, 'gestionar_actividades') && a.status === 'en_implementacion') return true;
    // If user can edit drafts and status is borrador or en_correccion
    if (db.hasPermission(currentUser, 'editar_borradores') && (a.status === 'borrador' || a.status === 'en_correccion')) return true;
    return false;
  });

  const getBasketList = (): ImprovementAction[] => {
    switch (activeBasket) {
      case 'mis_tareas':
        return misTareasActions;
      case 'revision':
        return revisionActions;
      case 'autorizacion':
        return autorizacionActions;
      case 'implementacion':
        return implementacionActions;
      case 'verificacion':
        return verificacionActions;
      default:
        return [];
    }
  };

  const currentList = getBasketList();

  return (
    <div className="space-y-6 animate-in fade-in duration-150">
      
      {/* Header */}
      <div className="p-5 bg-white border border-slate-200 rounded-xl shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-lg font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <Inbox className="w-5 h-5 text-orange-600" />
            <span>Bandejas de Flujo y Gestión por Roles</span>
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Filtrado específico de acciones según su etapa en el flujo de aprobación y permisos de rol.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 bg-slate-50 p-1 rounded-lg border border-slate-200">
            <button
              type="button"
              onClick={() => setTypeFilter('all')}
              className={`px-2.5 py-1 text-[11px] font-bold rounded transition-colors cursor-pointer ${
                typeFilter === 'all' ? 'bg-[#1B3B82] text-white' : 'text-slate-600 hover:bg-slate-200'
              }`}
            >
              Todos
            </button>
            {actionTypes.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTypeFilter(t.id)}
                className={`px-2.5 py-1 text-[11px] font-bold rounded transition-colors cursor-pointer ${
                  typeFilter === t.id ? 'bg-[#F25C05] text-white' : 'text-slate-600 hover:bg-slate-200'
                }`}
              >
                {t.code}
              </button>
            ))}
          </div>

          <div className="text-xs text-slate-500 bg-slate-50 px-3 py-1.5 rounded-lg border border-slate-200">
            Rol activo: <span className="font-bold text-[#1B3B82]">{currentUser.name}</span>
          </div>
        </div>
      </div>

      {/* Tabs for baskets */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 border-b border-slate-200">
        <button
          onClick={() => setActiveBasket('mis_tareas')}
          className={`flex items-center gap-2 px-4 py-2.5 text-xs font-bold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
            activeBasket === 'mis_tareas'
              ? 'bg-[#F25C05] text-white shadow-xs'
              : 'text-slate-600 hover:text-[#1B3B82] hover:bg-white'
          }`}
        >
          <Clock className="w-4 h-4" />
          <span>Mis Tareas Pendientes</span>
          <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono ${activeBasket === 'mis_tareas' ? 'bg-white/20 text-white' : 'bg-slate-200 text-slate-700'}`}>
            {misTareasActions.length}
          </span>
        </button>

        <button
          onClick={() => setActiveBasket('revision')}
          className={`flex items-center gap-2 px-4 py-2.5 text-xs font-bold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
            activeBasket === 'revision'
              ? 'bg-amber-600 text-white shadow-xs'
              : 'text-slate-600 hover:text-[#1B3B82] hover:bg-white'
          }`}
        >
          <CheckCircle className="w-4 h-4" />
          <span>Bandeja de Revisión</span>
          <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono ${activeBasket === 'revision' ? 'bg-white/20 text-white' : 'bg-slate-200 text-slate-700'}`}>
            {revisionActions.length}
          </span>
        </button>

        <button
          onClick={() => setActiveBasket('autorizacion')}
          className={`flex items-center gap-2 px-4 py-2.5 text-xs font-bold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
            activeBasket === 'autorizacion'
              ? 'bg-purple-600 text-white shadow-xs'
              : 'text-slate-600 hover:text-[#1B3B82] hover:bg-white'
          }`}
        >
          <ShieldCheck className="w-4 h-4" />
          <span>Bandeja de Autorización</span>
          <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono ${activeBasket === 'autorizacion' ? 'bg-white/20 text-white' : 'bg-slate-200 text-slate-700'}`}>
            {autorizacionActions.length}
          </span>
        </button>

        <button
          onClick={() => setActiveBasket('implementacion')}
          className={`flex items-center gap-2 px-4 py-2.5 text-xs font-bold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
            activeBasket === 'implementacion'
              ? 'bg-[#1B3B82] text-white shadow-xs'
              : 'text-slate-600 hover:text-[#1B3B82] hover:bg-white'
          }`}
        >
          <Wrench className="w-4 h-4" />
          <span>Bandeja de Implementación</span>
          <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono ${activeBasket === 'implementacion' ? 'bg-white/20 text-white' : 'bg-slate-200 text-slate-700'}`}>
            {implementacionActions.length}
          </span>
        </button>

        <button
          onClick={() => setActiveBasket('verificacion')}
          className={`flex items-center gap-2 px-4 py-2.5 text-xs font-bold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
            activeBasket === 'verificacion'
              ? 'bg-emerald-600 text-white shadow-xs'
              : 'text-slate-600 hover:text-[#1B3B82] hover:bg-white'
          }`}
        >
          <CheckCheck className="w-4 h-4" />
          <span>Bandeja de Verificación</span>
          <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono ${activeBasket === 'verificacion' ? 'bg-white/20 text-white' : 'bg-slate-200 text-slate-700'}`}>
            {verificacionActions.length}
          </span>
        </button>
      </div>

      {/* Action cards in this basket */}
      <div className="space-y-3">
        {currentList.map((action) => {
          const typeMeta = db.getActionTypeMeta(action);
          return (
            <div
              key={action.id}
              className="p-5 bg-white border border-slate-200/90 rounded-xl hover:border-slate-300 transition-all flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-xs"
            >
              <div className="space-y-1.5 flex-1">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className={`text-[10.5px] font-mono font-bold px-2 py-0.5 rounded border ${getActionTypeBadgeClasses(typeMeta.badgeColor)}`}>
                    {typeMeta.code} · {typeMeta.shortName}
                  </span>
                  <span className="font-mono font-bold text-[#F25C05]">{action.folio}</span>
                  <span className="text-slate-300">·</span>
                  <span className="font-semibold text-slate-700 uppercase">{action.process}</span>
                  <span className="text-slate-300">·</span>
                  <span className="text-slate-500">{action.country}-{action.area}</span>
                  <span className="text-slate-300">·</span>
                  <span className="font-mono text-slate-400">Versión {action.recordVersion}</span>
                </div>

                <h3 className="text-sm font-bold text-slate-900">
                  {action.title}
                </h3>

                <p className="text-xs text-slate-600 line-clamp-2 leading-relaxed">
                  {action.section1.description}
                </p>

                <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500 pt-1">
                  <span>Proponente: <strong className="text-slate-700">{action.section1.proponentName}</strong></span>
                  <span>·</span>
                  <span>Autorizador: <strong className="text-slate-700">{action.section4.authorizerName}</strong></span>
                  <span>·</span>
                  <span>Fecha: <strong className="text-slate-700">{action.section1.date}</strong></span>
                </div>
              </div>

              <div className="flex items-center gap-3 shrink-0 self-end md:self-center">
                <button
                  onClick={() => onSelectAction(action)}
                  className="px-4 py-2 text-xs font-bold text-white bg-[#1B3B82] hover:bg-[#152E68] rounded-lg shadow-xs flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <span>Atender / Abrir</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          );
        })}

        {currentList.length === 0 && (
          <div className="p-12 text-center bg-white border border-slate-200 rounded-xl space-y-2">
            <Inbox className="w-8 h-8 text-slate-300 mx-auto" />
            <h4 className="text-sm font-bold text-slate-700">No hay acciones en esta bandeja</h4>
            <p className="text-xs text-slate-400">
              Todas las tareas correspondientes a esta etapa han sido atendidas o no coinciden con su rol actual.
            </p>
          </div>
        )}
      </div>

    </div>
  );
};
