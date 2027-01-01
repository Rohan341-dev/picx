"use client";

import { MessageSquareOff } from "lucide-react";
import { useEffect, useState } from "react";

import { Card, PageHeader } from "@/components/card";
import { Spinner } from "@/components/spinner";
import { apiRequest } from "@/lib/api-client";
import type { UserDTO } from "@picx/api-types";

export default function ChatPage() {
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

  if (loading) return <Spinner label="Loading conversations" />;

  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <PageHeader
        title="Chats"
        subtitle={
          user ? `Signed in as ${user.username}` : undefined
        }
      />

      {error ? (
        <Card className="border-red-200 bg-red-50 dark:border-red-900 dark:bg-red-950">
          <p className="text-sm text-red-700 dark:text-red-300">{error}</p>
        </Card>
      ) : (
        <Card className="flex flex-col items-center justify-center py-16 text-center">
          <MessageSquareOff
            className="h-10 w-10 text-slate-400 dark:text-slate-500"
            aria-hidden
          />
          <h2 className="mt-4 text-base font-semibold text-slate-900 dark:text-white">
            No conversations yet
          </h2>
          <p className="mt-2 max-w-sm text-sm text-slate-500 dark:text-slate-400">
            Real-time messaging and end-to-end encrypted private chats ship in
            the next phase. Your account is ready for them.
          </p>
        </Card>
      )}
    </div>
  );
}
