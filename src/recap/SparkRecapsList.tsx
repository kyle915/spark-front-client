import SparkGhostButton from "@/shared/SparkGhostButton";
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
import { storePlace } from "./storePlace";
import { formatShortEntityCode } from "@/utils/shortEntityCode";
import {
  useMutation,
  useRelayEnvironment,
} from "react-relay/hooks";
import { fetchQuery } from "relay-runtime";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router";
import Layout from "@/layout/Layout";
import { RecapsCardGridSkeleton } from "@/layout/PageSkeletons";
import { thumbUrl } from "@/utils/thumb";
import { RecapListKindsQuery } from "@/api/queries/RecapListKindsQuery";
import type { RecapListKindsQuery as RecapListKindsQueryType } from "@api/queries/__generated__/RecapListKindsQuery.graphql";
import { RecapSourceBadge } from "@/recap/RecapSourceBadge";
import { RecapPhotoImg } from "@/recap/RecapPhotoImg";
import { coActivationLabel } from "@/recap/coActivationLabel";
import { ThirdPartyRecapBadge } from "@/recap/ThirdPartyRecapBadge";
import { recapApprovalMeta } from "@/recap/recapApprovalMeta";
import { BulkApproveRecapsMutation } from "@/api/mutations/BulkApproveRecapsMutation";
import { DeclineCustomRecapMutation } from "@/api/mutations/RecapOpsQaMutations";
import { bulkApproveMessage, idsByKind, selectedRows } from "@/recap/recapSelection";
import type { BulkApproveRecapsMutation as BulkApproveRecapsMutationType } from "@api/mutations/__generated__/BulkApproveRecapsMutation.graphql";
import type { RecapOpsQaMutationsDeclineCustomMutation as DeclineCustomMutationType } from "@api/mutations/__generated__/RecapOpsQaMutationsDeclineCustomMutation.graphql";
import { MarkRecapsSharedMutation } from "@/api/mutations/MarkRecapsSharedMutation";
import type { MarkRecapsSharedMutation as MarkRecapsSharedMutationType } from "@api/mutations/__generated__/MarkRecapsSharedMutation.graphql";
import { useAuthStore } from "@/store/authStore";
import { useAlertStore } from "@/store/alertStore";
import {
  useActiveTerritoryScope,
  useTerritoryStore,
} from "@/store/territoryStore";
import TerritoryScopeBadge from "@/shared/TerritoryScopeBadge";
import useBaLabel from "@/hooks/useBaLabel";
import useSparkRole from "@/hooks/useSparkRole";
import SparkPageHeader from "@/shared/SparkPageHeader";
import SparkHubTabs from "@/shared/SparkHubTabs";
import { recapsHubTabsFor } from "@/shared/sparkHubNav";
import SidebarTabCount from "@/shared/SidebarTabCount";
import { recapRowStatus } from "./recapRowStatus";
import { recapFileUrl } from "@/utils/recapFileUrl";
import { showsMissingRecaps } from "@/field/missingRecaps";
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
import { recapListKpis } from "@/shared/sparkStat";
import { fetchUnifiedRecapsPage } from "./unifiedRecapsFetch";
import {
  buildRecapListSearchParams,
  consumeRecapsListNeedsRefresh,
  readRecapListUrlFilters,
  recapIsEmptyShell,
  recapListStatusWord,
  recapListServerFilters,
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
  recapTypeForRow,
  type RecapActivationFilter,
} from "@/lib/activationBucket";
import { NeedsEyesWhy } from "./NeedsEyesWhy";
import { RecapReviewFlagBadges } from "./RecapReviewFlagBadges";
import { useRecapReviewFlags } from "./useRecapReviewFlags";
import { humanizeSnakeKeys, type ReviewFlagSummary } from "./reviewCheckDisplay";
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
  resolvedRecapTriageLabel,
  type RecapTriageFilter,
} from "./recapTriage";
import { useRecapReviewTriage } from "./useRecapReviewTriage";
import { RecapReviewTriageQuery } from "@/api/queries/RecapReviewTriageQuery";
import type { RecapReviewTriageQuery as RecapReviewTriageQueryType } from "@api/queries/__generated__/RecapReviewTriageQuery.graphql";
import { buildPublicRecapShareUrl } from "./recapQuickPeek";
import { formatClientSafeRecapTitle } from "./clientRecapTitle";
import {
  classifyRecapChannelBadge,
  recapChannelBadgeStyle,
  resolveRecapChannelStats,
} from "./recapChannelHelpers";
import { tenantDisplayName } from "@/utils/tenantDisplayName";
import {
  DAYS_30_ISO,
  DAYS_60_ISO,
  DAYS_7_ISO,
  DAYS_90_ISO,
  RECAPS_LIST_SCROLL_TTL_MS,
  TODAY_ISO,
  TRIAGE_REASON_BUCKETS,
  buildRecapsScrollStorageKey,
  conversionStr,
  demoteEngWhenConvIsLime,
  ghostBtn,
  isRenderablePhotoUrl,
  quickStaffNeedsReview14d,
  recapTotalsComplete,
  readRecapsScrollTop,
  recapHref,
  recapTriageReasonBuckets,
  reviewRecapPath,
  toStateCode,
  writeRecapsScrollTop,
  type CustomRecapNode,
  type LegacyRecapNode,
  type Meta,
  type Recap,
  type RecapMerchandisingSignal,
  type SavedView,
  type SortKey,
  type StatusKey,
  type TriageReasonBucket,
} from "./recapListHelpers";
import { RecapsListInner } from "./RecapsListData";
import { RecapsMobileOverflowMenu } from "./RecapsMobileOverflowMenu";
import { CanEdit } from "@/shared/ViewOnly";

export type { Recap, RecapMerchandisingSignal, TriageReasonBucket };
// eslint-disable-next-line react-refresh/only-export-components
export { isRenderablePhotoUrl };

const loadRecapQuickPeekSheet = () => import("./RecapQuickPeekSheet");
const RecapQuickPeekSheet = lazy(loadRecapQuickPeekSheet);
const ShareRecapModal = lazy(
  () => import("@/recap/components/ShareRecapModal"),
);
const loadRecapsMoreFiltersPopover = () => import("./RecapsMoreFiltersPopover");
const RecapsMoreFiltersPopover = lazy(loadRecapsMoreFiltersPopover);
const loadRecapsOpsPopover = () => import("./RecapsOpsPopover");
const RecapsOpsPopover = lazy(loadRecapsOpsPopover);
const loadRecapsBulkActionsBar = () => import("./RecapsBulkActionsBar");
const RecapsBulkActionsBar = lazy(loadRecapsBulkActionsBar);
const RecapsKeyboardHelpModal = lazy(() => import("./RecapsKeyboardHelpModal"));
const SparkPromptOverlay = lazy(() => import("@/shared/SparkPromptOverlay"));
const SparkConfirm = lazy(() => import("@/shared/SparkConfirm"));

/**
 * Spark v2 — Recaps list.
 * Wireframe: spark-demo/index.html lines 1183-1224 + realRecapCard.
 */

const SlaHours: React.FC<{ since: string }> = ({ since }) => {
  const ms = Date.now() - new Date(since).getTime();
  if (!Number.isFinite(ms) || ms < 0) return null;
  const hours = ms / 3_600_000;
  const days = hours / 24;
  const label = hours < 24 ? `${Math.max(1, Math.round(hours))}h since event` : `${Math.round(days)}d since event`;
  const color = days > 9 ? "var(--spark-orange)" : hours > 3 ? "var(--spark-warn-ink, #f5c042)" : "var(--spark-faint, rgba(var(--spark-ink-rgb),0.38))";
  return (
    <p className="mono text-xs mt-1" style={{ letterSpacing: "0.06em", color }} title="Time since the activation — 3h is the sell, not 9 days.">
      {label}
    </p>
  );
};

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
  eventAddress?: string | null;
  activePipeline?: StatusKey;
  linkRef?: React.Ref<HTMLAnchorElement>;
}> = ({ recap, href, onOpenRequest, onShare, selected, onToggleSelect, showSla, forceApproved, onPushToPlan, onOpenRecap, reviewFlags, needsEyesWhy, merchandisingSignals, brandName, eventAddress, activePipeline, linkRef }) => {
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
  const store = storePlace({
    title: recap.name,
    retailerName: recap.retailerName,
    address: eventAddress,
    state: recap.stateCode,
    brandName: resolvedBrandName,
  });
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
  const cardHeading = store.name || displayTitle;
  const hideRedundantPhotoStatus =
    (isClient && status.tone === "done") ||
    (activePipeline === "needs_review" &&
      status.tone === "attention" &&
      statusText === "Needs review");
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
    className={`spark-card hov cursor-pointer relative ${
      menuOpen ? "overflow-visible z-30" : "spark-cv-card overflow-hidden"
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
      ref={linkRef}
      to={href}
      onClick={(e) => onOpenRecap?.(recap, e)}
      aria-label={`Open recap ${displayTitle}`}
      className="absolute inset-0 z-[1]"
    />
    {/* Always-visible top-left checkbox so multi-select works without toggling a mode first. */}
    <label
      onClick={(e) => e.stopPropagation()}
      onPointerEnter={() => {
        void loadRecapsBulkActionsBar().catch(() => {});
      }}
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
        data-recap-uuid={recap.uuid}
        checked={selected}
        onChange={onToggleSelect}
        // Safari does not focus a clicked checkbox; J and K start from it.
        onClick={(e) => e.currentTarget.focus()}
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
                  fontSize: 12,
                  letterSpacing: "0.03em",
                  color: "rgba(255,255,255,0.95)",
                  background: "rgba(0,0,0,0.62)",
                  padding: "2px 6px",
                  borderRadius: 6,
                }
              : {
                  fontSize: 12,
                  letterSpacing: "0.03em",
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
      {!hideRedundantPhotoStatus ? (
        <span
          className="absolute top-2 right-2 chip"
          style={
            status.tone === "neutral"
              ? {
                  background: "var(--spark-surface)",
                  border: "1px solid rgba(var(--spark-ink-rgb),0.24)",
                  color: "var(--spark-text-secondary)",
                  boxShadow: "0 2px 8px rgba(0, 0, 0, 0.24)",
                }
              : status.tone === "done"
                ? {
                    // Reminted chip-lime is off-white outline — unreadable as
                    // "approved" on busy hero photos. Match the green used by
                    // the "Approved by …" meta line under the card title.
                    background: "rgba(var(--spark-ok-rgb),0.94)",
                    border: "1px solid rgba(var(--spark-ok-rgb),1)",
                    color: "var(--spark-on-accent)",
                    boxShadow: "0 2px 8px rgba(0, 0, 0, 0.24)",
                  }
                : {
                    // Sits on a photo: high-contrast solid ground + lightened
                    // ink in dark mode so brick-red pills stay legible.
                    background: "var(--spark-surface)",
                    border: "1px solid var(--spark-flag-ink, var(--spark-orange))",
                    color: "var(--spark-flag-ink, var(--spark-orange))",
                    boxShadow: "0 2px 8px rgba(0, 0, 0, 0.35)",
                  }
          }
        >
          <StatusMorph value={statusText} />
        </span>
      ) : null}
    </div>

    <div className="p-3.5">
      <div className="flex items-start justify-between gap-2">
        <p className="font-bold text-sm leading-snug line-clamp-2 min-w-0 break-words" title={displayTitle}>
          {cardHeading}
        </p>
        <span
          className="mono text-xs tab-num shrink-0 pt-0.5"
          style={{
            letterSpacing: "0.04em",
            color: "var(--spark-text-meta)",
          }}
        >
          {formatShortEntityCode("R", recap.uuid)}
        </span>
      </div>
      <div className="mt-1 flex items-center justify-between gap-1.5 flex-wrap">
        {displayDate ? (
          <div
            className="flex items-center gap-1.5 text-xs font-medium shrink-0 whitespace-nowrap tab-num"
            style={{ color: "var(--spark-text-secondary)" }}
            data-testid="recap-card-event-date"
          >
            <Calendar
              size={12}
              strokeWidth={1.85}
              className="shrink-0 opacity-75"
              aria-hidden
            />
            <span className="mono text-xs uppercase tracking-[0.06em] opacity-75">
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
          className="inline-flex items-center px-1.5 py-[1px] rounded-[5px] text-xs font-medium leading-tight shrink-0 whitespace-nowrap"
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
        className="text-xs mt-1 flex items-center gap-1 min-w-0"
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
          {recap.retailerName &&
          recap.retailerName !== "—" &&
          recap.retailerName !== cardHeading ? (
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
                className="relative z-20 underline underline-offset-2 cursor-pointer text-xs"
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
        {store.place ? (
          <span className="shrink-0 whitespace-nowrap">
            {" · "}
            {store.place}
          </span>
        ) : null}
      </div>
      {!isClient || !approved ? (
        <p
          className="text-xs mt-0.5 tab-num truncate"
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
          BA checked out — recap not filed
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
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium"
                title={merchandisingSignals.map((s) => humanizeSnakeKeys(s.label)).join(" · ")}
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
            className="text-xs"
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
                <CanEdit>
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
                </CanEdit>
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
                <CanEdit>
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
                </CanEdit>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  </div>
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
  const [density, setDensityState] = useState<"cards" | "compact">(() => {
    try {
      const saved = localStorage.getItem("spark-recaps-density");
      if (saved === "cards" || saved === "compact") return saved;
      return isClient ? "cards" : "compact";
    } catch {
      return isClient ? "cards" : "compact";
    }
  });
  const setDensity = useCallback((next: "cards" | "compact") => {
    setDensityState(next);
    try {
      localStorage.setItem("spark-recaps-density", next);
    } catch {
      /* ignore */
    }
  }, []);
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
  // Set while a new address is being copied into the filters below. The
  // filters still hold the old values in that pass, so writing them back to
  // the address would undo it and the two would keep swapping.
  const readingAddressRef = useRef(false);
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
    readingAddressRef.current = true;
    const parsed = readRecapListUrlFilters(searchParams, {
      isClient,
      defaultFrom: DAYS_30_ISO,
      defaultTo: TODAY_ISO,
      weekFrom: DAYS_7_ISO,
    });
    setStatusFilterState(parsed.status);
    setActivationFilterState(parsed.activation);
    setSearch(parsed.q);
    setSearchInput(parsed.q);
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
    if (readingAddressRef.current) {
      readingAddressRef.current = false;
      return;
    }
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
  // False while the rows on screen are being replaced: a filter was changed
  // or the list is being asked for again. Approve Clean waits for it.
  const [listShown, setListShown] = useState(false);
  const listSettled = listShown && !isFilterPending;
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

  const clampedFocusedIdx =
    visibleRecaps.length === 0
      ? -1
      : Math.min(focusedIdx, visibleRecaps.length - 1);

  const modalOpenRef = useRef(false);

  // J, K and the arrows move keyboard focus to the highlighted row's link, so
  // the Enter that follows is never taken by a button clicked earlier.
  const highlightedLinkRef = useRef<HTMLAnchorElement | null>(null);
  const focusHighlightedLinkRef = useRef(false);
  const holdHighlightedLink = useCallback((el: HTMLAnchorElement | null) => {
    highlightedLinkRef.current = el;
    if (el && focusHighlightedLinkRef.current) {
      focusHighlightedLinkRef.current = false;
      el.focus();
    }
  }, []);

  useEffect(() => {
    const highlightRow = (idx: number) => {
      if (idx === clampedFocusedIdx) {
        highlightedLinkRef.current?.focus();
        return;
      }
      focusHighlightedLinkRef.current = true;
      setFocusedIdx(idx);
    };
    // Enter and Space belong to the control in focus, except on the
    // highlighted row's own link, where they open that recap.
    const isOtherControl = (el: EventTarget | null) =>
      el instanceof HTMLElement &&
      el !== highlightedLinkRef.current &&
      el.closest(
        "button, a, summary, input, [role='button'], [role='tab'], [role='option'], [role='checkbox'], [role='switch'], [role^='menuitem']",
      ) !== null;
    const isTypingTarget = (el: EventTarget | null) => {
      if (!(el instanceof HTMLElement)) return false;
      if (el instanceof HTMLInputElement && el.type === "checkbox") return false;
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
      // An open menu keeps its own keys.
      if (
        e.target instanceof HTMLElement &&
        e.target.closest("[role='menu'], [aria-haspopup='menu'][aria-expanded='true']")
      ) {
        return;
      }
      const focused =
        clampedFocusedIdx >= 0 ? visibleRecaps[clampedFocusedIdx] : null;
      // From a recap's checkbox the list moves on from that recap.
      const tickedUuid =
        e.target instanceof HTMLInputElement ? e.target.dataset.recapUuid : undefined;
      const tickedIdx = tickedUuid
        ? visibleRecaps.findIndex((r) => r.uuid === tickedUuid)
        : -1;
      const fromIdx = tickedIdx >= 0 ? tickedIdx : clampedFocusedIdx;
      if (e.key === "j" || e.key === "ArrowDown") {
        e.preventDefault();
        highlightRow(Math.min(visibleRecaps.length - 1, fromIdx + 1));
      } else if (e.key === "k" || e.key === "ArrowUp") {
        e.preventDefault();
        highlightRow(Math.max(0, fromIdx - 1));
      } else if ((e.key === " " || e.key === "Enter") && isOtherControl(e.target)) {
        return;
      } else if (e.key === " " && focused) {
        e.preventDefault();
        handleOpenRecap(focused);
        openPeek(focused.uuid);
      } else if (e.key === "Enter" && focused) {
        e.preventDefault();
        handleOpenRecap(focused);
        navigate(recapHref(focused, statusFilter, activationFilter, returnFilters));
      } else if (e.key === "Escape" && clampedFocusedIdx !== -1) {
        e.preventDefault();
        setFocusedIdx(-1);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [clampedFocusedIdx, handleOpenRecap, isClient, navigate, openNextReview, openPeek, peekUuid, returnFilters, showHelp, statusFilter, activationFilter, visibleRecaps]);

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
      setSearchInput("");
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
    useMutation<BulkApproveRecapsMutationType>(BulkApproveRecapsMutation);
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
      subscribeRecapApprovalChanged(
        () => startFilterTransition(() => setRefreshKey((k) => k + 1)),
        { ignoreSource: "recaps-list" },
      ),
    [],
  );
  // The rows on screen stay until the new ones arrive, so the page keeps its
  // place after an approval.
  const reloadAfterApproval = useCallback(() => {
    startFilterTransition(() => {
      setJustApprovedIds(new Set());
      setRefreshKey((k) => k + 1);
    });
  }, []);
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
            reloadAfterApproval();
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
            reloadAfterApproval();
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

  // The clean recaps in the list on screen: the button's number, the
  // question and the request all read this one set.
  const cleanShown = useMemo(
    () =>
      visibleRecaps.filter(
        (r) =>
          !r.approved &&
          !justApprovedIds.has(r.id) &&
          !recapIsEmptyShell(r) &&
          isRecapExplicitlyClean(triageById, r.id),
      ),
    [visibleRecaps, justApprovedIds, triageById],
  );

  const executeApproveAllClean = (cleanTargets: Recap[]) => {
    if (
      cleanTargets.length === 0 ||
      !listSettled ||
      isBulkApprovingClean ||
      approvePhase !== "idle"
    ) {
      return;
    }
    setApprovePhase("pending");
    const requested = cleanTargets.length;
    const byKind = idsByKind(cleanTargets);
    const allTargetIds = [...byKind.recapIds, ...byKind.customRecapIds];
    const allTargetUuids = cleanTargets.map((r) => r.uuid).filter(Boolean);
    commitBulkApproveClean({
      variables: {
        input: {
          recapIds: byKind.recapIds,
          customRecapIds: byKind.customRecapIds,
          approved: true,
          onlyClean: true,
        },
      },
      updater: (store, res) => {
        if ((res?.bulkApproveRecaps?.updatedCount ?? 0) === requested) {
          applyRecapApprovalToStore(store, allTargetIds, true);
        }
      },
      onCompleted: (res) => {
        const payload = res.bulkApproveRecaps;
        const approvedCount = payload?.updatedCount ?? 0;
        const skippedCount = payload?.skippedCount ?? 0;
        const allApproved = approvedCount === requested;
        setConfirmApproveCleanTargets(null);
        if (approvedCount === 0) {
          setApprovePhase("idle");
          if (payload?.success) {
            // Flagged, approved or archived since the list was read.
            showAlert(
              "Nothing was approved. These recaps changed, so the list was loaded again.",
              "info",
            );
            triage.retry(allTargetIds);
            void refreshSidebarCounts(environment, tenantId);
            reloadAfterApproval();
          } else {
            showAlert(
              payload?.message || "Nothing was approved. Try again.",
              "error",
            );
          }
          return;
        }
        if (allApproved) {
          for (const uuid of allTargetUuids) {
            markRecapReviewedInQueue(uuid, { approved: true });
          }
        }
        // The answer is a count, so when some were held back only the reload
        // can say which ones moved.
        notifyRecapApprovalChanged({
          ids: allApproved ? allTargetIds : [],
          uuids: allApproved ? allTargetUuids : [],
          approved: true,
          source: "recaps-list",
        });
        void refreshSidebarCounts(environment, tenantId);
        showAlert(
          [
            `Approved ${approvedCount} clean recap${approvedCount === 1 ? "" : "s"}${
              skippedCount > 0 ? ` (${skippedCount} not approved)` : ""
            }.`,
            payload?.success ? null : payload?.message,
          ]
            .filter(Boolean)
            .join(" "),
          payload?.success ? "success" : "warning",
        );
        if (!allApproved) {
          setApprovePhase("idle");
          triage.retry(allTargetIds);
          reloadAfterApproval();
          return;
        }
        setJustApprovedIds(new Set(allTargetIds));
        setApprovePhase("success");
        void holdActionSuccess().then(() => {
          clearSelection();
          setApprovePhase("idle");
          reloadAfterApproval();
        });
      },
      onError: (err) => {
        setConfirmApproveCleanTargets(null);
        setApprovePhase("idle");
        showAlert(err.message, "error");
      },
    });
  };

  /**
   * Admin-only: approve the clean recaps in the list on screen. The server
   * checks each one again and leaves any that now has a flag.
   */
  const approveCleanShown = () => {
    if (isClient || !flagsEnabled || !triageReady || !listSettled || cleanShown.length === 0) return;
    setConfirmApproveCleanTargets(cleanShown);
  };
  // The question is about the list on screen, so it closes if that list is
  // replaced behind it.
  useEffect(() => {
    if (!listSettled && approvePhase === "idle") setConfirmApproveCleanTargets(null);
  }, [listSettled, approvePhase]);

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

  const viewsKey = `spark.recapFilterViews.${tenantId ?? "none"}`;
  const readSavedViews = (key: string): SavedView[] => {
    try {
      const raw = localStorage.getItem(key);
      return raw ? (JSON.parse(raw) as SavedView[]) : [];
    } catch {
      return [];
    }
  };
  const [savedViewsState, setSavedViewsState] = useState<{
    key: string;
    items: SavedView[];
  }>(() => ({ key: viewsKey, items: readSavedViews(viewsKey) }));
  const savedViews =
    savedViewsState.key === viewsKey
      ? savedViewsState.items
      : readSavedViews(viewsKey);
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
    setSavedViewsState({ key: viewsKey, items: next });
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
      onRemove: () => {
        setSearchInput("");
        setSearch("");
      },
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
      <div className="space-y-2.5 w-full max-w-[1600px] pb-24 md:pb-8 spark-fade-in spark-scale">
        {!isClient ? (
          <SparkHubTabs
            tabs={recapsHubTabsFor(missingRecapsOn)}
            ariaLabel="Recaps sections"
          />
        ) : null}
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

        {/* Compact sticky bar: solid background so cards never bleed
            underneath on scroll, and secondary drawers float as popovers
            instead of freezing half the viewport. */}
        <div
          className="spark-subbar-sticky sticky top-12 md:top-0 z-20 py-1.5 flex flex-wrap gap-1.5 items-center"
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
                className="pointer-events-none hidden sm:inline-flex items-center px-1.5 py-0.5 rounded text-xs font-mono absolute right-2"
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
            <div className="relative max-w-full min-w-0">
              <LeafTabs
                size="sm"
                ariaLabel="Recap pipeline filter"
                className="overflow-x-auto max-w-full pr-6 sm:pr-0 spark-scroll-fade"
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
              <span
                aria-hidden="true"
                className="pointer-events-none sm:hidden absolute right-0 top-0 bottom-0 w-7 flex items-center justify-end pr-0.5 text-xs font-bold"
                style={{
                  background: "linear-gradient(to left, var(--spark-bg) 40%, transparent)",
                  color: "var(--spark-text-meta)",
                }}
              >
                ›
              </span>
            </div>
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
                  cleanShown.length > 0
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
                {cleanShown.length > 0 ? (
                  <button
                    type="button"
                    data-testid="recaps-approve-clean-btn"
                    disabled={
                      !listSettled ||
                      isBulkApproving ||
                      isBulkApprovingClean ||
                      approvePhase !== "idle"
                    }
                    onClick={approveCleanShown}
                    title="Approve the Clean recaps in this list. Needs Eyes recaps stay in review."
                    className="inline-flex items-center rounded-[8px] px-2.5 py-1.5 text-xs font-semibold shrink-0 whitespace-nowrap cursor-pointer transition hover:bg-[var(--spark-surface-2)] disabled:opacity-50 tab-num"
                    style={{
                      ...ghostBtn,
                      borderColor: "var(--spark-ok-border)",
                      color: "var(--spark-ok-ink)",
                    }}
                  >
                    {isBulkApprovingClean
                      ? "Approving Clean…"
                      : `Approve Clean (${cleanShown.length})`}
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
                onClick={() => triage.retry()}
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
                        <span className="mono text-xs opacity-70 tab-num">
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
                      className="mono text-xs uppercase"
                      style={{
                        letterSpacing: "0.1em",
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
                        className="text-xs underline cursor-pointer"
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
                  className={`pill-btn !py-1 !px-2 !text-xs hidden md:inline-flex items-center gap-1 cursor-pointer ${
                    splitInspect ? "on" : ""
                  }`}
                >
                  <PanelRight size={13} strokeWidth={1.85} aria-hidden="true" />
                  <span className="hidden sm:inline">Split</span>
                </button>
              ) : null}
            </div>

            {/* Mobile (< sm) overflow menu tucking secondary sort, layout, export & ops controls */}
            <RecapsMobileOverflowMenu
              containerRef={mobileMoreRef}
              open={mobileMoreOpen}
              onToggleOpen={() => {
                setTypeMenuOpen(false);
                setWindowMenuOpen(false);
                setMoreFiltersOpen(false);
                setOpsOpen(false);
                setSortMenuOpen(false);
                setMobileMoreOpen((v) => !v);
              }}
              onClose={() => setMobileMoreOpen(false)}
              onWarmOps={() => {
                void loadRecapsOpsPopover().catch(() => {});
              }}
              sortKey={sortKey}
              setSortKey={setSortKey}
              activationFilter={activationFilter}
              setActivationFilter={setActivationFilter}
              datePreset={datePreset}
              applyDatePreset={applyDatePreset}
              triageFilter={triageFilter}
              setTriageFilter={setTriageFilter}
              triageEnabled={triageEnabled}
              triageReady={triageReady}
              triageCounts={triageCounts}
              pipelineKey={pipelineKey}
              isClient={isClient}
              flagsEnabled={flagsEnabled}
              typeChips={typeChips}
              density={density}
              setDensity={setDensity}
              unlistedSkusOnly={unlistedSkusOnly}
              setUnlistedSkusOnly={setUnlistedSkusOnly}
              unlistedSkuCount={unlistedSkuCount}
              hasRemovableChips={removableChips.length > 0}
              onOpenOps={() => setOpsOpen(true)}
              onShowAllPublished={showAllPublished}
              onPinCurrentView={pinCurrentView}
            />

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
                dateFrom={dateFrom}
                dateTo={dateTo}
                stateFilter={stateFilter}
                retailerFilter={retailerFilter}
                territoryStates={territoryScope.states}
                territoryChains={territoryScope.chains}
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
          className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-3 py-1.5 rounded-xl text-xs tab-num"
          aria-label="Recap totals in view"
          style={{
            background: "var(--spark-surface)",
            border: "1px solid var(--spark-hairline, var(--spark-border))",
            color: "var(--spark-text-secondary)",
          }}
        >
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span aria-label="Current recap filter context" className="whitespace-nowrap">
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
            {(recapTotalsComplete(meta)
              ? demoteEngWhenConvIsLime(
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
              : []
            )
              .filter((k) => k.label !== "In view")
              .map((k) => (
                <span key={k.label} className="inline-flex items-center gap-1 whitespace-nowrap">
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
          {selectedIds.size > 0 && (
          <div
            data-testid="recaps-inline-selection-bar"
            role="region"
            aria-label="Bulk selection actions"
            className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 rounded-xl text-xs tab-num"
            style={{
              background: "var(--spark-selected-bg, rgba(var(--spark-ink-rgb),0.06))",
              border: "1px solid var(--spark-text)",
              color: "var(--spark-text)",
            }}
          >
            <div className="flex flex-wrap items-center gap-2">
              <strong className="font-semibold">
                {selectedIds.size} selected
              </strong>
              <button
                type="button"
                onClick={toggleSelectAllVisible}
                className="underline underline-offset-2 cursor-pointer font-medium"
                style={{ background: "transparent", border: 0, color: "var(--spark-text-secondary)" }}
              >
                {allVisibleSelected ? "Unselect all" : "Select all"}
              </button>
              <button
                type="button"
                onClick={clearSelection}
                className="underline underline-offset-2 cursor-pointer font-medium"
                style={{ background: "transparent", border: 0, color: "var(--spark-text-secondary)" }}
              >
                Clear
              </button>
            </div>
            {!isClient ? (
              <button
                type="button"
                disabled={isBulkApproving || approvePhase !== "idle"}
                onClick={approveSelected}
                className="px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-45"
                style={{
                  background: "var(--spark-lime)",
                  color: "var(--spark-on-accent)",
                }}
              >
                {isBulkApproving ? "Approving…" : "Approve selected"}
              </button>
            ) : null}
          </div>
        )}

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
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition hover:opacity-90"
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


        {selectedIds.size > 0 && (
          <div
            data-testid="recaps-inline-selection-bar"
            role="region"
            aria-label="Bulk selection actions"
            className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 rounded-xl text-xs tab-num"
            style={{
              background: "var(--spark-selected-bg, rgba(var(--spark-ink-rgb),0.06))",
              border: "1px solid var(--spark-text)",
              color: "var(--spark-text)",
            }}
          >
            <div className="flex flex-wrap items-center gap-2">
              <strong className="font-semibold">
                {selectedIds.size} selected
              </strong>
              <button
                type="button"
                onClick={toggleSelectAllVisible}
                className="underline underline-offset-2 cursor-pointer font-medium"
                style={{ background: "transparent", border: 0, color: "var(--spark-text-secondary)" }}
              >
                {allVisibleSelected ? "Unselect all" : "Select all"}
              </button>
              <button
                type="button"
                onClick={clearSelection}
                className="underline underline-offset-2 cursor-pointer font-medium"
                style={{ background: "transparent", border: 0, color: "var(--spark-text-secondary)" }}
              >
                Clear
              </button>
            </div>
            {!isClient ? (
              <button
                type="button"
                disabled={isBulkApproving || approvePhase !== "idle"}
                onClick={approveSelected}
                className="px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-45"
                style={{
                  background: "var(--spark-lime)",
                  color: "var(--spark-on-accent)",
                }}
              >
                {isBulkApproving ? "Approving…" : "Approve selected"}
              </button>
            ) : null}
          </div>
        )}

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
                  queueEmpty={isQueueDefault && removableChips.length === 0}
                  dateFrom={dateFrom}
                  dateTo={dateTo}
                  sortKey={sortKey}
                  onMeta={onMeta}
                  onVisibleRecapsChange={updateVisibleRecaps}
                  onShownChange={setListShown}
                  onTriageBaseRecapsChange={updateTriageBaseRecaps}
                  selectedIds={selectedIds}
                  onToggleSelected={toggleSelected}
                  selectMode={selectMode}
                  filterChips={removableChips}
                  onClearFilters={clearAllFilters}
                  onShowAllDates={() => applyDatePreset("all")}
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
                    clampedFocusedIdx >= 0
                      ? visibleRecaps[clampedFocusedIdx]?.uuid ?? null
                      : null
                  }
                  focusedLinkRef={holdHighlightedLink}
                  mapLegacyNode={mapLegacyRecap}
                  mapCustomNode={mapCustomRecap}
                  RecapCardComponent={RecapCard}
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
                    if (dockedRecap) triage.retry([dockedRecap.id]);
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
              className="mono text-xs"
              style={{
                letterSpacing: "0.12em",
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
                <button
                  type="button"
                  onClick={clearSelection}
                  className="spark-btn-ghost !py-1.5 !px-2.5 !text-xs cursor-pointer"
                >
                  Clear
                </button>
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
                    if (peekRecap) triage.retry([peekRecap.id]);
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
            kicker="Approve clean recaps"
            title={`Approve ${confirmApproveCleanTargets.length} clean recap${confirmApproveCleanTargets.length === 1 ? "" : "s"}?`}
            body="Only the clean recaps in this list are approved, and the brand is emailed. Each one is checked again first, and any with a flag stays in review."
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
