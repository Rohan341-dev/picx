"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";

import { ChatThread } from "@/components/chat/chat-thread";
import { ConversationList } from "@/components/chat/conversation-list";
import {
  errorMessage,
  unwrapConversations,
  type ConversationPage,
} from "@/components/chat/utils";
import { EmptyState, ErrorState, Spinner } from "@/components/ui";
import { apiRequest } from "@/lib/api-client";
import { cx } from "@picx/shared-utils";
import type { ConversationDTO, UserDTO } from "@picx/api-types";

function ChatPageInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const paramId = searchParams.get("conversation");

  const [me, setMe] = useState<UserDTO | null>(null);
  const [meLoading, setMeLoading] = useState(true);
  const [meError, setMeError] = useState<string | null>(null);
  const [conversations, setConversations] = useState<ConversationDTO[]>([]);
  const [listLoading, setListLoading] = useState(true);
  const [listError, setListError] = useState<string | null>(null);
  const [autoId, setAutoId] = useState<string | null>(null);
  const hasListRef = useRef(false);

  const loadConversations = useCallback(() => {
    apiRequest<ConversationPage>("/conversations/")
      .then((payload) => {
        setConversations(unwrapConversations(payload));
        setListError(null);
        hasListRef.current = true;
      })
      .catch((cause: unknown) => {
        // Only surface the failure when nothing has loaded yet; a failed
        // background refresh simply keeps the current list on screen.
        if (!hasListRef.current) setListError(errorMessage(cause));
      })
      .finally(() => setListLoading(false));
  }, []);

  const init = useCallback(() => {
    setMeLoading(true);
    setMeError(null);
    apiRequest<UserDTO>("/auth/me/")
      .then((user) => {
        setMe(user);
        setMeLoading(false);
        loadConversations();
      })
      .catch((cause: unknown) => {
        setMeError(errorMessage(cause));
        setMeLoading(false);
      });
  }, [loadConversations]);

  useEffect(() => {
    init();
  }, [init]);

  // Wide screens open the newest conversation when the URL has no selection;
  // phones always start on the list (back button returns here).
  useEffect(() => {
    if (paramId || autoId || listLoading) return;
    if (!window.matchMedia("(min-width: 768px)").matches) return;
    setAutoId(conversations[0]?.id ?? null);
  }, [paramId, autoId, listLoading, conversations]);

  // Leaving ?conversation= (browser back) returns to the list.
  const previousParamRef = useRef<string | null>(paramId);
  useEffect(() => {
    const previous = previousParamRef.current;
    previousParamRef.current = paramId;
    if (previous && !paramId) setAutoId(null);
  }, [paramId]);

  const selectedId = paramId ?? autoId;
  const selected = selectedId
    ? (conversations.find((c) => c.id === selectedId) ?? null)
    : null;

  const select = useCallback(
    (id: string) => {
      // Select locally first so the pane switches without waiting on navigation.
      setAutoId(id);
      if (paramId !== id) {
        router.replace(`/chat?conversation=${id}`, { scroll: false });
      }
    },
    [paramId, router],
  );

  const deselect = useCallback(() => {
    setAutoId(null);
    router.replace("/chat", { scroll: false });
  }, [router]);

  if (meLoading) {
    return (
      <div className="grid h-full place-items-center bg-canvas">
        <Spinner label="Loading chats" />
      </div>
    );
  }

  if (meError || !me) {
    return (
      <div className="grid h-full place-items-center bg-canvas px-4">
        <ErrorState
          title="Could not load your account"
          message={meError ?? "Something went wrong."}
          onRetry={init}
        />
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 w-full overflow-hidden bg-canvas pb-[calc(env(safe-area-inset-bottom)+3.5rem)] md:pb-0">
      <aside
        aria-label="Conversations"
        className={cx(
          "w-full shrink-0 flex-col border-r border-line bg-surface md:w-80",
          selected ? "hidden md:flex" : "flex",
        )}
      >
        <ConversationList
          conversations={conversations}
          loading={listLoading}
          error={listError}
          meId={me.id}
          selectedId={selectedId}
          onSelect={select}
          onRetry={loadConversations}
        />
      </aside>

      <section
        aria-label="Conversation"
        className={cx(
          "min-h-0 min-w-0 flex-1 flex-col",
          selected ? "flex" : "hidden md:flex",
        )}
      >
        {selected ? (
          <ChatThread
            key={selected.id}
            conversation={selected}
            me={me}
            onActivity={loadConversations}
            onBack={deselect}
          />
        ) : (
          <div className="grid h-full place-items-center bg-canvas px-4">
            <EmptyState
              title="Select a conversation"
              description="Choose a chat from the list to start messaging."
            />
          </div>
        )}
      </section>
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
