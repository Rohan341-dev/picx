import type { InputHTMLAttributes, Ref, TextareaHTMLAttributes } from "react";

import { cx } from "@picx/shared-utils";
import { twMerge } from "tailwind-merge";

const fieldClasses =
  "w-full rounded-lg border border-line bg-surface px-3.5 text-sm text-ink placeholder:text-ink-faint picx-focus-ring transition-colors";

interface FieldWrapperProps {
  label: string;
  htmlFor: string;
  error?: string;
  hint?: string;
  children: React.ReactNode;
}

export function FieldWrapper({
  label,
  htmlFor,
  error,
  hint,
  children,
}: FieldWrapperProps) {
  return (
    <div className="space-y-1.5">
      <label
        htmlFor={htmlFor}
        className="block text-sm font-medium text-slate-700 dark:text-slate-300"
      >
        {label}
      </label>
      {children}
      {error ? (
        <p role="alert" className="text-sm text-red-600 dark:text-red-400">
          {error}
        </p>
      ) : hint ? (
        <p className="text-sm text-slate-500 dark:text-slate-400">{hint}</p>
      ) : null}
    </div>
  );
}

interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  invalid?: boolean;
}

export function Input({ invalid, className, ...props }: InputProps) {
  return (
    <input
      aria-invalid={invalid || undefined}
      className={twMerge(
        cx(fieldClasses, invalid && "border-red-500 dark:border-red-500"),
        className,
      )}
      {...props}
    />
  );
}

interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  invalid?: boolean;
  /** React 19 passes `ref` as a plain prop to function components. */
  ref?: Ref<HTMLTextAreaElement>;
}

export function Textarea({ invalid, className, ...props }: TextareaProps) {
  return (
    <textarea
      aria-invalid={invalid || undefined}
      className={twMerge(cx(fieldClasses, "min-h-24 resize-y"), className)}
      {...props}
    />
  );
}
