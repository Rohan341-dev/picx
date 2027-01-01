# picX Encryption

**Read this first: picX does not yet implement end-to-end encryption.**
Nothing in the current codebase should be described as E2EE, and no
marketing or UI copy may claim otherwise. This document records the
current, honest state and the plan for the real thing.

## Current state (implemented)

| Layer                | Status                                                                 |
| -------------------- | ---------------------------------------------------------------------- |
| Transport (TLS)      | Expected in production via reverse proxy / HTTPS endpoints (see `docs/DEPLOYMENT.md`). Local development runs plain HTTP on loopback. |
| Server-side storage  | PostgreSQL on-disk encryption is whatever the operator provides (disk/volume encryption). Not application-managed. |
| Tokens               | Auth tokens are opaque random strings stored server-side; mobile keeps them in Keychain/Keystore (`expo-secure-store`). |
| Passwords            | Django PBKDF2-HMAC-SHA256 with per-user salt.                           |
| **Private messages** | **Stored as readable text on the server by default** (`messages_message.body`). Not private from the server operator. The schema and API now *support* opaque ciphertext (see below), but no client encrypts yet. |

### Schema/API foundation that now exists (not yet E2EE)

- `messages_message` has `content_type`, `sender_device` and
  `ratchet_metadata` columns. Clients may send
  `content_type: "application/vnd.picx.ciphertext"` with an opaque
  `body`; the server stores and relays it without interpreting it.
- `devices_device` holds a per-device public `identity_key`;
  `devices_signed_prekey` and `devices_one_time_prekey` hold public
  prekey material.
- Key-distribution endpoints are live: device registration,
  signed-prekey and one-time-prekey upload, and
  `GET /users/{username}/prekey-bundle/` (consumes one one-time prekey
  per fetch). The server relays public keys only and never receives
  private key material.

What is **still missing** before this is E2EE: a client-side audited
Signal Protocol implementation (X3DH/Double Ratchet) that actually
encrypts before upload, server-side enforcement that private
conversations only ever store ciphertext, and the multi-device story.
Until those exist, treat the database as trusted infrastructure.

## Target design (server side implemented; client crypto not)

Private (direct) conversations must use an audited implementation of the
**Signal Protocol** (X3DH/Double Ratchet + Sesame for multi-device), via a
maintained library — e.g. `libsignal` / `signal-protocol`-class
implementations — **never hand-rolled cryptography**.

Planned shape:

1. **Key distribution** — implemented server-side:
   - Each device registers a signed prekey + one-time prekeys with the
     server (`POST /devices/`, `POST /devices/{id}/signed-prekey/`,
     `POST /devices/{id}/prekeys/`).
   - Peers fetch `GET /users/{username}/prekey-bundle/` (one-time keys
     are consumed atomically).
   - The server relays keys but does not hold private key material.
2. **Message flow** — implemented server-side, client crypto pending:
   - Client encrypts the payload locally → POST
     `/conversations/{id}/messages/` (or WS `message.new`) with
     ciphertext + `content_type: application/vnd.picx.ciphertext` +
     per-session metadata.
   - Server **persists first**, then broadcasts the opaque ciphertext
     over the conversation WebSocket. The server does not interpret the
     body — but nothing yet *forces* private chats to be ciphertext.
   - Receipts (delivered/read) are separate control messages, not
     plaintext leakage.
3. **Schema impact** — done: `content_type`, `sender_device` and
   `ratchet_metadata` columns exist on `messages_message`.
   Message history sync for new devices requires key backup/transfer —
   an explicit design decision to be documented before implementation.
4. **Group messages**
   - Sender-keys or MLS — decision to be made and documented before any
     group encryption code is written.

## Definition of done for the E2EE claim

Before any UI, docs or README says "end-to-end encrypted":

- [ ] Signal Protocol integration using a maintained, audited library
- [ ] Per-device key registration and rotation implemented
- [ ] Server confirmed unable to read message bodies (test coverage proving
      only ciphertext hits storage)
- [ ] Multi-device story designed (and its limits documented)
- [ ] External review or at minimum a documented internal threat model
      walk-through
- [ ] This file updated to match reality

## Non-goals (for now)

- Protecting metadata (who talks to whom, when, how often) from the server —
  that requires a separate design (Poke/OpenPayments-class systems) and is
  explicitly out of scope for the first release.
- Post-quantum key exchange — track libsignal's PQXDH work; not required
  for the first release.
