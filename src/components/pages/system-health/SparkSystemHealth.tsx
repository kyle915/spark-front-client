import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router";
import { RefreshCw } from "lucide-react";
import Layout from "@/layout/Layout";
import { PanelSkeleton } from "@/layout/PageSkeletons";
import LeafTabs from "@/motion/LeafTabs";
import SparkPageHeader from "@/shared/SparkPageHeader";
import {
  fetchAdminAiTelemetry,
  runAdminAiDiagnostic,
  type AdminAiChatQuality,
  type AdminAiDiagnosticResult,
  type AdminAiTelemetrySnapshot,
  type AdminAiThumbsDownCluster,
  type AiTelemetryWindowHours,
} from "@/components/settings/adminAiTelemetryClient";
import {
  fetchSystemOpsSummary,
  type SystemOpsSummary,
} from "@/components/pages/clients/adminOpsClient";
import SparkGhostButton from "@/shared/SparkGhostButton";
import { postGql } from "@/api/httpClient";

/**
 * System Health — Ignite-admin observability. Surfaces the backend error
 * monitor (digest.BackendErrorEvent, which also captures silent email/push
 * delivery failures) + the running revision, so problems are visible in the
 * app instead of only in the throttled alert email.
 *
 * Backed by the Spark schema `systemHealth` query (admin-gated server-side;
 * non-admins get null). Raw postGql — same pattern as NotificationBell /
 * BaActivationPanel, no Relay codegen.
 */

type ErrorRow = {
  signature: string;
  message: string;
  location: string;
  count: number;
  firstSeen: string;
  lastSeen: string;
};
type CronRow = {
  name: string;
  lastRunAt: string | null;
  lastOk: boolean;
  lastStatus: number;
  runCount: number;
  hoursSince: number | null;
};
type CheckinIssueSummaryRow = {
  kind: string;
  label: string;
  count24h: number;
  count72h: number;
};
type CheckinIssueRow = {
  id: string;
  createdAt: string;
  kind: string;
  label: string;
  detail: string;
  code: string;
  tenantName: string;
  tenantSlug: string;
  eventUuid: string | null;
  eventName: string;
};
type AiTelemetryRow = {
  key: string;
  calls: number;
  errors: number;
  fallbacks: number;
  inputTokens: number;
  cachedTokens: number;
  outputTokens: number;
  cacheHitRatePct: number;
  spendUsd: number;
};
type AiTelemetry = {
  windowHours: number;
  calls: number;
  errors: number;
  fallbacks: number;
  flexCalls: number;
  flexFallbacks: number;
  flexSharePct: number;
  inputTokens: number;
  cachedTokens: number;
  outputTokens: number;
  reasoningTokens: number;
  cacheHitRatePct: number;
  avgLatencyMs: number;
  dailySpendUsd: number;
  dailyCapUsd: number;
  capExceeded: boolean;
  promptCacheRetention: string;
  storeDisabled: boolean;
  byFeature: AiTelemetryRow[];
  byModel: AiTelemetryRow[];
  byTenant: AiTelemetryRow[];
};
type SuppressedEmailRow = {
  email: string;
  eventType: string;
  reason: string;
  bounceType: string;
  suppressedAt: string;
  svixId: string;
};
type EmailDeliveryConfigHealth = {
  resendApiConfigured: boolean;
  resendWebhookConfigured: boolean;
  posInboundSecretConfigured: boolean;
  suppressedCount: number;
};
type Health = {
  serverTime: string;
  gitSha: string;
  revision: string;
  databaseOk: boolean;
  errors24h: number;
  errors7d: number;
  distinctSignatures: number;
  recentErrors: ErrorRow[];
  cronRuns: CronRow[];
  checkinIssues24h?: number;
  checkinIssues72h?: number;
  checkinIssueSummary?: CheckinIssueSummaryRow[];
  recentCheckinIssues?: CheckinIssueRow[];
  aiTelemetry?: AiTelemetry | null;
};

const QUERY = `query SystemHealth {
  systemHealth {
    serverTime gitSha revision databaseOk
    errors24h errors7d distinctSignatures
    recentErrors { signature message location count firstSeen lastSeen }
    cronRuns { name lastRunAt lastOk lastStatus runCount hoursSince }
    checkinIssues24h checkinIssues72h
    checkinIssueSummary { kind label count24h count72h }
    recentCheckinIssues { id createdAt kind label detail code tenantName tenantSlug eventUuid eventName }
    aiTelemetry {
      windowHours calls errors fallbacks flexCalls flexFallbacks flexSharePct
      inputTokens cachedTokens outputTokens reasoningTokens cacheHitRatePct
      avgLatencyMs dailySpendUsd dailyCapUsd capExceeded
      promptCacheRetention storeDisabled
      byFeature { key calls errors fallbacks inputTokens cachedTokens outputTokens cacheHitRatePct spendUsd }
      byModel { key calls errors fallbacks inputTokens cachedTokens outputTokens cacheHitRatePct spendUsd }
      byTenant { key calls errors fallbacks inputTokens cachedTokens outputTokens cacheHitRatePct spendUsd }
    }
  }
}`;

const EMAIL_DELIVERY_QUERY = `query EmailDeliveryHealth {
  emailDeliveryConfigHealth {
    resendApiConfigured
    resendWebhookConfigured
    posInboundSecretConfigured
    suppressedCount
  }
  suppressedEmails(limit: 50) {
    email
    eventType
    reason
    bounceType
    suppressedAt
    svixId
  }
}`;

const UNSUPPRESS_MUTATION = `mutation UnsuppressEmail($email: String!) {
  unsuppressEmail(email: $email) {
    success
    message
    email
  }
}`;

const fmt = (iso: string): string => {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? iso
    : d.toLocaleString(undefined, {
        month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
      });
};

const fmtAgo = (hours: number | null): string => {
  if (hours == null) return "never run";
  if (hours < 1) return "just now";
  if (hours < 24) return `${Math.round(hours)}h ago`;
  return `${Math.round(hours / 24)}d ago`;
};

type SystemHealthTab = "overview" | "crons" | "checkin" | "ai";
const VALID_TABS: readonly SystemHealthTab[] = ["overview", "crons", "checkin", "ai"];

const fmtUsd = (n: number): string =>
  `$${n < 0.01 && n > 0 ? n.toFixed(4) : n.toFixed(2)}`;

const fmtTok = (n: number): string =>
  n >= 1_000_000
    ? `${(n / 1_000_000).toFixed(2)}M`
    : n >= 1_000
      ? `${(n / 1_000).toFixed(1)}k`
      : String(n);

const normalizeCluster = (
  item: string | AdminAiThumbsDownCluster,
): { label: string; count: number | null } => {
  if (typeof item === "string") return { label: item, count: null };
  return {
    label: item.label || item.cluster || item.topic || item.reason || "Unspecified",
    count: typeof item.count === "number" && Number.isFinite(item.count) ? item.count : null,
  };
};

const KpiCell: React.FC<{
  label: string;
  value: string;
  subline?: ReactNode;
  tone?: string;
  className?: string;
}> = ({ label, value, subline, tone, className = "" }) => (
  <div
    className={`px-4 py-3.5 min-w-0 ${className}`.trim()}
    style={{ background: "var(--spark-surface)" }}
  >
    <p
      className="text-xs font-medium m-0"
      style={{ color: "var(--spark-text-meta)" }}
    >
      {label}
    </p>
    <p
      className="display tab-num text-xl font-bold mt-1 mb-0 truncate"
      style={{ color: tone ?? "var(--spark-text)", letterSpacing: "-0.02em" }}
    >
      {value}
    </p>
    {subline ? (
      <p
        className="text-xs mt-1 mb-0 truncate"
        style={{ color: "var(--spark-text-meta)" }}
      >
        {subline}
      </p>
    ) : null}
  </div>
);

const Inner: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const [health, setHealth] = useState<Health | null>(null);
  const [emailConfig, setEmailConfig] = useState<EmailDeliveryConfigHealth | null>(null);
  const [suppressed, setSuppressed] = useState<SuppressedEmailRow[]>([]);
  const [unsuppressing, setUnsuppressing] = useState<string | null>(null);
  const [emailActionNote, setEmailActionNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorQuery, setErrorQuery] = useState("");
  const [issueKindFilter, setIssueKindFilter] = useState<string>("all");
  const [aiTab, setAiTab] = useState<"feature" | "model" | "tenant">("feature");
  const [aiWindowHours, setAiWindowHours] = useState<AiTelemetryWindowHours>(24);
  const [aiWindowData, setAiWindowData] = useState<AdminAiTelemetrySnapshot | null>(null);
  const [aiWindowLoading, setAiWindowLoading] = useState(false);
  const [aiDiag, setAiDiag] = useState<AdminAiDiagnosticResult | null>(null);
  const [aiDiagLoading, setAiDiagLoading] = useState(false);
  const [aiDiagError, setAiDiagError] = useState<string | null>(null);
  const [opsSummary, setOpsSummary] = useState<SystemOpsSummary | null>(null);

  const rawTab = searchParams.get("tab");
  const activeTab: SystemHealthTab =
    rawTab && (VALID_TABS as readonly string[]).includes(rawTab)
      ? (rawTab as SystemHealthTab)
      : "overview";

  const handleTabChange = useCallback(
    (next: SystemHealthTab) => {
      const nextParams = new URLSearchParams(searchParams);
      if (next === "overview") nextParams.delete("tab");
      else nextParams.set("tab", next);
      setSearchParams(nextParams, { replace: true });
    },
    [searchParams, setSearchParams],
  );

  const handleSelectAiWindow = useCallback(async (nextHours: AiTelemetryWindowHours) => {
    setAiWindowHours(nextHours);
    if (nextHours === 24) {
      setAiWindowData(null);
      return;
    }
    setAiWindowLoading(true);
    try {
      const snap = await fetchAdminAiTelemetry(nextHours);
      setAiWindowData(snap);
    } catch {
      /* keep prior telemetry visible on transient error */
    } finally {
      setAiWindowLoading(false);
    }
  }, []);

  const handleRunAiDiagnostic = useCallback(async () => {
    setAiDiagLoading(true);
    setAiDiagError(null);
    try {
      const result = await runAdminAiDiagnostic();
      setAiDiag(result);
    } catch (err) {
      setAiDiagError(err instanceof Error ? err.message : "Live AI test failed.");
    } finally {
      setAiDiagLoading(false);
    }
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    setEmailActionNote(null);
    try {
      const [data, deliveryData, opsData] = await Promise.all([
        postGql<{ systemHealth: Health | null }>(QUERY),
        postGql<{
          emailDeliveryConfigHealth: EmailDeliveryConfigHealth;
          suppressedEmails: SuppressedEmailRow[];
        }>(EMAIL_DELIVERY_QUERY).catch(() => null),
        fetchSystemOpsSummary().catch(() => null),
      ]);
      setHealth(data.systemHealth);
      setOpsSummary(opsData);
      if (deliveryData) {
        setEmailConfig(deliveryData.emailDeliveryConfigHealth);
        setSuppressed(deliveryData.suppressedEmails);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, []);

  const handleUnsuppress = useCallback(async (email: string) => {
    setUnsuppressing(email);
    setEmailActionNote(null);
    try {
      const res = await postGql<{
        unsuppressEmail: { success: boolean; message: string; email: string };
      }>(UNSUPPRESS_MUTATION, { email });
      if (res.unsuppressEmail.success) {
        setSuppressed((prev) =>
          prev.filter((r) => r.email.toLowerCase() !== email.toLowerCase()),
        );
        setEmailConfig((prev) =>
          prev ? { ...prev, suppressedCount: Math.max(0, prev.suppressedCount - 1) } : prev,
        );
        setEmailActionNote(`Re-enabled mail delivery for ${res.unsuppressEmail.email}.`);
      } else {
        setEmailActionNote(res.unsuppressEmail.message || "Could not unsuppress email.");
      }
    } catch (err) {
      setEmailActionNote(err instanceof Error ? err.message : String(err));
    } finally {
      setUnsuppressing(null);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const errTone = (n: number) =>
    n > 0 ? "var(--spark-orange)" : "var(--spark-ok-ink)";

  const totalCrons = health?.cronRuns.length ?? 0;
  const healthyCrons = useMemo(
    () => (health?.cronRuns ?? []).filter((c) => c.lastOk).length,
    [health?.cronRuns],
  );
  const failingCrons = totalCrons - healthyCrons;
  const suppressedBadgeCount = Math.max(
    suppressed.length,
    emailConfig?.suppressedCount ?? 0,
  );
  const checkinIssues24h = health?.checkinIssues24h ?? 0;
  const checkinIssues72h = health?.checkinIssues72h ?? 0;
  const checkinBadgeCount =
    checkinIssues24h > 0 ? checkinIssues24h : checkinIssues72h;

  const sectionTabs = useMemo(
    () =>
      [
        {
          key: "overview" as const,
          label: "Overview & errors",
          count: health && health.errors24h > 0 ? health.errors24h : null,
        },
        {
          key: "crons" as const,
          label: "Crons & email",
          count: suppressedBadgeCount > 0 ? suppressedBadgeCount : null,
        },
        {
          key: "checkin" as const,
          label: "Check-in signals",
          count: checkinBadgeCount > 0 ? checkinBadgeCount : null,
        },
        {
          key: "ai" as const,
          label: "AI telemetry",
          count:
            health?.aiTelemetry && health.aiTelemetry.errors > 0
              ? health.aiTelemetry.errors
              : null,
        },
      ] as const,
    [health, suppressedBadgeCount, checkinBadgeCount],
  );

  const distanceWarningCount = useMemo(() => {
    const fromSummary = (health?.checkinIssueSummary ?? []).find(
      (s) => s.kind === "geofence_prompt",
    );
    if (fromSummary) return fromSummary.count72h;
    return (health?.recentCheckinIssues ?? []).filter(
      (row) => row.kind === "geofence_prompt",
    ).length;
  }, [health?.checkinIssueSummary, health?.recentCheckinIssues]);

  const issueKindOptions = useMemo(() => {
    const summary = (health?.checkinIssueSummary ?? []).filter(
      (s) => s.kind !== "geofence_prompt",
    );
    return [
      { key: "all", label: "All", count: checkinIssues72h },
      ...summary.map((s) => ({
        key: s.kind,
        label: s.label,
        count: s.count72h,
      })),
    ];
  }, [health?.checkinIssueSummary, checkinIssues72h]);

  const aiWindowOptions = useMemo(
    () =>
      [
        { key: "24" as const, label: "24h" },
        { key: "168" as const, label: "7d" },
        { key: "720" as const, label: "30d" },
      ] as const,
    [],
  );

  const activeAi =
    health?.aiTelemetry
      ? aiWindowHours !== 24 && aiWindowData
        ? aiWindowData
        : health.aiTelemetry
      : null;

  const aiBreakdownOptions = useMemo(
    () =>
      [
        {
          key: "feature" as const,
          label: "Feature",
          count: activeAi?.byFeature.length ?? 0,
        },
        {
          key: "model" as const,
          label: "Model",
          count: activeAi?.byModel.length ?? 0,
        },
        {
          key: "tenant" as const,
          label: "Brand",
          count: activeAi?.byTenant.length ?? 0,
        },
      ] as const,
    [activeAi?.byFeature.length, activeAi?.byModel.length, activeAi?.byTenant.length],
  );

  const topAiCapPct =
    health?.aiTelemetry && health.aiTelemetry.dailyCapUsd > 0
      ? Math.min(
          100,
          Math.round(
            (health.aiTelemetry.dailySpendUsd / health.aiTelemetry.dailyCapUsd) * 100,
          ),
        )
      : 0;

  const configuredWebhooks = emailConfig
    ? [
        emailConfig.resendApiConfigured,
        emailConfig.resendWebhookConfigured,
        emailConfig.posInboundSecretConfigured,
      ].filter(Boolean).length
    : null;

  const filteredRecentErrors = useMemo(() => {
    const all = health?.recentErrors ?? [];
    const q = errorQuery.trim().toLowerCase();
    if (!q) return all;
    return all.filter(
      (r) =>
        r.signature.toLowerCase().includes(q) ||
        r.location.toLowerCase().includes(q) ||
        r.message.toLowerCase().includes(q),
    );
  }, [health?.recentErrors, errorQuery]);

  const isLocalOrDevBuild =
    !health?.revision ||
    health.revision.toLowerCase() === "local" ||
    health.revision.toLowerCase() === "dev" ||
    health.revision.toLowerCase().startsWith("dev-");

  return (
    <div className="space-y-5 w-full">
      <SparkPageHeader
        eyebrow="System"
        title="System health"
        support={
          isLocalOrDevBuild
            ? "Backend errors, webhook/email delivery status, and the active dev/local build."
            : "Backend errors, webhook/email delivery status, and the running server build."
        }
        className="sm:flex-nowrap"
        action={
          <SparkGhostButton
            onClick={() => void load()}
            disabled={loading}
            className="shrink-0 whitespace-nowrap"
          >
            <RefreshCw
              size={14}
              strokeWidth={1.75}
              className={loading ? "animate-spin" : ""}
              aria-hidden="true"
            />
            Refresh
          </SparkGhostButton>
        }
      />

      {loading ? (
        <PanelSkeleton label="Loading system health" />
      ) : error ? (
        <div className="spark-studio-banner is-warn">
          <span>Couldn't load system health: {error}</span>
        </div>
      ) : !health ? (
        <div className="spark-card p-6 text-sm" style={{ color: "var(--spark-text-meta)" }}>
          Not available for this account.
        </div>
      ) : (
        <>
          {/* Unified 5-cell cockpit summary band (5 equal on lg+, balanced 3+2 on sm/md) */}
          <div className="spark-kpi-band">
            <div
              className="grid grid-cols-2 sm:grid-cols-6 lg:grid-cols-5 gap-px"
              style={{ background: "var(--spark-hairline, var(--spark-border))" }}
            >
              <KpiCell
                label="DB & build"
                value={health.databaseOk ? "OK" : "DOWN"}
                tone={health.databaseOk ? "var(--spark-ok-ink)" : "var(--spark-orange)"}
                className="sm:col-span-2 lg:col-span-1"
                subline={
                  <span
                    className="block whitespace-normal break-words leading-snug"
                    title={`${health.gitSha} · ${health.revision} · ${fmt(health.serverTime)}`}
                  >
                    <span className="mono">{health.gitSha}</span> · {health.revision}
                    <br />
                    {fmt(health.serverTime)}
                  </span>
                }
              />
              <KpiCell
                label="24h errors"
                value={health.errors24h.toLocaleString()}
                tone={errTone(health.errors24h)}
                className="sm:col-span-2 lg:col-span-1"
                subline={
                  <span className="tab-num">
                    {health.distinctSignatures} distinct · {health.errors7d} in 7d
                  </span>
                }
              />
              <KpiCell
                label="Cron heartbeats"
                value={`${healthyCrons}/${totalCrons} OK`}
                tone={
                  failingCrons > 0
                    ? "var(--spark-orange)"
                    : healthyCrons > 0
                      ? "var(--spark-ok-ink)"
                      : undefined
                }
                className="sm:col-span-2 lg:col-span-1"
                subline={
                  totalCrons === 0
                    ? "No heartbeats yet"
                    : failingCrons === 0
                      ? "All schedules healthy"
                      : `${failingCrons} needing attention`
                }
              />
              <KpiCell
                label="Check-in signals"
                value={checkinIssues24h.toLocaleString()}
                tone={errTone(checkinIssues24h)}
                className="sm:col-span-3 lg:col-span-1"
                subline={<span className="tab-num">{checkinIssues72h} in last 72h</span>}
              />
              <KpiCell
                label="Daily AI spend"
                value={
                  health.aiTelemetry
                    ? `${fmtUsd(health.aiTelemetry.dailySpendUsd)} / ${fmtUsd(health.aiTelemetry.dailyCapUsd)}`
                    : "—"
                }
                tone={
                  health.aiTelemetry?.capExceeded
                    ? "var(--spark-orange)"
                    : undefined
                }
                subline={
                  health.aiTelemetry ? (
                    <span className="tab-num">{topAiCapPct}% of daily cap</span>
                  ) : (
                    "Telemetry unavailable"
                  )
                }
                className="col-span-2 sm:col-span-3 lg:col-span-1"
              />
            </div>
          </div>

          {/* 4-tab cockpit navigation synced to ?tab= */}
          <LeafTabs<SystemHealthTab>
            ariaLabel="System health sections"
            value={activeTab}
            onChange={handleTabChange}
            className="self-start flex-wrap"
            options={sectionTabs}
          />

          {activeTab === "overview" ? (
            <div className="space-y-6">
              {/* Quick status summary */}
              <div className="spark-card overflow-hidden">
                <div
                  className="px-4 py-3 flex flex-wrap items-center justify-between gap-2"
                  style={{ borderBottom: "1px solid var(--spark-border)" }}
                >
                  <h2 className="text-sm font-semibold m-0" style={{ color: "var(--spark-text)" }}>
                    Operational snapshot
                  </h2>
                  <span className="text-xs tab-num" style={{ color: "var(--spark-text-meta)" }}>
                    <span className="mono">{health.gitSha}</span> · {health.revision} · as of {fmt(health.serverTime)}
                  </span>
                </div>
                <div className="divide-y divide-spark-hairline">
                  <div className="px-4 py-3 flex items-center justify-between gap-3 text-sm">
                    <div className="min-w-0 flex-1">
                      <span className="font-medium">Automations &amp; email delivery</span>
                      <p className="text-xs m-0 mt-0.5 tab-num" style={{ color: "var(--spark-text-meta)" }}>
                        {healthyCrons}/{totalCrons} crons OK
                        {configuredWebhooks !== null ? ` · ${configuredWebhooks}/3 mail secrets configured` : ""}
                        {` · ${suppressedBadgeCount} suppressed address${suppressedBadgeCount === 1 ? "" : "es"}`}
                      </p>
                    </div>
                    <button
                      type="button"
                      className="spark-btn-ghost text-xs !px-3 !py-1.5 shrink-0 whitespace-nowrap ml-auto"
                      onClick={() => handleTabChange("crons")}
                    >
                      Inspect crons &amp; email
                    </button>
                  </div>
                  <div className="px-4 py-3 flex items-center justify-between gap-3 text-sm">
                    <div className="min-w-0 flex-1">
                      <span className="font-medium">Field check-in signals</span>
                      <p className="text-xs m-0 mt-0.5 tab-num" style={{ color: "var(--spark-text-meta)" }}>
                        {checkinIssues24h} in last 24h · {checkinIssues72h} in last 72h across BA phone uploads, GPS, and crashes
                      </p>
                    </div>
                    <button
                      type="button"
                      className="spark-btn-ghost text-xs !px-3 !py-1.5 shrink-0 whitespace-nowrap ml-auto"
                      onClick={() => handleTabChange("checkin")}
                    >
                      View signals
                    </button>
                  </div>
                  <div className="px-4 py-3 flex items-center justify-between gap-3 text-sm">
                    <div className="min-w-0 flex-1">
                      <span className="font-medium">AI spend &amp; reliability</span>
                      <p className="text-xs m-0 mt-0.5 tab-num" style={{ color: "var(--spark-text-meta)" }}>
                        {health.aiTelemetry
                          ? `${fmtUsd(health.aiTelemetry.dailySpendUsd)} of ${fmtUsd(health.aiTelemetry.dailyCapUsd)} daily cap (${topAiCapPct}%) · ${health.aiTelemetry.cacheHitRatePct.toFixed(1)}% cache hit · ${health.aiTelemetry.errors} errors`
                          : "AI telemetry is not available in this environment."}
                      </p>
                    </div>
                    <button
                      type="button"
                      className="spark-btn-ghost text-xs !px-3 !py-1.5 shrink-0 whitespace-nowrap ml-auto"
                      onClick={() => handleTabChange("ai")}
                    >
                      Open AI telemetry
                    </button>
                  </div>
                  {opsSummary ? (
                    <>
                      <div className="px-4 py-3 flex items-center justify-between gap-3 text-sm">
                        <div className="min-w-0 flex-1">
                          <span className="font-medium">Vision photo tagging queue</span>
                          <p className="text-xs m-0 mt-0.5 tab-num" style={{ color: "var(--spark-text-meta)" }}>
                            {opsSummary.photoLibrary.tagged.toLocaleString()} tagged · {opsSummary.photoLibrary.excluded.toLocaleString()} excluded ·{" "}
                            <span
                              style={{
                                color:
                                  opsSummary.photoLibrary.unreadable > 0
                                    ? "var(--spark-orange)"
                                    : undefined,
                              }}
                            >
                              {opsSummary.photoLibrary.unreadable.toLocaleString()} unreadable / quarantined
                            </span>
                          </p>
                        </div>
                        <Link
                          to="/photos"
                          className="spark-btn-ghost text-xs !px-3 !py-1.5 shrink-0 whitespace-nowrap ml-auto"
                        >
                          Open photos
                        </Link>
                      </div>
                      <div className="px-4 py-3 flex items-center justify-between gap-3 text-sm">
                        <div className="min-w-0 flex-1">
                          <span className="font-medium">Cross-tenant ops queue</span>
                          <p className="text-xs m-0 mt-0.5 tab-num" style={{ color: "var(--spark-text-meta)" }}>
                            {opsSummary.opsQueue.brandsWithPending} brands waiting · {opsSummary.opsQueue.approvals} approvals ({opsSummary.opsQueue.overdueApprovals72h} overdue) · {opsSummary.opsQueue.recaps} recaps ({opsSummary.opsQueue.overdueRecaps24h} overdue) · {opsSummary.opsQueue.walkups} walk-ups · {opsSummary.opsQueue.receipts} receipts
                          </p>
                        </div>
                        <Link
                          to="/approvals"
                          className="spark-btn-ghost text-xs !px-3 !py-1.5 shrink-0 whitespace-nowrap ml-auto"
                        >
                          Review queue
                        </Link>
                      </div>
                    </>
                  ) : null}
                </div>
              </div>

              {/* Recent errors */}
              <div>
                <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
                  <div className="flex flex-wrap items-baseline gap-3 min-w-0">
                    <h2 className="display text-xl font-bold" style={{ letterSpacing: "-0.02em" }}>
                      Recent errors
                    </h2>
                    <span className="text-xs tab-num" style={{ color: "var(--spark-text-meta)" }}>
                      {errorQuery.trim()
                        ? `Showing ${filteredRecentErrors.length} of ${health.recentErrors.length} signatures`
                        : "Most recent 25 signatures · throttled to one alert email per signature per hour."}
                    </span>
                  </div>
                  {health.recentErrors.length > 0 ? (
                    <input
                      type="search"
                      value={errorQuery}
                      onChange={(e) => setErrorQuery(e.target.value)}
                      placeholder="Filter errors…"
                      aria-label="Filter recent backend errors"
                      className="spark-input text-xs px-3 py-1.5 rounded-xl w-full sm:w-56"
                    />
                  ) : null}
                </div>
                <div className="spark-card overflow-hidden">
                  {health.recentErrors.length === 0 ? (
                    <div className="p-6 text-sm" style={{ color: "var(--spark-ok-ink)" }}>
                      No backend errors recorded. All clear.
                    </div>
                  ) : filteredRecentErrors.length === 0 ? (
                    <div className="p-6 text-sm flex flex-wrap items-center gap-3" style={{ color: "var(--spark-text-meta)" }}>
                      <span>No errors match &ldquo;{errorQuery.trim()}&rdquo;.</span>
                      <button
                        type="button"
                        onClick={() => setErrorQuery("")}
                        className="underline font-semibold cursor-pointer bg-transparent border-0 p-0"
                        style={{ color: "var(--spark-text)" }}
                      >
                        Clear filter
                      </button>
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm" style={{ minWidth: 800 }}>
                        <thead style={{ background: "var(--spark-surface-2)", borderBottom: "1px solid var(--spark-border)" }}>
                          <tr className="text-left mono" style={{ fontSize: 12, letterSpacing: "0.1em", color: "var(--spark-text-meta)" }}>
                            <th className="px-4 py-3">SIGNATURE</th>
                            <th className="px-4 py-3">COUNT</th>
                            <th className="px-4 py-3">LAST SEEN</th>
                            <th className="px-4 py-3">MESSAGE</th>
                          </tr>
                        </thead>
                        <tbody>
                          {filteredRecentErrors.map((r) => (
                            <tr key={r.signature} style={{ borderBottom: "1px solid var(--spark-border)" }}>
                              <td className="px-4 py-3">
                                <div className="mono text-xs">{r.signature}</div>
                                <div className="text-xs mt-0.5" style={{ color: "var(--spark-text-meta)" }}>
                                  {r.location}
                                </div>
                              </td>
                              <td className="px-4 py-3 tab-num">
                                <span className="chip chip-gold">×{r.count}</span>
                              </td>
                              <td className="px-4 py-3 whitespace-nowrap tab-num">{fmt(r.lastSeen)}</td>
                              <td className="px-4 py-3">
                                <div className="text-xs" style={{ color: "var(--spark-text-secondary)", maxWidth: 420 }}>
                                  {r.message}
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            </div>
          ) : null}

          {activeTab === "crons" ? (
            <div className="space-y-6">
              <div>
                <div className="flex flex-wrap items-baseline gap-3 mb-3">
                  <h2 className="display text-xl font-bold" style={{ letterSpacing: "-0.02em" }}>
                    Automations
                  </h2>
                  <span className="text-xs" style={{ color: "var(--spark-text-meta)" }}>
                    Every internal cron stamps a heartbeat when it fires — this is
                    the thing that was invisible when the scheduler silently died.
                  </span>
                </div>
                <div className="spark-card overflow-hidden">
                  {health.cronRuns.length === 0 ? (
                    <div className="p-6 text-sm" style={{ color: "var(--spark-text-meta)" }}>
                      No cron has fired yet. Heartbeats appear here the first time
                      each scheduled job runs.
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm" style={{ minWidth: 640 }}>
                        <thead style={{ background: "var(--spark-surface-2)", borderBottom: "1px solid var(--spark-border)" }}>
                          <tr className="text-left mono" style={{ fontSize: 12, letterSpacing: "0.1em", color: "var(--spark-text-meta)" }}>
                            <th className="px-4 py-3">AUTOMATION</th>
                            <th className="px-4 py-3">STATUS</th>
                            <th className="px-4 py-3">LAST RUN</th>
                            <th className="px-4 py-3">RUNS</th>
                          </tr>
                        </thead>
                        <tbody>
                          {[...health.cronRuns]
                            .sort((a, b) => (b.hoursSince ?? 1e9) - (a.hoursSince ?? 1e9))
                            .map((c) => (
                              <tr key={c.name} style={{ borderBottom: "1px solid var(--spark-border)" }}>
                                <td className="px-4 py-3 mono text-xs">{c.name}</td>
                                <td className="px-4 py-3">
                                  <span
                                    className="inline-flex items-center gap-1.5 text-xs font-semibold"
                                    style={{ color: c.lastOk ? "var(--spark-ok-ink)" : "var(--spark-orange)" }}
                                  >
                                    <span
                                      style={{
                                        width: 8, height: 8, borderRadius: "50%",
                                        background: c.lastOk ? "var(--spark-ok-ink)" : "var(--spark-orange)",
                                        display: "inline-block",
                                      }}
                                    />
                                    {c.lastOk ? "OK" : `HTTP ${c.lastStatus}`}
                                  </span>
                                </td>
                                <td className="px-4 py-3 whitespace-nowrap tab-num">
                                  {fmtAgo(c.hoursSince)}
                                  <span className="text-xs ml-2" style={{ color: "var(--spark-text-meta)" }}>
                                    {c.lastRunAt ? fmt(c.lastRunAt) : ""}
                                  </span>
                                </td>
                                <td className="px-4 py-3 tab-num">
                                  <span className="chip">{c.runCount}</span>
                                </td>
                              </tr>
                            ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>

              <div>
                <div className="flex flex-wrap items-baseline justify-between gap-3 mb-3">
                  <div className="flex flex-wrap items-baseline gap-3">
                    <h2 className="display text-xl font-bold" style={{ letterSpacing: "-0.02em" }}>
                      Email Delivery &amp; Suppressed Addresses
                    </h2>
                    <span className="text-xs" style={{ color: "var(--spark-text-meta)" }}>
                      Webhook secret health and recipients auto-suppressed on Resend hard bounces or complaints.
                    </span>
                  </div>
                  {emailConfig && (
                    <div className="flex flex-wrap items-center gap-2">
                      {[
                        { label: "Resend API", ok: emailConfig.resendApiConfigured },
                        { label: "Resend Bounce Webhook", ok: emailConfig.resendWebhookConfigured },
                        { label: "POS Inbound Secret", ok: emailConfig.posInboundSecretConfigured },
                      ].map((pill) => (
                        <span
                          key={pill.label}
                          className="mono text-[11px] inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full"
                          style={{
                            letterSpacing: "0.06em",
                            background: pill.ok ? "var(--spark-ok-bg)" : "var(--spark-warn-bg)",
                            color: pill.ok ? "var(--spark-ok-ink)" : "var(--spark-warn-badge-ink)",
                            border: `1px solid ${pill.ok ? "var(--spark-ok-border)" : "var(--spark-warn-border)"}`,
                          }}
                        >
                          <span
                            style={{
                              width: 6,
                              height: 6,
                              borderRadius: 999,
                              background: pill.ok ? "var(--spark-ok-ink)" : "var(--spark-warn-badge-ink)",
                            }}
                          />
                          {pill.label}: {pill.ok ? "CONFIGURED" : "MISSING"}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
                {emailActionNote && (
                  <div
                    className="mb-3 px-4 py-2.5 rounded-xl text-xs"
                    style={{
                      background: "var(--spark-surface-2)",
                      border: "1px solid var(--spark-border)",
                      color: "var(--spark-text-secondary)",
                    }}
                  >
                    {emailActionNote}
                  </div>
                )}
                <div className="spark-card overflow-hidden">
                  {suppressed.length === 0 ? (
                    <div className="p-6 text-sm" style={{ color: "var(--spark-text-meta)" }}>
                      No suppressed addresses ({emailConfig?.suppressedCount ?? 0} active). Hard-bounced or complained
                      recipients logged via <span className="mono text-xs">/api/webhooks/resend</span> appear here with
                      one-click recovery.
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm" style={{ minWidth: 720 }}>
                        <thead
                          style={{
                            background: "var(--spark-surface-2)",
                            borderBottom: "1px solid var(--spark-border)",
                          }}
                        >
                          <tr
                            className="text-left mono"
                            style={{
                              fontSize: 12,
                              letterSpacing: "0.1em",
                              color: "var(--spark-text-meta)",
                            }}
                          >
                            <th className="px-4 py-3">EMAIL</th>
                            <th className="px-4 py-3">EVENT</th>
                            <th className="px-4 py-3">REASON</th>
                            <th className="px-4 py-3">SUPPRESSED</th>
                            <th className="px-4 py-3 text-right">ACTION</th>
                          </tr>
                        </thead>
                        <tbody>
                          {suppressed.map((row) => (
                            <tr
                              key={row.email}
                              style={{ borderBottom: "1px solid var(--spark-border)" }}
                            >
                              <td className="px-4 py-3 mono text-xs font-medium">{row.email}</td>
                              <td className="px-4 py-3">
                                <span
                                  className="mono text-[11px] uppercase px-2 py-0.5 rounded-full"
                                  style={{
                                    letterSpacing: "0.08em",
                                    background: "var(--spark-danger-bg)",
                                    color: "var(--spark-danger-ink)",
                                    border: "1px solid var(--spark-danger-border)",
                                  }}
                                >
                                  {row.bounceType || row.eventType || "suppressed"}
                                </span>
                              </td>
                              <td className="px-4 py-3">
                                <div
                                  className="text-xs"
                                  style={{ color: "var(--spark-text-secondary)", maxWidth: 340 }}
                                >
                                  {row.reason || "—"}
                                </div>
                              </td>
                              <td className="px-4 py-3 whitespace-nowrap text-xs tab-num">
                                {fmt(row.suppressedAt)}
                              </td>
                              <td className="px-4 py-3 text-right">
                                <button
                                  type="button"
                                  disabled={unsuppressing === row.email}
                                  onClick={() => void handleUnsuppress(row.email)}
                                  className="spark-btn-ghost text-xs !px-3 !py-1.5"
                                  style={{
                                    opacity: unsuppressing === row.email ? 0.5 : 1,
                                  }}
                                >
                                  {unsuppressing === row.email ? "Clearing…" : "Unsuppress"}
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            </div>
          ) : null}

          {activeTab === "checkin" ? (
            <div>
              <div className="flex flex-wrap items-baseline justify-between gap-3 mb-3">
                <div className="flex flex-wrap items-baseline gap-3">
                  <h2 className="display text-xl font-bold" style={{ letterSpacing: "-0.02em" }}>
                    Field check-in issues
                  </h2>
                  <span className="text-xs tab-num" style={{ color: "var(--spark-text-meta)" }}>
                    Last 72 hours ({checkinIssues72h} total · {checkinIssues24h} in last 24h) — reported directly from BA phones on photo uploads, GPS, and crashes.
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {(health.checkinIssueSummary ?? []).length > 0 ? (
                    <LeafTabs<string>
                      size="sm"
                      ariaLabel="Filter field issues by kind"
                      value={issueKindFilter}
                      onChange={setIssueKindFilter}
                      className="flex-wrap"
                      options={issueKindOptions}
                    />
                  ) : null}
                  <button
                    type="button"
                    data-testid="checkin-filter-distance-warnings"
                    aria-pressed={issueKindFilter === "geofence_prompt"}
                    onClick={() =>
                      setIssueKindFilter((prev) =>
                        prev === "geofence_prompt" ? "all" : "geofence_prompt",
                      )
                    }
                    className="pill-btn rounded-lg whitespace-nowrap inline-flex items-center gap-1.5 !px-2.5 !py-1 !text-xs"
                    style={
                      issueKindFilter === "geofence_prompt"
                        ? {
                            background: "var(--spark-warn-bg)",
                            border: "1px solid var(--spark-warn-border)",
                            color: "var(--spark-warn-badge-ink)",
                          }
                        : {
                            background: "var(--spark-surface-2)",
                            border: "1px solid var(--spark-border)",
                            color: "var(--spark-text-secondary)",
                          }
                    }
                  >
                    <span>Distance warnings</span>
                    {distanceWarningCount > 0 ? (
                      <span
                        className="text-xs tab-num px-1.5 py-0.5 rounded-full leading-none"
                        style={{
                          background: "var(--spark-warn-badge-bg)",
                          color: "var(--spark-warn-badge-ink)",
                        }}
                      >
                        {distanceWarningCount}
                      </span>
                    ) : null}
                  </button>
                </div>
              </div>
              <div className="spark-card overflow-hidden">
                {(() => {
                  const allIssues = health.recentCheckinIssues ?? [];
                  const visibleIssues =
                    issueKindFilter === "all"
                      ? allIssues
                      : allIssues.filter((row) => row.kind === issueKindFilter);
                  if (visibleIssues.length === 0) {
                    return (
                      <div className="p-6 text-sm" style={{ color: "var(--spark-ok-ink)" }}>
                        {issueKindFilter === "geofence_prompt"
                          ? "No distance warnings recorded in the last 72 hours."
                          : "No field check-in issues recorded in the last 72 hours."}
                      </div>
                    );
                  }
                  return (
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm" style={{ minWidth: 820 }}>
                        <thead style={{ background: "var(--spark-surface-2)", borderBottom: "1px solid var(--spark-border)" }}>
                          <tr className="text-left mono" style={{ fontSize: 12, letterSpacing: "0.1em", color: "var(--spark-text-meta)" }}>
                            <th className="px-4 py-3">WHEN</th>
                            <th className="px-4 py-3">ISSUE</th>
                            <th className="px-4 py-3">BRAND / CODE</th>
                            <th className="px-4 py-3">EVENT</th>
                            <th className="px-4 py-3">DETAIL</th>
                          </tr>
                        </thead>
                        <tbody>
                          {visibleIssues.map((row) => {
                            const urgent =
                              row.kind === "photo_upload_failed" ||
                              row.kind === "page_crashed" ||
                              row.kind === "recap_submit_failed";
                            const isDistanceWarning = row.kind === "geofence_prompt";
                            return (
                              <tr key={row.id} style={{ borderBottom: "1px solid var(--spark-border)" }}>
                                <td className="px-4 py-3 whitespace-nowrap text-xs tab-num">
                                  {fmt(row.createdAt)}
                                </td>
                                <td className="px-4 py-3 whitespace-nowrap">
                                  <span
                                    className="chip text-xs"
                                    style={
                                      urgent
                                        ? {
                                            borderColor: "rgba(239, 90, 42, 0.45)",
                                            color: "var(--spark-orange)",
                                          }
                                        : isDistanceWarning
                                          ? {
                                              background: "var(--spark-warn-bg)",
                                              borderColor: "var(--spark-warn-border)",
                                              color: "var(--spark-warn-badge-ink)",
                                            }
                                          : undefined
                                    }
                                  >
                                    {row.label}
                                  </span>
                                </td>
                                <td className="px-4 py-3 whitespace-nowrap">
                                  <div className="text-xs font-medium">{row.tenantName || "—"}</div>
                                  {row.code ? (
                                    <div className="mono text-xs" style={{ color: "var(--spark-text-meta)" }}>
                                      {row.code}
                                    </div>
                                  ) : null}
                                </td>
                                <td className="px-4 py-3">
                                  {row.eventUuid ? (
                                    <Link
                                      to={`/event/view/${row.eventUuid}`}
                                      className="text-xs underline underline-offset-2"
                                      style={{ color: "var(--spark-text)" }}
                                    >
                                      {row.eventName || "View event"}
                                    </Link>
                                  ) : (
                                    <span className="text-xs" style={{ color: "var(--spark-text-meta)" }}>
                                      {row.eventName || "—"}
                                    </span>
                                  )}
                                </td>
                                <td className="px-4 py-3">
                                  <div
                                    className="mono text-xs break-words"
                                    style={{ color: "var(--spark-text-secondary)", maxWidth: 360 }}
                                  >
                                    {row.detail || "—"}
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  );
                })()}
              </div>
            </div>
          ) : null}

          {activeTab === "ai" ? (
            activeAi ? (() => {
              const ai = activeAi;
              const windowSpend =
                "windowSpendUsd" in ai && typeof ai.windowSpendUsd === "number"
                  ? ai.windowSpendUsd
                  : ai.dailySpendUsd;
              const windowLabel =
                ai.windowHours >= 720 ? "30d" : ai.windowHours >= 168 ? "7d" : `${ai.windowHours}h`;
              const capPct = ai.dailyCapUsd > 0 ? Math.min(100, Math.round((ai.dailySpendUsd / ai.dailyCapUsd) * 100)) : 0;
              const tabRows =
                aiTab === "model"
                  ? ai.byModel
                  : aiTab === "tenant"
                    ? ai.byTenant
                    : ai.byFeature;
              const maxRowSpend = Math.max(0, ...tabRows.map((r) => r.spendUsd));
              const chatQuality: AdminAiChatQuality | null =
                "chatQuality" in ai && ai.chatQuality ? ai.chatQuality : null;
              return (
                <section aria-label="OpenAI spend, cache, and reliability" className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-baseline gap-2.5">
                      <h2 className="display text-xl font-bold" style={{ letterSpacing: "-0.02em" }}>
                        AI Spend, Cache &amp; Reliability
                      </h2>
                      <span className="text-xs" style={{ color: "var(--spark-text-meta)" }}>
                        Rolling {ai.windowHours >= 168 ? `${Math.round(ai.windowHours / 24)}d` : `${ai.windowHours}h`} across all Spark OpenAI &amp; Claude endpoints
                        {aiWindowLoading ? " · Updating…" : ""}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <SparkGhostButton
                        data-testid="system-health-ai-ping-btn"
                        onClick={() => void handleRunAiDiagnostic()}
                        disabled={aiDiagLoading}
                      >
                        <RefreshCw
                          size={13}
                          strokeWidth={1.75}
                          className={aiDiagLoading ? "animate-spin" : ""}
                          aria-hidden="true"
                        />
                        {aiDiagLoading ? "Testing…" : "Test live AI"}
                      </SparkGhostButton>
                      <LeafTabs<"24" | "168" | "720">
                        size="sm"
                        ariaLabel="System Health AI spend timeframe"
                        value={String(aiWindowHours) as "24" | "168" | "720"}
                        onChange={(next) =>
                          void handleSelectAiWindow(Number(next) as AiTelemetryWindowHours)
                        }
                        options={aiWindowOptions}
                      />
                      {ai.promptCacheRetention ? (
                        <span className="chip chip-sm chip-muted">
                          Prompt cache: {ai.promptCacheRetention}
                        </span>
                      ) : null}
                      <span className="chip chip-sm chip-lime">
                        {ai.storeDisabled ? "Privacy: store=false" : "store=default"}
                      </span>
                      {ai.capExceeded ? (
                        <span className="chip chip-sm chip-orange">Daily cap exceeded</span>
                      ) : null}
                    </div>
                  </div>

                  {aiDiagError ? (
                    <div
                      role="alert"
                      className="spark-card px-4 py-3 text-xs font-medium"
                      style={{
                        borderColor: "color-mix(in srgb, var(--spark-orange) 40%, var(--spark-border))",
                        color: "var(--spark-flag-ink, #a8340f)",
                      }}
                    >
                      {aiDiagError}
                    </div>
                  ) : null}

                  {aiDiag ? (
                    <div
                      data-testid="system-health-ai-ping-results"
                      className="spark-card p-4 space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-spark-text">
                          Live provider probe
                        </span>
                        <span
                          className={`chip chip-sm ${
                            aiDiag.allConfiguredHealthy ? "chip-lime" : "chip-orange"
                          }`}
                        >
                          {aiDiag.allConfiguredHealthy ? "All configured healthy" : "Check provider status"}
                        </span>
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                        {aiDiag.probes.map((probe) => (
                          <div
                            key={`${probe.provider}-${probe.tier}`}
                            className="rounded-lg border border-spark-border bg-spark-surface-2 px-3 py-2 text-xs space-y-0.5"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-mono uppercase tracking-[0.06em] text-xs text-spark-meta">
                                {probe.provider} · {probe.tier}
                              </span>
                              <span
                                className={`font-medium ${
                                  probe.ok ? "text-spark-ok-ink" : "text-spark-orange"
                                }`}
                              >
                                {probe.status}
                              </span>
                            </div>
                            <div className="font-medium text-spark-text truncate">
                              {probe.resolvedModel || probe.requestedModel || "—"}
                            </div>
                            <div className="tab-num text-spark-meta">
                              {probe.latencyMs > 0 ? `${probe.latencyMs}ms` : "—"}
                              {probe.error ? ` · ${probe.error}` : ""}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : null}

                  <div className="spark-kpi-band">
                    <div
                      className="grid grid-cols-2 lg:grid-cols-5 gap-px"
                      style={{ background: "var(--spark-hairline, var(--spark-border))" }}
                    >
                      <KpiCell
                        label={`${windowLabel} est. spend`}
                        value={fmtUsd(windowSpend)}
                        tone={ai.capExceeded ? "var(--spark-orange)" : "var(--spark-ok-ink)"}
                      />
                      <KpiCell
                        label="Cache hit rate"
                        value={`${ai.cacheHitRatePct.toFixed(1)}%`}
                        tone={ai.cacheHitRatePct >= 25 ? "var(--spark-ok-ink)" : undefined}
                      />
                      <KpiCell
                        label="Flex tier share"
                        value={`${ai.flexSharePct.toFixed(1)}%`}
                      />
                      <KpiCell
                        label="Fallbacks / errors"
                        value={`${ai.fallbacks} / ${ai.errors}`}
                        tone={ai.errors > 0 ? "var(--spark-orange)" : undefined}
                      />
                      <KpiCell
                        label="Avg latency"
                        value={ai.avgLatencyMs > 0 ? `${ai.avgLatencyMs}ms` : "—"}
                        className="col-span-2 lg:col-span-1"
                      />
                    </div>
                  </div>

                  <div className="spark-card p-4 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span style={{ color: "var(--spark-text-secondary)" }}>
                        Daily spend cap: <strong className="tab-num">{fmtUsd(ai.dailySpendUsd)}</strong> /{" "}
                        <span className="tab-num">{fmtUsd(ai.dailyCapUsd)}</span> ({capPct}%)
                      </span>
                      <span className="tab-num" style={{ color: "var(--spark-text-meta)" }}>
                        {ai.calls.toLocaleString()} calls · {fmtTok(ai.inputTokens)} in ({fmtTok(ai.cachedTokens)} cached) · {fmtTok(ai.outputTokens)} out
                        {ai.flexCalls > 0 ? ` · ${ai.flexCalls} flex (${ai.flexFallbacks} auto-retried)` : ""}
                      </span>
                    </div>
                    <div
                      className="h-2 rounded-full overflow-hidden"
                      style={{ background: "var(--spark-surface-2)" }}
                    >
                      <div
                        className="h-full rounded-full transition-[width,background-color]"
                        style={{
                          width: `${capPct}%`,
                          background: ai.capExceeded
                            ? "var(--spark-orange)"
                            : capPct >= 80
                              ? "var(--spark-gold)"
                              : "var(--spark-lime)",
                        }}
                      />
                    </div>
                  </div>

                  <div className="spark-card overflow-hidden">
                    <div
                      className="px-4 py-3 flex flex-wrap items-center justify-between gap-2"
                      style={{ borderBottom: "1px solid var(--spark-border)" }}
                    >
                      <span className="text-xs font-medium" style={{ color: "var(--spark-text-meta)" }}>
                        Breakdown by
                      </span>
                      <LeafTabs<"feature" | "model" | "tenant">
                        size="sm"
                        ariaLabel="AI telemetry breakdown dimension"
                        value={aiTab}
                        onChange={setAiTab}
                        options={aiBreakdownOptions}
                      />
                    </div>
                    {tabRows.length === 0 ? (
                      <div className="p-5 text-xs" style={{ color: "var(--spark-text-meta)" }}>
                        No OpenAI calls recorded in this rolling {ai.windowHours}h window yet.
                      </div>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-xs" style={{ minWidth: 680 }}>
                          <thead style={{ background: "var(--spark-surface-2)", borderBottom: "1px solid var(--spark-border)" }}>
                            <tr className="text-left mono" style={{ fontSize: 12, letterSpacing: "0.1em", color: "var(--spark-text-meta)" }}>
                              <th className="px-4 py-2.5">{aiTab.toUpperCase()}</th>
                              <th className="px-4 py-2.5 text-right">CALLS</th>
                              <th className="px-4 py-2.5 text-right">TOKENS (IN / OUT)</th>
                              <th className="px-4 py-2.5 text-right">CACHE HIT</th>
                              <th className="px-4 py-2.5 text-right">FALLBACKS / ERR</th>
                              <th className="px-4 py-2.5 text-right">EST. SPEND</th>
                            </tr>
                          </thead>
                          <tbody>
                            {tabRows.map((r) => {
                              const spendScale =
                                maxRowSpend > 0
                                  ? Math.max(0, Math.min(1, r.spendUsd / maxRowSpend))
                                  : 0;
                              return (
                                <tr key={r.key} style={{ borderBottom: "1px solid var(--spark-border)" }}>
                                  <td className="px-4 py-2.5 font-medium mono">{r.key}</td>
                                  <td className="px-4 py-2.5 text-right tab-num">{r.calls.toLocaleString()}</td>
                                  <td className="px-4 py-2.5 text-right tab-num" style={{ color: "var(--spark-text-secondary)" }}>
                                    {fmtTok(r.inputTokens)} / {fmtTok(r.outputTokens)}
                                  </td>
                                  <td className="px-4 py-2.5 text-right tab-num">
                                    {r.cacheHitRatePct.toFixed(1)}%
                                  </td>
                                  <td className="px-4 py-2.5 text-right tab-num">
                                    <span style={{ color: r.errors > 0 ? "var(--spark-orange)" : "var(--spark-text-meta)" }}>
                                      {r.fallbacks} / {r.errors}
                                    </span>
                                  </td>
                                  <td className="px-4 py-2.5 text-right tab-num font-semibold">
                                    <div>{fmtUsd(r.spendUsd)}</div>
                                    <div
                                      aria-hidden="true"
                                      className="h-[2px] w-full rounded-full mt-1 overflow-hidden"
                                      style={{ background: "rgba(var(--spark-ink-rgb), 0.08)" }}
                                    >
                                      {spendScale > 0 ? (
                                        <div
                                          className="h-full w-full rounded-full origin-right transition-transform duration-200"
                                          style={{
                                            transform: `scaleX(${spendScale})`,
                                            background: ai.capExceeded
                                              ? "var(--spark-orange)"
                                              : "rgba(var(--spark-ink-rgb), 0.42)",
                                          }}
                                        />
                                      ) : null}
                                    </div>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>

                  {chatQuality ? (() => {
                    const up = typeof chatQuality.thumbsUp === "number" ? chatQuality.thumbsUp : 0;
                    const down = typeof chatQuality.thumbsDown === "number" ? chatQuality.thumbsDown : 0;
                    const totalFb = up + down;
                    const helpfulPct = totalFb > 0 ? Math.round((up / totalFb) * 100) : null;
                    const unsupported =
                      typeof chatQuality.unsupportedTurns === "number"
                        ? chatQuality.unsupportedTurns
                        : null;
                    const clusters = Array.isArray(chatQuality.topThumbsDownClusters)
                      ? chatQuality.topThumbsDownClusters.filter(Boolean)
                      : [];
                    return (
                      <div
                        data-testid="system-health-ai-chat-quality-card"
                        className="spark-card p-4 space-y-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <h3 className="text-sm font-semibold m-0" style={{ color: "var(--spark-text)" }}>
                              Ask Spark Quality &amp; Cache
                            </h3>
                            <p className="text-xs m-0 mt-0.5" style={{ color: "var(--spark-text-meta)" }}>
                              Prompt cache hit rate, reasoning tokens, and user feedback signals.
                            </p>
                          </div>
                          {helpfulPct != null ? (
                            <span className={`chip chip-sm ${helpfulPct >= 80 ? "chip-lime" : "chip-muted"}`}>
                              {helpfulPct}% helpful
                            </span>
                          ) : null}
                        </div>
                        <div className="spark-kpi-band">
                          <div
                            className="grid grid-cols-2 lg:grid-cols-4 gap-px"
                            style={{ background: "var(--spark-hairline, var(--spark-border))" }}
                          >
                            <KpiCell
                              label="Cache hit"
                              value={
                                typeof chatQuality.cacheHitPct === "number"
                                  ? `${chatQuality.cacheHitPct.toFixed(1)}%`
                                  : "—"
                              }
                            />
                            <KpiCell
                              label="Avg reasoning tokens"
                              value={
                                typeof chatQuality.avgReasoningTokens === "number"
                                  ? Math.round(chatQuality.avgReasoningTokens).toLocaleString()
                                  : "—"
                              }
                            />
                            <KpiCell
                              label="Thumbs up / down"
                              value={`${up.toLocaleString()} / ${down.toLocaleString()}`}
                            />
                            <KpiCell
                              label="Unsupported turns"
                              value={unsupported != null ? unsupported.toLocaleString() : "—"}
                              tone={unsupported != null && unsupported > 0 ? "var(--spark-orange)" : undefined}
                            />
                          </div>
                        </div>
                        {clusters.length > 0 ? (
                          <div className="space-y-1.5">
                            <p
                              className="mono text-[11px] m-0"
                              style={{ letterSpacing: "0.1em", color: "var(--spark-text-meta)" }}
                            >
                              TOP THUMBS-DOWN CLUSTERS
                            </p>
                            <div className="flex flex-wrap gap-1.5">
                              {clusters.slice(0, 6).map((item, idx) => {
                                const { label, count } = normalizeCluster(item);
                                return (
                                  <span
                                    key={`${label}-${idx}`}
                                    className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs"
                                    style={{
                                      background: "var(--spark-surface-2)",
                                      border: "1px solid var(--spark-border)",
                                      color: "var(--spark-text-secondary)",
                                    }}
                                  >
                                    <span>{label}</span>
                                    {count != null ? (
                                      <span className="tab-num font-semibold" style={{ color: "var(--spark-text)" }}>
                                        {count.toLocaleString()}
                                      </span>
                                    ) : null}
                                  </span>
                                );
                              })}
                            </div>
                          </div>
                        ) : null}
                      </div>
                    );
                  })() : null}
                </section>
              );
            })() : (
              <div className="spark-card p-6 text-sm" style={{ color: "var(--spark-text-meta)" }}>
                AI telemetry is not available for this environment.
              </div>
            )
          ) : null}
        </>
      )}
    </div>
  );
};

const SparkSystemHealth: React.FC = () => (
  <Layout>
    <Inner />
  </Layout>
);

export default SparkSystemHealth;
