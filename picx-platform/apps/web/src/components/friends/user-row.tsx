import type { ReactNode } from "react";

import { Avatar } from "@/components/avatar";

interface UserRowProps {
  name: string;
  username: string;
  meta?: string;
  action?: ReactNode;
  error?: string;
}

/** Avatar + identity + right-aligned action — shared by friend/contacts lists. */
export function UserRow({ name, username, meta, action, error }: UserRowProps) {
  return (
    <div className="flex flex-wrap items-center gap-3 px-4 py-3 sm:px-5">
      <Avatar name={name} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold text-ink">{name}</p>
        <p className="truncate text-sm text-ink-muted">
          @{username}
          {meta ? <span className="text-ink-faint"> · {meta}</span> : null}
        </p>
        {error ? (
          <p role="alert" className="mt-1 text-xs text-red-600 dark:text-red-400">
            {error}
          </p>
        ) : null}
      </div>
      {action ? (
        <div className="flex flex-wrap items-center justify-end gap-2">
          {action}
        </div>
      ) : null}
    </div>
  );
}
