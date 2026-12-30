import { randomUUID } from 'node:crypto';
import type { PoolConnection } from 'mysql2/promise';
import type { AuditRecord } from '../src/types';
import { Row, insertRows, selectRows } from './database';
import { StoreError } from './errors';

/** Quién hace el cambio y desde dónde. */
export interface Actor {
  userId: string;
  ip: string;
}

export const auditRow = (a: AuditRecord): Row => ({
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

type AuditEntry = Pick<AuditRecord, 'action' | 'entity' | 'entityId' | 'details'>;

/** Registra el cambio en la misma transacción que lo guarda. */
export async function addAudit(conn: PoolConnection, { userId, ip }: Actor, entry: AuditEntry): Promise<AuditRecord> {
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

/** Registra un cambio que la aplicación hace sola, sin una persona que lo pida. */
export const addSystemAudit = (conn: PoolConnection, entry: AuditEntry): Promise<void> =>
  insertRows(conn, 'audit_logs', [auditRow({
    id: `aud-${randomUUID()}`,
    timestamp: new Date().toISOString(),
    userId: 'sistema',
    userName: 'Sistema',
    userRole: 'sistema',
    ...entry,
    ipAddress: '-',
  })]);
