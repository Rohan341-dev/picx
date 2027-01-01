"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useState } from "react";

import { Button } from "@/components/button";
import { Card } from "@/components/card";
import { FieldWrapper, Input } from "@/components/input";
import { apiRequest, ApiError, tokenStorage } from "@/lib/api-client";
import { registerSchema, fieldErrors } from "@picx/validation";
import type { AuthTokenResponse } from "@picx/api-types";

export default function RegisterPage() {
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setFormError(null);

    const parsed = registerSchema.safeParse({ username, email, password });
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      return;
    }
    setErrors({});

    setSubmitting(true);
    try {
      const data = await apiRequest<AuthTokenResponse>("/auth/register/", {
        method: "POST",
        body: parsed.data,
        token: null,
      });
      tokenStorage.set(data.token);
      router.push("/chat");
    } catch (error) {
      if (error instanceof ApiError) {
        const details = error.details;
        if (details && typeof details === "object" && !Array.isArray(details)) {
          const mapped: Record<string, string> = {};
          for (const [key, value] of Object.entries(
            details as Record<string, unknown>,
          )) {
            const first = Array.isArray(value) ? value[0] : value;
            if (typeof first === "string") mapped[key] = first;
          }
          if (Object.keys(mapped).length > 0) {
            setErrors(mapped);
            return;
          }
        }
        setFormError(error.message);
      } else {
        setFormError("Something went wrong. Try again.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto flex max-w-md flex-col px-4 py-16">
      <Card>
        <h1 className="text-xl font-semibold text-slate-900 dark:text-white">
          Create your picX account
        </h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          One account for web, Android and iOS.
        </p>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4" noValidate>
          {formError ? (
            <p
              role="alert"
              className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950 dark:text-red-300"
            >
              {formError}
            </p>
          ) : null}

          <FieldWrapper label="Username" htmlFor="username" error={errors.username}>
            <Input
              id="username"
              name="username"
              autoComplete="username"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              invalid={Boolean(errors.username)}
              required
            />
          </FieldWrapper>

          <FieldWrapper
            label="Email"
            htmlFor="email"
            error={errors.email}
            hint="Used for account recovery. Never shared."
          >
            <Input
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              invalid={Boolean(errors.email)}
              required
            />
          </FieldWrapper>

          <FieldWrapper
            label="Password"
            htmlFor="password"
            error={errors.password}
            hint="At least 10 characters."
          >
            <Input
              id="password"
              name="password"
              type="password"
              autoComplete="new-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              invalid={Boolean(errors.password)}
              required
            />
          </FieldWrapper>

          <Button type="submit" className="w-full" disabled={submitting}>
            {submitting ? "Creating account…" : "Sign up"}
          </Button>
        </form>

        <p className="mt-6 text-center text-sm text-slate-500 dark:text-slate-400">
          Already have an account?{" "}
          <Link
            href="/login"
            className="font-medium text-brand-600 hover:text-brand-700 dark:text-brand-400"
          >
            Log in
          </Link>
        </p>
      </Card>
    </div>
  );
}
