"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { Avatar } from "@/components/avatar";
import { Button } from "@/components/button";
import { Card, PageHeader } from "@/components/card";
import { Spinner } from "@/components/spinner";
import { ThemeToggle } from "@/components/theme-toggle";
import { apiRequest, tokenStorage } from "@/lib/api-client";
import type { UserDTO } from "@picx/api-types";

export default function SettingsPage() {
  const router = useRouter();
  const [user, setUser] = useState<UserDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    apiRequest<UserDTO>("/auth/me/", { signal: controller.signal })
      .then(setUser)
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) {
          setError(cause instanceof Error ? cause.message : "Could not load your account.");
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, []);

  async function handleLogout() {
    try {
      await apiRequest<void>("/auth/logout/", { method: "POST" });
    } catch {
      // Token may already be invalid; clear locally regardless.
    }
    tokenStorage.clear();
    router.push("/login");
  }

  if (loading) return <Spinner label="Loading settings" />;

  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <PageHeader
        title="Settings"
        subtitle="Account and appearance."
        actions={<ThemeToggle />}
      />

      {error ? (
        <Card className="border-red-200 bg-red-50 dark:border-red-900 dark:bg-red-950">
          <p className="text-sm text-red-700 dark:text-red-300">{error}</p>
        </Card>
      ) : user ? (
        <div className="space-y-6">
          <Card>
            <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Account
            </h2>
            <div className="mt-4 flex items-center gap-4">
              <Avatar name={user.username} size="lg" />
              <div>
                <p className="font-medium text-slate-900 dark:text-white">
                  {user.username}
                </p>
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  {user.email}
                </p>
                <p className="text-xs text-slate-400 dark:text-slate-500">
                  Member since{" "}
                  {new Date(user.date_joined).toLocaleDateString(undefined, {
                    year: "numeric",
                    month: "long",
                    day: "numeric",
                  })}
                </p>
              </div>
            </div>
          </Card>

          <Card>
            <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Session
            </h2>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
              Log out of this device. You will need your password to log back in.
            </p>
            <Button variant="danger" className="mt-4" onClick={handleLogout}>
              Log out
            </Button>
          </Card>
        </div>
      ) : null}
    </div>
  );
}
