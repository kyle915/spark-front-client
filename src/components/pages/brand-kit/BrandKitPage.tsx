import React, { Suspense, lazy, useState } from "react";
import { useSearchParams } from "react-router";
import { toSafeHref } from "@/utils/safeUrl";
import { useLazyLoadQuery } from "react-relay/hooks";
import {
  Aperture,
  BookOpen,
  Clock,
  Copy,
  Download,
  ExternalLink,
  FileText,
  GraduationCap,
  HelpCircle,
  Image as ImageIcon,
  Link2,
  Loader2,
  Package,
  PencilLine,
  Users,
} from "lucide-react";
import Layout from "@/layout/Layout";
import SparkPageHeader from "@/shared/SparkPageHeader";
import SparkPrimaryButton from "@/shared/SparkPrimaryButton";
import SparkEmptyState from "@/shared/SparkEmptyState";
import SparkThumb from "@/shared/SparkThumb";
import RecapPhotoImg from "@/recap/RecapPhotoImg";
import { directThumbUrl } from "@/utils/thumb";
import useSparkRole from "@/hooks/useSparkRole";
import { useAuthStore } from "@/store/authStore";
import { useAlertStore } from "@/store/alertStore";
import { BrandKitQuery } from "@/api/queries/BrandKitQuery";
import type { BrandKitQuery as BrandKitQueryType } from "@api/queries/__generated__/BrandKitQuery.graphql";
import { BaProductQaSummaryQuery } from "@/api/queries/BaProductQaSummaryQuery";
import type { BaProductQaSummaryQuery as BaProductQaSummaryQueryType } from "@api/queries/__generated__/BaProductQaSummaryQuery.graphql";
import ErrorBoundary from "@/components/ErrorBoundary";
const ProposeBrandKitSheet = lazy(() => import("./ProposeBrandKitSheet"));
const BrandKitReviewQueue = lazy(() => import("./BrandKitReviewQueue"));
const TrainingStudioTab = lazy(() => import("./TrainingStudioTab"));
const BrandQaFlywheelTab = lazy(() => import("./BrandQaFlywheelTab"));
const ReadinessRosterTab = lazy(() => import("./ReadinessRosterTab"));
const BrandKitStudioPanel = lazy(() => import("./BrandKitStudioPanel"));
import {
  formatMsrpDisplay,
  formatPrepKindLabel,
} from "./brandKitHelpers";
import { useViewOnly } from "@/hooks/useViewOnly";
import { CanEdit } from "@/shared/ViewOnly";

const BrandKitSkeleton: React.FC = () => (
  <div aria-busy="true" aria-label="Loading Brand Kit" className="space-y-6">
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <div className="lg:col-span-7 space-y-5">
        <div className="spark-card p-6 space-y-3">
          <div className="skeleton-block h-4 w-44" />
          <div className="skeleton-block h-24 w-full" />
        </div>
        <div className="spark-card p-6 space-y-3">
          <div className="skeleton-block h-4 w-36" />
          <div className="skeleton-block h-16 w-full" />
        </div>
      </div>
      <div className="lg:col-span-5 space-y-5">
        <div className="spark-card p-6 space-y-3">
          <div className="skeleton-block h-4 w-40" />
          <div className="skeleton-block h-20 w-full" />
        </div>
      </div>
    </div>
  </div>
);

function proposalStatusChip(status: string): {
  label: string;
  className: string;
} {
  const s = status.trim().toLowerCase();
  if (s === "approved" || s === "published") {
    return { label: "Published", className: "chip chip-sm chip-lime" };
  }
  if (s === "declined" || s === "rejected") {
    return { label: "Declined", className: "chip chip-sm chip-orange" };
  }
  return { label: "Pending Ignite review", className: "chip chip-sm chip-gold" };
}

function formatDate(raw: string | null | undefined): string {
  if (!raw) return "";
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return raw;
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function PrepKindIcon({ kind }: { kind: string }) {
  const k = kind.trim().toLowerCase();
  if (k === "pdf") return <FileText size={15} strokeWidth={1.85} />;
  if (k === "image") return <ImageIcon size={15} strokeWidth={1.85} />;
  return <Link2 size={15} strokeWidth={1.85} />;
}

const PendingFieldQaPanel: React.FC<{
  tenantId: string;
  onOpenQaTab: () => void;
}> = ({ tenantId, onOpenQaTab }) => {
  const data = useLazyLoadQuery<BaProductQaSummaryQueryType>(
    BaProductQaSummaryQuery,
    { tenantId },
    { fetchPolicy: "store-or-network" },
  );
  const unanswered = (data?.baProductQa?.questions ?? []).filter(
    (q) => q.outcome !== "answered",
  );
  if (unanswered.length === 0) return null;
  return (
    <section
      aria-label="Pending field Q&A and FAQ drafts"
      className="spark-card p-5 space-y-3"
      style={{ border: "1px solid var(--spark-warn-border, var(--spark-border))" }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <HelpCircle
            size={17}
            strokeWidth={1.85}
            style={{ color: "var(--spark-warn-ink, var(--spark-orange))" }}
          />
          <h2 className="text-base font-semibold m-0">
            Pending Field Q&amp;A &amp; FAQ Drafts ({unanswered.length})
          </h2>
        </div>
        <CanEdit>
        <button
          type="button"
          onClick={onOpenQaTab}
          className="spark-btn-ghost !py-1.5 !px-3 !text-xs font-semibold cursor-pointer"
        >
          Review &amp; promote →
        </button>
        </CanEdit>
      </div>
      <ul className="space-y-1.5 m-0 p-0 list-none text-xs">
        {unanswered.slice(0, 3).map((q, idx) => (
          <li
            key={`${q.question}-${idx}`}
            className="rounded-lg px-3 py-2"
            style={{
              background: "var(--spark-surface-2)",
              border: "1px solid var(--spark-border)",
              color: "var(--spark-text)",
            }}
          >
            {q.question}
          </li>
        ))}
      </ul>
    </section>
  );
};

type BrandKitTab = "kit" | "studio" | "training" | "qa" | "roster";

const BrandKitBody: React.FC<{ tenantId: string }> = ({ tenantId }) => {
  const { isAdmin } = useSparkRole();
  const showAlert = useAlertStore((s) => s.showAlert);
  const [searchParams, setSearchParams] = useSearchParams();
  const rawTab = (searchParams.get("tab") || "kit").toLowerCase();
  const activeTab: BrandKitTab =
    rawTab === "studio" ||
    rawTab === "training" ||
    rawTab === "qa" ||
    rawTab === "roster"
      ? rawTab
      : "kit";
  const initialStudioSkuId = searchParams.get("sku");
  const setTab = (next: BrandKitTab, extraSkuId?: string | null) => {
    if (next === "kit") {
      setSearchParams({}, { replace: true });
      return;
    }
    const nextParams: Record<string, string> = { tab: next };
    if (next === "studio" && extraSkuId) {
      nextParams.sku = extraSkuId;
    }
    setSearchParams(nextParams, { replace: true });
  };
  const [fetchKey, setFetchKey] = useState(0);
  const viewOnly = useViewOnly();
  const [proposeOpen, setProposeOpen] = useState(false);
  const [packingVisualZip, setPackingVisualZip] = useState(false);

  const data = useLazyLoadQuery<BrandKitQueryType>(
    BrandKitQuery,
    { tenantId },
    {
      fetchPolicy: fetchKey === 0 ? "store-and-network" : "network-only",
      fetchKey,
    },
  );
  const kit = data.brandKit;
  const combinedHistory = [...kit.pendingProposals, ...kit.recentProposals];

  const allTabs: Array<{ id: BrandKitTab; label: string; icon: React.ReactNode }> = [
    { id: "kit", label: "Pitch, SKUs & FAQs", icon: <BookOpen size={14} /> },
    { id: "studio", label: "Visual Studio", icon: <Aperture size={14} strokeWidth={1.65} /> },
    { id: "training", label: "Training & Quiz", icon: <GraduationCap size={14} /> },
    { id: "qa", label: "BA Q&A & Gaps", icon: <HelpCircle size={14} /> },
    { id: "roster", label: "Readiness Roster", icon: <Users size={14} /> },
  ];
  // The other tabs only build or edit the kit.
  const tabs = viewOnly
    ? allTabs.filter((t) => t.id === "kit" || t.id === "qa")
    : allTabs;

  const idealSetupResource = kit.prepLinks.find(
    (link) =>
      link.kind.trim().toLowerCase() === "image" &&
      (link.label.trim().toLowerCase() === "ideal tasting table setup" ||
        link.label.trim().toLowerCase().includes("tasting table")),
  );

  const handleDownloadBrandVisualPack = async () => {
    if (packingVisualZip) return;
    setPackingVisualZip(true);
    try {
      const [{ fetchBrandKitStudioStatus }, { downloadBrandVisualPackZip }] =
        await Promise.all([
          import("./brandKitStudioClient"),
          import("./brandVisualPackZip"),
        ]);
      const studioStatus = await fetchBrandKitStudioStatus(tenantId).catch(
        () => null,
      );
      const res = await downloadBrandVisualPackZip({
        tenantName: kit.tenantName,
        activeSkus: kit.activeSkus,
        idealSetupImageUrl:
          studioStatus?.idealSetupImageUrl ?? idealSetupResource?.url ?? null,
        pitchCoverImageUrl: studioStatus?.pitchCoverImageUrl ?? null,
        shelfConceptImageUrl: studioStatus?.shelfConceptImageUrl ?? null,
      });
      showAlert(
        res.skippedCount > 0
          ? `Downloaded ${res.filename} (${res.includedCount} visuals packed, ${res.skippedCount} skipped).`
          : `Downloaded ${res.filename} with ${res.includedCount} brand visual${res.includedCount === 1 ? "" : "s"}.`,
        res.skippedCount > 0 ? "warning" : "success",
      );
    } catch (err) {
      showAlert(
        err instanceof Error
          ? err.message
          : "Could not download Brand Visual Pack.",
        "error",
      );
    } finally {
      setPackingVisualZip(false);
    }
  };

  const handleCopyBaPrepBrief = async () => {
    const lines = [
      `${kit.tenantName} — Ambassador Prep Brief`,
      kit.targetMsrp ? `Target MSRP: ${formatMsrpDisplay(kit.targetMsrp)}` : null,
      kit.talkingPoints.trim() ? `\nTalking Points:\n${kit.talkingPoints.trim()}` : null,
      kit.activeSkus.length > 0
        ? `\nActive SKUs (${kit.activeSkus.length}):\n${kit.activeSkus
            .map((s) => `- ${s.name}${s.category ? ` (${s.category})` : ""}`)
            .join("\n")}`
        : null,
      kit.shopperFaqs.length > 0
        ? `\nTop Shopper FAQs:\n${kit.shopperFaqs
            .slice(0, 6)
            .map((f) => `Q: ${f.question}\nA: ${f.answer}`)
            .join("\n")}`
        : null,
      kit.trainingUrl ? `\nTraining Hub: ${kit.trainingUrl}` : null,
    ].filter(Boolean);
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      showAlert("BA Prep Brief copied.", "success");
    } catch {
      showAlert("Could not copy BA Prep Brief.", "error");
    }
  };

  return (
    <>
      <SparkPageHeader
        eyebrow="Brand Training & Readiness Hub"
        title="Brand Kit & Training"
        support="One source of truth for talking points, shopper FAQs, training media, readiness checks, and BA certification status."
        action={
          <div className="flex flex-wrap items-center gap-2">
            {kit.trainingUrl && toSafeHref(kit.trainingUrl) ? (
              <a
                href={toSafeHref(kit.trainingUrl) ?? undefined}
                target="_blank"
                rel="noopener noreferrer"
                className="spark-btn-ghost px-3.5 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 no-underline"
              >
                <ExternalLink size={14} strokeWidth={1.9} />
                Preview in Training Hub
              </a>
            ) : null}
            <button
              type="button"
              onClick={() => void handleCopyBaPrepBrief()}
              className="spark-btn-ghost px-3.5 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Copy size={14} strokeWidth={1.9} />
              Copy BA Prep Brief
            </button>
            <button
              type="button"
              data-testid="brand-kit-visual-pack-btn"
              disabled={packingVisualZip}
              onClick={() => void handleDownloadBrandVisualPack()}
              className="spark-btn-ghost px-3.5 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {packingVisualZip ? (
                <>
                  <Loader2 size={14} className="animate-spin" />
                  Packing .zip…
                </>
              ) : (
                <>
                  <Download size={14} strokeWidth={1.9} />
                  Visual Pack (.zip)
                </>
              )}
            </button>
            <CanEdit>
            <SparkPrimaryButton onClick={() => setProposeOpen(true)}>
              <PencilLine size={14} strokeWidth={1.9} />
              Propose kit update
            </SparkPrimaryButton>
            </CanEdit>
          </div>
        }
      />

      <div
        className="spark-hub-tabs border-b max-w-full overflow-x-auto spark-scroll-fade"
        style={{ borderColor: "var(--spark-border)" }}
        role="tablist"
        aria-label="Brand Kit sections"
      >
        {tabs.map((t) => {
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(t.id)}
              className={`spark-hub-tab inline-flex items-center gap-1.5 whitespace-nowrap ${
                active ? "is-active" : ""
              }`}
            >
              {t.icon}
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {activeTab === "studio" ? (
        <Suspense fallback={<BrandKitSkeleton />}>
          <BrandKitStudioPanel
            tenantId={tenantId}
            tenantName={kit.tenantName}
            targetMsrp={kit.targetMsrp}
            trainingUrl={kit.trainingUrl}
            activeSkus={kit.activeSkus}
            initialSkuId={initialStudioSkuId}
            onAssetUpdated={() => setFetchKey((k) => k + 1)}
          />
        </Suspense>
      ) : activeTab === "training" ? (
        <Suspense fallback={<BrandKitSkeleton />}>
          <TrainingStudioTab tenantId={tenantId} />
        </Suspense>
      ) : activeTab === "qa" ? (
        <Suspense fallback={<BrandKitSkeleton />}>
          <BrandQaFlywheelTab
            tenantId={tenantId}
            onPromoted={() => setFetchKey((k) => k + 1)}
          />
        </Suspense>
      ) : activeTab === "roster" ? (
        <Suspense fallback={<BrandKitSkeleton />}>
          <ReadinessRosterTab tenantId={tenantId} />
        </Suspense>
      ) : (
        <>

      {isAdmin && kit.canReview ? (
        <Suspense fallback={null}>
          <BrandKitReviewQueue
            brandKit={kit}
            onReviewed={() => setFetchKey((k) => k + 1)}
          />
        </Suspense>
      ) : kit.pendingProposals.length > 0 ? (
        <div
          className="spark-card p-4 flex flex-wrap items-center justify-between gap-3"
          style={{ border: "1px solid var(--spark-border)" }}
        >
          <div className="flex items-center gap-2.5">
            <Clock
              size={16}
              strokeWidth={1.85}
              style={{ color: "var(--spark-text-secondary)" }}
            />
            <div>
              <p className="text-sm font-semibold">
                {kit.pendingProposals.length} update
                {kit.pendingProposals.length === 1 ? "" : "s"} awaiting Ignite
                sign-off
              </p>
              <p className="text-xs" style={{ color: "var(--spark-text-meta)" }}>
                Live ambassador materials remain unchanged until approved.
              </p>
            </div>
          </div>
          <span className="chip chip-sm chip-gold">Pending Ignite review</span>
        </div>
      ) : null}

      <ErrorBoundary fallback={null}>
        <Suspense fallback={null}>
          <PendingFieldQaPanel
            tenantId={tenantId}
            onOpenQaTab={() => setTab("qa")}
          />
        </Suspense>
      </ErrorBoundary>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Primary Column */}
        <div className="lg:col-span-7 space-y-6">
          {/* Talking Points + Target MSRP */}
          <section className="spark-card p-6 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex items-center gap-2">
                <BookOpen
                  size={17}
                  strokeWidth={1.85}
                  style={{ color: "var(--spark-text-secondary)" }}
                />
                <h2 className="text-base font-semibold">
                  Live field talking points
                </h2>
              </div>
              <div
                className="rounded-xl px-3.5 py-2 text-right"
                style={{
                  background: "var(--spark-surface-2)",
                  border: "1px solid var(--spark-border)",
                }}
              >
                <span
                  className="block text-xs font-semibold uppercase tracking-wide"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  Target MSRP
                </span>
                <span className="text-lg font-bold tab-num">
                  {formatMsrpDisplay(kit.targetMsrp)}
                </span>
              </div>
            </div>

            {kit.talkingPoints.trim() ? (
              <p
                className="text-sm leading-relaxed whitespace-pre-wrap"
                style={{ color: "var(--spark-text-secondary)" }}
              >
                {kit.talkingPoints}
              </p>
            ) : (
              <p className="text-sm" style={{ color: "var(--spark-text-meta)" }}>
                No field talking points published yet.
                <CanEdit>
                {" "}Click{" "}
                <button
                  type="button"
                  onClick={() => setProposeOpen(true)}
                  className="underline font-semibold cursor-pointer"
                  style={{ color: "var(--spark-text)" }}
                >
                  Propose update
                </button>{" "}
                to share key flavor callouts and promo messaging with Ignite.
                </CanEdit>
              </p>
            )}
          </section>

          {/* Shopper FAQs */}
          <section className="spark-card p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <HelpCircle
                  size={17}
                  strokeWidth={1.85}
                  style={{ color: "var(--spark-text-secondary)" }}
                />
                <h2 className="text-base font-semibold">Shopper FAQs</h2>
              </div>
              <span
                className="text-xs tab-num"
                style={{ color: "var(--spark-text-meta)" }}
              >
                {kit.shopperFaqs.length} live
              </span>
            </div>

            {kit.shopperFaqs.length === 0 ? (
              <p className="text-sm" style={{ color: "var(--spark-text-meta)" }}>
                No shopper FAQs added yet. Propose common questions shoppers ask
                at sampling tables.
              </p>
            ) : (
              <dl
                className="divide-y"
                style={{ borderColor: "var(--spark-border)" }}
              >
                {kit.shopperFaqs.map((faq, idx) => (
                  <div
                    key={`${faq.question}-${idx}`}
                    className={idx === 0 ? "pb-3" : "py-3"}
                  >
                    <dt className="text-sm font-semibold">{faq.question}</dt>
                    <dd
                      className="text-sm mt-1 leading-relaxed"
                      style={{ color: "var(--spark-text-secondary)" }}
                    >
                      {faq.answer}
                    </dd>
                  </div>
                ))}
              </dl>
            )}
          </section>

          {/* Active SKUs */}
          <section className="spark-card p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Package
                  size={17}
                  strokeWidth={1.85}
                  style={{ color: "var(--spark-text-secondary)" }}
                />
                <h2 className="text-base font-semibold">Active SKUs</h2>
              </div>
              <span
                className="text-xs tab-num"
                style={{ color: "var(--spark-text-meta)" }}
              >
                {kit.activeSkus.length} active
              </span>
            </div>

            {kit.activeSkus.length === 0 ? (
              <SparkEmptyState
                illustration="brand-setup"
                illustrationSize="sm"
                title="No active SKUs yet"
                body="Configure active products for this workspace to unlock SKU scorecards, packshots, and buyer proof packs."
              />
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {kit.activeSkus.map((sku) => {
                  const initials = sku.name
                    .split(/\s+/)
                    .slice(0, 2)
                    .map((w) => w.charAt(0).toUpperCase())
                    .join("");
                  return (
                    <div
                      key={sku.id}
                      className="rounded-xl p-3 flex items-start gap-3"
                      style={{
                        background: "var(--spark-surface-2)",
                        border: "1px solid var(--spark-border)",
                      }}
                    >
                      <div
                        className="w-12 h-12 rounded-lg overflow-hidden shrink-0 flex items-center justify-center text-xs font-bold"
                        style={{
                          background: "var(--spark-surface)",
                          border: "1px solid var(--spark-border)",
                          color: "var(--spark-text-secondary)",
                        }}
                      >
                        {sku.imageUrl ? (
                          <SparkThumb
                            sources={[
                              directThumbUrl(sku.imageUrl, 400),
                              sku.imageUrl,
                            ]}
                            alt={sku.name}
                            unavailableLabel={initials || "SKU"}
                          />
                        ) : (
                          <span>{initials || "SKU"}</span>
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold truncate" title={sku.name}>
                          {sku.name}
                        </p>
                        {sku.category ? (
                          <span className="chip chip-sm chip-muted mt-1">
                            {sku.category}
                          </span>
                        ) : null}
                        {sku.description ? (
                          <p
                            className="text-xs mt-1 line-clamp-2"
                            style={{ color: "var(--spark-text-meta)" }}
                          >
                            {sku.description}
                          </p>
                        ) : null}
                        <CanEdit>
                        <button
                          type="button"
                          onClick={() => setTab("studio", sku.id)}
                          className="mt-2 inline-flex items-center gap-1 text-xs font-semibold underline underline-offset-2 cursor-pointer bg-transparent border-0 p-0"
                          style={{ color: "var(--spark-text-secondary)" }}
                        >
                          <Aperture size={11} strokeWidth={1.65} />
                          {sku.imageUrl ? "Refresh studio packshot" : "Create studio packshot"}
                        </button>
                        </CanEdit>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        {/* Secondary Column */}
        <div className="lg:col-span-5 space-y-6">
          {/* Ideal Tasting Table Setup Visual Card */}
          <section className="spark-card p-6 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Aperture
                  size={16}
                  strokeWidth={1.65}
                  style={{ color: "var(--spark-text-secondary)" }}
                />
                <h2 className="text-base font-semibold">
                  Ideal Tasting Table Setup
                </h2>
              </div>
              <CanEdit>
              <button
                type="button"
                onClick={() => setTab("studio")}
                className="text-xs font-semibold underline underline-offset-2 cursor-pointer bg-transparent border-0 p-0"
                style={{ color: "var(--spark-text)" }}
              >
                {idealSetupResource ? "Regenerate" : "Generate"}
              </button>
              </CanEdit>
            </div>
            {idealSetupResource && toSafeHref(idealSetupResource.url) ? (
              <div className="space-y-2">
                <a
                  href={toSafeHref(idealSetupResource.url) ?? undefined}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="block rounded-xl overflow-hidden border"
                  style={{ borderColor: "var(--spark-border)" }}
                >
                  <RecapPhotoImg
                    displayUrl={idealSetupResource.url}
                    rawUrl={idealSetupResource.url}
                    width={800}
                    alt="Ideal Tasting Table Setup"
                    className="w-full aspect-[4/3] block"
                  />
                </a>
                {idealSetupResource.note ? (
                  <p
                    className="text-xs m-0 leading-relaxed"
                    style={{ color: "var(--spark-text-meta)" }}
                  >
                    {idealSetupResource.note}
                  </p>
                ) : null}
              </div>
            ) : (
              <p
                className="text-xs m-0 leading-relaxed"
                style={{ color: "var(--spark-text-meta)" }}
              >
                {viewOnly
                  ? "No tasting table picture has been added yet."
                  : "Generate a visual tasting table reference card in Visual Studio so ambassadors match your ideal ice, cup, and SKU layout on every shift."}
              </p>
            )}
          </section>

          {/* BA Prep PDFs & Materials */}
          <section className="spark-card p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <FileText
                  size={17}
                  strokeWidth={1.85}
                  style={{ color: "var(--spark-text-secondary)" }}
                />
                <h2 className="text-base font-semibold">
                  BA prep PDFs & links
                </h2>
              </div>
              <span
                className="text-xs tab-num"
                style={{ color: "var(--spark-text-meta)" }}
              >
                {kit.prepLinks.length} attached
              </span>
            </div>

            {toSafeHref(kit.trainingUrl) ? (
              <a
                href={toSafeHref(kit.trainingUrl) ?? undefined}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-between gap-3 rounded-xl p-3 text-sm transition hover:opacity-90 no-underline"
                style={{
                  background: "var(--spark-ok-bg)",
                  border: "1px solid var(--spark-ok-border)",
                  color: "var(--spark-ok-ink)",
                }}
              >
                <span className="inline-flex items-center gap-2 font-semibold min-w-0">
                  <GraduationCap size={16} strokeWidth={1.85} />
                  <span className="truncate">Ambassador training guide</span>
                </span>
                <ExternalLink size={14} strokeWidth={1.85} className="shrink-0" />
              </a>
            ) : null}

            {kit.prepLinks.length === 0 ? (
              <p className="text-sm" style={{ color: "var(--spark-text-meta)" }}>
                No sell sheets or prep PDFs attached yet. Propose a link to
                attach one to the Store Prep Kit.
              </p>
            ) : (
              <ul className="space-y-2 list-none p-0 m-0">
                {kit.prepLinks.map((link, idx) => {
                  const safePrepHref = toSafeHref(link.url);
                  if (!safePrepHref) return null;
                  return (
                  <li key={`${link.url}-${idx}`}>
                    <a
                      href={safePrepHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-start justify-between gap-3 rounded-xl p-3 transition hover:opacity-95 no-underline"
                      style={{
                        background: "var(--spark-surface-2)",
                        border: "1px solid var(--spark-border)",
                        color: "var(--spark-text)",
                      }}
                    >
                      <div className="flex items-start gap-2.5 min-w-0">
                        <span
                          className="mt-0.5 shrink-0"
                          style={{ color: "var(--spark-text-secondary)" }}
                        >
                          <PrepKindIcon kind={link.kind} />
                        </span>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-sm font-semibold truncate">
                              {link.label}
                            </span>
                            <span className="chip chip-sm chip-muted">
                              {formatPrepKindLabel(link.kind)}
                            </span>
                          </div>
                          {link.note ? (
                            <p
                              className="text-xs mt-0.5"
                              style={{ color: "var(--spark-text-meta)" }}
                            >
                              {link.note}
                            </p>
                          ) : null}
                        </div>
                      </div>
                      <ExternalLink
                        size={14}
                        strokeWidth={1.85}
                        className="shrink-0 mt-1"
                        style={{ color: "var(--spark-text-meta)" }}
                      />
                    </a>
                  </li>
                  );
                })}
              </ul>
            )}
          </section>

          {/* Proposal History */}
          {viewOnly && combinedHistory.length === 0 ? null : (
          <section className="spark-card p-6 space-y-4">
            <h2 className="text-base font-semibold">Proposal history</h2>
            {combinedHistory.length === 0 ? (
              <p className="text-sm" style={{ color: "var(--spark-text-meta)" }}>
                No Brand Kit update proposals yet.
              </p>
            ) : (
              <ul className="space-y-2.5 list-none p-0 m-0">
                {combinedHistory.map((p) => {
                  const chip = proposalStatusChip(p.status);
                  return (
                    <li
                      key={p.id}
                      className="rounded-xl p-3 space-y-1.5"
                      style={{
                        background: "var(--spark-surface-2)",
                        border: "1px solid var(--spark-border)",
                      }}
                    >
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span className={chip.className}>{chip.label}</span>
                        <span
                          className="text-xs"
                          style={{ color: "var(--spark-text-meta)" }}
                        >
                          {formatDate(p.reviewedAt || p.createdAt)}
                        </span>
                      </div>
                      {p.summaryNote ? (
                        <p className="text-xs font-medium">{p.summaryNote}</p>
                      ) : null}
                      <p
                        className="text-xs"
                        style={{ color: "var(--spark-text-meta)" }}
                      >
                        Submitted by {p.createdByName || "Brand team"}
                        {p.reviewedByName
                          ? ` · Reviewed by ${p.reviewedByName}`
                          : ""}
                      </p>
                      {p.reviewNote ? (
                        <p
                          className="text-xs italic"
                          style={{ color: "var(--spark-text-secondary)" }}
                        >
                          Note: {p.reviewNote}
                        </p>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
          )}
        </div>
      </div>
        </>
      )}

      {proposeOpen ? (
        <Suspense fallback={null}>
          <ProposeBrandKitSheet
            open={proposeOpen}
            onOpenChange={setProposeOpen}
            brandKit={kit}
            onSubmitted={() => setFetchKey((k) => k + 1)}
          />
        </Suspense>
      ) : null}
    </>
  );
};

export default function BrandKitPage() {
  const { tenantId } = useAuthStore();
  return (
    <Layout>
      <div className="space-y-6 max-w-7xl spark-scale">
        {tenantId ? (
          <Suspense fallback={<BrandKitSkeleton />}>
            <BrandKitBody tenantId={String(tenantId)} />
          </Suspense>
        ) : (
          <SparkEmptyState
            illustration="brand-setup"
            title="Select a workspace"
            body="Choose a brand workspace to view its Brand Kit, talking points, and BA prep materials."
          />
        )}
      </div>
    </Layout>
  );
}
