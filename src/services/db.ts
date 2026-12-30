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
  ActionTypeConfig,
  UserProcess
} from '../types';
import {
  INITIAL_USERS,
  INITIAL_ROLES,
  INITIAL_AREAS,
  INITIAL_SITES,
  INITIAL_BENEFIT_TYPES,
  INITIAL_ACTION_TYPES,
  INITIAL_FOLIO_CONFIG,
  INITIAL_DOCUMENT_INFO,
  INITIAL_AUDIT_LOGS,
} from './seedData';
import { changeFolioYear } from './folioYears';
import { generateUUID } from './crypto';
import { ApiError, api } from './api';
import { AccessPolicy } from './accessPolicy';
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

interface SavedAction {
  version: number;
  action: ImprovementAction;
  audit: AuditRecord | null;
}

export interface SignatureRequestBody {
  stage: ElectronicSignature['stage'];
  pin: string;
  comment?: string;
  /** Solo para la autorización. */
  decision?: 'SI' | 'NO';
  justification?: string;
  /** Solo para los seguimientos de la correctiva. */
  followUp?: { description: string; evidence?: string; complies: boolean };
}

const REFRESH_INTERVAL_MS = 30_000;
const seg = encodeURIComponent;

/**
 * Los datos viven en MySQL. Las lecturas salen de la copia en memoria; cada cambio se
 * aplica primero en ella y se envía al servidor en orden. Si el servidor rechaza un
 * cambio, se avisa al usuario y se recargan los datos reales.
 */
class StorageEngine extends AccessPolicy {
  private listeners: Set<() => void> = new Set();
  private errorListeners: Set<(message: string) => void> = new Set();
  private cache = new MemoryCache();
  private versions: Record<string, number> = {};
  private currentUserId = '';
  private sessionEndListener: () => void = () => {};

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

  /** Se llama cuando el servidor indica que la sesión ya no es válida. */
  public onSessionEnd(callback: () => void): void {
    this.sessionEndListener = callback;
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
    if (this.currentUserId && this.currentUserId !== state.currentUserId) {
      // Se inició sesión con otra cuenta en otra pestaña: no se mezclan los datos de ambas.
      window.location.reload();
      return false;
    }
    this.currentUserId = state.currentUserId;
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
      if (err instanceof ApiError && err.status === 401) this.sessionEndListener();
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

  public saveAction(action: ImprovementAction, actionSummary: string): void {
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
      this.acceptSaved(await api<SavedAction>('PUT', `/actions/${seg(payload.id)}`, {
        action: payload,
        baseVersion: this.versions[payload.id] ?? null,
        summary: actionSummary,
      }));
    });
    this.notify();
  }

  /** Reemplaza la copia local por la que guardó el servidor, que completa autores, fechas y versiones. */
  private acceptSaved(result: SavedAction): void {
    const { action, version, audit } = result;
    this.versions[action.id] = version;
    if (audit) this.prependAudit(audit);
    // Si quedan cambios por enviar, la copia local ya es más reciente.
    if (this.pendingWrites > 1) return;
    this.cache.setItem(
      STORAGE_KEYS.ACTIONS,
      JSON.stringify(this.getActions().map((a) => (a.id === action.id ? action : a)))
    );
    this.notify();
  }

  /** Firma una etapa. El servidor comprueba el PIN y los permisos, y genera la firma. */
  public async signAction(actionId: string, signature: SignatureRequestBody): Promise<void> {
    await this.queue;
    this.pendingWrites++;
    this.writeCount++;
    try {
      this.acceptSaved(await api<SavedAction>('POST', `/actions/${seg(actionId)}/signatures`, {
        ...signature,
        baseVersion: this.versions[actionId] ?? null,
      }));
    } finally {
      this.pendingWrites--;
    }
  }

  public deleteDraftAction(id: string): boolean {
    const actions = this.getActions();
    const action = actions.find((a) => a.id === id);
    if (!action) return false;
    if (action.status !== 'borrador') {
      throw new Error('Solo se pueden eliminar acciones en estado Borrador.');
    }
    
    const filtered = actions.filter((a) => a.id !== id);
    this.cache.setItem(STORAGE_KEYS.ACTIONS, JSON.stringify(filtered));
    this.enqueue(async () => {
      const result = await api<{ audit: AuditRecord }>('DELETE', `/actions/${seg(id)}`);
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
    const oldCode = idx >= 0 ? list[idx].code.trim().toUpperCase() : null;
    if (idx >= 0) list[idx] = normalizedItem;
    else list.push(normalizedItem);

    this.cache.setItem(STORAGE_KEYS.ACTION_TYPES, JSON.stringify(list));
    // El servidor hace el mismo ajuste del prefijo al guardar el tipo.
    const config = this.getFolioConfig();
    if (oldCode && oldCode !== normalizedCode && config.prefix === oldCode) {
      this.cache.setItem(STORAGE_KEYS.FOLIO_CONFIG, JSON.stringify({ ...config, prefix: normalizedCode }));
    }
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

  /** Genera una contraseña temporal para el usuario y la devuelve; no se puede volver a consultar. */
  public async resetUserPassword(userId: string): Promise<string> {
    await this.queue;
    const { temporaryPassword } = await api<{ temporaryPassword: string }>('POST', `/users/${seg(userId)}/password-reset`, {});
    return temporaryPassword;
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

  public getCurrentUser(): User {
    return this.getUsers().find((u) => u.id === this.currentUserId)!;
  }

  // --- CATALOGS ---
  /** Los procesos que creó el usuario de la sesión. */
  public getProcesses(): UserProcess[] {
    const data = this.cache.getItem(STORAGE_KEYS.PROCESSES);
    return data ? JSON.parse(data) : [];
  }

  /** Agrega un proceso a la lista del usuario y devuelve su nombre. Si ya lo tenía, usa el existente. */
  public createProcess(name: string): string {
    const trimmed = name.trim();
    const list = this.getProcesses();
    const existing = list.find((p) => p.name.localeCompare(trimmed, 'es', { sensitivity: 'base' }) === 0);
    if (existing) return existing.name;
    const created: UserProcess = { id: `process-${generateUUID()}`, userId: this.currentUserId, name: trimmed };
    this.cache.setItem(STORAGE_KEYS.PROCESSES, JSON.stringify([...list, created]));
    this.send('POST', '/processes', created);
    this.notify();
    return trimmed;
  }

  /** Lo quita de la lista del usuario; las acciones que lo usan no cambian. */
  public deleteProcess(id: string): void {
    this.cache.setItem(STORAGE_KEYS.PROCESSES, JSON.stringify(this.getProcesses().filter((p) => p.id !== id)));
    this.send('DELETE', `/processes/${seg(id)}`);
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
    this.send('PUT', `/folio-config/areas/${seg(normalized)}`, { sequence, year: config.year });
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
        history: parsed.history ?? [],
      };
    } catch {
      return INITIAL_FOLIO_CONFIG;
    }
  }

  public saveFolioConfig(config: FolioConfig): void {
    // Al cambiar de año, el servidor también archiva el anterior y reinicia los secuenciales.
    const saved = this.getFolioConfig();
    const next = config.year === saved.year ? config : {
      ...changeFolioYear(saved, config.year), countryCode: config.countryCode, prefix: config.prefix,
    };
    this.cache.setItem(STORAGE_KEYS.FOLIO_CONFIG, JSON.stringify(next));
    this.send('PUT', '/folio-config', { ...next, history: undefined, previousYear: saved.year });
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
  /** Solicitudes de revisión para cada revisor activo que aún no tenga una pendiente. */
  public buildReviewRequests(action: ImprovementAction, requestedBy: User): SignatureRequest[] {
    const existing = action.signatureRequests || [];
    return this.getUsers()
      .filter((u) => this.canBeAskedToSign(u, 'revision'))
      .filter((u) => !existing.some((r) => r.userId === u.id && r.stage === 'revision' && r.status === 'pendiente'))
      .map((u) => ({
        id: `sigreq-rev-${u.id}-${Date.now()}`,
        stage: 'revision',
        userId: u.id,
        userName: u.name,
        userJobTitle: u.jobTitle,
        userDepartment: this.getUserAreaInfo(u).name,
        requestedByUserId: requestedBy.id,
        requestedByUserName: requestedBy.name,
        requestedAt: new Date().toISOString(),
        status: 'pendiente',
        note: 'Revisión técnica solicitada automáticamente al enviar propuesta.',
      }));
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

    this.saveAction(updated, `Acción ${action.folio} compartida con ${addedObservers.length} observador(es): ${namesList}`);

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

    this.saveAction(updated, `Acceso de observador retirado a ${target.userName} en ${action.folio}`);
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
      auditado: 'Auditado / Responsable del Área',
      revision: 'Revisión Técnica',
      autorizacion: 'Autorización (Sección 4.0)',
      implementacion_cierre: 'Cierre de Implementación (Sección 5.0)',
      seguimiento_1: 'Primera Evaluación y Seguimiento',
      seguimiento_2: 'Segunda Evaluación y Seguimiento',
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

    this.saveAction(updated, `Solicitud de firma (${stageLabels[stage]}) enviada a ${namesList} en ${action.folio}`);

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

}

export const db = new StorageEngine();
