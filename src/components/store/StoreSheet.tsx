import { Suspense, useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router";
import { useLazyLoadQuery } from "react-relay/hooks";
import {
  ArrowUpRight,
  CalendarPlus,
  Check,
  Link2,
  MapPin,
  MessageSquare,
  MoreHorizontal,
  Presentation,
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
} from "@/components/pages/store/SparkStoreProfile";
import { buildStoreScheduleHref, isStoreKey, storeHref } from "@/lib/storeProfile";
import { buildRepeatDemoHref } from "@/recap/repeatDemoUrl";
import { storeDossierPublicUrl } from "@/utils/publicHosts";
import { rememberWorkspaceJumpRecent } from "@/layout/jumpRecents";
import { tenantDisplayName } from "@/utils/tenantDisplayName";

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
  storeName?: string | null;
  address?: string | null;
  city?: string | null;
  state?: string | null;
  tenantId?: string;
  onClose: () => void;
}> = ({ target, storeName, address, city, state, tenantId, onClose }) => {
  const navigate = useNavigate();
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
  const mapHref = `/account-map?q=${encodeURIComponent(name)}`;

  return (
    <div
      className="space-y-4 py-1"
      data-testid="store-sheet-first-time-door"
    >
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
          <Link
            to={mapHref}
            onClick={onClose}
            className="spark-btn-ghost text-xs px-3 py-2 rounded-lg no-underline"
          >
            View on Account Map
          </Link>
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
  storeKey: string;
  target: StoreSheetTarget;
  onClose: () => void;
  onResolvedTitle: (title: string) => void;
  onResolvedStoreMeta: (meta: ResolvedStoreMeta) => void;
}> = ({
  tenantId,
  storeKey,
  target,
  onClose,
  onResolvedTitle,
  onResolvedStoreMeta,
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
    });
  }, [isEmptyDoor, store, onResolvedTitle, onResolvedStoreMeta]);

  if (isEmptyDoor) {
    return (
      <FirstTimeDoorCard
        target={target}
        storeName={store?.name}
        address={store?.address}
        city={store?.city}
        state={store?.state}
        tenantId={tenantId}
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
    />
  );
};

const LookupStoreKeyLoader: React.FC<{
  tenantId: string;
  target: StoreSheetTarget;
  onClose: () => void;
  onResolvedStoreKey: (key: string | null) => void;
  onResolvedTitle: (title: string) => void;
  onResolvedStoreMeta: (meta: ResolvedStoreMeta) => void;
}> = ({
  tenantId,
  target,
  onClose,
  onResolvedStoreKey,
  onResolvedTitle,
  onResolvedStoreMeta,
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
      <FirstTimeDoorCard target={target} tenantId={tenantId} onClose={onClose} />
    );
  }

  return (
    <StoreProfileDrawerContent
      tenantId={tenantId}
      storeKey={resolvedKey}
      target={target}
      onClose={onClose}
      onResolvedTitle={onResolvedTitle}
      onResolvedStoreMeta={onResolvedStoreMeta}
    />
  );
};

const ResolvedStoreLoader: React.FC<{
  tenantId: string;
  target: StoreSheetTarget;
  onClose: () => void;
  onResolvedStoreKey: (key: string | null) => void;
  onResolvedTitle: (title: string) => void;
  onResolvedStoreMeta: (meta: ResolvedStoreMeta) => void;
}> = ({
  tenantId,
  target,
  onClose,
  onResolvedStoreKey,
  onResolvedTitle,
  onResolvedStoreMeta,
}) => {
  const directKey = isStoreKey(target.storeKey) ? target.storeKey.trim() : null;

  useEffect(() => {
    if (directKey) onResolvedStoreKey(directKey);
  }, [directKey, onResolvedStoreKey]);

  if (directKey) {
    return (
      <StoreProfileDrawerContent
        tenantId={tenantId}
        storeKey={directKey}
        target={target}
        onClose={onClose}
        onResolvedTitle={onResolvedTitle}
        onResolvedStoreMeta={onResolvedStoreMeta}
      />
    );
  }

  return (
    <LookupStoreKeyLoader
      tenantId={tenantId}
      target={target}
      onClose={onClose}
      onResolvedStoreKey={onResolvedStoreKey}
      onResolvedTitle={onResolvedTitle}
      onResolvedStoreMeta={onResolvedStoreMeta}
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

  useDismissableLayer(menuOpen, () => setMenuOpen(false), menuRef, {
    priority: LAYER_PRIORITY.MENU,
  });

  // Close drawer if the active tenant switches while open.
  const [openedTenantId, setOpenedTenantId] = useState<string | null>(null);
  useEffect(() => {
    setMenuOpen(false);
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
        ) : null}
        {resolvedMeta?.shareToken ? (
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
        <div className="inline-flex items-center gap-1">
          {fullPageHref ? (
            <Link
              to={fullPageHref}
              onClick={closeStoreSheet}
              aria-label="Open store view"
              title="Open store view"
              className="w-7 h-7 rounded-lg grid place-items-center transition hover:bg-[rgba(var(--spark-ink-rgb),0.06)] no-underline"
              style={{
                color: "var(--spark-text-secondary)",
                border: "1px solid var(--spark-border)",
                background: "var(--spark-surface)",
              }}
            >
              <ArrowUpRight size={14} strokeWidth={1.75} aria-hidden="true" />
            </Link>
          ) : null}
          {tenant ? (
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
                  className="absolute right-0 mt-1.5 z-50 w-52 rounded-xl p-1.5 flex flex-col gap-0.5"
                  style={{
                    background: "var(--spark-surface)",
                    border: "1px solid var(--spark-border)",
                    boxShadow: "var(--spark-elev-2, 0 12px 32px rgba(0,0,0,0.2))",
                  }}
                >
                  {chainBanner ? (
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
          ) : null}
        </div>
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
              tenantId={tenant}
              onClose={closeStoreSheet}
            />
          }
        >
          <Suspense fallback={<StoreProfileSkeleton />}>
            <ResolvedStoreLoader
              tenantId={tenant}
              target={target}
              onClose={closeStoreSheet}
              onResolvedStoreKey={setResolvedKey}
              onResolvedTitle={setResolvedTitle}
              onResolvedStoreMeta={setResolvedMeta}
            />
          </Suspense>
        </ErrorBoundary>
      )}
    </SparkSheet>
  );
};

export default StoreSheet;
