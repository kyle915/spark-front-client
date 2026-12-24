import React, { useState } from "react";
import { X } from "lucide-react";
import { useSparkRole } from "@/hooks/useSparkRole";
import { NOTE_KINDS, NOTE_MAX, noteLabel, type ChartNotes } from "./chartNotes";

const FIELD = "spark-input text-xs rounded-lg px-2.5 py-1.5 focus:outline-none";
const META = { color: "var(--spark-text-meta)" } as const;

/** Launch and price-change notes on the weekly chart. Staff can add and remove them. */
export const ChartNoteList: React.FC<
  ChartNotes & {
    tenantId: string;
    defaultDate: string;
    /** Open with the form showing (the chart menu's "Add a note"). */
    startAdding?: boolean;
    /** Called when the form is put away without saving. */
    onCancel?: () => void;
  }
> = ({ tenantId, defaultDate, notes, add, remove, startAdding = false, onCancel }) => {
  const { isAdmin } = useSparkRole();
  const [open, setOpen] = useState(startAdding);
  const [date, setDate] = useState(defaultDate);
  const [kind, setKind] = useState<string>(NOTE_KINDS[0].value);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!tenantId || (!isAdmin && notes.length === 0)) return null;

  const run = async (work: Promise<string | null>) => {
    setBusy(true);
    const problem = await work;
    setBusy(false);
    setError(problem);
    return problem === null;
  };

  return (
    <div className="text-xs space-y-1.5 print:[&_button]:hidden" style={META} data-chart-notes="true">
      {notes.length > 0 ? (
        <ul className="m-0 p-0 list-none space-y-0.5">
          {notes.map((n) => (
            <li key={n.id} className="flex items-center gap-1.5">
              <span>{noteLabel(n)}</span>
              {isAdmin ? (
                <button
                  type="button"
                  className="inline-flex items-center justify-center w-6 h-6 rounded-md"
                  aria-label={`Remove note: ${noteLabel(n)}`}
                  title="Remove note"
                  disabled={busy}
                  onClick={() => void run(remove(n.id))}
                >
                  <X size={12} aria-hidden="true" />
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      {isAdmin && !open ? (
        <button
          type="button"
          className="underline underline-offset-2"
          onClick={() => {
            setDate(defaultDate);
            setOpen(true);
          }}
        >
          Add a note
        </button>
      ) : null}
      {isAdmin && open ? (
        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void run(add({ date, kind, text: text.trim() })).then((ok) => {
              if (!ok) return;
              setText("");
              setOpen(false);
            });
          }}
        >
          <input
            type="date"
            className={FIELD}
            aria-label="Date"
            required
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
          <select
            className={FIELD}
            aria-label="Type"
            value={kind}
            onChange={(e) => setKind(e.target.value)}
          >
            {NOTE_KINDS.map((k) => (
              <option key={k.value} value={k.value}>
                {k.label}
              </option>
            ))}
          </select>
          <input
            className={`${FIELD} flex-1 min-w-[180px]`}
            aria-label="Note"
            placeholder="Peach 12-pack"
            required
            autoFocus
            maxLength={NOTE_MAX}
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          <button type="submit" className="spark-btn-primary !text-xs" disabled={busy || !text.trim()}>
            Save note
          </button>
          <button
            type="button"
            className="spark-btn-ghost !text-xs"
            onClick={() => {
              setOpen(false);
              onCancel?.();
            }}
          >
            Cancel
          </button>
          <span className="basis-full">The brand sees this note on its own chart.</span>
        </form>
      ) : null}
      {error ? (
        <p role="alert" className="m-0" style={{ color: "var(--spark-flag-ink)" }}>
          {error}
        </p>
      ) : null}
    </div>
  );
};
