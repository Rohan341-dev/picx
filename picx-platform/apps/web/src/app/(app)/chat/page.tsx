"use client";

import { ArrowLeft, MessageSquareOff, Send } from "lucide-react";
import { useRouter } from "next/navigation";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";

import { Avatar } from "@/components/avatar";
import { Card, PageHeader } from "@/components/card";
import { Button } from "@/components/button";
import { Input } from "@/components/input";
import { Spinner } from "@/components/spinner";
import { apiRequest, API_URL, tokenStorage } from "@/lib/api-client";
import { cx, formatClockTime, formatRelativeTime } from "@picx/shared-utils";
import type {
  ConversationClientMessage,
  ConversationDTO,
  ConversationServerMessage,
  MessageDTO,
  Paginated,
  UserDTO,
} from "@picx/api-types";

type ConversationPage = ConversationDTO[] | Paginated<ConversationDTO>;

function unwrapConversations(payload: ConversationPage): ConversationDTO[] {
  return Array.isArray(payload) ? payload : payload.results;
}

function conversationWsUrl(conversationId: string, token: string): string {
  const base = API_URL.replace(/\/api\/v1\/?$/, "");
  const url = new URL(`/ws/v1/conversations/${conversationId}/`, base);
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  url.searchParams.set("token", token);
  return url.toString();
}

function peerOf(conversation: ConversationDTO, meId: string) {
  return (
    conversation.participants.find((p) => p.user !== meId) ??
    conversation.participants[0]
  );
}

/** Insert a message, replacing an optimistic copy with the same client id. */
function upsertMessage(list: MessageDTO[], incoming: MessageDTO): MessageDTO[] {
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

interface MessagePaneProps {
  conversationId: string;
  me: UserDTO;
  onActivity: () => void;
}

function MessagePane({ conversationId, me, onActivity }: MessagePaneProps) {
  const router = useRouter();
  const [messages, setMessages] = useState<MessageDTO[]>([]);
  const [oldestCursor, setOldestCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [input, setInput] = useState("");
  const [connected, setConnected] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [typingName, setTypingName] = useState<string | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const retryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const typingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastTypingSent = useRef(0);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const paneRef = useRef<HTMLDivElement | null>(null);

  const sendReceipt = useCallback(() => {
    const ws = wsRef.current;
    if (ws?.readyState === WebSocket.OPEN) {
      const frame: ConversationClientMessage = {
        type: "receipt.update",
        last_read_at: new Date().toISOString(),
      };
      ws.send(JSON.stringify(frame));
    }
  }, []);

  const clearTyping = useCallback(() => {
    setTypingName(null);
    if (typingTimer.current) clearTimeout(typingTimer.current);
  }, []);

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
    clearTyping();

    apiRequest<{ results: MessageDTO[]; oldest_cursor: string | null }>(
      `/conversations/${conversationId}/messages/`,
      { signal: controller.signal },
    )
      .then((page) => {
        if (disposed) return;
        setMessages(page.results);
        setOldestCursor(page.oldest_cursor);
      })
      .catch((cause: unknown) => {
        if (!disposed && !controller.signal.aborted) {
          setHistoryError(
            cause instanceof Error ? cause.message : "Could not load messages.",
          );
        }
      })
      .finally(() => {
        if (!disposed && !controller.signal.aborted) setLoading(false);
      });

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
          case "error":
            setStatus(frame.details);
            break;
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
  }, [conversationId, me.id, onActivity, router, sendReceipt, clearTyping]);

  // Keep the latest message in view.
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: "end" });
  }, [messages.length, typingName]);

  const loadEarlier = () => {
    if (!oldestCursor) return;
    apiRequest<{ results: MessageDTO[]; oldest_cursor: string | null }>(
      `/conversations/${conversationId}/messages/?before=${oldestCursor}`,
    )
      .then((page) => {
        setMessages((list) => [...page.results, ...list]);
        setOldestCursor(page.oldest_cursor);
      })
      .catch((cause: unknown) =>
        setHistoryError(
          cause instanceof Error ? cause.message : "Could not load more.",
        ),
      );
  };

  const handleInputChange = (value: string) => {
    setInput(value);
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    const now = Date.now();
    if (value.trim() && now - lastTypingSent.current > 2000) {
      lastTypingSent.current = now;
      ws.send(JSON.stringify({ type: "typing.start" } satisfies ConversationClientMessage));
    }
    if (!value.trim()) {
      ws.send(JSON.stringify({ type: "typing.stop" } satisfies ConversationClientMessage));
      lastTypingSent.current = 0;
    }
  };

  const send = () => {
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
      ws.send(JSON.stringify({ type: "typing.stop" } satisfies ConversationClientMessage));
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
          setStatus(
            cause instanceof Error ? cause.message : "Could not send message.",
          );
        });
    }
  };

  return (
    <div className="flex h-full min-h-[480px] flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
      <div
        ref={paneRef}
        className="flex-1 space-y-3 overflow-y-auto px-4 py-4"
        aria-live="polite"
      >
        {loading ? (
          <Spinner label="Loading messages" />
        ) : historyError ? (
          <p className="text-sm text-red-600 dark:text-red-400">{historyError}</p>
        ) : messages.length === 0 ? (
          <p className="pt-8 text-center text-sm text-slate-500 dark:text-slate-400">
            No messages yet. Say hello!
          </p>
        ) : (
          <>
            {oldestCursor && messages.length >= 50 ? (
              <div className="flex justify-center pb-2">
                <Button variant="ghost" size="sm" onClick={loadEarlier}>
                  Load earlier messages
                </Button>
              </div>
            ) : null}
            {messages.map((message) => {
              const mine = message.sender === me.id;
              return (
                <div
                  key={message.id}
                  className={cx("flex", mine ? "justify-end" : "justify-start")}
                >
                  <div
                    className={cx(
                      "max-w-[75%] rounded-2xl px-3.5 py-2 text-sm",
                      mine
                        ? "bg-brand-600 text-white"
                        : "bg-slate-100 text-slate-900 dark:bg-slate-800 dark:text-slate-100",
                      message.id.startsWith("pending-") && "opacity-70",
                    )}
                  >
                    <p className="whitespace-pre-wrap break-words">{message.body}</p>
                    <p
                      className={cx(
                        "mt-1 text-right text-[10px]",
                        mine ? "text-brand-100" : "text-slate-400 dark:text-slate-500",
                      )}
                    >
                      {formatClockTime(message.created_at)}
                    </p>
                  </div>
                </div>
              );
            })}
          </>
        )}
        {typingName ? (
          <p className="text-xs italic text-slate-400 dark:text-slate-500">
            {typingName} is typing…
          </p>
        ) : null}
        <div ref={bottomRef} />
      </div>

      {status ? (
        <p className="border-t border-slate-200 bg-amber-50 px-4 py-2 text-xs text-amber-700 dark:border-slate-700 dark:bg-amber-950 dark:text-amber-300">
          {status}
          {!connected && status === "Connection lost." ? (
            <button
              type="button"
              className="ml-2 font-semibold underline"
              onClick={() => window.location.reload()}
            >
              Retry
            </button>
          ) : null}
        </p>
      ) : null}

      <form
        className="flex items-center gap-2 border-t border-slate-200 p-3 dark:border-slate-700"
        onSubmit={(event) => {
          event.preventDefault();
          send();
        }}
      >
        <Input
          value={input}
          onChange={(event) => handleInputChange(event.target.value)}
          placeholder="Type a message…"
          aria-label="Message"
          autoComplete="off"
        />
        <Button type="submit" disabled={!input.trim()} aria-label="Send">
          <Send className="h-4 w-4" aria-hidden />
        </Button>
      </form>
    </div>
  );
}

interface ConversationListProps {
  conversations: ConversationDTO[];
  me: UserDTO;
  selectedId: string | null;
  onSelect: (id: string) => void;
}

function ConversationList({
  conversations,
  me,
  selectedId,
  onSelect,
}: ConversationListProps) {
  if (conversations.length === 0) {
    return (
      <div className="flex flex-col items-center gap-2 px-4 py-10 text-center">
        <MessageSquareOff
          className="h-8 w-8 text-slate-400 dark:text-slate-500"
          aria-hidden
        />
        <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">
          No conversations yet
        </p>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Find a friend and start a chat from the Friends page.
        </p>
      </div>
    );
  }
  return (
    <ul className="divide-y divide-slate-100 dark:divide-slate-800">
      {conversations.map((conversation) => {
        const peer = peerOf(conversation, me.id);
        const name = peer?.username ?? "Conversation";
        const activity = conversation.last_message_at ?? conversation.updated_at;
        return (
          <li key={conversation.id}>
            <button
              type="button"
              onClick={() => onSelect(conversation.id)}
              className={cx(
                "flex w-full items-center gap-3 px-4 py-3 text-left transition-colors",
                selectedId === conversation.id
                  ? "bg-brand-50 dark:bg-brand-950"
                  : "hover:bg-slate-50 dark:hover:bg-slate-800/60",
              )}
            >
              <Avatar name={name} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold text-slate-900 dark:text-white">
                  {name}
                </span>
                <span className="block text-xs text-slate-500 dark:text-slate-400">
                  {formatRelativeTime(activity)}
                </span>
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function ChatPageInner() {
  const router = useRouter();
  const [me, setMe] = useState<UserDTO | null>(null);
  const [conversations, setConversations] = useState<ConversationDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [historyLoaded, setHistoryLoaded] = useState(false);

  const loadConversations = useCallback(() => {
    apiRequest<ConversationPage>("/conversations/")
      .then((payload) => setConversations(unwrapConversations(payload)))
      .catch((cause: unknown) => {
        if (!historyLoaded) {
          setError(
            cause instanceof Error ? cause.message : "Could not load chats.",
          );
        }
      })
      .finally(() => setLoading(false));
  }, [historyLoaded]);

  useEffect(() => {
    const controller = new AbortController();
    apiRequest<UserDTO>("/auth/me/", { signal: controller.signal })
      .then((user) => {
        setMe(user);
        loadConversations();
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) {
          setError(
            cause instanceof Error ? cause.message : "Could not load your account.",
          );
          setLoading(false);
        }
      });
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Read ?conversation=<id> (from Friends "Add Chat" / list selection).
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const fromUrl = params.get("conversation");
    if (fromUrl) setSelectedId(fromUrl);
    else if (!historyLoaded && conversations.length > 0) {
      setSelectedId(conversations[0]!.id);
    }
    if (!historyLoaded && conversations.length >= 0) setHistoryLoaded(true);
  }, [conversations, historyLoaded]);

  const select = (id: string) => {
    setSelectedId(id);
    router.replace(`/chat?conversation=${id}`, { scroll: false });
  };

  if (loading) return <Spinner label="Loading chats" />;

  const selected = conversations.find((c) => c.id === selectedId) ?? null;

  return (
    <div className="mx-auto flex max-w-6xl flex-col px-4 py-8">
      <PageHeader title="Chats" subtitle={me ? `Signed in as ${me.username}` : undefined} />

      {error ? (
        <Card className="border-red-200 bg-red-50 dark:border-red-900 dark:bg-red-950">
          <p className="text-sm text-red-700 dark:text-red-300">{error}</p>
        </Card>
      ) : (
        <div className="grid min-h-[560px] gap-4 md:grid-cols-[300px_1fr]">
          <div
            className={cx(
              "overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900",
              selected && "hidden md:block",
            )}
            aria-label="Conversations"
          >
            <ConversationList
              conversations={conversations}
              me={me!}
              selectedId={selectedId}
              onSelect={select}
            />
          </div>

          <div className={cx("min-h-[480px]", !selected && "hidden md:block")}>
            {selected && me ? (
              <div className="flex h-full flex-col">
                <div className="mb-3 flex items-center gap-2 md:hidden">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setSelectedId(null);
                      router.replace("/chat", { scroll: false });
                    }}
                    aria-label="Back to conversations"
                  >
                    <ArrowLeft className="h-4 w-4" aria-hidden />
                  </Button>
                  <span className="text-sm font-semibold">
                    {peerOf(selected, me.id)?.username}
                  </span>
                </div>
                <MessagePane
                  key={selected.id}
                  conversationId={selected.id}
                  me={me}
                  onActivity={loadConversations}
                />
              </div>
            ) : (
              <Card className="flex h-full items-center justify-center text-center">
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  Select a conversation to start chatting.
                </p>
              </Card>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default function ChatPage() {
  return (
    <Suspense fallback={<Spinner label="Loading chats" />}>
      <ChatPageInner />
    </Suspense>
  );
}
