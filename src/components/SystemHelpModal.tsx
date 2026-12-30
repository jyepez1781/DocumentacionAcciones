import React from 'react';
import { X, BookOpen, Layers, ShieldCheck, CheckSquare, GitPullRequest, FileText, Lock } from 'lucide-react';

interface SystemHelpModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const SystemHelpModal: React.FC<SystemHelpModalProps> = ({ isOpen, onClose }) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-150">
      <div className="w-full max-w-4xl bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden max-h-[90vh] flex flex-col">
        
        {/* Header */}
        <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-orange-500 rounded-lg text-white">
              <BookOpen className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold tracking-tight">
                Arquitectura del Sistema y Especificación Funcional
              </h2>
              <p className="text-[11px] text-slate-300">
                SGAD · Sistema de Gestión de Acciones Documental · Carso Infraestructura y Construcción
              </p>
            </div>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content body */}
        <div className="p-6 overflow-y-auto space-y-6 text-xs text-slate-700 leading-relaxed">
          
          {/* 1. Arquitectura Propuesta */}
          <section className="space-y-2">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2 border-b border-slate-200 pb-1">
              <span className="w-5 h-5 rounded-full bg-orange-100 text-orange-700 font-bold flex items-center justify-center text-[10px]">1</span>
              <span>Arquitectura Propuesta</span>
            </h3>
            <p>
              La solución implementa una arquitectura modular desacoplada con 4 capas esenciales:
            </p>
            <ul className="list-disc pl-5 space-y-1">
              <li><strong>Capa de Presentación:</strong> SPA responsive construida con React 19, TypeScript y Tailwind CSS. Cumple con la regla de 60-30-10 de diseño y el Top Bar Contract.</li>
              <li><strong>Capa de Lógica de Negocio y Flujo:</strong> Motor de estados de 15 etapas que evalúa reglas de negocio, segregación de funciones e inmutabilidad posterior a firmas.</li>
              <li><strong>Capa Criptográfica y Firma Electrónica:</strong> Generación de firmas digitales internas con hashes SHA-256 inmutables, sellado de tiempo y código QR de validación en FirmaEC/SGAD.</li>
              <li><strong>Capa de Persistencia y Auditoría:</strong> Base de datos MySQL compartida entre usuarios, con historial inmutable de auditoría, secuencias atómicas de folio y catálogos desacoplados.</li>
            </ul>
          </section>

          {/* 2. Modelo de Datos */}
          <section className="space-y-2">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2 border-b border-slate-200 pb-1">
              <span className="w-5 h-5 rounded-full bg-orange-100 text-orange-700 font-bold flex items-center justify-center text-[10px]">2</span>
              <span>Modelo de Datos</span>
            </h3>
            <p>
              Cada tipo de acción sigue su formato: mejora <strong>FR-GC-26</strong>, preventiva <strong>FR-GC-25</strong> (bitácora) y correctiva <strong>FR-GC-07</strong>. Estructura de la acción de mejora:
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 font-mono text-[11px] bg-slate-50 p-3 rounded-lg border border-slate-200">
              <div>• <code>ImprovementAction</code> (Folio, Estado, Versión, Código, Rev)</div>
              <div>• <code>Section1_CurrentSituation</code> (Fecha, Proponente, Firma)</div>
              <div>• <code>Section2_ProposedSituation</code> (Objetivo, Alcance, Resultado)</div>
              <div>• <code>Section3_Benefits</code> (Items medibles: Cero papel, Calidad...)</div>
              <div>• <code>Section4_Authorization</code> (Decisión Sí/No, Justificación, Firma)</div>
              <div>• <code>Section5_Implementation</code> (Cronograma, Avance %, Semáforo)</div>
              <div>• <code>Section6_Effectiveness</code> (Resultado, Indicadores, Verificador)</div>
              <div>• <code>ChangeRequest</code> (Sección, Valor anterior, Propuesto, v2.0)</div>
            </div>
          </section>

          {/* 3. Matriz de Roles y Permisos (RBAC) */}
          <section className="space-y-2">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2 border-b border-slate-200 pb-1">
              <span className="w-5 h-5 rounded-full bg-orange-100 text-orange-700 font-bold flex items-center justify-center text-[10px]">3</span>
              <span>Matriz de Roles y Permisos (RBAC)</span>
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full text-[11px] border-collapse text-left">
                <thead>
                  <tr className="bg-slate-100 font-bold text-slate-800">
                    <th className="p-1.5 border border-slate-300">Rol</th>
                    <th className="p-1.5 border border-slate-300">Crear / Borrador</th>
                    <th className="p-1.5 border border-slate-300">Revisar</th>
                    <th className="p-1.5 border border-slate-300">Autorizar (Sí/No)</th>
                    <th className="p-1.5 border border-slate-300">Implementar</th>
                    <th className="p-1.5 border border-slate-300">Verificar Efectividad</th>
                    <th className="p-1.5 border border-slate-300">Catálogos</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td className="p-1.5 border border-slate-200 font-bold">1. Administrador</td>
                    <td className="p-1.5 border border-slate-200 text-emerald-700 font-bold">Sí</td>
                    <td className="p-1.5 border border-slate-200 text-emerald-700 font-bold">Sí</td>
                    <td className="p-1.5 border border-slate-200 text-emerald-700 font-bold">Sí</td>
                    <td className="p-1.5 border border-slate-200 text-emerald-700 font-bold">Sí</td>
                    <td className="p-1.5 border border-slate-200 text-emerald-700 font-bold">Sí</td>
                    <td className="p-1.5 border border-slate-200 text-emerald-700 font-bold">Total</td>
                  </tr>
                  <tr>
                    <td className="p-1.5 border border-slate-200 font-bold">2. Creador / Proponente</td>
                    <td className="p-1.5 border border-slate-200 text-emerald-700 font-bold">Sí</td>
                    <td className="p-1.5 border border-slate-200 text-slate-400">No</td>
                    <td className="p-1.5 border border-slate-200 text-slate-400">No (Segregación)</td>
                    <td className="p-1.5 border border-slate-200 text-slate-400">No</td>
                    <td className="p-1.5 border border-slate-200 text-slate-400">No</td>
                    <td className="p-1.5 border border-slate-200 text-slate-400">No</td>
                  </tr>
                  <tr>
                    <td className="p-1.5 border border-slate-200 font-bold">3. Revisor de Calidad</td>
                    <td className="p-1.5 border border-slate-200 text-slate-400">No</td>
                    <td className="p-1.5 border border-slate-200 text-emerald-700 font-bold">Sí (Aprobar/Devolver)</td>
                    <td className="p-1.5 border border-slate-200 text-slate-400">No</td>
                    <td className="p-1.5 border border-slate-200 text-slate-400">No</td>
                    <td className="p-1.5 border border-slate-200 text-slate-400">No</td>
                    <td className="p-1.5 border border-slate-200 text-slate-400">No</td>
                  </tr>
                  <tr>
                    <td className="p-1.5 border border-slate-200 font-bold">4. Autorizador Directivo</td>
                    <td className="p-1.5 border border-slate-200 text-slate-400">No</td>
                    <td className="p-1.5 border border-slate-200 text-slate-400">No</td>
                    <td className="p-1.5 border border-slate-200 text-emerald-700 font-bold">Sí (Firma obligatoria)</td>
                    <td className="p-1.5 border border-slate-200 text-slate-400">No</td>
                    <td className="p-1.5 border border-slate-200 text-slate-400">No</td>
                    <td className="p-1.5 border border-slate-200 text-slate-400">No</td>
                  </tr>
                  <tr>
                    <td className="p-1.5 border border-slate-200 font-bold">5. Desarrollador / Impl.</td>
                    <td className="p-1.5 border border-slate-200 text-slate-400">No</td>
                    <td className="p-1.5 border border-slate-200 text-slate-400">No</td>
                    <td className="p-1.5 border border-slate-200 text-slate-400">No</td>
                    <td className="p-1.5 border border-slate-200 text-emerald-700 font-bold">Sí (Actividades y Evidencias)</td>
                    <td className="p-1.5 border border-slate-200 text-slate-400">No</td>
                    <td className="p-1.5 border border-slate-200 text-slate-400">No</td>
                  </tr>
                  <tr>
                    <td className="p-1.5 border border-slate-200 font-bold">6. Verificador</td>
                    <td className="p-1.5 border border-slate-200 text-slate-400">No</td>
                    <td className="p-1.5 border border-slate-200 text-slate-400">No</td>
                    <td className="p-1.5 border border-slate-200 text-slate-400">No</td>
                    <td className="p-1.5 border border-slate-200 text-slate-400">No</td>
                    <td className="p-1.5 border border-slate-200 text-emerald-700 font-bold">Sí (Firma Sección 6.0)</td>
                    <td className="p-1.5 border border-slate-200 text-slate-400">No</td>
                  </tr>
                  <tr>
                    <td className="p-1.5 border border-slate-200 font-bold">7. Auditor de Consulta</td>
                    <td className="p-1.5 border border-slate-200 text-slate-400">Solo lectura</td>
                    <td className="p-1.5 border border-slate-200 text-slate-400">Solo lectura</td>
                    <td className="p-1.5 border border-slate-200 text-slate-400">Solo lectura</td>
                    <td className="p-1.5 border border-slate-200 text-slate-400">Solo lectura</td>
                    <td className="p-1.5 border border-slate-200 text-slate-400">Solo lectura</td>
                    <td className="p-1.5 border border-slate-200 text-slate-400">Solo lectura</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>

          {/* 4. Estados del Flujo y Reglas de Transición */}
          <section className="space-y-2">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2 border-b border-slate-200 pb-1">
              <span className="w-5 h-5 rounded-full bg-orange-100 text-orange-700 font-bold flex items-center justify-center text-[10px]">4</span>
              <span>Estados del Flujo (15 Estados) y Reglas de Transición</span>
            </h3>
            <p>
              El flujo implementa las 15 fases normativas:
            </p>
            <div className="flex flex-wrap gap-1.5 font-mono text-[10px]">
              <span className="bg-slate-100 px-2 py-0.5 rounded border border-slate-200">1. Borrador</span>
              <span>→</span>
              <span className="bg-amber-100 text-amber-800 px-2 py-0.5 rounded">2. Enviado a revisión</span>
              <span>⇄</span>
              <span className="bg-orange-100 text-orange-800 px-2 py-0.5 rounded">3. En corrección</span>
              <span>→</span>
              <span className="bg-blue-100 text-blue-800 px-2 py-0.5 rounded">4. Revisado</span>
              <span>→</span>
              <span className="bg-purple-100 text-purple-800 px-2 py-0.5 rounded">5. Pend. de autorización</span>
              <span>→</span>
              <span className="bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded">6. Autorizado</span>
              <span>(o Rechazado)</span>
              <span>→</span>
              <span className="bg-blue-100 text-blue-800 px-2 py-0.5 rounded">8. En implementación</span>
              <span>→</span>
              <span className="bg-amber-100 text-amber-800 px-2 py-0.5 rounded">9. Pend. de evaluación</span>
              <span>→</span>
              <span className="bg-yellow-100 text-yellow-800 px-2 py-0.5 rounded">10. En evaluación</span>
              <span>→</span>
              <span className="bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded">11. Efectiva / 12. Parcial / 13. No efectiva</span>
              <span>→</span>
              <span className="bg-slate-200 text-slate-900 px-2 py-0.5 rounded font-bold">14. Cerrada / 15. Cancelada</span>
            </div>
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-1">
              <strong>Reglas de bloqueo:</strong>
              <p>• Al firmarse la autorización (decisión Sí), las secciones 1.0 a 4.0 quedan bloqueadas de edición directa.</p>
              <p>• Modificaciones posteriores exigen una Solicitud Formal de Cambio que incrementa la versión (v1.0 → v2.0) y genera registro de auditoría.</p>
              <p>• La transición a evaluación de efectividad exige que el 100% de las actividades obligatorias estén concluidas.</p>
            </div>
          </section>

          {/* 5. Estrategia de Firmas */}
          <section className="space-y-2">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2 border-b border-slate-200 pb-1">
              <span className="w-5 h-5 rounded-full bg-orange-100 text-orange-700 font-bold flex items-center justify-center text-[10px]">5</span>
              <span>Estrategia de Firma Electrónica Interna</span>
            </h3>
            <p>
              Cada firma incluye reautenticación con el PIN personal de cada usuario, comprobado en el servidor, cálculo de hash SHA-256 sobre el contenido certificado, marca de tiempo y código QR que emula la validación institucional en FirmaEC con el texto:
            </p>
            <div className="p-3 bg-slate-900 text-white rounded-lg font-mono text-[11px] space-y-0.5">
              <div>Validez en FirmaEC / SGAD</div>
              <div>Firmado electrónicamente por: [NOMBRE COMPLETO]</div>
              <div>Time Stamping Security Data · Certificado Digital Carso</div>
            </div>
            <p className="text-amber-800 bg-amber-50 p-2.5 rounded border border-amber-200">
              <strong>Advertencia Legal:</strong> El mecanismo de firma electrónica interna está sujeto a validación por las áreas Legal, Cumplimiento y Seguridad antes de considerarse una firma válida para efectos legales.
            </p>
          </section>

          {/* 6. Estructura de Pantallas */}
          <section className="space-y-2">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2 border-b border-slate-200 pb-1">
              <span className="w-5 h-5 rounded-full bg-orange-100 text-orange-700 font-bold flex items-center justify-center text-[10px]">6</span>
              <span>Estructura de Pantallas del Sistema</span>
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div className="p-2 bg-slate-50 border rounded">• Panel Principal (Dashboard con 15 estados y KPIs)</div>
              <div className="p-2 bg-slate-50 border rounded">• Bandejas de Flujo (Mis Tareas, Revisión, Autorización, Impl, Verif)</div>
              <div className="p-2 bg-slate-50 border rounded">• Listado General de Acciones con filtros y búsqueda</div>
              <div className="p-2 bg-slate-50 border rounded">• Formulario de Creación con foliación atómica</div>
              <div className="p-2 bg-slate-50 border rounded">• Detalle de Acción por Secciones 1.0 a 6.0</div>
              <div className="p-2 bg-slate-50 border rounded">• <strong>Formatos imprimibles FR-GC-26, FR-GC-25 y FR-GC-07</strong></div>
              <div className="p-2 bg-slate-50 border rounded">• Modal de Firma Electrónica con PIN y QR</div>
              <div className="p-2 bg-slate-50 border rounded">• Gestión Dinámica de Actividades y Semáforo</div>
              <div className="p-2 bg-slate-50 border rounded">• Solicitudes Formales de Cambio (Control de Versiones)</div>
              <div className="p-2 bg-slate-50 border rounded">• Búsqueda Avanzada y Exportación CSV</div>
              <div className="p-2 bg-slate-50 border rounded">• Mantenimiento de Catálogos (Procesos, Áreas, Sedes, Folio)</div>
              <div className="p-2 bg-slate-50 border rounded">• Pista Inmutable de Auditoría</div>
            </div>
          </section>

        </div>

        {/* Footer */}
        <div className="p-4 bg-slate-50 border-t border-slate-200 flex justify-end shrink-0">
          <button
            onClick={onClose}
            className="px-5 py-2 text-xs font-bold text-white bg-slate-900 hover:bg-slate-800 rounded-lg shadow-xs cursor-pointer"
          >
            Entendido / Cerrar
          </button>
        </div>

      </div>
    </div>
  );
};
