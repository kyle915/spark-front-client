import SparkGhostButton from "@/shared/SparkGhostButton";
import { SparkIllustration } from "@/shared/SparkIllustration";
import { useStoreSheetStore } from "@/store/storeSheetStore";
import {
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
} from "react";
import type { Dispatch, ReactNode, SetStateAction } from "react";
import {
  ArrowUpDown,
  Calendar,
  Check,
  LayoutGrid,
  Link2,
  List,
  MoreHorizontal,
  PanelRight,
  X,
} from "lucide-react";
import { LAYER_PRIORITY, useDismissableLayer, useEscapeClose } from "@/hooks/useEscapeClose";
import { formatRecapDisplayDate } from "@/utils/eventLabel";
import { formatShortEntityCode } from "@/utils/shortEntityCode";
import {
  useLazyLoadQuery,
  useMutation,
  usePreloadedQuery,
  useQueryLoader,
  useRelayEnvironment,
  type PreloadedQuery,
} from "react-relay/hooks";
import { fetchQuery } from "relay-runtime";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router";
import Layout from "@/layout/Layout";
import { RecapsCardGridSkeleton } from "@/layout/PageSkeletons";
import { RecapsListQuery } from "@/api/queries/RecapsListQuery";
import { thumbUrl } from "@/utils/thumb";
import type { RecapsListQuery as RecapsListQueryType } from "@api/queries/__generated__/RecapsListQuery.graphql";
// Slim list ops for the unified /recaps card grid. Detail keeps
// RecapQuery / CustomRecapsQueryDetailsQuery (full file/field arrays).
import { CustomRecapsListQuery } from "@/api/queries/CustomRecapsListQuery";
import { RecapListKindsQuery } from "@/api/queries/RecapListKindsQuery";
import type { RecapListKindsQuery as RecapListKindsQueryType } from "@api/queries/__generated__/RecapListKindsQuery.graphql";
import { RecapSourceBadge } from "@/recap/RecapSourceBadge";
import { RecapPhotoImg } from "@/recap/RecapPhotoImg";
import { coActivationLabel } from "@/recap/coActivationLabel";
import { ThirdPartyRecapBadge } from "@/recap/ThirdPartyRecapBadge";
import { recapApprovalMeta } from "@/recap/recapApprovalMeta";
import type { CustomRecapsListQuery as CustomRecapsListQueryType } from "@api/queries/__generated__/CustomRecapsListQuery.graphql";
import { BulkApproveRecapsMutation } from "@/api/mutations/BulkApproveRecapsMutation";
import {
  BulkApproveCleanRecapsMutation,
  DeclineCustomRecapMutation,
} from "@/api/mutations/RecapOpsQaMutations";
import { bulkApproveMessage, idsByKind, selectedRows } from "@/recap/recapSelection";
import type { BulkApproveRecapsMutation as BulkApproveRecapsMutationType } from "@api/mutations/__generated__/BulkApproveRecapsMutation.graphql";
import type { RecapOpsQaMutationsBulkApproveCleanMutation as BulkApproveCleanMutationType } from "@api/mutations/__generated__/RecapOpsQaMutationsBulkApproveCleanMutation.graphql";
import type { RecapOpsQaMutationsDeclineCustomMutation as DeclineCustomMutationType } from "@api/mutations/__generated__/RecapOpsQaMutationsDeclineCustomMutation.graphql";
import { MarkRecapsSharedMutation } from "@/api/mutations/MarkRecapsSharedMutation";
import type { MarkRecapsSharedMutation as MarkRecapsSharedMutationType } from "@api/mutations/__generated__/MarkRecapsSharedMutation.graphql";
import { useAuthStore } from "@/store/authStore";
import { useAlertStore } from "@/store/alertStore";
import {
  matchesTerritoryScope,
  useActiveTerritoryScope,
  useTerritoryStore,
} from "@/store/territoryStore";
import TerritoryScopeBadge from "@/shared/TerritoryScopeBadge";
import useBaLabel from "@/hooks/useBaLabel";
import useSparkRole from "@/hooks/useSparkRole";
import SparkPageHeader from "@/shared/SparkPageHeader";
import SidebarTabCount from "@/shared/SidebarTabCount";
import { recapRowStatus } from "./recapRowStatus";
import { recapFileUrl } from "@/utils/recapFileUrl";
import { showsMissingRecaps } from "@/field/missingRecaps";
import { isTorchTenant } from "@/field/torch";
import { CountReel } from "@/motion/CountReel";
import { LeafTabs } from "@/motion/LeafTabs";
import { StatusMorph } from "@/motion/StatusMorph";
import ActiveFilterStrip, {
  type ActiveFilterChipItem,
} from "@/shared/ActiveFilterStrip";
import {
  holdActionSuccess,
  type ActionPhase,
} from "@/motion/opsMotion";
import { SparkStat } from "@/shared/SparkStatBlocks";
import {
  recapConversionPercent,
  recapListKpis,
  sumConversionBases,
  aggregateRows,
} from "@/shared/sparkStat";
import {
  appendUniqueByUuid,
  domWindowForIndex,
  expandDomWindow,
  RECAPS_DOM_WINDOW_SIZE,
} from "./recapsListPagination";
import {
  fetchUnifiedRecapsFromPlan,
  fetchUnifiedRecapsPage,
  planUnifiedRecapsLoadMore,
  unifiedRecapsPageVariables,
} from "./unifiedRecapsFetch";
import {
  buildRecapListSearchParams,
  consumeRecapsListNeedsRefresh,
  readRecapListUrlFilters,
  recapEmptyKind,
  recapIsEmptyShell,
  recapListStatusWord,
  recapListServerFilters,
  recapMatchesBaName,
  recapMatchesPipeline,
  recapTypeChips,
  withRecapListReturn,
  type RecapListReturnFilters,
  type RecapsListNavState,
} from "./recapListFilters";
import { prefetchRecapDetails } from "./prefetchRecapDetail";
import {
  markRecapOpenedInQueue,
  markRecapReviewedInQueue,
  pickNextReviewItem,
  recapQueueWarmTargets,
  saveRecapReviewQueue,
} from "./recapReviewQueue";
import {
  applyRecapApprovalToStore,
  notifyRecapApprovalChanged,
  subscribeRecapApprovalChanged,
} from "./recapApprovalSync";
import { refreshSidebarCounts } from "@/hooks/useSidebarCounts";
import {
  recapActivationFilterLabel,
  recapMatchesActivationFilter,
  recapTypeForRow,
  type RecapActivationFilter,
  type RecapTypeKey,
} from "@/lib/activationBucket";
import { NeedsEyesWhy } from "./NeedsEyesWhy";
import { RecapReviewFlagBadges } from "./RecapReviewFlagBadges";
import { useRecapReviewFlags } from "./useRecapReviewFlags";
import type { ReviewFlagSummary } from "./reviewCheckDisplay";
import { useRecapTypeCounts } from "./useRecapTypeCounts";
import { recapShareOrigin } from "@/utils/publicHosts";
import {
  buildRecapViewShareUrl,
  clientStarterRecapPresets,
} from "./recapViewUrl";
import { inputColorScheme } from "@/theme/inputColorScheme";
import {
  countRecapTriage,
  needsEyesWhyText,
  isRecapExplicitlyClean,
  recapMatchesTriageFilter,
  resolvedRecapTriageLabel,
  sortRecapItems,
  type RecapSortKey,
  type RecapTriageFilter,
  type RecapTriageSummary,
} from "./recapTriage";
import { useRecapReviewTriage } from "./useRecapReviewTriage";
import { RecapReviewTriageQuery } from "@/api/queries/RecapReviewTriageQuery";
import type { RecapReviewTriageQuery as RecapReviewTriageQueryType } from "@api/queries/__generated__/RecapReviewTriageQuery.graphql";
import { scanRecapLine } from "./scanLine";
import { buildPublicRecapShareUrl } from "./recapQuickPeek";
import {
  readCachedRecapListKinds,
  writeCachedRecapListKinds,
  type CachedRecapListKinds,
} from "./recapListKindsCache";
import { formatClientSafeRecapTitle } from "./clientRecapTitle";
import {
  classifyRecapChannelBadge,
  recapChannelBadgeStyle,
  resolveRecapChannelStats,
} from "./recapChannelHelpers";
import { tenantDisplayName } from "@/utils/tenantDisplayName";

const loadRecapQuickPeekSheet = () => import("./RecapQuickPeekSheet");
const RecapQuickPeekSheet = lazy(loadRecapQuickPeekSheet);
const ShareRecapModal = lazy(
  () => import("@/recap/components/ShareRecapModal"),
);
const PushToPlanSheet = lazy(() => import("@/field/PushToPlanSheet"));
const loadRecapsMoreFiltersPopover = () => import("./RecapsMoreFiltersPopover");
const RecapsMoreFiltersPopover = lazy(loadRecapsMoreFiltersPopover);
const loadRecapsOpsPopover = () => import("./RecapsOpsPopover");
const RecapsOpsPopover = lazy(loadRecapsOpsPopover);
const RecapsBulkActionsBar = lazy(() => import("./RecapsBulkActionsBar"));
const RecapsKeyboardHelpModal = lazy(() => import("./RecapsKeyboardHelpModal"));
const SparkPromptOverlay = lazy(() => import("@/shared/SparkPromptOverlay"));
const SparkConfirm = lazy(() => import("@/shared/SparkConfirm"));

/**
 * Spark v2 — Recaps list.
 * Wireframe: spark-demo/index.html lines 1183-1224 + realRecapCard.
 */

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

function toStateCode(input: string | null | undefined): string | null {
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

// CONV = products sold ÷ consumers sampled for product retail, and
// products sold ÷ people engaged for a dry demo. Event / Guerilla /
// Seeding rows have no CONV. `empty` is what to show when there's no
// base/sold (— for the card, "" for CSV/TSV cells).
const conversionStr = (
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
function demoteEngWhenConvIsLime<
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

const SlaHours: React.FC<{ since: string }> = ({ since }) => {
  const ms = Date.now() - new Date(since).getTime();
  if (!Number.isFinite(ms) || ms < 0) return null;
  const hours = ms / 3_600_000;
  const days = hours / 24;
  const label = hours < 24 ? `${Math.max(1, Math.round(hours))}h since event` : `${Math.round(days)}d since event`;
  const color = days > 9 ? "var(--spark-orange)" : hours > 3 ? "var(--spark-warn-ink, #f5c042)" : "var(--spark-faint, rgba(var(--spark-ink-rgb),0.38))";
  return (
    <p className="mono text-[10px] mt-1" style={{ letterSpacing: "0.12em", color }} title="Time since the activation — 3h is the sell, not 9 days.">
      {label}
    </p>
  );
};

const isoLocal = (d: Date) => {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};
const daysAgoIso = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return isoLocal(d);
};
const TODAY_ISO = isoLocal(new Date());
const DAYS_7_ISO = daysAgoIso(7);
const DAYS_30_ISO = daysAgoIso(30);
const DAYS_60_ISO = daysAgoIso(60);
const DAYS_90_ISO = daysAgoIso(90);

const ghostBtn: React.CSSProperties = {
  background: "transparent",
  color: "var(--spark-text)",
  border: "1px solid var(--spark-border)",
};

type LegacyRecapNode =
  RecapsListQueryType["response"]["recaps"]["edges"][number]["node"];
type CustomRecapNode =
  CustomRecapsListQueryType["response"]["customRecaps"]["edges"][number]["node"];

const NON_IMAGE_ATTACHMENT_EXT_RE = /\.(?:pdf|csv|xlsx|xls|doc|docx|zip|txt)$/i;

/**
 * Returns true when a recap attachment URL points to a renderable image rather
 * than a PDF/spreadsheet/document attachment so card hero slots never mount
 * broken or blank gray image frames.
 */
// eslint-disable-next-line react-refresh/only-export-components
export function isRenderablePhotoUrl(url: string | null | undefined): boolean {
  const clean = (url ?? "").trim();
  if (!clean) return false;
  const pathOnly = clean.split(/[?#]/, 1)[0] ?? "";
  return !NON_IMAGE_ATTACHMENT_EXT_RE.test(pathOnly);
}

const mapLegacyRecap = (n: LegacyRecapNode): Recap => {
  const retailerName = n.eventRetailer || "—";
  const stateCode = toStateCode(n.eventState);
  const rawHero = n.heroFile?.file ? recapFileUrl(n.heroFile.file) : null;
  const hero = isRenderablePhotoUrl(rawHero)
    ? thumbUrl(rawHero, 400) || rawHero
    : null;
  const fileCount = n.recapFilesCount ?? 0;
  const photoCount = n.recapPhotosCount ?? n.recapFilesCount ?? 0;
  const requestUuid = n.requestUuid ?? null;
  const requestType = n.requestTypeName ?? null;
  const linkedBaName = [
    n.ambassador?.user?.firstName,
    n.ambassador?.user?.lastName,
  ]
    .filter(Boolean)
    .join(" ")
    .trim();
  const baName =
    linkedBaName ||
    (n.externalBaName ?? "").trim() ||
    "";
  const rawEventId = (n as LegacyRecapNode & { eventId?: string | null }).eventId;
  return {
    kind: "legacy" as const,
    id: String(n.id),
    uuid: String(n.uuid),
    eventId: rawEventId ? String(rawEventId) : null,
    name: n.name ?? "Untitled recap",
    date: n.eventDate ?? n.createdAt ?? "",
    eventDate: n.eventDate ?? null,
    retailerName,
    stateCode,
    approved: Boolean(n.approved),
    approvalMeta: recapApprovalMeta(
      Boolean(n.approved),
      n.approvedBy,
      n.approvedAt ?? null,
    ),
    heroImage: hero,
    fileCount,
    photoCount,
    engagements: n.totalEngagements ?? null,
    consumersSampled: null,
    productsSold: n.productsSold ?? null,
    isDryDemo: false,
    peopleEngaged: null,
    cansSold: n.totalCansSold ?? null,
    packsSold: n.totalPacksSold ?? null,
    accountSpendAmount: n.accountSpendAmount ?? null,
    baName,
    isExternalBa: !linkedBaName && Boolean(n.externalBaName),
    ambassadorId: n.ambassador?.id ? String(n.ambassador.id) : null,
    requestUuid: requestUuid ? String(requestUuid) : null,
    requestShortId: requestUuid
      ? formatShortEntityCode("R", String(requestUuid))
      : null,
    requestType,
    recapType: recapTypeForRow(n.recapType, requestType),
    shareToken: n.shareToken ?? null,
    sharedAt: n.sharedAt ?? null,
    archivedAt: n.archivedAt ?? null,
    isThirdParty: false,
    excludeFromAggregates: false,
    sourceLabel: "",
    storeMappingStatus: "",
  };
};

const mapCustomRecap = (n: CustomRecapNode): Recap => {
  const rawEventId = (n as CustomRecapNode & { eventId?: string | null }).eventId;
  return {
  kind: "custom" as const,
  id: String(n.id),
  uuid: String(n.uuid),
  eventId: rawEventId ? String(rawEventId) : null,
  name: n.name ?? n.customRecapTemplate?.name ?? "Custom recap",
  date: n.eventDate ?? n.createdAt ?? "",
  eventDate: n.eventDate ?? null,
  retailerName: n.eventRetailer || "—",
  stateCode: toStateCode(n.eventState) ?? toStateCode(n.eventAddress),
  approved: Boolean(n.approved),
  approvalMeta: recapApprovalMeta(
    Boolean(n.approved),
    n.approvedBy,
    n.approvedAt ?? null,
  ),
  heroImage: isRenderablePhotoUrl(n.heroImageUrl)
    ? thumbUrl(n.heroImageUrl, 400) || n.heroImageUrl || null
    : null,
  fileCount: n.customRecapFilesCount ?? 0,
  photoCount: n.customRecapPhotosCount ?? n.customRecapFilesCount ?? 0,
  engagements: n.totalEngagements ?? n.consumersSampled ?? null,
  consumersSampled: n.consumersSampled ?? null,
  productsSold: n.soldUnits ?? null,
  isDryDemo: Boolean(n.isDryDemo),
  peopleEngaged: n.peopleEngaged ?? null,
  cansSold: null,
  packsSold: null,
  accountSpendAmount: n.accountSpend ?? null,
  baName:
    [n.ambassador?.user?.firstName, n.ambassador?.user?.lastName]
      .filter(Boolean)
      .join(" ")
      .trim() || (n.baDisplayName ?? "").trim(),
  isExternalBa: !n.ambassador?.id && Boolean((n.baDisplayName ?? "").trim()),
  ambassadorId: n.ambassador?.id ? String(n.ambassador.id) : null,
  requestUuid: null,
  requestShortId: null,
  requestType: n.customRecapTemplate?.name ?? null,
  recapType: recapTypeForRow(n.recapType, n.customRecapTemplate?.name),
  shareToken: n.shareToken ?? null,
  sharedAt: n.sharedAt ?? null,
  archivedAt: n.archivedAt ?? null,
  isThirdParty: Boolean(n.isThirdParty),
  excludeFromAggregates: Boolean(n.excludeFromAggregates),
  sourceLabel: [n.sourceLabel ?? "", coActivationLabel(n.coActivation?.brandNames)]
    .filter(Boolean)
    .join(" · "),
  storeMappingStatus: n.storeMappingStatus ?? "",
  };
};

const recapsFromConnection = <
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

const TRIAGE_REASON_BUCKETS: readonly {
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

function classifyTriageReasonBucket(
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

function recapTriageReasonBuckets(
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

export const RecapCard: React.FC<{
  recap: Recap;
  // Destination URL for this recap. Rendered as a real <a href> (see the
  // stretched-link overlay below) so right-click → "Open in new tab",
  // ⌘/Ctrl-click, and middle-click all work; a plain left-click still does
  // in-app SPA navigation.
  href: string;
  onOpenRequest: ((uuid: string) => void) | null;
  // Opens the on-platform Share modal (email + copy link) for this recap.
  onShare: (recap: Recap) => void;
  // Multi-select for the campaign-report builder. When `selected` is
  // non-null the card shows a checkbox in the top-left and toggling
  // it calls `onToggleSelect` instead of opening the recap. The
  // parent owns the selected-set state; the card is dumb.
  selected: boolean;
  onToggleSelect: () => void;
  selectMode?: boolean;
  showSla: boolean;
  forceApproved?: boolean;
  // Ops-only: pick which of this recap's numbers count toward a plan.
  onPushToPlan?: ((recap: Recap) => void) | null;
  onOpenRecap?: ((recap: Recap, e?: React.MouseEvent) => void) | null;
  reviewFlags?: readonly ReviewFlagSummary[] | null;
  needsEyesWhy?: string | null;
  merchandisingSignals?: readonly RecapMerchandisingSignal[] | null;
  brandName?: string | null;
}> = ({ recap, href, onOpenRequest, onShare, selected, onToggleSelect, showSla, forceApproved, onPushToPlan, onOpenRecap, reviewFlags, needsEyesWhy, merchandisingSignals, brandName }) => {
  const baLabel = useBaLabel();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const hoverTimerRef = useRef<number | null>(null);
  useDismissableLayer(menuOpen, () => setMenuOpen(false), menuRef, {
    priority: LAYER_PRIORITY.MENU,
  });
  useEffect(() => {
    return () => {
      if (hoverTimerRef.current != null) {
        window.clearTimeout(hoverTimerRef.current);
      }
    };
  }, []);
  const emptyShell = recapIsEmptyShell(recap);
  const approved = recap.approved || Boolean(forceApproved);
  const { isClient } = useSparkRole();
  const authTenantSlug = useAuthStore((s) => s.tenantSlug);
  const authRequestUrlName = useAuthStore((s) => s.tenantMeta?.requestUrlName);
  const resolvedBrandName =
    brandName !== undefined
      ? brandName
      : tenantDisplayName(authRequestUrlName, authTenantSlug) || null;
  const displayTitle = isClient
    ? formatClientSafeRecapTitle(recap.name, {
        brandName: resolvedBrandName,
        retailerName:
          recap.retailerName && recap.retailerName !== "—"
            ? recap.retailerName
            : null,
      }) || recap.name
    : recap.name;
  const visiblePhotoCount = recap.photoCount ?? recap.fileCount;
  const extraFileCount = !isClient
    ? Math.max(0, recap.fileCount - visiblePhotoCount)
    : 0;
  const photoCountLabel =
    visiblePhotoCount > 0
      ? `${visiblePhotoCount} photo${visiblePhotoCount === 1 ? "" : "s"}${
          extraFileCount > 0
            ? ` · ${extraFileCount} file${extraFileCount === 1 ? "" : "s"}`
            : ""
        }`
      : extraFileCount > 0
        ? `${extraFileCount} file${extraFileCount === 1 ? "" : "s"}`
        : "";
  const status = recapRowStatus({
    emptyShell,
    approved,
    sharedAt: recap.sharedAt,
    archivedAt: recap.archivedAt,
    isClient,
  });
  const statusText = status.text;
  const convValue = conversionStr(recap, "—");
  const convLive = convValue !== "—";
  const channelBadge = classifyRecapChannelBadge(recap.recapType);
  const channelStats = resolveRecapChannelStats(
    { ...recap, fileCount: visiblePhotoCount },
    { convValue, convLive },
  );
  const displayDate = formatRecapDisplayDate(recap.eventDate, recap.date);
  const dateKindLabel = recap.eventDate ? "Event" : "Filed";
  const completeness = emptyShell
    ? "Not filed"
    : [
        photoCountLabel || "No photos",
        recap.engagements != null || recap.productsSold != null
          ? "Metrics in"
          : "No metrics",
      ].join(" · ");
  return (
  <div
    className={`spark-card spark-cv-card hov cursor-pointer relative ${
      menuOpen ? "overflow-visible z-30" : "overflow-hidden"
    }`}
    onPointerEnter={() => {
      if (hoverTimerRef.current != null) {
        window.clearTimeout(hoverTimerRef.current);
      }
      hoverTimerRef.current = window.setTimeout(() => {
        hoverTimerRef.current = null;
        void loadRecapQuickPeekSheet().catch(() => {});
        void import("./useQuickPeekPhotos")
          .then((m) =>
            m.prefetchQuickPeekPhotos(recap, {
              includeOps: !isClient && !emptyShell,
            }),
          )
          .catch(() => {});
      }, 120);
    }}
    onPointerLeave={() => {
      if (hoverTimerRef.current != null) {
        window.clearTimeout(hoverTimerRef.current);
        hoverTimerRef.current = null;
      }
    }}
    style={{
      ...(selected
        ? {
            borderColor: "var(--spark-text)",
            boxShadow: "0 0 0 1.5px var(--spark-text)",
          }
        : {}),
      ...(emptyShell
        ? {
            opacity: 0.72,
            borderStyle: "dashed",
          }
        : {}),
    }}
  >
    {/* Stretched-link overlay — a real <a href> covering the whole card.
        Left-click navigates in-app (react-router intercepts); right-click /
        ⌘-click / middle-click get the browser's native "open in new tab".
        The checkbox and request button sit at a higher z-index (below) so
        they still receive their own clicks instead of the overlay. */}
    <Link
      to={href}
      onClick={(e) => onOpenRecap?.(recap, e)}
      aria-label={`Open recap ${displayTitle}`}
      className="absolute inset-0 z-[1]"
    />
    {/* Always-visible top-left checkbox so multi-select works without toggling a mode first. */}
    <label
      onClick={(e) => e.stopPropagation()}
      className="absolute top-2 left-2 z-20 cursor-pointer"
      style={{
        background: selected ? "var(--spark-surface)" : "rgba(0,0,0,0.55)",
        border: selected
          ? "1px solid var(--spark-text)"
          : "1px solid rgba(255,255,255,0.28)",
        borderRadius: 6,
        padding: "4px 5px",
      }}
      title={selected ? "Deselect recap" : "Select recap"}
    >
      <input
        type="checkbox"
        checked={selected}
        onChange={onToggleSelect}
        aria-label={`Select ${displayTitle}`}
        className="cursor-pointer"
        style={{
          accentColor: "var(--spark-lime)",
          width: 14,
          height: 14,
          display: "block",
        }}
      />
    </label>
    <div
      className="h-32 relative overflow-hidden rounded-t-[inherit]"
      style={{
        background: "var(--spark-surface-2)",
      }}
    >
      {recap.heroImage ? (
        <RecapPhotoImg
          displayUrl={recap.heroImage}
          rawUrl={recap.heroImage}
          width={400}
          alt={displayTitle || "Recap photo"}
          className="absolute inset-0 w-full h-full"
          imgClassName="transition-transform duration-300 group-hover:scale-[1.015]"
          imgStyle={{ border: "1px solid rgba(23, 24, 21, 0.08)" }}
        />
      ) : (
        <div className="absolute inset-0 grid place-items-center px-3 text-center">
          <span
            className="text-xs font-medium"
            style={{ color: "var(--spark-text-meta)" }}
          >
            {visiblePhotoCount > 0
              ? `${visiblePhotoCount} photo${visiblePhotoCount === 1 ? "" : "s"} in recap`
              : "No photos"}
          </span>
        </div>
      )}
      {photoCountLabel ? (
        <span
          data-testid="recap-card-photo-count"
          className="absolute top-2 left-10 mono tab-num"
          style={
            recap.heroImage
              ? {
                  fontSize: 10,
                  letterSpacing: "0.04em",
                  color: "rgba(255,255,255,0.92)",
                  background: "rgba(0,0,0,0.52)",
                  padding: "2px 6px",
                  borderRadius: 6,
                }
              : {
                  fontSize: 10,
                  letterSpacing: "0.04em",
                  color: "var(--spark-text-meta)",
                  background: "var(--spark-surface)",
                  border: "1px solid var(--spark-border)",
                  padding: "2px 6px",
                  borderRadius: 6,
                }
          }
        >
          {photoCountLabel}
        </span>
      ) : null}
      {!(isClient && status.tone === "done") ? (
        <span
          className={`absolute top-2 right-2 chip ${
            status.tone === "attention" ? "chip-orange" : ""
          }`}
          style={
            status.tone === "neutral"
              ? {
                  background: "rgba(var(--spark-ink-rgb),0.06)",
                  border: "1px solid rgba(var(--spark-ink-rgb),0.18)",
                  color: "var(--spark-text-secondary)",
                }
              : status.tone === "done"
                ? {
                    // Reminted chip-lime is off-white outline — unreadable as
                    // "approved" on busy hero photos. Match the green used by
                    // the "Approved by …" meta line under the card title.
                    background: "rgba(var(--spark-ok-rgb),0.92)",
                    border: "1px solid rgba(var(--spark-ok-rgb),1)",
                    color: "var(--spark-on-accent)",
                  }
                : {
                    // Sits on a photo: needs its own solid ground to be
                    // readable in either appearance.
                    background: "var(--spark-surface)",
                    border: "1px solid var(--spark-orange)",
                    color: "var(--spark-orange)",
                  }
          }
        >
          <StatusMorph value={statusText} />
        </span>
      ) : null}
    </div>

    <div className="p-3.5">
      <div className="flex items-baseline justify-between gap-2">
        <p className="font-bold text-sm truncate min-w-0" title={displayTitle}>
          {displayTitle}
        </p>
        <span
          className="mono text-[10px] tab-num shrink-0"
          style={{
            letterSpacing: "0.06em",
            color: "var(--spark-text-meta)",
          }}
        >
          {formatShortEntityCode("R", recap.uuid)}
        </span>
      </div>
      <div className="mt-1 flex items-center justify-between gap-1.5 flex-wrap">
        {displayDate ? (
          <div
            className="flex items-center gap-1.5 text-[11px] font-medium shrink-0 whitespace-nowrap tab-num"
            style={{ color: "var(--spark-text-secondary)" }}
            data-testid="recap-card-event-date"
          >
            <Calendar
              size={12}
              strokeWidth={1.85}
              className="shrink-0 opacity-75"
              aria-hidden
            />
            <span className="mono text-[10px] uppercase tracking-[0.08em] opacity-75">
              {dateKindLabel}
            </span>
            <span aria-hidden className="opacity-50">
              ·
            </span>
            <span className="shrink-0 whitespace-nowrap">{displayDate}</span>
          </div>
        ) : null}
        <span
          data-testid="recap-channel-badge"
          className="inline-flex items-center px-1.5 py-[1px] rounded-[5px] text-[10.5px] font-medium leading-tight shrink-0 whitespace-nowrap"
          style={recapChannelBadgeStyle(channelBadge.tone)}
        >
          {channelBadge.label}
        </span>
      </div>
      {recap.isThirdParty ? (
        <div className="mt-1.5 flex items-center gap-1.5 flex-wrap">
          <ThirdPartyRecapBadge notInTotals={recap.excludeFromAggregates} />
          {recap.storeMappingStatus === "unmatched" ? (
            <span className="chip chip-orange chip-sm">Map store</span>
          ) : recap.storeMappingStatus === "mapped" ? (
            <span className="chip chip-muted chip-sm">Store mapped</span>
          ) : null}
        </div>
      ) : recap.sourceLabel ? (
        <div className="mt-1.5 flex items-center gap-1.5 flex-wrap">
          <RecapSourceBadge label={recap.sourceLabel} />
        </div>
      ) : null}
      <div
        className="text-[11px] mt-1 flex items-center gap-1 min-w-0"
        style={{
          color: "var(--spark-text-meta)",
        }}
      >
        <span className="truncate min-w-0">
          {/* BA FIRST. "Who filed this" is the first thing ops asks of a
              recap, and on a walk-in event there's no retailer, so the line
              used to open with a bare em-dash. Retailer is kept but only when
              it's real. */}
          {baLabel(recap.baName) || "Unattributed"}
          {recap.retailerName && recap.retailerName !== "—" ? (
            <>
              {" · "}
              <button
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  useStoreSheetStore.getState().openStoreSheet({
                    recapId: recap.uuid,
                    storeName: recap.retailerName,
                    fallbackTitle: recap.retailerName,
                  });
                }}
                title={`Open store profile for ${recap.retailerName}`}
                className="relative z-20 underline underline-offset-2 cursor-pointer text-[11px]"
                style={{
                  color: "var(--spark-text-secondary)",
                  background: "none",
                  border: 0,
                  padding: 0,
                }}
              >
                {recap.retailerName}
              </button>
            </>
          ) : (
            ""
          )}
        </span>
        {recap.stateCode ? (
          <span className="shrink-0 whitespace-nowrap">
            {" · "}
            {recap.stateCode}
          </span>
        ) : null}
      </div>
      {!isClient || !approved ? (
        <p
          className="text-[11px] mt-0.5 tab-num truncate"
          style={{
            color: recap.approvalMeta ? "var(--spark-ok-ink)" : "var(--spark-text-meta)",
          }}
          title={recap.approvalMeta ?? completeness}
        >
          {recap.approvalMeta ? recap.approvalMeta : completeness}
        </p>
      ) : null}
      {emptyShell ? (
        <p
          className="text-[12px] mt-1"
          style={{ color: "var(--spark-muted, rgba(var(--spark-ink-rgb),0.5))" }}
        >
          BA clocked out — recap not filed
        </p>
      ) : null}
      {showSla && !emptyShell && recap.date ? <SlaHours since={recap.date} /> : null}
      {!emptyShell && !approved ? (
        <div className="mt-2">
          <RecapReviewFlagBadges flags={reviewFlags} />
          {!isClient && merchandisingSignals && merchandisingSignals.length > 0 ? (
            <div className="mt-1 flex items-center gap-1 flex-wrap">
              <span
                data-testid="recap-merch-signal-pill"
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium"
                title={merchandisingSignals.map((s) => s.label).join(" · ")}
                style={{
                  background: "var(--spark-warn-bg, rgba(217, 119, 6, 0.12))",
                  border: "1px solid var(--spark-warn-border, rgba(217, 119, 6, 0.34))",
                  color: "var(--spark-warn-badge-ink, #b45309)",
                }}
              >
                Shelf signal
              </span>
            </div>
          ) : null}
          <NeedsEyesWhy text={needsEyesWhy} />
        </div>
      ) : null}

      <div
        className="mt-2.5 pt-2.5 flex items-center justify-between gap-2"
        style={{ borderTop: "1px solid var(--spark-border)" }}
      >
        {!emptyShell ? (
          <div className="grid grid-cols-3 gap-2 flex-1 min-w-0">
            {channelStats.map((stat, idx) => (
              <SparkStat
                key={`${stat.label}-${idx}`}
                tone={stat.tone}
                value={stat.value}
                label={stat.label}
              />
            ))}
          </div>
        ) : (
          <span
            className="text-[11px]"
            style={{ color: "var(--spark-text-meta)" }}
          >
            Awaiting recap
          </span>
        )}
        <div
          ref={menuRef}
          className="relative z-20 shrink-0"
          onClick={(e) => e.stopPropagation()}
          onMouseDown={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            className="spark-row-overflow-btn"
            aria-label={`More actions for ${displayTitle}`}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            title="Recap actions"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setMenuOpen((v) => !v);
            }}
          >
            <MoreHorizontal size={15} strokeWidth={1.75} aria-hidden="true" />
          </button>
          {menuOpen ? (
            <div
              role="menu"
              aria-label={`Actions for ${displayTitle}`}
              className="spark-row-overflow-menu absolute right-0 bottom-full mb-1.5 z-40 w-48"
            >
              {onOpenRecap ? (
                <button
                  type="button"
                  role="menuitem"
                  className="spark-row-overflow-item"
                  onClick={(e) => {
                    e.stopPropagation();
                    setMenuOpen(false);
                    onOpenRecap(recap, e);
                  }}
                >
                  Quick peek
                </button>
              ) : null}
              <Link
                to={href}
                role="menuitem"
                className="spark-row-overflow-item"
                onClick={() => setMenuOpen(false)}
              >
                Open recap
              </Link>
              {recap.shareToken ? (
                <button
                  type="button"
                  role="menuitem"
                  className="spark-row-overflow-item"
                  onClick={(e) => {
                    e.stopPropagation();
                    setMenuOpen(false);
                    onShare(recap);
                  }}
                >
                  Share link
                </button>
              ) : null}
              {recap.retailerName && recap.retailerName !== "—" ? (
                <button
                  type="button"
                  role="menuitem"
                  className="spark-row-overflow-item"
                  onClick={(e) => {
                    e.stopPropagation();
                    setMenuOpen(false);
                    useStoreSheetStore.getState().openStoreSheet({
                      recapId: recap.uuid,
                      storeName: recap.retailerName,
                      fallbackTitle: recap.retailerName,
                    });
                  }}
                >
                  Store profile
                </button>
              ) : null}
              {recap.requestUuid && onOpenRequest ? (
                <button
                  type="button"
                  role="menuitem"
                  className="spark-row-overflow-item"
                  onClick={(e) => {
                    e.stopPropagation();
                    setMenuOpen(false);
                    onOpenRequest(recap.requestUuid!);
                  }}
                >
                  Open request {recap.requestShortId ?? ""}
                </button>
              ) : null}
              {onPushToPlan && !emptyShell ? (
                <button
                  type="button"
                  role="menuitem"
                  className="spark-row-overflow-item"
                  onClick={(e) => {
                    e.stopPropagation();
                    setMenuOpen(false);
                    onPushToPlan(recap);
                  }}
                >
                  Push to plan
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  </div>
  );
};

const RECAPS_LIST_SCROLL_KEY_PREFIX = "spark:recaps-list-scroll:v1";
const RECAPS_LIST_SCROLL_TTL_MS = 30 * 60 * 1000;

function buildRecapsScrollStorageKey(
  tenantId: string | null | undefined,
  returnHref: string,
): string {
  return `${RECAPS_LIST_SCROLL_KEY_PREFIX}:${tenantId || "default"}:${returnHref}`;
}

function readRecapsScrollTop(): number {
  if (typeof document === "undefined") return 0;
  const scroller = document.querySelector<HTMLElement>(".spark-main-scroll");
  if (scroller) return scroller.scrollTop;
  return typeof window !== "undefined" ? window.scrollY : 0;
}

function writeRecapsScrollTop(top: number): void {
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

const recapHref = (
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

const reviewRecapPath = (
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

const RecapCompactRow: React.FC<{
  recap: Recap;
  href: string;
  selected: boolean;
  focused: boolean;
  selectMode?: boolean;
  onToggleSelect: () => void;
  forceApproved?: boolean;
  onOpenRecap?: ((recap: Recap, e?: React.MouseEvent) => void) | null;
  needsEyesWhy?: string | null;
}> = ({
  recap,
  href,
  selected,
  focused,
  onToggleSelect,
  forceApproved,
  onOpenRecap,
  needsEyesWhy,
}) => {
  const baLabel = useBaLabel();
  const hoverTimerRef = useRef<number | null>(null);
  useEffect(() => {
    return () => {
      if (hoverTimerRef.current != null) {
        window.clearTimeout(hoverTimerRef.current);
      }
    };
  }, []);
  const emptyShell = recapIsEmptyShell(recap);
  const approved = recap.approved || Boolean(forceApproved);
  const { isClient } = useSparkRole();
  const status = recapRowStatus({
    emptyShell,
    approved,
    sharedAt: recap.sharedAt,
    archivedAt: recap.archivedAt,
    isClient,
  });
  const line = scanRecapLine({
    who: baLabel(recap.baName) || "Unattributed",
    activation: recapActivationFilterLabel(recap.recapType),
    date: formatRecapDisplayDate(recap.eventDate, recap.date),
    status: status.text,
    engagements: recap.engagements,
  });
  return (
    <div
      className="spark-inset-row relative"
      onPointerEnter={() => {
        if (hoverTimerRef.current != null) {
          window.clearTimeout(hoverTimerRef.current);
        }
        hoverTimerRef.current = window.setTimeout(() => {
          hoverTimerRef.current = null;
          void loadRecapQuickPeekSheet().catch(() => {});
          void import("./useQuickPeekPhotos")
            .then((m) =>
              m.prefetchQuickPeekPhotos(recap, {
                includeOps: !isClient && !emptyShell,
              }),
            )
            .catch(() => {});
        }, 120);
      }}
      onPointerLeave={() => {
        if (hoverTimerRef.current != null) {
          window.clearTimeout(hoverTimerRef.current);
          hoverTimerRef.current = null;
        }
      }}
      style={{
        minHeight: 40,
        padding: "8px 12px",
        gap: 8,
        background: focused
          ? "rgba(var(--spark-ink-rgb),0.08)"
          : selected
            ? "var(--spark-selected-bg, rgba(var(--spark-ink-rgb),0.10))"
            : "transparent",
        borderColor: selected || focused ? "var(--spark-text)" : undefined,
        boxShadow: selected
          ? "inset 0 0 0 1.5px var(--spark-text)"
          : focused
            ? "inset 0 0 0 1px var(--spark-text)"
            : undefined,
      }}
    >
      <Link
        to={href}
        onClick={(e) => onOpenRecap?.(recap, e)}
        aria-label={line}
        title={needsEyesWhy ? `${line}. ${needsEyesWhy}` : line}
        className="absolute inset-0 z-[1]"
      />
      <label
        onClick={(e) => e.stopPropagation()}
        className="relative z-10 cursor-pointer shrink-0"
      >
        <input
          type="checkbox"
          checked={selected}
          onChange={onToggleSelect}
          aria-label={`Select ${line}`}
          style={{ accentColor: "var(--spark-lime)", width: 14, height: 14 }}
        />
      </label>
      <p
        className="relative z-10 min-w-0 flex-1 truncate text-[13px] leading-tight"
        style={{ color: "var(--spark-text)" }}
      >
        {line}
      </p>
    </div>
  );
};


type Meta = {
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

type SortKey = RecapSortKey;
type StatusKey =
  | "submitted"
  | "needs_review"
  | "approved"
  | "shared"
  | "archived"
  | "all"
  | "draft";

type RecapsListFetchPolicy =
  | "store-or-network"
  | "store-and-network"
  | "network-only";

const EMPTY_LEGACY_PAGE: RecapsListQueryType["response"] = {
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

const EMPTY_CUSTOM_PAGE: CustomRecapsListQueryType["response"] = {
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

/** Runs RecapsListQuery, or returns an empty stub when this kind is unused. */
const RecapsLegacyGate: React.FC<{
  enabled: boolean;
  variables: RecapsListQueryType["variables"];
  fetchPolicy: RecapsListFetchPolicy;
  fetchKey: number;
  children: (data: RecapsListQueryType["response"]) => ReactNode;
}> = ({ enabled, variables, fetchPolicy, fetchKey, children }) => {
  if (!enabled) return <>{children(EMPTY_LEGACY_PAGE)}</>;
  return (
    <RecapsLegacyLive
      variables={variables}
      fetchPolicy={fetchPolicy}
      fetchKey={fetchKey}
    >
      {children}
    </RecapsLegacyLive>
  );
};

const RecapsLegacyLive: React.FC<{
  variables: RecapsListQueryType["variables"];
  fetchPolicy: RecapsListFetchPolicy;
  fetchKey: number;
  children: (data: RecapsListQueryType["response"]) => ReactNode;
}> = ({ variables, fetchPolicy, fetchKey, children }) => {
  const data = useLazyLoadQuery<RecapsListQueryType>(
    RecapsListQuery,
    variables,
    { fetchPolicy, fetchKey },
  );
  return <>{children(data)}</>;
};

const RecapsKindsBlocking: React.FC<{
  tenantId: string | null;
  refreshKey: number;
  children: (kinds: CachedRecapListKinds) => ReactNode;
}> = ({ tenantId, refreshKey, children }) => {
  const kinds = useLazyLoadQuery<RecapListKindsQueryType>(
    RecapListKindsQuery,
    { tenantId: tenantId || null },
    {
      fetchPolicy: refreshKey === 0 ? "store-or-network" : "network-only",
      fetchKey: refreshKey,
    },
  );
  const resolved: CachedRecapListKinds = {
    hasLegacy: Boolean(kinds.recapListKinds?.hasLegacy),
    hasCustom: Boolean(kinds.recapListKinds?.hasCustom),
  };
  useEffect(() => {
    if (tenantId && kinds.recapListKinds) {
      writeCachedRecapListKinds(tenantId, kinds.recapListKinds);
    }
  }, [tenantId, kinds]);
  return <>{children(resolved)}</>;
};

const RecapsKindsResolver: React.FC<{
  tenantId: string | null;
  refreshKey: number;
  environment: ReturnType<typeof useRelayEnvironment>;
  children: (kinds: CachedRecapListKinds) => ReactNode;
}> = ({ tenantId, refreshKey, environment, children }) => {
  const cached = useMemo(
    () => (refreshKey === 0 ? readCachedRecapListKinds(tenantId) : null),
    [refreshKey, tenantId],
  );
  const [liveOverride, setLiveOverride] = useState<{
    tenantId: string | null;
    kinds: CachedRecapListKinds;
  } | null>(null);

  useEffect(() => {
    if (!cached || !tenantId || refreshKey > 0) return;
    let cancelled = false;
    void fetchQuery<RecapListKindsQueryType>(
      environment,
      RecapListKindsQuery,
      { tenantId },
      { fetchPolicy: "store-or-network" },
    )
      .toPromise()
      .then((res) => {
        if (cancelled || !res?.recapListKinds) return;
        const next: CachedRecapListKinds = {
          hasLegacy: Boolean(res.recapListKinds.hasLegacy),
          hasCustom: Boolean(res.recapListKinds.hasCustom),
        };
        writeCachedRecapListKinds(tenantId, next);
        if (
          next.hasLegacy !== cached.hasLegacy ||
          next.hasCustom !== cached.hasCustom
        ) {
          setLiveOverride({ tenantId, kinds: next });
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [cached, environment, refreshKey, tenantId]);

  if (cached) {
    const active =
      liveOverride && liveOverride.tenantId === tenantId
        ? liveOverride.kinds
        : cached;
    return <>{children(active)}</>;
  }
  return (
    <RecapsKindsBlocking tenantId={tenantId} refreshKey={refreshKey}>
      {children}
    </RecapsKindsBlocking>
  );
};
/** Runs CustomRecapsListQuery, or empty stub when this kind is unused. */
const RecapsCustomGate: React.FC<{
  enabled: boolean;
  variables: CustomRecapsListQueryType["variables"];
  fetchPolicy: RecapsListFetchPolicy;
  fetchKey: number;
  children: (data: CustomRecapsListQueryType["response"]) => ReactNode;
}> = ({ enabled, variables, fetchPolicy, fetchKey, children }) => {
  if (!enabled) return <>{children(EMPTY_CUSTOM_PAGE)}</>;
  return (
    <RecapsCustomLive
      variables={variables}
      fetchPolicy={fetchPolicy}
      fetchKey={fetchKey}
    >
      {children}
    </RecapsCustomLive>
  );
};

const RecapsCustomLive: React.FC<{
  variables: CustomRecapsListQueryType["variables"];
  fetchPolicy: RecapsListFetchPolicy;
  fetchKey: number;
  children: (data: CustomRecapsListQueryType["response"]) => ReactNode;
}> = ({ variables, fetchPolicy, fetchKey, children }) => {
  const data = useLazyLoadQuery<CustomRecapsListQueryType>(
    CustomRecapsListQuery,
    variables,
    { fetchPolicy, fetchKey },
  );
  return <>{children(data)}</>;
};

const RecapsListInner: React.FC<{
  search: string;
  retailerFilter: string;
  stateFilter: string;
  rmmFilter: string;
  // Typed BA name. Empty = no filter. Pushed server-side as
  // `ambassadorName` (contains-match on linked BA + external write-in).
  baName: string;
  statusFilter: StatusKey;
  activationFilter: RecapActivationFilter;
  // Inclusive ISO yyyy-mm-dd bounds; empty string = no bound on that
  // side. Filter strips at the day level — recap dates are stored as
  // yyyy-mm-dd or yyyy-mm-ddTHH:MM:SS so a lexicographic compare on
  // the first 10 chars is correct here.
  dateFrom: string;
  dateTo: string;
  sortKey: SortKey;
  onMeta: (m: Meta) => void;
  onVisibleRecapsChange?: (recaps: Recap[]) => void;
  /** Pre-triage Needs-review set — triage queries must not depend on the filtered list. */
  onTriageBaseRecapsChange?: (recaps: Recap[]) => void;
  // Campaign Report multi-select. The Set lives in the parent so
  // selections survive filter changes; the content view just renders
  // checkboxes against it and reports toggles back up.
  selectedIds: Set<string>;
  onToggleSelected: (id: string) => void;
  selectMode: boolean;
  queueEmpty: boolean;
  filterChips: { key: string; label: string }[];
  onClearFilters: () => void;
  justApprovedIds: Set<string>;
  refreshKey: number;
  density: "cards" | "compact";
  focusedId: string | null;
  needsStoreMap: boolean;
  targetPage: number;
  onPageChange: (page: number) => void;
  returnFilters?: RecapListReturnFilters | null;
  onOpenRecap?: ((recap: Recap, e?: React.MouseEvent) => void) | null;
  reviewFlagsById?: Map<string, ReviewFlagSummary[]>;
  triageFilter?: RecapTriageFilter;
  triageReasonBucket?: TriageReasonBucket;
  triageById?: Map<string, RecapTriageSummary>;
  merchSignalsById?: Map<string, RecapMerchandisingSignal[]>;
  unlistedSkusOnly?: boolean;
}> = ({ search, retailerFilter, stateFilter, rmmFilter, baName, statusFilter, activationFilter, dateFrom, dateTo, sortKey, onMeta, onVisibleRecapsChange, onTriageBaseRecapsChange, selectedIds, onToggleSelected, selectMode, queueEmpty, filterChips, onClearFilters, justApprovedIds, refreshKey, density, focusedId, needsStoreMap, targetPage, onPageChange, returnFilters, onOpenRecap, reviewFlagsById, triageFilter = "all", triageReasonBucket = "all", triageById, merchSignalsById, unlistedSkusOnly = false }) => {
  const { tenantId } = useAuthStore();
  // Client view (an Ignite admin toggled into client mode, or a genuine
  // client login) must NOT see unapproved drafts — only approved recaps.
  // We ask the server for approved-only by passing `approved: true` in
  // the filters when in client mode. The admin/RMM view passes no
  // `approved` filter so it still sees drafts. The backend independently
  // forces approved-only for genuine client logins, so this is the
  // belt-and-suspenders frontend half for the admin-side "Client view"
  // toggle (which the server can't distinguish from a normal admin).
  const { isClient } = useSparkRole();
  const pipeline = statusFilter === "draft" ? "needs_review" : statusFilter;
  const searchQ = search.trim() || null;
  const [baNameQuery, setBaNameQuery] = useState(baName.trim());
  // The recap whose Share modal is open (null = closed). Held here so
  // both the cards grid and the compact list can raise it.
  const [shareTarget, setShareTarget] = useState<Recap | null>(null);
  useEffect(() => {
    const t = window.setTimeout(() => setBaNameQuery(baName.trim()), 250);
    return () => window.clearTimeout(t);
  }, [baName]);
  // Date bounds, type, status etc. all go server-side so a bounded page
  // still surfaces older / narrower matches; the client-side pass below
  // is belt-and-suspenders (and handles undated rows).
  const listFilters = useMemo(
    () =>
      tenantId
        ? recapListServerFilters({
            tenantId,
            isClient,
            statusFilter,
            rmmFilter,
            baName: baNameQuery,
            retailerFilter,
            stateFilter,
            dateFrom,
            dateTo,
            activationFilter,
          })
        : null,
    [
      tenantId,
      isClient,
      statusFilter,
      rmmFilter,
      baNameQuery,
      retailerFilter,
      stateFilter,
      dateFrom,
      dateTo,
      activationFilter,
    ],
  );
  const customListFilters = useMemo(
    () =>
      listFilters
        ? { ...listFilters, needsStoreMap: needsStoreMap || null }
        : null,
    [listFilters, needsStoreMap],
  );
  const unifiedPage1 = unifiedRecapsPageVariables(null);
  const environment = useRelayEnvironment();
  const listFetchPolicy: RecapsListFetchPolicy =
    refreshKey === 0 ? "store-or-network" : "network-only";

  const legacyVars = {
    first: unifiedPage1.legacy.first,
    after: unifiedPage1.legacy.after,
    q: searchQ,
    filters: listFilters,
  };
  const customVars = {
    first: unifiedPage1.custom.first,
    after: unifiedPage1.custom.after,
    q: searchQ,
    filters: customListFilters,
  };
  const fetchedRest = {
    search,
    retailerFilter,
    stateFilter,
    rmmFilter,
    baName,
    baNameQuery,
    statusFilter,
    activationFilter,
    dateFrom,
    dateTo,
    sortKey,
    onMeta,
    onVisibleRecapsChange,
    onTriageBaseRecapsChange,
    selectedIds,
    onToggleSelected,
    selectMode,
    queueEmpty,
    filterChips,
    onClearFilters,
    justApprovedIds,
    refreshKey,
    density,
    focusedId,
    needsStoreMap,
    searchQ,
    listFilters,
    customListFilters,
    pipeline,
    isClient,
    tenantId,
    environment,
    shareTarget,
    setShareTarget,
    targetPage,
    onPageChange,
    returnFilters,
    onOpenRecap,
    reviewFlagsById,
    triageFilter,
    triageReasonBucket,
    triageById,
    merchSignalsById,
    unlistedSkusOnly,
  } as const;

  return (
    <RecapsKindsResolver
      tenantId={tenantId || null}
      refreshKey={refreshKey}
      environment={environment}
    >
      {({ hasLegacy: enableLegacy, hasCustom: enableCustom }) => {
        // Mount both page queries in one component when both kinds exist so
        // they suspend/fetch in parallel (nested gates would waterfall).
        if (enableLegacy && enableCustom) {
          return (
            <RecapsBothLive
              legacyVariables={legacyVars}
              customVariables={customVars}
              fetchPolicy={listFetchPolicy}
              fetchKey={refreshKey}
              {...fetchedRest}
            />
          );
        }
        if (enableLegacy) {
          return (
            <RecapsLegacyGate
              enabled
              variables={legacyVars}
              fetchPolicy={listFetchPolicy}
              fetchKey={refreshKey}
            >
              {(data) => (
                <RecapsListFetched
                  data={data}
                  customData={EMPTY_CUSTOM_PAGE}
                  enableLegacy
                  enableCustom={false}
                  {...fetchedRest}
                />
              )}
            </RecapsLegacyGate>
          );
        }
        if (enableCustom) {
          return (
            <RecapsCustomGate
              enabled
              variables={customVars}
              fetchPolicy={listFetchPolicy}
              fetchKey={refreshKey}
            >
              {(customData) => (
                <RecapsListFetched
                  data={EMPTY_LEGACY_PAGE}
                  customData={customData}
                  enableLegacy={false}
                  enableCustom
                  {...fetchedRest}
                />
              )}
            </RecapsCustomGate>
          );
        }
        return (
          <RecapsListFetched
            data={EMPTY_LEGACY_PAGE}
            customData={EMPTY_CUSTOM_PAGE}
            enableLegacy={false}
            enableCustom={false}
            {...fetchedRest}
          />
        );
      }}
    </RecapsKindsResolver>
  );
};

const RecapsBothContent: React.FC<{
  legacyRef: PreloadedQuery<RecapsListQueryType>;
  customRef: PreloadedQuery<CustomRecapsListQueryType>;
  search: string;
  retailerFilter: string;
  stateFilter: string;
  rmmFilter: string;
  baName: string;
  baNameQuery: string;
  statusFilter: StatusKey;
  activationFilter: RecapActivationFilter;
  dateFrom: string;
  dateTo: string;
  sortKey: SortKey;
  onMeta: (m: Meta) => void;
  onVisibleRecapsChange?: (recaps: Recap[]) => void;
  onTriageBaseRecapsChange?: (recaps: Recap[]) => void;
  selectedIds: Set<string>;
  onToggleSelected: (id: string) => void;
  selectMode: boolean;
  queueEmpty: boolean;
  filterChips: { key: string; label: string }[];
  onClearFilters: () => void;
  justApprovedIds: Set<string>;
  refreshKey: number;
  density: "cards" | "compact";
  focusedId: string | null;
  needsStoreMap: boolean;
  searchQ: string | null;
  listFilters: RecapsListQueryType["variables"]["filters"];
  customListFilters: CustomRecapsListQueryType["variables"]["filters"];
  pipeline: StatusKey;
  isClient: boolean;
  tenantId: string | null | undefined;
  environment: ReturnType<typeof useRelayEnvironment>;
  shareTarget: Recap | null;
  setShareTarget: Dispatch<SetStateAction<Recap | null>>;
  targetPage: number;
  onPageChange: (page: number) => void;
  returnFilters?: RecapListReturnFilters | null;
  onOpenRecap?: ((recap: Recap, e?: React.MouseEvent) => void) | null;
  reviewFlagsById?: Map<string, ReviewFlagSummary[]>;
  triageFilter?: RecapTriageFilter;
  triageReasonBucket?: TriageReasonBucket;
  triageById?: Map<string, RecapTriageSummary>;
  merchSignalsById?: Map<string, RecapMerchandisingSignal[]>;
  unlistedSkusOnly?: boolean;
}> = ({ legacyRef, customRef, ...rest }) => {
  const data = usePreloadedQuery<RecapsListQueryType>(
    RecapsListQuery,
    legacyRef,
  );
  const customData = usePreloadedQuery<CustomRecapsListQueryType>(
    CustomRecapsListQuery,
    customRef,
  );
  return (
    <RecapsListFetched
      data={data}
      customData={customData}
      enableLegacy
      enableCustom
      {...rest}
    />
  );
};

const RecapsBothLive: React.FC<{
  legacyVariables: RecapsListQueryType["variables"];
  customVariables: CustomRecapsListQueryType["variables"];
  fetchPolicy: RecapsListFetchPolicy;
  fetchKey: number;
  search: string;
  retailerFilter: string;
  stateFilter: string;
  rmmFilter: string;
  baName: string;
  baNameQuery: string;
  statusFilter: StatusKey;
  activationFilter: RecapActivationFilter;
  dateFrom: string;
  dateTo: string;
  sortKey: SortKey;
  onMeta: (m: Meta) => void;
  onVisibleRecapsChange?: (recaps: Recap[]) => void;
  onTriageBaseRecapsChange?: (recaps: Recap[]) => void;
  selectedIds: Set<string>;
  onToggleSelected: (id: string) => void;
  selectMode: boolean;
  queueEmpty: boolean;
  filterChips: { key: string; label: string }[];
  onClearFilters: () => void;
  justApprovedIds: Set<string>;
  refreshKey: number;
  density: "cards" | "compact";
  focusedId: string | null;
  needsStoreMap: boolean;
  searchQ: string | null;
  listFilters: RecapsListQueryType["variables"]["filters"];
  customListFilters: CustomRecapsListQueryType["variables"]["filters"];
  pipeline: StatusKey;
  isClient: boolean;
  tenantId: string | null | undefined;
  environment: ReturnType<typeof useRelayEnvironment>;
  shareTarget: Recap | null;
  setShareTarget: Dispatch<SetStateAction<Recap | null>>;
  targetPage: number;
  onPageChange: (page: number) => void;
  returnFilters?: RecapListReturnFilters | null;
  onOpenRecap?: ((recap: Recap, e?: React.MouseEvent) => void) | null;
  reviewFlagsById?: Map<string, ReviewFlagSummary[]>;
  triageFilter?: RecapTriageFilter;
  triageReasonBucket?: TriageReasonBucket;
  triageById?: Map<string, RecapTriageSummary>;
  merchSignalsById?: Map<string, RecapMerchandisingSignal[]>;
  unlistedSkusOnly?: boolean;
}> = ({ legacyVariables, customVariables, fetchPolicy, fetchKey, ...rest }) => {
  // Fire both legacy + custom page queries in parallel via useQueryLoader so
  // the first query suspending never blocks the second request from starting.
  const [legacyRef, loadLegacy] =
    useQueryLoader<RecapsListQueryType>(RecapsListQuery);
  const [customRef, loadCustom] =
    useQueryLoader<CustomRecapsListQueryType>(CustomRecapsListQuery);
  const legacyKey = JSON.stringify(legacyVariables);
  const customKey = JSON.stringify(customVariables);

  useEffect(() => {
    loadLegacy(legacyVariables, { fetchPolicy });
    loadCustom(customVariables, { fetchPolicy });
    // legacyKey / customKey cover deep variable equality cleanly.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [legacyKey, customKey, fetchPolicy, fetchKey, loadLegacy, loadCustom]);

  if (!legacyRef || !customRef) {
    return <RecapsCardGridSkeleton />;
  }
  return (
    <RecapsBothContent
      legacyRef={legacyRef}
      customRef={customRef}
      {...rest}
    />
  );
};

const RecapsListFetched: React.FC<{
  data: RecapsListQueryType["response"];
  customData: CustomRecapsListQueryType["response"];
  enableLegacy: boolean;
  enableCustom: boolean;
  search: string;
  retailerFilter: string;
  stateFilter: string;
  rmmFilter: string;
  baName: string;
  baNameQuery: string;
  statusFilter: StatusKey;
  activationFilter: RecapActivationFilter;
  dateFrom: string;
  dateTo: string;
  sortKey: SortKey;
  onMeta: (m: Meta) => void;
  onVisibleRecapsChange?: (recaps: Recap[]) => void;
  onTriageBaseRecapsChange?: (recaps: Recap[]) => void;
  selectedIds: Set<string>;
  onToggleSelected: (id: string) => void;
  selectMode: boolean;
  queueEmpty: boolean;
  filterChips: { key: string; label: string }[];
  onClearFilters: () => void;
  justApprovedIds: Set<string>;
  refreshKey: number;
  density: "cards" | "compact";
  focusedId: string | null;
  needsStoreMap: boolean;
  searchQ: string | null;
  listFilters: RecapsListQueryType["variables"]["filters"];
  customListFilters: CustomRecapsListQueryType["variables"]["filters"];
  pipeline: StatusKey;
  isClient: boolean;
  tenantId: string | null | undefined;
  environment: ReturnType<typeof useRelayEnvironment>;
  shareTarget: Recap | null;
  setShareTarget: Dispatch<SetStateAction<Recap | null>>;
  targetPage: number;
  onPageChange: (page: number) => void;
  returnFilters?: RecapListReturnFilters | null;
  onOpenRecap?: ((recap: Recap, e?: React.MouseEvent) => void) | null;
  reviewFlagsById?: Map<string, ReviewFlagSummary[]>;
  triageFilter?: RecapTriageFilter;
  triageReasonBucket?: TriageReasonBucket;
  triageById?: Map<string, RecapTriageSummary>;
  merchSignalsById?: Map<string, RecapMerchandisingSignal[]>;
  unlistedSkusOnly?: boolean;
}> = ({
  data,
  customData,
  enableLegacy,
  enableCustom,
  search,
  retailerFilter,
  stateFilter,
  rmmFilter,
  baName,
  baNameQuery,
  statusFilter,
  activationFilter,
  dateFrom,
  dateTo,
  sortKey,
  onMeta,
  onVisibleRecapsChange,
  onTriageBaseRecapsChange,
  selectedIds,
  onToggleSelected,
  selectMode,
  queueEmpty,
  filterChips,
  onClearFilters,
  justApprovedIds,
  refreshKey,
  density,
  focusedId,
  needsStoreMap,
  searchQ,
  listFilters,
  customListFilters,
  pipeline,
  isClient,
  tenantId,
  environment,
  shareTarget,
  setShareTarget,
  targetPage,
  onPageChange,
  returnFilters,
  onOpenRecap,
  reviewFlagsById,
  triageFilter = "all",
  triageReasonBucket = "all",
  triageById,
  merchSignalsById,
  unlistedSkusOnly = false,
}) => {
  const territoryScope = useActiveTerritoryScope();
  const navigate = useNavigate();
  const { tenantSlug, tenantMeta } = useAuthStore();
  const brandDisplayName = useMemo(
    () => tenantDisplayName(tenantMeta?.requestUrlName, tenantSlug) || null,
    [tenantMeta?.requestUrlName, tenantSlug],
  );
  const plansOn = !isClient && isTorchTenant(tenantSlug, tenantMeta?.requestUrlName);
  const [planTarget, setPlanTarget] = useState<Recap | null>(null);

  const page1Legacy = useMemo(
    () => recapsFromConnection(data?.recaps?.edges, mapLegacyRecap),
    [data],
  );
  const page1Custom = useMemo(
    () => recapsFromConnection(customData?.customRecaps?.edges, mapCustomRecap),
    [customData],
  );

  const [extraLegacy, setExtraLegacy] = useState<Recap[]>([]);
  const [extraCustom, setExtraCustom] = useState<Recap[]>([]);
  const [legacyAfter, setLegacyAfter] = useState<string | null>(null);
  const [customAfter, setCustomAfter] = useState<string | null>(null);
  const [legacyHasMore, setLegacyHasMore] = useState(false);
  const [customHasMore, setCustomHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadMoreError, setLoadMoreError] = useState<string | null>(null);
  const [loadedPages, setLoadedPages] = useState(1);
  const loadingMoreRef = useRef(false);
  const loadMoreSentinelRef = useRef<HTMLDivElement | null>(null);
  // DOM window (see recapsListPagination): render only the first N filtered
  // rows; fetch/queue/selection/exports keep using the full filtered set.
  const [visibleCount, setVisibleCount] = useState(RECAPS_DOM_WINDOW_SIZE);
  const windowSentinelRef = useRef<HTMLDivElement | null>(null);

  const firstPageKey = [
    refreshKey,
    tenantId ?? "",
    rmmFilter,
    baNameQuery,
    dateFrom,
    dateTo,
    statusFilter,
    activationFilter,
    retailerFilter,
    stateFilter,
    search,
  ].join("|");

  useEffect(() => {
    setExtraLegacy([]);
    setExtraCustom([]);
    setLoadMoreError(null);
    setLoadingMore(false);
    setLoadedPages(1);
    setVisibleCount(RECAPS_DOM_WINDOW_SIZE);
    loadingMoreRef.current = false;
  }, [firstPageKey]);

  // Sorting reorders the same rows — restart the window so the top is shown.
  useEffect(() => {
    setVisibleCount(RECAPS_DOM_WINDOW_SIZE);
  }, [sortKey]);

  useEffect(() => {
    if (extraLegacy.length > 0) return;
    setLegacyAfter(data?.recaps?.pageInfo?.endCursor ?? null);
    setLegacyHasMore(Boolean(data?.recaps?.pageInfo?.hasNextPage));
  }, [data, extraLegacy.length]);

  useEffect(() => {
    if (extraCustom.length > 0) return;
    setCustomAfter(customData?.customRecaps?.pageInfo?.endCursor ?? null);
    setCustomHasMore(Boolean(customData?.customRecaps?.pageInfo?.hasNextPage));
  }, [customData, extraCustom.length]);

  const recaps: Recap[] = useMemo(() => {
    return [...page1Legacy, ...extraLegacy, ...page1Custom, ...extraCustom].sort(
      (a, b) => {
        const aT = a.date ? new Date(a.date).getTime() : 0;
        const bT = b.date ? new Date(b.date).getTime() : 0;
        return bT - aT;
      },
    );
  }, [page1Legacy, extraLegacy, page1Custom, extraCustom]);

  const loadMore = useCallback(async () => {
    if (loadingMoreRef.current) return;
    const plan = planUnifiedRecapsLoadMore({
      enableLegacy,
      enableCustom,
      legacyHasMore,
      customHasMore,
      legacyAfter,
      customAfter,
    });
    if (!plan.hasMore) return;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    setLoadMoreError(null);
    try {
      const { legacy: legacyPage, custom: customPage } =
        await fetchUnifiedRecapsFromPlan(environment, plan, {
          q: searchQ,
          legacyFilters: listFilters,
          customFilters: customListFilters,
          fetchPolicy: "network-only",
        });
      if (legacyPage?.recaps) {
        setExtraLegacy((prev) =>
          appendUniqueByUuid(
            prev,
            recapsFromConnection(legacyPage.recaps.edges, mapLegacyRecap),
          ),
        );
        setLegacyAfter(legacyPage.recaps.pageInfo.endCursor ?? null);
        setLegacyHasMore(Boolean(legacyPage.recaps.pageInfo.hasNextPage));
      }
      if (customPage?.customRecaps) {
        setExtraCustom((prev) =>
          appendUniqueByUuid(
            prev,
            recapsFromConnection(
              customPage.customRecaps.edges,
              mapCustomRecap,
            ),
          ),
        );
        setCustomAfter(customPage.customRecaps.pageInfo.endCursor ?? null);
        setCustomHasMore(
          Boolean(customPage.customRecaps.pageInfo.hasNextPage),
        );
      }
      setLoadedPages((prev) => {
        const nextPage = prev + 1;
        if (nextPage > targetPage) onPageChange(nextPage);
        return nextPage;
      });
    } catch (err) {
      const message =
        err instanceof Error && err.message
          ? err.message
          : "Failed to fetch";
      setLoadMoreError(message);
    } finally {
      loadingMoreRef.current = false;
      setLoadingMore(false);
    }
  }, [
    environment,
    enableLegacy,
    enableCustom,
    legacyHasMore,
    customHasMore,
    legacyAfter,
    customAfter,
    searchQ,
    listFilters,
    customListFilters,
    targetPage,
    onPageChange,
  ]);

  const retailers = useMemo(
    () =>
      Array.from(
        new Set(recaps.map((r) => r.retailerName).filter(Boolean)),
      ).sort(),
    [recaps],
  );
  const states = useMemo(
    () =>
      Array.from(
        new Set(recaps.map((r) => r.stateCode).filter(Boolean) as string[]),
      ).sort(),
    [recaps],
  );

  const baNames = useMemo(
    () =>
      Array.from(
        new Set(recaps.map((r) => r.baName).filter(Boolean)),
      ).sort((a, b) => a.localeCompare(b)),
    [recaps],
  );

  // Pre-triage match (search/status/dates/…). Triage queries must use this
  // set — not the Clean/Needs Eyes-filtered display — or the filter oscillates.
  const triageBase = useMemo(() => {
    const q = search.toLowerCase().trim();
    return recaps.filter((r) => {
      const matchQ =
        !q ||
        r.name.toLowerCase().includes(q) ||
        r.retailerName.toLowerCase().includes(q) ||
        (r.requestShortId?.toLowerCase().includes(q) ?? false);
      const matchR =
        retailerFilter === "all" || r.retailerName === retailerFilter;
      const matchS = stateFilter === "all" || r.stateCode === stateFilter;
      const matchBa = recapMatchesBaName(baName, r.baName);
      const matchStatus = recapMatchesPipeline({
        isClient,
        pipeline,
        approved: r.approved,
        sharedAt: r.sharedAt,
        archivedAt: r.archivedAt,
        justApproved: justApprovedIds.has(r.id),
        emptyShell: recapIsEmptyShell(r),
      });
      const matchActivation = recapMatchesActivationFilter(
        r.recapType,
        activationFilter,
      );
      // Date range: compare on the yyyy-mm-dd prefix. Each bound is
      // inclusive — `dateFrom` = "2026-05-01" passes recaps from May 1
      // onwards, `dateTo` = "2026-05-31" passes recaps up to and
      // including May 31. Empty string on either bound = no limit
      // on that side. Recaps with no date pass when both bounds are
      // empty and fail otherwise (so a narrowed range doesn't show
      // undated rows that would distort budget reconciliation totals).
      const recapDay = (r.date || "").slice(0, 10);
      const matchDate =
        (!dateFrom && !dateTo) ||
        (recapDay !== "" &&
          (!dateFrom || recapDay >= dateFrom) &&
          (!dateTo || recapDay <= dateTo));
      const matchMap =
        !needsStoreMap ||
        (r.isThirdParty && r.storeMappingStatus === "unmatched");
      const matchTerritory = matchesTerritoryScope(territoryScope, {
        stateCode: r.stateCode,
        retailer: r.retailerName,
        storeLabel: r.name,
      });
      return (
        matchQ &&
        matchR &&
        matchS &&
        matchBa &&
        matchStatus &&
        matchActivation &&
        matchDate &&
        matchMap &&
        matchTerritory
      );
    });
  }, [recaps, search, retailerFilter, stateFilter, baName, activationFilter, dateFrom, dateTo, justApprovedIds, isClient, pipeline, needsStoreMap, territoryScope]);

  const filtered = useMemo(() => {
    // Admin-only Clean / Needs Eyes. Until any triage rows land, keep the
    // full base set (loading). Once the map has data, only explicit labels
    // match — missing/pending never default to Clean.
    const triageReady = Boolean(triageById && triageById.size > 0);
    let matched =
      isClient || triageFilter === "all" || !triageReady
        ? triageBase
        : triageBase.filter((r) =>
            recapMatchesTriageFilter(
              triageFilter,
              resolvedRecapTriageLabel(triageById, r.id),
            ),
          );

    if (
      !isClient &&
      triageFilter === "needs_eyes" &&
      triageReasonBucket !== "all" &&
      triageReady
    ) {
      matched = matched.filter((r) =>
        recapTriageReasonBuckets(
          r,
          triageById?.get(r.id)?.reasons,
          reviewFlagsById?.get(r.id),
        ).has(triageReasonBucket),
      );
    }

    if (!isClient && unlistedSkusOnly && reviewFlagsById && reviewFlagsById.size > 0) {
      matched = matched.filter((r) =>
        (reviewFlagsById.get(r.id) ?? []).some(
          (f) => f.code === "out_of_template_skus",
        ),
      );
    }

    // Sort strictly by the user's selected sortKey so async triage loads never
    // reshuffle cards out of event-date order. Needs Eyes sorting is opt-in.
    return sortRecapItems(matched, {
      sortKey,
      triageById,
      allowTriageSort:
        !isClient &&
        (pipeline === "needs_review" || pipeline === "draft") &&
        triageFilter === "all",
    });
  }, [triageBase, sortKey, isClient, pipeline, triageFilter, triageReasonBucket, triageById, unlistedSkusOnly, reviewFlagsById]);

  // `filtered` is the display set (may be triage-narrowed). `triageBase`
  // feeds staff triage queries so Clean filter never shrinks the fetch set.
  const displayed = filtered;
  const windowed = filtered.slice(0, visibleCount);
  const canExpandWindow = windowed.length < filtered.length;
  const expandWindow = useCallback(
    () => setVisibleCount((c) => expandDomWindow(c, filtered.length)),
    [filtered.length],
  );

  // Keyboard focus (j/k in the parent) can land past the window — grow to it.
  useEffect(() => {
    if (!focusedId) return;
    const idx = filtered.findIndex((r) => r.uuid === focusedId);
    if (idx >= 0) {
      setVisibleCount((c) => domWindowForIndex(c, idx, filtered.length));
    }
  }, [focusedId, filtered]);

  // Auto-grow the window as its sentinel nears the viewport. The fetch
  // sentinel below only mounts once the window covers all filtered rows,
  // so scrolling expands DOM first, then fetches the next server page.
  useEffect(() => {
    if (!canExpandWindow) return;
    const el = windowSentinelRef.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) expandWindow();
      },
      { rootMargin: "240px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [canExpandWindow, expandWindow, windowed.length]);

  const hasMore = legacyHasMore || customHasMore;

  useEffect(() => {
    if (targetPage <= loadedPages) return;
    if (!hasMore || loadingMore || loadMoreError) return;
    void loadMore();
  }, [targetPage, loadedPages, hasMore, loadingMore, loadMoreError, loadMore]);

  useEffect(() => {
    if (!hasMore || loadingMore || loadMoreError) return;
    const el = loadMoreSentinelRef.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) void loadMore();
      },
      { rootMargin: "240px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [hasMore, loadingMore, loadMoreError, loadMore, recaps.length]);

  useEffect(() => {
    const counted = aggregateRows(recaps);
    const totalConsumers = counted.reduce((s, r) => s + (r.engagements ?? 0), 0);
    const totalProducts = counted.reduce((s, r) => s + (r.productsSold ?? 0), 0);
    const conversion = sumConversionBases(recaps);
    onMeta({
      retailers,
      states,
      baNames,
      total:
        (data?.recaps?.totalCount ?? 0) +
        (customData?.customRecaps?.totalCount ?? 0),
      filteredTotal: filtered.length,
      loaded: recaps.length,
      hasMore,
      loadingMore,
      loadMoreError,
      totalConsumers,
      totalProducts,
      conversionConsumers: conversion.engagements,
      conversionProducts: conversion.sold,
      conversionDryDemos: conversion.dryDemos,
      notInTotals: recaps.length - counted.length,
    });
  }, [
    retailers,
    states,
    baNames,
    data?.recaps?.totalCount,
    customData?.customRecaps?.totalCount,
    recaps,
    filtered.length,
    hasMore,
    loadingMore,
    loadMoreError,
    onMeta,
  ]);

  // Bubble the currently-visible (painted) recaps up so the outer page
  // can wire them to the CSV / TSV export buttons — the "Copy N" label
  // then matches what's on screen.
  useEffect(() => {
    if (onVisibleRecapsChange) onVisibleRecapsChange(displayed);
  }, [displayed, onVisibleRecapsChange]);

  useEffect(() => {
    if (onTriageBaseRecapsChange) onTriageBaseRecapsChange(triageBase);
  }, [triageBase, onTriageBaseRecapsChange]);

  const listFooter = (
    <div className="flex flex-col items-center gap-2 py-4">
      {canExpandWindow ? (
        <>
          <div ref={windowSentinelRef} className="h-8 w-full" />
          <button
            type="button"
            onClick={expandWindow}
            className="px-4 py-2 rounded-xl text-sm font-semibold"
            style={{
              background: "transparent",
              color: "var(--spark-text)",
              border: "1px solid var(--spark-border)",
            }}
          >
            Show more recaps ({windowed.length} of {filtered.length} loaded)
          </button>
        </>
      ) : hasMore && !loadMoreError ? (
        <div ref={loadMoreSentinelRef} className="h-8 w-full" />
      ) : null}
      {loadingMore ? (
        <p
          className="mono text-[10px]"
          style={{
            letterSpacing: "0.16em",
            color: "var(--spark-muted, rgba(var(--spark-ink-rgb),0.5))",
          }}
        >
          Loading more recaps…
        </p>
      ) : null}
      {loadMoreError ? (
        <div className="spark-card p-4 text-center max-w-md">
          <p className="text-sm" style={{ color: "var(--spark-text)" }}>
            Couldn’t load more recaps. The {recaps.length} already on
            screen are still here.
          </p>
          <p
            className="mono text-[11px] mt-2 break-words"
            style={{ color: "var(--spark-faint, rgba(var(--spark-ink-rgb),0.38))" }}
          >
            {loadMoreError.slice(0, 300)}
          </p>
          <button
            type="button"
            onClick={() => void loadMore()}
            className="mt-3 px-4 py-2 rounded-xl text-sm font-semibold"
            style={{ background: "var(--spark-lime)", color: "var(--spark-on-accent)" }}
          >
            Try again
          </button>
        </div>
      ) : null}
    </div>
  );

  if (filtered.length === 0) {
    const emptyKind = recapEmptyKind({ isClient, queueEmpty, filterChips });
    return (
      <>
      <div
        className="spark-card p-8 text-center text-sm"
        style={{ color: "var(--spark-muted, rgba(var(--spark-ink-rgb),0.5))" }}
      >
        {emptyKind === "queue" ? (
          <>
            <SparkIllustration kind="inbox-zero" size="md" className="mx-auto mb-3" />
            <p className="display text-2xl font-bold" style={{ color: "var(--spark-text)" }}>
              You’re caught up.
            </p>
            <p className="mt-2">
              No filed recaps need review in the last 30 days. Empty
              clock-out stubs stay under{" "}
              <span className="font-semibold">Submitted</span>.
            </p>
          </>
        ) : emptyKind === "window" ? (
          <div className="text-center max-w-lg mx-auto">
            <SparkIllustration kind="photos" size="md" className="mx-auto mb-3" />
            <p className="display text-2xl font-bold" style={{ color: "var(--spark-text)" }}>
              No approved recaps in this window.
            </p>
            <p className="mt-2">
              Approved recaps from the last 30 days will show here.
            </p>
          </div>
        ) : (
          <div className="text-center max-w-lg mx-auto">
            <SparkIllustration kind="photos" size="sm" className="mx-auto mb-3" />
            <p className="display text-2xl font-bold" style={{ color: "var(--spark-text)" }}>
              Nothing in this view.
            </p>
            <p className="mt-2">
              These filters emptied the list. Clear one, or clear all.
            </p>
            {filterChips.length > 0 && (
              <div className="flex flex-wrap gap-2 mt-4">
                {filterChips.map((chip) => (
                  <span
                    key={chip.key}
                    className="mono text-[10px] px-2.5 py-1.5 rounded-full"
                    style={{
                      letterSpacing: "0.12em",
                      color: "var(--spark-ok-ink)",
                      background: "rgba(var(--spark-ok-rgb),0.10)",
                      border: "1px solid rgba(var(--spark-ok-rgb),0.28)",
                    }}
                  >
                    {chip.label}
                  </span>
                ))}
                <button
                  type="button"
                  onClick={onClearFilters}
                  className="mono text-[10px] px-2.5 py-1.5 rounded-full font-semibold"
                  style={{
                    letterSpacing: "0.12em",
                    color: "var(--spark-on-accent)",
                    background: "var(--spark-lime)",
                    border: "none",
                  }}
                >
                  Clear all
                </button>
              </div>
            )}
          </div>
        )}
      </div>
      {listFooter}
      </>
    );
  }

  if (density === "compact") {
    return (
      <>
      <div>
        <p className="spark-inset-label">Recaps</p>
        <div className="spark-inset-group">
          {windowed.map((r) => (
            <RecapCompactRow
              key={r.uuid}
              recap={r}
              href={recapHref(r, statusFilter, activationFilter, returnFilters)}
              selected={selectedIds.has(r.id)}
              focused={focusedId === r.uuid}
              selectMode={selectMode}
              onToggleSelect={() => onToggleSelected(r.id)}
              forceApproved={justApprovedIds.has(r.id)}
              onOpenRecap={onOpenRecap}
              needsEyesWhy={needsEyesWhyText(
                isClient ? null : triageById?.get(r.id),
              )}
            />
          ))}
        </div>
      </div>
      {listFooter}
      </>
    );
  }

  return (
    <>
    <div className="grid sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-3">
      {windowed.map((r) => (
        <RecapCard
          key={r.uuid}
          recap={r}
          brandName={brandDisplayName}
          selected={selectedIds.has(r.id)}
          onToggleSelect={() => onToggleSelected(r.id)}
          selectMode={selectMode}
          showSla={pipeline === "needs_review"}
          href={recapHref(r, statusFilter, activationFilter, returnFilters)}
          forceApproved={justApprovedIds.has(r.id)}
          onShare={setShareTarget}
          onPushToPlan={plansOn ? setPlanTarget : null}
          onOpenRecap={onOpenRecap}
          reviewFlags={reviewFlagsById?.get(r.id)}
          merchandisingSignals={isClient ? null : merchSignalsById?.get(r.id)}
          needsEyesWhy={needsEyesWhyText(
            isClient ? null : triageById?.get(r.id),
          )}
          onOpenRequest={(reqUuid) =>
            navigate(`/request/view/${reqUuid}`, {
              state: { from: "/recaps/list" },
            })
          }
        />
      ))}
    </div>
    {listFooter}
    {shareTarget?.shareToken && (
      <Suspense fallback={null}>
        <ShareRecapModal
          recapId={shareTarget.id}
          kind={shareTarget.kind}
          shareToken={shareTarget.shareToken}
          recapName={
            isClient
              ? formatClientSafeRecapTitle(shareTarget.name, {
                  brandName: brandDisplayName,
                  retailerName:
                    shareTarget.retailerName && shareTarget.retailerName !== "—"
                      ? shareTarget.retailerName
                      : null,
                }) || shareTarget.name
              : shareTarget.name
          }
          onClose={() => setShareTarget(null)}
        />
      </Suspense>
    )}
    {planTarget && (
      <Suspense fallback={null}>
        <PushToPlanSheet
          open
          onOpenChange={(next) => {
            if (!next) setPlanTarget(null);
          }}
          recapId={planTarget.id}
          kind={planTarget.kind}
          recapName={planTarget.name}
        />
      </Suspense>
    )}
    </>
  );
};

export default function SparkRecapsList() {
  const { tenantId, tenantUuid, tenantSlug, tenantMeta } = useAuthStore();
  const { isClient } = useSparkRole();
  const brandDisplayName = useMemo(
    () => tenantDisplayName(tenantMeta?.requestUrlName, tenantSlug) || null,
    [tenantMeta?.requestUrlName, tenantSlug],
  );
  const formatPeekRecap = useCallback(
    (r: Recap | null): Recap | null => {
      if (!r) return null;
      const visiblePhotos = r.photoCount ?? r.fileCount;
      const nextName = isClient
        ? formatClientSafeRecapTitle(r.name, {
            brandName: brandDisplayName,
            retailerName:
              r.retailerName && r.retailerName !== "—" ? r.retailerName : null,
          }) || r.name
        : r.name;
      if (nextName === r.name && visiblePhotos === r.fileCount) return r;
      return { ...r, name: nextName, fileCount: visiblePhotos };
    },
    [brandDisplayName, isClient],
  );
  const missingRecapsOn = showsMissingRecaps(
    tenantSlug,
    tenantMeta?.requestUrlName,
  );
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const location = useLocation();
  const baFromNav =
    typeof (location.state as { baName?: unknown } | null)?.baName === "string"
      ? String((location.state as { baName: string }).baName)
      : "";
  const initialUrlFilters = useMemo(
    () =>
      readRecapListUrlFilters(searchParams, {
        isClient,
        defaultFrom: DAYS_30_ISO,
        defaultTo: TODAY_ISO,
        weekFrom: DAYS_7_ISO,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  const [search, setSearch] = useState(initialUrlFilters.q);
  const [searchInput, setSearchInput] = useState(initialUrlFilters.q);
  const [isFilterPending, startFilterTransition] = useTransition();
  const searchRef = useRef<HTMLInputElement | null>(null);
  useEffect(() => {
    setSearchInput(search);
  }, [search]);
  const [density, setDensity] = useState<"cards" | "compact">(() => {
    try {
      const saved = localStorage.getItem("spark-recaps-density");
      if (saved === "cards" || saved === "compact") return saved;
      return isClient ? "cards" : "compact";
    } catch {
      return isClient ? "cards" : "compact";
    }
  });
  const [focusedIdx, setFocusedIdx] = useState(-1);
  const [peekUuid, setPeekUuid] = useState<string | null>(null);
  const [peekMounted, setPeekMounted] = useState(false);
  const [splitInspect, setSplitInspect] = useState(false);
  const openPeek = useCallback((uuid: string | null) => {
    if (uuid) setPeekMounted(true);
    setPeekUuid(uuid);
  }, []);
  const [peekShareModalRecap, setPeekShareModalRecap] = useState<Recap | null>(null);
  const [bulkModalOpen, setBulkModalOpen] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const [retailerFilter, setRetailerFilter] = useState(
    initialUrlFilters.retailer,
  );
  const [stateFilter, setStateFilter] = useState(initialUrlFilters.state);
  const [rmmFilter, setRmmFilter] = useState(initialUrlFilters.rmm);
  const [baName, setBaName] = useState(
    isClient ? "" : initialUrlFilters.ba || baFromNav,
  );
  const [statusFilter, setStatusFilterState] = useState<StatusKey>(
    initialUrlFilters.status,
  );
  const [activationFilter, setActivationFilterState] =
    useState<RecapActivationFilter>(initialUrlFilters.activation);
  const [page, setPage] = useState<number>(initialUrlFilters.page);
  const setStatusFilter = useCallback((next: StatusKey) => {
    startFilterTransition(() => {
      setStatusFilterState(next);
      setPage(1);
    });
  }, []);
  const setActivationFilter = useCallback((next: RecapActivationFilter) => {
    startFilterTransition(() => {
      setActivationFilterState(next);
      setPage(1);
    });
  }, []);
  const territoryScope = useActiveTerritoryScope();
  const setTerritoryMode = useTerritoryStore((s) => s.setMode);
  const [needsStoreMap, setNeedsStoreMap] = useState(false);
  // Selection is always reachable via each card/row's top-left checkbox.
  const selectMode = true;
  // Work-queue default: last 30 days for admin AND client. "All published"
  // clears both bounds so the archive is an explicit choice. Clients used
  // to start at month-start, which made the 30d chip look like a lie.
  const [dateFrom, setDateFrom] = useState<string>(initialUrlFilters.from);
  const [dateTo, setDateTo] = useState<string>(initialUrlFilters.to);
  const lastSyncedSearchRef = useRef(searchParams.toString());
  const filterSignature = [
    statusFilter,
    activationFilter,
    search.trim(),
    retailerFilter,
    stateFilter,
    rmmFilter,
    baName.trim(),
    dateFrom,
    dateTo,
  ].join("|");
  const prevFilterSignatureRef = useRef(filterSignature);
  useEffect(() => {
    if (prevFilterSignatureRef.current !== filterSignature) {
      prevFilterSignatureRef.current = filterSignature;
      setPage(1);
    }
  }, [filterSignature]);
  useEffect(() => {
    if (location.pathname !== "/recaps/list") return;
    const incoming = searchParams.toString();
    if (incoming === lastSyncedSearchRef.current) return;
    lastSyncedSearchRef.current = incoming;
    const parsed = readRecapListUrlFilters(searchParams, {
      isClient,
      defaultFrom: DAYS_30_ISO,
      defaultTo: TODAY_ISO,
      weekFrom: DAYS_7_ISO,
    });
    setStatusFilterState(parsed.status);
    setActivationFilterState(parsed.activation);
    setSearch(parsed.q);
    setRetailerFilter(parsed.retailer);
    setStateFilter(parsed.state);
    setRmmFilter(parsed.rmm);
    if (isClient) {
      setBaName("");
    } else if (parsed.ba || !baFromNav) {
      setBaName(parsed.ba);
    }
    setDateFrom(parsed.from);
    setDateTo(parsed.to);
    setPage(parsed.page);
    prevFilterSignatureRef.current = [
      parsed.status,
      parsed.activation,
      parsed.q.trim(),
      parsed.retailer,
      parsed.state,
      parsed.rmm,
      (isClient ? "" : parsed.ba || (!baFromNav ? "" : baName)).trim(),
      parsed.from,
      parsed.to,
    ].join("|");
  }, [location.pathname, searchParams, isClient, baFromNav, baName]);
  useEffect(() => {
    if (location.pathname !== "/recaps/list") return;
    const nextParams = buildRecapListSearchParams({
      isClient,
      status: statusFilter,
      activation: activationFilter,
      q: search,
      retailer: retailerFilter,
      state: stateFilter,
      rmm: rmmFilter,
      ba: isClient ? "" : baName,
      from: dateFrom,
      to: dateTo,
      page,
      defaultFrom: DAYS_30_ISO,
      defaultTo: TODAY_ISO,
      weekFrom: DAYS_7_ISO,
    });
    const nextStr = nextParams.toString();
    lastSyncedSearchRef.current = nextStr;
    if (nextStr !== searchParams.toString()) {
      setSearchParams(nextParams, { replace: true });
    }
  }, [
    location.pathname,
    isClient,
    statusFilter,
    activationFilter,
    search,
    retailerFilter,
    stateFilter,
    rmmFilter,
    baName,
    dateFrom,
    dateTo,
    page,
    searchParams,
    setSearchParams,
  ]);
  useEffect(() => {
    if (!isClient && baFromNav) setBaName(baFromNav);
  }, [isClient, baFromNav]);
  const [opsOpen, setOpsOpen] = useState(false);
  const opsPanelRef = useRef<HTMLDivElement | null>(null);
  const [typeMenuOpen, setTypeMenuOpen] = useState(false);
  const typeMenuRef = useRef<HTMLDivElement | null>(null);
  const [sortMenuOpen, setSortMenuOpen] = useState(false);
  const sortMenuRef = useRef<HTMLDivElement | null>(null);
  // Date-window chip menu (30 / 60 / 90 days / All time + custom range).
  const [windowMenuOpen, setWindowMenuOpen] = useState(false);
  const windowMenuRef = useRef<HTMLDivElement | null>(null);
  const [moreFiltersOpen, setMoreFiltersOpen] = useState(false);
  const moreFiltersRef = useRef<HTMLDivElement | null>(null);
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);
  const mobileMoreRef = useRef<HTMLDivElement | null>(null);
  useDismissableLayer(opsOpen, () => setOpsOpen(false), opsPanelRef, {
    priority: LAYER_PRIORITY.MENU,
  });
  useDismissableLayer(typeMenuOpen, () => setTypeMenuOpen(false), typeMenuRef, {
    priority: LAYER_PRIORITY.MENU,
  });
  useDismissableLayer(sortMenuOpen, () => setSortMenuOpen(false), sortMenuRef, {
    priority: LAYER_PRIORITY.MENU,
  });
  useDismissableLayer(
    mobileMoreOpen,
    () => setMobileMoreOpen(false),
    mobileMoreRef,
    { priority: LAYER_PRIORITY.MENU },
  );
  useDismissableLayer(
    windowMenuOpen,
    () => setWindowMenuOpen(false),
    windowMenuRef,
    { priority: LAYER_PRIORITY.MENU },
  );
  useDismissableLayer(
    moreFiltersOpen,
    () => setMoreFiltersOpen(false),
    moreFiltersRef,
    { priority: LAYER_PRIORITY.FILTER },
  );
  useEffect(() => {
    if (!moreFiltersOpen) return;
    const scroller =
      document.querySelector<HTMLElement>(".spark-main-scroll") ?? window;
    const readTop = () =>
      scroller === window
        ? window.scrollY
        : (scroller as HTMLElement).scrollTop;
    const startY = readTop();
    const onScroll = () => {
      if (Math.abs(readTop() - startY) > 72) {
        setMoreFiltersOpen(false);
      }
    };
    scroller.addEventListener("scroll", onScroll, { passive: true });
    return () => scroller.removeEventListener("scroll", onScroll);
  }, [moreFiltersOpen]);
  useEscapeClose(showHelp, () => setShowHelp(false), {
    priority: LAYER_PRIORITY.SHEET,
  });
  const activeFilterCount =
    Number(retailerFilter !== "all") +
    Number(stateFilter !== "all") +
    Number(rmmFilter !== "all") +
    Number(Boolean(baName.trim())) +
    Number(dateFrom !== DAYS_30_ISO || dateTo !== TODAY_ISO);
  const [reviewNextBusy, setReviewNextBusy] = useState(false);
  const environment = useRelayEnvironment();
  const showAlert = useAlertStore((s) => s.showAlert);
  const [sortKey, setSortKey] = useState<SortKey>("date-desc");
  const [meta, setMeta] = useState<Meta>({
    retailers: [],
    states: [],
    baNames: [],
    total: 0,
    filteredTotal: 0,
    loaded: 0,
    hasMore: false,
    loadingMore: false,
    loadMoreError: null,
    totalConsumers: 0,
    totalProducts: 0,
    conversionConsumers: 0,
    conversionProducts: 0,
    conversionDryDemos: 0,
    notInTotals: 0,
  });

  const onMeta = useMemo(() => (next: Meta) => setMeta(next), []);

  const [visibleRecaps, setVisibleRecaps] = useState<Recap[]>([]);
  /** Pre-triage Needs-review rows — independent of Clean/Needs Eyes filter. */
  const [triageBaseRecaps, setTriageBaseRecaps] = useState<Recap[]>([]);
  const updateVisibleRecaps = useCallback((next: Recap[]) => {
    setVisibleRecaps((prev) =>
      prev.length === next.length && prev.every((item, idx) => item === next[idx])
        ? prev
        : next,
    );
  }, []);
  const updateTriageBaseRecaps = useCallback((next: Recap[]) => {
    setTriageBaseRecaps((prev) =>
      prev.length === next.length && prev.every((item, idx) => item === next[idx])
        ? prev
        : next,
    );
  }, []);
  const [justApprovedIds, setJustApprovedIds] = useState<Set<string>>(
    () => new Set(),
  );

  const returnFilters = useMemo<RecapListReturnFilters>(
    () => ({
      q: search,
      retailer: retailerFilter,
      state: stateFilter,
      rmm: rmmFilter,
      ba: baName,
      from:
        (dateFrom === DAYS_30_ISO || dateFrom === DAYS_7_ISO) &&
        dateTo === TODAY_ISO
          ? ""
          : dateFrom,
      to:
        (dateFrom === DAYS_30_ISO || dateFrom === DAYS_7_ISO) &&
        dateTo === TODAY_ISO
          ? ""
          : dateTo,
      range:
        dateFrom === DAYS_7_ISO && dateTo === TODAY_ISO
          ? "week"
          : !dateFrom && !dateTo
            ? "all"
            : null,
      page,
    }),
    [
      search,
      retailerFilter,
      stateFilter,
      rmmFilter,
      baName,
      dateFrom,
      dateTo,
      page,
    ],
  );

  const currentReturnHref = useMemo(() => {
    const qs = buildRecapListSearchParams({
      isClient,
      status: statusFilter,
      activation: activationFilter,
      q: search,
      retailer: retailerFilter,
      state: stateFilter,
      rmm: rmmFilter,
      ba: baName,
      from: dateFrom,
      to: dateTo,
      page,
      defaultFrom: DAYS_30_ISO,
      defaultTo: TODAY_ISO,
      weekFrom: DAYS_7_ISO,
    }).toString();
    return qs ? `/recaps/list?${qs}` : "/recaps/list";
  }, [
    isClient,
    statusFilter,
    activationFilter,
    search,
    retailerFilter,
    stateFilter,
    rmmFilter,
    baName,
    dateFrom,
    dateTo,
    page,
  ]);

  const queueItems = useMemo(
    () =>
      visibleRecaps
        .filter((r) => !recapIsEmptyShell(r))
        .map((r) => ({
          uuid: r.uuid,
          isCustom: r.kind === "custom",
          href: recapHref(r, statusFilter, activationFilter, returnFilters),
          approved: r.approved || justApprovedIds.has(r.id),
          archived: Boolean(r.archivedAt),
        })),
    [
      visibleRecaps,
      statusFilter,
      activationFilter,
      returnFilters,
      justApprovedIds,
    ],
  );
  const visibleReviewCount = queueItems.filter(
    (item) => !item.approved && !item.archived,
  ).length;

  // Staff-only Clean / Needs Eyes & Unlisted SKUs hygiene filter. Never enable for client chrome.
  const [unlistedSkusOnly, setUnlistedSkusOnly] = useState(false);
  const [flagsRefreshKey, setFlagsRefreshKey] = useState(0);

  // Flag + triage targets come from the unfiltered triage base so switching
  // Clean/Needs Eyes never shrinks the query set (Codex P2). When the admin
  // toggles Unlisted SKUs, scan approved recaps too so historical polluted
  // recaps surface on any tab.
  const flagTargets = useMemo(
    () =>
      triageBaseRecaps
        .filter((r) => {
          if (recapIsEmptyShell(r)) return false;
          if (unlistedSkusOnly) return true;
          return !r.approved && !justApprovedIds.has(r.id);
        })
        .map((r) => ({ id: r.id, kind: r.kind })),
    [triageBaseRecaps, justApprovedIds, unlistedSkusOnly],
  );
  const triageEnabled =
    !isClient &&
    (statusFilter === "needs_review" || statusFilter === "draft");
  const flagsEnabled = !isClient && (triageEnabled || unlistedSkusOnly);
  const reviewFlagsById = useRecapReviewFlags(
    flagTargets,
    flagsEnabled,
    flagsRefreshKey,
  );
  const unlistedSkuCount = useMemo(() => {
    let n = 0;
    for (const flags of reviewFlagsById.values()) {
      if (flags.some((f) => f.code === "out_of_template_skus")) n += 1;
    }
    return n;
  }, [reviewFlagsById]);
  const [triageFilter, setTriageFilter] = useState<RecapTriageFilter>("all");
  const [triageReasonBucket, setTriageReasonBucket] =
    useState<TriageReasonBucket>("all");
  const triage = useRecapReviewTriage(flagTargets, triageEnabled);
  const triageById = triage.byId;
  const [merchSignalsById, setMerchSignalsById] = useState<
    Map<string, RecapMerchandisingSignal[]>
  >(() => new Map());
  const flagTargetsSignature = useMemo(
    () =>
      triageEnabled
        ? flagTargets
            .slice(0, 100)
            .map((t) => `${t.kind}:${t.id}`)
            .join("|")
        : "",
    [triageEnabled, flagTargets],
  );
  const flagTargetsRef = useRef(flagTargets);
  flagTargetsRef.current = flagTargets;
  useEffect(() => {
    if (!triageEnabled || !flagTargetsSignature) {
      setMerchSignalsById((prev) => (prev.size === 0 ? prev : new Map()));
      return;
    }
    if (!triage.settled) return;
    let cancelled = false;
    const targets = flagTargetsRef.current;
    const legacyIds = targets
      .filter((t) => t.kind === "legacy")
      .map((t) => t.id)
      .slice(0, 50);
    const customIds = targets
      .filter((t) => t.kind === "custom")
      .map((t) => t.id)
      .slice(0, 50);

    (async () => {
      const next = new Map<string, RecapMerchandisingSignal[]>();
      const ingest = (
        rows:
          | RecapReviewTriageQueryType["response"]["recapReviewTriage"]
          | null
          | undefined,
      ) => {
        for (const row of rows ?? []) {
          if (!row?.recapId) continue;
          const sigs = (row.merchandisingSignals ?? [])
            .filter((s) => Boolean(s?.code && s?.label))
            .map((s) => ({
              code: s.code,
              label: s.label,
              source: s.source,
            }));
          if (sigs.length > 0) {
            next.set(String(row.recapId), sigs);
          }
        }
      };
      const pulls: Promise<void>[] = [];
      if (legacyIds.length > 0) {
        pulls.push(
          fetchQuery<RecapReviewTriageQueryType>(
            environment,
            RecapReviewTriageQuery,
            { recapIds: legacyIds, isCustom: false },
            { fetchPolicy: "store-or-network" },
          )
            .toPromise()
            .then((res) => ingest(res?.recapReviewTriage))
            .catch(() => {
              /* non-blocking */
            }),
        );
      }
      if (customIds.length > 0) {
        pulls.push(
          fetchQuery<RecapReviewTriageQueryType>(
            environment,
            RecapReviewTriageQuery,
            { recapIds: customIds, isCustom: true },
            { fetchPolicy: "store-or-network" },
          )
            .toPromise()
            .then((res) => ingest(res?.recapReviewTriage))
            .catch(() => {
              /* non-blocking */
            }),
        );
      }
      await Promise.all(pulls);
      if (cancelled) return;
      setMerchSignalsById((prev) => {
        if (prev.size === 0 && next.size === 0) return prev;
        if (prev.size === next.size) {
          let same = true;
          for (const [k, list] of next) {
            const old = prev.get(k);
            if (
              !old ||
              old.length !== list.length ||
              old.some((s, i) => s.code !== list[i]?.code)
            ) {
              same = false;
              break;
            }
          }
          if (same) return prev;
        }
        return next;
      });
    })();
    return () => {
      cancelled = true;
    };
  }, [triageEnabled, triage.settled, flagTargetsSignature, flagsRefreshKey, environment]);

  const triageCounts = useMemo(
    () =>
      countRecapTriage(
        flagTargets.map((t) => t.id),
        triageById,
      ),
    [flagTargets, triageById],
  );
  const triageReady =
    triageEnabled && flagTargets.length > 0 && triageCounts.complete;
  const reasonBucketCounts = useMemo(() => {
    const counts: Record<TriageReasonBucket, number> = {
      all: 0,
      unmapped_store: 0,
      math_sku: 0,
      photo_shelf: 0,
      clock_geofence: 0,
      receipt: 0,
    };
    if (isClient || !triageReady) return counts;
    for (const r of triageBaseRecaps) {
      if (recapIsEmptyShell(r) || r.approved || justApprovedIds.has(r.id)) continue;
      if (resolvedRecapTriageLabel(triageById, r.id) !== "needs_eyes") continue;
      counts.all += 1;
      const buckets = recapTriageReasonBuckets(
        r,
        triageById.get(r.id)?.reasons,
        reviewFlagsById.get(r.id),
      );
      for (const b of buckets) {
        counts[b] += 1;
      }
    }
    return counts;
  }, [isClient, triageReady, triageBaseRecaps, justApprovedIds, triageById, reviewFlagsById]);

  useEffect(() => {
    if (!triageEnabled && triageFilter !== "all") setTriageFilter("all");
    if ((!triageEnabled || triageFilter !== "needs_eyes") && triageReasonBucket !== "all") {
      setTriageReasonBucket("all");
    }
    if (!triageEnabled && sortKey === "needs-eyes") setSortKey("date-desc");
  }, [triageEnabled, triageFilter, triageReasonBucket, sortKey]);

  useEffect(() => {
    if (isClient || queueItems.length === 0) return;
    saveRecapReviewQueue({
      items: queueItems,
      returnHref: currentReturnHref,
    });
  }, [isClient, queueItems, currentReturnHref]);

  const scrollStorageKey = useMemo(
    () => buildRecapsScrollStorageKey(tenantId, currentReturnHref),
    [tenantId, currentReturnHref],
  );
  const lastScrollTopRef = useRef<number>(0);
  const restoredScrollKeyRef = useRef<string | null>(null);

  const saveListScrollPosition = useCallback(() => {
    if (typeof window === "undefined") return;
    const liveTop = readRecapsScrollTop();
    const top = liveTop > 0 ? liveTop : lastScrollTopRef.current;
    try {
      if (top > 0) {
        window.sessionStorage.setItem(
          scrollStorageKey,
          JSON.stringify({ top, savedAt: Date.now() }),
        );
      } else {
        window.sessionStorage.removeItem(scrollStorageKey);
      }
    } catch {
      // Ignore sessionStorage quota or privacy restrictions.
    }
  }, [scrollStorageKey]);

  // Track the active scroll container (.spark-main-scroll) so navigating away
  // to a recap detail and coming back lands on the exact same row.
  useEffect(() => {
    if (typeof document === "undefined") return;
    const scroller = document.querySelector<HTMLElement>(".spark-main-scroll");
    if (!scroller) return;
    lastScrollTopRef.current = scroller.scrollTop;
    const onScroll = () => {
      lastScrollTopRef.current = scroller.scrollTop;
    };
    scroller.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      scroller.removeEventListener("scroll", onScroll);
      if (lastScrollTopRef.current > 0 && typeof window !== "undefined") {
        try {
          window.sessionStorage.setItem(
            scrollStorageKey,
            JSON.stringify({
              top: lastScrollTopRef.current,
              savedAt: Date.now(),
            }),
          );
        } catch {
          // Ignore sessionStorage restrictions.
        }
      }
    };
  }, [scrollStorageKey]);

  // Restore saved scroll position once list items render for this route/filter key.
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (visibleRecaps.length === 0) return;
    if (restoredScrollKeyRef.current === scrollStorageKey) return;
    let targetTop = 0;
    try {
      const raw = window.sessionStorage.getItem(scrollStorageKey);
      if (!raw) {
        restoredScrollKeyRef.current = scrollStorageKey;
        return;
      }
      const parsed = JSON.parse(raw) as { top?: unknown; savedAt?: unknown };
      if (
        typeof parsed?.top !== "number" ||
        !Number.isFinite(parsed.top) ||
        parsed.top <= 0 ||
        typeof parsed.savedAt !== "number" ||
        Date.now() - parsed.savedAt > RECAPS_LIST_SCROLL_TTL_MS
      ) {
        window.sessionStorage.removeItem(scrollStorageKey);
        restoredScrollKeyRef.current = scrollStorageKey;
        return;
      }
      targetTop = parsed.top;
    } catch {
      restoredScrollKeyRef.current = scrollStorageKey;
      return;
    }
    const rafId = window.requestAnimationFrame(() => {
      writeRecapsScrollTop(targetTop);
      lastScrollTopRef.current = targetTop;
      restoredScrollKeyRef.current = scrollStorageKey;
      try {
        window.sessionStorage.removeItem(scrollStorageKey);
      } catch {
        // Ignore sessionStorage restrictions.
      }
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [scrollStorageKey, visibleRecaps.length]);

  const handleOpenRecap = useCallback(
    (r: Recap, e?: React.MouseEvent) => {
      saveListScrollPosition();
      if (!isClient && queueItems.length > 0) {
        saveRecapReviewQueue({
          items: queueItems,
          lastOpenedUuid: r.uuid,
          returnHref: currentReturnHref,
        });
      } else {
        markRecapOpenedInQueue(r.uuid);
      }
      if (!isClient) {
        prefetchRecapDetails(
          environment,
          [
            { uuid: r.uuid, isCustom: r.kind === "custom" },
            ...recapQueueWarmTargets(r.uuid).map((item) => ({
              uuid: item.uuid,
              isCustom: item.isCustom,
            })),
          ],
        );
      }
      if (
        e &&
        e.button === 0 &&
        !e.metaKey &&
        !e.ctrlKey &&
        !e.shiftKey &&
        !e.altKey
      ) {
        e.preventDefault();
        openPeek(r.uuid);
      }
    },
    [
      currentReturnHref,
      environment,
      isClient,
      openPeek,
      queueItems,
      saveListScrollPosition,
    ],
  );

  const openNextReview = useCallback(async () => {
    if (isClient || !tenantId || reviewNextBusy) return;
    const onNeedsReview =
      statusFilter === "needs_review" || statusFilter === "draft";
    const nextInVisible = pickNextReviewItem(queueItems);
    if (onNeedsReview && nextInVisible) {
      saveListScrollPosition();
      saveRecapReviewQueue({
        items: queueItems,
        lastOpenedUuid: nextInVisible.uuid,
        returnHref: currentReturnHref,
      });
      prefetchRecapDetails(environment, [
        {
          uuid: nextInVisible.uuid,
          isCustom: nextInVisible.isCustom,
        },
        ...recapQueueWarmTargets(nextInVisible.uuid),
      ]);
      navigate(nextInVisible.href);
      return;
    }
    setReviewNextBusy(true);
    try {
      const filters = {
        tenantId: String(tenantId),
        approved: false,
        archived: false,
      };
      const kindsData = await fetchQuery<RecapListKindsQueryType>(
        environment,
        RecapListKindsQuery,
        { tenantId: String(tenantId) },
        { fetchPolicy: "store-or-network" },
      ).toPromise();
      const hasLegacy = Boolean(kindsData?.recapListKinds?.hasLegacy);
      const hasCustom = Boolean(kindsData?.recapListKinds?.hasCustom);
      // Same fallback as idle prefetch: unknown/empty probe → fetch both.
      const fetchLegacy = hasLegacy || (!hasLegacy && !hasCustom);
      const fetchCustom = hasCustom || (!hasLegacy && !hasCustom);
      const { legacy, custom } = await fetchUnifiedRecapsPage(environment, {
        fetchLegacy,
        fetchCustom,
        legacyVariables: { last: 10, filters },
        customVariables: { last: 10, filters },
        fetchPolicy: "network-only",
      });
      const picks: { kind: "legacy" | "custom"; uuid: string; at: string }[] =
        [];
      for (const edge of legacy?.recaps?.edges ?? []) {
        const legacyNode = edge?.node;
        if (legacyNode?.uuid) {
          picks.push({
            kind: "legacy",
            uuid: String(legacyNode.uuid),
            at: legacyNode.createdAt || legacyNode.eventDate || "",
          });
        }
      }
      for (const edge of custom?.customRecaps?.edges ?? []) {
        const customNode = edge?.node;
        if (customNode?.uuid) {
          picks.push({
            kind: "custom",
            uuid: String(customNode.uuid),
            at: customNode.createdAt || customNode.eventDate || "",
          });
        }
      }
      picks.sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
      const fetchedQueueItems = picks.map((p) => ({
        uuid: p.uuid,
        isCustom: p.kind === "custom",
        href: reviewRecapPath(p.kind, p.uuid, returnFilters),
        approved: false,
        archived: false,
      }));
      const next = pickNextReviewItem(fetchedQueueItems);
      if (!next) {
        showAlert("Nothing waiting for review.", "info");
        return;
      }
      saveListScrollPosition();
      saveRecapReviewQueue({
        items: fetchedQueueItems,
        lastOpenedUuid: next.uuid,
        returnHref: currentReturnHref,
      });
      prefetchRecapDetails(environment, [
        { uuid: next.uuid, isCustom: next.isCustom },
        ...recapQueueWarmTargets(next.uuid),
      ]);
      navigate(next.href);
    } catch {
      showAlert("Couldn't open the next recap.", "error");
    } finally {
      setReviewNextBusy(false);
    }
  }, [
    currentReturnHref,
    environment,
    isClient,
    navigate,
    queueItems,
    returnFilters,
    reviewNextBusy,
    saveListScrollPosition,
    showAlert,
    statusFilter,
    tenantId,
  ]);

  // Warm the first few Needs-review details so Review next / j-Enter feel instant.
  useEffect(() => {
    if (isClient || !flagsEnabled || queueItems.length === 0) return;
    const head = queueItems
      .filter((item) => !item.approved && !item.archived)
      .slice(0, 3);
    if (head.length === 0) return;
    prefetchRecapDetails(environment, head);
  }, [environment, flagsEnabled, isClient, queueItems]);

  useEffect(() => {
    try {
      localStorage.setItem("spark-recaps-density", density);
    } catch {
      /* ignore */
    }
  }, [density]);

  useEffect(() => {
    if (visibleRecaps.length === 0) {
      if (focusedIdx !== -1) setFocusedIdx(-1);
      return;
    }
    if (focusedIdx >= visibleRecaps.length) setFocusedIdx(visibleRecaps.length - 1);
  }, [visibleRecaps.length, focusedIdx]);

  const modalOpenRef = useRef(false);

  useEffect(() => {
    const isTypingTarget = (el: EventTarget | null) => {
      if (!(el instanceof HTMLElement)) return false;
      const tag = el.tagName.toLowerCase();
      return (
        tag === "input" ||
        tag === "textarea" ||
        tag === "select" ||
        el.isContentEditable
      );
    };
    const onKey = (e: KeyboardEvent) => {
      if (peekUuid || modalOpenRef.current) return;
      if (showHelp) {
        if (e.key === "?") {
          e.preventDefault();
          setShowHelp(false);
        }
        return;
      }
      if (e.key === "/" && !isTypingTarget(e.target)) {
        e.preventDefault();
        searchRef.current?.focus();
        return;
      }
      if (e.key === "?" && !isTypingTarget(e.target)) {
        e.preventDefault();
        setShowHelp(true);
        return;
      }
      if (isTypingTarget(e.target)) {
        if (e.key === "Escape" && document.activeElement instanceof HTMLElement) {
          document.activeElement.blur();
        }
        return;
      }
      if ((e.key === "n" || e.key === "N") && !e.metaKey && !e.ctrlKey && !isClient) {
        e.preventDefault();
        void openNextReview();
        return;
      }
      if (visibleRecaps.length === 0) return;
      const focused = focusedIdx >= 0 ? visibleRecaps[focusedIdx] : null;
      if (e.key === "j" || e.key === "ArrowDown") {
        e.preventDefault();
        setFocusedIdx((i) => Math.min(visibleRecaps.length - 1, i + 1 < 0 ? 0 : i + 1));
      } else if (e.key === "k" || e.key === "ArrowUp") {
        e.preventDefault();
        setFocusedIdx((i) => Math.max(0, (i < 0 ? 0 : i) - 1));
      } else if (e.key === " " && focused) {
        e.preventDefault();
        handleOpenRecap(focused);
        openPeek(focused.uuid);
      } else if (e.key === "Enter" && focused) {
        e.preventDefault();
        handleOpenRecap(focused);
        navigate(recapHref(focused, statusFilter, activationFilter, returnFilters));
      } else if (e.key === "Escape" && focusedIdx !== -1) {
        e.preventDefault();
        setFocusedIdx(-1);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [focusedIdx, handleOpenRecap, isClient, navigate, openNextReview, openPeek, peekUuid, returnFilters, showHelp, statusFilter, activationFilter, visibleRecaps]);

  // ─── Campaign report multi-select ────────────────────────────
  // Set of recap.id (relay id) the user has ticked. Survives filter
  // changes — kyle can switch retailer, tick a few more, etc. The
  // sticky action bar at the bottom of the page shows the count and
  // fires the Campaign Report mutation.
  // The row is remembered with its id (recapSelection.ts), so a bulk
  // action can still act on a pick the current filter hides — the bar's
  // "N SELECTED" and what the actions touch are always the same set.
  const [selection, setSelection] = useState<Map<string, Recap>>(
    () => new Map(),
  );
  const selectedIds = useMemo(() => new Set(selection.keys()), [selection]);

  // Reset brand-scoped filters (BA, retailer, state, RMM, search, selection)
  // whenever the active client workspace changes in place.
  const prevTenantUuidRef = useRef(tenantUuid);
  useEffect(() => {
    if (
      prevTenantUuidRef.current &&
      tenantUuid &&
      prevTenantUuidRef.current !== tenantUuid
    ) {
      setSearch("");
      setRetailerFilter("all");
      setStateFilter("all");
      setRmmFilter("all");
      setBaName("");
      setNeedsStoreMap(false);
      setTriageFilter("all");
      setTriageReasonBucket("all");
      setSelection(new Map());
      setPeekUuid(null);
      setPeekShareModalRecap(null);
      setMoreFiltersOpen(false);
      setOpsOpen(false);
      setWindowMenuOpen(false);
      setTypeMenuOpen(false);
      setSortMenuOpen(false);
      setMobileMoreOpen(false);
      setPage(1);
    }
    prevTenantUuidRef.current = tenantUuid;
  }, [tenantUuid]);
  const toggleSelected = (id: string) =>
    setSelection((prev) => {
      const next = new Map(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        const row = visibleRecaps.find((r) => r.id === id);
        if (row) next.set(id, row);
      }
      return next;
    });
  const clearSelection = () => setSelection(new Map());
  // Select-all operates on the recaps currently on screen (loaded +
  // filter-matching), matching how the campaign report reads the
  // selection. Toggles: when everything visible is already ticked it
  // unticks just those rows, leaving off-screen picks intact.
  const allVisibleSelected =
    visibleRecaps.length > 0 &&
    visibleRecaps.every((r) => selectedIds.has(r.id));
  const toggleSelectAllVisible = () =>
    setSelection((prev) => {
      const next = new Map(prev);
      for (const r of visibleRecaps) {
        if (allVisibleSelected) next.delete(r.id);
        else next.set(r.id, r);
      }
      return next;
    });
  const [commitBulkApprove, isBulkApproving] =
    useMutation<BulkApproveRecapsMutationType>(BulkApproveRecapsMutation);
  const [commitBulkApproveClean, isBulkApprovingClean] =
    useMutation<BulkApproveCleanMutationType>(BulkApproveCleanRecapsMutation);
  const [commitDeclineQuickPeek, isDecliningQuickPeek] =
    useMutation<DeclineCustomMutationType>(DeclineCustomRecapMutation);
  const [confirmApproveCleanTargets, setConfirmApproveCleanTargets] = useState<
    Recap[] | null
  >(null);
  const [approvePhase, setApprovePhase] = useState<ActionPhase>("idle");
  // Detail approve/archive sets refreshRecaps / session flag so we skip
  // store-or-network and drop the row from Needs review without F5.
  const [refreshKey, setRefreshKey] = useState(() => {
    const nav = location.state as RecapsListNavState | null;
    if (nav?.refreshRecaps || consumeRecapsListNeedsRefresh()) return 1;
    return 0;
  });
  // Keep an already-mounted Recaps list fresh whenever a recap is approved
  // from another tab, Quick Peek, Approvals, or returning via navigation.
  useEffect(() => {
    const nav = location.state as RecapsListNavState | null;
    if (nav?.refreshRecaps || consumeRecapsListNeedsRefresh()) {
      setRefreshKey((k) => k + 1);
    }
  }, [location.key, location.state]);
  useEffect(
    () =>
      subscribeRecapApprovalChanged(() => setRefreshKey((k) => k + 1), {
        ignoreSource: "recaps-list",
      }),
    [],
  );
  // Type chip counts read every other list filter, never the type itself.
  const typeCountVariables = useMemo(
    () =>
      tenantId
        ? {
            q: search.trim() || null,
            filters: {
              ...recapListServerFilters({
                tenantId,
                isClient,
                statusFilter,
                rmmFilter,
                baName,
                retailerFilter,
                stateFilter,
                dateFrom,
                dateTo,
                activationFilter: "all",
              }),
              needsStoreMap: needsStoreMap || null,
            },
          }
        : null,
    [
      tenantId,
      search,
      isClient,
      statusFilter,
      rmmFilter,
      baName,
      retailerFilter,
      stateFilter,
      dateFrom,
      dateTo,
      needsStoreMap,
    ],
  );
  const typeCounts = useRecapTypeCounts(typeCountVariables, refreshKey);
  const typeChips = useMemo(
    () => recapTypeChips(typeCounts, activationFilter),
    [typeCounts, activationFilter],
  );
  const [commitMarkShared, isMarkingShared] =
    useMutation<MarkRecapsSharedMutationType>(MarkRecapsSharedMutation);

  // Every selected recap, on-screen ones first in the order the user sees
  // them (the campaign report's cover order), then picks the current
  // filter hides. All bulk actions read this, so they act on exactly what
  // the bar counts.
  const selectedRecaps = useMemo(
    () => selectedRows(selection, visibleRecaps),
    [selection, visibleRecaps],
  );

  const commitApproveTargets = (targets: Recap[]) => {
    if (targets.length === 0 || isBulkApproving || approvePhase !== "idle") return;
    setApprovePhase("pending");
    const approvedNow = new Set(targets.map((r) => r.id));
    const requested = targets.length;
    const byKind = idsByKind(targets);
    const allTargetIds = [...byKind.recapIds, ...byKind.customRecapIds];
    const allTargetUuids = targets.map((r) => r.uuid).filter(Boolean);
    commitBulkApprove({
      variables: {
        input: {
          recapIds: byKind.recapIds,
          customRecapIds: byKind.customRecapIds,
          approved: true,
        },
      },
      optimisticUpdater: (store) => {
        applyRecapApprovalToStore(store, allTargetIds, true);
      },
      updater: (store, res) => {
        const payload = res?.bulkApproveRecaps;
        if (payload?.success && (payload.updatedCount ?? 0) === requested) {
          applyRecapApprovalToStore(store, allTargetIds, true);
        }
      },
      onCompleted: (res) => {
        const payload = res.bulkApproveRecaps;
        // The server approves one by one and reports how many it did; a
        // recap it couldn't approve leaves success false with a reason.
        const approvedCount = payload?.updatedCount ?? 0;
        const toast = bulkApproveMessage({
          requested,
          approved: approvedCount,
          singleLabel:
            requested === 1
              ? targets[0]?.retailerName || targets[0]?.name
              : null,
          reason: payload?.message,
        });
        if (payload?.success && approvedCount === requested) {
          for (const uuid of allTargetUuids) {
            markRecapReviewedInQueue(uuid, { approved: true });
          }
          notifyRecapApprovalChanged({
            ids: allTargetIds,
            uuids: allTargetUuids,
            approved: true,
            source: "recaps-list",
          });
          void refreshSidebarCounts(environment, tenantId);
          showAlert(toast.text, toast.tone);
          setJustApprovedIds(approvedNow);
          setApprovePhase("success");
          void holdActionSuccess().then(() => {
            clearSelection();
            setApprovePhase("idle");
            setJustApprovedIds(new Set());
            setRefreshKey((k) => k + 1);
          });
        } else {
          // Some or none approved: say the true count and why, keep the
          // selection for a retry, and reload so approved rows move on.
          setApprovePhase("idle");
          showAlert(toast.text, toast.tone);
          if (approvedCount > 0) {
            notifyRecapApprovalChanged({
              ids: allTargetIds,
              uuids: allTargetUuids,
              approved: true,
              source: "recaps-list",
            });
            void refreshSidebarCounts(environment, tenantId);
            setRefreshKey((k) => k + 1);
          }
        }
      },
      onError: (err) => {
        setApprovePhase("idle");
        showAlert(err.message, "error");
      },
    });
  };

  const selectedByKind = useMemo(
    () => idsByKind(selectedRecaps),
    [selectedRecaps],
  );

  const approveSelected = () => {
    if (selectedIds.size === 0) return;
    commitApproveTargets(selectedRecaps);
  };

  const executeApproveAllClean = (cleanTargets: Recap[]) => {
    if (cleanTargets.length === 0 || isBulkApprovingClean || approvePhase !== "idle") {
      return;
    }
    if (!tenantId) {
      setConfirmApproveCleanTargets(null);
      commitApproveTargets(cleanTargets);
      return;
    }
    setApprovePhase("pending");
    const byKind = idsByKind(cleanTargets);
    const allTargetIds = [...byKind.recapIds, ...byKind.customRecapIds];
    const allTargetUuids = cleanTargets.map((r) => r.uuid).filter(Boolean);
    commitBulkApproveClean({
      variables: {
        input: {
          tenantId,
          limit: Math.max(cleanTargets.length, 50),
        },
      },
      onCompleted: (res) => {
        const payload = res.bulkApproveCleanRecaps;
        const approvedCount = payload?.updatedCount ?? 0;
        const skippedCount = payload?.skippedCount ?? 0;
        setConfirmApproveCleanTargets(null);
        if (approvedCount > 0) {
          for (const uuid of allTargetUuids) {
            markRecapReviewedInQueue(uuid, { approved: true });
          }
          notifyRecapApprovalChanged({
            ids: allTargetIds,
            uuids: allTargetUuids,
            approved: true,
            source: "recaps-list",
          });
          void refreshSidebarCounts(environment, tenantId);
          setJustApprovedIds(new Set(allTargetIds));
          setApprovePhase("success");
          showAlert(
            skippedCount > 0
              ? `Approved ${approvedCount} clean recap${approvedCount === 1 ? "" : "s"} (${skippedCount} held for review).`
              : `Approved ${approvedCount} clean recap${approvedCount === 1 ? "" : "s"}.`,
            "success",
          );
          void holdActionSuccess().then(() => {
            clearSelection();
            setApprovePhase("idle");
            setJustApprovedIds(new Set());
            setRefreshKey((k) => k + 1);
          });
        } else {
          setApprovePhase("idle");
          showAlert(
            payload?.message || "No clean recaps qualified for server-gated auto-approval.",
            "info",
          );
        }
      },
      onError: (err) => {
        setConfirmApproveCleanTargets(null);
        setApprovePhase("idle");
        showAlert(err.message, "error");
      },
    });
  };

  /**
   * Admin-only: approve every explicitly Clean row on the loaded Needs-review
   * set via the server-side confidence-gated bulkApproveCleanRecaps mutation.
   */
  const approveAllClean = () => {
    if (isClient || !flagsEnabled || !triageReady) return;
    const cleanTargets = triageBaseRecaps.filter(
      (r) =>
        !r.approved &&
        !justApprovedIds.has(r.id) &&
        !recapIsEmptyShell(r) &&
        isRecapExplicitlyClean(triageById, r.id),
    );
    if (cleanTargets.length === 0) {
      showAlert("No clean recaps to approve on this page.", "info");
      return;
    }
    setConfirmApproveCleanTargets(cleanTargets);
  };

  // Copy-links path inside the bulk modal: handing someone the public
  // links IS sharing, so stamp Shared exactly like the old clipboard
  // button did. (The email path stamps shared_at server-side instead.)
  const markSelectedShared = () => {
    commitMarkShared({
      variables: {
        input: {
          recapIds: selectedByKind.recapIds,
          customRecapIds: selectedByKind.customRecapIds,
        },
      },
      onCompleted: (res) => {
        if (!res.markRecapsShared?.success) {
          showAlert(res.markRecapsShared?.message ?? "Couldn't mark shared.", "warning");
        }
      },
    });
  };

  type SavedView = {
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
  const viewsKey = `spark.recapFilterViews.${tenantId ?? "none"}`;
  const [savedViews, setSavedViews] = useState<SavedView[]>(() => {
    try {
      const raw = localStorage.getItem(viewsKey);
      return raw ? (JSON.parse(raw) as SavedView[]) : [];
    } catch {
      return [];
    }
  });
  useEffect(() => {
    try {
      const raw = localStorage.getItem(viewsKey);
      setSavedViews(raw ? (JSON.parse(raw) as SavedView[]) : []);
    } catch {
      setSavedViews([]);
    }
  }, [viewsKey]);
  const isSavedViewActive = (v: SavedView) =>
    v.search === search &&
    (v.retailerFilter || "all") === (retailerFilter || "all") &&
    (v.stateFilter || "all") === (stateFilter || "all") &&
    (isClient ? true : (v.baName ?? "") === baName) &&
    v.statusFilter === statusFilter &&
    (v.activationFilter ?? "all") === activationFilter &&
    v.dateFrom === dateFrom &&
    v.dateTo === dateTo;
  const clientStarterPresets = useMemo<SavedView[]>(
    () => clientStarterRecapPresets(),
    [],
  );
  const quickStaffNeedsReview14d = (): SavedView => {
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
  };
  const [viewLinkCopied, setViewLinkCopied] = useState(false);
  const viewLinkCopiedTimerRef = useRef<number | null>(null);
  useEffect(() => {
    return () => {
      if (viewLinkCopiedTimerRef.current !== null) {
        window.clearTimeout(viewLinkCopiedTimerRef.current);
      }
    };
  }, []);
  const handleCopyViewLink = async () => {
    const url = buildRecapViewShareUrl({
      isClient,
      origin: typeof window !== "undefined" ? window.location.origin : "",
      search,
      retailerFilter,
      stateFilter,
      baName: isClient ? "" : baName,
      statusFilter,
      activationFilter,
      dateFrom,
      dateTo,
    });
    try {
      await navigator.clipboard.writeText(url);
      setViewLinkCopied(true);
      if (viewLinkCopiedTimerRef.current !== null) {
        window.clearTimeout(viewLinkCopiedTimerRef.current);
      }
      viewLinkCopiedTimerRef.current = window.setTimeout(
        () => setViewLinkCopied(false),
        2000,
      );
      showAlert("Shareable view link copied.", "success");
    } catch {
      showAlert(
        "Couldn't reach the clipboard — copy the URL from your address bar.",
        "warning",
      );
    }
  };
  const [pinViewPromptOpen, setPinViewPromptOpen] = useState(false);
  modalOpenRef.current = Boolean(
    bulkModalOpen || pinViewPromptOpen || confirmApproveCleanTargets,
  );
  const persistViews = (next: SavedView[]) => {
    setSavedViews(next);
    localStorage.setItem(viewsKey, JSON.stringify(next));
  };
  const pinCurrentView = () => {
    setPinViewPromptOpen(true);
  };
  const confirmPinCurrentView = (name: string) => {
    persistViews([
      ...savedViews.filter((v) => v.name !== name),
      {
        name,
        search,
        retailerFilter,
        stateFilter,
        baName: isClient ? "" : baName,
        statusFilter,
        activationFilter,
        dateFrom,
        dateTo,
      },
    ]);
    setPinViewPromptOpen(false);
    showAlert(`Pinned filter view “${name}”.`, "success");
  };
  const applyView = (v: SavedView) => {
    setSearchInput(v.search);
    startFilterTransition(() => {
      setSearch(v.search);
      setRetailerFilter(v.retailerFilter || "all");
      setStateFilter(v.stateFilter || "all");
      setBaName(isClient ? "" : v.baName ?? "");
      setStatusFilterState(
        isClient
          ? v.statusFilter === "all"
            ? "all"
            : "approved"
          : v.statusFilter,
      );
      setActivationFilterState(v.activationFilter ?? "all");
      setDateFrom(v.dateFrom);
      setDateTo(v.dateTo);
      setPage(1);
    });
  };

  const pipelineKey =
    statusFilter === "draft" ? "needs_review" : statusFilter;
  // "NEEDS REVIEW" → "Needs review": the page reads in sentence case.
  const statusWordRaw = recapListStatusWord(isClient, pipelineKey);
  const statusWord =
    statusWordRaw.charAt(0) + statusWordRaw.slice(1).toLowerCase();
  const windowLabel =
    !dateFrom && !dateTo
      ? `${statusWord} · all time`
      : dateFrom === DAYS_30_ISO && dateTo === TODAY_ISO
        ? `${statusWord} · last 30 days`
        : dateFrom === DAYS_60_ISO && dateTo === TODAY_ISO
          ? `${statusWord} · last 60 days`
          : dateFrom === DAYS_90_ISO && dateTo === TODAY_ISO
          ? `${statusWord} · last 90 days`
          : dateFrom && dateTo
            ? `${statusWord} · ${dateFrom} → ${dateTo}`
            : dateFrom
              ? `${statusWord} · from ${dateFrom}`
              : `${statusWord} · to ${dateTo}`;
  const isQueueDefault =
    !isClient &&
    (statusFilter === "needs_review" || statusFilter === "draft") &&
    dateFrom === DAYS_30_ISO &&
    dateTo === TODAY_ISO &&
    !search.trim() &&
    retailerFilter === "all" &&
    stateFilter === "all" &&
    rmmFilter === "all" &&
    !baName.trim() &&
    activationFilter === "all";
  const datePreset =
    !dateFrom && !dateTo
      ? "all"
      : dateFrom === DAYS_30_ISO && dateTo === TODAY_ISO
        ? "30d"
        : dateFrom === DAYS_60_ISO && dateTo === TODAY_ISO
          ? "60d"
          : dateFrom === DAYS_90_ISO && dateTo === TODAY_ISO
            ? "90d"
            : "custom";
  const applyDatePreset = (preset: "30d" | "60d" | "90d" | "all") => {
    if (preset === "all") {
      setDateFrom("");
      setDateTo("");
      return;
    }
    setDateFrom(
      preset === "90d" ? DAYS_90_ISO : preset === "60d" ? DAYS_60_ISO : DAYS_30_ISO,
    );
    setDateTo(TODAY_ISO);
  };
  const showAllPublished = () => {
    setStatusFilter("all");
    setDateFrom("");
    setDateTo("");
  };
  const clearAllFilters = () => {
    setSearchInput("");
    startFilterTransition(() => {
      setSearch("");
      setRetailerFilter("all");
      setStateFilter("all");
      setRmmFilter("all");
      setBaName("");
      setStatusFilterState(isClient ? "approved" : "all");
      setActivationFilterState("all");
      setNeedsStoreMap(false);
      setUnlistedSkusOnly(false);
      setDateFrom("");
      setDateTo("");
      setPage(1);
    });
  };
  const filterStyle: React.CSSProperties = {
    padding: "0.42rem 0.75rem",
    background: "var(--spark-bg)",
    border: "1px solid var(--spark-border)",
    color: "var(--spark-text)",
    outline: "none",
  };

  const removableChips: ActiveFilterChipItem[] = [];
  if (search.trim()) {
    removableChips.push({
      key: "search",
      label: `Search: "${search.trim()}"`,
      onRemove: () => setSearch(""),
    });
  }
  if (retailerFilter !== "all") {
    removableChips.push({
      key: "retailer",
      label: `Retailer: ${retailerFilter}`,
      onRemove: () => setRetailerFilter("all"),
    });
  }
  if (stateFilter !== "all") {
    removableChips.push({
      key: "state",
      label: `State: ${stateFilter}`,
      onRemove: () => setStateFilter("all"),
    });
  }
  if (!isClient && rmmFilter !== "all") {
    removableChips.push({
      key: "rmm",
      label: "Regional manager",
      onRemove: () => setRmmFilter("all"),
    });
  }
  if (!isClient && baName.trim()) {
    removableChips.push({
      key: "ba",
      label: `Ambassador: ${baName.trim()}`,
      onRemove: () => setBaName(""),
    });
  }
  if (activationFilter !== "all") {
    removableChips.push({
      key: "activation",
      label: `Type: ${recapActivationFilterLabel(activationFilter)}`,
      onRemove: () => setActivationFilter("all"),
    });
  }
  if (!isClient && needsStoreMap) {
    removableChips.push({
      key: "store-map",
      label: "Needs store mapping",
      onRemove: () => setNeedsStoreMap(false),
    });
  }
  if (!isClient && unlistedSkusOnly) {
    removableChips.push({
      key: "unlisted-skus",
      label: "Unlisted SKUs",
      onRemove: () => setUnlistedSkusOnly(false),
    });
  }
  if (!isClient && triageFilter !== "all") {
    removableChips.push({
      key: "triage",
      label: `Triage: ${triageFilter === "clean" ? "Clean" : "Needs Eyes"}`,
      onRemove: () => {
        setTriageFilter("all");
        setTriageReasonBucket("all");
      },
    });
  }
  if (!isClient && triageFilter === "needs_eyes" && triageReasonBucket !== "all") {
    const bucketMeta = TRIAGE_REASON_BUCKETS.find(
      (b) => b.key === triageReasonBucket,
    );
    removableChips.push({
      key: "triage-reason-bucket",
      label: `Exception: ${bucketMeta?.label ?? triageReasonBucket}`,
      onRemove: () => setTriageReasonBucket("all"),
    });
  }
  if (dateFrom !== DAYS_30_ISO || dateTo !== TODAY_ISO) {
    removableChips.push({
      key: "window",
      label: `Window: ${windowLabel}`,
      onRemove: () => applyDatePreset("30d"),
    });
  }

  return (
    <Layout>
      <div className="space-y-3 w-full max-w-[1600px] spark-fade-in spark-scale">
        <SparkPageHeader
          title="Recaps"
          support={
            isClient
              ? "Every approved recap from your program — photos, numbers and notes."
              : "Scan, flag-check, approve. Advisory badges never auto-approve."
          }
          action={
            !isClient ? (
              <div className="flex flex-wrap gap-2">
                <SparkGhostButton
                  onClick={() => {
                    navigate("/recap/create");
                  }}
                >
                  + New recap
                </SparkGhostButton>
              </div>
            ) : null
          }
        />

        {/* Slim single-row sticky bar: solid background so cards never bleed
            underneath on scroll, and secondary drawers float as popovers
            instead of freezing half the viewport. */}
        <div
          className="spark-subbar-sticky sticky top-12 md:top-0 z-20 py-2 flex flex-wrap gap-2 items-center"
          style={{
            background: "var(--spark-bg)",
            borderBottom:
              "1px solid var(--spark-hairline, rgba(var(--spark-ink-rgb),0.08))",
          }}
        >
          <div
            className="relative flex items-center min-w-[145px] flex-1 sm:flex-[1_1_155px] sm:max-w-[235px]"
          >
            <input
              ref={searchRef}
              value={searchInput}
              onChange={(e) => {
                const val = e.target.value;
                setSearchInput(val);
                startFilterTransition(() => {
                  setSearch(val);
                });
              }}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  if (searchInput) {
                    e.stopPropagation();
                    setSearchInput("");
                    startFilterTransition(() => setSearch(""));
                  } else {
                    e.currentTarget.blur();
                  }
                }
              }}
              placeholder="Search venue, retailer, R-ID…"
              className="rounded-[8px] text-sm w-full pr-7"
              style={filterStyle}
            />
            {!searchInput ? (
              <kbd
                aria-hidden
                className="pointer-events-none hidden sm:inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-mono absolute right-2"
                style={{
                  color: "var(--spark-text-meta)",
                  border: "1px solid var(--spark-hairline, var(--spark-border))",
                  background: "var(--spark-surface-2)",
                }}
              >
                /
              </kbd>
            ) : (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => {
                  setSearchInput("");
                  startFilterTransition(() => setSearch(""));
                }}
                className="absolute right-2 p-0.5 rounded hover:opacity-80 cursor-pointer"
                style={{ color: "var(--spark-text-meta)", background: "transparent", border: 0 }}
              >
                <X size={13} strokeWidth={2} aria-hidden="true" />
              </button>
            )}
          </div>
          {!isClient && (
            <LeafTabs
              ariaLabel="Recap pipeline filter"
              className="overflow-x-auto max-w-full spark-scroll-fade"
              value={pipelineKey}
              onChange={setStatusFilter}
              options={[
                {
                  key: "needs_review",
                  label: (
                    <>
                      Needs review
                      <SidebarTabCount pick="recapsNeedsReview" />
                    </>
                  ),
                },
                { key: "approved", label: "Approved" },
                { key: "shared", label: "Shared" },
                { key: "archived", label: "Archived" },
                { key: "submitted", label: "Submitted" },
              ]}
            />
          )}

          {!isClient && (
            <button
              type="button"
              data-testid="recaps-unlisted-skus-chip"
              aria-pressed={unlistedSkusOnly}
              onClick={() => setUnlistedSkusOnly((prev) => !prev)}
              title="Surface recaps carrying out-of-template SKU selections across the active tab"
              className="hidden sm:inline-flex items-center rounded-[8px] px-2.5 py-1.5 text-xs font-semibold shrink-0 cursor-pointer transition tab-num"
              style={
                unlistedSkusOnly
                  ? {
                      ...ghostBtn,
                      borderColor: "var(--spark-orange)",
                      color: "var(--spark-orange)",
                      background: "rgba(239, 90, 42, 0.1)",
                    }
                  : unlistedSkuCount > 0
                    ? {
                        ...ghostBtn,
                        borderColor: "rgba(239, 90, 42, 0.45)",
                        color: "var(--spark-flag-ink, var(--spark-orange))",
                      }
                    : ghostBtn
              }
            >
              Unlisted SKUs
              {unlistedSkuCount > 0 ? ` (${unlistedSkuCount})` : ""}
            </button>
          )}

          {!isClient &&
            pipelineKey === "needs_review" &&
            triageEnabled &&
            triageReady &&
            (triageCounts.clean > 0 || triageCounts.needsEyes > 0) && (
              <div
                className={
                  triageCounts.clean > 0
                    ? "inline-flex items-center gap-1.5 shrink-0"
                    : "hidden sm:inline-flex items-center gap-1.5 shrink-0"
                }
                role="group"
                aria-label="Fast clean recap triage"
              >
                <button
                  type="button"
                  aria-pressed={triageFilter === "clean"}
                  onClick={() =>
                    setTriageFilter((prev) =>
                      prev === "clean" ? "all" : "clean",
                    )
                  }
                  title="Filter to zero-flag Clean recaps ready for fast approval"
                  className="hidden sm:inline-flex items-center rounded-[8px] px-2.5 py-1.5 text-xs font-semibold shrink-0 cursor-pointer transition tab-num"
                  style={
                    triageFilter === "clean"
                      ? {
                          ...ghostBtn,
                          borderColor: "var(--spark-ok-ink)",
                          color: "var(--spark-ok-ink)",
                          background: "var(--spark-ok-bg)",
                        }
                      : ghostBtn
                  }
                >
                  Clean to approve ({triageCounts.clean})
                </button>
                {triageCounts.needsEyes > 0 ? (
                  <button
                    type="button"
                    aria-pressed={triageFilter === "needs_eyes"}
                    onClick={() =>
                      setTriageFilter((prev) =>
                        prev === "needs_eyes" ? "all" : "needs_eyes",
                      )
                    }
                    title="Filter to recaps with review flags requiring ops inspection"
                    className="hidden sm:inline-flex items-center rounded-[8px] px-2.5 py-1.5 text-xs font-semibold shrink-0 cursor-pointer transition tab-num"
                    style={
                      triageFilter === "needs_eyes"
                        ? {
                            ...ghostBtn,
                            borderColor: "var(--spark-orange)",
                            color: "var(--spark-orange)",
                          }
                        : ghostBtn
                    }
                  >
                    Needs Eyes ({triageCounts.needsEyes})
                  </button>
                ) : null}
                {triageCounts.clean > 0 ? (
                  <button
                    type="button"
                    data-testid="recaps-approve-clean-btn"
                    disabled={
                      isBulkApproving ||
                      isBulkApprovingClean ||
                      approvePhase !== "idle"
                    }
                    onClick={() => approveAllClean()}
                    title="Approve only Clean recaps with zero flags — Needs Eyes rows remain for manual review"
                    className="inline-flex items-center rounded-[8px] px-2.5 py-1.5 text-xs font-semibold shrink-0 whitespace-nowrap cursor-pointer transition hover:bg-[var(--spark-surface-2)] disabled:opacity-50 tab-num"
                    style={{
                      ...ghostBtn,
                      borderColor: "var(--spark-ok-border)",
                      color: "var(--spark-ok-ink)",
                    }}
                  >
                    {isBulkApprovingClean
                      ? "Approving Clean…"
                      : `Approve Clean (${triageCounts.clean})`}
                  </button>
                ) : null}
              </div>
            )}
          {!isClient &&
            pipelineKey === "needs_review" &&
            flagsEnabled &&
            triage.failed &&
            triage.settled && (
              <button
                type="button"
                onClick={triage.retry}
                className="hidden sm:inline-flex rounded-[8px] px-2.5 py-1.5 text-xs font-semibold shrink-0 cursor-pointer"
                style={ghostBtn}
              >
                Scoring unavailable · Retry
              </button>
            )}

          {/* Type filter popover (replaces separate stacked type-chip row) */}
          <div className="hidden sm:block relative shrink-0" ref={typeMenuRef}>
            <button
              type="button"
              onClick={() => {
                setWindowMenuOpen(false);
                setMoreFiltersOpen(false);
                setOpsOpen(false);
                setSortMenuOpen(false);
                setMobileMoreOpen(false);
                setTypeMenuOpen((v) => !v);
              }}
              className="rounded-[8px] px-2.5 py-1.5 text-xs font-semibold cursor-pointer"
              style={
                activationFilter !== "all"
                  ? {
                      ...ghostBtn,
                      borderColor: "var(--spark-text)",
                      background: "var(--spark-selected-bg)",
                      color: "var(--spark-text)",
                    }
                  : typeMenuOpen
                    ? { ...ghostBtn, borderColor: "var(--spark-text)" }
                    : ghostBtn
              }
              aria-haspopup="menu"
              aria-expanded={typeMenuOpen}
              aria-label="Filter by activation type"
            >
              {activationFilter === "all"
                ? "Type"
                : recapActivationFilterLabel(activationFilter)}
              {typeMenuOpen ? " ▴" : " ▾"}
            </button>
            {typeMenuOpen && (
              <div
                className="absolute left-0 top-full mt-2 z-40 flex flex-col gap-0.5 p-1.5 rounded-xl min-w-[12rem]"
                style={{
                  background: "var(--spark-surface, var(--spark-bg))",
                  border: "1px solid var(--spark-border)",
                  boxShadow: "var(--spark-elev-2, 0 14px 40px rgba(0,0,0,0.28))",
                }}
                role="menu"
                aria-label="Activation types"
              >
                {typeChips.map((chip) => {
                  const active = activationFilter === chip.key;
                  return (
                    <button
                      key={chip.key}
                      type="button"
                      role="menuitemradio"
                      aria-checked={active}
                      onClick={() => {
                        setActivationFilter(chip.key);
                        setTypeMenuOpen(false);
                      }}
                      className="px-3 py-2 rounded-lg text-xs font-semibold flex items-center justify-between gap-2 text-left cursor-pointer"
                      style={{
                        background: active
                          ? "rgba(var(--spark-ok-rgb),0.16)"
                          : "transparent",
                        color: active ? "var(--spark-ok-ink)" : "var(--spark-text)",
                      }}
                    >
                      <span>{chip.label}</span>
                      {typeof chip.count === "number" ? (
                        <span className="mono text-[10px] opacity-70 tab-num">
                          {chip.count}
                        </span>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Date popover: quick presets + custom date inputs in one place */}
          <div className="hidden sm:block relative shrink-0" ref={windowMenuRef}>
            <button
              type="button"
              onClick={() => {
                setTypeMenuOpen(false);
                setMoreFiltersOpen(false);
                setOpsOpen(false);
                setSortMenuOpen(false);
                setMobileMoreOpen(false);
                setWindowMenuOpen((v) => !v);
              }}
              className="rounded-[8px] px-2.5 py-1.5 text-xs font-semibold cursor-pointer"
              style={{
                color: "var(--spark-text)",
                border: windowMenuOpen
                  ? "1px solid var(--spark-text)"
                  : "1px solid var(--spark-border)",
                background: "transparent",
              }}
              aria-haspopup="menu"
              aria-expanded={windowMenuOpen}
              aria-label="Date window"
            >
              {datePreset === "30d"
                ? "30 days"
                : datePreset === "60d"
                  ? "60 days"
                  : datePreset === "90d"
                    ? "90 days"
                    : datePreset === "all"
                      ? "All time"
                      : "Custom dates"}
              {windowMenuOpen ? " ▴" : " ▾"}
            </button>
            {windowMenuOpen && (
              <div
                className="absolute left-0 top-full mt-2 z-40 flex flex-col gap-1.5 p-2.5 rounded-2xl w-[264px] max-w-[calc(100vw-2rem)]"
                style={{
                  background: "var(--spark-surface, var(--spark-bg))",
                  border: "1px solid var(--spark-border)",
                  boxShadow: "var(--spark-elev-2, 0 14px 40px rgba(0,0,0,0.28))",
                }}
                role="menu"
                aria-label="Date range"
              >
                <div className="grid grid-cols-2 gap-1">
                  {(
                    [
                      ["30d", "30 days"],
                      ["60d", "60 days"],
                      ["90d", "90 days"],
                      ["all", "All time"],
                    ] as const
                  ).map(([p, label]) => (
                    <button
                      key={p}
                      type="button"
                      role="menuitemradio"
                      aria-checked={datePreset === p}
                      onClick={() => {
                        applyDatePreset(p);
                        setWindowMenuOpen(false);
                      }}
                      className="px-2.5 py-1.5 rounded-lg text-xs text-left font-semibold cursor-pointer"
                      style={{
                        background:
                          datePreset === p
                            ? "rgba(var(--spark-ok-rgb),0.16)"
                            : "transparent",
                        color:
                          datePreset === p
                            ? "var(--spark-ok-ink)"
                            : "var(--spark-text)",
                      }}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <div
                  className="pt-2 space-y-1.5"
                  style={{ borderTop: "1px solid var(--spark-hairline, var(--spark-border))" }}
                >
                  <div className="flex items-center justify-between">
                    <span
                      className="mono text-[10px] uppercase"
                      style={{
                        letterSpacing: "0.12em",
                        color: "var(--spark-text-meta)",
                      }}
                    >
                      Custom dates
                    </span>
                    {(dateFrom || dateTo) ? (
                      <button
                        type="button"
                        onClick={() => {
                          setDateFrom("");
                          setDateTo("");
                        }}
                        className="text-[11px] underline cursor-pointer"
                        style={{ color: "var(--spark-text-meta)", background: "transparent", border: 0 }}
                      >
                        Clear
                      </button>
                    ) : null}
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <input
                      type="date"
                      value={dateFrom}
                      onChange={(e) => setDateFrom(e.target.value)}
                      className="rounded-lg text-xs w-full"
                      style={{
                        padding: "0.35rem 0.5rem",
                        background: "var(--spark-bg)",
                        border: "1px solid var(--spark-border)",
                        color: "var(--spark-text)",
                        outline: "none",
                        colorScheme: inputColorScheme(),
                      }}
                      title="From date (inclusive)"
                      aria-label="From date"
                    />
                    <input
                      type="date"
                      value={dateTo}
                      onChange={(e) => setDateTo(e.target.value)}
                      className="rounded-lg text-xs w-full"
                      style={{
                        padding: "0.35rem 0.5rem",
                        background: "var(--spark-bg)",
                        border: "1px solid var(--spark-border)",
                        color: "var(--spark-text)",
                        outline: "none",
                        colorScheme: inputColorScheme(),
                      }}
                      title="To date (inclusive)"
                      aria-label="To date"
                    />
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* + More popover: retailer / state / RMM / BA filters + triage + views + ops */}
          <div ref={moreFiltersRef} className="relative shrink-0">
            <button
              type="button"
              className="rounded-[8px] text-xs px-2.5 py-1.5 font-semibold cursor-pointer tab-num"
              style={
                moreFiltersOpen || activeFilterCount > 0
                  ? {
                      ...ghostBtn,
                      borderColor: "var(--spark-text)",
                      background: "var(--spark-selected-bg)",
                      color: "var(--spark-text)",
                    }
                  : ghostBtn
              }
              aria-expanded={moreFiltersOpen}
              onPointerEnter={() => {
                void loadRecapsMoreFiltersPopover().catch(() => {});
              }}
              onFocus={() => {
                void loadRecapsMoreFiltersPopover().catch(() => {});
              }}
              onClick={() => {
                setTypeMenuOpen(false);
                setWindowMenuOpen(false);
                setOpsOpen(false);
                setSortMenuOpen(false);
                setMobileMoreOpen(false);
                setMoreFiltersOpen((v) => !v);
              }}
            >
              + More
              {activeFilterCount > 0 ? ` · ${activeFilterCount}` : ""}
              <span aria-hidden> {moreFiltersOpen ? "▴" : "▾"}</span>
            </button>
            {moreFiltersOpen && (
              <Suspense fallback={null}>
                <RecapsMoreFiltersPopover
                  tenantId={tenantId}
                  isClient={isClient}
                  activeFilterCount={activeFilterCount}
                  retailerFilter={retailerFilter}
                  setRetailerFilter={setRetailerFilter}
                  stateFilter={stateFilter}
                  setStateFilter={setStateFilter}
                  rmmFilter={rmmFilter}
                  setRmmFilter={setRmmFilter}
                  baName={baName}
                  setBaName={setBaName}
                  retailers={meta.retailers}
                  states={meta.states}
                  baNames={meta.baNames}
                  needsStoreMap={needsStoreMap}
                  setNeedsStoreMap={setNeedsStoreMap}
                  missingRecapsOn={missingRecapsOn}
                  onReset={() => {
                    setRetailerFilter("all");
                    setStateFilter("all");
                    setRmmFilter("all");
                    setBaName("");
                    setTriageFilter("all");
                    setTriageReasonBucket("all");
                    applyDatePreset("30d");
                  }}
                  onClose={() => setMoreFiltersOpen(false)}
                  onShowAllPublished={showAllPublished}
                  onPinCurrentView={pinCurrentView}
                  onOpenOps={() => setOpsOpen(true)}
                  onWarmOps={() => {
                    void loadRecapsOpsPopover().catch(() => {});
                  }}
                />
              </Suspense>
            )}
          </div>

          {/* Right edge: Sort popover, Cards / Scan icon toggle, Review next + mobile overflow */}
          <div className="ml-auto flex items-center gap-1.5 shrink-0">
            <div className="hidden sm:block relative shrink-0" ref={sortMenuRef}>
              <button
                type="button"
                onClick={() => {
                  setTypeMenuOpen(false);
                  setWindowMenuOpen(false);
                  setMoreFiltersOpen(false);
                  setOpsOpen(false);
                  setMobileMoreOpen(false);
                  setSortMenuOpen((v) => !v);
                }}
                aria-haspopup="menu"
                aria-expanded={sortMenuOpen}
                aria-label="Sort recaps"
                className="rounded-[8px] px-2.5 py-1.5 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                style={
                  sortMenuOpen
                    ? { ...ghostBtn, borderColor: "var(--spark-text)" }
                    : ghostBtn
                }
              >
                <ArrowUpDown size={12} strokeWidth={1.9} aria-hidden="true" />
                <span>
                  {sortKey === "date-desc"
                    ? "Newest"
                    : sortKey === "date-asc"
                      ? "Oldest"
                      : sortKey === "needs-eyes"
                        ? "Needs Eyes"
                        : sortKey === "eng-desc"
                          ? "Engagements"
                          : "Units sold"}
                </span>
              </button>
              {sortMenuOpen && (
                <div
                  role="menu"
                  aria-label="Sort order"
                  className="absolute right-0 top-full mt-2 z-40 w-48 p-1.5 rounded-xl flex flex-col gap-0.5"
                  style={{
                    background: "var(--spark-surface, var(--spark-bg))",
                    border: "1px solid var(--spark-border)",
                    boxShadow: "var(--spark-elev-2, 0 14px 40px rgba(0,0,0,0.28))",
                  }}
                >
                  {(
                    [
                      ["date-desc", "Newest first"],
                      ["date-asc", "Oldest first"],
                      ...(flagsEnabled
                        ? ([["needs-eyes", "Needs Eyes first"]] as const)
                        : []),
                      ["eng-desc", "Most engagements"],
                      ["sold-desc", "Most products sold"],
                    ] as readonly (readonly [SortKey, string])[]
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      role="menuitemradio"
                      aria-checked={sortKey === key}
                      onClick={() => {
                        setSortKey(key);
                        setSortMenuOpen(false);
                      }}
                      className="px-3 py-2 rounded-lg text-xs font-semibold text-left cursor-pointer"
                      style={{
                        background:
                          sortKey === key
                            ? "rgba(var(--spark-ok-rgb),0.16)"
                            : "transparent",
                        color:
                          sortKey === key
                            ? "var(--spark-ok-ink)"
                            : "var(--spark-text)",
                      }}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div
              role="group"
              aria-label="Recap view layout"
              className="hidden sm:inline-flex pill-group shrink-0"
            >
              <button
                type="button"
                onClick={() => setDensity("cards")}
                aria-pressed={density === "cards"}
                aria-label="Cards view"
                title="Cards view"
                className={`pill-btn !py-1 !px-2 !text-xs inline-flex items-center gap-1 cursor-pointer ${
                  density === "cards" ? "on" : ""
                }`}
              >
                <LayoutGrid size={13} strokeWidth={1.85} aria-hidden="true" />
                <span className="hidden sm:inline">Cards</span>
              </button>
              <button
                type="button"
                onClick={() => setDensity("compact")}
                aria-pressed={density === "compact"}
                aria-label="Scan view"
                title="Scan view"
                className={`pill-btn !py-1 !px-2 !text-xs inline-flex items-center gap-1 cursor-pointer ${
                  density === "compact" ? "on" : ""
                }`}
              >
                <List size={13} strokeWidth={1.85} aria-hidden="true" />
                <span className="hidden sm:inline">Scan</span>
              </button>
              {!isClient ? (
                <button
                  type="button"
                  data-testid="recaps-split-inspect-toggle"
                  onClick={() => {
                    setSplitInspect((prev) => {
                      const next = !prev;
                      if (next && !peekUuid && visibleRecaps.length > 0) {
                        openPeek(visibleRecaps[0].uuid);
                      }
                      return next;
                    });
                  }}
                  aria-pressed={splitInspect}
                  aria-label="Split inspect pane"
                  title="Dock Quick Inspect side-by-side while triaging"
                  className={`pill-btn !py-1 !px-2 !text-xs inline-flex items-center gap-1 cursor-pointer ${
                    splitInspect ? "on" : ""
                  }`}
                >
                  <PanelRight size={13} strokeWidth={1.85} aria-hidden="true" />
                  <span className="hidden sm:inline">Split</span>
                </button>
              ) : null}
            </div>

            {/* Mobile (< sm) overflow menu tucking secondary sort, layout, export & ops controls */}
            <div className="relative shrink-0 sm:hidden" ref={mobileMoreRef}>
              <button
                type="button"
                data-testid="recaps-mobile-more-btn"
                onClick={() => {
                  setTypeMenuOpen(false);
                  setWindowMenuOpen(false);
                  setMoreFiltersOpen(false);
                  setOpsOpen(false);
                  setSortMenuOpen(false);
                  setMobileMoreOpen((v) => !v);
                }}
                onPointerEnter={() => {
                  void loadRecapsOpsPopover().catch(() => {});
                }}
                onFocus={() => {
                  void loadRecapsOpsPopover().catch(() => {});
                }}
                aria-haspopup="menu"
                aria-expanded={mobileMoreOpen}
                aria-label="More recap actions"
                className="rounded-[8px] px-2.5 py-1.5 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                style={
                  mobileMoreOpen ||
                  sortKey !== "date-desc" ||
                  activationFilter !== "all" ||
                  datePreset !== "30d" ||
                  triageFilter !== "all" ||
                  (!isClient && unlistedSkusOnly)
                    ? {
                        ...ghostBtn,
                        borderColor: "var(--spark-text)",
                        background: "var(--spark-selected-bg)",
                        color: "var(--spark-text)",
                      }
                    : ghostBtn
                }
              >
                <MoreHorizontal size={14} strokeWidth={1.9} aria-hidden="true" />
                <span>Filters</span>
              </button>
              {mobileMoreOpen && (
                <div
                  role="menu"
                  aria-label="Mobile recap toolbar actions"
                  className="absolute right-0 top-full mt-2 z-40 w-60 max-w-[calc(100vw-2rem)] max-h-[75dvh] overflow-y-auto p-1.5 rounded-xl flex flex-col gap-0.5"
                  style={{
                    background: "var(--spark-surface, var(--spark-bg))",
                    border: "1px solid var(--spark-border)",
                    boxShadow: "var(--spark-elev-2, 0 14px 40px rgba(0,0,0,0.28))",
                  }}
                >
                  <span
                    className="mono text-[10px] uppercase px-2.5 pt-1 pb-0.5"
                    style={{
                      letterSpacing: "0.12em",
                      color: "var(--spark-text-meta)",
                    }}
                  >
                    Date window
                  </span>
                  <div className="grid grid-cols-2 gap-1 px-1 pb-1">
                    {(
                      [
                        ["30d", "30 days"],
                        ["60d", "60 days"],
                        ["90d", "90 days"],
                        ["all", "All time"],
                      ] as const
                    ).map(([p, label]) => (
                      <button
                        key={p}
                        type="button"
                        role="menuitemradio"
                        aria-checked={datePreset === p}
                        onClick={() => {
                          applyDatePreset(p);
                          setMobileMoreOpen(false);
                        }}
                        className="px-2 py-1.5 rounded-lg text-xs font-semibold text-left cursor-pointer"
                        style={{
                          background:
                            datePreset === p
                              ? "rgba(var(--spark-ok-rgb),0.16)"
                              : "transparent",
                          color:
                            datePreset === p
                              ? "var(--spark-ok-ink)"
                              : "var(--spark-text)",
                        }}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <div
                    role="separator"
                    className="my-1"
                    style={{
                      borderTop: "1px solid var(--spark-hairline, var(--spark-border))",
                    }}
                  />
                  <span
                    className="mono text-[10px] uppercase px-2.5 pt-0.5 pb-0.5"
                    style={{
                      letterSpacing: "0.12em",
                      color: "var(--spark-text-meta)",
                    }}
                  >
                    Type
                  </span>
                  {typeChips.map((chip) => {
                    const active = activationFilter === chip.key;
                    return (
                      <button
                        key={chip.key}
                        type="button"
                        role="menuitemradio"
                        aria-checked={active}
                        onClick={() => {
                          setActivationFilter(chip.key);
                          setMobileMoreOpen(false);
                        }}
                        className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-left flex items-center justify-between gap-2 cursor-pointer"
                        style={{
                          background: active
                            ? "rgba(var(--spark-ok-rgb),0.16)"
                            : "transparent",
                          color: active ? "var(--spark-ok-ink)" : "var(--spark-text)",
                        }}
                      >
                        <span>{chip.label}</span>
                        {typeof chip.count === "number" ? (
                          <span className="mono text-[10px] opacity-70 tab-num">
                            {chip.count}
                          </span>
                        ) : null}
                      </button>
                    );
                  })}
                  {!isClient &&
                    pipelineKey === "needs_review" &&
                    triageEnabled &&
                    triageReady &&
                    (triageCounts.clean > 0 || triageCounts.needsEyes > 0) && (
                      <>
                        <div
                          role="separator"
                          className="my-1"
                          style={{
                            borderTop:
                              "1px solid var(--spark-hairline, var(--spark-border))",
                          }}
                        />
                        <span
                          className="mono text-[10px] uppercase px-2.5 pt-0.5 pb-0.5"
                          style={{
                            letterSpacing: "0.12em",
                            color: "var(--spark-text-meta)",
                          }}
                        >
                          Triage
                        </span>
                        <button
                          type="button"
                          role="menuitemcheckbox"
                          aria-checked={triageFilter === "clean"}
                          onClick={() => {
                            setTriageFilter((prev) =>
                              prev === "clean" ? "all" : "clean",
                            );
                            setMobileMoreOpen(false);
                          }}
                          className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-left flex items-center justify-between gap-2 cursor-pointer tab-num"
                          style={{
                            background:
                              triageFilter === "clean"
                                ? "var(--spark-ok-bg)"
                                : "transparent",
                            color:
                              triageFilter === "clean"
                                ? "var(--spark-ok-ink)"
                                : "var(--spark-text)",
                          }}
                        >
                          <span>Clean to approve</span>
                          <span className="mono text-[10px] opacity-80">
                            {triageCounts.clean}
                          </span>
                        </button>
                        {triageCounts.needsEyes > 0 ? (
                          <button
                            type="button"
                            role="menuitemcheckbox"
                            aria-checked={triageFilter === "needs_eyes"}
                            onClick={() => {
                              setTriageFilter((prev) =>
                                prev === "needs_eyes" ? "all" : "needs_eyes",
                              );
                              setMobileMoreOpen(false);
                            }}
                            className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-left flex items-center justify-between gap-2 cursor-pointer tab-num"
                            style={{
                              background:
                                triageFilter === "needs_eyes"
                                  ? "rgba(239, 90, 42, 0.12)"
                                  : "transparent",
                              color:
                                triageFilter === "needs_eyes"
                                  ? "var(--spark-orange)"
                                  : "var(--spark-text)",
                            }}
                          >
                            <span>Needs Eyes</span>
                            <span className="mono text-[10px] opacity-80">
                              {triageCounts.needsEyes}
                            </span>
                          </button>
                        ) : null}
                      </>
                    )}
                  <div
                    role="separator"
                    className="my-1"
                    style={{
                      borderTop: "1px solid var(--spark-hairline, var(--spark-border))",
                    }}
                  />
                  <span
                    className="mono text-[10px] uppercase px-2.5 pt-1 pb-0.5"
                    style={{
                      letterSpacing: "0.12em",
                      color: "var(--spark-text-meta)",
                    }}
                  >
                    View
                  </span>
                  <button
                    type="button"
                    role="menuitemradio"
                    aria-checked={density === "cards"}
                    onClick={() => {
                      setDensity("cards");
                      setMobileMoreOpen(false);
                    }}
                    className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-left inline-flex items-center gap-2 cursor-pointer"
                    style={{
                      background:
                        density === "cards"
                          ? "rgba(var(--spark-ok-rgb),0.16)"
                          : "transparent",
                      color:
                        density === "cards"
                          ? "var(--spark-ok-ink)"
                          : "var(--spark-text)",
                    }}
                  >
                    <LayoutGrid size={13} strokeWidth={1.85} aria-hidden="true" />
                    <span>Cards view</span>
                  </button>
                  <button
                    type="button"
                    role="menuitemradio"
                    aria-checked={density === "compact"}
                    onClick={() => {
                      setDensity("compact");
                      setMobileMoreOpen(false);
                    }}
                    className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-left inline-flex items-center gap-2 cursor-pointer"
                    style={{
                      background:
                        density === "compact"
                          ? "rgba(var(--spark-ok-rgb),0.16)"
                          : "transparent",
                      color:
                        density === "compact"
                          ? "var(--spark-ok-ink)"
                          : "var(--spark-text)",
                    }}
                  >
                    <List size={13} strokeWidth={1.85} aria-hidden="true" />
                    <span>Scan view</span>
                  </button>
                  <div
                    role="separator"
                    className="my-1"
                    style={{
                      borderTop: "1px solid var(--spark-hairline, var(--spark-border))",
                    }}
                  />
                  <span
                    className="mono text-[10px] uppercase px-2.5 pt-0.5 pb-0.5"
                    style={{
                      letterSpacing: "0.12em",
                      color: "var(--spark-text-meta)",
                    }}
                  >
                    Sort
                  </span>
                  {(
                    [
                      ["date-desc", "Newest first"],
                      ["date-asc", "Oldest first"],
                      ...(flagsEnabled
                        ? ([["needs-eyes", "Needs Eyes first"]] as const)
                        : []),
                      ["eng-desc", "Most engagements"],
                      ["sold-desc", "Most products sold"],
                    ] as readonly (readonly [SortKey, string])[]
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      role="menuitemradio"
                      aria-checked={sortKey === key}
                      onClick={() => {
                        setSortKey(key);
                        setMobileMoreOpen(false);
                      }}
                      className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-left cursor-pointer"
                      style={{
                        background:
                          sortKey === key
                            ? "rgba(var(--spark-ok-rgb),0.16)"
                            : "transparent",
                        color:
                          sortKey === key
                            ? "var(--spark-ok-ink)"
                            : "var(--spark-text)",
                      }}
                    >
                      {label}
                    </button>
                  ))}
                  <div
                    role="separator"
                    className="my-1"
                    style={{
                      borderTop: "1px solid var(--spark-hairline, var(--spark-border))",
                    }}
                  />
                  {!isClient ? (
                    <button
                      type="button"
                      role="menuitemcheckbox"
                      aria-checked={unlistedSkusOnly}
                      onClick={() => {
                        setUnlistedSkusOnly((prev) => !prev);
                        setMobileMoreOpen(false);
                      }}
                      className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-left flex items-center justify-between gap-2 cursor-pointer tab-num"
                      style={{
                        background: unlistedSkusOnly
                          ? "rgba(239, 90, 42, 0.12)"
                          : "transparent",
                        color: unlistedSkusOnly
                          ? "var(--spark-orange)"
                          : "var(--spark-text)",
                      }}
                    >
                      <span>Unlisted SKUs</span>
                      {unlistedSkuCount > 0 ? (
                        <span className="mono text-[10px] opacity-80">
                          {unlistedSkuCount}
                        </span>
                      ) : null}
                    </button>
                  ) : null}
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMobileMoreOpen(false);
                      setOpsOpen(true);
                    }}
                    className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-left cursor-pointer"
                    style={{ color: "var(--spark-text)", background: "transparent" }}
                  >
                    Export CSV / Sheets…
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMobileMoreOpen(false);
                      showAllPublished();
                    }}
                    className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-left cursor-pointer"
                    style={{ color: "var(--spark-text)", background: "transparent" }}
                  >
                    All published
                  </button>
                  {removableChips.length > 0 || !isClient ? (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMobileMoreOpen(false);
                        pinCurrentView();
                      }}
                      className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-left cursor-pointer"
                      style={{ color: "var(--spark-text)", background: "transparent" }}
                    >
                      + Pin current view
                    </button>
                  ) : null}
                </div>
              )}
            </div>

            {!isClient && (
              <button
                type="button"
                disabled={reviewNextBusy}
                onClick={() => {
                  void openNextReview();
                }}
                className="rounded-[8px] px-3 py-1.5 text-xs font-bold shrink-0 cursor-pointer tab-num"
                style={{
                  color: "var(--spark-on-accent)",
                  background: "var(--spark-lime)",
                  border: "1px solid var(--spark-lime)",
                  opacity: reviewNextBusy ? 0.6 : 1,
                }}
              >
                {reviewNextBusy
                  ? "Opening…"
                  : `Review next${visibleReviewCount ? ` · ${visibleReviewCount}` : ""}`}
              </button>
            )}
          </div>

          {/* Export / Import popover when opened from + More */}
          {opsOpen && (
            <Suspense fallback={null}>
              <RecapsOpsPopover
                panelRef={opsPanelRef}
                isClient={isClient}
                visibleRecaps={visibleRecaps}
                onClose={() => setOpsOpen(false)}
              />
            </Suspense>
          )}
        </div>

        {!isClient &&
          pipelineKey === "needs_review" &&
          triageEnabled &&
          triageReady &&
          triageFilter === "needs_eyes" && (
            <div
              data-testid="triage-reason-bucket-bar"
              role="group"
              aria-label="Filter Needs Eyes by exception type"
              className="flex items-center gap-1.5 flex-wrap px-1"
            >
              {TRIAGE_REASON_BUCKETS.map((bucket) => {
                const count = reasonBucketCounts[bucket.key] ?? 0;
                const active = triageReasonBucket === bucket.key;
                const empty = bucket.key !== "all" && count === 0;
                return (
                  <button
                    key={bucket.key}
                    type="button"
                    aria-pressed={active}
                    disabled={empty && !active}
                    onClick={() => setTriageReasonBucket(bucket.key)}
                    className="rounded-full px-2.5 py-1 text-xs font-semibold cursor-pointer transition tab-num disabled:opacity-40 disabled:cursor-default"
                    style={
                      active
                        ? {
                            background: "rgba(239, 90, 42, 0.14)",
                            border: "1px solid var(--spark-orange)",
                            color: "var(--spark-orange)",
                          }
                        : {
                            background: "var(--spark-surface)",
                            border: "1px solid var(--spark-border)",
                            color: "var(--spark-text-secondary)",
                          }
                    }
                  >
                    {bucket.label} ({count})
                  </button>
                );
              })}
            </div>
          )}

        <TerritoryScopeBadge
          scope={territoryScope}
          onResetToNational={() => setTerritoryMode("national")}
        />

        <ActiveFilterStrip
          chips={removableChips}
          onResetAll={clearAllFilters}
        />

        {isFilterPending ? (
          <div className="spark-transition-hairline" aria-hidden />
        ) : null}

        {/* Inline .tab-num summary strip replacing multi-card bento stack */}
        <div
          className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 px-3 py-2 rounded-xl text-xs tab-num"
          aria-label="Recap totals in view"
          style={{
            background: "var(--spark-surface)",
            border: "1px solid var(--spark-hairline, var(--spark-border))",
            color: "var(--spark-text-secondary)",
          }}
        >
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span aria-label="Current recap filter context">
              <strong style={{ color: "var(--spark-text)" }}>
                {meta.filteredTotal.toLocaleString()}
              </strong>
              {" of "}
              <strong style={{ color: "var(--spark-text)" }}>
                <CountReel value={meta.total} />
              </strong>
              {" recaps"}
              {" · "}
              <span style={{ color: "var(--spark-text-meta)" }}>{windowLabel}</span>
            </span>
            {demoteEngWhenConvIsLime(
              recapListKpis({
                filteredTotal: meta.filteredTotal,
                loaded: meta.loaded,
                total: meta.total,
                engagements: meta.totalConsumers,
                sold: meta.totalProducts,
                conversionEngagements: meta.conversionConsumers,
                conversionSold: meta.conversionProducts,
                conversionDryDemos: meta.conversionDryDemos,
                notInTotals: meta.notInTotals,
                recapType: activationFilter,
              }),
            )
              .filter((k) => k.label !== "Recaps")
              .map((k) => (
                <span key={k.label} className="inline-flex items-center gap-1">
                  <span aria-hidden style={{ color: "var(--spark-text-meta)" }}>
                    ·
                  </span>
                  <strong
                    style={{
                      color:
                        k.tone === "lime"
                          ? "var(--spark-ok-ink)"
                          : k.tone === "orange"
                            ? "var(--spark-orange)"
                            : "var(--spark-text)",
                    }}
                  >
                    {k.value}
                  </strong>
                  <span style={{ color: "var(--spark-text-meta)" }}>
                    {k.label.toLowerCase()}
                  </span>
                </span>
              ))}
          </div>
          {(() => {
            const defaultStatusForRole: StatusKey = isClient
              ? "approved"
              : "needs_review";
            const hasPinnableFilter =
              removableChips.length > 0 ||
              Boolean(search.trim()) ||
              (retailerFilter !== "all" && Boolean(retailerFilter)) ||
              (stateFilter !== "all" && Boolean(stateFilter)) ||
              (!isClient && Boolean(baName.trim())) ||
              activationFilter !== "all" ||
              Boolean(dateFrom) ||
              Boolean(dateTo) ||
              statusFilter !== defaultStatusForRole;
            return (
              <div
                className="flex flex-wrap items-center gap-1.5"
                aria-label="Pinned filter views"
              >
                {savedViews.map((v) => {
                  const active = isSavedViewActive(v);
                  return (
                    <span
                      key={v.name}
                      className="inline-flex items-center rounded-lg overflow-hidden text-xs transition"
                      style={{
                        border: active
                          ? "1px solid var(--spark-ok-ink)"
                          : "1px solid var(--spark-border)",
                        background: active
                          ? "var(--spark-ok-bg)"
                          : "var(--spark-bg)",
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => applyView(v)}
                        aria-pressed={active}
                        className="px-2 py-0.5 font-medium hover:opacity-85 cursor-pointer"
                        style={{
                          color: "var(--spark-text)",
                          background: "transparent",
                          border: 0,
                        }}
                        title={`Apply pinned view "${v.name}"`}
                      >
                        {v.name}
                      </button>
                      <button
                        type="button"
                        aria-label={`Remove saved view ${v.name}`}
                        onClick={() =>
                          persistViews(
                            savedViews.filter((sv) => sv.name !== v.name),
                          )
                        }
                        className="px-1.5 py-0.5 hover:opacity-85 cursor-pointer"
                        style={{
                          color: "var(--spark-text-meta)",
                          background: "transparent",
                          borderLeft:
                            "1px solid var(--spark-hairline, var(--spark-border))",
                        }}
                      >
                        ×
                      </button>
                    </span>
                  );
                })}
                {isClient && savedViews.length === 0
                  ? clientStarterPresets.map((preset) => {
                      const active = isSavedViewActive(preset);
                      return (
                        <button
                          key={preset.name}
                          type="button"
                          onClick={() => applyView(preset)}
                          aria-pressed={active}
                          className="px-2 py-0.5 rounded-lg text-xs font-medium cursor-pointer transition hover:opacity-90"
                          style={{
                            border: active
                              ? "1px solid var(--spark-ok-ink)"
                              : "1px solid var(--spark-border)",
                            color: active
                              ? "var(--spark-ok-ink)"
                              : "var(--spark-text-secondary)",
                            background: active
                              ? "var(--spark-ok-bg)"
                              : "var(--spark-bg)",
                          }}
                          title={`Quick preset: ${preset.name}`}
                        >
                          {preset.name}
                        </button>
                      );
                    })
                  : null}
                {!isClient && savedViews.length === 0 ? (
                  <button
                    type="button"
                    onClick={() => applyView(quickStaffNeedsReview14d())}
                    className="px-2 py-0.5 rounded-lg text-xs font-medium cursor-pointer transition hover:opacity-90"
                    style={{
                      border: "1px solid var(--spark-border)",
                      color: "var(--spark-text-secondary)",
                      background: "var(--spark-bg)",
                    }}
                    title="Quick preset: recaps awaiting approval from the last 14 days"
                  >
                    Needs review · 14d
                  </button>
                ) : null}
                {hasPinnableFilter ? (
                  <button
                    type="button"
                    onClick={pinCurrentView}
                    className="px-2 py-0.5 rounded-lg text-xs font-semibold cursor-pointer transition hover:opacity-90"
                    style={{
                      border: "1px dashed var(--spark-border)",
                      color: "var(--spark-text)",
                      background: "transparent",
                    }}
                  >
                    + Pin view
                  </button>
                ) : null}
                <button
                  type="button"
                  data-testid="recaps-copy-view-link"
                  onClick={() => void handleCopyViewLink()}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-xs font-medium cursor-pointer transition hover:opacity-90"
                  style={{
                    border: viewLinkCopied
                      ? "1px solid var(--spark-ok-ink)"
                      : "1px solid var(--spark-border)",
                    color: viewLinkCopied
                      ? "var(--spark-ok-ink)"
                      : "var(--spark-text-secondary)",
                    background: viewLinkCopied
                      ? "var(--spark-ok-bg)"
                      : "var(--spark-bg)",
                  }}
                  title="Copy shareable link to this filtered recap view"
                >
                  {viewLinkCopied ? (
                    <>
                      <Check size={12} strokeWidth={1.75} aria-hidden="true" />
                      <span>Link copied</span>
                    </>
                  ) : (
                    <>
                      <Link2 size={12} strokeWidth={1.75} aria-hidden="true" />
                      <span>Copy view link</span>
                    </>
                  )}
                </button>
              </div>
            );
          })()}
        </div>


        {(() => {
          const dockedIdx = peekUuid
            ? visibleRecaps.findIndex((r) => r.uuid === peekUuid)
            : -1;
          const dockedRecap = dockedIdx >= 0 ? visibleRecaps[dockedIdx] : null;
          const showDockedSplit = Boolean(
            splitInspect && !isClient && dockedRecap,
          );
          const nextDockedRecap =
            dockedIdx >= 0 && dockedIdx < visibleRecaps.length - 1
              ? visibleRecaps[dockedIdx + 1]
              : null;

          const listNode = tenantId ? (
            <Suspense
              key={tenantUuid ?? tenantId}
              fallback={<RecapsCardGridSkeleton density={density} />}
            >
              <div className={isFilterPending ? "spark-pending-dim" : undefined}>
                <RecapsListInner
                  search={search}
                  retailerFilter={retailerFilter}
                  stateFilter={stateFilter}
                  rmmFilter={rmmFilter}
                  baName={baName}
                  statusFilter={statusFilter}
                  activationFilter={activationFilter}
                  queueEmpty={isQueueDefault}
                  dateFrom={dateFrom}
                  dateTo={dateTo}
                  sortKey={sortKey}
                  onMeta={onMeta}
                  onVisibleRecapsChange={updateVisibleRecaps}
                  onTriageBaseRecapsChange={updateTriageBaseRecaps}
                  selectedIds={selectedIds}
                  onToggleSelected={toggleSelected}
                  selectMode={selectMode}
                  filterChips={removableChips}
                  onClearFilters={clearAllFilters}
                  justApprovedIds={justApprovedIds}
                  refreshKey={refreshKey}
                  density={density}
                  needsStoreMap={needsStoreMap}
                  targetPage={page}
                  onPageChange={setPage}
                  returnFilters={returnFilters}
                  onOpenRecap={handleOpenRecap}
                  reviewFlagsById={reviewFlagsById}
                  triageFilter={isClient ? "all" : triageFilter}
                  triageReasonBucket={isClient ? "all" : triageReasonBucket}
                  triageById={isClient ? undefined : triageById}
                  merchSignalsById={isClient ? undefined : merchSignalsById}
                  unlistedSkusOnly={!isClient && unlistedSkusOnly}
                  focusedId={
                    focusedIdx >= 0 ? visibleRecaps[focusedIdx]?.uuid ?? null : null
                  }
                />
              </div>
            </Suspense>
          ) : (
            <RecapsCardGridSkeleton density={density} />
          );

          if (!showDockedSplit) return listNode;

          return (
            <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_420px] gap-4 items-start">
              <div className="min-w-0">{listNode}</div>
              <Suspense fallback={null}>
                <RecapQuickPeekSheet
                  mode="docked"
                  recap={formatPeekRecap(dockedRecap)}
                  nextRecap={formatPeekRecap(nextDockedRecap)}
                  open={Boolean(dockedRecap)}
                  onOpenChange={(next) => {
                    if (!next && !(isBulkApproving || approvePhase !== "idle")) {
                      setPeekUuid(null);
                      setSplitInspect(false);
                    }
                  }}
                  index={Math.max(0, dockedIdx)}
                  total={visibleRecaps.length}
                  onPrev={() => {
                    if (dockedIdx > 0) {
                      const prev = visibleRecaps[dockedIdx - 1];
                      if (prev) openPeek(prev.uuid);
                    }
                  }}
                  onNext={() => {
                    if (dockedIdx >= 0 && dockedIdx < visibleRecaps.length - 1) {
                      const nxt = visibleRecaps[dockedIdx + 1];
                      if (nxt) openPeek(nxt.uuid);
                    }
                  }}
                  isClient={isClient}
                  onRecapUpdated={() => {
                    setRefreshKey((k) => k + 1);
                    setFlagsRefreshKey((k) => k + 1);
                    triage.retry();
                  }}
                  forceApproved={
                    dockedRecap ? justApprovedIds.has(dockedRecap.id) : false
                  }
                  approving={isBulkApproving || approvePhase !== "idle"}
                  onApprove={(item) => {
                    const target = visibleRecaps.find((r) => r.uuid === item.uuid);
                    if (!target) return;
                    commitApproveTargets([target]);
                    if (
                      (statusFilter === "needs_review" || statusFilter === "draft") &&
                      dockedIdx >= 0 &&
                      dockedIdx < visibleRecaps.length - 1
                    ) {
                      const nxt = visibleRecaps[dockedIdx + 1];
                      if (nxt) openPeek(nxt.uuid);
                    }
                  }}
                  onApproveAndNext={(item) => {
                    const target = visibleRecaps.find((r) => r.uuid === item.uuid);
                    if (!target) return;
                    commitApproveTargets([target]);
                    if (dockedIdx >= 0 && dockedIdx < visibleRecaps.length - 1) {
                      const nxt = visibleRecaps[dockedIdx + 1];
                      if (nxt) openPeek(nxt.uuid);
                    }
                  }}
                  declining={isDecliningQuickPeek}
                  onDecline={(item, opts) => {
                    if (item.kind !== "custom") return;
                    commitDeclineQuickPeek({
                      variables: {
                        input: {
                          id: item.id,
                          reason: opts.reason,
                          notifyBa: opts.notifyBa,
                          requestRetake: opts.requestRetake,
                        },
                      },
                      onCompleted: (res) => {
                        const out = res.declineCustomRecap;
                        if (out?.success) {
                          showAlert(out.message || "Sent back to ambassador.", "success");
                          setRefreshKey((k) => k + 1);
                          void refreshSidebarCounts(environment, tenantId);
                          if (dockedIdx >= 0 && dockedIdx < visibleRecaps.length - 1) {
                            const nxt = visibleRecaps[dockedIdx + 1];
                            if (nxt) openPeek(nxt.uuid);
                          }
                        } else {
                          showAlert(out?.message || "Could not send recap back.", "error");
                        }
                      },
                      onError: (err) => showAlert(err.message, "error"),
                    });
                  }}
                  onCopyShareLink={async (item) => {
                    const url = buildPublicRecapShareUrl(
                      recapShareOrigin(),
                      item.shareToken,
                    );
                    if (!url) return;
                    try {
                      await navigator.clipboard.writeText(url);
                      const target = visibleRecaps.find((r) => r.uuid === item.uuid);
                      if (target) {
                        const byKind = idsByKind([target]);
                        commitMarkShared({
                          variables: {
                            input: {
                              recapIds: byKind.recapIds,
                              customRecapIds: byKind.customRecapIds,
                            },
                          },
                        });
                      }
                      showAlert("Copied public recap link.", "success");
                    } catch {
                      showAlert("Couldn't copy share link.", "warning");
                    }
                  }}
                  onOpenShareModal={(item) => {
                    const target = visibleRecaps.find((r) => r.uuid === item.uuid);
                    if (target) setPeekShareModalRecap(target);
                  }}
                  fullHref={
                    dockedRecap
                      ? recapHref(dockedRecap, statusFilter, activationFilter, returnFilters)
                      : undefined
                  }
                  onOpenFull={(item) => {
                    saveListScrollPosition();
                    const target = visibleRecaps.find((r) => r.uuid === item.uuid);
                    const href = target
                      ? recapHref(target, statusFilter, activationFilter, returnFilters)
                      : withRecapListReturn(
                          item.kind === "custom"
                            ? `/recap/view-custom/${item.uuid}`
                            : `/recap/view/${item.uuid}`,
                          statusFilter,
                          activationFilter,
                          returnFilters,
                        );
                    setPeekUuid(null);
                    navigate(href);
                  }}
                  onOpenRequest={(reqUuid) => {
                    saveListScrollPosition();
                    setPeekUuid(null);
                    navigate(`/request/view/${reqUuid}`, {
                      state: { from: "/recaps/list" },
                    });
                  }}
                  reviewFlags={
                    dockedRecap ? reviewFlagsById?.get(dockedRecap.id) : undefined
                  }
                  triageReasons={
                    dockedRecap && !isClient
                      ? triageById?.get(dockedRecap.id)?.reasons
                      : undefined
                  }
                  merchandisingSignals={
                    dockedRecap && !isClient
                      ? merchSignalsById.get(dockedRecap.id)
                      : undefined
                  }
                  needsEyesWhy={
                    dockedRecap
                      ? needsEyesWhyText(
                          isClient ? null : triageById?.get(dockedRecap.id),
                        )
                      : null
                  }
                />
              </Suspense>
            </div>
          );
        })()}

        {meta.total > 0 && meta.loaded > 0 && (
          <div className="flex flex-col items-center gap-2 py-2">
            <p
              className="mono text-[10px]"
              style={{
                letterSpacing: "0.16em",
                color: "var(--spark-muted, rgba(var(--spark-ink-rgb),0.5))",
              }}
            >
              Showing {meta.loaded} of {Math.max(meta.total, meta.loaded)}
              {meta.filteredTotal !== meta.loaded
                ? ` · ${meta.filteredTotal} match filters`
                : ""}
              {meta.loadingMore ? " · loading more" : ""}
            </p>
          </div>
        )}
      </div>

      {/* Sticky action bar — only renders when something is selected. */}
      {selectedIds.size > 0 && (
        <Suspense
          fallback={
            <div className="spark-floating-bulk-bar fixed bottom-5 inset-x-4 z-30 flex justify-center pointer-events-none">
              <div
                role="region"
                aria-label="Selected recaps actions"
                className="spark-floating-bulk-pill pointer-events-auto flex items-center gap-2"
              >
                <span className="spark-floating-bulk-count tab-num">
                  {selectedIds.size} selected
                </span>
              </div>
            </div>
          }
        >
          <RecapsBulkActionsBar
            isClient={isClient}
            selectedIds={selectedIds}
            selectedRecaps={selectedRecaps}
            allVisibleSelected={allVisibleSelected}
            approvePhase={approvePhase}
            isBulkApproving={isBulkApproving}
            isMarkingShared={isMarkingShared}
            onClearSelection={clearSelection}
            onToggleSelectAllVisible={toggleSelectAllVisible}
            onApproveSelected={approveSelected}
            onMarkSelectedShared={markSelectedShared}
            onRefresh={() => setRefreshKey((k) => k + 1)}
            onModalOpenChange={setBulkModalOpen}
          />
        </Suspense>
      )}

      {showHelp && (
        <Suspense fallback={null}>
          <RecapsKeyboardHelpModal onClose={() => setShowHelp(false)} />
        </Suspense>
      )}
      {pinViewPromptOpen && (
        <Suspense fallback={null}>
          <SparkPromptOverlay
            open={pinViewPromptOpen}
            kicker="Pin view"
            title="Name this filter view"
            description="Save your active search, retailer, state, status, and date filters for one-click reuse."
            placeholder={
              isClient
                ? "e.g. TX Retail — Last 30d"
                : "e.g. Needs review CA — 14d"
            }
            confirmLabel="Pin view"
            onConfirm={confirmPinCurrentView}
            onCancel={() => setPinViewPromptOpen(false)}
          />
        </Suspense>
      )}
      {(() => {
        if (splitInspect && !isClient) return null;
        const peekIdx = peekUuid
          ? visibleRecaps.findIndex((r) => r.uuid === peekUuid)
          : -1;
        const peekRecap = peekIdx >= 0 ? visibleRecaps[peekIdx] : null;
        if (!peekMounted && !peekRecap) return null;
        const nextPeekRecap =
          peekIdx >= 0 && peekIdx < visibleRecaps.length - 1
            ? visibleRecaps[peekIdx + 1]
            : null;
        return (
          <Suspense fallback={null}>
            <RecapQuickPeekSheet
              recap={formatPeekRecap(peekRecap)}
              nextRecap={formatPeekRecap(nextPeekRecap)}
              open={Boolean(peekRecap)}
              onOpenChange={(next) => {
                if (!next && !(isBulkApproving || approvePhase !== "idle")) {
                  setPeekUuid(null);
                }
              }}
              index={Math.max(0, peekIdx)}
              total={visibleRecaps.length}
              onPrev={() => {
                if (peekIdx > 0) {
                  const prev = visibleRecaps[peekIdx - 1];
                  if (prev) openPeek(prev.uuid);
                }
              }}
              onNext={() => {
                if (peekIdx >= 0 && peekIdx < visibleRecaps.length - 1) {
                  const nxt = visibleRecaps[peekIdx + 1];
                  if (nxt) openPeek(nxt.uuid);
                }
              }}
              isClient={isClient}
              onRecapUpdated={() => {
                    setRefreshKey((k) => k + 1);
                    setFlagsRefreshKey((k) => k + 1);
                  }}
              forceApproved={
                peekRecap ? justApprovedIds.has(peekRecap.id) : false
              }
              approving={isBulkApproving || approvePhase !== "idle"}
              onApprove={(item) => {
                const target = visibleRecaps.find((r) => r.uuid === item.uuid);
                if (!target) return;
                commitApproveTargets([target]);
                if (
                  (statusFilter === "needs_review" || statusFilter === "draft") &&
                  peekIdx >= 0 &&
                  peekIdx < visibleRecaps.length - 1
                ) {
                  const nxt = visibleRecaps[peekIdx + 1];
                  if (nxt) openPeek(nxt.uuid);
                }
              }}
              onApproveAndNext={(item) => {
                const target = visibleRecaps.find((r) => r.uuid === item.uuid);
                if (!target) return;
                commitApproveTargets([target]);
                if (peekIdx >= 0 && peekIdx < visibleRecaps.length - 1) {
                  const nxt = visibleRecaps[peekIdx + 1];
                  if (nxt) openPeek(nxt.uuid);
                }
              }}
              declining={isDecliningQuickPeek}
              onDecline={(item, opts) => {
                if (item.kind !== "custom") return;
                commitDeclineQuickPeek({
                  variables: {
                    input: {
                      id: item.id,
                      reason: opts.reason,
                      notifyBa: opts.notifyBa,
                      requestRetake: opts.requestRetake,
                    },
                  },
                  onCompleted: (res) => {
                    const out = res.declineCustomRecap;
                    if (out?.success) {
                      showAlert(out.message || "Sent back to ambassador.", "success");
                      setRefreshKey((k) => k + 1);
                      void refreshSidebarCounts(environment, tenantId);
                      if (peekIdx >= 0 && peekIdx < visibleRecaps.length - 1) {
                        const nxt = visibleRecaps[peekIdx + 1];
                        if (nxt) openPeek(nxt.uuid);
                      }
                    } else {
                      showAlert(out?.message || "Could not send recap back.", "error");
                    }
                  },
                  onError: (err) => showAlert(err.message, "error"),
                });
              }}
              onCopyShareLink={async (item) => {
                const url = buildPublicRecapShareUrl(
                  recapShareOrigin(),
                  item.shareToken,
                );
                if (!url) return;
                try {
                  await navigator.clipboard.writeText(url);
                  const target = visibleRecaps.find((r) => r.uuid === item.uuid);
                  if (target) {
                    const byKind = idsByKind([target]);
                    commitMarkShared({
                      variables: {
                        input: {
                          recapIds: byKind.recapIds,
                          customRecapIds: byKind.customRecapIds,
                        },
                      },
                    });
                  }
                  showAlert("Copied public recap link.", "success");
                } catch {
                  showAlert("Couldn't copy share link.", "warning");
                }
              }}
              onOpenShareModal={(item) => {
                const target = visibleRecaps.find((r) => r.uuid === item.uuid);
                if (target) setPeekShareModalRecap(target);
              }}
              fullHref={
                peekRecap
                  ? recapHref(peekRecap, statusFilter, activationFilter, returnFilters)
                  : undefined
              }
              onOpenFull={(item) => {
                saveListScrollPosition();
                const target = visibleRecaps.find((r) => r.uuid === item.uuid);
                const href = target
                  ? recapHref(target, statusFilter, activationFilter, returnFilters)
                  : withRecapListReturn(
                      item.kind === "custom"
                        ? `/recap/view-custom/${item.uuid}`
                        : `/recap/view/${item.uuid}`,
                      statusFilter,
                      activationFilter,
                      returnFilters,
                    );
                setPeekUuid(null);
                navigate(href);
              }}
              onOpenRequest={(reqUuid) => {
                saveListScrollPosition();
                setPeekUuid(null);
                navigate(`/request/view/${reqUuid}`, {
                  state: { from: "/recaps/list" },
                });
              }}
              reviewFlags={
                peekRecap ? reviewFlagsById?.get(peekRecap.id) : undefined
              }
              triageReasons={
                peekRecap && !isClient
                  ? triageById?.get(peekRecap.id)?.reasons
                  : undefined
              }
              merchandisingSignals={
                peekRecap && !isClient
                  ? merchSignalsById.get(peekRecap.id)
                  : undefined
              }
              needsEyesWhy={
                peekRecap
                  ? needsEyesWhyText(
                      isClient ? null : triageById?.get(peekRecap.id),
                    )
                  : null
              }
            />
          </Suspense>
        );
      })()}
      {peekShareModalRecap?.shareToken ? (
        <Suspense fallback={null}>
          <ShareRecapModal
            recapId={peekShareModalRecap.id}
            kind={peekShareModalRecap.kind}
            shareToken={peekShareModalRecap.shareToken}
            recapName={
              isClient
                ? formatClientSafeRecapTitle(peekShareModalRecap.name, {
                    brandName: brandDisplayName,
                    retailerName:
                      peekShareModalRecap.retailerName &&
                      peekShareModalRecap.retailerName !== "—"
                        ? peekShareModalRecap.retailerName
                        : null,
                  }) || peekShareModalRecap.name
                : peekShareModalRecap.name
            }
            onClose={() => setPeekShareModalRecap(null)}
          />
        </Suspense>
      ) : null}
      {confirmApproveCleanTargets ? (
        <Suspense fallback={null}>
          <SparkConfirm
            kicker="Confidence-gated approval"
            title={`Approve ${confirmApproveCleanTargets.length} clean recap${confirmApproveCleanTargets.length === 1 ? "" : "s"}?`}
            body="The server re-verifies that every recap passes Clean QA with zero open flags before approving and emailing the brand. Any flagged recaps are automatically held back for review."
            confirmLabel={`Approve ${confirmApproveCleanTargets.length} clean`}
            busy={isBulkApprovingClean}
            onConfirm={() => executeApproveAllClean(confirmApproveCleanTargets)}
            onCancel={() => setConfirmApproveCleanTargets(null)}
          />
        </Suspense>
      ) : null}
    </Layout>
  );
}
