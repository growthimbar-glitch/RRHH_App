# Task Advance

## T-01 — Migrar SQLite a PostgreSQL ✅

- Estructura de monorepo creada (`apps/`, `services/`, `packages/`, `infrastructure/`, `.github/`)
- `auth.js` movido a `services/auth-service/src/` y reescrito para `pg` (async/await, placeholders `$1`, `RETURNING id`, `NOW()`)
- `better-sqlite3` eliminado del proyecto; reemplazado por `pg ^8.11.5`
- `services/auth-service/src/db.js` — módulo `pg.Pool` con `DATABASE_URL`
- `services/auth-service/migrations/001_init.sql` — schema `imb_auth` con tipos PostgreSQL nativos (`SERIAL`, `BOOLEAN`, `TIMESTAMPTZ`)
- `services/auth-service/scripts/migrate.js` — runner de migración (`npm run setup`)
- `services/auth-service/Dockerfile` — imagen `node:20-alpine`
- `infrastructure/docker-compose.yml` — stack dev: Postgres 16 + Redis 7 + RabbitMQ 3.13 + auth-service
- `infrastructure/docker-compose.prod.yml` — stack producción con vars de entorno
- `.env.example` actualizado con `DATABASE_URL`
- `.gitignore` creado (`*.db`, `node_modules/`, `.env`)

## T-02 — Reemplazar localStorage por cookies httpOnly ✅

- Frontend movido de `LaborAR-main/` (referencia) a `apps/web/` (lugar correcto en monorepo)
- `apps/web/app.js`: access token vive solo en memoria (`let accessToken`) — eliminado `sessionStorage.setItem/getItem/removeItem`
- `apps/web/app.js`: `AUTH_URL` corregido `:3002` → `:3001`, `AUTH_ENABLED` → `true`
- `apps/web/app.js`: `handleGoogleCallback` reescrito — ya no lee token del hash URL; hace silent refresh via cookie httpOnly
- `apps/web/app.js`: expone `window.getAccessToken = loadToken` para módulos externos
- `apps/web/modulos.js`: 3 `localStorage.getItem('token')` → `window.getAccessToken()` + URLs corregidas a `:3001`
- `services/auth-service/src/auth.js`: Google OAuth callback ya no incluye token en la URL de redirect
