"use client";

import { useCallback, useEffect, useState } from "react";

import { Badge } from "@/components/badge";
import { Button } from "@/components/button";
import { Card, PageHeader } from "@/components/card";
import { Spinner } from "@/components/spinner";
import { adminErrorMessage, adminRequest, withQuery } from "@/lib/admin-api";
import { cx, formatRelativeTime } from "@picx/shared-utils";
import type { AdminReportDTO, Paginated } from "@picx/api-types";

type StatusFilter = "" | "open" | "reviewing" | "resolved" | "dismissed";

const FILTER_CHIPS: { value: StatusFilter; label: string }[] = [
  { value: "", label: "All" },
  { value: "open", label: "Open" },
  { value: "reviewing", label: "Reviewing" },
  { value: "resolved", label: "Resolved" },
  { value: "dismissed", label: "Dismissed" },
];

function statusTone(
  status: AdminReportDTO["status"],
): "amber" | "sky" | "green" | "slate" {
  if (status === "open") return "amber";
  if (status === "reviewing") return "sky";
  if (status === "resolved") return "green";
  return "slate";
}

export default function AdminReportsPage() {
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<Paginated<AdminReportDTO> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(
    async (signal?: AbortSignal) => {
      const payload = await adminRequest<Paginated<AdminReportDTO>>(
        withQuery("/admin/reports/", { status: statusFilter, page }),
        { signal },
      );
      setData(payload);
    },
    [statusFilter, page],
  );

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    load(controller.signal)
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) {
          setError(adminErrorMessage(cause, "Could not load reports."));
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [load]);

  async function setStatus(
    report: AdminReportDTO,
    status: "reviewing" | "resolved" | "dismissed",
  ): Promise<void> {
    setBusyId(report.id);
    setActionError(null);
    try {
      await adminRequest(`/admin/reports/${report.id}/`, {
        method: "POST",
        body: { status },
      });
      await load();
    } catch (cause) {
      setActionError(adminErrorMessage(cause, "Could not update the report."));
    } finally {
      setBusyId(null);
    }
  }

  const start = data && data.count > 0 ? (page - 1) * data.results.length + 1 : 0;
  const end = data ? start + data.results.length - 1 : 0;

  return (
    <div>
      <PageHeader
        title="Reports"
        subtitle="Review user reports and record an outcome."
      />

      <div
        role="group"
        aria-label="Filter reports by status"
        className="flex flex-wrap gap-2"
      >
        {FILTER_CHIPS.map((chip) => (
          <button
            key={chip.value}
            type="button"
            onClick={() => {
              setStatusFilter(chip.value);
              setPage(1);
            }}
            className={cx(
              "rounded-full px-3 py-1.5 text-sm font-medium transition-colors picx-focus-ring",
              statusFilter === chip.value
                ? "bg-brand-600 text-white"
                : "border border-slate-300 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800",
            )}
          >
            {chip.label}
          </button>
        ))}
      </div>

      <Card className="mt-4">
        {actionError ? (
          <p
            role="alert"
            className="mb-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950 dark:text-red-300"
          >
            {actionError}
          </p>
        ) : null}

        {error ? (
          <p
            role="alert"
            className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950 dark:text-red-300"
          >
            {error}
          </p>
        ) : loading ? (
          <Spinner label="Loading reports" />
        ) : data && data.results.length === 0 ? (
          <p className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
            No reports with this status.
          </p>
        ) : data ? (
          <>
            <ul className="divide-y divide-slate-200 dark:divide-slate-800">
              {data.results.map((report) => {
                const busy = busyId === report.id;
                return (
                  <li key={report.id} className="space-y-2 py-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm text-slate-600 dark:text-slate-300">
                          <span className="font-medium text-slate-900 dark:text-white">
                            @{report.reported.username}
                          </span>{" "}
                          reported by{" "}
                          <span className="font-medium text-slate-900 dark:text-white">
                            @{report.reporter.username}
                          </span>
                        </p>
                        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                          <span className="font-medium capitalize text-slate-700 dark:text-slate-200">
                            {report.reason}
                          </span>
                          {report.details ? ` — ${report.details}` : null}
                        </p>
                        <p className="mt-1 text-xs text-slate-400 dark:text-slate-500">
                          {formatRelativeTime(report.created_at)}
                        </p>
                      </div>
                      <div className="flex flex-col items-end gap-2">
                        <Badge tone={statusTone(report.status)}>
                          {report.status}
                        </Badge>
                        <div className="flex flex-wrap gap-2">
                          <Button
                            size="sm"
                            variant="secondary"
                            disabled={busy || report.status === "reviewing"}
                            onClick={() => void setStatus(report, "reviewing")}
                          >
                            Review
                          </Button>
                          <Button
                            size="sm"
                            variant="secondary"
                            disabled={busy || report.status === "resolved"}
                            onClick={() => void setStatus(report, "resolved")}
                          >
                            Resolve
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            disabled={busy || report.status === "dismissed"}
                            onClick={() => void setStatus(report, "dismissed")}
                          >
                            Dismiss
                          </Button>
                        </div>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>

            <div className="mt-4 flex items-center justify-between gap-3">
              <p className="text-sm text-slate-500 dark:text-slate-400">
                {data.count === 0
                  ? "No reports"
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
