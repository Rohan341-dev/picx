import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import {
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputKeyPressEvent,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/button';
import { SkeletonBlock } from '@/components/skeleton';
import { ThemedText } from '@/components/themed-text';
import { useThemeColors } from '@/hooks/use-theme';
import { ApiError, apiRequest } from '@/lib/api-client';
import { clearToken, getToken } from '@/lib/auth';
import { fetchMessages, postMessage, upsertMessage } from '@/lib/conversations';
import { uuidv4 } from '@/lib/uuid';
import { conversationWsUrl } from '@/lib/ws';
import { formatClockTime } from '@picx/shared-utils';
import { WS_CLOSE_CODES } from '@picx/api-types';
import type {
  ConversationClientMessage,
  ConversationDTO,
  ConversationParticipantDTO,
  ConversationServerMessage,
  MessageDTO,
  UserDTO,
} from '@picx/api-types';

const TYPING_RESEND_MS = 2000;
const TYPING_CLEAR_MS = 4000;
const MAX_RETRY_DELAY_MS = 10_000;
const SESSION_REDIRECT_MS = 700;

const QUICK_EMOJI = [
  '😀',
  '👍',
  '❤️',
  '😂',
  '🎉',
  '✅',
  '🔥',
  '🙏',
  '😊',
  '🚀',
] as const;

type ConnectionStatus = 'connecting' | 'open' | 'reconnecting';
type FatalReason = 'session_expired' | 'not_member';
type DeliveryState = 'Sending…' | 'Sent' | 'Read';

export default function ChatScreen() {
  const colors = useThemeColors();
  const router = useRouter();
  const params = useLocalSearchParams<{ id?: string; username?: string }>();
  const conversationId = typeof params.id === 'string' ? params.id : '';
  const peerName = typeof params.username === 'string' ? params.username : '';

  const [messages, setMessages] = useState<MessageDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [oldestCursor, setOldestCursor] = useState<string | null>(null);
  const [loadingEarlier, setLoadingEarlier] = useState(false);
  const [earlierError, setEarlierError] = useState<string | null>(null);
  const [myUserId, setMyUserId] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [sendError, setSendError] = useState<string | null>(null);
  const [typingUsername, setTypingUsername] = useState<string | null>(null);
  const [status, setStatus] = useState<ConnectionStatus>('connecting');
  const [fatal, setFatal] = useState<FatalReason | null>(null);
  const [participants, setParticipants] = useState<ConversationParticipantDTO[]>([]);
  const [peerLastReadAt, setPeerLastReadAt] = useState<string | null>(null);

  const aliveRef = useRef(true);
  const myUserIdRef = useRef<string | null>(null);
  const fatalRef = useRef<FatalReason | null>(null);
  const socketRef = useRef<WebSocket | null>(null);
  const reconnectRef = useRef<() => void>(() => {});
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const typingClearTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sessionRedirectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const attemptRef = useRef(0);
  const hadSocketBeforeRef = useRef(false);
  const typingSentRef = useRef(false);
  const lastTypingStartRef = useRef(0);

  function rememberMe(userId: string): void {
    myUserIdRef.current = userId;
    setMyUserId(userId);
  }

  function handleSessionExpired(): void {
    if (!aliveRef.current || fatalRef.current) return;
    fatalRef.current = 'session_expired';
    setFatal('session_expired');
    void clearToken();
    if (sessionRedirectTimerRef.current !== null) {
      clearTimeout(sessionRedirectTimerRef.current);
    }
    sessionRedirectTimerRef.current = setTimeout(() => {
      sessionRedirectTimerRef.current = null;
      if (aliveRef.current) router.replace('/(auth)/login');
    }, SESSION_REDIRECT_MS);
  }

  function handleFatal(reason: FatalReason): void {
    if (fatalRef.current) return;
    fatalRef.current = reason;
    setFatal(reason);
  }

  function sendFrame(message: ConversationClientMessage): boolean {
    const socket = socketRef.current;
    if (!socket || socket.readyState !== WebSocket.OPEN) return false;
    socket.send(JSON.stringify(message));
    return true;
  }

  function sendReceipt(): void {
    sendFrame({ type: 'receipt.update', last_read_at: new Date().toISOString() });
  }

  function receiveMessage(message: MessageDTO): void {
    setMessages((prev) => upsertMessage(prev, message, myUserIdRef.current));
    if (message.sender !== myUserIdRef.current) {
      sendReceipt();
    }
  }

  function handleFrame(raw: string): void {
    let frame: ConversationServerMessage;
    try {
      frame = JSON.parse(raw) as ConversationServerMessage;
    } catch {
      return;
    }
    switch (frame.type) {
      case 'chat.welcome':
        rememberMe(frame.user_id);
        break;
      case 'chat.message':
      case 'chat.message.duplicate':
        receiveMessage(frame.message);
        break;
      case 'chat.typing':
        if (frame.user_id === myUserIdRef.current) break;
        if (frame.state === 'start') {
          setTypingUsername(frame.username);
          if (typingClearTimerRef.current !== null) {
            clearTimeout(typingClearTimerRef.current);
          }
          typingClearTimerRef.current = setTimeout(() => {
            typingClearTimerRef.current = null;
            if (aliveRef.current) setTypingUsername(null);
          }, TYPING_CLEAR_MS);
        } else {
          setTypingUsername((current) =>
            current === frame.username ? null : current,
          );
        }
        break;
      case 'chat.receipt': {
        // Our own receipt is echoed back to the group — only track the peer.
        const mine = myUserIdRef.current;
        if (mine && frame.user_id !== mine) {
          setPeerLastReadAt(frame.last_read_at);
        }
        break;
      }
      case 'pong':
      case 'error':
        break;
    }
  }

  /** Heal gaps after a reconnect (messages sent while we were offline). */
  async function refreshLatest(): Promise<void> {
    try {
      const page = await fetchMessages(conversationId);
      if (!aliveRef.current) return;
      setMessages((prev) => {
        let next = prev;
        for (const message of page.results) {
          next = upsertMessage(next, message, myUserIdRef.current);
        }
        return next;
      });
      setOldestCursor((current) => current ?? page.oldest_cursor);
    } catch {
      // Best effort — the next live frame or screen entry catches up.
    }
  }

  async function handleLoadEarlier(): Promise<void> {
    if (!oldestCursor || loadingEarlier) return;
    setLoadingEarlier(true);
    setEarlierError(null);
    try {
      const page = await fetchMessages(conversationId, oldestCursor);
      if (!aliveRef.current) return;
      setOldestCursor(page.oldest_cursor);
      setMessages((prev) => {
        const known = new Set(prev.map((message) => message.id));
        const older = page.results
          .filter((message) => !known.has(message.id))
          .reverse();
        return [...prev, ...older];
      });
    } catch (cause) {
      if (!aliveRef.current) return;
      setEarlierError(
        cause instanceof Error ? cause.message : 'Could not load earlier messages.',
      );
    } finally {
      if (aliveRef.current) setLoadingEarlier(false);
    }
  }

  async function handleSend(): Promise<void> {
    const body = draft.trim();
    if (!body || !conversationId || !myUserIdRef.current) return;

    const clientMessageId = uuidv4();
    const optimistic: MessageDTO = {
      id: `local-${clientMessageId}`,
      conversation: conversationId,
      sender: myUserIdRef.current,
      sender_device: null,
      client_message_id: clientMessageId,
      kind: 'text',
      body,
      content_type: 'text/plain',
      created_at: new Date().toISOString(),
      edited_at: null,
    };

    setMessages((prev) => upsertMessage(prev, optimistic, myUserIdRef.current));
    setDraft('');
    setSendError(null);
    stopTyping();

    const sent = sendFrame({
      type: 'message.new',
      client_message_id: clientMessageId,
      body,
      kind: 'text',
    });
    if (sent) return;

    try {
      const stored = await postMessage(conversationId, {
        client_message_id: clientMessageId,
        body,
        kind: 'text',
      });
      if (!aliveRef.current) return;
      setMessages((prev) => upsertMessage(prev, stored, myUserIdRef.current));
    } catch (cause) {
      if (!aliveRef.current) return;
      setMessages((prev) =>
        prev.filter((message) => message.client_message_id !== clientMessageId),
      );
      if (cause instanceof ApiError && cause.status === 401) {
        handleSessionExpired();
        return;
      }
      setSendError(
        cause instanceof Error ? cause.message : 'Could not send message.',
      );
    }
  }

  function stopTyping(): void {
    if (!typingSentRef.current) return;
    sendFrame({ type: 'typing.stop' });
    typingSentRef.current = false;
  }

  function handleDraftChange(text: string): void {
    setDraft(text);
    setSendError(null);
    if (!text.trim()) {
      stopTyping();
      return;
    }
    const now = Date.now();
    if (!typingSentRef.current || now - lastTypingStartRef.current >= TYPING_RESEND_MS) {
      if (sendFrame({ type: 'typing.start' })) {
        typingSentRef.current = true;
        lastTypingStartRef.current = now;
      }
    }
  }

  // Initial history + identity.
  useEffect(() => {
    const controller = new AbortController();
    const aborted = () => controller.signal.aborted;

    apiRequest<UserDTO>('/auth/me/', { signal: controller.signal })
      .then((me) => {
        if (!aborted()) rememberMe(me.id);
      })
      .catch((cause: unknown) => {
        if (!aborted() && cause instanceof ApiError && cause.status === 401) {
          handleSessionExpired();
        }
      });

    // Participants carry both sides' `last_read_at` — used for the unread
    // divider and the initial delivery state.
    if (conversationId) {
      apiRequest<ConversationDTO>(`/conversations/${conversationId}/`, {
        signal: controller.signal,
      })
        .then((conversation) => {
          if (!aborted()) setParticipants(conversation.participants);
        })
        .catch(() => {
          // Optional — read state falls back to live `chat.receipt` frames.
        });
    }

    setLoading(true);
    fetchMessages(conversationId, undefined, controller.signal)
      .then((page) => {
        if (aborted()) return;
        setMessages([...page.results].reverse());
        setOldestCursor(page.oldest_cursor);
        setLoadError(null);
      })
      .catch((cause: unknown) => {
        if (aborted()) return;
        if (cause instanceof ApiError && cause.status === 401) {
          handleSessionExpired();
          return;
        }
        setLoadError(
          cause instanceof Error ? cause.message : 'Could not load messages.',
        );
      })
      .finally(() => {
        if (!aborted()) setLoading(false);
      });

    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conversationId]);

  // WebSocket lifecycle: connect on mount, backoff on unexpected close.
  useEffect(() => {
    if (!conversationId) return;
    let cancelled = false;

    function scheduleReconnect(): void {
      if (cancelled || fatalRef.current) return;
      const delay = Math.min(
        1000 * 2 ** Math.min(attemptRef.current, 4),
        MAX_RETRY_DELAY_MS,
      );
      attemptRef.current += 1;
      if (retryTimerRef.current !== null) clearTimeout(retryTimerRef.current);
      retryTimerRef.current = setTimeout(() => {
        retryTimerRef.current = null;
        if (!cancelled) void openSocket();
      }, delay);
    }

    async function openSocket(): Promise<void> {
      if (cancelled || fatalRef.current) return;

      const existing = socketRef.current;
      if (existing) {
        existing.onopen = null;
        existing.onmessage = null;
        existing.onerror = null;
        existing.onclose = null;
        existing.close();
        socketRef.current = null;
      }

      const token = await getToken();
      if (cancelled || fatalRef.current) return;
      if (!token) {
        handleSessionExpired();
        return;
      }

      let socket: WebSocket;
      try {
        socket = new WebSocket(conversationWsUrl(conversationId, token));
      } catch {
        scheduleReconnect();
        return;
      }
      socketRef.current = socket;

      socket.onopen = () => {
        if (cancelled || socketRef.current !== socket) {
          socket.close();
          return;
        }
        attemptRef.current = 0;
        setStatus('open');
        sendReceipt();
        if (hadSocketBeforeRef.current) void refreshLatest();
        hadSocketBeforeRef.current = true;
      };

      socket.onmessage = (event) => {
        if (cancelled || socketRef.current !== socket) return;
        handleFrame(String(event.data));
      };

      socket.onerror = () => {
        // `onclose` always follows; reconnect logic lives there.
      };

      socket.onclose = (event) => {
        if (socketRef.current !== socket) return;
        socketRef.current = null;
        if (cancelled) return;
        if (event.code === WS_CLOSE_CODES.UNAUTHENTICATED) {
          handleSessionExpired();
          return;
        }
        if (event.code === WS_CLOSE_CODES.NOT_A_MEMBER) {
          handleFatal('not_member');
          return;
        }
        setStatus('reconnecting');
        scheduleReconnect();
      };
    }

    reconnectRef.current = () => {
      if (cancelled || fatalRef.current) return;
      if (retryTimerRef.current !== null) {
        clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
      }
      attemptRef.current = 0;
      setStatus('connecting');
      void openSocket();
    };

    void openSocket();

    return () => {
      cancelled = true;
      reconnectRef.current = () => {};
      if (retryTimerRef.current !== null) {
        clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
      }
      const socket = socketRef.current;
      socketRef.current = null;
      if (socket) {
        socket.onopen = null;
        socket.onmessage = null;
        socket.onerror = null;
        socket.onclose = null;
        socket.close();
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conversationId]);

  // Timers cleanup.
  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
      if (retryTimerRef.current !== null) clearTimeout(retryTimerRef.current);
      if (typingClearTimerRef.current !== null) {
        clearTimeout(typingClearTimerRef.current);
      }
      if (sessionRedirectTimerRef.current !== null) {
        clearTimeout(sessionRedirectTimerRef.current);
      }
    };
  }, []);

  const canSend = Boolean(draft.trim()) && Boolean(myUserId) && !fatal;

  // Seed the peer's read position from the conversation payload — live
  // `chat.receipt` frames win once they arrive.
  useEffect(() => {
    if (!myUserId || participants.length === 0) return;
    const peer = participants.find(
      (participant) => participant.user !== myUserId,
    );
    setPeerLastReadAt((current) => current ?? peer?.last_read_at ?? null);
  }, [myUserId, participants]);

  /** My read position — drives the "Unread messages" divider. */
  const myLastReadAt = myUserId
    ? (participants.find((participant) => participant.user === myUserId)
        ?.last_read_at ?? null)
    : null;

  /** Newest own message — the only one that carries a delivery state. */
  const lastMine =
    messages.find(
      (message) => message.sender !== null && message.sender === myUserId,
    ) ?? null;

  /**
   * Oldest peer message I have not read yet. Null when there is nothing to
   * separate (never read anything in view, or everything already read).
   */
  const unreadDividerId = (() => {
    if (!myLastReadAt || messages.length === 0) return null;
    const readAt = Date.parse(myLastReadAt);
    if (!Number.isFinite(readAt)) return null;
    const oldest = Math.min(
      ...messages.map((message) => Date.parse(message.created_at)),
    );
    if (readAt < oldest) return null;
    const firstUnreadPeer = [...messages]
      .reverse()
      .find(
        (message) =>
          message.sender !== null &&
          message.sender !== myUserId &&
          Date.parse(message.created_at) > readAt,
      );
    return firstUnreadPeer ? firstUnreadPeer.id : null;
  })();

  function deliveryState(message: MessageDTO): DeliveryState {
    if (message.id.startsWith('local-')) return 'Sending…';
    const readAt = peerLastReadAt ? Date.parse(peerLastReadAt) : Number.NaN;
    if (Number.isFinite(readAt) && readAt >= Date.parse(message.created_at)) {
      return 'Read';
    }
    return 'Sent';
  }

  function handleComposerKeyPress(event: TextInputKeyPressEvent): void {
    // Web: Enter sends, Shift+Enter inserts a newline. Native keeps the
    // default multiline behaviour (Enter inserts a newline).
    if (Platform.OS !== 'web') return;
    const key = event.nativeEvent as unknown as {
      key?: string;
      shiftKey?: boolean;
      isComposing?: boolean;
    };
    if (key.key !== 'Enter' || key.shiftKey || key.isComposing) return;
    event.preventDefault();
    void handleSend();
  }

  function appendEmoji(emoji: string): void {
    handleDraftChange(`${draft}${emoji}`);
  }

  function renderMessage({ item }: { item: MessageDTO }) {
    const mine = item.sender !== null && item.sender === myUserId;
    const showUnreadDivider = item.id === unreadDividerId;
    const showDelivery = Boolean(lastMine) && item.id === lastMine?.id;
    const delivery = showDelivery ? deliveryState(item) : null;

    return (
      <>
        {showUnreadDivider ? (
          <View
            style={styles.dividerRow}
            accessibilityLabel="Unread messages"
            accessible
          >
            <View
              style={[styles.dividerLine, { backgroundColor: colors.border }]}
            />
            <ThemedText type="small" themeColor="textSecondary">
              Unread messages
            </ThemedText>
            <View
              style={[styles.dividerLine, { backgroundColor: colors.border }]}
            />
          </View>
        ) : null}
        <View style={[styles.bubbleRow, mine && styles.bubbleRowMine]}>
          <View
            style={[
              styles.bubble,
              {
                backgroundColor: mine ? colors.primary : colors.backgroundElement,
                borderColor: colors.border,
              },
            ]}
          >
            <ThemedText
              type="small"
              style={{
                color: mine ? colors.primaryText : colors.text,
                fontSize: 15,
                lineHeight: 21,
              }}
            >
              {item.body}
            </ThemedText>
            <ThemedText
              type="small"
              style={{
                fontSize: 11,
                color: mine ? colors.primaryText : colors.textSecondary,
                opacity: mine ? 0.75 : 1,
                alignSelf: mine ? 'flex-end' : 'flex-start',
              }}
            >
              {formatClockTime(item.created_at)}
            </ThemedText>
            {delivery ? (
              <ThemedText
                type="small"
                accessibilityLabel={`Message ${delivery}`}
                style={{
                  fontSize: 11,
                  lineHeight: 14,
                  color: mine ? colors.primaryText : colors.textSecondary,
                  opacity: 0.85,
                  alignSelf: 'flex-end',
                }}
              >
                {delivery}
              </ThemedText>
            ) : null}
          </View>
        </View>
      </>
    );
  }

  // Visually the top of an inverted list.
  function renderLoadEarlier() {
    if (!oldestCursor && !earlierError) return null;
    return (
      <View style={styles.earlierRow}>
        {earlierError ? (
          <ThemedText type="small" style={{ color: colors.danger }}>
            {earlierError}
          </ThemedText>
        ) : null}
        <Button
          label="Load earlier"
          variant="secondary"
          loading={loadingEarlier}
          onPress={() => void handleLoadEarlier()}
          style={styles.earlierButton}
        />
      </View>
    );
  }

  function renderEmpty() {
    if (loading) {
      return (
        <View
          style={styles.skeletonList}
          accessible
          accessibilityLabel="Loading messages"
        >
          {[68, 52, 60, 44].map((width, index) => (
            <View
              key={width}
              style={[
                styles.skeletonRow,
                index % 2 === 1 && styles.skeletonRowEnd,
              ]}
            >
              <SkeletonBlock width={`${width}%`} height={58} radius={14} />
            </View>
          ))}
        </View>
      );
    }
    return (
      <ThemedText type="small" themeColor="textSecondary" style={styles.empty}>
        No messages yet. Say hi!
      </ThemedText>
    );
  }

  return (
    <SafeAreaView
      edges={['bottom']}
      style={[styles.flex, { backgroundColor: colors.background }]}
    >
      <Stack.Screen options={{ title: peerName || 'Chat' }} />
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 88 : 0}
      >
        {!fatal && status !== 'open' ? (
          <View
            style={[
              styles.banner,
              { backgroundColor: colors.backgroundElement, borderColor: colors.border },
            ]}
          >
            <ThemedText type="small" themeColor="textSecondary">
              {status === 'connecting' ? 'Connecting…' : 'Reconnecting…'}
            </ThemedText>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Retry connection"
              onPress={() => reconnectRef.current()}
              hitSlop={8}
              style={styles.bannerAction}
            >
              <ThemedText type="smallBold" style={{ color: colors.primary }}>
                Retry
              </ThemedText>
            </Pressable>
          </View>
        ) : null}

        {!conversationId ? (
          <View style={styles.center}>
            <ThemedText type="small" themeColor="textSecondary">
              This conversation could not be opened.
            </ThemedText>
          </View>
        ) : fatal === 'session_expired' ? (
          <View style={styles.center}>
            <ThemedText type="smallBold" themeColor="textSecondary">
              Session expired
            </ThemedText>
          </View>
        ) : fatal === 'not_member' ? (
          <View style={styles.center}>
            <ThemedText type="small" themeColor="textSecondary">
              You are not a member of this conversation
            </ThemedText>
            <Button
              label="Go back"
              variant="secondary"
              onPress={() => router.back()}
              style={styles.backButton}
            />
          </View>
        ) : (
          <>
            {loadError ? (
              <ThemedText type="small" style={[styles.error, { color: colors.danger }]}>
                {loadError}
              </ThemedText>
            ) : null}

            <FlatList
              style={styles.flex}
              data={messages}
              inverted
              keyExtractor={(item) => item.id}
              renderItem={renderMessage}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={
                messages.length === 0 ? styles.emptyList : styles.listContent
              }
              ListFooterComponent={renderLoadEarlier}
              ListEmptyComponent={renderEmpty}
            />

            {sendError ? (
              <ThemedText type="small" style={[styles.error, { color: colors.danger }]}>
                {sendError}
              </ThemedText>
            ) : null}

            <View style={styles.typingRow}>
              {typingUsername ? (
                <ThemedText type="small" themeColor="textSecondary">
                  {typingUsername} is typing…
                </ThemedText>
              ) : null}
            </View>

            <View
              style={[styles.composerArea, { borderTopColor: colors.border }]}
            >
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
                contentContainerStyle={styles.emojiRow}
                accessibilityLabel="Quick emoji"
              >
                {QUICK_EMOJI.map((emoji) => (
                  <Pressable
                    key={emoji}
                    accessibilityRole="button"
                    accessibilityLabel={`Insert ${emoji}`}
                    onPress={() => appendEmoji(emoji)}
                    style={({ pressed }) => [
                      styles.emojiButton,
                      pressed && {
                        backgroundColor: colors.backgroundSelected,
                      },
                    ]}
                  >
                    <Text style={styles.emojiText}>{emoji}</Text>
                  </Pressable>
                ))}
              </ScrollView>

              <View style={styles.composer}>
                <TextInput
                  style={[
                    styles.input,
                    {
                      backgroundColor: colors.backgroundElement,
                      borderColor: colors.border,
                      color: colors.text,
                    },
                  ]}
                  value={draft}
                  onChangeText={handleDraftChange}
                  onKeyPress={handleComposerKeyPress}
                  placeholder={peerName ? `Message @${peerName}` : 'Message'}
                  placeholderTextColor={colors.textSecondary}
                  accessibilityLabel="Message"
                  accessibilityHint={
                    Platform.OS === 'web'
                      ? 'Press Enter to send, Shift+Enter for a new line'
                      : undefined
                  }
                  multiline
                  textAlignVertical="top"
                />
                <Button
                  label="Send"
                  onPress={() => void handleSend()}
                  disabled={!canSend}
                  style={styles.sendButton}
                />
              </View>
            </View>
          </>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginHorizontal: 12,
    marginTop: 8,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  bannerAction: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 4 },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    padding: 24,
  },
  backButton: { minHeight: 44, paddingHorizontal: 14, paddingVertical: 8 },
  error: { paddingHorizontal: 16, paddingTop: 8 },
  listContent: { paddingVertical: 8 },
  emptyList: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  empty: { textAlign: 'center' },
  skeletonList: { gap: 10, paddingVertical: 8 },
  skeletonRow: { flexDirection: 'row' },
  skeletonRowEnd: { justifyContent: 'flex-end' },
  earlierRow: { alignItems: 'center', gap: 8, paddingVertical: 12 },
  earlierButton: { minHeight: 44, paddingHorizontal: 14, paddingVertical: 8 },
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  dividerLine: { flex: 1, height: 1 },
  bubbleRow: {
    flexDirection: 'row',
    paddingHorizontal: 12,
    paddingVertical: 4,
    justifyContent: 'flex-start',
  },
  bubbleRowMine: { justifyContent: 'flex-end' },
  bubble: {
    maxWidth: '78%',
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 4,
  },
  typingRow: { paddingHorizontal: 16, minHeight: 20 },
  composerArea: {
    borderTopWidth: 1,
    paddingHorizontal: 12,
    paddingTop: 6,
    paddingBottom: 10,
    gap: 4,
  },
  emojiRow: { gap: 4, paddingBottom: 2, alignItems: 'center' },
  emojiButton: {
    minWidth: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
  },
  emojiText: { fontSize: 22, lineHeight: 26 },
  composer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 10,
  },
  input: {
    flex: 1,
    minHeight: 44,
    maxHeight: 144,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 15,
    lineHeight: 20,
  },
  sendButton: { minHeight: 44, paddingHorizontal: 18 },
});
