import { cx } from "@picx/shared-utils";

type StrengthLevel = "weak" | "fair" | "strong";

interface StrengthStyle {
  label: string;
  bar: string;
  text: string;
  filled: 1 | 2 | 3;
}

const STYLES: Record<StrengthLevel, StrengthStyle> = {
  weak: {
    label: "Weak",
    bar: "bg-red-500",
    text: "text-red-600 dark:text-red-400",
    filled: 1,
  },
  fair: {
    label: "Fair",
    bar: "bg-amber-500",
    text: "text-amber-600 dark:text-amber-400",
    filled: 2,
  },
  strong: {
    label: "Strong",
    bar: "bg-green-500",
    text: "text-green-600 dark:text-green-400",
    filled: 3,
  },
};

/**
 * Heuristic strength from length + character variety. Visual guidance only —
 * the server remains the authority on password policy.
 */
export function passwordStrength(password: string): StrengthLevel | null {
  if (!password) return null;

  let variety = 0;
  if (/[a-z]/.test(password)) variety += 1;
  if (/[A-Z]/.test(password)) variety += 1;
  if (/\d/.test(password)) variety += 1;
  if (/[^A-Za-z0-9]/.test(password)) variety += 1;

  let score = variety;
  if (password.length >= 10) score += 1;
  if (password.length >= 14) score += 1;

  if (score >= 5) return "strong";
  if (score >= 3) return "fair";
  return "weak";
}

export function PasswordStrength({ password }: { password: string }) {
  const level = passwordStrength(password);
  if (!level) return null;

  const style = STYLES[level];

  return (
    <div className="flex items-center gap-2">
      <div className="flex flex-1 gap-1" aria-hidden>
        {[0, 1, 2].map((index) => (
          <span
            key={index}
            className={cx(
              "h-1.5 flex-1 rounded-full",
              index < style.filled ? style.bar : "bg-line",
            )}
          />
        ))}
      </div>
      <span
        role="status"
        aria-live="polite"
        className={cx("text-xs font-medium", style.text)}
      >
        {style.label}
      </span>
    </div>
  );
}
