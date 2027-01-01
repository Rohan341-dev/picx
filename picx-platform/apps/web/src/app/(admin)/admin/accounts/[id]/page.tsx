"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";

import { Avatar } from "@/components/avatar";
import { Badge } from "@/components/badge";
import { Card, PageHeader } from "@/components/card";
import { Spinner } from "@/components/spinner";
import { adminErrorMessage, adminRequest } from "@/lib/admin-api";
import type { AdminAccountDetailDTO } from "@picx/api-types";

function formatDate(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-2">
      <dt className="text-sm text-slate-500 dark:text-slate-400">{label}</dt>
      <dd className="text-sm font-medium text-slate-900 dark:text-white">
        {value}
      </dd>
    </div>
  );
}

export default function AdminAccountDetailPage() {
  const params = useParams<{ id: string }>();
  const id = params.id;
  const [account, setAccount] = useState<AdminAccountDetailDTO | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    adminRequest<AdminAccountDetailDTO>(`/admin/accounts/${id}/`, {
      signal: controller.signal,
    })
      .then(setAccount)
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) {
          setError(
            adminErrorMessage(cause, "Could not load this account."),
          );
        }
      });
    return () => controller.abort();
  }, [id]);

  if (error) {
    return (
      <div>
        <PageHeader title="Account" />
        <Card className="border-red-200 bg-red-50 dark:border-red-900 dark:bg-red-950">
          <p className="text-sm text-red-700 dark:text-red-300">{error}</p>
          <Link
            href="/admin/accounts"
            className="mt-3 inline-block text-sm font-medium text-brand-600 hover:text-brand-700 dark:text-brand-400"
          >
            Back to accounts
          </Link>
        </Card>
      </div>
    );
  }

  if (!account) return <Spinner label="Loading account" />;

  return (
    <div>
      <PageHeader
        title={account.display_name || account.username}
        subtitle={`@${account.username}`}
        actions={
          <Link
            href="/admin/accounts"
            className="text-sm font-medium text-brand-600 hover:text-brand-700 dark:text-brand-400"
          >
            Back to accounts
          </Link>
        }
      />

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-1">
          <div className="flex items-center gap-4">
            <Avatar
              name={account.display_name || account.username}
              size="lg"
            />
            <div className="flex flex-col gap-2">
              <Badge
                tone={
                  account.status === "active"
                    ? "green"
                    : account.status === "restricted"
                      ? "amber"
                      : "red"
                }
              >
                {account.status}
              </Badge>
              <Badge tone={account.is_email_verified ? "green" : "slate"}>
                {account.is_email_verified ? "Verified" : "Unverified"}
              </Badge>
            </div>
          </div>

          <dl className="mt-4 divide-y divide-slate-200 dark:divide-slate-800">
            <DetailRow label="Email" value={account.email ?? "—"} />
            <DetailRow label="Phone" value={account.phone_number || "—"} />
            <DetailRow
              label="Registered"
              value={formatDate(account.created_at)}
            />
            <DetailRow
              label="Last active"
              value={formatDate(account.last_active_at)}
            />
            <DetailRow
              label="Open reports"
              value={String(account.open_reports)}
            />
            <DetailRow
              label="Staff account"
              value={account.is_staff ? "Yes" : "No"}
            />
          </dl>
        </Card>

        <Card className="lg:col-span-2">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            Devices
          </h2>
          {account.devices.length === 0 ? (
            <p className="mt-4 text-sm text-slate-500 dark:text-slate-400">
              No devices registered for this account.
            </p>
          ) : (
            <div className="mt-4 overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs font-medium uppercase tracking-wide text-slate-500 dark:bg-slate-900 dark:text-slate-400">
                  <tr>
                    <th className="px-4 py-3">Platform</th>
                    <th className="px-4 py-3">Device ID</th>
                    <th className="px-4 py-3">App version</th>
                    <th className="px-4 py-3">Last seen</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 bg-white dark:divide-slate-800 dark:bg-slate-900">
                  {account.devices.map((device) => (
                    <tr key={device.id}>
                      <td className="px-4 py-3">
                        <Badge tone="brand">{device.platform}</Badge>
                      </td>
                      <td className="max-w-56 truncate px-4 py-3 font-mono text-xs text-slate-600 dark:text-slate-300">
                        {device.device_id}
                      </td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                        {device.app_version || "—"}
                      </td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                        {formatDate(device.last_seen_at)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
