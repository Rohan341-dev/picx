export function Spinner({ label = "Loading" }: { label?: string }) {
  return (
    <div role="status" aria-label={label} className="flex items-center justify-center gap-3 py-16">
      <span
        aria-hidden
        className="h-6 w-6 animate-spin rounded-full border-2 border-slate-300 border-t-brand-600 dark:border-slate-700 dark:border-t-brand-400"
      />
      <span className="text-sm text-slate-500 dark:text-slate-400">{label}…</span>
    </div>
  );
}
