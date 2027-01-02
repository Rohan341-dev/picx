"use client";

import { MessageSquare, MoreHorizontal, Search, Users, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";

import { BlockedAccounts } from "@/components/friends/blocked-accounts";
import { UserRow } from "@/components/friends/user-row";
import { Card } from "@/components/card";
import { Input } from "@/components/input";
import {
  Button,
  Dialog,
  Dropdown,
  DropdownItem,
  DropdownSeparator,
  EmptyState,
  ErrorState,
  LinkButton,
  SkeletonList,
  useToast,
} from "@/components/ui";
import { ApiError, apiRequest } from "@/lib/api-client";
import { formatRelativeTime } from "@picx/shared-utils";
import type { FriendDTO, Paginated } from "@picx/api-types";

type ConfirmAction = { kind: "remove" | "block"; friend: FriendDTO };

function errorMessage(cause: unknown): string {
  if (cause instanceof ApiError) return cause.message;
  return cause instanceof Error ? cause.message : "Something went wrong.";
}

export default function ContactsPage() {
  const router = useRouter();
  const { toast } = useToast();

  const [friends, setFriends] = useState<FriendDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<ConfirmAction | null>(null);
  const [blockedVersion, setBlockedVersion] = useState(0);

  const load = useCallback((signal?: AbortSignal) => {
    apiRequest<Paginated<FriendDTO>>("/friends/", { signal })
      .then((data) => {
        setFriends(data.results);
        setError(null);
      })
      .catch((cause: unknown) => {
        if (!signal?.aborted) setError(errorMessage(cause));
      })
      .finally(() => {
        if (!signal?.aborted) setLoading(false);
      });
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const filtered = useMemo(() => {
    const trimmed = query.trim().toLowerCase();
    if (!trimmed) return friends;
    return friends.filter(
      (friend) =>
        friend.user.username.toLowerCase().includes(trimmed) ||
        (friend.user.display_name || "").toLowerCase().includes(trimmed),
    );
  }, [friends, query]);

  async function openChat(friend: FriendDTO): Promise<void> {
    const key = friend.user.id;
    setBusyId(key);
    try {
      const conversation = await apiRequest<{ id: string }>("/conversations/", {
        method: "POST",
        body: { username: friend.user.username },
      });
      router.push(`/chat?conversation=${conversation.id}`);
    } catch (cause: unknown) {
      toast(errorMessage(cause), { tone: "error" });
      setBusyId(null);
    }
  }

  async function confirmAction(): Promise<void> {
    if (!confirm) return;
    const { kind, friend } = confirm;
    const key = friend.user.id;
    setBusyId(key);
    try {
      if (kind === "remove") {
        await apiRequest(`/friends/${friend.user.id}/`, { method: "DELETE" });
        setFriends((prev) => prev.filter((item) => item.user.id !== friend.user.id));
        toast("Friend removed", { tone: "success" });
      } else {
        await apiRequest("/blocks/", {
          method: "POST",
          body: { username: friend.user.username },
        });
        setFriends((prev) => prev.filter((item) => item.user.id !== friend.user.id));
        setBlockedVersion((version) => version + 1);
        toast(`Blocked ${friend.user.username}`, { tone: "success" });
      }
      setConfirm(null);
    } catch (cause: unknown) {
      toast(errorMessage(cause), { tone: "error" });
    } finally {
      setBusyId(null);
    }
  }

  const confirmBusy = confirm !== null && busyId === confirm.friend.user.id;
  const confirmName = confirm
    ? confirm.friend.user.display_name || confirm.friend.user.username
    : "";

  return (
    <div className="h-full overflow-y-auto picx-scroll p-4 sm:p-6">
      <div className="space-y-4">
        <header>
          <h1 className="text-xl font-semibold tracking-tight text-ink">
            Contacts
          </h1>
          <p className="mt-0.5 text-sm text-ink-muted">
            Everyone you have added as a friend.
          </p>
        </header>

        <Card>
          <div className="border-b border-line px-4 py-3.5 sm:px-5">
            <h2 className="text-sm font-semibold text-ink">Your friends</h2>
            <p className="mt-0.5 text-xs text-ink-muted">
              {loading ? "Loading…" : `${friends.length} contact${friends.length === 1 ? "" : "s"}`}
            </p>
          </div>

          <div className="px-4 pt-4 sm:px-5">
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-faint"
                aria-hidden
              />
              <Input
                type="search"
                placeholder="Filter contacts…"
                aria-label="Filter contacts"
                className="pl-9 pr-9"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
              {query ? (
                <button
                  type="button"
                  aria-label="Clear filter"
                  onClick={() => setQuery("")}
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-ink-faint transition-colors hover:text-ink picx-focus-ring"
                >
                  <X className="h-4 w-4" aria-hidden />
                </button>
              ) : null}
            </div>
          </div>

          <div className="px-4 pb-4 pt-4 sm:px-5">
            {loading ? (
              <SkeletonList rows={4} />
            ) : error ? (
              <ErrorState message={error} onRetry={() => load()} />
            ) : friends.length === 0 ? (
              <EmptyState
                icon={<Users className="h-6 w-6" aria-hidden />}
                title="No contacts yet"
                description="Add friends from Find Friends and they will appear here."
                action={<LinkButton href="/friends" size="sm">Find friends</LinkButton>}
              />
            ) : filtered.length === 0 ? (
              <EmptyState
                compact
                icon={<Search className="h-6 w-6" aria-hidden />}
                title="No matches"
                description={`No contact matches “${query.trim()}”.`}
              />
            ) : (
              <ul className="divide-y divide-line rounded-lg border border-line">
                {filtered.map((friend) => {
                  const user = friend.user;
                  const busy = busyId === user.id;
                  return (
                    <li key={user.id}>
                      <UserRow
                        name={user.display_name || user.username}
                        username={user.username}
                        meta={`since ${formatRelativeTime(friend.since)}`}
                        action={
                          <>
                            <Button
                              size="sm"
                              disabled={busy}
                              onClick={() => void openChat(friend)}
                            >
                              {busy ? "Opening…" : "Open Chat"}
                            </Button>
                            <Dropdown
                              label={`Options for ${user.username}`}
                              trigger={({ open, onClick, ref }) => (
                                <button
                                  ref={ref}
                                  type="button"
                                  onClick={onClick}
                                  aria-expanded={open}
                                  aria-label={`Options for ${user.username}`}
                                  className="rounded-lg border border-line p-2 text-ink-muted transition-colors hover:bg-surface-2 hover:text-ink picx-focus-ring"
                                >
                                  <MoreHorizontal className="h-4 w-4" aria-hidden />
                                </button>
                              )}
                            >
                              <DropdownItem
                                disabled={busy}
                                onClick={() => {
                                  void openChat(friend);
                                }}
                              >
                                <MessageSquare className="h-4 w-4" aria-hidden />
                                Open chat
                              </DropdownItem>
                              <DropdownSeparator />
                              <DropdownItem
                                danger
                                onClick={() => setConfirm({ kind: "remove", friend })}
                              >
                                Remove friend
                              </DropdownItem>
                              <DropdownItem
                                danger
                                onClick={() => setConfirm({ kind: "block", friend })}
                              >
                                Block
                              </DropdownItem>
                            </Dropdown>
                          </>
                        }
                      />
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </Card>

        <Card>
          <BlockedAccounts key={blockedVersion} />
        </Card>
      </div>

      <Dialog
        open={confirm !== null}
        onClose={() => setConfirm(null)}
        size="sm"
        title={confirm?.kind === "block" ? "Block this person?" : "Remove friend?"}
        description={
          confirm?.kind === "block"
            ? `${confirmName} will be blocked and removed from your contacts.`
            : confirm
              ? `You and ${confirmName} will no longer be friends.`
              : undefined
        }
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirm(null)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              disabled={confirmBusy}
              onClick={() => void confirmAction()}
            >
              {confirmBusy
                ? "Working…"
                : confirm?.kind === "block"
                  ? "Block"
                  : "Remove"}
            </Button>
          </>
        }
      >
        <p className="text-sm text-ink-muted">
          {confirm?.kind === "block"
            ? "Blocking prevents them from messaging you or finding you in search. You can unblock later from this page."
            : "This removes the friendship on both sides. It does not block the person."}
        </p>
      </Dialog>
    </div>
  );
}
