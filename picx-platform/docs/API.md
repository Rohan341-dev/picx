# picX API (v1)

Base URL (development): `http://localhost:8000/api/v1`
WebSocket base (development): `ws://localhost:8000/ws/v1`

## Conventions

- **Versioning** — URL path segment: `/api/v1/...`. Only `v1` is served;
  unknown versions return `404`.
- **Content type** — `application/json` for requests and responses.
- **Authentication** — `Authorization: Token <key>` issued by
  `/auth/login/` and `/auth/register/`. Unauthenticated requests to
  protected endpoints return `401`.
- **Errors** — a single stable envelope:

```json
{
  "error": {
    "code": "invalid_credentials",
    "details": "Incorrect username or password."
  }
}
```

`details` may also be an object mapping fields to message lists (used by
validation failures), e.g. `{"username": ["A user with that username already exists."]}`.

- **Pagination** — message history uses a `before` cursor (see below);
  other list endpoints use DRF page pagination:
  `{count, next, previous, results}`.

## Implemented endpoints

### `GET /health/`

Public liveness/readiness probe.

```json
{
  "status": "ok",
  "service": "picx-backend",
  "api_version": "v1",
  "checks": {"database": "ok", "redis": "ok"},
  "server_time": 1798785196.76
}
```

`200` when all checks pass, `503` (`status: "degraded"`) otherwise.

### `POST /auth/register/`

Public. Creates the account and returns a token.

Request:

```json
{"username": "alice", "email": "alice@example.com", "password": "correct-horse-battery"}
```

Rules (enforced by DRF + `PICX_MIN_PASSWORD_LENGTH`, mirrored in
`@picx/validation`):

- username: unique, 3–150 chars, `[\w.@+-]+`
- email: unique, valid format
- password: ≥ 10 chars, not all digits, not a common password

`201` response:

```json
{"token": "…", "user": {"id": "uuid", "username": "alice", "email": "…", "phone_number": "", "is_email_verified": false, "date_joined": "…"}}
```

`400` on validation errors (error envelope above).

### `POST /auth/login/`

Public. `{username, password}` → `200` with `{token, user}`.
`401` with `code: invalid_credentials` on failure.

### `POST /auth/logout/`

Authenticated. Deletes the caller's token. `204`.

### `GET /auth/me/`

Authenticated. Returns the current `UserDTO`.

### `PATCH /auth/me/`

Authenticated. Partial update of editable fields
(`username`, `email`, `phone_number`).

### `GET/POST /conversations/`

Authenticated.

- `GET` — conversations the caller actively participates in, newest
  first, each with its active `participants` (`user`, `username`,
  `joined_at`, `last_read_at`).
- `POST` — start (or fetch) a direct conversation:

```json
{"conversation_type": "direct", "username": "bob"}
```

`201` when created, `200` when an existing direct conversation with the
same user is returned (idempotent — no duplicates, even under
concurrency). `400` for self-conversations, unknown usernames, or
`conversation_type: "group"` (groups are not implemented yet).

### `GET /conversations/{id}/`

Authenticated participant only. Returns the conversation or `404`
(non-members always get `404`, never a existence leak).

### `GET /conversations/{id}/messages/`

Authenticated participant only. Returns message history **oldest-first**
with an `oldest_cursor` for further paging:

```json
{"results": [ … ], "oldest_cursor": "uuid"}
```

Optional `?before={message_id}` returns messages strictly older than the
given message (cursor from another conversation → `400`).

`MessageDTO` fields: `id`, `conversation`, `sender`, `sender_device`,
`client_message_id`, `kind`, `body`, `content_type`, `created_at`,
`edited_at`. When `content_type` is `application/vnd.picx.ciphertext`
the `body` is opaque ciphertext the server cannot read.

### `POST /conversations/{id}/messages/`

Authenticated participant only. Persist-then-broadcast: the message is
written first, then pushed to every connected participant socket on
`ws/v1/conversations/{id}/`.

```json
{
  "client_message_id": "client-generated-uuid",
  "kind": "text",
  "body": "…",
  "content_type": "application/vnd.picx.ciphertext",
  "sender_device": "optional-device-uuid"
}
```

- `client_message_id` is required and idempotent per sender: a repeat
  returns `200` with the original message (no duplicate row, no
  re-broadcast). Reusing an id from another conversation → `400`.
- `sender_device` must be one of the caller's registered devices → `400`
  otherwise.
- `201` on create, `200` on idempotent replay.

### `GET/POST /devices/`

Authenticated.

- `GET` — the caller's devices.
- `POST` — register (or update, keyed on `device_id`) a device:

```json
{
  "platform": "android",
  "device_id": "installation-uuid",
  "identity_key": "base64-public-identity-key",
  "registration_id": 42,
  "push_token": "…",
  "app_version": "1.0.0"
}
```

### `POST /devices/{id}/signed-prekey/`

Authenticated device owner only. `{key_id, public_key, signature}` —
upserts the signed prekey for that `key_id`.

### `GET/POST /devices/{id}/prekeys/`

Authenticated device owner only.

- `POST` — upload a batch of one-time prekeys:
  `{"keys": [{"key_id": 1, "public_key": "…"}, …]}` (≤ 100, unique
  `key_id`s; existing ids are not re-created). Returns
  `{created, remaining}`.
- `GET` — `{remaining}` unconsumed one-time prekeys.

### `GET /users/{username}/prekey-bundle/`

Authenticated; cannot fetch your own bundle (`400`), unknown user `404`,
user with no usable keys `404`. Returns **public material only**, per
device:

```json
{
  "username": "alice",
  "devices": [
    {
      "device_id": "uuid",
      "platform": "android",
      "identity_key": "…",
      "registration_id": 42,
      "signed_prekey": {"key_id": 1, "public_key": "…", "signature": "…"},
      "one_time_prekey": {"key_id": 10, "public_key": "…"}
    }
  ]
}
```

Each fetch atomically **consumes** one one-time prekey per device (they
are single-use); once exhausted `one_time_prekey` is `null`.

## WebSocket protocol

### `ws/v1/system/` (implemented)

No authentication required (connectivity heartbeat only). Messages are JSON
envelopes with a `type` field.

Server → client on connect:

```json
{"type": "hello", "service": "picx-backend", "protocol_version": 1, "server_time": 1798785196.76}
```

Client → server:

| Message                                        | Server reply                                   |
| ---------------------------------------------- | ---------------------------------------------- |
| `{"type":"ping","client_time":123.4}`          | `{"type":"pong","client_time":123.4,…}`        |
| `{"type":"server_info"}`                       | `{"type":"server_info","api_version":"v1",…}`  |

Anything else → `{"type":"error","code":"unknown_message_type",…}`.

Connections without a browser `Origin` header, or with an origin outside
`ALLOWED_HOSTS`, are rejected (403) by `AllowedHostsOriginValidator`.

### `ws/v1/conversations/{id}/?token=<auth-token>` (implemented)

Authenticated conversation channel. The DRF token is passed as a query
parameter; the origin check above applies as well. Close codes:

| Code   | Meaning                              |
| ------ | ------------------------------------ |
| `4400` | invalid conversation id              |
| `4401` | missing/invalid token                |
| `4403` | not an active participant            |

On connect the server sends:

```json
{"type": "chat.welcome", "conversation_id": "uuid", "user_id": "uuid"}
```

Client → server:

| Message | Behaviour |
| ------- | --------- |
| `{"type":"message.new","client_message_id":"…","body":"…","content_type":"…","sender_device":"…"}` | Persisted first; on success broadcast to all participants as `chat.message`. Repeat ids get `chat.message.duplicate` (no re-broadcast). Validation failures get `{"type":"error","code":"validation_error",…}`. |
| `{"type":"typing.start"}` / `{"type":"typing.stop"}` | Relayed to other participants as `chat.typing` (never echoed to sender). |
| `{"type":"receipt.update","last_read_at":"ISO-8601"}` | Persists the caller's `last_read_at`, then broadcasts `chat.receipt`. |
| `{"type":"ping"}` | `{"type":"pong","server_time":"…"}`. |

Server → client: `chat.welcome`, `chat.message`,
`chat.message.duplicate`, `chat.typing`, `chat.receipt`, `pong`,
`error`. Sender identity always comes from the authenticated socket —
client-supplied sender fields are ignored.

## Still not implemented

- `POST /contacts/`, `GET /contacts/` (address-book import)
- `GET/PATCH /privacy/` (settings UI; the `who_can_message` field is
  enforced server-side with its default `contacts` value)
- group conversations (`conversation_type: "group"` is rejected)
- attachments upload, notifications delivery

## Friends, discovery, blocking, reports

### `GET /users/search/?q=`

Authenticated. Username (exact/prefix/substring) and display-name search,
exact matches ranked first. Excludes self, suspended accounts and pairs
with a block in either direction. Results never contain email:

```json
{"results": [{"id": "uuid", "username": "bob", "display_name": "Bob",
  "avatar_url": "…", "friendship_status": "none"}]}
```

`friendship_status`: `none` | `request_sent` | `request_received` |
`friends` | `blocked` | `blocked_by_them` | `self`.
`avatar_url` honours the target's `avatar_visibility` privacy setting.

### `POST /friends/requests/`

`{"username": "bob"}` → `201` with the pending request. `400` for self,
already-friends, duplicate/reverse-pending requests or unavailable
accounts; `403` when blocked either way or the sender is restricted.

### `GET /friends/requests/received/` · `GET /friends/requests/sent/`

Paginated pending requests (newest first), each with full `sender` /
`recipient` public payloads.

### `POST /friends/requests/{id}/accept/` · `POST .../reject/`

Recipient only (`403` otherwise). Accept atomically creates the
symmetric `Friendship` (canonical id order) and cancels any reverse
pending request; repeats → `400`.

### `DELETE /friends/requests/{id}/`

Sender cancels a pending request.

### `GET /friends/` · `DELETE /friends/{user_id}/`

List friends (`{user, since}` entries) / remove the friendship (either
side; `404`-style `400` when not friends).

### `POST /blocks/` · `GET /blocks/` · `DELETE /blocks/{user_id}/`

Blocking (`{"username": "bob"}`) is idempotent-ish (`400` if already
blocked) and **dissolves** any friendship + pending requests between the
pair. Blocked users disappear from search, cannot send friend requests
and cannot open conversations with each other.

### `POST /reports/`

`{"username", "reason": spam|harassment|impersonation|scam|other,
"details"}` → `201` (`status: "open"`).

## Super Admin

Base: `/api/v1/admin/`. Every endpoint requires an administrative
**role** (seeded: `super_admin`, `moderator`, `support` — see
`docs/SECURITY.md`) plus the module permission, and returns the standard
error envelope (`403` without permission). All mutating actions are
written to `admin_activity_log`.

### `POST /admin/auth/login/`

Dedicated admin login. `{username, password, totp_code?}` →
`{token, admin: {id, username, roles, permissions, mfa_enabled}}`.
`401` with `code: invalid_credentials` for bad credentials **or**
non-admin accounts (no admin enumeration); `401` `code: mfa_required`
when MFA is enabled but no code supplied.

### `POST /admin/auth/mfa/setup/` · `POST /admin/auth/mfa/verify/`

Authenticated admins. Setup returns `{secret, otpauth_url}` (enables
nothing yet); verify `{code}` activates TOTP for future logins.

### `GET /admin/auth/me/`

Current admin session: roles + permission codenames.

### `GET /admin/dashboard/`

`dashboard.view` — totals, active/suspended/restricted accounts,
new registrations (7d), online users (Redis presence, 5-min TTL),
conversations, groups, pending reports, service health (db/redis).

### `GET /admin/accounts/` · `GET /admin/accounts/{id}/`

`accounts.view` — paginated; `?q=` searches username, display name and
(email only with `accounts.view_email`); `?status=` filters.
List rows carry `email: null` unless the admin holds
`accounts.view_email` (super_admin does; moderator/support do not).
Detail adds phone number, devices (platform/id/app version/last seen)
and `open_reports` — never message content.

### `POST /admin/accounts/{id}/{suspend|activate|restrict}/`

`accounts.manage` — sets account status. Suspend also deletes every auth
token (forced logout) and clears presence. Cannot target yourself; only
super administrators can modify accounts holding the `super_admin` role.

### `POST /admin/accounts/{id}/verify/`

`accounts.verify` — `{verified: true|false}` toggles email verification.

### `GET /admin/reports/` · `POST /admin/reports/{id}/`

`reports.view` / `reports.manage` — list (`?status=` filter) and transition
a report to `reviewing` | `resolved` | `dismissed`.

### `GET /admin/audit-logs/`

`audit.view` — append-only admin activity trail (`?action=`, `?actor=`
filters): actor, action, target, metadata, IP, timestamp.

## OpenAPI

`drf-spectacular` is installed; the schema endpoint will be exposed as
`/api/v1/schema/` once route coverage grows with the messaging phase.
