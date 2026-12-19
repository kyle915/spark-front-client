import type { ReactNode } from "react";
import { LAYER_PRIORITY } from "@/hooks/useEscapeClose";
import SparkOverlay from "./SparkOverlay";

export type ShortcutLegendItem = readonly [key: string, description: string];

export interface KeyboardShortcutsSheetProps {
  open: boolean;
  onClose: () => void;
  kicker?: string;
  title?: string;
  items: ReadonlyArray<ShortcutLegendItem>;
  footerNote?: ReactNode;
  priority?: number;
}

/**
 * Shared accessible keyboard-shortcuts overlay backed by `<SparkOverlay>`
 * (focus trap + LIFO Escape handling).
 */
export function KeyboardShortcutsSheet({
  open,
  onClose,
  kicker = "KEYBOARD SHORTCUTS",
  title = "Fly through the queue.",
  items,
  footerNote,
  priority = LAYER_PRIORITY.SHEET,
}: KeyboardShortcutsSheetProps) {
  if (!open) return null;

  return (
    <SparkOverlay
      open={open}
      onClose={onClose}
      priority={priority}
      size="md"
      label="Keyboard shortcuts"
    >
      <p className="label-mini mb-1" style={{ color: "var(--spark-sky)" }}>
        {kicker}
      </p>
      <h2
        className="display text-2xl font-bold mb-4"
        style={{ letterSpacing: "-0.03em", color: "var(--spark-text)" }}
      >
        {title}
      </h2>
      <div className="space-y-2 text-sm">
        {items.map(([key, desc]) => (
          <div
            key={`${key}:${desc}`}
            className="flex items-center justify-between gap-3"
          >
            <span style={{ color: "var(--spark-text-secondary)" }}>{desc}</span>
            <kbd
              className="mono-code px-2 py-0.5 rounded-md text-[11px] shrink-0"
              style={{
                letterSpacing: "0.04em",
                background: "rgba(var(--spark-ink-rgb),0.05)",
                border: "1px solid rgba(var(--spark-ink-rgb),0.15)",
                color: "var(--spark-text)",
              }}
            >
              {key}
            </kbd>
          </div>
        ))}
      </div>
      <div className="flex items-center justify-between gap-3 mt-5">
        <div className="text-xs" style={{ color: "var(--spark-text-meta)" }}>
          {footerNote}
        </div>
        <button
          type="button"
          onClick={onClose}
          className="label-mini px-3 py-1 rounded-md cursor-pointer transition hover:opacity-80"
          style={{
            color: "var(--spark-text-meta)",
            background: "transparent",
            border: "1px solid var(--spark-border)",
          }}
        >
          ESC
        </button>
      </div>
    </SparkOverlay>
  );
}

export default KeyboardShortcutsSheet;
