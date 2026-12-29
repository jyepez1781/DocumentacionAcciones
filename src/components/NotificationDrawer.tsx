import React from 'react';
import { db } from '../services/db';
import { SystemNotification } from '../types';
import { Bell, X, Check, ArrowRight, AlertTriangle, Info, CheckCircle2, XCircle } from 'lucide-react';

interface NotificationDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  notifications: SystemNotification[];
  onSelectActionFolio: (folio: string) => void;
}

export const NotificationDrawer: React.FC<NotificationDrawerProps> = ({
  isOpen,
  onClose,
  notifications,
  onSelectActionFolio,
}) => {
  if (!isOpen) return null;

  const handleMarkAllRead = () => {
    notifications.forEach((n) => {
      if (!n.isRead) db.markNotificationRead(n.id);
    });
  };

  const getIcon = (type: SystemNotification['type']) => {
    switch (type) {
      case 'warning':
        return <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />;
      case 'success':
        return <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />;
      case 'danger':
        return <XCircle className="w-4 h-4 text-rose-600 shrink-0" />;
      default:
        return <Info className="w-4 h-4 text-blue-600 shrink-0" />;
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/40 backdrop-blur-xs animate-in fade-in duration-150">
      <div className="w-full max-w-sm bg-white h-full shadow-2xl flex flex-col">
        
        {/* Header */}
        <div className="p-4 bg-slate-900 text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <Bell className="w-4 h-4 text-orange-400" />
            <h3 className="text-xs font-bold uppercase tracking-wider">Centro de Notificaciones</h3>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Quick action */}
        <div className="px-4 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-[11px] text-slate-500 shrink-0">
          <span>{notifications.length} notificaciones</span>
          <button onClick={handleMarkAllRead} className="text-orange-600 hover:underline">
            Marcar todas como leídas
          </button>
        </div>

        {/* List */}
        <div className="flex-1 overflow-y-auto divide-y divide-slate-100 p-2 space-y-1">
          {notifications.map((notif) => (
            <div
              key={notif.id}
              className={`p-3 rounded-lg transition-colors flex items-start gap-2.5 ${
                notif.isRead ? 'bg-white opacity-70' : 'bg-slate-50 border border-slate-200/80'
              }`}
            >
              <div className="mt-0.5">{getIcon(notif.type)}</div>
              <div className="flex-1 min-w-0 space-y-1">
                <div className="text-xs font-bold text-slate-900 leading-snug">
                  {notif.title}
                </div>
                <p className="text-[11px] text-slate-600 leading-normal">
                  {notif.message}
                </p>
                <div className="flex items-center justify-between pt-1 text-[10px] text-slate-400 font-mono">
                  <span>{new Date(notif.createdAt).toLocaleTimeString('es-EC', { hour: '2-digit', minute: '2-digit' })}</span>
                  {notif.actionFolio && (
                    <button
                      onClick={() => {
                        db.markNotificationRead(notif.id);
                        onSelectActionFolio(notif.actionFolio!);
                        onClose();
                      }}
                      className="text-orange-600 font-bold hover:underline flex items-center gap-0.5"
                    >
                      <span>Ver {notif.actionFolio}</span>
                      <ArrowRight className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}

          {notifications.length === 0 && (
            <div className="p-8 text-center text-xs text-slate-400">
              No tiene notificaciones pendientes.
            </div>
          )}
        </div>

      </div>
    </div>
  );
};
