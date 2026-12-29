import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import type { Pool } from 'mysql2/promise';
import './config'; // carga .env antes de elegir la base de pruebas

// Las pruebas borran su base: siempre usan una aparte, terminada en _test.
process.env.DB_NAME = `${process.env.DB_NAME || 'sgad'}_test`;

import { createPool, migrate } from './database';
import { createApp } from './app';
import { datasetFromBrowserExport, initialDataset } from './dataset';
import * as store from './store';

const plain = <T>(value: T): T => JSON.parse(JSON.stringify(value));
let pool: Pool;
let server: Server;
let url: string;

const call = async (method: string, path: string, body?: unknown) => {
  const res = await fetch(`${url}/api${path}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, body: (await res.json()) as any };
};
const state = async () => plain((await store.loadState(pool))!);

before(async () => {
  await migrate();
  pool = createPool();
  await store.loadDataset(pool, initialDataset(), true);
  server = createApp(pool, { allowDemoReset: false }).listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

after(async () => {
  server?.close();
  await pool?.query('DROP DATABASE ??', [process.env.DB_NAME]);
  await pool?.end();
});

test('los datos iniciales se recuperan idénticos', async () => {
  const expected = plain(initialDataset());
  const { versions, ...actual } = await state();
  assert.equal(Object.keys(versions).length, expected.actions.length);
  // La lectura siempre incluye estas listas, aunque el original las omitiera vacías.
  for (const action of expected.actions) {
    action.sharedWith ??= [];
    action.signatureRequests ??= [];
  }
  for (const list of [expected.notifications, actual.notifications]) {
    list.forEach((n) => { n.createdAt = ''; });
  }
  assert.deepEqual(actual, expected);
});

test('una edición guarda todas las secciones y queda auditada', async () => {
  const before = await state();
  const action = before.actions[0];
  action.section1.description = 'Descripción con tildes, ñ y emoji ✅';
  action.section5.activities[0].comments.push({
    id: 'c-x', author: 'Ana', text: 'Nuevo', createdAt: '2026-08-01T10:00:00.123Z',
  });
  action.changeRequests.push({
    id: 'cr-1', actionId: action.id, affectedSection: '1.0', previousValue: 'a', proposedValue: 'b',
    justification: 'c', requesterId: 'user-ana', requesterName: 'Ana', requestedAt: '2026-08-01T10:00:00.000Z',
    status: 'pendiente',
  });
  const res = await call('PUT', `/actions/${action.id}`, {
    action, baseVersion: before.versions[action.id], userId: 'user-ana', summary: 'Edición de prueba',
  });
  assert.equal(res.status, 200);
  const current = await state();
  assert.deepEqual(current.actions[0], action);
  assert.equal(current.versions[action.id], res.body.version);
  assert.equal(current.auditLogs[0].details, 'Edición de prueba');
  assert.equal(current.auditLogs[0].userRole, 'reviewer');
});

test('dos ediciones simultáneas: la segunda se rechaza y no cambia nada', async () => {
  const { actions, versions } = await state();
  const action = actions[1];
  const save = (title: string) => call('PUT', `/actions/${action.id}`, {
    action: { ...action, title }, baseVersion: versions[action.id], userId: 'user-ana', summary: title,
  });
  const results = await Promise.all([save('A'), save('B')]);
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
  const winner = results[0].status === 200 ? 'A' : 'B';
  assert.equal((await state()).actions[1].title, winner);
});

test('un dato inválido revierte toda la operación', async () => {
  const { actions, versions, auditLogs } = await state();
  const action = plain(actions[0]);
  action.title = 'No debe quedar';
  action.section5.activities[0].status = 'x'.repeat(200) as any;
  const res = await call('PUT', `/actions/${action.id}`, {
    action, baseVersion: versions[action.id], userId: 'user-ana', summary: 'x',
  });
  assert.equal(res.status, 400);
  const current = await state();
  assert.deepEqual(current.actions[0], actions[0]);
  assert.equal(current.auditLogs.length, auditLogs.length);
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

test('solo se eliminan borradores', async () => {
  const { actions } = await state();
  const closed = await call('DELETE', `/actions/${actions[0].id}`, { userId: 'user-ruth' });
  assert.equal(closed.status, 409);
  const draft = { ...actions[0], id: 'action-borrador', folio: 'BORRADOR-1', status: 'borrador' as const };
  const created = await call('PUT', `/actions/${draft.id}`, { action: draft, baseVersion: null, userId: 'user-ruth', summary: 'x' });
  assert.equal(created.status, 200);
  assert.equal((await call('DELETE', `/actions/${draft.id}`, { userId: 'user-ruth' })).status, 200);
  assert.equal((await state()).actions.length, actions.length);
});

test('las áreas exigen abreviatura única y conservan su secuencial al renombrarse', async () => {
  const area = (await state()).areas.find((a) => a.code === 'TH')!;
  assert.equal((await call('PUT', `/areas/${area.id}`, { ...area, code: 'SI' })).status, 409);
  assert.equal((await call('PUT', `/areas/${area.id}`, { ...area, code: 'RH' })).status, 200);
  const { folioConfig } = await state();
  assert.equal(folioConfig.areaSequences.RH, 3);
  assert.equal(folioConfig.areaSequences.TH, undefined);
});

test('usuarios, roles, notificaciones y configuración se guardan', async () => {
  const { users, roles, notifications, documentInfo, folioConfig, processes } = await state();
  const user = { ...users[1], id: 'user-nuevo', roles: ['verifier', 'creator'] as any };
  assert.equal((await call('PUT', '/users/user-nuevo', user)).status, 200);
  assert.equal((await call('PUT', `/roles/${roles[1].id}`, { ...roles[1], permissions: ['ver_acciones'] })).status, 200);
  await call('POST', `/notifications/${notifications[0].id}/read`, {});
  await call('PUT', '/document-info', { ...documentInfo, title: 'Título' });
  await call('PUT', '/folio-config', { ...folioConfig, year: '27' });
  await call('PUT', `/processes/${processes[0].id}`, { ...processes[0], isActive: false });
  const now = await state();
  assert.deepEqual(now.users.at(-1), user);
  assert.deepEqual(now.roles[1].permissions, ['ver_acciones']);
  assert.equal(now.notifications[0].isRead, true);
  assert.equal(now.documentInfo.title, 'Título');
  assert.equal(now.folioConfig.year, '27');
  assert.equal(now.processes[0].isActive, false);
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
