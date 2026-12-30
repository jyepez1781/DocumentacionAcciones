# SGAD · Sistema de Gestión de Acciones Documental

Aplicación React con un servidor Express que guarda los datos en MySQL 8 (o MariaDB 10.5+).

## Abrirla con Docker, sin descargar el proyecto

Solo requiere Docker Desktop abierto. Docker toma el código de GitHub y crea también la base MySQL.
En Windows, en PowerShell (en Mac o Linux escriba `curl` en lugar de `curl.exe`):

1. Construya e inicie la aplicación:

   ```
   curl.exe -fsSL https://raw.githubusercontent.com/jyepez1781/DocumentacionAcciones/main/compose.yaml | docker compose -f - up -d --build
   ```

2. Solo la primera vez, cargue los datos de demostración y genere las contraseñas temporales, que se muestran una
   sola vez:

   ```
   docker exec sgad-app npm run db:seed
   docker exec sgad-app npm run db:password -- --all
   ```

3. Abra http://localhost:3000 y entre con uno de los correos y su contraseña temporal.

- **Actualizar** a lo último de GitHub: repita el paso 1. Los datos se conservan.
- **Detener:** `docker stop sgad-app sgad-db`. **Volver a abrir:** `docker start sgad-db sgad-app`.
- Los datos quedan en el volumen `sgad_datos` de Docker; si lo elimina, se pierden.

## Puesta en marcha sin Docker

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
6. Genere las contraseñas temporales con `npm run db:password -- --all`. Se muestran una sola vez.
7. Inicie con `npm run dev` y abra http://localhost:3000. En el primer ingreso cada persona crea su
   contraseña y su PIN de firma.

En producción: `npm run build` y luego `npm start`.

## Cuentas y permisos

- Se entra con el correo y la contraseña. La sesión dura 12 horas.
- El servidor valida cada cambio con las mismas reglas que usa la pantalla (`src/services/accessPolicy.ts`) y
  entrega a cada usuario solo las acciones que puede ver.
- Las firmas las genera el servidor después de comprobar el PIN. Nadie puede ver las contraseñas ni los PIN:
  se guardan como hash.
- Para firmar la revisión, la autorización, el cierre o la evaluación hace falta el permiso del rol. Pedirle la
  firma a alguien le da acceso a la acción, pero no ese permiso.
- **Contraseña olvidada:** un administrador genera una temporal en Configuración > Usuarios. Si nadie puede
  entrar, ejecute `npm run db:password -- correo@empresa.com` en el servidor.
- Tras 8 contraseñas o 5 PIN incorrectos hay que esperar 15 minutos, aunque se reinicie el servidor. Generar una
  contraseña temporal levanta el bloqueo de ingreso.
- Las contraseñas temporales vencen a los 7 días.
- La propuesta debe estar firmada para que el revisor pueda aprobarla. Quien solicita un cambio no puede aprobarlo,
  salvo un administrador.
- La pista de auditoría registra también los ingresos, los bloqueos, los cambios de contraseña o PIN y los cambios de
  configuración.

Si ya tenía la base creada, ejecute de nuevo `npm run db:migrate`: agrega las tablas de cuentas y **elimina los
PIN anteriores**, que se guardaban legibles.

### Usarla en red

Ponga un proxy con HTTPS (por ejemplo Nginx o Caddy) delante de `npm start` y configure `COOKIE_SECURE="true"` y
`TRUST_PROXY="1"`. Sin HTTPS las contraseñas viajan legibles por la red.

## Cambio de año de los folios

El 1 de enero, a la medianoche de Ecuador, la foliación pasa sola al año nuevo: se copia la configuración, los
secuenciales empiezan en 0 y el año anterior queda en el historial de Configuración > Secuencia de Folios. Si la
aplicación estaba apagada, el cambio se hace al volver a usarla. Queda registrado en la auditoría.

Si ya tenía la base creada, ejecute `npm run db:migrate` (con Docker se ejecuta solo al iniciar).

## Procesos

Cada persona con permiso para crear acciones crea sus procesos en el formulario de la acción y solo ve los suyos; no
son una configuración general. Quitar uno de la lista no cambia las acciones que ya lo usan.

Al actualizar, `npm run db:migrate` da a cada persona los procesos de las acciones que creó. La lista global anterior
queda guardada en la tabla `processes`, sin uso.

## Formatos de cada tipo de acción

| Tipo | Formato | Recorrido |
| --- | --- | --- |
| Mejora | FR-GC-26 | firma, revisión, autorización Sí/No, implementación, evaluación |
| Preventiva | FR-GC-25, bitácora | firma, revisión, implementación, evaluación de eficacia |
| Correctiva | FR-GC-07 | firma de quien detectó, revisión, firma del auditado, implementación, uno o dos seguimientos, cierre |

Los campos de cada formato y lo que falta para enviarlo a revisión se definen en `src/services/actionFormats.ts`.
`npm run db:migrate` cambia los códigos provisionales FR-GC-27 y FR-GC-28 por los de los formatos, también en las
acciones ya registradas. El resto de sus datos no cambia.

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
- `server/auth.ts`: contraseñas, PIN y sesiones.
- `server/actionRules.ts`: qué cambios de una acción se aceptan y cómo se firma.
- `src/services/db.ts`: copia en memoria que usan las pantallas y envío de cambios a la API.

`npm test` usa una base aparte, `<DB_NAME>_test`, que crea y elimina; el usuario de MySQL necesita permiso sobre ella.

## Limitaciones conocidas

- Un administrador puede generar una contraseña temporal de otra persona y, con ella, cambiarle el PIN y firmar en
  su nombre. No se puede impedir sin otro medio de verificación, pero cada paso queda en la auditoría.
- La auditoría está protegida dentro de la aplicación, no frente a quien tenga acceso directo a MySQL.
- Los adjuntos guardan solo su nombre y tamaño, no el archivo.
