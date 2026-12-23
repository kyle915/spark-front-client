import React, { useCallback, useEffect, useState } from "react";
import { Link } from "react-router";
import { Activity, AlertTriangle, CheckCircle2, RefreshCw, Zap } from "lucide-react";
import {
  AI_ESTIMATE_NOTE,
  NOT_RECORDED,
  aiBreakdowns,
  aiCoverage,
  aiDailyLimits,
  aiRowLabel,
  askSparkFigures,
  claudeTakeoverText,
  fetchAdminAiTelemetry,
  fmtAiUsd as fmtUsd,
  requeueReceipts,
  runAdminAiDiagnostic,
  type AdminAiChatQuality,
  type AdminAiDiagnosticResult,
  type AdminAiTelemetrySnapshot,
  type AdminAiThumbsDownCluster,
  type AdminReceiptRequeueReport,
  type AiBreakdown,
  type AiTelemetryWindowHours,
} from "./adminAiTelemetryClient";

function normalizeClusterItem(
  item: string | AdminAiThumbsDownCluster,
): { label: string; count: number | null } {
  if (typeof item === "string") {
    return { label: item, count: null };
  }
  const label = item.label || item.cluster || item.topic || item.reason || "Unspecified";
  return {
    label,
    count: typeof item.count === "number" && Number.isFinite(item.count) ? item.count : null,
  };
}

function ChatQualitySection({ chatQuality }: { chatQuality: AdminAiChatQuality }) {
  const figures = askSparkFigures(chatQuality);
  const { helpfulPct } = figures;
  const unsupported =
    typeof chatQuality.unsupportedTurns === "number" ? chatQuality.unsupportedTurns : null;
  const clusters = Array.isArray(chatQuality.topThumbsDownClusters)
    ? chatQuality.topThumbsDownClusters.filter(Boolean)
    : [];

  return (
    <div
      data-testid="admin-ai-chat-quality-card"
      className="rounded-xl p-3 space-y-2.5"
      style={{
        background: "var(--spark-surface)",
        border: "1px solid var(--spark-border)",
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="space-y-0.5">
          <h4 className="text-xs font-semibold m-0" style={{ color: "var(--spark-text)" }}>
            Ask Spark quality and cache
          </h4>
          <p className="text-xs m-0" style={{ color: "var(--spark-text-meta)" }}>
            Prompt cache efficiency, reasoning depth, and grounded feedback signals.
          </p>
        </div>
        {helpfulPct != null ? (
          <span className={`chip chip-sm ${helpfulPct >= 80 ? "chip-ok" : "chip-muted"}`}>
            {helpfulPct}% helpful
          </span>
        ) : null}
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <div
          className="rounded-lg p-2.5"
          style={{
            background: "rgba(var(--spark-ink-rgb),0.02)",
            border: "1px solid var(--spark-border)",
          }}
        >
          <div
            className="mono text-xs"
            style={{ letterSpacing: "0.12em", color: "var(--spark-text-meta)" }}
          >
            Cache hit
          </div>
          <div className="text-base font-bold tab-num mt-0.5">{figures.cacheHit}</div>
        </div>
        <div
          className="rounded-lg p-2.5"
          style={{
            background: "rgba(var(--spark-ink-rgb),0.02)",
            border: "1px solid var(--spark-border)",
          }}
        >
          <div
            className="mono text-xs"
            style={{ letterSpacing: "0.12em", color: "var(--spark-text-meta)" }}
          >
            Reasoning tokens per question
          </div>
          <div className="text-base font-bold tab-num mt-0.5">{figures.reasoning}</div>
        </div>
        <div
          className="rounded-lg p-2.5"
          style={{
            background: "rgba(var(--spark-ink-rgb),0.02)",
            border: "1px solid var(--spark-border)",
          }}
        >
          <div
            className="mono text-xs"
            style={{ letterSpacing: "0.12em", color: "var(--spark-text-meta)" }}
          >
            Thumbs down
          </div>
          <div className="text-base font-bold tab-num mt-0.5">
            {figures.thumbsDown}{" "}
            <span className="text-xs font-normal" style={{ color: "var(--spark-text-meta)" }}>
              Thumbs up: {figures.thumbsUp.toLowerCase()}
            </span>
          </div>
        </div>
        <div
          className="rounded-lg p-2.5"
          style={{
            background: "rgba(var(--spark-ink-rgb),0.02)",
            border: "1px solid var(--spark-border)",
          }}
        >
          <div
            className="mono text-xs"
            style={{ letterSpacing: "0.12em", color: "var(--spark-text-meta)" }}
          >
            Unsupported
          </div>
          <div className="text-base font-bold tab-num mt-0.5">
            {unsupported != null ? unsupported.toLocaleString() : "—"}
          </div>
        </div>
      </div>

      {clusters.length > 0 ? (
        <div className="space-y-1.5 pt-1">
          <div
            className="mono text-xs"
            style={{ letterSpacing: "0.1em", color: "var(--spark-text-meta)" }}
          >
            Top thumbs-down topics
          </div>
          <div className="flex flex-wrap gap-1.5">
            {clusters.slice(0, 6).map((item, idx) => {
              const { label, count } = normalizeClusterItem(item);
              return (
                <span
                  key={`${label}-${idx}`}
                  className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs"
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
}

const WINDOW_OPTIONS: ReadonlyArray<{
  hours: AiTelemetryWindowHours;
  label: string;
}> = [
  { hours: 24, label: "24h" },
  { hours: 168, label: "7d" },
  { hours: 720, label: "30d" },
];

function fmtTok(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return String(n);
}

/**
 * Receipts that used up their tries while the AI was failing. Checking only
 * counts them; a second click puts them back in line.
 */
function ReceiptRequeueSection() {
  const [report, setReport] = useState<AdminReceiptRequeueReport | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async (apply: boolean) => {
    setBusy(true);
    setError(null);
    try {
      setReport(await requeueReceipts(apply));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not check receipts.");
    } finally {
      setBusy(false);
    }
  };

  const receipts = (n: number) => `${n.toLocaleString()} ${n === 1 ? "receipt" : "receipts"}`;
  const buttonStyle = {
    border: "1px solid var(--spark-border)",
    background: "var(--spark-surface)",
    color: "var(--spark-text)",
  };
  const buttonClass =
    "px-2.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50";

  return (
    <div
      data-testid="admin-ai-receipt-requeue"
      className="rounded-xl p-3 space-y-2 text-xs"
      style={{
        background: "var(--spark-surface)",
        border: "1px solid var(--spark-border)",
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="space-y-0.5 min-w-0">
          <h4 className="text-xs font-semibold m-0">Receipts left unread</h4>
          <p className="m-0" style={{ color: "var(--spark-text-meta)" }}>
            Finds receipts that used up their three tries because the AI gave no answer.
            Checking changes nothing.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void run(false)}
          disabled={busy}
          className={buttonClass}
          style={buttonStyle}
        >
          {busy ? "Working…" : "Check receipts"}
        </button>
      </div>

      {error ? (
        <p role="alert" className="m-0" style={{ color: "var(--spark-orange)" }}>
          {error}
        </p>
      ) : null}

      {report ? (
        <div role="status" className="space-y-2">
          <p className="m-0">
            {!report.dryRun
              ? `${receipts(report.requeued)} back in line. The hourly run reads them, a few at a time.`
              : report.found === 0
                ? `No receipts from the last ${report.sinceDays} days are stuck.`
                : `${receipts(report.found)} from the last ${report.sinceDays} days: ${report.byBrand
                    .map((row) => `${row.brand} ${row.count.toLocaleString()}`)
                    .join(", ")}.`}
            {report.dryRun && report.tooOld > 0
              ? ` ${receipts(report.tooOld)} on older recaps can only be read from the recap itself, with Re-check.`
              : ""}
          </p>
          {report.dryRun && report.found > 0 ? (
            <>
              <p style={{ color: "var(--spark-text-meta)" }}>
                Spark did not save why they failed, so a few may be photos OpenAI could not read.
                Reading them again uses credits.
              </p>
              <button
                type="button"
                onClick={() => void run(true)}
                disabled={busy}
                className={buttonClass}
                style={buttonStyle}
              >
                Put {receipts(report.found)} back in line
              </button>
            </>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/**
 * Compact Ignite Admin AI Spend & Feature Breakdown card mounted inside
 * Workspace Settings (`/settings`) with live 24h / 7d / 30d timeframe switching.
 */
const AdminAiSpendCard: React.FC = () => {
  const [hours, setHours] = useState<AiTelemetryWindowHours>(168);
  const [tab, setTab] = useState<AiBreakdown>("feature");
  const [data, setData] = useState<AdminAiTelemetrySnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pinging, setPinging] = useState(false);
  const [pingError, setPingError] = useState<string | null>(null);
  const [diagnostic, setDiagnostic] = useState<AdminAiDiagnosticResult | null>(null);

  const load = useCallback(async (targetHours: AiTelemetryWindowHours) => {
    setLoading(true);
    setError(null);
    try {
      const snap = await fetchAdminAiTelemetry(targetHours);
      setData(snap);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load AI usage.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(hours);
  }, [hours, load]);

  const handleRunDiagnostic = useCallback(async () => {
    setPinging(true);
    setPingError(null);
    try {
      const res = await runAdminAiDiagnostic();
      setDiagnostic(res);
      void load(hours);
    } catch (err) {
      setPingError(
        err instanceof Error ? err.message : "Could not run live AI test.",
      );
    } finally {
      setPinging(false);
    }
  }, [hours, load]);

  const windowSpend = data ? (data.windowSpendUsd ?? data.dailySpendUsd) : 0;
  const breakdowns = data ? aiBreakdowns(data) : [];
  const active = breakdowns.find((b) => b.key === tab) ?? breakdowns[0];
  const rows = active?.rows ?? [];
  const coverage = data ? aiCoverage(data) : null;
  const limits = data ? aiDailyLimits(data) : null;

  // Follows the loaded figures, not the button just clicked.
  const shownHours = data?.windowHours ?? hours;
  const windowLabel = shownHours === 24 ? "24h" : shownHours === 168 ? "7d" : "30d";

  return (
    <section
      data-testid="admin-ai-spend-card"
      aria-label="AI usage and spend"
      className="rounded-xl p-4 space-y-3.5"
      style={{
        background: "rgba(var(--spark-ink-rgb),0.025)",
        border: "1px solid var(--spark-border)",
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="space-y-0.5 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <Activity size={15} strokeWidth={1.65} />
            <h3 className="text-sm font-semibold m-0">
              AI usage and spend
            </h3>
            {limits?.alert ? (
              <span className="chip chip-sm chip-orange">{limits.alert}</span>
            ) : (
              <span className="chip chip-sm chip-muted">Ignite Admin</span>
            )}
          </div>
          <p className="text-xs m-0" style={{ color: "var(--spark-text-meta)" }}>
            What Spark's AI features use, by feature, model, provider and brand.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div
            className="pill-group"
            role="tablist"
            aria-label="AI spend window"
          >
            {WINDOW_OPTIONS.map((opt) => (
              <button
                key={opt.hours}
                type="button"
                role="tab"
                aria-selected={hours === opt.hours}
                onClick={() => setHours(opt.hours)}
                className={`pill-btn ${hours === opt.hours ? "on" : ""}`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            data-testid="admin-ai-live-ping-btn"
            onClick={() => void handleRunDiagnostic()}
            disabled={pinging}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50"
            style={{
              border: "1px solid var(--spark-border)",
              background: "var(--spark-surface)",
              color: "var(--spark-text)",
            }}
          >
            <Zap size={13} strokeWidth={1.75} />
            {pinging ? "Testing…" : "Test live AI"}
          </button>
          <button
            type="button"
            onClick={() => void load(hours)}
            disabled={loading}
            aria-label="Refresh AI spend"
            className="p-1.5 rounded-lg cursor-pointer disabled:opacity-50"
            style={{
              border: "1px solid var(--spark-border)",
              background: "var(--spark-surface)",
              color: "var(--spark-text)",
            }}
          >
            <RefreshCw size={13} className={loading ? "animate-spin" : ""} />
          </button>
          <Link
            to="/system-health"
            className="px-2.5 py-1.5 rounded-lg text-xs font-semibold"
            style={{
              border: "1px solid var(--spark-border)",
              color: "var(--spark-text)",
              textDecoration: "none",
            }}
          >
            System Health →
          </Link>
        </div>
      </div>

      {error ? (
        <div
          className="rounded-lg px-3 py-2 text-xs"
          style={{
            background: "rgba(255,95,46,0.08)",
            border: "1px solid rgba(255,95,46,0.28)",
            color: "var(--spark-orange)",
          }}
        >
          {error}
        </div>
      ) : null}

      {pingError ? (
        <div
          className="rounded-lg px-3 py-2 text-xs"
          style={{
            background: "rgba(255,95,46,0.08)",
            border: "1px solid rgba(255,95,46,0.28)",
            color: "var(--spark-orange)",
          }}
        >
          {pingError}
        </div>
      ) : null}

      {diagnostic ? (
        <div
          data-testid="admin-ai-live-ping-results"
          className="rounded-lg p-3 space-y-2"
          style={{
            background: "var(--spark-surface)",
            border: "1px solid var(--spark-border)",
          }}
        >
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-1.5 text-xs font-semibold">
              {diagnostic.allConfiguredHealthy ? (
                <CheckCircle2 size={14} style={{ color: "var(--spark-ok-ink)" }} />
              ) : (
                <AlertTriangle size={14} style={{ color: "var(--spark-orange)" }} />
              )}
              <span>
                Live AI connectivity check:{" "}
                {diagnostic.allConfiguredHealthy
                  ? "All configured models reachable"
                  : "Issue detected on a configured provider"}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setDiagnostic(null)}
              className="text-xs cursor-pointer"
              style={{ color: "var(--spark-text-meta)" }}
            >
              Dismiss
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {diagnostic.probes.map((p) => {
              const title =
                p.tier === "frontier_reasoning"
                  ? "OpenAI Frontier"
                  : p.tier === "fast_extraction"
                    ? "OpenAI Fast"
                    : "Anthropic Claude";
              const badgeClass =
                p.status === "ok"
                  ? "chip-ok"
                  : p.status === "fallback" || p.status === "error"
                    ? "chip-orange"
                    : "chip-muted";
              return (
                <div
                  key={`${p.provider}-${p.tier}`}
                  className="rounded-lg p-2.5 space-y-1 text-xs"
                  style={{
                    background: "rgba(var(--spark-ink-rgb),0.02)",
                    border: "1px solid var(--spark-border)",
                  }}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="font-semibold">{title}</span>
                    <span className={`chip chip-sm ${badgeClass}`}>
                      {p.status === "ok"
                        ? "Live"
                        : p.status === "fallback"
                          ? "Fallback"
                          : p.status === "standby"
                            ? "Standby"
                            : p.status === "unconfigured"
                              ? "Unset"
                              : "Error"}
                    </span>
                  </div>
                  <div
                    className="mono text-xs"
                    style={{ color: "var(--spark-text-meta)" }}
                  >
                    {p.resolvedModel || p.requestedModel}
                    {p.latencyMs > 0 ? ` · ${p.latencyMs}ms` : ""}
                  </div>
                  {p.keyHint ? (
                    <div
                      className="mono text-xs"
                      style={{ color: "var(--spark-text-meta)" }}
                    >
                      Key: {p.keyHint}
                    </div>
                  ) : null}
                  {p.error ? (
                    <div
                      className="text-xs"
                      style={{ color: "var(--spark-orange)" }}
                    >
                      {p.error}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>
      ) : null}

      {loading && !data ? (
        <p className="text-xs m-0" style={{ color: "var(--spark-text-meta)" }}>
          Loading {windowLabel} AI usage telemetry…
        </p>
      ) : data && coverage && limits ? (
        <>
          {data.providers ? (
            <div
              data-testid="admin-ai-provider-routing"
              className="flex flex-wrap items-center gap-2 rounded-lg px-3 py-2 text-xs"
              style={{
                background: "var(--spark-surface)",
                border: "1px solid var(--spark-border)",
              }}
            >
              <span
                className="text-xs font-semibold"
                style={{ color: "var(--spark-text-meta)" }}
              >
                Routing
              </span>
              <span
                className={`chip chip-sm ${data.providers.openaiConfigured ? "chip-ok" : "chip-muted"}`}
              >
                OpenAI:{" "}
                {data.providers.openaiConfigured
                  ? `${
                      data.providers.proseProvider === "openai" ||
                      data.providers.askSparkProvider === "openai"
                        ? "Primary"
                        : "Active"
                    } (${data.providers.openaiReasoningModel || "gpt-6.2-sol"})`
                  : "Unset"}
              </span>
              <span
                className={`chip chip-sm ${data.providers.anthropicConfigured ? "chip-ok" : "chip-muted"}`}
              >
                Claude:{" "}
                {data.providers.anthropicConfigured
                  ? `Active (${data.providers.anthropicModel || "claude-sonnet-5-5"} · ${
                      data.providers.proseProvider === "anthropic" &&
                      data.providers.askSparkProvider === "anthropic"
                        ? "Prose & Ask Spark"
                        : data.providers.proseProvider === "anthropic"
                          ? "Prose"
                          : data.providers.askSparkProvider === "anthropic"
                            ? "Ask Spark"
                            : "Hot failover"
                    })`
                  : "Standby (set ANTHROPIC_API_KEY in Cloud Run)"}
              </span>
              <span
                className="text-xs ml-auto"
                style={{ color: "var(--spark-text-meta)" }}
              >
                Cross-provider failover:{" "}
                <strong style={{ color: "var(--spark-text)" }}>
                  {data.providers.failoverEnabled ? "On" : "Off"}
                </strong>
                {` · ${claudeTakeoverText(data) ?? "Claude taking over: not recorded"}`}
              </span>
            </div>
          ) : null}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div
              className="rounded-lg p-2.5"
              style={{
                background: "var(--spark-surface)",
                border: "1px solid var(--spark-border)",
              }}
            >
              <div
                className="mono text-xs"
                style={{
                  letterSpacing: "0.12em",
                  color: "var(--spark-text-meta)",
                }}
              >
                {windowLabel} est. spend
              </div>
              <div className="text-lg font-bold tab-num mt-0.5">
                {fmtUsd(windowSpend)}
              </div>
            </div>
            <div
              className="rounded-lg p-2.5"
              style={{
                background: "var(--spark-surface)",
                border: "1px solid var(--spark-border)",
              }}
            >
              <div
                className="mono text-xs"
                style={{
                  letterSpacing: "0.12em",
                  color: "var(--spark-text-meta)",
                }}
              >
                Last 24h / daily stop
              </div>
              <div
                className="text-lg font-bold tab-num mt-0.5"
                style={{
                  color: data.capExceeded
                    ? "var(--spark-orange)"
                    : "var(--spark-text)",
                }}
              >
                {fmtUsd(data.dailySpendUsd)}{" "}
                <span
                  className="text-xs font-normal"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  / {data.dailyCapUsd > 0 ? fmtUsd(data.dailyCapUsd) : "none set"}
                </span>
              </div>
            </div>
            <div
              className="rounded-lg p-2.5"
              style={{
                background: "var(--spark-surface)",
                border: "1px solid var(--spark-border)",
              }}
            >
              <div
                className="mono text-xs"
                style={{
                  letterSpacing: "0.12em",
                  color: "var(--spark-text-meta)",
                }}
              >
                Calls · cache hit
              </div>
              <div className="text-lg font-bold tab-num mt-0.5">
                {data.calls.toLocaleString()}{" "}
                <span
                  className="text-xs font-medium"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  · {coverage.recorded ? `${data.cacheHitRatePct.toFixed(0)}%` : NOT_RECORDED}
                </span>
              </div>
            </div>
            <div
              className="rounded-lg p-2.5"
              style={{
                background: "var(--spark-surface)",
                border: "1px solid var(--spark-border)",
              }}
            >
              <div
                className="mono text-xs"
                style={{
                  letterSpacing: "0.12em",
                  color: "var(--spark-text-meta)",
                }}
              >
                Fallbacks / errors
              </div>
              <div className="text-lg font-bold tab-num mt-0.5">
                {coverage.recorded || data.fallbacks > 0 || data.errors > 0
                  ? `${data.fallbacks} / ${data.errors}`
                  : NOT_RECORDED}
              </div>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs">
              <span className="tab-num" style={{ color: "var(--spark-text-secondary)" }}>
                {limits.text}
              </span>
              <span className="tab-num" style={{ color: "var(--spark-text-meta)" }}>
                {coverage.recorded
                  ? `${fmtTok(data.inputTokens)} in (${fmtTok(data.cachedTokens)} cached) · ${fmtTok(data.outputTokens)} out`
                  : "Tokens not recorded"}
              </span>
            </div>
            <div
              className="h-1.5 rounded-full overflow-hidden"
              style={{ background: "var(--spark-surface-2)" }}
            >
              <div
                className="h-full rounded-full transition-[width,background-color]"
                style={{
                  width: `${limits.pct}%`,
                  background: limits.color,
                }}
              />
            </div>
          </div>

          <div
            className="rounded-xl overflow-hidden"
            style={{
              background: "var(--spark-surface)",
              border: "1px solid var(--spark-border)",
            }}
          >
            <div
              className="px-3 py-2 flex flex-wrap items-center justify-between gap-2"
              style={{ borderBottom: "1px solid var(--spark-border)" }}
            >
              <span
                className="mono text-xs"
                style={{
                  letterSpacing: "0.12em",
                  color: "var(--spark-text-meta)",
                }}
              >
                {windowLabel} split by
              </span>
              <div
                className="pill-group flex-wrap"
                role="tablist"
                aria-label="Admin AI breakdown dimension"
              >
                {breakdowns.map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    role="tab"
                    aria-selected={active?.key === item.key}
                    onClick={() => setTab(item.key)}
                    className={`pill-btn ${active?.key === item.key ? "on" : ""}`}
                  >
                    {item.label}
                    {coverage.recorded ? ` (${item.rows.length})` : ""}
                  </button>
                ))}
              </div>
            </div>

            {rows.length === 0 ? (
              <p
                className="px-3 py-3 text-xs m-0"
                style={{ color: "var(--spark-text-meta)" }}
              >
                {coverage.recorded
                  ? `No AI calls in the last ${windowLabel}.`
                  : `${NOT_RECORDED} for the last ${windowLabel}.`}
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr
                      className="text-left mono"
                      style={{
                        fontSize: 12,
                        letterSpacing: "0.12em",
                        color: "var(--spark-text-meta)",
                        background: "var(--spark-surface-2)",
                        borderBottom: "1px solid var(--spark-border)",
                      }}
                    >
                      <th className="px-3 py-2">{active?.label}</th>
                      <th className="px-3 py-2 text-right">Calls</th>
                      <th className="px-3 py-2 text-right hidden sm:table-cell">Cache</th>
                      <th className="px-3 py-2 text-right">Est. spend</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.slice(0, 6).map((row) => (
                      <tr
                        key={row.key}
                        style={{ borderBottom: "1px solid var(--spark-border)" }}
                      >
                        <td className="px-3 py-2 font-medium truncate max-w-[200px]">
                          {aiRowLabel(active?.key ?? "feature", row.key)}
                        </td>
                        <td className="px-3 py-2 text-right tab-num">
                          {row.calls.toLocaleString()}
                        </td>
                        <td
                          className="px-3 py-2 text-right tab-num hidden sm:table-cell"
                          style={{ color: "var(--spark-text-meta)" }}
                        >
                          {row.cacheHitRatePct.toFixed(0)}%
                        </td>
                        <td className="px-3 py-2 text-right tab-num font-semibold">
                          {fmtUsd(row.spendUsd)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <p className="text-xs" style={{ color: "var(--spark-text-meta)" }}>
            {rows.length > 6
              ? `Showing 6 of ${rows.length}. System Health lists them all. `
              : ""}
            {coverage.note ? `${coverage.note} ` : ""}
            {AI_ESTIMATE_NOTE}
          </p>

          <ReceiptRequeueSection />

          {data.chatQuality ? (
            <ChatQualitySection chatQuality={data.chatQuality} />
          ) : null}
        </>
      ) : null}
    </section>
  );
};

export default AdminAiSpendCard;
