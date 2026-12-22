import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  FileArchive,
  FileDown,
  Link2,
  Mail,
  MapPin,
  MoreHorizontal,
  PackageCheck,
  Search,
  X,
} from "lucide-react";
import { useMutation, useRelayEnvironment } from "react-relay/hooks";
import { fetchQuery } from "relay-runtime";
import { executeAuthenticatedGraphQL } from "@/api/relay/environment";
import { useViewOnly } from "@/hooks/useViewOnly";
import { LAYER_PRIORITY, useDismissableLayer } from "@/hooks/useEscapeClose";
import { GetCustomRecapQuery } from "@/api/queries/CustomRecapsQuery";
import type { CustomRecapsQueryDetailsQuery as CustomRecapDetailQueryType } from "@api/queries/__generated__/CustomRecapsQueryDetailsQuery.graphql";
import { RecapShelfReadingsQuery } from "@/api/queries/RecapShelfReadingsQuery";
import type { RecapShelfReadingsQuery as RecapShelfReadingsQueryType } from "@/api/queries/__generated__/RecapShelfReadingsQuery.graphql";
import { RetailersSearchQuery } from "@/api/queries/RetailersSearchQuery";
import type { RetailersSearchQuery as RetailersSearchQueryType } from "@/api/queries/__generated__/RetailersSearchQuery.graphql";
import { MapCustomRecapStoreMutation } from "@/api/mutations/MapCustomRecapStoreMutation";
import type { MapCustomRecapStoreMutation as MapCustomRecapStoreMutationType } from "@/api/mutations/__generated__/MapCustomRecapStoreMutation.graphql";
import { CorrectShelfReadingMutation } from "@/api/mutations/CorrectShelfReadingMutation";
import type { CorrectShelfReadingMutation as CorrectShelfReadingMutationType } from "@/api/mutations/__generated__/CorrectShelfReadingMutation.graphql";
import ErrorBoundary from "@/components/ErrorBoundary";
import SparkSheet from "@/shared/SparkSheet";
import QuickPeekQueueStepper from "@/shared/QuickPeekQueueStepper";
import useBaLabel from "@/hooks/useBaLabel";
import { useAlertStore } from "@/store/alertStore";
import { useAuthStore } from "@/store/authStore";
import { useStoreSheetStore } from "@/store/storeSheetStore";
import { rememberWorkspaceJumpRecent } from "@/layout/jumpRecents";
import { StatusMorph } from "@/motion/StatusMorph";
import type { RecapTypeKey } from "@/lib/activationBucket";
import {
  classifyRecapChannelBadge,
  recapChannelBadgeStyle,
  resolveRecapChannelStats,
} from "./recapChannelHelpers";
import { recapConversionPercent } from "@/shared/sparkStat";
import {
  buildBulkRecapPdfFilename,
  openOrDownloadRecapPdf,
} from "./recapBulkPdf";
import {
  buildRecapPhotosZipFilename,
  downloadRecapPhotosZip,
} from "./recapPhotosZip";
import { recapIsEmptyShell } from "./recapListFilters";
import { recapRowStatus } from "./recapRowStatus";
import { NeedsEyesWhy } from "./NeedsEyesWhy";
import { RecapReviewFlagBadges } from "./RecapReviewFlagBadges";
import { RecapAiQaCard } from "./RecapAiQaCard";
import {
  cleanNeedsEyesWhy,
  humanizeSnakeKeys,
  reconcileMissingPhotoWarning,
  type ReviewFlagSummary,
} from "./reviewCheckDisplay";
import { resolveRecapQuickPeekKey } from "./recapQuickPeek";
import { prefetchQuickPeekPhotos, useQuickPeekPhotos } from "./useQuickPeekPhotos";
import { useRecapGeofenceMismatch } from "./useRecapGeofenceMismatch";
import GeofenceBadge from "@/components/staffing/GeofenceBadge";
import { cleanEventName, formatEventDateLong } from "@/utils/eventLabel";
import { formatShortEntityCode } from "@/utils/shortEntityCode";
import RecapPhotoImg from "./RecapPhotoImg";
import {
  answerWord,
  asShelfAnswer,
  effectiveAnswers,
  type ShelfPhoto,
} from "./shelfReading";
import {
  asSuggestions,
  type StoreMapSuggestion,
} from "./thirdPartyStoreMapConfidence";

const RecapReceiptsPanel = lazy(() => import("./RecapReceiptsPanel"));
const RecapQuickFixPanel = lazy(() => import("./RecapQuickFixPanel"));

const QUICK_PEEK_PDF_MUTATION = `
  mutation QuickPeekRecapPdf($input: GenerateCampaignReportPdfInput!) {
    generateCampaignReportPdf(input: $input) {
      success
      message
      fileUrl
    }
  }
`;

type QuickPeekPdfResponse = {
  generateCampaignReportPdf?: {
    success?: boolean | null;
    message?: string | null;
    fileUrl?: string | null;
  } | null;
};

export interface RecapQuickPeekItem {
  kind: "legacy" | "custom";
  id: string;
  uuid: string;
  eventId?: string | null;
  name: string;
  date: string;
  retailerName: string;
  stateCode: string | null;
  approved: boolean;
  approvalMeta: string | null;
  heroImage: string | null;
  fileCount: number;
  engagements: number | null;
  consumersSampled: number | null;
  productsSold: number | null;
  isDryDemo: boolean;
  peopleEngaged: number | null;
  cansSold: number | null;
  packsSold: number | null;
  accountSpendAmount: number | null;
  baName: string;
  isExternalBa: boolean;
  isThirdParty: boolean;
  excludeFromAggregates: boolean;
  sourceLabel: string;
  storeMappingStatus?: string | null;
  recapType: RecapTypeKey;
  requestUuid: string | null;
  requestShortId: string | null;
  shareToken: string | null;
  sharedAt: string | null;
  archivedAt: string | null;
}

const fmtDate = (raw: string | null | undefined) =>
  formatEventDateLong(raw) || "—";

export function RecapQuickPeekSheet({
  recap,
  nextRecap,
  open,
  onOpenChange,
  mode = "sheet",
  index,
  total,
  onPrev,
  onNext,
  isClient,
  allowClientApprove: mayApprove = false,
  forceApproved = false,
  approving = false,
  onApprove,
  onApproveAndNext,
  onDecline,
  declining = false,
  onRequestFeedback,
  onCopyShareLink: copyShareLink,
  onOpenShareModal: openShareModal,
  onDownloadPdf,
  fullHref,
  onOpenFull,
  onOpenRequest,
  reviewFlags,
  needsEyesWhy,
  triageReasons,
  merchandisingSignals,
  onRecapUpdated,
}: {
  recap: RecapQuickPeekItem | null;
  nextRecap?: RecapQuickPeekItem | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode?: "sheet" | "docked";
  index: number;
  total: number;
  onPrev: () => void;
  onNext: () => void;
  isClient: boolean;
  allowClientApprove?: boolean;
  forceApproved?: boolean;
  approving?: boolean;
  onApprove?: (recap: RecapQuickPeekItem) => void;
  onApproveAndNext?: (recap: RecapQuickPeekItem) => void;
  onDecline?: (
    recap: RecapQuickPeekItem,
    opts: { reason: string; notifyBa: boolean; requestRetake: boolean },
  ) => void;
  declining?: boolean;
  onRequestFeedback?: (recap: RecapQuickPeekItem, comment: string) => void;
  onCopyShareLink?: (recap: RecapQuickPeekItem) => Promise<void> | void;
  onOpenShareModal?: (recap: RecapQuickPeekItem) => void;
  onDownloadPdf?: (recap: RecapQuickPeekItem) => Promise<void> | void;
  fullHref?: string;
  onOpenFull: (recap: RecapQuickPeekItem) => void;
  onOpenRequest?: (requestUuid: string) => void;
  reviewFlags?: readonly ReviewFlagSummary[] | null;
  needsEyesWhy?: string | null;
  triageReasons?: readonly { readonly code: string; readonly label: string; readonly source: string }[] | null;
  merchandisingSignals?: readonly { readonly code: string; readonly label: string; readonly source: string }[] | null;
  onRecapUpdated?: (recap: RecapQuickPeekItem) => void;
}) {
  const viewOnly = useViewOnly();
  const allowClientApprove = mayApprove && !viewOnly;
  const onCopyShareLink = viewOnly ? undefined : copyShareLink;
  const onOpenShareModal = viewOnly ? undefined : openShareModal;
  const baLabel = useBaLabel();
  const showAlert = useAlertStore((s) => s.showAlert);
  const environment = useRelayEnvironment();
  const [commitMapStore, mappingStore] = useMutation<MapCustomRecapStoreMutationType>(
    MapCustomRecapStoreMutation,
  );
  const [commitCorrectShelf, correctingShelf] =
    useMutation<CorrectShelfReadingMutationType>(CorrectShelfReadingMutation);
  const [copiedShare, setCopiedShare] = useState(false);
  const [photoIndex, setPhotoIndex] = useState(0);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [zippingPhotos, setZippingPhotos] = useState(false);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [feedbackDraft, setFeedbackDraft] = useState("");
  const [declineOpen, setDeclineOpen] = useState(false);
  const [declineReason, setDeclineReason] = useState("");
  const [declineNotifyBa, setDeclineNotifyBa] = useState(true);
  const [declineRetake, setDeclineRetake] = useState(true);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const moreMenuRef = useRef<HTMLDivElement | null>(null);

  useDismissableLayer(moreMenuOpen, () => setMoreMenuOpen(false), moreMenuRef, {
    priority: LAYER_PRIORITY.MENU,
  });

  // Inline Triage 2.0 quick-fix state (store quick-map + shelf reading overrides)
  const [storeSuggestions, setStoreSuggestions] = useState<StoreMapSuggestion[]>([]);
  const [typedStoreHint, setTypedStoreHint] = useState<string | null>(null);
  const [mappedStoreName, setMappedStoreName] = useState<string | null>(null);
  const [storeSearchQuery, setStoreSearchQuery] = useState("");
  const [storeSearchHits, setStoreSearchHits] = useState<
    Array<{ id: string; uuid: string; name: string; address: string | null }>
  >([]);
  const [searchingStores, setSearchingStores] = useState(false);
  const [shelfPhotos, setShelfPhotos] = useState<ShelfPhoto[]>([]);
  const [shelfPhotoIdx, setShelfPhotoIdx] = useState(0);
  const [shelfSavingFileId, setShelfSavingFileId] = useState<string | null>(null);
  const quickFixSeqRef = useRef(0);
  const storeSearchSeqRef = useRef(0);

  const emptyShell = recap ? recapIsEmptyShell(recap) : false;
  const includeOps = Boolean(!isClient && !emptyShell && recap?.id);
  const {
    photos,
    loadingPhotos,
    eventId: bundleEventId,
    geofenceMismatchMiles: bundledGeofenceMiles,
    geofenceResolved,
    reviewerSummary,
    receiptAudit,
    opsReady,
    opsPending,
  } = useQuickPeekPhotos(recap, open, { includeOps });
  const fallbackGeofenceMiles = useRecapGeofenceMismatch(
    recap,
    open,
    isClient,
    {
      skipFetch: Boolean(opsPending || geofenceResolved),
      knownEventId: bundleEventId ?? recap?.eventId ?? null,
    },
  );
  const geofenceMismatchMiles = geofenceResolved
    ? (bundledGeofenceMiles ?? null)
    : fallbackGeofenceMiles;
  const tenantId = useAuthStore((s) => s.tenantId);

  useEffect(() => {
    if (!open || !recap?.uuid || !tenantId) return;
    const code = formatShortEntityCode("R", recap.uuid);
    rememberWorkspaceJumpRecent(String(tenantId), {
      id: `${recap.kind === "custom" ? "crecap" : "recap"}-${recap.uuid}`,
      label: recap.name || `Recap ${code}`,
      hint: ["Recap", code, formatEventDateLong(recap.date)].filter(Boolean).join(" · "),
      to:
        recap.kind === "custom"
          ? `/recap/view-custom/${recap.uuid}`
          : `/recap/view/${recap.uuid}`,
    });
  }, [open, recap?.uuid, recap?.kind, recap?.name, recap?.date, tenantId]);

  useEffect(() => {
    if (open && nextRecap) {
      prefetchQuickPeekPhotos(nextRecap, {
        includeOps: !isClient && !recapIsEmptyShell(nextRecap),
      });
    }
  }, [open, nextRecap, isClient]);

  useEffect(() => {
    setCopiedShare(false);
    setPhotoIndex(0);
    setDownloadingPdf(false);
    setZippingPhotos(false);
    setFeedbackOpen(false);
    setFeedbackDraft("");
    setDeclineOpen(false);
    setDeclineReason("");
    setDeclineNotifyBa(true);
    setDeclineRetake(true);
    setStoreSuggestions([]);
    setTypedStoreHint(null);
    setMappedStoreName(null);
    setStoreSearchQuery("");
    setStoreSearchHits([]);
    setSearchingStores(false);
    setShelfPhotos([]);
    setShelfPhotoIdx(0);
    setShelfSavingFileId(null);
    setMoreMenuOpen(false);
  }, [recap?.uuid, open]);

  const approved = Boolean(recap?.approved || forceApproved);
  const staffCustomUnapproved = Boolean(
    open &&
      recap &&
      !isClient &&
      !emptyShell &&
      !approved &&
      recap.kind === "custom" &&
      recap.id,
  );
  const hasUnmappedStoreReason = useMemo(() => {
    const allCodes = [
      ...(triageReasons ?? []).map((r) => r.code),
      ...(reviewFlags ?? []).map((f) => f.code),
    ];
    return allCodes.some((raw) => {
      const c = raw.toLowerCase();
      return c.includes("unmapped") || c.includes("store_map") || c.includes("retailer");
    });
  }, [triageReasons, reviewFlags]);
  const needsStoreQuickMap = Boolean(
    staffCustomUnapproved &&
      !mappedStoreName &&
      recap &&
      (recap.storeMappingStatus === "unmatched" ||
        recap.storeMappingStatus === "unmapped" ||
        !recap.retailerName ||
        recap.retailerName === "—" ||
        hasUnmappedStoreReason),
  );

  // Lazily fetch shelf readings (and store suggestions when unmapped) for staff
  // inspecting an unapproved custom recap in Quick Peek.
  useEffect(() => {
    if (!staffCustomUnapproved || !recap) return;
    const seq = ++quickFixSeqRef.current;

    const loadShelf = async () => {
      try {
        const res = await fetchQuery<RecapShelfReadingsQueryType>(
          environment,
          RecapShelfReadingsQuery,
          { recapId: recap.id },
          { fetchPolicy: "store-or-network" },
        ).toPromise();
        if (quickFixSeqRef.current !== seq) return;
        const payload = res?.recapShelfReadings;
        if (payload?.allowed && payload.photos?.length) {
          const list = [...payload.photos] as ShelfPhoto[];
          setShelfPhotos(list);
          const flaggedIdx = list.findIndex((p) => {
            const ans = effectiveAnswers(p);
            return (
              !ans ||
              ans.productOnShelf === "no" ||
              ans.outOfStockGap === "yes" ||
              ans.priceTagVisible === "no"
            );
          });
          setShelfPhotoIdx(flaggedIdx >= 0 ? flaggedIdx : 0);
        }
      } catch {
        /* non-blocking */
      }
    };

    const loadStoreSuggestions = async () => {
      if (!needsStoreQuickMap || !recap.uuid) return;
      try {
        const res = await fetchQuery<CustomRecapDetailQueryType>(
          environment,
          GetCustomRecapQuery,
          { uuid: recap.uuid },
          { fetchPolicy: "store-or-network" },
        ).toPromise();
        if (quickFixSeqRef.current !== seq) return;
        const node = res?.customRecap;
        if (!node) return;
        if (node.storeMappingStatus === "mapped" && node.retailer?.name) {
          setMappedStoreName(node.retailer.name);
          return;
        }
        const hints = asSuggestions(node.storeSuggestions);
        setStoreSuggestions(hints);
        const typed = [node.typedStoreName, node.typedStoreAddress]
          .filter(Boolean)
          .join(" · ");
        if (typed) setTypedStoreHint(typed);
        if (node.typedStoreName && hints.length === 0) {
          setStoreSearchQuery((cur) => cur || node.typedStoreName || "");
        }
      } catch {
        /* non-blocking */
      }
    };

    void loadShelf();
    void loadStoreSuggestions();
  }, [staffCustomUnapproved, needsStoreQuickMap, recap, environment]);

  // Debounced inline retailer search for 1-click store quick-map.
  useEffect(() => {
    if (!needsStoreQuickMap) return;
    const needle = storeSearchQuery.trim();
    if (needle.length < 2) {
      setStoreSearchHits([]);
      setSearchingStores(false);
      return;
    }
    const seq = ++storeSearchSeqRef.current;
    setSearchingStores(true);
    const timer = window.setTimeout(() => {
      fetchQuery<RetailersSearchQueryType>(
        environment,
        RetailersSearchQuery,
        {
          q: needle,
          first: 6,
          filters: tenantId ? { tenantId } : null,
        },
        { fetchPolicy: "store-or-network" },
      )
        .toPromise()
        .then((data) => {
          if (storeSearchSeqRef.current !== seq) return;
          const rows = (data?.retailers?.edges ?? [])
            .map((e) => e?.node)
            .filter((n): n is NonNullable<typeof n> => Boolean(n && n.uuid && n.name))
            .map((n) => ({
              id: n.id,
              uuid: n.uuid,
              name: n.name ?? "",
              address: n.address ?? null,
            }));
          setStoreSearchHits(rows);
          setSearchingStores(false);
        })
        .catch(() => {
          if (storeSearchSeqRef.current !== seq) return;
          setStoreSearchHits([]);
          setSearchingStores(false);
        });
    }, 200);
    return () => window.clearTimeout(timer);
  }, [needsStoreQuickMap, storeSearchQuery, tenantId, environment]);

  const handleQuickMapStore = useCallback(
    (retailerUuid: string, retailerLabel: string) => {
      if (!recap || mappingStore || !retailerUuid) return;
      commitMapStore({
        variables: { input: { id: recap.id, retailerId: retailerUuid } },
        onCompleted: (res) => {
          const payload = res.mapCustomRecapStore;
          if (payload?.success) {
            const resolvedName = payload.customRecap?.retailer?.name || retailerLabel;
            setMappedStoreName(resolvedName);
            setStoreSearchQuery("");
            setStoreSearchHits([]);
            showAlert(`Mapped store to ${resolvedName}.`, "success");
            onRecapUpdated?.(recap);
          } else {
            showAlert(payload?.message || "Could not map store.", "error");
          }
        },
        onError: () => showAlert("Could not map store.", "error"),
      });
    },
    [recap, mappingStore, commitMapStore, showAlert, onRecapUpdated],
  );

  const handleQuickShelfOverride = useCallback(
    (photo: ShelfPhoto, preset: "on_shelf_tag" | "oos_gap") => {
      if (!recap || correctingShelf || shelfSavingFileId) return;
      const eff = effectiveAnswers(photo);
      const input =
        preset === "on_shelf_tag"
          ? {
              fileId: photo.fileId,
              productOnShelf: "yes",
              facings: eff?.facings ?? null,
              priceTagVisible: "yes",
              price: eff?.price ?? null,
              outOfStockGap: "no",
              note: "Confirmed on shelf & price tag visible in Quick Peek",
            }
          : {
              fileId: photo.fileId,
              productOnShelf: "no",
              facings: eff?.facings ?? null,
              priceTagVisible: asShelfAnswer(eff?.priceTagVisible),
              price: eff?.price ?? null,
              outOfStockGap: "yes",
              note: "Confirmed OOS gap in Quick Peek",
            };
      setShelfSavingFileId(photo.fileId);
      commitCorrectShelf({
        variables: { input },
        onCompleted: (res) => {
          setShelfSavingFileId(null);
          const payload = res.correctShelfReading;
          if (payload?.success && payload.photo) {
            const updated = payload.photo as ShelfPhoto;
            setShelfPhotos((prev) =>
              prev.map((p) => (p.fileId === updated.fileId ? updated : p)),
            );
            showAlert(
              preset === "on_shelf_tag"
                ? "Shelf confirmed on shelf & price tag visible."
                : "Shelf marked as out-of-stock gap.",
              "success",
            );
            onRecapUpdated?.(recap);
          } else {
            showAlert(payload?.message || "Could not save shelf override.", "error");
          }
        },
        onError: () => {
          setShelfSavingFileId(null);
          showAlert("Could not save shelf override.", "error");
        },
      });
    },
    [recap, correctingShelf, shelfSavingFileId, commitCorrectShelf, showAlert, onRecapUpdated],
  );
  const canApprove = Boolean(
    recap &&
      (!isClient || allowClientApprove) &&
      !approved &&
      !emptyShell &&
      onApprove &&
      !approving,
  );
  const canDecline = Boolean(
    recap &&
      !isClient &&
      !approved &&
      !emptyShell &&
      recap.kind === "custom" &&
      onDecline &&
      !approving &&
      !declining,
  );
  const canShare = Boolean(recap?.shareToken && onCopyShareLink);
  const canDownloadPdf = Boolean(
    recap?.id && !emptyShell && !downloadingPdf,
  );
  const hasMultiplePhotos = photos.length > 1;

  const handleCopyShare = useCallback(async () => {
    if (!recap || !onCopyShareLink || !recap.shareToken) return;
    await onCopyShareLink(recap);
    setCopiedShare(true);
    window.setTimeout(() => setCopiedShare(false), 1800);
  }, [recap, onCopyShareLink]);

  const handleDownloadPdf = useCallback(async () => {
    if (!recap || emptyShell || downloadingPdf || !recap.id) return;
    setDownloadingPdf(true);
    try {
      if (onDownloadPdf) {
        await onDownloadPdf(recap);
        return;
      }
      const res = await executeAuthenticatedGraphQL<QuickPeekPdfResponse>(
        QUICK_PEEK_PDF_MUTATION,
        { input: { recapIds: [recap.id] } },
      );
      const payload = res.data?.generateCampaignReportPdf;
      if (res.errors?.length) {
        throw new Error(res.errors[0]?.message || "PDF export failed.");
      }
      if (payload?.success && payload.fileUrl) {
        const filename = buildBulkRecapPdfFilename({
          brand: useAuthStore.getState().tenantSlug,
          count: 1,
          dateIso: recap.date,
        });
        await openOrDownloadRecapPdf(payload.fileUrl, filename);
        showAlert("PDF ready.", "success");
      } else {
        showAlert(payload?.message ?? "PDF export failed.", "error");
      }
    } catch (e) {
      showAlert(`PDF export failed: ${(e as Error).message}`, "error");
    } finally {
      setDownloadingPdf(false);
    }
  }, [recap, emptyShell, downloadingPdf, onDownloadPdf, showAlert]);

  const handleDownloadPhotosZip = useCallback(async () => {
    if (!recap || photos.length === 0 || zippingPhotos) return;
    setZippingPhotos(true);
    try {
      const zipName = buildRecapPhotosZipFilename({
        brand: useAuthStore.getState().tenantSlug,
        store:
          recap.retailerName && recap.retailerName !== "—"
            ? recap.retailerName
            : null,
        date: recap.date,
        fallback: recap.name || `recap-${recap.uuid.slice(-6)}`,
      });
      const added = await downloadRecapPhotosZip(
        photos.map((p) => ({
          url: p.rawUrl || p.url,
          name: p.rawUrl || p.label || null,
        })),
        zipName,
      );
      if (added === 0) {
        showAlert("No downloadable photos.", "warning");
        return;
      }
      showAlert(
        `Downloaded ${added} photo${added === 1 ? "" : "s"}.`,
        "success",
      );
    } catch (e) {
      showAlert(`Photo zip failed: ${(e as Error).message}`, "error");
    } finally {
      setZippingPhotos(false);
    }
  }, [recap, photos, zippingPhotos, showAlert]);

  const handleApproveAndNext = useCallback(
    (item: RecapQuickPeekItem) => {
      if (onApproveAndNext) {
        onApproveAndNext(item);
        return;
      }
      if (onApprove) {
        onApprove(item);
        if (index < total - 1) onNext();
      }
    },
    [onApproveAndNext, onApprove, index, total, onNext],
  );

  useEffect(() => {
    if (!open || !recap) return;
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
      const action = resolveRecapQuickPeekKey({
        key: e.key,
        shiftKey: e.shiftKey,
        metaKey: e.metaKey,
        ctrlKey: e.ctrlKey,
        altKey: e.altKey,
        isTypingTarget: isTypingTarget(e.target),
        canApprove,
        canDecline,
        canShare,
        canDownloadPdf,
        hasMultiplePhotos,
      });
      if (!action) return;
      e.preventDefault();
      if (action === "next") onNext();
      else if (action === "prev") onPrev();
      else if (action === "photo_prev") {
        setPhotoIndex((cur) => (cur <= 0 ? photos.length - 1 : cur - 1));
      } else if (action === "photo_next") {
        setPhotoIndex((cur) => (cur >= photos.length - 1 ? 0 : cur + 1));
      } else if (action === "approve_and_next") handleApproveAndNext(recap);
      else if (action === "approve" && onApprove) onApprove(recap);
      else if (action === "decline") setDeclineOpen((v) => !v);
      else if (action === "share") void handleCopyShare();
      else if (action === "download_pdf") void handleDownloadPdf();
      else if (action === "open_full") onOpenFull(recap);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [
    open,
    recap,
    canApprove,
    canDecline,
    canShare,
    canDownloadPdf,
    hasMultiplePhotos,
    photos.length,
    onNext,
    onPrev,
    onApprove,
    handleApproveAndNext,
    handleCopyShare,
    handleDownloadPdf,
    onOpenFull,
  ]);

  if (!recap) return null;

  const status = recapRowStatus({
    emptyShell,
    approved,
    sharedAt: recap.sharedAt,
    archivedAt: recap.archivedAt,
    isClient,
  });
  const convValue = recapConversionPercent(
    { ...recap, requestType: null },
    "—",
  );
  const shortCode = formatShortEntityCode("R", recap.uuid);
  const hasRetailer = Boolean(recap.retailerName && recap.retailerName !== "—");
  const secondaryMetrics = [
    recap.cansSold != null ? `${recap.cansSold.toLocaleString()} cans` : null,
    recap.packsSold != null ? `${recap.packsSold.toLocaleString()} packs` : null,
    recap.accountSpendAmount != null
      ? `$${recap.accountSpendAmount.toFixed(2)} spend`
      : null,
  ].filter(Boolean);

  const safePhotoIndex =
    photos.length > 0 ? Math.min(photoIndex, photos.length - 1) : 0;
  const activePhoto = photos[safePhotoIndex] ?? null;
  const displayHeroUrl = activePhoto?.url ?? recap.heroImage;
  const totalPhotoDisplay =
    !loadingPhotos && photos.length > 0
      ? photos.length
      : Math.max(photos.length, recap.fileCount);
  const channelBadge = classifyRecapChannelBadge(recap.recapType);
  const channelStats = resolveRecapChannelStats(
    { ...recap, fileCount: totalPhotoDisplay },
    { convValue, convLive: convValue !== "—" },
  );
  const displayName = cleanEventName(recap.name) || recap.name;
  const presentPhotoCategories = loadingPhotos
    ? []
    : photos.map((p) => (p.category ?? "").trim()).filter(Boolean);
  const reconciledReviewFlags = (reviewFlags ?? [])
    .map((flag) => {
      if (
        presentPhotoCategories.length > 0 &&
        (flag.code === "photo_buckets" || /\bmissing\b/i.test(flag.label || ""))
      ) {
        const nextLabel = reconcileMissingPhotoWarning(
          flag.label,
          presentPhotoCategories,
        );
        if (!nextLabel) return null;
        return nextLabel === flag.label ? flag : { ...flag, label: nextLabel };
      }
      return flag;
    })
    .filter((f): f is ReviewFlagSummary => Boolean(f));
  const reconciledNeedsEyesWhy = cleanNeedsEyesWhy(
    needsEyesWhy,
    presentPhotoCategories,
  );
  const activeFlagCount =
    reconciledReviewFlags.length + (merchandisingSignals?.length ?? 0);

  const inspectorBody = (
    <div className="space-y-4">
      <div className="flex items-center gap-2 flex-wrap">
            <span
              className={`chip ${
                status.tone === "attention"
                  ? "chip-orange"
                  : status.tone === "done"
                    ? "chip-lime"
                    : "chip-muted"
              }`}
            >
              <StatusMorph value={status.text} />
            </span>
            <span
              data-testid="recap-channel-badge"
              className="chip"
              style={recapChannelBadgeStyle(channelBadge.tone)}
            >
              {channelBadge.label}
            </span>
            {totalPhotoDisplay > 0 ? (
              <span className="chip chip-muted tab-num">
                {totalPhotoDisplay} {totalPhotoDisplay === 1 ? "photo" : "photos"}
              </span>
            ) : null}
            {!isClient &&
            geofenceMismatchMiles != null &&
            geofenceMismatchMiles > 0 ? (
              <GeofenceBadge miles={geofenceMismatchMiles} />
            ) : null}
          </div>

          {!isClient && !emptyShell && !approved ? (
            <div>
              <RecapReviewFlagBadges flags={reconciledReviewFlags} />
              {merchandisingSignals && merchandisingSignals.length > 0 ? (
                <div className="flex items-center gap-1.5 flex-wrap mt-1.5">
                  {merchandisingSignals.map((sig) => (
                    <span
                      key={sig.code}
                      data-testid="quick-peek-merch-signal-pill"
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium"
                      style={{
                        background: "var(--spark-warn-bg, rgba(217, 119, 6, 0.12))",
                        border: "1px solid var(--spark-warn-border, rgba(217, 119, 6, 0.34))",
                        color: "var(--spark-warn-badge-ink, #b45309)",
                      }}
                    >
                      Shelf signal · {humanizeSnakeKeys(sig.label)}
                    </span>
                  ))}
                </div>
              ) : null}
              <NeedsEyesWhy
                text={reconciledNeedsEyesWhy}
                presentPhotoCategories={presentPhotoCategories}
              />
            </div>
          ) : !isClient &&
            !emptyShell &&
            reconciledReviewFlags.some((f) => f.code === "out_of_template_skus") ? (
            <div>
              <RecapReviewFlagBadges flags={reconciledReviewFlags} />
            </div>
          ) : null}

          {staffCustomUnapproved &&
          (needsStoreQuickMap || mappedStoreName || shelfPhotos.length > 0) ? (
            <div
              data-testid="quick-peek-inline-triage-fixes"
              className="rounded-xl p-3 space-y-2.5 text-xs"
              style={{
                border: "1px solid var(--spark-border)",
                background: "var(--spark-surface-2, rgba(var(--spark-ink-rgb),0.03))",
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className="mono text-xs font-semibold uppercase"
                  style={{ letterSpacing: "0.12em", color: "var(--spark-text-meta)" }}
                >
                  Quick fixes
                </span>
                <span className="text-xs" style={{ color: "var(--spark-text-meta)" }}>
                  Fix inline, then Shift+A
                </span>
              </div>

              {mappedStoreName ? (
                <div
                  className="flex items-center gap-1.5 text-xs font-medium"
                  style={{ color: "var(--spark-ok-ink)" }}
                >
                  <Check size={13} strokeWidth={2.2} aria-hidden />
                  <span>Store mapped to {mappedStoreName}</span>
                </div>
              ) : needsStoreQuickMap ? (
                <div className="space-y-2">
                  <div className="flex items-center gap-1.5 font-semibold" style={{ color: "var(--spark-text)" }}>
                    <MapPin size={13} strokeWidth={2} aria-hidden />
                    <span>1-click Store Quick-Map</span>
                  </div>
                  {typedStoreHint ? (
                    <p className="m-0 text-xs" style={{ color: "var(--spark-text-meta)" }}>
                      Typed: {typedStoreHint}
                    </p>
                  ) : null}
                  {storeSuggestions.filter((s) => Boolean(s.uuid && s.name)).length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">
                      {storeSuggestions
                        .filter((s): s is StoreMapSuggestion & { uuid: string; name: string } =>
                          Boolean(s.uuid && s.name),
                        )
                        .slice(0, 3)
                        .map((s) => (
                          <button
                            key={s.uuid}
                            type="button"
                            data-testid="quick-peek-store-quick-map-btn"
                            disabled={mappingStore}
                            onClick={() => handleQuickMapStore(s.uuid, s.name)}
                            className="px-2.5 py-1 rounded-lg text-xs font-semibold inline-flex items-center gap-1 cursor-pointer transition disabled:opacity-50"
                            style={{
                              background: "var(--spark-lime)",
                              color: "var(--spark-on-accent)",
                            }}
                            title={s.address || s.reason || `Map to ${s.name}`}
                          >
                            <span>Map to {s.name}</span>
                          </button>
                        ))}
                    </div>
                  ) : null}
                  <div className="relative">
                    <Search
                      size={12}
                      className="absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                      style={{ color: "var(--spark-text-meta)" }}
                      aria-hidden
                    />
                    <input
                      type="search"
                      value={storeSearchQuery}
                      onChange={(e) => setStoreSearchQuery(e.target.value)}
                      placeholder="Search retailer to quick-map…"
                      aria-label="Search retailer to quick-map"
                      className="w-full rounded-lg pl-7 pr-2.5 py-1.5 text-xs"
                      style={{
                        background: "var(--spark-surface)",
                        border: "1px solid var(--spark-border)",
                        color: "var(--spark-text)",
                      }}
                    />
                  </div>
                  {searchingStores ? (
                    <p className="m-0 text-xs" style={{ color: "var(--spark-text-meta)" }}>
                      Searching retailers…
                    </p>
                  ) : storeSearchHits.length > 0 ? (
                    <div className="space-y-1 max-h-32 overflow-y-auto">
                      {storeSearchHits.map((hit) => (
                        <button
                          key={hit.id}
                          type="button"
                          data-testid="quick-peek-store-quick-map-btn"
                          disabled={mappingStore}
                          onClick={() => handleQuickMapStore(hit.uuid, hit.name)}
                          className="w-full text-left px-2.5 py-1.5 rounded-lg flex items-center justify-between gap-2 cursor-pointer transition hover:opacity-90 disabled:opacity-50"
                          style={{
                            background: "var(--spark-surface)",
                            border: "1px solid var(--spark-border)",
                            color: "var(--spark-text)",
                          }}
                        >
                          <span className="min-w-0 truncate font-medium">
                            {hit.name}
                            {hit.address ? (
                              <span
                                className="font-normal ml-1.5"
                                style={{ color: "var(--spark-text-meta)" }}
                              >
                                {hit.address}
                              </span>
                            ) : null}
                          </span>
                          <span
                            className="shrink-0 font-semibold text-xs"
                            style={{ color: "var(--spark-ok-ink)" }}
                          >
                            Map
                          </span>
                        </button>
                      ))}
                    </div>
                  ) : null}
                </div>
              ) : null}

              {shelfPhotos.length > 0 ? (() => {
                const safeIdx = Math.min(shelfPhotoIdx, shelfPhotos.length - 1);
                const activeShelf = shelfPhotos[safeIdx];
                if (!activeShelf) return null;
                const eff = effectiveAnswers(activeShelf);
                const busyThis = shelfSavingFileId === activeShelf.fileId;
                return (
                  <div
                    className={`space-y-2 ${needsStoreQuickMap || mappedStoreName ? "pt-2.5 border-t" : ""}`}
                    style={
                      needsStoreQuickMap || mappedStoreName
                        ? { borderColor: "var(--spark-hairline, var(--spark-border))" }
                        : undefined
                    }
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 font-semibold" style={{ color: "var(--spark-text)" }}>
                        <PackageCheck size={13} strokeWidth={2} aria-hidden />
                        <span>Shelf override</span>
                        {activeShelf.correction ? (
                          <span
                            className="text-xs font-medium"
                            style={{ color: "var(--spark-ok-ink)" }}
                          >
                            · Corrected
                          </span>
                        ) : null}
                      </div>
                      {shelfPhotos.length > 1 ? (
                        <div className="flex items-center gap-1 text-xs tab-num" style={{ color: "var(--spark-text-meta)" }}>
                          <button
                            type="button"
                            onClick={() =>
                              setShelfPhotoIdx((i) => (i <= 0 ? shelfPhotos.length - 1 : i - 1))
                            }
                            aria-label="Previous shelf photo"
                            className="px-1 py-0.5 rounded cursor-pointer"
                            style={{ border: "1px solid var(--spark-border)" }}
                          >
                            ‹
                          </button>
                          <span>
                            {safeIdx + 1}/{shelfPhotos.length}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setShelfPhotoIdx((i) => (i >= shelfPhotos.length - 1 ? 0 : i + 1))
                            }
                            aria-label="Next shelf photo"
                            className="px-1 py-0.5 rounded cursor-pointer"
                            style={{ border: "1px solid var(--spark-border)" }}
                          >
                            ›
                          </button>
                        </div>
                      ) : null}
                    </div>
                    <p className="m-0 text-xs" style={{ color: "var(--spark-text-secondary)" }}>
                      {eff
                        ? `On shelf: ${answerWord(eff.productOnShelf)} · Price tag: ${answerWord(eff.priceTagVisible)} · OOS gap: ${answerWord(eff.outOfStockGap)}`
                        : `${activeShelf.bucketName || "Shelf photo"} · Not read yet`}
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        data-testid="quick-peek-shelf-confirm-on-shelf-btn"
                        disabled={busyThis || correctingShelf}
                        onClick={() => handleQuickShelfOverride(activeShelf, "on_shelf_tag")}
                        className="px-2.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition disabled:opacity-50"
                        style={{
                          background: "var(--spark-ok-bg)",
                          border: "1px solid var(--spark-ok-border)",
                          color: "var(--spark-ok-ink)",
                        }}
                      >
                        {busyThis ? "Saving…" : "Confirm On Shelf & Tag Visible"}
                      </button>
                      <button
                        type="button"
                        data-testid="quick-peek-shelf-confirm-oos-btn"
                        disabled={busyThis || correctingShelf}
                        onClick={() => handleQuickShelfOverride(activeShelf, "oos_gap")}
                        className="px-2.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition disabled:opacity-50"
                        style={{
                          background: "var(--spark-warn-bg, rgba(217, 119, 6, 0.12))",
                          border: "1px solid var(--spark-warn-border, rgba(217, 119, 6, 0.34))",
                          color: "var(--spark-warn-badge-ink, #b45309)",
                        }}
                      >
                        Confirm OOS Gap
                      </button>
                    </div>
                  </div>
                );
              })() : null}
            </div>
          ) : null}

          {!isClient && !emptyShell && recap.kind === "custom" && recap.uuid && open ? (
            <ErrorBoundary fallback={null}>
              <Suspense fallback={null}>
                <RecapQuickFixPanel
                  recapUuid={recap.uuid}
                  recapId={recap.id}
                  hasUnlistedFlag={Boolean(
                    (reviewFlags ?? []).some(
                      (f) => f.code === "out_of_template_skus",
                    ),
                  )}
                  hasSalesMathFlag={Boolean(
                    (reviewFlags ?? []).some(
                      (f) => f.code === "sales_exceed_sampled",
                    ),
                  )}
                  onSaved={() => onRecapUpdated?.(recap)}
                />
              </Suspense>
            </ErrorBoundary>
          ) : null}

          {!isClient && !emptyShell && recap.id && open ? (
            <RecapAiQaCard
              recapId={recap.id}
              isCustom={recap.kind === "custom"}
              compact
              preloadedSummary={reviewerSummary}
              preloadedReady={Boolean(opsReady)}
              preloadedPending={Boolean(opsPending)}
              activeFlagCount={!approved ? activeFlagCount : 0}
              presentPhotoCategories={presentPhotoCategories}
            />
          ) : null}

          {!isClient && !emptyShell && recap.kind === "custom" && recap.id && open ? (
            <ErrorBoundary fallback={null}>
              <Suspense fallback={null}>
                <RecapReceiptsPanel
                  recapId={recap.id}
                  preloadedAudit={receiptAudit}
                  preloadedReady={Boolean(opsReady)}
                  preloadedPending={Boolean(opsPending)}
                />
              </Suspense>
            </ErrorBoundary>
          ) : null}

          {displayHeroUrl ? (
            <div className="space-y-2">
              <div
                className="relative overflow-hidden rounded-xl group"
                style={{
                  aspectRatio: "16 / 10",
                  border: "1px solid var(--spark-border)",
                  background: "rgba(var(--spark-ink-rgb),0.04)",
                }}
              >
                <RecapPhotoImg
                  key={activePhoto?.rawUrl || displayHeroUrl}
                  displayUrl={activePhoto?.rawUrl || displayHeroUrl}
                  rawUrl={activePhoto?.sourceRawUrl || activePhoto?.rawUrl || displayHeroUrl}
                  width={800}
                  preferDirectThumb
                  eager
                  alt={activePhoto?.label || recap.name}
                  className="w-full h-full"
                />
                {activePhoto?.category ? (
                  <span
                    className="absolute left-2.5 bottom-2.5 px-2 py-0.5 rounded-md text-xs font-medium"
                    style={{
                      background: "rgba(15, 19, 16, 0.72)",
                      color: "#f6f6f2",
                      backdropFilter: "blur(6px)",
                    }}
                  >
                    {activePhoto.category}
                  </span>
                ) : null}
                {totalPhotoDisplay > 1 ? (
                  <span
                    className="absolute right-2.5 top-2.5 px-2 py-0.5 rounded-md text-xs font-semibold tab-num"
                    style={{
                      background: "rgba(15, 19, 16, 0.72)",
                      color: "#f6f6f2",
                      backdropFilter: "blur(6px)",
                    }}
                  >
                    {safePhotoIndex + 1} / {totalPhotoDisplay}
                  </span>
                ) : null}
                {hasMultiplePhotos ? (
                  <>
                    <button
                      type="button"
                      aria-label="Previous photo"
                      title="Previous photo (←)"
                      onClick={() =>
                        setPhotoIndex((cur) =>
                          cur <= 0 ? photos.length - 1 : cur - 1,
                        )
                      }
                      className="absolute left-2 top-1/2 -translate-y-1/2 w-7 h-7 rounded-full flex items-center justify-center cursor-pointer transition opacity-85 hover:opacity-100"
                      style={{
                        background: "rgba(15, 19, 16, 0.68)",
                        color: "#f6f6f2",
                        border: "1px solid rgba(255,255,255,0.18)",
                      }}
                    >
                      <ChevronLeft size={15} strokeWidth={2.1} />
                    </button>
                    <button
                      type="button"
                      aria-label="Next photo"
                      title="Next photo (→)"
                      onClick={() =>
                        setPhotoIndex((cur) =>
                          cur >= photos.length - 1 ? 0 : cur + 1,
                        )
                      }
                      className="absolute right-2 top-1/2 -translate-y-1/2 w-7 h-7 rounded-full flex items-center justify-center cursor-pointer transition opacity-85 hover:opacity-100"
                      style={{
                        background: "rgba(15, 19, 16, 0.68)",
                        color: "#f6f6f2",
                        border: "1px solid rgba(255,255,255,0.18)",
                      }}
                    >
                      <ChevronRight size={15} strokeWidth={2.1} />
                    </button>
                  </>
                ) : null}
              </div>

              {hasMultiplePhotos ? (
                <div
                  role="listbox"
                  aria-label="Recap photo filmstrip"
                  className="flex items-center gap-1.5 overflow-x-auto pb-1 hide-scroll"
                >
                  {photos.map((p, idx) => {
                    const selected = idx === safePhotoIndex;
                    return (
                      <button
                        key={`${p.url}-${idx}`}
                        type="button"
                        role="option"
                        aria-selected={selected}
                        onClick={() => {
                          setPhotoIndex(idx);
                        }}
                        title={p.category || `Photo ${idx + 1}`}
                        className="relative shrink-0 w-14 h-10 rounded-lg overflow-hidden cursor-pointer transition"
                        style={{
                          border: selected
                            ? "2px solid var(--spark-lime)"
                            : "1px solid var(--spark-border)",
                          opacity: selected ? 1 : 0.68,
                          padding: 0,
                          background: "var(--spark-surface-2)",
                        }}
                      >
                        <RecapPhotoImg
                          displayUrl={p.rawUrl}
                          rawUrl={p.sourceRawUrl || p.rawUrl}
                          width={400}
                          preferDirectThumb
                          eager={idx < 12}
                          alt={p.label}
                          className="w-full h-full"
                          unavailableLabel="—"
                        />
                      </button>
                    );
                  })}
                </div>
              ) : loadingPhotos && recap.fileCount > 1 ? (
                <p
                  className="text-xs mono"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  Loading {recap.fileCount} photos…
                </p>
              ) : null}
            </div>
          ) : emptyShell ? (
            <div
              className="rounded-xl p-4 text-sm"
              style={{
                border: "1px dashed var(--spark-border)",
                color: "var(--spark-text-meta)",
              }}
            >
              Ambassador checked out without filing recap metrics or photos yet.
            </div>
          ) : (
            <div
              className="rounded-xl p-4 text-xs flex items-center justify-between"
              style={{
                border: "1px solid var(--spark-border)",
                background: "rgba(var(--spark-ink-rgb),0.025)",
                color: "var(--spark-text-meta)",
              }}
            >
              <span>No hero photo attached</span>
              <span>Open full recap to inspect all fields</span>
            </div>
          )}

          {!emptyShell ? (
            <div className="recap-kpi-strip">
              {channelStats.map((stat, idx) => (
                <div
                  key={`${stat.label}-${idx}`}
                  className={`recap-kpi-cell${stat.tone === "lime" ? " is-glow" : ""}`}
                >
                  <p className="recap-kpi-label">{stat.label}</p>
                  <p className="recap-kpi-value">{stat.value}</p>
                </div>
              ))}
            </div>
          ) : null}

          {secondaryMetrics.length > 0 ? (
            <p
              className="text-xs tab-num"
              style={{ color: "var(--spark-text-meta)" }}
            >
              {secondaryMetrics.join(" · ")}
            </p>
          ) : null}

          <dl
            className="text-sm m-0"
            style={{
              borderTop: "1px solid var(--spark-hairline, var(--spark-border))",
            }}
          >
            <div
              className="grid grid-cols-[96px_minmax(0,1fr)] gap-3 py-2.5 items-start"
              style={{
                borderBottom: "1px solid var(--spark-hairline, var(--spark-border))",
              }}
            >
              <dt
                className="text-xs font-medium pt-0.5"
                style={{ color: "var(--spark-text-meta)" }}
              >
                Event date
              </dt>
              <dd
                className="min-w-0 m-0 font-medium tab-num"
                style={{ color: "var(--spark-text)" }}
              >
                {fmtDate(recap.date)}
              </dd>
            </div>
            <div
              className="grid grid-cols-[96px_minmax(0,1fr)] gap-3 py-2.5 items-start"
              style={{
                borderBottom: "1px solid var(--spark-hairline, var(--spark-border))",
              }}
            >
              <dt
                className="text-xs font-medium pt-0.5"
                style={{ color: "var(--spark-text-meta)" }}
              >
                Store
              </dt>
              <dd className="min-w-0 m-0">
                {hasRetailer ? (
                  <button
                    type="button"
                    onClick={() => {
                      useStoreSheetStore.getState().openStoreSheet({
                        recapId: recap.uuid,
                        storeName: recap.retailerName,
                        fallbackTitle: recap.retailerName,
                      });
                    }}
                    className="font-medium underline underline-offset-2 text-left inline-flex items-center min-w-0 max-w-full cursor-pointer"
                    style={{ color: "var(--spark-text)" }}
                  >
                    <span className="truncate min-w-0">{recap.retailerName}</span>
                    {recap.stateCode ? (
                      <span className="shrink-0 whitespace-nowrap">
                        {" · "}
                        {recap.stateCode}
                      </span>
                    ) : null}
                  </button>
                ) : (
                  <span className="font-medium" style={{ color: "var(--spark-text)" }}>
                    {recap.stateCode || "Walk-in / Event"}
                  </span>
                )}
              </dd>
            </div>
            <div
              className="grid grid-cols-[96px_minmax(0,1fr)] gap-3 py-2.5 items-start"
              style={{
                borderBottom: "1px solid var(--spark-hairline, var(--spark-border))",
              }}
            >
              <dt
                className="text-xs font-medium pt-0.5"
                style={{ color: "var(--spark-text-meta)" }}
              >
                Ambassador
              </dt>
              <dd className="min-w-0 m-0 font-medium" style={{ color: "var(--spark-text)" }}>
                {baLabel(recap.baName) || "Unattributed"}
              </dd>
            </div>
            {recap.requestUuid && onOpenRequest ? (
              <div
                className="grid grid-cols-[96px_minmax(0,1fr)] gap-3 py-2.5 items-start"
                style={{
                  borderBottom: "1px solid var(--spark-hairline, var(--spark-border))",
                }}
              >
                <dt
                  className="text-xs font-medium pt-0.5"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  Request
                </dt>
                <dd className="min-w-0 m-0">
                  <button
                    type="button"
                    onClick={() => onOpenRequest(recap.requestUuid!)}
                    className="font-medium underline underline-offset-2 cursor-pointer"
                    style={{ color: "var(--spark-text)" }}
                  >
                    {recap.requestShortId ?? "Open request"} ↗
                  </button>
                </dd>
              </div>
            ) : null}
            {recap.approvalMeta ? (
              <div
                className="grid grid-cols-[96px_minmax(0,1fr)] gap-3 py-2.5 items-start"
                style={{
                  borderBottom: "1px solid var(--spark-hairline, var(--spark-border))",
                }}
              >
                <dt
                  className="text-xs font-medium pt-0.5"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  Review
                </dt>
                <dd
                  className="min-w-0 m-0 text-xs font-medium"
                  style={{ color: "var(--spark-ok-ink)" }}
                >
                  {recap.approvalMeta}
                </dd>
              </div>
            ) : null}
          </dl>
    </div>
  );

  const hasSecondaryActions = Boolean(
    (recap.shareToken && (onCopyShareLink || onOpenShareModal)) ||
      (!emptyShell && recap.id) ||
      photos.length > 0,
  );
  const showApproveControls = Boolean(
    (!isClient || allowClientApprove) && !approved && !emptyShell && onApprove,
  );
  const resolvedFullHref =
    fullHref ??
    (recap.kind === "custom"
      ? `/recap/view-custom/${recap.uuid}`
      : `/recap/view/${recap.uuid}`);

  const headerControls = (
    <div className="inline-flex items-center gap-1">
      <QuickPeekQueueStepper
        index={index}
        total={total}
        onPrev={onPrev}
        onNext={onNext}
        prevAriaLabel="Previous recap"
        nextAriaLabel="Next recap"
      />
      {hasSecondaryActions ? (
        <div ref={moreMenuRef} className="relative">
          <button
            type="button"
            onClick={() => setMoreMenuOpen((v) => !v)}
            aria-label="Export and share actions"
            aria-haspopup="menu"
            aria-expanded={moreMenuOpen}
            title="Export and share actions"
            className="w-7 h-7 rounded-lg grid place-items-center transition hover:bg-[rgba(var(--spark-ink-rgb),0.06)] cursor-pointer"
            style={{
              color: "var(--spark-text-secondary)",
              border: "1px solid var(--spark-border)",
              background: moreMenuOpen ? "var(--spark-surface-2)" : "var(--spark-surface)",
            }}
          >
            <MoreHorizontal size={14} strokeWidth={1.75} aria-hidden="true" />
          </button>
          {moreMenuOpen ? (
            <div
              role="menu"
              aria-label="Export and share actions"
              className="absolute right-0 mt-1.5 z-50 w-52 rounded-xl p-1.5 flex flex-col gap-0.5"
              style={{
                background: "var(--spark-surface)",
                border: "1px solid var(--spark-border)",
                boxShadow: "var(--spark-elev-2, 0 12px 32px rgba(0,0,0,0.2))",
              }}
            >
              {recap.shareToken && onCopyShareLink ? (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMoreMenuOpen(false);
                    void handleCopyShare();
                  }}
                  className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-left spark-row-hover cursor-pointer"
                  style={{ color: "var(--spark-text)" }}
                >
                  <span className="inline-flex items-center gap-2">
                    {copiedShare ? (
                      <Check size={13} strokeWidth={2} aria-hidden="true" />
                    ) : (
                      <Link2 size={13} strokeWidth={1.75} aria-hidden="true" />
                    )}
                    <span>{copiedShare ? "Link copied" : "Copy share link"}</span>
                  </span>
                  <kbd className="mono text-xs opacity-60">S</kbd>
                </button>
              ) : null}
              {recap.shareToken && onOpenShareModal ? (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMoreMenuOpen(false);
                    onOpenShareModal(recap);
                  }}
                  className="flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-left spark-row-hover cursor-pointer"
                  style={{ color: "var(--spark-text)" }}
                >
                  <Mail size={13} strokeWidth={1.75} aria-hidden="true" />
                  <span>Email share link…</span>
                </button>
              ) : null}
              {!emptyShell && recap.id ? (
                <button
                  type="button"
                  role="menuitem"
                  disabled={downloadingPdf}
                  onClick={() => {
                    setMoreMenuOpen(false);
                    void handleDownloadPdf();
                  }}
                  title="Download recap PDF (P)"
                  className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-left spark-row-hover cursor-pointer disabled:opacity-50"
                  style={{ color: "var(--spark-text)" }}
                >
                  <span className="inline-flex items-center gap-2">
                    <FileDown size={13} strokeWidth={1.75} aria-hidden="true" />
                    <span>{downloadingPdf ? "Building PDF…" : "Download PDF"}</span>
                  </span>
                  <kbd className="mono text-xs opacity-60">P</kbd>
                </button>
              ) : null}
              {photos.length > 0 ? (
                <button
                  type="button"
                  role="menuitem"
                  disabled={zippingPhotos}
                  onClick={() => {
                    setMoreMenuOpen(false);
                    void handleDownloadPhotosZip();
                  }}
                  title={`Download ${photos.length} photo${photos.length === 1 ? "" : "s"} as .zip`}
                  className="flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-left spark-row-hover cursor-pointer disabled:opacity-50"
                  style={{ color: "var(--spark-text)" }}
                >
                  <FileArchive size={13} strokeWidth={1.75} aria-hidden="true" />
                  <span>
                    {zippingPhotos ? "Zipping photos…" : `Download photos (${photos.length})`}
                  </span>
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );

  const stickyFooter = (
    <div className="space-y-2.5">
      {declineOpen && canDecline && onDecline ? (
        <div className="flex flex-col gap-2">
          <textarea
            rows={2}
            value={declineReason}
            onChange={(e) => setDeclineReason(e.target.value)}
            placeholder="Tell the ambassador what needs fixing (e.g. blurry display photo, missing case count)…"
            className="w-full rounded-lg px-3 py-2 text-sm resize-y"
            style={{
              background: "var(--spark-bg)",
              border: "1px solid var(--spark-border)",
              color: "var(--spark-text)",
            }}
          />
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={declineNotifyBa}
                  onChange={(e) => setDeclineNotifyBa(e.target.checked)}
                />
                <span>Notify BA (Email &amp; SMS)</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={declineRetake}
                  onChange={(e) => setDeclineRetake(e.target.checked)}
                />
                <span>Include 1-tap photo retake link</span>
              </label>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={declining}
                onClick={() => {
                  setDeclineOpen(false);
                  setDeclineReason("");
                }}
                className="spark-btn-ghost !py-1.5 !px-3 !text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={declining || !declineReason.trim()}
                onClick={() => {
                  const reason = declineReason.trim();
                  if (!reason) return;
                  onDecline(recap, {
                    reason,
                    notifyBa: declineNotifyBa,
                    requestRetake: declineRetake,
                  });
                  setDeclineOpen(false);
                  setDeclineReason("");
                }}
                className="px-3.5 py-1.5 rounded-lg text-xs font-semibold disabled:opacity-50 cursor-pointer"
                style={{
                  background: "var(--spark-orange)",
                  color: "#ffffff",
                }}
              >
                {declining ? "Sending back…" : "Send back to BA"}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {feedbackOpen && isClient && allowClientApprove && onRequestFeedback ? (
        <div className="flex flex-col gap-2">
          <textarea
            rows={2}
            value={feedbackDraft}
            onChange={(e) => setFeedbackDraft(e.target.value)}
            placeholder="Leave feedback or request changes for Ignite Ops…"
            className="w-full rounded-lg px-3 py-2 text-sm resize-y"
            style={{
              background: "var(--spark-bg)",
              border: "1px solid var(--spark-border)",
              color: "var(--spark-text)",
            }}
          />
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              disabled={approving}
              onClick={() => {
                setFeedbackOpen(false);
                setFeedbackDraft("");
              }}
              className="spark-btn-ghost !py-1.5 !px-3 !text-xs"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={approving || !feedbackDraft.trim()}
              onClick={() => {
                const note = feedbackDraft.trim();
                if (!note) return;
                onRequestFeedback(recap, note);
              }}
              className="px-3.5 py-1.5 rounded-lg text-xs font-semibold disabled:opacity-50 cursor-pointer"
              style={{
                background: "var(--spark-orange)",
                color: "#ffffff",
              }}
            >
              {approving ? "Sending…" : "Send feedback"}
            </button>
          </div>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {(!isClient || allowClientApprove) && !approved && !emptyShell && onApprove ? (
            <>
              <button
                type="button"
                disabled={approving}
                onClick={() => onApprove(recap)}
                className="spark-btn-primary !py-2 !px-3.5 !text-xs whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                <span>{approving ? "Approving…" : "Approve"}</span>
                <kbd className="mono text-xs opacity-75 px-1 py-0.5 rounded bg-black/15">
                  A
                </kbd>
              </button>
              {total > 1 && index < total - 1 ? (
                <button
                  type="button"
                  disabled={approving}
                  onClick={() => handleApproveAndNext(recap)}
                  title="Approve this recap and jump to the next in queue (Shift+A)"
                  className="px-3 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition disabled:opacity-50 cursor-pointer"
                  style={{
                    border: "1px solid var(--spark-lime)",
                    color: "var(--spark-text)",
                    background: "rgba(var(--spark-accent-rgb), 0.12)",
                  }}
                >
                  <span>Approve &amp; next</span>
                  <kbd className="mono text-xs opacity-75 px-1 py-0.5 rounded border border-[var(--spark-border)]">
                    ⇧A
                  </kbd>
                </button>
              ) : null}
              {isClient && allowClientApprove && onRequestFeedback ? (
                <button
                  type="button"
                  disabled={approving}
                  onClick={() => setFeedbackOpen((v) => !v)}
                  className="spark-btn-ghost !py-2 !px-3 !text-xs whitespace-nowrap shrink-0 disabled:opacity-50"
                  style={{
                    borderColor: feedbackOpen ? "var(--spark-orange)" : undefined,
                    color: feedbackOpen ? "var(--spark-orange)" : undefined,
                    background: feedbackOpen ? "rgba(239, 90, 42, 0.1)" : undefined,
                  }}
                >
                  Request changes
                </button>
              ) : null}
              {canDecline ? (
                <button
                  type="button"
                  disabled={approving || declining}
                  onClick={() => setDeclineOpen((v) => !v)}
                  title="Send back to ambassador for edits or photo retake (D)"
                  className="spark-btn-ghost !py-2 !px-3 !text-xs whitespace-nowrap shrink-0 disabled:opacity-50"
                  style={{
                    borderColor: declineOpen ? "var(--spark-orange)" : undefined,
                    color: declineOpen ? "var(--spark-orange)" : undefined,
                    background: declineOpen ? "rgba(239, 90, 42, 0.1)" : undefined,
                  }}
                >
                  <span>Send back / Retake</span>
                  <kbd className="mono text-xs opacity-75 px-1 py-0.5 rounded border border-[var(--spark-border)]">
                    D
                  </kbd>
                </button>
              ) : null}
            </>
          ) : recap.shareToken && onCopyShareLink ? (
            <button
              type="button"
              onClick={() => void handleCopyShare()}
              className="spark-btn-ghost !py-2 !px-3 !text-xs whitespace-nowrap shrink-0"
            >
              {copiedShare ? (
                <Check size={13} strokeWidth={2.1} aria-hidden="true" />
              ) : (
                <Link2 size={13} strokeWidth={1.85} aria-hidden="true" />
              )}
              <span>{copiedShare ? "Link copied" : "Copy link"}</span>
              <kbd className="mono text-xs opacity-65">S</kbd>
            </button>
          ) : (
            <span
              className="text-xs mono"
              style={{ color: "var(--spark-text-meta)" }}
            >
              j / k step · P pdf · Enter full recap
            </span>
          )}
        </div>

        <a
          href={resolvedFullHref}
          onClick={(e) => {
            if (
              e.button === 0 &&
              !e.metaKey &&
              !e.ctrlKey &&
              !e.shiftKey &&
              !e.altKey
            ) {
              e.preventDefault();
              onOpenFull(recap);
            }
          }}
          className={
            showApproveControls
              ? "spark-btn-ghost !py-2 !px-3 !text-xs inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 no-underline ml-auto"
              : "spark-btn-primary !py-2 !px-3.5 !text-xs inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 no-underline ml-auto"
          }
        >
          <span>Open full recap ↗</span>
          <kbd className="mono text-xs opacity-70">↵</kbd>
        </a>
      </div>
    </div>
  );

  if (mode === "docked") {
    if (!open) return null;
    return (
      <aside
        data-testid="recap-docked-inspector"
        aria-label={`Inspecting ${recap.name}`}
        className="spark-card p-4 xl:sticky xl:top-4 max-h-[calc(100dvh-2rem)] overflow-y-auto space-y-4 spark-scale"
      >
        <div
          className="flex items-start justify-between gap-2 pb-3"
          style={{
            borderBottom: "1px solid var(--spark-hairline, var(--spark-border))",
          }}
        >
          <div className="min-w-0">
            <p
              className="label-mini m-0"
              style={{ color: "var(--spark-text-meta)" }}
            >
              Recap quick peek · {shortCode}
            </p>
            <h2 className="display text-base font-bold truncate m-0 mt-0.5">
              {displayName}
            </h2>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {headerControls}
            <button
              type="button"
              onClick={() => onOpenChange(false)}
              aria-label="Close docked inspector"
              className="w-7 h-7 rounded-lg grid place-items-center transition hover:bg-[rgba(var(--spark-ink-rgb),0.06)] cursor-pointer"
              style={{
                color: "var(--spark-text-secondary)",
                border: "1px solid var(--spark-border)",
                background: "var(--spark-surface)",
              }}
            >
              <X size={13} strokeWidth={2} aria-hidden="true" />
            </button>
          </div>
        </div>
        {inspectorBody}
        <div
          className="pt-3"
          style={{
            borderTop: "1px solid var(--spark-hairline, var(--spark-border))",
          }}
        >
          {stickyFooter}
        </div>
      </aside>
    );
  }

  return (
    <SparkSheet
      open={open}
      onOpenChange={onOpenChange}
      dismissDisabled={approving}
      side="right"
      eyebrow={`Recap quick peek · ${shortCode}`}
      title={displayName}
      headerActions={headerControls}
      footer={stickyFooter}
    >
      {inspectorBody}
    </SparkSheet>
  );
}

export default RecapQuickPeekSheet;
