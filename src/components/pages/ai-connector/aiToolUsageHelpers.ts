/** Pure helpers for summarizing 30-day AI connector tool usage telemetry. */

export interface AiToolUsageRow {
  tool: string;
  callsLast30Days: number;
  errorsLast30Days: number;
  avgLatencyMs?: number | null;
}

export interface AiToolUsageSummary {
  totalCalls: number;
  totalErrors: number;
  maxCalls: number;
  avgLatencyMs: number | null;
  rows: Array<
    AiToolUsageRow & {
      callShareRatio: number;
      errorRatePct: number;
    }
  >;
}

export function summarizeAiToolUsage(
  rawRows: ReadonlyArray<AiToolUsageRow | null | undefined> | null | undefined,
): AiToolUsageSummary {
  const cleaned: AiToolUsageRow[] = [];
  for (const row of rawRows ?? []) {
    if (!row || !row.tool) continue;
    cleaned.push({
      tool: row.tool,
      callsLast30Days: Math.max(0, Number(row.callsLast30Days) || 0),
      errorsLast30Days: Math.max(0, Number(row.errorsLast30Days) || 0),
      avgLatencyMs:
        typeof row.avgLatencyMs === "number" && Number.isFinite(row.avgLatencyMs)
          ? Math.max(0, Math.round(row.avgLatencyMs))
          : null,
    });
  }

  cleaned.sort(
    (a, b) => b.callsLast30Days - a.callsLast30Days || a.tool.localeCompare(b.tool),
  );

  let totalCalls = 0;
  let totalErrors = 0;
  let maxCalls = 0;
  let weightedLatencySum = 0;
  let weightedLatencyCalls = 0;

  for (const row of cleaned) {
    totalCalls += row.callsLast30Days;
    totalErrors += row.errorsLast30Days;
    if (row.callsLast30Days > maxCalls) maxCalls = row.callsLast30Days;
    if (row.avgLatencyMs != null && row.callsLast30Days > 0) {
      weightedLatencySum += row.avgLatencyMs * row.callsLast30Days;
      weightedLatencyCalls += row.callsLast30Days;
    }
  }

  return {
    totalCalls,
    totalErrors,
    maxCalls,
    avgLatencyMs:
      weightedLatencyCalls > 0
        ? Math.round(weightedLatencySum / weightedLatencyCalls)
        : null,
    rows: cleaned.map((row) => ({
      ...row,
      callShareRatio: maxCalls > 0 ? row.callsLast30Days / maxCalls : 0,
      errorRatePct:
        row.callsLast30Days > 0
          ? Math.round((row.errorsLast30Days / row.callsLast30Days) * 1000) / 10
          : 0,
    })),
  };
}

export function formatToolDisplayName(tool: string): string {
  const clean = tool.replace(/^spark_/, "").replace(/[_-]+/g, " ").trim();
  if (!clean) return tool;
  return clean.charAt(0).toUpperCase() + clean.slice(1);
}

export function formatToolLatency(ms: number | null | undefined): string {
  if (typeof ms !== "number" || !Number.isFinite(ms)) return "—";
  if (ms >= 1000) {
    return `${(ms / 1000).toFixed(1)} s`;
  }
  return `${Math.round(ms)} ms`;
}
