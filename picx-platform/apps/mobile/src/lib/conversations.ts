import type {
  ConversationDTO,
  ConversationParticipantDTO,
  MessageDTO,
  MessageHistoryResponse,
  Paginated,
} from '@picx/api-types';

import { apiRequest } from '@/lib/api-client';

/** DRF list endpoints return either a plain array or a pagination envelope. */
type ListPayload<T> = T[] | Paginated<T>;

function unwrapList<T>(payload: ListPayload<T>): T[] {
  return Array.isArray(payload) ? payload : payload.results;
}

/** Conversations the caller participates in, newest activity first. */
export function fetchConversations(
  signal?: AbortSignal,
): Promise<ConversationDTO[]> {
  return apiRequest<ListPayload<ConversationDTO>>('/conversations/', {
    signal,
  }).then(unwrapList);
}

/** Oldest-first history page plus the cursor for loading even older rows. */
export function fetchMessages(
  conversationId: string,
  before?: string | null,
  signal?: AbortSignal,
): Promise<MessageHistoryResponse> {
  const query = before ? `?before=${encodeURIComponent(before)}` : '';
  return apiRequest<MessageHistoryResponse>(
    `/conversations/${conversationId}/messages/${query}`,
    { signal },
  );
}

/** Persist a message over REST (used when the WebSocket is not open). */
export function postMessage(
  conversationId: string,
  message: { client_message_id: string; body: string; kind?: 'text' | 'media' },
): Promise<MessageDTO> {
  return apiRequest<MessageDTO>(`/conversations/${conversationId}/messages/`, {
    method: 'POST',
    body: message,
  });
}

/** The peer of a (mostly direct) conversation — never the caller when known. */
export function peerOf(
  conversation: ConversationDTO,
  myUserId: string | null,
): ConversationParticipantDTO | null {
  const others = conversation.participants.filter(
    (participant) => participant.user !== myUserId,
  );
  return others[0] ?? conversation.participants[0] ?? null;
}

/** `last_message_at` when there is one, else the conversation's `updated_at`. */
export function conversationActivityAt(conversation: ConversationDTO): string {
  return conversation.last_message_at ?? conversation.updated_at;
}

/**
 * Insert or replace a message in a **newest-first** list.
 *
 * Dedupes by `id` (live frames can repeat) and — for the caller's own
 * messages — by `client_message_id`, so an optimistic bubble is swapped for
 * the server copy that carries the real id and `created_at`.
 */
export function upsertMessage(
  list: MessageDTO[],
  incoming: MessageDTO,
  myUserId: string | null,
): MessageDTO[] {
  const isMine = myUserId !== null && incoming.sender === myUserId;
  const next = list.filter((existing) => {
    if (existing.id === incoming.id) return false;
    if (isMine && existing.client_message_id === incoming.client_message_id) {
      return false;
    }
    return true;
  });
  next.push(incoming);
  next.sort(
    (a, b) => Date.parse(b.created_at) - Date.parse(a.created_at),
  );
  return next;
}
