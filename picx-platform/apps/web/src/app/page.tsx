"use client";

import { ShieldCheck, Smartphone, Zap } from "lucide-react";
import { useEffect, useState } from "react";

import { LinkButton } from "@/components/button";
import { Card } from "@/components/card";
import { API_URL } from "@/lib/api-client";
import type { HealthResponse } from "@picx/api-types";

const FEATURES = [
  {
    icon: ShieldCheck,
    title: "Privacy first",
    body: "Private conversations are designed for end-to-end encryption, reviewed before we claim it is complete.",
  },
  {
    icon: Zap,
    title: "Real-time by default",
    body: "Messages are persisted before they are delivered, so what you see is what was actually stored.",
  },
  {
    icon: Smartphone,
    title: "Everywhere you are",
    body: "One account across web, Android and iOS with a shared API contract.",
  },
] as const;

export default function HomePage() {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [backendStatus, setBackendStatus] = useState<"checking" | "up" | "down">(
    "checking",
  );

  useEffect(() => {
    const controller = new AbortController();
    fetch(`${API_URL}/health/`, { signal: controller.signal })
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error("bad status"))))
      .then((data: HealthResponse) => {
        setHealth(data);
        setBackendStatus(data.status === "ok" ? "up" : "down");
      })
      .catch(() => {
        if (!controller.signal.aborted) setBackendStatus("down");
      });
    return () => controller.abort();
  }, []);

  return (
    <div className="mx-auto max-w-6xl px-4">
      <section className="py-16 text-center sm:py-24">
        <p className="text-sm font-semibold uppercase tracking-widest text-brand-600 dark:text-brand-400">
          picX
        </p>
        <h1 className="mx-auto mt-3 max-w-2xl text-4xl font-bold tracking-tight text-slate-900 sm:text-5xl dark:text-white">
          Connect. Communicate. Together.
        </h1>
        <p className="mx-auto mt-4 max-w-xl text-base text-slate-600 sm:text-lg dark:text-slate-300">
          A privacy-focused messaging platform for people who want their
          conversations to stay their conversations.
        </p>
        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <LinkButton href="/register" size="lg">
            Create account
          </LinkButton>
          <LinkButton href="/login" variant="secondary" size="lg">
            Log in
          </LinkButton>
        </div>

        <div className="mt-10 inline-flex items-center gap-2 rounded-full border border-slate-200 bg-slate-50 px-4 py-2 text-sm text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
          <span
            aria-hidden
            className={`h-2.5 w-2.5 rounded-full ${
              backendStatus === "checking"
                ? "bg-slate-400"
                : backendStatus === "up"
                  ? "bg-green-500"
                  : "bg-red-500"
            }`}
          />
          {backendStatus === "checking" && "Checking API status…"}
          {backendStatus === "up" && (
            <span>
              API online
              {health ? ` · db ${health.checks.database} · redis ${health.checks.redis}` : ""}
            </span>
          )}
          {backendStatus === "down" && "API offline — start the backend"}
        </div>
      </section>

      <section className="grid gap-4 pb-16 sm:grid-cols-3">
        {FEATURES.map((feature) => (
          <Card key={feature.title}>
            <feature.icon
              className="h-6 w-6 text-brand-600 dark:text-brand-400"
              aria-hidden
            />
            <h2 className="mt-4 text-base font-semibold text-slate-900 dark:text-white">
              {feature.title}
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              {feature.body}
            </p>
          </Card>
        ))}
      </section>
    </div>
  );
}
