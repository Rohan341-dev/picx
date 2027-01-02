"use client";

import { Check, CheckCheck, Clock } from "lucide-react";
import { useEffect, useLayoutEffect, useRef } from "react";

import {
  EmptyState,
  ErrorState,
  SkeletonMessages,
} from "@/components/ui";
import { cx, formatClockTime } from "@picx/shared-utils";
import type { MessageDTO } from "@picx/api-types";

import { isReadAt } from "./utils";

// Scroll restoration must run before paint on the client, but layout effects
// warn during SSR — fall back to a passive effect on the server.
const useIsomorphicLayoutEffect =
  typeof window !== "undefined" ? useLayoutEffect : useEffect;

/** Distance from the bottom (px) under which new messages auto-scroll into view. */
const STICK_THRESHOLD_PX = 120;

interface MessageListProps {
  messages: MessageDTO[];
  meId: string;
  loading: boolean;
  error: string | null;
  oldestCursor: string | null;
  typingName: string | null;
  unreadBeforeId: string | null;
  peerLastReadAt: string | null;
  /** Incremented by the thread whenever the user sends — forces a jump to bottom. */
  scrollToken: number;
  onLoadEarlier: () => Promise<void>;
  onRetry: () => void;
}

function DeliveryStatus({
  message,
  peerLastReadAt,
}: {
  message: MessageDTO;
  peerLastReadAt: string | null;
}) {
  const pending = message.id.startsWith("pending-");
  if (pending) {
    return (
      <span className="flex items-center gap-1">
        <Clock className="h-3 w-3" aria-hidden />
        <span className="sr-only">Sending</span>
      </span>
    );
  }
  if (isReadAt(message.created_at, peerLastReadAt)) {
    return (
      <span className="flex items-center gap-1">
        <CheckCheck className="h-3 w-3 text-brand-600" aria-hidden />
        <span className="sr-only">Read</span>
      </span>
    );
  }
  return (
    <span className="flex items-center gap-1">
      <Check className="h-3 w-3" aria-hidden />
      <span className="sr-only">Sent</span>
    </span>
  );
}

function UnreadDivider() {
  return (
    <div className="my-3 flex items-center gap-3" role="separator">
      <span className="h-px flex-1 bg-line" aria-hidden />
      <span className="text-[11px] font-semibold uppercase tracking-wide text-brand-600">
        Unread messages
      </span>
      <span className="h-px flex-1 bg-line" aria-hidden />
    </div>
  );
}

export function MessageList({
  messages,
  meId,
  loading,
  error,
  oldestCursor,
  typingName,
  unreadBeforeId,
  peerLastReadAt,
  scrollToken,
  onLoadEarlier,
  onRetry,
}: MessageListProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const stickRef = useRef(true);
  const restoreRef = useRef<number | null>(null);

  // Track whether the viewport sits at the bottom of the thread.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const onScroll = () => {
      stickRef.current =
        el.scrollHeight - el.scrollTop - el.clientHeight < STICK_THRESHOLD_PX;
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => el.removeEventListener("scroll", onScroll);
  }, []);

  // After prepending older messages, shift scrollTop so the view stays put.
  useIsomorphicLayoutEffect(() => {
    const el = scrollRef.current;
    const previous = restoreRef.current;
    if (!el || previous === null) return;
    const delta = el.scrollHeight - previous;
    if (delta > 0) el.scrollTop += delta;
    restoreRef.current = null;
  }, [messages]);

  // Keep the newest message in view when the user is already at the bottom.
  useEffect(() => {
    if (!stickRef.current) return;
    bottomRef.current?.scrollIntoView({ block: "end" });
  }, [messages, typingName, loading]);

  // Sending always jumps back to the bottom, even after scrolling up.
  useEffect(() => {
    if (scrollToken === 0) return;
    stickRef.current = true;
    bottomRef.current?.scrollIntoView({ block: "end" });
  }, [scrollToken]);

  const handleLoadEarlier = async () => {
    const el = scrollRef.current;
    restoreRef.current = el ? el.scrollHeight : null;
    stickRef.current = false;
    try {
      await onLoadEarlier();
    } finally {
      // If nothing was prepended there is no re-render to clear the marker.
      window.setTimeout(() => {
        restoreRef.current = null;
      }, 0);
    }
  };

  return (
    <div
      ref={scrollRef}
      role="log"
      aria-live="polite"
      aria-label="Messages"
      className="min-h-0 flex-1 overflow-y-auto px-4 py-4 picx-scroll"
    >
      {loading ? (
        <SkeletonMessages />
      ) : error ? (
        <ErrorState title="Could not load messages" message={error} onRetry={onRetry} />
      ) : messages.length === 0 ? (
        <EmptyState
          compact
          title="No messages yet"
          description="Say hello — your first message starts the conversation."
        />
      ) : (
        <ol className="space-y-3">
          {oldestCursor ? (
            <li className="flex justify-center pb-1">
              <button
                type="button"
                onClick={() => void handleLoadEarlier()}
                className="rounded-lg border border-line bg-surface px-3 py-1.5 text-xs font-medium text-ink-muted transition-colors hover:bg-surface-2 hover:text-ink picx-focus-ring"
              >
                Load earlier messages
              </button>
            </li>
          ) : null}

          {messages.map((message) => {
            const mine = message.sender === meId;
            const pending = message.id.startsWith("pending-");
            return (
              <li key={message.id}>
                {message.id === unreadBeforeId ? <UnreadDivider /> : null}
                <div className={cx("flex", mine ? "justify-end" : "justify-start")}>
                  <div className="min-w-0 max-w-[80%]">
                    <div
                      className={cx(
                        "whitespace-pre-wrap break-words rounded-2xl px-3.5 py-2 text-sm",
                        mine
                          ? "rounded-br-md bg-brand-600 text-white"
                          : "rounded-bl-md border border-line bg-surface text-ink",
                        pending && "opacity-70",
                      )}
                    >
                      {message.body}
                    </div>
                    <div
                      className={cx(
                        "mt-1 flex items-center gap-1.5 text-[10px] text-ink-faint",
                        mine ? "justify-end" : "justify-start",
                      )}
                    >
                      <time dateTime={message.created_at}>
                        {formatClockTime(message.created_at)}
                      </time>
                      {message.edited_at ? <span>(edited)</span> : null}
                      {mine ? (
                        <DeliveryStatus
                          message={message}
                          peerLastReadAt={peerLastReadAt}
                        />
                      ) : null}
                    </div>
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
      )}

      {typingName ? (
        <p className="mt-3 text-xs text-ink-muted">{typingName} is typing…</p>
      ) : null}

      <div ref={bottomRef} aria-hidden />
    </div>
  );
}
