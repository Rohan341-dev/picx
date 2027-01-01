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

- **Pagination** — list endpoints (future) use DRF page pagination:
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

## Planned endpoints (not implemented yet)

These are contract placeholders for the messaging phase — they do **not**
exist today and no client should call them yet:

- `GET/POST /conversations/`, `GET /conversations/{id}/`
- `GET /conversations/{id}/messages/` (paginated history)
- `POST /conversations/{id}/messages/` (send; server persists, then
  broadcasts on `ws/v1/conversations/{id}/`)
- `POST /contacts/`, `GET /contacts/`
- `POST /devices/` (push token registration)
- `GET/PATCH /privacy/`

The corresponding DTOs already exist in `@picx/api-types`
(`ConversationDTO`, `MessageDTO`) so clients can be typed ahead of the
implementation, but the routes return 404 today.

## OpenAPI

`drf-spectacular` is installed; the schema endpoint will be exposed as
`/api/v1/schema/` once route coverage grows with the messaging phase.
