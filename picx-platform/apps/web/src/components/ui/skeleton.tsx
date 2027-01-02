import { cx } from "@picx/shared-utils";

export function Skeleton({
  className,
  rounded = "md",
}: {
  className?: string;
  rounded?: "sm" | "md" | "lg" | "full";
}) {
  return (
    <div
      aria-hidden
      className={cx(
        "animate-pulse bg-line",
        rounded === "full"
          ? "rounded-full"
          : rounded === "sm"
            ? "rounded"
            : rounded === "lg"
              ? "rounded-xl"
              : "rounded-lg",
        className,
      )}
    />
  );
}

/** Rows of skeleton placeholders for list loading states. */
export function SkeletonList({ rows = 6 }: { rows?: number }) {
  return (
    <div className="flex flex-col gap-3 p-4" aria-hidden>
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className="flex items-center gap-3">
          <Skeleton className="h-10 w-10 shrink-0" rounded="full" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-3.5 w-1/3" />
            <Skeleton className="h-3 w-2/3" />
          </div>
        </div>
      ))}
    </div>
  );
}

/** Row of skeleton bubbles for chat history loading. */
export function SkeletonMessages({ count = 5 }: { count?: number }) {
  return (
    <div className="flex flex-col gap-4 p-4" aria-hidden>
      {Array.from({ length: count }, (_, index) => (
        <div
          key={index}
          className={cx("flex", index % 2 === 0 ? "justify-start" : "justify-end")}
        >
          <Skeleton
            className={cx("h-10", index % 2 === 0 ? "w-2/5" : "w-1/3")}
            rounded="lg"
          />
        </div>
      ))}
    </div>
  );
}
