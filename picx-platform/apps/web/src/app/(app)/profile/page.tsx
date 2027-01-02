"use client";

import { ShieldCheck } from "lucide-react";
import { useCallback, useEffect, useState } from "react";

import { Avatar } from "@/components/avatar";
import { AccountEditForm } from "@/components/settings/account-edit-form";
import { SectionCard } from "@/components/settings/section-card";
import {
  Card,
  ErrorState,
  Skeleton,
  SkeletonList,
} from "@/components/ui";
import { ApiError, apiRequest } from "@/lib/api-client";
import type { UserDTO } from "@picx/api-types";

function errorMessage(cause: unknown): string {
  if (cause instanceof ApiError) return cause.message;
  return cause instanceof Error ? cause.message : "Something went wrong.";
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

export default function ProfilePage() {
  const [me, setMe] = useState<UserDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback((signal?: AbortSignal) => {
    apiRequest<UserDTO>("/auth/me/", { signal })
      .then((user) => {
        setMe(user);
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

  return (
    <div className="h-full overflow-y-auto picx-scroll p-4 sm:p-6">
      <div className="space-y-4">
        <header>
          <h1 className="text-xl font-semibold tracking-tight text-ink">
            Profile
          </h1>
          <p className="mt-0.5 text-sm text-ink-muted">
            Your account as others would see it.
          </p>
        </header>

        {loading ? (
          <Card>
            <SkeletonList rows={3} />
          </Card>
        ) : error || !me ? (
          <Card>
            <ErrorState
              message={error ?? "Could not load your profile."}
              onRetry={() => load()}
            />
          </Card>
        ) : (
          <>
            <Card className="flex flex-wrap items-center gap-4 p-4 sm:p-5">
              <Avatar
                name={me.username}
                size="lg"
                className="h-20 w-20 text-2xl"
              />
              <div className="min-w-0">
                <p className="truncate text-lg font-semibold text-ink">
                  @{me.username}
                </p>
                <p className="mt-0.5 text-sm text-ink-muted">
                  Member since {formatDate(me.date_joined)}
                </p>
                <p className="mt-0.5 text-xs text-ink-faint">{me.email}</p>
              </div>
            </Card>

            <SectionCard
              title="Edit account"
              description="Username, email and phone number."
            >
              <AccountEditForm user={me} onSaved={setMe} />
            </SectionCard>
            <p className="text-sm text-ink-muted">
              Display name, bio and avatar editing require a profile API that is
              not available yet.
            </p>

            <SectionCard title="Security">
              <div className="flex items-start gap-3">
                <ShieldCheck
                  className="mt-0.5 h-4 w-4 shrink-0 text-brand-600"
                  aria-hidden
                />
                <p className="text-sm text-ink-muted">
                  End-to-end encryption device keys are managed under Settings →
                  Devices. Private keys never leave your device.
                </p>
              </div>
            </SectionCard>
          </>
        )}
      </div>
    </div>
  );
}
