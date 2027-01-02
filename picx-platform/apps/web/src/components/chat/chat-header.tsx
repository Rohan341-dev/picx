"use client";

import { ArrowLeft, Info } from "lucide-react";

import { Avatar, Dropdown } from "@/components/ui";
import { cx, formatRelativeTime } from "@picx/shared-utils";
import type { ConversationDTO } from "@picx/api-types";

import { peerOf } from "./utils";

interface ChatHeaderProps {
  conversation: ConversationDTO;
  meId: string;
  onBack: () => void;
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function InfoRow({
  label,
  value,
  wrap,
}: {
  label: string;
  value: string;
  wrap?: boolean;
}) {
  return (
    <div className="flex items-start justify-between gap-4 py-1">
      <dt className="shrink-0 text-ink-muted">{label}</dt>
      <dd
        className={cx(
          "text-right text-ink",
          wrap ? "break-all" : "max-w-40 truncate",
        )}
      >
        {value}
      </dd>
    </div>
  );
}

export function ChatHeader({ conversation, meId, onBack }: ChatHeaderProps) {
  const peer = peerOf(conversation, meId);
  const name = peer?.username ?? "Conversation";
  const lastActivity = conversation.last_message_at ?? conversation.updated_at;

  return (
    <header className="flex shrink-0 items-center gap-3 border-b border-line bg-surface px-3 py-2.5 md:px-4">
      <button
        type="button"
        onClick={onBack}
        aria-label="Back to conversations"
        className="rounded-lg p-2 text-ink-muted transition-colors hover:bg-surface-2 hover:text-ink picx-focus-ring md:hidden"
      >
        <ArrowLeft className="h-5 w-5" aria-hidden />
      </button>

      <Avatar name={name} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold text-ink">{name}</p>
        {/* The API has no presence/last-seen endpoint — stay honest. */}
        <p className="truncate text-xs text-ink-muted">Direct message</p>
      </div>

      <Dropdown
        label="Conversation info"
        trigger={({ open, onClick, ref }) => (
          <button
            ref={ref}
            type="button"
            onClick={onClick}
            aria-expanded={open}
            aria-haspopup="menu"
            aria-label="Conversation info"
            className="rounded-lg p-2 text-ink-muted transition-colors hover:bg-surface-2 hover:text-ink picx-focus-ring"
          >
            <Info className="h-5 w-5" aria-hidden />
          </button>
        )}
      >
        <dl className="px-3 py-2 text-xs">
          <InfoRow
            label="Type"
            value={
              conversation.conversation_type === "direct"
                ? "Direct message"
                : "Group"
            }
          />
          <InfoRow
            label="Participants"
            value={String(conversation.participants.length)}
          />
          <InfoRow label="Created" value={formatDate(conversation.created_at)} />
          <InfoRow label="Last activity" value={formatRelativeTime(lastActivity)} />
          <InfoRow label="ID" value={conversation.id} wrap />
        </dl>
      </Dropdown>
    </header>
  );
}
