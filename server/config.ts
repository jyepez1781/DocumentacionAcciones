import 'dotenv/config';
import fs from 'node:fs';
import type { PoolOptions } from 'mysql2/promise';

/** Se lee en cada llamada para que las pruebas puedan apuntar a otra base. */
export function getDbConfig(): PoolOptions & { database: string } {
  const database = process.env.DB_NAME || 'sgad';
  if (!/^[A-Za-z0-9_]+$/.test(database)) {
    throw new Error('DB_NAME solo puede contener letras, números y guion bajo.');
  }
  const host = process.env.DB_HOST || '127.0.0.1';
  const ca = process.env.DB_SSL_CA;
  return {
    host,
    port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database,
    ssl: ca ? { ca: fs.readFileSync(ca) } : process.env.DB_SSL === 'true' ? {} : undefined,
    // MySQL 8 pide su clave pública al iniciar sesión sin TLS. Solo es seguro aceptarla
    // si el servidor está en este mismo equipo o en la red interna de Docker (DB_ALLOW_PUBLIC_KEY);
    // para uno remoto se debe usar DB_SSL.
    allowPublicKeyRetrieval: ['127.0.0.1', 'localhost', '::1'].includes(host)
      || process.env.DB_ALLOW_PUBLIC_KEY === 'true',
    charset: 'utf8mb4_unicode_ci',
    // DATETIME siempre en UTC; DATE como texto AAAA-MM-DD.
    timezone: 'Z',
    dateStrings: ['DATE'],
  };
}

export const serverConfig = {
  // Por defecto solo escucha en este equipo; en red debe usarse detrás de HTTPS (ver README).
  host: process.env.HOST || '127.0.0.1',
  port: Number(process.env.PORT) || 3000,
  allowDemoReset: process.env.ALLOW_DEMO_RESET === 'true',
  cookieSecure: process.env.COOKIE_SECURE === 'true',
  trustProxy: Number(process.env.TRUST_PROXY) || 0,
};
