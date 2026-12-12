import React, { useCallback, useEffect, useState } from "react";
import { Link } from "react-router";
import { Activity, RefreshCw } from "lucide-react";
import {
  fetchAdminAiTelemetry,
  type AdminAiTelemetrySnapshot,
  type AiTelemetryWindowHours,
} from "./adminAiTelemetryClient";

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
                OpenAI: {data.providers.openaiConfigured ? `Active (${data.providers.openaiReasoningModel || "gpt-6.3-astra"})` : "Unset"}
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
                            : "Failover"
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
                className="mono text-[10px]"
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
                className="mono text-[10px]"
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
                className="mono text-[10px]"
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
                className="mono text-[10px]"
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
                className="h-full rounded-full transition-all"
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
                className="mono text-[10px]"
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
                        fontSize: 10,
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
        </>
      ) : null}
    </section>
  );
};

export default AdminAiSpendCard;
