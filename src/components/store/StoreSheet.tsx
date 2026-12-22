import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router";
import { useLazyLoadQuery } from "react-relay/hooks";
import {
  ArrowUpRight,
  CalendarPlus,
  Check,
  Clock,
  Copy,
  Download,
  Link2,
  Mail,
  MapPin,
  MessageSquare,
  MoreHorizontal,
  Presentation,
  RotateCcw,
} from "lucide-react";
import ErrorBoundary from "@/components/ErrorBoundary";
import SparkSheet from "@/shared/SparkSheet";
import { LAYER_PRIORITY, useDismissableLayer } from "@/hooks/useEscapeClose";
import useSparkRole from "@/hooks/useSparkRole";
import { dispatchOpenAskSpark } from "@/lib/askSparkEvent";
import { useAuthStore } from "@/store/authStore";
import { useAlertStore } from "@/store/alertStore";
import { useStoreSheetStore, type StoreSheetTarget } from "@/store/storeSheetStore";
import {
  extractRetailerBannerName,
  useBuyerPackStore,
} from "@/store/buyerPackStore";
import { ResolveStoreKeyQuery } from "@/api/queries/ResolveStoreKeyQuery";
import type { ResolveStoreKeyQuery as ResolveStoreKeyQueryType } from "@api/queries/__generated__/ResolveStoreKeyQuery.graphql";
import { StoreProfileQuery } from "@/api/queries/StoreProfileQuery";
import type { StoreProfileQuery as StoreProfileQueryType } from "@api/queries/__generated__/StoreProfileQuery.graphql";
import {
  StoreProfileContent,
  type ResolvedStoreMeta,
  type StoreDrawerOverflowActions,
} from "@/components/pages/store/SparkStoreProfile";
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
import { buildStoreScheduleHref, isStoreKey, storeHref } from "@/lib/storeProfile";
import { buildRepeatDemoHref } from "@/recap/repeatDemoUrl";
import { storeDossierPublicUrl } from "@/utils/publicHosts";
import { rememberWorkspaceJumpRecent } from "@/layout/jumpRecents";
import { tenantDisplayName } from "@/utils/tenantDisplayName";
import { CanEdit } from "@/shared/ViewOnly";

const StoreProfileSkeleton: React.FC = () => (
  <div
    className="space-y-4 py-2"
    role="status"
    aria-busy="true"
    aria-label="Loading store profile"
  >
    <div className="space-y-2">
      <div className="skeleton-block rounded-md" style={{ height: 12, width: 112 }} />
      <div className="skeleton-block rounded-lg" style={{ height: 26, width: "62%" }} />
      <div className="skeleton-block rounded-md" style={{ height: 14, width: "44%" }} />
    </div>
    <div className="grid grid-cols-3 gap-2.5">
      {[0, 1, 2].map((i) => (
        <div key={i} className="spark-card p-3.5 space-y-2">
          <div className="skeleton-block rounded" style={{ height: 11, width: "60%" }} />
          <div className="skeleton-block rounded" style={{ height: 22, width: "45%" }} />
        </div>
      ))}
    </div>
    <div className="grid grid-cols-2 gap-2.5">
      {[0, 1, 2, 3].map((i) => (
        <div
          key={i}
          className="skeleton-block aspect-[4/3] rounded-xl"
        />
      ))}
    </div>
    <div className="spark-card p-4 space-y-2.5">
      <div className="skeleton-block rounded" style={{ height: 14, width: 140 }} />
      <div className="skeleton-block rounded" style={{ height: 64, width: "100%" }} />
    </div>
  </div>
);

const FirstTimeDoorCard: React.FC<{
  target: StoreSheetTarget;
  storeKey?: string | null;
  storeName?: string | null;
  address?: string | null;
  city?: string | null;
  state?: string | null;
  tenantId?: string;
  brandName?: string | null;
  onClose: () => void;
}> = ({
  target,
  storeKey,
  storeName,
  address,
  city,
  state,
  tenantId,
  brandName,
  onClose,
}) => {
  const navigate = useNavigate();
  const effectiveTenant = (tenantId ?? "").trim();
  const [triageState, setTriageState] = useState<ActionTriageMap>(() =>
    effectiveTenant ? readActionTriageState(effectiveTenant) : {},
  );

  useEffect(() => {
    setTriageState(effectiveTenant ? readActionTriageState(effectiveTenant) : {});
    if (typeof window === "undefined" || !effectiveTenant) return;
    const expectedKey = actionTriageStorageKey(effectiveTenant);
    const onStorage = (ev: StorageEvent) => {
      if (ev.key === null || ev.key === expectedKey) {
        setTriageState(readActionTriageState(effectiveTenant));
      }
    };
    const onCustomSync = (ev: Event) => {
      const detail = (ev as CustomEvent<{ tenantId?: string }>).detail;
      if (!detail?.tenantId || detail.tenantId === effectiveTenant) {
        setTriageState(readActionTriageState(effectiveTenant));
      }
    };
    window.addEventListener("storage", onStorage);
    window.addEventListener(STORE_TRIAGE_SYNC_EVENT, onCustomSync);
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener(STORE_TRIAGE_SYNC_EVENT, onCustomSync);
    };
  }, [effectiveTenant]);

  const name = (
    storeName ||
    target.storeName ||
    target.fallbackTitle ||
    "Store"
  ).trim();
  const cleanAddress = (address ?? target.address ?? "").trim();
  const territory = [city, state ?? target.state]
    .map((v) => (v ?? "").trim())
    .filter(Boolean)
    .join(", ");
  const banner = extractRetailerBannerName(name);
  const scheduleHref = buildStoreScheduleHref({
    name,
    address: cleanAddress || null,
    city: city || null,
    state: state ?? target.state ?? null,
  });
  const waveHref =
    buildRepeatDemoHref({
      isAuthenticated: true,
      storeName: name,
      address: cleanAddress || null,
      state: state ?? target.state ?? null,
      sourceLabel: "store profile drawer",
    }) ?? scheduleHref;
  const mapHref = `/account-map?q=${encodeURIComponent(name)}`;

  const triageActionId = storeTriageActionId(storeKey ?? target.storeKey, name);
  const triageEntry = triageState[triageActionId];
  const isTriaged = isActionTriaged(triageState, triageActionId);
  const snoozedUntilLabel =
    triageEntry?.status === "snoozed" &&
    triageEntry.snoozedUntilMs &&
    Number.isFinite(triageEntry.snoozedUntilMs)
      ? new Date(triageEntry.snoozedUntilMs).toLocaleDateString("en-US", {
          month: "short",
          day: "numeric",
        })
      : "";

  const locationSummary = [
    cleanAddress,
    territory && !cleanAddress.includes(territory) ? territory : "",
  ]
    .filter(Boolean)
    .join(" · ");

  const rmmMailtoHref = buildRmmActionMailto({
    brandName,
    storeLabel: name,
    categoryLabel: "First-time door follow-up",
    summary: [
      locationSummary ? `Location: ${locationSummary}` : "",
      banner ? `Banner: ${banner}` : "",
      "First-time door with 0 historical recaps — ready to align on initial sampling wave or shelf placement.",
    ]
      .filter(Boolean)
      .join("\n"),
  });

  const handleMarkDone = () => {
    if (!effectiveTenant) return;
    setTriageState(markActionDone(effectiveTenant, triageActionId));
    notifyStoreTriageUpdated(effectiveTenant);
  };

  const handleSnooze = () => {
    if (!effectiveTenant) return;
    setTriageState(snoozeAction(effectiveTenant, triageActionId, 7));
    notifyStoreTriageUpdated(effectiveTenant);
  };

  const handleUndo = () => {
    if (!effectiveTenant) return;
    setTriageState(restoreAction(effectiveTenant, triageActionId));
    notifyStoreTriageUpdated(effectiveTenant);
  };

  return (
    <div
      className="space-y-4 py-1"
      data-testid="store-sheet-first-time-door"
    >
      <CanEdit>
      <div
        data-testid="store-sheet-triage-bar"
        aria-label="Store action and triage controls"
        className="rounded-xl border border-spark-hairline bg-spark-surface px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2"
      >
        <div className="flex flex-wrap items-center gap-1.5">
          {isTriaged && triageEntry ? (
            <>
              <span
                data-testid="store-sheet-triage-status"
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
                data-testid="store-sheet-triage-undo-btn"
                onClick={handleUndo}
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
                data-testid="store-sheet-triage-done-btn"
                onClick={handleMarkDone}
                disabled={!effectiveTenant}
                className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium transition hover:bg-spark-surface-2 hover:text-spark-text active:scale-[0.98] cursor-pointer disabled:opacity-45 bg-transparent text-spark-secondary border border-spark-hairline"
              >
                <Check size={12} strokeWidth={1.85} aria-hidden="true" />
                <span>Done</span>
              </button>
              <button
                type="button"
                data-testid="store-sheet-triage-snooze-btn"
                onClick={handleSnooze}
                disabled={!effectiveTenant}
                className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium transition hover:bg-spark-surface-2 hover:text-spark-text active:scale-[0.98] cursor-pointer disabled:opacity-45 bg-transparent text-spark-secondary border border-spark-hairline"
              >
                <Clock size={12} strokeWidth={1.85} aria-hidden="true" />
                <span>Snooze 7d</span>
              </button>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <Link
            to={waveHref}
            onClick={onClose}
            data-testid="store-sheet-wave-link"
            className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold transition hover:bg-spark-surface-2 active:scale-[0.98] no-underline bg-spark-surface text-spark-text border border-spark-border"
          >
            <CalendarPlus size={12} strokeWidth={1.85} aria-hidden="true" />
            <span>+ Wave</span>
          </Link>
          <a
            href={rmmMailtoHref}
            data-testid="store-sheet-rmm-email-link"
            className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium transition hover:bg-spark-surface-2 hover:text-spark-text active:scale-[0.98] no-underline bg-spark-surface text-spark-secondary border border-spark-border"
          >
            <Mail size={12} strokeWidth={1.85} aria-hidden="true" />
            <span>Draft RMM email</span>
          </a>
        </div>
      </div>
      </CanEdit>

      <div className="spark-card p-5 space-y-4">
        <div className="space-y-2">
          <span
            className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold"
            style={{
              background: "var(--spark-surface-2, rgba(var(--spark-ink-rgb),0.06))",
              border: "1px solid var(--spark-border)",
              color: "var(--spark-text-secondary)",
            }}
          >
            First-time door · No historical recaps yet
          </span>
          <h3
            className="display text-lg font-semibold m-0"
            style={{ color: "var(--spark-text)", letterSpacing: "-0.015em" }}
          >
            {name}
          </h3>
          {cleanAddress || territory ? (
            <p
              className="flex items-start gap-1.5 text-sm m-0"
              style={{ color: "var(--spark-text-secondary)" }}
            >
              <MapPin
                size={15}
                strokeWidth={1.85}
                className="shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <span>
                {[cleanAddress, territory && !cleanAddress.includes(territory) ? territory : ""]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            </p>
          ) : null}
        </div>

        <dl
          className="grid grid-cols-3 gap-2.5 pt-3 border-t m-0"
          style={{ borderColor: "var(--spark-hairline, var(--spark-border))" }}
        >
          <div className="min-w-0">
            <dt className="text-xs" style={{ color: "var(--spark-text-meta)" }}>
              Territory
            </dt>
            <dd
              className="m-0 mt-0.5 text-sm font-semibold truncate"
              style={{ color: "var(--spark-text)" }}
            >
              {territory || "Unassigned"}
            </dd>
          </div>
          <div className="min-w-0">
            <dt className="text-xs" style={{ color: "var(--spark-text-meta)" }}>
              Banner
            </dt>
            <dd
              className="m-0 mt-0.5 text-sm font-semibold truncate"
              style={{ color: "var(--spark-text)" }}
            >
              {banner || "Independent"}
            </dd>
          </div>
          <div className="min-w-0">
            <dt className="text-xs" style={{ color: "var(--spark-text-meta)" }}>
              Past recaps
            </dt>
            <dd
              className="m-0 mt-0.5 text-sm font-semibold tab-num"
              style={{ color: "var(--spark-text)" }}
            >
              0
            </dd>
          </div>
        </dl>

        <p className="text-sm m-0 leading-relaxed" style={{ color: "var(--spark-text-meta)" }}>
          Performance metrics, SKU velocity, shelf audit readings, and proof photos will
          populate here automatically once the first activation recap is approved.
        </p>

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <CanEdit>
          <button
            type="button"
            onClick={() => {
              onClose();
              navigate(scheduleHref);
            }}
            className="px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer"
            style={{
              background: "var(--spark-lime)",
              color: "var(--spark-on-accent)",
              border: "none",
            }}
          >
            Schedule visit
          </button>
          </CanEdit>
          <Link
            to={mapHref}
            onClick={onClose}
            className="spark-btn-ghost text-xs px-3 py-2 rounded-lg no-underline"
          >
            View on Account Map
          </Link>
          {banner && effectiveTenant ? (
            <CanEdit>
            <button
              type="button"
              data-testid="first-time-door-buyer-pack-btn"
              onClick={() => {
                onClose();
                useBuyerPackStore.getState().openBuyerPack({
                  retailer: banner,
                  market: (state ?? target.state ?? "").trim(),
                  tenantId: effectiveTenant,
                  brandName: brandName ?? undefined,
                  autoGenerate: true,
                });
              }}
              className="spark-btn-ghost text-xs px-3 py-2 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
              title={`Build Buyer Proof Pack for ${banner}`}
            >
              <Presentation size={13} strokeWidth={1.85} aria-hidden="true" />
              <span>Build banner Buyer Pack</span>
            </button>
            </CanEdit>
          ) : null}
          <button
            type="button"
            onClick={() => {
              onClose();
              dispatchOpenAskSpark({
                question: `Summarize nearby territory performance and recommended SKUs for a first demo at ${name}.`,
                tenantId,
              });
            }}
            className="spark-btn-ghost text-xs px-3 py-2 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
          >
            Ask Spark
          </button>
        </div>
      </div>
    </div>
  );
};

const StoreProfileDrawerContent: React.FC<{
  tenantId: string;
  brandName?: string;
  storeKey: string;
  target: StoreSheetTarget;
  onClose: () => void;
  onResolvedTitle: (title: string) => void;
  onResolvedStoreMeta: (meta: ResolvedStoreMeta) => void;
  onRegisterDrawerActions: (actions: StoreDrawerOverflowActions | null) => void;
}> = ({
  tenantId,
  brandName,
  storeKey,
  target,
  onClose,
  onResolvedTitle,
  onResolvedStoreMeta,
  onRegisterDrawerActions,
}) => {
  const { isClient } = useSparkRole();
  const data = useLazyLoadQuery<StoreProfileQueryType>(
    StoreProfileQuery,
    { tenantId, storeKey, isClient },
    { fetchPolicy: "store-or-network" },
  );
  const store = data.storeProfile;
  const isEmptyDoor =
    !store ||
    (store.totals.visits === 0 &&
      store.totals.approvedRecaps === 0 &&
      store.visits.length === 0 &&
      store.photos.length === 0);

  useEffect(() => {
    if (!isEmptyDoor || !store) return;
    onRegisterDrawerActions(null);
    if (store.name) onResolvedTitle(store.name);
    const topSkus = [...(store.products ?? [])]
      .sort((a, b) => (b.sold ?? 0) - (a.sold ?? 0))
      .map((p) => p.label.trim())
      .filter(Boolean)
      .slice(0, 5);
    onResolvedStoreMeta({
      shareToken: store.shareToken ?? null,
      address: store.address ?? null,
      state: store.state ?? null,
      topSkus,
      hasStoreData: false,
      isClient,
    });
  }, [isEmptyDoor, store, isClient, onResolvedTitle, onResolvedStoreMeta, onRegisterDrawerActions]);

  if (isEmptyDoor) {
    return (
      <FirstTimeDoorCard
        target={target}
        storeKey={storeKey}
        storeName={store?.name}
        address={store?.address}
        city={store?.city}
        state={store?.state}
        tenantId={tenantId}
        brandName={brandName}
        onClose={onClose}
      />
    );
  }

  return (
    <StoreProfileContent
      tenantId={tenantId}
      storeKey={storeKey}
      inDrawer
      onNavigateAway={onClose}
      onResolvedTitle={onResolvedTitle}
      onResolvedStoreMeta={onResolvedStoreMeta}
      onRegisterDrawerActions={onRegisterDrawerActions}
    />
  );
};

const LookupStoreKeyLoader: React.FC<{
  tenantId: string;
  brandName?: string;
  target: StoreSheetTarget;
  onClose: () => void;
  onResolvedStoreKey: (key: string | null) => void;
  onResolvedTitle: (title: string) => void;
  onResolvedStoreMeta: (meta: ResolvedStoreMeta) => void;
  onRegisterDrawerActions: (actions: StoreDrawerOverflowActions | null) => void;
}> = ({
  tenantId,
  brandName,
  target,
  onClose,
  onResolvedStoreKey,
  onResolvedTitle,
  onResolvedStoreMeta,
  onRegisterDrawerActions,
}) => {
  const data = useLazyLoadQuery<ResolveStoreKeyQueryType>(
    ResolveStoreKeyQuery,
    {
      tenantId,
      storeKey: null,
      requestId: target.requestId ?? null,
      recapId: target.recapId ?? null,
      storeName: target.storeName ?? null,
      address: target.address ?? null,
    },
    { fetchPolicy: "store-or-network" },
  );

  const resolvedKey = isStoreKey(data.resolveStoreKey) ? data.resolveStoreKey : null;

  useEffect(() => {
    onResolvedStoreKey(resolvedKey);
  }, [resolvedKey, onResolvedStoreKey]);

  if (!resolvedKey) {
    return (
      <FirstTimeDoorCard
        target={target}
        tenantId={tenantId}
        brandName={brandName}
        onClose={onClose}
      />
    );
  }

  return (
    <StoreProfileDrawerContent
      tenantId={tenantId}
      brandName={brandName}
      storeKey={resolvedKey}
      target={target}
      onClose={onClose}
      onResolvedTitle={onResolvedTitle}
      onResolvedStoreMeta={onResolvedStoreMeta}
      onRegisterDrawerActions={onRegisterDrawerActions}
    />
  );
};

const ResolvedStoreLoader: React.FC<{
  tenantId: string;
  brandName?: string;
  target: StoreSheetTarget;
  onClose: () => void;
  onResolvedStoreKey: (key: string | null) => void;
  onResolvedTitle: (title: string) => void;
  onResolvedStoreMeta: (meta: ResolvedStoreMeta) => void;
  onRegisterDrawerActions: (actions: StoreDrawerOverflowActions | null) => void;
}> = ({
  tenantId,
  brandName,
  target,
  onClose,
  onResolvedStoreKey,
  onResolvedTitle,
  onResolvedStoreMeta,
  onRegisterDrawerActions,
}) => {
  const directKey = isStoreKey(target.storeKey) ? target.storeKey.trim() : null;

  useEffect(() => {
    if (directKey) onResolvedStoreKey(directKey);
  }, [directKey, onResolvedStoreKey]);

  if (directKey) {
    return (
      <StoreProfileDrawerContent
        tenantId={tenantId}
        brandName={brandName}
        storeKey={directKey}
        target={target}
        onClose={onClose}
        onResolvedTitle={onResolvedTitle}
        onResolvedStoreMeta={onResolvedStoreMeta}
        onRegisterDrawerActions={onRegisterDrawerActions}
      />
    );
  }

  return (
    <LookupStoreKeyLoader
      tenantId={tenantId}
      brandName={brandName}
      target={target}
      onClose={onClose}
      onResolvedStoreKey={onResolvedStoreKey}
      onResolvedTitle={onResolvedTitle}
      onResolvedStoreMeta={onResolvedStoreMeta}
      onRegisterDrawerActions={onRegisterDrawerActions}
    />
  );
};

/**
 * Universal slide-over Store Profile drawer (`SparkSheet` right-side sheet).
 * Opens over MasterTracker, SparkRecapsList, SparkApprovals, SparkInsights,
 * and Account Map without losing scroll position or active filters.
 */
export const StoreSheet: React.FC = () => {
  const navigate = useNavigate();
  const { tenantId, tenantMeta, tenantSlug } = useAuthStore();
  const brandName =
    tenantDisplayName(tenantMeta?.requestUrlName, tenantSlug) || undefined;
  const showAlert = useAlertStore((s) => s.showAlert);
  const target = useStoreSheetStore((s) => s.target);
  const closeStoreSheet = useStoreSheetStore((s) => s.closeStoreSheet);

  const [resolvedKey, setResolvedKey] = useState<string | null>(null);
  const [resolvedTitle, setResolvedTitle] = useState<string>("");
  const [resolvedMeta, setResolvedMeta] = useState<ResolvedStoreMeta | null>(null);
  const [dossierCopied, setDossierCopied] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const drawerActionsRef = useRef<StoreDrawerOverflowActions | null>(null);
  const registerDrawerActions = useCallback(
    (actions: StoreDrawerOverflowActions | null) => {
      drawerActionsRef.current = actions;
    },
    [],
  );

  useDismissableLayer(menuOpen, () => setMenuOpen(false), menuRef, {
    priority: LAYER_PRIORITY.MENU,
  });

  // Close drawer if the active tenant switches while open.
  const [openedTenantId, setOpenedTenantId] = useState<string | null>(null);
  useEffect(() => {
    setMenuOpen(false);
    drawerActionsRef.current = null;
    if (!target) {
      setResolvedKey(null);
      setResolvedTitle("");
      setResolvedMeta(null);
      setDossierCopied(false);
      setOpenedTenantId(tenantId ? String(tenantId) : null);
      return;
    }
    const current = tenantId ? String(tenantId) : null;
    if (openedTenantId && current && openedTenantId !== current) {
      closeStoreSheet();
      return;
    }
    setOpenedTenantId(current);
    setResolvedKey(isStoreKey(target.storeKey) ? target.storeKey.trim() : null);
    setResolvedTitle("");
    setResolvedMeta(null);
    setDossierCopied(false);
  }, [target, tenantId, openedTenantId, closeStoreSheet]);

  const open = Boolean(target);
  const tenant = tenantId ? String(tenantId) : "";
  const fullPageHref = storeHref(resolvedKey ?? target?.storeKey ?? null);
  const displayTitle =
    resolvedTitle || target?.fallbackTitle || target?.storeName || "Store profile";
  const chainBanner = tenant ? extractRetailerBannerName(displayTitle) : "";
  const mapHref = `/account-map?q=${encodeURIComponent(
    displayTitle !== "Store profile"
      ? displayTitle
      : target?.storeName || target?.address || "",
  )}`;
  const repeatDemoHref = tenant
    ? buildRepeatDemoHref({
        isAuthenticated: true,
        storeName: displayTitle !== "Store profile" ? displayTitle : target?.storeName,
        address: resolvedMeta?.address ?? target?.address ?? null,
        state: resolvedMeta?.state ?? target?.state ?? null,
        skuNames: resolvedMeta?.topSkus ?? [],
        sourceLabel: "store profile drawer",
      })
    : null;

  const handleCopyDossier = async () => {
    const shareToken = resolvedMeta?.shareToken?.trim();
    if (!shareToken) return;
    const url = storeDossierPublicUrl(shareToken);
    try {
      await navigator.clipboard.writeText(url);
      setDossierCopied(true);
      showAlert("Shareable Store Dossier link copied.", "success");
      window.setTimeout(() => setDossierCopied(false), 2200);
    } catch {
      showAlert("Could not copy Store Dossier link.", "warning");
    }
  };

  useEffect(() => {
    const key = resolvedKey ?? target?.storeKey ?? null;
    if (!open || !tenant || !key || !fullPageHref) return;
    if (!displayTitle || displayTitle === "Store profile") return;
    rememberWorkspaceJumpRecent(tenant, {
      id: `store-${key}`,
      label: displayTitle,
      hint: ["Store", target?.state, target?.address].filter(Boolean).join(" · ") || "Store profile",
      to: fullPageHref,
    });
  }, [open, tenant, resolvedKey, target?.storeKey, target?.state, target?.address, fullPageHref, displayTitle]);

  const targetIdentity = target
    ? [
        tenant,
        target.storeKey ?? "",
        target.requestId ?? "",
        target.recapId ?? "",
        target.storeName ?? "",
        target.address ?? "",
      ].join("|")
    : "closed";

  const hasFooterActions = Boolean(
    target && (repeatDemoHref || resolvedMeta?.shareToken || fullPageHref),
  );

  const stickyFooter = hasFooterActions ? (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="flex flex-wrap items-center gap-2">
        {repeatDemoHref ? (
          <CanEdit>
          <button
            type="button"
            data-testid="store-sheet-book-repeat-btn"
            onClick={() => {
              closeStoreSheet();
              navigate(repeatDemoHref);
            }}
            className="spark-btn-primary !py-2 !px-3.5 !text-xs whitespace-nowrap"
            title="Open pre-filled request form for a repeat demo at this door"
          >
            <CalendarPlus size={13} strokeWidth={1.9} aria-hidden="true" />
            <span>Book Repeat Demo</span>
          </button>
          </CanEdit>
        ) : null}
        {resolvedMeta?.shareToken ? (
          <CanEdit>
          <button
            type="button"
            data-testid="store-sheet-copy-dossier-btn"
            onClick={() => void handleCopyDossier()}
            className="spark-btn-ghost !py-2 !px-3 !text-xs whitespace-nowrap"
            title="Copy shareable buyer Store Dossier link"
          >
            {dossierCopied ? (
              <Check size={13} strokeWidth={2.1} aria-hidden="true" />
            ) : (
              <Link2 size={13} strokeWidth={1.85} aria-hidden="true" />
            )}
            <span>{dossierCopied ? "Copied" : "Copy Dossier"}</span>
          </button>
          </CanEdit>
        ) : null}
      </div>
      {fullPageHref ? (
        <Link
          to={fullPageHref}
          onClick={closeStoreSheet}
          className="spark-btn-ghost !py-2 !px-3 !text-xs no-underline whitespace-nowrap ml-auto inline-flex items-center gap-1"
        >
          <span>Open full page</span>
          <ArrowUpRight size={13} strokeWidth={1.9} aria-hidden="true" />
        </Link>
      ) : null}
    </div>
  ) : undefined;

  return (
    <SparkSheet
      open={open}
      onOpenChange={(next) => {
        if (!next) closeStoreSheet();
      }}
      side="right"
      eyebrow="Store profile"
      title={displayTitle}
      headerActions={
        tenant ? (
          <div ref={menuRef} className="relative">
            <button
              type="button"
              onClick={() => setMenuOpen((v) => !v)}
              aria-label="More store actions"
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              title="More store actions"
              className="w-7 h-7 rounded-lg grid place-items-center transition hover:bg-[rgba(var(--spark-ink-rgb),0.06)] cursor-pointer"
              style={{
                color: "var(--spark-text-secondary)",
                border: "1px solid var(--spark-border)",
                background: menuOpen ? "var(--spark-surface-2)" : "var(--spark-surface)",
              }}
            >
              <MoreHorizontal size={14} strokeWidth={1.75} aria-hidden="true" />
            </button>
            {menuOpen ? (
              <div
                role="menu"
                aria-label="Store actions"
                className="absolute right-0 mt-1.5 z-50 w-56 rounded-xl p-1.5 flex flex-col gap-0.5"
                style={{
                  background: "var(--spark-surface)",
                  border: "1px solid var(--spark-border)",
                  boxShadow: "var(--spark-elev-2, 0 12px 32px rgba(0,0,0,0.2))",
                }}
              >
                {resolvedMeta?.hasStoreData ? (
                  <>
                    <button
                      type="button"
                      role="menuitem"
                      data-testid="store-sheet-copy-brief-item"
                      onClick={() => {
                        setMenuOpen(false);
                        void drawerActionsRef.current?.copyStoreBrief();
                      }}
                      className="flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-left spark-row-hover cursor-pointer"
                      style={{ color: "var(--spark-text)" }}
                    >
                      <Copy size={13} strokeWidth={1.75} aria-hidden="true" />
                      <span>Copy Store Brief</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      data-testid="store-sheet-export-csv-item"
                      onClick={() => {
                        setMenuOpen(false);
                        drawerActionsRef.current?.exportCsv();
                      }}
                      className="flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-left spark-row-hover cursor-pointer"
                      style={{ color: "var(--spark-text)" }}
                    >
                      <Download size={13} strokeWidth={1.75} aria-hidden="true" />
                      <span>Export CSV</span>
                    </button>
                    {!resolvedMeta.isClient ? (
                      <CanEdit>
                      <button
                        type="button"
                        role="menuitem"
                        data-testid="store-sheet-rebook-crew-item"
                        disabled={!resolvedMeta.canRebookCrew || resolvedMeta.rebooking}
                        title={resolvedMeta.rebookTooltip}
                        onClick={() => {
                          setMenuOpen(false);
                          drawerActionsRef.current?.rebookLastCrew();
                        }}
                        className="flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-left spark-row-hover cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                        style={{ color: "var(--spark-text)" }}
                      >
                        <RotateCcw size={13} strokeWidth={1.75} aria-hidden="true" />
                        <span>
                          {resolvedMeta.rebooking ? "Rebooking…" : "Rebook last crew"}
                        </span>
                      </button>
                      </CanEdit>
                    ) : null}
                    <div className="spark-row-overflow-divider" role="separator" />
                  </>
                ) : null}
                {chainBanner ? (
                  <CanEdit>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      closeStoreSheet();
                      useBuyerPackStore.getState().openBuyerPack({
                        retailer: chainBanner,
                        market: resolvedMeta?.state ?? target?.state ?? "",
                        tenantId: tenant,
                        brandName,
                        skuFocus:
                          resolvedMeta?.topSkus && resolvedMeta.topSkus.length > 0
                            ? resolvedMeta.topSkus
                            : undefined,
                        autoGenerate: true,
                      });
                    }}
                    className="flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-left spark-row-hover cursor-pointer"
                    style={{ color: "var(--spark-text)" }}
                  >
                    <Presentation size={13} strokeWidth={1.75} aria-hidden="true" />
                    <span>Build Buyer Pack</span>
                  </button>
                  </CanEdit>
                ) : null}
                <Link
                  to={mapHref}
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    closeStoreSheet();
                  }}
                  className="flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium no-underline spark-row-hover"
                  style={{ color: "var(--spark-text)" }}
                >
                  <MapPin size={13} strokeWidth={1.75} aria-hidden="true" />
                  <span>View on Account Map</span>
                </Link>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    closeStoreSheet();
                    dispatchOpenAskSpark({
                      question: `Summarize recent conversion, units sold, and shopper feedback at ${displayTitle}.`,
                      tenantId: tenant,
                    });
                  }}
                  className="flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-left spark-row-hover cursor-pointer"
                  style={{ color: "var(--spark-text)" }}
                >
                  <MessageSquare size={13} strokeWidth={1.75} aria-hidden="true" />
                  <span>Ask Spark</span>
                </button>
              </div>
            ) : null}
          </div>
        ) : undefined
      }
      footer={stickyFooter}
    >
      {!target ? null : !tenant ? (
        <p className="text-sm py-4" style={{ color: "var(--spark-text-meta)" }}>
          Choose a client to view store details.
        </p>
      ) : (
        <ErrorBoundary
          key={targetIdentity}
          fallback={
            <FirstTimeDoorCard
              target={target}
              storeKey={resolvedKey ?? target.storeKey}
              tenantId={tenant}
              brandName={brandName}
              onClose={closeStoreSheet}
            />
          }
        >
          <Suspense fallback={<StoreProfileSkeleton />}>
            <ResolvedStoreLoader
              tenantId={tenant}
              brandName={brandName}
              target={target}
              onClose={closeStoreSheet}
              onResolvedStoreKey={setResolvedKey}
              onResolvedTitle={setResolvedTitle}
              onResolvedStoreMeta={setResolvedMeta}
              onRegisterDrawerActions={registerDrawerActions}
            />
          </Suspense>
        </ErrorBoundary>
      )}
    </SparkSheet>
  );
};

export default StoreSheet;
