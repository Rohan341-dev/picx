import type {
  ConversationDTO,
  FriendDTO,
  FriendRequestDTO,
  Paginated,
  PublicUserDTO,
} from '@picx/api-types';

import { ApiError, apiRequest } from '@/lib/api-client';

/** Search returns a bare `{ results }` envelope (never paginated). */
export interface UserSearchResponse {
  results: PublicUserDTO[];
}

/** DRF list endpoints return either a plain array or a pagination envelope. */
type ListPayload<T> = T[] | Paginated<T>;

function unwrapList<T>(payload: ListPayload<T>): T[] {
  return Array.isArray(payload) ? payload : payload.results;
}

export function searchUsers(
  query: string,
  signal?: AbortSignal,
): Promise<PublicUserDTO[]> {
  return apiRequest<UserSearchResponse>(
    `/users/search/?q=${encodeURIComponent(query)}`,
    { signal },
  ).then((data) => data.results ?? []);
}

export function fetchReceivedFriendRequests(
  signal?: AbortSignal,
): Promise<FriendRequestDTO[]> {
  return apiRequest<ListPayload<FriendRequestDTO>>('/friends/requests/received/', {
    signal,
  }).then(unwrapList);
}

export function fetchSentFriendRequests(
  signal?: AbortSignal,
): Promise<FriendRequestDTO[]> {
  return apiRequest<ListPayload<FriendRequestDTO>>('/friends/requests/sent/', {
    signal,
  }).then(unwrapList);
}

export function fetchFriends(signal?: AbortSignal): Promise<FriendDTO[]> {
  return apiRequest<ListPayload<FriendDTO>>('/friends/', { signal }).then(
    unwrapList,
  );
}

export function sendFriendRequest(username: string): Promise<FriendRequestDTO> {
  return apiRequest<FriendRequestDTO>('/friends/requests/', {
    method: 'POST',
    body: { username },
  });
}

export function acceptFriendRequest(
  requestId: string,
): Promise<FriendRequestDTO> {
  return apiRequest<FriendRequestDTO>(
    `/friends/requests/${requestId}/accept/`,
    { method: 'POST' },
  );
}

export function rejectFriendRequest(
  requestId: string,
): Promise<FriendRequestDTO> {
  return apiRequest<FriendRequestDTO>(
    `/friends/requests/${requestId}/reject/`,
    { method: 'POST' },
  );
}

export function cancelFriendRequest(
  requestId: string,
): Promise<FriendRequestDTO> {
  return apiRequest<FriendRequestDTO>(`/friends/requests/${requestId}/`, {
    method: 'DELETE',
  });
}

export function removeFriend(userId: string): Promise<void> {
  return apiRequest<void>(`/friends/${userId}/`, { method: 'DELETE' });
}

export function startDirectConversation(
  username: string,
): Promise<ConversationDTO> {
  return apiRequest<ConversationDTO>('/conversations/', {
    method: 'POST',
    body: { username },
  });
}

/**
 * Turn an API failure into a message safe to show in the UI.
 * `apiRequest` already surfaces `{ error: { details } }` text as the
 * ApiError message (friendship-required 400, blocked 404,
 * who_can_message 403, …); the status branches are last-resort fallbacks.
 */
export function friendErrorMessage(cause: unknown): string {
  if (cause instanceof ApiError) {
    if (cause.message) return cause.message;
    if (cause.status === 400) {
      return 'The server rejected this action. You may need to be friends first.';
    }
    if (cause.status === 403) {
      return 'You are not allowed to do that.';
    }
    if (cause.status === 404) {
      return 'That user or conversation could not be found.';
    }
    return `Request failed (${cause.status}).`;
  }
  if (cause instanceof Error && cause.message) return cause.message;
  return 'Something went wrong. Try again.';
}
