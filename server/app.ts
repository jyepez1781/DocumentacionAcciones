import express, { NextFunction, Request, Response } from 'express';
import type { Pool } from 'mysql2/promise';
import * as store from './store';
import { StoreError } from './store';
import { initialDataset } from './dataset';

type Handler = (req: Request) => Promise<unknown>;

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

export function createApp(pool: Pool, options: { allowDemoReset: boolean }) {
  const app = express();
  app.disable('x-powered-by');
  const api = express.Router();
  api.use(express.json({ limit: '10mb' }));

  const handle = (handler: Handler) => (req: Request, res: Response, next: NextFunction) => {
    handler(req).then((result) => res.json(result ?? { ok: true }), next);
  };
  const ip = (req: Request) => req.ip ?? '';

  api.get('/state', handle(async () => {
    const state = await store.loadState(pool);
    if (!state) throw new StoreError(503, 'La base de datos está vacía. Ejecute "npm run db:seed" o "npm run db:import".');
    return state;
  }));

  api.put('/actions/:id', handle(async (req) => {
    const { baseVersion, userId, summary } = req.body ?? {};
    const action = bodyWithId(req, req.body?.action);
    if (!action.folio || ![1, 2, 3, 4, 5].every((n) => action[`section${n}`]) || !userId) {
      throw new StoreError(400, 'La acción está incompleta.');
    }
    return store.saveAction(pool, action, baseVersion ?? null, userId, summary ?? '', ip(req));
  }));
  api.delete('/actions/:id', handle((req) =>
    store.deleteDraftAction(pool, req.params.id, req.body?.userId, ip(req))));

  api.post('/folios', handle(async (req) => {
    const { country, area, actionTypeId } = req.body ?? {};
    return store.reserveFolio(pool, country, area, actionTypeId);
  }));
  api.put('/folio-config', handle(async (req) => {
    if (!req.body?.areaSequences) throw new StoreError(400, 'La configuración de folios está incompleta.');
    await store.saveFolioConfig(pool, req.body);
  }));
  api.put('/folio-config/areas/:code', handle(async (req) => {
    if (!Number.isFinite(req.body?.sequence)) throw new StoreError(400, 'El secuencial no es válido.');
    await store.setAreaSequence(pool, req.params.code, req.body.sequence);
  }));
  api.put('/document-info', handle(async (req) => { await store.saveDocumentInfo(pool, req.body ?? {}); }));

  api.put('/users/:id', handle(async (req) => { await store.saveUser(pool, bodyWithId(req)); }));
  api.delete('/users/:id', handle(async (req) => { await store.deleteUser(pool, req.params.id); }));
  api.put('/roles/:id', handle(async (req) => { await store.saveRole(pool, bodyWithId(req)); }));
  api.put('/action-types/:id', handle(async (req) => { await store.saveActionType(pool, bodyWithId(req)); }));
  api.put('/areas/:id', handle(async (req) => { await store.saveArea(pool, bodyWithId(req)); }));
  const catalogs = { processes: 'processes', sites: 'sites', 'benefit-types': 'benefit_types' } as const;
  for (const [path, table] of Object.entries(catalogs)) {
    api.put(`/${path}/:id`, handle(async (req) => { await store.saveCatalogItem(pool, table, bodyWithId(req)); }));
  }

  api.post('/notifications', handle(async (req) => { await store.addNotification(pool, req.body ?? {}); }));
  api.post('/notifications/:id/read', handle(async (req) => { await store.markNotificationRead(pool, req.params.id); }));

  api.post('/demo-reset', handle(async () => {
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
