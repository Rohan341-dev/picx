"use client";

import { cx } from "@picx/shared-utils";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";

export interface ToastAction {
  label: string;
  onClick: () => void;
}

interface ToastItem {
  id: number;
  message: string;
  tone: "default" | "success" | "error";
  action?: ToastAction | undefined;
}

interface ToastContextValue {
  toast: (message: string, options?: { tone?: ToastItem["tone"]; action?: ToastAction }) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function useToast(): ToastContextValue {
  const context = useContext(ToastContext);
  if (!context) throw new Error("useToast must be used within ToastProvider");
  return context;
}

let nextId = 1;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const timers = useRef(new Map<number, ReturnType<typeof setTimeout>>());

  const dismiss = useCallback((id: number) => {
    setItems((list) => list.filter((item) => item.id !== id));
    const timer = timers.current.get(id);
    if (timer) clearTimeout(timer);
    timers.current.delete(id);
  }, []);

  const toast = useCallback<ToastContextValue["toast"]>(
    (message, options) => {
      const id = nextId++;
      setItems((list) => [
        ...list.slice(-3),
        { id, message, tone: options?.tone ?? "default", action: options?.action },
      ]);
      timers.current.set(
        id,
        setTimeout(() => dismiss(id), options?.action ? 8000 : 4500),
      );
    },
    [dismiss],
  );

  useEffect(() => {
    const map = timers.current;
    return () => {
      map.forEach((timer) => clearTimeout(timer));
      map.clear();
    };
  }, []);

  return (
    <ToastContext.Provider value={{ toast }}>
      {children}
      <div
        aria-live="polite"
        aria-atomic="false"
        className="pointer-events-none fixed bottom-4 left-1/2 z-[60] flex w-[min(24rem,calc(100vw-2rem))] -translate-x-1/2 flex-col gap-2"
      >
        {items.map((item) => (
          <div
            key={item.id}
            role={item.tone === "error" ? "alert" : "status"}
            className={cx(
              "pointer-events-auto flex items-center justify-between gap-3 rounded-lg border px-4 py-3 text-sm shadow-lg",
              item.tone === "error"
                ? "border-red-200 bg-red-50 text-red-700 dark:border-red-900 dark:bg-red-950 dark:text-red-300"
                : item.tone === "success"
                  ? "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-300"
                  : "border-line bg-surface text-ink",
            )}
          >
            <span>{item.message}</span>
            <span className="flex items-center gap-2">
              {item.action ? (
                <button
                  type="button"
                  className="font-semibold text-brand-600 underline dark:text-brand-400 picx-focus-ring"
                  onClick={() => {
                    item.action?.onClick();
                    dismiss(item.id);
                  }}
                >
                  {item.action.label}
                </button>
              ) : null}
              <button
                type="button"
                aria-label="Dismiss notification"
                className="rounded p-0.5 text-ink-faint hover:text-ink picx-focus-ring"
                onClick={() => dismiss(item.id)}
              >
                ✕
              </button>
            </span>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
