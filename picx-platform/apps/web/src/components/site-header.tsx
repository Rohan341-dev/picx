"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { Logo } from "@/components/logo";
import { ThemeToggle } from "@/components/theme-toggle";
import { tokenStorage } from "@/lib/api-client";
import { cx } from "@picx/shared-utils";

const NAV_ITEMS = [
  { href: "/chat", label: "Chats" },
  { href: "/friends", label: "Friends" },
  { href: "/settings", label: "Settings" },
] as const;

export function SiteHeader() {
  const pathname = usePathname();
  const router = useRouter();
  const [authenticated, setAuthenticated] = useState(false);

  useEffect(() => {
    setAuthenticated(Boolean(tokenStorage.get()));
  }, [pathname]);

  function handleLogout() {
    tokenStorage.clear();
    setAuthenticated(false);
    router.push("/login");
  }

  const isAuthPage = pathname === "/login" || pathname === "/register";
  // The admin panel has its own session and navigation; keep the user header quiet.
  const isAdminArea = pathname.startsWith("/admin");
  // The messenger renders its own full-height shell (nav sidebar + panels).
  const isMessengerArea =
    pathname.startsWith("/chat") ||
    pathname.startsWith("/friends") ||
    pathname.startsWith("/contacts") ||
    pathname.startsWith("/groups") ||
    pathname.startsWith("/archived") ||
    pathname.startsWith("/profile") ||
    pathname.startsWith("/settings");

  if (isMessengerArea) return null;

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/90 backdrop-blur dark:border-slate-800 dark:bg-slate-950/90">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-4">
        <div className="flex items-center gap-6">
          <Logo />
          {authenticated && !isAdminArea ? (
            <nav aria-label="Primary" className="hidden gap-1 sm:flex">
              {NAV_ITEMS.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cx(
                    "rounded-lg px-3 py-1.5 text-sm font-medium transition-colors picx-focus-ring",
                    pathname.startsWith(item.href)
                      ? "bg-brand-50 text-brand-700 dark:bg-brand-950 dark:text-brand-300"
                      : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800",
                  )}
                >
                  {item.label}
                </Link>
              ))}
            </nav>
          ) : null}
        </div>

        <div className="flex items-center gap-2">
          <ThemeToggle />
          {isAdminArea ? null : authenticated ? (
            <button
              type="button"
              onClick={handleLogout}
              className="rounded-lg px-3 py-1.5 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-100 picx-focus-ring dark:text-slate-300 dark:hover:bg-slate-800"
            >
              Log out
            </button>
          ) : isAuthPage ? null : (
            <>
              <Link
                href="/login"
                className="rounded-lg px-3 py-1.5 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-100 picx-focus-ring dark:text-slate-300 dark:hover:bg-slate-800"
              >
                Log in
              </Link>
              <Link
                href="/register"
                className="rounded-lg bg-brand-600 px-3 py-1.5 text-sm font-medium text-white transition-colors hover:bg-brand-700 picx-focus-ring"
              >
                Sign up
              </Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
