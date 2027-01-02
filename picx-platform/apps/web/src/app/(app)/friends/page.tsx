"use client";

import { MoreHorizontal, Search, Users, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";

import { UserRow } from "@/components/friends/user-row";
import { Button } from "@/components/button";
import { Card } from "@/components/card";
import { Input } from "@/components/input";
import {
  Dialog,
  Dropdown,
  DropdownItem,
  EmptyState,
  ErrorState,
  SkeletonList,
  useToast,
} from "@/components/ui";
import { ApiError, apiRequest } from "@/lib/api-client";
import { cx, formatRelativeTime } from "@picx/shared-utils";
import type {
  ConversationDTO,
  FriendDTO,
  FriendRequestDTO,
  Paginated,
  PublicUserDTO,
} from "@picx/api-types";

type Tab = "received" | "sent" | "friends";

const TABS: { id: Tab; label: string }[] = [
  { id: "received", label: "Received" },
  { id: "sent", label: "Sent" },
  { id: "friends", label: "Friends" },
];

interface SearchResponse {
  results: PublicUserDTO[];
}

function errorMessage(cause: unknown): string {
  if (cause instanceof ApiError) return cause.message;
  return cause instanceof Error ? cause.message : "Something went wrong.";
}

export default function FriendsPage() {
  const router = useRouter();
  const { toast } = useToast();

  const [tab, setTab] = useState<Tab>("received");
  const [received, setReceived] = useState<FriendRequestDTO[]>([]);
  const [sent, setSent] = useState<FriendRequestDTO[]>([]);
  const [friends, setFriends] = useState<FriendDTO[]>([]);
  const [listsLoading, setListsLoading] = useState(true);
  const [listsError, setListsError] = useState<string | null>(null);

  const [query, setQuery] = useState("");
  const [results, setResults] = useState<PublicUserDTO[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchDone, setSearchDone] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [rowErrors, setRowErrors] = useState<Record<string, string>>({});
  const [removeTarget, setRemoveTarget] = useState<FriendDTO | null>(null);

  const receivedIdByUser = useMemo(
    () => new Map(received.map((request) => [request.sender.username, request.id])),
    [received],
  );
  const sentIdByUser = useMemo(
    () => new Map(sent.map((request) => [request.recipient.username, request.id])),
    [sent],
  );

  const loadLists = useCallback(async (signal?: AbortSignal) => {
    const [incoming, outgoing, friendships] = await Promise.all([
      apiRequest<Paginated<FriendRequestDTO>>("/friends/requests/received/", {
        signal,
      }),
      apiRequest<Paginated<FriendRequestDTO>>("/friends/requests/sent/", {
        signal,
      }),
      apiRequest<Paginated<FriendDTO>>("/friends/", { signal }),
    ]);
    setReceived(incoming.results);
    setSent(outgoing.results);
    setFriends(friendships.results);
  }, []);

  const reloadLists = useCallback(async () => {
    setListsLoading(true);
    setListsError(null);
    try {
      await loadLists();
    } catch (cause: unknown) {
      setListsError(errorMessage(cause));
    } finally {
      setListsLoading(false);
    }
  }, [loadLists]);

  useEffect(() => {
    const controller = new AbortController();
    loadLists(controller.signal)
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) setListsError(errorMessage(cause));
      })
      .finally(() => {
        if (!controller.signal.aborted) setListsLoading(false);
      });
    return () => controller.abort();
  }, [loadLists]);

  // Debounced discovery search (300ms).
  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      setResults([]);
      setSearchDone(false);
      setSearchError(null);
      setSearching(false);
      return;
    }
    const controller = new AbortController();
    setSearching(true);
    const timer = setTimeout(() => {
      apiRequest<SearchResponse>(
        `/users/search/?q=${encodeURIComponent(trimmed)}`,
        { signal: controller.signal },
      )
        .then((data) => {
          setResults(data.results);
          setSearchDone(true);
          setSearchError(null);
        })
        .catch((cause: unknown) => {
          if (!controller.signal.aborted) setSearchError(errorMessage(cause));
        })
        .finally(() => {
          if (!controller.signal.aborted) setSearching(false);
        });
    }, 300);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  function patchResult(id: string, patch: Partial<PublicUserDTO>): void {
    setResults((prev) =>
      prev.map((user) => (user.id === id ? { ...user, ...patch } : user)),
    );
  }

  async function runAction(key: string, action: () => Promise<void>): Promise<void> {
    setBusyKey(key);
    setRowErrors((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
    try {
      await action();
    } catch (cause) {
      setRowErrors((prev) => ({ ...prev, [key]: errorMessage(cause) }));
    } finally {
      setBusyKey(null);
    }
  }

  async function sendRequest(user: PublicUserDTO): Promise<void> {
    await runAction(`search:${user.username}`, async () => {
      await apiRequest("/friends/requests/", {
        method: "POST",
        body: { username: user.username },
      });
      await loadLists();
      patchResult(user.id, { friendship_status: "request_sent" });
      toast("Request sent", { tone: "success" });
    });
  }

  async function cancelSentRequest(user: PublicUserDTO): Promise<void> {
    const requestId = sentIdByUser.get(user.username);
    if (!requestId) return;
    await runAction(`search:${user.username}`, async () => {
      await apiRequest(`/friends/requests/${requestId}/`, { method: "DELETE" });
      await loadLists();
      patchResult(user.id, { friendship_status: "none" });
      toast("Request cancelled", { tone: "success" });
    });
  }

  async function respondToRequest(
    user: PublicUserDTO,
    requestId: string,
    action: "accept" | "reject",
  ): Promise<void> {
    await runAction(`search:${user.username}`, async () => {
      await apiRequest(`/friends/requests/${requestId}/${action}/`, {
        method: "POST",
      });
      await loadLists();
      patchResult(user.id, {
        friendship_status: action === "accept" ? "friends" : "none",
      });
      toast(
        action === "accept" ? "You are now friends" : "Request declined",
        { tone: "success" },
      );
    });
  }

  async function openChat(username: string, key: string): Promise<void> {
    await runAction(key, async () => {
      const conversation = await apiRequest<ConversationDTO>("/conversations/", {
        method: "POST",
        body: { username },
      });
      router.push(`/chat?conversation=${conversation.id}`);
    });
  }

  async function acceptReceived(request: FriendRequestDTO): Promise<void> {
    await runAction(`received:${request.id}`, async () => {
      await apiRequest(`/friends/requests/${request.id}/accept/`, {
        method: "POST",
      });
      await loadLists();
      patchResult(request.sender.id, { friendship_status: "friends" });
      toast("You are now friends", { tone: "success" });
    });
  }

  async function rejectReceived(request: FriendRequestDTO): Promise<void> {
    await runAction(`received:${request.id}`, async () => {
      await apiRequest(`/friends/requests/${request.id}/reject/`, {
        method: "POST",
      });
      await loadLists();
      patchResult(request.sender.id, { friendship_status: "none" });
      toast("Request declined", { tone: "success" });
    });
  }

  async function cancelFromSentList(request: FriendRequestDTO): Promise<void> {
    await runAction(`sent:${request.id}`, async () => {
      await apiRequest(`/friends/requests/${request.id}/`, { method: "DELETE" });
      await loadLists();
      patchResult(request.recipient.id, { friendship_status: "none" });
      toast("Request cancelled", { tone: "success" });
    });
  }

  async function confirmRemoveFriend(friend: FriendDTO): Promise<void> {
    const key = `friend:${friend.user.id}`;
    setBusyKey(key);
    try {
      await apiRequest(`/friends/${friend.user.id}/`, { method: "DELETE" });
      await loadLists();
      patchResult(friend.user.id, { friendship_status: "none" });
      setRemoveTarget(null);
      toast("Friend removed", { tone: "success" });
    } catch (cause: unknown) {
      toast(errorMessage(cause), { tone: "error" });
    } finally {
      setBusyKey(null);
    }
  }

  function renderSearchActions(user: PublicUserDTO): ReactNode {
    const key = `search:${user.username}`;
    const busy = busyKey === key;
    const error = rowErrors[key];
    let controls: ReactNode;

    switch (user.friendship_status) {
      case "none":
        controls = (
          <Button size="sm" disabled={busy} onClick={() => void sendRequest(user)}>
            {busy ? "Sending…" : "Add Friend"}
          </Button>
        );
        break;
      case "request_sent": {
        const requestId = sentIdByUser.get(user.username);
        controls = (
          <>
            <Button size="sm" variant="secondary" disabled>
              Request Sent
            </Button>
            <Dropdown
              label="Friend request options"
              trigger={({ open, onClick, ref }) => (
                <button
                  ref={ref}
                  type="button"
                  onClick={onClick}
                  aria-expanded={open}
                  aria-label="Friend request options"
                  className="rounded-lg border border-line p-2 text-ink-muted transition-colors hover:bg-surface-2 hover:text-ink picx-focus-ring"
                >
                  <MoreHorizontal className="h-4 w-4" aria-hidden />
                </button>
              )}
            >
              <DropdownItem
                danger
                disabled={!requestId || busy}
                onClick={() => {
                  if (requestId) void cancelSentRequest(user);
                }}
              >
                {busy ? "Cancelling…" : "Cancel request"}
              </DropdownItem>
            </Dropdown>
          </>
        );
        break;
      }
      case "request_received": {
        const requestId = receivedIdByUser.get(user.username);
        controls = requestId ? (
          <>
            <Button
              size="sm"
              disabled={busy}
              onClick={() => void respondToRequest(user, requestId, "accept")}
            >
              {busy ? "Working…" : "Accept"}
            </Button>
            <Button
              size="sm"
              variant="secondary"
              disabled={busy}
              onClick={() => void respondToRequest(user, requestId, "reject")}
            >
              Reject
            </Button>
          </>
        ) : (
          <Button size="sm" variant="secondary" onClick={() => setTab("received")}>
            View Received
          </Button>
        );
        break;
      }
      case "friends":
        controls = (
          <Button size="sm" disabled={busy} onClick={() => void openChat(user.username, key)}>
            {busy ? "Opening…" : "Add Chat"}
          </Button>
        );
        break;
      case "self":
        controls = (
          <Button size="sm" variant="secondary" disabled>
            You
          </Button>
        );
        break;
      default:
        controls = (
          <Button size="sm" variant="secondary" disabled>
            Unavailable
          </Button>
        );
    }

    return (
      <>
        <div className="flex flex-wrap justify-end gap-2">{controls}</div>
        {error ? (
          <p role="alert" className="w-full text-right text-xs text-red-600 dark:text-red-400">
            {error}
          </p>
        ) : null}
      </>
    );
  }

  const counts: Record<Tab, number> = {
    received: received.length,
    sent: sent.length,
    friends: friends.length,
  };

  return (
    <div className="h-full overflow-y-auto picx-scroll p-4 sm:p-6">
      <div className="space-y-4">
        <header>
          <h1 className="text-xl font-semibold tracking-tight text-ink">
            Find Friends
          </h1>
          <p className="mt-0.5 text-sm text-ink-muted">
            Search for people and answer friend requests.
          </p>
        </header>

        <Card>
          <div className="border-b border-line px-4 py-3.5 sm:px-5">
            <h2 className="text-sm font-semibold text-ink">Search people</h2>
            <p className="mt-0.5 text-xs text-ink-muted">
              Find friends by username or display name.
            </p>
          </div>
          <div className="px-4 py-4 sm:px-5">
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-faint"
                aria-hidden
              />
              <Input
                type="search"
                placeholder="Search by username…"
                aria-label="Search for people"
                className="pl-9 pr-9"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
              {query ? (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => setQuery("")}
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-ink-faint transition-colors hover:text-ink picx-focus-ring"
                >
                  <X className="h-4 w-4" aria-hidden />
                </button>
              ) : null}
            </div>

            {searchError ? (
              <p
                role="alert"
                className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950 dark:text-red-300"
              >
                {searchError}
              </p>
            ) : null}

            {!query.trim() ? (
              <EmptyState
                compact
                icon={<Search className="h-6 w-6" aria-hidden />}
                title="Search for people by username"
                description="Type a name above to find friends and send requests."
              />
            ) : searching ? (
              <div className="mt-4">
                <SkeletonList rows={3} />
              </div>
            ) : results.length === 0 && searchDone ? (
              <div className="mt-4">
                <EmptyState
                  compact
                  icon={<Users className="h-6 w-6" aria-hidden />}
                  title="No matches"
                  description={`No one matches “${query.trim()}”.`}
                />
              </div>
            ) : (
              <ul className="mt-4 divide-y divide-line rounded-lg border border-line">
                {results.map((user) => (
                  <li key={user.id}>
                    <UserRow
                      name={user.display_name || user.username}
                      username={user.username}
                      action={renderSearchActions(user)}
                    />
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Card>

        <div
          role="tablist"
          aria-label="Friend lists"
          className="flex gap-1 rounded-lg border border-line bg-surface-2 p-1"
        >
          {TABS.map((item) => (
            <button
              key={item.id}
              role="tab"
              type="button"
              aria-selected={tab === item.id}
              onClick={() => setTab(item.id)}
              className={cx(
                "flex-1 rounded-md px-3 py-1.5 text-sm font-medium transition-colors picx-focus-ring",
                tab === item.id
                  ? "bg-surface text-brand-600 shadow-sm dark:text-brand-400"
                  : "text-ink-muted hover:text-ink",
              )}
            >
              {item.label} ({counts[item.id]})
            </button>
          ))}
        </div>

        <Card>
          {listsLoading ? (
            <SkeletonList rows={4} />
          ) : listsError ? (
            <ErrorState message={listsError} onRetry={() => void reloadLists()} />
          ) : tab === "received" ? (
            received.length === 0 ? (
              <EmptyState
                icon={<Users className="h-6 w-6" aria-hidden />}
                title="No requests waiting"
                description="When someone sends you a friend request, it shows up here."
              />
            ) : (
              <ul className="divide-y divide-line">
                {received.map((request) => {
                  const key = `received:${request.id}`;
                  const busy = busyKey === key;
                  const sender = request.sender;
                  return (
                    <li key={request.id}>
                      <UserRow
                        name={sender.display_name || sender.username}
                        username={sender.username}
                        meta={`requested ${formatRelativeTime(request.created_at)}`}
                        error={rowErrors[key]}
                        action={
                          <>
                            <Button
                              size="sm"
                              disabled={busy}
                              onClick={() => void acceptReceived(request)}
                            >
                              {busy ? "Working…" : "Accept"}
                            </Button>
                            <Button
                              size="sm"
                              variant="secondary"
                              disabled={busy}
                              onClick={() => void rejectReceived(request)}
                            >
                              Reject
                            </Button>
                          </>
                        }
                      />
                    </li>
                  );
                })}
              </ul>
            )
          ) : tab === "sent" ? (
            sent.length === 0 ? (
              <EmptyState
                icon={<Users className="h-6 w-6" aria-hidden />}
                title="No requests sent"
                description="Requests you send from search appear here until they are answered."
              />
            ) : (
              <ul className="divide-y divide-line">
                {sent.map((request) => {
                  const key = `sent:${request.id}`;
                  const busy = busyKey === key;
                  const recipient = request.recipient;
                  return (
                    <li key={request.id}>
                      <UserRow
                        name={recipient.display_name || recipient.username}
                        username={recipient.username}
                        meta={`sent ${formatRelativeTime(request.created_at)}`}
                        error={rowErrors[key]}
                        action={
                          <Button
                            size="sm"
                            variant="secondary"
                            disabled={busy}
                            onClick={() => void cancelFromSentList(request)}
                          >
                            {busy ? "Cancelling…" : "Cancel"}
                          </Button>
                        }
                      />
                    </li>
                  );
                })}
              </ul>
            )
          ) : friends.length === 0 ? (
            <EmptyState
              icon={<Users className="h-6 w-6" aria-hidden />}
              title="No friends yet"
              description="Search above to find people and send a friend request."
            />
          ) : (
            <ul className="divide-y divide-line">
              {friends.map((friend) => {
                const key = `friend:${friend.user.id}`;
                const busy = busyKey === key;
                const user = friend.user;
                return (
                  <li key={user.id}>
                    <UserRow
                      name={user.display_name || user.username}
                      username={user.username}
                      meta={`friends since ${formatRelativeTime(friend.since)}`}
                      error={rowErrors[key]}
                      action={
                        <>
                          <Button
                            size="sm"
                            disabled={busy}
                            onClick={() => void openChat(user.username, key)}
                          >
                            {busy ? "Opening…" : "Open Chat"}
                          </Button>
                          <Button
                            size="sm"
                            variant="danger"
                            disabled={busy}
                            onClick={() => setRemoveTarget(friend)}
                          >
                            Remove
                          </Button>
                        </>
                      }
                    />
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </div>

      <Dialog
        open={removeTarget !== null}
        onClose={() => setRemoveTarget(null)}
        size="sm"
        title="Remove friend?"
        description={
          removeTarget
            ? `You and ${removeTarget.user.display_name || removeTarget.user.username} will no longer be friends.`
            : undefined
        }
        footer={
          <>
            <Button variant="secondary" onClick={() => setRemoveTarget(null)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              disabled={removeTarget !== null && busyKey === `friend:${removeTarget.user.id}`}
              onClick={() => {
                if (removeTarget) void confirmRemoveFriend(removeTarget);
              }}
            >
              {removeTarget !== null && busyKey === `friend:${removeTarget.user.id}`
                ? "Removing…"
                : "Remove"}
            </Button>
          </>
        }
      >
        <p className="text-sm text-ink-muted">
          This removes the friendship on both sides. It does not block the person.
        </p>
      </Dialog>
    </div>
  );
}
