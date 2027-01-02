import { initialsOf, cx } from "@picx/shared-utils";

const palette = [
  "bg-brand-100 text-brand-700 dark:bg-brand-900 dark:text-brand-200",
  "bg-brand-50 text-brand-600 dark:bg-brand-950 dark:text-brand-300",
  "bg-surface-2 text-brand-700 dark:bg-surface-2 dark:text-brand-300",
];

function colorFor(seed: string): string {
  let hash = 0;
  for (const char of seed) {
    hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  }
  return palette[hash % palette.length]!;
}

export function Avatar({
  name,
  size = "md",
  className,
}: {
  name: string;
  size?: "sm" | "md" | "lg";
  className?: string;
}) {
  const sizeClass =
    size === "sm"
      ? "h-8 w-8 text-xs"
      : size === "lg"
        ? "h-12 w-12 text-base"
        : "h-10 w-10 text-sm";

  return (
    <span
      aria-hidden
      className={cx(
        "grid shrink-0 place-items-center rounded-full font-semibold",
        sizeClass,
        colorFor(name),
        className,
      )}
    >
      {initialsOf(name)}
    </span>
  );
}
