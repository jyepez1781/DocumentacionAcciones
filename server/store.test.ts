import assert from 'node:assert/strict';
import { scryptSync } from 'node:crypto';
import { after, before, test } from 'node:test';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import type { Pool } from 'mysql2/promise';
import './config'; // carga .env antes de elegir la base de pruebas

// Las pruebas borran su base: siempre usan una aparte, terminada en _test.
process.env.DB_NAME = `${process.env.DB_NAME || 'sgad'}_test`;

import type { ImprovementAction } from '../src/types';
import { insertAction } from './actionStore';
import { createPool, migrate, transaction } from './database';
import { createApp } from './app';
import { datasetFromBrowserExport, initialDataset } from './dataset';
import * as store from './store';
import { folioClock } from '../src/services/folioYears';
import { SnapshotPolicy } from '../src/services/accessPolicy';

const plain = <T>(value: T): T => JSON.parse(JSON.stringify(value));
let pool: Pool;
let server: Server;
let url: string;

// Los datos de demostración son de 2026: las pruebas no deben depender del año en que se ejecutan.
folioClock.now = () => new Date('2026-06-15T12:00:00Z');

const PASSWORD = 'clave-de-prueba';
const PIN = '4826';
const cookies: Record<string, string> = {};

/** Solicitud con la sesión de `who`; null para enviarla sin sesión. */
const callAs = async (who: string | null, method: string, path: string, body?: unknown, headers = {}) => {
  const res = await fetch(`${url}/api${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(who && { Cookie: cookies[who] }), ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, body: (await res.json()) as any, cookie: res.headers.get('set-cookie') };
};
const call = (method: string, path: string, body?: unknown) => callAs('admin', method, path, body);
const login = async (who: string, email: string, password: string) => {
  const res = await callAs(null, 'POST', '/auth/login', { email, password });
  if (res.cookie) cookies[who] = res.cookie.split(';')[0];
  return res;
};
const state = async () => plain((await store.loadState(pool))!);

before(async () => {
  await migrate();
  pool = createPool();
  await store.loadDataset(pool, initialDataset(), true);
  server = createApp(pool, { allowDemoReset: false, contentSecurityPolicy: true }).listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const issued = await store.issuePasswords(pool, null);
  await Promise.all(issued.map(async ({ email, password }) => {
    const who = initialDataset().users.find((u) => u.email === email)!.id.replace('user-', '');
    await login(who, email, password);
    const res = await callAs(who, 'PUT', '/auth/credentials', { currentPassword: password, newPassword: PASSWORD, newPin: PIN });
    assert.equal(res.status, 200);
  }));
});

after(async () => {
  server?.close();
  await pool?.query('DROP DATABASE ??', [process.env.DB_NAME]);
  await pool?.end();
});

test('los datos iniciales se recuperan idénticos', async () => {
  const expected = plain(initialDataset());
  const { versions, processes, ...actual } = await state();
  assert.equal(Object.keys(versions).length, expected.actions.length);
  // La lectura siempre incluye estas listas, aunque el original las omitiera vacías.
  for (const action of expected.actions) {
    action.sharedWith ??= [];
    action.signatureRequests ??= [];
  }
  for (const list of [expected.notifications, actual.notifications]) {
    list.forEach((n) => { n.createdAt = ''; });
  }
  // La preparación de las pruebas agregó los ingresos y cambios de contraseña de cada usuario.
  actual.auditLogs = actual.auditLogs.filter((l) => !['INICIAR_SESION', 'CAMBIAR_CREDENCIALES'].includes(l.action));
  assert.deepEqual(actual, expected);
});

/** Copia de una acción inicial en otro estado, guardada directamente. */
const seedAction = async (id: string, changes: (a: ImprovementAction) => void) => {
  const action = plain(initialDataset().actions.find((a) => a.folio === 'ECU-SI-AM-26-005')!);
  Object.assign(action, { id, folio: id.toUpperCase() });
  changes(action);
  await transaction(pool, (conn) => insertAction(conn, action));
  return action.id;
};
const read = async (id: string) => {
  const { actions, versions } = await state();
  return { action: actions.find((a) => a.id === id)!, version: versions[id] };
};
/** Lee la acción, le aplica un cambio y la envía como `who`. */
const edit = async (who: string, id: string, change: (a: ImprovementAction) => void) => {
  const { action, version } = await read(id);
  change(action);
  return callAs(who, 'PUT', `/actions/${id}`, { action, baseVersion: version, summary: 'prueba' });
};
const sign = async (who: string, id: string, stage: string, extra = {}) =>
  callAs(who, 'POST', `/actions/${id}/signatures`, { stage, pin: PIN, baseVersion: (await read(id)).version, ...extra });

test('una edición guarda todas las secciones y queda auditada', async () => {
  const before = await state();
  const id = before.actions.find((a) => a.status === 'en_implementacion')!.id;
  const { action, version } = await read(id);
  action.section5.activities[0].comments.push({
    id: 'c-x', author: 'Otra persona', text: 'Con tildes, ñ y emoji ✅', createdAt: '2020-01-01T10:00:00.123Z',
  });
  action.changeRequests.push({
    id: 'cr-1', actionId: action.id, affectedSection: '1.0', previousValue: 'a', proposedValue: 'b',
    justification: 'c', requesterId: 'user-ana', requesterName: 'Ana', requestedAt: '2020-01-01T10:00:00.000Z',
    status: 'pendiente',
  });
  const res = await call('PUT', `/actions/${action.id}`, {
    action, baseVersion: version, summary: 'Edición de prueba',
  });
  assert.equal(res.status, 200);
  const saved = await read(id);
  assert.deepEqual(saved.action, res.body.action);
  assert.equal(saved.version, res.body.version);
  // Los autores y las fechas los pone el servidor, no la solicitud.
  const comment = saved.action.section5.activities[0].comments.at(-1)!;
  assert.equal(comment.text, 'Con tildes, ñ y emoji ✅');
  assert.equal(comment.author, 'ADMINISTRADOR DEL SISTEMA');
  assert.ok(comment.createdAt > '2026');
  assert.equal(saved.action.changeRequests.at(-1)!.requesterId, 'user-admin');
  const { auditLogs } = await state();
  // El servidor agrega al resumen lo que realmente cambió.
  assert.equal(auditLogs[0].details, 'Edición de prueba [Cambios: actividades, solicitudes de cambio]');
  assert.equal(auditLogs[0].userId, 'user-admin');
});

test('dos ediciones simultáneas: la segunda se rechaza y no cambia nada', async () => {
  const { action, version } = await read('action-ecu-si-am-26-005');
  const save = (title: string) => call('PUT', `/actions/${action.id}`, {
    action: { ...action, title }, baseVersion: version, summary: title,
  });
  const results = await Promise.all([save('A'), save('B')]);
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
  const winner = results[0].status === 200 ? 'A' : 'B';
  assert.equal((await read(action.id)).action.title, winner);
});

test('un dato inválido revierte toda la operación', async () => {
  const { actions, auditLogs } = await state();
  const id = actions.find((a) => a.status === 'en_implementacion')!.id;
  const before = await read(id);
  const res = await edit('admin', id, (a) => {
    a.section5.activities[0].activity = 'No debe quedar';
    a.section5.activities[0].status = 'x'.repeat(200) as any;
  });
  assert.equal(res.status, 400);
  assert.deepEqual(await read(id), before);
  assert.equal((await state()).auditLogs.length, auditLogs.length);
});

test('los folios reservados a la vez no se repiten', async () => {
  const results = await Promise.all(Array.from({ length: 12 }, () =>
    call('POST', '/folios', { country: 'ECU', area: 'SI', actionTypeId: 'correctiva' })));
  const folios = results.map((r) => r.body.folio).sort();
  assert.equal(new Set(folios).size, 12);
  assert.equal(folios[0], 'ECU-SI-AC-26-001');
  assert.equal(folios[11], 'ECU-SI-AC-26-012');
  const mejora = await call('POST', '/folios', { country: 'ECU', area: 'SI', actionTypeId: 'mejora' });
  assert.equal(mejora.body.folio, 'ECU-SI-AM-26-006');
});

test('solo se eliminan borradores propios', async () => {
  const closed = (await state()).actions.find((a) => a.status === 'cerrada')!;
  assert.equal((await callAs('ruth', 'DELETE', `/actions/${closed.id}`)).status, 409);
  const id = await seedAction('borrador-1', (a) => { a.createdByUserId = 'user-maria'; });
  assert.equal((await callAs('carlos', 'DELETE', `/actions/${id}`)).status, 403);
  assert.equal((await callAs('maria', 'DELETE', `/actions/${id}`)).status, 200);
  assert.equal((await read(id)).action, undefined);
});

test('las áreas exigen abreviatura única y conservan su secuencial al renombrarse', async () => {
  const area = (await state()).areas.find((a) => a.code === 'TH')!;
  assert.equal((await call('PUT', `/areas/${area.id}`, { ...area, code: 'SI' })).status, 409);
  assert.equal((await call('PUT', `/areas/${area.id}`, { ...area, code: 'RH' })).status, 200);
  const { folioConfig } = await state();
  assert.equal(folioConfig.areaSequences.RH, 3);
  assert.equal(folioConfig.areaSequences.TH, undefined);
});

test('el prefijo del folio debe ser la abreviatura de un tipo de acción', async () => {
  const { folioConfig, actionTypes } = await state();
  const type = actionTypes.find((t) => t.code === 'AP')!;
  const savePrefix = async (prefix: unknown) =>
    (await call('PUT', '/folio-config', { ...folioConfig, prefix })).status;

  assert.equal(await savePrefix('XX'), 400);
  assert.equal(await savePrefix(''), 400);
  assert.equal((await state()).folioConfig.prefix, folioConfig.prefix);

  // Un tipo inactivo no se puede elegir, pero si ya estaba elegido no bloquea el guardado.
  await call('PUT', `/action-types/${type.id}`, { ...type, isActive: false });
  assert.equal(await savePrefix('AP'), 400);
  await call('PUT', `/action-types/${type.id}`, type);
  assert.equal(await savePrefix('AP'), 200);
  await call('PUT', `/action-types/${type.id}`, { ...type, isActive: false });
  assert.equal(await savePrefix('AP'), 200);

  // Al cambiar la abreviatura del tipo, el prefijo elegido la sigue.
  await call('PUT', `/action-types/${type.id}`, { ...type, code: 'PV' });
  assert.equal((await state()).folioConfig.prefix, 'PV');

  await call('PUT', `/action-types/${type.id}`, type);
  assert.equal(await savePrefix(folioConfig.prefix), 200);
});

test('al cambiar de año se archiva el anterior y el secuencial empieza en 0', async () => {
  const { folioConfig, actions } = await state();
  const save = async (body: object) => (await call('PUT', '/folio-config', { ...(await state()).folioConfig, ...body })).status;
  const reserve = async () =>
    (await call('POST', '/folios', { country: 'ECU', area: 'SI', actionTypeId: 'mejora' })).body.folio;
  const last = folioConfig.typeAreaSequences!['AM::SI'];

  assert.equal(await save({ year: '2027', previousYear: '26' }), 400);
  assert.equal(await save({ year: '27', previousYear: '26' }), 200);
  const next = (await state()).folioConfig;
  assert.equal(next.year, '27');
  assert.equal(next.countryCode, folioConfig.countryCode);
  assert.equal(next.prefix, folioConfig.prefix);
  assert.ok(Object.values(next.areaSequences).every((s) => s === 0));
  assert.deepEqual(next.typeAreaSequences, {});
  assert.deepEqual(next.history!.map((h) => h.year), ['26']);
  assert.deepEqual(next.history![0].typeAreaSequences, folioConfig.typeAreaSequences);
  assert.deepEqual(next.history![0].areaSequences, folioConfig.areaSequences);
  assert.deepEqual((await state()).actions, actions);
  assert.equal(await reserve(), 'ECU-SI-AM-27-001');

  // Una pantalla que seguía en el año anterior no lo revierte.
  assert.equal((await call('PUT', '/folio-config', folioConfig)).status, 409);
  assert.equal((await call('PUT', '/folio-config', { ...folioConfig, previousYear: '26' })).status, 409);

  // Volver a un año del historial retoma su numeración, y el 27 conserva la suya.
  assert.equal(await save({ year: '26', previousYear: '27' }), 200);
  const back = (await state()).folioConfig;
  assert.deepEqual(back.areaSequences, folioConfig.areaSequences);
  assert.deepEqual(back.history!.map((h) => h.year), ['27']);
  assert.equal(await reserve(), `ECU-SI-AM-26-${String(last + 1).padStart(3, '0')}`);
  assert.equal(await save({ year: '27', previousYear: '26' }), 200);
  assert.equal(await reserve(), 'ECU-SI-AM-27-002');
  assert.equal(await save({ year: '26', previousYear: '27' }), 200);
});

test('el año cambia solo a la medianoche de Ecuador, aunque nadie use la aplicación', async () => {
  const now = folioClock.now;
  const { folioConfig, auditLogs } = await state();
  const read = async () => (await call('GET', '/state')).body.folioConfig;
  const base = plain(initialDataset().actions.find((a) => a.folio === 'ECU-SI-AM-26-005')!);
  const reserve = async () =>
    (await call('POST', '/folios', { country: 'ECU', area: 'SI', actionTypeId: 'mejora' })).body.folio;
  try {
    // En UTC ya es 2028, pero en Ecuador faltan minutos: pasa de 26 a 27, no a 28.
    folioClock.now = () => new Date('2028-01-01T04:59:00Z');
    const last = await reserve();
    assert.match(last, /^ECU-SI-AM-27-/);
    assert.equal((await read()).year, '27');

    // Varias solicitudes a la vez cambian el año una sola vez.
    folioClock.now = () => new Date('2028-01-01T05:00:00Z');
    const folios = (await Promise.all([reserve(), reserve(), reserve(), read()])).slice(0, 3).sort();
    assert.deepEqual(folios, ['ECU-SI-AM-28-001', 'ECU-SI-AM-28-002', 'ECU-SI-AM-28-003']);
    const after = await read();
    assert.equal(after.year, '28');
    assert.equal(after.prefix, folioConfig.prefix);
    assert.deepEqual(after.history.map((h: any) => h.year), ['27', '26']);
    assert.equal((await state()).auditLogs.length, auditLogs.length + 2);

    // El folio reservado justo antes de la medianoche todavía se puede usar; después ya no.
    const draft = (folio: string) => ({
      ...base, id: `action-${folio.toLowerCase()}`, folio, area: 'SI', country: 'ECU', actionType: 'mejora', status: 'borrador',
      signatureRequests: [], sharedWith: [],
    });
    const create = async (folio: string) =>
      (await call('PUT', `/actions/${draft(folio).id}`, { action: draft(folio), baseVersion: null, summary: '' })).status;
    folioClock.now = () => new Date('2028-01-01T06:00:00Z');
    assert.equal(await create(last), 400);
    folioClock.now = () => new Date('2028-01-01T05:01:00Z');
    assert.equal(await create(last), 200);

    // No se puede volver a un año pasado ni guardar secuenciales vistos en él.
    assert.equal((await call('PUT', '/folio-config', { ...after, year: '26', previousYear: '28' })).status, 400);
    assert.equal((await call('PUT', '/folio-config', folioConfig)).status, 409);
    assert.equal((await call('PUT', '/folio-config/areas/SI', { sequence: 5, year: '26' })).status, 409);
  } finally {
    folioClock.now = now;
    await call('PUT', '/folio-config', { ...(await state()).folioConfig, year: '26', previousYear: '28' });
  }
});

test('sin sesión no se entrega ni se cambia nada', async () => {
  for (const [method, path] of [['GET', '/state'], ['PUT', '/users/user-ana'], ['POST', '/folios'], ['POST', '/demo-reset']]) {
    assert.equal((await callAs(null, method, path, method === 'GET' ? undefined : {})).status, 401);
  }
  assert.equal((await callAs(null, 'GET', '/state', undefined, { Cookie: 'sgad_session=inventada' })).status, 401);
});

test('el ingreso no revela si el correo existe y limita los intentos', async () => {
  const wrong = await login('x', 'ana.gomez@carso.com', 'equivocada');
  const unknown = await login('x', 'nadie@carso.com', 'equivocada');
  assert.equal(wrong.status, 401);
  assert.deepEqual(wrong.body, unknown.body);
  const attempts = await Promise.all(Array.from({ length: 12 }, () => login('x', 'otro@carso.com', 'equivocada')));
  assert.equal(attempts.filter((r) => r.status === 401).length, 8);
  assert.equal(attempts.filter((r) => r.status === 429).length, 4);
});

test('la cookie está protegida y otro sitio no puede usar la sesión', async () => {
  const res = await login('ana', 'Ana.Gomez@carso.com', PASSWORD);
  assert.equal(res.status, 200);
  assert.match(res.cookie!, /HttpOnly/);
  assert.match(res.cookie!, /SameSite=Strict/);
  const crossSite = await callAs('admin', 'POST', '/folios', {}, { 'Sec-Fetch-Site': 'cross-site' });
  assert.equal(crossSite.status, 403);
});

test('el bloqueo no se pierde al reiniciar y una contraseña temporal lo levanta', async () => {
  const email = 'roberto.sanchez@carso.com';
  await Promise.all(Array.from({ length: 9 }, () => login('x', email, 'equivocada')));
  // Otra instancia del servidor equivale a reiniciarlo: no comparte memoria con la primera.
  const other = createPool();
  const { login: freshLogin } = await import(`./auth?reinicio=${Date.now()}`);
  await assert.rejects(freshLogin(other, { email, password: PASSWORD }, '127.0.0.1'), { status: 429 });
  await other.end();
  assert.ok((await state()).auditLogs.some((l) => l.action === 'INGRESO_BLOQUEADO' && l.userId === 'user-roberto'));
  const { temporaryPassword } = (await call('POST', '/users/user-roberto/password-reset', {})).body;
  assert.equal((await login('roberto', email, temporaryPassword)).status, 200);
  const res = await callAs('roberto', 'PUT', '/auth/credentials', { currentPassword: temporaryPassword, newPassword: PASSWORD });
  assert.equal(res.status, 200);
});

test('un hash de la versión anterior sirve para entrar y se reemplaza', async () => {
  const salt = Buffer.alloc(16, 7);
  const key = scryptSync(PASSWORD, salt, 32, { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
  await pool.query('UPDATE user_credentials SET password_hash = ? WHERE user_id = ?',
    [`scrypt$${salt.toString('base64')}$${key.toString('base64')}`, 'user-carlos']);
  assert.equal((await login('x', 'carlos.mendoza@carso.com', 'equivocada')).status, 401);
  assert.equal((await login('x', 'carlos.mendoza@carso.com', PASSWORD)).status, 200);
  const [rows] = await pool.query<any[]>("SELECT password_hash FROM user_credentials WHERE user_id = 'user-carlos'");
  assert.match(rows[0].password_hash, /^scrypt-p3\$/);
  assert.equal((await login('x', 'carlos.mendoza@carso.com', PASSWORD)).status, 200);
});

test('una contraseña temporal vence', async () => {
  const { temporaryPassword } = (await call('POST', '/users/user-roberto/password-reset', {})).body;
  await pool.query("UPDATE user_credentials SET updated_at = NOW() - INTERVAL 9 DAY WHERE user_id = 'user-roberto'");
  assert.equal((await login('x', 'roberto.sanchez@carso.com', temporaryPassword)).status, 403);
  const again = (await call('POST', '/users/user-roberto/password-reset', {})).body.temporaryPassword;
  assert.equal((await login('roberto', 'roberto.sanchez@carso.com', again)).status, 200);
  const change = (newPassword: string) =>
    callAs('roberto', 'PUT', '/auth/credentials', { currentPassword: again, newPassword });
  for (const weak of ['1234567890', 'aaaaaaaaaa', 'Contraseña2026', 'roberto.sanchez1']) {
    assert.equal((await change(weak)).status, 400, weak);
  }
  assert.equal((await change(PASSWORD)).status, 200);
});

test('las respuestas llevan las cabeceras de protección', async () => {
  const { headers } = await fetch(`${url}/api/auth/session`);
  assert.match(headers.get('content-security-policy')!, /frame-ancestors 'none'/);
  assert.equal(headers.get('x-content-type-options'), 'nosniff');
});

test('un objeto en lugar de un texto no altera las consultas', async () => {
  const results = [
    await call('POST', '/folios', { country: 'ECU', area: 'SI', actionTypeId: { id: 1 } }),
    await call('POST', '/notifications', { id: 'n-x', userId: 'user-ana', title: 't', message: 'm', type: 'info', actionFolio: { folio: 1 } }),
    await call('POST', '/folios', { country: 'ECU', area: 'NOEXISTE', actionTypeId: 'mejora' }),
  ];
  assert.deepEqual(results.map((r) => r.status), [400, 400, 400]);
});

test('contraseña temporal: obliga a cambiarla, cierra las sesiones y no la ve otro rol', async () => {
  assert.equal((await callAs('ruth', 'POST', '/users/user-luisa/password-reset', {})).status, 403);
  const reset = await call('POST', '/users/user-luisa/password-reset', {});
  assert.equal((await callAs('luisa', 'GET', '/state')).status, 401);
  const { temporaryPassword } = reset.body;
  assert.equal((await login('luisa', 'luisa.paredes@carso.com', temporaryPassword)).body.setupRequired, true);
  assert.equal((await callAs('luisa', 'GET', '/state')).status, 403);
  const change = (body: object) => callAs('luisa', 'PUT', '/auth/credentials', { currentPassword: temporaryPassword, ...body });
  assert.equal((await change({ newPassword: 'corta' })).status, 400);
  assert.equal((await change({ newPassword: temporaryPassword })).status, 400);
  assert.equal((await change({ newPassword: PASSWORD, newPin: '1234' })).status, 400);
  assert.equal((await change({ currentPassword: 'otra', newPassword: PASSWORD })).status, 403);
  assert.equal((await change({ newPassword: PASSWORD })).status, 200);
  assert.equal((await callAs('luisa', 'GET', '/state')).status, 200);
});

test('cada usuario recibe solo lo que puede ver, sin contraseñas ni PIN', async () => {
  const full = await state();
  const luisa = (await callAs('luisa', 'GET', '/state')).body;
  assert.ok(luisa.actions.length < full.actions.length);
  assert.ok(luisa.actions.every((a: ImprovementAction) => a.area === 'CO' || a.sharedWith!.some((o) => o.userId === 'user-luisa')));
  assert.deepEqual(Object.keys(luisa.versions).sort(), luisa.actions.map((a: ImprovementAction) => a.id).sort());
  assert.deepEqual(luisa.auditLogs, []);
  assert.ok(luisa.notifications.every((n: any) => ['user-luisa', 'all'].includes(n.userId)));
  const auditor = (await callAs('roberto', 'GET', '/state')).body;
  assert.equal(auditor.actions.length, full.actions.length);
  assert.ok(auditor.auditLogs.length > 0);
  assert.doesNotMatch(JSON.stringify(auditor), /scrypt|"pin/);
});

test('catálogos, usuarios y roles exigen su permiso', async () => {
  const { sites, users, roles } = await state();
  const status = async (who: string, path: string, body: unknown) => (await callAs(who, 'PUT', path, body)).status;
  assert.equal(await status('carlos', `/sites/${sites[0].id}`, sites[0]), 403);
  assert.equal(await status('ruth', `/sites/${sites[0].id}`, sites[0]), 200);
  // Nadie puede darse un rol a sí mismo.
  const ruth = users.find((u) => u.id === 'user-ruth')!;
  assert.equal(await status('ruth', '/users/user-ruth', { ...ruth, roles: ['admin'] }), 403);
  assert.equal(await status('ruth', `/roles/${roles[1].id}`, roles[1]), 403);
  assert.equal((await callAs('jorge', 'POST', '/folios', { country: 'ECU', area: 'SI', actionTypeId: 'mejora' })).status, 403);
  // Siempre debe quedar un administrador y los correos no se repiten.
  const admin = users.find((u) => u.id === 'user-admin')!;
  assert.equal(await status('admin', '/users/user-admin', { ...admin, isActive: false }), 409);
  assert.equal(await status('admin', '/users/user-ruth', { ...ruth, email: 'ANA.gomez@carso.com' }), 409);
});

test('cada persona crea y ve solo sus procesos, y las acciones conservan el nombre', async () => {
  const own = async (who: string) => (await callAs(who, 'GET', '/state')).body.processes as any[];
  const create = (who: string, id: string, name: unknown) => callAs(who, 'POST', '/processes', { id, name, userId: 'user-ruth' });
  // Al cargar los datos, cada autor recibe los procesos de sus acciones.
  const used = new Set(initialDataset().actions.filter((a) => a.createdByUserId === 'user-ruth')
    .flatMap((a) => [a.process, ...a.section1.relatedProcesses]));
  assert.ok(used.size > 0);
  assert.deepEqual(new Set((await own('ruth')).map((p) => p.name)), used);
  assert.deepEqual(await own('luisa'), []);

  assert.equal((await create('luisa', 'p-1', ' Compras locales ')).status, 200);
  assert.deepEqual((await own('luisa')).at(-1), { id: 'p-1', userId: 'user-luisa', name: 'Compras locales' });
  assert.ok((await own('ruth')).every((p) => p.userId === 'user-ruth' && p.id !== 'p-1'));
  assert.equal((await create('luisa', 'p-2', 'COMPRAS LOCALES')).status, 409);
  assert.equal((await create('luisa', 'p-2', ' ')).status, 400);
  assert.equal((await create('luisa', 'p-2', { a: 1 })).status, 400);
  assert.equal((await create('ruth', 'p-3', 'Compras locales')).status, 200); // otra persona puede repetir el nombre
  assert.equal((await create('jorge', 'p-4', 'Sin permiso')).status, 403);

  assert.equal((await callAs('ruth', 'DELETE', '/processes/p-1')).status, 404);
  const before = (await state()).actions;
  for (const p of await own('luisa')) assert.equal((await callAs('luisa', 'DELETE', `/processes/${p.id}`)).status, 200);
  assert.deepEqual(await own('luisa'), []);
  assert.deepEqual((await state()).actions, before);
});

test('flujo completo: cada paso solo lo hace quien corresponde', async () => {
  // Luisa crea y envía; el servidor pone la autoría.
  const { folio } = (await callAs('luisa', 'POST', '/folios', { country: 'ECU', area: 'CO', actionTypeId: 'mejora' })).body;
  const base = plain(initialDataset().actions.find((a) => a.folio === 'ECU-SI-AM-26-005')!);
  const draft = {
    ...base, id: `action-${folio}`, folio, area: 'CO', country: 'ECU', actionType: 'mejora', status: 'borrador',
    createdByUserId: 'user-jorge', signatureRequests: [], sharedWith: [], recordVersion: '9.0',
  };
  const create = (who: string, action: object) =>
    callAs(who, 'PUT', `/actions/${(action as any).id}`, { action, baseVersion: null, summary: 'nueva' });
  assert.equal((await create('jorge', draft)).status, 403);
  assert.equal((await create('luisa', { ...draft, process: ' ' })).status, 400);
  assert.equal((await create('luisa', { ...draft, folio: 'ECU-CO-AM-26-999' })).status, 400);
  const created = await create('luisa', draft);
  assert.equal(created.status, 200);
  assert.equal(created.body.action.createdByUserId, 'user-luisa');
  assert.equal(created.body.action.recordVersion, '1.0');
  const { id } = draft;

  // Enviar exige la firma de la propuesta, y la firma exige el PIN.
  const toReview = (a: ImprovementAction) => {
    a.status = 'enviado_revision';
    a.signatureRequests!.push({ id: 'req-ana', stage: 'revision', userId: 'user-ana' } as any);
  };
  assert.equal((await edit('luisa', id, toReview)).status, 403);
  assert.equal((await sign('luisa', id, 'propuesta', { pin: '9999' })).status, 403);
  assert.equal((await sign('luisa', id, 'propuesta')).status, 200);
  // Una firma no se puede enviar como si fuera un cambio cualquiera.
  assert.equal((await edit('luisa', id, (a) => {
    a.section4.signature = { ...a.section1.signature!, stage: 'autorizacion', userId: 'user-jorge' };
  })).status, 403);
  assert.equal((await edit('luisa', id, toReview)).status, 200);

  // Revisión.
  const approve = (a: ImprovementAction) => { a.status = 'pendiente_autorizacion'; };
  assert.equal((await edit('luisa', id, approve)).status, 403);
  assert.equal((await edit('ana', id, approve)).status, 200);

  // Autorización: ni la proponente ni alguien sin el rol, aunque se le pida.
  const yes = { decision: 'SI', justification: 'Conviene' };
  assert.equal((await sign('luisa', id, 'autorizacion', yes)).status, 403);
  assert.equal((await edit('luisa', id, (a) => {
    a.signatureRequests!.push({ id: 'req-x', stage: 'autorizacion', userId: 'user-carlos' } as any);
  })).status, 400);
  assert.equal((await edit('luisa', id, (a) => { a.section4.decision = 'SI'; })).status, 403);
  assert.equal((await edit('luisa', id, (a) => { a.status = 'en_implementacion'; })).status, 403);
  assert.equal((await sign('jorge', id, 'autorizacion', { decision: 'SI' })).status, 400);
  const authorized = (await sign('jorge', id, 'autorizacion', yes)).body.action as ImprovementAction;
  assert.equal(authorized.status, 'en_implementacion');
  assert.equal(authorized.section4.signature!.userId, 'user-jorge');
  assert.match(authorized.section4.signature!.contentHash, /^[0-9a-f]{64}$/);

  // Autorizada, las secciones 1.0 a 4.0 quedan bloqueadas; cambiarlas exige una solicitud aprobada.
  assert.equal((await edit('luisa', id, (a) => { a.section1.description = 'Otra'; })).status, 403);
  assert.equal((await edit('luisa', id, (a) => {
    a.changeRequests.push({
      id: 'cr-9', affectedSection: '1.0 Descripción', previousValue: 'x', proposedValue: 'Texto nuevo', justification: 'y',
      status: 'aprobada',
    } as any);
  })).status, 200);
  assert.equal((await read(id)).action.changeRequests[0].status, 'pendiente');
  const resolve = (a: ImprovementAction) => { a.changeRequests[0].status = 'aprobada'; };
  assert.equal((await edit('luisa', id, resolve)).status, 403);
  assert.equal((await edit('jorge', id, resolve)).status, 200);
  const changed = (await read(id)).action;
  assert.equal(changed.section1.description, 'Texto nuevo');
  assert.equal(changed.recordVersion, '2.0');

  // Implementación: solo con el permiso, y el cierre exige actividades al 100%.
  assert.deepEqual(changed.section5.activities, []);
  assert.equal((await sign('admin', id, 'implementacion_cierre')).status, 403);
  assert.equal((await edit('admin', id, (a) => { a.section5.activities.push(activity('act-1')); })).status, 200);
  const finish = (a: ImprovementAction) => { a.section5.activities.forEach((t) => { t.progressPercentage = 100; }); };
  assert.equal((await edit('luisa', id, finish)).status, 403);
  assert.equal((await sign('admin', id, 'implementacion_cierre')).status, 403);
  assert.equal((await edit('admin', id, finish)).status, 200);
  assert.equal((await read(id)).action.section5.generalProgress, 100);
  assert.equal((await sign('admin', id, 'implementacion_cierre')).status, 200);
  assert.equal((await edit('admin', id, (a) => { a.section5.activities = []; })).status, 403);

  // Evaluación.
  assert.equal((await sign('admin', id, 'evaluacion_efectividad')).status, 403);
  assert.equal((await edit('admin', id, (a) => {
    a.status = 'en_evaluacion';
    a.section6 = { ...initialDataset().actions[0].section6!, verifierSignature: undefined, result: 'No efectiva' };
  })).status, 200);
  assert.equal((await sign('admin', id, 'evaluacion_efectividad')).body.action.status, 'no_efectiva');
  assert.equal((await read(id)).action.historyLogs.filter((h) => h.action.startsWith('Firma')).length, 4);
});

const activity = (id: string): any => ({
  id, consecutiveNumber: 1, activity: 'Actividad', description: '', responsible: 'Sistemas', plannedStartDate: '2026-01-05',
  plannedEndDate: '2026-01-20', progressPercentage: 0, status: 'pendiente', priority: 'Media', attachments: [], comments: [],
});
/** Crea un borrador de `type` como Luisa, con solo el título. */
const createBlank = async (type: string, docs: object = {}) => {
  const { folio } = (await callAs('luisa', 'POST', '/folios', { country: 'ECU', area: 'CO', actionTypeId: type })).body;
  const base = plain(initialDataset().actions.find((a) => a.folio === 'ECU-SI-AM-26-005')!);
  const action = {
    ...base, id: `action-${folio}`, folio, area: 'CO', country: 'ECU', actionType: type, status: 'borrador', customData: {},
    signatureRequests: [], sharedWith: [], section2: { ...base.section2, description: '' }, ...docs,
  };
  const send = (body: object) => callAs('luisa', 'PUT', `/actions/${action.id}`, { action: body, baseVersion: null, summary: 'nueva' });
  assert.equal((await send({ ...action, status: 'enviado_revision' })).status, 400);
  assert.equal((await send(action)).status, 200);
  return action.id;
};
const submit = (a: ImprovementAction) => {
  a.status = 'enviado_revision';
  if (!a.signatureRequests!.some((r) => r.stage === 'revision')) {
    a.signatureRequests!.push({ id: 'req-ana', stage: 'revision', userId: 'user-ana' } as any);
  }
};
const startWork = (a: ImprovementAction) => { a.status = 'en_implementacion'; };
const complete = (a: ImprovementAction) => { a.section5.activities.forEach((t) => { t.progressPercentage = 100; }); };

test('correctiva FR-GC-07: campos, firma del auditado, seguimientos y cierre sin autorización', async () => {
  const id = await createBlank('correctiva');
  assert.equal((await edit('luisa', id, (a) => { a.customData = { motivo: { x: 1 } }; })).status, 400);
  assert.equal((await edit('luisa', id, (a) => { a.customData = { auditadoUserId: 'user-nadie' }; })).status, 400);
  await sign('luisa', id, 'propuesta');
  const incomplete = await edit('luisa', id, submit);
  assert.equal(incomplete.status, 400);
  assert.match(incomplete.body.error ?? JSON.stringify(incomplete.body), /Motivo de la acción/);
  const data = {
    motivo: 'Auditoría interna', detectadoPor: 'Auditor externo', auditado: 'Nombre falso', auditadoUserId: 'user-carlos',
    correccionInmediata: 'Se separó el lote', fechaCorreccion: '2026-02-03', requiereAccion: 'SI',
  };
  assert.equal((await edit('luisa', id, (a) => { a.customData = data; })).status, 200);
  await sign('luisa', id, 'propuesta');
  assert.equal((await edit('luisa', id, submit)).status, 400); // falta la causa raíz
  assert.equal((await edit('luisa', id, (a) => { a.customData!.causaRaiz = 'Sin lista de control'; })).status, 200);
  await sign('luisa', id, 'propuesta');
  assert.equal((await sign('carlos', id, 'auditado')).status, 403); // aún no se envía
  assert.equal((await edit('luisa', id, submit)).status, 200);
  const sent = (await read(id)).action;
  assert.equal(sent.customData!.auditado, 'CARLOS ANDRÉS MENDOZA REYES');
  assert.ok(sent.signatureRequests!.some((r) => r.stage === 'auditado' && r.userId === 'user-carlos'));

  // Devuelta: se corrige, se firma otra vez y se reenvía.
  assert.equal((await edit('ana', id, (a) => {
    a.status = 'en_correccion';
    a.section4.returnHistory.push({ date: '', returnedBy: '', reason: 'Precisar' });
  })).status, 200);
  assert.equal((await edit('luisa', id, (a) => { a.section1.description = 'Más preciso'; })).status, 200);
  assert.equal((await edit('luisa', id, submit)).status, 403);
  await sign('luisa', id, 'propuesta');
  assert.equal((await edit('luisa', id, submit)).status, 200);

  assert.equal((await sign('luisa', id, 'auditado')).status, 403);
  assert.equal((await sign('carlos', id, 'auditado')).body.action.auditeeSignature.userId, 'user-carlos');
  assert.equal((await edit('ana', id, (a) => { a.status = 'pendiente_autorizacion'; })).status, 403);
  assert.equal((await edit('ana', id, startWork)).status, 200);

  // Seguimientos: en orden, una vez, con todos sus datos.
  const followUp = { description: 'Revisado en sitio', evidence: 'acta.pdf', complies: false };
  assert.equal((await sign('admin', id, 'seguimiento_2', { followUp })).status, 403);
  assert.equal((await sign('admin', id, 'seguimiento_1', { followUp: { description: 'x' } })).status, 400);
  assert.equal((await sign('carlos', id, 'seguimiento_1', { followUp })).status, 403);
  assert.equal((await edit('admin', id, (a) => { a.section5.activities.push(activity('act-2')); })).status, 200);
  assert.equal((await edit('admin', id, complete)).status, 200);
  assert.equal((await sign('admin', id, 'implementacion_cierre')).status, 200);
  const evaluate = (extra: object) => edit('admin', id, (a) => {
    a.status = 'en_evaluacion';
    a.section6 = { ...initialDataset().actions[0].section6!, verifierSignature: undefined, result: 'Efectiva', ...extra };
  });
  assert.equal((await evaluate({ nonConformityClosed: true })).status, 403); // falta un seguimiento
  assert.equal((await sign('admin', id, 'seguimiento_1', { followUp })).status, 200);
  assert.equal((await sign('admin', id, 'seguimiento_1', { followUp })).status, 403);
  assert.equal((await sign('admin', id, 'seguimiento_2', { followUp: { ...followUp, complies: true } })).status, 200);
  assert.equal((await evaluate({})).status, 400); // falta "No conformidad cerrada"
  assert.equal((await evaluate({ nonConformityClosed: true })).status, 200);
  assert.equal((await sign('admin', id, 'evaluacion_efectividad')).body.action.status, 'cerrada');
  const { action } = await read(id);
  assert.deepEqual(action.followUps!.map((f) => [f.position, f.complies, f.evidence, f.signature!.userId]),
    [[1, false, 'acta.pdf', 'user-admin'], [2, true, 'acta.pdf', 'user-admin']]);
  assert.equal(action.section6!.nonConformityClosed, true);
  assert.equal(action.section4.decision, null);
});

test('correctiva que no requiere acción: exige justificarlo y se cierra sin actividades', async () => {
  const id = await createBlank('correctiva');
  const data = {
    motivo: 'Queja', detectadoPor: 'Luisa', auditado: 'Proveedor', correccionInmediata: 'Cambio', fechaCorreccion: '2026-02-03',
    requiereAccion: 'NO',
  };
  await edit('luisa', id, (a) => { a.customData = data; });
  await sign('luisa', id, 'propuesta');
  assert.equal((await edit('luisa', id, submit)).status, 400);
  await edit('luisa', id, (a) => { a.customData!.justificacion = 'Caso aislado'; });
  await sign('luisa', id, 'propuesta');
  assert.equal((await edit('luisa', id, submit)).status, 200);
  assert.equal((await edit('ana', id, startWork)).status, 200);
  assert.equal((await sign('admin', id, 'implementacion_cierre')).status, 200);
});

test('preventiva FR-GC-25: la fila de la bitácora inicia el seguimiento', async () => {
  const id = await createBlank('preventiva');
  await sign('luisa', id, 'propuesta');
  assert.equal((await edit('luisa', id, submit)).status, 400);
  await edit('luisa', id, (a) => {
    a.section2.description = 'Capacitar al equipo';
    a.customData = { responsable: 'CARLOS ANDRÉS MENDOZA REYES', fechaInicio: '2026-03-01', fechaCompromiso: '2026-03-31' };
  });
  await sign('luisa', id, 'propuesta');
  assert.equal((await edit('luisa', id, submit)).status, 200);
  assert.equal((await edit('ana', id, startWork)).status, 200);
  const [task] = (await read(id)).action.section5.activities;
  assert.deepEqual([task.activity, task.responsible, task.plannedStartDate, task.plannedEndDate],
    ['Capacitar al equipo', 'CARLOS ANDRÉS MENDOZA REYES', '2026-03-01', '2026-03-31']);
  assert.equal((await edit('carlos', id, complete)).status, 200); // el responsable ya tiene acceso
});

test('editar una propuesta firmada obliga a firmarla de nuevo', async () => {
  const id = await seedAction('borrador-2', () => {});
  assert.equal((await sign('carlos', id, 'propuesta')).status, 200);
  assert.equal((await edit('maria', id, (a) => { a.section2.description = 'Cambio'; })).status, 200);
  assert.equal((await read(id)).action.section1.signature, undefined);
});

test('solo firma quien tiene el permiso y la revisión exige la propuesta firmada', async () => {
  const id = await seedAction('revision-1', (a) => {
    a.status = 'enviado_revision';
    a.section1.signature = undefined;
    a.signatureRequests = [{
      id: 'r-1', stage: 'propuesta', userId: 'user-ana', userName: 'x', userJobTitle: 'x', userDepartment: 'x',
      requestedByUserId: 'user-maria', requestedByUserName: 'x', requestedAt: new Date().toISOString(), status: 'pendiente',
    }];
  });
  // Que se le pida la firma no reemplaza al permiso.
  assert.equal((await sign('ana', id, 'propuesta')).status, 403);
  const approve = (a: ImprovementAction) => { a.status = 'pendiente_autorizacion'; };
  assert.equal((await edit('admin', id, approve)).status, 403);
  assert.equal((await sign('maria', id, 'propuesta')).status, 200);
  assert.equal((await edit('admin', id, approve)).status, 200);
  // Una firma no se puede simular en el historial.
  assert.equal((await edit('maria', id, (a) => {
    a.title = 'x';
    a.historyLogs.push({ date: '', userName: '', action: 'Firma Electrónica: Autorizado', details: '' });
  })).status, 403);
  const draft = await seedAction('borrador-6', () => {});
  assert.equal((await edit('maria', draft, (a) => {
    a.title = 'x';
    a.historyLogs.push({ date: '', userName: '', action: 'Firma Electrónica: Autorizado', details: '' });
  })).status, 400);
});

test('el acceso por nombre o departamento exige palabras completas', async () => {
  const { roles, areas, users, actions } = await state();
  const policy = new SnapshotPolicy(roles, areas);
  const luisa = users.find((u) => u.id === 'user-luisa')!;
  const action = plain(actions.find((a) => a.folio === 'ECU-SI-AM-26-005')!);
  Object.assign(action, { sharedWith: [], signatureRequests: [] });
  const canView = (responsible: string, user = luisa) => {
    action.section5.activities = [{ responsible } as any];
    return policy.getActionRelationForUser(action, user).canView;
  };
  assert.equal(canView('Luisa Paredes'), true);
  assert.equal(canView('a'), false);
  assert.equal(canView('Mariana', { ...luisa, name: 'ANA' }), false);
  // "Marketing" contiene "ti", pero no es Sistemas.
  assert.equal(canView('x', { ...luisa, department: 'Marketing', departmentCode: undefined }), false);
});

test('un observador no puede cambiar nada y se le puede retirar el acceso', async () => {
  const id = await seedAction('borrador-3', (a) => { a.sharedWith = []; });
  const share = (a: ImprovementAction) => { a.sharedWith!.push({ userId: 'user-luisa', userName: 'Falso' } as any); };
  assert.equal((await edit('luisa', id, share)).status, 403);
  assert.equal((await edit('carlos', id, share)).status, 200);
  assert.equal((await read(id)).action.sharedWith![0].userName, 'LUISA FERNANDA PAREDES MORÁN');
  assert.equal((await edit('luisa', id, (a) => { a.title = 'x'; })).status, 403);
  assert.equal((await edit('carlos', id, (a) => { a.sharedWith = []; })).status, 200);
  const visible = (await callAs('luisa', 'GET', '/state')).body.actions;
  assert.ok(!visible.some((a: ImprovementAction) => a.id === id));
});

test('repetir un cambio ya guardado no crea otra versión', async () => {
  const id = await seedAction('borrador-4', () => {});
  const before = await read(id);
  const res = await edit('carlos', id, () => {});
  assert.equal(res.status, 200);
  assert.equal(res.body.audit, null);
  assert.deepEqual(await read(id), before);
});

test('los PIN incorrectos se bloquean', async () => {
  const id = await seedAction('borrador-5', () => {});
  const statuses = [];
  for (let i = 0; i < 6; i++) statuses.push((await sign('maria', id, 'propuesta', { pin: '0001' })).status);
  assert.deepEqual(statuses, [403, 403, 403, 403, 403, 429]);
  assert.equal((await sign('maria', id, 'propuesta')).status, 429);
});

test('un usuario inactivado pierde el acceso de inmediato', async () => {
  const ana = (await state()).users.find((u) => u.id === 'user-ana')!;
  assert.equal((await call('PUT', '/users/user-ana', { ...ana, isActive: false })).status, 200);
  assert.equal((await callAs('ana', 'GET', '/state')).status, 401);
  assert.equal((await login('ana', ana.email, PASSWORD)).status, 401);
  assert.equal((await call('PUT', '/users/user-ana', ana)).status, 200);
});

test('salir invalida la sesión', async () => {
  assert.equal((await callAs('ana', 'POST', '/auth/logout', {})).status, 401); // ya la cerró la inactivación
  await login('ana', 'ana.gomez@carso.com', PASSWORD);
  assert.equal((await callAs('ana', 'POST', '/auth/logout', {})).status, 200);
  assert.equal((await callAs('ana', 'GET', '/state')).status, 401);
});

test('usuarios, roles, notificaciones y configuración se guardan', async () => {
  const { users, roles, notifications, documentInfo, folioConfig, sites } = await state();
  const user = { ...users[1], id: 'user-nuevo', email: 'nuevo@carso.com', roles: ['verifier', 'creator'] as any };
  assert.equal((await call('PUT', '/users/user-nuevo', user)).status, 200);
  assert.equal((await call('PUT', `/roles/${roles[1].id}`, { ...roles[1], permissions: ['ver_acciones'] })).status, 200);
  // Solo el destinatario puede marcarla como leída.
  const readPath = `/notifications/${notifications[0].id}/read`;
  await callAs(notifications[0].userId === 'user-jorge' ? 'ruth' : 'jorge', 'POST', readPath, {});
  assert.equal((await state()).notifications[0].isRead, false);
  await callAs(notifications[0].userId.replace('user-', ''), 'POST', readPath, {});
  await call('PUT', '/document-info', { ...documentInfo, title: 'Título' });
  await call('PUT', '/folio-config', { ...folioConfig, year: '27', previousYear: '26' });
  await call('PUT', `/sites/${sites[0].id}`, { ...sites[0], isActive: false });
  const now = await state();
  assert.deepEqual(now.users.at(-1), user);
  assert.deepEqual(now.roles[1].permissions, ['ver_acciones']);
  assert.equal(now.notifications[0].isRead, true);
  assert.equal(now.documentInfo.title, 'Título');
  assert.equal(now.folioConfig.year, '27');
  assert.equal(now.sites[0].isActive, false);
});

test('el restablecimiento demo está deshabilitado por defecto', async () => {
  assert.equal((await call('POST', '/demo-reset', {})).status, 403);
});

test('la importación del navegador carga los datos y no pisa una base con información', async () => {
  const { actions } = initialDataset();
  const data = datasetFromBrowserExport({ sgam_actions_v1: [actions[2]] });
  await assert.rejects(store.loadDataset(pool, data, false), /ya contiene información/);
  await store.loadDataset(pool, data, true);
  assert.deepEqual((await state()).actions.map((a) => a.folio), [actions[2].folio]);
  assert.throws(() => datasetFromBrowserExport({}), /no parece una exportación/);
});

test('migrar una base de la versión anterior elimina los PIN legibles', async () => {
  await pool.query("ALTER TABLE users ADD COLUMN pin VARCHAR(100) NOT NULL DEFAULT '1234'");
  await migrate();
  const [columns] = await pool.query<any[]>("SHOW COLUMNS FROM users LIKE 'pin'");
  assert.equal(columns.length, 0);
});

test('migrar cambia los códigos provisionales y agrega la columna, sin perder datos ni pisar otros códigos', async () => {
  const id = await seedAction('correctiva-previa', (a) => Object.assign(a, { actionType: 'correctiva', documentCode: 'FR-GC-28' }));
  await pool.query('ALTER TABLE action_evaluations DROP COLUMN non_conformity_closed');
  await pool.query("UPDATE action_types SET document_code = 'FR-GC-28', has_custom_template = FALSE WHERE id = 'correctiva'");
  await pool.query("UPDATE action_types SET document_code = 'FR-XX-01', has_custom_template = FALSE WHERE id = 'preventiva'");
  await migrate();
  await migrate();
  const { actionTypes } = await state();
  assert.equal(actionTypes.find((t) => t.id === 'correctiva')!.documentCode, 'FR-GC-07');
  assert.equal(actionTypes.find((t) => t.id === 'preventiva')!.documentCode, 'FR-XX-01');
  const { action } = await read(id);
  assert.deepEqual([action.documentCode, action.documentRevision], ['FR-GC-07', 'REV. 04']);
  assert.equal(action.section2.description, initialDataset().actions.find((a) => a.folio === 'ECU-SI-AM-26-005')!.section2.description);
});

test('migrar la lista global da a cada autor los procesos de sus acciones, una sola vez', async () => {
  await seedAction('proceso-previo', (a) => {
    Object.assign(a, { createdByUserId: 'user-luisa', process: 'Proceso previo' });
    a.section1.relatedProcesses = ['Proceso previo', 'PROCESO PREVIO', 'Otro previo'];
  });
  await seedAction('sin-autor', (a) => Object.assign(a, { createdByUserId: 'user-borrado', process: 'Huérfano' }));
  await pool.query('DROP TABLE user_processes');
  await migrate();
  const names = async () => (await state()).processes.filter((p) => p.userId === 'user-luisa').map((p) => p.name);
  assert.deepEqual(await names(), ['Proceso previo', 'Otro previo']);
  await pool.query("DELETE FROM user_processes WHERE name = 'Otro previo'");
  await migrate();
  assert.deepEqual(await names(), ['Proceso previo']);
  assert.equal((await read('proceso-previo')).action.process, 'Proceso previo');
});
