"use client";

import { Send, Smile } from "lucide-react";
import { useEffect, useRef, type KeyboardEvent } from "react";

import { Button, Dropdown, Textarea, useDropdownClose } from "@/components/ui";

const EMOJIS = [
  "😀",
  "👍",
  "❤️",
  "😂",
  "🎉",
  "✅",
  "🔥",
  "🙏",
  "😊",
  "😢",
  "😅",
  "🤝",
  "👋",
  "🥳",
  "😍",
  "🤔",
  "😎",
  "💡",
  "📌",
  "🚀",
] as const;

/** ~6 lines of 20px text plus vertical padding. */
const MAX_HEIGHT_PX = 136;

interface ComposerProps {
  value: string;
  onChange: (value: string) => void;
  onSend: () => void;
}

function EmojiGrid({ onPick }: { onPick: (emoji: string) => void }) {
  const close = useDropdownClose();
  return (
    <div className="grid w-44 grid-cols-5 gap-1 p-2">
      {EMOJIS.map((emoji) => (
        <button
          key={emoji}
          type="button"
          aria-label={`Insert ${emoji}`}
          className="rounded-md p-1.5 text-lg leading-none transition-colors hover:bg-surface-2 picx-focus-ring"
          onClick={() => {
            onPick(emoji);
            close();
          }}
        >
          {emoji}
        </button>
      ))}
    </div>
  );
}

export function Composer({ value, onChange, onSend }: ComposerProps) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const touchedRef = useRef(false);

  // Auto-grow (up to the cap) whenever the text changes, including programmatic
  // edits such as emoji insertion or restoring an unsent message.
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, MAX_HEIGHT_PX)}px`;
  }, [value]);

  const insertEmoji = (emoji: string) => {
    const el = textareaRef.current;
    // The picker button steals focus, so use the last known caret — or the end
    // of the text when the field was never focused.
    const start =
      el && touchedRef.current ? (el.selectionStart ?? value.length) : value.length;
    const end =
      el && touchedRef.current ? (el.selectionEnd ?? start) : start;
    onChange(`${value.slice(0, start)}${emoji}${value.slice(end)}`);
    window.requestAnimationFrame(() => {
      const target = textareaRef.current;
      if (!target) return;
      target.focus();
      const caret = start + emoji.length;
      target.setSelectionRange(caret, caret);
    });
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Escape") {
      event.currentTarget.blur();
      return;
    }
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      onSend();
    }
  };

  return (
    <form
      className="shrink-0 border-t border-line bg-surface px-3 py-3"
      onSubmit={(event) => {
        event.preventDefault();
        onSend();
      }}
    >
      <div className="flex items-end gap-2">
        <Dropdown
          align="start"
          side="top"
          label="Emoji"
          trigger={({ open, onClick, ref }) => (
            <button
              ref={ref}
              type="button"
              onClick={onClick}
              aria-expanded={open}
              aria-haspopup="menu"
              aria-label="Insert emoji"
              className="rounded-lg p-2 text-ink-muted transition-colors hover:bg-surface-2 hover:text-ink picx-focus-ring"
            >
              <Smile className="h-5 w-5" aria-hidden />
            </button>
          )}
        >
          <EmojiGrid onPick={insertEmoji} />
        </Dropdown>

        <div className="min-w-0 flex-1">
          <Textarea
            ref={textareaRef}
            value={value}
            onChange={(event) => onChange(event.target.value)}
            onKeyDown={handleKeyDown}
            onFocus={() => {
              touchedRef.current = true;
            }}
            onSelect={() => {
              touchedRef.current = true;
            }}
            placeholder="Message…"
            aria-label="Message"
            rows={1}
            autoComplete="off"
            className="max-h-[136px] min-h-0 resize-none overflow-y-auto py-2 leading-5"
          />
        </div>

        <Button type="submit" disabled={!value.trim()} aria-label="Send message">
          <Send className="h-4 w-4" aria-hidden />
        </Button>
      </div>
    </form>
  );
}
