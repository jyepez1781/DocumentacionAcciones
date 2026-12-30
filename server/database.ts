import fs from 'node:fs';
import mysql, { Pool, PoolConnection, ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import { getDbConfig } from './config';
import { StoreError } from './errors';

export type Row = Record<string, any>;

export function createPool(): Pool {
  return mysql.createPool({ ...getDbConfig(), connectionLimit: 10 });
}

/**
 * El conector convierte los objetos y las listas en fragmentos de SQL. Un valor que llega del
 * navegador debe ser simple; si no, podría cambiar el sentido de la consulta.
 */
function checkSimple(value: unknown): void {
  if (value !== null && typeof value === 'object' && !(value instanceof Date)) {
    throw new StoreError(400, 'Algún dato no es válido.');
  }
}

export async function selectRows(conn: PoolConnection, sql: string, params: unknown[] = []): Promise<Row[]> {
  params.forEach(checkSimple);
  const [rows] = await conn.query<RowDataPacket[]>(sql, params);
  return rows;
}

export async function run(conn: PoolConnection, sql: string, params: unknown[] = []): Promise<ResultSetHeader> {
  const [result] = await conn.query<ResultSetHeader>(sql, params);
  return result;
}

export async function insertRows(conn: PoolConnection, table: string, rows: Row[]): Promise<void> {
  if (rows.length === 0) return;
  const columns = Object.keys(rows[0]);
  for (const row of rows) Object.values(row).forEach(checkSimple);
  await run(conn, 'INSERT INTO ?? (??) VALUES ?', [table, columns, rows.map((r) => columns.map((c) => r[c]))]);
}

export async function updateRow(conn: PoolConnection, table: string, row: Row, id: string): Promise<void> {
  [...Object.values(row), id].forEach(checkSimple);
  await run(conn, 'UPDATE ?? SET ? WHERE id = ?', [table, row, id]);
}

/** Inserta o actualiza por `id`, sin tocar otra fila si choca una clave única distinta. */
export async function saveRow(conn: PoolConnection, table: string, row: Row): Promise<void> {
  const existing = await selectRows(conn, 'SELECT id FROM ?? WHERE id = ? FOR UPDATE', [table, row.id]);
  if (existing.length > 0) {
    await updateRow(conn, table, row, row.id);
  } else {
    await insertRows(conn, table, [row]);
  }
}

const MAX_ATTEMPTS = 4;

/** `work` puede ejecutarse más de una vez: si MySQL cancela por interbloqueo, se repite completo. */
export async function transaction<T>(
  pool: Pool, work: (conn: PoolConnection) => Promise<T>, attempt = 1
): Promise<T> {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const result = await work(conn);
    await conn.commit();
    return result;
  } catch (err: any) {
    await conn.rollback().catch(() => {});
    if (err?.code !== 'ER_LOCK_DEADLOCK' || attempt >= MAX_ATTEMPTS) throw err;
  } finally {
    conn.release();
  }
  return transaction(pool, work, attempt + 1);
}

/**
 * La primera versión usaba códigos provisionales para preventivas y correctivas. Se cambian por los de
 * sus formatos, en el tipo y en sus acciones. Si un administrador ya puso otro código, no se toca.
 */
async function useOfficialFormats(conn: mysql.Connection): Promise<void> {
  const formats = [
    { type: 'preventiva', provisional: 'FR-GC-27', code: 'FR-GC-25', revision: 'REV. 02' },
    { type: 'correctiva', provisional: 'FR-GC-28', code: 'FR-GC-07', revision: 'REV. 04' },
  ];
  await conn.beginTransaction();
  try {
    for (const { type, provisional, code, revision } of formats) {
      const [updated] = await conn.query<ResultSetHeader>(
        `UPDATE action_types SET document_code = ?, document_revision = ?, has_custom_template = TRUE
         WHERE id = ? AND document_code = ? AND has_custom_template = FALSE`, [code, revision, type, provisional]);
      if (updated.affectedRows === 0) continue;
      await conn.query(
        'UPDATE actions SET document_code = ?, document_revision = ? WHERE action_type_id = ? AND document_code = ?',
        [code, revision, type, provisional]);
    }
    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  }
}

/** Crea la base (si el usuario tiene permiso) y las tablas que falten. */
export async function migrate(): Promise<void> {
  const { database, ...server } = getDbConfig();
  const conn = await mysql.createConnection(server);
  try {
    try {
      await conn.query('CREATE DATABASE IF NOT EXISTS ?? CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci', [database]);
    } catch (err: any) {
      // Sin permiso para crear bases: se continúa si un administrador ya la creó.
      if (!['ER_DBACCESS_DENIED_ERROR', 'ER_ACCESS_DENIED_ERROR'].includes(err?.code)) throw err;
    }
    await conn.query('USE ??', [database]);
    const schema = fs
      .readFileSync(new URL('./schema.sql', import.meta.url), 'utf8')
      .replace(/^\s*--.*$/gm, '');
    for (const statement of schema.split(';')) {
      if (statement.trim()) await conn.query(statement);
    }
    // La primera versión guardaba los PIN legibles; se descartan y cada persona crea uno nuevo.
    const [oldPin] = await conn.query<RowDataPacket[]>("SHOW COLUMNS FROM users LIKE 'pin'");
    if (oldPin.length > 0) await conn.query('ALTER TABLE users DROP COLUMN pin');
    const [closed] = await conn.query<RowDataPacket[]>("SHOW COLUMNS FROM action_evaluations LIKE 'non_conformity_closed'");
    if (closed.length === 0) await conn.query('ALTER TABLE action_evaluations ADD COLUMN non_conformity_closed BOOLEAN NULL');
    await useOfficialFormats(conn);
  } finally {
    await conn.end();
  }
}
