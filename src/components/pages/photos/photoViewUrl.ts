import { computeSnapshotHorizon } from "@/components/pages/client-dashboard/clientSnapshotHelpers";
import type { SharedReportingPeriod } from "@/store/reportingPeriodStore";
import type { DateRangeKey, GalleryView } from "./photoGallery";
import {
  EMPTY_LIBRARY_FILTERS,
  isSearching,
  type LibraryFilters,
} from "./photoLibrary";

export type PhotoViewSnapshot = {
  range: DateRangeKey;
  state: string;
  category: string;
  store: string;
  view: GalleryView;
  viewChosen?: boolean;
  includePending?: boolean;
  library?: Partial<LibraryFilters>;
};

const VALID_RANGES = new Set<DateRangeKey>(["30", "90", "365", "all"]);

const MANAGED_PHOTO_PARAMS = [
  "range",
  "state",
  "category",
  "store",
  "view",
  "pending",
  "q",
  "shows",
  "crowds",
  "settings",
  "products",
  "libStore",
  "libStates",
  "from",
  "to",
  "minQuality",
  "people",
  "hideIssues",
  "sort",
] as const;

const parseCsv = (raw: string | null): string[] =>
  (raw ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

const parseIsoDay = (raw: string | null): string | null => {
  const s = (raw ?? "").trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null;
};

export function hydratePhotoLibraryFilters(
  partial?: Partial<LibraryFilters> | null,
): LibraryFilters {
  if (!partial) return EMPTY_LIBRARY_FILTERS;
  return {
    text: typeof partial.text === "string" ? partial.text.trim() : "",
    shows: Array.isArray(partial.shows)
      ? partial.shows.map((s) => String(s).trim()).filter(Boolean)
      : [],
    crowdSizes: Array.isArray(partial.crowdSizes)
      ? partial.crowdSizes.map((s) => String(s).trim()).filter(Boolean)
      : [],
    settings: Array.isArray(partial.settings)
      ? partial.settings.map((s) => String(s).trim()).filter(Boolean)
      : [],
    productIds: Array.isArray(partial.productIds)
      ? partial.productIds.map((s) => String(s).trim()).filter(Boolean)
      : [],
    store: typeof partial.store === "string" ? partial.store.trim() : "",
    states: Array.isArray(partial.states)
      ? partial.states.map((s) => String(s).trim().toUpperCase()).filter(Boolean)
      : [],
    startDate: parseIsoDay(partial.startDate ?? null),
    endDate: parseIsoDay(partial.endDate ?? null),
    minQuality:
      typeof partial.minQuality === "number" && Number.isFinite(partial.minQuality)
        ? Math.max(0, Math.min(100, Math.round(partial.minQuality)))
        : null,
    peoplePresent:
      typeof partial.peoplePresent === "boolean" ? partial.peoplePresent : null,
    hideIssues: Boolean(partial.hideIssues),
    sort: typeof partial.sort === "string" ? partial.sort.trim() : "",
  };
}

export function normalizePhotoViewSnapshot(
  raw: Partial<PhotoViewSnapshot> | null | undefined,
): PhotoViewSnapshot {
  const rangeCandidate = String(raw?.range ?? "90") as DateRangeKey;
  const range: DateRangeKey = VALID_RANGES.has(rangeCandidate)
    ? rangeCandidate
    : "90";
  const view: GalleryView = raw?.view === "all" ? "all" : "best";
  const hydratedLibrary = hydratePhotoLibraryFilters(raw?.library);
  return {
    range,
    state: typeof raw?.state === "string" ? raw.state.trim() : "",
    category: typeof raw?.category === "string" ? raw.category.trim() : "",
    store: typeof raw?.store === "string" ? raw.store.trim() : "",
    view,
    viewChosen: raw?.viewChosen,
    includePending: Boolean(raw?.includePending),
    library: isSearching(hydratedLibrary) ? hydratedLibrary : undefined,
  };
}

export function parsePhotoViewSearchParams(
  params: URLSearchParams,
): PhotoViewSnapshot {
  const rawRange = (params.get("range") ?? "").trim() as DateRangeKey;
  const range: DateRangeKey = VALID_RANGES.has(rawRange) ? rawRange : "90";
  const rawView = (params.get("view") ?? "").trim().toLowerCase();
  const view: GalleryView = rawView === "all" ? "all" : "best";
  const viewChosen = rawView === "all" || rawView === "best";

  const minQualityRaw = params.get("minQuality");
  const minQualityNum =
    minQualityRaw != null && minQualityRaw.trim() !== ""
      ? Number(minQualityRaw)
      : NaN;
  const peopleRaw = params.get("people");
  const peoplePresent =
    peopleRaw === "1" ? true : peopleRaw === "0" ? false : null;

  const library: LibraryFilters = {
    text: (params.get("q") ?? "").trim(),
    shows: parseCsv(params.get("shows")),
    crowdSizes: parseCsv(params.get("crowds")),
    settings: parseCsv(params.get("settings")),
    productIds: parseCsv(params.get("products")),
    store: (params.get("libStore") ?? "").trim(),
    states: parseCsv(params.get("libStates")).map((s) => s.toUpperCase()),
    startDate: parseIsoDay(params.get("from")),
    endDate: parseIsoDay(params.get("to")),
    minQuality: Number.isFinite(minQualityNum)
      ? Math.max(0, Math.min(100, Math.round(minQualityNum)))
      : null,
    peoplePresent,
    hideIssues: params.get("hideIssues") === "1",
    sort: (params.get("sort") ?? "").trim(),
  };

  return {
    range,
    state: (params.get("state") ?? "").trim(),
    category: (params.get("category") ?? "").trim(),
    store: (params.get("store") ?? "").trim(),
    view,
    viewChosen,
    includePending: params.get("pending") === "1",
    library: isSearching(library) ? library : undefined,
  };
}

/**
 * A plain address opens on what was picked on the dashboard: the exact dates,
 * or the period when that says it all. An address that names any filter keeps
 * what it names.
 */
export function withCarriedDates(
  snap: PhotoViewSnapshot,
  params: URLSearchParams,
  dates: { startDate: string; endDate: string } | null,
  period: SharedReportingPeriod | null = null,
): PhotoViewSnapshot {
  if (MANAGED_PHOTO_PARAMS.some((key) => params.has(key))) return snap;
  if (!dates && period === "30d") return { ...snap, range: "30" };
  const exact = dates ?? (period === "ytd" ? computeSnapshotHorizon("ytd") : null);
  if (!exact) return snap;
  const { startDate, endDate } = exact;
  return { ...snap, library: { ...EMPTY_LIBRARY_FILTERS, startDate, endDate } };
}

export function writePhotoViewSearchParams(
  base: URLSearchParams,
  rawSnap: PhotoViewSnapshot,
): URLSearchParams {
  const snap = normalizePhotoViewSnapshot(rawSnap);
  const next = new URLSearchParams(base);
  for (const key of MANAGED_PHOTO_PARAMS) {
    next.delete(key);
  }

  if (snap.range !== "90") next.set("range", snap.range);
  if (snap.state) next.set("state", snap.state);
  if (snap.category) next.set("category", snap.category);
  if (snap.store) next.set("store", snap.store);
  if (snap.view === "all" || snap.viewChosen) {
    next.set("view", snap.view);
  }
  if (snap.includePending) next.set("pending", "1");

  const lib = snap.library ? hydratePhotoLibraryFilters(snap.library) : null;
  if (lib && isSearching(lib)) {
    if (lib.text) next.set("q", lib.text);
    if (lib.shows.length) next.set("shows", lib.shows.join(","));
    if (lib.crowdSizes.length) next.set("crowds", lib.crowdSizes.join(","));
    if (lib.settings.length) next.set("settings", lib.settings.join(","));
    if (lib.productIds.length) next.set("products", lib.productIds.join(","));
    if (lib.store) next.set("libStore", lib.store);
    if (lib.states.length) next.set("libStates", lib.states.join(","));
    if (lib.startDate) next.set("from", lib.startDate);
    if (lib.endDate) next.set("to", lib.endDate);
    if (lib.minQuality !== null) next.set("minQuality", String(lib.minQuality));
    if (lib.peoplePresent !== null) {
      next.set("people", lib.peoplePresent ? "1" : "0");
    }
    if (lib.hideIssues) next.set("hideIssues", "1");
    if (lib.sort) next.set("sort", lib.sort);
  }

  return next;
}

export function buildPhotoViewShareUrl(
  originAndPath: string,
  base: URLSearchParams,
  snap: PhotoViewSnapshot,
): string {
  const params = writePhotoViewSearchParams(base, snap);
  const qs = params.toString();
  return qs ? `${originAndPath}?${qs}` : originAndPath;
}

export function hasActivePhotoGalleryFilters(filters: {
  range: DateRangeKey;
  state: string;
  category: string;
  store: string;
}): boolean {
  return (
    filters.range !== "90" ||
    Boolean(filters.state || filters.category || filters.store)
  );
}
