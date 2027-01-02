"use client";

import { usePathname } from "next/navigation";

export function SiteFooter() {
  const pathname = usePathname();

  const hide =
    pathname.startsWith("/admin") ||
    pathname.startsWith("/chat") ||
    pathname.startsWith("/friends") ||
    pathname.startsWith("/contacts") ||
    pathname.startsWith("/groups") ||
    pathname.startsWith("/archived") ||
    pathname.startsWith("/profile") ||
    pathname.startsWith("/settings");

  if (hide) return null;

  return (
    <footer className="border-t border-line py-6 text-center text-sm text-ink-muted">
      picX · Connect. Communicate. Together.
    </footer>
  );
}
