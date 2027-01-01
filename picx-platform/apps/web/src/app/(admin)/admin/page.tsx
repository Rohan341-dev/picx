"use client";

import { useEffect, useState } from "react";

import { Badge } from "@/components/badge";
import { Card, PageHeader } from "@/components/card";
import { Spinner } from "@/components/spinner";
import { adminErrorMessage, adminRequest } from "@/lib/admin-api";
import type { AdminDashboardDTO } from "@picx/api-types";

function StatCard({ label, value }: { label: string; value: number }) {
  return (
    <Card>
      <p className="text-sm text-slate-500 dark:text-slate-400">{label}</p>
      <p className="mt-2 text-3xl font-semibold tracking-tight text-slate-900 dark:text-white">
        {value.toLocaleString()}
      </p>
    </Card>
  );
}

export default function AdminDashboardPage() {
  const [data, setData] = useState<AdminDashboardDTO | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    adminRequest<AdminDashboardDTO>("/admin/dashboard/", {
      signal: controller.signal,
    })
      .then(setData)
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) {
          setError(adminErrorMessage(cause, "Could not load the dashboard."));
        }
      });
    return () => controller.abort();
  }, []);

  if (error) {
    return (
      <div>
        <PageHeader title="Dashboard" subtitle="Platform overview." />
        <Card className="border-red-200 bg-red-50 dark:border-red-900 dark:bg-red-950">
          <p className="text-sm text-red-700 dark:text-red-300">{error}</p>
        </Card>
      </div>
    );
  }

  if (!data) return <Spinner label="Loading dashboard" />;

  const stats: { label: string; value: number }[] = [
    { label: "Total accounts", value: data.total_accounts },
    { label: "Active accounts", value: data.active_accounts },
    { label: "New registrations (7d)", value: data.new_registrations },
    { label: "Online users", value: data.online_users },
    { label: "Conversations", value: data.total_conversations },
    { label: "Groups", value: data.total_groups },
    { label: "Pending reports", value: data.pending_reports },
    { label: "Suspended accounts", value: data.suspended_accounts },
    { label: "Restricted accounts", value: data.restricted_accounts },
  ];

  return (
    <div>
      <PageHeader
        title="Dashboard"
        subtitle={`Server time ${new Date(data.server_time).toLocaleString()}`}
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {stats.map((stat) => (
          <StatCard key={stat.label} label={stat.label} value={stat.value} />
        ))}
      </div>

      <Card className="mt-6">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
          Service health
        </h2>
        <div className="mt-4 flex flex-wrap gap-6">
          <div className="flex items-center gap-2">
            <span className="text-sm text-slate-600 dark:text-slate-300">
              Database
            </span>
            <Badge tone={data.service_health.database === "ok" ? "green" : "red"}>
              {data.service_health.database === "ok" ? "OK" : "Error"}
            </Badge>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-sm text-slate-600 dark:text-slate-300">
              Redis
            </span>
            <Badge tone={data.service_health.redis === "ok" ? "green" : "red"}>
              {data.service_health.redis === "ok" ? "OK" : "Error"}
            </Badge>
          </div>
        </div>
      </Card>
    </div>
  );
}
