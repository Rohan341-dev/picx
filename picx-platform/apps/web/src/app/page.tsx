"use client";

import { MessagesSquare, ShieldCheck, UserSearch } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect } from "react";

import { LinkButton } from "@/components/ui";
import { Logo } from "@/components/logo";
import { tokenStorage } from "@/lib/api-client";

const FEATURES = [
  {
    icon: MessagesSquare,
    title: "Real-time messaging",
    body: "Messages appear the moment they are sent.",
  },
  {
    icon: UserSearch,
    title: "Friend discovery",
    body: "Find people by username and send friend requests.",
  },
  {
    icon: ShieldCheck,
    title: "Privacy controls",
    body: "Block anyone — they vanish from search and cannot message you.",
  },
] as const;

export default function HomePage() {
  const router = useRouter();

  useEffect(() => {
    if (tokenStorage.get()) {
      router.replace("/chat");
    }
  }, [router]);

  return (
    <div className="flex min-h-full flex-col items-center justify-center px-4 py-16 text-center">
      <Logo className="mb-8" />

      <h1 className="text-4xl font-bold tracking-tight text-ink sm:text-5xl">
        Connect. Communicate. Together.
      </h1>
      <p className="mt-4 max-w-xl text-base text-ink-muted sm:text-lg">
        Private, real-time messaging that stays between you and the people you
        choose.
      </p>

      <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
        <LinkButton href="/register" size="lg">
          Get started
        </LinkButton>
        <LinkButton href="/login" variant="secondary" size="lg">
          Log in
        </LinkButton>
      </div>

      <ul className="mt-14 flex flex-col gap-8 border-t border-line pt-10 sm:flex-row sm:justify-center sm:gap-12">
        {FEATURES.map((feature) => (
          <li
            key={feature.title}
            className="flex max-w-60 flex-col items-center gap-2 sm:max-w-52"
          >
            <span
              aria-hidden
              className="grid h-10 w-10 place-items-center rounded-xl bg-brand-50 text-brand-600"
            >
              <feature.icon className="h-5 w-5" />
            </span>
            <span className="text-sm font-semibold text-ink">{feature.title}</span>
            <span className="text-xs leading-relaxed text-ink-muted">
              {feature.body}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
