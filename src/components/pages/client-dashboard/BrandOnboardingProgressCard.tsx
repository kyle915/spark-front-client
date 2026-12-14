import React, { useEffect, useMemo, useState } from "react";
import { Link } from "react-router";
import {
  ArrowRight,
  CalendarPlus,
  ChevronDown,
  ChevronUp,
  Mail,
  MapPin,
  X,
} from "lucide-react";
import { useAuthStore } from "@/store/authStore";
import { SparkIllustration } from "@/shared/SparkIllustration";
import ClientWelcomeBanner from "./ClientWelcomeBanner";
import { fetchBrandOnboardingSnapshot } from "@/components/pages/help/brandOnboardingClient";
import {
  brandOnboardingDismissKey,
  computeBrandOnboardingSummary,
  shouldShowClientOnboardingCard,
  type BrandOnboardingSnapshot,
  type BrandOnboardingSummary,
} from "@/components/pages/help/brandOnboardingHelpers";

function brandOnboardingCompletedKey(tenantId: string): string {
  return `spark.brandOnboarding.completed.${tenantId || "default"}`;
}

function readDismissed(tenantId: string): boolean {
  try {
    return window.localStorage.getItem(brandOnboardingDismissKey(tenantId)) === "1";
  } catch {
    return false;
  }
}

function readCompleted(tenantId: string): boolean {
  try {
    return window.localStorage.getItem(brandOnboardingCompletedKey(tenantId)) === "1";
  } catch {
    return false;
  }
}

function writeCompleted(tenantId: string, complete: boolean): void {
  try {
    const key = brandOnboardingCompletedKey(tenantId);
    if (complete) {
      window.localStorage.setItem(key, "1");
    } else {
      window.localStorage.removeItem(key);
    }
  } catch {
    /* ignore storage errors */
  }
}

export interface BrandOnboardingProgressViewProps {
  brandName?: string | null;
  summary: BrandOnboardingSummary;
  hasLiveProgram?: boolean;
  expanded: boolean;
  onToggleExpanded: () => void;
  onDismiss: () => void;
}

export const BrandOnboardingProgressView: React.FC<
  BrandOnboardingProgressViewProps
> = ({
  brandName,
  summary,
  hasLiveProgram = false,
  expanded,
  onToggleExpanded,
  onDismiss,
}) => {
  const remaining = summary.steps.filter((s) => !s.done);
  const nextRaw = remaining[0] ?? null;
  const nextStep = nextRaw
    ? {
        ...nextRaw,
        href: `/setup-guide?step=${nextRaw.id}#brand-onboarding`,
      }
    : null;

  if (hasLiveProgram && !expanded) {
    return (
      <section
        aria-label="Brand workspace onboarding progress"
        data-testid="brand-onboarding-compact-bar"
        className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 rounded-full px-3.5 py-1.5 text-xs"
        style={{
          background: "var(--spark-surface)",
          border: "1px solid var(--spark-hairline, var(--spark-border))",
        }}
      >
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 min-w-0">
          <span
            className="w-1.5 h-1.5 rounded-full shrink-0"
            style={{ background: "var(--spark-ok-ink)" }}
            aria-hidden="true"
          />
          <span
            className="font-semibold"
            style={{ color: "var(--spark-text)" }}
          >
            Workspace setup
          </span>
          <span aria-hidden="true" style={{ color: "var(--spark-text-meta)" }}>
            ·
          </span>
          <span
            className="font-medium tab-num"
            style={{ color: "var(--spark-text-secondary)" }}
          >
            {summary.doneCount} of {summary.totalCount} complete
          </span>
          {nextStep ? (
            <>
              <span
                aria-hidden="true"
                style={{ color: "var(--spark-text-meta)" }}
              >
                ·
              </span>
              <Link
                to={nextStep.href}
                className="font-medium truncate no-underline hover:underline underline-offset-4 transition"
                style={{ color: "var(--spark-text)" }}
              >
                Next: {nextStep.title} →
              </Link>
            </>
          ) : null}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={onToggleExpanded}
            aria-expanded={false}
            data-testid="brand-onboarding-expand-btn"
            className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium cursor-pointer transition spark-row-hover"
            style={{
              color: "var(--spark-text-secondary)",
              background: "transparent",
              border: "none",
            }}
          >
            <span>Expand</span>
            <ChevronDown size={12.5} strokeWidth={2} aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Dismiss setup progress card"
            title="Dismiss"
            className="rounded-full p-1 cursor-pointer transition spark-row-hover"
            style={{
              color: "var(--spark-text-meta)",
              background: "transparent",
              border: "none",
            }}
          >
            <X size={13.5} strokeWidth={1.85} />
          </button>
        </div>
      </section>
    );
  }

  return (
    <section
      aria-label="Brand workspace onboarding progress"
      data-testid="brand-onboarding-expanded-card"
      className="spark-card p-4 sm:p-5 space-y-3"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <SparkIllustration
            kind="brand-setup"
            size="sm"
            className="hidden md:block shrink-0"
            style={{ width: 92, height: 69 }}
          />
          <div className="min-w-0 space-y-0.5">
            <p
              className="text-xs font-medium tab-num m-0"
              style={{ color: "var(--spark-text-meta)" }}
            >
              Workspace setup · {summary.doneCount} of {summary.totalCount} complete
            </p>
            <h2
              className="display text-base sm:text-lg font-bold m-0"
              style={{ color: "var(--spark-text)", letterSpacing: "-0.02em" }}
            >
              {brandName
                ? `Finish setting up ${brandName}`
                : "Finish setting up your brand workspace"}
            </h2>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <Link
            to="/setup-guide"
            className="spark-btn-primary px-3.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 no-underline transition hover:opacity-90"
          >
            Finish Setup
            <ArrowRight size={13} strokeWidth={2} />
          </Link>
          {hasLiveProgram ? (
            <button
              type="button"
              onClick={onToggleExpanded}
              aria-expanded={true}
              data-testid="brand-onboarding-collapse-btn"
              className="spark-btn-ghost !py-1.5 !px-2.5 !text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
            >
              <span>Collapse</span>
              <ChevronUp size={13} strokeWidth={2} aria-hidden="true" />
            </button>
          ) : null}
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Dismiss setup progress card"
            title="Dismiss"
            className="rounded-lg p-1.5 cursor-pointer transition spark-row-hover"
            style={{ color: "var(--spark-text-meta)" }}
          >
            <X size={15} strokeWidth={1.85} />
          </button>
        </div>
      </div>

      <div
        className="h-1.5 w-full rounded-full overflow-hidden"
        style={{ background: "var(--spark-surface-2)" }}
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={summary.totalCount}
        aria-valuenow={summary.doneCount}
      >
        <div
          className="h-full w-full rounded-full origin-left transition-transform duration-300"
          style={{
            transform: `scaleX(${Math.max(0, Math.min(1, summary.pct / 100))})`,
            background: "var(--spark-ok-ink)",
          }}
        />
      </div>

      {remaining.length > 0 ? (
        <div className="flex flex-wrap items-center gap-1.5">
          <span
            className="text-xs font-medium mr-1"
            style={{ color: "var(--spark-text-meta)" }}
          >
            Up next:
          </span>
          {remaining.map((step) => (
            <Link
              key={step.id}
              to="/setup-guide#brand-onboarding"
              className="px-2.5 py-0.5 rounded-full text-xs font-medium no-underline transition"
              style={{
                background: "var(--spark-surface-2)",
                color: "var(--spark-text-secondary)",
                border: "1px solid var(--spark-border)",
              }}
            >
              {step.title}
            </Link>
          ))}
        </div>
      ) : null}

      {!hasLiveProgram ? (
        <div
          data-testid="brand-onboarding-quickstart-links"
          className="grid sm:grid-cols-3 gap-2 pt-3 border-t"
          style={{ borderColor: "var(--spark-hairline, var(--spark-border))" }}
        >
          <Link
            to="/requests/create"
            className="rounded-[8px] px-3 py-2.5 transition hov flex items-start gap-2.5 no-underline"
            style={{
              background: "var(--spark-bg)",
              border: "1px solid var(--spark-border)",
              color: "inherit",
            }}
          >
            <CalendarPlus
              size={15}
              strokeWidth={1.75}
              className="shrink-0 mt-0.5"
              style={{ color: "var(--spark-ok-ink)" }}
              aria-hidden="true"
            />
            <div className="min-w-0">
              <p className="text-xs font-semibold m-0" style={{ color: "var(--spark-text)" }}>
                New Request
              </p>
              <p className="text-xs m-0 mt-0.5" style={{ color: "var(--spark-text-meta)" }}>
                Book store demos or event activations.
              </p>
            </div>
          </Link>

          <Link
            to="/account-map"
            className="rounded-[8px] px-3 py-2.5 transition hov flex items-start gap-2.5 no-underline"
            style={{
              background: "var(--spark-bg)",
              border: "1px solid var(--spark-border)",
              color: "inherit",
            }}
          >
            <MapPin
              size={15}
              strokeWidth={1.75}
              className="shrink-0 mt-0.5"
              style={{ color: "var(--spark-sky)" }}
              aria-hidden="true"
            />
            <div className="min-w-0">
              <p className="text-xs font-semibold m-0" style={{ color: "var(--spark-text)" }}>
                Account Map &amp; Recaps
              </p>
              <p className="text-xs m-0 mt-0.5" style={{ color: "var(--spark-text-meta)" }}>
                Explore active doors, field photos, and results.
              </p>
            </div>
          </Link>

          <Link
            to="/email-preferences"
            className="rounded-[8px] px-3 py-2.5 transition hov flex items-start gap-2.5 no-underline"
            style={{
              background: "var(--spark-bg)",
              border: "1px solid var(--spark-border)",
              color: "inherit",
            }}
          >
            <Mail
              size={15}
              strokeWidth={1.75}
              className="shrink-0 mt-0.5"
              style={{ color: "var(--spark-warn-ink)" }}
              aria-hidden="true"
            />
            <div className="min-w-0">
              <p className="text-xs font-semibold m-0" style={{ color: "var(--spark-text)" }}>
                Weekly Digest &amp; Help
              </p>
              <p className="text-xs m-0 mt-0.5" style={{ color: "var(--spark-text-meta)" }}>
                Tune email digests or reach Ignite support.
              </p>
            </div>
          </Link>
        </div>
      ) : null}
    </section>
  );
};

export const BrandOnboardingProgressCard: React.FC<{
  tenantId: string | null;
  brandName?: string | null;
  /** When true (brand already has active events/recaps/requests), auto-collapse into a compact single-line bar. */
  hasLiveProgram?: boolean;
}> = ({ tenantId, brandName, hasLiveProgram = false }) => {
  const tenantMeta = useAuthStore((s) => s.tenantMeta);
  const tenantSlug = useAuthStore((s) => s.tenantSlug);
  const workspaceRole = useAuthStore((s) => s.workspaceRole);
  const id = tenantId ? String(tenantId) : "";

  const [dismissed, setDismissed] = useState<boolean>(() =>
    id ? readDismissed(id) : true,
  );
  const [completedPersisted, setCompletedPersisted] = useState<boolean>(() =>
    id ? readCompleted(id) : false,
  );
  const [expanded, setExpanded] = useState<boolean>(false);
  const [snapshot, setSnapshot] = useState<BrandOnboardingSnapshot | null>(null);
  const [loadingSnapshot, setLoadingSnapshot] = useState<boolean>(false);

  useEffect(() => {
    setDismissed(id ? readDismissed(id) : true);
    setCompletedPersisted(id ? readCompleted(id) : false);
    setExpanded(false);
    setSnapshot(null);
    setLoadingSnapshot(false);
  }, [id]);

  useEffect(() => {
    setExpanded(false);
  }, [hasLiveProgram]);

  useEffect(() => {
    if (!id || dismissed || (hasLiveProgram && completedPersisted)) return;
    // Skip the 3 onboarding GraphQL queries on active workspaces while collapsed;
    // hydrate on demand when the user expands the bar or on zero-signal workspaces.
    if (hasLiveProgram && !expanded) return;
    let cancelled = false;
    setLoadingSnapshot(true);
    fetchBrandOnboardingSnapshot(id, {
      isIgniteAdmin: false,
      fallbackLogoUrl: tenantMeta?.logo ?? null,
      fallbackName: brandName ?? tenantMeta?.requestUrlName ?? tenantSlug ?? null,
    })
      .then((res) => {
        if (!cancelled) setSnapshot(res);
      })
      .catch(() => {
        if (!cancelled) setSnapshot(null);
      })
      .finally(() => {
        if (!cancelled) setLoadingSnapshot(false);
      });
    return () => {
      cancelled = true;
    };
  }, [
    id,
    dismissed,
    completedPersisted,
    hasLiveProgram,
    expanded,
    brandName,
    tenantMeta?.logo,
    tenantMeta?.requestUrlName,
    tenantSlug,
  ]);

  const summary = useMemo(
    () => (snapshot ? computeBrandOnboardingSummary(snapshot) : null),
    [snapshot],
  );

  useEffect(() => {
    if (!id || !summary) return;
    writeCompleted(id, summary.isComplete);
    setCompletedPersisted(summary.isComplete);
  }, [id, summary]);

  const handleDismiss = () => {
    setDismissed(true);
    try {
      window.localStorage.setItem(brandOnboardingDismissKey(id), "1");
    } catch {
      /* ignore storage errors */
    }
  };

  if (!id || dismissed || (hasLiveProgram && completedPersisted)) {
    return null;
  }

  // Deferred collapsed pill on live workspaces — avoids firing 3 setup queries on Home mount.
  if (hasLiveProgram && !expanded && !snapshot) {
    if (workspaceRole && workspaceRole.toLowerCase() !== "brand_admin") {
      return null;
    }
    return (
      <section
        aria-label="Brand workspace onboarding progress"
        data-testid="brand-onboarding-compact-bar"
        className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 rounded-full px-3.5 py-1.5 text-xs"
        style={{
          background: "var(--spark-surface)",
          border: "1px solid var(--spark-hairline, var(--spark-border))",
        }}
      >
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 min-w-0">
          <span
            className="w-1.5 h-1.5 rounded-full shrink-0"
            style={{ background: "var(--spark-ok-ink)" }}
            aria-hidden="true"
          />
          <span
            className="font-semibold"
            style={{ color: "var(--spark-text)" }}
          >
            Workspace setup
          </span>
          <span aria-hidden="true" style={{ color: "var(--spark-text-meta)" }}>
            ·
          </span>
          <Link
            to="/setup-guide"
            className="font-medium truncate no-underline hover:underline underline-offset-4 transition"
            style={{ color: "var(--spark-text-secondary)" }}
          >
            Review brand kit, SKUs &amp; team →
          </Link>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setExpanded(true)}
            aria-expanded={false}
            data-testid="brand-onboarding-expand-btn"
            className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium cursor-pointer transition spark-row-hover"
            style={{
              color: "var(--spark-text-secondary)",
              background: "transparent",
              border: "none",
            }}
          >
            <span>Expand</span>
            <ChevronDown size={12.5} strokeWidth={2} aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={handleDismiss}
            aria-label="Dismiss setup progress card"
            title="Dismiss"
            className="rounded-full p-1 cursor-pointer transition spark-row-hover"
            style={{
              color: "var(--spark-text-meta)",
              background: "transparent",
              border: "none",
            }}
          >
            <X size={13.5} strokeWidth={1.85} />
          </button>
        </div>
      </section>
    );
  }

  if (loadingSnapshot && !snapshot && expanded) {
    return (
      <section
        aria-busy="true"
        aria-label="Loading workspace setup progress"
        className="spark-card p-4 sm:p-5 space-y-2.5"
      >
        <div className="skeleton-block h-4 w-48 rounded" />
        <div className="skeleton-block h-1.5 w-full rounded-full" />
      </section>
    );
  }

  if (
    !snapshot ||
    !summary ||
    !shouldShowClientOnboardingCard({
      isBrandAdmin: snapshot.isBrandAdmin,
      dismissed,
      doneCount: summary.doneCount,
      totalCount: summary.totalCount,
    })
  ) {
    if (!hasLiveProgram && snapshot && !snapshot.isBrandAdmin) {
      return <ClientWelcomeBanner brandName={brandName} hasLiveProgram={false} />;
    }
    return null;
  }

  return (
    <BrandOnboardingProgressView
      brandName={brandName}
      summary={summary}
      hasLiveProgram={hasLiveProgram}
      expanded={expanded}
      onToggleExpanded={() => setExpanded((v) => !v)}
      onDismiss={handleDismiss}
    />
  );
};

export default BrandOnboardingProgressCard;
