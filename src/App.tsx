import React, { useState, useEffect } from 'react';
import { db } from './services/db';
import { ImprovementAction, User, SystemNotification, ActionTypeId } from './types';
import { Sidebar } from './components/Sidebar';
import { Navbar } from './components/Navbar';
import { Dashboard } from './components/Dashboard';
import { ActionList } from './components/ActionList';
import { TaskBaskets } from './components/TaskBaskets';
import { ActionDetail } from './components/ActionDetail';
import { ActionForm } from './components/ActionForm';
import { OfficialDocumentView } from './components/OfficialDocumentView';
import { AdvancedSearch } from './components/AdvancedSearch';
import { AdminCatalogs } from './components/AdminCatalogs';
import { AuditView } from './components/AuditView';
import { NotificationDrawer } from './components/NotificationDrawer';
import { SystemHelpModal } from './components/SystemHelpModal';

interface AppProps {
  onOpenAccount: () => void;
  onLogout: () => void;
}

export default function App({ onOpenAccount, onLogout }: AppProps) {
  const [actions, setActions] = useState<ImprovementAction[]>(db.getActions());
  const [currentUser, setCurrentUser] = useState<User>(db.getCurrentUser());
  const [currentTab, setCurrentTab] = useState<string>('dashboard');

  // Sidebar layout state
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);

  // Selected action for detailed view
  const [selectedAction, setSelectedAction] = useState<ImprovementAction | null>(null);

  // Official format printable view
  const [officialViewAction, setOfficialViewAction] = useState<ImprovementAction | null>(null);

  // Creating action view
  const [isCreatingAction, setIsCreatingAction] = useState(false);
  const [createInitialActionType, setCreateInitialActionType] = useState<ActionTypeId | undefined>(undefined);
  const [actionListTypeFilter, setActionListTypeFilter] = useState<string>('all');

  // Notifications
  const [isNotifDrawerOpen, setIsNotifDrawerOpen] = useState(false);
  const [notifications, setNotifications] = useState<SystemNotification[]>(
    db.getNotifications(db.getCurrentUser().id)
  );

  // Help / Architecture Modal
  const [isHelpModalOpen, setIsHelpModalOpen] = useState(false);

  // Revision trigger so permission changes re-evaluate immediately
  const [, setDbRevision] = useState(0);

  // Errores al guardar en el servidor
  const [saveError, setSaveError] = useState<string | null>(null);
  useEffect(() => db.subscribeErrors(setSaveError), []);

  // Subscribe to persistent storage updates
  useEffect(() => {
    const syncNotifications = () => {
      const user = db.getCurrentUser();
      setNotifications([...db.getNotifications(user.id)]);
    };

    const unsubscribe = db.subscribe(() => {
      const user = db.getCurrentUser();
      setActions([...db.getActions()]);
      setCurrentUser(user);
      setNotifications([...db.getNotifications(user.id)]);
      setDbRevision((v) => v + 1);

      if (selectedAction) {
        const refreshed = db.getActionById(selectedAction.id);
        setSelectedAction(refreshed ?? null);
      }
      if (officialViewAction) {
        const refreshed = db.getActionById(officialViewAction.id);
        setOfficialViewAction(refreshed ?? null);
      }
    });
    syncNotifications();
    return () => unsubscribe();
  }, [selectedAction, officialViewAction, currentUser.id]);

  // Redirect away from protected tabs if user or role permissions no longer allow them
  useEffect(() => {
    if (currentTab === 'catalogs' && !db.canAccessConfig(currentUser)) {
      setCurrentTab('dashboard');
    } else if (currentTab === 'audit' && !db.canViewAudit(currentUser)) {
      setCurrentTab('dashboard');
    }
  }, [currentTab, currentUser, actions]);

  // Handle action selection
  const handleSelectAction = (action: ImprovementAction) => {
    setSelectedAction(action);
    setOfficialViewAction(null);
    setIsCreatingAction(false);
  };

  const handleOpenOfficialView = (action: ImprovementAction) => {
    setOfficialViewAction(action);
    setSelectedAction(null);
    setIsCreatingAction(false);
  };

  const handleCreateNewAction = (initialType?: ActionTypeId) => {
    setCreateInitialActionType(initialType);
    setIsCreatingAction(true);
    setSelectedAction(null);
    setOfficialViewAction(null);
  };

  const handleUpdateAction = (updated: ImprovementAction, summary: string) => {
    db.saveAction(updated, summary);
    setSelectedAction(updated);
  };

  const handleSaveNewAction = (newAction: ImprovementAction, sendToReview: boolean) => {
    db.saveAction(newAction, `Nueva acción creada con folio ${newAction.folio}`);
    setIsCreatingAction(false);
    setSelectedAction(newAction);
    const reviewerIds = sendToReview ? (newAction.signatureRequests ?? []).map((r) => r.userId) : [];
    for (const userId of reviewerIds) {
      db.addNotification({
        userId,
        title: 'Acción Enviada a Revisión',
        message: `La acción ${newAction.folio} fue enviada a revisión técnica.`,
        actionFolio: newAction.folio,
        type: 'info',
      });
    }
  };

  const handleSidebarNavigate = (tab: string, typeFilter?: string) => {
    if (tab === 'catalogs' && !db.canAccessConfig(currentUser)) return;
    if (tab === 'audit' && !db.canViewAudit(currentUser)) return;
    if (typeFilter !== undefined) {
      setActionListTypeFilter(typeFilter);
    }
    setCurrentTab(tab);
    setSelectedAction(null);
    setOfficialViewAction(null);
    setIsCreatingAction(false);
  };

  const getSectionBreadcrumb = (): string => {
    if (officialViewAction) return `FORMATO OFICIAL · ${officialViewAction.folio}`;
    if (isCreatingAction) return 'REGISTRO DE NUEVA ACCIÓN';
    if (selectedAction) return `EXPEDIENTE · ${selectedAction.folio}`;
    switch (currentTab) {
      case 'dashboard':
        return 'VISTA GENERAL';
      case 'actions': {
        if (actionListTypeFilter === 'all') return 'CONSULTA GENERAL DE ACCIONES';
        const meta = db.getActionTypeMeta(actionListTypeFilter as ActionTypeId);
        return `CONSULTA · ${meta.name.toUpperCase()} (${meta.code})`;
      }
      case 'baskets':
        return 'BANDEJAS DE FLUJO Y FIRMAS';
      case 'search':
        return 'BÚSQUEDA AVANZADA';
      case 'catalogs':
        return 'CONFIGURACIÓN, USUARIOS Y CATÁLOGOS';
      case 'audit':
        return 'PISTA DE AUDITORÍA INMUTABLE';
      default:
        return 'VISTA GENERAL';
    }
  };

  const unreadNotifs = notifications.filter((n) => !n.isRead).length;
  const isDetailActive = Boolean(officialViewAction || isCreatingAction || selectedAction);

  return (
    <div className="min-h-screen bg-[#F4F7FB] text-slate-900 flex font-sans">
      {/* Left Enterprise Navy Sidebar */}
      <Sidebar
        currentTab={currentTab}
        selectedTypeFilter={actionListTypeFilter}
        isDetailActive={isDetailActive}
        isCollapsed={isSidebarCollapsed}
        isMobileOpen={isMobileSidebarOpen}
        currentUser={currentUser}
        onToggleCollapse={() => setIsSidebarCollapsed((c) => !c)}
        onCloseMobile={() => setIsMobileSidebarOpen(false)}
        onNavigate={handleSidebarNavigate}
        onOpenHelp={() => setIsHelpModalOpen(true)}
        onOpenOfficialSample={() => {
          const officialAction =
            actions.find((a) => a.folio === 'ECU-SI-AM-26-001') || actions[0];
          if (officialAction) handleOpenOfficialView(officialAction);
        }}
      />

      {/* Right Workspace Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top White Utility Header */}
        <Navbar
          sectionLabel={getSectionBreadcrumb()}
          currentUser={currentUser}
          onOpenAccount={onOpenAccount}
          onLogout={onLogout}
          onOpenNotifications={() => setIsNotifDrawerOpen(true)}
          onOpenMobileSidebar={() => setIsMobileSidebarOpen(true)}
          unreadCount={unreadNotifs}
        />

        {/* Main Viewport Container */}
        <main className="flex-1 w-full max-w-[1440px] mx-auto p-4 sm:p-6 lg:p-8 print:p-0 print:m-0 print:max-w-none">
          {officialViewAction ? (
            <OfficialDocumentView
              action={officialViewAction}
              onBack={() => {
                setSelectedAction(officialViewAction);
                setOfficialViewAction(null);
              }}
            />
          ) : isCreatingAction ? (
            <ActionForm
              currentUser={currentUser}
              initialActionType={createInitialActionType}
              onCancel={() => setIsCreatingAction(false)}
              onSaveAction={handleSaveNewAction}
            />
          ) : selectedAction ? (
            <ActionDetail
              action={selectedAction}
              currentUser={currentUser}
              onBack={() => setSelectedAction(null)}
              onOpenOfficialView={(act) => handleOpenOfficialView(act)}
              onUpdateAction={handleUpdateAction}
            />
          ) : (
            <>
              {currentTab === 'dashboard' && (
                <Dashboard
                  actions={actions}
                  currentUser={currentUser}
                  onSelectAction={handleSelectAction}
                  onNavigateToTab={handleSidebarNavigate}
                  onCreateNewAction={() => handleCreateNewAction()}
                />
              )}

              {currentTab === 'actions' && (
                <ActionList
                  actions={actions}
                  currentUser={currentUser}
                  selectedTypeFilter={actionListTypeFilter}
                  onTypeFilterChange={setActionListTypeFilter}
                  onSelectAction={handleSelectAction}
                  onOpenOfficialView={handleOpenOfficialView}
                  onCreateNewAction={handleCreateNewAction}
                />
              )}

              {currentTab === 'baskets' && (
                <TaskBaskets
                  actions={actions}
                  currentUser={currentUser}
                  onSelectAction={handleSelectAction}
                />
              )}

              {currentTab === 'search' && (
                <AdvancedSearch
                  actions={actions}
                  currentUser={currentUser}
                  onSelectAction={handleSelectAction}
                  onOpenOfficialView={handleOpenOfficialView}
                />
              )}

              {currentTab === 'catalogs' && db.canAccessConfig(currentUser) && (
                <AdminCatalogs currentUser={currentUser} />
              )}

              {currentTab === 'audit' && db.canViewAudit(currentUser) && (
                <AuditView currentUser={currentUser} />
              )}
            </>
          )}
        </main>

        {/* Quiet Corporate Footer */}
        <footer className="border-t border-slate-200/80 bg-white/80 py-3.5 px-4 sm:px-6 text-xs text-slate-500 print:hidden">
          <div className="max-w-[1440px] mx-auto flex flex-col sm:flex-row items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-mono text-[11px]">
              <span className="font-bold text-[#1B3B82] uppercase">
                Carso Infraestructura y Construcción
              </span>
              <span>·</span>
              <span>SGAD · Sistema de Gestión de Acciones Documental</span>
            </div>
            <div>Cumplimiento Normativo · Mejora, Preventivas y Correctivas</div>
          </div>
        </footer>
      </div>

      {/* Aviso de cambio no guardado */}
      {saveError && (
        <div
          role="alert"
          className="fixed bottom-4 right-4 z-[60] max-w-sm p-4 bg-white border border-rose-300 rounded-xl shadow-xl text-xs text-rose-800 flex items-start gap-3 print:hidden"
        >
          <span className="flex-1">{saveError}</span>
          <button type="button" onClick={() => setSaveError(null)} className="font-bold cursor-pointer">
            Cerrar
          </button>
        </div>
      )}

      {/* Notifications Drawer */}
      <NotificationDrawer
        isOpen={isNotifDrawerOpen}
        onClose={() => setIsNotifDrawerOpen(false)}
        notifications={notifications}
        onSelectActionFolio={(folio) => {
          const target = actions.find((a) => a.folio === folio);
          if (target) handleSelectAction(target);
        }}
      />

      {/* System Architecture and Specifications Modal */}
      <SystemHelpModal
        isOpen={isHelpModalOpen}
        onClose={() => setIsHelpModalOpen(false)}
      />
    </div>
  );
}
