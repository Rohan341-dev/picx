"use client";

import type { AuthTokenResponse } from "@picx/api-types";
import { fieldErrors, loginSchema } from "@picx/validation";
import { Loader2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useEffect, useState } from "react";

import { AuthShell } from "@/components/auth/auth-shell";
import { PasswordInput } from "@/components/auth/password-input";
import { ApiError, apiRequest, tokenStorage } from "@/lib/api-client";
import { Button, Card, FieldWrapper, Input } from "@/components/ui";

export default function LoginPage() {
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (tokenStorage.get()) {
      router.replace("/chat");
    }
  }, [router]);

  function clearError(key: string) {
    setErrors((current) => {
      if (!current[key]) return current;
      const next = { ...current };
      delete next[key];
      return next;
    });
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setFormError(null);

    const parsed = loginSchema.safeParse({
      username: username.trim(),
      password,
    });
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      return;
    }
    setErrors({});

    setSubmitting(true);
    try {
      const data = await apiRequest<AuthTokenResponse>("/auth/login/", {
        method: "POST",
        body: parsed.data,
        token: null,
      });
      tokenStorage.set(data.token);
      router.push("/chat");
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        setFormError("Incorrect username or password.");
      } else if (error instanceof ApiError) {
        setFormError(error.message);
      } else {
        setFormError("Something went wrong. Try again.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthShell>
      <Card className="w-full max-w-md p-6 sm:p-8">
        <div className="text-center">
          <h1 className="text-xl font-semibold tracking-tight text-ink sm:text-2xl">
            Welcome back
          </h1>
          <p className="mt-1.5 text-sm text-ink-muted">
            Log in to your picX account.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4" noValidate>
          <div
            role="alert"
            aria-live="assertive"
            aria-atomic="true"
            className={
              formError
                ? "rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950 dark:text-red-300"
                : "sr-only"
            }
          >
            {formError}
          </div>

          <FieldWrapper label="Username" htmlFor="username" error={errors.username}>
            <Input
              id="username"
              name="username"
              autoComplete="username"
              value={username}
              onChange={(event) => {
                setUsername(event.target.value);
                clearError("username");
              }}
              invalid={Boolean(errors.username)}
              required
            />
          </FieldWrapper>

          <FieldWrapper label="Password" htmlFor="password" error={errors.password}>
            <PasswordInput
              id="password"
              name="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => {
                setPassword(event.target.value);
                clearError("password");
              }}
              invalid={Boolean(errors.password)}
              required
            />
          </FieldWrapper>

          <Button type="submit" className="w-full" disabled={submitting}>
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                Logging in…
              </>
            ) : (
              "Log in"
            )}
          </Button>
        </form>

        <p className="mt-6 text-center text-sm text-ink-muted">
          New to picX?{" "}
          <Link
            href="/register"
            className="rounded font-medium text-brand-600 transition-colors hover:text-brand-700 picx-focus-ring"
          >
            Create an account
          </Link>
        </p>
      </Card>
    </AuthShell>
  );
}
