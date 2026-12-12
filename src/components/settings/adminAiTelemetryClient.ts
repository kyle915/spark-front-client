/**
 * Ignite Admin REST client for rolling 24h / 7d / 30d OpenAI spend & telemetry
 * (`GET /api/admin/ai-telemetry?hours=24|168|720`).
 */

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
  byFeature: AdminAiTelemetryRow[];
  byModel: AdminAiTelemetryRow[];
  byTenant: AdminAiTelemetryRow[];
}

function apiOrigin(): string {
  try {
    return new URL(import.meta.env.VITE_GRAPHQL_ENDPOINT as string).origin;
  } catch {
    return "";
  }
}

function authHeader(): Record<string, string> {
  let token: string | null = null;
  try {
    token =
      typeof localStorage !== "undefined"
        ? localStorage.getItem("@token")
        : null;
  } catch {
    token = null;
  }
  return token ? { Authorization: `JWT ${token}` } : {};
}

export async function fetchAdminAiTelemetry(
  hours: AiTelemetryWindowHours,
): Promise<AdminAiTelemetrySnapshot> {
  const url = `${apiOrigin()}/api/admin/ai-telemetry?hours=${encodeURIComponent(String(hours))}`;
  const resp = await fetch(url, {
    method: "GET",
    headers: {
      Accept: "application/json",
      ...authHeader(),
    },
  });
  if (!resp.ok) {
    let msg = `Could not load AI spend telemetry (${resp.status})`;
    try {
      const data = (await resp.json()) as { message?: string; error?: string };
      if (data?.message) msg = data.message;
    } catch {
      /* ignore */
    }
    throw new Error(msg);
  }
  const body = (await resp.json()) as {
    ok?: boolean;
    telemetry?: AdminAiTelemetrySnapshot;
  };
  if (!body?.telemetry) {
    throw new Error("Malformed AI telemetry response.");
  }
  return body.telemetry;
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
  const resp = await fetch(url, {
    method: "POST",
    headers: {
      Accept: "application/json",
      ...authHeader(),
    },
  });
  if (!resp.ok) {
    let msg = `Live AI test failed (${resp.status})`;
    try {
      const data = (await resp.json()) as { message?: string; error?: string };
      if (data?.message) msg = data.message;
    } catch {
      /* ignore */
    }
    throw new Error(msg);
  }
  const body = (await resp.json()) as {
    ok?: boolean;
    diagnostic?: AdminAiDiagnosticResult;
  };
  if (!body?.diagnostic) {
    throw new Error("Malformed AI diagnostic response.");
  }
  return body.diagnostic;
}
