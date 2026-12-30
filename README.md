# SGAD · Sistema de Gestión de Acciones Documental

Aplicación React con un servidor Express que guarda los datos en MySQL 8 (o MariaDB 10.5+).

## Puesta en marcha

Requiere Node.js 20.11 o superior y un servidor MySQL.

1. Instale las dependencias: `npm install` (o `bun install`).
2. Cree un usuario en MySQL:

   ```sql
   CREATE DATABASE sgad CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
   CREATE USER 'sgad'@'localhost' IDENTIFIED BY 'una-clave-segura';
   GRANT ALL PRIVILEGES ON sgad.* TO 'sgad'@'localhost';
   ```

3. Copie `.env.example` como `.env` y complete los datos `DB_*`.
4. Cree las tablas con `npm run db:migrate`.
5. Cargue los datos: `npm run db:seed` para los de demostración, o la importación descrita abajo.
6. Inicie con `npm run dev` y abra http://localhost:3000.

En producción: `npm run build` y luego `npm start`.

## Traer los datos de la versión anterior

La versión anterior guardaba todo en el navegador (localStorage). Para llevar esos datos a MySQL:

1. Abra la aplicación en la misma dirección y el mismo navegador que usaba antes.
2. En la consola del navegador (F12) ejecute:

   ```js
   const datos = Object.fromEntries(Object.entries(localStorage)
     .filter(([k]) => k.startsWith('sgam_') && k !== 'sgam_current_user_v1')
     .map(([k, v]) => [k, JSON.parse(v)]));
   const a = document.createElement('a');
   a.href = URL.createObjectURL(new Blob([JSON.stringify(datos)]));
   a.download = 'sgad-export.json';
   a.click();
   ```

3. Ejecute `npm run db:import -- sgad-export.json`.

Si la base ya tiene información, el comando se detiene sin cambiar nada. Con `--replace` **borra todo** lo
existente antes de importar.

## Estructura

- `server/schema.sql`: tablas.
- `server/store.ts` y `server/actionStore.ts`: lectura y escritura en MySQL.
- `server/app.ts`: API (`/api/...`).
- `src/services/db.ts`: copia en memoria que usan las pantallas y envío de cambios a la API.

`npm test` usa una base aparte, `<DB_NAME>_test`, que crea y elimina; el usuario de MySQL necesita permiso sobre ella.

## Limitaciones conocidas

- **No hay inicio de sesión.** Cualquiera que llegue al servidor puede elegir usuario, leer los PIN y cambiar datos.
  Los permisos y reglas de firma se validan en el navegador, no en el servidor.
- Los adjuntos guardan solo su nombre y tamaño, no el archivo.
- Una notificación dirigida a todos se marca como leída para todos a la vez.
