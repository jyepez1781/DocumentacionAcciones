import { 
  ImprovementAction, 
  User, 
  CatalogItem, 
  FolioConfig, 
  AuditRecord, 
  SystemNotification, 
  ActionStatus, 
  ElectronicSignature,
  ChangeRequest,
  RoleId,
  ActivityItem,
  SystemRole,
  ActionObserver,
  SignatureRequest,
  ActionTypeId,
  ActionTypeConfig
} from '../types';
import {
  INITIAL_USERS,
  INITIAL_ROLES,
  INITIAL_PROCESSES,
  INITIAL_AREAS,
  INITIAL_SITES,
  INITIAL_BENEFIT_TYPES,
  INITIAL_ACTION_TYPES,
  INITIAL_FOLIO_CONFIG,
  INITIAL_DOCUMENT_INFO,
  INITIAL_AUDIT_LOGS,
} from './seedData';
import { generateUUID } from './crypto';
import { api } from './api';
import { SystemState } from '../types/state';

const STORAGE_KEYS = {
  ACTIONS: 'sgam_actions_v1',
  USERS: 'sgam_users_v1',
  ROLES: 'sgam_roles_v1',
  PROCESSES: 'sgam_processes_v1',
  AREAS: 'sgam_areas_v1',
  SITES: 'sgam_sites_v1',
  BENEFIT_TYPES: 'sgam_benefit_types_v1',
  ACTION_TYPES: 'sgam_action_types_v1',
  FOLIO_CONFIG: 'sgam_folio_config_v1',
  DOC_INFO: 'sgam_doc_info_v1',
  AUDIT: 'sgam_audit_logs_v1',
  NOTIFICATIONS: 'sgam_notifications_v1',
  CURRENT_USER: 'sgam_current_user_v1',
};

/** Copia en memoria de los datos de MySQL, para que las pantallas lean de forma inmediata. */
class MemoryCache {
  private items = new Map<string, string>();

  public getItem(key: string): string | null {
    return this.items.get(key) ?? null;
  }

  public setItem(key: string, value: string): void {
    this.items.set(key, value);
  }
}

const REFRESH_INTERVAL_MS = 30_000;
const seg = encodeURIComponent;

/**
 * Los datos viven en MySQL. Las lecturas salen de la copia en memoria; cada cambio se
 * aplica primero en ella y se envía al servidor en orden. Si el servidor rechaza un
 * cambio, se avisa al usuario y se recargan los datos reales.
 */
class StorageEngine {
  private listeners: Set<() => void> = new Set();
  private errorListeners: Set<(message: string) => void> = new Set();
  private cache = new MemoryCache();
  private versions: Record<string, number> = {};

  private queue: Promise<void> = Promise.resolve();
  private pendingWrites = 0;
  private writeCount = 0;
  private queueEpoch = 0;
  private needsRefresh = false;

  public subscribe(callback: () => void): () => void {
    this.listeners.add(callback);
    return () => this.listeners.delete(callback);
  }

  public subscribeErrors(callback: (message: string) => void): () => void {
    this.errorListeners.add(callback);
    return () => this.errorListeners.delete(callback);
  }

  private notify() {
    this.listeners.forEach((cb) => {
      try {
        cb();
      } catch (err) {
        console.error('Error in storage listener', err);
      }
    });
  }

  // --- SINCRONIZACIÓN CON EL SERVIDOR ---
  /** Carga inicial; debe completarse antes de mostrar la aplicación. */
  public async load(): Promise<void> {
    this.applyState(await api<SystemState>('GET', '/state'));
  }

  public startAutoRefresh(): void {
    const refresh = () => {
      if (document.visibilityState === 'visible') void this.refresh();
    };
    window.setInterval(refresh, REFRESH_INTERVAL_MS);
    window.addEventListener('focus', refresh);
    window.addEventListener('beforeunload', (event) => {
      if (this.pendingWrites > 0) event.preventDefault();
    });
  }

  /** Devuelve true si algo cambió respecto de la copia en memoria. */
  private applyState(state: SystemState): boolean {
    this.versions = state.versions;
    const entries: Array<[string, unknown]> = [
      [STORAGE_KEYS.ACTIONS, state.actions],
      [STORAGE_KEYS.USERS, state.users],
      [STORAGE_KEYS.ROLES, state.roles],
      [STORAGE_KEYS.PROCESSES, state.processes],
      [STORAGE_KEYS.AREAS, state.areas],
      [STORAGE_KEYS.SITES, state.sites],
      [STORAGE_KEYS.BENEFIT_TYPES, state.benefitTypes],
      [STORAGE_KEYS.ACTION_TYPES, state.actionTypes],
      [STORAGE_KEYS.FOLIO_CONFIG, state.folioConfig],
      [STORAGE_KEYS.DOC_INFO, state.documentInfo],
      [STORAGE_KEYS.AUDIT, state.auditLogs],
      [STORAGE_KEYS.NOTIFICATIONS, state.notifications],
    ];
    let changed = false;
    for (const [key, value] of entries) {
      const text = JSON.stringify(value);
      if (this.cache.getItem(key) !== text) {
        this.cache.setItem(key, text);
        changed = true;
      }
    }
    return changed;
  }

  private async refresh(): Promise<void> {
    // Con cambios por enviar, la respuesta del servidor aún no los incluiría.
    if (this.pendingWrites > 0) return;
    const writesBefore = this.writeCount;
    try {
      const state = await api<SystemState>('GET', '/state');
      if (this.writeCount !== writesBefore) return;
      this.needsRefresh = false;
      if (this.applyState(state)) this.notify();
    } catch (err) {
      console.error('No se pudieron actualizar los datos', err);
    }
  }

  private enqueue(send: () => Promise<void>): void {
    const epoch = this.queueEpoch;
    this.pendingWrites++;
    this.writeCount++;
    this.queue = this.queue.then(async () => {
      try {
        // Tras un fallo se descartan los cambios que dependían del rechazado.
        if (epoch === this.queueEpoch) await send();
      } catch (err: any) {
        this.queueEpoch++;
        this.needsRefresh = true;
        const message = `No se guardó el último cambio: ${err?.message || 'error desconocido'} Se muestran los datos guardados.`;
        this.errorListeners.forEach((cb) => cb(message));
      } finally {
        this.pendingWrites--;
      }
      if (this.pendingWrites === 0 && this.needsRefresh) await this.refresh();
    });
  }

  private send(method: string, path: string, body?: unknown): void {
    // Se copia ahora: el objeto podría cambiar antes de enviarse.
    const payload = body === undefined ? undefined : JSON.parse(JSON.stringify(body));
    this.enqueue(async () => {
      await api(method, path, payload);
    });
  }

  private prependAudit(record: AuditRecord): void {
    this.cache.setItem(STORAGE_KEYS.AUDIT, JSON.stringify([record, ...this.getAuditLogs()].slice(0, 200)));
  }

  public async resetToSeed(): Promise<void> {
    await this.queue;
    await api('POST', '/demo-reset', {});
  }

  // --- ACTIONS CRUD ---
  public getActions(): ImprovementAction[] {
    try {
      const data = this.cache.getItem(STORAGE_KEYS.ACTIONS);
      return data ? JSON.parse(data) : [];
    } catch {
      return [];
    }
  }

  public getActionById(id: string): ImprovementAction | undefined {
    return this.getActions().find((a) => a.id === id || a.folio === id);
  }

  public saveAction(action: ImprovementAction, user: User, actionSummary: string): void {
    const actions = this.getActions();
    const index = actions.findIndex((a) => a.id === action.id);
    
    if (index >= 0) {
      actions[index] = action;
    } else {
      actions.unshift(action);
    }
    
    this.cache.setItem(STORAGE_KEYS.ACTIONS, JSON.stringify(actions));
    const payload: ImprovementAction = JSON.parse(JSON.stringify(action));
    this.enqueue(async () => {
      const result = await api<{ version: number; audit: AuditRecord }>('PUT', `/actions/${seg(payload.id)}`, {
        action: payload,
        baseVersion: this.versions[payload.id] ?? null,
        userId: user.id,
        summary: actionSummary,
      });
      this.versions[payload.id] = result.version;
      this.prependAudit(result.audit);
    });
    this.notify();
  }

  public deleteDraftAction(id: string, user: User): boolean {
    const actions = this.getActions();
    const action = actions.find((a) => a.id === id);
    if (!action) return false;
    if (action.status !== 'borrador') {
      throw new Error('Solo se pueden eliminar acciones en estado Borrador.');
    }
    
    const filtered = actions.filter((a) => a.id !== id);
    this.cache.setItem(STORAGE_KEYS.ACTIONS, JSON.stringify(filtered));
    this.enqueue(async () => {
      const result = await api<{ audit: AuditRecord }>('DELETE', `/actions/${seg(id)}`, { userId: user.id });
      delete this.versions[id];
      this.prependAudit(result.audit);
    });
    this.notify();
    return true;
  }

  // --- ATOMIC PER-TYPE & PER-AREA FOLIO GENERATOR ---
  public getActionTypes(): ActionTypeConfig[] {
    try {
      const data = this.cache.getItem(STORAGE_KEYS.ACTION_TYPES);
      return data ? JSON.parse(data) : INITIAL_ACTION_TYPES;
    } catch {
      return INITIAL_ACTION_TYPES;
    }
  }

  public getActionTypeMeta(actionOrType?: ImprovementAction | ActionTypeId): ActionTypeConfig {
    const types = this.getActionTypes();
    let typeId: ActionTypeId = 'mejora';
    if (typeof actionOrType === 'string') {
      typeId = actionOrType || 'mejora';
    } else if (actionOrType) {
      if (actionOrType.actionType) {
        typeId = actionOrType.actionType;
      } else if (actionOrType.actionTypeCode) {
        const byCode = types.find(
          (t) => t.code.toUpperCase() === actionOrType.actionTypeCode?.toUpperCase()
        );
        if (byCode) return byCode;
      }
    }
    return (
      types.find((t) => t.id === typeId) ||
      types.find((t) => t.code.toUpperCase() === String(typeId).toUpperCase()) ||
      types[0] ||
      INITIAL_ACTION_TYPES[0]
    );
  }

  public saveActionType(item: ActionTypeConfig): void {
    const normalizedCode = item.code.trim().toUpperCase();
    if (!normalizedCode) {
      throw new Error('El prefijo del tipo de acción (ej. AM, AP, AC) es obligatorio.');
    }
    const list = this.getActionTypes();
    const conflict = list.some(
      (t) => t.code.trim().toUpperCase() === normalizedCode && t.id !== item.id
    );
    if (conflict) {
      throw new Error(`El prefijo "${normalizedCode}" ya está asignado a otro tipo de acción.`);
    }

    const normalizedItem: ActionTypeConfig = {
      ...item,
      code: normalizedCode,
    };
    const idx = list.findIndex((i) => i.id === normalizedItem.id);
    if (idx >= 0) list[idx] = normalizedItem;
    else list.push(normalizedItem);

    this.cache.setItem(STORAGE_KEYS.ACTION_TYPES, JSON.stringify(list));
    this.send('PUT', `/action-types/${seg(normalizedItem.id)}`, normalizedItem);
    this.notify();
  }

  public toggleActionTypeActive(id: string): void {
    const list = this.getActionTypes();
    const target = list.find((t) => t.id === id);
    if (target) {
      target.isActive = !target.isActive;
      this.cache.setItem(STORAGE_KEYS.ACTION_TYPES, JSON.stringify(list));
      this.send('PUT', `/action-types/${seg(target.id)}`, target);
      this.notify();
    }
  }

  private computeNextSeqForArea(
    config: FolioConfig,
    country: string,
    areaCode: string,
    typeCode = 'AM'
  ): number {
    const normalizedArea = areaCode.trim().toUpperCase();
    const normalizedCountry = country.trim().toUpperCase();
    const prefix = (typeCode || config.prefix || 'AM').trim().toUpperCase();
    const yearStr = config.year.trim();
    const compositeKey = `${prefix}::${normalizedArea}`;

    let seq =
      config.typeAreaSequences?.[compositeKey] ??
      (prefix === 'AM' ? config.areaSequences[normalizedArea] ?? 0 : 0);
    const actions = this.getActions();

    // Ensure zero collisions with existing actions in the same country-area-type-year
    const patternPrefix = `${normalizedCountry}-${normalizedArea}-${prefix}-${yearStr}-`;
    for (const act of actions) {
      if (act.folio.startsWith(patternPrefix)) {
        const tail = act.folio.slice(patternPrefix.length);
        const parsed = parseInt(tail, 10);
        if (!isNaN(parsed) && parsed > seq) {
          seq = parsed;
        }
      }
    }

    return seq + 1;
  }

  public previewNextFolio(country = 'ECU', area = 'SI', actionTypeId: ActionTypeId = 'mejora'): string {
    const config = this.getFolioConfig();
    const typeMeta = this.getActionTypeMeta(actionTypeId);
    const normalizedCountry = (country || config.countryCode || 'ECU').trim().toUpperCase();
    const normalizedArea = (area || config.areaCode || 'SI').trim().toUpperCase();
    const prefix = (typeMeta.code || config.prefix || 'AM').trim().toUpperCase();
    const nextSeq = this.computeNextSeqForArea(config, normalizedCountry, normalizedArea, prefix);
    const seqStr = String(nextSeq).padStart(3, '0');
    return `${normalizedCountry}-${normalizedArea}-${prefix}-${config.year}-${seqStr}`;
  }

  /** Reserva el folio en el servidor, que garantiza que no se repita entre usuarios. */
  public async generateNextFolio(country = 'ECU', area = 'SI', actionTypeId: ActionTypeId = 'mejora'): Promise<string> {
    await this.queue;
    const { folio, folioConfig } = await api<{ folio: string; folioConfig: FolioConfig }>('POST', '/folios', {
      country,
      area,
      actionTypeId: this.getActionTypeMeta(actionTypeId).id,
    });
    this.writeCount++;
    this.cache.setItem(STORAGE_KEYS.FOLIO_CONFIG, JSON.stringify(folioConfig));
    return folio;
  }

  // --- USERS ---
  public getUsers(): User[] {
    try {
      const data = this.cache.getItem(STORAGE_KEYS.USERS);
      return data ? JSON.parse(data) : INITIAL_USERS;
    } catch {
      return INITIAL_USERS;
    }
  }

  public saveUser(user: User): void {
    const users = this.getUsers();
    const index = users.findIndex((u) => u.id === user.id);
    if (index >= 0) {
      users[index] = user;
    } else {
      users.push(user);
    }
    this.cache.setItem(STORAGE_KEYS.USERS, JSON.stringify(users));
    this.send('PUT', `/users/${seg(user.id)}`, user);
    this.notify();
  }

  public toggleUserActive(userId: string): void {
    const users = this.getUsers();
    const target = users.find((u) => u.id === userId);
    if (target) {
      target.isActive = !target.isActive;
      this.cache.setItem(STORAGE_KEYS.USERS, JSON.stringify(users));
      this.send('PUT', `/users/${seg(target.id)}`, target);
      this.notify();
    }
  }

  public deleteUser(userId: string): boolean {
    const users = this.getUsers();
    const filtered = users.filter((u) => u.id !== userId);
    this.cache.setItem(STORAGE_KEYS.USERS, JSON.stringify(filtered));
    this.send('DELETE', `/users/${seg(userId)}`);
    this.notify();
    return true;
  }

  // --- ROLES ---
  public getRoles(): SystemRole[] {
    try {
      const data = this.cache.getItem(STORAGE_KEYS.ROLES);
      return data ? JSON.parse(data) : INITIAL_ROLES;
    } catch {
      return INITIAL_ROLES;
    }
  }

  public saveRole(role: SystemRole): void {
    const roles = this.getRoles();
    const index = roles.findIndex((r) => r.id === role.id);
    if (index >= 0) {
      roles[index] = role;
    } else {
      roles.push(role);
    }
    this.cache.setItem(STORAGE_KEYS.ROLES, JSON.stringify(roles));
    this.send('PUT', `/roles/${seg(role.id)}`, role);
    this.notify();
  }

  public toggleRoleActive(roleId: RoleId): void {
    const roles = this.getRoles();
    const target = roles.find((r) => r.id === roleId);
    if (target) {
      target.isActive = !target.isActive;
      this.cache.setItem(STORAGE_KEYS.ROLES, JSON.stringify(roles));
      this.send('PUT', `/roles/${seg(target.id)}`, target);
      this.notify();
    }
  }

  // El usuario elegido es propio de cada navegador; aquí solo se guarda su identificador.
  public getCurrentUser(): User {
    const users = this.getUsers();
    try {
      const data = localStorage.getItem(STORAGE_KEYS.CURRENT_USER);
      const id = data ? JSON.parse(data).id : null;
      return users.find((u) => u.id === id) || users[0];
    } catch {
      return users[0];
    }
  }

  public setCurrentUser(user: User): void {
    localStorage.setItem(STORAGE_KEYS.CURRENT_USER, JSON.stringify({ id: user.id }));
    this.notify();
  }

  public getActiveRoleIds(user: User): RoleId[] {
    if (!user || user.isActive === false) return [];
    const roles = this.getRoles();
    return roles
      .filter((r) => r.isActive && user.roles.includes(r.id))
      .map((r) => r.id);
  }

  public hasActiveRole(user: User, roleId: RoleId): boolean {
    return this.getActiveRoleIds(user).includes(roleId);
  }

  public hasPermission(user: User, permissionId: string): boolean {
    if (!user || user.isActive === false) return false;
    const activeRoles = this.getRoles().filter(
      (r) => r.isActive && user.roles.includes(r.id)
    );
    return activeRoles.some((r) => r.permissions.includes(permissionId));
  }

  public canCreateAction(user: User): boolean {
    return this.hasPermission(user, 'crear_acciones');
  }

  public canAdminCatalogs(user: User): boolean {
    return this.hasPermission(user, 'administrar_catalogos');
  }

  public canAdminUsersAndRoles(user: User): boolean {
    return this.hasPermission(user, 'administrar_usuarios');
  }

  public canAccessConfig(user: User): boolean {
    return this.canAdminCatalogs(user) || this.canAdminUsersAndRoles(user);
  }

  public canViewAudit(user: User): boolean {
    return this.hasPermission(user, 'consultar_auditoria');
  }

  public canExportData(user: User): boolean {
    return this.hasPermission(user, 'exportar_datos');
  }

  public canPrintOfficial(user: User): boolean {
    return this.hasPermission(user, 'imprimir_oficial');
  }

  // --- CATALOGS ---
  public getProcesses(): CatalogItem[] {
    try {
      const data = this.cache.getItem(STORAGE_KEYS.PROCESSES);
      return data ? JSON.parse(data) : INITIAL_PROCESSES;
    } catch {
      return INITIAL_PROCESSES;
    }
  }

  public saveProcess(item: CatalogItem): void {
    const list = this.getProcesses();
    const idx = list.findIndex((i) => i.id === item.id);
    if (idx >= 0) list[idx] = item;
    else list.push(item);
    this.cache.setItem(STORAGE_KEYS.PROCESSES, JSON.stringify(list));
    this.send('PUT', `/processes/${seg(item.id)}`, item);
    this.notify();
  }

  public getAreas(): CatalogItem[] {
    try {
      const data = this.cache.getItem(STORAGE_KEYS.AREAS);
      return data ? JSON.parse(data) : INITIAL_AREAS;
    } catch {
      return INITIAL_AREAS;
    }
  }

  public isAreaAbbreviationUnique(code: string, excludeId?: string): boolean {
    const normalized = code.trim().toUpperCase();
    if (!normalized) return false;
    return !this.getAreas().some(
      (a) => a.code.trim().toUpperCase() === normalized && a.id !== excludeId
    );
  }

  public hasActionsForArea(areaCode: string): boolean {
    const normalized = areaCode.trim().toUpperCase();
    return this.getActions().some((act) => act.area.trim().toUpperCase() === normalized);
  }

  public saveArea(item: CatalogItem): void {
    const normalizedCode = item.code.trim().toUpperCase();
    if (!this.isAreaAbbreviationUnique(normalizedCode, item.id)) {
      throw new Error(`La abreviatura "${normalizedCode}" ya está asignada a otra área. Cada área debe tener una abreviatura única.`);
    }

    const normalizedItem: CatalogItem = {
      ...item,
      code: normalizedCode,
    };

    const list = this.getAreas();
    const idx = list.findIndex((i) => i.id === normalizedItem.id);
    const oldCode = idx >= 0 ? list[idx].code.trim().toUpperCase() : null;

    if (idx >= 0) list[idx] = normalizedItem;
    else list.push(normalizedItem);
    this.cache.setItem(STORAGE_KEYS.AREAS, JSON.stringify(list));

    // Sync per-area sequence entry in FolioConfig
    const config = this.getFolioConfig();
    const sequences = { ...config.areaSequences };
    if (oldCode && oldCode !== normalizedCode && sequences[oldCode] !== undefined) {
      if (sequences[normalizedCode] === undefined) {
        sequences[normalizedCode] = sequences[oldCode];
      }
      delete sequences[oldCode];
    } else if (sequences[normalizedCode] === undefined) {
      sequences[normalizedCode] = 0;
    }
    config.areaSequences = sequences;
    this.cache.setItem(STORAGE_KEYS.FOLIO_CONFIG, JSON.stringify(config));
    // El servidor hace el mismo ajuste de secuenciales al guardar el área.
    this.send('PUT', `/areas/${seg(normalizedItem.id)}`, normalizedItem);

    this.notify();
  }

  public getAreaSequence(areaCode: string): number {
    const normalized = areaCode.trim().toUpperCase();
    const config = this.getFolioConfig();
    return config.areaSequences[normalized] ?? 0;
  }

  public setAreaSequence(areaCode: string, sequence: number): void {
    const normalized = areaCode.trim().toUpperCase();
    const config = this.getFolioConfig();
    config.areaSequences = {
      ...config.areaSequences,
      [normalized]: Math.max(0, Math.floor(sequence)),
    };
    this.cache.setItem(STORAGE_KEYS.FOLIO_CONFIG, JSON.stringify(config));
    this.send('PUT', `/folio-config/areas/${seg(normalized)}`, { sequence });
    this.notify();
  }

  public getSites(): CatalogItem[] {
    try {
      const data = this.cache.getItem(STORAGE_KEYS.SITES);
      return data ? JSON.parse(data) : INITIAL_SITES;
    } catch {
      return INITIAL_SITES;
    }
  }

  public saveSite(item: CatalogItem): void {
    const list = this.getSites();
    const idx = list.findIndex((i) => i.id === item.id);
    if (idx >= 0) list[idx] = item;
    else list.push(item);
    this.cache.setItem(STORAGE_KEYS.SITES, JSON.stringify(list));
    this.send('PUT', `/sites/${seg(item.id)}`, item);
    this.notify();
  }

  public getBenefitTypes(): CatalogItem[] {
    try {
      const data = this.cache.getItem(STORAGE_KEYS.BENEFIT_TYPES);
      return data ? JSON.parse(data) : INITIAL_BENEFIT_TYPES;
    } catch {
      return INITIAL_BENEFIT_TYPES;
    }
  }

  public saveBenefitType(item: CatalogItem): void {
    const list = this.getBenefitTypes();
    const idx = list.findIndex((i) => i.id === item.id);
    if (idx >= 0) list[idx] = item;
    else list.push(item);
    this.cache.setItem(STORAGE_KEYS.BENEFIT_TYPES, JSON.stringify(list));
    this.send('PUT', `/benefit-types/${seg(item.id)}`, item);
    this.notify();
  }

  public getFolioConfig(): FolioConfig {
    try {
      const data = this.cache.getItem(STORAGE_KEYS.FOLIO_CONFIG);
      if (!data) return INITIAL_FOLIO_CONFIG;
      const parsed: Partial<FolioConfig> = JSON.parse(data);
      const areaSequences: Record<string, number> = { ...(parsed.areaSequences || {}) };
      // Ensure every existing area has an entry
      for (const area of this.getAreas()) {
        const code = area.code.trim().toUpperCase();
        if (areaSequences[code] === undefined) {
          areaSequences[code] = 0;
        }
      }
      return {
        countryCode: parsed.countryCode || INITIAL_FOLIO_CONFIG.countryCode,
        areaCode: parsed.areaCode || INITIAL_FOLIO_CONFIG.areaCode,
        prefix: parsed.prefix || INITIAL_FOLIO_CONFIG.prefix,
        year: parsed.year || INITIAL_FOLIO_CONFIG.year,
        currentSequence: parsed.currentSequence ?? INITIAL_FOLIO_CONFIG.currentSequence,
        areaSequences,
        typeAreaSequences: { ...(parsed.typeAreaSequences || {}) },
        formatPattern: parsed.formatPattern || INITIAL_FOLIO_CONFIG.formatPattern,
      };
    } catch {
      return INITIAL_FOLIO_CONFIG;
    }
  }

  public saveFolioConfig(config: FolioConfig): void {
    this.cache.setItem(STORAGE_KEYS.FOLIO_CONFIG, JSON.stringify(config));
    this.send('PUT', '/folio-config', config);
    this.notify();
  }

  public getDocumentInfo(): typeof INITIAL_DOCUMENT_INFO {
    try {
      const data = this.cache.getItem(STORAGE_KEYS.DOC_INFO);
      return data ? JSON.parse(data) : INITIAL_DOCUMENT_INFO;
    } catch {
      return INITIAL_DOCUMENT_INFO;
    }
  }

  public saveDocumentInfo(info: typeof INITIAL_DOCUMENT_INFO): void {
    this.cache.setItem(STORAGE_KEYS.DOC_INFO, JSON.stringify(info));
    this.send('PUT', '/document-info', info);
    this.notify();
  }

  // --- AUDIT TRAIL ---
  public getAuditLogs(): AuditRecord[] {
    try {
      const data = this.cache.getItem(STORAGE_KEYS.AUDIT);
      return data ? JSON.parse(data) : INITIAL_AUDIT_LOGS;
    } catch {
      return INITIAL_AUDIT_LOGS;
    }
  }

  // --- NOTIFICATIONS ---
  public getNotifications(userId?: string): SystemNotification[] {
    try {
      const data = this.cache.getItem(STORAGE_KEYS.NOTIFICATIONS);
      const list: SystemNotification[] = data ? JSON.parse(data) : [];
      if (userId) {
        return list.filter((n) => n.userId === userId || n.userId === 'all');
      }
      return list;
    } catch {
      return [];
    }
  }

  public addNotification(notification: Omit<SystemNotification, 'id' | 'createdAt' | 'isRead'>): void {
    const list = this.getNotifications();
    const created: SystemNotification = {
      ...notification,
      id: `notif-${generateUUID()}`,
      createdAt: new Date().toISOString(),
      isRead: false,
    };
    list.unshift(created);
    this.cache.setItem(STORAGE_KEYS.NOTIFICATIONS, JSON.stringify(list));
    this.send('POST', '/notifications', created);
    this.notify();
  }

  public markNotificationRead(id: string): void {
    const list = this.getNotifications();
    const target = list.find((n) => n.id === id);
    if (target) {
      target.isRead = true;
      this.cache.setItem(STORAGE_KEYS.NOTIFICATIONS, JSON.stringify(list));
      this.send('POST', `/notifications/${seg(id)}/read`, {});
      this.notify();
    }
  }

  // --- DEPARTMENT, VISIBILITY, SHARING & SIGNATURE REQUEST ENGINE ---
  private normalizeText(val: string | undefined): string {
    return (val || '')
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
  }

  public getUserAreaInfo(user: User): { code: string; name: string } {
    const areas = this.getAreas();
    if (user.departmentCode) {
      const byCode = areas.find((a) => a.code.trim().toUpperCase() === user.departmentCode!.trim().toUpperCase());
      if (byCode) return { code: byCode.code.trim().toUpperCase(), name: byCode.name };
    }

    const normDept = this.normalizeText(user.department);
    if (normDept) {
      const exact = areas.find(
        (a) =>
          this.normalizeText(a.code) === normDept ||
          this.normalizeText(a.name) === normDept ||
          normDept.includes(this.normalizeText(a.name)) ||
          this.normalizeText(a.name).includes(normDept)
      );
      if (exact) return { code: exact.code.trim().toUpperCase(), name: exact.name };

      // Legacy aliases
      if (normDept.includes('calidad')) {
        const gc = areas.find((a) => a.code === 'GC');
        if (gc) return { code: 'GC', name: gc.name };
      }
      if (normDept.includes('sistema') || normDept.includes('ti')) {
        const si = areas.find((a) => a.code === 'SI');
        if (si) return { code: 'SI', name: si.name };
      }
    }

    return {
      code: (user.departmentCode || user.department || 'GEN').trim().toUpperCase(),
      name: user.department || 'General',
    };
  }

  public getActionDepartmentInfo(action: ImprovementAction): { code: string; name: string } {
    const areas = this.getAreas();
    const actionCode = (action.area || '').trim().toUpperCase();
    const matched = areas.find((a) => a.code.trim().toUpperCase() === actionCode);
    if (matched) {
      return { code: matched.code.trim().toUpperCase(), name: matched.name };
    }
    const normSec1 = this.normalizeText(action.section1.area);
    const byName = areas.find((a) => this.normalizeText(a.name) === normSec1);
    if (byName) {
      return { code: byName.code.trim().toUpperCase(), name: byName.name };
    }
    return {
      code: actionCode || 'GEN',
      name: action.section1.area || actionCode || 'General',
    };
  }

  public doesActionBelongToUserDepartment(action: ImprovementAction, user: User): boolean {
    const userArea = this.getUserAreaInfo(user);
    const actionArea = this.getActionDepartmentInfo(action);
    if (userArea.code && actionArea.code && userArea.code === actionArea.code) {
      return true;
    }
    const normUserDept = this.normalizeText(user.department);
    const normActionDept = this.normalizeText(actionArea.name);
    const normActionSec1 = this.normalizeText(action.section1.area);
    return Boolean(
      normUserDept &&
        (normUserDept === normActionDept || normUserDept === normActionSec1)
    );
  }

  public isUserCreator(action: ImprovementAction, user: User): boolean {
    if (action.createdByUserId && action.createdByUserId === user.id) return true;
    if (action.section1.signature?.userId === user.id) return true;
    const normProp = this.normalizeText(action.section1.proponentName);
    const normUser = this.normalizeText(user.name);
    if (!normProp || !normUser) return false;
    if (normProp === normUser || normUser.includes(normProp) || normProp.includes(normUser)) {
      return true;
    }
    const propTokens = normProp.split(/\s+/).filter(Boolean);
    const userTokens = normUser.split(/\s+/).filter(Boolean);
    return (
      propTokens.length >= 2 &&
      propTokens.every((t) => userTokens.includes(t))
    );
  }

  private matchesUserName(targetName: string | undefined, user: User): boolean {
    const normTarget = this.normalizeText(targetName);
    const normUser = this.normalizeText(user.name);
    if (!normTarget || !normUser) return false;
    if (normTarget === normUser || normUser.includes(normTarget) || normTarget.includes(normUser)) {
      return true;
    }
    const tokens = normTarget.split(/\s+/).filter(Boolean);
    const userTokens = normUser.split(/\s+/).filter(Boolean);
    return tokens.length >= 2 && tokens.every((t) => userTokens.includes(t));
  }

  public getActionRelationForUser(action: ImprovementAction, user: User): {
    canView: boolean;
    isAdminOrAuditor: boolean;
    isCreator: boolean;
    isSameDepartment: boolean;
    isSignatureRequestedPending: boolean;
    isParticipantOrSigner: boolean;
    isObserver: boolean;
    observerRecord?: ActionObserver;
    pendingSignatureStages: ElectronicSignature['stage'][];
    bucket: 'mine' | 'shared' | 'global_only' | 'none';
  } {
    const isAdminOrAuditor =
      this.hasActiveRole(user, 'admin') ||
      this.hasActiveRole(user, 'auditor') ||
      this.hasPermission(user, 'consultar_auditoria');
    const isCreator = this.isUserCreator(action, user);
    const isSameDepartment = this.doesActionBelongToUserDepartment(action, user);

    const sigRequests = action.signatureRequests || [];
    const userSigRequests = sigRequests.filter((sr) => sr.userId === user.id);
    const pendingReqs = userSigRequests.filter((sr) => sr.status === 'pendiente');

    const pendingStagesSet = new Set<ElectronicSignature['stage']>(
      pendingReqs.map((r) => r.stage)
    );

    // Implicit signature request when stage is pending and user is the designated/roled signer
    if (
      action.status === 'pendiente_autorizacion' &&
      !action.section4.signature &&
      (this.matchesUserName(action.section4.authorizerName, user) || user.roles.includes('authorizer'))
    ) {
      pendingStagesSet.add('autorizacion');
    }
    if (
      action.status === 'enviado_revision' &&
      user.roles.includes('reviewer') &&
      sigRequests.some((r) => r.stage === 'revision' && r.userId === user.id && r.status === 'pendiente')
    ) {
      pendingStagesSet.add('revision');
    }
    if (
      action.status === 'en_implementacion' &&
      !action.section5.implementationSignature &&
      user.roles.includes('developer') &&
      (sigRequests.some((r) => r.stage === 'implementacion_cierre' && r.userId === user.id && r.status === 'pendiente') ||
        action.section5.activities.some(
          (act) =>
            this.matchesUserName(act.responsible, user) ||
            (act.collaborators || []).some((c) => this.matchesUserName(c, user))
        ))
    ) {
      pendingStagesSet.add('implementacion_cierre');
    }
    if (
      (action.status === 'pendiente_evaluacion' || action.status === 'en_evaluacion') &&
      !action.section6?.verifierSignature &&
      ((action.section6?.verifierName && this.matchesUserName(action.section6.verifierName, user)) ||
        sigRequests.some((r) => r.stage === 'evaluacion_efectividad' && r.userId === user.id && r.status === 'pendiente'))
    ) {
      pendingStagesSet.add('evaluacion_efectividad');
    }

    const signedByUser =
      action.section1.signature?.userId === user.id ||
      action.section4.signature?.userId === user.id ||
      action.section5.implementationSignature?.userId === user.id ||
      action.section6?.verifierSignature?.userId === user.id ||
      (action.section4.signature && this.matchesUserName(action.section4.authorizerName, user)) ||
      (action.section6?.verifierSignature && this.matchesUserName(action.section6.verifierName, user));

    const involvedInActivities = action.section5.activities.some(
      (act) =>
        this.matchesUserName(act.responsible, user) ||
        (act.collaborators || []).some((c) => this.matchesUserName(c, user))
    );

    const isSignatureRequestedPending = pendingStagesSet.size > 0;
    const isParticipantOrSigner = Boolean(
      signedByUser ||
        userSigRequests.length > 0 ||
        isSignatureRequestedPending ||
        involvedInActivities
    );

    const observerRecord = (action.sharedWith || []).find((obs) => obs.userId === user.id);
    const isObserver = Boolean(observerRecord);

    const isMine = isCreator || isSameDepartment || isParticipantOrSigner;
    const canView = isMine || isObserver || isAdminOrAuditor;

    let bucket: 'mine' | 'shared' | 'global_only' | 'none' = 'none';
    if (isMine) bucket = 'mine';
    else if (isObserver) bucket = 'shared';
    else if (isAdminOrAuditor) bucket = 'global_only';

    return {
      canView,
      isAdminOrAuditor,
      isCreator,
      isSameDepartment,
      isSignatureRequestedPending,
      isParticipantOrSigner,
      isObserver,
      observerRecord,
      pendingSignatureStages: Array.from(pendingStagesSet),
      bucket,
    };
  }

  public getVisibleActionsForUser(actions: ImprovementAction[], user: User): ImprovementAction[] {
    return actions.filter((a) => this.getActionRelationForUser(a, user).canView);
  }

  public isReadOnlyObserver(action: ImprovementAction, user: User): boolean {
    const rel = this.getActionRelationForUser(action, user);
    if (user.roles.includes('admin')) return false;
    if (rel.isObserver && !rel.isCreator && !rel.isSameDepartment && !rel.isParticipantOrSigner) {
      return true;
    }
    return false;
  }

  public canShareAction(action: ImprovementAction, user: User): boolean {
    const rel = this.getActionRelationForUser(action, user);
    if (user.roles.includes('admin')) return true;
    return rel.isCreator || rel.isSameDepartment || rel.isParticipantOrSigner;
  }

  public shareActionWithUsers(
    actionId: string,
    targetUsers: User[],
    sharedBy: User,
    note?: string
  ): ImprovementAction | null {
    const action = this.getActionById(actionId);
    if (!action) return null;

    const existing = action.sharedWith || [];
    const addedObservers: ActionObserver[] = [];
    const now = new Date().toISOString();

    for (const target of targetUsers) {
      if (target.id === sharedBy.id && existing.some((e) => e.userId === target.id)) continue;
      if (existing.some((e) => e.userId === target.id)) continue;
      addedObservers.push({
        userId: target.id,
        userName: target.name,
        userEmail: target.email,
        userDepartment: this.getUserAreaInfo(target).name,
        role: 'observador',
        sharedByUserId: sharedBy.id,
        sharedByUserName: sharedBy.name,
        sharedAt: now,
        note: note?.trim() || undefined,
      });
    }

    if (addedObservers.length === 0) return action;

    const namesList = addedObservers.map((o) => o.userName).join(', ');
    const updated: ImprovementAction = {
      ...action,
      sharedWith: [...existing, ...addedObservers],
      historyLogs: [
        ...action.historyLogs,
        {
          date: now.slice(0, 16).replace('T', ' '),
          userName: sharedBy.name,
          action: 'Acción Compartida (Observadores)',
          details: `Compartida en modo observador con: ${namesList}${note ? `. Nota: ${note}` : ''}`,
        },
      ],
    };

    this.saveAction(updated, sharedBy, `Acción ${action.folio} compartida con ${addedObservers.length} observador(es): ${namesList}`);

    for (const obs of addedObservers) {
      this.addNotification({
        userId: obs.userId,
        title: `Acción Compartida Contigo (${action.folio})`,
        message: `${sharedBy.name} compartió la acción "${action.title}" contigo como Observador.${note ? ` Nota: ${note}` : ''}`,
        actionFolio: action.folio,
        type: 'info',
      });
    }

    return updated;
  }

  public removeActionObserver(
    actionId: string,
    observerUserId: string,
    removedBy: User
  ): ImprovementAction | null {
    const action = this.getActionById(actionId);
    if (!action) return null;

    const existing = action.sharedWith || [];
    const target = existing.find((o) => o.userId === observerUserId);
    if (!target) return action;

    const now = new Date().toISOString();
    const updated: ImprovementAction = {
      ...action,
      sharedWith: existing.filter((o) => o.userId !== observerUserId),
      historyLogs: [
        ...action.historyLogs,
        {
          date: now.slice(0, 16).replace('T', ' '),
          userName: removedBy.name,
          action: 'Acceso de Observador Revocado',
          details: `Se retiró el acceso de observador a ${target.userName}.`,
        },
      ],
    };

    this.saveAction(updated, removedBy, `Acceso de observador retirado a ${target.userName} en ${action.folio}`);
    return updated;
  }

  public requestSignatureFromUsers(
    actionId: string,
    stage: ElectronicSignature['stage'],
    targetUsers: User[],
    requestedBy: User,
    note?: string
  ): ImprovementAction | null {
    const action = this.getActionById(actionId);
    if (!action) return null;

    const existing = action.signatureRequests || [];
    const addedReqs: SignatureRequest[] = [];
    const now = new Date().toISOString();

    for (const target of targetUsers) {
      const alreadyPending = existing.some(
        (r) => r.userId === target.id && r.stage === stage && r.status === 'pendiente'
      );
      if (alreadyPending) continue;

      addedReqs.push({
        id: `sigreq-${generateUUID().slice(0, 8)}`,
        stage,
        userId: target.id,
        userName: target.name,
        userJobTitle: target.jobTitle,
        userDepartment: this.getUserAreaInfo(target).name,
        requestedByUserId: requestedBy.id,
        requestedByUserName: requestedBy.name,
        requestedAt: now,
        status: 'pendiente',
        note: note?.trim() || undefined,
      });
    }

    if (addedReqs.length === 0) return action;

    const stageLabels: Record<ElectronicSignature['stage'], string> = {
      propuesta: 'Propuesta (Sección 1.0)',
      revision: 'Revisión Técnica',
      autorizacion: 'Autorización (Sección 4.0)',
      implementacion_cierre: 'Cierre de Implementación (Sección 5.0)',
      evaluacion_efectividad: 'Evaluación de Efectividad (Sección 6.0)',
    };

    const namesList = addedReqs.map((r) => r.userName).join(', ');
    const updated: ImprovementAction = {
      ...action,
      signatureRequests: [...existing, ...addedReqs],
      section4:
        stage === 'autorizacion' && addedReqs[0]
          ? {
              ...action.section4,
              authorizerName: addedReqs[0].userName,
              authorizerJobTitle: addedReqs[0].userJobTitle,
            }
          : action.section4,
      historyLogs: [
        ...action.historyLogs,
        {
          date: now.slice(0, 16).replace('T', ' '),
          userName: requestedBy.name,
          action: `Solicitud de Firma (${stageLabels[stage]})`,
          details: `Firma solicitada a: ${namesList}${note ? `. Nota: ${note}` : ''}`,
        },
      ],
    };

    this.saveAction(updated, requestedBy, `Solicitud de firma (${stageLabels[stage]}) enviada a ${namesList} en ${action.folio}`);

    for (const req of addedReqs) {
      this.addNotification({
        userId: req.userId,
        title: `Firma Solicitada · ${action.folio}`,
        message: `${requestedBy.name} solicitó su firma en etapa "${stageLabels[stage]}" para "${action.title}".`,
        actionFolio: action.folio,
        type: 'warning',
      });
    }

    return updated;
  }

  // --- WORKFLOW HELPERS ---
  public canEditSection1To4(action: ImprovementAction, user: User): { allowed: boolean; reason?: string } {
    if (this.isReadOnlyObserver(action, user)) {
      return { allowed: false, reason: 'Su acceso en esta acción es de solo lectura (Observador).' };
    }

    if (action.status === 'cerrada' || action.status === 'cancelada') {
      return { allowed: false, reason: 'El registro está cerrado o cancelado. Requiere solicitud formal de reapertura.' };
    }

    if (action.section4.decision === 'SI' || action.section4.signature) {
      return { 
        allowed: false, 
        reason: 'Las secciones 1.0 a 4.0 están bloqueadas por firma de autorización. Modificaciones requieren una Solicitud Formal de Cambio.' 
      };
    }

    if (action.status === 'borrador' || action.status === 'en_correccion') {
      const hasEditPerm = this.hasPermission(user, 'editar_borradores');
      const isCreatorOrDept =
        (hasEditPerm && (this.isUserCreator(action, user) || this.doesActionBelongToUserDepartment(action, user))) ||
        (this.hasActiveRole(user, 'admin') && hasEditPerm);
      if (!isCreatorOrDept) {
        return { allowed: false, reason: 'Su rol actual no tiene permiso para editar este borrador o devolución.' };
      }
      return { allowed: true };
    }

    return { allowed: false, reason: 'La acción está en flujo de revisión o autorización.' };
  }

  public canSignStage(action: ImprovementAction, stage: ElectronicSignature['stage'], user: User): { allowed: boolean; reason?: string } {
    if (user.isActive === false) {
      return { allowed: false, reason: 'Usuario inactivo en el sistema.' };
    }
    const rel = this.getActionRelationForUser(action, user);
    const hasExplicitSigReq = (action.signatureRequests || []).some(
      (sr) => sr.userId === user.id && sr.stage === stage && sr.status === 'pendiente'
    );

    if (this.isReadOnlyObserver(action, user) && !hasExplicitSigReq) {
      return { allowed: false, reason: 'Su rol en esta acción es únicamente Observador (solo lectura).' };
    }

    // Stage-specific permission & segregation of duties checks
    switch (stage) {
      case 'propuesta': {
        if (!this.hasPermission(user, 'crear_acciones') && !this.hasPermission(user, 'firmar_electronica') && !hasExplicitSigReq) {
          return { allowed: false, reason: 'Su rol no tiene permiso para firmar la propuesta.' };
        }
        if (action.section1.signature) {
          return { allowed: false, reason: 'La etapa de propuesta ya se encuentra firmada.' };
        }
        return { allowed: true };
      }
      case 'revision': {
        if (!this.hasPermission(user, 'revisar_calidad') && !hasExplicitSigReq) {
          return { allowed: false, reason: 'Su rol no tiene permiso de Revisión de Calidad para emitir esta firma.' };
        }
        if (action.status !== 'enviado_revision') {
          return { allowed: false, reason: 'La acción no está en estado Enviado a Revisión.' };
        }
        return { allowed: true };
      }
      case 'autorizacion': {
        if (!this.hasPermission(user, 'autorizar_directivo') && !hasExplicitSigReq) {
          return { allowed: false, reason: 'Su rol no tiene permiso de Autorización Directiva para firmar la decisión.' };
        }
        // Segregation of duties: Proponent cannot authorize own action unless admin exception
        if (rel.isCreator && !this.hasActiveRole(user, 'admin')) {
          return { allowed: false, reason: 'Principio de segregación de funciones: El proponente no puede autorizar su propia acción de mejora.' };
        }
        if (action.section4.signature) {
          return { allowed: false, reason: 'La etapa de autorización ya ha sido firmada.' };
        }
        return { allowed: true };
      }
      case 'implementacion_cierre': {
        if (!this.hasPermission(user, 'gestionar_actividades') && !hasExplicitSigReq) {
          return { allowed: false, reason: 'Su rol no tiene permiso para gestionar y cerrar implementación.' };
        }
        if (action.status !== 'en_implementacion') {
          return { allowed: false, reason: 'La acción debe estar en estado En Implementación.' };
        }
        // Verify all mandatory activities are 100%
        const pending = action.section5.activities.filter(a => a.progressPercentage < 100 && a.status !== 'cancelada');
        if (pending.length > 0) {
          return { allowed: false, reason: `Existen ${pending.length} actividad(es) con avance menor al 100%. Deben completarse antes de firmar.` };
        }
        return { allowed: true };
      }
      case 'evaluacion_efectividad': {
        if (!this.hasPermission(user, 'verificar_efectividad') && !hasExplicitSigReq) {
          return { allowed: false, reason: 'Su rol no tiene permiso para verificar efectividad.' };
        }
        if (action.status !== 'pendiente_evaluacion' && action.status !== 'en_evaluacion') {
          return { allowed: false, reason: 'La acción debe estar lista para evaluación de efectividad.' };
        }
        return { allowed: true };
      }
      default:
        return { allowed: false, reason: 'Etapa no válida.' };
    }
  }
}

export const db = new StorageEngine();
