import React, { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { fetchQuery } from "relay-runtime";
import { useLazyLoadQuery, useMutation } from "react-relay/hooks";
import {
  ArrowUpDown,
  Check,
  Copy,
  Download,
  Plus,
  Search,
  SlidersHorizontal,
} from "lucide-react";
import environment from "@/api/relay/environment";
import SparkPageHeader from "@/shared/SparkPageHeader";
import ErrorBoundary from "@/components/ErrorBoundary";
import { PanelSkeleton } from "@/layout/PageSkeletons";
import { escapeCsvCell } from "@/lib/sparkChart";
import { downloadCsvFile } from "@/public/pitch/pitchCsvExport";
import { providerSubmitUrl } from "@/utils/publicHosts";

const SparkSheet = lazy(() => import("@/shared/SparkSheet"));
const LazySparkOverlay = lazy(() => import("@/shared/SparkOverlay"));
const LazySparkConfirm = lazy(() => import("@/shared/SparkConfirm"));
import {
  computeVisitMeterProgress,
  currentDateInTimezone,
  formatPilotCountdown,
  planBadgeMeta,
  subscriptionStatusBadge,
} from "./pilotHelpers";
import { InkSwitch } from "@/motion/InkSwitch";
import { LeafTabs } from "@/motion/LeafTabs";
import { PlanPickerCard, TideProgress } from "@/motion/PlanAndTideMoments";
import { PilotQueriesPlansAndBillingQuery } from "@/api/queries/PilotQueriesPlansAndBillingQuery";
import { PilotQueriesPreviewPlanChangeQuery } from "@/api/queries/PilotQueriesPreviewPlanChangeQuery";
import {
  PilotMutationsApproveVolumeBandMutation,
  PilotMutationsCancelSubscriptionMutation,
  PilotMutationsChangeSubscriptionPlanMutation,
  PilotMutationsCompleteTestCheckoutMutation,
  PilotMutationsCreatePortalSessionMutation,
  PilotMutationsCreateSubscriptionCheckoutMutation,
  PilotMutationsProvisionProPilotMutation,
  PilotMutationsReverseCanonicalVisitMutation,
  PilotMutationsRunBillingTestCheckMutation,
  PilotMutationsScheduleStandaloneVisitMutation,
} from "@/api/mutations/PilotPlansBillingMutations";
import type { PilotQueriesPlansAndBillingQuery as BillingQueryType } from "@/api/queries/__generated__/PilotQueriesPlansAndBillingQuery.graphql";
import type { PilotQueriesPreviewPlanChangeQuery as PreviewQueryType } from "@/api/queries/__generated__/PilotQueriesPreviewPlanChangeQuery.graphql";
import type { PilotMutationsCreateSubscriptionCheckoutMutation as CheckoutMutationType } from "@/api/mutations/__generated__/PilotMutationsCreateSubscriptionCheckoutMutation.graphql";
import type { PilotMutationsCompleteTestCheckoutMutation as CompleteTestMutationType } from "@/api/mutations/__generated__/PilotMutationsCompleteTestCheckoutMutation.graphql";
import type { PilotMutationsCreatePortalSessionMutation as PortalMutationType } from "@/api/mutations/__generated__/PilotMutationsCreatePortalSessionMutation.graphql";
import type { PilotMutationsChangeSubscriptionPlanMutation as ChangePlanMutationType } from "@/api/mutations/__generated__/PilotMutationsChangeSubscriptionPlanMutation.graphql";
import type { PilotMutationsCancelSubscriptionMutation as CancelSubMutationType } from "@/api/mutations/__generated__/PilotMutationsCancelSubscriptionMutation.graphql";
import type { PilotMutationsScheduleStandaloneVisitMutation as ScheduleVisitMutationType } from "@/api/mutations/__generated__/PilotMutationsScheduleStandaloneVisitMutation.graphql";
import type { PilotMutationsReverseCanonicalVisitMutation as ReverseVisitMutationType } from "@/api/mutations/__generated__/PilotMutationsReverseCanonicalVisitMutation.graphql";
import type { PilotMutationsApproveVolumeBandMutation as ApproveVolumeMutationType } from "@/api/mutations/__generated__/PilotMutationsApproveVolumeBandMutation.graphql";
import type { PilotMutationsProvisionProPilotMutation as ProvisionPilotMutationType } from "@/api/mutations/__generated__/PilotMutationsProvisionProPilotMutation.graphql";
import type { PilotMutationsRunBillingTestCheckMutation as RunBillingTestCheckMutationType } from "@/api/mutations/__generated__/PilotMutationsRunBillingTestCheckMutation.graphql";

const META = { color: "var(--spark-text-meta)" } as const;
const BORDER = { border: "1px solid var(--spark-border)" } as const;

type PreviewPayload = PreviewQueryType["response"]["previewSubscriptionPlanChange"];

const PlansAndBillingBody: React.FC<{
  fetchKey: number;
  bump: () => void;
}> = ({ fetchKey, bump }) => {
  const [searchParams, setSearchParams] = useSearchParams();
  const data = useLazyLoadQuery<BillingQueryType>(
    PilotQueriesPlansAndBillingQuery,
    {},
    {
      fetchPolicy: fetchKey > 0 ? "network-only" : "store-or-network",
      fetchKey,
    },
  );
  const ov = data.plansAndBillingOverview;
  const readiness = data.billingReadiness;
  const usage = ov.usage;
  const badge = planBadgeMeta(ov.effectivePlanCode);
  const statusBadge = subscriptionStatusBadge(ov.subscriptionStatus);
  const isUncapped =
    usage.effectiveVisitCap == null || usage.effectiveVisitCap <= 0;
  const currentPlanCodeLower = (ov.effectivePlanCode ?? "").toLowerCase();
  const isHigherTierPlan =
    isUncapped ||
    /managed|sow|enterprise|scale/.test(currentPlanCodeLower) ||
    /managed|sow|enterprise/.test(badge.label.toLowerCase());
  const planRank = (code: string): number => {
    const c = code.toLowerCase();
    if (c.includes("managed") || c.includes("sow") || c.includes("enterprise")) return 4;
    if (c.includes("scale")) return 3;
    if (c.includes("pro") || c.includes("pilot")) return 2;
    if (c.includes("core")) return 1;
    return 0;
  };
  const currentPlanRank = isUncapped
    ? 4
    : planRank(ov.effectivePlanCode ?? "");

  const meter = computeVisitMeterProgress({
    completedVisitsUsed: usage.completedVisitsUsed,
    effectiveVisitCap: usage.effectiveVisitCap,
    overageAgreementApproved: usage.overageAgreementApproved,
  });

  const [commitCheckout, startingCheckout] = useMutation<CheckoutMutationType>(
    PilotMutationsCreateSubscriptionCheckoutMutation,
  );
  const [commitCompleteTest, completingTest] =
    useMutation<CompleteTestMutationType>(
      PilotMutationsCompleteTestCheckoutMutation,
    );
  const [commitPortal, openingPortal] = useMutation<PortalMutationType>(
    PilotMutationsCreatePortalSessionMutation,
  );
  const [commitChangePlan, changingPlan] = useMutation<ChangePlanMutationType>(
    PilotMutationsChangeSubscriptionPlanMutation,
  );
  const [commitCancel, cancellingSub] = useMutation<CancelSubMutationType>(
    PilotMutationsCancelSubscriptionMutation,
  );
  const [commitSchedule, schedulingVisit] =
    useMutation<ScheduleVisitMutationType>(
      PilotMutationsScheduleStandaloneVisitMutation,
    );
  const [commitReverse, reversingVisit] = useMutation<ReverseVisitMutationType>(
    PilotMutationsReverseCanonicalVisitMutation,
  );
  const [commitVolume, savingVolume] = useMutation<ApproveVolumeMutationType>(
    PilotMutationsApproveVolumeBandMutation,
  );
  const [commitProvisionPilot, provisioningPilot] =
    useMutation<ProvisionPilotMutationType>(
      PilotMutationsProvisionProPilotMutation,
    );
  const [commitBillingTestCheck, runningBillingCheck] =
    useMutation<RunBillingTestCheckMutationType>(
      PilotMutationsRunBillingTestCheckMutation,
    );

  const [previewModal, setPreviewModal] = useState<PreviewPayload | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [termsChecked, setTermsChecked] = useState(false);

  // Disclosure drawers (SparkSheet) for standalone visit booking & billing controls
  const [scheduleSheetOpen, setScheduleSheetOpen] = useState(false);
  const [billingControlsOpen, setBillingControlsOpen] = useState(false);
  const wasScheduleOpenRef = useRef(false);
  const wasControlsOpenRef = useRef(false);

  // Schedule standalone visit state (shows live cap enforcement!)
  const [schedStore, setSchedStore] = useState("");
  const [schedCity, setSchedCity] = useState("");
  const [schedState, setSchedState] = useState("");
  const [schedDate, setSchedDate] = useState(() =>
    currentDateInTimezone(usage.businessTimezone),
  );
  const [mintedVisitLink, setMintedVisitLink] = useState<string | null>(null);

  // Volume band / overage consent state
  const [bandVisits, setBandVisits] = useState(
    String(usage.effectiveVisitCap ?? 100),
  );
  const [overageApproved, setOverageApproved] = useState(
    usage.overageAgreementApproved,
  );

  useEffect(() => {
    if (scheduleSheetOpen && !wasScheduleOpenRef.current) {
      setSchedDate(currentDateInTimezone(usage.businessTimezone));
    }
    wasScheduleOpenRef.current = scheduleSheetOpen;
  }, [scheduleSheetOpen, usage.businessTimezone]);

  useEffect(() => {
    if (billingControlsOpen && !wasControlsOpenRef.current) {
      setBandVisits(String(usage.effectiveVisitCap ?? 100));
      setOverageApproved(usage.overageAgreementApproved);
    }
    wasControlsOpenRef.current = billingControlsOpen;
  }, [
    billingControlsOpen,
    usage.effectiveVisitCap,
    usage.overageAgreementApproved,
  ]);

  // Cancel reason + destructive confirmations + ledger/webhook filters
  const [cancelReason, setCancelReason] = useState("");
  const [confirmCancelOpen, setConfirmCancelOpen] = useState(false);
  const [confirmReverseVisit, setConfirmReverseVisit] = useState<{
    visitUuid: string;
    storeLabel: string;
  } | null>(null);
  const [visitSearch, setVisitSearch] = useState("");
  const [visitSortKey, setVisitSortKey] = useState<
    "store" | "visitDate" | "completed" | "provider" | "sources" | "share"
  >("completed");
  const [visitSortDir, setVisitSortDir] = useState<"asc" | "desc">("desc");
  const [webhookFilter, setWebhookFilter] = useState<"all" | "failed">("all");
  const [planBriefCopied, setPlanBriefCopied] = useState(false);

  const filteredCountedVisits = useMemo(() => {
    const q = visitSearch.trim().toLowerCase();
    const list = q
      ? usage.countedVisits.filter((cv) =>
          `${cv.storeLabel} ${cv.providerName ?? ""} ${cv.visitDate} ${cv.completionLocalDate}`
            .toLowerCase()
            .includes(q),
        )
      : usage.countedVisits;
    const dir = visitSortDir === "asc" ? 1 : -1;
    return [...list].sort((a, b) => {
      let cmp = 0;
      if (visitSortKey === "store") {
        cmp = a.storeLabel.localeCompare(b.storeLabel);
      } else if (visitSortKey === "visitDate") {
        cmp = a.visitDate.localeCompare(b.visitDate);
      } else if (visitSortKey === "completed") {
        cmp = a.completionLocalDate.localeCompare(b.completionLocalDate);
      } else if (visitSortKey === "provider") {
        cmp = (a.providerName || "Internal Team").localeCompare(
          b.providerName || "Internal Team",
        );
      } else if (visitSortKey === "sources") {
        cmp = a.submissionCount - b.submissionCount;
      } else {
        cmp = Number(a.coBrandSharePct ?? 100) - Number(b.coBrandSharePct ?? 100);
      }
      return cmp !== 0 ? cmp * dir : a.storeLabel.localeCompare(b.storeLabel);
    });
  }, [usage.countedVisits, visitSearch, visitSortKey, visitSortDir]);

  const toggleVisitSort = (
    key: "store" | "visitDate" | "completed" | "provider" | "sources" | "share",
  ) => {
    if (visitSortKey === key) {
      setVisitSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setVisitSortKey(key);
      setVisitSortDir(key === "store" || key === "provider" ? "asc" : "desc");
    }
  };

  const totalVisitSources = useMemo(
    () =>
      filteredCountedVisits.reduce((sum, cv) => sum + cv.submissionCount, 0),
    [filteredCountedVisits],
  );

  const handleExportUsageCsv = () => {
    const headers = [
      "Store / Venue",
      "Visit Date",
      `Completed (${usage.businessTimezone})`,
      "Provider",
      "Deduplicated Sources",
      "Co-Brand Share (%)",
    ];
    const lines = [
      headers.map(escapeCsvCell).join(","),
      ...filteredCountedVisits.map((cv) =>
        [
          cv.storeLabel,
          cv.visitDate,
          cv.completionLocalDate,
          cv.providerName || "Internal Team",
          cv.submissionCount,
          cv.coBrandSharePct ?? 100,
        ]
          .map(escapeCsvCell)
          .join(","),
      ),
    ];
    downloadCsvFile(
      `spark-usage-ledger-${usage.monthKey}.csv`,
      `\uFEFF${lines.join("\n")}\n`,
    );
  };

  const handleCopyPlanBrief = async () => {
    const lines = [
      `Plan & Usage Brief: ${ov.planDisplayName} (${statusBadge.label})`,
      `Billing Period: ${usage.monthKey} (${usage.businessTimezone})`,
      `Visit Meter: ${meter.summaryLabel} (${meter.remainingLabel})`,
      `Breakdown: ${usage.completedVisitsUsed} completed · ${usage.inProgressOrPendingCount} in-progress · ${usage.historicalExcludedCount} historical excluded · ${usage.coBrandedVisitCount} co-branded`,
    ];
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      setPlanBriefCopied(true);
      window.setTimeout(() => setPlanBriefCopied(false), 2000);
    } catch {
      /* ignore */
    }
  };

  // Banner / error feedback
  const [banner, setBanner] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cadenceHorizon, setCadenceHorizon] = useState<"monthly" | "annual">(
    "monthly",
  );

  const urlTestSessionId = searchParams.get("test_checkout_session");
  const activeOpenCheckout =
    ov.openCheckouts.find((c) => c.status === "open") ?? null;
  const pendingTestSessionId =
    urlTestSessionId || activeOpenCheckout?.stripeSessionId || null;

  const openPlanChangeModal = async (targetPlanCode: string) => {
    setError(null);
    setBanner(null);
    setLoadingPreview(true);
    try {
      const res = await fetchQuery<PreviewQueryType>(
        environment,
        PilotQueriesPreviewPlanChangeQuery,
        { targetPlanCode },
        { fetchPolicy: "network-only" },
      ).toPromise();
      if (res?.previewSubscriptionPlanChange) {
        setTermsChecked(false);
        setPreviewModal(res.previewSubscriptionPlanChange);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoadingPreview(false);
    }
  };

  const handleConfirmPlanAction = () => {
    if (!previewModal) return;
    setError(null);
    const target = previewModal.targetPlanCode;

    // If workspace already has an active paid subscription and is changing tier or downgrading to Free
    const hasActivePaidSub =
      ov.subscriptionStatus === "active" &&
      (ov.effectivePlanCode === "core" || ov.effectivePlanCode === "pro");

    if (hasActivePaidSub || target === "free") {
      commitChangePlan({
        variables: {
          targetPlanCode: target,
          explicitTermsAccepted: termsChecked,
        },
        onCompleted: (res) => {
          const out = res.changeSubscriptionPlan;
          if (!out.ok) {
            setError(out.error || "Could not update subscription plan.");
            return;
          }
          setPreviewModal(null);
          setBanner(
            `Subscription updated (${out.status}). Historical monthly visit usage preserved.`,
          );
          bump();
        },
        onError: (err) => setError(err.message),
      });
      return;
    }

    commitCheckout({
      variables: {
        targetPlanCode: target,
        explicitTermsAccepted: termsChecked,
        idempotencyKey: `ui-chk-${ov.tenantUuid}-${target}-${usage.monthKey}`,
        successUrl: `${window.location.origin}/plans-billing?checkout=success`,
        cancelUrl: `${window.location.origin}/plans-billing?checkout=cancelled`,
      },
      onCompleted: (res) => {
        const out = res.createSubscriptionCheckout;
        if (!out.ok || !out.stripeSessionId) {
          setError(out.error || "Could not start Stripe Checkout session.");
          return;
        }
        setPreviewModal(null);
        if (ov.stripeConfiguredRemotely && out.checkoutUrl?.startsWith("https://checkout.stripe.com")) {
          window.location.assign(out.checkoutUrl);
          return;
        }
        setSearchParams({ test_checkout_session: out.stripeSessionId });
        setBanner(
          `Stripe Test Mode Checkout session (${out.stripeSessionId}) ready. Confirm below to dispatch the signed checkout.session.completed webhook.`,
        );
        bump();
      },
      onError: (err) => setError(err.message),
    });
  };

  const handleCompleteTestWebhook = (sessionId: string) => {
    setError(null);
    commitCompleteTest({
      variables: { stripeSessionId: sessionId },
      onCompleted: (res) => {
        const out = res.completeTestSubscriptionCheckout;
        if (!out.ok) {
          setError(out.error || "Could not complete test-mode checkout webhook.");
          return;
        }
        setSearchParams({});
        setBanner(
          `Verified Stripe Test Mode webhook processed (${out.status})! Workspace plan & visit allowance updated.`,
        );
        bump();
      },
      onError: (err) => setError(err.message),
    });
  };

  const handleOpenPortal = () => {
    setError(null);
    commitPortal({
      variables: { returnUrl: window.location.href },
      onCompleted: (res) => {
        const out = res.createSubscriptionPortalSession;
        if (!out.ok || !out.portalUrl) {
          setError(out.error || "Could not open Customer Billing Portal.");
          return;
        }
        if (out.portalUrl.startsWith("https://billing.stripe.com")) {
          window.location.assign(out.portalUrl);
        } else {
          setBanner(`Stripe Test Mode Customer Billing Portal session ready: ${out.portalUrl}`);
        }
      },
      onError: (err) => setError(err.message),
    });
  };

  const handleScheduleVisit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setMintedVisitLink(null);
    commitSchedule({
      variables: {
        storeName: schedStore.trim(),
        visitDate: schedDate,
        address: "",
        city: schedCity.trim(),
        stateCode: schedState.trim().toUpperCase(),
        notes: "Scheduled from Standalone Workspace",
      },
      onCompleted: (res) => {
        const out = res.scheduleStandaloneVisit;
        if (!out.ok) {
          setError(out.error || "Visit limit reached. Upgrade to book new visits.");
          return;
        }
        const link = out.status ? providerSubmitUrl(out.status) : null;
        setMintedVisitLink(link);
        setSchedStore("");
        setBanner(
          `Scheduled new visit${out.status ? ` (mobile recap link ${out.status})` : ""}.`,
        );
        bump();
      },
      onError: (err) => setError(err.message),
    });
  };

  const handleCancelAtPeriodEnd = () => {
    setError(null);
    commitCancel({
      variables: {
        immediate: false,
        reason: cancelReason.trim() || "Self-service cancellation from portal",
      },
      onCompleted: (res) => {
        const out = res.cancelSubscription;
        if (!out.ok) {
          setError(out.error || "Could not cancel subscription.");
          return;
        }
        setBanner(
          `Subscription set to cancel at period end (${out.targetUuid || "current period"}). Paid features remain active through your paid-through date.`,
        );
        bump();
      },
      onError: (err) => setError(err.message),
    });
  };

  const handleReverseVisit = (visitUuid: string) => {
    setError(null);
    commitReverse({
      variables: {
        visitUuid,
        newStatus: "cancelled",
        reason: "Reversed from monthly usage ledger",
      },
      onCompleted: (res) => {
        if (!res.reverseCanonicalVisit.ok) {
          setError(res.reverseCanonicalVisit.error || "Could not reverse visit.");
          return;
        }
        setBanner("Visit cancelled. Monthly visit meter updated.");
        bump();
      },
      onError: (err) => setError(err.message),
    });
  };

  const handleSaveVolumeBand = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const parsedBand = Number(bandVisits);
    commitVolume({
      variables: {
        agreedVolumeBandVisits: Number.isFinite(parsedBand) && parsedBand > 0 ? parsedBand : null,
        overageAgreementApproved: overageApproved,
        overageUnitPriceUsd: overageApproved ? "12.00" : null,
      },
      onCompleted: (res) => {
        if (!res.approveVolumeBandOrOverage.ok) {
          setError(res.approveVolumeBandOrOverage.error || "Could not update volume agreement.");
          return;
        }
        setBanner("Approved volume band / overage consent saved.");
        setBillingControlsOpen(false);
        bump();
      },
      onError: (err) => setError(err.message),
    });
  };

  const handleProvisionPilot = () => {
    setError(null);
    commitProvisionPilot({
      variables: {
        tenantUuid: ov.tenantUuid,
        pilotFeeUsd: "1500.00",
        durationDays: 60,
        includedVisitsMonthly: 100,
      },
      onCompleted: (res) => {
        if (!res.provisionProPilotWorkspace.ok) {
          setError(res.provisionProPilotWorkspace.error || "Could not provision Pro pilot.");
          return;
        }
        setBanner("Provisioned $1,500, 60-day Pro Pilot (100 visits/month, zero auto-renewal until buyer opt-in).");
        bump();
      },
      onError: (err) => setError(err.message),
    });
  };

  const handleRunBillingTestCheck = () => {
    setError(null);
    commitBillingTestCheck({
      variables: { tenantUuid: ov.tenantUuid },
      onCompleted: (res) => {
        const out = res.runBillingTestCheck;
        if (!out.ok) {
          setError(out.error || "Billing readiness test check failed.");
          return;
        }
        setBanner(out.summary || "Billing readiness test check passed.");
        bump();
      },
      onError: (err) => setError(err.message),
    });
  };

  const readinessFlags: Array<{ label: string; ok: boolean }> = readiness
    ? [
        { label: "Secret key", ok: readiness.secretKeyConfigured },
        { label: "Publishable key", ok: readiness.publishableKeyConfigured },
        { label: "Webhook secret", ok: readiness.webhookSecretConfigured },
        { label: "Core price", ok: readiness.corePriceConfigured },
        { label: "Pro price", ok: readiness.proPriceConfigured },
        { label: "Scale price", ok: readiness.scalePriceConfigured },
      ]
    : [];

  return (
    <div className="space-y-5 w-full">
      {/* Header */}
      <SparkPageHeader
        eyebrow={`${ov.planDisplayName} · ${statusBadge.label} · Stripe ${ov.stripeMode.toUpperCase()} Mode`}
        title="Plans, Visit Allowance & Recurring Billing"
        support={`${ov.billingSeparationNotice} Contributor and viewer seats are free.`}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <span
              className="px-2.5 py-0.5 rounded-full text-xs font-semibold mono"
              style={{ background: badge.bg, color: badge.fg }}
            >
              {ov.planDisplayName}
            </span>
            <button
              type="button"
              onClick={() => setScheduleSheetOpen(true)}
              className="px-3 py-2 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              style={{
                background: "var(--pilot-cta-bg)",
                color: "var(--pilot-cta-fg)",
              }}
            >
              <Plus size={13} strokeWidth={1.75} />
              Schedule visit
            </button>
            <button
              type="button"
              onClick={() => void handleCopyPlanBrief()}
              className="spark-btn-ghost !px-3 !py-2 !text-xs font-semibold"
            >
              {planBriefCopied ? (
                <Check size={13} strokeWidth={1.75} />
              ) : (
                <Copy size={13} strokeWidth={1.75} />
              )}
              {planBriefCopied ? "Brief copied" : "Copy plan & usage brief"}
            </button>
            <Link
              to="/onboarding"
              className="spark-btn-ghost !px-3.5 !py-2 !text-xs font-semibold"
            >
              Setup checklist
            </Link>
            {ov.canManageBilling ? (
              <button
                type="button"
                disabled={openingPortal}
                onClick={handleOpenPortal}
                className="spark-btn-ghost !px-3.5 !py-2 !text-xs font-semibold"
              >
                {openingPortal ? "Opening…" : "Stripe Billing Portal ↗"}
              </button>
            ) : null}
          </div>
        }
      />

      {/* Ignite-admin Stripe readiness diagnostics (boolean flags only) */}
      {ov.isIgniteAdmin && readiness ? (
        <section className="spark-card p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p
                className="text-xs font-semibold"
                style={{ color: "var(--spark-text-secondary)" }}
              >
                Admin billing readiness &amp; test mode
              </p>
              <p className="text-sm mt-1 max-w-3xl" style={META}>
                Client-facing Plans & Billing stays hidden
                {readiness.clientBillingHidden
                  ? " (CLIENT_BILLING_LAUNCHED=false)."
                  : "."}{" "}
                Stripe {readiness.billingMode.toUpperCase()} · webhook{" "}
                <span className="mono text-[11px]">
                  {readiness.webhookEndpointUrl}
                </span>
              </p>
            </div>
            <button
              type="button"
              disabled={runningBillingCheck || readiness.billingMode !== "test"}
              onClick={handleRunBillingTestCheck}
              className="px-3.5 py-2 rounded-lg text-xs font-bold"
              style={{
                background: "var(--pilot-cta-bg)",
                color: "var(--pilot-cta-fg)",
              }}
            >
              {runningBillingCheck
                ? "Running check…"
                : "Run Test-Mode Billing Check"}
            </button>
          </div>

          <div className="flex flex-wrap gap-2">
            {readinessFlags.map((flag) => (
              <span
                key={flag.label}
                className="px-2.5 py-1 rounded-full text-[11px] font-semibold mono"
                style={{
                  background: flag.ok
                    ? "var(--pilot-ok-bg)"
                    : "var(--pilot-danger-bg)",
                  color: flag.ok
                    ? "var(--pilot-ok-fg)"
                    : "var(--pilot-danger-fg)",
                  border: flag.ok
                    ? "1px solid var(--pilot-ok-border)"
                    : "1px solid var(--pilot-danger-border)",
                }}
              >
                {flag.label}: {flag.ok ? "configured" : "missing"}
              </span>
            ))}
            <span
              className="px-2.5 py-1 rounded-full text-[11px] font-semibold mono"
              style={{
                background: readiness.testSimulationActive
                  ? "var(--pilot-neutral-bg)"
                  : "var(--pilot-ok-bg)",
                color: readiness.testSimulationActive
                  ? "var(--pilot-neutral-fg)"
                  : "var(--pilot-ok-fg)",
              }}
            >
              {readiness.testSimulationActive
                ? "Local test simulator"
                : "Remote Stripe test API"}
            </span>
          </div>

          <div className="grid gap-2 md:grid-cols-3 text-xs" style={META}>
            <div>
              Recent webhooks (30d):{" "}
              <strong style={{ color: "var(--spark-text)" }}>
                {readiness.recentWebhookCount}
              </strong>
            </div>
            <div>
              Failed:{" "}
              <strong style={{ color: "var(--spark-text)" }}>
                {readiness.failedWebhookCount}
              </strong>
            </div>
            <div>
              Last:{" "}
              <strong style={{ color: "var(--spark-text)" }}>
                {readiness.lastWebhookEventType || "—"}
                {readiness.lastWebhookStatus
                  ? ` (${readiness.lastWebhookStatus})`
                  : ""}
              </strong>
            </div>
          </div>

          {readiness.recentWebhooks.length > 0 ? (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-xs font-semibold">Webhook deliveries</span>
                <LeafTabs
                  size="sm"
                  ariaLabel="Filter webhook deliveries"
                  value={webhookFilter}
                  onChange={setWebhookFilter}
                  options={[
                    { key: "all", label: "All", count: readiness.recentWebhooks.length },
                    { key: "failed", label: "Failed", count: readiness.failedWebhookCount },
                  ]}
                />
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr style={META}>
                      <th className="py-1.5 pr-3 font-semibold">Event</th>
                      <th className="py-1.5 pr-3 font-semibold">Status</th>
                      <th className="py-1.5 pr-3 font-semibold">When</th>
                    </tr>
                  </thead>
                  <tbody>
                    {readiness.recentWebhooks
                      .filter((ev) =>
                        webhookFilter === "failed"
                          ? ev.processingStatus.toLowerCase().includes("fail") ||
                            ev.processingStatus.toLowerCase().includes("error")
                          : true,
                      )
                      .slice(0, 10)
                      .map((ev) => (
                        <tr
                          key={ev.stripeEventId}
                          style={{ borderTop: "1px solid var(--spark-border)" }}
                        >
                          <td className="py-1.5 pr-3 mono">{ev.eventType}</td>
                          <td className="py-1.5 pr-3">{ev.processingStatus}</td>
                          <td className="py-1.5 pr-3" style={META}>
                            {ev.processedAt.slice(0, 19).replace("T", " ")}
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : null}
        </section>
      ) : null}

      {/* Pilot / Payment Failure / Paid-Through Alerts */}
      {ov.isPilot ? (
        <section
          className="rounded-xl p-4 flex flex-wrap items-center justify-between gap-3"
          style={{
            background: "var(--pilot-ok-bg)",
            border: "1px solid var(--pilot-ok-border)",
          }}
        >
          <div>
            <p className="text-xs font-semibold" style={{ color: "var(--pilot-ok-fg)" }}>
              Active $1,500 · 60-day Pro pilot
            </p>
            <p className="text-sm font-medium mt-0.5">
              {formatPilotCountdown(ov.pilotEndsAt)} · Includes 100 completed visits/month & full Pro cost, finance, POS, and store action workflows.
            </p>
            <p className="text-xs mt-0.5" style={META}>
              No automatic recurring charges will start when your pilot ends unless a brand admin explicitly confirms a recurring plan below.
            </p>
          </div>
        </section>
      ) : null}

      {ov.hasPaymentFailure ? (
        <section
          className="rounded-xl p-4 space-y-1"
          style={{
            background: "var(--pilot-danger-bg)",
            border: "1px solid var(--pilot-danger-border)",
          }}
        >
          <p className="text-xs font-semibold" style={{ color: "var(--pilot-danger-fg)" }}>
            Renewal payment action required
          </p>
          <p className="text-sm font-medium">
            {ov.paymentFailureMessage || "Your latest subscription renewal payment failed."}
          </p>
          <p className="text-xs" style={META}>
            Your historical visits, recaps, and in-progress fieldwork remain safe and accessible. Update your payment method in the Stripe Billing Portal.
          </p>
        </section>
      ) : null}

      {ov.cancelAtPeriodEnd && ov.paidThroughAt ? (
        <section
          className="rounded-xl p-4"
          style={{
            background: "var(--pilot-warn-bg)",
            border: "1px solid var(--pilot-warn-border)",
          }}
        >
          <p className="text-xs font-semibold" style={{ color: "var(--pilot-warn-fg)" }}>
            Scheduled cancellation · access preserved
          </p>
          <p className="text-sm mt-0.5">
            Your workspace retains full <strong>{ov.planDisplayName}</strong> features through{" "}
            <strong className="mono">{ov.paidThroughAt.slice(0, 10)}</strong>, then transitions cleanly to the Free tier (5 visits/month) with all historical data preserved.
          </p>
        </section>
      ) : null}

      {/* Open Stripe Test Mode Checkout Confirmation Banner */}
      {pendingTestSessionId && ov.stripeMode === "test" && ov.canManageBilling ? (
        <section
          className="rounded-xl p-5 flex flex-wrap items-center justify-between gap-4"
          style={{
            background: "var(--pilot-info-bg)",
            border: "1px solid var(--pilot-info-border)",
          }}
        >
          <div>
            <p className="text-xs font-semibold" style={{ color: "var(--pilot-info-fg)" }}>
              Stripe test checkout ready (<span className="mono">{pendingTestSessionId}</span>)
            </p>
            <p className="text-sm mt-1">
              {activeOpenCheckout?.effectiveSummary ||
                "Click Confirm Test Payment to dispatch a signed HMAC checkout.session.completed webhook and activate your plan."}
            </p>
          </div>
          <button
            type="button"
            disabled={completingTest}
            onClick={() => handleCompleteTestWebhook(pendingTestSessionId)}
            className="px-4 py-2.5 rounded-lg text-xs font-bold"
            style={{ background: "var(--pilot-cta-bg)", color: "var(--pilot-cta-fg)" }}
          >
            {completingTest ? "Verifying Webhook…" : "Confirm Test Payment (Signed Webhook) →"}
          </button>
        </section>
      ) : null}

      {banner ? (
        <div
          className="rounded-xl px-4 py-3 text-xs font-medium"
          style={{
            background: "var(--pilot-ok-bg)",
            color: "var(--pilot-ok-fg)",
            border: "1px solid var(--pilot-ok-border)",
          }}
        >
          {banner}
        </div>
      ) : null}
      {error ? (
        <div
          className="rounded-xl px-4 py-3 text-xs font-medium"
          style={{
            background: "var(--pilot-danger-bg)",
            color: "var(--pilot-danger-fg)",
            border: "1px solid var(--pilot-danger-border)",
          }}
        >
          {error}
        </div>
      ) : null}

      {/* Monthly Canonical Visit Meter */}
      <section className="spark-card p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs font-medium m-0" style={META}>
              Monthly visit meter · {usage.monthKey} ({usage.businessTimezone})
            </p>
            <h2 className="display text-xl font-bold mt-1 mb-0">
              {meter.summaryLabel}
            </h2>
            <p className="text-xs mt-0.5 mb-0" style={META}>
              {meter.remainingLabel}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span
              className="px-3 py-1 rounded-full text-xs font-semibold mono"
              style={{
                background: "var(--pilot-ok-bg)",
                color: "var(--pilot-ok-fg)",
                border: "1px solid var(--pilot-ok-border)",
              }}
            >
              In-progress fieldwork is never blocked at cap
            </span>
            {ov.canManageBilling ? (
              <button
                type="button"
                onClick={() => setBillingControlsOpen(true)}
                className="spark-btn-ghost !px-3 !py-1.5 !text-xs font-semibold"
              >
                <SlidersHorizontal size={13} strokeWidth={1.75} aria-hidden />
                Billing controls
              </button>
            ) : null}
          </div>
        </div>

        {isUncapped ? (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] mono">
              <span
                className="px-2 py-0.5 rounded-full font-semibold"
                style={{
                  background: "var(--pilot-ok-bg)",
                  color: "var(--pilot-ok-fg)",
                }}
              >
                In progress
              </span>
              <span
                className="tab-num font-semibold"
                style={{ color: "var(--spark-text-meta)" }}
              >
                No visit cap
              </span>
            </div>
            <div
              role="status"
              aria-label="Monthly visits are uncapped under your contracted plan"
              className="w-full rounded-full overflow-hidden"
              style={{
                height: 12,
                background: "var(--pilot-meter-track, var(--spark-surface-2))",
              }}
            >
              <div
                className="h-full rounded-full"
                style={{
                  width: "100%",
                  background:
                    "color-mix(in srgb, var(--pilot-meter-ok) 32%, transparent)",
                }}
              />
            </div>
          </div>
        ) : (
          <TideProgress
            percent={meter.percent}
            barColor={meter.barColor}
            showPercentBadge
            ariaLabel="Monthly canonical visit meter"
          />
        )}

        {mintedVisitLink ? (
          <div
            className="rounded-lg px-3.5 py-2.5 text-xs mono"
            style={{
              background: "var(--pilot-ok-bg)",
              color: "var(--pilot-ok-fg)",
              border: "1px solid var(--pilot-ok-border)",
            }}
          >
            Mobile recap link minted: {mintedVisitLink}
          </div>
        ) : null}
      </section>

      {/* Fused Visit Usage KPI Band */}
      <div className="spark-kpi-band">
        <div
          className="grid grid-cols-2 md:grid-cols-4 gap-px"
          style={{ background: "var(--spark-hairline, var(--spark-border))" }}
        >
          <div className="px-4 py-3.5" style={{ background: "var(--spark-surface)" }}>
            <p className="text-xs font-medium m-0" style={META}>
              Canonical completed
            </p>
            <p className="display text-xl font-bold tab-num mt-1 mb-0">
              {usage.completedVisitsUsed}
            </p>
          </div>
          <div className="px-4 py-3.5" style={{ background: "var(--spark-surface)" }}>
            <p className="text-xs font-medium m-0" style={META}>
              In-progress / pending review
            </p>
            <p className="display text-xl font-bold tab-num mt-1 mb-0">
              {usage.inProgressOrPendingCount}
            </p>
          </div>
          <div className="px-4 py-3.5" style={{ background: "var(--spark-surface)" }}>
            <p className="text-xs font-medium m-0" style={META}>
              Historical backfill (excluded)
            </p>
            <p className="display text-xl font-bold tab-num mt-1 mb-0">
              {usage.historicalExcludedCount}
            </p>
          </div>
          <div className="px-4 py-3.5" style={{ background: "var(--spark-surface)" }}>
            <p className="text-xs font-medium m-0" style={META}>
              Co-branded visits
            </p>
            <p className="display text-xl font-bold tab-num mt-1 mb-0">
              {usage.coBrandedVisitCount}
            </p>
          </div>
        </div>
      </div>

      {/* Counted Visit Usage Ledger */}
      {usage.countedVisits.length > 0 ? (
        <section className="spark-card overflow-hidden">
          <div
            className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-2.5"
            style={{ borderBottom: "1px solid var(--spark-hairline, var(--spark-border))" }}
          >
            <div>
              <h3 className="display text-sm font-semibold m-0">
                Counted Visit Ledger · {usage.monthKey}
              </h3>
              <p className="text-xs m-0 mt-0.5" style={META}>
                Deduplicated canonical visits counted toward your monthly allowance
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search
                  size={13}
                  strokeWidth={1.75}
                  aria-hidden="true"
                  className="absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  style={META}
                />
                <input
                  type="search"
                  value={visitSearch}
                  onChange={(e) => setVisitSearch(e.target.value)}
                  placeholder="Search store or provider…"
                  aria-label="Filter billable visit ledger"
                  className="spark-input rounded-lg pl-8 pr-3 py-1.5 text-xs min-w-[200px]"
                />
              </div>
              <button
                type="button"
                onClick={handleExportUsageCsv}
                className="spark-btn-ghost !px-3 !py-1.5 !text-xs font-semibold"
              >
                <Download size={13} strokeWidth={1.75} />
                Export usage ledger CSV
              </button>
            </div>
          </div>
          <div className="overflow-x-auto max-h-[380px]">
            <table className="w-full text-left text-xs">
              <thead
                className="sticky top-0 z-10"
                style={{
                  background: "var(--spark-surface-subtle, var(--spark-surface))",
                  borderBottom: "1px solid var(--spark-border)",
                }}
              >
                <tr style={META}>
                  {(
                    [
                      ["store", "Store / Venue"],
                      ["visitDate", "Visit Date"],
                      ["completed", `Completed (${usage.businessTimezone})`],
                      ["provider", "Provider"],
                      ["sources", "Deduplicated Sources"],
                      ["share", "Co-Brand Share"],
                    ] as const
                  ).map(([colKey, lbl], idx) => (
                    <th
                      key={colKey}
                      className={`py-2.5 pr-3 ${idx === 0 ? "pl-5" : ""}`}
                      aria-sort={
                        visitSortKey === colKey
                          ? visitSortDir === "asc"
                            ? "ascending"
                            : "descending"
                          : "none"
                      }
                    >
                      <button
                        type="button"
                        onClick={() => toggleVisitSort(colKey)}
                        className="inline-flex items-center gap-1 cursor-pointer font-semibold"
                      >
                        {lbl}
                        <ArrowUpDown size={11} strokeWidth={1.75} />
                      </button>
                    </th>
                  ))}
                  <th className="py-2.5 pr-5 text-right font-semibold">Adjustment</th>
                </tr>
              </thead>
              <tbody>
                {filteredCountedVisits.map((cv) => (
                  <tr
                    key={cv.visitUuid}
                    style={{ borderBottom: "1px solid var(--spark-hairline)" }}
                  >
                    <td className="py-2.5 pl-5 pr-3 font-medium">{cv.storeLabel}</td>
                    <td className="py-2.5 pr-3 mono tab-num">{cv.visitDate}</td>
                    <td className="py-2.5 pr-3 mono tab-num">{cv.completionLocalDate}</td>
                    <td className="py-2.5 pr-3">{cv.providerName || "Internal Team"}</td>
                    <td className="py-2.5 pr-3 mono tab-num">
                      {cv.submissionCount} source{cv.submissionCount === 1 ? "" : "s"} → 1 visit
                    </td>
                    <td className="py-2.5 pr-3 mono tab-num">
                      {cv.coBrandSharePct ? `${cv.coBrandSharePct}%` : "100%"}
                    </td>
                    <td className="py-2.5 pr-5 text-right">
                      {ov.canManageBilling ? (
                        <button
                          type="button"
                          disabled={reversingVisit}
                          onClick={() =>
                            setConfirmReverseVisit({
                              visitUuid: cv.visitUuid,
                              storeLabel: cv.storeLabel,
                            })
                          }
                          className="text-[11px] underline opacity-75 hover:opacity-100 cursor-pointer"
                        >
                          Reverse
                        </button>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot
                className="sticky bottom-0"
                style={{
                  background: "var(--spark-surface)",
                  borderTop: "1px solid var(--spark-border)",
                }}
              >
                <tr className="font-semibold">
                  <td colSpan={4} className="py-2.5 pl-5 pr-3">
                    {filteredCountedVisits.length} counted{" "}
                    {filteredCountedVisits.length === 1 ? "visit" : "visits"} shown
                  </td>
                  <td className="py-2.5 pr-3 mono tab-num">
                    {totalVisitSources} total sources
                  </td>
                  <td colSpan={2} className="py-2.5 pr-5 text-right mono" style={META}>
                    Period {usage.monthKey}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </section>
      ) : null}

      {/* Plan Comparison Cards */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-xs font-medium" style={META}>
              Monthly tiers · configurable volume bands
            </p>
            <h2 className="display text-xl font-bold mt-1">
              Compare Spark Software Plans
            </h2>
          </div>
          <LeafTabs
            ariaLabel="Plan price horizon"
            value={cadenceHorizon}
            onChange={setCadenceHorizon}
            options={[
              { key: "monthly", label: "Monthly rate" },
              { key: "annual", label: "12-mo run rate" },
            ]}
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {ov.availablePlans.map((plan) => {
            const isCurrent = plan.isCurrent;
            const monthlyUsd = Number(plan.monthlyPriceUsd);
            const shownPrice =
              cadenceHorizon === "annual" ? monthlyUsd * 12 : monthlyUsd;
            return (
              <PlanPickerCard
                key={plan.planCode}
                selected={isCurrent}
                title={plan.displayName}
                badge={
                  isCurrent ? (
                    <span
                      className="px-2 py-0.5 rounded-full text-[11px] font-bold mono"
                      style={{
                        background: "var(--pilot-cta-bg)",
                        color: "var(--pilot-cta-fg)",
                      }}
                    >
                      CURRENT
                    </span>
                  ) : null
                }
                footer={
                  isCurrent ? (
                    <button
                      type="button"
                      disabled
                      className="w-full py-2 rounded-lg text-xs font-bold opacity-60"
                      style={BORDER}
                    >
                      Active Plan
                    </button>
                  ) : plan.isQuoteOnly ? (
                    <a
                      href="mailto:growth@igniteproductions.co?subject=Spark%20Scale%20Plan%20Quote"
                      className="block text-center w-full py-2 rounded-lg text-xs font-bold"
                      style={BORDER}
                    >
                      Request Scale Quote →
                    </a>
                  ) : isHigherTierPlan && planRank(plan.planCode) < currentPlanRank ? (
                    <p
                      className="text-[11px] text-center py-2 m-0 font-medium"
                      style={META}
                    >
                      {isUncapped ? "Included in Managed SOW" : `Included in ${badge.label}`}
                    </p>
                  ) : ov.canManageBilling ? (
                    <button
                      type="button"
                      disabled={loadingPreview}
                      onClick={() => void openPlanChangeModal(plan.planCode)}
                      className="w-full py-2 rounded-lg text-xs font-bold transition-opacity hover:opacity-90 cursor-pointer"
                      style={{
                        background: "var(--pilot-cta-bg)",
                        color: "var(--pilot-cta-fg)",
                      }}
                    >
                      {!isHigherTierPlan && monthlyUsd > Number(ov.monthlyPriceUsd)
                        ? `Upgrade to ${plan.displayName} →`
                        : `Switch to ${plan.displayName}`}
                    </button>
                  ) : (
                    <p className="text-[11px] text-center" style={META}>
                      Ask a Brand Admin to change plan
                    </p>
                  )
                }
              >
                <div>
                  <span className="display text-2xl font-bold mono tab-num">
                    {plan.isQuoteOnly ? "From " : ""}$
                    {shownPrice.toLocaleString("en-US")}
                  </span>
                  <span className="text-xs ml-1" style={META}>
                    {cadenceHorizon === "annual"
                      ? "/ yr (billed monthly)"
                      : "/ month"}
                  </span>
                  <p
                    className="text-xs font-semibold mono mt-1"
                    style={{ color: "var(--pilot-ok-fg)" }}
                  >
                    {plan.includedCompletedVisits != null
                      ? `${plan.includedCompletedVisits} completed visits / mo`
                      : "Contracted SOW visits"}
                  </p>
                </div>

                <p className="text-xs" style={META}>
                  {plan.tagline}
                </p>

                <ul
                  className="space-y-1.5 text-xs pt-2"
                  style={{ borderTop: "1px solid var(--spark-border)" }}
                >
                  <li>
                    • Operating providers:{" "}
                    <strong>{plan.maxOperatingProviders ?? "Unlimited"}</strong>
                  </li>
                  <li>
                    • Active programs:{" "}
                    <strong>{plan.maxActivePrograms ?? "Unlimited"}</strong>
                  </li>
                  <li>
                    • Ongoing agency CSV imports:{" "}
                    <strong>{plan.allowsProviderCsvImports ? "Included" : "—"}</strong>
                  </li>
                  <li>
                    • Store recommendations & exports:{" "}
                    <strong>{plan.allowsStoreRecommendations ? "Included" : "—"}</strong>
                  </li>
                  <li>
                    • POS lift & ROI:{" "}
                    <strong>
                      {plan.allowsRetailerPosMeasurement
                        ? plan.maxPosRetailers != null
                          ? `Up to ${plan.maxPosRetailers} retailer${plan.maxPosRetailers === 1 ? "" : "s"}`
                          : "Multi-retailer"
                        : "—"}
                    </strong>
                  </li>
                  <li>
                    • Demo costs, Finance queue & Rebook/Hold/Restock:{" "}
                    <strong>{plan.allowsBrandCostTracking ? "Included" : "—"}</strong>
                  </li>
                </ul>
              </PlanPickerCard>
            );
          })}
        </div>
      </section>

      {/* Compact Volume Band & Billing Controls Summary Bar */}
      {ov.canManageBilling ? (
        <section className="spark-card px-5 py-4 flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5 min-w-0">
            <p className="text-xs font-semibold m-0">
              Volume band, overage consent &amp; subscription controls
            </p>
            <p className="text-xs m-0" style={META}>
              Agreed monthly band:{" "}
              <strong className="mono" style={{ color: "var(--spark-text)" }}>
                {usage.effectiveVisitCap ?? "Contracted"} visits
              </strong>{" "}
              · Metered overage:{" "}
              <strong style={{ color: "var(--spark-text)" }}>
                {usage.overageAgreementApproved ? "Approved ($12/visit)" : "Disabled"}
              </strong>
              {ov.cancelAtPeriodEnd && ov.paidThroughAt
                ? ` · Cancels ${ov.paidThroughAt.slice(0, 10)}`
                : ""}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setBillingControlsOpen(true)}
            className="spark-btn-ghost !px-3.5 !py-2 !text-xs font-semibold"
          >
            <SlidersHorizontal size={13} strokeWidth={1.75} aria-hidden />
            Manage billing settings
          </button>
        </section>
      ) : null}

      {/* Schedule Standalone Visit Drawer (lazy-mounted on demand) */}
      {scheduleSheetOpen ? (
        <Suspense fallback={null}>
          <SparkSheet
            open={scheduleSheetOpen}
            onOpenChange={setScheduleSheetOpen}
            side="right"
            eyebrow={`Monthly Visit Meter · ${usage.monthKey}`}
            title="Schedule standalone visit"
            dismissDisabled={schedulingVisit}
          >
            <form onSubmit={handleScheduleVisit} className="space-y-4 text-xs">
              <p className="m-0" style={META}>
                Book a standalone retail visit directly into your canonical usage ledger and mint a mobile field recap link.
              </p>

              <label className="block space-y-1">
                <span className="font-medium">Store / Venue *</span>
                <input
                  type="text"
                  required
                  value={schedStore}
                  onChange={(e) => setSchedStore(e.target.value)}
                  placeholder="e.g., FreshMart #108"
                  className="spark-input w-full rounded-lg px-3 py-2 text-xs"
                />
              </label>

              <div className="grid grid-cols-3 gap-2">
                <label className="col-span-2 block space-y-1">
                  <span className="font-medium">City</span>
                  <input
                    type="text"
                    value={schedCity}
                    onChange={(e) => setSchedCity(e.target.value)}
                    placeholder="Austin"
                    className="spark-input w-full rounded-lg px-3 py-2 text-xs"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="font-medium">State</span>
                  <input
                    type="text"
                    value={schedState}
                    onChange={(e) => setSchedState(e.target.value)}
                    maxLength={2}
                    placeholder="TX"
                    className="spark-input w-full rounded-lg px-3 py-2 text-xs uppercase"
                  />
                </label>
              </div>

              <label className="block space-y-1">
                <span className="font-medium">Visit date</span>
                <input
                  type="date"
                  value={schedDate}
                  onClick={(e) => {
                    try {
                      e.currentTarget.showPicker?.();
                    } catch {
                      /* ignore browser picker restrictions */
                    }
                  }}
                  onChange={(e) => setSchedDate(e.target.value)}
                  className="spark-input w-full rounded-lg px-3 py-2 text-xs"
                />
              </label>

              {mintedVisitLink ? (
                <div
                  className="rounded-lg p-3 mono text-xs break-all"
                  style={{
                    background: "var(--pilot-ok-bg)",
                    color: "var(--pilot-ok-fg)",
                    border: "1px solid var(--pilot-ok-border)",
                  }}
                >
                  Mobile recap link minted: {mintedVisitLink}
                </div>
              ) : null}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setScheduleSheetOpen(false)}
                  className="spark-btn-ghost !px-3.5 !py-2 !text-xs font-semibold"
                >
                  Close
                </button>
                <button
                  type="submit"
                  disabled={schedulingVisit}
                  className="px-4 py-2 rounded-lg text-xs font-bold cursor-pointer disabled:opacity-50"
                  style={{
                    background: "var(--pilot-cta-bg)",
                    color: "var(--pilot-cta-fg)",
                  }}
                >
                  {schedulingVisit ? "Booking…" : "Schedule visit →"}
                </button>
              </div>
            </form>
          </SparkSheet>
        </Suspense>
      ) : null}

      {/* Billing & Volume Controls Drawer (lazy-mounted on demand) */}
      {ov.canManageBilling && billingControlsOpen ? (
        <Suspense fallback={null}>
          <SparkSheet
            open={billingControlsOpen}
            onOpenChange={setBillingControlsOpen}
            side="right"
            eyebrow={`${ov.planDisplayName} · ${statusBadge.label}`}
            title="Volume band & billing controls"
            dismissDisabled={savingVolume || cancellingSub || provisioningPilot}
          >
            <div className="space-y-6 text-xs">
              <form onSubmit={handleSaveVolumeBand} className="space-y-3">
                <div>
                  <p className="text-xs font-semibold m-0" style={META}>
                    Explicit volume band &amp; overage consent
                  </p>
                  <h3 className="display text-base font-bold mt-1 mb-0">
                    Never charged overages without explicit approval
                  </h3>
                </div>
                <label className="block space-y-1">
                  <span style={META}>Agreed monthly visit band</span>
                  <input
                    type="number"
                    min={5}
                    value={bandVisits}
                    onChange={(e) => setBandVisits(e.target.value)}
                    className="spark-input block w-40 rounded-lg px-3 py-2 text-xs mono"
                  />
                </label>
                <InkSwitch
                  checked={overageApproved}
                  onChange={setOverageApproved}
                  className="text-xs"
                  label="Approve $12/visit metered overage above band"
                />
                <div>
                  <button
                    type="submit"
                    disabled={savingVolume}
                    className="spark-btn-ghost !px-3.5 !py-2 !text-xs font-semibold disabled:opacity-50"
                  >
                    {savingVolume ? "Saving…" : "Save volume preferences"}
                  </button>
                </div>
              </form>

              <div
                className="pt-5 space-y-3"
                style={{ borderTop: "1px solid var(--spark-border)" }}
              >
                <p className="text-xs font-semibold m-0" style={META}>
                  Cancellation &amp; pilot controls
                </p>
                {ov.effectivePlanCode !== "free" &&
                !ov.isManagedSow &&
                !ov.cancelAtPeriodEnd ? (
                  <div className="space-y-2.5">
                    <p className="m-0" style={META}>
                      Cancelling stops future renewals while preserving paid features through the end of your current billing period.
                    </p>
                    <input
                      type="text"
                      value={cancelReason}
                      onChange={(e) => setCancelReason(e.target.value)}
                      placeholder="Reason for cancelling (optional)"
                      className="spark-input w-full rounded-lg px-3 py-2 text-xs"
                    />
                    <button
                      type="button"
                      disabled={cancellingSub}
                      onClick={() => setConfirmCancelOpen(true)}
                      className="px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer"
                      style={{
                        background: "var(--pilot-danger-bg)",
                        color: "var(--pilot-danger-fg)",
                        border: "1px solid var(--pilot-danger-border)",
                      }}
                    >
                      Cancel at period end
                    </button>
                  </div>
                ) : (
                  <p className="m-0" style={META}>
                    {ov.isManagedSow
                      ? "Managed SOW workspaces preserve contracted Ignite SOW entitlements."
                      : ov.cancelAtPeriodEnd
                        ? `Cancellation scheduled. Paid access continues through ${ov.paidThroughAt?.slice(0, 10) || "period end"}.`
                        : "You are on the $0 Free plan. No recurring charges."}
                  </p>
                )}

                {ov.isIgniteAdmin ? (
                  <div
                    className="pt-4 space-y-2"
                    style={{ borderTop: "1px solid var(--spark-border)" }}
                  >
                    <p className="text-xs mono m-0" style={META}>
                      Ignite Staff · Provision $1,500 / 60-Day Pro Pilot
                    </p>
                    <button
                      type="button"
                      disabled={provisioningPilot}
                      onClick={handleProvisionPilot}
                      className="px-3.5 py-2 rounded-lg text-xs font-bold cursor-pointer"
                      style={{
                        background: "var(--pilot-cta-bg)",
                        color: "var(--pilot-cta-fg)",
                      }}
                    >
                      Provision 60-day Pro Pilot
                    </button>
                  </div>
                ) : null}
              </div>
            </div>
          </SparkSheet>
        </Suspense>
      ) : null}

      {/* Destructive confirmation dialogs */}
      {confirmReverseVisit ? (
        <Suspense fallback={null}>
          <LazySparkConfirm
            kicker="Visit meter adjustment"
            title={`Reverse counted visit at ${confirmReverseVisit.storeLabel}?`}
            body="This marks the canonical visit cancelled and reduces your monthly completed visit meter by 1."
            tone="danger"
            confirmLabel="Reverse visit"
            busy={reversingVisit}
            onConfirm={() => {
              const uuid = confirmReverseVisit.visitUuid;
              setConfirmReverseVisit(null);
              handleReverseVisit(uuid);
            }}
            onCancel={() => setConfirmReverseVisit(null)}
          />
        </Suspense>
      ) : null}

      {confirmCancelOpen ? (
        <Suspense fallback={null}>
          <LazySparkConfirm
            kicker="Subscription cancellation"
            title="Cancel subscription at period end?"
            body="Future renewals will stop while your workspace keeps full paid features through the end of the current billing cycle."
            tone="danger"
            confirmLabel="Confirm cancel at period end"
            busy={cancellingSub}
            onConfirm={() => {
              setConfirmCancelOpen(false);
              handleCancelAtPeriodEnd();
            }}
            onCancel={() => setConfirmCancelOpen(false)}
          />
        </Suspense>
      ) : null}

      {/* Pre-Confirmation Disclosure Modal */}
      {previewModal ? (
        <Suspense fallback={null}>
          <LazySparkOverlay
            open
            onClose={() => setPreviewModal(null)}
            saving={startingCheckout || changingPlan}
            size="md"
            label="Confirm Plan and Billing Terms"
          >
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <p
                className="text-xs font-semibold"
                style={{ color: "var(--pilot-ok-fg)" }}
              >
                Confirm plan &amp; billing terms
              </p>
              <button
                type="button"
                disabled={startingCheckout || changingPlan}
                onClick={() => setPreviewModal(null)}
                className="text-xs hover:opacity-100 opacity-80 disabled:opacity-40"
                style={META}
              >
                Close ✕
              </button>
            </div>

            <h3 className="display text-xl font-bold">
              {previewModal.targetDisplayName} · ${previewModal.monthlyPriceUsd}/month
            </h3>

            <div
              className="rounded-xl p-3.5 space-y-1.5 text-xs"
              style={{
                background: "var(--spark-surface-2)",
                border: "1px solid var(--spark-border)",
              }}
            >
              <p>
                <span style={META}>Charge today:</span>{" "}
                <strong className="mono">${previewModal.chargeTodayUsd} USD</strong>
              </p>
              <p>
                <span style={META}>Monthly allowance:</span>{" "}
                <strong className="mono">{previewModal.includedVisits} canonical completed visits/month</strong>
              </p>
              <p>
                <span style={META}>Effective timing:</span>{" "}
                <strong>{previewModal.effectiveDateLabel}</strong>
              </p>
              <p className="pt-1" style={{ color: "var(--spark-text-secondary)" }}>
                {previewModal.disclosure}
              </p>
            </div>

            <label className="flex items-start gap-2.5 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={termsChecked}
                onChange={(e) => setTermsChecked(e.target.checked)}
                className="mt-0.5"
                style={{ accentColor: "var(--pilot-control-accent)" }}
              />
              <span>
                I confirm the recurring software subscription terms, effective date, and monthly visit allowance above.
              </span>
            </label>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={startingCheckout || changingPlan}
                onClick={() => setPreviewModal(null)}
                className="px-4 py-2 rounded-lg text-xs font-semibold disabled:opacity-40"
                style={BORDER}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!termsChecked || startingCheckout || changingPlan}
                onClick={handleConfirmPlanAction}
                className="px-4 py-2 rounded-lg text-xs font-bold disabled:opacity-50"
                style={{
                  background: "var(--pilot-cta-bg)",
                  color: "var(--pilot-cta-fg)",
                }}
              >
                {startingCheckout || changingPlan
                  ? "Processing…"
                  : `Confirm ${previewModal.targetDisplayName} →`}
              </button>
            </div>
          </div>
          </LazySparkOverlay>
        </Suspense>
      ) : null}
    </div>
  );
};

export const PlansAndBillingPage: React.FC = () => {
  const [fetchKey, setFetchKey] = useState(0);
  return (
    <ErrorBoundary>
      <Suspense fallback={<PanelSkeleton label="Loading plans, visit meter & billing" />}>
        <PlansAndBillingBody
          fetchKey={fetchKey}
          bump={() => setFetchKey((k) => k + 1)}
        />
      </Suspense>
    </ErrorBoundary>
  );
};

export default PlansAndBillingPage;
