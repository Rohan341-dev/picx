# picX Security

Status: **foundation stage.** This document describes what is implemented
today and what is explicitly not. No security claim is made beyond what is
listed here, and nothing in this repository should be described as
"encrypted" or "secure" until the items under *Not yet implemented* are
done and reviewed.

## Implemented

### Secrets and configuration

- All configuration comes from environment variables; `.env` is gitignored
  (root `.gitignore` covers `.env`, `.env.*`, `!.env.example`).
- `picx_backend.settings.production` **refuses to boot** when
  `DJANGO_SECRET_KEY` is missing or still the development placeholder, or
  when `DJANGO_ALLOWED_HOSTS` is empty.
- The development fallback key is clearly marked and triggers a
  `RuntimeWarning` at startup.
- Secrets are never written to logs (logging config records message text
  only; no request bodies or tokens are logged).

### Authentication

- DRF `TokenAuthentication` over `/api/v1/auth/*`; tokens are random,
  stored server-side (`authtoken_token`), and revocable — logout deletes
  the row.
- Passwords hashed by Django's default PBKDF2 (with salting); password
  policy: min 10 chars, not numeric, common-password and
  user-attribute-similarity checks.
- Login failure returns a single generic `invalid_credentials` error
  (no username enumeration via login).
- Registration rejects duplicate usernames/emails with field errors.
- Mobile stores tokens in `expo-secure-store` (Keychain/Keystore) on
  native, `localStorage` on web.

### Transport and browser hardening (production settings)

- HSTS (1 year, includeSubDomains, preload), `Secure` cookies,
  `SESSION_COOKIE_SECURE`, `CSRF_COOKIE_SECURE`, SSL redirect, and
  `X-Content-Type-Options: nosniff`, `Referrer-Policy: same-origin`,
  `X-Frame-Options: DENY`.
- `SECURE_PROXY_SSL_HEADER` honours `X-Forwarded-Proto` so TLS
  termination at a proxy is correct.
- CORS is allow-list driven (`PICX_CORS_ALLOWED_ORIGINS`); credentials
  allowed only for listed origins.
- WebSocket connections are validated with `AllowedHostsOriginValidator`
  — origins outside `ALLOWED_HOSTS` are rejected with 403. Conversation
  sockets additionally require a valid auth token and active participant
  membership (close codes 4401/4403); sender identity comes from the
  socket, never from client payload fields.

### Application hygiene

- UUID primary keys for user-facing entities (no enumerable sequential ids).
- Idempotent message sends via `UNIQUE(sender_id, client_message_id)`
  (prevents duplicate rows from client retries); duplicates are never
  re-broadcast.
- Conversation reads/writes are participant-checked on every REST call
  and WS connect; non-members receive 404 (no existence leak).
- Block list (`privacy_blocked_user`) and per-user privacy settings exist
  at the schema level but are **not yet enforced** on conversation
  creation or messaging.
- Error responses use a stable envelope; internal exceptions are not
  leaked (DRF/Django default handlers wrapped by
  `picx_backend.exceptions.api_exception_handler`).
- Logging never records message bodies, tokens or key material.

## Not yet implemented (planned, do not claim otherwise)

- **End-to-end encryption** — see `docs/ENCRYPTION.md`. Key distribution
  (device identity keys, signed/one-time prekeys, prekey bundles) and
  ciphertext transport exist, but no client encrypts yet: private chat
  message bodies are still stored as ordinary text server-side by default.
- Enforcing ciphertext-only storage for private conversations (server
  cannot yet verify that a body is opaque).
- Email verification and password reset flows.
- Refresh-token rotation / short-lived access tokens (current tokens are
  long-lived until logout; device-scoped revocation is planned with the
  `devices` app).
- Rate limiting / brute-force lockout on auth endpoints.
- Attachment scanning, MIME allow-listing and size enforcement.
- Push-notification payload minimisation rules.
- Independent security review / threat-model exercise.

## Reporting

Report suspected vulnerabilities privately to the maintainers before
opening a public issue.
