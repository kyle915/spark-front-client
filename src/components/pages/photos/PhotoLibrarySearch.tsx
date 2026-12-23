import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { commitMutation, fetchQuery } from "react-relay";
import { useLazyLoadQuery } from "react-relay/hooks";
import { Link } from "react-router";
import { Check, Maximize2, SlidersHorizontal } from "lucide-react";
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
import { LAYER_PRIORITY, useDismissableLayer } from "@/hooks/useEscapeClose";
import { useAuthStore } from "@/store/authStore";
import { tenantDisplayName } from "@/utils/tenantDisplayName";
import { photoCaption, type GalleryPhoto } from "./photoGallery";
import { PhotoTileCaption } from "./PhotoTileCaption";
import {
  EMPTY_LIBRARY_FILTERS,
  filterChips,
  optionsFromPage,
  type LibraryOptions as Options,
  fromInterpretation,
  isSearchingBeyondDates,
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

/**
 * One row: search, date range, a Filters menu and saved views. Typing filters
 * by store at once; Enter runs the smart search, which falls back to the
 * words as typed.
 */
export const LibrarySearchBar: React.FC<{
  tenantId: string;
  filters: LibraryFilters;
  options: Options;
  onFilters: (f: LibraryFilters) => void;
  storeDraft?: string;
  onStoreDraftChange?: (next: string) => void;
  leadingSlot?: ReactNode;
  rangeSlot?: ReactNode;
  savedViewsSlot?: ReactNode;
  /** Page filters shown at the top of the Filters menu. */
  extraFilters?: ReactNode;
  extraFilterCount?: number;
  onClearExtraFilters?: () => void;
  statusNote?: string | null;
}> = ({
  tenantId,
  filters,
  options,
  onFilters,
  storeDraft,
  onStoreDraftChange,
  leadingSlot,
  rangeSlot,
  savedViewsSlot,
  extraFilters,
  extraFilterCount = 0,
  onClearExtraFilters,
  statusNote,
}) => {
  const libraryActive = isSearchingBeyondDates(filters);
  const [draft, setDraft] = useState(
    libraryActive ? filters.text : (storeDraft ?? filters.text),
  );
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);
  useDismissableLayer(menuOpen, () => setMenuOpen(false), menuRef, {
    priority: LAYER_PRIORITY.POPOVER,
  });
  const filterCount =
    extraFilterCount +
    filters.shows.length +
    Number(filters.hideIssues) +
    Number(Boolean(filters.sort));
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

  const runSmartSearch = async (words: string) => {
    const cleaned = words.trim();
    if (!cleaned || busy) return;
    setBusy(true);
    setNote("");
    onStoreDraftChange?.("");
    try {
      const data = await fetchQuery<InterpretQueryType>(environment, InterpretPhotoSearchQuery, {
        tenantId,
        text: cleaned,
      }).toPromise();
      const result = data?.interpretPhotoSearch;
      if (!result || !result.ok) {
        onFilters({ ...filters, text: cleaned, semantic: false });
        setNote(result?.reason || "Searched your words as typed.");
        return;
      }
      const read = fromInterpretation(result.filters);
      // Words that name no dates are searched within the dates already picked.
      const named = read.startDate || read.endDate ? read : filters;
      onFilters({
        ...read,
        startDate: named.startDate,
        endDate: named.endDate,
        semantic: true,
      });
    } catch {
      onFilters({ ...filters, text: cleaned, semantic: false });
      setNote("Searched your words as typed.");
    } finally {
      setBusy(false);
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    await runSmartSearch(draft);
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
            aria-label="Search photos"
            aria-busy={busy}
            enterKeyHint="search"
            placeholder="Search photos, e.g. customers at the table"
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
        </form>

        {rangeSlot}

        <div ref={menuRef} className="sm:relative">
          <button
            type="button"
            aria-haspopup="dialog"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((v) => !v)}
            className={`pill-btn inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
              menuOpen || filterCount > 0 ? "on" : ""
            }`}
          >
            <SlidersHorizontal size={12} strokeWidth={1.75} aria-hidden />
            <span>Filters{filterCount > 0 ? ` (${filterCount})` : ""}</span>
          </button>
          {menuOpen ? (
            <div
              role="dialog"
              aria-label="Photo filters"
              className="absolute z-40 inset-x-2.5 sm:left-auto sm:right-0 sm:w-[340px] mt-2 p-3.5 space-y-3"
              style={{
                background: "var(--spark-surface)",
                border: "1px solid var(--spark-border)",
                borderRadius: "var(--spark-radius-card, 14px)",
                boxShadow: "var(--spark-elev-2)",
              }}
            >
              {extraFilters}
              <div
                className="flex items-center gap-1.5 flex-wrap"
                role="group"
                aria-label="What the photo shows"
              >
                {QUICK_SHOWS.map((key) => {
                  const on = filters.shows.includes(key);
                  return (
                    <button
                      key={key}
                      type="button"
                      aria-pressed={on}
                      onClick={() =>
                        onFilters({ ...filters, shows: toggleKey(filters.shows, key) })
                      }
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
              </div>
              <div className="flex items-center justify-between gap-2">
                <label className="inline-flex items-center gap-1.5 text-xs">
                  <span style={{ color: "var(--spark-text-meta)" }}>Sort</span>
                  <select
                    aria-label="Sort photos"
                    style={{ ...fieldStyle, fontSize: 12 }}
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
                {onClearExtraFilters ? (
                  <button
                    type="button"
                    onClick={onClearExtraFilters}
                    className="text-xs underline px-1 cursor-pointer"
                    style={{
                      color: "var(--spark-text-secondary)",
                      background: "none",
                      border: 0,
                    }}
                  >
                    Clear filters
                  </button>
                ) : null}
              </div>
            </div>
          ) : null}
        </div>

        {savedViewsSlot}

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
      {busy || note || statusNote ? (
        <p role="status" className="text-xs m-0" style={{ color: "var(--spark-text-meta)" }}>
          {busy ? "Searching…" : note || statusNote}
        </p>
      ) : null}
    </div>
  );
};

/** Search results. Same tiles and selection as the gallery; what Spark saw
 *  in each photo is in the tile's hover title. */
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
  const brandName = useAuthStore((a) =>
    tenantDisplayName(a.tenantMeta?.requestUrlName, a.tenantSlug),
  );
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
            <span
              className="text-xs px-2 py-0.5 rounded-full"
              style={{
                background: "var(--spark-surface-2)",
                color: "var(--spark-text-secondary)",
                border: "1px solid var(--spark-border)",
              }}
            >
              Sorted by relevance
            </span>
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
          const caption = photoCaption(g, brandName);
          const fullTitle = [
            p.caption,
            tags || p.category,
            quality,
            ...p.products,
            caption,
          ]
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
                    imgClassName="absolute inset-0 transition-transform duration-200 group-hover:scale-[1.02]"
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
                    aria-label={`Select photo: ${p.caption || tags || "field photo"}, ${caption}`}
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
              <PhotoTileCaption photo={g} brandName={brandName} title={fullTitle} />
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
