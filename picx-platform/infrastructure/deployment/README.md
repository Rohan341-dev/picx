# picX deployment

## What lives here

- `.env.production.example` — the full production environment contract.
  Copy it to `.env`, fill in real secrets, and keep it out of version control.

## Deployment options

### 1. Docker Compose (single host)

From `picx-platform/`:

```bash
cp infrastructure/deployment/.env.production.example .env
# edit .env — set DJANGO_SECRET_KEY, DB password, allowed hosts, CORS origins
docker compose -f infrastructure/docker/docker-compose.yml up -d --build
```

Services:

| Service  | Port | Notes                                      |
| -------- | ---- | ------------------------------------------ |
| postgres | 5432 | Data persisted in `picx-postgres-data`     |
| redis    | 6379 | Data persisted in `picx-redis-data`        |
| backend  | 8000 | ASGI (uvicorn) — HTTP + WebSockets         |
| web      | 3000 | Next.js production server                  |

The backend runs `manage.py migrate` on boot. The web app must be built with
the public API URL baked in (`NEXT_PUBLIC_API_URL` / `NEXT_PUBLIC_WS_URL`).

### 2. Native hosts (no Docker)

Run PostgreSQL 18 and Redis 8 as system services, create the `picx` role and
database (see `docs/DEVELOPMENT.md`), then:

```bash
# backend (ASGI, serves HTTP + WebSockets)
cd apps/backend
DJANGO_SETTINGS_MODULE=picx_backend.settings.production .venv/bin/python manage.py migrate
.venv/bin/uvicorn picx_backend.asgi:application --host 0.0.0.0 --port 8000 --workers 4

# web
pnpm --filter @picx/web build
pnpm --filter @picx/web start
```

## Production settings

`picx_backend.settings.production` refuses to boot when:

- `DJANGO_SECRET_KEY` is missing or still the development placeholder, or
- `DJANGO_ALLOWED_HOSTS` is empty.

It also enables HSTS, secure cookies, SSL redirect and X-Content-Type-Options.

## Reverse proxy requirements

Terminate TLS at the proxy and forward:

- `X-Forwarded-Proto: https`
- HTTP/2 to the backend for gRPC-free efficient multiplexing
- WebSocket upgrade (`Upgrade`, `Connection` headers) to port 8000

## Post-deploy checks

```bash
curl -fsS https://api.picx.example.com/api/v1/health/
# {"status":"ok","checks":{"database":"ok","redis":"ok"},...}
```

A `degraded` status with `database: error` or `redis: error` means the
dependency is unreachable — check credentials, network and service health
before touching the application.
