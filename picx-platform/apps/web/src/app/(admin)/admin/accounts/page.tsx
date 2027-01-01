"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

import { Avatar } from "@/components/avatar";
import { Badge } from "@/components/badge";
import { Button } from "@/components/button";
import { Card, PageHeader } from "@/components/card";
import { Input } from "@/components/input";
import { Spinner } from "@/components/spinner";
import { ApiError } from "@/lib/api-client";
import {
  adminErrorMessage,
  adminRequest,
  withQuery,
} from "@/lib/admin-api";
import { cx } from "@picx/shared-utils";
import type { AdminAccountDTO, Paginated } from "@picx/api-types";

const STATUS_OPTIONS = [
  { value: "", label: "All statuses" },
  { value: "active", label: "Active" },
  { value: "restricted", label: "Restricted" },
  { value: "suspended", label: "Suspended" },
] as const;

const selectClasses =
  "w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 picx-focus-ring transition-colors dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100";

function statusTone(status: AdminAccountDTO["status"]): "green" | "amber" | "red" {
  if (status === "active") return "green";
  if (status === "restricted") return "amber";
  return "red";
}

function formatDate(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function formatDateTime(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function AdminAccountsPage() {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<Paginated<AdminAccountDTO> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(query.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [query]);

  const load = useCallback(async (signal?: AbortSignal) => {
    const payload = await adminRequest<Paginated<AdminAccountDTO>>(
      withQuery("/admin/accounts/", {
        q: debouncedQuery,
        status: statusFilter,
        page,
      }),
      { signal },
    );
    setData(payload);
  }, [debouncedQuery, statusFilter, page]);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    load(controller.signal)
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) {
          setError(
            cause instanceof ApiError && cause.status === 403
              ? "You do not have permission to view accounts."
              : adminErrorMessage(cause, "Could not load accounts."),
          );
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [load]);

  async function runAction(
    account: AdminAccountDTO,
    action: string,
    body?: unknown,
  ): Promise<void> {
    setBusyId(account.id);
    setActionError(null);
    try {
      await adminRequest(`/admin/accounts/${account.id}/${action}/`, {
        method: "POST",
        body,
      });
      await load();
    } catch (cause) {
      setActionError(adminErrorMessage(cause, "The action failed."));
    } finally {
      setBusyId(null);
    }
  }

  const start = data && data.count > 0 ? (page - 1) * data.results.length + 1 : 0;
  const end = data ? start + data.results.length - 1 : 0;

  return (
    <div>
      <PageHeader
        title="Accounts"
        subtitle="Search, verify, and moderate user accounts."
      />

      <Card>
        <div className="flex flex-col gap-3 sm:flex-row">
          <div className="flex-1">
            <Input
              type="search"
              placeholder="Search by username, display name, or email"
              aria-label="Search accounts"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>
          <select
            aria-label="Filter by status"
            className={cx(selectClasses, "sm:w-48")}
            value={statusFilter}
            onChange={(event) => {
              setStatusFilter(event.target.value);
              setPage(1);
            }}
          >
            {STATUS_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>

        {actionError ? (
          <p
            role="alert"
            className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950 dark:text-red-300"
          >
            {actionError}
          </p>
        ) : null}

        {error ? (
          <p
            role="alert"
            className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950 dark:text-red-300"
          >
            {error}
          </p>
        ) : loading ? (
          <Spinner label="Loading accounts" />
        ) : data && data.results.length === 0 ? (
          <p className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
            No accounts match this filter.
          </p>
        ) : data ? (
          <>
            <div className="mt-4 overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs font-medium uppercase tracking-wide text-slate-500 dark:bg-slate-900 dark:text-slate-400">
                  <tr>
                    <th className="px-4 py-3">Username</th>
                    <th className="px-4 py-3">Display name</th>
                    <th className="px-4 py-3">Email</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Verified</th>
                    <th className="px-4 py-3">Registered</th>
                    <th className="px-4 py-3">Last active</th>
                    <th className="px-4 py-3">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 bg-white dark:divide-slate-800 dark:bg-slate-900">
                  {data.results.map((account) => {
                    const busy = busyId === account.id;
                    return (
                      <tr
                        key={account.id}
                        onClick={() => router.push(`/admin/accounts/${account.id}`)}
                        className="cursor-pointer transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/60"
                      >
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2">
                            <Avatar name={account.display_name || account.username} size="sm" />
                            <span className="font-medium text-slate-900 dark:text-white">
                              {account.username}
                            </span>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                          {account.display_name || "—"}
                        </td>
                        <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                          {account.email ?? "—"}
                        </td>
                        <td className="px-4 py-3">
                          <Badge tone={statusTone(account.status)}>
                            {account.status}
                          </Badge>
                        </td>
                        <td className="px-4 py-3">
                          <Badge tone={account.is_email_verified ? "green" : "slate"}>
                            {account.is_email_verified ? "Verified" : "Unverified"}
                          </Badge>
                        </td>
                        <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                          {formatDate(account.created_at)}
                        </td>
                        <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                          {formatDateTime(account.last_active_at)}
                        </td>
                        <td className="px-4 py-3">
                          <div
                            className="flex flex-wrap gap-2"
                            onClick={(event) => event.stopPropagation()}
                          >
                            <Button
                              size="sm"
                              variant="secondary"
                              disabled={busy || account.status === "active"}
                              onClick={() => void runAction(account, "activate")}
                            >
                              Activate
                            </Button>
                            <Button
                              size="sm"
                              variant="secondary"
                              disabled={busy || account.status === "suspended"}
                              onClick={() => void runAction(account, "suspend")}
                            >
                              Suspend
                            </Button>
                            <Button
                              size="sm"
                              variant="secondary"
                              disabled={busy || account.status === "restricted"}
                              onClick={() => void runAction(account, "restrict")}
                            >
                              Restrict
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              disabled={busy}
                              onClick={() =>
                                void runAction(account, "verify", {
                                  verified: !account.is_email_verified,
                                })
                              }
                            >
                              {account.is_email_verified ? "Unverify" : "Verify"}
                            </Button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="mt-4 flex items-center justify-between gap-3">
              <p className="text-sm text-slate-500 dark:text-slate-400">
                {data.count === 0
                  ? "No accounts"
                  : `Showing ${start}–${end} of ${data.count}`}
              </p>
              <div className="flex gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={page <= 1 || loading}
                  onClick={() => setPage((current) => Math.max(1, current - 1))}
                >
                  Previous
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={!data.next || loading}
                  onClick={() => setPage((current) => current + 1)}
                >
                  Next
                </Button>
              </div>
            </div>
          </>
        ) : null}
      </Card>
    </div>
  );
}
