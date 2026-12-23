/**
 * Ignite Admin REST client for rolling 24h / 7d / 30d AI spend & telemetry
 * (`GET /api/admin/ai-telemetry?hours=24|168|720`), and the wording the
 * Settings card and System Health share.
 */

import { apiOrigin, requestJson } from "@/api/httpClient";

export type AiTelemetryWindowHours = 24 | 168 | 720;

export interface AdminAiTelemetryRow {
  key: string;
  calls: number;
  errors: number;
  fallbacks: number;
  inputTokens: number;
  cachedTokens: number;
  outputTokens: number;
  cacheHitRatePct: number;
  spendUsd: number;
}

export interface AdminAiProvidersMeta {
  openaiConfigured: boolean;
  anthropicConfigured: boolean;
  proseProvider: "anthropic" | "openai" | "none" | string;
  askSparkProvider: "anthropic" | "openai" | "none" | string;
  failoverEnabled: boolean;
  anthropicModel?: string;
  anthropicSmallModel?: string;
  openaiModel?: string;
  openaiReasoningModel?: string;
}

export interface AdminAiThumbsDownCluster {
  label?: string;
  cluster?: string;
  topic?: string;
  reason?: string;
  count?: number;
}

export interface AdminAiChatQuality {
  turnsTotal?: number | null;
  /** False when Ask Spark's token counts were not saved for this period. */
  tokensRecorded?: boolean | null;
  cacheHitPct?: number | null;
  avgReasoningTokens?: number | null;
  thumbsUp?: number | null;
  thumbsDown?: number | null;
  unsupportedTurns?: number | null;
  topThumbsDownClusters?: ReadonlyArray<string | AdminAiThumbsDownCluster> | null;
}

export interface AdminAiTelemetrySnapshot {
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
  windowSpendUsd?: number;
  dailySpendUsd: number;
  /** The daily warning. 0 when it is off, missing from an older server. */
  dailyWarnUsd?: number;
  /** The daily stop. 0 when it is off. */
  dailyCapUsd: number;
  warnExceeded?: boolean;
  capExceeded: boolean;
  /** How often Claude answered because OpenAI could not. */
  claudeTakeovers?: number;
  /** Calls the split below covers, and the ones only the total knows about. */
  recordedCalls?: number;
  unrecordedCalls?: number;
  unrecordedSpendUsd?: number;
  promptCacheRetention: string;
  storeDisabled: boolean;
  providers?: AdminAiProvidersMeta;
  chatQuality?: AdminAiChatQuality | null;
  byFeature: AdminAiTelemetryRow[];
  byModel: AdminAiTelemetryRow[];
  byProvider?: AdminAiTelemetryRow[];
  byTenant: AdminAiTelemetryRow[];
}

/** Shown where a figure was never saved. A 0 there would be wrong. */
export const NOT_RECORDED = "Not recorded";

export const AI_ESTIMATE_NOTE =
  "Costs are estimates from the published prices. Live voice runs directly between the browser and OpenAI, so Spark cannot see what it costs and it is not in these figures.";

export type AiBreakdown = "feature" | "model" | "provider" | "tenant";

export function fmtAiUsd(n: number): string {
  return `$${n < 0.01 && n > 0 ? n.toFixed(4) : n.toFixed(2)}`;
}

/** The tabs of the split, each with its rows. */
export function aiBreakdowns(
  ai: AdminAiTelemetrySnapshot,
): { key: AiBreakdown; label: string; rows: AdminAiTelemetryRow[] }[] {
  return [
    { key: "feature", label: "Feature", rows: ai.byFeature },
    { key: "model", label: "Model", rows: ai.byModel },
    ...(ai.byProvider
      ? [{ key: "provider" as const, label: "Provider", rows: ai.byProvider }]
      : []),
    { key: "tenant", label: "Brand", rows: ai.byTenant },
  ];
}

const PROVIDER_NAMES: Record<string, string> = {
  openai: "OpenAI",
  anthropic: "Claude",
  google: "Gemini",
};

/** A row's name in plain words: "receipt_reading" is "Receipt reading". */
export function aiRowLabel(by: AiBreakdown, key: string): string {
  if (by === "model") return key;
  if (by === "provider") return PROVIDER_NAMES[key] ?? key;
  if (by === "tenant") {
    if (key === "platform") return "No brand recorded";
    const match = /^(\d+):(.*)$/.exec(key);
    return match ? match[2] || `Brand ${match[1]}` : key;
  }
  if (key === "unknown") return "Not labeled";
  const words = key
    .replace(/[_:]+/g, " ")
    .trim()
    .replace(/\b(ai|ba|kpi|qa|sku)\b/g, (word) => word.toUpperCase())
    .replace(/\bspark\b/g, "Spark");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/**
 * What the split covers. Calls from before it was saved have a cost and
 * nothing else, so their tokens, errors and names are not recorded.
 */
export function aiCoverage(ai: AdminAiTelemetrySnapshot): {
  recorded: boolean;
  note: string | null;
} {
  const known = ai.recordedCalls ?? ai.byFeature.reduce((sum, r) => sum + r.calls, 0);
  const missing = ai.unrecordedCalls ?? Math.max(0, ai.calls - known);
  if (missing === 0) return { recorded: true, note: null };
  const one = missing === 1;
  const cost = ai.unrecordedSpendUsd ? ` (${fmtAiUsd(ai.unrecordedSpendUsd)})` : "";
  return {
    recorded: known > 0,
    note:
      `${missing.toLocaleString()} ${one ? "call" : "calls"}${cost} ${one ? "was" : "were"} ` +
      `saved without these details, so only the total includes ${one ? "it" : "them"}.`,
  };
}

/** How the last 24 hours compare with the daily warning and the daily stop. */
export function aiDailyLimits(ai: AdminAiTelemetrySnapshot): {
  pct: number;
  text: string;
  alert: string | null;
  color: string;
} {
  const stop = ai.dailyCapUsd;
  const pct = stop > 0 ? Math.min(100, Math.round((ai.dailySpendUsd / stop) * 100)) : 0;
  const used = `Last 24 hours: ${fmtAiUsd(ai.dailySpendUsd)}`;
  const warning = ai.dailyWarnUsd ? ` Warning at ${fmtAiUsd(ai.dailyWarnUsd)}.` : "";
  return {
    pct,
    text:
      (stop > 0
        ? `${used} of the ${fmtAiUsd(stop)} daily stop (${pct}%).`
        : `${used}. No daily stop is set.`) + warning,
    alert: ai.capExceeded
      ? "Daily stop reached, AI is paused"
      : ai.warnExceeded
        ? "Daily warning reached, catch-up jobs are paused"
        : null,
    color: ai.capExceeded
      ? "var(--spark-orange)"
      : ai.warnExceeded || pct >= 80
        ? "var(--spark-gold)"
        : "var(--spark-lime)",
  };
}

/** "Claude took over 3 times", or null when that was not recorded. */
export function claudeTakeoverText(ai: AdminAiTelemetrySnapshot): string | null {
  const times = ai.claudeTakeovers;
  if (times === undefined || (times === 0 && !aiCoverage(ai).recorded)) return null;
  return `Claude took over ${times.toLocaleString()} ${times === 1 ? "time" : "times"}`;
}

/** Ask Spark's figures as text. */
export function askSparkFigures(q: AdminAiChatQuality): {
  cacheHit: string;
  reasoning: string;
  thumbsUp: string;
  thumbsDown: string;
  helpfulPct: number | null;
} {
  // Nothing saves a thumbs up yet, and older servers send 0 for it.
  const up = q.thumbsUp || null;
  const down = q.thumbsDown ?? 0;
  const recorded = q.tokensRecorded ?? Boolean(q.cacheHitPct || q.avgReasoningTokens);
  const tokens = (value: number | null | undefined, show: (n: number) => string) => {
    if (q.turnsTotal === 0) return "—";
    return recorded && typeof value === "number" ? show(value) : NOT_RECORDED;
  };
  return {
    cacheHit: tokens(q.cacheHitPct, (n) => `${n.toFixed(1)}%`),
    reasoning: tokens(q.avgReasoningTokens, (n) => Math.round(n).toLocaleString()),
    thumbsUp: up === null ? NOT_RECORDED : up.toLocaleString(),
    thumbsDown: down.toLocaleString(),
    helpfulPct: up === null ? null : Math.round((up / (up + down)) * 100),
  };
}

export async function fetchAdminAiTelemetry(
  hours: AiTelemetryWindowHours,
): Promise<AdminAiTelemetrySnapshot> {
  const url = `${apiOrigin()}/api/admin/ai-telemetry?hours=${encodeURIComponent(String(hours))}`;
  const body = await requestJson<{
    ok?: boolean;
    telemetry?: AdminAiTelemetrySnapshot;
    chatQuality?: AdminAiChatQuality | null;
  }>(
    url,
    { method: "GET" },
    { fallbackError: "Could not load AI spend telemetry" },
  );
  if (!body?.telemetry) {
    throw new Error("Malformed AI telemetry response.");
  }
  return {
    ...body.telemetry,
    chatQuality: body.chatQuality ?? body.telemetry.chatQuality ?? null,
  };
}

export interface AdminAiDiagnosticProbe {
  provider: "openai" | "anthropic" | string;
  tier: string;
  configured: boolean;
  ok: boolean;
  status: "ok" | "fallback" | "standby" | "unconfigured" | "error" | string;
  requestedModel: string;
  resolvedModel: string | null;
  latencyMs: number;
  promptTokens: number;
  completionTokens: number;
  keyHint: string;
  error: string | null;
}

export interface AdminAiDiagnosticResult {
  probes: AdminAiDiagnosticProbe[];
  providers?: AdminAiProvidersMeta;
  allConfiguredHealthy: boolean;
}

export async function runAdminAiDiagnostic(): Promise<AdminAiDiagnosticResult> {
  const url = `${apiOrigin()}/api/admin/ai-telemetry/ping`;
  const body = await requestJson<{
    ok?: boolean;
    diagnostic?: AdminAiDiagnosticResult;
  }>(
    url,
    { method: "POST" },
    { fallbackError: "Live AI test failed" },
  );
  if (!body?.diagnostic) {
    throw new Error("Malformed AI diagnostic response.");
  }
  return body.diagnostic;
}

/** Receipts that used up their tries while the AI was failing. */
export interface AdminReceiptRequeueReport {
  dryRun: boolean;
  sinceDays: number;
  found: number;
  tooOld: number;
  byBrand: { brand: string; count: number }[];
  requeued: number;
}

/** Lists the receipts. Only `apply` puts them back in line. */
export async function requeueReceipts(apply: boolean): Promise<AdminReceiptRequeueReport> {
  const body = await requestJson<{ ok?: boolean; receipts?: AdminReceiptRequeueReport }>(
    `${apiOrigin()}/api/admin/ai-telemetry/requeue-receipts`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ apply }),
    },
    { fallbackError: apply ? "Could not put the receipts back" : "Could not check receipts" },
  );
  if (!body?.receipts) {
    throw new Error("Malformed receipt response.");
  }
  return body.receipts;
}
