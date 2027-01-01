"use client";

import { useCallback, useEffect, useState } from "react";

import { Button } from "@/components/button";
import { Card, PageHeader } from "@/components/card";
import { Input } from "@/components/input";
import { Spinner } from "@/components/spinner";
import { adminErrorMessage, adminRequest, withQuery } from "@/lib/admin-api";
import type { AdminAuditLogDTO, Paginated } from "@picx/api-types";

function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function AdminAuditLogsPage() {
  const [action, setAction] = useState("");
  const [actor, setActor] = useState("");
  const [debouncedAction, setDebouncedAction] = useState("");
  const [debouncedActor, setDebouncedActor] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<Paginated<AdminAuditLogDTO> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedAction(action.trim());
      setDebouncedActor(actor.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [action, actor]);

  const load = useCallback(
    async (signal?: AbortSignal) => {
      const payload = await adminRequest<Paginated<AdminAuditLogDTO>>(
        withQuery("/admin/audit-logs/", {
          action: debouncedAction,
          actor: debouncedActor,
          page,
        }),
        { signal },
      );
      setData(payload);
    },
    [debouncedAction, debouncedActor, page],
  );

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    load(controller.signal)
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) {
          setError(adminErrorMessage(cause, "Could not load audit logs."));
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [load]);

  const start = data && data.count > 0 ? (page - 1) * data.results.length + 1 : 0;
  const end = data ? start + data.results.length - 1 : 0;

  return (
    <div>
      <PageHeader
        title="Audit logs"
        subtitle="Every administrative action, newest first."
      />

      <Card>
        <div className="grid gap-3 sm:grid-cols-2">
          <Input
            type="search"
            placeholder="Filter by action (e.g. account.suspend)"
            aria-label="Filter by action"
            value={action}
            onChange={(event) => setAction(event.target.value)}
          />
          <Input
            type="search"
            placeholder="Filter by actor"
            aria-label="Filter by actor"
            value={actor}
            onChange={(event) => setActor(event.target.value)}
          />
        </div>

        {error ? (
          <p
            role="alert"
            className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950 dark:text-red-300"
          >
            {error}
          </p>
        ) : loading ? (
          <Spinner label="Loading audit logs" />
        ) : data && data.results.length === 0 ? (
          <p className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
            No audit entries match this filter.
          </p>
        ) : data ? (
          <>
            <div className="mt-4 overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs font-medium uppercase tracking-wide text-slate-500 dark:bg-slate-900 dark:text-slate-400">
                  <tr>
                    <th className="px-4 py-3">Actor</th>
                    <th className="px-4 py-3">Action</th>
                    <th className="px-4 py-3">Target</th>
                    <th className="px-4 py-3">IP</th>
                    <th className="px-4 py-3">Timestamp</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 bg-white dark:divide-slate-800 dark:bg-slate-900">
                  {data.results.map((log) => (
                    <tr key={log.id}>
                      <td className="px-4 py-3 font-medium text-slate-900 dark:text-white">
                        {log.actor}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-600 dark:text-slate-300">
                        {log.action}
                      </td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                        {log.target_type}
                        {log.target_id ? (
                          <span className="block max-w-40 truncate font-mono text-xs text-slate-400 dark:text-slate-500">
                            {log.target_id}
                          </span>
                        ) : null}
                      </td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                        {log.ip_address ?? "—"}
                      </td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                        {formatDateTime(log.created_at)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="mt-4 flex items-center justify-between gap-3">
              <p className="text-sm text-slate-500 dark:text-slate-400">
                {data.count === 0
                  ? "No entries"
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
