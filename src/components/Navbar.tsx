import React, { useState } from 'react';
import { User, RoleId } from '../types';
import { db } from '../services/db';
import {
  Bell,
  ChevronDown,
  Check,
  RotateCcw,
  Menu,
  Maximize2,
  Minimize2,
} from 'lucide-react';

interface NavbarProps {
  sectionLabel: string;
  currentUser: User;
  setCurrentUser: (user: User) => void;
  onOpenNotifications: () => void;
  onOpenMobileSidebar: () => void;
  unreadCount: number;
}

const ROLE_LABELS: Record<RoleId, string> = {
  admin: 'Administrador',
  creator: 'Proponente',
  developer: 'Desarrollador',
  reviewer: 'Revisor Calidad',
  authorizer: 'Autorizador',
  verifier: 'Verificador',
  auditor: 'Auditor',
  quality_config: 'Calidad / Config.',
};

export const Navbar: React.FC<NavbarProps> = ({
  sectionLabel,
  currentUser,
  setCurrentUser,
  onOpenNotifications,
  onOpenMobileSidebar,
  unreadCount,
}) => {
  const [isUserMenuOpen, setIsUserMenuOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const allUsers = db.getUsers();

  const handleSwitchUser = (user: User) => {
    setCurrentUser(user);
    db.setCurrentUser(user);
    setIsUserMenuOpen(false);
  };

  const handleResetData = async () => {
    if (
      window.confirm(
        '¿Desea borrar todos los datos de la base, para todos los usuarios, y volver a los datos de demostración?'
      )
    ) {
      try {
        await db.resetToSeed();
        window.location.reload();
      } catch (err: any) {
        window.alert(err?.message || 'No se pudieron restablecer los datos.');
      }
    }
  };

  const handleToggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().then(() => setIsFullscreen(true)).catch(() => {});
    } else {
      document.exitFullscreen?.().then(() => setIsFullscreen(false)).catch(() => {});
    }
  };

  const primaryRoleLabel =
    ROLE_LABELS[currentUser.roles[0]] || currentUser.roles[0] || 'Usuario';

  return (
    <header className="sticky top-0 z-30 bg-white border-b border-slate-200/90 h-16 px-4 sm:px-6 flex items-center justify-between gap-4 print:hidden">
      {/* Left: Mobile Sidebar Toggle + Contextual Section Label (matches "VISTA GENERAL") */}
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileSidebar}
          className="lg:hidden p-2 -ml-1 text-slate-600 hover:text-[#1B3B82] hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
          aria-label="Abrir menú lateral"
        >
          <Menu className="w-5 h-5" />
        </button>

        <span className="text-xs font-bold tracking-wider text-slate-400 uppercase truncate">
          {sectionLabel}
        </span>
      </div>

      {/* Right: Utility Icons + User Profile Switcher */}
      <div className="flex items-center gap-2 sm:gap-3 shrink-0">
        {/* Fullscreen toggle */}
        <button
          type="button"
          onClick={handleToggleFullscreen}
          className="hidden sm:flex p-2 text-slate-500 hover:text-[#1B3B82] hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
          title={isFullscreen ? 'Salir de pantalla completa' : 'Pantalla completa'}
        >
          {isFullscreen ? (
            <Minimize2 className="w-4 h-4" />
          ) : (
            <Maximize2 className="w-4 h-4" />
          )}
        </button>

        {/* Notifications button */}
        <button
          type="button"
          onClick={onOpenNotifications}
          className="relative p-2 text-slate-500 hover:text-[#1B3B82] hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
          title="Centro de Notificaciones"
        >
          <Bell className="w-4 h-4" />
          {unreadCount > 0 && (
            <span className="absolute top-1.5 right-1.5 w-2 h-2 bg-[#F25C05] rounded-full ring-2 ring-white" />
          )}
        </button>

        <div className="h-7 w-px bg-slate-200 mx-0.5 hidden sm:block" />

        {/* User profile & RBAC switcher */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setIsUserMenuOpen(!isUserMenuOpen)}
            className="flex items-center gap-2.5 py-1 px-2 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer"
          >
            <div className="text-right hidden sm:block leading-tight">
              <div className="text-xs font-bold text-slate-900 uppercase truncate max-w-[200px]">
                {currentUser.name}
              </div>
              <div className="mt-0.5 flex justify-end">
                <span className="inline-block text-[9.5px] font-bold tracking-wide text-[#1B3B82] bg-[#EEF3FB] border border-blue-200 px-1.5 py-0.2 rounded uppercase">
                  {primaryRoleLabel}
                </span>
              </div>
            </div>

            <div className="w-9 h-9 rounded-full bg-[#EEF3FB] text-[#1B3B82] border border-blue-200 font-extrabold text-xs flex items-center justify-center shrink-0 uppercase">
              {currentUser.name.charAt(0)}
            </div>

            <ChevronDown className="w-3.5 h-3.5 text-slate-400 hidden sm:block" />
          </button>

          {isUserMenuOpen && (
            <>
              <div
                className="fixed inset-0 z-40"
                onClick={() => setIsUserMenuOpen(false)}
              />
              <div className="absolute right-0 mt-2 w-80 bg-white rounded-xl shadow-xl border border-slate-200 py-2 z-50 animate-in fade-in zoom-in-95 duration-100">
                <div className="px-3.5 py-2 border-b border-slate-100">
                  <div className="text-[11px] font-bold text-[#1B3B82] uppercase tracking-wider">
                    Simulación de Roles (RBAC)
                  </div>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Seleccione un usuario para probar sus permisos y bandejas de trabajo:
                  </p>
                </div>

                <div className="py-1 max-h-72 overflow-y-auto">
                  {allUsers.map((u) => {
                    const isSelected = u.id === currentUser.id;
                    return (
                      <button
                        key={u.id}
                        type="button"
                        onClick={() => handleSwitchUser(u)}
                        className={`w-full text-left px-3.5 py-2 flex items-start gap-2.5 hover:bg-slate-50 transition-colors cursor-pointer ${
                          isSelected ? 'bg-[#EEF3FB]/70' : ''
                        }`}
                      >
                        <div
                          className={`w-7 h-7 rounded-full ${
                            u.isActive ? 'bg-[#1B3B82]' : 'bg-slate-400'
                          } text-white font-bold text-xs flex items-center justify-center shrink-0 uppercase mt-0.5`}
                        >
                          {u.name.charAt(0)}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="text-xs font-bold text-slate-900 flex items-center justify-between">
                            <span className="truncate flex items-center gap-1.5">
                              <span>{u.name}</span>
                              {!u.isActive && (
                                <span className="text-[9px] bg-rose-100 text-rose-700 px-1 py-0.2 rounded font-normal">
                                  Inactivo
                                </span>
                              )}
                            </span>
                            {isSelected && (
                              <Check className="w-3.5 h-3.5 text-[#F25C05] shrink-0" />
                            )}
                          </div>
                          <div className="text-[11px] text-[#1B3B82] font-medium truncate">
                            {u.jobTitle}
                          </div>
                          <div className="text-[10px] text-slate-400 truncate">
                            Roles: {u.roles.map((r) => ROLE_LABELS[r] || r).join(', ')}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>

                <div className="p-2 border-t border-slate-100 flex items-center justify-between">
                  <button
                    type="button"
                    onClick={handleResetData}
                    className="text-[11px] text-slate-600 hover:text-[#F25C05] flex items-center gap-1.5 px-2 py-1 rounded hover:bg-slate-100 transition-colors cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Restablecer Datos Demo</span>
                  </button>
                  <span className="text-[10px] font-mono text-slate-400">PIN: 1234</span>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </header>
  );
};
