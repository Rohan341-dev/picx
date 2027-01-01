# picX Architecture

## Overview

picX is a privacy-focused messaging platform delivered as three clients over
one versioned API:

| Client   | Stack                                              | Location          |
| -------- | -------------------------------------------------- | ----------------- |
| Web      | Next.js 16 (App Router), React 19, Tailwind CSS 4  | `apps/web`        |
| Mobile   | Expo SDK 58, React Native 0.88, expo-router        | `apps/mobile`     |
| Backend  | Django 5.2, DRF, Django Channels 4, PostgreSQL 18  | `apps/backend`    |

Shared contracts live in `packages/` and are consumed by web and mobile as
workspace TypeScript packages (no build step — source-level exports).

## Repository layout

```
picx-platform/
├── apps/
│   ├── backend/          Django project (ASGI) + 13 domain apps
│   ├── web/              Next.js web client
│   └── mobile/           Expo mobile client (Android/iOS/web)
├── packages/
│   ├── api-types/        Request/response + WebSocket DTOs
│   ├── validation/       Zod schemas mirroring backend rules
│   ├── shared-utils/     Pure helpers (formatting, initials, cx)
│   └── design-tokens/    Brand colors, spacing, radii, typography
├── infrastructure/
│   ├── docker/           Compose file + Dockerfiles (optional locally)
│   └── deployment/       Production env template + runbook
├── docs/                 Architecture, API, database, security, …
└── scripts/              dev-backend / migrate / test-backend wrappers
```

## Backend structure

The Django project is `picx_backend` (settings, urls, asgi, routing,
consumers, health). Business logic is split across domain apps — no single
"god app":

| App             | Owns                                                     |
| --------------- | -------------------------------------------------------- |
| `accounts`      | Custom UUID `User` model (incl. `status` lifecycle)    |
| `authentication`| Register / login / logout / me endpoints, token issuance |
| `profiles`      | Display profile; creates Profile+PrivacySetting on signup|
| `contacts`      | Per-user contact lists                                   |
| `friends`       | Discovery, friend requests, friendships, blocks, reports |
| `conversations` | Conversation containers + participants                   |
| `messages`      | Message rows (sender, client id, body)                   |
| `attachments`   | Object-storage references for media                      |
| `groups`        | Group profiles and membership roles                      |
| `notifications` | In-app notification rows                                 |
| `devices`       | Device registration / push tokens                        |
| `privacy`       | Visibility/message settings and block list               |
| `adminpanel`    | Super Admin roles, permissions, MFA, dashboard, audit log |

Cross-app references use explicit FKs (`"conversations.Conversation"` etc.).
The `messages` app registers app label `picx_messages` to avoid colliding
with `django.contrib.messages`; the table name remains `messages_message`.

## Request paths

```
Browser / mobile app
        │  HTTPS (prod) / HTTP (dev)
        ▼
┌─────────────────────────────┐
│  Next.js web (port 3000)    │  fetch wrapper → NEXT_PUBLIC_API_URL
│  Expo app (Metro)           │  fetch wrapper → EXPO_PUBLIC_API_URL
└──────────────┬──────────────┘
               ▼
┌─────────────────────────────┐
│  Django (ASGI, port 8000)   │
│  /api/v1/...   REST (DRF)   │  URL-path versioning, Token auth
│  /ws/v1/...    WebSockets   │  Channels + Redis channel layer
└──────┬──────────────┬───────┘
       ▼              ▼
 PostgreSQL 18      Redis 8
 (durable state)    (channel layer, ephemeral)
```

- REST responses are persisted **before** any realtime fan-out: message
  creation writes to PostgreSQL inside a transaction, then fans out on the
  channel layer (`apps/messages/services.py` is the single write path used
  by both REST and WebSocket).
- WebSockets terminate on the same ASGI app (`ProtocolTypeRouter`), so a
  single process serves HTTP and WS.

## Realtime layer (current state)

`picx_backend.asgi` routes:

- `ws/v1/system/` → `SystemConsumer`: `hello` on connect, `ping`/`pong`
  heartbeat, `server_info`. Origin-checked via `AllowedHostsOriginValidator`.
- `ws/v1/conversations/{id}/` → `ConversationConsumer` (in the `messages`
  app): token-authenticated (`?token=`), participant-only (4401/4403 close
  codes). Handles `message.new` (persist → group broadcast as
  `chat.message`, idempotent on `client_message_id`), `typing.*` and
  `receipt.update` (persists `last_read_at`, broadcasts `chat.receipt`).
  Fan-out group: `conversation.{uuid}` via the Redis channel layer.

Sender identity always comes from the authenticated socket; the REST and
WS paths share `apps/messages/services.create_message`.

## Configuration

Everything is environment-driven (`.env` loaded from `picx-platform/.env`).
See `.env.example` for the full contract. Settings modules:

- `picx_backend.settings.base` — shared defaults
- `…development` — DEBUG on, console email, browsable API
- `…production` — refuses dev secrets, HSTS/secure cookies, S3 storage when
  `PICX_S3_BUCKET` is set

## Why these choices

- **Django + Channels** — batteries-included auth/admin/ORM with a mature
  ASGI realtime story; one language for the whole backend.
- **DRF + URL-path versioning** (`/api/v1/`) — explicit, cacheable,
  easy to keep web/mobile contracts identical.
- **PostgreSQL** — relational integrity for users, conversations,
  participants; JSONB available for notification payloads.
- **Redis channel layer** — horizontal fan-out for WebSocket consumers.
- **pnpm workspaces** — single lockfile, shared TypeScript contracts that
  cannot drift between web and mobile.
- **Zod in `@picx/validation`** — client-side validation that mirrors the
  backend rules instead of inventing separate ones.
