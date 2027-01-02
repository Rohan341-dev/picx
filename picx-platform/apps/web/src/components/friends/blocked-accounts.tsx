"use client";

import { Ban } from "lucide-react";
import { useCallback, useEffect, useState } from "react";

import { Avatar } from "@/components/avatar";
import { Button } from "@/components/button";
import {
  EmptyState,
  ErrorState,
  SkeletonList,
  useToast,
} from "@/components/ui";
import { ApiError, apiRequest } from "@/lib/api-client";
import type { PublicUserDTO } from "@picx/api-types";

interface BlockListResponse {
  results: PublicUserDTO[];
}

function errorMessage(cause: unknown): string {
  if (cause instanceof ApiError) return cause.message;
  return cause instanceof Error ? cause.message : "Something went wrong.";
}

/**
 * Blocked accounts list (GET /blocks/) with Unblock (DELETE /blocks/{id}/).
 * Renders its own card content — wrap in <Card> if you need a border.
 */
export function BlockedAccounts() {
  const { toast } = useToast();
  const [items, setItems] = useState<PublicUserDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback((signal?: AbortSignal) => {
    apiRequest<BlockListResponse>("/blocks/", { signal })
      .then((data) => {
        setItems(data.results);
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

  async function unblock(user: PublicUserDTO): Promise<void> {
    setBusyId(user.id);
    try {
      await apiRequest(`/blocks/${user.id}/`, { method: "DELETE" });
      setItems((prev) => prev.filter((item) => item.id !== user.id));
      toast(`Unblocked ${user.username}`, { tone: "success" });
    } catch (cause: unknown) {
      toast(errorMessage(cause), { tone: "error" });
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div>
      <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3.5 sm:px-5">
        <div>
          <h2 className="text-sm font-semibold text-ink">Blocked accounts</h2>
          <p className="mt-0.5 text-xs text-ink-muted">
            People you cannot message or find.
          </p>
        </div>
        {!loading && !error ? (
          <span className="text-xs text-ink-muted">{items.length}</span>
        ) : null}
      </div>

      {loading ? (
        <SkeletonList rows={3} />
      ) : error ? (
        <ErrorState message={error} onRetry={() => load()} />
      ) : items.length === 0 ? (
        <EmptyState
          compact
          icon={<Ban className="h-6 w-6" aria-hidden />}
          title="No blocked accounts"
          description="People you block will show up here."
        />
      ) : (
        <ul className="divide-y divide-line">
          {items.map((user) => (
            <li
              key={user.id}
              className="flex flex-wrap items-center gap-3 px-4 py-3 sm:px-5"
            >
              <Avatar name={user.display_name || user.username} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-ink">
                  {user.display_name || user.username}
                </p>
                <p className="truncate text-sm text-ink-muted">
                  @{user.username}
                </p>
              </div>
              <Button
                size="sm"
                variant="secondary"
                disabled={busyId === user.id}
                onClick={() => void unblock(user)}
              >
                {busyId === user.id ? "Unblocking…" : "Unblock"}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
