/** picX API contract — shared by the web and mobile clients. */

export const API_VERSION = "v1" as const;

// ---------------------------------------------------------------------------
// Common
// ---------------------------------------------------------------------------

export interface ApiErrorBody {
  error: {
    code: string;
    details: unknown;
  };
}

export interface Paginated<T> {
  count: number;
  next: string | null;
  previous: string | null;
  results: T[];
}

// ---------------------------------------------------------------------------
// Health
// ---------------------------------------------------------------------------

export interface HealthResponse {
  status: "ok" | "degraded";
  service: string;
  api_version: string;
  checks: {
    database: "ok" | "error";
    redis: "ok" | "error";
  };
  server_time: number;
}

// ---------------------------------------------------------------------------
// Accounts / auth
// ---------------------------------------------------------------------------

export interface UserDTO {
  id: string;
  username: string;
  email: string;
  phone_number: string;
  is_email_verified: boolean;
  date_joined: string;
}

export interface RegisterRequest {
  username: string;
  email: string;
  password: string;
}

export interface LoginRequest {
  username: string;
  password: string;
}

export interface AuthTokenResponse {
  token: string;
  user: UserDTO;
}

// ---------------------------------------------------------------------------
// Profiles
// ---------------------------------------------------------------------------

export interface ProfileDTO {
  display_name: string;
  bio: string;
  avatar_url: string;
  status_text: string;
}

// ---------------------------------------------------------------------------
// Conversations / messages
// ---------------------------------------------------------------------------

export type ConversationType = "direct" | "group";

export interface ConversationParticipantDTO {
  user: string;
  username: string;
  joined_at: string;
  last_read_at: string | null;
}

export interface ConversationDTO {
  id: string;
  conversation_type: ConversationType;
  participants: ConversationParticipantDTO[];
  created_at: string;
  updated_at: string;
  last_message_at: string | null;
}

export interface CreateDirectConversationRequest {
  conversation_type?: "direct";
  username: string;
}

export type MessageKind = "text" | "media" | "system";

/** `body` is opaque ciphertext when content_type is the ciphertext MIME. */
export const CIPHERTEXT_CONTENT_TYPE = "application/vnd.picx.ciphertext" as const;

export interface MessageDTO {
  id: string;
  conversation: string;
  sender: string | null;
  sender_device: string | null;
  client_message_id: string;
  kind: MessageKind;
  body: string;
  content_type: string;
  created_at: string;
  edited_at: string | null;
}

export interface CreateMessageRequest {
  client_message_id: string;
  kind?: "text" | "media";
  body: string;
  content_type?: string;
  sender_device?: string | null;
  ratchet_metadata?: Record<string, unknown> | null;
}

export interface MessageHistoryResponse {
  results: MessageDTO[];
  oldest_cursor: string | null;
}

// ---------------------------------------------------------------------------
// Devices / E2EE key distribution (public keys only — never private material)
// ---------------------------------------------------------------------------

export type DevicePlatform = "android" | "ios" | "web";

export interface DeviceDTO {
  id: string;
  platform: DevicePlatform;
  device_id: string;
  identity_key: string;
  registration_id: number | null;
  push_token: string;
  app_version: string;
  last_seen_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface RegisterDeviceRequest {
  platform: DevicePlatform;
  device_id: string;
  identity_key?: string;
  registration_id?: number;
  push_token?: string;
  app_version?: string;
}

export interface SignedPreKeyRequest {
  key_id: number;
  public_key: string;
  signature: string;
}

export interface OneTimePreKeyBatchRequest {
  keys: { key_id: number; public_key: string }[];
}

export interface PreKeyBundle {
  device_id: string;
  platform: DevicePlatform;
  identity_key: string;
  registration_id: number | null;
  signed_prekey: { key_id: number; public_key: string; signature: string };
  one_time_prekey: { key_id: number; public_key: string } | null;
}

export interface PreKeyBundleResponse {
  username: string;
  devices: PreKeyBundle[];
}

// ---------------------------------------------------------------------------
// WebSocket protocol
// ---------------------------------------------------------------------------

// --- system channel (ws/v1/system/) ----------------------------------------

export type SystemClientMessage =
  | { type: "ping"; client_time: number }
  | { type: "server_info" };

export type SystemServerMessage =
  | { type: "hello"; service: string; protocol_version: number; server_time: number }
  | { type: "pong"; client_time?: number; server_time: number }
  | { type: "server_info"; service: string; api_version: string; debug: boolean; server_time: number }
  | { type: "error"; code: string; details: string };

// --- conversation channel (ws/v1/conversations/{id}/?token=...) -----------

export type ConversationClientMessage =
  | {
      type: "message.new";
      client_message_id: string;
      body: string;
      kind?: "text" | "media";
      content_type?: string;
      sender_device?: string;
      ratchet_metadata?: Record<string, unknown>;
    }
  | { type: "typing.start" | "typing.stop" }
  | { type: "receipt.update"; last_read_at: string }
  | { type: "ping" };

export type ConversationServerMessage =
  | { type: "chat.welcome"; conversation_id: string; user_id: string }
  | { type: "chat.message"; message: MessageDTO }
  | { type: "chat.message.duplicate"; message: MessageDTO }
  | {
      type: "chat.typing";
      conversation_id: string;
      user_id: string;
      username: string;
      state: "start" | "stop";
    }
  | {
      type: "chat.receipt";
      conversation_id: string;
      user_id: string;
      username: string;
      last_read_at: string;
    }
  | { type: "pong"; server_time: string }
  | { type: "error"; code: string; details: string };

/** WebSocket close codes for the conversation channel. */
export const WS_CLOSE_CODES = {
  BAD_REQUEST: 4400,
  UNAUTHENTICATED: 4401,
  NOT_A_MEMBER: 4403,
} as const;

export type WebSocketClientMessage = SystemClientMessage;
export type WebSocketServerMessage = SystemServerMessage;

// ---------------------------------------------------------------------------
// Friends / discovery / blocking / reports
// ---------------------------------------------------------------------------

export type FriendshipStatus =
  | "self"
  | "none"
  | "request_sent"
  | "request_received"
  | "friends"
  | "blocked"
  | "blocked_by_them";

/** Public discovery payload — never contains email. */
export interface PublicUserDTO {
  id: string;
  username: string;
  display_name: string;
  avatar_url: string;
  friendship_status: FriendshipStatus;
}

export type FriendRequestStatus = "pending" | "accepted" | "rejected" | "cancelled";

export interface FriendRequestDTO {
  id: string;
  sender: PublicUserDTO;
  recipient: PublicUserDTO;
  status: FriendRequestStatus;
  created_at: string;
  updated_at: string;
}

export interface FriendDTO {
  user: Omit<PublicUserDTO, "friendship_status">;
  since: string;
}

export type ReportReason = "spam" | "harassment" | "impersonation" | "scam" | "other";

export interface CreateReportRequest {
  username: string;
  reason: ReportReason;
  details?: string;
}

export interface UserReportDTO {
  id: string;
  reporter_username: string;
  reported_username: string;
  reason: ReportReason;
  details: string;
  status: "open" | "reviewing" | "resolved" | "dismissed";
  created_at: string;
  updated_at: string;
}

// ---------------------------------------------------------------------------
// Super Admin
// ---------------------------------------------------------------------------

export type AdminPermissionCodename =
  | "dashboard.view"
  | "accounts.view"
  | "accounts.view_email"
  | "accounts.manage"
  | "accounts.verify"
  | "reports.view"
  | "reports.manage"
  | "audit.view"
  | "roles.manage";

export interface AdminLoginRequest {
  username: string;
  password: string;
  totp_code?: string;
}

export interface AdminSessionDTO {
  id: string;
  username: string;
  roles: { name: string; label: string }[];
  permissions: string[];
  mfa_enabled: boolean;
}

export interface AdminLoginResponse {
  token: string;
  admin: AdminSessionDTO;
}

export interface AdminAccountDTO {
  id: string;
  username: string;
  display_name: string;
  avatar_url: string;
  status: "active" | "restricted" | "suspended";
  is_email_verified: boolean;
  created_at: string;
  last_active_at: string | null;
  /** Null unless the admin holds `accounts.view_email`. */
  email: string | null;
}

export interface AdminAccountDetailDTO extends AdminAccountDTO {
  phone_number: string;
  is_staff: boolean;
  devices: {
    id: string;
    platform: "android" | "ios" | "web";
    device_id: string;
    app_version: string;
    last_seen_at: string | null;
    created_at: string;
  }[];
  open_reports: number;
}

export interface AdminDashboardDTO {
  total_accounts: number;
  active_accounts: number;
  new_registrations: number;
  online_users: number;
  total_conversations: number;
  total_groups: number;
  pending_reports: number;
  suspended_accounts: number;
  restricted_accounts: number;
  service_health: { database: "ok" | "error"; redis: "ok" | "error" };
  server_time: string;
}

export interface AdminReportDTO {
  id: string;
  reporter: { id: string; username: string };
  reported: { id: string; username: string };
  reason: ReportReason;
  details: string;
  status: "open" | "reviewing" | "resolved" | "dismissed";
  created_at: string;
  updated_at: string;
}

export interface AdminAuditLogDTO {
  id: string;
  actor: string;
  action: string;
  target_type: string;
  target_id: string;
  metadata: Record<string, unknown>;
  ip_address: string | null;
  created_at: string;
}

export interface MfaSetupDTO {
  secret: string;
  otpauth_url: string;
}
