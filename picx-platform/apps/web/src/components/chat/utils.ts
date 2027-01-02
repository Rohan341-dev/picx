import type {
  ConversationDTO,
  ConversationParticipantDTO,
  MessageDTO,
  Paginated,
} from "@picx/api-types";

import { API_URL } from "@/lib/api-client";

export type ConversationPage = ConversationDTO[] | Paginated<ConversationDTO>;

export function unwrapConversations(payload: ConversationPage): ConversationDTO[] {
  return Array.isArray(payload) ? payload : payload.results;
}

/** WS endpoint for a conversation channel, derived from the REST base URL. */
export function conversationWsUrl(conversationId: string, token: string): string {
  const base = API_URL.replace(/\/api\/v1\/?$/, "");
  const url = new URL(`/ws/v1/conversations/${conversationId}/`, base);
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  url.searchParams.set("token", token);
  return url.toString();
}

/** The other participant of a direct conversation (falls back to the first). */
export function peerOf(
  conversation: ConversationDTO,
  meId: string,
): ConversationParticipantDTO | null {
  const others = conversation.participants.filter((p) => p.user !== meId);
  const [peer] = others.length > 0 ? others : conversation.participants;
  return peer ?? null;
}

/** Insert a message, replacing an optimistic copy with the same client id. */
export function upsertMessage(list: MessageDTO[], incoming: MessageDTO): MessageDTO[] {
  const byClientId = list.findIndex(
    (m) => m.client_message_id === incoming.client_message_id,
  );
  if (byClientId >= 0) {
    const next = [...list];
    next[byClientId] = incoming;
    return next;
  }
  if (list.some((m) => m.id === incoming.id)) return list;
  return [...list, incoming];
}

/**
 * Compare ISO timestamps by instant, not by string: the API serialises
 * `+00:00` offsets while the browser emits `Z`, so lexicographic comparison
 * would mis-order equal instants.
 */
function parseIso(iso: string): number {
  return Date.parse(iso);
}

export function isAfter(iso: string, reference: string): boolean {
  const left = parseIso(iso);
  const right = parseIso(reference);
  if (Number.isNaN(left) || Number.isNaN(right)) return iso > reference;
  return left > right;
}

/** True when the peer has read up to (at least) this message. */
export function isReadAt(messageCreatedAt: string, lastReadAt: string | null): boolean {
  if (!lastReadAt) return false;
  return !isAfter(messageCreatedAt, lastReadAt);
}

/** Keep the freshest of two timestamps (clock-skew safe). */
export function laterOf(current: string | null, incoming: string | null): string | null {
  if (!incoming) return current;
  if (!current) return incoming;
  return isAfter(incoming, current) ? incoming : current;
}

export function errorMessage(cause: unknown): string {
  return cause instanceof Error ? cause.message : "Something went wrong.";
}
