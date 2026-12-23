import React from "react";

/**
 * The one line under the main chart: what the reader needs to read the bars
 * correctly, and the way in to the notes people have written on it.
 */
export const ChartNoteLine: React.FC<{
  text: string | null;
  /** Show the lighter fill the text is about. */
  partWeekKey?: boolean;
  noteCount: number;
  notesOpen: boolean;
  onToggleNotes: () => void;
  /** Staff only: the question link, which opens to its own full row. */
  children?: React.ReactNode;
}> = ({ text, partWeekKey = false, noteCount, notesOpen, onToggleNotes, children }) => {
  if (!text && noteCount === 0 && !children) return null;
  return (
    <div
      className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs [&>div]:w-full"
      style={{ color: "var(--spark-text-secondary)" }}
      data-testid="chart-note-line"
    >
      {text ? (
        <p className="m-0 inline-flex items-center gap-2">
          {partWeekKey ? (
            <span
              aria-hidden="true"
              className="inline-block w-2.5 h-2.5 rounded-[2px] shrink-0"
              style={{
                background: "rgba(var(--spark-ink-rgb), 0.26)",
                border: "1px solid rgba(var(--spark-ink-rgb), 0.55)",
              }}
            />
          ) : null}
          <span>{text}</span>
        </p>
      ) : null}
      {noteCount > 0 ? (
        <button
          type="button"
          className="underline underline-offset-2 print:hidden"
          aria-expanded={notesOpen}
          onClick={onToggleNotes}
        >
          {notesOpen
            ? "Hide notes"
            : `${noteCount} note${noteCount === 1 ? "" : "s"} on this chart`}
        </button>
      ) : null}
      {children}
    </div>
  );
};
