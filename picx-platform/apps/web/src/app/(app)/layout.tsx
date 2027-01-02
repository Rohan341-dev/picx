"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";

import { BottomNav, NavSidebar } from "@/components/navigation/nav-sidebar";
import { Spinner } from "@/components/spinner";
import { tokenStorage } from "@/lib/api-client";

export default function AppLayout({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [authorized, setAuthorized] = useState(false);

  useEffect(() => {
    if (!tokenStorage.get()) {
      router.replace("/login");
      return;
    }
    setAuthorized(true);
  }, [router]);

  if (!authorized) {
    return (
      <div className="grid min-h-screen place-items-center bg-canvas">
        <Spinner label="Checking session" />
      </div>
    );
  }

  return (
    <div className="flex h-dvh overflow-hidden bg-canvas">
      <NavSidebar />
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <div className="flex min-h-0 flex-1 overflow-hidden">{children}</div>
        <BottomNav />
      </div>
    </div>
  );
}
