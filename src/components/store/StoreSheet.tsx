import { Suspense, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router";
import { useLazyLoadQuery } from "react-relay/hooks";
import { CalendarPlus, Check, Link2 } from "lucide-react";
import ErrorBoundary from "@/components/ErrorBoundary";
import SparkSheet from "@/shared/SparkSheet";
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
import {
  StoreProfileContent,
  type ResolvedStoreMeta,
} from "@/components/pages/store/SparkStoreProfile";
import { buildStoreScheduleHref, isStoreKey, storeHref } from "@/lib/storeProfile";
import { buildRepeatDemoHref } from "@/recap/repeatDemoUrl";
import { storeDossierPublicUrl } from "@/utils/publicHosts";
import { rememberWorkspaceJumpRecent } from "@/layout/jumpRecents";
import { tenantDisplayName } from "@/utils/tenantDisplayName";

const UnresolvedStoreCard: React.FC<{
  target: StoreSheetTarget;
  tenantId?: string;
  onClose: () => void;
}> = ({ target, tenantId, onClose }) => {
  const navigate = useNavigate();
  const name = (target.storeName || target.fallbackTitle || "Store").trim();
  const address = (target.address || "").trim();
  const scheduleHref = buildStoreScheduleHref({
    name,
    address,
    state: target.state,
  });
  const mapHref = `/account-map?q=${encodeURIComponent(name)}`;

  return (
    <div className="spark-card p-5 space-y-3">
      {address ? (
        <p className="text-sm" style={{ color: "var(--spark-text-secondary)" }}>
          {address}
        </p>
      ) : null}
      <p className="text-sm" style={{ color: "var(--spark-text-meta)" }}>
        This venue does not have a grouped store profile yet (for example, an unmapped
        walk-up or multiple locations under the same banner). You can schedule a visit or
        find its locations on the Account Map.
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
              question: `Summarize recent conversion, units sold, and shopper feedback at ${name}.`,
              tenantId,
            });
          }}
          className="spark-btn-ghost text-xs px-3 py-2 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
        >
          Ask Spark
        </button>
      </div>
    </div>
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
      <UnresolvedStoreCard target={target} tenantId={tenantId} onClose={onClose} />
    );
  }

  return (
    <StoreProfileContent
      tenantId={tenantId}
      storeKey={resolvedKey}
      inDrawer
      onNavigateAway={onClose}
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
      <StoreProfileContent
        tenantId={tenantId}
        storeKey={directKey}
        inDrawer
        onNavigateAway={onClose}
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

  // Close drawer if the active tenant switches while open.
  const [openedTenantId, setOpenedTenantId] = useState<string | null>(null);
  useEffect(() => {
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
        <div className="flex flex-wrap items-center gap-1.5">
          {resolvedMeta?.shareToken ? (
            <button
              type="button"
              data-testid="store-sheet-copy-dossier-btn"
              onClick={() => void handleCopyDossier()}
              className="spark-btn-ghost text-xs px-2.5 py-1.5 rounded-lg inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
              title="Copy shareable buyer Store Dossier link"
            >
              {dossierCopied ? (
                <Check size={12} strokeWidth={2.2} />
              ) : (
                <Link2 size={12} strokeWidth={1.85} />
              )}
              <span>{dossierCopied ? "Copied" : "Copy Dossier"}</span>
            </button>
          ) : null}
          {repeatDemoHref ? (
            <button
              type="button"
              data-testid="store-sheet-book-repeat-btn"
              onClick={() => {
                closeStoreSheet();
                navigate(repeatDemoHref);
              }}
              className="spark-btn-ghost text-xs px-2.5 py-1.5 rounded-lg inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
              title="Open pre-filled request form for a repeat demo at this door"
            >
              <CalendarPlus size={12} strokeWidth={1.85} />
              <span>Book Repeat Demo</span>
            </button>
          ) : null}
          {tenant && extractRetailerBannerName(displayTitle) ? (
            <button
              type="button"
              onClick={() => {
                const chain = extractRetailerBannerName(displayTitle);
                closeStoreSheet();
                useBuyerPackStore.getState().openBuyerPack({
                  retailer: chain,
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
              className="spark-btn-ghost text-xs px-2.5 py-1.5 rounded-lg whitespace-nowrap cursor-pointer"
              title={`Build a chain-scoped Buyer Pitch Pack for ${extractRetailerBannerName(displayTitle)}`}
            >
              Build Buyer Pack
            </button>
          ) : null}
          {fullPageHref ? (
            <Link
              to={fullPageHref}
              onClick={closeStoreSheet}
              className="spark-btn-ghost text-xs px-3 py-1.5 rounded-lg no-underline whitespace-nowrap"
            >
              Open full page ↗
            </Link>
          ) : null}
        </div>
      }
    >
      {!target ? null : !tenant ? (
        <p className="text-sm py-4" style={{ color: "var(--spark-text-meta)" }}>
          Choose a client to view store details.
        </p>
      ) : (
        <ErrorBoundary
          key={targetIdentity}
          fallback={
            <UnresolvedStoreCard
              target={target}
              tenantId={tenant}
              onClose={closeStoreSheet}
            />
          }
        >
          <Suspense
            fallback={
              <p
                className="text-sm py-6"
                style={{ color: "var(--spark-text-meta)" }}
                role="status"
              >
                Loading store profile…
              </p>
            }
          >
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
