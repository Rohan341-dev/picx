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
// Conversations / messages (contract for the real-time phase)
// ---------------------------------------------------------------------------

export type ConversationType = "direct" | "group";

export interface ConversationDTO {
  id: string;
  conversation_type: ConversationType;
  created_at: string;
  updated_at: string;
  last_message_at: string | null;
}

export type MessageKind = "text" | "media" | "system";

export interface MessageDTO {
  id: string;
  conversation: string;
  sender: string | null;
  kind: MessageKind;
  body: string;
  created_at: string;
  edited_at: string | null;
  deleted_at: string | null;
}

// ---------------------------------------------------------------------------
// WebSocket protocol (system channel today; conversation channels next phase)
// ---------------------------------------------------------------------------

export type WebSocketClientMessage =
  | { type: "ping"; client_time: number }
  | { type: "server_info" };

export type WebSocketServerMessage =
  | { type: "hello"; service: string; protocol_version: number; server_time: number }
  | { type: "pong"; client_time?: number; server_time: number }
  | { type: "server_info"; service: string; api_version: string; debug: boolean; server_time: number }
  | { type: "error"; code: string; details: string };
