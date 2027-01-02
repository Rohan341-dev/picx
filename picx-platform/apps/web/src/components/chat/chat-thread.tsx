"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";

import { useToast } from "@/components/ui";
import { apiRequest, tokenStorage } from "@/lib/api-client";
import type {
  ConversationClientMessage,
  ConversationDTO,
  ConversationServerMessage,
  MessageDTO,
  UserDTO,
} from "@picx/api-types";

import { ChatHeader } from "./chat-header";
import { Composer } from "./composer";
import { MessageList } from "./message-list";
import {
  conversationWsUrl,
  errorMessage,
  isAfter,
  laterOf,
  upsertMessage,
} from "./utils";

interface MessageHistory {
  results: MessageDTO[];
  oldest_cursor: string | null;
}

interface ChatThreadProps {
  conversation: ConversationDTO;
  me: UserDTO;
  onActivity: () => void;
  onBack: () => void;
}

export function ChatThread({ conversation, me, onActivity, onBack }: ChatThreadProps) {
  const router = useRouter();
  const { toast } = useToast();
  const conversationId = conversation.id;

  const [messages, setMessages] = useState<MessageDTO[]>([]);
  const [oldestCursor, setOldestCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [input, setInput] = useState("");
  const [connected, setConnected] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [typingName, setTypingName] = useState<string | null>(null);
  const [unreadBeforeId, setUnreadBeforeId] = useState<string | null>(null);
  const [scrollToken, setScrollToken] = useState(0);

  const initialParticipant = (userId: string) =>
    conversation.participants.find((p) => p.user === userId)?.last_read_at ?? null;

  const [myLastReadAt, setMyLastReadAt] = useState<string | null>(() =>
    initialParticipant(me.id),
  );
  const [peerLastReadAt, setPeerLastReadAt] = useState<string | null>(() => {
    const peer = conversation.participants.find((p) => p.user !== me.id);
    return peer?.last_read_at ?? null;
  });

  const wsRef = useRef<WebSocket | null>(null);
  const retryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const typingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastTypingSent = useRef(0);
  const myLastReadRef = useRef<string | null>(myLastReadAt);
  const peerLastReadRef = useRef<string | null>(peerLastReadAt);
  // Snapshot of my read marker when the conversation opened — receipts sent
  // while the socket connects must not erase the unread divider.
  const initialLastReadRef = useRef<string | null>(myLastReadAt);

  // Follow the freshest conversation snapshot (participants' last_read_at).
  useEffect(() => {
    const mine = conversation.participants.find((p) => p.user === me.id);
    const theirs = conversation.participants.find((p) => p.user !== me.id);
    if (mine?.last_read_at) {
      const next = laterOf(myLastReadRef.current, mine.last_read_at);
      myLastReadRef.current = next;
      setMyLastReadAt(next);
    }
    if (theirs?.last_read_at) {
      const next = laterOf(peerLastReadRef.current, theirs.last_read_at);
      peerLastReadRef.current = next;
      setPeerLastReadAt(next);
    }
  }, [conversation, me.id]);

  const sendReceipt = useCallback(() => {
    const now = new Date().toISOString();
    const ws = wsRef.current;
    if (ws?.readyState === WebSocket.OPEN) {
      const frame: ConversationClientMessage = {
        type: "receipt.update",
        last_read_at: now,
      };
      ws.send(JSON.stringify(frame));
    }
    myLastReadRef.current = laterOf(myLastReadRef.current, now);
    setMyLastReadAt(myLastReadRef.current);
  }, []);

  const clearTyping = useCallback(() => {
    setTypingName(null);
    if (typingTimer.current) clearTimeout(typingTimer.current);
  }, []);

  const loadHistory = useCallback(
    (signal?: AbortSignal) => {
      setLoading(true);
      setHistoryError(null);
      apiRequest<MessageHistory>(`/conversations/${conversationId}/messages/`, {
        signal,
      })
        .then((page) => {
          if (signal?.aborted) return;
          setMessages(page.results);
          setOldestCursor(page.oldest_cursor);
          // Unread divider is computed once per conversation load.
          const lastRead = initialLastReadRef.current;
          const firstUnread = lastRead
            ? page.results.find(
                (m) => m.sender !== me.id && isAfter(m.created_at, lastRead),
              )
            : null;
          setUnreadBeforeId(firstUnread?.id ?? null);
        })
        .catch((cause: unknown) => {
          if (!signal?.aborted) setHistoryError(errorMessage(cause));
        })
        .finally(() => {
          if (!signal?.aborted) setLoading(false);
        });
    },
    [conversationId, me.id],
  );

  // Load history + open the socket whenever the conversation changes.
  useEffect(() => {
    const controller = new AbortController();
    let disposed = false;
    let attempt = 0;

    setLoading(true);
    setHistoryError(null);
    setMessages([]);
    setOldestCursor(null);
    setStatus(null);
    setUnreadBeforeId(null);
    clearTyping();

    loadHistory(controller.signal);

    const token = tokenStorage.get();
    if (!token) {
      setStatus("Session expired. Sign in again.");
      return () => controller.abort();
    }

    const connect = () => {
      if (disposed) return;
      const ws = new WebSocket(conversationWsUrl(conversationId, token));
      wsRef.current = ws;

      ws.onopen = () => {
        if (disposed) return;
        attempt = 0;
        setConnected(true);
        setStatus(null);
        sendReceipt();
      };

      ws.onmessage = (event: MessageEvent<string>) => {
        if (disposed) return;
        let frame: ConversationServerMessage;
        try {
          frame = JSON.parse(event.data) as ConversationServerMessage;
        } catch {
          return;
        }
        switch (frame.type) {
          case "chat.welcome":
            sendReceipt();
            break;
          case "chat.message":
          case "chat.message.duplicate": {
            const incoming = frame.message;
            setMessages((list) => upsertMessage(list, incoming));
            if (incoming.sender !== me.id) {
              sendReceipt();
              clearTyping();
            }
            onActivity();
            break;
          }
          case "chat.typing": {
            if (frame.user_id === me.id) break;
            if (frame.state === "start") {
              setTypingName(frame.username);
              if (typingTimer.current) clearTimeout(typingTimer.current);
              typingTimer.current = setTimeout(
                () => setTypingName(null),
                4000,
              );
            } else {
              clearTyping();
            }
            break;
          }
          case "chat.receipt": {
            if (frame.user_id === me.id) {
              myLastReadRef.current = laterOf(
                myLastReadRef.current,
                frame.last_read_at,
              );
              setMyLastReadAt(myLastReadRef.current);
            } else {
              peerLastReadRef.current = laterOf(
                peerLastReadRef.current,
                frame.last_read_at,
              );
              setPeerLastReadAt(peerLastReadRef.current);
            }
            break;
          }
          case "error": {
            toast(frame.details, { tone: "error" });
            // The frame carries no client_message_id; if an optimistic bubble is
            // still awaiting its echo, roll back the newest one. A successful
            // echo arriving later re-inserts it via upsert.
            setMessages((list) => {
              for (let index = list.length - 1; index >= 0; index -= 1) {
                if (list[index]?.id.startsWith("pending-")) {
                  return list.filter((_, position) => position !== index);
                }
              }
              return list;
            });
            break;
          }
          default:
            break;
        }
      };

      ws.onclose = (event) => {
        if (disposed) return;
        setConnected(false);
        if (event.code === 4401) {
          tokenStorage.clear();
          setStatus("Session expired. Sign in again.");
          setTimeout(() => router.push("/login"), 700);
          return;
        }
        if (event.code === 4403) {
          setStatus("You are not a member of this conversation.");
          return;
        }
        attempt += 1;
        if (attempt <= 5) {
          setStatus("Reconnecting…");
          const delay = Math.min(1000 * 2 ** (attempt - 1), 10000);
          retryTimer.current = setTimeout(connect, delay);
        } else {
          setStatus("Connection lost.");
        }
      };
    };

    connect();

    return () => {
      disposed = true;
      controller.abort();
      if (retryTimer.current) clearTimeout(retryTimer.current);
      if (typingTimer.current) clearTimeout(typingTimer.current);
      wsRef.current?.close();
      wsRef.current = null;
    };
  }, [
    conversationId,
    me.id,
    onActivity,
    router,
    sendReceipt,
    clearTyping,
    loadHistory,
    toast,
  ]);

  const loadEarlier = useCallback(async () => {
    if (!oldestCursor) return;
    try {
      const page = await apiRequest<MessageHistory>(
        `/conversations/${conversationId}/messages/?before=${oldestCursor}`,
      );
      setMessages((list) => [...page.results, ...list]);
      setOldestCursor(page.oldest_cursor);
    } catch (cause: unknown) {
      toast(errorMessage(cause), { tone: "error" });
    }
  }, [conversationId, oldestCursor, toast]);

  const handleInputChange = useCallback((value: string) => {
    setInput(value);
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    const now = Date.now();
    if (value.trim() && now - lastTypingSent.current > 2000) {
      lastTypingSent.current = now;
      ws.send(
        JSON.stringify({
          type: "typing.start",
        } satisfies ConversationClientMessage),
      );
    }
    if (!value.trim()) {
      ws.send(
        JSON.stringify({
          type: "typing.stop",
        } satisfies ConversationClientMessage),
      );
      lastTypingSent.current = 0;
    }
  }, []);

  const send = useCallback(() => {
    const body = input.trim();
    if (!body) return;
    const clientMessageId = crypto.randomUUID();
    const optimistic: MessageDTO = {
      id: `pending-${clientMessageId}`,
      conversation: conversationId,
      sender: me.id,
      sender_device: null,
      client_message_id: clientMessageId,
      kind: "text",
      body,
      content_type: "text/plain",
      created_at: new Date().toISOString(),
      edited_at: null,
    };
    setMessages((list) => [...list, optimistic]);
    setInput("");
    setScrollToken((token) => token + 1);
    sendReceipt();

    const ws = wsRef.current;
    if (ws?.readyState === WebSocket.OPEN) {
      ws.send(
        JSON.stringify({
          type: "message.new",
          client_message_id: clientMessageId,
          body,
          kind: "text",
        } satisfies ConversationClientMessage),
      );
      ws.send(
        JSON.stringify({ type: "typing.stop" } satisfies ConversationClientMessage),
      );
      lastTypingSent.current = 0;
    } else {
      apiRequest<MessageDTO>(`/conversations/${conversationId}/messages/`, {
        method: "POST",
        body: { client_message_id: clientMessageId, body, kind: "text" },
      })
        .then((server) => setMessages((list) => upsertMessage(list, server)))
        .catch((cause: unknown) => {
          setMessages((list) =>
            list.filter((m) => m.client_message_id !== clientMessageId),
          );
          setInput((previous) => previous || body);
          toast(errorMessage(cause), { tone: "error" });
        });
    }
  }, [conversationId, input, me.id, sendReceipt, toast]);

  return (
    <div className="flex min-h-0 w-full flex-1 flex-col bg-canvas">
      <ChatHeader conversation={conversation} meId={me.id} onBack={onBack} />

      <MessageList
        messages={messages}
        meId={me.id}
        loading={loading}
        error={historyError}
        oldestCursor={oldestCursor}
        typingName={typingName}
        unreadBeforeId={unreadBeforeId}
        peerLastReadAt={peerLastReadAt}
        scrollToken={scrollToken}
        onLoadEarlier={loadEarlier}
        onRetry={() => loadHistory()}
      />

      {status ? (
        <div
          role="status"
          className="flex shrink-0 items-center justify-between gap-3 border-t border-line bg-surface-2 px-4 py-2 text-xs text-ink-muted"
        >
          <span>{status}</span>
          {status === "Connection lost." && !connected ? (
            <button
              type="button"
              className="font-semibold text-brand-600 underline picx-focus-ring"
              onClick={() => window.location.reload()}
            >
              Retry
            </button>
          ) : null}
        </div>
      ) : null}

      <Composer value={input} onChange={handleInputChange} onSend={send} />
    </div>
  );
}
