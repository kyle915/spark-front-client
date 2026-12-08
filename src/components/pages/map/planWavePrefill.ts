import type { Store } from "./accountStores";
import { matchesStoreSignal, type StoreSignalRow } from "./storeSignals";

export interface PlanWaveParams {
  count: number;
  activationPlanId?: string;
  openSheet?: boolean;
}

export interface PlanWaveReadinessInput {
  accountListStatus: "off" | "loading" | "ready" | "error";
  signalsSettledForTenant: string | null;
  tenantId: string | null | undefined;
  territoryHydrated: boolean;
}

export function isPlanWaveAsyncReady(input: PlanWaveReadinessInput): boolean {
  if (input.accountListStatus === "loading") return false;
  if (input.signalsSettledForTenant !== (input.tenantId || "")) return false;
  if (!input.territoryHydrated) return false;
  return true;
}

export function parsePlanWaveParams(
  searchParams: URLSearchParams,
): PlanWaveParams | null {
  if (searchParams.get("planWave") !== "1") return null;
  const raw = Number(searchParams.get("count") ?? "");
  if (!Number.isFinite(raw) || raw < 1) return null;
  const rawPlanId = (searchParams.get("planId") ?? "").trim();
  const openSheet = searchParams.get("openSheet") === "1";
  return {
    count: Math.min(100, Math.max(1, Math.round(raw))),
    ...(rawPlanId ? { activationPlanId: rawPlanId } : {}),
    ...(openSheet ? { openSheet: true } : {}),
  };
}

export function stripPlanWaveSearchParams(
  searchParams: URLSearchParams,
): URLSearchParams {
  const next = new URLSearchParams(searchParams);
  next.delete("planWave");
  next.delete("count");
  next.delete("planId");
  next.delete("openSheet");
  return next;
}

function lastVisitMs(iso: string | null): number {
  if (!iso) return 0;
  const parsed = Date.parse(iso);
  return Number.isFinite(parsed) ? parsed : 0;
}

function storePriorityTier(
  store: Store,
  signals: ReadonlyArray<StoreSignalRow>,
): number {
  if (matchesStoreSignal(store, signals, true)) return 0;
  if (store.coverage === "never_visited" && store.onList) return 1;
  if (store.coverage === "never_visited") return 2;
  if (store.coverage === "repeat") return 3;
  return 4; // sampled
}

/**
 * Pick top `count` unscheduled doors with a valid street address for a
 * Program Pacing wave, prioritizing:
 * 1. OOS / buyer reorder store signals
 * 2. Never-visited doors from the brand's account list
 * 3. Other never-visited doors
 * 4. Overdue repeat / sampled doors (oldest lastVisitDate first)
 */
export function pickRecommendedWaveDoors(
  stores: ReadonlyArray<Store>,
  signals: ReadonlyArray<StoreSignalRow>,
  count: number,
): Store[] {
  const limit = Math.min(100, Math.max(1, Math.round(count || 1)));
  const candidates = stores.filter(
    (s) => !s.planned && s.address.trim().length > 0,
  );
  const sorted = [...candidates].sort((a, b) => {
    const tierDiff =
      storePriorityTier(a, signals) - storePriorityTier(b, signals);
    if (tierDiff !== 0) return tierDiff;
    if (a.position !== null && b.position === null) return -1;
    if (a.position === null && b.position !== null) return 1;
    if (a.coverage === "repeat" || a.coverage === "sampled") {
      const visitDiff =
        lastVisitMs(a.lastVisitDate) - lastVisitMs(b.lastVisitDate);
      if (visitDiff !== 0) return visitDiff;
    }
    if (b.visitCount !== a.visitCount) return b.visitCount - a.visitCount;
    return a.name.localeCompare(b.name);
  });
  return sorted.slice(0, limit);
}
