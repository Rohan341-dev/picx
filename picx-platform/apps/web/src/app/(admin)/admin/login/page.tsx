"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useEffect, useState } from "react";

import { Button } from "@/components/button";
import { Card } from "@/components/card";
import { FieldWrapper, Input } from "@/components/input";
import { ApiError, apiRequest } from "@/lib/api-client";
import { adminTokenStorage } from "@/lib/admin-api";
import type { AdminLoginRequest, AdminLoginResponse } from "@picx/api-types";

export default function AdminLoginPage() {
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [totpCode, setTotpCode] = useState("");
  const [mfaRequired, setMfaRequired] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (adminTokenStorage.get()) {
      router.replace("/admin");
    }
  }, [router]);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setFormError(null);

    if (!username.trim() || !password) {
      setFormError("Enter your username and password.");
      return;
    }
    if (mfaRequired && !/^\d{6}$/.test(totpCode.trim())) {
      setFormError("Enter the 6-digit code from your authenticator app.");
      return;
    }

    setSubmitting(true);
    try {
      const body: AdminLoginRequest = {
        username: username.trim(),
        password,
        totp_code: mfaRequired ? totpCode.trim() : undefined,
      };
      const data = await apiRequest<AdminLoginResponse>(
        "/admin/auth/login/",
        { method: "POST", body, token: null },
      );
      adminTokenStorage.set(data.token);
      router.push("/admin");
    } catch (error) {
      if (error instanceof ApiError && error.code === "mfa_required") {
        setMfaRequired(true);
        setFormError(null);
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
    <div className="mx-auto flex max-w-md flex-col px-4 py-16">
      <Card>
        <h1 className="text-xl font-semibold text-slate-900 dark:text-white">
          Super Admin sign in
        </h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Restricted area — administrators only.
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

          <FieldWrapper label="Username" htmlFor="admin-username">
            <Input
              id="admin-username"
              name="username"
              autoComplete="username"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              required
            />
          </FieldWrapper>

          <FieldWrapper label="Password" htmlFor="admin-password">
            <Input
              id="admin-password"
              name="password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
            />
          </FieldWrapper>

          {mfaRequired ? (
            <FieldWrapper
              label="Authenticator code"
              htmlFor="admin-totp"
              hint="Your account is protected with two-factor authentication."
            >
              <Input
                id="admin-totp"
                name="totp_code"
                inputMode="numeric"
                autoComplete="one-time-code"
                placeholder="123456"
                maxLength={6}
                value={totpCode}
                onChange={(event) => setTotpCode(event.target.value)}
                required
              />
            </FieldWrapper>
          ) : null}

          <Button type="submit" className="w-full" disabled={submitting}>
            {submitting
              ? "Signing in…"
              : mfaRequired
                ? "Verify and sign in"
                : "Sign in"}
          </Button>
        </form>

        <p className="mt-6 text-center text-sm text-slate-500 dark:text-slate-400">
          Not an administrator?{" "}
          <Link
            href="/login"
            className="font-medium text-brand-600 hover:text-brand-700 dark:text-brand-400"
          >
            Back to picX
          </Link>
        </p>
      </Card>
    </div>
  );
}
