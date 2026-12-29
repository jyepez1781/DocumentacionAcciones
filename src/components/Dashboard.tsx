import React, { useState } from 'react';
import { 
  ImprovementAction, 
  User 
} from '../types';
import { db } from '../services/db';
import { getActionTypeBadgeClasses } from '../services/actionTypeUtils';
import { 
  FileCheck, 
  Clock, 
  CheckCircle2, 
  AlertTriangle, 
  TrendingUp, 
  BarChart3, 
  Layers, 
  Calendar, 
  ArrowUpRight, 
  FileText,
  ShieldCheck,
  Building2,
  Users,
  Plus,
  X
} from 'lucide-react';

interface DashboardProps {
  actions: ImprovementAction[];
  currentUser: User;
  onSelectAction: (action: ImprovementAction) => void;
  onNavigateToTab: (tab: string, typeFilter?: string) => void;
  onCreateNewAction: () => void;
}

export const Dashboard: React.FC<DashboardProps> = ({
  actions,
  currentUser,
  onSelectAction,
  onNavigateToTab,
  onCreateNewAction,
}) => {
  const [permissionNotice, setPermissionNotice] = useState(false);
  const visibleActions = db.getVisibleActionsForUser(actions, currentUser);
  const canCreate = db.canCreateAction(currentUser);

  const handleNewActionClick = () => {
    if (canCreate) {
      setPermissionNotice(false);
      onCreateNewAction();
    } else {
      setPermissionNotice(true);
    }
  };

  // Compute counts for all required indicators
  const total = visibleActions.length;
  const borradores = visibleActions.filter((a) => a.status === 'borrador').length;
  const pendientesRevision = visibleActions.filter((a) => a.status === 'enviado_revision').length;
  const pendientesAutorizacion = visibleActions.filter((a) => a.status === 'pendiente_autorizacion').length;
  const enImplementacion = visibleActions.filter((a) => a.status === 'en_implementacion').length;
  const pendientesEvaluacion = visibleActions.filter((a) => a.status === 'pendiente_evaluacion' || a.status === 'en_evaluacion').length;
  const efectivas = visibleActions.filter((a) => a.status === 'efectiva' || a.section6?.result === 'Efectiva').length;
  const parcialmenteEfectivas = visibleActions.filter((a) => a.status === 'parcialmente_efectiva' || a.section6?.result === 'Parcialmente efectiva').length;
  const noEfectivas = visibleActions.filter((a) => a.status === 'no_efectiva' || a.section6?.result === 'No efectiva').length;
  const cerradas = visibleActions.filter((a) => a.status === 'cerrada').length;

  // Activities analysis
  const allActivities = visibleActions.flatMap((a) => 
    a.section5.activities.map(act => ({ ...act, actionFolio: a.folio, actionTitle: a.title, action: a }))
  );
  
  const today = new Date().toISOString().slice(0, 10);
  const overdueActivities = allActivities.filter(
    (act) => act.status !== 'completada' && act.status !== 'cancelada' && act.plannedEndDate < today
  );

  const upcomingActivities = allActivities.filter((act) => {
    if (act.status === 'completada' || act.status === 'cancelada') return false;
    const diffDays = (new Date(act.plannedEndDate).getTime() - new Date(today).getTime()) / (1000 * 3600 * 24);
    return diffDays >= 0 && diffDays <= 15;
  });

  // Calculate Effectiveness percentage
  const evaluatedCount = efectivas + parcialmenteEfectivas + noEfectivas;
  const effectivenessRate = evaluatedCount > 0 ? Math.round((efectivas / evaluatedCount) * 100) : 100;

  // Group by process
  const byProcess: Record<string, number> = {};
  visibleActions.forEach((a) => {
    byProcess[a.process] = (byProcess[a.process] || 0) + 1;
  });

  // Group by area
  const byArea: Record<string, number> = {};
  visibleActions.forEach((a) => {
    const areaName = db.getActionDepartmentInfo(a).name;
    byArea[areaName] = (byArea[areaName] || 0) + 1;
  });

  // Group by creator
  const byCreator: Record<string, number> = {};
  visibleActions.forEach((a) => {
    const name = a.section1.proponentName || 'No especificado';
    byCreator[name] = (byCreator[name] || 0) + 1;
  });

  // Group by authorizer
  const byAuthorizer: Record<string, number> = {};
  visibleActions.forEach((a) => {
    const name = a.section4.authorizerName || 'Pendiente';
    byAuthorizer[name] = (byAuthorizer[name] || 0) + 1;
  });

  // Group by action type (Mejora, Preventiva, Correctiva, etc.)
  const actionTypes = db.getActionTypes().filter((t) => t.isActive);
  const byActionType = actionTypes.map((typeMeta) => ({
    typeMeta,
    count: visibleActions.filter((a) => db.getActionTypeMeta(a).id === typeMeta.id).length,
  }));

  return (
    <div className="space-y-8 animate-in fade-in duration-200">
      
      {/* Top Header Row matching clean "Dashboard General" style */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-[#0F1E3D] tracking-tight">
            Dashboard General
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Vista consolidada de Acciones de Mejora, Preventivas y Correctivas · Carso Infraestructura y Construcción
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            onClick={() => onNavigateToTab('baskets')}
            className="px-4 py-2 text-xs font-semibold text-[#1B3B82] bg-white hover:bg-[#EEF3FB] border border-slate-200 rounded-lg transition-colors cursor-pointer"
          >
            Ver Bandejas
          </button>
          <button
            onClick={handleNewActionClick}
            className="px-4 py-2 text-xs font-bold text-white bg-[#F25C05] hover:bg-[#D94E04] rounded-lg shadow-xs transition-colors flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Nueva Acción</span>
          </button>
        </div>
      </div>

      {permissionNotice && !canCreate && (
        <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-xl flex items-start justify-between gap-3 text-xs text-amber-900">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <span className="font-bold">Permiso requerido para crear acciones:</span>{' '}
              El usuario activo (<strong>{currentUser.name}</strong>) no cuenta con el permiso{' '}
              <em>«Crear nuevas acciones de mejora»</em>. Cambia a un usuario Proponente o Administrador en el menú superior, o habilita este permiso en <strong>Configuración → Roles</strong>.
            </div>
          </div>
          <button
            type="button"
            onClick={() => setPermissionNotice(false)}
            className="p-1 text-amber-700 hover:text-amber-950 rounded cursor-pointer"
            aria-label="Cerrar aviso"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Primary KPI Metrics Grid (matching screenshot card rhythm) */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3.5">
        <div className="p-4 bg-white border border-slate-200/90 rounded-xl shadow-2xs flex items-start justify-between gap-2">
          <div>
            <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Total Acciones</div>
            <div className="text-2xl font-black text-[#0F1E3D] font-mono tabular-nums mt-1">{total}</div>
            <div className="text-[11px] text-slate-400 mt-1">Registro activo</div>
          </div>
          <div className="w-9 h-9 rounded-lg bg-[#EEF3FB] text-[#1B3B82] border border-blue-200 flex items-center justify-center shrink-0">
            <Layers className="w-4 h-4" />
          </div>
        </div>

        <div className="p-4 bg-white border border-slate-200/90 rounded-xl shadow-2xs flex items-start justify-between gap-2">
          <div>
            <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Borradores</div>
            <div className="text-2xl font-black text-[#0F1E3D] font-mono tabular-nums mt-1">{borradores}</div>
            <div className="text-[11px] text-slate-400 mt-1">En formulación</div>
          </div>
          <div className="w-9 h-9 rounded-lg bg-slate-50 text-slate-600 border border-slate-200 flex items-center justify-center shrink-0">
            <FileText className="w-4 h-4" />
          </div>
        </div>

        <div className="p-4 bg-white border border-slate-200/90 rounded-xl shadow-2xs flex items-start justify-between gap-2">
          <div>
            <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">En Revisión</div>
            <div className="text-2xl font-black text-[#0F1E3D] font-mono tabular-nums mt-1">{pendientesRevision}</div>
            <div className="text-[11px] text-amber-600 mt-1">Calidad</div>
          </div>
          <div className="w-9 h-9 rounded-lg bg-amber-50 text-amber-600 border border-amber-200 flex items-center justify-center shrink-0">
            <Clock className="w-4 h-4" />
          </div>
        </div>

        <div className="p-4 bg-white border border-slate-200/90 rounded-xl shadow-2xs flex items-start justify-between gap-2">
          <div>
            <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Autorización</div>
            <div className="text-2xl font-black text-[#0F1E3D] font-mono tabular-nums mt-1">{pendientesAutorizacion}</div>
            <div className="text-[11px] text-[#F25C05] mt-1">Pend. firma</div>
          </div>
          <div className="w-9 h-9 rounded-lg bg-orange-50 text-[#F25C05] border border-orange-200 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-4 h-4" />
          </div>
        </div>

        <div className="p-4 bg-white border border-slate-200/90 rounded-xl shadow-2xs flex items-start justify-between gap-2">
          <div>
            <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Implementación</div>
            <div className="text-2xl font-black text-[#0F1E3D] font-mono tabular-nums mt-1">{enImplementacion}</div>
            <div className="text-[11px] text-[#1B3B82] mt-1">En ejecución</div>
          </div>
          <div className="w-9 h-9 rounded-lg bg-blue-50 text-blue-700 border border-blue-200 flex items-center justify-center shrink-0">
            <TrendingUp className="w-4 h-4" />
          </div>
        </div>

        <div className="p-4 bg-white border border-slate-200/90 rounded-xl shadow-2xs flex items-start justify-between gap-2">
          <div>
            <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Efectividad</div>
            <div className="text-2xl font-black text-emerald-700 font-mono tabular-nums mt-1">{effectivenessRate}%</div>
            <div className="text-[11px] text-emerald-600 mt-1">Verificadas</div>
          </div>
          <div className="w-9 h-9 rounded-lg bg-emerald-50 text-emerald-600 border border-emerald-200 flex items-center justify-center shrink-0">
            <CheckCircle2 className="w-4 h-4" />
          </div>
        </div>
      </div>

      {/* Secondary Status Breakdown Row */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-5 gap-3">
        <div className="p-3 bg-white border border-slate-200/90 rounded-xl flex items-center justify-between">
          <div className="text-[11px] font-semibold text-slate-500">Pend. Evaluación</div>
          <div className="text-sm font-bold text-[#1B3B82] bg-[#EEF3FB] border border-blue-200 px-2 py-0.5 rounded font-mono tabular-nums">{pendientesEvaluacion}</div>
        </div>
        <div className="p-3 bg-white border border-slate-200/90 rounded-xl flex items-center justify-between">
          <div className="text-[11px] font-semibold text-emerald-700">Efectivas</div>
          <div className="text-sm font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded font-mono tabular-nums">{efectivas}</div>
        </div>
        <div className="p-3 bg-white border border-slate-200/90 rounded-xl flex items-center justify-between">
          <div className="text-[11px] font-semibold text-amber-700">Parciales</div>
          <div className="text-sm font-bold text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded font-mono tabular-nums">{parcialmenteEfectivas}</div>
        </div>
        <div className="p-3 bg-white border border-slate-200/90 rounded-xl flex items-center justify-between">
          <div className="text-[11px] font-semibold text-rose-700">No Efectivas</div>
          <div className="text-sm font-bold text-rose-700 bg-rose-50 border border-rose-200 px-2 py-0.5 rounded font-mono tabular-nums">{noEfectivas}</div>
        </div>
        <div className="p-3 bg-white border border-slate-200/90 rounded-xl flex items-center justify-between">
          <div className="text-[11px] font-semibold text-slate-600">Cerradas</div>
          <div className="text-sm font-bold text-slate-800 bg-slate-100 border border-slate-200 px-2 py-0.5 rounded font-mono tabular-nums">{cerradas}</div>
        </div>
      </div>

      {/* Breakdown by Action Type - Clickable to consult by type */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-bold text-[#1B3B82] uppercase tracking-wider">
            Consulta Rápida por Tipo de Acción
          </h2>
          <button
            type="button"
            onClick={() => onNavigateToTab('actions', 'all')}
            className="text-xs font-bold text-[#F25C05] hover:text-[#D94E04] inline-flex items-center gap-1 cursor-pointer"
          >
            <span>Consultar todas</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          {byActionType.map(({ typeMeta, count }) => (
            <button
              key={typeMeta.id}
              type="button"
              onClick={() => onNavigateToTab('actions', typeMeta.id)}
              className="p-4 bg-white border border-slate-200/90 hover:border-[#1B3B82] hover:shadow-xs rounded-xl flex items-center justify-between gap-3 text-left transition-all cursor-pointer group"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className={`text-[10px] font-mono font-extrabold px-2 py-0.5 rounded border ${getActionTypeBadgeClasses(typeMeta.badgeColor)}`}>
                    {typeMeta.code}
                  </span>
                  <span className="text-xs font-bold text-[#0F1E3D] truncate group-hover:text-[#1B3B82] transition-colors">
                    {typeMeta.name}
                  </span>
                </div>
                <div className="text-[11px] text-slate-400 mt-1 truncate">
                  Formato {typeMeta.documentCode} · Consultar registros →
                </div>
              </div>
              <div className="text-xl font-black text-[#1B3B82] bg-[#EEF3FB] border border-blue-200 px-2.5 py-1 rounded-lg font-mono tabular-nums shrink-0">
                {count}
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* Efficiency Metrics Strip */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="p-4 bg-white border border-slate-200 rounded-xl flex items-center justify-between">
          <div>
            <div className="text-xs font-semibold text-slate-500">Tiempo Promedio de Autorización</div>
            <div className="text-xl font-black text-slate-900 font-mono tabular-nums mt-1">1.2 días</div>
            <div className="text-[11px] text-emerald-600 mt-0.5">Meta corporativa: &lt; 3 días</div>
          </div>
          <div className="p-2.5 bg-orange-50 text-orange-600 rounded-lg">
            <Clock className="w-5 h-5" />
          </div>
        </div>

        <div className="p-4 bg-white border border-slate-200 rounded-xl flex items-center justify-between">
          <div>
            <div className="text-xs font-semibold text-slate-500">Tiempo Promedio de Implementación</div>
            <div className="text-xl font-black text-slate-900 font-mono tabular-nums mt-1">45 días</div>
            <div className="text-[11px] text-slate-500 mt-0.5">Desde autorización hasta conclusión</div>
          </div>
          <div className="p-2.5 bg-blue-50 text-blue-600 rounded-lg">
            <TrendingUp className="w-5 h-5" />
          </div>
        </div>

        <div className="p-4 bg-white border border-slate-200 rounded-xl flex items-center justify-between">
          <div>
            <div className="text-xs font-semibold text-slate-500">Actividades Vencidas / Alertas</div>
            <div className="text-xl font-black text-rose-700 font-mono tabular-nums mt-1">{overdueActivities.length}</div>
            <div className="text-[11px] text-slate-500 mt-0.5">Próximas a vencer: {upcomingActivities.length}</div>
          </div>
          <div className="p-2.5 bg-rose-50 text-rose-600 rounded-lg">
            <AlertTriangle className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* Distribution Charts & Grids */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        
        {/* Acciones por Proceso */}
        <div className="p-5 bg-white border border-slate-200/90 rounded-xl shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold text-[#0F1E3D] uppercase tracking-wider flex items-center gap-2">
              <Layers className="w-4 h-4 text-[#F25C05]" />
              <span>Acciones por Proceso Institucional</span>
            </h3>
            <span className="text-xs text-slate-400 font-mono tabular-nums">{Object.keys(byProcess).length} procesos</span>
          </div>

          <div className="space-y-2.5">
            {Object.entries(byProcess).map(([procName, count]) => {
              const pct = Math.round((count / total) * 100);
              return (
                <div key={procName} className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="font-semibold text-slate-800 truncate max-w-[280px]">{procName}</span>
                    <span className="font-mono text-[#1B3B82] font-bold tabular-nums">{count} ({pct}%)</span>
                  </div>
                  <div className="w-full bg-slate-100 h-2 rounded-full overflow-hidden">
                    <div className="bg-[#F25C05] h-full rounded-full" style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Acciones por Área */}
        <div className="p-5 bg-white border border-slate-200/90 rounded-xl shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold text-[#0F1E3D] uppercase tracking-wider flex items-center gap-2">
              <Building2 className="w-4 h-4 text-[#1B3B82]" />
              <span>Acciones por Área Operativa</span>
            </h3>
            <span className="text-xs text-slate-400 font-mono tabular-nums">{Object.keys(byArea).length} áreas</span>
          </div>

          <div className="space-y-2.5">
            {Object.entries(byArea).map(([areaName, count]) => {
              const pct = Math.round((count / total) * 100);
              return (
                <div key={areaName} className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="font-semibold text-slate-800 truncate max-w-[280px]">{areaName}</span>
                    <span className="font-mono text-[#1B3B82] font-bold tabular-nums">{count} ({pct}%)</span>
                  </div>
                  <div className="w-full bg-slate-100 h-2 rounded-full overflow-hidden">
                    <div className="bg-[#1B3B82] h-full rounded-full" style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

      </div>

      {/* Proponents & Authorizers Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        
        {/* Acciones por Creador / Proponente */}
        <div className="p-5 bg-white border border-slate-200 rounded-xl shadow-xs space-y-3">
          <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-2">
            <Users className="w-4 h-4 text-emerald-600" />
            <span>Acciones por Proponente</span>
          </h3>
          <div className="divide-y divide-slate-100">
            {Object.entries(byCreator).map(([name, count]) => (
              <div key={name} className="py-2 flex items-center justify-between text-xs">
                <span className="font-medium text-slate-800">{name}</span>
                <span className="font-mono font-bold text-slate-700 bg-slate-50 px-2 py-0.5 rounded border border-slate-200">
                  {count} acción(es)
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Acciones por Autorizador */}
        <div className="p-5 bg-white border border-slate-200 rounded-xl shadow-xs space-y-3">
          <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-purple-600" />
            <span>Acciones por Autorizador Directivo</span>
          </h3>
          <div className="divide-y divide-slate-100">
            {Object.entries(byAuthorizer).map(([name, count]) => (
              <div key={name} className="py-2 flex items-center justify-between text-xs">
                <span className="font-medium text-slate-800">{name}</span>
                <span className="font-mono font-bold text-slate-700 bg-slate-50 px-2 py-0.5 rounded border border-slate-200">
                  {count} acción(es)
                </span>
              </div>
            ))}
          </div>
        </div>

      </div>

      {/* Upcoming & Overdue Activities Table */}
      <div className="p-5 bg-white border border-slate-200 rounded-xl shadow-xs space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-2">
            <Calendar className="w-4 h-4 text-orange-600" />
            <span>Seguimiento de Actividades Críticas y Vencimientos</span>
          </h3>
          <span className="text-xs text-slate-500">Semáforo de cumplimiento</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <th className="p-2.5 font-semibold">Folio Acción</th>
                <th className="p-2.5 font-semibold">Actividad</th>
                <th className="p-2.5 font-semibold">Responsable</th>
                <th className="p-2.5 font-semibold">Fin Plan</th>
                <th className="p-2.5 font-semibold text-center">Avance</th>
                <th className="p-2.5 font-semibold text-center">Semáforo</th>
                <th className="p-2.5 font-semibold text-right">Acción</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {allActivities.slice(0, 6).map((act) => {
                const isOverdue = act.status !== 'completada' && act.status !== 'cancelada' && act.plannedEndDate < today;
                const isComplete = act.progressPercentage === 100;
                const actTypeMeta = db.getActionTypeMeta(act.action);

                return (
                  <tr key={act.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="p-2.5 font-mono font-bold text-orange-700 whitespace-nowrap">
                      <span className={`mr-1.5 text-[9.5px] px-1.5 py-0.5 rounded border ${getActionTypeBadgeClasses(actTypeMeta.badgeColor)}`}>
                        {actTypeMeta.code}
                      </span>
                      {act.actionFolio}
                    </td>
                    <td className="p-2.5 font-medium text-slate-900 max-w-[280px] truncate">{act.activity}</td>
                    <td className="p-2.5 text-slate-600">{act.responsible}</td>
                    <td className="p-2.5 font-mono text-slate-600">{act.plannedEndDate}</td>
                    <td className="p-2.5 text-center font-mono font-bold">{act.progressPercentage}%</td>
                    <td className="p-2.5 text-center">
                      {isComplete ? (
                        <span className="inline-block w-2.5 h-2.5 rounded-full bg-emerald-500" title="Completada" />
                      ) : isOverdue ? (
                        <span className="inline-block w-2.5 h-2.5 rounded-full bg-rose-500" title="Vencida" />
                      ) : (
                        <span className="inline-block w-2.5 h-2.5 rounded-full bg-amber-500" title="En curso" />
                      )}
                    </td>
                    <td className="p-2.5 text-right">
                      <button
                        onClick={() => onSelectAction(act.action)}
                        className="text-orange-600 hover:text-orange-700 font-semibold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <span>Abrir</span>
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

    </div>
  );
};
