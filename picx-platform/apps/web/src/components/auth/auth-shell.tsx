"use client";

import type { ReactNode } from "react";

import { Logo } from "@/components/logo";
import { ThemeToggle } from "@/components/theme-toggle";
import { cx } from "@picx/shared-utils";

interface AuthShellProps {
  children: ReactNode;
  className?: string;
}

/** Shared chrome for the auth screens: masthead (brand + theme toggle) and a centered content column. */
export function AuthShell({ children, className }: AuthShellProps) {
  return (
    <div className={cx("flex min-h-full flex-col", className)}>
      <div className="grid grid-cols-[1fr_auto_1fr] items-center px-4 py-4 sm:px-8">
        <span aria-hidden />
        <Logo />
        <div className="flex justify-end">
          <ThemeToggle />
        </div>
      </div>
      <div className="flex flex-1 flex-col items-center justify-center px-4 pb-16">
        {children}
      </div>
    </div>
  );
}
