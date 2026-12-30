import fs from 'node:fs';
import { createPool, migrate } from './database';
import { issuePasswords, loadDataset } from './store';
import { datasetFromBrowserExport, initialDataset } from './dataset';
import { getDbConfig } from './config';

const USAGE = `Uso:
  npm run db:migrate                         Crea la base y las tablas
  npm run db:seed                            Carga los datos iniciales de demostración
  npm run db:password -- correo@empresa.com  Genera una contraseña temporal para ese usuario
  npm run db:password -- --all               Igual, para todos los que aún no tienen contraseña
  npm run db:import -- archivo.json          Importa la copia exportada del navegador
  npm run db:import -- archivo.json --replace  Igual, pero borra antes los datos existentes`;

async function main() {
  const [command, ...args] = process.argv.slice(2);
  const { database } = getDbConfig();

  if (command === 'migrate') {
    await migrate();
    console.log(`Tablas listas en la base "${database}".`);
    return;
  }

  if (command === 'password' && args.length > 0) {
    await migrate();
    const pool = createPool();
    try {
      const issued = await issuePasswords(pool, args.includes('--all') ? null : args);
      if (issued.length === 0) console.log('Todos los usuarios activos ya tienen contraseña.');
      for (const { email, password } of issued) console.log(`${email}  ${password}`);
      if (issued.length > 0) console.log('\nSon temporales: al entrar, cada persona crea su contraseña y su PIN de firma.');
    } finally {
      await pool.end();
    }
    return;
  }

  const file = args.find((a) => !a.startsWith('--'));
  if (command !== 'seed' && !(command === 'import' && file)) {
    console.error(USAGE);
    process.exitCode = 1;
    return;
  }

  const data = command === 'seed'
    ? initialDataset()
    : datasetFromBrowserExport(JSON.parse(fs.readFileSync(file!, 'utf8')));
  await migrate();
  const pool = createPool();
  try {
    await loadDataset(pool, data, command === 'import' && args.includes('--replace'));
    console.log(`Cargadas ${data.actions.length} acciones y ${data.users.length} usuarios en "${database}".`);
    console.log('Para poder entrar, genere las contraseñas temporales con "npm run db:password -- --all".');
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error(`Error: ${err?.message || err?.code || err}`);
  process.exitCode = 1;
});
