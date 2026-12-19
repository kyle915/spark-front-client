export interface PinnedProofInsight {
  id: string;
  source: "sku_scorecard" | "shelf_voice";
  title: string;
  summary: string;
  windowLabel: string;
  pinnedAt: string;
}

export function pinnedInsightsStorageKey(tenantId: string | number): string {
  return `spark:proof-pack-insights:${tenantId}`;
}

export function loadPinnedProofInsights(
  tenantId: string | number | null | undefined,
): PinnedProofInsight[] {
  if (!tenantId || typeof localStorage === "undefined") return [];
  try {
    const raw = localStorage.getItem(pinnedInsightsStorageKey(tenantId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as PinnedProofInsight[]) : [];
  } catch {
    return [];
  }
}

export function togglePinnedProofInsight(
  tenantId: string | number,
  insight: Omit<PinnedProofInsight, "pinnedAt">,
): { pinned: boolean; items: PinnedProofInsight[] } {
  const existing = loadPinnedProofInsights(tenantId);
  const idx = existing.findIndex((item) => item.id === insight.id);
  let next: PinnedProofInsight[];
  let pinned: boolean;
  if (idx >= 0) {
    next = existing.filter((item) => item.id !== insight.id);
    pinned = false;
  } else {
    next = [
      { ...insight, pinnedAt: new Date().toISOString() },
      ...existing,
    ].slice(0, 25);
    pinned = true;
  }
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(
        pinnedInsightsStorageKey(tenantId),
        JSON.stringify(next),
      );
    }
  } catch {
    /* ignore storage quota failures */
  }
  return { pinned, items: next };
}
