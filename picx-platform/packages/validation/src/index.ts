import { z } from "zod";

/** Mirrors Django's username rules (ASCII word chars plus . @ + - _). */
export const usernameSchema = z
  .string()
  .min(3, "Username must be at least 3 characters.")
  .max(150, "Username must be at most 150 characters.")
  .regex(/^[\w.@+-]+$/, "Username contains invalid characters.");

export const emailSchema = z.email("Enter a valid email address.").max(254);

/**
 * Mirrors the backend policy: minimum 10 characters (PICX_MIN_PASSWORD_LENGTH),
 * not entirely numeric, not a commonly used password.
 */
export const passwordSchema = z
  .string()
  .min(10, "Password must be at least 10 characters.")
  .max(128, "Password must be at most 128 characters.")
  .refine((value) => !/^\d+$/.test(value), {
    message: "Password cannot be only numbers.",
  });

export const registerSchema = z.object({
  username: usernameSchema,
  email: emailSchema,
  password: passwordSchema,
});

export const loginSchema = z.object({
  username: z.string().min(1, "Enter your username."),
  password: z.string().min(1, "Enter your password."),
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;

/** Flatten a ZodError into field → first message, for form rendering. */
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const result: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".") || "_";
    if (!(key in result)) {
      result[key] = issue.message;
    }
  }
  return result;
}
