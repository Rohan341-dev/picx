"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";

import { Avatar } from "@/components/avatar";
import { Button } from "@/components/button";
import { Card, PageHeader } from "@/components/card";
import { Input } from "@/components/input";
import { Spinner } from "@/components/spinner";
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

  useEffect(() => {
    const controller = new AbortController();
    loadLists(controller.signal)
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) {
          setListsError(errorMessage(cause));
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setListsLoading(false);
      });
    return () => controller.abort();
  }, [loadLists]);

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
    });
  }

  async function cancelSentRequest(user: PublicUserDTO): Promise<void> {
    const requestId = sentIdByUser.get(user.username);
    if (!requestId) return;
    await runAction(`search:${user.username}`, async () => {
      await apiRequest(`/friends/requests/${requestId}/`, { method: "DELETE" });
      await loadLists();
      patchResult(user.id, { friendship_status: "none" });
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
    });
  }

  async function rejectReceived(request: FriendRequestDTO): Promise<void> {
    await runAction(`received:${request.id}`, async () => {
      await apiRequest(`/friends/requests/${request.id}/reject/`, {
        method: "POST",
      });
      await loadLists();
      patchResult(request.sender.id, { friendship_status: "none" });
    });
  }

  async function cancelFromSentList(request: FriendRequestDTO): Promise<void> {
    await runAction(`sent:${request.id}`, async () => {
      await apiRequest(`/friends/requests/${request.id}/`, { method: "DELETE" });
      await loadLists();
      patchResult(request.recipient.id, { friendship_status: "none" });
    });
  }

  async function removeFriend(friend: FriendDTO): Promise<void> {
    if (!window.confirm(`Remove ${friend.user.display_name} from your friends?`)) {
      return;
    }
    await runAction(`friend:${friend.user.id}`, async () => {
      await apiRequest(`/friends/${friend.user.id}/`, { method: "DELETE" });
      await loadLists();
      patchResult(friend.user.id, { friendship_status: "none" });
    });
  }

  function renderSearchActions(user: PublicUserDTO) {
    const key = `search:${user.username}`;
    const busy = busyKey === key;
    const error = rowErrors[key];
    let controls: React.ReactNode;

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
            <Button
              size="sm"
              variant="ghost"
              disabled={!requestId || busy}
              title={
                requestId
                  ? "Cancel this friend request"
                  : "Open the Sent tab to cancel this request"
              }
              onClick={() => void cancelSentRequest(user)}
            >
              {busy ? "Cancelling…" : "Cancel"}
            </Button>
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
      <div className="flex flex-col items-end gap-1">
        <div className="flex flex-wrap justify-end gap-2">{controls}</div>
        {error ? (
          <p role="alert" className="max-w-56 text-right text-xs text-red-600 dark:text-red-400">
            {error}
          </p>
        ) : null}
      </div>
    );
  }

  function renderUserLine(
    displayName: string,
    username: string,
    meta?: string,
  ): React.ReactNode {
    return (
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium text-slate-900 dark:text-white">
          {displayName}
        </p>
        <p className="truncate text-sm text-slate-500 dark:text-slate-400">
          @{username}
          {meta ? ` · ${meta}` : ""}
        </p>
      </div>
    );
  }

  const counts: Record<Tab, number> = {
    received: received.length,
    sent: sent.length,
    friends: friends.length,
  };

  return (
    <div className="mx-auto max-w-4xl px-4 py-8">
      <PageHeader
        title="Friends"
        subtitle="Find people, answer requests, and start chats."
      />

      {listsError ? (
        <Card className="mb-6 border-red-200 bg-red-50 dark:border-red-900 dark:bg-red-950">
          <p className="text-sm text-red-700 dark:text-red-300">{listsError}</p>
        </Card>
      ) : null}

      <Card>
        <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
          Find people
        </h2>
        <div className="mt-3">
          <Input
            type="search"
            placeholder="Search by username or display name"
            aria-label="Search for people"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>

        {searchError ? (
          <p
            role="alert"
            className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950 dark:text-red-300"
          >
            {searchError}
          </p>
        ) : null}

        {query.trim() ? (
          <div className="mt-4">
            {searching ? (
              <Spinner label="Searching" />
            ) : results.length === 0 && searchDone ? (
              <p className="py-6 text-center text-sm text-slate-500 dark:text-slate-400">
                No one matches “{query.trim()}”.
              </p>
            ) : (
              <ul className="divide-y divide-slate-200 dark:divide-slate-800">
                {results.map((user) => (
                  <li
                    key={user.id}
                    className="flex flex-wrap items-center gap-3 py-3"
                  >
                    <Avatar name={user.display_name || user.username} />
                    {renderUserLine(
                      user.display_name || user.username,
                      user.username,
                    )}
                    {renderSearchActions(user)}
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : null}
      </Card>

      <div
        role="tablist"
        aria-label="Friend lists"
        className="mt-6 flex gap-1 rounded-lg border border-slate-200 bg-slate-50 p-1 dark:border-slate-800 dark:bg-slate-900"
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
                ? "bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-white"
                : "text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200",
            )}
          >
            {item.label} ({counts[item.id]})
          </button>
        ))}
      </div>

      <Card className="mt-4">
        {listsLoading ? (
          <Spinner label="Loading your lists" />
        ) : tab === "received" ? (
          received.length === 0 ? (
            <EmptyState
              title="No requests waiting"
              body="When someone sends you a friend request, it shows up here."
            />
          ) : (
            <ul className="divide-y divide-slate-200 dark:divide-slate-800">
              {received.map((request) => {
                const key = `received:${request.id}`;
                const busy = busyKey === key;
                const sender = request.sender;
                return (
                  <li key={request.id} className="space-y-2 py-3">
                    <div className="flex flex-wrap items-center gap-3">
                      <Avatar name={sender.display_name || sender.username} />
                      {renderUserLine(
                        sender.display_name || sender.username,
                        sender.username,
                        `requested ${formatRelativeTime(request.created_at)}`,
                      )}
                      <div className="flex gap-2">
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
                      </div>
                    </div>
                    {rowErrors[key] ? (
                      <p role="alert" className="text-sm text-red-600 dark:text-red-400">
                        {rowErrors[key]}
                      </p>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )
        ) : tab === "sent" ? (
          sent.length === 0 ? (
            <EmptyState
              title="No requests sent"
              body="Requests you send from search appear here until they are answered."
            />
          ) : (
            <ul className="divide-y divide-slate-200 dark:divide-slate-800">
              {sent.map((request) => {
                const key = `sent:${request.id}`;
                const busy = busyKey === key;
                const recipient = request.recipient;
                return (
                  <li key={request.id} className="space-y-2 py-3">
                    <div className="flex flex-wrap items-center gap-3">
                      <Avatar name={recipient.display_name || recipient.username} />
                      {renderUserLine(
                        recipient.display_name || recipient.username,
                        recipient.username,
                        `sent ${formatRelativeTime(request.created_at)}`,
                      )}
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={busy}
                        onClick={() => void cancelFromSentList(request)}
                      >
                        {busy ? "Cancelling…" : "Cancel"}
                      </Button>
                    </div>
                    {rowErrors[key] ? (
                      <p role="alert" className="text-sm text-red-600 dark:text-red-400">
                        {rowErrors[key]}
                      </p>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )
        ) : friends.length === 0 ? (
          <EmptyState
            title="No friends yet"
            body="Search above to find people and send a friend request."
          />
        ) : (
          <ul className="divide-y divide-slate-200 dark:divide-slate-800">
            {friends.map((friend) => {
              const key = `friend:${friend.user.id}`;
              const busy = busyKey === key;
              const user = friend.user;
              return (
                <li key={user.id} className="space-y-2 py-3">
                  <div className="flex flex-wrap items-center gap-3">
                    <Avatar name={user.display_name || user.username} />
                    {renderUserLine(
                      user.display_name || user.username,
                      user.username,
                      `friends since ${formatRelativeTime(friend.since)}`,
                    )}
                    <div className="flex gap-2">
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
                        onClick={() => void removeFriend(friend)}
                      >
                        Remove
                      </Button>
                    </div>
                  </div>
                  {rowErrors[key] ? (
                    <p role="alert" className="text-sm text-red-600 dark:text-red-400">
                      {rowErrors[key]}
                    </p>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </div>
  );
}

function EmptyState({ title, body }: { title: string; body: string }) {
  return (
    <div className="py-10 text-center">
      <h3 className="text-base font-semibold text-slate-900 dark:text-white">
        {title}
      </h3>
      <p className="mx-auto mt-1 max-w-sm text-sm text-slate-500 dark:text-slate-400">
        {body}
      </p>
    </div>
  );
}
