import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { Search } from "lucide-react";
import SparkOverlay from "@/shared/SparkOverlay";
import { finishRetailerSave, refreshReportNames } from "./afterNamesChange";
import {
  canChooseNames,
  coverage,
  isLocked,
  isNewName,
  isTicked,
  matchRetailers,
  namesBlocker,
  namesToMove,
  otherSpellings,
  toggleName,
  type CombinedName,
  type RetailerChoice,
  type RetailerNames,
} from "./retailerNames";
import { plural } from "./storeNames";
import { combineRetailerNames, fetchRetailerNames, undoStoreNameAlias } from "./storeNamesApi";

/**
 * Edit retailer — staff only (the callers show it to staff, and the server
 * refuses everyone else).
 *
 * Says which retailer a row of the reports is counted under, or what it is
 * called. Only the name in reports changes: recaps and events keep what was
 * typed, and every save can be undone.
 *
 * With `retailer` it opens on that row. Without one, the person first picks
 * the name to change, so any two names can be combined.
 */

const meta = { color: "var(--spark-text-meta)" } as const;
const secondary = { color: "var(--spark-text-secondary)" } as const;
const boxed = {
  border: "1px solid var(--spark-border)",
  background: "var(--spark-surface)",
} as const;

/** Rows drawn at once; a brand can have hundreds of retailers. */
const SHOWN = 60;

/** A search box over a list of retailers, one of which can be chosen. */
function RetailerPicker({
  label,
  retailers,
  chosen,
  onChoose,
  disabled = false,
  none,
  onUseText,
}: {
  label: string;
  retailers: readonly RetailerChoice[];
  chosen: string;
  onChoose: (name: string) => void;
  disabled?: boolean;
  /** Said when there is no retailer to list. */
  none: string;
  /** Offered when nothing matches: use what was typed as a new name. */
  onUseText?: (text: string) => void;
}) {
  const [search, setSearch] = useState("");
  const group = useId();
  const found = useMemo(() => matchRetailers(retailers, search), [retailers, search]);
  const shown = found.slice(0, SHOWN);

  return (
    <div>
      <div className="relative">
        <Search
          size={14}
          strokeWidth={1.75}
          aria-hidden="true"
          className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2"
          style={meta}
        />
        <input
          type="search"
          aria-label={label}
          placeholder="Search retailers"
          className="spark-input w-full rounded-lg pl-8 pr-3 py-2 text-sm"
          value={search}
          disabled={disabled}
          autoComplete="off"
          onChange={(e) => {
            setSearch(e.target.value);
            // A choice that is no longer in view is easy to save by mistake.
            onChoose("");
          }}
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            e.preventDefault();
            if (search.trim() && found[0]) onChoose(found[0].name);
          }}
        />
      </div>
      {found.length === 0 ? (
        <div role="status" className="mt-2 rounded-lg px-3 py-3 text-sm" style={{ ...boxed, ...secondary }}>
          {retailers.length === 0
            ? none
            : `No retailer matches “${search.trim()}”.`}
          {onUseText && search.trim() ? (
            <button
              type="button"
              className="mt-1 block text-sm font-medium bg-transparent border-0 p-0 cursor-pointer underline underline-offset-4"
              style={{ color: "var(--spark-text)" }}
              onClick={() => onUseText(search.trim())}
            >
              Use “{search.trim()}” as a new name
            </button>
          ) : null}
        </div>
      ) : (
        <div
          role="radiogroup"
          aria-label={label}
          className="mt-2 max-h-[12.625rem] overflow-y-auto rounded-lg spark-scroll-thin"
          style={boxed}
        >
          {shown.map((r) => (
            <label
              key={r.name}
              className="flex items-center gap-2.5 min-h-11 px-3 py-2 text-sm cursor-pointer hover:bg-[var(--spark-surface-2)] [&:not(:last-child)]:border-b border-[var(--spark-hairline,var(--spark-border))]"
            >
              <input
                type="radio"
                name={group}
                className="shrink-0 w-4 h-4 accent-[var(--color-primary)] cursor-pointer"
                checked={chosen === r.name}
                disabled={disabled}
                onChange={() => onChoose(r.name)}
              />
              <span className="min-w-0 flex-1 break-words font-medium">{r.name}</span>
              <span className="shrink-0 text-xs tab-num" style={meta}>
                {plural(r.events, "event")}
              </span>
            </label>
          ))}
          {found.length > shown.length ? (
            <p className="px-3 py-2 text-xs" style={meta}>
              Showing {SHOWN} of {found.length.toLocaleString("en-US")}. Search to see the rest.
            </p>
          ) : null}
        </div>
      )}
    </div>
  );
}

function TypedNames({
  names,
  unticked,
  onToggle,
  disabled,
}: {
  names: RetailerNames;
  unticked: ReadonlySet<string>;
  onToggle: (next: Set<string>) => void;
  disabled: boolean;
}) {
  if (names.typedNames.length === 0) return null;
  if (names.typedNames.length === 1) {
    // Its counts are the retailer's own, said once above.
    return (
      <p className="text-sm break-words">
        <span className="font-medium">Typed as</span>{" "}
        {names.typedNames[0].spellings.map((s) => `“${s}”`).join(", ")}
      </p>
    );
  }
  const choose = canChooseNames(names);
  return (
    <fieldset className="min-w-0 border-0 p-0 m-0">
      <legend className="text-sm font-medium p-0">
        {choose ? "Typed as. Tick the names to move." : "Typed as"}
      </legend>
      <ul className="mt-1.5 max-h-[9.5rem] overflow-y-auto spark-scroll-thin list-none m-0 p-0">
        {names.typedNames.map((typed) => {
          const locked = choose && isLocked(names, typed, unticked);
          const others = otherSpellings(typed);
          const text = (
            <span className="min-w-0 text-sm">
              <span className="break-words">{typed.name}</span>
              <span className="block text-xs break-words" style={meta}>
                {coverage(typed)}
                {others.length > 0 ? ` · also typed ${others.map((s) => `“${s}”`).join(", ")}` : ""}
                {locked ? ` · moves with ${typed.movesWith}` : ""}
              </span>
            </span>
          );
          return (
            <li key={typed.name} className="py-1">
              {choose ? (
                <label className="flex items-start gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    className="mt-0.5 shrink-0 w-4 h-4 rounded accent-[var(--color-primary)] cursor-pointer"
                    checked={isTicked(names, typed, unticked)}
                    disabled={disabled || locked}
                    onChange={() => onToggle(toggleName(names, typed, unticked))}
                  />
                  {text}
                </label>
              ) : (
                text
              )}
            </li>
          );
        })}
      </ul>
      {names.movesAsOne ? (
        <p className="mt-1 text-xs" style={meta}>
          Spark counts every way of writing this retailer as one name, so they move together.
        </p>
      ) : null}
    </fieldset>
  );
}

function CombinedNames({
  retailer,
  rows,
  busy,
  separating,
  onSeparate,
}: {
  retailer: string;
  rows: readonly CombinedName[];
  busy: boolean;
  separating: string | null;
  onSeparate: (row: CombinedName) => void;
}) {
  if (rows.length === 0) return null;
  return (
    <section aria-label={`Combined into ${retailer}`}>
      <h3 className="text-sm font-medium">Combined into {retailer}</h3>
      <ul
        className="mt-1.5 max-h-[9.5rem] overflow-y-auto spark-scroll-thin list-none m-0 p-0 rounded-lg"
        style={boxed}
      >
        {rows.map((row) => (
          <li
            key={row.uuid}
            className="flex items-center gap-3 px-3 py-2 [&:not(:last-child)]:border-b border-[var(--spark-hairline,var(--spark-border))]"
          >
            <span className="min-w-0 flex-1 text-sm">
              <span className="break-words">{row.name}</span>
              <span className="block text-xs" style={meta}>
                {coverage(row)}
              </span>
            </span>
            <button
              type="button"
              className="spark-btn-ghost !px-2.5 !py-1.5 !text-xs shrink-0"
              aria-label={`Separate ${row.name}`}
              disabled={busy}
              onClick={() => onSeparate(row)}
            >
              {separating === row.uuid ? "Separating…" : "Separate"}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

type Loaded =
  | { status: "loading" | "error" }
  | { status: "ready"; names: RetailerNames };

export interface EditRetailerPanelProps {
  tenantId: string;
  /** The row's label. Null: nothing chosen yet. */
  retailer: string | null;
  onClose: () => void;
  /** For a page that loads its own lists. Called after a save, Separate and Undo. */
  onChanged?: () => void;
  /** After the whole row moved: the name it is counted under now. */
  onSaved?: (retailer: string) => void;
}

export function EditRetailerPanel({
  tenantId,
  retailer: opened,
  onClose,
  onChanged,
  onSaved,
}: EditRetailerPanelProps) {
  const titleId = useId();
  const newNameId = useId();
  const targetGroup = useId();
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const [retailer, setRetailer] = useState(opened);
  const [loaded, setLoaded] = useState<Loaded>({ status: "loading" });
  const [unticked, setUnticked] = useState<ReadonlySet<string>>(new Set());
  const [target, setTarget] = useState<"existing" | "new">("existing");
  const [chosen, setChosen] = useState("");
  const [newName, setNewName] = useState("");
  const [question, setQuestion] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState<"save" | "separate" | null>(null);
  const [separating, setSeparating] = useState<string | null>(null);
  // State is one draw behind a fast second press; this is not.
  const sending = useRef(false);
  // Only the newest question to the server may answer.
  const run = useRef(0);

  const load = useCallback(
    async (name: string | null) => {
      const mine = ++run.current;
      setLoaded({ status: "loading" });
      try {
        const names = await fetchRetailerNames(tenantId, name);
        if (run.current !== mine) return;
        setUnticked(new Set());
        setChosen("");
        setNewName(names.retailer);
        setLoaded({ status: "ready", names });
      } catch {
        if (run.current === mine) setLoaded({ status: "error" });
      }
    },
    [tenantId],
  );

  useEffect(() => {
    void load(retailer);
    return () => {
      run.current += 1;
    };
  }, [load, retailer]);

  // Focus starts on the panel itself, so Tab goes to its first control, and
  // comes back to it when the button that had focus is gone.
  const view = question ? "question" : loaded.status;
  useEffect(() => {
    const dialog = bodyRef.current?.closest<HTMLElement>('[role="dialog"]');
    if (dialog && !dialog.contains(document.activeElement)) dialog.focus();
  }, [view, busy, retailer]);

  const pick = (name: string | null) => {
    setProblem(null);
    setNote(null);
    setTarget("existing");
    setRetailer(name);
  };

  const names = loaded.status === "ready" ? loaded.names : null;
  // Asked for a retailer the server no longer has as a row of its own.
  const gone = Boolean(names && retailer !== null && names.retailer === "");
  const blocker = names ? namesBlocker(names, unticked) : null;
  const canonicalName =
    target === "existing" ? chosen : newName.trim().replace(/\s+/g, " ");
  const ready =
    names !== null &&
    names.retailer !== "" &&
    blocker === null &&
    (target === "existing" ? chosen !== "" : isNewName(names, newName));

  const save = async (confirm: boolean) => {
    if (!names || !ready || sending.current) return;
    sending.current = true;
    setBusy("save");
    setProblem(null);
    setNote(null);
    const moving = namesToMove(names, unticked);
    try {
      const saved = await combineRetailerNames({
        tenantId,
        retailer: names.retailer,
        canonicalName,
        names: moving,
        confirm,
      });
      if (saved.ok) {
        if (moving === null) onSaved?.(saved.retailer);
        finishRetailerSave({
          tenantId,
          from: names.retailer,
          whole: moving === null,
          saved,
          onChanged,
        });
        onClose();
        return;
      }
      setQuestion(saved.needsConfirm ? saved.message : null);
      if (!saved.needsConfirm) setProblem(saved.message || "That could not be saved.");
    } catch (e) {
      setQuestion(null);
      setProblem(`That could not be saved: ${(e as Error).message}`);
    } finally {
      sending.current = false;
      setBusy(null);
    }
  };

  const separate = async (row: CombinedName) => {
    if (sending.current) return;
    sending.current = true;
    setBusy("separate");
    setSeparating(row.uuid);
    setProblem(null);
    setNote(null);
    try {
      const done = await undoStoreNameAlias(tenantId, row.uuid);
      if (done.ok) setNote(`${row.name} is separate again.`);
      else setProblem(done.message || "That could not be separated.");
      onChanged?.();
      void refreshReportNames();
      await load(retailer);
    } catch (e) {
      setProblem(`That could not be separated: ${(e as Error).message}`);
    } finally {
      sending.current = false;
      setBusy(null);
      setSeparating(null);
    }
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    void save(false);
  };

  const status = (
    <>
      {problem ? (
        <p role="alert" className="text-sm" style={{ color: "var(--spark-warn-ink, var(--spark-orange))" }}>
          {problem}
        </p>
      ) : null}
      {note ? (
        <p role="status" className="text-sm" style={secondary}>
          {note}
        </p>
      ) : null}
    </>
  );

  const closeButton = (label: string) => (
    <button
      type="button"
      className="spark-overlay-action spark-overlay-action-cancel"
      onClick={onClose}
      disabled={busy !== null}
    >
      {label}
    </button>
  );

  let content: ReactNode;
  if (question) {
    content = (
      <>
        <p role="alert" className="spark-overlay-copy">
          {question}
        </p>
        <div className="spark-overlay-actions">
          <button
            type="button"
            className="spark-overlay-action spark-overlay-action-primary"
            disabled={busy !== null}
            onClick={() => void save(true)}
          >
            {busy === "save" ? "Saving…" : "Yes, save it"}
          </button>
          <button
            type="button"
            className="spark-overlay-action spark-overlay-action-cancel"
            disabled={busy !== null}
            onClick={() => setQuestion(null)}
          >
            Go back
          </button>
        </div>
      </>
    );
  } else if (loaded.status === "loading") {
    content = (
      <>
        {status}
        <div className="mt-3 space-y-2.5" role="status" aria-busy="true" aria-label="Loading the names">
          <div className="skeleton-block h-5 w-40 rounded" />
          <div className="skeleton-block h-10 w-full rounded-lg" />
          <div className="skeleton-block h-36 w-full rounded-lg" />
        </div>
        <div className="spark-overlay-actions">{closeButton("Cancel")}</div>
      </>
    );
  } else if (loaded.status === "error" || !names) {
    content = (
      <>
        <p role="alert" className="spark-overlay-copy">
          The names could not be loaded.
        </p>
        <div className="spark-overlay-actions">
          <button
            type="button"
            className="spark-overlay-action spark-overlay-action-primary"
            onClick={() => void load(retailer)}
          >
            Try again
          </button>
          {closeButton("Close")}
        </div>
      </>
    );
  } else if (retailer === null) {
    content = (
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (chosen) pick(chosen);
        }}
      >
        <p className="spark-overlay-copy mb-3">
          Choose the name that is wrong. Next you choose what it is counted under.
        </p>
        <RetailerPicker
          label="Name to change"
          retailers={names.retailers}
          chosen={chosen}
          onChoose={setChosen}
          none="This brand has no retailers yet."
        />
        <div className="spark-overlay-actions">
          <button
            type="submit"
            className="spark-overlay-action spark-overlay-action-primary"
            disabled={!chosen}
          >
            Next
          </button>
          {closeButton("Cancel")}
        </div>
      </form>
    );
  } else if (gone) {
    content = (
      <>
        <div className="mt-2 space-y-2">
          {status}
          <p role="status" className="text-sm" style={secondary}>
            {retailer} is not a retailer of its own any more. The names may have just been changed.
          </p>
        </div>
        <div className="spark-overlay-actions">
          {opened === null ? (
            <button
              type="button"
              className="spark-overlay-action spark-overlay-action-primary"
              onClick={() => pick(null)}
            >
              Choose another name
            </button>
          ) : null}
          {closeButton("Close")}
        </div>
      </>
    );
  } else {
    const locked = busy !== null;
    content = (
      <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col">
        <div className="min-h-0 flex-1 overflow-y-auto spark-scroll-thin flex flex-col gap-4 [&>*]:shrink-0 -mx-[1.35rem] px-[1.35rem] pt-2 pb-1">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-base font-semibold break-words">{names.retailer}</p>
              <p className="text-xs mt-0.5" style={meta}>
                {coverage(names)} for this brand, all dates
              </p>
            </div>
            {opened === null ? (
              <button
                type="button"
                className="spark-btn-ghost !px-2.5 !py-1.5 !text-xs shrink-0"
                disabled={locked}
                onClick={() => pick(null)}
              >
                Change
              </button>
            ) : null}
          </div>

          <TypedNames
            names={names}
            unticked={unticked}
            onToggle={setUnticked}
            disabled={locked}
          />

          <CombinedNames
            retailer={names.retailer}
            rows={names.combined}
            busy={locked}
            separating={separating}
            onSeparate={(row) => void separate(row)}
          />

          <fieldset className="min-w-0 border-0 p-0 m-0 space-y-2">
            <legend className="sr-only">New name in reports</legend>
            <label className="flex items-center gap-2.5 text-sm font-medium cursor-pointer min-h-6">
              <input
                type="radio"
                name={targetGroup}
                className="w-4 h-4 accent-[var(--color-primary)] cursor-pointer"
                checked={target === "existing"}
                disabled={locked}
                onChange={() => setTarget("existing")}
              />
              Count it under
            </label>
            {target === "existing" ? (
              <RetailerPicker
                label="Count it under"
                retailers={names.retailers}
                chosen={chosen}
                onChoose={setChosen}
                disabled={locked}
                none="This brand has no other retailers yet."
                onUseText={(text) => {
                  setNewName(text);
                  setTarget("new");
                }}
              />
            ) : null}
            <label className="flex items-center gap-2.5 text-sm font-medium cursor-pointer min-h-6">
              <input
                type="radio"
                name={targetGroup}
                className="w-4 h-4 accent-[var(--color-primary)] cursor-pointer"
                checked={target === "new"}
                disabled={locked}
                onChange={() => setTarget("new")}
              />
              Use a different name
            </label>
            {target === "new" ? (
              <div>
                <label htmlFor={newNameId} className="sr-only">
                  New name
                </label>
                <input
                  id={newNameId}
                  className="spark-input w-full rounded-lg px-3 py-2 text-sm"
                  value={newName}
                  maxLength={80}
                  autoComplete="off"
                  disabled={locked}
                  onChange={(e) => setNewName(e.target.value)}
                />
              </div>
            ) : null}
          </fieldset>
        </div>

        <div className="shrink-0">
          {/* Always in view: a long list above scrolls. */}
          <p className="mt-3 text-xs leading-relaxed" style={secondary}>
            This changes the name in reports for everyone who sees this brand. The recaps keep what
            was typed, and you can undo it.
          </p>
          {blocker ? (
            <p role="status" className="text-sm mt-2" style={secondary}>
              {blocker}
            </p>
          ) : null}
          {problem || note ? <div className="mt-2">{status}</div> : null}
          <div className="spark-overlay-actions !mt-3">
            <button
              type="submit"
              className="spark-overlay-action spark-overlay-action-primary"
              disabled={!ready || locked}
            >
              {busy === "save" ? "Saving…" : "Save"}
            </button>
            {closeButton("Cancel")}
          </div>
        </div>
      </form>
    );
  }

  // Page wrappers hold fixed layers inside them, so this one is drawn on the body.
  return createPortal(
    <SparkOverlay
      onClose={onClose}
      size="lg"
      saving={busy !== null}
      labelledBy={titleId}
    >
      <div ref={bodyRef} data-retailer-panel className="flex max-h-[calc(88dvh-5rem)] flex-col">
        <h2 id={titleId} className="spark-overlay-title">
          {opened === null ? "Combine names" : "Edit retailer"}
        </h2>
        {content}
      </div>
    </SparkOverlay>,
    document.body,
  );
}

export default EditRetailerPanel;
