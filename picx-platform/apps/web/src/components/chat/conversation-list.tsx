"use client";

import { MessageSquare, X } from "lucide-react";
import { useState } from "react";

import {
  Avatar,
  EmptyState,
  ErrorState,
  Input,
  LinkButton,
  SkeletonList,
} from "@/components/ui";
import { cx, formatRelativeTime } from "@picx/shared-utils";
import type { ConversationDTO } from "@picx/api-types";

import { peerOf } from "./utils";

interface ConversationListProps {
  conversations: ConversationDTO[];
  loading: boolean;
  error: string | null;
  meId: string;
  selectedId: string | null;
  onSelect: (id: string) => void;
  onRetry: () => void;
}

export function ConversationList({
  conversations,
  loading,
  error,
  meId,
  selectedId,
  onSelect,
  onRetry,
}: ConversationListProps) {
  const [query, setQuery] = useState("");
  const trimmed = query.trim().toLowerCase();

  const filtered = trimmed
    ? conversations.filter((conversation) => {
        const peer = peerOf(conversation, meId);
        return (peer?.username ?? "").toLowerCase().includes(trimmed);
      })
    : conversations;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="border-b border-line px-4 pb-3 pt-4">
        <h1 className="text-base font-semibold text-ink">Chats</h1>
        <div className="relative mt-3">
          <Input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search conversations"
            aria-label="Search conversations"
            className="pr-9 [&::-webkit-search-cancel-button]:hidden"
          />
          {query ? (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => setQuery("")}
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-ink-faint transition-colors hover:text-ink picx-focus-ring"
            >
              <X className="h-3.5 w-3.5" aria-hidden />
            </button>
          ) : null}
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto picx-scroll">
        {loading ? (
          <SkeletonList />
        ) : error ? (
          <ErrorState
            title="Could not load conversations"
            message={error}
            onRetry={onRetry}
          />
        ) : filtered.length === 0 && trimmed ? (
          <EmptyState
            compact
            title="No matches"
            description={`No conversations match “${query.trim()}”.`}
          />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={<MessageSquare className="h-8 w-8" aria-hidden />}
            title="No conversations yet"
            description="Find a friend and start a chat from the Find Friends page."
            action={
              <LinkButton href="/friends" size="sm">
                Find Friends
              </LinkButton>
            }
          />
        ) : (
          <ul className="divide-y divide-line">
            {filtered.map((conversation) => {
              const peer = peerOf(conversation, meId);
              const name = peer?.username ?? "Conversation";
              const activity = conversation.last_message_at ?? conversation.updated_at;
              const selected = selectedId === conversation.id;
              return (
                <li key={conversation.id}>
                  <button
                    type="button"
                    onClick={() => onSelect(conversation.id)}
                    aria-current={selected ? "true" : undefined}
                    className={cx(
                      "flex w-full items-center gap-3 px-4 py-3 text-left transition-colors picx-focus-ring",
                      selected
                        ? "bg-brand-50 dark:bg-brand-950"
                        : "hover:bg-surface-2",
                    )}
                  >
                    <Avatar name={name} />
                    <span className="flex min-w-0 flex-1 items-center justify-between gap-2">
                      <span className="truncate text-sm font-semibold text-ink">
                        {name}
                      </span>
                      <span className="shrink-0 text-xs text-ink-faint">
                        {formatRelativeTime(activity)}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
