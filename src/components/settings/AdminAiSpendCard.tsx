import React, { useCallback, useEffect, useState } from "react";
import { Link } from "react-router";
import { Activity, AlertTriangle, CheckCircle2, RefreshCw, Zap } from "lucide-react";
import {
  fetchAdminAiTelemetry,
  runAdminAiDiagnostic,
  type AdminAiChatQuality,
  type AdminAiDiagnosticResult,
  type AdminAiTelemetrySnapshot,
  type AdminAiThumbsDownCluster,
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
  const up = typeof chatQuality.thumbsUp === "number" ? chatQuality.thumbsUp : 0;
  const down = typeof chatQuality.thumbsDown === "number" ? chatQuality.thumbsDown : 0;
  const totalFeedback = up + down;
  const helpfulPct = totalFeedback > 0 ? Math.round((up / totalFeedback) * 100) : null;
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
            Ask Spark Quality &amp; Cache
          </h4>
          <p className="text-[11px] m-0" style={{ color: "var(--spark-text-meta)" }}>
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
            className="mono text-[11px]"
            style={{ letterSpacing: "0.12em", color: "var(--spark-text-meta)" }}
          >
            CACHE HIT
          </div>
          <div className="text-base font-bold tab-num mt-0.5">
            {typeof chatQuality.cacheHitPct === "number"
              ? `${chatQuality.cacheHitPct.toFixed(1)}%`
              : "—"}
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
            className="mono text-[11px]"
            style={{ letterSpacing: "0.12em", color: "var(--spark-text-meta)" }}
          >
            AVG REASONING
          </div>
          <div className="text-base font-bold tab-num mt-0.5">
            {typeof chatQuality.avgReasoningTokens === "number"
              ? `${Math.round(chatQuality.avgReasoningTokens).toLocaleString()} tok`
              : "—"}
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
            className="mono text-[11px]"
            style={{ letterSpacing: "0.12em", color: "var(--spark-text-meta)" }}
          >
            THUMBS UP / DOWN
          </div>
          <div className="text-base font-bold tab-num mt-0.5">
            {up.toLocaleString()}{" "}
            <span className="text-xs font-normal" style={{ color: "var(--spark-text-meta)" }}>
              / {down.toLocaleString()}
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
            className="mono text-[11px]"
            style={{ letterSpacing: "0.12em", color: "var(--spark-text-meta)" }}
          >
            UNSUPPORTED
          </div>
          <div
            className="text-base font-bold tab-num mt-0.5"
            style={{
              color:
                unsupported != null && unsupported > 0
                  ? "var(--spark-orange)"
                  : "var(--spark-text)",
            }}
          >
            {unsupported != null ? unsupported.toLocaleString() : "—"}
          </div>
        </div>
      </div>

      {clusters.length > 0 ? (
        <div className="space-y-1.5 pt-1">
          <div
            className="mono text-[11px]"
            style={{ letterSpacing: "0.1em", color: "var(--spark-text-meta)" }}
          >
            TOP THUMBS-DOWN CLUSTERS
          </div>
          <div className="flex flex-wrap gap-1.5">
            {clusters.slice(0, 6).map((item, idx) => {
              const { label, count } = normalizeClusterItem(item);
              return (
                <span
                  key={`${label}-${idx}`}
                  className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-[11px]"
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

function fmtUsd(n: number): string {
  return `$${n < 0.01 && n > 0 ? n.toFixed(4) : n.toFixed(2)}`;
}

function fmtTok(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return String(n);
}

/**
 * Compact Ignite Admin AI Spend & Feature Breakdown card mounted inside
 * Workspace Settings (`/settings`) with live 24h / 7d / 30d timeframe switching.
 */
const AdminAiSpendCard: React.FC = () => {
  const [hours, setHours] = useState<AiTelemetryWindowHours>(168);
  const [tab, setTab] = useState<"feature" | "model" | "tenant">("feature");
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
  const dailySpend = data?.dailySpendUsd ?? 0;
  const dailyCap = data?.dailyCapUsd ?? 50;
  const capPct =
    dailyCap > 0 ? Math.min(100, Math.round((dailySpend / dailyCap) * 100)) : 0;
  const rows =
    !data
      ? []
      : tab === "model"
        ? data.byModel
        : tab === "tenant"
          ? data.byTenant
          : data.byFeature;

  const windowLabel = hours === 24 ? "24h" : hours === 168 ? "7d" : "30d";

  return (
    <section
      data-testid="admin-ai-spend-card"
      aria-label="AI Usage and Spend Breakdown"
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
              AI Usage &amp; Spend Breakdown
            </h3>
            {data?.capExceeded ? (
              <span className="chip chip-sm chip-orange">Daily cap hit</span>
            ) : (
              <span className="chip chip-sm chip-muted">Ignite Admin</span>
            )}
          </div>
          <p className="text-xs m-0" style={{ color: "var(--spark-text-meta)" }}>
            OpenAI &amp; Claude prose, Ask Spark, OCR, photo tagging, and Visual Studio spend vs. shared daily budget.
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
                Live AI Connectivity Check —{" "}
                {diagnostic.allConfiguredHealthy
                  ? "All configured models reachable"
                  : "Issue detected on a configured provider"}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setDiagnostic(null)}
              className="text-[11px] cursor-pointer"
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
                    className="mono text-[11px]"
                    style={{ color: "var(--spark-text-meta)" }}
                  >
                    {p.resolvedModel || p.requestedModel}
                    {p.latencyMs > 0 ? ` · ${p.latencyMs}ms` : ""}
                  </div>
                  {p.keyHint ? (
                    <div
                      className="mono text-[11px]"
                      style={{ color: "var(--spark-text-meta)" }}
                    >
                      Key: {p.keyHint}
                    </div>
                  ) : null}
                  {p.error ? (
                    <div
                      className="text-[11px]"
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
      ) : data ? (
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
                className="mono text-[11px] uppercase font-semibold"
                style={{ letterSpacing: "0.08em", color: "var(--spark-text-meta)" }}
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
                className="text-[11px] ml-auto"
                style={{ color: "var(--spark-text-meta)" }}
              >
                Cross-provider failover:{" "}
                <strong style={{ color: "var(--spark-text)" }}>
                  {data.providers.failoverEnabled ? "On" : "Off"}
                </strong>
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
                className="mono text-[11px]"
                style={{
                  letterSpacing: "0.12em",
                  color: "var(--spark-text-meta)",
                }}
              >
                {windowLabel.toUpperCase()} EST. SPEND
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
                className="mono text-[11px]"
                style={{
                  letterSpacing: "0.12em",
                  color: "var(--spark-text-meta)",
                }}
              >
                24H VS CAP
              </div>
              <div
                className="text-lg font-bold tab-num mt-0.5"
                style={{
                  color: data.capExceeded
                    ? "var(--spark-orange)"
                    : "var(--spark-text)",
                }}
              >
                {fmtUsd(dailySpend)}{" "}
                <span
                  className="text-xs font-normal"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  / {fmtUsd(dailyCap)}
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
                className="mono text-[11px]"
                style={{
                  letterSpacing: "0.12em",
                  color: "var(--spark-text-meta)",
                }}
              >
                CALLS · CACHE HIT
              </div>
              <div className="text-lg font-bold tab-num mt-0.5">
                {data.calls.toLocaleString()}{" "}
                <span
                  className="text-xs font-medium"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  · {data.cacheHitRatePct.toFixed(0)}%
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
                className="mono text-[11px]"
                style={{
                  letterSpacing: "0.12em",
                  color: "var(--spark-text-meta)",
                }}
              >
                FALLBACKS / ERR
              </div>
              <div
                className="text-lg font-bold tab-num mt-0.5"
                style={{
                  color:
                    data.errors > 0
                      ? "var(--spark-orange)"
                      : "var(--spark-text)",
                }}
              >
                {data.fallbacks} / {data.errors}
              </div>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px]">
              <span style={{ color: "var(--spark-text-secondary)" }}>
                Rolling 24h daily cap utilization ({capPct}%)
              </span>
              <span className="tab-num" style={{ color: "var(--spark-text-meta)" }}>
                {fmtTok(data.inputTokens)} in ({fmtTok(data.cachedTokens)} cached) · {fmtTok(data.outputTokens)} out
              </span>
            </div>
            <div
              className="h-1.5 rounded-full overflow-hidden"
              style={{ background: "var(--spark-surface-2)" }}
            >
              <div
                className="h-full rounded-full transition-[width,background-color]"
                style={{
                  width: `${capPct}%`,
                  background: data.capExceeded
                    ? "var(--spark-orange)"
                    : capPct >= 80
                      ? "var(--spark-gold)"
                      : "var(--spark-lime)",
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
                className="mono text-[11px]"
                style={{
                  letterSpacing: "0.12em",
                  color: "var(--spark-text-meta)",
                }}
              >
                TOP {windowLabel.toUpperCase()} BY
              </span>
              <div
                className="pill-group"
                role="tablist"
                aria-label="Admin AI breakdown dimension"
              >
                {(
                  [
                    { id: "feature" as const, label: `Feature (${data.byFeature.length})` },
                    { id: "model" as const, label: `Model (${data.byModel.length})` },
                    { id: "tenant" as const, label: `Brand (${data.byTenant.length})` },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    role="tab"
                    aria-selected={tab === item.id}
                    onClick={() => setTab(item.id)}
                    className={`pill-btn ${tab === item.id ? "on" : ""}`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            {rows.length === 0 ? (
              <p
                className="px-3 py-3 text-xs m-0"
                style={{ color: "var(--spark-text-meta)" }}
              >
                No OpenAI calls recorded in this {windowLabel} window yet.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr
                      className="text-left mono"
                      style={{
                        fontSize: 11,
                        letterSpacing: "0.12em",
                        color: "var(--spark-text-meta)",
                        background: "var(--spark-surface-2)",
                        borderBottom: "1px solid var(--spark-border)",
                      }}
                    >
                      <th className="px-3 py-2">{tab.toUpperCase()}</th>
                      <th className="px-3 py-2 text-right">CALLS</th>
                      <th className="px-3 py-2 text-right">CACHE</th>
                      <th className="px-3 py-2 text-right">EST. SPEND</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.slice(0, 6).map((row) => (
                      <tr
                        key={row.key}
                        style={{ borderBottom: "1px solid var(--spark-border)" }}
                      >
                        <td className="px-3 py-2 font-medium mono truncate max-w-[200px]">
                          {row.key}
                        </td>
                        <td className="px-3 py-2 text-right tab-num">
                          {row.calls.toLocaleString()}
                        </td>
                        <td
                          className="px-3 py-2 text-right tab-num"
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

          {data.chatQuality ? (
            <ChatQualitySection chatQuality={data.chatQuality} />
          ) : null}
        </>
      ) : null}
    </section>
  );
};

export default AdminAiSpendCard;
