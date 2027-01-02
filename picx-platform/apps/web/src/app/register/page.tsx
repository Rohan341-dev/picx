"use client";

import type { AuthTokenResponse } from "@picx/api-types";
import { fieldErrors, registerSchema } from "@picx/validation";
import { Loader2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useState } from "react";

import { AuthShell } from "@/components/auth/auth-shell";
import { PasswordInput } from "@/components/auth/password-input";
import { PasswordStrength } from "@/components/auth/password-strength";
import { ApiError, apiRequest, tokenStorage } from "@/lib/api-client";
import { Button, Card, FieldWrapper, Input } from "@/components/ui";

const SERVER_FIELDS = ["email", "username", "password"] as const;
type FieldKey = (typeof SERVER_FIELDS)[number] | "confirm";

interface ServerFieldErrors {
  fields: Partial<Record<FieldKey, string>>;
  message: string | null;
}

/** Split an ApiError's `details` object into per-field messages + a form-level message. */
function serverFieldErrors(error: unknown): ServerFieldErrors {
  if (!(error instanceof ApiError)) {
    return { fields: {}, message: "Something went wrong. Try again." };
  }

  const { details } = error;
  if (details && typeof details === "object" && !Array.isArray(details)) {
    const fields: Partial<Record<FieldKey, string>> = {};
    let message: string | null = null;
    for (const [key, value] of Object.entries(details as Record<string, unknown>)) {
      const first = Array.isArray(value) ? value[0] : value;
      if (typeof first !== "string") continue;
      if ((SERVER_FIELDS as readonly string[]).includes(key)) {
        fields[key as FieldKey] ??= first;
      } else if (message === null) {
        message = first;
      }
    }
    if (Object.keys(fields).length > 0 || message !== null) {
      return { fields, message };
    }
  }

  return {
    fields: {},
    message: typeof details === "string" ? details : error.message,
  };
}

export default function RegisterPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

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

    const parsed = registerSchema.safeParse({
      username: username.trim(),
      email: email.trim(),
      password,
    });
    const nextErrors: Record<string, string> = parsed.success
      ? {}
      : fieldErrors(parsed.error);
    if (password !== confirm) {
      nextErrors.confirm = "Passwords do not match.";
    }
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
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
      const { fields, message } = serverFieldErrors(error);
      if (Object.keys(fields).length > 0) {
        setErrors((current) => ({ ...current, ...fields }));
        if (message) setFormError(message);
      } else if (message) {
        setFormError(message);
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
            Create your picX account
          </h1>
          <p className="mt-1.5 text-sm text-ink-muted">
            One account for web, Android and iOS.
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

          <FieldWrapper label="Email" htmlFor="email" error={errors.email}>
            <Input
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(event) => {
                setEmail(event.target.value);
                clearError("email");
              }}
              invalid={Boolean(errors.email)}
              required
            />
          </FieldWrapper>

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

          <FieldWrapper
            label="Password"
            htmlFor="password"
            error={errors.password}
            hint="At least 10 characters."
          >
            <PasswordInput
              id="password"
              name="password"
              autoComplete="new-password"
              value={password}
              onChange={(event) => {
                setPassword(event.target.value);
                clearError("password");
                clearError("confirm");
              }}
              invalid={Boolean(errors.password)}
              required
            />
            {password ? (
              <div className="pt-1.5">
                <PasswordStrength password={password} />
              </div>
            ) : null}
          </FieldWrapper>

          <FieldWrapper
            label="Confirm password"
            htmlFor="confirm"
            error={errors.confirm}
          >
            <PasswordInput
              id="confirm"
              name="confirm"
              autoComplete="new-password"
              value={confirm}
              onChange={(event) => {
                setConfirm(event.target.value);
                clearError("confirm");
              }}
              invalid={Boolean(errors.confirm)}
              required
            />
          </FieldWrapper>

          <Button type="submit" className="w-full" disabled={submitting}>
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                Creating account…
              </>
            ) : (
              "Create account"
            )}
          </Button>
        </form>

        <p className="mt-6 text-center text-sm text-ink-muted">
          Already have an account?{" "}
          <Link
            href="/login"
            className="rounded font-medium text-brand-600 transition-colors hover:text-brand-700 picx-focus-ring"
          >
            Log in
          </Link>
        </p>
      </Card>
    </AuthShell>
  );
}
