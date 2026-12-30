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

/** Error esperado, con mensaje apto para mostrar al usuario. */
export class StoreError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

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
  pin: u.pin,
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

/** Devuelve null si la base todavía no tiene los datos iniciales. */
export function loadState(pool: Pool): Promise<SystemState | null> {
  // Una sola transacción: todas las tablas se leen de la misma instantánea.
  return transaction(pool, async (conn) => {
    const folioConfig = await loadFolioConfig(conn);
    const [doc] = await selectRows(conn, 'SELECT * FROM document_info WHERE id = 1');
    const userRows = await selectRows(conn, 'SELECT * FROM users ORDER BY seq');
    if (!folioConfig || !doc || userRows.length === 0) return null;

    const userRoles = groupValues(
      await selectRows(conn, 'SELECT * FROM user_roles ORDER BY user_id, position'), 'user_id', 'role_id');
    const permissions = groupValues(
      await selectRows(conn, 'SELECT * FROM role_permissions ORDER BY role_id, position'), 'role_id', 'permission_id');
    const { actions, versions } = await loadActions(conn);

    return {
      actions,
      versions,
      users: userRows.map((r) => ({
        id: r.id,
        name: r.name,
        email: r.email,
        roles: userRoles.get(r.id) ?? [],
        jobTitle: r.job_title,
        department: r.department,
        departmentCode: r.department_code ?? undefined,
        country: r.country,
        avatarUrl: r.avatar_url ?? undefined,
        pin: r.pin,
        isActive: Boolean(r.is_active),
      })),
      roles: (await selectRows(conn, 'SELECT * FROM roles ORDER BY sort_order, id')).map((r) => ({
        id: r.id,
        name: r.name,
        description: r.description,
        permissions: permissions.get(r.id) ?? [],
        isActive: Boolean(r.is_active),
        order: r.sort_order,
      })),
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

/** `baseVersion` es la versión que el usuario tenía al editar; null si la acción es nueva. */
export function saveAction(
  pool: Pool,
  action: ImprovementAction,
  baseVersion: number | null,
  userId: string,
  summary: string,
  ip: string
): Promise<{ version: number; audit: AuditRecord }> {
  return transaction(pool, async (conn) => {
    const [current] = await selectRows(
      conn, 'SELECT row_version FROM actions WHERE id = ? FOR UPDATE', [action.id]);
    if ((current?.row_version ?? null) !== baseVersion) {
      throw new StoreError(409, current
        ? `Otra persona modificó la acción ${action.folio} mientras usted la editaba.`
        : `La acción ${action.folio} ya no existe.`);
    }
    if (current) await updateAction(conn, action);
    else await insertAction(conn, action);
    const audit = await addAudit(conn, userId, ip, {
      action: current ? 'ACTUALIZAR_ACCION' : 'CREAR_ACCION',
      entity: 'ImprovementAction',
      entityId: action.folio,
      details: summary,
    });
    return { version: (baseVersion ?? 0) + 1, audit };
  });
}

export function deleteDraftAction(pool: Pool, id: string, userId: string, ip: string): Promise<{ audit: AuditRecord }> {
  return transaction(pool, async (conn) => {
    const [current] = await selectRows(conn, 'SELECT folio, status FROM actions WHERE id = ? FOR UPDATE', [id]);
    if (!current) throw new StoreError(404, 'La acción ya no existe.');
    if (current.status !== 'borrador') {
      throw new StoreError(409, 'Solo se pueden eliminar acciones en estado Borrador.');
    }
    await run(conn, 'DELETE FROM actions WHERE id = ?', [id]);
    const audit = await addAudit(conn, userId, ip, {
      action: 'ELIMINAR_BORRADOR',
      entity: 'ImprovementAction',
      entityId: current.folio,
      details: `Borrador ${current.folio} eliminado por el proponente.`,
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

export const saveUser = (pool: Pool, user: User) => transaction(pool, (conn) => writeUser(conn, user));

export const deleteUser = (pool: Pool, id: string) =>
  transaction(pool, (conn) => run(conn, 'DELETE FROM users WHERE id = ?', [id]));

export const saveRole = (pool: Pool, role: SystemRole) => transaction(pool, (conn) => writeRole(conn, role));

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
export const addNotification = (pool: Pool, notification: SystemNotification) =>
  transaction(pool, (conn) => insertRows(conn, 'notifications', [notificationRow(notification)]));

export const markNotificationRead = (pool: Pool, id: string) =>
  transaction(pool, (conn) => run(conn, 'UPDATE notifications SET is_read = TRUE WHERE id = ?', [id]));

// --- Carga inicial / importación ---
const DATA_TABLES = [
  'notifications', 'audit_logs', 'actions', 'document_info', 'folio_type_area_sequences',
  'folio_area_sequences', 'folio_config', 'action_types', 'benefit_types', 'sites', 'areas',
  'processes', 'users', 'roles',
];

/** Carga un conjunto completo de datos. Con `replace` borra antes todo lo existente. */
export const loadDataset = (pool: Pool, data: Dataset, replace: boolean) =>
  transaction(pool, async (conn) => {
    if (replace) {
      for (const table of DATA_TABLES) await run(conn, 'DELETE FROM ??', [table]);
    } else {
      for (const table of DATA_TABLES) {
        const rows = await selectRows(conn, 'SELECT 1 FROM ?? LIMIT 1', [table]);
        if (rows.length > 0) throw new StoreError(409, 'La base de datos ya contiene información; no se cargó nada.');
      }
    }
    for (const role of data.roles) await writeRole(conn, role);
    for (const user of data.users) await writeUser(conn, user);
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
