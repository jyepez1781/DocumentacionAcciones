import React, { useState } from 'react';
import { db } from '../services/db';
import { AuditRecord, User } from '../types';
import { Shield, Search, Filter, History, Lock, FileSpreadsheet } from 'lucide-react';

interface AuditViewProps {
  currentUser: User;
}

export const AuditView: React.FC<AuditViewProps> = ({ currentUser }) => {
  const [logs] = useState<AuditRecord[]>(db.getAuditLogs());
  const [searchTerm, setSearchTerm] = useState('');
  const [filterAction, setFilterAction] = useState('all');

  if (!db.canViewAudit(currentUser)) {
    return (
      <div className="p-10 bg-white border border-rose-200 rounded-xl shadow-xs text-center space-y-2">
        <Lock className="w-8 h-8 text-rose-500 mx-auto" />
        <h2 className="text-sm font-bold text-slate-900">Acceso Restringido a Auditoría</h2>
        <p className="text-xs text-slate-500 max-w-md mx-auto">
          Su rol actual no tiene asignado el permiso «Consultar pista inmutable de auditoría».
        </p>
      </div>
    );
  }

  const filtered = logs.filter((log) => {
    const matchesSearch =
      searchTerm === '' ||
      log.entityId.toLowerCase().includes(searchTerm.toLowerCase()) ||
      log.userName.toLowerCase().includes(searchTerm.toLowerCase()) ||
      log.details.toLowerCase().includes(searchTerm.toLowerCase()) ||
      log.action.toLowerCase().includes(searchTerm.toLowerCase());

    const matchesAction = filterAction === 'all' || log.action === filterAction;
    return matchesSearch && matchesAction;
  });

  return (
    <div className="space-y-6 animate-in fade-in duration-150">
      
      {/* Header */}
      <div className="p-5 bg-white border border-slate-200 rounded-xl shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-lg font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <Shield className="w-5 h-5 text-orange-600" />
            <span>Pista de Auditoría e Integridad del Sistema</span>
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Registro secuencial inmutable de accesos, firmas electrónicas, autorizaciones y modificaciones de registros.
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs text-slate-500 bg-slate-50 px-3 py-1.5 rounded-lg border border-slate-200">
          <Lock className="w-3.5 h-3.5 text-emerald-600" />
          <span>Registros protegidos contra alteración</span>
        </div>
      </div>

      {/* Filter toolbar */}
      <div className="p-4 bg-white border border-slate-200 rounded-xl shadow-xs flex flex-col sm:flex-row items-center gap-3">
        <div className="relative flex-1 w-full">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Buscar por folio, usuario, acción o detalle en auditoría..."
            className="w-full text-xs pl-9 pr-3 py-2 border border-slate-300 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-orange-500"
          />
        </div>

        <div className="w-full sm:w-60">
          <select
            value={filterAction}
            onChange={(e) => setFilterAction(e.target.value)}
            className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg bg-white"
          >
            <option value="all">Todas las operaciones</option>
            <option value="PROPUESTA_FIRMADA">Firmas de Propuesta</option>
            <option value="AUTORIZACION_FIRMADA">Firmas de Autorización</option>
            <option value="REVISION_APROBADA">Revisiones de Calidad</option>
            <option value="IMPLEMENTACION_CONCLUIDA">Cierres de Implementación</option>
            <option value="VERIFICACION_EFECTIVIDAD_FIRMADA">Verificaciones de Efectividad</option>
            <option value="ACTUALIZAR_ACCION">Actualizaciones Generales</option>
          </select>
        </div>
      </div>

      {/* Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <th className="p-3 font-semibold">Fecha y Hora</th>
                <th className="p-3 font-semibold">Usuario y Rol</th>
                <th className="p-3 font-semibold">Operación</th>
                <th className="p-3 font-semibold">Folio / Entidad</th>
                <th className="p-3 font-semibold">Detalles del Evento</th>
                <th className="p-3 font-semibold font-mono text-center">IP</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((log) => (
                <tr key={log.id} className="hover:bg-slate-50/50">
                  <td className="p-3 font-mono text-slate-500 whitespace-nowrap align-top">
                    {new Date(log.timestamp).toLocaleString('es-EC')}
                  </td>
                  <td className="p-3 align-top">
                    <div className="font-bold text-slate-900">{log.userName}</div>
                    <div className="text-[10px] text-slate-400 uppercase">{log.userRole}</div>
                  </td>
                  <td className="p-3 align-top">
                    <span className="font-mono font-semibold text-[11px] bg-slate-100 text-slate-800 px-2 py-0.5 rounded">
                      {log.action}
                    </span>
                  </td>
                  <td className="p-3 font-mono font-bold text-orange-700 align-top">
                    {log.entityId}
                  </td>
                  <td className="p-3 text-slate-700 leading-relaxed align-top">
                    {log.details}
                  </td>
                  <td className="p-3 font-mono text-[11px] text-slate-400 text-center align-top">
                    {log.ipAddress}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

    </div>
  );
};
