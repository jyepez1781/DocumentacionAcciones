import { randomUUID } from 'node:crypto';
import type { Pool, PoolConnection } from 'mysql2/promise';
import type {
  ActionTypeConfig,
  AuditRecord,
  CatalogItem,
  FolioConfig,
  ImprovementAction,
  SystemNotification,
  SystemRole,
  User,
} from '../src/types';
import type { DocumentInfo, Dataset, SystemState } from '../src/types/state';
import { Row, insertRows, run, saveRow, selectRows, transaction } from './database';
import { insertAction, loadActions, updateAction } from './actionStore';
import { SnapshotPolicy } from '../src/services/accessPolicy';
import { RuleContext, SignatureInput, applySignature, applyUpdate, checkShape, prepareNew } from './actionRules';
import { createTemporaryPassword } from './auth';
import { StoreError } from './errors';

export type CatalogTable = 'processes' | 'areas' | 'sites' | 'benefit_types';

const AUDIT_VIEW_LIMIT = 200;
const code = (value: string) => String(value ?? '').trim().toUpperCase();

// --- Conversión de filas ---
const userRow = (u: User): Row => ({
  id: u.id,
  name: u.name,
  email: u.email,
  job_title: u.jobTitle,
  department: u.department,
  department_code: u.departmentCode ?? null,
  country: u.country,
  avatar_url: u.avatarUrl ?? null,
  is_active: u.isActive,
});

const roleRow = (r: SystemRole): Row => ({
  id: r.id,
  name: r.name,
  description: r.description,
  is_active: r.isActive,
  sort_order: r.order,
});

const catalogRow = (c: CatalogItem): Row => ({
  id: c.id,
  code: c.code,
  name: c.name,
  description: c.description ?? null,
  is_active: c.isActive,
  sort_order: c.order ?? null,
});

const actionTypeRow = (t: ActionTypeConfig): Row => ({
  id: t.id,
  code: code(t.code),
  name: t.name,
  short_name: t.shortName,
  description: t.description,
  document_code: t.documentCode,
  document_revision: t.documentRevision,
  badge_color: t.badgeColor,
  is_active: t.isActive,
  has_custom_template: t.hasCustomTemplate,
  sort_order: t.order,
});

const auditRow = (a: AuditRecord): Row => ({
  id: a.id,
  timestamp: new Date(a.timestamp),
  user_id: a.userId,
  user_name: a.userName,
  user_role: a.userRole,
  action: a.action,
  entity: a.entity,
  entity_id: a.entityId,
  details: a.details,
  ip_address: a.ipAddress,
  hash: a.hash ?? null,
});

const notificationRow = (n: SystemNotification): Row => ({
  id: n.id,
  user_id: n.userId,
  title: n.title,
  message: n.message,
  action_folio: n.actionFolio ?? null,
  type: n.type,
  created_at: new Date(n.createdAt),
  is_read: n.isRead,
  link_section: n.linkSection ?? null,
});

const documentInfoRow = (d: DocumentInfo): Row => ({
  id: 1,
  document_code: d.documentCode,
  document_revision: d.documentRevision,
  institution_name: d.institutionName,
  title: d.title,
});

// --- Lectura ---
async function loadCatalog(conn: PoolConnection, table: CatalogTable): Promise<CatalogItem[]> {
  return (await selectRows(conn, 'SELECT * FROM ?? ORDER BY seq', [table])).map((r) => ({
    id: r.id,
    code: r.code,
    name: r.name,
    description: r.description ?? undefined,
    isActive: Boolean(r.is_active),
    order: r.sort_order ?? undefined,
  }));
}

async function loadFolioConfig(conn: PoolConnection): Promise<FolioConfig | null> {
  const [r] = await selectRows(conn, 'SELECT * FROM folio_config WHERE id = 1');
  if (!r) return null;
  const areas = await selectRows(conn, 'SELECT * FROM folio_area_sequences ORDER BY area_code');
  const types = await selectRows(conn, 'SELECT * FROM folio_type_area_sequences ORDER BY sequence_key');
  return {
    countryCode: r.country_code,
    areaCode: r.area_code,
    prefix: r.prefix,
    year: r.year,
    currentSequence: r.current_sequence,
    areaSequences: Object.fromEntries(areas.map((s) => [s.area_code, s.sequence])),
    typeAreaSequences: Object.fromEntries(types.map((s) => [s.sequence_key, s.sequence])),
    formatPattern: r.format_pattern,
  };
}

const groupValues = (rows: Row[], key: string, value: string) => {
  const map = new Map<string, any[]>();
  for (const r of rows) map.set(r[key], [...(map.get(r[key]) ?? []), r[value]]);
  return map;
};

async function loadUsers(conn: PoolConnection): Promise<User[]> {
  const rows = await selectRows(conn, 'SELECT * FROM users ORDER BY seq');
  const roles = groupValues(
    await selectRows(conn, 'SELECT * FROM user_roles ORDER BY user_id, position'), 'user_id', 'role_id');
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    email: r.email,
    roles: roles.get(r.id) ?? [],
    jobTitle: r.job_title,
    department: r.department,
    departmentCode: r.department_code ?? undefined,
    country: r.country,
    avatarUrl: r.avatar_url ?? undefined,
    isActive: Boolean(r.is_active),
  }));
}

async function loadRoles(conn: PoolConnection): Promise<SystemRole[]> {
  const permissions = groupValues(
    await selectRows(conn, 'SELECT * FROM role_permissions ORDER BY role_id, position'), 'role_id', 'permission_id');
  return (await selectRows(conn, 'SELECT * FROM roles ORDER BY sort_order, id')).map((r) => ({
    id: r.id,
    name: r.name,
    description: r.description,
    permissions: permissions.get(r.id) ?? [],
    isActive: Boolean(r.is_active),
    order: r.sort_order,
  }));
}

/** Usuario, roles y áreas vigentes, para aplicar las reglas de acceso. */
async function loadContext(conn: PoolConnection, userId: string): Promise<RuleContext> {
  const users = await loadUsers(conn);
  const user = users.find((u) => u.id === userId && u.isActive);
  if (!user) throw new StoreError(401, 'Su sesión terminó. Inicie sesión de nuevo.');
  return { users, user, policy: new SnapshotPolicy(await loadRoles(conn), await loadCatalog(conn, 'areas')) };
}

/** Rechaza la solicitud si el usuario no tiene alguno de los permisos indicados. */
export const requirePermission = (pool: Pool, userId: string, ...permissionIds: string[]) =>
  transaction(pool, async (conn) => {
    const { policy, user } = await loadContext(conn, userId);
    if (!permissionIds.some((id) => policy.hasPermission(user, id))) {
      throw new StoreError(403, 'Su rol no tiene permiso para realizar esta operación.');
    }
  });

/** Deja solo lo que el usuario puede consultar. */
export async function loadStateFor(pool: Pool, userId: string): Promise<SystemState | null> {
  const state = await loadState(pool);
  if (!state) return null;
  const user = state.users.find((u) => u.id === userId);
  if (!user) throw new StoreError(401, 'Su sesión terminó. Inicie sesión de nuevo.');
  const policy = new SnapshotPolicy(state.roles, state.areas);
  const actions = policy.getVisibleActionsForUser(state.actions, user);
  return {
    ...state,
    actions,
    versions: Object.fromEntries(actions.map((a) => [a.id, state.versions[a.id]])),
    auditLogs: policy.canViewAudit(user) ? state.auditLogs : [],
    notifications: state.notifications.filter((n) => n.userId === user.id || n.userId === 'all'),
    currentUserId: user.id,
  };
}

/** Devuelve null si la base todavía no tiene los datos iniciales. */
export function loadState(pool: Pool): Promise<Omit<SystemState, 'currentUserId'> | null> {
  // Una sola transacción: todas las tablas se leen de la misma instantánea.
  return transaction(pool, async (conn) => {
    const folioConfig = await loadFolioConfig(conn);
    const [doc] = await selectRows(conn, 'SELECT * FROM document_info WHERE id = 1');
    const users = await loadUsers(conn);
    if (!folioConfig || !doc || users.length === 0) return null;
    const { actions, versions } = await loadActions(conn);

    return {
      actions,
      versions,
      users,
      roles: await loadRoles(conn),
      processes: await loadCatalog(conn, 'processes'),
      areas: await loadCatalog(conn, 'areas'),
      sites: await loadCatalog(conn, 'sites'),
      benefitTypes: await loadCatalog(conn, 'benefit_types'),
      actionTypes: (await selectRows(conn, 'SELECT * FROM action_types ORDER BY seq')).map((r) => ({
        id: r.id,
        code: r.code,
        name: r.name,
        shortName: r.short_name,
        description: r.description,
        documentCode: r.document_code,
        documentRevision: r.document_revision,
        badgeColor: r.badge_color,
        isActive: Boolean(r.is_active),
        hasCustomTemplate: Boolean(r.has_custom_template),
        order: r.sort_order,
      })),
      folioConfig,
      documentInfo: {
        documentCode: doc.document_code,
        documentRevision: doc.document_revision,
        institutionName: doc.institution_name,
        title: doc.title,
      },
      auditLogs: (await selectRows(conn, 'SELECT * FROM audit_logs ORDER BY seq DESC LIMIT ?', [AUDIT_VIEW_LIMIT]))
        .map((r) => ({
          id: r.id,
          timestamp: r.timestamp.toISOString(),
          userId: r.user_id,
          userName: r.user_name,
          userRole: r.user_role,
          action: r.action,
          entity: r.entity,
          entityId: r.entity_id,
          details: r.details,
          ipAddress: r.ip_address,
          hash: r.hash ?? undefined,
        })),
      notifications: (await selectRows(conn, 'SELECT * FROM notifications ORDER BY seq DESC')).map((r) => ({
        id: r.id,
        userId: r.user_id,
        title: r.title,
        message: r.message,
        actionFolio: r.action_folio ?? undefined,
        type: r.type,
        createdAt: r.created_at.toISOString(),
        isRead: Boolean(r.is_read),
        linkSection: r.link_section ?? undefined,
      })),
    };
  });
}

// --- Acciones ---
async function addAudit(
  conn: PoolConnection,
  userId: string,
  ip: string,
  entry: Pick<AuditRecord, 'action' | 'entity' | 'entityId' | 'details'>
): Promise<AuditRecord> {
  const [user] = await selectRows(conn, 'SELECT id, name FROM users WHERE id = ?', [userId]);
  if (!user) throw new StoreError(400, 'El usuario que realiza el cambio no existe.');
  const [role] = await selectRows(
    conn, 'SELECT role_id FROM user_roles WHERE user_id = ? ORDER BY position LIMIT 1', [userId]);
  const record: AuditRecord = {
    id: `aud-${randomUUID()}`,
    timestamp: new Date().toISOString(),
    userId,
    userName: user.name,
    userRole: role?.role_id ?? 'usuario',
    ...entry,
    ipAddress: ip,
  };
  await insertRows(conn, 'audit_logs', [auditRow(record)]);
  return record;
}

export interface SavedAction {
  version: number;
  /** La acción tal como quedó guardada: el servidor completa autores, fechas y versiones. */
  action: ImprovementAction;
  /** null si no había nada que cambiar. */
  audit: AuditRecord | null;
}

async function lockAction(conn: PoolConnection, id: string): Promise<{ action: ImprovementAction; version: number } | null> {
  const locked = await selectRows(conn, 'SELECT id FROM actions WHERE id = ? FOR UPDATE', [id]);
  if (locked.length === 0) return null;
  const { actions, versions } = await loadActions(conn, id);
  return { action: actions[0], version: versions[id] };
}

function checkVersion(current: { action: ImprovementAction; version: number } | null, baseVersion: unknown): void {
  if ((current?.version ?? null) === (baseVersion ?? null)) return;
  throw new StoreError(409, current
    ? `Otra persona modificó la acción ${current.action.folio} mientras usted la editaba.`
    : 'La acción ya no existe.');
}

const reload = async (conn: PoolConnection, id: string) => (await loadActions(conn, id)).actions[0];

/** El folio de una acción nueva debe venir de `reserveFolio`, o derivar del de su acción de origen. */
async function checkNewFolio(conn: PoolConnection, action: ImprovementAction, parent?: ImprovementAction): Promise<void> {
  const invalid = new StoreError(400, 'El folio de la acción no es válido.');
  if (parent) {
    const suffix = action.folio.startsWith(`${parent.folio}-C`) ? action.folio.slice(parent.folio.length + 2) : '';
    if (!/^[1-9]\d*$/.test(suffix)) throw invalid;
    return;
  }
  const [type] = await selectRows(conn, 'SELECT code FROM action_types WHERE id = ?', [action.actionType]);
  const [config] = await selectRows(conn, 'SELECT year FROM folio_config WHERE id = 1');
  if (!type || !config) throw invalid;
  const [reserved] = await selectRows(conn,
    'SELECT sequence FROM folio_type_area_sequences WHERE sequence_key = ?', [`${type.code}::${action.area}`]);
  const prefix = `${action.country}-${action.area}-${type.code}-${config.year}-`;
  const tail = action.folio.startsWith(prefix) ? action.folio.slice(prefix.length) : '';
  if (!/^\d{3,}$/.test(tail) || Number(tail) < 1 || Number(tail) > (reserved?.sequence ?? 0)) throw invalid;
}

/** `baseVersion` es la versión que el usuario tenía al editar; null si la acción es nueva. */
export function saveAction(
  pool: Pool,
  incoming: ImprovementAction,
  baseVersion: number | null,
  userId: string,
  summary: string,
  ip: string
): Promise<SavedAction> {
  return transaction(pool, async (conn) => {
    checkShape(incoming);
    const current = await lockAction(conn, incoming.id);
    const context = await loadContext(conn, userId);
    if (current && !context.policy.getActionRelationForUser(current.action, context.user).canView) {
      throw new StoreError(403, 'No tiene acceso a esta acción.');
    }
    checkVersion(current, baseVersion);

    if (current) {
      const next = applyUpdate(context, current.action, incoming);
      if (!next) return { version: current.version, action: current.action, audit: null };
      await updateAction(conn, next);
    } else {
      let parent: ImprovementAction | undefined;
      if (incoming.parentActionFolio) {
        const [row] = await selectRows(conn, 'SELECT id FROM actions WHERE folio = ?', [incoming.parentActionFolio]);
        if (!row) throw new StoreError(400, 'La acción de origen no existe.');
        parent = await reload(conn, row.id);
      }
      await checkNewFolio(conn, incoming, parent);
      await insertAction(conn, prepareNew(context, incoming, parent));
    }
    const audit = await addAudit(conn, userId, ip, {
      action: current ? 'ACTUALIZAR_ACCION' : 'CREAR_ACCION',
      entity: 'ImprovementAction',
      entityId: incoming.folio,
      details: summary,
    });
    return { version: (current?.version ?? 0) + 1, action: await reload(conn, incoming.id), audit };
  });
}

/** Firma una etapa. Quien llama debe haber verificado el PIN. */
export function signAction(
  pool: Pool, id: string, baseVersion: number | null, userId: string, input: SignatureInput, ip: string
): Promise<SavedAction> {
  return transaction(pool, async (conn) => {
    const current = await lockAction(conn, id);
    if (!current) throw new StoreError(404, 'La acción ya no existe.');
    const context = await loadContext(conn, userId);
    const next = applySignature(context, current.action, input, ip);
    checkVersion(current, baseVersion);
    await updateAction(conn, next);
    const audit = await addAudit(conn, userId, ip, {
      action: 'FIRMAR_ACCION',
      entity: 'ImprovementAction',
      entityId: next.folio,
      details: `Firma electrónica registrada en etapa ${input.stage} para ${next.folio}`,
    });
    return { version: current.version + 1, action: await reload(conn, id), audit };
  });
}

export function deleteDraftAction(pool: Pool, id: string, userId: string, ip: string): Promise<{ audit: AuditRecord }> {
  return transaction(pool, async (conn) => {
    const current = await lockAction(conn, id);
    if (!current) throw new StoreError(404, 'La acción ya no existe.');
    const { policy, user } = await loadContext(conn, userId);
    if (!policy.canDeleteDraft(current.action, user)) {
      throw new StoreError(403, 'No tiene permiso para eliminar esta acción.');
    }
    if (current.action.status !== 'borrador') {
      throw new StoreError(409, 'Solo se pueden eliminar acciones en estado Borrador.');
    }
    await run(conn, 'DELETE FROM actions WHERE id = ?', [id]);
    const { folio } = current.action;
    const audit = await addAudit(conn, userId, ip, {
      action: 'ELIMINAR_BORRADOR',
      entity: 'ImprovementAction',
      entityId: folio,
      details: `Borrador ${folio} eliminado por ${user.name}.`,
    });
    return { audit };
  });
}

// --- Folios ---
async function lockFolioConfig(conn: PoolConnection): Promise<Row> {
  const [config] = await selectRows(conn, 'SELECT * FROM folio_config WHERE id = 1 FOR UPDATE');
  if (!config) throw new StoreError(503, 'La base de datos no tiene los datos iniciales.');
  return config;
}

const setAreaSeq = (conn: PoolConnection, area: string, sequence: number) =>
  run(conn, 'REPLACE INTO folio_area_sequences (area_code, sequence) VALUES (?, ?)', [area, sequence]);

/** Reserva el siguiente folio. El bloqueo de folio_config impide que dos usuarios obtengan el mismo. */
export function reserveFolio(
  pool: Pool,
  country: string,
  area: string,
  actionTypeId: string
): Promise<{ folio: string; folioConfig: FolioConfig }> {
  return transaction(pool, async (conn) => {
    const config = await lockFolioConfig(conn);
    const [type] = await selectRows(conn, 'SELECT code FROM action_types WHERE id = ?', [actionTypeId]);
    if (!type) throw new StoreError(400, 'El tipo de acción no existe.');

    const countryCode = code(country || config.country_code);
    const areaCode = code(area || config.area_code);
    const prefix = code(type.code);
    const key = `${prefix}::${areaCode}`;

    const [typeSeq] = await selectRows(
      conn, 'SELECT sequence FROM folio_type_area_sequences WHERE sequence_key = ?', [key]);
    const [areaSeq] = await selectRows(
      conn, 'SELECT sequence FROM folio_area_sequences WHERE area_code = ?', [areaCode]);
    let sequence: number = typeSeq?.sequence ?? (prefix === 'AM' ? areaSeq?.sequence ?? 0 : 0);

    const folioPrefix = `${countryCode}-${areaCode}-${prefix}-${config.year}-`;
    for (const { folio } of await selectRows(
      conn, 'SELECT folio FROM actions WHERE LEFT(folio, ?) = ?', [folioPrefix.length, folioPrefix])) {
      const used = parseInt(folio.slice(folioPrefix.length), 10);
      if (used > sequence) sequence = used;
    }
    sequence += 1;

    await run(conn, 'REPLACE INTO folio_type_area_sequences (sequence_key, sequence) VALUES (?, ?)', [key, sequence]);
    if (prefix === 'AM') await setAreaSeq(conn, areaCode, sequence);
    await run(conn, 'UPDATE folio_config SET current_sequence = ?, area_code = ? WHERE id = 1', [sequence, areaCode]);

    return {
      folio: `${folioPrefix}${String(sequence).padStart(3, '0')}`,
      folioConfig: (await loadFolioConfig(conn))!,
    };
  });
}

async function writeFolioConfig(conn: PoolConnection, c: FolioConfig): Promise<void> {
  await saveRow(conn, 'folio_config', {
    id: 1,
    country_code: c.countryCode,
    area_code: c.areaCode,
    prefix: c.prefix,
    year: c.year,
    current_sequence: c.currentSequence,
    format_pattern: c.formatPattern,
  });
  await run(conn, 'DELETE FROM folio_area_sequences');
  await run(conn, 'DELETE FROM folio_type_area_sequences');
  await insertRows(conn, 'folio_area_sequences',
    Object.entries(c.areaSequences).map(([area_code, sequence]) => ({ area_code, sequence })));
  await insertRows(conn, 'folio_type_area_sequences',
    Object.entries(c.typeAreaSequences ?? {}).map(([sequence_key, sequence]) => ({ sequence_key, sequence })));
}

export const saveFolioConfig = (pool: Pool, config: FolioConfig) =>
  transaction(pool, async (conn) => {
    await lockFolioConfig(conn);
    await writeFolioConfig(conn, config);
  });

export const setAreaSequence = (pool: Pool, areaCode: string, sequence: number) =>
  transaction(pool, async (conn) => {
    await lockFolioConfig(conn);
    await setAreaSeq(conn, code(areaCode), Math.max(0, Math.floor(sequence)));
  });

// --- Usuarios, roles y catálogos ---
async function writeUser(conn: PoolConnection, user: User): Promise<void> {
  await saveRow(conn, 'users', userRow(user));
  await run(conn, 'DELETE FROM user_roles WHERE user_id = ?', [user.id]);
  await insertRows(conn, 'user_roles',
    [...new Set(user.roles)].map((role_id, position) => ({ user_id: user.id, role_id, position })));
}

async function writeRole(conn: PoolConnection, role: SystemRole): Promise<void> {
  await saveRow(conn, 'roles', roleRow(role));
  await run(conn, 'DELETE FROM role_permissions WHERE role_id = ?', [role.id]);
  await insertRows(conn, 'role_permissions',
    [...new Set(role.permissions)].map((permission_id, position) => ({ role_id: role.id, permission_id, position })));
}

/** Impide dejar el sistema sin nadie que pueda administrar usuarios. */
async function checkAdminRemains(conn: PoolConnection): Promise<void> {
  const rows = await selectRows(conn,
    `SELECT u.id FROM users u
     JOIN user_roles ur ON ur.user_id = u.id
     JOIN roles r ON r.id = ur.role_id AND r.is_active
     JOIN role_permissions p ON p.role_id = r.id AND p.permission_id = 'administrar_usuarios'
     WHERE u.is_active LIMIT 1`);
  if (rows.length === 0) {
    throw new StoreError(409, 'Debe quedar al menos un usuario activo con permiso para administrar usuarios.');
  }
}

const lockRoles = (conn: PoolConnection) => selectRows(conn, 'SELECT id FROM roles ORDER BY id FOR UPDATE');

export const saveUser = (pool: Pool, user: User, actorId: string, ip: string) =>
  transaction(pool, async (conn) => {
    const email = String(user.email ?? '').trim().toLowerCase();
    if (!email || !String(user.name ?? '').trim() || !Array.isArray(user.roles) || user.roles.length === 0) {
      throw new StoreError(400, 'El nombre, el correo y al menos un rol son obligatorios.');
    }
    await lockRoles(conn);
    const others = await selectRows(conn, 'SELECT email FROM users WHERE email = ? AND id <> ?', [email, user.id]);
    if (others.length > 0) throw new StoreError(409, 'Ese correo ya pertenece a otro usuario.');
    await writeUser(conn, { ...user, email });
    if (!user.isActive) await run(conn, 'DELETE FROM sessions WHERE user_id = ?', [user.id]);
    await checkAdminRemains(conn);
    await addAudit(conn, actorId, ip, {
      action: 'GUARDAR_USUARIO', entity: 'User', entityId: user.id,
      details: `Usuario ${user.name} (${user.isActive ? 'activo' : 'inactivo'}). Roles: ${user.roles.join(', ')}.`,
    });
  });

export const deleteUser = (pool: Pool, id: string, actorId: string, ip: string) =>
  transaction(pool, async (conn) => {
    await lockRoles(conn);
    await addAudit(conn, actorId, ip, {
      action: 'ELIMINAR_USUARIO', entity: 'User', entityId: id, details: `Usuario ${id} eliminado.`,
    });
    await run(conn, 'DELETE FROM users WHERE id = ?', [id]);
    await checkAdminRemains(conn);
  });

export const saveRole = (pool: Pool, role: SystemRole, actorId: string, ip: string) =>
  transaction(pool, async (conn) => {
    if (!Array.isArray(role.permissions)) throw new StoreError(400, 'El rol está incompleto.');
    await lockRoles(conn);
    await writeRole(conn, role);
    await checkAdminRemains(conn);
    await addAudit(conn, actorId, ip, {
      action: 'GUARDAR_ROL', entity: 'SystemRole', entityId: role.id,
      details: `Rol ${role.name} (${role.isActive ? 'activo' : 'inactivo'}). Permisos: ${role.permissions.join(', ') || 'ninguno'}.`,
    });
  });

/** Genera una contraseña temporal para el usuario y cierra sus sesiones. */
export async function resetPassword(pool: Pool, id: string, actorId: string, ip: string): Promise<{ temporaryPassword: string }> {
  const temporary = await createTemporaryPassword();
  await transaction(pool, async (conn) => {
    const [user] = await selectRows(conn, 'SELECT name FROM users WHERE id = ?', [id]);
    if (!user) throw new StoreError(404, 'El usuario ya no existe.');
    await temporary.save(conn, id);
    await addAudit(conn, actorId, ip, {
      action: 'RESTABLECER_CONTRASENA', entity: 'User', entityId: id,
      details: `Contraseña temporal generada para ${user.name}.`,
    });
  });
  return { temporaryPassword: temporary.password };
}

/** Desde la terminal del servidor. Sin correos, solo a los usuarios activos que aún no tienen contraseña. */
export async function issuePasswords(pool: Pool, emails: string[] | null): Promise<Array<{ email: string; password: string }>> {
  const users = await transaction(pool, (conn) => selectRows(conn,
    `SELECT u.id, u.email, c.user_id IS NOT NULL AS has_password
     FROM users u LEFT JOIN user_credentials c ON c.user_id = u.id WHERE u.is_active ORDER BY u.seq`));
  const matching = (email: string) => users.filter((u) => u.email.trim().toLowerCase() === email.trim().toLowerCase());
  const targets = emails ? emails.map((email) => {
    const found = matching(email);
    if (found.length !== 1) {
      throw new StoreError(404, found.length === 0
        ? `No hay un usuario activo con el correo ${email}.`
        : `Hay varios usuarios activos con el correo ${email}; deje uno solo.`);
    }
    return found[0];
  }) : users.filter((u) => !u.has_password);

  const issued = [];
  for (const user of targets) {
    const temporary = await createTemporaryPassword();
    await transaction(pool, (conn) => temporary.save(conn, user.id));
    issued.push({ email: user.email, password: temporary.password });
  }
  return issued;
}

export const saveCatalogItem = (pool: Pool, table: Exclude<CatalogTable, 'areas'>, item: CatalogItem) =>
  transaction(pool, (conn) => saveRow(conn, table, catalogRow(item)));

export const saveActionType = (pool: Pool, type: ActionTypeConfig) =>
  transaction(pool, (conn) => saveRow(conn, 'action_types', actionTypeRow(type)));

export const saveDocumentInfo = (pool: Pool, info: DocumentInfo) =>
  transaction(pool, (conn) => saveRow(conn, 'document_info', documentInfoRow(info)));

/** Guarda el área y mantiene su secuencial de folios si cambia la abreviatura. */
export const saveArea = (pool: Pool, item: CatalogItem) =>
  transaction(pool, async (conn) => {
    await lockFolioConfig(conn);
    const area = { ...item, code: code(item.code) };
    const [previous] = await selectRows(conn, 'SELECT code FROM areas WHERE id = ?', [area.id]);
    await saveRow(conn, 'areas', catalogRow(area));

    let sequence = 0;
    if (previous && previous.code !== area.code) {
      const [old] = await selectRows(
        conn, 'SELECT sequence FROM folio_area_sequences WHERE area_code = ?', [previous.code]);
      sequence = old?.sequence ?? 0;
      await run(conn, 'DELETE FROM folio_area_sequences WHERE area_code = ?', [previous.code]);
    }
    const existing = await selectRows(
      conn, 'SELECT 1 FROM folio_area_sequences WHERE area_code = ?', [area.code]);
    if (existing.length === 0) await setAreaSeq(conn, area.code, sequence);
  });

// --- Notificaciones ---
/** Solo se puede avisar sobre una acción a la que el remitente tiene acceso. */
export const addNotification = (pool: Pool, notification: SystemNotification, senderId: string) =>
  transaction(pool, async (conn) => {
    const { policy, user, users } = await loadContext(conn, senderId);
    const [row] = await selectRows(conn, 'SELECT id FROM actions WHERE folio = ?', [notification.actionFolio ?? '']);
    const action = row && await reload(conn, row.id);
    if (!action || !policy.getActionRelationForUser(action, user).canView) {
      throw new StoreError(403, 'No puede enviar avisos sobre esa acción.');
    }
    if (notification.userId !== 'all' && !users.some((u) => u.id === notification.userId)) {
      throw new StoreError(400, 'El destinatario del aviso no existe.');
    }
    await insertRows(conn, 'notifications', [notificationRow({
      ...notification, createdAt: new Date().toISOString(), isRead: false,
    })]);
  });

export const markNotificationRead = (pool: Pool, id: string, userId: string) =>
  transaction(pool, (conn) => run(conn,
    "UPDATE notifications SET is_read = TRUE WHERE id = ? AND user_id IN (?, 'all')", [id, userId]));

// --- Carga inicial / importación ---
const DATA_TABLES = [
  'notifications', 'audit_logs', 'actions', 'document_info', 'folio_type_area_sequences',
  'folio_area_sequences', 'folio_config', 'action_types', 'benefit_types', 'sites', 'areas',
  'processes', 'users', 'roles',
];

/** Carga un conjunto completo de datos. Con `replace` borra antes todo lo existente. */
export const loadDataset = (pool: Pool, data: Dataset, replace: boolean) =>
  transaction(pool, async (conn) => {
    let credentials: Row[] = [];
    if (replace) {
      // Borrar usuarios borra sus contraseñas; se reponen al final para los que sigan existiendo.
      credentials = await selectRows(conn, 'SELECT * FROM user_credentials');
      for (const table of DATA_TABLES) await run(conn, 'DELETE FROM ??', [table]);
    } else {
      for (const table of DATA_TABLES) {
        const rows = await selectRows(conn, 'SELECT 1 FROM ?? LIMIT 1', [table]);
        if (rows.length > 0) throw new StoreError(409, 'La base de datos ya contiene información; no se cargó nada.');
      }
    }
    for (const role of data.roles) await writeRole(conn, role);
    for (const user of data.users) await writeUser(conn, user);
    await insertRows(conn, 'user_credentials',
      credentials.filter((c) => data.users.some((u) => u.id === c.user_id)));
    await insertRows(conn, 'processes', data.processes.map(catalogRow));
    await insertRows(conn, 'areas', data.areas.map((a) => catalogRow({ ...a, code: code(a.code) })));
    await insertRows(conn, 'sites', data.sites.map(catalogRow));
    await insertRows(conn, 'benefit_types', data.benefitTypes.map(catalogRow));
    await insertRows(conn, 'action_types', data.actionTypes.map(actionTypeRow));
    await writeFolioConfig(conn, data.folioConfig);
    await insertRows(conn, 'document_info', [documentInfoRow(data.documentInfo)]);
    // Las listas vienen de la más reciente a la más antigua; se insertan al revés para conservar ese orden.
    for (const action of [...data.actions].reverse()) await insertAction(conn, action);
    await insertRows(conn, 'audit_logs', [...data.auditLogs].reverse().map(auditRow));
    await insertRows(conn, 'notifications', [...data.notifications].reverse().map(notificationRow));
  });
