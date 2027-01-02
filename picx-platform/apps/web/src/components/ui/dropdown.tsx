"use client";

import { cx } from "@picx/shared-utils";
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";

interface DropdownContextValue {
  close: () => void;
}

const DropdownContext = createContext<DropdownContextValue | null>(null);

export function useDropdownClose(): () => void {
  return useContext(DropdownContext)?.close ?? (() => undefined);
}

interface DropdownProps {
  /** Trigger element — receives the open state via render props. */
  trigger: (props: {
    open: boolean;
    onClick: () => void;
    ref: React.Ref<HTMLButtonElement>;
  }) => ReactNode;
  children: ReactNode;
  align?: "start" | "end";
  /** Which side of the trigger the menu opens on. Defaults to below. */
  side?: "top" | "bottom";
  label?: string;
}

export function Dropdown({
  trigger,
  children,
  align = "end",
  side = "bottom",
  label,
}: DropdownProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <DropdownContext.Provider value={{ close: () => setOpen(false) }}>
      <div ref={rootRef} className="relative inline-block">
        {trigger({
          open,
          onClick: () => setOpen((value) => !value),
          ref: triggerRef,
        })}
        {open ? (
          <div
            role="menu"
            aria-label={label}
            className={cx(
              "absolute z-40 min-w-44 overflow-hidden rounded-lg border border-line bg-surface py-1 shadow-lg",
              align === "end" ? "right-0" : "left-0",
              side === "top" ? "bottom-full mb-1" : "mt-1",
            )}
          >
            {children}
          </div>
        ) : null}
      </div>
    </DropdownContext.Provider>
  );
}

export function DropdownItem({
  onClick,
  children,
  danger,
  disabled,
}: {
  onClick: () => void;
  children: ReactNode;
  danger?: boolean;
  disabled?: boolean;
}) {
  const close = useDropdownClose();
  return (
    <button
      type="button"
      role="menuitem"
      disabled={disabled}
      onClick={() => {
        onClick();
        close();
      }}
      className={cx(
        "flex w-full items-center gap-2 px-3 py-2 text-left text-sm transition-colors picx-focus-ring",
        disabled
          ? "cursor-not-allowed text-ink-faint"
          : danger
            ? "text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950"
            : "text-ink hover:bg-surface-2",
      )}
    >
      {children}
    </button>
  );
}

export function DropdownSeparator() {
  return <div className="my-1 h-px bg-line" role="separator" />;
}
