import Link from "next/link";

export function Logo({ className = "" }: { className?: string }) {
  return (
    <Link
      href="/"
      className={`flex items-center gap-2 font-semibold text-slate-900 dark:text-white ${className}`}
      aria-label="picX home"
    >
      <span
        aria-hidden
        className="grid h-8 w-8 place-items-center rounded-lg bg-brand-600 text-sm font-bold text-white shadow-sm"
      >
        pX
      </span>
      <span className="text-lg tracking-tight">
        pic<span className="text-brand-600 dark:text-brand-400">X</span>
      </span>
    </Link>
  );
}
