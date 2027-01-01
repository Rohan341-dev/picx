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
- **Friendship + blocking are enforced**: direct conversations can only
  be created between users with an accepted `Friendship` and no block in
  either direction; blocked users are hidden from search, cannot send
  friend requests, and cannot message each other. `who_can_message:
  nobody` also refuses new conversations (403).
- Account `status` enforcement: `suspended` accounts cannot log in, have
  every token rejected (REST + WS) and are cleared from presence;
  `restricted` accounts can log in but cannot send friend requests or
  messages.
- User discovery (`/users/search/`) never returns email, excludes
  self/suspended/blocked pairs, and honours `avatar_visibility`.
- Block list (`privacy_blocked_user`) and per-user privacy settings are
  enforced at conversation creation and messaging (see above).
- Error responses use a stable envelope; internal exceptions are not
  leaked (DRF/Django default handlers wrapped by
  `picx_backend.exceptions.api_exception_handler`).
- Logging never records message bodies, tokens or key material.

### Super Admin access control

- Admins authenticate through a **dedicated** endpoint
  (`POST /api/v1/admin/auth/login/`); ordinary user credentials are
  rejected there with the same generic `invalid_credentials` error (no
  way to probe which accounts are administrators).
- Access is role-based: seeded roles `super_admin`, `moderator`,
  `support` map to permission codenames (`dashboard.view`,
  `accounts.view`, `accounts.view_email`, `accounts.manage`,
  `accounts.verify`, `reports.view`, `reports.manage`, `audit.view`,
  `roles.manage`). Every admin endpoint checks its module permission and
  returns 403 without it; Django superusers implicitly hold all
  permissions. New admins are provisioned only via the
  `promote_admin` management command.
- Optional **TOTP MFA** for admin logins (`mfa_setup`/`mfa_verify`;
  secret stored on `adminprofile`); login requires the code when
  enabled.
- **Data minimisation for admins**: list/detail responses omit email
  unless the admin holds `accounts.view_email`; devices are exposed as
  hardware inventory only — admin APIs never return message bodies,
  conversation contents or key material.
- **Self/target protections**: admins cannot suspend/activate/restrict
  themselves; only `super_admin` can modify accounts that hold the
  `super_admin` role; suspension revokes every token and clears presence.
- **Audit trail**: all admin mutations (login, suspend, activate,
  restrict, verify, report transitions) are appended to
  `admin_activity_log` with actor, target, metadata and IP address.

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
- Rate limiting / brute-force lockout on auth endpoints (including the
  admin login — MFA helps but no lockout exists yet).
- Rate limiting / lockout on friend-request and report submission.
- Attachment scanning, MIME allow-listing and size enforcement.
- Push-notification payload minimisation rules.
- Independent security review / threat-model exercise.

## Reporting

Report suspected vulnerabilities privately to the maintainers before
opening a public issue.
