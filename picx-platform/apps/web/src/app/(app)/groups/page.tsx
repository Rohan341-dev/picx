"use client";

import { Users } from "lucide-react";
import { useRouter } from "next/navigation";

import { Button, Card, EmptyState } from "@/components/ui";

export default function GroupsPage() {
  const router = useRouter();

  return (
    <div className="flex h-full flex-col overflow-y-auto picx-scroll p-4 sm:p-6">
      <header className="mb-4">
        <h1 className="text-xl font-semibold tracking-tight text-ink">Groups</h1>
        <p className="mt-0.5 text-sm text-ink-muted">Group conversations.</p>
      </header>

      <Card className="flex flex-1 items-center justify-center">
        <EmptyState
          icon={<Users className="h-8 w-8" aria-hidden />}
          title="Groups are not available yet"
          description="Group conversations are planned; the backend API is not implemented yet. Direct chats work today."
          action={<Button onClick={() => router.push("/chat")}>Go to chats</Button>}
        />
      </Card>
    </div>
  );
}
