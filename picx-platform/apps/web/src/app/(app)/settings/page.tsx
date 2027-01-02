"use client";

import {
  Monitor,
  Moon,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Sun,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { useTheme } from "next-themes";

import { AccountEditForm } from "@/components/settings/account-edit-form";
import { BlockedAccounts } from "@/components/friends/blocked-accounts";
import { SectionCard } from "@/components/settings/section-card";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Skeleton,
  SkeletonList,
  useToast,
} from "@/components/ui";
import { ApiError, apiRequest, tokenStorage } from "@/lib/api-client";
import { cx, formatRelativeTime, truncate } from "@picx/shared-utils";
import type { DeviceDTO, UserDTO } from "@picx/api-types";

function errorMessage(cause: unknown): string {
  if (cause instanceof ApiError) return cause.message;
  return cause instanceof Error ? cause.message : "Something went wrong.";
}

// ---------------------------------------------------------------------------
// Appearance
// ---------------------------------------------------------------------------

const THEME_OPTIONS = [
  { value: "light", label: "Light", icon: Sun },
  { value: "dark", label: "Dark", icon: Moon },
  { value: "system", label: "System", icon: Monitor },
] as const;

function ThemeSegmentedControl() {
  const { theme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);

  useEffect(() => setMounted(true), []);

  return (
    <div
      role="radiogroup"
      aria-label="Theme"
      className="inline-flex rounded-lg border border-line bg-surface-2 p-1"
    >
      {THEME_OPTIONS.map((option) => {
        const active = mounted && theme === option.value;
        const Icon = option.icon;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={active}
            disabled={!mounted}
            onClick={() => setTheme(option.value)}
            className={cx(
              "flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors picx-focus-ring",
              active
                ? "bg-brand-50 text-brand-700 shadow-sm dark:bg-brand-950 dark:text-brand-300"
                : "text-ink-muted hover:text-ink",
            )}
          >
            <Icon className="h-4 w-4" aria-hidden />
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Notifications (local-only preferences)
// ---------------------------------------------------------------------------

interface NotificationPrefs {
  messageSounds: boolean;
  groupSounds: boolean;
  friendRequestSounds: boolean;
}

const NOTIFICATIONS_KEY = "picx.prefs.notifications";
const DEFAULT_NOTIFICATION_PREFS: NotificationPrefs = {
  messageSounds: true,
  groupSounds: true,
  friendRequestSounds: true,
};

function readNotificationPrefs(): NotificationPrefs {
  try {
    const raw = window.localStorage.getItem(NOTIFICATIONS_KEY);
    if (!raw) return { ...DEFAULT_NOTIFICATION_PREFS };
    const parsed = JSON.parse(raw) as Partial<NotificationPrefs>;
    return {
      messageSounds:
        typeof parsed.messageSounds === "boolean"
          ? parsed.messageSounds
          : DEFAULT_NOTIFICATION_PREFS.messageSounds,
      groupSounds:
        typeof parsed.groupSounds === "boolean"
          ? parsed.groupSounds
          : DEFAULT_NOTIFICATION_PREFS.groupSounds,
      friendRequestSounds:
        typeof parsed.friendRequestSounds === "boolean"
          ? parsed.friendRequestSounds
          : DEFAULT_NOTIFICATION_PREFS.friendRequestSounds,
    };
  } catch {
    return { ...DEFAULT_NOTIFICATION_PREFS };
  }
}

function SwitchRow({
  label,
  description,
  checked,
  onToggle,
}: {
  label: string;
  description?: string;
  checked: boolean;
  onToggle: () => void;
}) {
  return (
    <div className="flex items-center justify-between gap-4 py-3">
      <div className="min-w-0">
        <p className="text-sm font-medium text-ink">{label}</p>
        {description ? (
          <p className="mt-0.5 text-xs text-ink-muted">{description}</p>
        ) : null}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        onClick={onToggle}
        className={cx(
          "relative h-6 w-11 shrink-0 rounded-full transition-colors picx-focus-ring",
          checked ? "bg-brand-600" : "bg-line",
        )}
      >
        <span
          aria-hidden
          className={cx(
            "absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-surface shadow transition-transform",
            checked && "translate-x-5",
          )}
        />
      </button>
    </div>
  );
}

function NotificationsSection() {
  const [prefs, setPrefs] = useState<NotificationPrefs>(DEFAULT_NOTIFICATION_PREFS);

  useEffect(() => {
    setPrefs(readNotificationPrefs());
  }, []);

  function toggle(key: keyof NotificationPrefs): void {
    setPrefs((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      try {
        window.localStorage.setItem(NOTIFICATIONS_KEY, JSON.stringify(next));
      } catch {
        // Storage unavailable — keep the in-memory value.
      }
      return next;
    });
  }

  return (
    <SectionCard
      title="Notifications (on this device)"
      description="Stored in this browser only — there is no server sync yet."
    >
      <div className="divide-y divide-line">
        <SwitchRow
          label="Message sounds"
          description="Play a sound for new direct messages."
          checked={prefs.messageSounds}
          onToggle={() => toggle("messageSounds")}
        />
        <SwitchRow
          label="Group sounds"
          description="Play a sound for new group messages."
          checked={prefs.groupSounds}
          onToggle={() => toggle("groupSounds")}
        />
        <SwitchRow
          label="Friend-request sounds"
          description="Play a sound when a friend request arrives."
          checked={prefs.friendRequestSounds}
          onToggle={() => toggle("friendRequestSounds")}
        />
      </div>
    </SectionCard>
  );
}

// ---------------------------------------------------------------------------
// Devices
// ---------------------------------------------------------------------------

const PLATFORM_TONES: Record<string, "green" | "sky" | "brand"> = {
  android: "green",
  ios: "sky",
  web: "brand",
};

function DevicesSection({
  devices,
  loading,
  error,
  onRefresh,
}: {
  devices: DeviceDTO[] | null;
  loading: boolean;
  error: string | null;
  onRefresh: () => void;
}) {
  return (
    <SectionCard
      title="Devices"
      description="Devices registered for secure messaging."
      actions={
        <Button
          size="sm"
          variant="secondary"
          onClick={onRefresh}
          disabled={loading}
        >
          <RefreshCw
            className={cx("h-4 w-4", loading && "animate-spin")}
            aria-hidden
          />
          Refresh
        </Button>
      }
    >
      {loading && devices === null ? (
        <SkeletonList rows={3} />
      ) : error ? (
        <ErrorState message={error} onRetry={onRefresh} />
      ) : devices && devices.length === 0 ? (
        <EmptyState
          compact
          icon={<Smartphone className="h-6 w-6" aria-hidden />}
          title="No devices registered"
          description="Devices appear here once they register their public keys."
        />
      ) : devices ? (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-sm">
            <thead>
              <tr className="border-b border-line text-left text-xs font-semibold uppercase tracking-wide text-ink-muted">
                <th className="py-2 pr-4">Platform</th>
                <th className="py-2 pr-4">Version</th>
                <th className="py-2 pr-4">Device ID</th>
                <th className="py-2 pr-4">Last seen</th>
                <th className="py-2">Registered</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {devices.map((device) => (
                <tr key={device.id}>
                  <td className="py-2.5 pr-4">
                    <Badge tone={PLATFORM_TONES[device.platform] ?? "slate"}>
                      {device.platform}
                    </Badge>
                  </td>
                  <td className="py-2.5 pr-4 text-ink">
                    {device.app_version || "—"}
                  </td>
                  <td
                    className="py-2.5 pr-4 font-mono text-xs text-ink-muted"
                    title={device.device_id}
                  >
                    {truncate(device.device_id, 14)}
                  </td>
                  <td className="py-2.5 pr-4 text-ink-muted">
                    {device.last_seen_at
                      ? formatRelativeTime(device.last_seen_at)
                      : "Never"}
                  </td>
                  <td className="py-2.5 text-ink-muted">
                    {new Date(device.created_at).toLocaleDateString()}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </SectionCard>
  );
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

export default function SettingsPage() {
  const router = useRouter();
  const { toast } = useToast();

  const [me, setMe] = useState<UserDTO | null>(null);
  const [meLoading, setMeLoading] = useState(true);
  const [meError, setMeError] = useState<string | null>(null);

  const [devices, setDevices] = useState<DeviceDTO[] | null>(null);
  const [devicesLoading, setDevicesLoading] = useState(true);
  const [devicesError, setDevicesError] = useState<string | null>(null);

  const loadMe = useCallback((signal?: AbortSignal) => {
    apiRequest<UserDTO>("/auth/me/", { signal })
      .then((user) => {
        setMe(user);
        setMeError(null);
      })
      .catch((cause: unknown) => {
        if (!signal?.aborted) setMeError(errorMessage(cause));
      })
      .finally(() => {
        if (!signal?.aborted) setMeLoading(false);
      });
  }, []);

  const loadDevices = useCallback((signal?: AbortSignal) => {
    apiRequest<DeviceDTO[]>("/devices/", { signal })
      .then((list) => {
        setDevices(list);
        setDevicesError(null);
      })
      .catch((cause: unknown) => {
        if (!signal?.aborted) setDevicesError(errorMessage(cause));
      })
      .finally(() => {
        if (!signal?.aborted) setDevicesLoading(false);
      });
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    loadMe(controller.signal);
    return () => controller.abort();
  }, [loadMe]);

  useEffect(() => {
    const controller = new AbortController();
    loadDevices(controller.signal);
    return () => controller.abort();
  }, [loadDevices]);

  function refreshDevices(): void {
    setDevicesLoading(true);
    const controller = new AbortController();
    loadDevices(controller.signal);
  }

  async function handleLogout(): Promise<void> {
    try {
      await apiRequest<void>("/auth/logout/", { method: "POST" });
    } catch {
      // Token may already be invalid; clear locally regardless.
    }
    tokenStorage.clear();
    router.push("/login");
  }

  return (
    <div className="h-full overflow-y-auto picx-scroll p-4 sm:p-6">
      <div className="space-y-4">
        <header>
          <h1 className="text-xl font-semibold tracking-tight text-ink">
            Settings
          </h1>
          <p className="mt-0.5 text-sm text-ink-muted">
            Account, appearance, devices and privacy.
          </p>
        </header>

        <SectionCard title="Account" description="Your sign-in details.">
          {meLoading ? (
            <div className="space-y-3">
              <Skeleton className="h-9 w-full" />
              <Skeleton className="h-9 w-full" />
              <Skeleton className="h-9 w-32" />
            </div>
          ) : meError || !me ? (
            <ErrorState
              message={meError ?? "Could not load your account."}
              onRetry={() => loadMe()}
            />
          ) : (
            <>
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line bg-surface-2 px-3 py-2.5">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-ink">
                    Email verification
                  </p>
                  <p className="truncate text-xs text-ink-muted">{me.email}</p>
                </div>
                <Badge tone={me.is_email_verified ? "green" : "amber"}>
                  {me.is_email_verified ? "Verified" : "Not verified"}
                </Badge>
              </div>
              <AccountEditForm user={me} onSaved={setMe} />
            </>
          )}
        </SectionCard>

        <SectionCard
          title="Appearance"
          description="Theme for this browser."
        >
          <ThemeSegmentedControl />
        </SectionCard>

        <DevicesSection
          devices={devices}
          loading={devicesLoading}
          error={devicesError}
          onRefresh={refreshDevices}
        />

        <SectionCard
          title="Privacy"
          description="Current defaults for your account."
        >
          <dl className="space-y-4">
            <div>
              <dt className="text-sm font-medium text-ink">
                Who can message you
              </dt>
              <dd className="mt-0.5 text-sm text-ink-muted">
                Contacts only — people you have added as friends.
              </dd>
            </div>
            <div>
              <dt className="text-sm font-medium text-ink">Blocks</dt>
              <dd className="mt-0.5 text-sm text-ink-muted">
                Blocked users cannot message you, send friend requests, or find
                you in search. This is enforced by the server.
              </dd>
            </div>
            <div>
              <dt className="text-sm font-medium text-ink">Discovery</dt>
              <dd className="mt-0.5 text-sm text-ink-muted">
                Anyone who knows your username can find you and send a friend
                request.
              </dd>
            </div>
          </dl>
          <p className="mt-4 text-sm text-ink-muted">
            Editable privacy settings require an API that is not yet available.
          </p>
        </SectionCard>

        <Card>
          <BlockedAccounts />
        </Card>

        <NotificationsSection />

        <SectionCard
          title="Security"
          description="End-to-end encryption status."
        >
          <div className="flex items-center gap-2.5">
            <ShieldCheck
              className="h-4 w-4 shrink-0 text-brand-600"
              aria-hidden
            />
            <p className="text-sm font-medium text-ink">
              Device keys registered:{" "}
              {devices === null ? "—" : String(devices.length)}
            </p>
          </div>
          <p className="mt-2 text-sm text-ink-muted">
            Private keys never leave your device.
          </p>
        </SectionCard>

        <SectionCard title="Session" description="Log out of this device.">
          <div className="flex items-center justify-between gap-4">
            <p className="text-sm text-ink-muted">
              You will need your password to log back in.
            </p>
            <Button variant="danger" onClick={() => void handleLogout()}>
              Log out
            </Button>
          </div>
        </SectionCard>
      </div>
    </div>
  );
}
