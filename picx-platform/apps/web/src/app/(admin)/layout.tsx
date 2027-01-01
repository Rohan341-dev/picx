"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { Spinner } from "@/components/spinner";
import { adminRequest, adminTokenStorage } from "@/lib/admin-api";
import { cx } from "@picx/shared-utils";
import type { AdminSessionDTO } from "@picx/api-types";

const ADMIN_NAV = [
  { href: "/admin", label: "Dashboard" },
  { href: "/admin/accounts", label: "Accounts" },
  { href: "/admin/reports", label: "Reports" },
  { href: "/admin/audit-logs", label: "Audit logs" },
] as const;

function isActive(pathname: string, href: string): boolean {
  return href === "/admin" ? pathname === "/admin" : pathname.startsWith(href);
}

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const isLogin = pathname === "/admin/login";
  const [ready, setReady] = useState(false);
  const [admin, setAdmin] = useState<AdminSessionDTO | null>(null);

  useEffect(() => {
    if (isLogin) {
      setReady(true);
      return;
    }
    if (!adminTokenStorage.get()) {
      router.replace("/admin/login");
      return;
    }
    setReady(true);
  }, [router, isLogin]);

  useEffect(() => {
    if (!ready || isLogin) return;
    const controller = new AbortController();
    adminRequest<AdminSessionDTO>("/admin/auth/me/", {
      signal: controller.signal,
    })
      .then(setAdmin)
      .catch(() => {
        if (!controller.signal.aborted) setAdmin(null);
      });
    return () => controller.abort();
  }, [ready, isLogin]);

  if (isLogin) {
    return <>{children}</>;
  }

  if (!ready) {
    return <Spinner label="Checking session" />;
  }

  function handleLogout() {
    adminTokenStorage.clear();
    router.push("/admin/login");
  }

  return (
    <div>
      <div className="border-b border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex flex-wrap items-center gap-1">
            <span className="mr-3 text-sm font-semibold text-slate-900 dark:text-white">
              picX Admin
            </span>
            <nav aria-label="Admin">
              {ADMIN_NAV.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cx(
                    "rounded-lg px-3 py-1.5 text-sm font-medium transition-colors picx-focus-ring",
                    isActive(pathname, item.href)
                      ? "bg-brand-50 text-brand-700 dark:bg-brand-950 dark:text-brand-300"
                      : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800",
                  )}
                >
                  {item.label}
                </Link>
              ))}
            </nav>
          </div>
          <div className="flex items-center gap-3">
            {admin ? (
              <span className="text-sm text-slate-500 dark:text-slate-400">
                Signed in as{" "}
                <span className="font-medium text-slate-700 dark:text-slate-200">
                  {admin.username}
                </span>
              </span>
            ) : null}
            <button
              type="button"
              onClick={handleLogout}
              className="rounded-lg px-3 py-1.5 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-100 picx-focus-ring dark:text-slate-300 dark:hover:bg-slate-800"
            >
              Log out
            </button>
          </div>
        </div>
      </div>
      <div className="mx-auto max-w-6xl px-4 py-8">{children}</div>
    </div>
  );
}
