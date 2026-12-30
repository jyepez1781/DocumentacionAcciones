import React, { useState, useEffect } from 'react';
import { 
  User, 
  CatalogItem, 
  FolioConfig, 
  SystemRole, 
  RoleId,
  ActionTypeConfig
} from '../types';
import { db } from '../services/db';
import { changeFolioYear, currentFolioYear, usedSequences } from '../services/folioYears';
import { getActionTypeBadgeClasses } from '../services/actionTypeUtils';
import { SYSTEM_PERMISSIONS } from '../services/seedData';
import { generateUUID } from '../services/crypto';
import { TemporaryPasswordModal } from './AuthScreens';
import { 
  Settings, 
  Layers, 
  Building2, 
  MapPin, 
  Gift, 
  Binary, 
  FileCode, 
  Users, 
  Shield, 
  Plus, 
  Edit2, 
  CheckCircle2, 
  XCircle, 
  Save, 
  Trash2, 
  X, 
  Search, 
  Check, 
  AlertTriangle, 
  KeyRound, 
  Lock, 
  UserPlus, 
  ShieldCheck,
  RotateCcw
} from 'lucide-react';

interface AdminCatalogsProps {
  currentUser: User;
}

type CatalogSection = 'tipos_accion' | 'procesos' | 'areas' | 'sedes' | 'beneficios' | 'usuarios' | 'roles' | 'folio' | 'documento';

export const AdminCatalogs: React.FC<AdminCatalogsProps> = ({ currentUser }) => {
  const canManageCatalogs = db.canAdminCatalogs(currentUser);
  const canManageUsers = db.canAdminUsersAndRoles(currentUser);

  const [activeSection, setActiveSection] = useState<CatalogSection>(
    canManageCatalogs ? 'tipos_accion' : 'usuarios'
  );

  // Catalogs & System state from DB
  const [actionTypes, setActionTypes] = useState<ActionTypeConfig[]>(db.getActionTypes());
  const [processes, setProcesses] = useState<CatalogItem[]>(db.getProcesses());
  const [areas, setAreas] = useState<CatalogItem[]>(db.getAreas());
  const [sites, setSites] = useState<CatalogItem[]>(db.getSites());
  const [benefitTypes, setBenefitTypes] = useState<CatalogItem[]>(db.getBenefitTypes());
  const [users, setUsers] = useState<User[]>(db.getUsers());
  const [roles, setRoles] = useState<SystemRole[]>(db.getRoles());
  const [folioConfig, setFolioConfig] = useState<FolioConfig>(db.getFolioConfig());
  // Lo guardado; `folioConfig` es el formulario, que puede tener otro año sin guardar.
  const savedFolio = db.getFolioConfig();
  const isYearChange = folioConfig.year !== savedFolio.year;
  const isPastYear = folioConfig.year.length === 2 && folioConfig.year < currentFolioYear();
  const resumesYear = isYearChange && savedFolio.history?.some((h) => h.year === folioConfig.year);
  const [docInfo, setDocInfo] = useState(db.getDocumentInfo());
  const [selectedFolioTypeCode, setSelectedFolioTypeCode] = useState<string>(() =>
    actionTypes.some((t) => t.code === folioConfig.prefix) ? folioConfig.prefix : 'AM'
  );
  const folioPrefixType = actionTypes.find((t) => t.code === folioConfig.prefix);
  const folioPrefixOptions = actionTypes.filter((t) => t.isActive || t === folioPrefixType);
  const getFolioSequence = (typeCode: string, areaCode: string): number =>
    folioConfig.typeAreaSequences?.[`${typeCode}::${areaCode}`] ??
    (typeCode === 'AM' ? folioConfig.areaSequences?.[areaCode] ?? 0 : 0);

  // Action Types modal state
  const [isActionTypeModalOpen, setIsActionTypeModalOpen] = useState(false);
  const [actionTypeToEdit, setActionTypeToEdit] = useState<ActionTypeConfig | null>(null);
  const [atCode, setAtCode] = useState('');
  const [atName, setAtName] = useState('');
  const [atShortName, setAtShortName] = useState('');
  const [atDesc, setAtDesc] = useState('');
  const [atDocCode, setAtDocCode] = useState('');
  const [atDocRev, setAtDocRev] = useState('REV. 00');
  const [atColor, setAtColor] = useState<ActionTypeConfig['badgeColor']>('blue');
  const [atError, setAtError] = useState<string | null>(null);

  // Subscription for reactivity
  useEffect(() => {
    const unsub = db.subscribe(() => {
      setActionTypes([...db.getActionTypes()]);
      setProcesses([...db.getProcesses()]);
      setAreas([...db.getAreas()]);
      setSites([...db.getSites()]);
      setBenefitTypes([...db.getBenefitTypes()]);
      setUsers([...db.getUsers()]);
      setRoles([...db.getRoles()]);
      setFolioConfig({ ...db.getFolioConfig() });
      setDocInfo({ ...db.getDocumentInfo() });
    });
    return () => unsub();
  }, []);

  // Keep activeSection within the sections permitted for the active user
  useEffect(() => {
    const catalogSections: CatalogSection[] = ['tipos_accion', 'beneficios', 'procesos', 'areas', 'sedes', 'folio', 'documento'];
    const userSections: CatalogSection[] = ['usuarios', 'roles'];
    if (catalogSections.includes(activeSection) && !canManageCatalogs && canManageUsers) {
      setActiveSection('usuarios');
    } else if (userSections.includes(activeSection) && !canManageUsers && canManageCatalogs) {
      setActiveSection('tipos_accion');
    }
  }, [activeSection, canManageCatalogs, canManageUsers]);

  // Notification feedback
  const [notificationMsg, setNotificationMsg] = useState<{ text: string; type: 'success' | 'error' } | null>(null);
  const showFeedback = (text: string, type: 'success' | 'error' = 'success') => {
    setNotificationMsg({ text, type });
    setTimeout(() => setNotificationMsg(null), 3500);
  };

  // -------------------------------------------------------------
  // BENEFIT TYPES MODAL & STATE
  // -------------------------------------------------------------
  const [isBenefitModalOpen, setIsBenefitModalOpen] = useState(false);
  const [benefitToEdit, setBenefitToEdit] = useState<CatalogItem | null>(null);
  const [benefitCode, setBenefitCode] = useState('');
  const [benefitName, setBenefitName] = useState('');
  const [benefitDesc, setBenefitDesc] = useState('');
  const [benefitSearch, setBenefitSearch] = useState('');

  const handleOpenBenefitModal = (item?: CatalogItem) => {
    if (item) {
      setBenefitToEdit(item);
      setBenefitCode(item.code);
      setBenefitName(item.name);
      setBenefitDesc(item.description || '');
    } else {
      setBenefitToEdit(null);
      setBenefitCode('');
      setBenefitName('');
      setBenefitDesc('');
    }
    setIsBenefitModalOpen(true);
  };

  const handleSaveBenefit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!benefitCode.trim() || !benefitName.trim()) {
      alert('Código y Nombre del Tipo de Beneficio son obligatorios.');
      return;
    }

    const item: CatalogItem = {
      id: benefitToEdit ? benefitToEdit.id : `ben-${generateUUID()}`,
      code: benefitCode.trim().toUpperCase(),
      name: benefitName.trim(),
      description: benefitDesc.trim() || undefined,
      isActive: benefitToEdit ? benefitToEdit.isActive : true,
      order: benefitToEdit?.order || benefitTypes.length + 1,
    };

    db.saveBenefitType(item);
    setIsBenefitModalOpen(false);
    showFeedback(benefitToEdit ? `Tipo de beneficio "${item.name}" actualizado.` : `Nuevo tipo de beneficio "${item.name}" creado.`);
  };

  const handleToggleBenefitActive = (item: CatalogItem) => {
    const updated = { ...item, isActive: !item.isActive };
    db.saveBenefitType(updated);
    showFeedback(`Tipo de beneficio "${item.name}" marcado como ${updated.isActive ? 'Activo' : 'Inactivo'}.`);
  };

  // -------------------------------------------------------------
  // USERS MODAL & STATE
  // -------------------------------------------------------------
  const [isUserModalOpen, setIsUserModalOpen] = useState(false);
  const [userToEdit, setUserToEdit] = useState<User | null>(null);
  const [userName, setUserName] = useState('');
  const [userEmail, setUserEmail] = useState('');
  const [userJobTitle, setUserJobTitle] = useState('');
  const [userDept, setUserDept] = useState('');
  const [userDeptCode, setUserDeptCode] = useState('');
  const [userCountry, setUserCountry] = useState('ECU');
  const [userRoles, setUserRoles] = useState<RoleId[]>(['creator']);
  const [userIsActive, setUserIsActive] = useState(true);
  const [userSearch, setUserSearch] = useState('');

  const handleOpenUserModal = (u?: User) => {
    if (u) {
      const resolvedArea = db.getUserAreaInfo(u);
      setUserToEdit(u);
      setUserName(u.name);
      setUserEmail(u.email);
      setUserJobTitle(u.jobTitle);
      setUserDept(resolvedArea.name || u.department);
      setUserDeptCode(u.departmentCode || resolvedArea.code);
      setUserCountry(u.country || 'ECU');
      setUserRoles(u.roles);
      setUserIsActive(u.isActive);
    } else {
      const defaultArea = areas.find(a => a.isActive) || areas[0];
      setUserToEdit(null);
      setUserName('');
      setUserEmail('');
      setUserJobTitle('');
      setUserDept(defaultArea?.name || 'Gestión de Calidad');
      setUserDeptCode(defaultArea?.code || 'GC');
      setUserCountry('ECU');
      setUserRoles(['creator']);
      setUserIsActive(true);
    }
    setIsUserModalOpen(true);
  };

  const handleToggleUserRole = (rId: RoleId) => {
    if (userRoles.includes(rId)) {
      if (userRoles.length === 1) {
        alert('El usuario debe tener al menos un rol asignado.');
        return;
      }
      setUserRoles(userRoles.filter(r => r !== rId));
    } else {
      setUserRoles([...userRoles, rId]);
    }
  };

  const handleSaveUser = (e: React.FormEvent) => {
    e.preventDefault();
    if (!userName.trim() || !userEmail.trim()) {
      alert('Nombre completo y Correo institucional son obligatorios.');
      return;
    }
    if (userRoles.length === 0) {
      alert('Debe asignar al menos un rol al usuario.');
      return;
    }

    const newUser: User = {
      id: userToEdit ? userToEdit.id : `user-${generateUUID().slice(0, 8)}`,
      name: userName.trim().toUpperCase(),
      email: userEmail.trim().toLowerCase(),
      jobTitle: userJobTitle.trim() || 'Funcionario',
      department: userDept.trim() || 'General',
      departmentCode: userDeptCode.trim().toUpperCase() || undefined,
      country: userCountry.trim().toUpperCase(),
      roles: userRoles,
      isActive: userIsActive,
    };

    db.saveUser(newUser);
    setIsUserModalOpen(false);
    showFeedback(userToEdit ? `Usuario "${newUser.name}" actualizado.` : `Usuario "${newUser.name}" creado con éxito.`);
    if (!userToEdit) void handleResetPassword(newUser);
  };

  const [temporaryPassword, setTemporaryPassword] = useState<{ userName: string; password: string } | null>(null);

  const handleResetPassword = async (u: User) => {
    try {
      setTemporaryPassword({ userName: u.name, password: await db.resetUserPassword(u.id) });
    } catch (err: any) {
      showFeedback(err?.message || 'No se pudo generar la contraseña temporal.', 'error');
    }
  };

  const handleToggleUserActive = (u: User) => {
    if (u.id === currentUser.id) {
      if (!confirm('Está a punto de inactivar su propio usuario actual. ¿Desea continuar?')) return;
    }
    db.toggleUserActive(u.id);
    showFeedback(`Usuario "${u.name}" marcado como ${!u.isActive ? 'Activo' : 'Inactivo'}.`);
  };

  // -------------------------------------------------------------
  // ROLES MODAL & STATE
  // -------------------------------------------------------------
  const [isRoleModalOpen, setIsRoleModalOpen] = useState(false);
  const [roleToEdit, setRoleToEdit] = useState<SystemRole | null>(null);
  const [roleName, setRoleName] = useState('');
  const [roleDesc, setRoleDesc] = useState('');
  const [rolePerms, setRolePerms] = useState<string[]>([]);
  const [roleIsActive, setRoleIsActive] = useState(true);

  const handleOpenRoleModal = (r: SystemRole) => {
    setRoleToEdit(r);
    setRoleName(r.name);
    setRoleDesc(r.description);
    setRolePerms([...r.permissions]);
    setRoleIsActive(r.isActive);
    setIsRoleModalOpen(true);
  };

  const handleToggleRolePerm = (permId: string) => {
    if (rolePerms.includes(permId)) {
      setRolePerms(rolePerms.filter(p => p !== permId));
    } else {
      setRolePerms([...rolePerms, permId]);
    }
  };

  const handleSelectAllPerms = () => {
    setRolePerms(SYSTEM_PERMISSIONS.map(p => p.id));
  };

  const handleClearAllPerms = () => {
    setRolePerms([]);
  };

  const handleSaveRole = (e: React.FormEvent) => {
    e.preventDefault();
    if (!roleName.trim()) {
      alert('El nombre del rol es obligatorio.');
      return;
    }

    if (!roleToEdit) return;

    const updatedRole: SystemRole = {
      ...roleToEdit,
      name: roleName.trim(),
      description: roleDesc.trim(),
      permissions: rolePerms,
      isActive: roleIsActive,
    };

    db.saveRole(updatedRole);
    setIsRoleModalOpen(false);
    showFeedback(`Rol "${updatedRole.name}" actualizado.`);
  };

  const handleToggleRoleActive = (r: SystemRole) => {
    db.toggleRoleActive(r.id);
    showFeedback(`Rol "${r.name}" marcado como ${!r.isActive ? 'Activo' : 'Inactivo'}.`);
  };

  // Quick user assign to role
  const handleAssignUserToRole = (userId: string, roleId: RoleId) => {
    const targetUser = users.find(u => u.id === userId);
    if (!targetUser) return;
    if (targetUser.roles.includes(roleId)) {
      if (targetUser.roles.length === 1) {
        alert('No se puede quitar el único rol del usuario.');
        return;
      }
      db.saveUser({ ...targetUser, roles: targetUser.roles.filter(r => r !== roleId) });
      showFeedback(`Usuario ${targetUser.name} desvinculado del rol.`);
    } else {
      db.saveUser({ ...targetUser, roles: [...targetUser.roles, roleId] });
      showFeedback(`Usuario ${targetUser.name} vinculado al rol.`);
    }
  };

  // -------------------------------------------------------------
  // OTHER CATALOGS (PROCESOS, AREAS, SEDES)
  // -------------------------------------------------------------
  const [catalogItemToEdit, setCatalogItemToEdit] = useState<CatalogItem | null>(null);
  const [isCatalogItemModalOpen, setIsCatalogItemModalOpen] = useState(false);
  const [catalogItemType, setCatalogItemType] = useState<'process' | 'area' | 'site'>('process');
  const [catCode, setCatCode] = useState('');
  const [catName, setCatName] = useState('');
  const [catDesc, setCatDesc] = useState('');
  const [catSequence, setCatSequence] = useState<number>(0);
  const [catError, setCatError] = useState<string | null>(null);
  const [areaSearch, setAreaSearch] = useState('');

  const handleOpenCatalogItemModal = (type: 'process' | 'area' | 'site', item?: CatalogItem) => {
    setCatalogItemType(type);
    setCatError(null);
    if (item) {
      setCatalogItemToEdit(item);
      setCatCode(item.code);
      setCatName(item.name);
      setCatDesc(item.description || '');
      setCatSequence(type === 'area' ? db.getAreaSequence(item.code) : 0);
    } else {
      setCatalogItemToEdit(null);
      setCatCode('');
      setCatName('');
      setCatDesc('');
      setCatSequence(0);
    }
    setIsCatalogItemModalOpen(true);
  };

  const handleSaveCatalogItem = (e: React.FormEvent) => {
    e.preventDefault();
    setCatError(null);
    const normalizedCode = catCode.trim().toUpperCase();

    if (!normalizedCode || !catName.trim()) {
      setCatError(
        catalogItemType === 'area'
          ? 'La abreviatura única y el nombre del área son obligatorios.'
          : 'Código y Nombre son obligatorios.'
      );
      return;
    }

    if (catalogItemType === 'area') {
      if (!/^[A-Z0-9]{2,6}$/.test(normalizedCode)) {
        setCatError('La abreviatura del área debe tener entre 2 y 6 caracteres alfanuméricos sin espacios ni guiones (ej. SI, GC, OP).');
        return;
      }
      if (!db.isAreaAbbreviationUnique(normalizedCode, catalogItemToEdit?.id)) {
        setCatError(`La abreviatura "${normalizedCode}" ya existe en otra área. Debe ser única en todo el sistema.`);
        return;
      }
    }

    const item: CatalogItem = {
      id: catalogItemToEdit ? catalogItemToEdit.id : `${catalogItemType}-${generateUUID()}`,
      code: normalizedCode,
      name: catName.trim(),
      description: catDesc.trim() || undefined,
      isActive: catalogItemToEdit ? catalogItemToEdit.isActive : true,
      order: catalogItemToEdit?.order || 99,
    };

    try {
      if (catalogItemType === 'process') {
        db.saveProcess(item);
      } else if (catalogItemType === 'area') {
        db.saveArea(item);
        db.setAreaSequence(item.code, catSequence);
      } else if (catalogItemType === 'site') {
        db.saveSite(item);
      }

      setIsCatalogItemModalOpen(false);
      showFeedback(`Elemento "${item.name}" guardado.`);
    } catch (err: any) {
      setCatError(err?.message || 'No se pudo guardar el registro.');
    }
  };

  const handleToggleCatalogItemActive = (type: 'process' | 'area' | 'site', item: CatalogItem) => {
    const updated = { ...item, isActive: !item.isActive };
    if (type === 'process') db.saveProcess(updated);
    else if (type === 'area') db.saveArea(updated);
    else if (type === 'site') db.saveSite(updated);
    showFeedback(`Elemento "${item.name}" marcado como ${updated.isActive ? 'Activo' : 'Inactivo'}.`);
  };

  const filteredAreas = areas.filter(a =>
    a.code.toLowerCase().includes(areaSearch.toLowerCase()) ||
    a.name.toLowerCase().includes(areaSearch.toLowerCase()) ||
    (a.description && a.description.toLowerCase().includes(areaSearch.toLowerCase()))
  );

  // Filtered views
  const filteredBenefits = benefitTypes.filter(b => 
    b.name.toLowerCase().includes(benefitSearch.toLowerCase()) || 
    b.code.toLowerCase().includes(benefitSearch.toLowerCase()) ||
    (b.description && b.description.toLowerCase().includes(benefitSearch.toLowerCase()))
  );

  const filteredUsers = users.filter(u =>
    u.name.toLowerCase().includes(userSearch.toLowerCase()) ||
    u.email.toLowerCase().includes(userSearch.toLowerCase()) ||
    u.jobTitle.toLowerCase().includes(userSearch.toLowerCase()) ||
    u.department.toLowerCase().includes(userSearch.toLowerCase())
  );

  if (!canManageCatalogs && !canManageUsers) {
    return (
      <div className="p-10 bg-white border border-rose-200 rounded-xl shadow-xs text-center space-y-2">
        <Lock className="w-8 h-8 text-rose-500 mx-auto" />
        <h2 className="text-sm font-bold text-slate-900">Acceso Restringido a Configuración</h2>
        <p className="text-xs text-slate-500 max-w-md mx-auto">
          Su rol actual no tiene asignados permisos de administración de catálogos ni de usuarios y roles.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-in fade-in duration-150">
      
      {/* Header */}
      <div className="p-5 bg-white border border-slate-200 rounded-xl shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-lg font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <Settings className="w-5 h-5 text-orange-600" />
            <span>Mantenimiento y Administración de Catálogos</span>
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Gestión completa de alta, edición, activación e inactivación según los permisos asignados a tu rol.
          </p>
        </div>

        {notificationMsg && (
          <div className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 animate-in fade-in ${
            notificationMsg.type === 'success' 
              ? 'bg-emerald-50 border border-emerald-200 text-emerald-800' 
              : 'bg-rose-50 border border-rose-200 text-rose-800'
          }`}>
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            <span>{notificationMsg.text}</span>
          </div>
        )}
      </div>

      {/* Navigation tabs */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 border-b border-slate-200">
        {canManageCatalogs && (
          <button
            onClick={() => setActiveSection('tipos_accion')}
            className={`flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
              activeSection === 'tipos_accion' ? 'bg-orange-600 text-white shadow-xs' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>Tipos de Acción ({actionTypes.length})</span>
          </button>
        )}

        {canManageCatalogs && (
          <button
            onClick={() => setActiveSection('beneficios')}
            className={`flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
              activeSection === 'beneficios' ? 'bg-orange-600 text-white shadow-xs' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Gift className="w-3.5 h-3.5" />
            <span>Tipos de Beneficios ({benefitTypes.length})</span>
          </button>
        )}

        {canManageUsers && (
          <button
            onClick={() => setActiveSection('usuarios')}
            className={`flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
              activeSection === 'usuarios' ? 'bg-orange-600 text-white shadow-xs' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            <span>Usuarios ({users.length})</span>
          </button>
        )}

        {canManageUsers && (
          <button
            onClick={() => setActiveSection('roles')}
            className={`flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
              activeSection === 'roles' ? 'bg-orange-600 text-white shadow-xs' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Shield className="w-3.5 h-3.5" />
            <span>Roles y Permisos ({roles.length})</span>
          </button>
        )}

        {canManageCatalogs && (
          <>
            <button
              onClick={() => setActiveSection('procesos')}
              className={`flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                activeSection === 'procesos' ? 'bg-orange-600 text-white shadow-xs' : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>Procesos ({processes.length})</span>
            </button>

            <button
              onClick={() => setActiveSection('areas')}
              className={`flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                activeSection === 'areas' ? 'bg-orange-600 text-white shadow-xs' : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Building2 className="w-3.5 h-3.5" />
              <span>Áreas ({areas.length})</span>
            </button>

            <button
              onClick={() => setActiveSection('sedes')}
              className={`flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                activeSection === 'sedes' ? 'bg-orange-600 text-white shadow-xs' : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <MapPin className="w-3.5 h-3.5" />
              <span>Sedes ({sites.length})</span>
            </button>

            <button
              onClick={() => setActiveSection('folio')}
              className={`flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                activeSection === 'folio' ? 'bg-orange-600 text-white shadow-xs' : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Binary className="w-3.5 h-3.5" />
              <span>Secuencia de Folios</span>
            </button>

            <button
              onClick={() => setActiveSection('documento')}
              className={`flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                activeSection === 'documento' ? 'bg-orange-600 text-white shadow-xs' : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <FileCode className="w-3.5 h-3.5" />
              <span>Código y Revisión</span>
            </button>
          </>
        )}
      </div>

      {/* ============================================================= */}
      {/* 0. MANTENIMIENTO DE TIPOS DE ACCIÓN (AM / AP / AC) */}
      {/* ============================================================= */}
      {canManageCatalogs && activeSection === 'tipos_accion' && (
        <div className="space-y-4">
          <div className="p-4 bg-white border border-slate-200 rounded-xl shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-xs font-bold text-slate-900 uppercase">
                Catálogo de Tipos de Acciones (Mejora, Preventiva, Correctiva)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Cada tipo de acción posee su propio prefijo de folio (AM, AP, AC), código documental y plantilla de formulario.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setActionTypeToEdit(null);
                setAtCode('');
                setAtName('');
                setAtShortName('');
                setAtDesc('');
                setAtDocCode('FR-GC-29');
                setAtDocRev('REV. 00');
                setAtColor('purple');
                setAtError(null);
                setIsActionTypeModalOpen(true);
              }}
              className="px-4 py-2 text-xs font-bold text-white bg-orange-600 hover:bg-orange-700 rounded-lg shadow-xs flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>Nuevo Tipo de Acción</span>
            </button>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <th className="p-3 font-semibold w-24">Prefijo</th>
                  <th className="p-3 font-semibold">Nombre del Tipo</th>
                  <th className="p-3 font-semibold w-36">Formato</th>
                  <th className="p-3 font-semibold w-36">Plantilla</th>
                  <th className="p-3 font-semibold text-center w-24">Estado</th>
                  <th className="p-3 text-right font-semibold w-36">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {actionTypes.map((t) => (
                  <tr key={t.id} className="hover:bg-slate-50/60">
                    <td className="p-3">
                      <span className={`font-mono font-extrabold px-2 py-0.5 rounded border ${getActionTypeBadgeClasses(t.badgeColor)}`}>
                        {t.code}
                      </span>
                    </td>
                    <td className="p-3">
                      <div className="font-bold text-slate-900">{t.name}</div>
                      <div className="text-[11px] text-slate-500">{t.description}</div>
                    </td>
                    <td className="p-3 font-mono text-slate-700">
                      <div>{t.documentCode}</div>
                      <div className="text-[10px] text-slate-400">{t.documentRevision}</div>
                    </td>
                    <td className="p-3">
                      <span className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                        t.hasCustomTemplate
                          ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                          : 'bg-blue-50 text-blue-800 border border-blue-200'
                      }`}>
                        {t.hasCustomTemplate ? 'Formato Específico' : 'Plantilla Base'}
                      </span>
                    </td>
                    <td className="p-3 text-center">
                      <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${t.isActive ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-500'}`}>
                        {t.isActive ? 'Activo' : 'Inactivo'}
                      </span>
                    </td>
                    <td className="p-3 text-right space-x-2">
                      <button
                        type="button"
                        onClick={() => {
                          setActionTypeToEdit(t);
                          setAtCode(t.code);
                          setAtName(t.name);
                          setAtShortName(t.shortName);
                          setAtDesc(t.description);
                          setAtDocCode(t.documentCode);
                          setAtDocRev(t.documentRevision);
                          setAtColor(t.badgeColor);
                          setAtError(null);
                          setIsActionTypeModalOpen(true);
                        }}
                        className="inline-flex items-center gap-1 text-slate-700 hover:text-slate-900 font-semibold p-1 hover:bg-slate-100 rounded"
                      >
                        <Edit2 className="w-3.5 h-3.5 text-blue-600" />
                        <span>Editar</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          db.toggleActionTypeActive(t.id);
                          showFeedback(`Tipo "${t.name}" marcado como ${!t.isActive ? 'Activo' : 'Inactivo'}.`);
                        }}
                        className={`text-xs font-semibold ${t.isActive ? 'text-rose-600 hover:underline' : 'text-emerald-700 hover:underline'}`}
                      >
                        {t.isActive ? 'Inactivar' : 'Activar'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ============================================================= */}
      {/* 1. MANTENIMIENTO DE TIPOS DE BENEFICIOS */}
      {/* ============================================================= */}
      {canManageCatalogs && activeSection === 'beneficios' && (
        <div className="space-y-4">
          {/* Top toolbar */}
          <div className="p-4 bg-white border border-slate-200 rounded-xl shadow-xs flex flex-col sm:flex-row items-center justify-between gap-3">
            <div className="relative flex-1 w-full sm:max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={benefitSearch}
                onChange={(e) => setBenefitSearch(e.target.value)}
                placeholder="Buscar tipo de beneficio por código o nombre..."
                className="w-full text-xs pl-9 pr-3 py-2 border border-slate-300 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-orange-500"
              />
            </div>

            <button
              onClick={() => handleOpenBenefitModal()}
              className="px-4 py-2 text-xs font-bold text-white bg-orange-600 hover:bg-orange-700 rounded-lg shadow-xs flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>Crear Nuevo Tipo de Beneficio</span>
            </button>
          </div>

          {/* Table */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <th className="p-3 font-semibold w-24">Código</th>
                  <th className="p-3 font-semibold">Tipo de Beneficio</th>
                  <th className="p-3 font-semibold">Descripción del Impacto / Criterios</th>
                  <th className="p-3 font-semibold text-center w-28">Estado</th>
                  <th className="p-3 text-right font-semibold w-36">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredBenefits.map((b) => (
                  <tr key={b.id} className="hover:bg-slate-50/60 transition-colors">
                    <td className="p-3 font-mono font-bold text-slate-800">{b.code}</td>
                    <td className="p-3 font-bold text-slate-900">{b.name}</td>
                    <td className="p-3 text-slate-600 leading-relaxed">{b.description || 'Sin descripción detallada'}</td>
                    <td className="p-3 text-center">
                      <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${b.isActive ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-500'}`}>
                        {b.isActive ? 'Activo' : 'Inactivo'}
                      </span>
                    </td>
                    <td className="p-3 text-right space-x-2">
                      <button
                        onClick={() => handleOpenBenefitModal(b)}
                        className="inline-flex items-center gap-1 text-slate-700 hover:text-slate-900 font-semibold p-1 hover:bg-slate-100 rounded"
                        title="Editar tipo de beneficio"
                      >
                        <Edit2 className="w-3.5 h-3.5 text-blue-600" />
                        <span>Editar</span>
                      </button>
                      <button
                        onClick={() => handleToggleBenefitActive(b)}
                        className={`text-xs font-semibold ${b.isActive ? 'text-rose-600 hover:underline' : 'text-emerald-700 hover:underline'}`}
                      >
                        {b.isActive ? 'Inactivar' : 'Activar'}
                      </button>
                    </td>
                  </tr>
                ))}
                {filteredBenefits.length === 0 && (
                  <tr>
                    <td colSpan={5} className="p-8 text-center text-slate-400 italic">
                      No se encontraron tipos de beneficio que coincidan con la búsqueda.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ============================================================= */}
      {/* 2. MANTENIMIENTO DE USUARIOS */}
      {/* ============================================================= */}
      {canManageUsers && activeSection === 'usuarios' && (
        <div className="space-y-4">
          {/* Top toolbar */}
          <div className="p-4 bg-white border border-slate-200 rounded-xl shadow-xs flex flex-col sm:flex-row items-center justify-between gap-3">
            <div className="relative flex-1 w-full sm:max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                placeholder="Buscar usuario por nombre, correo, cargo o departamento..."
                className="w-full text-xs pl-9 pr-3 py-2 border border-slate-300 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-orange-500"
              />
            </div>

            <button
              onClick={() => handleOpenUserModal()}
              className="px-4 py-2 text-xs font-bold text-white bg-orange-600 hover:bg-orange-700 rounded-lg shadow-xs flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
            >
              <UserPlus className="w-4 h-4" />
              <span>Crear Nuevo Usuario</span>
            </button>
          </div>

          {/* Table */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <th className="p-3 font-semibold">Funcionario / Correo</th>
                  <th className="p-3 font-semibold">Cargo y Área</th>
                  <th className="p-3 font-semibold">Roles Asignados (RBAC)</th>
                  <th className="p-3 font-semibold text-center w-20">País</th>
                  <th className="p-3 font-semibold text-center w-24">Estado</th>
                  <th className="p-3 text-right font-semibold w-36">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredUsers.map((u) => {
                  const isCurrent = u.id === currentUser.id;
                  return (
                    <tr key={u.id} className="hover:bg-slate-50/60 transition-colors">
                      <td className="p-3 align-top">
                        <div className="font-bold text-slate-900 uppercase flex items-center gap-1.5">
                          <span>{u.name}</span>
                          {isCurrent && (
                            <span className="text-[9px] bg-orange-100 text-orange-800 font-bold px-1.5 py-0.2 rounded">
                              Tú
                            </span>
                          )}
                        </div>
                        <div className="text-slate-500 font-mono text-[11px] mt-0.5">{u.email}</div>
                      </td>
                      <td className="p-3 align-top">
                        <div className="font-semibold text-slate-800">{u.jobTitle}</div>
                        <div className="text-[11px] text-slate-500">{u.department}</div>
                      </td>
                      <td className="p-3 align-top">
                        <div className="flex flex-wrap gap-1">
                          {u.roles.map((rId) => {
                            const roleObj = roles.find(r => r.id === rId);
                            return (
                              <span
                                key={rId}
                                className="bg-slate-100 border border-slate-200 text-slate-800 px-1.5 py-0.5 rounded text-[10px] font-medium"
                              >
                                {roleObj ? roleObj.name : rId}
                              </span>
                            );
                          })}
                        </div>
                      </td>
                      <td className="p-3 text-center align-top font-mono font-semibold text-slate-600">
                        {u.country || 'ECU'}
                      </td>
                      <td className="p-3 text-center align-top">
                        <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${u.isActive ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-500'}`}>
                          {u.isActive ? 'Activo' : 'Inactivo'}
                        </span>
                      </td>
                      <td className="p-3 text-right align-top space-x-2">
                        <button
                          onClick={() => handleOpenUserModal(u)}
                          className="inline-flex items-center gap-1 text-slate-700 hover:text-slate-900 font-semibold p-1 hover:bg-slate-100 rounded"
                          title="Editar usuario"
                        >
                          <Edit2 className="w-3.5 h-3.5 text-blue-600" />
                          <span>Editar</span>
                        </button>
                        <button
                          onClick={() => {
                            if (confirm(`¿Generar una contraseña temporal para ${u.name}? La actual dejará de funcionar y se cerrarán sus sesiones.`)) {
                              void handleResetPassword(u);
                            }
                          }}
                          className="block ml-auto whitespace-nowrap text-xs font-semibold text-slate-700 hover:underline"
                        >
                          Restablecer contraseña
                        </button>
                        <button
                          onClick={() => handleToggleUserActive(u)}
                          className={`text-xs font-semibold ${u.isActive ? 'text-rose-600 hover:underline' : 'text-emerald-700 hover:underline'}`}
                        >
                          {u.isActive ? 'Inactivar' : 'Activar'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
                {filteredUsers.length === 0 && (
                  <tr>
                    <td colSpan={6} className="p-8 text-center text-slate-400 italic">
                      No se encontraron usuarios con ese criterio de búsqueda.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ============================================================= */}
      {/* 3. MANTENIMIENTO DE ROLES Y PERMISOS (RBAC) */}
      {/* ============================================================= */}
      {canManageUsers && activeSection === 'roles' && (
        <div className="space-y-4">
          <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-700 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <strong>Control de Acceso Basado en Roles (RBAC):</strong> Cada rol define las operaciones autorizadas en el flujo de aprobación y firmas de Carso SGAD.
            </div>
            <div className="text-[11px] font-mono text-slate-500">
              Total Permisos Sistema: {SYSTEM_PERMISSIONS.length}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {roles.map((r) => {
              const usersInRole = users.filter(u => u.roles.includes(r.id));

              return (
                <div
                  key={r.id}
                  className="p-5 bg-white border border-slate-200 rounded-xl shadow-xs space-y-3 flex flex-col justify-between hover:border-slate-300 transition-all"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <div className="p-1.5 bg-orange-100 text-orange-700 rounded-lg">
                          <ShieldCheck className="w-4 h-4" />
                        </div>
                        <div>
                          <h3 className="text-sm font-bold text-slate-900">{r.name}</h3>
                          <span className="text-[10px] font-mono text-slate-400">ID: {r.id}</span>
                        </div>
                      </div>

                      <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${r.isActive ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-500'}`}>
                        {r.isActive ? 'Activo' : 'Inactivo'}
                      </span>
                    </div>

                    <p className="text-xs text-slate-600 leading-relaxed">
                      {r.description}
                    </p>

                    {/* Permissions summary */}
                    <div className="pt-2 border-t border-slate-100">
                      <div className="text-[11px] font-semibold text-slate-700 mb-1 flex items-center justify-between">
                        <span>Permisos Asignados:</span>
                        <span className="font-mono text-orange-600 font-bold">{r.permissions.length} de {SYSTEM_PERMISSIONS.length}</span>
                      </div>
                      <div className="flex flex-wrap gap-1 max-h-16 overflow-y-auto">
                        {r.permissions.map(pId => {
                          const pObj = SYSTEM_PERMISSIONS.find(p => p.id === pId);
                          return (
                            <span key={pId} className="text-[9.5px] bg-slate-100 text-slate-700 px-1.5 py-0.5 rounded">
                              {pObj ? pObj.name : pId}
                            </span>
                          );
                        })}
                      </div>
                    </div>

                    {/* Users assigned */}
                    <div className="pt-2 border-t border-slate-100">
                      <div className="text-[11px] font-semibold text-slate-700 mb-1 flex items-center justify-between">
                        <span>Usuarios con este rol ({usersInRole.length}):</span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {usersInRole.map(u => (
                          <span key={u.id} className="text-[10px] bg-orange-50 border border-orange-200 text-orange-900 font-medium px-2 py-0.5 rounded">
                            {u.name.split(' ')[0]} {u.name.split(' ')[1] || ''}
                          </span>
                        ))}
                        {usersInRole.length === 0 && (
                          <span className="text-[10px] text-slate-400 italic">Sin usuarios asignados</span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-slate-100 flex items-center justify-between">
                    <button
                      onClick={() => handleToggleRoleActive(r)}
                      className={`text-xs font-semibold ${r.isActive ? 'text-rose-600 hover:underline' : 'text-emerald-700 hover:underline'}`}
                    >
                      {r.isActive ? 'Inactivar Rol' : 'Activar Rol'}
                    </button>

                    <button
                      onClick={() => handleOpenRoleModal(r)}
                      className="px-3 py-1.5 text-xs font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Edit2 className="w-3.5 h-3.5 text-blue-600" />
                      <span>Configurar Rol y Permisos</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ============================================================= */}
      {/* 4. PROCESOS */}
      {/* ============================================================= */}
      {canManageCatalogs && activeSection === 'procesos' && (
        <div className="space-y-4">
          <div className="p-4 bg-white border border-slate-200 rounded-xl shadow-xs flex justify-between items-center">
            <span className="text-xs text-slate-600">Catálogo de procesos de la organización vinculados a acciones de mejora.</span>
            <button
              onClick={() => handleOpenCatalogItemModal('process')}
              className="px-4 py-2 text-xs font-bold text-white bg-orange-600 hover:bg-orange-700 rounded-lg shadow-xs flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>Nuevo Proceso</span>
            </button>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <th className="p-3 font-semibold w-28">Código</th>
                  <th className="p-3 font-semibold">Nombre del Proceso</th>
                  <th className="p-3 font-semibold">Descripción</th>
                  <th className="p-3 font-semibold text-center w-28">Estado</th>
                  <th className="p-3 text-right font-semibold w-36">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {processes.map((proc) => (
                  <tr key={proc.id} className="hover:bg-slate-50/50">
                    <td className="p-3 font-mono font-bold text-slate-800">{proc.code}</td>
                    <td className="p-3 font-semibold text-slate-900">{proc.name}</td>
                    <td className="p-3 text-slate-600">{proc.description || 'Sin descripción'}</td>
                    <td className="p-3 text-center">
                      <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${proc.isActive ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-500'}`}>
                        {proc.isActive ? 'Activo' : 'Inactivo'}
                      </span>
                    </td>
                    <td className="p-3 text-right space-x-2">
                      <button
                        onClick={() => handleOpenCatalogItemModal('process', proc)}
                        className="inline-flex items-center gap-1 text-slate-700 hover:text-slate-900 font-semibold p-1 hover:bg-slate-100 rounded"
                      >
                        <Edit2 className="w-3.5 h-3.5 text-blue-600" />
                        <span>Editar</span>
                      </button>
                      <button
                        onClick={() => handleToggleCatalogItemActive('process', proc)}
                        className={`text-xs font-semibold ${proc.isActive ? 'text-rose-600 hover:underline' : 'text-emerald-700 hover:underline'}`}
                      >
                        {proc.isActive ? 'Inactivar' : 'Activar'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ============================================================= */}
      {/* 5. ÁREAS (CON ABREVIATURA ÚNICA Y SECUENCIAL INDEPENDIENTE) */}
      {/* ============================================================= */}
      {canManageCatalogs && activeSection === 'areas' && (
        <div className="space-y-4">
          <div className="p-4 bg-white border border-slate-200 rounded-xl shadow-xs flex flex-col sm:flex-row justify-between items-center gap-3">
            <div className="relative flex-1 w-full sm:max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={areaSearch}
                onChange={(e) => setAreaSearch(e.target.value)}
                placeholder="Buscar área por abreviatura única o nombre..."
                className="w-full text-xs pl-9 pr-3 py-2 border border-slate-300 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-orange-500"
              />
            </div>

            <button
              onClick={() => handleOpenCatalogItemModal('area')}
              className="px-4 py-2 text-xs font-bold text-white bg-orange-600 hover:bg-orange-700 rounded-lg shadow-xs flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>Nueva Área</span>
            </button>
          </div>

          <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-700 flex flex-wrap items-center justify-between gap-2">
            <span>
              Cada área requiere una <strong>abreviatura única</strong> usada como segundo bloque del folio (<span className="font-mono font-bold text-orange-700">[PAÍS]-[ÁREA]-[TIPO]-{savedFolio.year}-[SECUENCIAL]</span>) y lleva su propia numeración independiente.
            </span>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <th className="p-3 font-semibold w-28">Abreviatura</th>
                  <th className="p-3 font-semibold">Nombre del Área</th>
                  <th className="p-3 font-semibold">Descripción</th>
                  <th className="p-3 font-semibold text-center w-28">Secuencial Actual</th>
                  <th className="p-3 font-semibold w-44">Próximo Folio</th>
                  <th className="p-3 font-semibold text-center w-24">Estado</th>
                  <th className="p-3 text-right font-semibold w-36">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredAreas.map((a) => {
                  const currentSeq = savedFolio.areaSequences?.[a.code.toUpperCase()] ?? 0;
                  // areaSequences es la numeración de las acciones de mejora (AM).
                  const nextFolio = `${savedFolio.countryCode}-${a.code.toUpperCase()}-AM-${savedFolio.year}-${String(currentSeq + 1).padStart(3, '0')}`;
                  return (
                    <tr key={a.id} className="hover:bg-slate-50/50">
                      <td className="p-3 font-mono font-extrabold text-orange-700">{a.code}</td>
                      <td className="p-3 font-semibold text-slate-900">{a.name}</td>
                      <td className="p-3 text-slate-600">{a.description || 'Sin descripción'}</td>
                      <td className="p-3 text-center font-mono font-bold text-slate-800 tabular-nums">
                        {String(currentSeq).padStart(3, '0')}
                      </td>
                      <td className="p-3 font-mono text-[11px] font-semibold text-slate-700 tabular-nums">
                        {nextFolio}
                      </td>
                      <td className="p-3 text-center">
                        <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${a.isActive ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-500'}`}>
                          {a.isActive ? 'Activo' : 'Inactivo'}
                        </span>
                      </td>
                      <td className="p-3 text-right space-x-2">
                        <button
                          onClick={() => handleOpenCatalogItemModal('area', a)}
                          className="inline-flex items-center gap-1 text-slate-700 hover:text-slate-900 font-semibold p-1 hover:bg-slate-100 rounded"
                        >
                          <Edit2 className="w-3.5 h-3.5 text-blue-600" />
                          <span>Editar</span>
                        </button>
                        <button
                          onClick={() => handleToggleCatalogItemActive('area', a)}
                          className={`text-xs font-semibold ${a.isActive ? 'text-rose-600 hover:underline' : 'text-emerald-700 hover:underline'}`}
                        >
                          {a.isActive ? 'Inactivar' : 'Activar'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
                {filteredAreas.length === 0 && (
                  <tr>
                    <td colSpan={7} className="p-8 text-center text-slate-400 italic">
                      No se encontraron áreas que coincidan con la búsqueda.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ============================================================= */}
      {/* 6. SEDES */}
      {/* ============================================================= */}
      {canManageCatalogs && activeSection === 'sedes' && (
        <div className="space-y-4">
          <div className="p-4 bg-white border border-slate-200 rounded-xl shadow-xs flex justify-between items-center">
            <span className="text-xs text-slate-600">Sedes operativas y administrativas de Carso.</span>
            <button
              onClick={() => handleOpenCatalogItemModal('site')}
              className="px-4 py-2 text-xs font-bold text-white bg-orange-600 hover:bg-orange-700 rounded-lg shadow-xs flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>Nueva Sede</span>
            </button>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <th className="p-3 font-semibold w-28">Código</th>
                  <th className="p-3 font-semibold">Sede</th>
                  <th className="p-3 font-semibold">Detalles</th>
                  <th className="p-3 font-semibold text-center w-28">Estado</th>
                  <th className="p-3 text-right font-semibold w-36">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {sites.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50/50">
                    <td className="p-3 font-mono font-bold text-slate-800">{s.code}</td>
                    <td className="p-3 font-semibold text-slate-900">{s.name}</td>
                    <td className="p-3 text-slate-600">{s.description || 'Sin detalles'}</td>
                    <td className="p-3 text-center">
                      <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${s.isActive ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-500'}`}>
                        {s.isActive ? 'Activo' : 'Inactivo'}
                      </span>
                    </td>
                    <td className="p-3 text-right space-x-2">
                      <button
                        onClick={() => handleOpenCatalogItemModal('site', s)}
                        className="inline-flex items-center gap-1 text-slate-700 hover:text-slate-900 font-semibold p-1 hover:bg-slate-100 rounded"
                      >
                        <Edit2 className="w-3.5 h-3.5 text-blue-600" />
                        <span>Editar</span>
                      </button>
                      <button
                        onClick={() => handleToggleCatalogItemActive('site', s)}
                        className={`text-xs font-semibold ${s.isActive ? 'text-rose-600 hover:underline' : 'text-emerald-700 hover:underline'}`}
                      >
                        {s.isActive ? 'Inactivar' : 'Activar'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ============================================================= */}
      {/* 7. FOLIO CONFIG (POR ÁREA) */}
      {/* ============================================================= */}
      {canManageCatalogs && activeSection === 'folio' && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            db.saveFolioConfig(folioConfig);
            showFeedback(isYearChange
              ? `Foliación del año 20${folioConfig.year} iniciada. El 20${savedFolio.year} quedó en el historial.`
              : 'Configuración global y secuenciales por área guardados.');
          }}
          className="space-y-6"
        >
          <div className="p-6 bg-white border border-slate-200 rounded-xl shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-xs font-bold text-slate-900 uppercase">
                  Estructura y Parámetros Globales de Foliación
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  El folio se compone de 5 bloques: País, Abreviatura Única del Área, Abreviatura del Tipo de Acción, Año y Secuencial independiente por área.
                </p>
              </div>
              <div className="font-mono font-bold text-orange-700 text-sm bg-orange-50 px-3 py-1.5 rounded-lg border border-orange-200 shrink-0">
                {folioConfig.countryCode}-SI-{folioPrefixType?.code ?? '??'}-{folioConfig.year}-{String(getFolioSequence(folioConfig.prefix, 'SI') + 1).padStart(3, '0')}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">1. País por defecto:</label>
                <input
                  type="text"
                  maxLength={4}
                  value={folioConfig.countryCode}
                  onChange={(e) => setFolioConfig({ ...folioConfig, countryCode: e.target.value.toUpperCase() })}
                  className="w-full text-xs p-2 border border-slate-300 rounded font-mono uppercase"
                />
                <span className="text-[10px] text-slate-400">Ej. ECU (Ecuador)</span>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">2. Bloque Área:</label>
                <div className="w-full text-xs p-2 border border-slate-200 bg-slate-50 rounded font-mono text-slate-600">
                  Abreviatura Única
                </div>
                <span className="text-[10px] text-slate-400">Ej. SI (Sistemas), GC, OP</span>
              </div>

              <div>
                <label htmlFor="folio-prefix" className="block text-xs font-semibold text-slate-700 mb-1">3. Prefijo Documento:</label>
                <select
                  id="folio-prefix"
                  required
                  value={folioPrefixType?.code ?? ''}
                  onChange={(e) => {
                    setFolioConfig({ ...folioConfig, prefix: e.target.value });
                    setSelectedFolioTypeCode(e.target.value);
                  }}
                  className="w-full text-xs p-2 border border-slate-300 rounded bg-white"
                >
                  {!folioPrefixType && <option value="" disabled>Seleccione una abreviatura...</option>}
                  {folioPrefixOptions.map((t) => (
                    <option key={t.id} value={t.code}>
                      {t.code} - {t.name}{t.isActive ? '' : ' (inactivo)'}
                    </option>
                  ))}
                </select>
                <span className="text-[10px] text-slate-400">Abreviaturas de Tipos de Acción</span>
              </div>

              <div>
                <label htmlFor="folio-year" className="block text-xs font-semibold text-slate-700 mb-1">4. Año (2 dígitos):</label>
                <input
                  id="folio-year"
                  type="text"
                  inputMode="numeric"
                  required
                  pattern="[0-9]{2}"
                  title="Dos dígitos, por ejemplo 26"
                  maxLength={2}
                  value={folioConfig.year}
                  onChange={(e) => {
                    const year = e.target.value.replace(/\D/g, '');
                    setFolioConfig({
                      ...(year.length === 2 ? changeFolioYear(savedFolio, year) : folioConfig),
                      year,
                      countryCode: folioConfig.countryCode,
                      prefix: folioConfig.prefix,
                    });
                  }}
                  className="w-full text-xs p-2 border border-slate-300 rounded font-mono"
                />
                <span className="text-[10px] text-slate-400">Cambia solo cada 1 de enero</span>
              </div>
            </div>

            {isPastYear && (
              <p role="alert" className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-700">
                El año no puede ser anterior al actual ({currentFolioYear()}). Los años anteriores están en el historial.
              </p>
            )}
            {isYearChange && !isPastYear && folioConfig.year.length === 2 && (
              <div role="status" className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <span>
                  La foliación vigente es la del 20{savedFolio.year}. Al guardar, los folios nuevos usarán el año {folioConfig.year}
                  {resumesYear ? ' y continuarán los secuenciales que ese año ya tenía' : ', con la misma configuración y los secuenciales en 0'}.
                  {' '}El 20{savedFolio.year} pasará al historial y sus folios no cambian.
                </span>
              </div>
            )}
          </div>

          {/* Per-area & per-type sequence table */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
            <div className="p-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50">
              <div>
                <h4 className="text-xs font-bold text-slate-900 uppercase">
                  5. Numeración Secuencial Independiente por Tipo de Acción y Área
                </h4>
                <p className="text-[11px] text-slate-500">
                  Seleccione el tipo de acción para consultar o ajustar el secuencial independiente de cada área.
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <select
                  value={selectedFolioTypeCode}
                  onChange={(e) => setSelectedFolioTypeCode(e.target.value)}
                  className="text-xs px-3 py-2 border border-slate-300 rounded-lg bg-white font-semibold"
                >
                  {actionTypes.map((t) => (
                    <option key={t.id} value={t.code}>
                      [{t.code}] {t.name}
                    </option>
                  ))}
                </select>
                <button
                  type="submit"
                  disabled={isPastYear}
                  className="px-4 py-2 text-xs font-bold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-lg flex items-center gap-1.5 shadow-xs cursor-pointer shrink-0"
                >
                  <Save className="w-4 h-4" />
                  <span>{isYearChange ? `Iniciar año ${folioConfig.year}` : 'Guardar Secuencias'}</span>
                </button>
              </div>
            </div>

            <table className="w-full text-xs text-left">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-600">
                  <th className="p-3 font-semibold w-32">Abreviatura Única</th>
                  <th className="p-3 font-semibold">Área</th>
                  <th className="p-3 font-semibold text-center w-24">Estado</th>
                  <th className="p-3 font-semibold w-40">Último Secuencial ({selectedFolioTypeCode})</th>
                  <th className="p-3 font-semibold">Próximo Folio a Emitir</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {areas.map((a) => {
                  const code = a.code.toUpperCase();
                  const compositeKey = `${selectedFolioTypeCode}::${code}`;
                  const seq = getFolioSequence(selectedFolioTypeCode, code);
                  const nextFolio = `${folioConfig.countryCode}-${code}-${selectedFolioTypeCode}-${folioConfig.year}-${String(seq + 1).padStart(3, '0')}`;
                  return (
                    <tr key={a.id} className="hover:bg-slate-50/50">
                      <td className="p-3 font-mono font-extrabold text-orange-700">{code}</td>
                      <td className="p-3 font-semibold text-slate-900">{a.name}</td>
                      <td className="p-3 text-center">
                        <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${a.isActive ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-500'}`}>
                          {a.isActive ? 'Activa' : 'Inactiva'}
                        </span>
                      </td>
                      <td className="p-3">
                        <input
                          type="number"
                          min={0}
                          value={seq}
                          disabled={isYearChange}
                          title={isYearChange ? 'Guarde el cambio de año para ajustar los secuenciales' : undefined}
                          onChange={(e) => {
                            const val = Math.max(0, parseInt(e.target.value, 10) || 0);
                            setFolioConfig({
                              ...folioConfig,
                              areaSequences:
                                selectedFolioTypeCode === 'AM'
                                  ? { ...folioConfig.areaSequences, [code]: val }
                                  : folioConfig.areaSequences,
                              typeAreaSequences: {
                                ...(folioConfig.typeAreaSequences || {}),
                                [compositeKey]: val,
                              },
                            });
                          }}
                          className="w-28 text-xs p-1.5 border border-slate-300 rounded font-mono font-bold tabular-nums focus:outline-hidden focus:ring-2 focus:ring-orange-500"
                        />
                      </td>
                      <td className="p-3 font-mono font-bold text-slate-800 tabular-nums">
                        {nextFolio}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
            <div className="p-4 border-b border-slate-200 bg-slate-50">
              <h4 className="text-xs font-bold text-slate-900 uppercase">Historial de Foliación por Año</h4>
              <p className="text-[11px] text-slate-500">Último secuencial emitido por tipo de acción y área en cada año anterior.</p>
            </div>
            {!savedFolio.history?.length && (
              <p className="p-4 text-xs text-slate-500">
                Aún no hay años anteriores. El 20{savedFolio.year} se guardará aquí al cambiar de año.
              </p>
            )}
            {savedFolio.history?.map((h) => {
              const used = usedSequences(h);
              return (
                <details key={h.year} className="border-b border-slate-100 last:border-b-0">
                  <summary className="p-3 text-xs font-semibold text-slate-800 cursor-pointer hover:bg-slate-50">
                    Año 20{h.year}
                    <span className="ml-2 font-normal text-slate-500">
                      País {h.countryCode} · Prefijo {h.prefix} · Cerrado el {new Date(h.closedAt).toLocaleDateString('es-EC')}
                    </span>
                  </summary>
                  {used.length === 0 ? (
                    <p className="px-3 pb-3 text-xs text-slate-500">No se emitieron folios.</p>
                  ) : (
                    <table className="w-full text-xs text-left">
                      <thead>
                        <tr className="border-y border-slate-200 bg-slate-50/70 text-slate-600">
                          <th className="p-3 font-semibold">Tipo</th>
                          <th className="p-3 font-semibold">Área</th>
                          <th className="p-3 font-semibold">Último Secuencial</th>
                          <th className="p-3 font-semibold">Último Folio</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {used.map(({ type, area, sequence }) => (
                          <tr key={`${type}::${area}`}>
                            <td className="p-3 font-mono font-bold">{type}</td>
                            <td className="p-3 font-mono font-bold text-orange-700">{area}</td>
                            <td className="p-3 tabular-nums">{sequence}</td>
                            <td className="p-3 font-mono tabular-nums">
                              {h.countryCode}-{area}-{type}-{h.year}-{String(sequence).padStart(3, '0')}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </details>
              );
            })}
          </div>
        </form>
      )}

      {/* ============================================================= */}
      {/* 8. CÓDIGO Y REVISIÓN DOCUMENTAL */}
      {/* ============================================================= */}
      {canManageCatalogs && activeSection === 'documento' && (
        <form onSubmit={(e) => { e.preventDefault(); db.saveDocumentInfo(docInfo); showFeedback('Parámetros documentales oficiales actualizados.'); }} className="p-6 bg-white border border-slate-200 rounded-xl shadow-xs space-y-4 max-w-xl">
          <h3 className="text-xs font-bold text-slate-900 uppercase">Parámetros del Formato Institucional (FR-GC-26)</h3>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Institución / Empresa en Encabezado:</label>
            <input
              type="text"
              value={docInfo.institutionName}
              onChange={(e) => setDocInfo({ ...docInfo, institutionName: e.target.value })}
              className="w-full text-xs p-2 border border-slate-300 rounded uppercase font-semibold"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Código del Formato:</label>
            <input
              type="text"
              value={docInfo.documentCode}
              onChange={(e) => setDocInfo({ ...docInfo, documentCode: e.target.value })}
              className="w-full text-xs p-2 border border-slate-300 rounded font-mono font-bold"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Número de Revisión:</label>
            <input
              type="text"
              value={docInfo.documentRevision}
              onChange={(e) => setDocInfo({ ...docInfo, documentRevision: e.target.value })}
              className="w-full text-xs p-2 border border-slate-300 rounded font-mono font-bold"
            />
          </div>

          <div className="pt-2 flex justify-end">
            <button
              type="submit"
              className="px-4 py-2 text-xs font-bold text-white bg-slate-900 hover:bg-slate-800 rounded-lg flex items-center gap-1.5 shadow-xs"
            >
              <Save className="w-4 h-4" />
              <span>Guardar Código y Revisión</span>
            </button>
          </div>
        </form>
      )}

      {/* ============================================================= */}
      {/* MODAL: CREAR / EDITAR TIPO DE BENEFICIO */}
      {/* ============================================================= */}
      {isBenefitModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="w-full max-w-md bg-white rounded-xl shadow-2xl border border-slate-200 overflow-hidden">
            <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Gift className="w-4 h-4 text-orange-400" />
                <h3 className="text-xs font-bold uppercase tracking-wider">
                  {benefitToEdit ? 'Editar Tipo de Beneficio' : 'Nuevo Tipo de Beneficio'}
                </h3>
              </div>
              <button onClick={() => setIsBenefitModalOpen(false)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveBenefit} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Código Identificador: *</label>
                <input
                  type="text"
                  required
                  placeholder="Ej. OPE, ECO, RED-PAP, AMB..."
                  value={benefitCode}
                  onChange={(e) => setBenefitCode(e.target.value)}
                  className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg font-mono uppercase focus:outline-hidden focus:ring-2 focus:ring-orange-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Nombre del Tipo de Beneficio: *</label>
                <input
                  type="text"
                  required
                  placeholder="Ej. Reducción de papel, Operativo, Calidad..."
                  value={benefitName}
                  onChange={(e) => setBenefitName(e.target.value)}
                  className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg font-medium focus:outline-hidden focus:ring-2 focus:ring-orange-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Descripción del Impacto / Criterios de Evaluación:</label>
                <textarea
                  rows={3}
                  placeholder="Describa el objetivo o medición de este tipo de beneficio..."
                  value={benefitDesc}
                  onChange={(e) => setBenefitDesc(e.target.value)}
                  className="w-full text-xs p-2.5 border border-slate-300 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-orange-500"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsBenefitModalOpen(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-800 bg-slate-100 rounded-lg"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 text-xs font-bold text-white bg-orange-600 hover:bg-orange-700 rounded-lg shadow-xs flex items-center gap-1.5"
                >
                  <Save className="w-4 h-4" />
                  <span>{benefitToEdit ? 'Guardar Cambios' : 'Crear Tipo de Beneficio'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ============================================================= */}
      {/* MODAL: CREAR / EDITAR USUARIO */}
      {/* ============================================================= */}
      {isUserModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="w-full max-w-xl bg-white rounded-xl shadow-2xl border border-slate-200 overflow-hidden max-h-[90vh] flex flex-col">
            <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-orange-400" />
                <h3 className="text-xs font-bold uppercase tracking-wider">
                  {userToEdit ? 'Editar Funcionario y Roles' : 'Alta de Nuevo Funcionario'}
                </h3>
              </div>
              <button onClick={() => setIsUserModalOpen(false)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveUser} className="p-5 space-y-4 overflow-y-auto flex-1">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Nombre Completo: *</label>
                  <input
                    type="text"
                    required
                    placeholder="Ej. RUTH ELIZABETH CASTILLO..."
                    value={userName}
                    onChange={(e) => setUserName(e.target.value)}
                    className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg uppercase font-medium focus:outline-hidden focus:ring-2 focus:ring-orange-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Correo Institucional: *</label>
                  <input
                    type="email"
                    required
                    placeholder="usuario@carso.com"
                    value={userEmail}
                    onChange={(e) => setUserEmail(e.target.value)}
                    className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg font-mono lowercase focus:outline-hidden focus:ring-2 focus:ring-orange-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Cargo Institucional:</label>
                  <input
                    type="text"
                    placeholder="Ej. Especialista de Calidad..."
                    value={userJobTitle}
                    onChange={(e) => setUserJobTitle(e.target.value)}
                    className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Departamento / Área:</label>
                  <select
                    value={userDeptCode || ''}
                    onChange={(e) => {
                      const val = e.target.value;
                      setUserDeptCode(val);
                      const matchedArea = areas.find(a => a.code === val);
                      if (matchedArea) {
                        setUserDept(matchedArea.name);
                      } else if (val === 'DG') {
                        setUserDept('Dirección General');
                      } else if (val === 'AI') {
                        setUserDept('Auditoría Interna');
                      }
                    }}
                    className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    <optgroup label="Áreas Operativas / Catálogo">
                      {areas.map((a) => (
                        <option key={a.id} value={a.code}>
                          [{a.code}] {a.name}
                        </option>
                      ))}
                    </optgroup>
                    <optgroup label="Unidades Transversales">
                      <option value="DG">[DG] Dirección General</option>
                      <option value="AI">[AI] Auditoría Interna</option>
                    </optgroup>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Código País:</label>
                  <input
                    type="text"
                    placeholder="ECU, MEX, COL..."
                    value={userCountry}
                    onChange={(e) => setUserCountry(e.target.value.toUpperCase())}
                    className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg font-mono uppercase"
                  />
                </div>

                <p className="text-[11px] text-slate-500 self-end pb-2">
                  {userToEdit
                    ? 'La contraseña y el PIN de firma los define cada persona.'
                    : 'Al crear el usuario se mostrará una contraseña temporal para entregarle.'}
                </p>
              </div>

              {/* Roles selection checkboxes */}
              <div className="pt-2 border-t border-slate-100">
                <label className="block text-xs font-bold text-slate-800 mb-1.5 flex items-center justify-between">
                  <span>Asignación de Roles (RBAC): *</span>
                  <span className="text-[11px] text-orange-600 font-normal">({userRoles.length} seleccionados)</span>
                </label>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 bg-slate-50 p-3 rounded-xl border border-slate-200">
                  {roles.map((r) => {
                    const isChecked = userRoles.includes(r.id);
                    return (
                      <label
                        key={r.id}
                        className={`flex items-start gap-2 p-2 rounded-lg cursor-pointer border text-xs transition-colors ${
                          isChecked ? 'bg-orange-50 border-orange-300 text-slate-900 font-medium' : 'bg-white border-slate-200 text-slate-600'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => handleToggleUserRole(r.id)}
                          className="mt-0.5 rounded text-orange-600 focus:ring-orange-500 cursor-pointer"
                        />
                        <div className="min-w-0">
                          <div className="font-bold text-xs">{r.name}</div>
                          <div className="text-[10px] text-slate-400 line-clamp-1">{r.description}</div>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>

              {/* Active Toggle */}
              <div className="flex items-center gap-2 pt-1">
                <input
                  type="checkbox"
                  id="userActiveCheck"
                  checked={userIsActive}
                  onChange={(e) => setUserIsActive(e.target.checked)}
                  className="rounded text-orange-600 focus:ring-orange-500 cursor-pointer"
                />
                <label htmlFor="userActiveCheck" className="text-xs text-slate-700 cursor-pointer font-medium">
                  Usuario Habilitado y Activo en la plataforma
                </label>
              </div>

              <div className="pt-2 flex items-center justify-end gap-2 border-t border-slate-100 shrink-0">
                <button
                  type="button"
                  onClick={() => setIsUserModalOpen(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-800 bg-slate-100 rounded-lg"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 text-xs font-bold text-white bg-orange-600 hover:bg-orange-700 rounded-lg shadow-xs flex items-center gap-1.5"
                >
                  <Save className="w-4 h-4" />
                  <span>{userToEdit ? 'Guardar Cambios' : 'Crear Funcionario'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ============================================================= */}
      {/* MODAL: CONFIGURAR ROL Y PERMISOS */}
      {/* ============================================================= */}
      {isRoleModalOpen && roleToEdit && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="w-full max-w-2xl bg-white rounded-xl shadow-2xl border border-slate-200 overflow-hidden max-h-[90vh] flex flex-col">
            <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2">
                <Shield className="w-4 h-4 text-orange-400" />
                <h3 className="text-xs font-bold uppercase tracking-wider">
                  Configurar Rol: {roleToEdit.name} ({roleToEdit.id})
                </h3>
              </div>
              <button onClick={() => setIsRoleModalOpen(false)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveRole} className="p-5 space-y-4 overflow-y-auto flex-1">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Nombre Descriptivo del Rol: *</label>
                <input
                  type="text"
                  required
                  value={roleName}
                  onChange={(e) => setRoleName(e.target.value)}
                  className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg font-bold text-slate-900"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Descripción de Responsabilidades:</label>
                <textarea
                  rows={2}
                  value={roleDesc}
                  onChange={(e) => setRoleDesc(e.target.value)}
                  className="w-full text-xs p-2.5 border border-slate-300 rounded-lg"
                />
              </div>

              {/* Permissions Matrix */}
              <div className="space-y-2 pt-2 border-t border-slate-100">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-slate-800">
                    Matriz de Permisos Operacionales ({rolePerms.length} de {SYSTEM_PERMISSIONS.length})
                  </label>
                  <div className="space-x-2 text-[11px]">
                    <button
                      type="button"
                      onClick={handleSelectAllPerms}
                      className="text-orange-600 hover:underline cursor-pointer"
                    >
                      Seleccionar Todos
                    </button>
                    <span className="text-slate-300">·</span>
                    <button
                      type="button"
                      onClick={handleClearAllPerms}
                      className="text-slate-500 hover:underline cursor-pointer"
                    >
                      Desmarcar Todos
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 bg-slate-50 p-3 rounded-xl border border-slate-200 max-h-60 overflow-y-auto">
                  {SYSTEM_PERMISSIONS.map((p) => {
                    const isGranted = rolePerms.includes(p.id);
                    return (
                      <label
                        key={p.id}
                        className={`flex items-start gap-2 p-2 rounded border text-xs cursor-pointer transition-colors ${
                          isGranted ? 'bg-orange-50/60 border-orange-200 text-slate-900 font-medium' : 'bg-white border-slate-200 text-slate-500'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={isGranted}
                          onChange={() => handleToggleRolePerm(p.id)}
                          className="mt-0.5 rounded text-orange-600 focus:ring-orange-500 cursor-pointer"
                        />
                        <div>
                          <div className="text-[11px] font-bold text-slate-800">{p.name}</div>
                          <div className="text-[9.5px] text-slate-400 uppercase font-mono">{p.category}</div>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>

              {/* Status checkbox */}
              <div className="flex items-center gap-2 pt-1">
                <input
                  type="checkbox"
                  id="roleActiveCheck"
                  checked={roleIsActive}
                  onChange={(e) => setRoleIsActive(e.target.checked)}
                  className="rounded text-orange-600 focus:ring-orange-500 cursor-pointer"
                />
                <label htmlFor="roleActiveCheck" className="text-xs text-slate-700 cursor-pointer font-medium">
                  Rol Activo en el Sistema (disponible para asignación a funcionarios)
                </label>
              </div>

              <div className="pt-2 flex items-center justify-end gap-2 border-t border-slate-100 shrink-0">
                <button
                  type="button"
                  onClick={() => setIsRoleModalOpen(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-800 bg-slate-100 rounded-lg"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 text-xs font-bold text-white bg-slate-900 hover:bg-slate-800 rounded-lg shadow-xs flex items-center gap-1.5"
                >
                  <Save className="w-4 h-4" />
                  <span>Guardar Matriz de Permisos</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ============================================================= */}
      {/* MODAL: PROCESOS / ÁREAS / SEDES */}
      {/* ============================================================= */}
      {isCatalogItemModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="w-full max-w-md bg-white rounded-xl shadow-2xl border border-slate-200 overflow-hidden">
            <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                {catalogItemType === 'area' ? (
                  <Building2 className="w-4 h-4 text-orange-400" />
                ) : (
                  <Layers className="w-4 h-4 text-orange-400" />
                )}
                <h3 className="text-xs font-bold uppercase tracking-wider">
                  {catalogItemType === 'area'
                    ? catalogItemToEdit
                      ? 'Editar Área y Abreviatura Única'
                      : 'Nueva Área con Numeración Independiente'
                    : catalogItemToEdit
                    ? `Editar ${catalogItemType === 'process' ? 'Proceso' : 'Sede'}`
                    : `Nuevo ${catalogItemType === 'process' ? 'Proceso' : 'Sede'}`}
                </h3>
              </div>
              <button onClick={() => setIsCatalogItemModalOpen(false)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveCatalogItem} className="p-5 space-y-4">
              {catError && (
                <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-700 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <span>{catError}</span>
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  {catalogItemType === 'area'
                    ? 'Abreviatura Única (2do bloque del folio): *'
                    : 'Código: *'}
                </label>
                <input
                  type="text"
                  required
                  maxLength={catalogItemType === 'area' ? 6 : 20}
                  placeholder={catalogItemType === 'area' ? 'Ej. SI, GC, OP, TH...' : 'Código único...'}
                  value={catCode}
                  onChange={(e) => {
                    const val = catalogItemType === 'area'
                      ? e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '')
                      : e.target.value.toUpperCase();
                    setCatCode(val);
                    setCatError(null);
                  }}
                  className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg font-mono uppercase focus:outline-hidden focus:ring-2 focus:ring-orange-500"
                />
                {catalogItemType === 'area' && (
                  <p className="text-[11px] text-slate-500 mt-1">
                    2 a 6 caracteres alfanuméricos únicos. Se insertará después del país: <span className="font-mono font-bold text-orange-700">{savedFolio.countryCode}-{catCode || 'XX'}-AM-{savedFolio.year}-{String(catSequence + 1).padStart(3, '0')}</span>
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  {catalogItemType === 'area' ? 'Nombre del Área: *' : 'Nombre: *'}
                </label>
                <input
                  type="text"
                  required
                  placeholder={catalogItemType === 'area' ? 'Ej. Sistemas de Información...' : 'Nombre oficial...'}
                  value={catName}
                  onChange={(e) => setCatName(e.target.value)}
                  className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg font-medium focus:outline-hidden focus:ring-2 focus:ring-orange-500"
                />
              </div>

              {catalogItemType === 'area' && (
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Secuencial Actual del Área:
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={catSequence}
                    onChange={(e) => setCatSequence(Math.max(0, parseInt(e.target.value, 10) || 0))}
                    className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg font-mono font-bold tabular-nums focus:outline-hidden focus:ring-2 focus:ring-orange-500"
                  />
                  <p className="text-[11px] text-slate-400 mt-1">
                    Indique 0 si es un área nueva para iniciar con el consecutivo 001.
                  </p>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Descripción:</label>
                <textarea
                  rows={3}
                  placeholder="Descripción de alcance o funciones..."
                  value={catDesc}
                  onChange={(e) => setCatDesc(e.target.value)}
                  className="w-full text-xs p-2.5 border border-slate-300 rounded-lg"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsCatalogItemModalOpen(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-800 bg-slate-100 rounded-lg"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 text-xs font-bold text-white bg-orange-600 hover:bg-orange-700 rounded-lg shadow-xs flex items-center gap-1.5"
                >
                  <Save className="w-4 h-4" />
                  <span>Guardar</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ============================================================= */}
      {/* MODAL: TIPO DE ACCIÓN (AM / AP / AC / NUEVO) */}
      {/* ============================================================= */}
      {isActionTypeModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="w-full max-w-md bg-white rounded-xl shadow-2xl border border-slate-200 overflow-hidden">
            <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Layers className="w-4 h-4 text-orange-400" />
                <h3 className="text-xs font-bold uppercase tracking-wider">
                  {actionTypeToEdit ? `Editar ${actionTypeToEdit.name}` : 'Nuevo Tipo de Acción'}
                </h3>
              </div>
              <button onClick={() => setIsActionTypeModalOpen(false)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                setAtError(null);
                if (!atCode.trim() || !atName.trim()) {
                  setAtError('Prefijo y Nombre del tipo de acción son obligatorios.');
                  return;
                }
                const payload: ActionTypeConfig = {
                  id: actionTypeToEdit ? actionTypeToEdit.id : atName.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_'),
                  code: atCode.trim().toUpperCase(),
                  name: atName.trim(),
                  shortName: atShortName.trim() || atName.trim(),
                  description: atDesc.trim(),
                  documentCode: atDocCode.trim().toUpperCase() || 'FR-GC-29',
                  documentRevision: atDocRev.trim().toUpperCase() || 'REV. 00',
                  badgeColor: atColor,
                  isActive: actionTypeToEdit ? actionTypeToEdit.isActive : true,
                  hasCustomTemplate: actionTypeToEdit ? actionTypeToEdit.hasCustomTemplate : false,
                  order: actionTypeToEdit?.order || actionTypes.length + 1,
                };
                try {
                  db.saveActionType(payload);
                  setIsActionTypeModalOpen(false);
                  showFeedback(actionTypeToEdit ? `Tipo "${payload.name}" actualizado.` : `Tipo "${payload.name}" creado.`);
                } catch (err: any) {
                  setAtError(err.message || 'No se pudo guardar el tipo de acción.');
                }
              }}
              className="p-5 space-y-3"
            >
              {atError && (
                <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-700 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <span>{atError}</span>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Prefijo Folio: *</label>
                  <input
                    type="text"
                    required
                    maxLength={4}
                    placeholder="Ej. AM, AP, AC"
                    value={atCode}
                    onChange={(e) => setAtCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                    className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg font-mono uppercase"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Color Distintivo:</label>
                  <select
                    value={atColor}
                    onChange={(e) => setAtColor(e.target.value as ActionTypeConfig['badgeColor'])}
                    className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="orange">Naranja (Mejora)</option>
                    <option value="blue">Azul (Preventiva)</option>
                    <option value="rose">Rojo / Coral (Correctiva)</option>
                    <option value="emerald">Esmeralda</option>
                    <option value="purple">Púrpura</option>
                    <option value="slate">Gris Neutro</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Nombre Completo: *</label>
                  <input
                    type="text"
                    required
                    placeholder="Ej. Acción Preventiva"
                    value={atName}
                    onChange={(e) => setAtName(e.target.value)}
                    className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Etiqueta Corta:</label>
                  <input
                    type="text"
                    placeholder="Ej. Preventiva"
                    value={atShortName}
                    onChange={(e) => setAtShortName(e.target.value)}
                    className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Código Formato:</label>
                  <input
                    type="text"
                    placeholder="Ej. FR-GC-27"
                    value={atDocCode}
                    onChange={(e) => setAtDocCode(e.target.value.toUpperCase())}
                    className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg font-mono uppercase"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Revisión:</label>
                  <input
                    type="text"
                    placeholder="REV. 00"
                    value={atDocRev}
                    onChange={(e) => setAtDocRev(e.target.value.toUpperCase())}
                    className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg font-mono uppercase"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Descripción / Alcance:</label>
                <textarea
                  rows={2}
                  value={atDesc}
                  onChange={(e) => setAtDesc(e.target.value)}
                  placeholder="Descripción del propósito de este tipo de acción..."
                  className="w-full text-xs p-2.5 border border-slate-300 rounded-lg"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsActionTypeModalOpen(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-800 bg-slate-100 rounded-lg"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 text-xs font-bold text-white bg-orange-600 hover:bg-orange-700 rounded-lg shadow-xs flex items-center gap-1.5"
                >
                  <Save className="w-4 h-4" />
                  <span>Guardar Tipo</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {temporaryPassword && (
        <TemporaryPasswordModal {...temporaryPassword} onClose={() => setTemporaryPassword(null)} />
      )}
    </div>
  );
};
