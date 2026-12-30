import React, { useState } from 'react';
import { User, RoleId } from '../types';
import { db } from '../services/db';
import {
  Bell,
  ChevronDown,
  KeyRound,
  LogOut,
  RotateCcw,
  Menu,
  Maximize2,
  Minimize2,
} from 'lucide-react';

interface NavbarProps {
  sectionLabel: string;
  currentUser: User;
  onOpenAccount: () => void;
  onLogout: () => void;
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

const menuItemClass =
  'w-full text-left px-3.5 py-2 text-xs text-slate-700 hover:text-[#1B3B82] hover:bg-slate-50 flex items-center gap-2 transition-colors cursor-pointer';

export const Navbar: React.FC<NavbarProps> = ({
  sectionLabel,
  currentUser,
  onOpenAccount,
  onLogout,
  onOpenNotifications,
  onOpenMobileSidebar,
  unreadCount,
}) => {
  const [isUserMenuOpen, setIsUserMenuOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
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

      {/* Right: Utility Icons + User Profile */}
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

        {/* User profile */}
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
              <div className="absolute right-0 mt-2 w-72 bg-white rounded-xl shadow-xl border border-slate-200 py-2 z-50 animate-in fade-in zoom-in-95 duration-100">
                <div className="px-3.5 py-2 border-b border-slate-100 space-y-0.5">
                  <div className="text-xs font-bold text-slate-900">{currentUser.name}</div>
                  <div className="text-[11px] text-slate-500 truncate">{currentUser.email}</div>
                  <div className="text-[11px] text-[#1B3B82]">
                    Roles: {currentUser.roles.map((r) => ROLE_LABELS[r] || r).join(', ')}
                  </div>
                </div>

                <div className="py-1">
                  <button
                    type="button"
                    onClick={() => {
                      setIsUserMenuOpen(false);
                      onOpenAccount();
                    }}
                    className={menuItemClass}
                  >
                    <KeyRound className="w-3.5 h-3.5" />
                    <span>Cambiar contraseña o PIN</span>
                  </button>
                  {db.canAdminUsersAndRoles(currentUser) && (
                    <button type="button" onClick={handleResetData} className={menuItemClass}>
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Restablecer Datos Demo</span>
                    </button>
                  )}
                  <button type="button" onClick={onLogout} className={menuItemClass}>
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Cerrar sesión</span>
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </header>
  );
};
