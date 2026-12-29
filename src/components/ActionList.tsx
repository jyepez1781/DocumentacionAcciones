import React, { useState, useEffect } from 'react';
import { ImprovementAction, ActionStatus, User, ActionTypeId } from '../types';
import { db } from '../services/db';
import { getActionTypeBadgeClasses } from '../services/actionTypeUtils';
import { ShareActionModal } from './ShareActionModal';
import {
  Plus,
  Search,
  Printer,
  FileText,
  ChevronRight,
  ChevronLeft,
  ChevronDown,
  Building2,
  Share2,
  Eye,
  ShieldCheck,
  Users,
  PenTool,
  FolderOpen,
  AlertTriangle,
  X,
} from 'lucide-react';

interface ActionListProps {
  actions: ImprovementAction[];
  currentUser: User;
  selectedTypeFilter?: string;
  onTypeFilterChange?: (typeId: string) => void;
  onSelectAction: (action: ImprovementAction) => void;
  onOpenOfficialView: (action: ImprovementAction) => void;
  onCreateNewAction: (initialType?: ActionTypeId) => void;
}

const STATUS_LABELS: Record<ActionStatus, { label: string; color: string }> = {
  borrador: { label: 'Borrador', color: 'bg-slate-100 text-slate-700' },
  enviado_revision: { label: 'Enviado a Revisión', color: 'bg-amber-100 text-amber-800' },
  en_correccion: { label: 'En Corrección', color: 'bg-orange-100 text-orange-800' },
  revisado: { label: 'Revisado', color: 'bg-blue-100 text-blue-800' },
  pendiente_autorizacion: { label: 'Pend. Autorización', color: 'bg-purple-100 text-purple-800' },
  autorizado: { label: 'Autorizado', color: 'bg-emerald-100 text-emerald-800' },
  rechazado: { label: 'Rechazado', color: 'bg-rose-100 text-rose-800' },
  en_implementacion: { label: 'En Implementación', color: 'bg-blue-100 text-blue-800' },
  pendiente_evaluacion: { label: 'Pend. Evaluación', color: 'bg-amber-100 text-amber-800' },
  en_evaluacion: { label: 'En Evaluación', color: 'bg-yellow-100 text-yellow-800' },
  efectiva: { label: 'Efectiva', color: 'bg-emerald-100 text-emerald-800' },
  parcialmente_efectiva: { label: 'Parcialmente Efectiva', color: 'bg-amber-100 text-amber-800' },
  no_efectiva: { label: 'No Efectiva', color: 'bg-rose-100 text-rose-800' },
  cerrada: { label: 'Cerrada', color: 'bg-slate-100 text-slate-800' },
  cancelada: { label: 'Cancelada', color: 'bg-slate-100 text-slate-500' },
};

type MyScopeFilter = 'all' | 'department' | 'created' | 'involved';
type ActionTab = 'mine' | 'shared' | 'global';

const PAGE_SIZE = 10;

export const ActionList: React.FC<ActionListProps> = ({
  actions,
  currentUser,
  selectedTypeFilter,
  onTypeFilterChange,
  onSelectAction,
  onOpenOfficialView,
  onCreateNewAction,
}) => {
  const [activeTab, setActiveTab] = useState<ActionTab>('mine');
  const [searchTerm, setSearchTerm] = useState('');
  const [localTypeFilter, setLocalTypeFilter] = useState<string>('all');
  const typeFilter = selectedTypeFilter !== undefined ? selectedTypeFilter : localTypeFilter;
  const setTypeFilter = (nextType: string) => {
    if (onTypeFilterChange) {
      onTypeFilterChange(nextType);
    } else {
      setLocalTypeFilter(nextType);
    }
  };
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [processFilter, setProcessFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<'date' | 'folio' | 'status'>('date');
  const [myScopeFilter, setMyScopeFilter] = useState<MyScopeFilter>('all');
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [collapsedDepts, setCollapsedDepts] = useState<Record<string, boolean>>({});
  const [shareTargetAction, setShareTargetAction] = useState<ImprovementAction | null>(null);
  const [permissionNotice, setPermissionNotice] = useState(false);

  const actionTypes = db.getActionTypes();
  const activeTypeMeta =
    typeFilter !== 'all' ? actionTypes.find((t) => t.id === typeFilter) : undefined;

  const userAreaInfo = db.getUserAreaInfo(currentUser);
  const isGlobalRole =
    db.hasActiveRole(currentUser, 'admin') ||
    db.hasActiveRole(currentUser, 'auditor') ||
    db.hasPermission(currentUser, 'consultar_auditoria');
  const canCreate = db.canCreateAction(currentUser);
  const canPrintOfficial = db.canPrintOfficial(currentUser);

  const handleCreateClick = () => {
    if (canCreate) {
      setPermissionNotice(false);
      onCreateNewAction(typeFilter !== 'all' ? (typeFilter as ActionTypeId) : undefined);
    } else {
      setPermissionNotice(true);
    }
  };

  // If user switches away from a global role while on 'global' tab, fallback to 'mine'
  useEffect(() => {
    if (activeTab === 'global' && !isGlobalRole) {
      setActiveTab('mine');
    }
  }, [activeTab, isGlobalRole]);

  // Reset to page 1 when switching tabs, filters, sort, or user
  useEffect(() => {
    setCurrentPage(1);
  }, [activeTab, searchTerm, typeFilter, statusFilter, processFilter, sortBy, myScopeFilter, currentUser.id]);

  // Filter & sort all visible actions first
  const visibleActions = db.getVisibleActionsForUser(actions, currentUser);

  const applyCommonFilters = (list: ImprovementAction[]) => {
    const res = list.filter((action) => {
      const actionTypeMeta = db.getActionTypeMeta(action);
      const matchesSearch =
        searchTerm === '' ||
        action.folio.toLowerCase().includes(searchTerm.toLowerCase()) ||
        action.title.toLowerCase().includes(searchTerm.toLowerCase()) ||
        action.process.toLowerCase().includes(searchTerm.toLowerCase()) ||
        action.section1.description.toLowerCase().includes(searchTerm.toLowerCase()) ||
        action.section1.proponentName.toLowerCase().includes(searchTerm.toLowerCase()) ||
        action.section1.area.toLowerCase().includes(searchTerm.toLowerCase()) ||
        actionTypeMeta.name.toLowerCase().includes(searchTerm.toLowerCase());

      const matchesType = typeFilter === 'all' || actionTypeMeta.id === typeFilter;
      const matchesStatus = statusFilter === 'all' || action.status === statusFilter;
      const matchesProcess = processFilter === 'all' || action.process === processFilter;
      return matchesSearch && matchesType && matchesStatus && matchesProcess;
    });

    res.sort((a, b) => {
      if (sortBy === 'date') {
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      }
      if (sortBy === 'folio') {
        return a.folio.localeCompare(b.folio);
      }
      return a.status.localeCompare(b.status);
    });

    return res;
  };

  const filteredVisible = applyCommonFilters(visibleActions);

  // Classify into Mis Acciones, Compartidas Conmigo, and Global Admin/Auditor
  const myActionsAll: ImprovementAction[] = [];
  const sharedWithMeActions: ImprovementAction[] = [];
  const globalOnlyActions: ImprovementAction[] = [];

  for (const act of filteredVisible) {
    const rel = db.getActionRelationForUser(act, currentUser);
    if (rel.bucket === 'mine') {
      myActionsAll.push(act);
    } else if (rel.bucket === 'shared') {
      sharedWithMeActions.push(act);
    } else if (rel.bucket === 'global_only') {
      globalOnlyActions.push(act);
    }
  }

  // Sub-filter for Mis Acciones
  const myActionsFiltered = myActionsAll.filter((act) => {
    const rel = db.getActionRelationForUser(act, currentUser);
    if (myScopeFilter === 'department') return rel.isSameDepartment;
    if (myScopeFilter === 'created') return rel.isCreator;
    if (myScopeFilter === 'involved') return rel.isParticipantOrSigner || rel.isSignatureRequestedPending;
    return true;
  });

  // Sort grouped-by-department tabs by department first so groups remain contiguous across pages
  const sortGroupedByDept = (list: ImprovementAction[]) => {
    return [...list].sort((a, b) => {
      const deptA = db.getActionDepartmentInfo(a).name;
      const deptB = db.getActionDepartmentInfo(b).name;
      const cmp = deptA.localeCompare(deptB);
      if (cmp !== 0) return cmp;
      if (sortBy === 'folio') return a.folio.localeCompare(b.folio);
      if (sortBy === 'status') return a.status.localeCompare(b.status);
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
  };

  const sharedSorted = sortGroupedByDept(sharedWithMeActions);
  const globalSorted = sortGroupedByDept(globalOnlyActions);

  // Determine active dataset for pagination (10 actions per page)
  const activeDataset =
    activeTab === 'mine'
      ? myActionsFiltered
      : activeTab === 'shared'
      ? sharedSorted
      : globalSorted;

  const totalItems = activeDataset.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const startIdx = (safePage - 1) * PAGE_SIZE;
  const endIdx = Math.min(startIdx + PAGE_SIZE, totalItems);
  const paginatedItems = activeDataset.slice(startIdx, endIdx);

  // Group actions by Department helper
  const groupByDepartment = (list: ImprovementAction[]) => {
    const groups: Record<string, { code: string; name: string; items: ImprovementAction[] }> = {};
    for (const act of list) {
      const dept = db.getActionDepartmentInfo(act);
      const key = `${dept.code}::${dept.name}`;
      if (!groups[key]) {
        groups[key] = { code: dept.code, name: dept.name, items: [] };
      }
      groups[key].items.push(act);
    }
    return Object.values(groups).sort((a, b) => a.name.localeCompare(b.name));
  };

  const sharedPageGroupedByDept = activeTab === 'shared' ? groupByDepartment(paginatedItems) : [];
  const globalPageGroupedByDept = activeTab === 'global' ? groupByDepartment(paginatedItems) : [];

  const toggleDeptCollapse = (key: string) => {
    setCollapsedDepts((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const distinctProcesses = Array.from(new Set(visibleActions.map((a) => a.process)));

  const renderActionCard = (action: ImprovementAction, mode: 'mine' | 'shared' | 'global') => {
    const statusMeta = STATUS_LABELS[action.status] || {
      label: action.status,
      color: 'bg-slate-100 text-slate-700',
    };
    const progress = action.section5.generalProgress || 0;
    const rel = db.getActionRelationForUser(action, currentUser);
    const deptInfo = db.getActionDepartmentInfo(action);
    const typeMeta = db.getActionTypeMeta(action);
    const canShare = db.canShareAction(action, currentUser);
    const observerCount = (action.sharedWith || []).length;

    return (
      <div
        key={action.id}
        className={`p-5 bg-white border rounded-xl hover:shadow-xs transition-all flex flex-col md:flex-row md:items-center justify-between gap-4 ${
          rel.isSignatureRequestedPending
            ? 'border-purple-300 ring-1 ring-purple-100'
            : 'border-slate-200 hover:border-slate-300'
        }`}
      >
        {/* Left Column */}
        <div className="space-y-2 flex-1 min-w-0">
          {/* Meta row */}
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className={`text-[10.5px] font-mono font-bold px-2 py-0.5 rounded border ${getActionTypeBadgeClasses(typeMeta.badgeColor)}`}>
              {typeMeta.code} · {typeMeta.shortName}
            </span>

            <span className="font-mono font-extrabold text-orange-600 tracking-tight text-sm">
              {action.folio}
            </span>

            <span className={`text-[11px] font-bold px-2 py-0.5 rounded ${statusMeta.color}`}>
              {statusMeta.label}
            </span>

            <span className="text-slate-300">·</span>
            <span className="font-semibold text-slate-700 uppercase tracking-tight truncate max-w-[220px]">
              {action.process}
            </span>

            <span className="text-slate-300">·</span>
            <span className="text-slate-500 font-mono text-[11px]">
              [{deptInfo.code}] {deptInfo.name}
            </span>
          </div>

          {/* Relation & Involvement indicators */}
          <div className="flex flex-wrap items-center gap-1.5 text-[10.5px]">
            {rel.isCreator && (
              <span className="font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded">
                Creada por mí
              </span>
            )}
            {rel.isSameDepartment && (
              <span className="font-semibold text-slate-700 bg-slate-100 border border-slate-200 px-2 py-0.5 rounded inline-flex items-center gap-1">
                <Building2 className="w-3 h-3 text-slate-500" />
                Mi Departamento ({userAreaInfo.code})
              </span>
            )}
            {rel.isSignatureRequestedPending && (
              <span className="font-bold text-purple-800 bg-purple-50 border border-purple-200 px-2 py-0.5 rounded inline-flex items-center gap-1">
                <PenTool className="w-3 h-3 text-purple-600" />
                Firma Solicitada Pendiente
              </span>
            )}
            {!rel.isSignatureRequestedPending && rel.isParticipantOrSigner && !rel.isCreator && (
              <span className="font-semibold text-indigo-800 bg-indigo-50 border border-indigo-200 px-2 py-0.5 rounded inline-flex items-center gap-1">
                <ShieldCheck className="w-3 h-3 text-indigo-600" />
                Firmante / Involucrado
              </span>
            )}
            {(mode === 'shared' || rel.isObserver) && (
              <span className="font-bold text-blue-800 bg-blue-50 border border-blue-200 px-2 py-0.5 rounded inline-flex items-center gap-1">
                <Eye className="w-3 h-3 text-blue-600" />
                Observador (Solo lectura)
              </span>
            )}
            {observerCount > 0 && mode !== 'shared' && (
              <span className="text-slate-500 bg-slate-50 border border-slate-200 px-2 py-0.5 rounded inline-flex items-center gap-1">
                <Users className="w-3 h-3 text-slate-400" />
                {observerCount} observador(es)
              </span>
            )}
          </div>

          {/* Title */}
          <h3 className="text-sm font-bold text-slate-900 leading-snug">{action.title}</h3>

          {/* Description excerpt */}
          <p className="text-xs text-slate-600 line-clamp-2 leading-relaxed">
            {action.section1.description}
          </p>

          {/* Shared note if observer */}
          {mode === 'shared' && rel.observerRecord && (
            <div className="p-2 bg-blue-50/60 border border-blue-100 rounded-lg text-[11px] text-blue-900">
              <span>
                Compartida por <strong>{rel.observerRecord.sharedByUserName}</strong> el{' '}
                {new Date(rel.observerRecord.sharedAt).toLocaleDateString('es-EC')}
              </span>
              {rel.observerRecord.note && (
                <span className="italic text-blue-700"> — “{rel.observerRecord.note}”</span>
              )}
            </div>
          )}

          {/* Implementation progress bar */}
          {(action.status === 'en_implementacion' || action.section5.activities.length > 0) && (
            <div className="pt-1 max-w-md">
              <div className="flex justify-between text-[11px] text-slate-500 mb-1 font-mono">
                <span>Avance de Actividades ({action.section5.activities.length} tareas):</span>
                <span className="font-bold text-slate-800">{progress}%</span>
              </div>
              <div className="w-full bg-slate-100 h-1.5 rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all ${
                    progress === 100 ? 'bg-emerald-600' : 'bg-blue-600'
                  }`}
                  style={{ width: `${progress}%` }}
                />
              </div>
            </div>
          )}

          {/* Footer details */}
          <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500 pt-1">
            <span>
              Proponente: <strong className="text-slate-700">{action.section1.proponentName}</strong>
            </span>
            <span>·</span>
            <span>
              Área: <strong className="text-slate-700">{deptInfo.name}</strong>
            </span>
            <span>·</span>
            <span>
              Fecha: <strong className="text-slate-700">{action.section1.date}</strong>
            </span>
            {action.section4.decision && (
              <>
                <span>·</span>
                <span>
                  Autorización:{' '}
                  <strong
                    className={
                      action.section4.decision === 'SI' ? 'text-emerald-700' : 'text-rose-700'
                    }
                  >
                    {action.section4.decision}
                  </strong>
                </span>
              </>
            )}
          </div>
        </div>

        {/* Right Column: Action Buttons */}
        <div className="flex flex-wrap items-center gap-2 shrink-0 self-end md:self-center">
          {canShare && (
            <button
              onClick={() => setShareTargetAction(action)}
              className="px-3 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer"
              title="Compartir acción con observadores"
            >
              <Share2 className="w-3.5 h-3.5" />
              <span>Compartir</span>
            </button>
          )}

          {canPrintOfficial && (
            <button
              onClick={() => onOpenOfficialView(action)}
              className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer"
              title="Ver Formato Oficial Imprimible"
            >
              <Printer className="w-3.5 h-3.5 text-slate-600" />
              <span>Formato Oficial</span>
            </button>
          )}

          <button
            onClick={() => onSelectAction(action)}
            className="px-4 py-1.5 text-xs font-bold text-white bg-[#1B3B82] hover:bg-[#152E68] rounded-lg shadow-xs flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <span>Abrir Detalle</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-150">
      {/* Header bar */}
      <div className="p-5 bg-white border border-slate-200/90 rounded-xl shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-lg font-bold text-[#0F1E3D] tracking-tight flex items-center gap-2 flex-wrap">
            <FileText className="w-5 h-5 text-[#F25C05]" />
            <span>
              {activeTypeMeta
                ? `Consulta de ${activeTypeMeta.name} (${activeTypeMeta.code})`
                : 'Consulta General de Acciones por Tipo y Departamento'}
            </span>
            {activeTypeMeta && (
              <span className={`text-[11px] font-mono font-bold px-2 py-0.5 rounded border ${getActionTypeBadgeClasses(activeTypeMeta.badgeColor)}`}>
                {activeTypeMeta.documentCode}
              </span>
            )}
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Departamento activo:{' '}
            <strong className="text-[#1B3B82]">
              [{userAreaInfo.code}] {userAreaInfo.name}
            </strong>{' '}
            · Consulta unificada de acciones de mejora, preventivas y correctivas propias, del departamento, con firma solicitada y compartidas.
          </p>
        </div>

        <button
          onClick={handleCreateClick}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-bold text-white bg-[#F25C05] hover:bg-[#D94E04] rounded-lg shadow-xs transition-colors shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>{activeTypeMeta ? `Nueva ${activeTypeMeta.name}` : 'Crear Nueva Acción'}</span>
        </button>
      </div>

      {/* Prominent Action Type Consultation Switcher */}
      <div className="p-3 bg-white border border-slate-200/90 rounded-xl shadow-xs">
        <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
          <button
            type="button"
            onClick={() => setTypeFilter('all')}
            className={`px-3.5 py-2 rounded-lg text-xs font-bold whitespace-nowrap flex items-center gap-2 transition-all cursor-pointer border ${
              typeFilter === 'all'
                ? 'bg-[#1B3B82] text-white border-[#1B3B82] shadow-xs'
                : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-[#EEF3FB]'
            }`}
          >
            <span>Todas las Acciones</span>
            <span
              className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono ${
                typeFilter === 'all' ? 'bg-white/20 text-white' : 'bg-white text-[#1B3B82] border border-blue-200'
              }`}
            >
              {visibleActions.length}
            </span>
          </button>

          {actionTypes.map((typeItem) => {
            const count = visibleActions.filter(
              (a) => db.getActionTypeMeta(a).id === typeItem.id
            ).length;
            const isSelected = typeFilter === typeItem.id;
            return (
              <button
                key={typeItem.id}
                type="button"
                onClick={() => setTypeFilter(typeItem.id)}
                className={`px-3.5 py-2 rounded-lg text-xs font-bold whitespace-nowrap flex items-center gap-2 transition-all cursor-pointer border ${
                  isSelected
                    ? 'bg-[#FFF5EE] text-[#0F1E3D] border-[#F25C05] ring-1 ring-orange-200 shadow-xs'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                <span className={`text-[10px] font-mono font-extrabold px-1.5 py-0.5 rounded border ${getActionTypeBadgeClasses(typeItem.badgeColor)}`}>
                  {typeItem.code}
                </span>
                <span>{typeItem.name}</span>
                <span className="px-1.5 py-0.2 rounded-full text-[10px] font-mono bg-slate-100 text-slate-700 border border-slate-200">
                  {count}
                </span>
              </button>
            );
          })}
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

      {/* Filter and search toolbar */}
      <div className="p-4 bg-white border border-slate-200 rounded-xl shadow-xs space-y-3">
        <div className="flex flex-col md:flex-row items-stretch md:items-center gap-3">
          {/* Search box */}
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Buscar por folio, proceso, área, proponente o descripción..."
              className="w-full text-xs pl-9 pr-3 py-2 border border-slate-300 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-orange-500"
            />
          </div>

          {/* Action Type filter */}
          <div className="w-full md:w-48">
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg bg-white focus:outline-hidden focus:ring-2 focus:ring-orange-500"
            >
              <option value="all">Todos los tipos</option>
              {actionTypes.map((t) => (
                <option key={t.id} value={t.id}>
                  [{t.code}] {t.name}
                </option>
              ))}
            </select>
          </div>

          {/* Status filter */}
          <div className="w-full md:w-48">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg bg-white focus:outline-hidden focus:ring-2 focus:ring-orange-500"
            >
              <option value="all">Todos los estados</option>
              <option value="borrador">Borrador</option>
              <option value="enviado_revision">Enviado a Revisión</option>
              <option value="en_correccion">En Corrección</option>
              <option value="revisado">Revisado</option>
              <option value="pendiente_autorizacion">Pendiente de Autorización</option>
              <option value="autorizado">Autorizado</option>
              <option value="rechazado">Rechazado</option>
              <option value="en_implementacion">En Implementación</option>
              <option value="pendiente_evaluacion">Pendiente de Evaluación</option>
              <option value="efectiva">Efectiva</option>
              <option value="parcialmente_efectiva">Parcialmente Efectiva</option>
              <option value="no_efectiva">No Efectiva</option>
              <option value="cerrada">Cerrada</option>
              <option value="cancelada">Cancelada</option>
            </select>
          </div>

          {/* Process filter */}
          <div className="w-full md:w-52">
            <select
              value={processFilter}
              onChange={(e) => setProcessFilter(e.target.value)}
              className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg bg-white focus:outline-hidden focus:ring-2 focus:ring-orange-500 truncate"
            >
              <option value="all">Todos los procesos</option>
              {distinctProcesses.map((proc) => (
                <option key={proc} value={proc}>
                  {proc}
                </option>
              ))}
            </select>
          </div>

          {/* Sort By */}
          <div className="w-full md:w-44">
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as 'date' | 'folio' | 'status')}
              className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg bg-white focus:outline-hidden focus:ring-2 focus:ring-orange-500"
            >
              <option value="date">Ordenar por Fecha</option>
              <option value="folio">Ordenar por Folio</option>
              <option value="status">Ordenar por Estado</option>
            </select>
          </div>
        </div>

        {/* Summary strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 pt-1 border-t border-slate-100">
          <div className="flex flex-wrap items-center gap-3">
            <span>
              Mis Acciones / Depto.: <strong className="text-slate-900">{myActionsAll.length}</strong>
            </span>
            <span>·</span>
            <span>
              Compartidas Conmigo: <strong className="text-blue-700">{sharedWithMeActions.length}</strong>
            </span>
            {isGlobalRole && (
              <>
                <span>·</span>
                <span>
                  Otras Áreas (Global): <strong className="text-slate-700">{globalOnlyActions.length}</strong>
                </span>
              </>
            )}
          </div>

          {(searchTerm || typeFilter !== 'all' || statusFilter !== 'all' || processFilter !== 'all') && (
            <button
              onClick={() => {
                setSearchTerm('');
                setTypeFilter('all');
                setStatusFilter('all');
                setProcessFilter('all');
              }}
              className="text-orange-600 hover:underline cursor-pointer text-xs"
            >
              Limpiar filtros
            </button>
          )}
        </div>
      </div>

      {/* Main Tabs: Mis Acciones vs Compartidas Conmigo vs Global */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 border-b border-slate-200">
        <button
          type="button"
          onClick={() => setActiveTab('mine')}
          className={`flex items-center gap-2 px-4 py-2.5 text-xs font-bold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
            activeTab === 'mine'
              ? 'bg-[#F25C05] text-white shadow-xs'
              : 'text-slate-600 hover:text-[#1B3B82] hover:bg-white'
          }`}
        >
          <FolderOpen className="w-4 h-4" />
          <span>Mis Acciones / Depto.</span>
          <span
            className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono ${
              activeTab === 'mine' ? 'bg-white/20 text-white' : 'bg-slate-200 text-slate-700'
            }`}
          >
            {myActionsAll.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('shared')}
          className={`flex items-center gap-2 px-4 py-2.5 text-xs font-bold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
            activeTab === 'shared'
              ? 'bg-[#1B3B82] text-white shadow-xs'
              : 'text-slate-600 hover:text-[#1B3B82] hover:bg-white'
          }`}
        >
          <Eye className="w-4 h-4" />
          <span>Compartidas Conmigo (Observador)</span>
          <span
            className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono ${
              activeTab === 'shared' ? 'bg-white/20 text-white' : 'bg-slate-200 text-slate-700'
            }`}
          >
            {sharedWithMeActions.length}
          </span>
        </button>

        {isGlobalRole && (
          <button
            type="button"
            onClick={() => setActiveTab('global')}
            className={`flex items-center gap-2 px-4 py-2.5 text-xs font-bold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'global'
                ? 'bg-[#0F1E3D] text-white shadow-xs'
                : 'text-slate-600 hover:text-[#1B3B82] hover:bg-white'
            }`}
          >
            <ShieldCheck className="w-4 h-4" />
            <span>Supervisión Global (Otras Áreas)</span>
            <span
              className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono ${
                activeTab === 'global' ? 'bg-white/20 text-white' : 'bg-slate-200 text-slate-700'
              }`}
            >
              {globalOnlyActions.length}
            </span>
          </button>
        )}
      </div>

      {/* ================================================================= */}
      {/* TAB 1: MIS ACCIONES DE MEJORA (PROPIAS, DEPTO. E INVOLUCRADO)     */}
      {/* ================================================================= */}
      {activeTab === 'mine' && (
        <section className="space-y-3">
          <div className="p-4 bg-white border border-slate-200/90 rounded-xl shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-extrabold text-[#0F1E3D] uppercase tracking-wide flex items-center gap-2">
                <FolderOpen className="w-4 h-4 text-[#F25C05]" />
                <span>{activeTypeMeta ? `Mis ${activeTypeMeta.name}s` : 'Mis Acciones / Departamento'}</span>
                <span className="font-mono text-xs bg-[#EEF3FB] text-[#1B3B82] border border-blue-200 px-2 py-0.5 rounded">
                  {myActionsFiltered.length}
                </span>
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Acciones de tu departamento (<strong>{userAreaInfo.name}</strong>), creadas por ti o en las que se ha solicitado tu firma / participación.
              </p>
            </div>

            {/* Scope sub-tabs */}
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'all', label: 'Todas' },
                  { id: 'department', label: 'De mi Depto.' },
                  { id: 'created', label: 'Creadas por mí' },
                  { id: 'involved', label: 'Firmas / Participación' },
                ] as Array<{ id: MyScopeFilter; label: string }>
              ).map((tab) => (
                <button
                  key={tab.id}
                  onClick={() => setMyScopeFilter(tab.id)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                    myScopeFilter === tab.id
                      ? 'bg-[#1B3B82] text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-3">
            {paginatedItems.map((action) => renderActionCard(action, 'mine'))}

            {paginatedItems.length === 0 && (
              <div className="p-10 text-center bg-white border border-slate-200 rounded-xl space-y-1.5">
                <FileText className="w-8 h-8 text-slate-300 mx-auto" />
                <h4 className="text-xs font-bold text-slate-700">
                  No hay acciones en este subconjunto
                </h4>
                <p className="text-xs text-slate-400">
                  No se encontraron acciones propias, de tu departamento o con firma solicitada bajo los filtros actuales.
                </p>
              </div>
            )}
          </div>
        </section>
      )}

      {/* ================================================================= */}
      {/* TAB 2: ACCIONES COMPARTIDAS CONMIGO (AGRUPADAS POR DEPTO.)        */}
      {/* ================================================================= */}
      {activeTab === 'shared' && (
        <section className="space-y-3">
          <div className="p-4 bg-white border border-blue-200 rounded-xl shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-extrabold text-slate-900 uppercase tracking-wide flex items-center gap-2">
                <Eye className="w-4 h-4 text-blue-600" />
                <span>Acciones Compartidas Conmigo (Observador)</span>
                <span className="font-mono text-xs bg-blue-50 text-blue-700 border border-blue-200 px-2 py-0.5 rounded">
                  {sharedWithMeActions.length}
                </span>
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Acciones compartidas contigo en modo observador (solo lectura), agrupadas por departamento de origen.
              </p>
            </div>
          </div>

          {sharedPageGroupedByDept.length > 0 ? (
            <div className="space-y-4">
              {sharedPageGroupedByDept.map((group) => {
                const groupKey = `shared-${group.code}-${group.name}`;
                const isCollapsed = collapsedDepts[groupKey];

                return (
                  <div
                    key={groupKey}
                    className="border border-slate-200 rounded-xl overflow-hidden bg-slate-50/50"
                  >
                    <button
                      type="button"
                      onClick={() => toggleDeptCollapse(groupKey)}
                      className="w-full px-4 py-3 bg-white border-b border-slate-200 flex items-center justify-between hover:bg-slate-50 transition-colors cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5">
                        <Building2 className="w-4 h-4 text-blue-600" />
                        <span className="font-mono text-xs font-extrabold text-blue-700 bg-blue-50 px-2 py-0.5 rounded border border-blue-200">
                          {group.code}
                        </span>
                        <span className="text-xs font-bold text-slate-900 uppercase tracking-wide">
                          {group.name}
                        </span>
                        <span className="text-xs text-slate-500 font-mono">
                          ({group.items.length} acción{group.items.length === 1 ? '' : 'es'} en esta página)
                        </span>
                      </div>
                      {isCollapsed ? (
                        <ChevronRight className="w-4 h-4 text-slate-400" />
                      ) : (
                        <ChevronDown className="w-4 h-4 text-slate-400" />
                      )}
                    </button>

                    {!isCollapsed && (
                      <div className="p-3 space-y-3">
                        {group.items.map((act) => renderActionCard(act, 'shared'))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="p-10 text-center bg-white border border-slate-200 rounded-xl space-y-1.5">
              <Share2 className="w-8 h-8 text-slate-300 mx-auto" />
              <h4 className="text-xs font-bold text-slate-700">
                No tienes acciones compartidas de otros departamentos
              </h4>
              <p className="text-xs text-slate-400">
                Cuando un compañero comparta una acción de mejora contigo como observador, aparecerá aquí agrupada por su departamento.
              </p>
            </div>
          )}
        </section>
      )}

      {/* ================================================================= */}
      {/* TAB 3 (SOLO ADMIN / AUDITOR): SUPERVISIÓN GLOBAL POR DEPTO.       */}
      {/* ================================================================= */}
      {activeTab === 'global' && isGlobalRole && (
        <section className="space-y-3">
          <div className="p-4 bg-white border border-slate-300 rounded-xl shadow-xs">
            <h2 className="text-sm font-extrabold text-slate-900 uppercase tracking-wide flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-slate-700" />
              <span>Supervisión Institucional Global (Otros Departamentos)</span>
              <span className="font-mono text-xs bg-slate-100 text-slate-700 border border-slate-200 px-2 py-0.5 rounded">
                {globalOnlyActions.length}
              </span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Visible por su rol de Administrador o Auditor para trazabilidad transversal entre departamentos, agrupadas por área.
            </p>
          </div>

          {globalPageGroupedByDept.length > 0 ? (
            <div className="space-y-4">
              {globalPageGroupedByDept.map((group) => {
                const groupKey = `global-${group.code}-${group.name}`;
                const isCollapsed = collapsedDepts[groupKey];
                return (
                  <div
                    key={groupKey}
                    className="border border-slate-200 rounded-xl overflow-hidden bg-slate-50/50"
                  >
                    <button
                      type="button"
                      onClick={() => toggleDeptCollapse(groupKey)}
                      className="w-full px-4 py-3 bg-white border-b border-slate-200 flex items-center justify-between hover:bg-slate-50 transition-colors cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5">
                        <Building2 className="w-4 h-4 text-slate-600" />
                        <span className="font-mono text-xs font-extrabold text-slate-800 bg-slate-100 px-2 py-0.5 rounded border border-slate-200">
                          {group.code}
                        </span>
                        <span className="text-xs font-bold text-slate-900 uppercase tracking-wide">
                          {group.name}
                        </span>
                        <span className="text-xs text-slate-500 font-mono">
                          ({group.items.length} acción{group.items.length === 1 ? '' : 'es'} en esta página)
                        </span>
                      </div>
                      {isCollapsed ? (
                        <ChevronRight className="w-4 h-4 text-slate-400" />
                      ) : (
                        <ChevronDown className="w-4 h-4 text-slate-400" />
                      )}
                    </button>
                    {!isCollapsed && (
                      <div className="p-3 space-y-3">
                        {group.items.map((act) => renderActionCard(act, 'global'))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="p-10 text-center bg-white border border-slate-200 rounded-xl space-y-1.5">
              <ShieldCheck className="w-8 h-8 text-slate-300 mx-auto" />
              <h4 className="text-xs font-bold text-slate-700">
                No hay acciones en otras áreas
              </h4>
              <p className="text-xs text-slate-400">
                Todas las acciones visibles bajo los filtros actuales pertenecen a tu departamento o ya están en tu bandeja principal.
              </p>
            </div>
          )}
        </section>
      )}

      {/* ================================================================= */}
      {/* PAGINATION BAR (10 ACCIONES DE MEJORA POR PÁGINA)                 */}
      {/* ================================================================= */}
      {totalItems > 0 && (
        <div className="p-4 bg-white border border-slate-200 rounded-xl shadow-xs flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
          <div className="text-slate-600">
            Mostrando{' '}
            <strong className="text-slate-900 font-mono">
              {startIdx + 1}–{endIdx}
            </strong>{' '}
            de <strong className="text-slate-900 font-mono">{totalItems}</strong> acciones{' '}
            <span className="text-slate-400">·</span>{' '}
            <span className="text-slate-500">
              Página <strong className="text-slate-800">{safePage}</strong> de{' '}
              <strong className="text-slate-800">{totalPages}</strong> (10 por página)
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setCurrentPage(safePage - 1)}
              className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-40 disabled:cursor-not-allowed rounded-lg flex items-center gap-1 transition-colors cursor-pointer"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              <span>Anterior</span>
            </button>

            {Array.from({ length: totalPages }, (_, idx) => idx + 1)
              .filter((p) => {
                if (totalPages <= 7) return true;
                if (p === 1 || p === totalPages) return true;
                return Math.abs(p - safePage) <= 1;
              })
              .reduce<Array<number | 'ellipsis'>>((acc, p, idx, arr) => {
                if (idx > 0 && p - (arr[idx - 1] as number) > 1) {
                  acc.push('ellipsis');
                }
                acc.push(p);
                return acc;
              }, [])
              .map((entry, idx) =>
                entry === 'ellipsis' ? (
                  <span key={`el-${idx}`} className="px-1.5 text-slate-400">
                    …
                  </span>
                ) : (
                  <button
                    key={entry}
                    type="button"
                    onClick={() => setCurrentPage(entry)}
                    className={`min-w-[32px] h-8 px-2 text-xs font-bold font-mono rounded-lg transition-colors cursor-pointer ${
                      safePage === entry
                        ? 'bg-[#F25C05] text-white shadow-xs'
                        : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {entry}
                  </button>
                )
              )}

            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setCurrentPage(safePage + 1)}
              className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-40 disabled:cursor-not-allowed rounded-lg flex items-center gap-1 transition-colors cursor-pointer"
            >
              <span>Siguiente</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Share Modal */}
      {shareTargetAction && (
        <ShareActionModal
          isOpen={!!shareTargetAction}
          onClose={() => setShareTargetAction(null)}
          action={shareTargetAction}
          currentUser={currentUser}
          onActionUpdated={(updated) => setShareTargetAction(updated)}
        />
      )}
    </div>
  );
};
