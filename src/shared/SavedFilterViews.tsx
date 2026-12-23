import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { Bookmark, Check, Link2, Search, X } from "lucide-react";
import { useLazyLoadQuery, useMutation } from "react-relay/hooks";
import { LAYER_PRIORITY, useDismissableLayer } from "@/hooks/useEscapeClose";
import { MyPreferencesQuery } from "@/api/queries/MyPreferencesQuery";
import type { MyPreferencesQuery as MyPreferencesQueryType } from "@api/queries/__generated__/MyPreferencesQuery.graphql";
import { SetMyPreferencesMutation } from "@/api/mutations/SetMyPreferencesMutation";
import type { SetMyPreferencesMutation as SetMyPreferencesMutationType } from "@api/mutations/__generated__/SetMyPreferencesMutation.graphql";
import { useWorkspaceEpoch } from "@/api/relay/environment";
import { useAlertStore } from "@/store/alertStore";
import type {
  SavedFilterViewsProps,
  SavedViewPrefsKey,
  SavedViewRecord,
} from "./savedFilterViewsTypes";

export type ExtendedSavedFilterViewsProps<T> = Omit<
  SavedFilterViewsProps<T>,
  "prefsKey"
> & {
  prefsKey: SavedViewPrefsKey | (string & {});
  fallbackPrefsKey?: string;
  showInlineChips?: boolean;
};

const MAX_INLINE_CHIPS = 6;

function canonicalizeSnapshotValue(val: unknown): unknown {
  if (Array.isArray(val)) return val.map(canonicalizeSnapshotValue);
  if (val && typeof val === "object") {
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(val as Record<string, unknown>).sort()) {
      const v = (val as Record<string, unknown>)[k];
      if (v !== undefined) out[k] = canonicalizeSnapshotValue(v);
    }
    return out;
  }
  return val;
}

function snapshotsEqual<T>(a: T, b: T): boolean {
  try {
    return (
      JSON.stringify(canonicalizeSnapshotValue(a)) ===
      JSON.stringify(canonicalizeSnapshotValue(b))
    );
  } catch {
    return false;
  }
}

/**
 * Reusable saved-filter-views dropdown + 1-click permalink button matching
 * MasterTracker's `TrackerSavedViews`. Persists per-user presets under
 * `myPreferences.prefs[prefsKey]` via shallow-merge upsert so presets follow
 * the user across devices without clobbering other settings keys.
 */
function Inner<T>({
  prefsKey,
  fallbackPrefsKey,
  showInlineChips = false,
  snapshot,
  onApply,
  buildShareUrl,
  placeholder = "Save current view as…",
}: ExtendedSavedFilterViewsProps<T>) {
  const showAlert = useAlertStore((s) => s.showAlert);
  const workspaceEpoch = useWorkspaceEpoch();
  const data = useLazyLoadQuery<MyPreferencesQueryType>(
    MyPreferencesQuery,
    {},
    { fetchPolicy: "store-or-network", fetchKey: workspaceEpoch },
  );

  const stored = (data?.myPreferences?.prefs ?? {}) as Record<string, unknown>;
  const rawStored = stored[prefsKey];
  const rawFallback =
    fallbackPrefsKey && fallbackPrefsKey !== prefsKey
      ? stored[fallbackPrefsKey]
      : undefined;

  const [views, setViews] = useState<SavedViewRecord<T>[]>(() => {
    const primary = Array.isArray(rawStored)
      ? (rawStored as SavedViewRecord<T>[])
      : [];
    if (primary.length > 0) return primary;
    return Array.isArray(rawFallback)
      ? (rawFallback as SavedViewRecord<T>[])
      : [];
  });
  const [open, setOpen] = useState(false);
  const [draftName, setDraftName] = useState("");
  const [filterQuery, setFilterQuery] = useState("");
  const [copiedCurrent, setCopiedCurrent] = useState(false);
  const copiedTimerRef = useRef<number | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    return () => {
      if (copiedTimerRef.current !== null) {
        window.clearTimeout(copiedTimerRef.current);
      }
    };
  }, []);

  const filteredViews = useMemo(() => {
    const q = filterQuery.trim().toLowerCase();
    if (!q) return views;
    return views.filter((w) => w.name.toLowerCase().includes(q));
  }, [views, filterQuery]);

  const [commit] = useMutation<SetMyPreferencesMutationType>(
    SetMyPreferencesMutation,
  );

  useDismissableLayer(open, () => setOpen(false), containerRef, {
    priority: LAYER_PRIORITY.MENU,
  });

  const persist = (next: SavedViewRecord<T>[]) => {
    setViews(next);
    commit({
      variables: { input: { prefs: { [prefsKey]: next } } },
      onError: (err) => showAlert(err.message, "error"),
    });
  };

  const saveCurrent = () => {
    const name = draftName.trim();
    if (!name) {
      showAlert("Give the view a name first.", "warning");
      return;
    }
    const next = [
      ...views.filter((w) => w.name.toLowerCase() !== name.toLowerCase()),
      { name, v: snapshot },
    ];
    persist(next);
    setDraftName("");
    showAlert(`View “${name}” saved.`, "success");
  };

  const copyLinkFor = async (target: T, viewName?: string) => {
    if (!buildShareUrl) return;
    const url = buildShareUrl(target);
    try {
      await navigator.clipboard.writeText(url);
      if (!viewName) {
        setCopiedCurrent(true);
        if (copiedTimerRef.current !== null) {
          window.clearTimeout(copiedTimerRef.current);
        }
        copiedTimerRef.current = window.setTimeout(
          () => setCopiedCurrent(false),
          2000,
        );
      }
      showAlert(
        viewName
          ? `Link to “${viewName}” copied. It opens for people with a Spark login.`
          : "Link copied. It opens for people with a Spark login.",
        "success",
      );
    } catch {
      showAlert(
        "Couldn't reach the clipboard — copy the URL from your address bar.",
        "warning",
      );
    }
  };

  const currentShareUrl = useMemo(
    () => (buildShareUrl ? buildShareUrl(snapshot) : null),
    [buildShareUrl, snapshot],
  );

  const isViewActive = (target: T): boolean => {
    if (snapshotsEqual(target, snapshot)) return true;
    if (buildShareUrl && currentShareUrl !== null) {
      return buildShareUrl(target) === currentShareUrl;
    }
    return false;
  };

  return (
    <div
      ref={containerRef}
      className="relative inline-flex items-center gap-1.5 flex-wrap"
    >
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="menu"
        className={`pill-btn inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${open ? "on" : ""}`}
        title="Saved filter views"
      >
        <Bookmark size={12} strokeWidth={1.75} />
        <span>Views{views.length ? ` (${views.length})` : ""}</span>
      </button>

      {buildShareUrl ? (
        <button
          type="button"
          onClick={() => void copyLinkFor(snapshot)}
          className={`pill-btn inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${copiedCurrent ? "on" : ""}`}
          title="Copy shareable link to this filtered view"
        >
          {copiedCurrent ? (
            <>
              <Check size={12} strokeWidth={1.75} />
              <span>Copied</span>
            </>
          ) : (
            <>
              <Link2 size={12} strokeWidth={1.75} />
              <span>Copy link</span>
            </>
          )}
        </button>
      ) : null}

      {showInlineChips && views.length > 0 ? (
        <div
          className="inline-flex items-center gap-1 flex-wrap"
          aria-label="Saved view presets"
          data-testid="saved-views-inline-chips"
        >
          {views.slice(0, MAX_INLINE_CHIPS).map((w) => {
            const active = isViewActive(w.v);
            return (
              <span
                key={w.name}
                className="inline-flex items-center rounded-lg overflow-hidden text-xs transition"
                style={{
                  border: active
                    ? "1px solid var(--spark-ok-ink)"
                    : "1px solid var(--spark-border)",
                  background: active
                    ? "var(--spark-ok-bg)"
                    : "var(--spark-surface)",
                }}
              >
                <button
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    onApply(w.v);
                    showAlert(`View “${w.name}” applied.`, "success");
                  }}
                  className="px-2 py-1 font-medium max-w-[160px] truncate hover:opacity-85 cursor-pointer"
                  style={{
                    color: active ? "var(--spark-ok-ink)" : "var(--spark-text)",
                    background: "transparent",
                    border: 0,
                  }}
                  title={`Apply saved view “${w.name}”`}
                >
                  {w.name}
                </button>
                <button
                  type="button"
                  aria-label={`Remove saved view ${w.name}`}
                  title={`Remove saved view ${w.name}`}
                  onClick={() =>
                    persist(views.filter((x) => x.name !== w.name))
                  }
                  className="inline-flex items-center justify-center px-1.5 py-1 hover:opacity-85 cursor-pointer"
                  style={{
                    color: "var(--spark-text-meta)",
                    background: "transparent",
                    border: 0,
                    borderLeft:
                      "1px solid var(--spark-hairline, var(--spark-border))",
                  }}
                >
                  <X size={11} strokeWidth={1.75} aria-hidden="true" />
                </button>
              </span>
            );
          })}
        </div>
      ) : null}

      {open && (
        <div
          role="menu"
          className="absolute right-0 top-full z-40 mt-2 w-[304px] rounded-xl p-2.5"
          style={{
            background: "var(--spark-surface)",
            color: "var(--spark-text)",
            border: "1px solid var(--spark-border)",
            boxShadow: "var(--spark-elev-2)",
          }}
        >
          <div className="px-1.5 pb-1.5 flex items-center justify-between">
            <span
              className="text-xs font-semibold uppercase tracking-wider"
              style={{ color: "var(--spark-text-meta)" }}
            >
              Saved views
            </span>
            {views.length > 0 ? (
              <span
                className="text-xs tab-num"
                style={{ color: "var(--spark-text-meta)" }}
              >
                {views.length}
              </span>
            ) : null}
          </div>

          {views.length > 3 ? (
            <div className="relative mb-2">
              <Search
                size={12}
                strokeWidth={1.85}
                aria-hidden="true"
                className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2"
                style={{ color: "var(--spark-text-meta)" }}
              />
              <input
                type="search"
                value={filterQuery}
                onChange={(e) => setFilterQuery(e.target.value)}
                placeholder="Search saved views…"
                aria-label="Search saved views"
                className="w-full rounded-lg text-xs outline-none"
                style={{
                  padding: "5px 9px 5px 26px",
                  background: "var(--spark-surface-2)",
                  border: "1px solid var(--spark-border)",
                  color: "var(--spark-text)",
                }}
              />
            </div>
          ) : null}

          {views.length === 0 ? (
            <p
              className="text-xs px-1.5 py-2 leading-relaxed"
              style={{ color: "var(--spark-text-meta)" }}
            >
              No saved views yet — set your filters, then name and save them below.
            </p>
          ) : filteredViews.length === 0 ? (
            <p
              className="text-xs px-1.5 py-2 leading-relaxed"
              style={{ color: "var(--spark-text-meta)" }}
            >
              No saved views match “{filterQuery.trim()}”.
            </p>
          ) : (
            <div className="space-y-0.5 max-h-56 overflow-y-auto">
              {filteredViews.map((w) => (
                <div
                  key={w.name}
                  className="flex items-center justify-between gap-1.5 px-2 py-1.5 rounded-lg spark-row-hover"
                >
                  <button
                    type="button"
                    role="menuitem"
                    className="text-xs font-medium text-left flex-1 truncate cursor-pointer"
                    style={{
                      color: "var(--spark-text)",
                      background: "transparent",
                      border: "none",
                      padding: 0,
                    }}
                    onClick={() => {
                      onApply(w.v);
                      setOpen(false);
                      showAlert(`View “${w.name}” applied.`, "success");
                    }}
                  >
                    {w.name}
                  </button>
                  {buildShareUrl ? (
                    <button
                      type="button"
                      className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md transition hover:opacity-80 cursor-pointer"
                      style={{
                        color: "var(--spark-text-meta)",
                        background: "transparent",
                        border: "none",
                        padding: 0,
                      }}
                      title={`Copy shareable link for ${w.name}`}
                      aria-label={`Copy link for view ${w.name}`}
                      onClick={() => void copyLinkFor(w.v, w.name)}
                    >
                      <Link2 size={12} strokeWidth={1.85} />
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md transition hover:opacity-80 cursor-pointer"
                    style={{
                      color: "var(--spark-text-meta)",
                      background: "transparent",
                      border: "none",
                      padding: 0,
                    }}
                    title="Delete view"
                    aria-label={`Delete view ${w.name}`}
                    onClick={() =>
                      persist(views.filter((x) => x.name !== w.name))
                    }
                  >
                    <X size={12} strokeWidth={1.9} />
                  </button>
                </div>
              ))}
            </div>
          )}

          <div
            className="flex items-center gap-1.5 mt-2 pt-2.5"
            style={{
              borderTop:
                "1px solid var(--spark-hairline, var(--spark-border))",
            }}
          >
            <input
              value={draftName}
              onChange={(e) => setDraftName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  saveCurrent();
                }
              }}
              placeholder={placeholder}
              aria-label="New saved view name"
              className="flex-1 min-w-0 rounded-lg text-xs outline-none"
              style={{
                padding: "6px 9px",
                background: "var(--spark-surface-2)",
                border: "1px solid var(--spark-border)",
                color: "var(--spark-text)",
              }}
            />
            <button
              type="button"
              onClick={saveCurrent}
              className="text-xs px-3 py-1.5 rounded-lg font-semibold shrink-0 transition hover:opacity-90 active:scale-[0.98] cursor-pointer"
              style={{
                background: "var(--spark-lime)",
                color: "var(--spark-on-accent)",
                border: "none",
              }}
            >
              Save
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// Suspense-isolated so a slow prefs fetch can never block the parent page.
function SavedFilterViews<T>(props: ExtendedSavedFilterViewsProps<T>) {
  const workspaceEpoch = useWorkspaceEpoch();
  return (
    <Suspense
      fallback={
        <div
          aria-hidden="true"
          className="rounded-full skeleton-block shrink-0"
          style={{ width: props.buildShareUrl ? 156 : 76, height: 30 }}
        />
      }
    >
      <Inner
        key={`${workspaceEpoch}:${props.prefsKey}:${props.fallbackPrefsKey ?? ""}`}
        {...props}
      />
    </Suspense>
  );
}

export default SavedFilterViews;
