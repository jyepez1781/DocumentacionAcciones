import express, { NextFunction, Request, Response } from 'express';
import type { Pool } from 'mysql2/promise';
import * as store from './store';
import * as auth from './auth';
import type { Session } from './auth';
import type { Actor } from './audit';
import { StoreError } from './errors';
import { initialDataset } from './dataset';

type Handler = (req: Request, session: Session) => Promise<unknown>;

export interface AppOptions {
  allowDemoReset: boolean;
  /** Marca la cookie como Secure aunque la conexión directa no sea HTTPS. */
  cookieSecure?: boolean;
  /** Cantidad de proxies de confianza delante del servidor. */
  trustProxy?: number;
  /** Limita lo que la página puede cargar. Se omite en desarrollo, donde Vite usa código en línea. */
  contentSecurityPolicy?: boolean;
}

const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "style-src 'self' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com",
  "img-src 'self' data:", // los códigos QR de las firmas
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

const SESSION_COOKIE = 'sgad_session';

function sessionToken(req: Request): string | undefined {
  const cookie = (req.headers.cookie ?? '').split(';').find((c) => c.trim().startsWith(`${SESSION_COOKIE}=`));
  return cookie?.trim().slice(SESSION_COOKIE.length + 1);
}

const DB_UNAVAILABLE = [
  'ECONNREFUSED', 'ENOTFOUND', 'ETIMEDOUT', 'ECONNRESET', 'PROTOCOL_CONNECTION_LOST',
  'ER_ACCESS_DENIED_ERROR', 'ER_DBACCESS_DENIED_ERROR', 'ER_BAD_DB_ERROR', 'ER_NO_SUCH_TABLE',
];
const INVALID_DATA = [
  'ER_DATA_TOO_LONG', 'ER_BAD_NULL_ERROR', 'ER_TRUNCATED_WRONG_VALUE', 'ER_NO_REFERENCED_ROW_2',
  'ER_WARN_DATA_OUT_OF_RANGE',
];

function describeError(err: any): { status: number; message: string } {
  if (err instanceof StoreError) return { status: err.status, message: err.message };
  if (err?.code === 'ER_DUP_ENTRY') return { status: 409, message: 'Ya existe un registro con ese código, folio o identificador.' };
  if (DB_UNAVAILABLE.includes(err?.code)) {
    return { status: 503, message: 'No hay conexión con la base de datos MySQL. Revise los datos del archivo .env y ejecute "npm run db:migrate".' };
  }
  if (INVALID_DATA.includes(err?.code)) return { status: 400, message: 'Algún dato no es válido o supera el largo permitido.' };
  if (err?.status >= 400 && err?.status < 500) return { status: err.status, message: 'La solicitud no es válida.' };
  return { status: 500, message: 'Error interno del servidor.' };
}

/** El identificador del cuerpo debe ser el mismo de la dirección. */
function bodyWithId(req: Request, value: any = req.body): any {
  if (!value || value.id !== req.params.id) throw new StoreError(400, 'La solicitud no es válida.');
  return value;
}

export function createApp(pool: Pool, options: AppOptions) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', options.trustProxy ?? 0);
  app.use((_req, res, next) => {
    res.set({
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'no-referrer',
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Resource-Policy': 'same-origin',
      'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
    });
    if (options.contentSecurityPolicy) res.set('Content-Security-Policy', CONTENT_SECURITY_POLICY);
    if (options.cookieSecure) res.set('Strict-Transport-Security', 'max-age=31536000');
    next();
  });
  const api = express.Router();

  api.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    // El navegador indica de qué sitio viene la solicitud: otro sitio no puede usar la sesión abierta.
    const site = req.headers['sec-fetch-site'];
    if (req.method !== 'GET' && site && site !== 'same-origin' && site !== 'none') {
      return next(new StoreError(403, 'La solicitud no proviene de esta aplicación.'));
    }
    next();
  });

  const handle = (handler: Handler) => (req: Request, res: Response, next: NextFunction) => {
    handler(req, res.locals.session).then((result) => res.json(result ?? { ok: true }), next);
  };
  const ip = (req: Request) => req.ip ?? '';
  const actor = (req: Request, session: Session): Actor => ({ userId: session.userId, ip: ip(req) });
  const cookieOptions = (req: Request) => ({
    httpOnly: true, sameSite: 'strict' as const, path: '/', secure: options.cookieSecure || req.secure,
  });

  // --- Sesión ---
  const smallBody = express.json({ limit: '10kb' });
  api.post('/auth/login', smallBody, (req, res, next) => {
    auth.login(pool, req.body, ip(req)).then(({ token, session }) => {
      res.cookie(SESSION_COOKIE, token, { ...cookieOptions(req), maxAge: auth.SESSION_HOURS * 3_600_000 });
      res.json(auth.publicSession(session));
    }).catch(next);
  });

  // Todo lo que sigue exige una sesión.
  api.use((req, res, next) => {
    auth.findSession(pool, sessionToken(req)).then((session) => {
      if (!session) throw new StoreError(401, 'Inicie sesión para continuar.');
      res.locals.session = session;
      next();
    }).catch(next);
  });
  api.get('/auth/session', handle(async (_req, session) => auth.publicSession(session)));
  api.post('/auth/logout', (req, res, next) => {
    auth.logout(pool, res.locals.session).then(() => {
      res.clearCookie(SESSION_COOKIE, cookieOptions(req));
      res.json({ ok: true });
    }, next);
  });
  api.put('/auth/credentials', smallBody, handle((req, session) => auth.changeCredentials(pool, session, req.body, ip(req))));

  api.use((_req, res, next) => next(res.locals.session.setupRequired
    ? new StoreError(403, 'Antes de continuar debe crear su contraseña y su PIN de firma.') : undefined));
  api.use(express.json({ limit: '2mb' }));

  /** Exige al menos uno de los permisos. */
  const allow = (...permissionIds: string[]) => (_req: Request, res: Response, next: NextFunction) => {
    store.requirePermission(pool, res.locals.session.userId, ...permissionIds).then(() => next(), next);
  };
  const catalogs = allow('administrar_catalogos');
  const administration = allow('administrar_usuarios');

  api.get('/state', handle(async (_req, session) => {
    await store.updateFolioYear(pool);
    const state = await store.loadStateFor(pool, session.userId);
    if (!state) throw new StoreError(503, 'La base de datos está vacía. Ejecute "npm run db:seed" o "npm run db:import".');
    return state;
  }));

  // --- Acciones: los permisos dependen del cambio y se validan en actionRules ---
  api.put('/actions/:id', handle(async (req, session) => {
    const action = bodyWithId(req, req.body?.action);
    return store.saveAction(
      pool, action, req.body.baseVersion ?? null, session.userId, String(req.body.summary ?? '').slice(0, 1000), ip(req));
  }));
  api.post('/actions/:id/signatures', handle(async (req, session) => {
    const { pin, baseVersion, stage, comment, decision, justification, followUp } = req.body ?? {};
    await auth.verifyPin(pool, session.userId, pin, ip(req));
    return store.signAction(
      pool, req.params.id, baseVersion ?? null, session.userId, { stage, comment, decision, justification, followUp }, ip(req));
  }));
  api.delete('/actions/:id', handle((req, session) =>
    store.deleteDraftAction(pool, req.params.id, session.userId, ip(req))));

  api.post('/folios', allow('crear_acciones'), handle(async (req) => {
    const { country, area, actionTypeId } = req.body ?? {};
    return store.reserveFolio(pool, country, area, actionTypeId);
  }));

  // --- Procesos: cada persona administra solo los suyos ---
  api.post('/processes', allow('crear_acciones'), handle(async (req, session) => {
    await store.createProcess(pool, req.body ?? {}, actor(req, session));
  }));
  api.delete('/processes/:id', allow('crear_acciones'), handle(async (req, session) => {
    await store.deleteProcess(pool, req.params.id, actor(req, session));
  }));

  // --- Configuración ---
  api.put('/folio-config', catalogs, handle(async (req, session) => {
    if (!req.body?.areaSequences) throw new StoreError(400, 'La configuración de folios está incompleta.');
    await store.saveFolioConfig(pool, req.body, req.body.previousYear, actor(req, session));
  }));
  api.put('/folio-config/areas/:code', catalogs, handle(async (req, session) => {
    if (!Number.isFinite(req.body?.sequence)) throw new StoreError(400, 'El secuencial no es válido.');
    await store.setAreaSequence(pool, req.params.code, req.body.sequence, req.body.year, actor(req, session));
  }));
  api.put('/document-info', catalogs, handle(async (req, session) => {
    await store.saveDocumentInfo(pool, req.body ?? {}, actor(req, session));
  }));
  api.put('/action-types/:id', catalogs, handle(async (req, session) => {
    await store.saveActionType(pool, bodyWithId(req), actor(req, session));
  }));
  api.put('/areas/:id', catalogs, handle(async (req, session) => {
    await store.saveArea(pool, bodyWithId(req), actor(req, session));
  }));
  const catalogTables = { sites: 'sites', 'benefit-types': 'benefit_types' } as const;
  for (const [path, table] of Object.entries(catalogTables)) {
    api.put(`/${path}/:id`, catalogs, handle(async (req, session) => {
      await store.saveCatalogItem(pool, table, bodyWithId(req), actor(req, session));
    }));
  }

  // --- Usuarios y roles ---
  api.put('/users/:id', administration, handle((req, session) =>
    store.saveUser(pool, bodyWithId(req), actor(req, session))));
  api.post('/users/:id/password-reset', administration, handle((req, session) =>
    store.resetPassword(pool, req.params.id, actor(req, session))));
  api.delete('/users/:id', administration, handle((req, session) =>
    store.deleteUser(pool, req.params.id, actor(req, session))));
  api.put('/roles/:id', administration, handle((req, session) =>
    store.saveRole(pool, bodyWithId(req), actor(req, session))));

  // --- Notificaciones ---
  api.post('/notifications', handle((req, session) => store.addNotification(pool, req.body ?? {}, session.userId)));
  api.post('/notifications/:id/read', handle(async (req, session) => {
    await store.markNotificationRead(pool, req.params.id, session.userId);
  }));

  api.post('/demo-reset', administration, handle(async () => {
    if (!options.allowDemoReset) {
      throw new StoreError(403, 'El restablecimiento de datos demo está deshabilitado en este servidor.');
    }
    await store.loadDataset(pool, initialDataset(), true);
  }));

  api.use((_req, _res, next) => next(new StoreError(404, 'Ruta no encontrada.')));
  api.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
    const { status, message } = describeError(err);
    if (status >= 500 && !(err instanceof StoreError)) console.error(err);
    res.status(status).json({ error: message });
  });

  app.use('/api', api);
  return app;
}
