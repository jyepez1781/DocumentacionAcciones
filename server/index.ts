import path from 'node:path';
import express from 'express';
import { createApp } from './app';
import { serverConfig } from './config';
import { createPool } from './database';

const isProduction = process.argv.includes('--production');
const root = path.resolve(import.meta.dirname, '..');
const app = createApp(createPool(), serverConfig);

if (isProduction) {
  const dist = path.join(root, 'dist');
  app.use(express.static(dist));
  app.get('*', (_req, res) => res.sendFile(path.join(dist, 'index.html')));
} else {
  const { createServer } = await import('vite');
  const vite = await createServer({ root, server: { middlewareMode: true }, appType: 'spa' });
  app.use(vite.middlewares);
}

app.listen(serverConfig.port, serverConfig.host, () => {
  console.log(`SGAD disponible en http://${serverConfig.host}:${serverConfig.port}`);
});
