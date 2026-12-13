import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { commitMutation, fetchQuery } from "react-relay";
import { useLazyLoadQuery } from "react-relay/hooks";
import { Link } from "react-router";
import { Check, Maximize2 } from "lucide-react";
import environment from "@/api/relay/environment";
import { InterpretPhotoSearchQuery, PhotoLibraryQuery } from "@/api/queries/PhotoLibraryQuery";
import type { PhotoLibraryQuery as LibraryQueryType } from "@api/queries/__generated__/PhotoLibraryQuery.graphql";
import type { PhotoLibraryQueryInterpretQuery as InterpretQueryType } from "@api/queries/__generated__/PhotoLibraryQueryInterpretQuery.graphql";
import { ClientRecapDraftQuery, ClientRecapDraftsQuery } from "@/api/queries/ClientRecapDraftQuery";
import type { ClientRecapDraftQuery as DraftQueryType } from "@api/queries/__generated__/ClientRecapDraftQuery.graphql";
import type { ClientRecapDraftQueryListQuery as DraftsQueryType } from "@api/queries/__generated__/ClientRecapDraftQueryListQuery.graphql";
import { UpdateClientRecapDraftMutation } from "@/api/mutations/ClientRecapDraftMutations";
import type { ClientRecapDraftMutationsUpdateMutation as UpdateType } from "@api/mutations/__generated__/ClientRecapDraftMutationsUpdateMutation.graphql";
import RecapPhotoImg from "@/recap/RecapPhotoImg";
import { SparkIllustration } from "@/shared/SparkIllustration";
import { photoCaption, storeLabel, type GalleryPhoto } from "./photoGallery";
import {
  EMPTY_LIBRARY_FILTERS,
  filterChips,
  optionsFromPage,
  type LibraryOptions as Options,
  fromInterpretation,
  isSearching,
  mergeDeckPhotoIds,
  qualityWord,
  QUICK_SHOWS,
  SORT_LABELS,
  toFilterInput,
  toGalleryPhoto,
  toggleKey,
  type LibraryFilters,
} from "./photoLibrary";

const PAGE_SIZE = 60;

const fieldStyle: React.CSSProperties = {
  border: "1px solid var(--spark-border)",
  background: "var(--spark-surface)",
  color: "var(--spark-text)",
  borderRadius: 8,
  padding: "5px 10px",
  fontSize: 13,
  minHeight: 34,
};

/** Compact editorial baseline label: "Whole Foods #104, TX". */
function formatPhotoStoreState(
  p: Pick<GalleryPhoto, "store" | "state">,
): string {
  const store = storeLabel(p.store);
  const state = p.state.trim();
  if (store && state) {
    const escaped = state.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`(?:,|\\s)${escaped}$`, "i").test(store)
      ? store
      : `${store}, ${state}`;
  }
  return store || state;
}

/** Tabular calendar date label for photo captions: "Oct 4, 2026". */
function formatPhotoShortDate(iso: string): string {
  if (!iso) return "";
  const [y, m, d] = iso.split("-").map(Number);
  if (!y || !m || !d) return iso;
  return new Date(y, m - 1, d).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

/**
 * Unified compact photo search & filter bar: typing instantly filters local
 * store/address in gallery mode, while pressing Enter / clicking Search /
 * toggling Semantic AI runs server-interpreted AI library search.
 */
export const LibrarySearchBar: React.FC<{
  tenantId: string;
  filters: LibraryFilters;
  options: Options;
  onFilters: (f: LibraryFilters) => void;
  storeDraft?: string;
  onStoreDraftChange?: (next: string) => void;
  leadingSlot?: ReactNode;
  inlineFiltersSlot?: ReactNode;
  extraRowSlot?: ReactNode;
  statusNote?: string | null;
}> = ({
  tenantId,
  filters,
  options,
  onFilters,
  storeDraft,
  onStoreDraftChange,
  leadingSlot,
  inlineFiltersSlot,
  extraRowSlot,
  statusNote,
}) => {
  const libraryActive = isSearching(filters);
  const [draft, setDraft] = useState(
    libraryActive ? filters.text : (storeDraft ?? filters.text),
  );
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const chips = useMemo(() => filterChips(filters, options), [filters, options]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (
        t &&
        (t.tagName === "INPUT" ||
          t.tagName === "TEXTAREA" ||
          t.tagName === "SELECT" ||
          t.isContentEditable)
      ) {
        return;
      }
      if (searchInputRef.current) {
        e.preventDefault();
        searchInputRef.current.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    if (libraryActive) {
      setDraft(filters.text);
    } else if (storeDraft !== undefined) {
      setDraft(storeDraft);
    }
  }, [libraryActive, filters.text, storeDraft]);

  const runAiSearch = async (words: string, semanticFlag?: boolean) => {
    const cleaned = words.trim();
    if (!cleaned || busy) return;
    const useSemantic = semanticFlag ?? Boolean(filters.semantic);
    setBusy(true);
    setNote("");
    onStoreDraftChange?.("");
    try {
      const data = await fetchQuery<InterpretQueryType>(environment, InterpretPhotoSearchQuery, {
        tenantId,
        text: cleaned,
      }).toPromise();
      const result = data?.interpretPhotoSearch;
      if (!result) {
        onFilters({ ...filters, text: cleaned, semantic: useSemantic });
        setNote("Searched your words as typed.");
        return;
      }
      onFilters({ ...fromInterpretation(result.filters), semantic: useSemantic });
      if (!result.ok && result.reason) setNote(result.reason);
    } catch {
      onFilters({ ...filters, text: cleaned, semantic: useSemantic });
      setNote("Searched your words as typed.");
    } finally {
      setBusy(false);
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    await runAiSearch(draft);
  };

  const clear = () => {
    setDraft("");
    setNote("");
    onStoreDraftChange?.("");
    onFilters(EMPTY_LIBRARY_FILTERS);
  };

  return (
    <div className="spark-card p-2.5 space-y-2">
      <div className="flex items-center gap-2 flex-wrap">
        {leadingSlot}
        <form
          className="flex items-center gap-1.5 flex-1 min-w-[230px]"
          onSubmit={(e) => void submit(e)}
          role="search"
        >
          <input
            ref={searchInputRef}
            type="search"
            aria-label="Search photos, store, or address"
            placeholder="Filter store, address, or press Enter for AI search (/)"
            style={{ ...fieldStyle, flex: "1 1 200px", minWidth: 150 }}
            value={draft}
            onChange={(e) => {
              const val = e.target.value;
              setDraft(val);
              if (!libraryActive && onStoreDraftChange) {
                onStoreDraftChange(val);
              }
            }}
          />
          <button
            type="button"
            aria-pressed={Boolean(filters.semantic)}
            onClick={() => {
              const nextSemantic = !filters.semantic;
              if (nextSemantic && !libraryActive && draft.trim()) {
                void runAiSearch(draft, true);
              } else {
                onFilters({ ...filters, semantic: nextSemantic });
              }
            }}
            title="Rank matching photos semantically by concept, mood, and scene"
            className="px-2.5 py-1.5 rounded-[8px] font-semibold text-xs cursor-pointer transition whitespace-nowrap shrink-0"
            style={{
              minHeight: 34,
              background: filters.semantic ? "var(--spark-lime)" : "var(--spark-surface-2)",
              color: filters.semantic ? "var(--spark-on-accent)" : "var(--spark-text-secondary)",
              border: `1px solid ${filters.semantic ? "var(--spark-lime)" : "var(--spark-border)"}`,
            }}
          >
            Semantic AI
          </button>
          <button
            type="submit"
            disabled={busy || !draft.trim()}
            className="px-2.5 py-1.5 rounded-[8px] font-semibold text-xs cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
            style={{
              minHeight: 34,
              background: "var(--spark-lime)",
              color: "var(--spark-on-accent)",
            }}
          >
            {busy ? "Searching…" : "Search"}
          </button>
        </form>

        {inlineFiltersSlot}

        {libraryActive ? (
          <button
            type="button"
            onClick={clear}
            className="underline text-xs px-1 cursor-pointer shrink-0"
            style={{
              color: "var(--spark-text-secondary)",
              background: "none",
              border: 0,
            }}
          >
            Clear search
          </button>
        ) : null}
      </div>

      <div
        className="flex items-center gap-1.5 flex-wrap pt-2 border-t"
        style={{ borderColor: "var(--spark-hairline, var(--spark-border))" }}
        role="group"
        aria-label="Photo types"
      >
        {QUICK_SHOWS.map((key) => {
          const on = filters.shows.includes(key);
          return (
            <button
              key={key}
              type="button"
              aria-pressed={on}
              onClick={() => onFilters({ ...filters, shows: toggleKey(filters.shows, key) })}
              className={`pill-btn !py-1 !px-2.5 !text-xs whitespace-nowrap ${on ? "on" : ""}`}
            >
              {options.shows.get(key) ?? key}
            </button>
          );
        })}
        <button
          type="button"
          aria-pressed={filters.hideIssues}
          onClick={() => onFilters({ ...filters, hideIssues: !filters.hideIssues })}
          className={`pill-btn !py-1 !px-2.5 !text-xs whitespace-nowrap ${filters.hideIssues ? "on" : ""}`}
        >
          Hide blurry or dark
        </button>
        {extraRowSlot}
        <label className="inline-flex items-center gap-1.5 text-xs ml-auto">
          <span style={{ color: "var(--spark-text-meta)" }}>Sort</span>
          <select
            aria-label="Sort photos"
            style={{ ...fieldStyle, minHeight: 28, padding: "2px 8px", fontSize: 12 }}
            value={filters.sort}
            onChange={(e) => onFilters({ ...filters, sort: e.target.value })}
          >
            <option value="">{filters.text ? "Best match" : "Best quality"}</option>
            {Object.entries(SORT_LABELS).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </label>
      </div>

      {chips.length > 0 ? (
        <ul
          className="flex items-center gap-1.5 flex-wrap list-none p-0 m-0"
          aria-label="Search filters in use"
        >
          {chips.map((chip) => (
            <li key={chip.id}>
              <button
                type="button"
                onClick={() => onFilters(chip.without)}
                className="inline-flex items-center gap-1.5 text-xs px-2.5 py-0.5 rounded-full cursor-pointer"
                style={{
                  border: "1px solid var(--spark-border)",
                  background: "var(--spark-surface-2)",
                  color: "var(--spark-text)",
                }}
                aria-label={`Remove filter: ${chip.label}`}
              >
                {chip.label}
                <span aria-hidden="true" style={{ color: "var(--spark-text-meta)" }}>
                  ×
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {note || statusNote ? (
        <p className="text-xs m-0" style={{ color: "var(--spark-text-meta)" }}>
          {note || statusNote}
        </p>
      ) : null}
    </div>
  );
};

/** Search results. Same tiles and selection as the gallery, plus what
 *  Spark saw in each photo. */
export const LibraryGrid: React.FC<{
  tenantId: string;
  filters: LibraryFilters;
  dates: { startDate: string | null; endDate: string | null };
  territoryStates?: readonly string[];
  territoryChains?: readonly string[];
  onResetToNational?: () => void;
  approvedOnly: boolean;
  picksOnly: boolean;
  showApproval: boolean;
  page: number;
  onPage: (p: number) => void;
  onOptions: (o: Options) => void;
  selected: Map<string, GalleryPhoto>;
  onToggle: (p: GalleryPhoto) => void;
  onSelectMany: (photos: readonly GalleryPhoto[], on: boolean) => void;
  onPreview?: (photos: readonly GalleryPhoto[], index: number) => void;
}> = ({
  tenantId,
  filters,
  dates,
  territoryStates,
  territoryChains,
  onResetToNational,
  approvedOnly,
  picksOnly,
  showApproval,
  page,
  onPage,
  onOptions,
  selected,
  onToggle,
  onSelectMany,
  onPreview,
}) => {
  const data = useLazyLoadQuery<LibraryQueryType>(
    PhotoLibraryQuery,
    {
      tenantId,
      filters: toFilterInput(filters, {
        approvedOnly,
        picksOnly,
        ...dates,
        territoryStates,
        territoryChains,
      }),
      first: PAGE_SIZE,
      offset: page * PAGE_SIZE,
    },
    { fetchPolicy: "store-and-network" },
  );
  const lib = data.photoLibrary;
  const optionsKey = [
    lib.products.length,
    lib.showOptions.length,
    lib.crowdOptions.length,
    lib.settingOptions.length,
  ].join("|");
  useEffect(() => {
    onOptions(optionsFromPage(lib));
    // Options only change when the brand's catalog does.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [optionsKey]);

  const photos = useMemo(() => lib.photos.map(toGalleryPhoto), [lib.photos]);
  const pages = Math.ceil(lib.total / PAGE_SIZE);
  const notTagged = lib.inScope - lib.tagged;

  if (lib.total === 0) {
    return (
      <div className="spark-empty">
        <SparkIllustration kind="photos" size="md" className="mx-auto mb-3" />
        <h2 className="spark-title text-2xl font-semibold">No photos match.</h2>
        <p className="spark-support mt-2 mx-auto">
          Try fewer words, remove a filter or widen the date range.
          {notTagged > 0
            ? ` ${notTagged.toLocaleString("en-US")} photo${notTagged === 1 ? " is" : "s are"} still being tagged and only show in a search once tagged.`
            : ""}
        </p>
        {onResetToNational && (territoryStates?.length || territoryChains?.length) ? (
          <div className="mt-4">
            <button
              type="button"
              onClick={onResetToNational}
              className="spark-btn-ghost"
            >
              Switch to All National
            </button>
          </div>
        ) : null}
      </div>
    );
  }
  const allOnPage = photos.length > 0 && photos.every((p) => selected.has(p.id));

  return (
    <>
      <div className="flex items-center justify-between gap-3 flex-wrap mb-3 text-sm">
        <span className="inline-flex items-center gap-2 flex-wrap" style={{ color: "var(--spark-text-meta)" }}>
          <span>
            {lib.total.toLocaleString("en-US")} photo{lib.total === 1 ? "" : "s"}
            {pages > 1 ? ` · page ${page + 1} of ${pages}` : ""}
            {notTagged > 0 ? ` · ${notTagged.toLocaleString("en-US")} not tagged yet` : ""}
          </span>
          {lib.semanticUsed ? (
            <span className="chip chip-sm chip-lime">Semantic AI ranked</span>
          ) : null}
        </span>
        <button
          type="button"
          className="underline"
          style={{ color: "var(--spark-text-secondary)" }}
          onClick={() => onSelectMany(photos, !allOnPage)}
        >
          {allOnPage ? "Clear this page" : "Select this page"}
        </button>
      </div>
      <ul className="grid gap-3 grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5 list-none p-0 m-0">
        {lib.photos.map((p, i) => {
          const g = photos[i];
          const on = selected.has(p.id);
          const tags = [p.showLabels.slice(0, 2).join(", "), p.peoplePresent ? p.crowdLabel : ""]
            .filter(Boolean)
            .join(" · ");
          const quality = qualityWord(p.qualityScore);
          const storeState = formatPhotoStoreState(g);
          const dateLabel = formatPhotoShortDate(g.eventDate);
          const metaPill = [tags || p.category || "Field photo", quality]
            .filter(Boolean)
            .join(" · ");
          const fullTitle = [p.caption, tags, quality, ...p.products, photoCaption(g)]
            .filter(Boolean)
            .join(" · ");
          return (
            <li key={p.id} className="group">
              <div
                className="relative overflow-hidden"
                style={{
                  borderRadius: 12,
                  border: on
                    ? "2px solid var(--spark-text)"
                    : "1px solid var(--spark-hairline, var(--spark-border))",
                  background: "var(--spark-surface-2)",
                }}
              >
                <button
                  type="button"
                  onClick={() => onPreview?.(photos, i)}
                  aria-label={`Inspect photo: ${p.caption || tags || "field photo"}`}
                  className="block w-full text-left cursor-zoom-in"
                >
                  <RecapPhotoImg
                    displayUrl={p.url}
                    rawUrl={p.url}
                    width={400}
                    preferDirectThumb
                    eager={i < 12}
                    alt={p.caption || tags || "Field photo"}
                    className="w-full aspect-[4/3]"
                    imgClassName="transition-transform duration-200 group-hover:scale-[1.02]"
                  />
                  <span
                    aria-hidden
                    className="absolute bottom-2 right-2 w-7 h-7 rounded-lg flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                    style={{
                      background: "rgba(20, 22, 15, 0.72)",
                      color: "#ffffff",
                    }}
                  >
                    <Maximize2 size={13} strokeWidth={2} />
                  </span>
                </button>
                <label
                  onClick={(e) => e.stopPropagation()}
                  className={`absolute top-2 left-2 z-10 inline-flex items-center justify-center w-7 h-7 rounded-lg cursor-pointer transition-opacity ${
                    on || selected.size > 0
                      ? "opacity-100"
                      : "opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus-within:opacity-100"
                  }`}
                  style={{
                    background: on ? "var(--spark-lime)" : "rgba(255, 255, 255, 0.92)",
                    border: on
                      ? "1px solid var(--spark-lime)"
                      : "1px solid rgba(20, 22, 15, 0.18)",
                  }}
                >
                  <input
                    type="checkbox"
                    checked={on}
                    onChange={() => onToggle(g)}
                    aria-label={`Select photo: ${p.caption || tags || "field photo"}, ${photoCaption(g)}`}
                    className="sr-only"
                  />
                  {on ? (
                    <Check size={14} strokeWidth={2.5} style={{ color: "var(--spark-on-accent)" }} />
                  ) : (
                    <span
                      aria-hidden
                      className="w-3.5 h-3.5 rounded-[4px]"
                      style={{ border: "1.5px solid rgba(20, 22, 15, 0.45)" }}
                    />
                  )}
                </label>
                {showApproval && !p.approved ? (
                  <span
                    className="absolute top-2 right-2 text-xs font-semibold px-2 py-0.5 rounded-full"
                    style={{
                      background: "var(--spark-surface)",
                      color: "var(--spark-text-secondary)",
                    }}
                  >
                    Not approved
                  </span>
                ) : null}
              </div>
              <div className="mt-1.5 flex items-baseline justify-between gap-2 min-w-0">
                <p
                  className="text-xs font-medium truncate m-0"
                  style={{ color: "var(--spark-text)" }}
                  title={fullTitle}
                >
                  {storeState || p.caption || tags || p.category || "Field photo"}
                </p>
                {dateLabel ? (
                  <span
                    className="shrink-0 text-[11px] tab-num whitespace-nowrap"
                    style={{ color: "var(--spark-text-meta)" }}
                  >
                    {dateLabel}
                  </span>
                ) : null}
              </div>
              <div className="mt-0.5 flex items-center justify-between gap-2 min-w-0 text-[11px] opacity-75 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 transition-opacity">
                <span
                  className="truncate px-1.5 py-0.5 rounded"
                  style={{
                    background: "var(--spark-surface-2)",
                    color: "var(--spark-text-meta)",
                  }}
                  title={fullTitle}
                >
                  {metaPill}
                </span>
                <Link
                  to={`/recap/view-custom/${p.recapUuid}`}
                  style={{ color: "var(--spark-text-secondary)" }}
                  className="shrink-0 hover:underline whitespace-nowrap"
                >
                  Open recap
                </Link>
              </div>
            </li>
          );
        })}
      </ul>
      {pages > 1 ? (
        <div className="flex items-center justify-center gap-3 mt-6 text-sm">
          <button
            type="button"
            disabled={page === 0}
            onClick={() => onPage(page - 1)}
            className="px-3 py-1.5 rounded-xl disabled:opacity-40"
            style={{ border: "1px solid var(--spark-border)" }}
          >
            ← Previous
          </button>
          <button
            type="button"
            disabled={page + 1 >= pages}
            onClick={() => onPage(page + 1)}
            className="px-3 py-1.5 rounded-xl disabled:opacity-40"
            style={{ border: "1px solid var(--spark-border)" }}
          >
            Next →
          </button>
        </div>
      ) : null}
    </>
  );
};

type DraftSummary = DraftsQueryType["response"]["clientRecapDrafts"][number];

/**
 * Staff only: put the selected photos on a recap deck draft for this brand.
 * Photos the deck cannot use (not approved, a no-product visit) are left off
 * by the server; the message says how many went on.
 */
export const AddToDeck: React.FC<{
  tenantId: string;
  photoIds: readonly string[];
  onDone: (message: string, ok: boolean) => void;
}> = ({ tenantId, photoIds, onDone }) => {
  const [drafts, setDrafts] = useState<readonly DraftSummary[] | null>(null);
  const [choice, setChoice] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    fetchQuery<DraftsQueryType>(environment, ClientRecapDraftsQuery, {
      tenantId,
    })
      .toPromise()
      .then((data) => {
        if (!live) return;
        const list = data?.clientRecapDrafts ?? [];
        setDrafts(list);
        setChoice((c) => c || list[0]?.uuid || "");
      })
      .catch(() => live && setDrafts([]));
    return () => {
      live = false;
    };
  }, [tenantId]);

  if (drafts === null || drafts.length === 0) {
    return drafts === null ? null : (
      <Link
        to="/reports/client-recap"
        className="underline"
        style={{ color: "var(--spark-text-secondary)" }}
      >
        Start a recap deck
      </Link>
    );
  }

  const add = async () => {
    if (!choice || busy) return;
    setBusy(true);
    try {
      const data = await fetchQuery<DraftQueryType>(environment, ClientRecapDraftQuery, {
        uuid: choice,
      }).toPromise();
      const draft = data?.clientRecapDraft?.draft;
      if (!draft) {
        onDone(data?.clientRecapDraft?.reason || "That deck could not be opened.", false);
        return;
      }
      if (!draft.canEdit) {
        onDone(
          "That deck can't be changed now. It is shared with the brand or still being built.",
          false,
        );
        return;
      }
      const before = draft.photos.map((p) => p.id);
      const merged = mergeDeckPhotoIds(before, photoIds);
      if (merged.added === 0) {
        onDone(
          merged.dropped > 0
            ? "That deck already has the most photos it can hold (13)."
            : "Those photos are already on that deck.",
          false,
        );
        return;
      }
      await new Promise<void>((resolve) => {
        commitMutation<UpdateType>(environment, {
          mutation: UpdateClientRecapDraftMutation,
          variables: { uuid: choice, photoIds: merged.ids },
          onCompleted: (res) => {
            const result = res.updateClientRecapDraft;
            if (!result.ok || !result.draft) {
              onDone(result.reason || "The deck could not be saved.", false);
            } else {
              const added = result.draft.photos.length - before.length;
              const skipped = photoIds.length - Math.max(0, added);
              onDone(
                added > 0
                  ? `Added ${added} photo${added === 1 ? "" : "s"} to the deck.${skipped > 0 ? ` ${skipped} could not be used (already on it, not approved, or the deck is full).` : ""}`
                  : "None of those photos can go on a deck. Only photos from approved recaps can.",
                added > 0,
              );
            }
            resolve();
          },
          onError: () => {
            onDone("The deck could not be saved.", false);
            resolve();
          },
        });
      });
    } catch {
      onDone("The deck could not be saved.", false);
    } finally {
      setBusy(false);
    }
  };

  return (
    <span className="inline-flex items-center gap-1.5">
      <select
        aria-label="Recap deck"
        style={{
          ...fieldStyle,
          minHeight: 32,
          padding: "4px 8px",
          maxWidth: 220,
        }}
        value={choice}
        onChange={(e) => setChoice(e.target.value)}
      >
        {drafts.map((d) => (
          <option key={d.uuid} value={d.uuid}>
            {d.title || "Untitled deck"} · {d.period}
          </option>
        ))}
      </select>
      <button
        type="button"
        onClick={() => void add()}
        disabled={busy}
        className="px-3 py-1.5 rounded-xl disabled:opacity-50"
        style={{ border: "1px solid var(--spark-border)" }}
      >
        {busy ? "Adding…" : "Add to deck"}
      </button>
    </span>
  );
};
