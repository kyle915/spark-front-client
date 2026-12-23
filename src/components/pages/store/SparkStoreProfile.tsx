import {
  lazy,
  Suspense,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router";
import { useLazyLoadQuery, useMutation } from "react-relay/hooks";
import {
  CalendarPlus,
  Camera,
  Check,
  Clock,
  Copy,
  Download,
  ExternalLink,
  Link2,
  Mail,
  MapPin,
  Maximize2,
  MessageSquare,
  MoreHorizontal,
  Presentation,
  RotateCcw,
} from "lucide-react";
import Layout from "@/layout/Layout";
import ErrorBoundary from "@/components/ErrorBoundary";
import ChartBlock from "@/components/charts/ChartBlock";
import SparkPageHeader from "@/shared/SparkPageHeader";
import LeafTabs from "@/motion/LeafTabs";

const PhotoLightbox = lazy(() =>
  import("@/shared/PhotoLightbox").then((m) => ({ default: m.PhotoLightbox })),
);
import { CopyBrandedCardButton } from "@/shared/CopyBrandedCardButton";
import { BeforeAfterPhotoSlider } from "@/components/reports/BeforeAfterPhotoSlider";
import { StoreFieldSignalsStrip } from "@/components/reports/StoreFieldSignalsStrip";
import { LAYER_PRIORITY, useDismissableLayer } from "@/hooks/useEscapeClose";
import useSparkRole from "@/hooks/useSparkRole";
import { dispatchOpenAskSpark } from "@/lib/askSparkEvent";
import { useAuthStore } from "@/store/authStore";
import { useAlertStore } from "@/store/alertStore";
import {
  extractRetailerBannerName,
  useBuyerPackStore,
} from "@/store/buyerPackStore";
import { tenantDisplayName } from "@/utils/tenantDisplayName";
import {
  classifyAndFilterStoreVisits,
  formatStoreDossierBrief,
  type StoreVisitQuickFilter,
} from "@/public/store/storeDossierBriefHelpers";
import { StoreProfileQuery } from "@/api/queries/StoreProfileQuery";
import type { StoreProfileQuery as StoreProfileQueryType } from "@api/queries/__generated__/StoreProfileQuery.graphql";
import { RebookLastCrewMutation } from "@/api/mutations/RebookLastCrewMutation";
import type { RebookLastCrewMutation as RebookLastCrewMutationType } from "@api/mutations/__generated__/RebookLastCrewMutation.graphql";
import { SaveStoreLogisticsNotesMutation } from "@/api/mutations/SaveStoreLogisticsNotesMutation";
import type { SaveStoreLogisticsNotesMutation as SaveStoreLogisticsNotesMutationType } from "@api/mutations/__generated__/SaveStoreLogisticsNotesMutation.graphql";
import { barSeries, chartOptions, peakIndex, percentLabel, valueLabels } from "@/lib/sparkChart";
import { countedForConversion } from "@/lib/resultLabels";
import { useAppearance } from "@/theme/appearance";
import RecapPhotoImg from "@/recap/RecapPhotoImg";
import { directThumbUrl } from "@/utils/thumb";
import { storeDossierPublicUrl } from "@/utils/publicHosts";
import {
  activationLabel,
  buildStoreScheduleHref,
  count,
  dayLabel,
  findBestStoreVisit,
  isStoreKey,
  percent,
  recapHref,
  visitSeries,
  visitStatusLabel,
} from "@/lib/storeProfile";
import { computeMicroBarPct } from "@/components/pages/reports/tableMagnitudeMath";
import { TableHairlineMeter } from "@/components/pages/reports/TableHairlineMeter";
import {
  actionTriageStorageKey,
  buildRmmActionMailto,
  isActionTriaged,
  markActionDone,
  readActionTriageState,
  restoreAction,
  snoozeAction,
  type ActionTriageMap,
} from "@/components/pages/client-dashboard/recommendedActionsTriage";
import { CanEdit } from "@/shared/ViewOnly";

const STORE_TRIAGE_SYNC_EVENT = "spark:action-triage-updated";

function storeTriageActionId(
  storeKey?: string | null,
  storeName?: string | null,
): string {
  const cleanKey = (storeKey ?? "").trim();
  if (cleanKey) return `store:${cleanKey}`;
  const slug = (storeName ?? "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return `store:name:${slug || "door"}`;
}

function notifyStoreTriageUpdated(tenantId: string): void {
  if (typeof window === "undefined") return;
  try {
    window.dispatchEvent(
      new CustomEvent(STORE_TRIAGE_SYNC_EVENT, { detail: { tenantId } }),
    );
  } catch {
    /* ignore custom event errors in minimal test runtimes */
  }
}

function formatSnoozedUntil(snoozedUntilMs?: number): string {
  if (!snoozedUntilMs || !Number.isFinite(snoozedUntilMs)) return "";
  return new Date(snoozedUntilMs).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
}

const COMMENT_KIND: Record<string, string> = {
  decline: "Reason to pass",
  question: "Question",
};

const CONTACT_SHEET_MAX = 4;
const haloLabels = valueLabels("all");
const LazyBarCanvas = lazy(() => import("@/components/charts/LazyBarCanvas"));

function downloadStoreCsv(filename: string, headers: string[], rows: (string | number | null | undefined)[][]) {
  const esc = (v: string | number | null | undefined) => {
    const s = v == null ? "" : String(v);
    const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
    return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  const csv = [headers.map(esc).join(","), ...rows.map((r) => r.map(esc).join(","))].join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

const Section: React.FC<{
  title: string;
  note?: string;
  flat?: boolean;
  children: ReactNode;
}> = ({ title, note, flat = false, children }) => (
  <section
    className={
      flat
        ? "pt-4 border-t border-spark-hairline"
        : "spark-card p-5 sm:p-6"
    }
    aria-label={title}
  >
    <h2
      className={
        flat
          ? "text-sm font-semibold m-0 text-spark-text"
          : "text-base font-semibold text-spark-text"
      }
    >
      {title}
    </h2>
    {note ? (
      <p className="text-[13px] mt-1 text-spark-meta">{note}</p>
    ) : null}
    <div className="mt-3">{children}</div>
  </section>
);

const Figure: React.FC<{ label: string; value: string; note?: string }> = ({
  label,
  value,
  note,
}) => (
  <div className="min-w-0">
    <dt className="text-[13px] text-spark-secondary">{label}</dt>
    <dd className="m-0 text-2xl font-semibold tab-num text-spark-text">
      {value}
    </dd>
    {note ? (
      <dd className="m-0 text-xs text-spark-meta">{note}</dd>
    ) : null}
  </div>
);

const Message: React.FC<{ children: ReactNode; onNavigateAway?: () => void }> = ({
  children,
  onNavigateAway,
}) => (
  <div className="spark-card p-6">
    <p className="text-sm text-spark-text">{children}</p>
    <p className="text-sm mt-2">
      <Link
        to="/account-map"
        onClick={onNavigateAway}
        className="underline text-spark-secondary"
      >
        Back to the account map
      </Link>
    </p>
  </div>
);

const StoreProfileSkeleton: React.FC = () => (
  <div className="space-y-4 py-2" aria-busy="true" aria-label="Loading store">
    <div className="space-y-2">
      <div className="skeleton-block" style={{ height: 11, width: 90 }} />
      <div className="skeleton-block" style={{ height: 34, width: "48%" }} />
      <div className="skeleton-block" style={{ height: 14, width: "32%" }} />
    </div>
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
      {[0, 1, 2, 3].map((i) => (
        <div
          key={i}
          className="skeleton-block aspect-[4/3]"
          style={{ borderRadius: 12 }}
        />
      ))}
    </div>
    <div className="spark-card p-5 space-y-3">
      <div className="skeleton-block" style={{ height: 16, width: 140 }} />
      <div className="skeleton-block" style={{ height: 76 }} />
    </div>
  </div>
);

function formatSavedTimestamp(iso: string | null | undefined): string {
  if (!iso) return "";
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return "";
  return parsed.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export interface ResolvedStoreMeta {
  shareToken: string | null;
  address: string | null;
  state: string | null;
  topSkus: string[];
  hasStoreData?: boolean;
  isClient?: boolean;
  canRebookCrew?: boolean;
  rebooking?: boolean;
  rebookTooltip?: string;
}

export interface StoreDrawerOverflowActions {
  copyStoreBrief: () => Promise<void>;
  exportCsv: () => void;
  rebookLastCrew: () => void;
}

export const StoreProfileContent: React.FC<{
  tenantId: string;
  storeKey: string;
  inDrawer?: boolean;
  onNavigateAway?: () => void;
  onResolvedTitle?: (title: string) => void;
  onResolvedStoreMeta?: (meta: ResolvedStoreMeta) => void;
  onRegisterDrawerActions?: (actions: StoreDrawerOverflowActions | null) => void;
}> = ({
  tenantId,
  storeKey,
  inDrawer = false,
  onNavigateAway,
  onResolvedTitle,
  onResolvedStoreMeta,
  onRegisterDrawerActions,
}) => {
  useAppearance();
  const navigate = useNavigate();
  const location = useLocation();
  const recapReturnState = {
    from: `${location.pathname}${location.search}`,
    fromLabel: "Store",
  };
  const { isAdmin, isClient, canToggleRole } = useSparkRole();
  const { tenantMeta, tenantSlug } = useAuthStore();
  const showAlert = useAlertStore((s) => s.showAlert);
  const [refreshKey, setRefreshKey] = useState(0);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [visitChartMetric, setVisitChartMetric] = useState<"sampled" | "sold" | "conversion">("sampled");
  const [visitFilter, setVisitFilter] = useState<StoreVisitQuickFilter>("all");
  const [drawerTab, setDrawerTab] = useState<"overview" | "visits" | "shelf">("overview");
  const [dossierCopied, setDossierCopied] = useState(false);
  const [briefCopied, setBriefCopied] = useState(false);
  const [moreActionsOpen, setMoreActionsOpen] = useState(false);
  const [triageState, setTriageState] = useState<ActionTriageMap>(() =>
    readActionTriageState(tenantId),
  );
  const moreActionsRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setTriageState(readActionTriageState(tenantId));
    if (typeof window === "undefined" || !tenantId) return;
    const expectedKey = actionTriageStorageKey(tenantId);
    const onStorage = (ev: StorageEvent) => {
      if (ev.key === null || ev.key === expectedKey) {
        setTriageState(readActionTriageState(tenantId));
      }
    };
    const onCustomSync = (ev: Event) => {
      const detail = (ev as CustomEvent<{ tenantId?: string }>).detail;
      if (!detail?.tenantId || detail.tenantId === tenantId) {
        setTriageState(readActionTriageState(tenantId));
      }
    };
    window.addEventListener("storage", onStorage);
    window.addEventListener(STORE_TRIAGE_SYNC_EVENT, onCustomSync);
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener(STORE_TRIAGE_SYNC_EVENT, onCustomSync);
    };
  }, [tenantId]);

  useDismissableLayer(moreActionsOpen, () => setMoreActionsOpen(false), moreActionsRef, {
    priority: LAYER_PRIORITY.MENU,
  });

  const data = useLazyLoadQuery<StoreProfileQueryType>(
    StoreProfileQuery,
    { tenantId, storeKey, isClient },
    { fetchPolicy: "store-and-network", fetchKey: refreshKey },
  );
  const store = data.storeProfile;
  const series = useMemo(() => visitSeries(store?.visits ?? []), [store]);
  const visitChartPoints = useMemo(() => {
    const completed = [...(store?.visits ?? [])]
      .filter((v) => v.status !== "upcoming" && (v.consumers != null || v.unitsSold != null))
      .reverse();
    return completed.map((v) => ({
      label: dayLabel(v.date) || "Visit",
      sampled: v.consumers ?? 0,
      sold: v.unitsSold ?? 0,
      conversion: v.conversion ?? 0,
    }));
  }, [store?.visits]);

  useEffect(() => {
    if (store?.name && onResolvedTitle) {
      onResolvedTitle(store.name);
    }
  }, [store?.name, onResolvedTitle]);

  useEffect(() => {
    setLightboxIndex(null);
    setVisitFilter("all");
    setDrawerTab("overview");
  }, [storeKey]);

  const rankedProducts = useMemo(() => {
    return [...(store?.products ?? [])].sort(
      (a, b) =>
        (b.sold ?? 0) - (a.sold ?? 0) ||
        b.samples - a.samples ||
        a.label.localeCompare(b.label),
    );
  }, [store?.products]);

  const topSkus = useMemo(() => {
    return rankedProducts
      .map((p) => p.label.trim())
      .filter(Boolean)
      .slice(0, 5);
  }, [rankedProducts]);

  const bestVisit = useMemo(
    () => findBestStoreVisit(store?.visits ?? []),
    [store?.visits],
  );

  const timelineJoin = useMemo(() => {
    const visits = store?.visits ?? [];
    const checks = store?.shelfAudit?.recentChecks ?? [];
    const photos = store?.photos ?? [];
    const comments = store?.comments ?? [];

    const isoDay = (raw: string | null | undefined) =>
      raw ? String(raw).slice(0, 10) : "";

    type ShelfCheckRow = (typeof checks)[number];
    type PhotoIndexed = { photo: (typeof photos)[number]; index: number };
    type CommentRow = (typeof comments)[number];

    const checkByRecap = new Map<string, ShelfCheckRow>();
    const checkByDay = new Map<string, ShelfCheckRow>();
    for (const chk of checks) {
      const r = chk.recapUuid?.trim();
      if (r && !checkByRecap.has(r)) checkByRecap.set(r, chk);
      const d = isoDay(chk.eventDate);
      if (d && !checkByDay.has(d)) checkByDay.set(d, chk);
    }

    const photosByRecap = new Map<string, PhotoIndexed[]>();
    const photosByDay = new Map<string, PhotoIndexed[]>();
    photos.forEach((photo, index) => {
      const r = photo.recapUuid?.trim();
      if (r) {
        const list = photosByRecap.get(r) ?? [];
        list.push({ photo, index });
        photosByRecap.set(r, list);
      }
      const d = isoDay(photo.eventDate);
      if (d) {
        const list = photosByDay.get(d) ?? [];
        list.push({ photo, index });
        photosByDay.set(d, list);
      }
    });

    const commentsByRecap = new Map<string, CommentRow[]>();
    for (const c of comments) {
      const r = c.recapUuid?.trim();
      if (!r) continue;
      const list = commentsByRecap.get(r) ?? [];
      list.push(c);
      commentsByRecap.set(r, list);
    }

    const checkByVisit = new Map<string, ShelfCheckRow>();
    const photosByVisit = new Map<string, PhotoIndexed[]>();
    const commentsByVisit = new Map<string, CommentRow[]>();
    const matchedCommentRefs = new Set<CommentRow>();

    for (const v of visits) {
      const r = v.recapUuid?.trim() ?? "";
      const d = isoDay(v.date);

      const matchedCheck =
        (r ? checkByRecap.get(r) : undefined) ??
        (d ? checkByDay.get(d) : undefined);
      if (matchedCheck) {
        checkByVisit.set(v.eventUuid, matchedCheck);
      }

      const matchedPhotos =
        (r ? photosByRecap.get(r) : undefined) ??
        (d ? photosByDay.get(d) : undefined);
      if (matchedPhotos && matchedPhotos.length > 0) {
        photosByVisit.set(v.eventUuid, matchedPhotos);
      }

      const matchedComments = r ? commentsByRecap.get(r) : undefined;
      if (matchedComments && matchedComments.length > 0) {
        commentsByVisit.set(v.eventUuid, matchedComments);
        for (const c of matchedComments) matchedCommentRefs.add(c);
      }
    }

    const unmatchedComments = comments.filter((c) => !matchedCommentRefs.has(c));

    return {
      checkByVisit,
      photosByVisit,
      commentsByVisit,
      unmatchedComments,
    };
  }, [store?.visits, store?.shelfAudit?.recentChecks, store?.photos, store?.comments]);

  const latestShelfPhotoUrl = useMemo(
    () =>
      store?.shelfAudit?.recentChecks?.find((c) => Boolean(c.photoUrl?.trim()))
        ?.photoUrl ||
      store?.photos?.[0]?.url ||
      null,
    [store?.shelfAudit?.recentChecks, store?.photos],
  );

  const visitClassification = useMemo(
    () =>
      classifyAndFilterStoreVisits(store?.visits ?? [], visitFilter, {
        photos: store?.photos,
        recentShelfChecks: store?.shelfAudit?.recentChecks,
        fieldSignals: store?.fieldSignals,
      }),
    [
      store?.visits,
      visitFilter,
      store?.photos,
      store?.shelfAudit?.recentChecks,
      store?.fieldSignals,
    ],
  );

  const upcomingVisits = useMemo(() => {
    const rows = (store?.visits ?? []).filter((v) => v.status === "upcoming");
    return [...rows].sort((a, b) => (a.date ?? "").localeCompare(b.date ?? ""));
  }, [store?.visits]);

  const [selectedUpcomingEventId, setSelectedUpcomingEventId] = useState<string>("");
  useEffect(() => {
    if (upcomingVisits.length === 0) {
      setSelectedUpcomingEventId("");
      return;
    }
    if (!upcomingVisits.some((v) => v.eventId === selectedUpcomingEventId)) {
      setSelectedUpcomingEventId(upcomingVisits[0].eventId);
    }
  }, [upcomingVisits, selectedUpcomingEventId]);

  const [notesDraft, setNotesDraft] = useState(store?.logisticsNotes ?? "");
  const [savedNotes, setSavedNotes] = useState(store?.logisticsNotes ?? "");
  const [savedAt, setSavedAt] = useState<string | null>(
    store?.logisticsNotesUpdatedAt ?? null,
  );
  useEffect(() => {
    setNotesDraft(store?.logisticsNotes ?? "");
    setSavedNotes(store?.logisticsNotes ?? "");
    setSavedAt(store?.logisticsNotesUpdatedAt ?? null);
  }, [store?.storeKey, store?.logisticsNotes, store?.logisticsNotesUpdatedAt]);

  const [commitRebook, rebooking] =
    useMutation<RebookLastCrewMutationType>(RebookLastCrewMutation);
  const [commitSaveNotes, savingNotes] =
    useMutation<SaveStoreLogisticsNotesMutationType>(SaveStoreLogisticsNotesMutation);

  const drawerHandlersRef = useRef<StoreDrawerOverflowActions | null>(null);

  useEffect(() => {
    if (!store || !onResolvedStoreMeta) return;
    const canRebook = !isClient && upcomingVisits.length > 0 && Boolean(selectedUpcomingEventId);
    const selectedShift = upcomingVisits.find((u) => u.eventId === selectedUpcomingEventId);
    const rebookTooltip =
      upcomingVisits.length === 0
        ? "Schedule an upcoming visit at this store first to rebook the last crew"
        : store.totals.visits <= 0
          ? "Attempt to book prior crew onto the upcoming shift"
          : `Book the prior approved crew onto ${dayLabel(selectedShift?.date) || "the upcoming shift"}`;
    onResolvedStoreMeta({
      shareToken: store.shareToken ?? null,
      address: store.address ?? null,
      state: store.state ?? null,
      topSkus,
      hasStoreData: true,
      isClient,
      canRebookCrew: canRebook,
      rebooking,
      rebookTooltip,
    });
  }, [
    store,
    topSkus,
    isClient,
    upcomingVisits,
    selectedUpcomingEventId,
    rebooking,
    onResolvedStoreMeta,
  ]);

  useEffect(() => {
    if (!onRegisterDrawerActions || !store) return;
    onRegisterDrawerActions({
      copyStoreBrief: async () => {
        await drawerHandlersRef.current?.copyStoreBrief();
      },
      exportCsv: () => {
        drawerHandlersRef.current?.exportCsv();
      },
      rebookLastCrew: () => {
        drawerHandlersRef.current?.rebookLastCrew();
      },
    });
    return () => onRegisterDrawerActions(null);
  }, [onRegisterDrawerActions, store]);

  if (!store) {
    return (
      <Message onNavigateAway={onNavigateAway}>
        This store is not one of this client&apos;s stores.
      </Message>
    );
  }

  const { totals } = store;
  const isStaff = isAdmin && canToggleRole && !isClient && store.staff != null;
  const canEditLogistics = isAdmin && canToggleRole && !isClient;
  const market = [store.city, store.state].filter(Boolean).join(", ");
  const where = store.address || market;
  const scheduleHref = buildStoreScheduleHref({
    name: store.name,
    address: store.address,
    city: store.city,
    state: store.state,
    topSkus,
    bestVisitSummary: bestVisit?.summary ?? null,
    logisticsNotes: savedNotes.trim() || null,
  });
  const mapHref = `/account-map?q=${encodeURIComponent(store.name || store.address || "")}`;
  const notesDirty = notesDraft.trim() !== savedNotes.trim();
  const hasPastVisits = totals.visits > 0;
  const canRebookCrew = !isClient && upcomingVisits.length > 0 && Boolean(selectedUpcomingEventId);
  const contactSheetPhotos = store.photos.slice(0, CONTACT_SHEET_MAX);
  const extraPhotoCount = Math.max(0, store.photos.length - contactSheetPhotos.length);

  const handleScheduleVisit = () => {
    onNavigateAway?.();
    navigate(scheduleHref);
  };

  const handleRebookLastCrew = () => {
    if (!selectedUpcomingEventId || rebooking) return;
    commitRebook({
      variables: { input: { eventId: selectedUpcomingEventId } },
      onCompleted: (res) => {
        const payload = res.rebookLastCrew;
        if (payload?.success) {
          showAlert(payload.message || "Last crew booked onto upcoming shift.", "success");
          setRefreshKey((k) => k + 1);
        } else {
          showAlert(payload?.message || "Could not rebook last crew.", "warning");
        }
      },
      onError: (err) => {
        showAlert(err.message || "Could not rebook last crew.", "error");
      },
    });
  };

  const handleSaveLogistics = () => {
    if (!canEditLogistics || savingNotes) return;
    commitSaveNotes({
      variables: {
        input: {
          tenantId,
          storeKey: store.storeKey,
          notes: notesDraft.trim(),
        },
      },
      onCompleted: (res) => {
        const payload = res.saveStoreLogisticsNotes;
        if (payload?.success) {
          const next = payload.logisticsNotes ?? notesDraft.trim();
          setNotesDraft(next);
          setSavedNotes(next);
          setSavedAt(payload.logisticsNotesUpdatedAt ?? new Date().toISOString());
          showAlert("Store logistics notes saved.", "success");
        } else {
          showAlert(payload?.message || "Could not save logistics notes.", "error");
        }
      },
      onError: (err) => {
        showAlert(err.message || "Could not save logistics notes.", "error");
      },
    });
  };

  const brandName =
    tenantDisplayName(tenantMeta?.requestUrlName, tenantSlug) || "Brand";
  const buyerDeckRetailer =
    store.benchmark?.chainName?.trim() ||
    extractRetailerBannerName(store.name);

  const handleCopyStoreBrief = async () => {
    const brief = formatStoreDossierBrief(brandName, store, where || market);
    try {
      await navigator.clipboard.writeText(brief);
      setBriefCopied(true);
      showAlert("Store proof brief copied to clipboard.", "success");
      window.setTimeout(() => setBriefCopied(false), 2200);
    } catch {
      showAlert("Could not copy store brief.", "warning");
    }
  };

  const handleExportStoreCsv = () => {
    downloadStoreCsv(
      `store-${(store.name || "profile").toLowerCase().replace(/[^a-z0-9]+/g, "-")}.csv`,
      ["Date", "Activation Type", "Status", "Consumers Sampled", "Units Sold", "Conversion %", "Conversion base"],
      store.visits.map((v) => [
        v.date ?? "",
        activationLabel(v.activationType) || "",
        v.status,
        v.consumers,
        v.unitsSold,
        v.conversion,
        v.conversionBase,
      ]),
    );
  };

  drawerHandlersRef.current = {
    copyStoreBrief: handleCopyStoreBrief,
    exportCsv: handleExportStoreCsv,
    rebookLastCrew: handleRebookLastCrew,
  };

  const handleOpenBuyerDeck = () => {
    if (!buyerDeckRetailer) return;
    onNavigateAway?.();
    useBuyerPackStore.getState().openBuyerPack({
      retailer: buyerDeckRetailer,
      market: store.state || undefined,
      tenantId,
      brandName,
      skuFocus: topSkus.length > 0 ? topSkus : undefined,
      autoGenerate: true,
    });
  };

  const triageActionId = storeTriageActionId(store.storeKey || storeKey, store.name);
  const triageEntry = triageState[triageActionId];
  const isTriaged = isActionTriaged(triageState, triageActionId);
  const snoozedUntilLabel =
    triageEntry?.status === "snoozed"
      ? formatSnoozedUntil(triageEntry.snoozedUntilMs)
      : "";

  const handleMarkDone = () => {
    const next = markActionDone(tenantId, triageActionId);
    setTriageState(next);
    notifyStoreTriageUpdated(tenantId);
  };

  const handleSnooze = () => {
    const next = snoozeAction(tenantId, triageActionId, 7);
    setTriageState(next);
    notifyStoreTriageUpdated(tenantId);
  };

  const handleUndoTriage = () => {
    const next = restoreAction(tenantId, triageActionId);
    setTriageState(next);
    notifyStoreTriageUpdated(tenantId);
  };

  const hasOosSignal = Boolean(store.fieldSignals?.stockoutDetail?.trim());
  const hasReorderSignal = Boolean(store.fieldSignals?.reorderDetail?.trim());
  const rmmSummaryLines = [
    where ? `Location: ${where}` : "",
    store.fieldSignals?.stockoutDetail?.trim()
      ? `Stockout signal: ${store.fieldSignals.stockoutDetail.trim()}`
      : "",
    store.fieldSignals?.reorderDetail?.trim()
      ? `Reorder signal: ${store.fieldSignals.reorderDetail.trim()}`
      : "",
    [
      `${count(totals.visits)} ${totals.visits === 1 ? "visit" : "visits"}`,
      `${count(totals.consumers)} sampled`,
      `${count(totals.unitsSold)} sold`,
      totals.conversion != null
        ? [`${totals.conversion}% conversion`, countedForConversion(totals.conversionBase)]
            .filter(Boolean)
            .join(", ")
        : "",
      totals.lastVisit ? `latest ${dayLabel(totals.lastVisit)}` : "",
    ]
      .filter(Boolean)
      .join(" · "),
    bestVisit?.summary ? `Best visit: ${bestVisit.summary}` : "",
  ].filter(Boolean);

  const rmmMailtoHref = buildRmmActionMailto({
    brandName,
    storeLabel: store.name || "Store",
    categoryLabel: hasOosSignal
      ? "Shelf / OOS follow-up"
      : hasReorderSignal
        ? "Reorder follow-up"
        : "Store follow-up",
    summary: rmmSummaryLines.join("\n"),
  });

  const storeTriageBar = (
    <CanEdit>
    <div
      data-testid="store-profile-triage-bar"
      aria-label="Store action and triage controls"
      className="rounded-xl border border-spark-hairline bg-spark-surface px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2"
    >
      <div className="flex flex-wrap items-center gap-1.5">
        {isTriaged && triageEntry ? (
          <>
            <span
              data-testid="store-profile-triage-status"
              className={
                triageEntry.status === "done"
                  ? "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium bg-spark-ok-bg text-spark-ok-ink border border-spark-ok-border"
                  : "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium bg-spark-surface-2 text-spark-secondary border border-spark-border"
              }
            >
              {triageEntry.status === "done" ? (
                <Check size={12} strokeWidth={2} aria-hidden="true" />
              ) : (
                <Clock size={12} strokeWidth={1.85} aria-hidden="true" />
              )}
              <span>
                {triageEntry.status === "done"
                  ? "Done"
                  : snoozedUntilLabel
                    ? `Snoozed until ${snoozedUntilLabel}`
                    : "Snoozed 7d"}
              </span>
            </span>
            <button
              type="button"
              data-testid="store-profile-triage-undo-btn"
              onClick={handleUndoTriage}
              className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium transition hover:bg-spark-surface-2 hover:text-spark-text active:scale-[0.98] cursor-pointer bg-transparent text-spark-secondary border border-spark-hairline"
            >
              <RotateCcw size={12} strokeWidth={1.85} aria-hidden="true" />
              <span>Undo</span>
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              data-testid="store-profile-triage-done-btn"
              onClick={handleMarkDone}
              className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium transition hover:bg-spark-surface-2 hover:text-spark-text active:scale-[0.98] cursor-pointer bg-transparent text-spark-secondary border border-spark-hairline"
            >
              <Check size={12} strokeWidth={1.85} aria-hidden="true" />
              <span>Done</span>
            </button>
            <button
              type="button"
              data-testid="store-profile-triage-snooze-btn"
              onClick={handleSnooze}
              className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium transition hover:bg-spark-surface-2 hover:text-spark-text active:scale-[0.98] cursor-pointer bg-transparent text-spark-secondary border border-spark-hairline"
            >
              <Clock size={12} strokeWidth={1.85} aria-hidden="true" />
              <span>Snooze 7d</span>
            </button>
          </>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <Link
          to={scheduleHref}
          onClick={onNavigateAway}
          data-testid="store-profile-wave-link"
          className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold transition hover:bg-spark-surface-2 active:scale-[0.98] no-underline bg-spark-surface text-spark-text border border-spark-border"
        >
          <CalendarPlus size={12} strokeWidth={1.85} aria-hidden="true" />
          <span>+ Wave</span>
        </Link>
        <a
          href={rmmMailtoHref}
          data-testid="store-profile-rmm-email-link"
          className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium transition hover:bg-spark-surface-2 hover:text-spark-text active:scale-[0.98] no-underline bg-spark-surface text-spark-secondary border border-spark-border"
        >
          <Mail size={12} strokeWidth={1.85} aria-hidden="true" />
          <span>Draft RMM email</span>
        </a>
      </div>
    </div>
    </CanEdit>
  );

  const actionBar = (
    <div className="flex flex-wrap items-center gap-2">
      <CanEdit>
      <button
        type="button"
        data-testid="store-repeat-best-visit-btn"
        onClick={handleScheduleVisit}
        title={
          bestVisit
            ? `Pre-fill a repeat demo with ${bestVisit.summary}${topSkus.length > 0 ? ` · Top SKUs: ${topSkus.slice(0, 3).join(", ")}` : ""}`
            : "Schedule a demo visit at this store"
        }
        className="px-3.5 py-2 rounded-lg text-xs font-semibold transition cursor-pointer bg-spark-lime text-[var(--spark-on-accent)] border-0"
      >
        {bestVisit ? "Repeat best visit" : "Schedule visit"}
      </button>
      </CanEdit>

      <button
        type="button"
        data-testid="store-profile-copy-brief-btn"
        onClick={() => void handleCopyStoreBrief()}
        className="spark-btn-ghost text-xs px-3 py-2 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
        title="Copy a paste-ready text brief with store performance, SKUs, signals, and shopper quotes"
      >
        {briefCopied ? (
          <Check size={13} strokeWidth={2.2} />
        ) : (
          <Copy size={13} strokeWidth={1.85} />
        )}
        <span>{briefCopied ? "Brief copied" : "Copy Store Brief"}</span>
      </button>

      {!inDrawer && buyerDeckRetailer ? (
        <CanEdit>
        <button
          type="button"
          data-testid="store-profile-buyer-deck-btn"
          onClick={handleOpenBuyerDeck}
          className="spark-btn-ghost text-xs px-3 py-2 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
          title={`Build a Buyer Proof Pack scoped to ${buyerDeckRetailer}`}
        >
          <Presentation size={13} strokeWidth={1.85} aria-hidden="true" />
          <span>Build Buyer Deck</span>
        </button>
        </CanEdit>
      ) : null}

      {store.shareToken ? (
        <CanEdit>
        <button
          type="button"
          onClick={async () => {
            const url = storeDossierPublicUrl(store.shareToken ?? "");
            try {
              await navigator.clipboard.writeText(url);
              setDossierCopied(true);
              showAlert("Shareable Store Dossier link copied.", "success");
              window.setTimeout(() => setDossierCopied(false), 2200);
            } catch {
              showAlert("Could not copy Store Dossier link.", "warning");
            }
          }}
          className="spark-btn-ghost text-xs px-3 py-2 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
        >
          {dossierCopied ? <Check size={13} strokeWidth={2.2} /> : <Link2 size={13} strokeWidth={1.85} />}
          <span>{dossierCopied ? "Dossier link copied" : "Share dossier"}</span>
        </button>
        </CanEdit>
      ) : null}

      <div ref={moreActionsRef} className="relative">
        <button
          type="button"
          aria-label="More actions"
          aria-haspopup="menu"
          aria-expanded={moreActionsOpen}
          onClick={() => setMoreActionsOpen((open) => !open)}
          className="spark-btn-ghost text-xs px-3 py-2 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
        >
          <MoreHorizontal size={14} strokeWidth={1.9} aria-hidden="true" />
          <span>More actions</span>
        </button>

        {moreActionsOpen ? (
          <div
            role="menu"
            aria-label="Store actions"
            className="absolute right-0 mt-1.5 w-64 rounded-xl p-1.5 z-30 space-y-1 bg-spark-surface border border-spark-border"
            style={{
              boxShadow: "var(--spark-elev-2, 0 14px 32px rgba(0, 0, 0, 0.24))",
            }}
          >
            {!isClient ? (
              <div className="px-2 py-1.5 space-y-1.5 border-b border-spark-border">
                {upcomingVisits.length > 1 ? (
                  <select
                    value={selectedUpcomingEventId}
                    onChange={(e) => setSelectedUpcomingEventId(e.target.value)}
                    aria-label="Target upcoming shift for rebook"
                    className="w-full text-xs rounded-lg px-2 py-1.5 bg-spark-surface-2 border border-spark-border text-spark-text"
                  >
                    {upcomingVisits.map((u) => (
                      <option key={u.eventId} value={u.eventId}>
                        {dayLabel(u.date) || u.title}
                      </option>
                    ))}
                  </select>
                ) : null}
                <button
                  type="button"
                  role="menuitem"
                  disabled={!canRebookCrew || rebooking}
                  onClick={() => {
                    setMoreActionsOpen(false);
                    handleRebookLastCrew();
                  }}
                  title={
                    upcomingVisits.length === 0
                      ? "Schedule an upcoming visit at this store first to rebook the last crew"
                      : !hasPastVisits
                        ? "Attempt to book prior crew onto the upcoming shift"
                        : `Book the prior approved crew onto ${
                            dayLabel(
                              upcomingVisits.find((u) => u.eventId === selectedUpcomingEventId)?.date,
                            ) || "the upcoming shift"
                          }`
                  }
                  className="w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-xs font-medium text-left text-spark-text transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed hover:bg-[rgba(var(--spark-ink-rgb),0.05)]"
                >
                  <RotateCcw size={13} strokeWidth={1.85} aria-hidden="true" />
                  <span>{rebooking ? "Rebooking…" : "Rebook last crew"}</span>
                </button>
              </div>
            ) : null}

            <Link
              to={mapHref}
              role="menuitem"
              onClick={() => {
                setMoreActionsOpen(false);
                onNavigateAway?.();
              }}
              className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-spark-text no-underline transition hover:bg-[rgba(var(--spark-ink-rgb),0.05)]"
            >
              <MapPin size={13} strokeWidth={1.85} aria-hidden="true" />
              <span>View on map</span>
            </Link>

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMoreActionsOpen(false);
                onNavigateAway?.();
                dispatchOpenAskSpark({
                  question: `Summarize recent conversion, units sold, and shopper feedback at ${store.name || "this store"}.`,
                  tenantId,
                });
              }}
              className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-left text-spark-text transition cursor-pointer hover:bg-[rgba(var(--spark-ink-rgb),0.05)]"
            >
              <MessageSquare size={13} strokeWidth={1.65} aria-hidden="true" />
              <span>Ask Spark</span>
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMoreActionsOpen(false);
                handleExportStoreCsv();
              }}
              className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-left text-spark-text transition cursor-pointer hover:bg-[rgba(var(--spark-ink-rgb),0.05)]"
            >
              <Download size={13} strokeWidth={1.85} aria-hidden="true" />
              <span>Export CSV</span>
            </button>

            <CopyBrandedCardButton
              label="Copy share card"
              className="w-full !justify-start !px-2.5 !py-2 !rounded-lg !font-medium hover:bg-[rgba(var(--spark-ink-rgb),0.05)]"
              style={{
                background: "transparent",
                border: "none",
                color: "var(--spark-text)",
              }}
              card={{
                kind: "store-profile",
                storeName: store.name || "Store",
                location: where || null,
                latestDemo: totals.lastVisit ? dayLabel(totals.lastVisit) : null,
                summary: store.summary ?? null,
                metrics: [
                  {
                    label: "Visits",
                    value: count(totals.visits),
                    note: totals.upcoming ? `${count(totals.upcoming)} upcoming` : null,
                  },
                  {
                    label: "Consumers sampled",
                    value: count(totals.consumers),
                    note:
                      totals.averageConsumers != null
                        ? `${count(totals.averageConsumers)} per recap`
                        : null,
                  },
                  {
                    label: "Units sold",
                    value: count(totals.unitsSold),
                    note:
                      totals.averageUnitsSold != null
                        ? `${count(totals.averageUnitsSold)} per recap`
                        : null,
                  },
                  {
                    label: "Conversion",
                    value: percent(totals.conversion),
                    note: countedForConversion(totals.conversionBase),
                  },
                ],
              }}
            />
          </div>
        ) : null}
      </div>
    </div>
  );

  const totalsKpiBar = (
    <section
      aria-label="Totals"
      className={
        inDrawer
          ? "pt-3 border-t border-spark-hairline space-y-3"
          : "spark-card p-4 sm:p-5 space-y-3"
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-baseline gap-2 flex-wrap">
          <h2 className="text-sm font-semibold m-0 text-spark-text">Totals</h2>
          <span className="text-xs text-spark-meta">
            From approved recaps at this store
          </span>
        </div>
        {store.benchmark &&
        (store.benchmark.brandAvgConversion != null || store.benchmark.chainAvgConversion != null) ? (
          (() => {
            const lowSampleBenchmarks = totals.approvedRecaps < 3;
            const mutedClass =
              "bg-spark-surface-2 text-spark-meta border border-spark-border";
            const okClass =
              "bg-spark-ok-bg text-spark-ok-ink border border-spark-ok-border";
            const neutralClass =
              "bg-spark-surface-2 text-spark-secondary border border-spark-border";
            const chainPositive = (store.benchmark.conversionVsChainPp ?? 0) >= 0;
            const brandPositive = (store.benchmark.conversionVsBrandPp ?? 0) >= 0;
            return (
              <div className="flex flex-wrap items-center gap-1.5 text-xs tab-num">
                {store.benchmark.chainName && store.benchmark.chainAvgConversion != null ? (
                  <span
                    className={`px-2.5 py-0.5 rounded-lg font-medium ${
                      lowSampleBenchmarks
                        ? mutedClass
                        : chainPositive
                          ? okClass
                          : neutralClass
                    }`}
                  >
                    vs {store.benchmark.chainName} avg ({store.benchmark.chainAvgConversion}%):{" "}
                    {store.benchmark.conversionVsChainPp != null
                      ? `${store.benchmark.conversionVsChainPp > 0 ? "+" : ""}${store.benchmark.conversionVsChainPp}pp`
                      : "—"}
                  </span>
                ) : null}
                {store.benchmark.brandAvgConversion != null ? (
                  <span
                    className={`px-2.5 py-0.5 rounded-lg font-medium ${
                      lowSampleBenchmarks
                        ? mutedClass
                        : brandPositive
                          ? okClass
                          : neutralClass
                    }`}
                  >
                    vs Brand avg ({store.benchmark.brandAvgConversion}%):{" "}
                    {store.benchmark.conversionVsBrandPp != null
                      ? `${store.benchmark.conversionVsBrandPp > 0 ? "+" : ""}${store.benchmark.conversionVsBrandPp}pp`
                      : "—"}
                  </span>
                ) : null}
                {lowSampleBenchmarks ? (
                  <span
                    data-testid="store-benchmark-low-sample"
                    className="text-xs px-2 py-0.5 rounded-md bg-spark-surface-2 text-spark-meta border border-spark-border"
                    title="Benchmarks are muted until at least 3 approved recaps exist at this door"
                  >
                    n={totals.approvedRecaps}
                  </span>
                ) : null}
              </div>
            );
          })()
        ) : null}
      </div>
      <dl className="m-0 grid gap-x-6 gap-y-3 grid-cols-2 sm:grid-cols-4">
        <Figure
          label="Visits"
          value={count(totals.visits)}
          note={totals.upcoming ? `${count(totals.upcoming)} upcoming` : undefined}
        />
        <Figure
          label="Sampled"
          value={count(totals.consumers)}
          note={
            totals.averageConsumers != null
              ? `${count(totals.averageConsumers)} per recap`
              : undefined
          }
        />
        <Figure
          label="Sold"
          value={count(totals.unitsSold)}
          note={
            totals.averageUnitsSold != null
              ? `${count(totals.averageUnitsSold)} per recap`
              : undefined
          }
        />
        <Figure
          label="Conversion"
          value={percent(totals.conversion)}
          note={countedForConversion(totals.conversionBase) ?? undefined}
        />
      </dl>
    </section>
  );

  const visitTrendSection =
    visitChartPoints.length > 0 || series.values.length > 0 ? (
      <section
        className={
          inDrawer
            ? "pt-4 border-t border-spark-hairline"
            : "spark-card p-5 sm:p-6"
        }
        aria-label="Performance trend"
      >
        {(() => {
          const pts =
            visitChartPoints.length > 0
              ? visitChartPoints
              : series.labels.map((label, idx) => ({
                  label,
                  sampled: series.values[idx] ?? 0,
                  sold: 0,
                  conversion: 0,
                }));
          const metricMeta =
            visitChartMetric === "sold"
              ? { title: "Units sold per visit", header: "Units sold", isPct: false }
              : visitChartMetric === "conversion"
                ? { title: "Conversion % per visit", header: "Conversion %", isPct: true }
                : { title: "Consumers sampled per visit", header: "Consumers sampled", isPct: false };
          const vals = pts.map((p) => p[visitChartMetric]);
          return (
            <ChartBlock
              title={metricMeta.title}
              height={180}
              categoryHeader="Visit"
              valueHeader={metricMeta.header}
              headerAction={
                <LeafTabs
                  size="sm"
                  ariaLabel="Visit chart metric"
                  value={visitChartMetric}
                  onChange={setVisitChartMetric}
                  options={[
                    { key: "sampled", label: "Sampled" },
                    { key: "sold", label: "Units sold" },
                    { key: "conversion", label: "Conv %" },
                  ]}
                />
              }
              tableRows={pts.map((p) => ({
                label: p.label,
                value: metricMeta.isPct ? `${p.conversion}%` : p[visitChartMetric],
              }))}
            >
              <Suspense fallback={null}>
                <LazyBarCanvas
                  data={{
                    labels: pts.map((p) => p.label),
                    datasets: [barSeries({ label: metricMeta.header, data: vals })],
                  }}
                  options={chartOptions<"bar">({
                    format: metricMeta.isPct ? percentLabel : undefined,
                  })}
                />
              </Suspense>
            </ChartBlock>
          );
        })()}
      </section>
    ) : null;

  const beforeAfterSection =
    store.shelfBeforeAfter?.beforePhotoUrl &&
    store.shelfBeforeAfter?.afterPhotoUrl ? (
      <section
        aria-label="Repeat-visit before and after shelf progression"
        className={
          inDrawer
            ? "pt-4 border-t border-spark-hairline space-y-2.5"
            : "spark-card p-4 sm:p-5 space-y-2.5"
        }
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold text-spark-text">
            Before / After shelf progression
          </span>
          <span className="text-xs tab-num text-spark-meta">
            {store.shelfBeforeAfter.beforeDate} →{" "}
            {store.shelfBeforeAfter.afterDate}
          </span>
        </div>
        <BeforeAfterPhotoSlider
          beforeUrl={store.shelfBeforeAfter.beforePhotoUrl}
          afterUrl={store.shelfBeforeAfter.afterPhotoUrl}
          beforeDate={store.shelfBeforeAfter.beforeDate}
          afterDate={store.shelfBeforeAfter.afterDate}
          storeName={store.name || "Store"}
          firstFacings={store.shelfBeforeAfter.firstFacings}
          latestFacings={store.shelfBeforeAfter.latestFacings}
          facingsDelta={store.shelfBeforeAfter.facingsDelta}
          visitCount={store.shelfBeforeAfter.visitCount}
        />
      </section>
    ) : null;

  const fieldSignalsSection = store.fieldSignals?.hasSignals ? (
    <div
      className={
        inDrawer ? "pt-4 border-t border-spark-hairline" : "spark-card p-4"
      }
    >
      <StoreFieldSignalsStrip
        signals={store.fieldSignals}
        tenantId={tenantId}
        storeKey={store.storeKey}
        storeName={store.name}
        storeAddress={where || market}
        latestShelfPhotoUrl={latestShelfPhotoUrl}
      />
    </div>
  ) : null;

  const contactSheetSection =
    contactSheetPhotos.length > 0 ? (
      <section
        aria-label="Store shelf and table setup contact sheet"
        className={
          inDrawer
            ? "pt-4 border-t border-spark-hairline space-y-2.5"
            : "spark-card p-4 space-y-2.5"
        }
      >
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-spark-text">
            <Camera size={13.5} strokeWidth={1.9} className="text-spark-secondary" />
            Shelf &amp; setup proof
            <span className="font-normal tab-num text-spark-meta">
              · {store.photos.length.toLocaleString("en-US")} approved{" "}
              {store.photos.length === 1 ? "photo" : "photos"}
            </span>
          </span>
          {store.photos.length > 1 ? (
            <button
              type="button"
              onClick={() => setLightboxIndex(0)}
              className="text-xs underline cursor-pointer text-spark-secondary"
            >
              Inspect all ({store.photos.length})
            </button>
          ) : null}
        </div>
        <div
          className={`grid gap-2 ${
            inDrawer ? "grid-cols-2 sm:grid-cols-4" : "grid-cols-2"
          }`}
        >
          {contactSheetPhotos.map((p, idx) => {
            const isLastWithMore =
              idx === contactSheetPhotos.length - 1 && extraPhotoCount > 0;
            const captionText = [p.category, dayLabel(p.eventDate)]
              .filter(Boolean)
              .join(" · ");
            return (
              <button
                key={`${p.url}-${idx}`}
                type="button"
                onClick={() => setLightboxIndex(idx)}
                aria-label={`Inspect store photo: ${captionText || "Field photo"}`}
                className="group relative rounded-xl overflow-hidden text-left cursor-zoom-in block border border-spark-border bg-spark-surface-2"
              >
                <RecapPhotoImg
                  displayUrl={p.url}
                  rawUrl={p.url}
                  width={400}
                  preferDirectThumb
                  eager={idx < 4}
                  alt={captionText || "Store field photo"}
                  className="w-full aspect-[4/3]"
                  imgClassName="transition duration-200 group-hover:scale-[1.03]"
                />
                {isLastWithMore ? (
                  <span
                    className="absolute inset-0 flex items-center justify-center font-semibold text-sm tab-num"
                    style={{
                      background: "rgba(10, 11, 13, 0.64)",
                      color: "#ffffff",
                    }}
                  >
                    +{extraPhotoCount} more
                  </span>
                ) : (
                  <span
                    aria-hidden
                    className="absolute top-1.5 right-1.5 w-6 h-6 rounded-md flex items-center justify-center opacity-0 group-hover:opacity-100 transition"
                    style={{
                      background: "rgba(10, 11, 13, 0.72)",
                      color: "#ffffff",
                    }}
                  >
                    <Maximize2 size={11.5} strokeWidth={2} />
                  </span>
                )}
                {captionText ? (
                  <span className="block px-2 py-1 text-xs truncate text-spark-meta">
                    {captionText}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      </section>
    ) : null;

  const addressCardSection = where ? (
    <section
      className={
        inDrawer
          ? "pt-4 border-t border-spark-hairline space-y-2"
          : "spark-card p-4 space-y-2"
      }
      aria-label="Store address"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-spark-text">
          <MapPin size={13.5} strokeWidth={1.9} className="text-spark-secondary" aria-hidden="true" />
          Location
        </span>
        <Link
          to={mapHref}
          onClick={onNavigateAway}
          className="text-xs underline text-spark-secondary"
        >
          View on map
        </Link>
      </div>
      <p className="text-sm m-0 leading-snug text-spark-text">{where}</p>
      {market && store.address && !store.address.toLowerCase().includes(market.toLowerCase()) ? (
        <p className="text-xs m-0 text-spark-meta">{market}</p>
      ) : null}
      <a
        href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(where)}`}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center gap-1 text-xs underline pt-0.5 text-spark-secondary"
      >
        <span>Open in Google Maps</span>
        <ExternalLink size={11} strokeWidth={1.9} aria-hidden="true" />
      </a>
    </section>
  ) : null;

  const logisticsNotesSection = (
    <>
      {canEditLogistics ? (
        <Section
          flat={inDrawer}
          title="Store logistics notes"
          note="Pinned door instructions (check-in contact, cooler/table spot, parking). Surfaced automatically in shift briefings and confirmation emails."
        >
          <div className="space-y-2.5">
            <textarea
              value={notesDraft}
              onChange={(e) => setNotesDraft(e.target.value)}
              rows={3}
              maxLength={4000}
              placeholder="e.g. Check in with Maria at Customer Service; set 4ft table beside endcap #2; park in lot B."
              aria-label="Store logistics notes"
              className="w-full rounded-xl p-3 text-sm resize-y border border-spark-border text-spark-text bg-[rgba(var(--spark-ink-rgb),0.03)]"
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs text-spark-meta">
                {savedAt
                  ? `Last saved ${formatSavedTimestamp(savedAt)}`
                  : savedNotes
                    ? "Loaded from account list"
                    : "No door notes saved yet."}
              </span>
              <div className="flex items-center gap-2">
                {notesDirty ? (
                  <button
                    type="button"
                    onClick={() => setNotesDraft(savedNotes)}
                    disabled={savingNotes}
                    className="text-xs underline px-2 py-1 text-spark-secondary"
                  >
                    Reset
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={handleSaveLogistics}
                  disabled={savingNotes || !notesDirty}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition disabled:opacity-45 border-0 ${
                    notesDirty
                      ? "bg-spark-lime text-[var(--spark-on-accent)]"
                      : "bg-[rgba(var(--spark-ink-rgb),0.08)] text-spark-secondary"
                  } ${savingNotes || !notesDirty ? "cursor-default" : "cursor-pointer"}`}
                >
                  {savingNotes ? "Saving…" : notesDirty ? "Save notes" : "Saved"}
                </button>
              </div>
            </div>
          </div>
        </Section>
      ) : savedNotes.trim() ? (
        <Section
          flat={inDrawer}
          title="Door & check-in notes"
          note="Pinned store check-in instructions on file."
        >
          <p className="text-sm leading-relaxed whitespace-pre-line m-0 text-spark-text">
            {savedNotes.trim()}
          </p>
        </Section>
      ) : null}
    </>
  );

  const shelfAuditSection =
    store.shelfAudit && store.shelfAudit.auditedVisits > 0 ? (
      <Section
        flat={inDrawer}
        title="Shelf audit & MSRP drift history"
        note={`${store.shelfAudit.auditedVisits} audited shelf visit${store.shelfAudit.auditedVisits === 1 ? "" : "s"} at this door.`}
      >
        <dl className="m-0 grid gap-x-6 gap-y-4 grid-cols-2 lg:grid-cols-4">
          <Figure
            label="On-shelf availability"
            value={store.shelfAudit.osaRatePct != null ? `${store.shelfAudit.osaRatePct}%` : "—"}
            note={store.shelfAudit.oosGapVisits > 0 ? `${store.shelfAudit.oosGapVisits} OOS gap visit(s)` : "No OOS gaps"}
          />
          <Figure
            label="Price tag compliance"
            value={store.shelfAudit.priceTagRatePct != null ? `${store.shelfAudit.priceTagRatePct}%` : "—"}
          />
          <Figure
            label="Avg facings"
            value={store.shelfAudit.avgFacings != null ? String(store.shelfAudit.avgFacings) : "—"}
          />
          <Figure
            label="Latest shelf price"
            value={store.shelfAudit.latestPrice ? `$${store.shelfAudit.latestPrice}` : "—"}
            note={
              store.shelfAudit.priceDriftPct != null
                ? `${store.shelfAudit.priceDriftPct > 0 ? "+" : ""}${store.shelfAudit.priceDriftPct}% vs target${store.shelfAudit.targetMsrp ? ` ($${store.shelfAudit.targetMsrp})` : ""}`
                : undefined
            }
          />
        </dl>
        {store.shelfAudit.recentChecks.length > 0 ? (
          <details className="mt-3">
            <summary className="text-xs font-medium cursor-pointer select-none text-spark-secondary">
              Show raw shelf audit log ({store.shelfAudit.recentChecks.length}) — inline checks appear on each visit below
            </summary>
            <ul className="m-0 mt-2 p-0 list-none text-xs">
              {store.shelfAudit.recentChecks.slice(0, 6).map((chk, idx) => (
                <li
                  key={`${chk.recapUuid || chk.eventDate}-${idx}`}
                  className={`py-2 flex flex-wrap items-center justify-between gap-2 tab-num ${
                    idx > 0 ? "border-t border-spark-border" : ""
                  }`}
                >
                  <span className="font-medium text-spark-text">
                    {dayLabel(chk.eventDate) || chk.eventDate}
                  </span>
                  <span className="text-spark-secondary">
                    {chk.productOnShelf === "yes" ? "On shelf" : chk.productOnShelf === "no" ? "Not found" : chk.productOnShelf}
                    {chk.facings != null ? ` · ${chk.facings} facings` : ""}
                    {chk.price ? ` · $${chk.price}` : ""}
                    {chk.priceTagVisible === "no" ? " · Missing price tag" : ""}
                    {chk.outOfStockGap === "yes" ? " · OOS gap" : ""}
                  </span>
                </li>
              ))}
            </ul>
          </details>
        ) : null}
      </Section>
    ) : null;

  const posHaloSection =
    store.posHalo?.available && store.posHalo.weeks.length > 0 ? (
      <Section
        flat={inDrawer}
        title="Live 2–4 week POS halo"
        note={store.posHalo.note || "Register unit trajectory around demo weeks at this door."}
      >
        <div className="mb-3 flex flex-wrap items-center gap-2 text-xs tab-num">
          {store.posHalo.baselineAvgUnits != null ? (
            <span className="px-2.5 py-1 rounded-lg font-medium bg-spark-surface-2 border border-spark-border text-spark-secondary">
              Pre-demo baseline: {store.posHalo.baselineAvgUnits} u/wk
            </span>
          ) : null}
          {store.posHalo.demoWeekLiftPct != null ? (
            <span className="px-2.5 py-1 rounded-lg font-semibold bg-spark-ok-bg text-spark-ok-ink border border-spark-ok-border">
              Demo week: {store.posHalo.demoWeekLiftPct > 0 ? "+" : ""}{store.posHalo.demoWeekLiftPct}%
            </span>
          ) : null}
          {store.posHalo.postDemoHaloPct != null ? (
            <span className="px-2.5 py-1 rounded-lg font-semibold bg-spark-ok-bg text-spark-ok-ink border border-spark-ok-border">
              Weeks +1–+4 halo: {store.posHalo.postDemoHaloPct > 0 ? "+" : ""}{store.posHalo.postDemoHaloPct}%
            </span>
          ) : null}
        </div>
        <ChartBlock
          title="Avg weekly POS units around demo week"
          height={180}
          categoryHeader="Period"
          valueHeader="Avg units"
          secondaryHeader="Lift %"
          tableRows={store.posHalo.weeks.map((w) => ({
            label: w.label,
            value: w.avgUnits,
            secondary: w.liftPct != null ? `${w.liftPct > 0 ? "+" : ""}${w.liftPct}%` : "—",
          }))}
        >
          <Suspense fallback={null}>
            <LazyBarCanvas
              data={{
                labels: store.posHalo.weeks.map((w) => w.label),
                datasets: [
                  barSeries({
                    label: "Avg POS units",
                    data: store.posHalo.weeks.map((w) => w.avgUnits),
                    emphasis: peakIndex(store.posHalo.weeks.map((w) => w.avgUnits)),
                  }),
                ],
              }}
              options={chartOptions<"bar">()}
              plugins={[haloLabels]}
            />
          </Suspense>
        </ChartBlock>
      </Section>
    ) : null;

  const rebatesSection =
    store.rebates && store.rebates.submitted > 0 ? (
      <Section
        flat={inDrawer}
        title="Consumer rebates"
        note="Shopper receipt redemptions matched to this store."
      >
        <dl className="m-0 grid gap-x-6 gap-y-4 grid-cols-2 lg:grid-cols-4">
          <Figure
            label="Rebate submissions"
            value={count(store.rebates.submitted)}
            note={`${count(store.rebates.validated)} validated · ${count(store.rebates.paid)} paid`}
          />
          <Figure
            label="Rebates paid"
            value={`$${store.rebates.rebatePaid.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
            note={
              store.rebates.rebateCommitted > 0
                ? `$${store.rebates.rebateCommitted.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} awaiting payout`
                : undefined
            }
          />
          <Figure
            label="Verified receipt spend"
            value={`$${store.rebates.receiptPurchaseTotal.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
            note="From validated receipts"
          />
          <Figure
            label="Redemption rate"
            value={
              store.rebates.redemptionRatePct != null
                ? `${store.rebates.redemptionRatePct.toFixed(1)}%`
                : "—"
            }
            note="Validated vs. sampled shoppers"
          />
        </dl>
      </Section>
    ) : null;

  const visitHistorySection = (
    <Section
      flat={inDrawer}
      title="Visits"
      note={
        store.visitTotal > store.visits.length
          ? `The newest ${count(store.visits.length)} of ${count(store.visitTotal)}.`
          : undefined
      }
    >
      {store.visits.length === 0 ? (
        <p className="text-sm text-spark-meta">No visits yet.</p>
      ) : (
        <div className="space-y-3">
          <div
            data-testid="store-visit-filter-pills"
            className="flex flex-wrap items-center gap-1.5"
            role="group"
            aria-label="Filter visits"
          >
            {(
              [
                { key: "all", label: "All", n: visitClassification.counts.all },
                {
                  key: "with_photos",
                  label: "With photos",
                  n: visitClassification.counts.with_photos,
                },
                {
                  key: "shelf_signal",
                  label: "Shelf / OOS signal",
                  n: visitClassification.counts.shelf_signal,
                },
                {
                  key: "upcoming",
                  label: "Upcoming",
                  n: visitClassification.counts.upcoming,
                },
              ] as const
            ).map((pill) => {
              const active = visitFilter === pill.key;
              return (
                <button
                  key={pill.key}
                  type="button"
                  onClick={() => setVisitFilter(pill.key)}
                  aria-pressed={active}
                  className={`px-2.5 py-1 rounded-full text-xs font-medium tab-num transition cursor-pointer ${
                    active
                      ? "bg-spark-text text-spark-surface border border-spark-text"
                      : "bg-transparent text-spark-secondary border border-spark-border"
                  }`}
                >
                  {pill.label} · {pill.n}
                </button>
              );
            })}
          </div>

          {visitClassification.filtered.length === 0 ? (
            <div className="py-5 text-center space-y-2">
              <p className="text-sm m-0 text-spark-meta">
                No visits match this filter.
              </p>
              <button
                type="button"
                className="spark-btn-ghost text-xs px-3 py-1 rounded-lg cursor-pointer"
                onClick={() => setVisitFilter("all")}
              >
                Show all visits
              </button>
            </div>
          ) : (
            <ul
              data-testid="store-unified-timeline"
              className="m-0 p-0 list-none space-y-0"
            >
              {visitClassification.filtered.map((v, i) => {
                const figures = [
                  v.consumers != null ? `${count(v.consumers)} sampled` : "",
                  v.unitsSold != null ? `${count(v.unitsSold)} sold` : "",
                  v.conversion != null
                    ? [`${v.conversion}% conversion`, countedForConversion(v.conversionBase)]
                        .filter(Boolean)
                        .join(", ")
                    : "",
                ].filter(Boolean);
                const shelfCheck = timelineJoin.checkByVisit.get(v.eventUuid);
                const visitPhotos = timelineJoin.photosByVisit.get(v.eventUuid) ?? [];
                const visitComments = timelineJoin.commentsByVisit.get(v.eventUuid) ?? [];
                const photoInfo = visitClassification.photoInfoByVisitUuid.get(
                  v.eventUuid,
                );
                const hasShelfSignal =
                  visitClassification.shelfSignalVisitUuids.has(v.eventUuid);

                const isOosOrMissing =
                  shelfCheck?.outOfStockGap === "yes" ||
                  shelfCheck?.productOnShelf === "no";
                const shelfPillText = shelfCheck
                  ? [
                      shelfCheck.outOfStockGap === "yes"
                        ? "OOS gap"
                        : shelfCheck.productOnShelf === "no"
                          ? "Not found on shelf"
                          : shelfCheck.productOnShelf === "yes"
                            ? "On shelf"
                            : shelfCheck.productOnShelf || "Shelf checked",
                      shelfCheck.facings != null
                        ? `${shelfCheck.facings} ${shelfCheck.facings === 1 ? "facing" : "facings"}`
                        : "",
                      shelfCheck.price ? `$${shelfCheck.price}` : "",
                      shelfCheck.priceTagVisible === "no" ? "Missing price tag" : "",
                    ]
                      .filter(Boolean)
                      .join(" · ")
                  : null;

                const dotColor = isOosOrMissing
                  ? "#d97706"
                  : v.status === "recap_approved"
                    ? "var(--spark-ok-ink)"
                    : "var(--spark-text-meta)";
                const isLast = i === visitClassification.filtered.length - 1;
                const firstQuote = visitComments[0] ?? null;

                return (
                  <li
                    key={v.eventUuid}
                    className="relative pl-5 pb-4 last:pb-0"
                  >
                    {!isLast ? (
                      <span
                        aria-hidden="true"
                        className="absolute left-[5px] top-3 bottom-0 w-px bg-spark-border"
                      />
                    ) : null}
                    <span
                      aria-hidden="true"
                      className="absolute left-0 top-1.5 w-[11px] h-[11px] rounded-full"
                      style={{
                        background: dotColor,
                        boxShadow: "0 0 0 3px var(--spark-surface)",
                      }}
                    />

                    <div
                      className={`space-y-2 pb-3 ${!isLast ? "border-b border-spark-border" : ""}`}
                    >
                      <div className="flex flex-wrap gap-x-4 gap-y-1 items-baseline justify-between">
                        <div className="min-w-0">
                          <p className="text-sm font-semibold m-0 text-spark-text">
                            {dayLabel(v.date) || "No date"}
                            <span className="font-normal text-spark-secondary">
                              {activationLabel(v.activationType)
                                ? ` · ${activationLabel(v.activationType)}`
                                : ""}
                            </span>
                          </p>
                          {figures.length > 0 ? (
                            <p className="text-[13px] tab-num m-0 mt-0.5 text-spark-secondary">
                              {figures.join(" · ")}
                            </p>
                          ) : null}
                        </div>
                        <div className="text-[12.5px] flex flex-wrap items-center gap-2 shrink-0 text-spark-meta">
                          {shelfPillText ? (
                            <span
                              className={`text-xs font-semibold px-2 py-0.5 rounded-full tab-num ${
                                isOosOrMissing
                                  ? ""
                                  : "bg-spark-ok-bg text-spark-ok-ink border border-spark-ok-border"
                              }`}
                              style={
                                isOosOrMissing
                                  ? {
                                      background: "rgba(217, 119, 6, 0.12)",
                                      color: "#d97706",
                                      border: "1px solid rgba(217, 119, 6, 0.28)",
                                    }
                                  : undefined
                              }
                            >
                              {shelfPillText}
                            </span>
                          ) : hasShelfSignal ? (
                            <span className="text-xs font-medium px-2 py-0.5 rounded-full border border-spark-border text-spark-secondary bg-spark-surface-2">
                              Shelf signal
                            </span>
                          ) : null}
                          {photoInfo && visitPhotos.length === 0 ? (
                            <button
                              type="button"
                              onClick={() => setLightboxIndex(photoInfo.firstIndex)}
                              className="inline-flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-full cursor-pointer transition hover:opacity-80 border border-spark-border text-spark-secondary bg-transparent"
                              title="Inspect photos from this visit"
                            >
                              <Camera size={11} aria-hidden="true" />
                              <span className="tab-num">
                                {photoInfo.count}{" "}
                                {photoInfo.count === 1 ? "photo" : "photos"}
                              </span>
                            </button>
                          ) : null}
                          <span>{visitStatusLabel(v.status, isStaff)}</span>
                          {v.recapUuid && (isStaff || v.status === "recap_approved") ? (
                            <Link
                              to={recapHref(v.recapKind, v.recapUuid)}
                              state={recapReturnState}
                              onClick={onNavigateAway}
                              className="underline text-spark-secondary"
                            >
                              Recap
                            </Link>
                          ) : null}
                        </div>
                      </div>

                      {visitPhotos.length > 0 ? (
                        <div className="flex flex-wrap items-center gap-1.5">
                          {visitPhotos.slice(0, 4).map((item) => {
                            const altText =
                              [item.photo.category, dayLabel(item.photo.eventDate)]
                                .filter(Boolean)
                                .join(" · ") || "Visit photo";
                            return (
                              <button
                                key={`${item.photo.url}-${item.index}`}
                                type="button"
                                onClick={() => setLightboxIndex(item.index)}
                                aria-label={`Inspect visit photo: ${altText}`}
                                className="group relative w-14 h-11 rounded-lg overflow-hidden shrink-0 cursor-zoom-in block border border-spark-border bg-spark-surface-2"
                              >
                                <RecapPhotoImg
                                  displayUrl={item.photo.url}
                                  rawUrl={item.photo.url}
                                  width={400}
                                  preferDirectThumb
                                  alt={altText}
                                  className="w-full h-full"
                                  imgClassName="transition duration-150 group-hover:scale-[1.04]"
                                />
                              </button>
                            );
                          })}
                          {visitPhotos.length > 4 ? (
                            <button
                              type="button"
                              onClick={() => setLightboxIndex(visitPhotos[4].index)}
                              className="h-11 px-2.5 rounded-lg text-xs font-semibold tab-num cursor-pointer transition hover:opacity-80 border border-spark-border bg-spark-surface-2 text-spark-secondary"
                            >
                              +{visitPhotos.length - 4} more
                            </button>
                          ) : null}
                        </div>
                      ) : null}

                      {firstQuote ? (
                        <blockquote className="m-0 pl-2.5 py-0.5 text-xs leading-relaxed border-l-2 border-spark-border text-spark-secondary">
                          <span>“{firstQuote.text}”</span>
                          {COMMENT_KIND[firstQuote.kind] ? (
                            <span className="ml-1.5 text-xs text-spark-meta">
                              · {COMMENT_KIND[firstQuote.kind]}
                            </span>
                          ) : null}
                          {visitComments.length > 1 ? (
                            <span className="ml-1.5 text-xs tab-num text-spark-meta">
                              (+{visitComments.length - 1} more)
                            </span>
                          ) : null}
                        </blockquote>
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </Section>
  );

  const productsSection =
    rankedProducts.length > 0 ? (
      <Section
        flat={inDrawer}
        title="Products"
        note="Ranked by units sold (or samples when sales aren't broken down by SKU)."
      >
        {(() => {
          const hasSoldData = rankedProducts.some((p) => (p.sold ?? 0) > 0);
          const maxMagnitude = Math.max(
            0,
            ...rankedProducts.map((p) => (hasSoldData ? (p.sold ?? 0) : p.samples)),
          );
          return (
            <ul className="m-0 p-0 list-none">
              {rankedProducts.map((p, i) => {
                const convPct =
                  p.sold != null && p.samples > 0
                    ? Math.round((p.sold / p.samples) * 1000) / 10
                    : null;
                const barPct = computeMicroBarPct(
                  hasSoldData ? (p.sold ?? 0) : p.samples,
                  maxMagnitude,
                );
                return (
                  <li
                    key={p.label}
                    className={`py-2.5 space-y-1.5 text-sm ${
                      i > 0 ? "border-t border-spark-border" : ""
                    }`}
                  >
                    <div className="flex items-baseline justify-between gap-4">
                      <div className="flex items-baseline gap-2 min-w-0">
                        <span className="text-xs font-semibold mono tab-num shrink-0 text-spark-meta">
                          #{i + 1}
                        </span>
                        <span className="font-medium truncate text-spark-text">
                          {p.label}
                        </span>
                      </div>
                      <span className="tab-num shrink-0 text-xs text-spark-secondary">
                        {count(p.samples)} sampled
                        {p.sold != null ? ` · ${count(p.sold)} sold` : ""}
                        {convPct != null ? ` · ${convPct}% of sampled` : ""}
                      </span>
                    </div>
                    {barPct > 0 ? (
                      <TableHairlineMeter
                        pct={barPct}
                        name={hasSoldData ? "store-sku-sold" : "store-sku-samples"}
                        tone={hasSoldData ? "ok" : "default"}
                        align="left"
                      />
                    ) : null}
                  </li>
                );
              })}
            </ul>
          );
        })()}
      </Section>
    ) : null;

  const commentsSection =
    store.comments.length > 0 ? (
      <Section
        flat={inDrawer}
        title="What people said here"
        note={
          timelineJoin.unmatchedComments.length === 0
            ? "Matched quotes also appear inline on each visit above."
            : "Comments from consumers, as written on approved recaps."
        }
      >
        {timelineJoin.unmatchedComments.length === 0 ? (
          <details>
            <summary className="text-xs font-medium cursor-pointer select-none text-spark-secondary">
              Show all {store.comments.length} shopper{" "}
              {store.comments.length === 1 ? "quote" : "quotes"}
            </summary>
            <ul className="m-0 mt-2 p-0 list-none">
              {store.comments.map((c, i) => (
                <li
                  key={`${c.recapUuid ?? ""}-${i}`}
                  className={`py-2.5 ${i > 0 ? "border-t border-spark-border" : ""}`}
                >
                  <p className="text-sm leading-relaxed max-w-3xl m-0 text-spark-text">
                    {c.text}
                  </p>
                  <p className="text-xs mt-1 mb-0 flex gap-3 text-spark-meta">
                    {COMMENT_KIND[c.kind] ? <span>{COMMENT_KIND[c.kind]}</span> : null}
                    {c.recapUuid ? (
                      <Link
                        to={recapHref(c.recapKind, c.recapUuid)}
                        state={recapReturnState}
                        onClick={onNavigateAway}
                        className="underline text-spark-secondary"
                      >
                        Recap
                      </Link>
                    ) : null}
                  </p>
                </li>
              ))}
            </ul>
          </details>
        ) : (
          <div className="space-y-2.5">
            <ul className="m-0 p-0 list-none">
              {timelineJoin.unmatchedComments.map((c, i) => (
                <li
                  key={`${c.recapUuid ?? ""}-${i}`}
                  className={`py-2.5 ${i > 0 ? "border-t border-spark-border" : ""}`}
                >
                  <p className="text-sm leading-relaxed max-w-3xl m-0 text-spark-text">
                    {c.text}
                  </p>
                  <p className="text-xs mt-1 mb-0 flex gap-3 text-spark-meta">
                    {COMMENT_KIND[c.kind] ? <span>{COMMENT_KIND[c.kind]}</span> : null}
                    {c.recapUuid ? (
                      <Link
                        to={recapHref(c.recapKind, c.recapUuid)}
                        state={recapReturnState}
                        onClick={onNavigateAway}
                        className="underline text-spark-secondary"
                      >
                        Recap
                      </Link>
                    ) : null}
                  </p>
                </li>
              ))}
            </ul>
            {store.comments.length > timelineJoin.unmatchedComments.length ? (
              <details>
                <summary className="text-xs font-medium cursor-pointer select-none text-spark-secondary">
                  Show all {store.comments.length} quotes (including{" "}
                  {store.comments.length - timelineJoin.unmatchedComments.length} shown on timeline)
                </summary>
                <ul className="m-0 mt-2 p-0 list-none">
                  {store.comments.map((c, i) => (
                    <li
                      key={`all-${c.recapUuid ?? ""}-${i}`}
                      className={`py-2 ${i > 0 ? "border-t border-spark-border" : ""}`}
                    >
                      <p className="text-sm leading-relaxed max-w-3xl m-0 text-spark-text">
                        {c.text}
                      </p>
                    </li>
                  ))}
                </ul>
              </details>
            ) : null}
          </div>
        )}
      </Section>
    ) : null;

  const allPhotosSection =
    store.photos.length > CONTACT_SHEET_MAX ? (
      <Section flat={inDrawer} title="All store photos" note="From approved recaps. Receipts are left out.">
        <details>
          <summary className="text-xs font-medium cursor-pointer select-none text-spark-secondary">
            Show full photo gallery ({store.photos.length} photos)
          </summary>
          <ul className="m-0 mt-3 p-0 list-none grid gap-3 grid-cols-2 sm:grid-cols-3 lg:grid-cols-4">
            {store.photos.map((p, idx) => (
              <li key={`${p.url}-${idx}`}>
                <button
                  type="button"
                  onClick={() => setLightboxIndex(idx)}
                  className="block w-full text-left cursor-zoom-in group"
                >
                  <RecapPhotoImg
                    displayUrl={p.url}
                    rawUrl={p.url}
                    width={400}
                    preferDirectThumb
                    alt={
                      [p.category, dayLabel(p.eventDate)].filter(Boolean).join(", ") ||
                      "Recap photo"
                    }
                    className="w-full aspect-square rounded-xl border border-spark-border"
                    imgClassName="transition duration-200 group-hover:scale-[1.02]"
                  />
                </button>
                <p className="text-xs mt-1 flex items-center justify-between gap-2 text-spark-meta">
                  <span className="truncate">
                    {[p.category, dayLabel(p.eventDate)].filter(Boolean).join(" · ")}
                  </span>
                  {p.recapUuid ? (
                    <Link
                      to={recapHref("custom", p.recapUuid)}
                      state={recapReturnState}
                      onClick={onNavigateAway}
                      className="underline shrink-0 text-spark-secondary"
                    >
                      Recap
                    </Link>
                  ) : null}
                </p>
              </li>
            ))}
          </ul>
        </details>
      </Section>
    ) : null;

  const staffOnlySection = (
    <>
      {isStaff && store.staff ? (
        <Section flat={inDrawer} title="Staff only" note="Clients do not see this section.">
          {store.staff.inReview > 0 ? (
            <p className="text-sm mb-3 text-spark-text">
              {count(store.staff.inReview)}{" "}
              {store.staff.inReview === 1 ? "recap is" : "recaps are"} still in review and not
              counted above.
            </p>
          ) : null}
          <h3 className="text-[13px] font-medium mb-1 text-spark-secondary">
            Who worked here
          </h3>
          {store.staff.people.length === 0 ? (
            <p className="text-sm text-spark-meta">
              No check-ins or recaps with a name yet.
            </p>
          ) : (
            <ul className="m-0 p-0 list-none">
              {store.staff.people.map((person, i) => (
                <li
                  key={`${person.name}-${i}`}
                  className={`py-2 flex gap-4 justify-between text-sm ${
                    i > 0 ? "border-t border-spark-border" : ""
                  }`}
                >
                  <span className="text-spark-text">{person.name}</span>
                  <span className="tab-num shrink-0 text-spark-secondary">
                    {count(person.visits)} {person.visits === 1 ? "visit" : "visits"}
                    {person.lastDate ? ` · last ${dayLabel(person.lastDate)}` : ""}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <h3 className="text-[13px] font-medium mt-4 mb-1 text-spark-secondary">
            Review flags on the latest recaps
          </h3>
          {store.staff.flags.length === 0 ? (
            <p className="text-sm text-spark-meta">Nothing flagged.</p>
          ) : (
            <ul className="m-0 p-0 list-none">
              {store.staff.flags.map((flag, i) => (
                <li
                  key={flag.recapUuid}
                  className={`py-2 text-sm ${
                    i > 0 ? "border-t border-spark-border" : ""
                  }`}
                >
                  <Link
                    to={recapHref(flag.recapKind, flag.recapUuid)}
                    state={recapReturnState}
                    onClick={onNavigateAway}
                    className="underline text-spark-text"
                  >
                    {dayLabel(flag.date) || "Recap"}
                  </Link>
                  <span className="text-spark-secondary">: {flag.labels.join(", ")}</span>
                </li>
              ))}
            </ul>
          )}
        </Section>
      ) : null}
    </>
  );

  const hasOverviewBody = Boolean(
    fieldSignalsSection ||
      visitTrendSection ||
      productsSection ||
      posHaloSection ||
      rebatesSection ||
      contactSheetSection,
  );
  const hasShelfNotesContent = Boolean(
    beforeAfterSection ||
      shelfAuditSection ||
      canEditLogistics ||
      savedNotes.trim() ||
      allPhotosSection ||
      (isStaff && store.staff),
  );

  return (
    <div className="space-y-4">
      {inDrawer ? (
        where ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[13px] m-0 inline-flex items-center gap-1.5 text-spark-secondary">
              <MapPin size={13} strokeWidth={1.85} aria-hidden="true" />
              <span>{where}</span>
            </p>
            <a
              href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(where)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-xs underline shrink-0 text-spark-meta"
            >
              <span>Maps</span>
              <ExternalLink size={11} strokeWidth={1.85} aria-hidden="true" />
            </a>
          </div>
        ) : null
      ) : (
        <SparkPageHeader
          eyebrow="Store"
          title={store.name || "Store"}
          support={where || undefined}
          action={actionBar}
        />
      )}

      {store.summary ? (
        <p className="text-sm leading-relaxed max-w-3xl m-0 text-spark-text">
          {store.summary}
        </p>
      ) : null}

      {/* Cross-surface Store Action & Triage Bar synced with Client Home */}
      {storeTriageBar}

      {/* Compact 4-metric Totals KPI bar lifted immediately below the header */}
      {totalsKpiBar}

      {inDrawer ? (
        <div className="space-y-4">
          <div className="pt-3 border-t border-spark-hairline flex items-center justify-between gap-2 flex-wrap">
            <LeafTabs
              ariaLabel="Store profile drawer sections"
              value={drawerTab}
              onChange={setDrawerTab}
              options={[
                { key: "overview", label: "Overview" },
                {
                  key: "visits",
                  label:
                    store.visits.length > 0
                      ? `Visits (${store.visits.length})`
                      : "Visits",
                },
                {
                  key: "shelf",
                  label: "Shelf & Notes",
                },
              ]}
            />
          </div>

          {drawerTab === "overview" ? (
            <div className="space-y-4">
              {fieldSignalsSection}
              {visitTrendSection}
              {productsSection}
              {posHaloSection}
              {rebatesSection}
              {contactSheetSection}
              {!hasOverviewBody ? visitHistorySection : null}
            </div>
          ) : drawerTab === "visits" ? (
            <div className="space-y-4">
              {visitHistorySection}
              {commentsSection}
            </div>
          ) : (
            <div className="space-y-4">
              {beforeAfterSection}
              {shelfAuditSection}
              {logisticsNotesSection}
              {allPhotosSection}
              {staffOnlySection}
              {!hasShelfNotesContent ? (
                <p className="text-sm pt-4 border-t border-spark-hairline m-0 text-spark-meta">
                  No shelf audits or door notes recorded for this store yet.
                </p>
              ) : null}
            </div>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_340px] gap-4 items-start">
          <div className="space-y-4 min-w-0">
            {visitTrendSection}
            {beforeAfterSection}
            {shelfAuditSection}
            {posHaloSection}
            {rebatesSection}
            {visitHistorySection}
            {productsSection}
            {commentsSection}
            {allPhotosSection}
            {staffOnlySection}
          </div>
          <aside className="space-y-4 min-w-0 lg:sticky lg:top-4" aria-label="Store details and notes">
            {contactSheetSection}
            {addressCardSection}
            {fieldSignalsSection}
            {logisticsNotesSection}
          </aside>
        </div>
      )}

      {lightboxIndex !== null && store.photos[lightboxIndex] ? (
        <Suspense fallback={null}>
          <PhotoLightbox
            photos={store.photos.map((p) => ({
              url: p.url,
              thumb: directThumbUrl(p.url, 400),
              name: store.name || undefined,
              caption:
                [p.category, dayLabel(p.eventDate)].filter(Boolean).join(" · ") ||
                undefined,
            }))}
            index={lightboxIndex}
            onClose={() => setLightboxIndex(null)}
            onStep={(next) => setLightboxIndex(next)}
            loop
            headerAction={
              store.photos[lightboxIndex].recapUuid ? (
                <Link
                  to={recapHref("custom", store.photos[lightboxIndex].recapUuid)}
                  state={recapReturnState}
                  onClick={() => {
                    setLightboxIndex(null);
                    onNavigateAway?.();
                  }}
                  className="px-3 py-1.5 rounded-lg text-xs font-semibold no-underline"
                  style={{
                    background: "rgba(10, 13, 9, 0.72)",
                    color: "#f2f3ee",
                    border: "1px solid rgba(255, 255, 255, 0.34)",
                  }}
                >
                  Open recap ↗
                </Link>
              ) : null
            }
          />
        </Suspense>
      ) : null}
    </div>
  );
};

/**
 * One store of the current client: shelf & setup visual contact sheet,
 * persistent door logistics notes, totals, visit history, and consumer comments.
 */
export default function SparkStoreProfile() {
  const { storeKey = "" } = useParams<{ storeKey: string }>();
  const { tenantId } = useAuthStore();
  const tenant = tenantId ? String(tenantId) : "";
  return (
    <Layout>
      <div className="spark-page spark-fade-in spark-scale max-w-6xl">
        {!tenant ? (
          <Message>Choose a client to see its stores.</Message>
        ) : !isStoreKey(storeKey) ? (
          <Message>That link is not a store page.</Message>
        ) : (
          <ErrorBoundary
            key={`${tenant}|${storeKey}`}
            fallback={<Message>This store page could not load. Try again in a moment.</Message>}
          >
            <Suspense fallback={<StoreProfileSkeleton />}>
              <StoreProfileContent tenantId={tenant} storeKey={storeKey} />
            </Suspense>
          </ErrorBoundary>
        )}
      </div>
    </Layout>
  );
}
