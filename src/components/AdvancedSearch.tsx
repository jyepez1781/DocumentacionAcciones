import React, { useState } from 'react';
import { ImprovementAction, User } from '../types';
import { db } from '../services/db';
import { getActionTypeBadgeClasses } from '../services/actionTypeUtils';
import { 
  ArrowLeft,
  Search, 
  Filter, 
  Download, 
  Bookmark, 
  X, 
  ChevronRight, 
  FileSpreadsheet,
  Check,
  Calendar,
  Layers
} from 'lucide-react';

/** Un texto que empieza con estos signos se ejecutaría como fórmula al abrir el archivo en Excel. */
const csvCell = (value: string) => `"${(/^\s*[=+\-@]/.test(value) ? `'${value}` : value).replace(/"/g, '""')}"`;

interface AdvancedSearchProps {
  actions: ImprovementAction[];
  currentUser: User;
  onSelectAction: (action: ImprovementAction) => void;
  onBack: () => void;
}

export const AdvancedSearch: React.FC<AdvancedSearchProps> = ({
  actions,
  currentUser,
  onSelectAction,
  onBack,
}) => {
  // Query state
  const [query, setQuery] = useState('');
  const [selectedActionType, setSelectedActionType] = useState('');
  const [selectedProcess, setSelectedProcess] = useState('');
  const [selectedArea, setSelectedArea] = useState('');
  const [selectedStatus, setSelectedStatus] = useState('');
  const [selectedProponent, setSelectedProponent] = useState('');
  const [selectedAuthorizer, setSelectedAuthorizer] = useState('');
  const [selectedEffectiveness, setSelectedEffectiveness] = useState('');
  const [onlyOverdueActivities, setOnlyOverdueActivities] = useState(false);
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const actionTypes = db.getActionTypes();
  
  // Favorites
  const [favoriteFilters, setFavoriteFilters] = useState<Array<{ name: string; query: string; status: string }>>([
    { name: 'Acciones de Proveedores y Cero Papel', query: 'Proveedores', status: '' },
    { name: 'Acciones Efectivas Verificadas', query: '', status: 'cerrada' },
  ]);
  const [newFavoriteName, setNewFavoriteName] = useState('');

  const today = new Date().toISOString().slice(0, 10);
  const visibleActions = db.getVisibleActionsForUser(actions, currentUser);

  // Search logic
  const results = visibleActions.filter((action) => {
    // Full text search across all required fields
    if (query.trim()) {
      const q = query.toLowerCase();
      const inFolio = action.folio.toLowerCase().includes(q);
      const inTitle = action.title.toLowerCase().includes(q);
      const inProcess = action.process.toLowerCase().includes(q);
      const inDesc1 = action.section1.description.toLowerCase().includes(q);
      const inDesc2 = action.section2.description.toLowerCase().includes(q);
      const inBenefits = action.section3.benefitsSummaryText.toLowerCase().includes(q);
      const inFormatData = Object.entries(action.customData ?? {}).some(
        ([key, value]) => key !== 'auditadoUserId' && String(value).toLowerCase().includes(q));
      const inProponent = action.section1.proponentName.toLowerCase().includes(q);
      const inAuthorizer = action.section4.authorizerName.toLowerCase().includes(q);
      const inEval = action.section6?.description.toLowerCase().includes(q) || false;
      const inTags = action.tags.some(t => t.toLowerCase().includes(q));
      const inActivities = action.section5.activities.some(act => 
        act.activity.toLowerCase().includes(q) || act.responsible.toLowerCase().includes(q)
      );

      if (!inFolio && !inTitle && !inProcess && !inDesc1 && !inDesc2 && !inBenefits && !inFormatData && !inProponent && !inAuthorizer && !inEval && !inTags && !inActivities) {
        return false;
      }
    }

    if (selectedActionType && db.getActionTypeMeta(action).id !== selectedActionType) return false;
    if (selectedProcess && action.process !== selectedProcess) return false;
    if (selectedArea && action.area !== selectedArea && action.section1.area !== selectedArea) return false;
    if (selectedStatus && action.status !== selectedStatus) return false;
    if (selectedProponent && !action.section1.proponentName.toLowerCase().includes(selectedProponent.toLowerCase())) return false;
    if (selectedAuthorizer && !action.section4.authorizerName.toLowerCase().includes(selectedAuthorizer.toLowerCase())) return false;
    if (selectedEffectiveness && action.section6?.result !== selectedEffectiveness) return false;

    if (onlyOverdueActivities) {
      const hasOverdue = action.section5.activities.some(
        act => act.status !== 'completada' && act.status !== 'cancelada' && act.plannedEndDate < today
      );
      if (!hasOverdue) return false;
    }

    if (dateFrom && action.createdAt.slice(0, 10) < dateFrom) return false;
    if (dateTo && action.createdAt.slice(0, 10) > dateTo) return false;

    return true;
  });

  const handleResetFilters = () => {
    setQuery('');
    setSelectedActionType('');
    setSelectedProcess('');
    setSelectedArea('');
    setSelectedStatus('');
    setSelectedProponent('');
    setSelectedAuthorizer('');
    setSelectedEffectiveness('');
    setOnlyOverdueActivities(false);
    setDateFrom('');
    setDateTo('');
  };

  const handleSaveFavorite = () => {
    if (!newFavoriteName.trim()) return;
    setFavoriteFilters([
      ...favoriteFilters,
      { name: newFavoriteName.trim(), query, status: selectedStatus },
    ]);
    setNewFavoriteName('');
  };

  const handleApplyFavorite = (fav: { query: string; status: string }) => {
    setQuery(fav.query);
    setSelectedStatus(fav.status);
  };

  const handleExportCSV = () => {
    const headers = ['Tipo', 'Folio', 'Titulo', 'Proceso', 'Estado', 'Proponente', 'Autorizador', 'Fecha', 'Efectividad'];
    const rows = results.map((r) => [
      db.getActionTypeMeta(r).name,
      r.folio,
      r.title,
      r.process,
      r.status,
      r.section1.proponentName,
      r.section4.authorizerName,
      r.section1.date,
      r.section6?.result || 'N/A',
    ].map((value) => csvCell(String(value ?? ''))));
    // La marca inicial permite que Excel reconozca las tildes.
    const csv = '\uFEFF' + [headers, ...rows].map((row) => row.join(',')).join('\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `acciones_mejora_export_${today}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-150">
      
      {/* Header */}
      <div className="p-5 bg-white border border-slate-200 rounded-xl shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
            title="Volver a Acciones"
            aria-label="Volver a Acciones"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div>
            <h1 className="text-lg font-bold text-[#0F1E3D] tracking-tight flex items-center gap-2">
              <Search className="w-5 h-5 text-[#F25C05]" />
              <span>Motor de Búsqueda Global y Consulta Avanzada</span>
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Localice acciones por texto completo, indicadores, firmantes, procesos, rangos de fechas y estado de efectividad.
            </p>
          </div>
        </div>

        {db.canExportData(currentUser) && (
          <button
            onClick={handleExportCSV}
            className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
          >
            <FileSpreadsheet className="w-4 h-4 text-emerald-700" />
            <span>Exportar Resultados (CSV)</span>
          </button>
        )}
      </div>

      {/* Main Search Bar & Multi-filter Grid */}
      <div className="p-5 bg-white border border-slate-200 rounded-xl shadow-xs space-y-4">
        
        {/* Full text input */}
        <div className="relative">
          <Search className="w-5 h-5 text-slate-400 absolute left-3.5 top-3" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Búsqueda por texto libre en situaciones, beneficios, actividades, actas y códigos..."
            className="w-full text-sm pl-11 pr-4 py-2.5 border border-slate-300 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-orange-500 font-medium"
          />
        </div>

        {/* Filter dropdowns grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 pt-1">
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">Tipo de Acción:</label>
            <select
              value={selectedActionType}
              onChange={(e) => setSelectedActionType(e.target.value)}
              className="w-full text-xs px-2.5 py-1.5 border border-slate-300 rounded bg-white"
            >
              <option value="">Todos los tipos</option>
              {actionTypes.map((t) => (
                <option key={t.id} value={t.id}>
                  [{t.code}] {t.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">Proceso:</label>
            <input
              type="text"
              value={selectedProcess}
              onChange={(e) => setSelectedProcess(e.target.value)}
              placeholder="Ej. CALIFICACIÓN DE PROVEEDORES..."
              className="w-full text-xs px-2.5 py-1.5 border border-slate-300 rounded bg-white"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">Estado de Flujo:</label>
            <select
              value={selectedStatus}
              onChange={(e) => setSelectedStatus(e.target.value)}
              className="w-full text-xs px-2.5 py-1.5 border border-slate-300 rounded bg-white"
            >
              <option value="">Todos los estados</option>
              <option value="borrador">Borrador</option>
              <option value="enviado_revision">Enviado a Revisión</option>
              <option value="pendiente_autorizacion">Pendiente de Autorización</option>
              <option value="autorizado">Autorizado</option>
              <option value="rechazado">Rechazado</option>
              <option value="en_implementacion">En Implementación</option>
              <option value="pendiente_evaluacion">Pendiente de Evaluación</option>
              <option value="efectiva">Efectiva</option>
              <option value="parcialmente_efectiva">Parcialmente Efectiva</option>
              <option value="no_efectiva">No Efectiva</option>
              <option value="cerrada">Cerrada</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">Proponente:</label>
            <input
              type="text"
              value={selectedProponent}
              onChange={(e) => setSelectedProponent(e.target.value)}
              placeholder="Ej. Ruth Castillo..."
              className="w-full text-xs px-2.5 py-1.5 border border-slate-300 rounded bg-white"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">Resultado Efectividad:</label>
            <select
              value={selectedEffectiveness}
              onChange={(e) => setSelectedEffectiveness(e.target.value)}
              className="w-full text-xs px-2.5 py-1.5 border border-slate-300 rounded bg-white"
            >
              <option value="">Cualquier resultado</option>
              <option value="Efectiva">Efectiva</option>
              <option value="Parcialmente efectiva">Parcialmente efectiva</option>
              <option value="No efectiva">No efectiva</option>
            </select>
          </div>
        </div>

        {/* Date Ranges & Checkbox */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1 border-t border-slate-100 items-end">
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">Fecha Creación Desde:</label>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="w-full text-xs p-1.5 border border-slate-300 rounded font-mono"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">Fecha Creación Hasta:</label>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="w-full text-xs p-1.5 border border-slate-300 rounded font-mono"
            />
          </div>

          <div className="flex items-center gap-2 pb-1">
            <input
              type="checkbox"
              id="overdueCheckbox"
              checked={onlyOverdueActivities}
              onChange={(e) => setOnlyOverdueActivities(e.target.checked)}
              className="rounded text-orange-600 focus:ring-orange-500 cursor-pointer"
            />
            <label htmlFor="overdueCheckbox" className="text-xs text-slate-700 cursor-pointer font-medium">
              Solo acciones con actividades vencidas
            </label>
          </div>
        </div>

        {/* Action strip */}
        <div className="pt-2 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 text-xs">
          <div className="flex items-center gap-3">
            <span className="text-slate-500">Coincidencias: <strong>{results.length}</strong></span>
            <button
              onClick={handleResetFilters}
              className="text-orange-600 hover:underline cursor-pointer"
            >
              Restablecer todos los filtros
            </button>
          </div>

          {/* Save to favorites */}
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={newFavoriteName}
              onChange={(e) => setNewFavoriteName(e.target.value)}
              placeholder="Nombre del filtro favorito..."
              className="text-xs px-2.5 py-1 border border-slate-300 rounded"
            />
            <button
              onClick={handleSaveFavorite}
              className="px-2.5 py-1 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded flex items-center gap-1"
            >
              <Bookmark className="w-3 h-3" />
              <span>Guardar Favorito</span>
            </button>
          </div>
        </div>

        {/* Favorite filters chips */}
        {favoriteFilters.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <span className="text-[11px] text-slate-400">Favoritos:</span>
            {favoriteFilters.map((fav, i) => (
              <button
                key={i}
                onClick={() => handleApplyFavorite(fav)}
                className="text-[11px] bg-slate-100 hover:bg-slate-200 text-slate-700 px-2 py-0.5 rounded cursor-pointer transition-colors"
              >
                ★ {fav.name}
              </button>
            ))}
          </div>
        )}

      </div>

      {/* Results List */}
      <div className="space-y-3">
        {results.map((action) => {
          const typeMeta = db.getActionTypeMeta(action);
          return (
          <div
            key={action.id}
            className="p-5 bg-white border border-slate-200 rounded-xl hover:border-slate-300 hover:shadow-xs transition-all flex flex-col md:flex-row md:items-center justify-between gap-4"
          >
            <div className="space-y-1.5 flex-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className={`text-[10.5px] font-mono font-bold px-2 py-0.5 rounded border ${getActionTypeBadgeClasses(typeMeta.badgeColor)}`}>
                  {typeMeta.code} · {typeMeta.shortName}
                </span>
                <span className="font-mono font-bold text-orange-600 text-sm">{action.folio}</span>
                <span className="text-slate-300">·</span>
                <span className="font-semibold text-slate-800 uppercase">{action.process}</span>
                <span className="text-slate-300">·</span>
                <span className="text-slate-500 font-mono">v{action.recordVersion}</span>
                <span className="text-slate-300">·</span>
                <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-800 uppercase">
                  {action.status}
                </span>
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
                {action.section6?.result && (
                  <>
                    <span>·</span>
                    <span>Efectividad: <strong className="text-emerald-700">{action.section6.result}</strong></span>
                  </>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0 self-end md:self-center">
              <button
                onClick={() => onSelectAction(action)}
                className="px-4 py-1.5 text-xs font-bold text-white bg-[#1B3B82] hover:bg-[#152E68] rounded-lg shadow-xs flex items-center gap-1 cursor-pointer"
              >
                <span>Detalle</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
          );
        })}

        {results.length === 0 && (
          <div className="p-12 text-center bg-white border border-slate-200 rounded-xl space-y-2">
            <Search className="w-8 h-8 text-slate-300 mx-auto" />
            <h4 className="text-sm font-bold text-slate-700">No se encontraron resultados</h4>
            <p className="text-xs text-slate-400">
              Pruebe ajustando o limpiando los filtros de búsqueda avanzados.
            </p>
          </div>
        )}
      </div>

    </div>
  );
};
