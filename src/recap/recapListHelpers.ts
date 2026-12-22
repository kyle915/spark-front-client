import type { CSSProperties } from "react";
import type { RecapsListQuery as RecapsListQueryType } from "@api/queries/__generated__/RecapsListQuery.graphql";
import type { CustomRecapsListQuery as CustomRecapsListQueryType } from "@api/queries/__generated__/CustomRecapsListQuery.graphql";
import { recapConversionPercent } from "@/shared/sparkStat";
import {
  withRecapListReturn,
  type RecapListReturnFilters,
} from "./recapListFilters";
import type { RecapActivationFilter, RecapTypeKey } from "@/lib/activationBucket";
import type { RecapSortKey } from "./recapTriage";

// ── US state resolution for the state filter ─────────────────────────
// The dropdown is built from each recap's stateCode. Custom-recap tenants
// that run guerrilla street sampling (Feel Free) file events with a full
// ADDRESS but no State FK, so the server-resolved `eventState` (which walks
// FKs only) is null and legacy `event.state.code` is empty — that's why
// FL/TX never appeared. This mirrors the backend's
// events.routing.extract_state_code: accept a state NAME, or pull the
// trailing 2-letter code out of an address string.
const US_STATES: Record<string, string> = {
  alabama: "AL", alaska: "AK", arizona: "AZ", arkansas: "AR", california: "CA",
  colorado: "CO", connecticut: "CT", delaware: "DE",
  "district of columbia": "DC", florida: "FL", georgia: "GA", hawaii: "HI",
  idaho: "ID", illinois: "IL", indiana: "IN", iowa: "IA", kansas: "KS",
  kentucky: "KY", louisiana: "LA", maine: "ME", maryland: "MD",
  massachusetts: "MA", michigan: "MI", minnesota: "MN", mississippi: "MS",
  missouri: "MO", montana: "MT", nebraska: "NE", nevada: "NV",
  "new hampshire": "NH", "new jersey": "NJ", "new mexico": "NM",
  "new york": "NY", "north carolina": "NC", "north dakota": "ND", ohio: "OH",
  oklahoma: "OK", oregon: "OR", pennsylvania: "PA", "rhode island": "RI",
  "south carolina": "SC", "south dakota": "SD", tennessee: "TN", texas: "TX",
  utah: "UT", vermont: "VT", virginia: "VA", washington: "WA",
  "west virginia": "WV", wisconsin: "WI", wyoming: "WY",
};
const US_CODES = new Set(Object.values(US_STATES));
// Longest first so "West Virginia" wins over "Virginia".
const US_STATE_NAMES = Object.keys(US_STATES).sort((a, b) => b.length - a.length);

export function toStateCode(input: string | null | undefined): string | null {
  if (!input) return null;
  const raw = input.trim();
  if (!raw) return null;
  // 1. Already a bare 2-letter code (legacy event.state.code, or "TX").
  if (raw.length === 2 && US_CODES.has(raw.toUpperCase())) return raw.toUpperCase();
  // 2. Trailing 2-letter code before an optional ZIP (address form), after
  //    dropping a "USA"/"United States" suffix. Most authoritative, so it
  //    beats a state-named city ("Indiana, PA" → PA).
  const norm = raw.replace(/\b(?:usa|united states)\b\.?\s*$/i, "").trim();
  const m = norm.match(/(?:^|[,\s])([A-Za-z]{2})(?:[,\s]+\d{5}(?:-\d{4})?)?[,\s]*$/);
  if (m && US_CODES.has(m[1].toUpperCase())) return m[1].toUpperCase();
  // 3. Full state name anywhere in the string.
  const low = norm.toLowerCase();
  for (const name of US_STATE_NAMES) {
    if (new RegExp(`\\b${name}\\b`).test(low)) return US_STATES[name];
  }
  return null;
}

export type Recap = {
  // Discriminator. "legacy" rows come from the Recap model + the
  // `recaps` GraphQL resolver. "custom" rows come from the CustomRecap
  // model + the `customRecaps` resolver — used by tenants on a Custom
  // Recap Template (Liquid Death, Borjomi, Girl Beer, …). Both render
  // through the same card; click handler picks the right route based
  // on this field.
  kind: "legacy" | "custom";
  // Relay-encoded id — opaque base64 the backend resolves back to an
  // int. Needed by the Campaign Report mutation, which takes a list
  // of recap ids. Distinct from `uuid` which is the human-friendly
  // short-code (last 4 chars are surfaced as R-XXXX).
  id: string;
  uuid: string;
  eventId?: string | null;
  name: string;
  date: string;
  eventDate: string | null;
  retailerName: string;
  stateCode: string | null;
  approved: boolean;
  approvalMeta: string | null;
  heroImage: string | null;
  fileCount: number;
  photoCount?: number;
  engagements: number | null;
  // Consumers SAMPLED — the conversion base (sold ÷ sampled). Distinct from
  // engagements: a custom recap can carry both a typed total_engagements (286)
  // and a "consumers sampled" field (278), and conversion must use the latter.
  // Null on legacy recaps that don't track a separate sampled count.
  consumersSampled: number | null;
  productsSold: number | null;
  // Dry demo (no product tasted): CONV pairs its sold with People engaged.
  isDryDemo: boolean;
  peopleEngaged: number | null;
  // Granular sale + spend numbers. Kept separate from productsSold so
  // exports can break out "Cans Sold" vs "Packs Sold" — clients
  // reconciling invoices need that split, not the combined number.
  // Custom recaps don't carry these scalars; rows from CustomRecap
  // leave them null and the export shows blank cells.
  cansSold: number | null;
  packsSold: number | null;
  accountSpendAmount: number | null;
  // BA attribution for exports + cards. Prefers the linked Ambassador's
  // full name; falls back to externalBaName for shifts worked by
  // people not yet in Spark (sub-contractors, one-off helpers).
  // Empty string when neither is set.
  baName: string;
  isExternalBa: boolean;
  // Filed via the tenant's recap-only / 3rd-party agency check-in link.
  // Distinct from isExternalBa (a write-in name). Drives the list badge.
  isThirdParty: boolean;
  excludeFromAggregates: boolean;
  // "Submitted by Torch team" — filed via the brand's client-team link.
  // Counts in totals; display only.
  sourceLabel: string;
  storeMappingStatus: string;
  // Relay global id of the recap's PRIMARY ambassador (Recap.ambassador /
  // CustomRecap.ambassador), or null for external/unlinked BAs.
  ambassadorId: string | null;
  // Deep-link back to the parent request on the Master Tracker so
  // ops can pivot from "what happened in the field" to "who asked
  // for this activation" in one click.
  requestUuid: string | null;
  requestShortId: string | null;
  // Event Activation / Retail Sampling / etc. — sourced from the
  // parent Request's request_type. Null when the recap isn't linked
  // to a request or the request type hasn't been set. Surfaced in
  // the CSV export so client reports can group by activation type.
  requestType: string | null;
  // Retail / On-Premise / Event / Guerilla / Seeding — the server's
  // classification; drives the type chips and which rows feed CONV.
  recapType: RecapTypeKey;
  shareToken: string | null;
  sharedAt: string | null;
  archivedAt: string | null;
  /** Advisory flagged review-check summaries (Needs-review list badges). */
  reviewFlags?: { code: string; label: string }[];
};

export type LegacyRecapNode =
  RecapsListQueryType["response"]["recaps"]["edges"][number]["node"];
export type CustomRecapNode =
  CustomRecapsListQueryType["response"]["customRecaps"]["edges"][number]["node"];

// CONV = products sold ÷ consumers sampled for product retail, and
// products sold ÷ people engaged for a dry demo. Event / Guerilla /
// Seeding rows have no CONV. `empty` is what to show when there's no
// base/sold (— for the card, "" for CSV/TSV cells).
export const conversionStr = (
  r: {
    productsSold: number | null;
    consumersSampled: number | null;
    engagements: number | null;
    isDryDemo: boolean;
    peopleEngaged: number | null;
    recapType: RecapTypeKey;
  },
  empty: string,
): string => recapConversionPercent({ ...r, requestType: null }, empty);

/** When Conv is the lime figure, Engagements stays neutral. */
export function demoteEngWhenConvIsLime<
  T extends { label: string; tone?: "default" | "lime" | "orange" },
>(items: T[]): T[] {
  const convIsPrimary = items.some(
    (k) => k.label === "Conv" && k.tone === "lime",
  );
  if (!convIsPrimary) return items;
  return items.map((k) =>
    k.label === "Engagements" ? { ...k, tone: "default" } : k,
  );
}

export const isoLocal = (d: Date) => {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

export const daysAgoIso = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return isoLocal(d);
};

export const TODAY_ISO = isoLocal(new Date());
export const DAYS_7_ISO = daysAgoIso(7);
export const DAYS_30_ISO = daysAgoIso(30);
export const DAYS_60_ISO = daysAgoIso(60);
export const DAYS_90_ISO = daysAgoIso(90);

export const ghostBtn: CSSProperties = {
  background: "transparent",
  color: "var(--spark-text)",
  border: "1px solid var(--spark-border)",
};

const NON_IMAGE_ATTACHMENT_EXT_RE = /\.(?:pdf|csv|xlsx|xls|doc|docx|zip|txt)$/i;

/**
 * Returns true when a recap attachment URL points to a renderable image rather
 * than a PDF/spreadsheet/document attachment so card hero slots never mount
 * broken or blank gray image frames.
 */
export function isRenderablePhotoUrl(url: string | null | undefined): boolean {
  const clean = (url ?? "").trim();
  if (!clean) return false;
  const pathOnly = clean.split(/[?#]/, 1)[0] ?? "";
  return !NON_IMAGE_ATTACHMENT_EXT_RE.test(pathOnly);
}

export const recapsFromConnection = <
  TEdge extends { node?: TNode | null } | null | undefined,
  TNode,
>(
  edges: ReadonlyArray<TEdge> | null | undefined,
  mapNode: (node: TNode) => Recap,
): Recap[] =>
  edges
    ?.map((e) => e?.node)
    ?.filter((n): n is TNode => Boolean(n))
    ?.map(mapNode) ?? [];

export type TriageReasonBucket =
  | "all"
  | "unmapped_store"
  | "math_sku"
  | "photo_shelf"
  | "clock_geofence"
  | "receipt";

export type RecapMerchandisingSignal = {
  readonly code: string;
  readonly label: string;
  readonly source: string;
};

export const TRIAGE_REASON_BUCKETS: readonly {
  readonly key: TriageReasonBucket;
  readonly label: string;
}[] = [
  { key: "all", label: "All exceptions" },
  { key: "unmapped_store", label: "Unmapped Store" },
  { key: "math_sku", label: "Math / SKU" },
  { key: "photo_shelf", label: "Photo / Shelf QA" },
  { key: "clock_geofence", label: "Clock / Geofence" },
  { key: "receipt", label: "Receipt" },
];

export function classifyTriageReasonBucket(
  rawCode: string,
): Exclude<TriageReasonBucket, "all"> | null {
  const code = rawCode
    .trim()
    .toLowerCase()
    .replace(/^(?:submit_check:|staff_flag:)/, "");
  if (!code) return null;
  if (
    code.includes("unmapped") ||
    code.includes("store_map") ||
    code.includes("retailer")
  ) {
    return "unmapped_store";
  }
  if (
    code.includes("receipt") ||
    code.includes("spend_without") ||
    code === "spend_mismatch"
  ) {
    return "receipt";
  }
  if (
    code.includes("clock") ||
    code.includes("gps") ||
    code.includes("geofence") ||
    code.includes("shift_overrun") ||
    code.includes("distance")
  ) {
    return "clock_geofence";
  }
  if (
    code.includes("photo") ||
    code.includes("shelf") ||
    code.includes("duplicate_photos")
  ) {
    return "photo_shelf";
  }
  if (
    code.includes("sku") ||
    code.includes("math") ||
    code.includes("sales") ||
    code.includes("sold") ||
    code.includes("sampled") ||
    code.includes("kpi") ||
    code.includes("engagements_rate") ||
    code.includes("implausible") ||
    code.includes("negative_value")
  ) {
    return "math_sku";
  }
  return null;
}

export function recapTriageReasonBuckets(
  recap: Pick<Recap, "storeMappingStatus" | "retailerName" | "isThirdParty">,
  reasons: readonly { readonly code: string }[] | null | undefined,
  reviewFlags?: readonly { readonly code: string }[] | null,
): Set<Exclude<TriageReasonBucket, "all">> {
  const buckets = new Set<Exclude<TriageReasonBucket, "all">>();
  for (const r of reasons ?? []) {
    const b = classifyTriageReasonBucket(r.code);
    if (b) buckets.add(b);
  }
  for (const f of reviewFlags ?? []) {
    const b = classifyTriageReasonBucket(f.code);
    if (b) buckets.add(b);
  }
  if (
    recap.storeMappingStatus === "unmatched" ||
    recap.storeMappingStatus === "unmapped" ||
    (recap.isThirdParty && (!recap.retailerName || recap.retailerName === "—"))
  ) {
    buckets.add("unmapped_store");
  }
  return buckets;
}

export const RECAPS_LIST_SCROLL_KEY_PREFIX = "spark:recaps-list-scroll:v1";
export const RECAPS_LIST_SCROLL_TTL_MS = 30 * 60 * 1000;

export function buildRecapsScrollStorageKey(
  tenantId: string | null | undefined,
  returnHref: string,
): string {
  return `${RECAPS_LIST_SCROLL_KEY_PREFIX}:${tenantId || "default"}:${returnHref}`;
}

export function readRecapsScrollTop(): number {
  if (typeof document === "undefined") return 0;
  const scroller = document.querySelector<HTMLElement>(".spark-main-scroll");
  if (scroller) return scroller.scrollTop;
  return typeof window !== "undefined" ? window.scrollY : 0;
}

export function writeRecapsScrollTop(top: number): void {
  if (typeof document === "undefined") return;
  const scroller = document.querySelector<HTMLElement>(".spark-main-scroll");
  if (scroller) {
    scroller.scrollTop = top;
    return;
  }
  if (typeof window !== "undefined" && typeof window.scrollTo === "function") {
    window.scrollTo({ top, behavior: "auto" });
  }
}

export type SortKey = RecapSortKey;
export type StatusKey =
  | "submitted"
  | "needs_review"
  | "approved"
  | "shared"
  | "archived"
  | "all"
  | "draft";

export type RecapsListFetchPolicy =
  | "store-or-network"
  | "store-and-network"
  | "network-only";

/**
 * Sums and rates may only be shown once every matching recap is loaded;
 * before that they would be a partial figure beside the full count.
 */
export const recapTotalsComplete = (
  meta: Pick<Meta, "total" | "loaded" | "hasMore" | "filteredTotal">,
): boolean =>
  meta.filteredTotal > 0 && !meta.hasMore && meta.loaded >= meta.total;

export type Meta = {
  retailers: string[];
  states: string[];
  baNames: string[];
  // The tenant's full server-side total (combined legacy + custom
  // totalCount, honouring any server-side date bounds) — drives the
  // header + stats cards and the "of {total}" in the count indicator.
  total: number;
  // How many recaps match the ACTIVE client-side filters (search /
  // status / retailer / state / date) over the rows currently LOADED.
  filteredTotal: number;
  // How many rows are currently loaded (merged legacy + custom, before
  // client-side filtering). Drives the "Showing {loaded} of {total}"
  // counter so the user can see there are more rows behind "Load more".
  loaded: number;
  // True when EITHER list resolver reports pageInfo.hasNextPage — i.e.
  // more rows exist on the server than we've fetched. Gates infinite
  // scroll. A failed page-2 fetch must NOT clear this in a way that
  // unmounts the rows already on screen.
  hasMore: boolean;
  loadingMore: boolean;
  loadMoreError: string | null;
  totalConsumers: number;
  totalProducts: number;
  // Retail + On-Premise only — CONV uses these so Event activations
  // don't dilute sold ÷ eng.
  conversionConsumers: number;
  conversionProducts: number;
  conversionDryDemos: number;
  notInTotals: number;
};

export type SavedView = {
  name: string;
  search: string;
  retailerFilter: string;
  stateFilter: string;
  baName: string;
  statusFilter: StatusKey;
  activationFilter: RecapActivationFilter;
  dateFrom: string;
  dateTo: string;
};

export function quickStaffNeedsReview14d(): SavedView {
  const end = new Date();
  const start = new Date();
  start.setDate(end.getDate() - 13);
  const fmt = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  return {
    name: "Needs review · 14d",
    search: "",
    retailerFilter: "all",
    stateFilter: "all",
    baName: "",
    statusFilter: "needs_review",
    activationFilter: "all",
    dateFrom: fmt(start),
    dateTo: fmt(end),
  };
}

export const recapHref = (
  r: Recap,
  listStatus?: StatusKey,
  listActivation?: RecapActivationFilter,
  extra?: RecapListReturnFilters | null,
) =>
  withRecapListReturn(
    r.kind === "custom" ? `/recap/view-custom/${r.uuid}` : `/recap/view/${r.uuid}`,
    listStatus,
    listActivation,
    extra,
  );

export const reviewRecapPath = (
  kind: "legacy" | "custom",
  uuid: string,
  extra?: RecapListReturnFilters | null,
) =>
  withRecapListReturn(
    kind === "custom" ? `/recap/view-custom/${uuid}` : `/recap/view/${uuid}`,
    "needs_review",
    "all",
    extra,
  );

export const EMPTY_LEGACY_PAGE: RecapsListQueryType["response"] = {
  recaps: {
    edges: [],
    pageInfo: {
      hasNextPage: false,
      hasPreviousPage: false,
      endCursor: null,
      startCursor: null,
    },
    totalCount: 0,
  },
};

export const EMPTY_CUSTOM_PAGE: CustomRecapsListQueryType["response"] = {
  customRecaps: {
    edges: [],
    pageInfo: {
      hasNextPage: false,
      hasPreviousPage: false,
      endCursor: null,
      startCursor: null,
    },
    totalCount: 0,
  },
};
