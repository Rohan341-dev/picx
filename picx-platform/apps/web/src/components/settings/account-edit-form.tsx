"use client";

import { Loader2 } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";

import { Button, FieldWrapper, Input, useToast } from "@/components/ui";
import { ApiError, apiRequest } from "@/lib/api-client";
import type { UserDTO } from "@picx/api-types";

interface AccountEditFormProps {
  user: UserDTO;
  onSaved: (user: UserDTO) => void;
}

interface ParsedApiErrors {
  fields: Record<string, string>;
  form: string | null;
}

/**
 * Map an {error:{code,details}} envelope onto per-field messages.
 * DRF validation errors arrive as {field: ["msg", ...]}.
 */
function parseApiErrors(cause: unknown): ParsedApiErrors {
  if (
    cause instanceof ApiError &&
    cause.details &&
    typeof cause.details === "object" &&
    !Array.isArray(cause.details)
  ) {
    const details = cause.details as Record<string, unknown>;
    const fields: Record<string, string> = {};
    let form: string | null = null;
    for (const [key, value] of Object.entries(details)) {
      const text = Array.isArray(value)
        ? typeof value[0] === "string"
          ? value[0]
          : null
        : typeof value === "string"
          ? value
          : null;
      if (!text) continue;
      if (key === "non_field_errors" || key === "detail") form = text;
      else fields[key] = text;
    }
    if (Object.keys(fields).length > 0 || form) return { fields, form };
  }
  return {
    fields: {},
    form:
      cause instanceof ApiError || cause instanceof Error
        ? cause.message
        : "Something went wrong.",
  };
}

/** Username / email / phone form — PATCH /auth/me/ with field-error mapping. */
export function AccountEditForm({ user, onSaved }: AccountEditFormProps) {
  const { toast } = useToast();
  const [username, setUsername] = useState(user.username);
  const [email, setEmail] = useState(user.email);
  const [phone, setPhone] = useState(user.phone_number);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setUsername(user.username);
    setEmail(user.email);
    setPhone(user.phone_number);
  }, [user]);

  const dirty =
    username !== user.username ||
    email !== user.email ||
    phone !== user.phone_number;

  function clearError(key: string): void {
    setErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
    setFormError(null);
  }

  async function handleSubmit(event: FormEvent): Promise<void> {
    event.preventDefault();
    if (!dirty || saving) return;
    setSaving(true);
    setErrors({});
    setFormError(null);

    const body: { username?: string; email?: string; phone_number?: string } =
      {};
    if (username !== user.username) body.username = username.trim();
    if (email !== user.email) body.email = email.trim();
    if (phone !== user.phone_number) body.phone_number = phone.trim();

    try {
      const updated = await apiRequest<UserDTO>("/auth/me/", {
        method: "PATCH",
        body,
      });
      onSaved(updated);
      toast("Account updated.", { tone: "success" });
    } catch (cause: unknown) {
      const parsed = parseApiErrors(cause);
      setErrors(parsed.fields);
      const message = parsed.form ?? "Could not save your changes.";
      setFormError(message);
      toast(message, { tone: "error" });
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4" noValidate>
      {formError ? (
        <p
          role="alert"
          className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950 dark:text-red-300"
        >
          {formError}
        </p>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <FieldWrapper
          label="Username"
          htmlFor="account-username"
          error={errors.username}
        >
          <Input
            id="account-username"
            name="username"
            autoComplete="username"
            value={username}
            invalid={Boolean(errors.username)}
            onChange={(event) => {
              setUsername(event.target.value);
              clearError("username");
            }}
          />
        </FieldWrapper>

        <FieldWrapper label="Email" htmlFor="account-email" error={errors.email}>
          <Input
            id="account-email"
            name="email"
            type="email"
            autoComplete="email"
            value={email}
            invalid={Boolean(errors.email)}
            onChange={(event) => {
              setEmail(event.target.value);
              clearError("email");
            }}
          />
        </FieldWrapper>

        <FieldWrapper
          label="Phone"
          htmlFor="account-phone"
          error={errors.phone_number}
          hint="Optional."
        >
          <Input
            id="account-phone"
            name="phone"
            type="tel"
            autoComplete="tel"
            value={phone}
            invalid={Boolean(errors.phone_number)}
            onChange={(event) => {
              setPhone(event.target.value);
              clearError("phone_number");
            }}
          />
        </FieldWrapper>
      </div>

      <div className="flex justify-end">
        <Button type="submit" disabled={!dirty || saving}>
          {saving ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
              Saving…
            </>
          ) : (
            "Save changes"
          )}
        </Button>
      </div>
    </form>
  );
}
