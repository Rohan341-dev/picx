# picX — Connect. Communicate. Together.

picX is a privacy-focused, cross-platform messaging platform: a **web app**,
**Android/iOS apps** and a **shared backend**, built as one TypeScript +
Python monorepo.

> **Status: foundation complete (Phase 1).** Accounts, authentication,
> health checks, the realtime transport skeleton and all three client
> shells are real and working. End-to-end encryption and full messaging
> are the next phase — see [`docs/ENCRYPTION.md`](docs/ENCRYPTION.md) for
> the honest current state.

## Repository structure

```
picx-platform/
├── apps/backend      Django 5.2 + DRF + Channels (ASGI, port 8000)
├── apps/web          Next.js 16 App Router client (port 3000)
├── apps/mobile       Expo SDK 58 client (Android / iOS / web)
├── packages/         @picx/{api-types,validation,shared-utils,design-tokens}
├── infrastructure/   Docker Compose + deployment runbook (Docker optional)
├── docs/             Architecture, API, database, security, encryption, …
└── scripts/          dev-backend / migrate / test-backend wrappers
```

## Quick start (native services, no Docker)

```bash
# Services
brew services start postgresql@18
brew services start redis

# Database (once)
psql -d postgres -c "CREATE ROLE picx LOGIN PASSWORD 'picx_dev_password' CREATEDB;"
createdb -O picx picx
createdb -O picx picx_test

# Environment
cp .env.example .env

# Backend
cd apps/backend
python3.12 -m venv .venv
.venv/bin/pip install -r requirements.txt
.venv/bin/python manage.py migrate
cd ../..

# JS workspace
pnpm install

# Run (three terminals)
pnpm dev:backend     # http://localhost:8000/api/v1/health/
pnpm dev:web         # http://localhost:3000
pnpm dev:mobile      # Metro
```

Full details: [`docs/DEVELOPMENT.md`](docs/DEVELOPMENT.md).

## Commands

| Command             | Purpose                                  |
| ------------------- | ---------------------------------------- |
| `pnpm dev:backend`  | Django dev server (HTTP + WebSockets)    |
| `pnpm dev:web`      | Next.js dev server                       |
| `pnpm dev:mobile`   | Expo dev server                          |
| `pnpm build:web`    | Production web build                     |
| `pnpm typecheck`    | TypeScript checks across the workspace   |
| `pnpm test:backend` | Django test suite                        |
| `pnpm migrate`      | Apply database migrations                |

## Documentation

| Document                                | Contents                                   |
| --------------------------------------- | ------------------------------------------ |
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md)   | System design, layout, request paths |
| [`docs/API.md`](docs/API.md)                     | v1 REST + WebSocket contract         |
| [`docs/DATABASE.md`](docs/DATABASE.md)           | Schema reference                     |
| [`docs/SECURITY.md`](docs/SECURITY.md)           | What is / isn't implemented          |
| [`docs/ENCRYPTION.md`](docs/ENCRYPTION.md)       | E2EE status and plan                 |
| [`docs/DEVELOPMENT.md`](docs/DEVELOPMENT.md)     | Local setup and workflows            |
| [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md)       | Production rollout                   |
| [`docs/CONTRIBUTING.md`](docs/CONTRIBUTING.md)   | PR and review standards              |

## Verified stack versions

| Component   | Version   |
| ----------- | --------- |
| Node.js     | 22.22.3   |
| pnpm        | 11.5.2    |
| Python      | 3.12.13   |
| Django      | 5.2.20    |
| DRF         | 3.18.3    |
| Channels    | 4.3.2     |
| PostgreSQL  | 18.3      |
| Redis       | 8.6.3     |
| Next.js     | 16.5.3    |
| Expo SDK    | 58.1.5    |

## License

See repository metadata; contribution rules in
[`docs/CONTRIBUTING.md`](docs/CONTRIBUTING.md).
