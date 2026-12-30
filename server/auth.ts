import { createHash, randomBytes, randomInt, scrypt, timingSafeEqual } from 'node:crypto';
import type { Pool, PoolConnection } from 'mysql2/promise';
import type { SessionInfo } from '../src/types/state';
import { addAudit } from './audit';
import { StoreError } from './errors';
import { Row, insertRows, run, selectRows, transaction } from './database';

export const SESSION_HOURS = 12;
const TEMPORARY_PASSWORD_DAYS = 7;
const MIN_PASSWORD_LENGTH = 10;
const MAX_PASSWORD_LENGTH = 200;

const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

// --- Hash de contraseñas y PIN ---
// Costo recomendado por OWASP para scrypt con 32 MB. Los hash anteriores usaban p = 1: siguen
// sirviendo y se reemplazan cuando su dueño los usa.
const SCRYPT = { N: 2 ** 15, r: 8, maxmem: 64 * 1024 * 1024 };
const PARALLELISM = 3;
const PREFIX = `scrypt-p${PARALLELISM}`;

function deriveKey(secret: string, salt: Buffer, p: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(secret.normalize('NFKC'), salt, 32, { ...SCRYPT, p }, (err, key) => (err ? reject(err) : resolve(key)));
  });
}

async function hashSecret(secret: string): Promise<string> {
  const salt = randomBytes(16);
  return `${PREFIX}$${salt.toString('base64')}$${(await deriveKey(secret, salt, PARALLELISM)).toString('base64')}`;
}

async function matchesSecret(secret: string, stored: string): Promise<boolean> {
  const [prefix, salt, key] = stored.split('$');
  const derived = await deriveKey(secret, Buffer.from(salt, 'base64'), prefix === PREFIX ? PARALLELISM : 1);
  return timingSafeEqual(derived, Buffer.from(key, 'base64'));
}

/** Cambia un hash antiguo por uno con el costo actual. */
async function upgradeHash(
  pool: Pool, userId: string, column: 'password_hash' | 'pin_hash', secret: string, stored: string
): Promise<void> {
  if (stored.startsWith(`${PREFIX}$`)) return;
  const hash = await hashSecret(secret);
  await transaction(pool, (conn) =>
    run(conn, 'UPDATE user_credentials SET ?? = ? WHERE user_id = ? AND ?? = ?', [column, hash, userId, column, stored]));
}

// Se compara contra este hash cuando el correo no existe, para que la respuesta tarde lo mismo.
const unusableHash = hashSecret(randomBytes(32).toString('hex'));

// --- Límite de intentos ---
/**
 * Cuenta cada intento antes de verificarlo, para que tampoco sirva enviar muchos a la vez. Se guarda
 * en la base: reiniciar el servidor no levanta el bloqueo.
 */
class AttemptLimiter {
  constructor(private scope: string, private max: number) {}

  private key(id: string): string {
    return hashToken(`${this.scope}:${id}`);
  }

  /** `onBlocked` se llama una vez, con el primer intento que supera el límite. */
  async take(pool: Pool, id: string, onBlocked?: () => Promise<unknown>): Promise<void> {
    const now = new Date();
    const key = this.key(id);
    const entry = await transaction(pool, async (conn) => {
      // `attempts` se calcula primero, con el `reset_at` anterior.
      await run(conn,
        `INSERT INTO auth_attempts (key_hash, attempts, reset_at) VALUES (?, 1, ?)
         ON DUPLICATE KEY UPDATE attempts = IF(reset_at <= ?, 1, LEAST(attempts + 1, 1000000)),
           reset_at = IF(reset_at <= ?, VALUES(reset_at), reset_at)`,
        [key, new Date(now.getTime() + 15 * 60_000), now, now]);
      return (await selectRows(conn, 'SELECT attempts, reset_at FROM auth_attempts WHERE key_hash = ?', [key]))[0];
    });
    if (entry.attempts <= this.max) return;
    if (entry.attempts === this.max + 1) await onBlocked?.();
    const minutes = Math.max(1, Math.ceil((entry.reset_at.getTime() - now.getTime()) / 60_000));
    throw new StoreError(429, `Demasiados intentos fallidos. Espere ${minutes} minuto(s) e intente de nuevo.`);
  }

  /** Descuenta un intento que resultó correcto, sin perdonar los fallidos. */
  refund(pool: Pool, id: string): Promise<unknown> {
    return transaction(pool, (conn) =>
      run(conn, 'UPDATE auth_attempts SET attempts = attempts - 1 WHERE key_hash = ? AND attempts > 0', [this.key(id)]));
  }

  clear(conn: PoolConnection, id: string): Promise<unknown> {
    return run(conn, 'DELETE FROM auth_attempts WHERE key_hash = ?', [this.key(id)]);
  }
}

const loginAttempts = new AttemptLimiter('ingreso', 8);
/** Frena a quien prueba pocas contraseñas en muchas cuentas. Es amplio: una oficina puede compartir dirección. */
const networkAttempts = new AttemptLimiter('red', 100);
const passwordAttempts = new AttemptLimiter('contrasena', 8);
const pinAttempts = new AttemptLimiter('pin', 5);

// --- Validación ---
const asText = (value: unknown): string => (typeof value === 'string' ? value : '');
const emailKey = (email: string) => email.trim().toLowerCase();

function checkNewPassword(password: string, email: string): void {
  if (password.length < MIN_PASSWORD_LENGTH || password.length > MAX_PASSWORD_LENGTH) {
    throw new StoreError(400, `La contraseña debe tener al menos ${MIN_PASSWORD_LENGTH} caracteres.`);
  }
  const lower = password.toLowerCase();
  const account = emailKey(email).split('@')[0];
  const isSequence = '01234567890123456789'.includes(lower) || 'abcdefghijklmnopqrstuvwxyz'.includes(lower);
  const isCommon = /^(contrase[nñ]a|password|qwerty|administrador)[\d\W_]*$/.test(lower);
  if (new Set(lower).size < 5 || isSequence || isCommon || (account.length >= 4 && lower.includes(account))) {
    throw new StoreError(400, 'Esa contraseña es muy fácil de adivinar. No use su correo, secuencias ni palabras comunes.');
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

const toSession = (r: Row, tokenHash: string): Session => ({
  tokenHash,
  userId: r.user_id,
  userName: r.name,
  setupRequired: Boolean(r.must_change_password) || !r.pin_hash,
  needsPin: !r.pin_hash,
});

export const publicSession = ({ tokenHash: _, ...info }: Session): SessionInfo => info;

/** Deja constancia de un hecho de seguridad sobre la cuenta. */
const auditAccount = (conn: PoolConnection, userId: string, ip: string, action: string, details: string) =>
  addAudit(conn, { userId, ip }, { action, entity: 'User', entityId: userId, details });

/** Comprueba correo y contraseña, y abre una sesión. `token` va en la cookie. */
export async function login(pool: Pool, body: any, ip: string): Promise<{ token: string; session: Session }> {
  const email = emailKey(asText(body?.email));
  const password = asText(body?.password);
  if (!email || !password || password.length > MAX_PASSWORD_LENGTH) {
    throw new StoreError(400, 'Ingrese su correo y su contraseña.');
  }

  const candidates = (await transaction(pool, (conn) => selectRows(conn,
    `SELECT u.id AS user_id, u.name, u.email, c.password_hash, c.pin_hash, c.must_change_password, c.updated_at
     FROM users u JOIN user_credentials c ON c.user_id = u.id
     WHERE u.email = ? AND u.is_active`, [email])))
    .filter((r) => emailKey(r.email) === email); // la base ignora tildes al comparar
  const user = candidates.length === 1 ? candidates[0] : null;

  await networkAttempts.take(pool, ip);
  await loginAttempts.take(pool, email, async () => user && transaction(pool, (conn) =>
    auditAccount(conn, user.user_id, ip, 'INGRESO_BLOQUEADO', 'Ingreso bloqueado: demasiadas contraseñas incorrectas.')));
  const isValid = await matchesSecret(password, user?.password_hash ?? (await unusableHash));
  if (!user || !isValid) throw new StoreError(401, 'Correo o contraseña incorrectos.');
  await networkAttempts.refund(pool, ip);
  await transaction(pool, (conn) => loginAttempts.clear(conn, email));

  if (user.must_change_password && Date.now() - user.updated_at.getTime() > TEMPORARY_PASSWORD_DAYS * 86_400_000) {
    throw new StoreError(403, 'Su contraseña temporal venció. Pida otra al administrador del sistema.');
  }
  await upgradeHash(pool, user.user_id, 'password_hash', password, user.password_hash);

  const token = randomBytes(32).toString('base64url');
  const tokenHash = hashToken(token);
  const now = new Date();
  await transaction(pool, (conn) => run(conn, 'DELETE FROM sessions WHERE expires_at <= ?', [now]));
  await transaction(pool, (conn) => run(conn, 'DELETE FROM auth_attempts WHERE reset_at <= ?', [now]));
  await transaction(pool, async (conn) => {
    await insertRows(conn, 'sessions', [{
      token_hash: tokenHash,
      user_id: user.user_id,
      created_at: now,
      expires_at: new Date(now.getTime() + SESSION_HOURS * 3_600_000),
    }]);
    await auditAccount(conn, user.user_id, ip, 'INICIAR_SESION', `${user.name} inició sesión.`);
  });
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
  const [row] = await transaction(pool, (conn) => selectRows(conn,
    'SELECT c.*, u.email FROM user_credentials c JOIN users u ON u.id = c.user_id WHERE c.user_id = ?', [userId]));
  if (!row) throw new StoreError(401, 'Su sesión terminó. Inicie sesión de nuevo.');
  return row;
};

/** Cambia la contraseña, el PIN o ambos. Siempre exige la contraseña actual. */
export async function changeCredentials(pool: Pool, session: Session, body: any, ip: string): Promise<void> {
  const { userId } = session;
  const currentPassword = asText(body?.currentPassword);
  const newPassword = asText(body?.newPassword);
  const newPin = asText(body?.newPin);
  const stored = await credentialsOf(pool, userId);

  if (stored.must_change_password && !newPassword) throw new StoreError(400, 'Debe crear una contraseña nueva.');
  if (!stored.pin_hash && !newPin) throw new StoreError(400, 'Debe crear su PIN de firma.');
  if (!newPassword && !newPin) throw new StoreError(400, 'Ingrese una contraseña o un PIN nuevo.');
  if (newPassword) checkNewPassword(newPassword, stored.email);
  if (newPin) checkNewPin(newPin);
  if (newPassword && newPassword === currentPassword) {
    throw new StoreError(400, 'La contraseña nueva debe ser distinta de la actual.');
  }

  await passwordAttempts.take(pool, userId);
  if (currentPassword.length > MAX_PASSWORD_LENGTH || !(await matchesSecret(currentPassword, stored.password_hash))) {
    throw new StoreError(403, 'La contraseña actual no es correcta.');
  }

  const changes: Row = { updated_at: new Date() };
  if (newPassword) Object.assign(changes, { password_hash: await hashSecret(newPassword), must_change_password: false });
  if (newPin) changes.pin_hash = await hashSecret(newPin);
  await transaction(pool, async (conn) => {
    // La condición evita pisar un restablecimiento hecho por un administrador mientras tanto.
    const result = await run(conn, 'UPDATE user_credentials SET ? WHERE user_id = ? AND password_hash = ?',
      [changes, userId, stored.password_hash]);
    if (result.affectedRows === 0) throw new StoreError(409, 'Sus credenciales cambiaron. Inicie sesión de nuevo.');
    if (newPassword) {
      await run(conn, 'DELETE FROM sessions WHERE user_id = ? AND token_hash <> ?', [userId, session.tokenHash]);
    }
    await passwordAttempts.clear(conn, userId);
    if (newPin) await pinAttempts.clear(conn, userId);
    const changed = [newPassword && 'contraseña', newPin && 'PIN de firma'].filter(Boolean).join(' y ');
    await auditAccount(conn, userId, ip, 'CAMBIAR_CREDENCIALES', `Cambio de ${changed}.`);
  });
}

export async function verifyPin(pool: Pool, userId: string, pin: unknown, ip: string): Promise<void> {
  const { pin_hash: stored } = await credentialsOf(pool, userId);
  const typed = asText(pin).slice(0, 9);
  await pinAttempts.take(pool, userId, () => transaction(pool, (conn) =>
    auditAccount(conn, userId, ip, 'FIRMA_BLOQUEADA', 'Firma bloqueada: demasiados PIN incorrectos.')));
  if (!stored || !(await matchesSecret(typed, stored))) {
    throw new StoreError(403, 'El PIN de firma no es correcto.');
  }
  await transaction(pool, (conn) => pinAttempts.clear(conn, userId));
  await upgradeHash(pool, userId, 'pin_hash', typed, stored);
}

export interface TemporaryPassword {
  password: string;
  /** Guarda el hash, cierra las sesiones abiertas del usuario y levanta su bloqueo de ingreso. */
  save: (conn: PoolConnection, userId: string) => Promise<void>;
}

/** Contraseña de un solo uso: vence en unos días y, al entrar con ella, la aplicación pide crear otra. */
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
      const [user] = await selectRows(conn, 'SELECT email FROM users WHERE id = ?', [userId]);
      await loginAttempts.clear(conn, emailKey(user.email));
      await passwordAttempts.clear(conn, userId);
    },
  };
}
