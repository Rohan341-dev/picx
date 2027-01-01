# picX Development Guide

## Prerequisites

| Tool     | Version used        | Notes                                    |
| -------- | ------------------- | ---------------------------------------- |
| Node.js  | 22.22.3             | `>= 22` required                         |
| pnpm     | 11.5.2              | pinned via `packageManager`              |
| Python   | 3.12.x              | 3.15 is **not** supported by this Django stack yet |
| PostgreSQL | 18.x              | native service, databases `picx`, `picx_test` |
| Redis    | 8.x                 | native service                           |

Docker is **optional** — Compose files exist in `infrastructure/docker/`
for those who want them, but the native services above are the default
local path.

## One-time setup

```bash
# 1. Services (Homebrew)
brew services start postgresql@18
brew services start redis
redis-cli ping          # expect PONG
pg_isready              # expect "accepting connections"

# 2. Database role + databases (once)
psql -d postgres -c "CREATE ROLE picx LOGIN PASSWORD 'picx_dev_password' CREATEDB;"
createdb -O picx picx
createdb -O picx picx_test

# 3. Environment
cd picx-platform
cp .env.example .env    # then edit values as needed

# 4. Backend virtualenv (Python 3.12)
cd apps/backend
python3.12 -m venv .venv
.venv/bin/pip install -r requirements.txt
.venv/bin/python manage.py migrate
cd ../..

# 5. JS workspace
pnpm install
```

## Running everything

Three terminals (or your process manager of choice):

```bash
# Terminal 1 — backend (ASGI: HTTP + WebSockets on :8000)
pnpm dev:backend

# Terminal 2 — web (:3000)
pnpm dev:web

# Terminal 3 — mobile (Metro; press i / a for simulators)
pnpm dev:mobile
```

Verify:

```bash
curl http://localhost:8000/api/v1/health/
# {"status":"ok","checks":{"database":"ok","redis":"ok"},...}
```

Web and mobile read `NEXT_PUBLIC_API_URL` / `EXPO_PUBLIC_API_URL` from
`picx-platform/.env` (defaults target `http://localhost:8000/api/v1`).

## Commands

| Command                  | What it does                                  |
| ------------------------ | --------------------------------------------- |
| `pnpm dev:backend`       | Django dev server (daphne ASGI) on :8000      |
| `pnpm dev:web`           | `next dev` on :3000                           |
| `pnpm dev:mobile`        | `expo start` (Metro)                          |
| `pnpm build:web`         | Production Next.js build                      |
| `pnpm typecheck`         | `tsc --noEmit` across every workspace project |
| `pnpm test:backend`      | Django test suite                             |
| `pnpm migrate`           | Apply backend migrations                      |

Backend-only equivalents:

```bash
cd apps/backend
.venv/bin/python manage.py check
.venv/bin/python manage.py makemigrations
.venv/bin/python manage.py test
.venv/bin/python manage.py runserver   # ASGI via daphne
```

## Settings modules

| Module                              | Use                                        |
| ----------------------------------- | ------------------------------------------ |
| `picx_backend.settings.development` | default for `manage.py` / local dev        |
| `picx_backend.settings.production`  | requires real `DJANGO_SECRET_KEY` + hosts  |

Override with `DJANGO_SETTINGS_MODULE=...`.

## Environment variables

The full contract is documented in `picx-platform/.env.example`.
Never commit `.env`.

Notable ones:

- `PICX_DB_*` — PostgreSQL connection
- `PICX_REDIS_URL`, `PICX_CHANNEL_LAYER` — set `PICX_CHANNEL_LAYER=memory`
  to run without Redis (used by some tests)
- `PICX_CORS_ALLOWED_ORIGINS` — web dev origins
- `NEXT_PUBLIC_API_URL`, `EXPO_PUBLIC_API_URL` — client API bases

## Project conventions

- Business logic lives in its domain app (`apps/*`), never in
  `picx_backend/` (project-level wiring only) or in a single mega-app.
- All external HTTP surface is under `/api/v1/`; WebSockets under `/ws/v1/`.
- Shared TypeScript contracts go in `packages/` — web and mobile must not
  define duplicate DTOs.
- Client validation lives in `@picx/validation` and must mirror backend
  rules.
- No placeholder UI, no fake APIs, no hardcoded demo data.

## Troubleshooting

- **`redis-cli ping` fails with `setsockopt ... Invalid argument`**
  — the server is not running; `brew services start redis`.
- **`database "sonukumaryadav" does not exist`**
  — `psql` needs `-d postgres` (there is no database named after your OS
  user).
- **WebSocket 404 in tests**
  - make sure `daphne` is installed and first in `INSTALLED_APPS` so
    `runserver` speaks ASGI.
- **`Application labels aren't unique`**
  - the `messages` app label must stay `picx_messages` (see
    `apps/messages/apps.py`).
- **Expo cannot resolve a workspace package**
  - `.npmrc` sets `node-linker=hoisted`; re-run `pnpm install` after
    adding packages.
