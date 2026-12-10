import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router";
import Layout from "@/layout/Layout";
import SparkPageHeader from "@/shared/SparkPageHeader";
import {
  fetchAdminAiTelemetry,
  type AdminAiTelemetrySnapshot,
  type AiTelemetryWindowHours,
} from "@/components/settings/adminAiTelemetryClient";
import SparkGhostButton from "@/shared/SparkGhostButton";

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

async function postGql<T>(
  query: string,
  variables?: Record<string, unknown>,
): Promise<T> {
  const res = await fetch(import.meta.env.VITE_GRAPHQL_ENDPOINT, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `JWT ${localStorage.getItem("@token") ?? ""}`,
    },
    body: JSON.stringify(variables ? { query, variables } : { query }),
  });
  const json = await res.json();
  if (json.errors?.length) {
    throw new Error(json.errors.map((e: { message: string }) => e.message).join("; "));
  }
  return json.data as T;
}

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

const Stat: React.FC<{ label: string; value: string; tone?: string }> = ({
  label, value, tone,
}) => (
  <div className="spark-card p-4">
    <p
      className="mono text-[10px]"
      style={{ letterSpacing: "0.16em", color: "var(--spark-text-meta)" }}
    >
      {label}
    </p>
    <p
      className="display text-3xl font-bold mt-1"
      style={{ color: tone ?? "var(--spark-text)", letterSpacing: "-0.03em" }}
    >
      {value}
    </p>
  </div>
);

const Inner: React.FC = () => {
  const [health, setHealth] = useState<Health | null>(null);
  const [emailConfig, setEmailConfig] = useState<EmailDeliveryConfigHealth | null>(null);
  const [suppressed, setSuppressed] = useState<SuppressedEmailRow[]>([]);
  const [unsuppressing, setUnsuppressing] = useState<string | null>(null);
  const [emailActionNote, setEmailActionNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [issueKindFilter, setIssueKindFilter] = useState<string>("all");
  const [aiTab, setAiTab] = useState<"feature" | "model" | "tenant">("feature");
  const [aiWindowHours, setAiWindowHours] = useState<AiTelemetryWindowHours>(24);
  const [aiWindowData, setAiWindowData] = useState<AdminAiTelemetrySnapshot | null>(null);
  const [aiWindowLoading, setAiWindowLoading] = useState(false);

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

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    setEmailActionNote(null);
    try {
      const [data, deliveryData] = await Promise.all([
        postGql<{ systemHealth: Health | null }>(QUERY),
        postGql<{
          emailDeliveryConfigHealth: EmailDeliveryConfigHealth;
          suppressedEmails: SuppressedEmailRow[];
        }>(EMAIL_DELIVERY_QUERY).catch(() => null),
      ]);
      setHealth(data.systemHealth);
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
    n > 0 ? "var(--spark-orange)" : "var(--spark-lime)";

  return (
    <div className="space-y-6 w-full max-w-[1600px]">
      <SparkPageHeader
        eyebrow="System"
        title="System health"
        support="Backend errors, webhook/email delivery status, and the running production build."
        action={
          <SparkGhostButton onClick={() => void load()}>
            ↻ Refresh
          </SparkGhostButton>
        }
      />

      {loading ? (
        <div className="spark-card p-6 text-sm" style={{ color: "var(--spark-text-meta)" }}>
          Loading system health…
        </div>
      ) : error ? (
        <div className="spark-card p-6 text-sm" style={{ color: "var(--spark-gold)" }}>
          Couldn't load system health: {error}
        </div>
      ) : !health ? (
        <div className="spark-card p-6 text-sm" style={{ color: "var(--spark-text-meta)" }}>
          Not available for this account.
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
            <Stat label="ERRORS · 24H" value={String(health.errors24h)} tone={errTone(health.errors24h)} />
            <Stat label="ERRORS · 7D" value={String(health.errors7d)} tone={errTone(health.errors7d)} />
            <Stat
              label="FIELD ISSUES · 24H"
              value={String(health.checkinIssues24h ?? 0)}
              tone={errTone(health.checkinIssues24h ?? 0)}
            />
            <Stat label="DISTINCT SIGNATURES" value={String(health.distinctSignatures)} />
            <Stat
              label="DATABASE"
              value={health.databaseOk ? "OK" : "DOWN"}
              tone={health.databaseOk ? "var(--spark-lime)" : "var(--spark-orange)"}
            />
          </div>

          <div className="spark-card p-4">
            <p className="mono text-[10px]" style={{ letterSpacing: "0.16em", color: "var(--spark-text-meta)" }}>
              RUNNING BUILD
            </p>
            <p className="mt-1 text-sm" style={{ color: "var(--spark-text-secondary)" }}>
              <span className="mono">{health.gitSha}</span> · {health.revision} · as of {fmt(health.serverTime)}
            </p>
          </div>

          {health.aiTelemetry ? (() => {
            const ai = aiWindowHours !== 24 && aiWindowData ? aiWindowData : health.aiTelemetry;
            const windowSpend =
              "windowSpendUsd" in ai && typeof ai.windowSpendUsd === "number"
                ? ai.windowSpendUsd
                : ai.dailySpendUsd;
            const windowLabel =
              ai.windowHours >= 720 ? "30D" : ai.windowHours >= 168 ? "7D" : `${ai.windowHours}H`;
            const capPct = ai.dailyCapUsd > 0 ? Math.min(100, Math.round((ai.dailySpendUsd / ai.dailyCapUsd) * 100)) : 0;
            const tabRows =
              aiTab === "model"
                ? ai.byModel
                : aiTab === "tenant"
                  ? ai.byTenant
                  : ai.byFeature;
            const fmtUsd = (n: number) => `$${n < 0.01 && n > 0 ? n.toFixed(4) : n.toFixed(2)}`;
            const fmtTok = (n: number) =>
              n >= 1_000_000 ? `${(n / 1_000_000).toFixed(2)}M` : n >= 1_000 ? `${(n / 1_000).toFixed(1)}k` : String(n);
            return (
              <section aria-label="OpenAI spend, cache, and reliability" className="space-y-3">
                <div className="flex flex-wrap items-baseline justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <h2 className="display text-xl font-bold" style={{ letterSpacing: "-0.02em" }}>
                      AI Spend, Cache &amp; Reliability
                    </h2>
                    <span className="text-xs" style={{ color: "var(--spark-text-meta)" }}>
                      Rolling {ai.windowHours >= 168 ? `${Math.round(ai.windowHours / 24)}d` : `${ai.windowHours}h`} across all Spark OpenAI endpoints
                      {aiWindowLoading ? " · Updating…" : ""}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <div className="pill-group" role="tablist" aria-label="System Health AI spend timeframe">
                      {(
                        [
                          { hours: 24 as const, label: "24h" },
                          { hours: 168 as const, label: "7d" },
                          { hours: 720 as const, label: "30d" },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.hours}
                          type="button"
                          role="tab"
                          aria-selected={aiWindowHours === opt.hours}
                          onClick={() => void handleSelectAiWindow(opt.hours)}
                          className={`pill-btn ${aiWindowHours === opt.hours ? "on" : ""}`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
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

                <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
                  <Stat
                    label={`${windowLabel} EST. SPEND`}
                    value={fmtUsd(windowSpend)}
                    tone={ai.capExceeded ? "var(--spark-orange)" : "var(--spark-lime)"}
                  />
                  <Stat
                    label="CACHE HIT RATE"
                    value={`${ai.cacheHitRatePct.toFixed(1)}%`}
                    tone={ai.cacheHitRatePct >= 25 ? "var(--spark-lime)" : undefined}
                  />
                  <Stat
                    label="FLEX TIER SHARE"
                    value={`${ai.flexSharePct.toFixed(1)}%`}
                  />
                  <Stat
                    label="FALLBACKS / ERRORS"
                    value={`${ai.fallbacks} / ${ai.errors}`}
                    tone={ai.errors > 0 ? "var(--spark-orange)" : undefined}
                  />
                  <Stat
                    label="AVG LATENCY"
                    value={ai.avgLatencyMs > 0 ? `${ai.avgLatencyMs}ms` : "—"}
                  />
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
                      className="h-full rounded-full transition-all"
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

                <div className="spark-card overflow-hidden" style={{ borderRadius: 20 }}>
                  <div
                    className="px-4 py-3 flex flex-wrap items-center justify-between gap-2"
                    style={{ borderBottom: "1px solid var(--spark-border)" }}
                  >
                    <span className="mono text-[10px]" style={{ letterSpacing: "0.14em", color: "var(--spark-text-meta)" }}>
                      BREAKDOWN BY
                    </span>
                    <div className="pill-group" role="tablist" aria-label="AI telemetry breakdown dimension">
                      {(
                        [
                          { id: "feature" as const, label: `Feature (${ai.byFeature.length})` },
                          { id: "model" as const, label: `Model (${ai.byModel.length})` },
                          { id: "tenant" as const, label: `Brand (${ai.byTenant.length})` },
                        ] as const
                      ).map((tab) => (
                        <button
                          key={tab.id}
                          type="button"
                          role="tab"
                          aria-selected={aiTab === tab.id}
                          onClick={() => setAiTab(tab.id)}
                          className={`pill-btn ${aiTab === tab.id ? "on" : ""}`}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  {tabRows.length === 0 ? (
                    <div className="p-5 text-xs" style={{ color: "var(--spark-text-meta)" }}>
                      No OpenAI calls recorded in this rolling {ai.windowHours}h window yet.
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs" style={{ minWidth: 680 }}>
                        <thead style={{ background: "var(--spark-surface-2)", borderBottom: "1px solid var(--spark-border)" }}>
                          <tr className="text-left mono" style={{ fontSize: 10, letterSpacing: "0.14em", color: "var(--spark-text-meta)" }}>
                            <th className="px-4 py-2.5">{aiTab.toUpperCase()}</th>
                            <th className="px-4 py-2.5 text-right">CALLS</th>
                            <th className="px-4 py-2.5 text-right">TOKENS (IN / OUT)</th>
                            <th className="px-4 py-2.5 text-right">CACHE HIT</th>
                            <th className="px-4 py-2.5 text-right">FALLBACKS / ERR</th>
                            <th className="px-4 py-2.5 text-right">EST. SPEND</th>
                          </tr>
                        </thead>
                        <tbody>
                          {tabRows.map((r) => (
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
                                {fmtUsd(r.spendUsd)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </section>
            );
          })() : null}

          <div>
            <div className="flex flex-wrap items-baseline justify-between gap-3 mb-3">
              <div className="flex flex-wrap items-baseline gap-3">
                <h2 className="display text-xl font-bold" style={{ letterSpacing: "-0.02em" }}>
                  Field check-in issues
                </h2>
                <span className="text-xs" style={{ color: "var(--spark-text-meta)" }}>
                  Last 72 hours ({health.checkinIssues72h ?? 0} total · {health.checkinIssues24h ?? 0} in last 24h) — reported directly from BA phones on photo uploads, GPS, and crashes.
                </span>
              </div>
              {(health.checkinIssueSummary ?? []).length > 0 ? (
                <div className="pill-group" role="tablist" aria-label="Filter field issues by kind">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={issueKindFilter === "all"}
                    onClick={() => setIssueKindFilter("all")}
                    className={`pill-btn ${issueKindFilter === "all" ? "on" : ""}`}
                  >
                    All ({health.checkinIssues72h ?? 0})
                  </button>
                  {(health.checkinIssueSummary ?? []).map((s) => (
                    <button
                      key={s.kind}
                      type="button"
                      role="tab"
                      aria-selected={issueKindFilter === s.kind}
                      onClick={() => setIssueKindFilter(s.kind)}
                      className={`pill-btn ${issueKindFilter === s.kind ? "on" : ""}`}
                    >
                      {s.label} ({s.count72h})
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
            <div className="spark-card overflow-hidden" style={{ borderRadius: 20 }}>
              {(() => {
                const allIssues = health.recentCheckinIssues ?? [];
                const visibleIssues =
                  issueKindFilter === "all"
                    ? allIssues
                    : allIssues.filter((row) => row.kind === issueKindFilter);
                if (visibleIssues.length === 0) {
                  return (
                    <div className="p-6 text-sm" style={{ color: "var(--spark-lime)" }}>
                      No field check-in issues recorded in the last 72 hours.
                    </div>
                  );
                }
                return (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm" style={{ minWidth: 820 }}>
                      <thead style={{ background: "var(--spark-surface-2)", borderBottom: "1px solid var(--spark-border)" }}>
                        <tr className="text-left mono" style={{ fontSize: 10, letterSpacing: "0.14em", color: "var(--spark-text-meta)" }}>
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
                          return (
                            <tr key={row.id} style={{ borderBottom: "1px solid var(--spark-border)" }}>
                              <td className="px-4 py-3 whitespace-nowrap text-xs">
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
                                      : undefined
                                  }
                                >
                                  {row.label}
                                </span>
                              </td>
                              <td className="px-4 py-3 whitespace-nowrap">
                                <div className="text-xs font-medium">{row.tenantName || "—"}</div>
                                {row.code ? (
                                  <div className="mono text-[10px]" style={{ color: "var(--spark-text-meta)" }}>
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

          <div>
            <div className="flex flex-wrap items-baseline justify-between gap-3 mb-3">
              <div className="flex items-baseline gap-3">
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
                      className="mono text-[10px] inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full"
                      style={{
                        letterSpacing: "0.08em",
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
            <div className="spark-card overflow-hidden" style={{ borderRadius: 20 }}>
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
                          fontSize: 10,
                          letterSpacing: "0.14em",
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
                              className="mono text-[10px] uppercase px-2 py-0.5 rounded-full"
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
                          <td className="px-4 py-3 whitespace-nowrap text-xs">
                            {fmt(row.suppressedAt)}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <button
                              type="button"
                              disabled={unsuppressing === row.email}
                              onClick={() => void handleUnsuppress(row.email)}
                              className="mono text-[11px] uppercase px-3 py-1.5 rounded-lg cursor-pointer"
                              style={{
                                letterSpacing: "0.08em",
                                background: "var(--spark-surface-2)",
                                color: "var(--spark-text)",
                                border: "1px solid var(--spark-border)",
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

          <div>
            <div className="flex items-baseline gap-3 mb-3">
              <h2 className="display text-xl font-bold" style={{ letterSpacing: "-0.02em" }}>
                Automations
              </h2>
              <span className="text-xs" style={{ color: "var(--spark-text-meta)" }}>
                Every internal cron stamps a heartbeat when it fires — this is
                the thing that was invisible when the scheduler silently died.
              </span>
            </div>
            <div className="spark-card overflow-hidden" style={{ borderRadius: 20 }}>
              {health.cronRuns.length === 0 ? (
                <div className="p-6 text-sm" style={{ color: "var(--spark-text-meta)" }}>
                  No cron has fired yet. Heartbeats appear here the first time
                  each scheduled job runs.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm" style={{ minWidth: 640 }}>
                    <thead style={{ background: "var(--spark-surface-2)", borderBottom: "1px solid var(--spark-border)" }}>
                      <tr className="text-left mono" style={{ fontSize: 10, letterSpacing: "0.14em", color: "var(--spark-text-meta)" }}>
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
                                style={{ color: c.lastOk ? "var(--spark-lime)" : "var(--spark-orange)" }}
                              >
                                <span
                                  style={{
                                    width: 8, height: 8, borderRadius: "50%",
                                    background: c.lastOk ? "var(--spark-lime)" : "var(--spark-orange)",
                                    display: "inline-block",
                                  }}
                                />
                                {c.lastOk ? "OK" : `HTTP ${c.lastStatus}`}
                              </span>
                            </td>
                            <td className="px-4 py-3 whitespace-nowrap">
                              {fmtAgo(c.hoursSince)}
                              <span className="text-[10px] ml-2" style={{ color: "var(--spark-text-meta)" }}>
                                {c.lastRunAt ? fmt(c.lastRunAt) : ""}
                              </span>
                            </td>
                            <td className="px-4 py-3">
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
            <div className="flex items-baseline gap-3 mb-3">
              <h2 className="display text-xl font-bold" style={{ letterSpacing: "-0.02em" }}>
                Recent errors
              </h2>
              <span className="text-xs" style={{ color: "var(--spark-text-meta)" }}>
                Most recent 25 signatures · throttled to one alert email per signature per hour.
              </span>
            </div>
            <div className="spark-card overflow-hidden" style={{ borderRadius: 20 }}>
              {health.recentErrors.length === 0 ? (
                <div className="p-6 text-sm" style={{ color: "var(--spark-lime)" }}>
                  No backend errors recorded. All clear.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm" style={{ minWidth: 800 }}>
                    <thead style={{ background: "var(--spark-surface-2)", borderBottom: "1px solid var(--spark-border)" }}>
                      <tr className="text-left mono" style={{ fontSize: 10, letterSpacing: "0.14em", color: "var(--spark-text-meta)" }}>
                        <th className="px-4 py-3">SIGNATURE</th>
                        <th className="px-4 py-3">COUNT</th>
                        <th className="px-4 py-3">LAST SEEN</th>
                        <th className="px-4 py-3">MESSAGE</th>
                      </tr>
                    </thead>
                    <tbody>
                      {health.recentErrors.map((r) => (
                        <tr key={r.signature} style={{ borderBottom: "1px solid var(--spark-border)" }}>
                          <td className="px-4 py-3">
                            <div className="mono text-xs">{r.signature}</div>
                            <div className="text-[10px] mt-0.5" style={{ color: "var(--spark-text-meta)" }}>
                              {r.location}
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <span className="chip chip-gold">×{r.count}</span>
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">{fmt(r.lastSeen)}</td>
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
