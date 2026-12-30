import { createHash, randomBytes, randomInt, scrypt, timingSafeEqual } from 'node:crypto';
import type { Pool, PoolConnection } from 'mysql2/promise';
import type { SessionInfo } from '../src/types/state';
import { StoreError } from './errors';
import { Row, insertRows, run, selectRows, transaction } from './database';

export const SESSION_HOURS = 12;
const MIN_PASSWORD_LENGTH = 10;
const MAX_PASSWORD_LENGTH = 200;

// --- Hash de contraseñas y PIN ---
const SCRYPT = { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

function deriveKey(secret: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(secret.normalize('NFKC'), salt, 32, SCRYPT, (err, key) => (err ? reject(err) : resolve(key)));
  });
}

async function hashSecret(secret: string): Promise<string> {
  const salt = randomBytes(16);
  return `scrypt$${salt.toString('base64')}$${(await deriveKey(secret, salt)).toString('base64')}`;
}

async function matchesSecret(secret: string, stored: string): Promise<boolean> {
  const [, salt, key] = stored.split('$');
  return timingSafeEqual(await deriveKey(secret, Buffer.from(salt, 'base64')), Buffer.from(key, 'base64'));
}

// Se compara contra este hash cuando el correo no existe, para que la respuesta tarde lo mismo.
const unusableHash = hashSecret(randomBytes(32).toString('hex'));

// --- Límite de intentos ---
/** Cuenta cada intento antes de verificarlo, para que tampoco sirva enviar muchos a la vez. */
class AttemptLimiter {
  private entries = new Map<string, { count: number; resetAt: number }>();

  constructor(private max: number, private windowMs: number) {}

  take(key: string): void {
    const now = Date.now();
    if (this.entries.size > 10_000) {
      for (const [k, e] of this.entries) if (e.resetAt <= now) this.entries.delete(k);
    }
    let entry = this.entries.get(key);
    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + this.windowMs };
      this.entries.set(key, entry);
    }
    if (entry.count >= this.max) {
      const minutes = Math.ceil((entry.resetAt - now) / 60_000);
      throw new StoreError(429, `Demasiados intentos fallidos. Espere ${minutes} minuto(s) e intente de nuevo.`);
    }
    entry.count++;
  }

  clear(key: string): void {
    this.entries.delete(key);
  }
}

const passwordAttempts = new AttemptLimiter(8, 15 * 60_000);
const pinAttempts = new AttemptLimiter(5, 15 * 60_000);

// --- Validación ---
const asText = (value: unknown): string => (typeof value === 'string' ? value : '');
const emailKey = (email: string) => email.trim().toLowerCase();

function checkNewPassword(password: string): void {
  if (password.length < MIN_PASSWORD_LENGTH || password.length > MAX_PASSWORD_LENGTH) {
    throw new StoreError(400, `La contraseña debe tener al menos ${MIN_PASSWORD_LENGTH} caracteres.`);
  }
}

function checkNewPin(pin: string): void {
  if (!/^\d{4,8}$/.test(pin)) throw new StoreError(400, 'El PIN debe tener entre 4 y 8 dígitos.');
  if (/^(\d)\1+$/.test(pin) || '0123456789'.includes(pin) || '9876543210'.includes(pin)) {
    throw new StoreError(400, 'Ese PIN es muy fácil de adivinar. Evite dígitos repetidos o consecutivos.');
  }
}

// --- Sesiones ---
export interface Session extends SessionInfo {
  tokenHash: string;
}

const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

const toSession = (r: Row, tokenHash: string): Session => ({
  tokenHash,
  userId: r.user_id,
  userName: r.name,
  setupRequired: Boolean(r.must_change_password) || !r.pin_hash,
  needsPin: !r.pin_hash,
});

export const publicSession = ({ tokenHash: _, ...info }: Session): SessionInfo => info;

/** Comprueba correo y contraseña, y abre una sesión. `token` va en la cookie. */
export async function login(pool: Pool, body: any): Promise<{ token: string; session: Session }> {
  const email = emailKey(asText(body?.email));
  const password = asText(body?.password);
  if (!email || !password || password.length > MAX_PASSWORD_LENGTH) {
    throw new StoreError(400, 'Ingrese su correo y su contraseña.');
  }
  passwordAttempts.take(email);

  const candidates = (await transaction(pool, (conn) => selectRows(conn,
    `SELECT u.id AS user_id, u.name, u.email, c.password_hash, c.pin_hash, c.must_change_password
     FROM users u JOIN user_credentials c ON c.user_id = u.id
     WHERE u.email = ? AND u.is_active`, [email])))
    .filter((r) => emailKey(r.email) === email); // la base ignora tildes al comparar
  const user = candidates.length === 1 ? candidates[0] : null;
  const isValid = await matchesSecret(password, user?.password_hash ?? (await unusableHash));
  if (!user || !isValid) throw new StoreError(401, 'Correo o contraseña incorrectos.');
  passwordAttempts.clear(email);

  const token = randomBytes(32).toString('base64url');
  const tokenHash = hashToken(token);
  const now = new Date();
  await transaction(pool, (conn) => run(conn, 'DELETE FROM sessions WHERE expires_at <= ?', [now]));
  await transaction(pool, (conn) => insertRows(conn, 'sessions', [{
    token_hash: tokenHash,
    user_id: user.user_id,
    created_at: now,
    expires_at: new Date(now.getTime() + SESSION_HOURS * 3_600_000),
  }]));
  return { token, session: toSession(user, tokenHash) };
}

/** Sesión vigente de un usuario activo, o null. */
export function findSession(pool: Pool, token: string | undefined): Promise<Session | null> {
  if (!token) return Promise.resolve(null);
  const tokenHash = hashToken(token);
  return transaction(pool, async (conn) => {
    const [row] = await selectRows(conn,
      `SELECT s.user_id, u.name, c.pin_hash, c.must_change_password
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       JOIN user_credentials c ON c.user_id = s.user_id
       WHERE s.token_hash = ? AND s.expires_at > ? AND u.is_active`, [tokenHash, new Date()]);
    return row ? toSession(row, tokenHash) : null;
  });
}

export const logout = (pool: Pool, session: Session) =>
  transaction(pool, (conn) => run(conn, 'DELETE FROM sessions WHERE token_hash = ?', [session.tokenHash]));

// --- Contraseña y PIN ---
const credentialsOf = async (pool: Pool, userId: string): Promise<Row> => {
  const [row] = await transaction(pool, (conn) =>
    selectRows(conn, 'SELECT * FROM user_credentials WHERE user_id = ?', [userId]));
  if (!row) throw new StoreError(401, 'Su sesión terminó. Inicie sesión de nuevo.');
  return row;
};

/** Cambia la contraseña, el PIN o ambos. Siempre exige la contraseña actual. */
export async function changeCredentials(pool: Pool, session: Session, body: any): Promise<void> {
  const currentPassword = asText(body?.currentPassword);
  const newPassword = asText(body?.newPassword);
  const newPin = asText(body?.newPin);
  const stored = await credentialsOf(pool, session.userId);

  if (stored.must_change_password && !newPassword) throw new StoreError(400, 'Debe crear una contraseña nueva.');
  if (!stored.pin_hash && !newPin) throw new StoreError(400, 'Debe crear su PIN de firma.');
  if (!newPassword && !newPin) throw new StoreError(400, 'Ingrese una contraseña o un PIN nuevo.');
  if (newPassword) checkNewPassword(newPassword);
  if (newPin) checkNewPin(newPin);
  if (newPassword && newPassword === currentPassword) {
    throw new StoreError(400, 'La contraseña nueva debe ser distinta de la actual.');
  }

  const key = `user:${session.userId}`;
  passwordAttempts.take(key);
  if (currentPassword.length > MAX_PASSWORD_LENGTH || !(await matchesSecret(currentPassword, stored.password_hash))) {
    throw new StoreError(403, 'La contraseña actual no es correcta.');
  }
  passwordAttempts.clear(key);

  const changes: Row = { updated_at: new Date() };
  if (newPassword) Object.assign(changes, { password_hash: await hashSecret(newPassword), must_change_password: false });
  if (newPin) changes.pin_hash = await hashSecret(newPin);
  await transaction(pool, async (conn) => {
    // La condición evita pisar un restablecimiento hecho por un administrador mientras tanto.
    const result = await run(conn, 'UPDATE user_credentials SET ? WHERE user_id = ? AND password_hash = ?',
      [changes, session.userId, stored.password_hash]);
    if (result.affectedRows === 0) throw new StoreError(409, 'Sus credenciales cambiaron. Inicie sesión de nuevo.');
    if (newPassword) {
      await run(conn, 'DELETE FROM sessions WHERE user_id = ? AND token_hash <> ?', [session.userId, session.tokenHash]);
    }
  });
  if (newPin) pinAttempts.clear(session.userId);
}

export async function verifyPin(pool: Pool, userId: string, pin: unknown): Promise<void> {
  const { pin_hash: stored } = await credentialsOf(pool, userId);
  pinAttempts.take(userId);
  if (!stored || !(await matchesSecret(asText(pin).slice(0, 8), stored))) {
    throw new StoreError(403, 'El PIN de firma no es correcto.');
  }
  pinAttempts.clear(userId);
}

export interface TemporaryPassword {
  password: string;
  /** Guarda el hash y cierra las sesiones abiertas del usuario. */
  save: (conn: PoolConnection, userId: string) => Promise<void>;
}

/** Contraseña de un solo uso: al entrar con ella, la aplicación pide crear otra. */
export async function createTemporaryPassword(): Promise<TemporaryPassword> {
  const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789'; // sin caracteres que se confundan
  const group = () => Array.from({ length: 4 }, () => alphabet[randomInt(alphabet.length)]).join('');
  const password = [group(), group(), group()].join('-');
  const password_hash = await hashSecret(password);
  return {
    password,
    save: async (conn, userId) => {
      await run(conn,
        `INSERT INTO user_credentials (user_id, password_hash, must_change_password, updated_at)
         VALUES (?, ?, TRUE, ?)
         ON DUPLICATE KEY UPDATE password_hash = VALUES(password_hash), must_change_password = TRUE,
           updated_at = VALUES(updated_at)`, [userId, password_hash, new Date()]);
      await run(conn, 'DELETE FROM sessions WHERE user_id = ?', [userId]);
    },
  };
}
