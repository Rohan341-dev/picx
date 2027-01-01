import { API_URL } from '@/lib/api-client';

/**
 * Conversation channel URL derived from the REST base:
 * `http://localhost:8000/api/v1` → `ws://localhost:8000/ws/v1/conversations/{id}/?token=…`
 */
export function conversationWsUrl(
  conversationId: string,
  token: string,
): string {
  const base = API_URL.replace(/^http:/, 'ws:')
    .replace(/^https:/, 'wss:')
    .replace(/\/api\/v1\/?$/, '/ws/v1');
  return `${base}/conversations/${encodeURIComponent(conversationId)}/?token=${encodeURIComponent(token)}`;
}
