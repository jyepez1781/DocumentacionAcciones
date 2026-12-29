import React from 'react';
import { User, ActionTypeConfig } from '../types';
import { db } from '../services/db';
import {
  LayoutGrid,
  Layers,
  TrendingUp,
  ShieldAlert,
  Wrench,
  Inbox,
  Search,
  Settings,
  ShieldCheck,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  BookOpen,
  FileCheck,
  X,
  FileText,
} from 'lucide-react';

interface SidebarProps {
  currentTab: string;
  selectedTypeFilter: string;
  isDetailActive: boolean;
  isCollapsed: boolean;
  isMobileOpen: boolean;
  currentUser: User;
  onToggleCollapse: () => void;
  onCloseMobile: () => void;
  onNavigate: (tab: string, typeFilter?: string) => void;
  onOpenHelp: () => void;
  onOpenOfficialSample: () => void;
}

const getTypeIcon = (type: ActionTypeConfig) => {
  if (type.id === 'mejora' || type.code === 'AM') return TrendingUp;
  if (type.id === 'preventiva' || type.code === 'AP') return ShieldAlert;
  if (type.id === 'correctiva' || type.code === 'AC') return Wrench;
  return FileText;
};

export const Sidebar: React.FC<SidebarProps> = ({
  currentTab,
  selectedTypeFilter,
  isDetailActive,
  isCollapsed,
  isMobileOpen,
  currentUser,
  onToggleCollapse,
  onCloseMobile,
  onNavigate,
  onOpenHelp,
  onOpenOfficialSample,
}) => {
  const canAccessConfig = db.canAccessConfig(currentUser);
  const canViewAudit = db.canViewAudit(currentUser);
  const actionTypes = db.getActionTypes().filter((t) => t.isActive);

  const handleItemClick = (tab: string, typeFilter?: string) => {
    onNavigate(tab, typeFilter);
    onCloseMobile();
  };

  const renderNavItem = (
    key: string,
    label: string,
    Icon: React.ComponentType<{ className?: string }>,
    isActive: boolean,
    onClick: () => void,
    badge?: string
  ) => (
    <button
      key={key}
      type="button"
      onClick={onClick}
      title={isCollapsed ? label : undefined}
      className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-[13px] transition-all cursor-pointer whitespace-nowrap ${
        isActive
          ? 'bg-[#F25C05] text-white font-bold shadow-sm'
          : 'text-blue-100/90 hover:bg-white/10 hover:text-white font-medium'
      } ${isCollapsed ? 'justify-center px-2' : ''}`}
    >
      <Icon className="w-[18px] h-[18px] shrink-0" />
      {!isCollapsed && (
        <span className="flex-1 text-left truncate">{label}</span>
      )}
      {!isCollapsed && badge && (
        <span
          className={`text-[10px] font-mono font-bold px-1.5 py-0.5 rounded ${
            isActive
              ? 'bg-white/20 text-white'
              : 'bg-white/10 text-blue-100'
          }`}
        >
          {badge}
        </span>
      )}
    </button>
  );

  const sidebarContent = (
    <div className="h-full flex flex-col bg-[#1B3B82] text-white select-none">
      {/* Brand Header matching reference standard */}
      <div className={`h-16 px-4 flex items-center justify-between border-b border-white/10 shrink-0 ${isCollapsed ? 'px-3 justify-center' : ''}`}>
        <button
          type="button"
          onClick={() => handleItemClick('dashboard')}
          className="flex items-center gap-2.5 cursor-pointer group min-w-0"
        >
          <div className="w-9 h-9 rounded-xl bg-white text-[#1B3B82] flex items-center justify-center shrink-0 shadow-xs group-hover:scale-105 transition-transform">
            <ClipboardCheck className="w-5 h-5 stroke-[2.3]" />
          </div>
          {!isCollapsed && (
            <div className="text-left leading-none truncate">
              <div className="text-lg font-extrabold tracking-tight flex items-center gap-1">
                <span className="text-white">Carso</span>
                <span className="text-[#F25C05]">SGAD</span>
              </div>
              <div className="text-[10px] text-blue-200/85 font-medium tracking-wide mt-0.5 truncate">
                Gestión de Acciones Documental
              </div>
            </div>
          )}
        </button>

        {/* Desktop collapse toggle */}
        <button
          type="button"
          onClick={onToggleCollapse}
          className="hidden lg:flex p-1.5 text-blue-200 hover:text-white hover:bg-white/10 rounded-lg transition-colors cursor-pointer"
          title={isCollapsed ? 'Expandir menú' : 'Contraer menú'}
        >
          {isCollapsed ? (
            <ChevronRight className="w-4 h-4" />
          ) : (
            <ChevronLeft className="w-4 h-4" />
          )}
        </button>

        {/* Mobile close button */}
        <button
          type="button"
          onClick={onCloseMobile}
          className="lg:hidden p-1.5 text-blue-200 hover:text-white hover:bg-white/10 rounded-lg cursor-pointer"
          aria-label="Cerrar menú"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Navigation List */}
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
        {renderNavItem(
          'dashboard',
          'Dashboard',
          LayoutGrid,
          !isDetailActive && currentTab === 'dashboard',
          () => handleItemClick('dashboard')
        )}

        {renderNavItem(
          'actions-all',
          'Todas las Acciones',
          Layers,
          !isDetailActive && currentTab === 'actions' && selectedTypeFilter === 'all',
          () => handleItemClick('actions', 'all')
        )}

        {actionTypes.map((typeItem) => {
          const TypeIcon = getTypeIcon(typeItem);
          const pluralLabel =
            typeItem.id === 'mejora'
              ? 'Acciones de Mejora'
              : typeItem.id === 'preventiva'
              ? 'Acciones Preventivas'
              : typeItem.id === 'correctiva'
              ? 'Acciones Correctivas'
              : typeItem.name;
          return renderNavItem(
            `type-${typeItem.id}`,
            pluralLabel,
            TypeIcon,
            !isDetailActive && currentTab === 'actions' && selectedTypeFilter === typeItem.id,
            () => handleItemClick('actions', typeItem.id),
            typeItem.code
          );
        })}

        <div className="my-2 border-t border-white/10" />

        {renderNavItem(
          'baskets',
          'Bandejas de Flujo',
          Inbox,
          !isDetailActive && currentTab === 'baskets',
          () => handleItemClick('baskets')
        )}

        {renderNavItem(
          'search',
          'Búsqueda Avanzada',
          Search,
          !isDetailActive && currentTab === 'search',
          () => handleItemClick('search')
        )}

        {(canAccessConfig || canViewAudit) && (
          <div className="my-2 border-t border-white/10" />
        )}

        {canAccessConfig &&
          renderNavItem(
            'catalogs',
            'Configuración',
            Settings,
            !isDetailActive && currentTab === 'catalogs',
            () => handleItemClick('catalogs')
          )}

        {canViewAudit &&
          renderNavItem(
            'audit',
            'Auditoría',
            ShieldCheck,
            !isDetailActive && currentTab === 'audit',
            () => handleItemClick('audit')
          )}
      </nav>

      {/* Bottom utilities inside sidebar */}
      <div className="p-3 border-t border-white/10 space-y-1 shrink-0">
        {renderNavItem(
          'official-sample',
          'Formato PDF Oficial',
          FileCheck,
          false,
          () => {
            onOpenOfficialSample();
            onCloseMobile();
          }
        )}
        {renderNavItem(
          'help-guide',
          'Arquitectura del Flujo',
          BookOpen,
          false,
          () => {
            onOpenHelp();
            onCloseMobile();
          }
        )}
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Fixed/Collapsible Sidebar */}
      <aside
        className={`hidden lg:block shrink-0 transition-all duration-200 print:hidden ${
          isCollapsed ? 'w-[74px]' : 'w-64'
        }`}
      >
        <div className={`fixed top-0 left-0 bottom-0 z-30 transition-all duration-200 shadow-lg ${
          isCollapsed ? 'w-[74px]' : 'w-64'
        }`}>
          {sidebarContent}
        </div>
      </aside>

      {/* Mobile Drawer Overlay */}
      {isMobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex print:hidden">
          <div
            className="fixed inset-0 bg-slate-900/50 backdrop-blur-[1px]"
            onClick={onCloseMobile}
          />
          <div className="relative w-64 max-w-[85vw] h-full z-10 shadow-2xl">
            {sidebarContent}
          </div>
        </div>
      )}
    </>
  );
};
