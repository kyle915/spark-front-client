/**
 * Ignite Admin REST client for rolling 24h / 7d / 30d OpenAI spend & telemetry
 * (`GET /api/admin/ai-telemetry?hours=24|168|720`).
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
  dailyCapUsd: number;
  capExceeded: boolean;
  promptCacheRetention: string;
  storeDisabled: boolean;
  providers?: AdminAiProvidersMeta;
  chatQuality?: AdminAiChatQuality | null;
  byFeature: AdminAiTelemetryRow[];
  byModel: AdminAiTelemetryRow[];
  byTenant: AdminAiTelemetryRow[];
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
