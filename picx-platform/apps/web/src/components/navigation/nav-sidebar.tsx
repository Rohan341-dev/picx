"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { Avatar } from "@/components/avatar";
import { Logo } from "@/components/logo";
import { ThemeToggle } from "@/components/theme-toggle";
import { tokenStorage } from "@/lib/api-client";
import { apiRequest } from "@/lib/api-client";
import { cx } from "@picx/shared-utils";
import type { UserDTO } from "@picx/api-types";
import {
  Archive,
  Users,
  MessageSquare,
  Search,
  Settings,
  LogOut,
  UserRound,
} from "lucide-react";

const NAV_ITEMS = [
  { href: "/chat", label: "Chats", icon: MessageSquare },
  { href: "/friends", label: "Find Friends", icon: Search },
  { href: "/contacts", label: "Contacts", icon: Users },
  { href: "/groups", label: "Groups", icon: Users },
  { href: "/archived", label: "Archived", icon: Archive },
  { href: "/settings", label: "Settings", icon: Settings },
] as const;

export function NavSidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const [me, setMe] = useState<UserDTO | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    apiRequest<UserDTO>("/auth/me/", { signal: controller.signal })
      .then(setMe)
      .catch(() => setMe(null));
    return () => controller.abort();
  }, []);

  function handleLogout() {
    tokenStorage.clear();
    router.push("/login");
  }

  return (
    <nav
      aria-label="Primary"
      className="hidden w-56 shrink-0 flex-col border-r border-line bg-surface md:flex"
    >
      <div className="px-4 pb-2 pt-4">
        <Logo />
      </div>

      <ul className="flex-1 space-y-0.5 px-2 py-2">
        {NAV_ITEMS.map((item) => {
          const active =
            pathname === item.href || pathname.startsWith(`${item.href}/`);
          const Icon = item.icon;
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cx(
                  "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors picx-focus-ring",
                  active
                    ? "bg-brand-50 text-brand-700 dark:bg-brand-950 dark:text-brand-300"
                    : "text-ink-muted hover:bg-surface-2 hover:text-ink",
                )}
              >
                <Icon className="h-5 w-5 shrink-0" aria-hidden />
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>

      <div className="border-t border-line p-3">
        <div className="flex items-center gap-3">
          <Link
            href="/profile"
            className="flex min-w-0 flex-1 items-center gap-3 rounded-lg px-1 py-1.5 picx-focus-ring"
            aria-label="Your profile"
          >
            <Avatar name={me?.username ?? "?"} size="sm" />
            <span className="min-w-0">
              <span className="block truncate text-sm font-semibold text-ink">
                {me?.display_name || me?.username || "…"}
              </span>
              <span className="block truncate text-xs text-ink-muted">
                @{me?.username ?? ""}
              </span>
            </span>
          </Link>
          <ThemeToggle />
          <button
            type="button"
            onClick={handleLogout}
            aria-label="Log out"
            className="rounded-lg p-2 text-ink-muted transition-colors hover:bg-surface-2 hover:text-ink picx-focus-ring"
          >
            <LogOut className="h-4 w-4" aria-hidden />
          </button>
        </div>
      </div>
    </nav>
  );
}

/** Bottom navigation for small screens. */
export function BottomNav() {
  const pathname = usePathname();

  const items = [
    { href: "/chat", label: "Chats", icon: MessageSquare },
    { href: "/friends", label: "Friends", icon: Search },
    { href: "/contacts", label: "Contacts", icon: Users },
    { href: "/profile", label: "Profile", icon: UserRound },
    { href: "/settings", label: "Settings", icon: Settings },
  ] as const;

  return (
    <nav
      aria-label="Primary"
      className="fixed inset-x-0 bottom-0 z-40 flex border-t border-line bg-surface md:hidden"
      style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
    >
      {items.map((item) => {
        const active =
          pathname === item.href || pathname.startsWith(`${item.href}/`);
        const Icon = item.icon;
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={cx(
              "flex flex-1 flex-col items-center gap-0.5 px-1 py-2 text-[11px] font-medium transition-colors picx-focus-ring",
              active ? "text-brand-600 dark:text-brand-400" : "text-ink-muted",
            )}
          >
            <Icon className="h-5 w-5" aria-hidden />
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
