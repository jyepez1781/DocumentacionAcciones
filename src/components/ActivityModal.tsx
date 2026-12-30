import React, { useState } from 'react';
import { CheckSquare, Calendar, Paperclip, MessageSquare, AlertCircle, X, Plus, Trash2 } from 'lucide-react';
import { ActivityItem, ActivityStatus, User, ActivityAttachment, ActivityComment } from '../types';
import { generateUUID } from '../services/crypto';

interface ActivityModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (activity: ActivityItem) => void;
  currentUser: User;
  activityToEdit?: ActivityItem | null;
  nextConsecutive: number;
}

export const ActivityModal: React.FC<ActivityModalProps> = ({
  isOpen,
  onClose,
  onSave,
  currentUser,
  activityToEdit,
  nextConsecutive,
}) => {
  const [activity, setActivity] = useState(activityToEdit?.activity || '');
  const [description, setDescription] = useState(activityToEdit?.description || '');
  const [responsible, setResponsible] = useState(activityToEdit?.responsible || '');
  const [plannedStartDate, setPlannedStartDate] = useState(activityToEdit?.plannedStartDate || new Date().toISOString().slice(0, 10));
  const [plannedEndDate, setPlannedEndDate] = useState(activityToEdit?.plannedEndDate || '');
  const [realStartDate, setRealStartDate] = useState(activityToEdit?.realStartDate || '');
  const [realEndDate, setRealEndDate] = useState(activityToEdit?.realEndDate || '');
  const [progressPercentage, setProgressPercentage] = useState<number>(activityToEdit?.progressPercentage || 0);
  const [status, setStatus] = useState<ActivityStatus>(activityToEdit?.status || 'pendiente');
  const [priority, setPriority] = useState<ActivityItem['priority']>(activityToEdit?.priority || 'Media');
  const [delayReason, setDelayReason] = useState(activityToEdit?.delayReason || '');
  
  // Attachments & comments state
  const [attachments, setAttachments] = useState<ActivityAttachment[]>(activityToEdit?.attachments || []);
  const [newAttachmentName, setNewAttachmentName] = useState('');
  const [comments, setComments] = useState<ActivityComment[]>(activityToEdit?.comments || []);
  const [newCommentText, setNewCommentText] = useState('');

  if (!isOpen) return null;

  const handleAddAttachment = () => {
    if (!newAttachmentName.trim()) return;
    setAttachments([
      ...attachments,
      {
        id: `att-${generateUUID()}`,
        name: newAttachmentName.trim(),
        size: 'Solo nombre',
        uploadedAt: new Date().toISOString(),
        uploadedBy: currentUser.name,
      },
    ]);
    setNewAttachmentName('');
  };

  const handleRemoveAttachment = (id: string) => {
    setAttachments(attachments.filter((a) => a.id !== id));
  };

  const handleAddComment = () => {
    if (!newCommentText.trim()) return;
    setComments([
      ...comments,
      {
        id: `com-${generateUUID()}`,
        author: currentUser.name,
        text: newCommentText.trim(),
        createdAt: new Date().toISOString(),
      },
    ]);
    setNewCommentText('');
  };

  const handleProgressChange = (val: number) => {
    setProgressPercentage(val);
    if (val === 100) {
      setStatus('completada');
      if (!realEndDate) setRealEndDate(new Date().toISOString().slice(0, 10));
    } else if (val > 0 && status === 'pendiente') {
      setStatus('en_curso');
      if (!realStartDate) setRealStartDate(new Date().toISOString().slice(0, 10));
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    const item: ActivityItem = {
      id: activityToEdit?.id || `act-${generateUUID()}`,
      consecutiveNumber: activityToEdit?.consecutiveNumber || nextConsecutive,
      activity: activity.trim(),
      description: description.trim(),
      responsible: responsible.trim(),
      plannedStartDate,
      plannedEndDate,
      realStartDate: realStartDate || undefined,
      realEndDate: realEndDate || undefined,
      progressPercentage,
      status,
      priority,
      delayReason: delayReason.trim() || undefined,
      attachments,
      comments,
      updatedBy: currentUser.name,
      updatedAt: new Date().toISOString(),
    };

    onSave(item);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-150">
      <div className="w-full max-w-2xl bg-white rounded-xl shadow-2xl border border-slate-200 overflow-hidden max-h-[90vh] flex flex-col">
        
        {/* Header */}
        <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="p-1.5 bg-orange-500 rounded-lg text-white">
              <CheckSquare className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold tracking-tight">
                {activityToEdit ? `Editar Actividad No. ${activityToEdit.consecutiveNumber}` : `Nueva Actividad No. ${nextConsecutive}`}
              </h3>
              <p className="text-[11px] text-slate-300">
                Sección 5.0 · Implementación de la Acción
              </p>
            </div>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-white transition-colors">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Form */}
        <form id="actividad" onSubmit={handleSubmit} className="p-5 space-y-4 overflow-y-auto flex-1">
          
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Nombre de la Actividad:
            </label>
            <input
              type="text"
              required
              value={activity}
              onChange={(e) => setActivity(e.target.value)}
              placeholder="Ej. Diseño y desarrollo de módulos para creación de grupos documentales..."
              className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-orange-500 font-medium"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Descripción Detallada / Alcance:
            </label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Detalle de entregables, pruebas y criterios de aceptación..."
              className="w-full text-xs p-2.5 border border-slate-300 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-orange-500"
            />
          </div>

          {/* Grid: Responsable & Priority */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Responsable de Ejecución:
              </label>
              <input
                type="text"
                required
                value={responsible}
                onChange={(e) => setResponsible(e.target.value)}
                placeholder="Ej. Sistemas / Legal / Carlos Mendoza"
                className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-orange-500"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Prioridad:
              </label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as any)}
                className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg bg-white focus:outline-hidden focus:ring-2 focus:ring-orange-500"
              >
                <option value="Baja">Baja</option>
                <option value="Media">Media</option>
                <option value="Alta">Alta</option>
                <option value="Crítica">Crítica</option>
              </select>
            </div>
          </div>

          {/* Dates Grid */}
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-3">
            <div className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-orange-600" />
              <span>Cronograma Planificado vs Real</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-[11px] text-slate-500 mb-0.5">Inicio Plan:</label>
                <input
                  type="date"
                  required
                  value={plannedStartDate}
                  onChange={(e) => setPlannedStartDate(e.target.value)}
                  className="w-full text-xs p-1.5 border border-slate-300 rounded bg-white font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-0.5">Fin Plan:</label>
                <input
                  type="date"
                  required
                  value={plannedEndDate}
                  onChange={(e) => setPlannedEndDate(e.target.value)}
                  className="w-full text-xs p-1.5 border border-slate-300 rounded bg-white font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-0.5">Inicio Real:</label>
                <input
                  type="date"
                  value={realStartDate}
                  onChange={(e) => setRealStartDate(e.target.value)}
                  className="w-full text-xs p-1.5 border border-slate-300 rounded bg-white font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-0.5">Fin Real:</label>
                <input
                  type="date"
                  value={realEndDate}
                  onChange={(e) => setRealEndDate(e.target.value)}
                  className="w-full text-xs p-1.5 border border-slate-300 rounded bg-white font-mono"
                />
              </div>
            </div>
          </div>

          {/* Progress & Status */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
            <div>
              <div className="flex justify-between text-xs mb-1 font-semibold text-slate-700">
                <span>Porcentaje de Avance:</span>
                <span className="font-mono text-orange-700">{progressPercentage}%</span>
              </div>
              <input
                type="range"
                min="0"
                max="100"
                step="5"
                value={progressPercentage}
                onChange={(e) => handleProgressChange(Number(e.target.value))}
                className="w-full accent-orange-600 cursor-pointer"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Estado de la Actividad:
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as any)}
                className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg bg-white focus:outline-hidden focus:ring-2 focus:ring-orange-500 font-medium"
              >
                <option value="pendiente">Pendiente</option>
                <option value="en_curso">En curso</option>
                <option value="bloqueada">Bloqueada</option>
                <option value="completada">Completada</option>
                <option value="cancelada">Cancelada</option>
                <option value="vencida">Vencida</option>
              </select>
            </div>
          </div>

          {/* Delay reason if status is bloqueada or vencida */}
          {(status === 'bloqueada' || status === 'vencida') && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg">
              <label className="block text-xs font-bold text-rose-800 mb-1 flex items-center gap-1.5">
                <AlertCircle className="w-3.5 h-3.5 text-rose-600" />
                <span>Motivo de Retraso / Impedimento:</span>
              </label>
              <input
                type="text"
                required
                value={delayReason}
                onChange={(e) => setDelayReason(e.target.value)}
                placeholder="Describa el bloqueo de proveedor, dependencia técnica o demora..."
                className="w-full text-xs px-3 py-2 border border-rose-300 rounded bg-white text-rose-900"
              />
            </div>
          )}

          {/* Attachments Section */}
          <div className="space-y-2 pt-2 border-t border-slate-200">
            <label className="block text-xs font-bold text-slate-800 flex items-center gap-1.5">
              <Paperclip className="w-3.5 h-3.5 text-orange-600" />
              <span>Evidencias y Documentos Adjuntos ({attachments.length})</span>
            </label>
            
            <div className="flex gap-2">
              <input
                type="text"
                value={newAttachmentName}
                onChange={(e) => setNewAttachmentName(e.target.value)}
                placeholder="Nombre del archivo (ej. Acta_Entrega_Recepcion.pdf)..."
                className="flex-1 text-xs px-3 py-1.5 border border-slate-300 rounded-lg"
              />
              <button
                type="button"
                onClick={handleAddAttachment}
                className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Adjuntar</span>
              </button>
            </div>

            <div className="space-y-1 max-h-24 overflow-y-auto">
              {attachments.map((att) => (
                <div key={att.id} className="flex items-center justify-between p-1.5 bg-slate-50 border border-slate-200 rounded text-xs">
                  <div className="flex items-center gap-2 truncate">
                    <Paperclip className="w-3 h-3 text-slate-400" />
                    <span className="font-medium text-slate-800 truncate">{att.name}</span>
                    <span className="text-[10px] text-slate-400 font-mono">({att.size})</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRemoveAttachment(att.id)}
                    className="text-slate-400 hover:text-rose-600 p-0.5"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Comments Section */}
          <div className="space-y-2 pt-2 border-t border-slate-200">
            <label className="block text-xs font-bold text-slate-800 flex items-center gap-1.5">
              <MessageSquare className="w-3.5 h-3.5 text-orange-600" />
              <span>Bitácora de Comentarios ({comments.length})</span>
            </label>

            <div className="flex gap-2">
              <input
                type="text"
                value={newCommentText}
                onChange={(e) => setNewCommentText(e.target.value)}
                placeholder="Añadir nota de avance o seguimiento..."
                className="flex-1 text-xs px-3 py-1.5 border border-slate-300 rounded-lg"
              />
              <button
                type="button"
                onClick={handleAddComment}
                className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Comentar</span>
              </button>
            </div>

            <div className="space-y-1.5 max-h-24 overflow-y-auto">
              {comments.map((c) => (
                <div key={c.id} className="p-1.5 bg-slate-50 border border-slate-200 rounded text-xs space-y-0.5">
                  <div className="flex justify-between text-[10px] text-slate-500 font-mono">
                    <span className="font-semibold text-slate-700">{c.author}</span>
                    <span>{new Date(c.createdAt).toLocaleDateString('es-EC')}</span>
                  </div>
                  <p className="text-slate-800 text-[11px]">{c.text}</p>
                </div>
              ))}
            </div>
          </div>

        </form>

        {/* Modal Actions */}
        <div className="p-4 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-800 bg-white border border-slate-300 rounded-lg"
          >
            Cancelar
          </button>
          <button
            type="submit"
            form="actividad"
            className="px-5 py-2 text-xs font-bold text-white bg-orange-600 hover:bg-orange-700 rounded-lg shadow-xs"
          >
            Guardar Actividad
          </button>
        </div>

      </div>
    </div>
  );
};
