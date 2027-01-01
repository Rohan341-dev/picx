# picX Database

Engine: **PostgreSQL 18** (native service locally, `postgres:18-alpine` in
Compose). Driver: `psycopg` 3. All timestamps are stored in UTC
(`USE_TZ=True`).

Connection is configured entirely through environment variables
(`PICX_DB_NAME`, `PICX_DB_USER`, `PICX_DB_PASSWORD`, `PICX_DB_HOST`,
`PICX_DB_PORT`). Local development database: `picx`; tests create
`test_picx` (the `picx` role has `CREATEDB`).

## Tables

All tables below are created by committed migrations
(`apps/*/migrations/0001_initial.py` and follow-ups such as
`accounts.0002`, `friends.0001`, `adminpanel.0001`+`0002_seed_roles`,
`privacy.0002`).

### `accounts_user`

Custom user (`AUTH_USER_MODEL = accounts.User`), UUID primary key.

| Column             | Type         | Notes                          |
| ------------------ | ------------ | ------------------------------ |
| id                 | uuid PK      | `default uuid4`                |
| username           | varchar(150) | unique, indexed                |
| email              | varchar(254) | unique                         |
| phone_number       | varchar(32)  | optional                       |
| is_email_verified  | boolean      | default false                  |
| status             | varchar(16)  | `active` \| `restricted` \| `suspended`, default `active` |
| last_active_at     | timestamptz  | nullable; touched on login/WS  |
| password           | varchar      | Django hash                     |
| is_staff / is_active / is_superuser | boolean | Django defaults     |
| created_at / updated_at | timestamptz |                            |
| date_joined        | timestamptz  |                                |

### `profiles_profile`

1:1 with user (`related_name="profile"`), created automatically by a
`post_save` signal on user creation.

`user_id (UQ)`, `display_name`, `bio`, `avatar_url`, `status_text`,
`created_at`, `updated_at`.

### `contacts_contact`

| Column      | Notes                                              |
| ----------- | -------------------------------------------------- |
| owner_id    | user who added the contact                         |
| contact_id  | user being added                                   |
| alias       | optional nickname                                  |
| created_at  |                                                    |

Constraints: `UNIQUE(owner_id, contact_id)`, `CHECK (owner_id <> contact_id)`.

### `conversations_conversation`

| Column           | Notes                                            |
| ---------------- | ------------------------------------------------ |
| id               | uuid PK                                          |
| conversation_type| `direct` \| `group`                              |
| created_by_id    | user (nullable, `SET_NULL`)                      |
| created_at / updated_at |                                            |
| last_message_at  | nullable; index `conv_last_msg_idx` on `-last_message_at` |

### `conversations_participant`

`conversation_id`, `user_id`, `joined_at`, `last_read_at`, `left_at`.
`UNIQUE(conversation_id, user_id)`, index on `(user_id, conversation_id)`.

### `messages_message` (app label `picx_messages`)

| Column            | Notes                                             |
| ----------------- | ------------------------------------------------- |
| id                | uuid PK                                           |
| conversation_id   | FK → conversations_conversation (CASCADE)         |
| sender_id         | FK → user, nullable (system messages)             |
| client_message_id | client-generated id for idempotent sends          |
| kind              | `text` \| `media` \| `system`                     |
| body              | payload text or opaque ciphertext (see docs/ENCRYPTION.md) |
| content_type      | default `text/plain`; `application/vnd.picx.ciphertext` for E2EE payloads |
| sender_device_id  | FK → devices_device, nullable (SET_NULL)          |
| ratchet_metadata  | nullable JSONB; per-session ratchet header        |
| created_at / edited_at / deleted_at | soft-delete + edit support        |

`UNIQUE(sender_id, client_message_id)` — retries cannot duplicate a
message. Index `(conversation_id, created_at)`.

### `attachments_attachment`

`id (uuid)`, `message_id` FK, `storage_key` (object path),
`original_name`, `content_type`, `size_bytes`, `checksum_sha256`,
`width`, `height`, `created_at`. Index on `message_id`.

### `groups_group_profile`

1:1 with a group conversation: `name`, `description`, `avatar_url`,
timestamps.

### `groups_membership`

`conversation_id`, `user_id`, `role` (`owner`|`admin`|`member`),
`joined_at`, `muted_until`. `UNIQUE(conversation_id, user_id)`.

### `notifications_notification`

`id (uuid)`, `recipient_id`, `kind` (`message`|`contact_request`|
`group_invite`|`system`), `title`, `body`, `data` (JSONB), `read_at`,
`created_at`. Index `(recipient_id, read_at)`.

### `devices_device`

`id (uuid)`, `user_id`, `platform` (`android`|`ios`|`web`),
`device_id`, `identity_key` (public, base64), `registration_id`,
`push_token`, `app_version`, `last_seen_at`, timestamps.
`UNIQUE(user_id, device_id)`, index on `push_token`.

### `devices_signed_prekey`

`id (uuid)`, `device_id` FK, `key_id`, `public_key`, `signature`,
`created_at`. `UNIQUE(device_id, key_id)` — re-upload replaces.

### `devices_one_time_prekey`

`id (uuid)`, `device_id` FK, `key_id`, `public_key`, `consumed_at`
(nullable), `created_at`. `UNIQUE(device_id, key_id)`, index
`(device_id, consumed_at)`. A row is consumed atomically when served
from `GET /users/{username}/prekey-bundle/`.

### `privacy_setting`

1:1 with user: `last_seen_visibility`, `avatar_visibility`
(`everyone`|`contacts`|`nobody`), `who_can_message`
(`everyone`|`contacts`|`nobody`, default `contacts` — enforced on
direct-conversation creation), `read_receipts_enabled`,
`typing_indicators_enabled`, `updated_at`. Created with the user via
signal.

### `privacy_blocked_user`

`blocker_id`, `blocked_id`, `created_at`. `UNIQUE(blocker_id, blocked_id)`,
`CHECK (blocker_id <> blocked_id)`. Reused as the spec's UserBlock.

### `friends_friendrequest`

| Column         | Notes                                            |
| -------------- | ------------------------------------------------ |
| id             | uuid PK                                          |
| sender_id / recipient_id | FK → user                                 |
| status         | `pending` \| `accepted` \| `rejected` \| `cancelled` |
| created_at / updated_at |                                        |

Partial unique: `UNIQUE(sender_id, recipient_id) WHERE status='pending'`
(re-send after reject is allowed; reverse duplicate rejected in service).

### `friends_friendship`

Canonical-order pair (the service stores `min(user_a, user_b)` first):
`id (uuid)`, `user_a_id`, `user_b_id`, `created_at`.
`UNIQUE(user_a_id, user_b_id)`, `CHECK (user_a_id < user_b_id)`.

### `friends_userreport`

`id (uuid)`, `reporter_id`, `reported_id`, `reason`
(`spam`|`harassment`|`impersonation`|`scam`|`other`), `details`, `status`
(`open`|`reviewing`|`resolved`|`dismissed`), `created_at`, `updated_at`.
Index on `status`, `reported_id`.

### `adminpanel_adminpermission`

Seed row per permission codename: `dashboard.view`, `accounts.view`,
`accounts.view_email`, `accounts.manage`, `accounts.verify`,
`reports.view`, `reports.manage`, `audit.view`, `roles.manage`.
`codename (UQ)`, `description`.

### `adminpanel_adminrole`

`id (uuid)`, `name (UQ)` (`super_admin`, `moderator`, `support`),
`label`, `is_default`. M2M: `adminrole_users` (role↔user),
`adminrole_permissions` (role↔permission) — seeded by migration
`0002_seed_roles`. Django superusers implicitly hold every admin
permission regardless of roles.

### `adminpanel_adminprofile`

1:1 with user (admins only): `totp_secret` (nullable), `mfa_enabled`,
`created_at`/`updated_at`.

### `adminpanel_adminactivitylog`

Append-only audit trail: `id (uuid)`, `actor_id` (nullable),
`actor_username` (snapshot), `action`, `target_type`, `target_id`,
`metadata` (JSONB), `ip_address`, `created_at`. Indexes on `action`,
`actor_username`, `-created_at`. Written for every admin mutation.

### Third-party tables

`authtoken_token` (DRF token auth), `auth_*`, `django_admin_log`,
`django_content_type`, `django_session` — stock Django/DRF migrations.

## Relationship summary

```
User 1─1 Profile            User 1─1 PrivacySetting
User 1─* Contact(owner)     User 1─* BlockedUser
User 1─* FriendRequest (sender/recipient)
User 1─* Friendship (user_a / user_b)    User 1─* UserReport (reporter/reported)
User 1─* ConversationParticipant ─* Conversation 1─1 GroupProfile
Conversation 1─* Message 1─* Attachment
Conversation 1─* GroupMembership ─* User
User 1─* Notification       User 1─* Device
User 1─1 AdminProfile       User *─* AdminRole *─* AdminPermission
User 1─* AdminActivityLog   User 1─* (snapshot actor_username on log)
```

## Migration policy

- Migrations are committed; never edit an applied migration — create a new
  one.
- `manage.py makemigrations` is run per change; `manage.py migrate` applies.
- Local apply: `pnpm migrate` (wrapper around the backend venv).
