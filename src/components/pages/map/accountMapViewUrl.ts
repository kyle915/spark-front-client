import { spellingKey } from "@/lib/placeNames";
import type { CoverageFilter } from "./accountStores";
import { stripAiWaveSearchParams } from "./aiWaveParams";
import { stripPlanWaveSearchParams } from "./planWavePrefill";

export type AccountMapViewSnapshot = {
  q: string;
  coverage: CoverageFilter;
  state: string;
  states: string[];
  retailer: string;
  market: string;
  overdue: boolean;
  overdueDays: number;
  signals: boolean;
};

const STATE_NAME_TO_CODE: Record<string, string> = {
  alabama: "AL", alaska: "AK", arizona: "AZ", arkansas: "AR", california: "CA",
  colorado: "CO", connecticut: "CT", delaware: "DE", florida: "FL", georgia: "GA",
  hawaii: "HI", idaho: "ID", illinois: "IL", indiana: "IN", iowa: "IA",
  kansas: "KS", kentucky: "KY", louisiana: "LA", maine: "ME", maryland: "MD",
  massachusetts: "MA", michigan: "MI", minnesota: "MN", mississippi: "MS", missouri: "MO",
  montana: "MT", nebraska: "NE", nevada: "NV", "new hampshire": "NH", "new jersey": "NJ",
  "new mexico": "NM", "new york": "NY", "north carolina": "NC", "north dakota": "ND",
  ohio: "OH", oklahoma: "OK", oregon: "OR", pennsylvania: "PA", "rhode island": "RI",
  "south carolina": "SC", "south dakota": "SD", tennessee: "TN", texas: "TX", utah: "UT",
  vermont: "VT", virginia: "VA", washington: "WA", "west virginia": "WV",
  wisconsin: "WI", wyoming: "WY", "district of columbia": "DC",
};

const MANAGED_MAP_PARAMS = [
  "q",
  "coverage",
  "state",
  "states",
  "retailer",
  "market",
  "overdue",
  "overdueDays",
  "signals",
] as const;

export function coverageFilterFromParam(raw: string | null | undefined): CoverageFilter {
  switch ((raw ?? "").trim().toLowerCase()) {
    case "sampled":
      return "sampled";
    case "repeat":
      return "repeat";
    case "never_visited":
    case "never-visited":
    case "never":
      return "never_visited";
    case "planned":
      return "planned";
    default:
      return "all";
  }
}

export function normalizeStateParam(raw: string | null | undefined): string {
  if (!raw) return "all";
  const t = raw.trim();
  if (!t || t.toLowerCase() === "all") return "all";
  if (t.length === 2) return t.toUpperCase();
  return STATE_NAME_TO_CODE[t.toLowerCase()] ?? t.toUpperCase();
}

export function normalizeMarketParam(raw: string | null | undefined): string {
  if (!raw) return "all";
  const trimmed = raw.trim();
  if (!trimmed || trimmed.toLowerCase() === "all") return "all";
  const pipeIdx = trimmed.indexOf("|");
  if (pipeIdx === -1) return trimmed;
  const city = trimmed.slice(0, pipeIdx).trim().toLowerCase().replace(/\s+/g, " ");
  const st = trimmed.slice(pipeIdx + 1).trim().toUpperCase();
  return city ? `${city}|${st}` : "all";
}

export function normalizeRetailerParam(raw: string | null | undefined): string {
  if (!raw) return "all";
  const trimmed = raw.trim();
  if (!trimmed || trimmed.toLowerCase() === "all") return "all";
  return spellingKey(trimmed) || "all";
}

function normalizeStatesList(raw: readonly string[] | string | null | undefined): string[] {
  const parts = Array.isArray(raw)
    ? raw
    : typeof raw === "string"
      ? raw.split(",")
      : [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const part of parts) {
    const code = normalizeStateParam(String(part));
    if (code !== "all" && !seen.has(code)) {
      seen.add(code);
      out.push(code);
    }
  }
  return out;
}

function normalizeOverdueDays(raw: unknown): number {
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return 60;
  return Math.max(1, Math.min(365, Math.round(n)));
}

export function normalizeAccountMapSnapshot(
  raw: Partial<AccountMapViewSnapshot> | null | undefined,
): AccountMapViewSnapshot {
  const states = normalizeStatesList(raw?.states);
  const state = states.length > 0 ? "all" : normalizeStateParam(raw?.state);
  const overdue = Boolean(raw?.overdue);
  return {
    q: typeof raw?.q === "string" ? raw.q : "",
    coverage: coverageFilterFromParam(raw?.coverage),
    state,
    states,
    retailer: normalizeRetailerParam(raw?.retailer),
    market: normalizeMarketParam(raw?.market),
    overdue,
    overdueDays: overdue ? normalizeOverdueDays(raw?.overdueDays) : 60,
    signals: Boolean(raw?.signals),
  };
}

export function parseAccountMapSearchParams(
  params: URLSearchParams,
): AccountMapViewSnapshot {
  const states = normalizeStatesList(params.get("states"));
  const state =
    states.length > 0 ? "all" : normalizeStateParam(params.get("state"));
  const overdue = params.get("overdue") === "1";
  return {
    q: params.get("q") ?? "",
    coverage: coverageFilterFromParam(params.get("coverage")),
    state,
    states,
    retailer: normalizeRetailerParam(params.get("retailer")),
    market: normalizeMarketParam(params.get("market")),
    overdue,
    overdueDays: overdue
      ? normalizeOverdueDays(params.get("overdueDays"))
      : 60,
    signals: params.get("signals") === "1",
  };
}

export function writeAccountMapSearchParams(
  base: URLSearchParams,
  rawSnap: AccountMapViewSnapshot,
): URLSearchParams {
  const snap = normalizeAccountMapSnapshot(rawSnap);
  const next = new URLSearchParams(base);
  for (const key of MANAGED_MAP_PARAMS) {
    next.delete(key);
  }

  const trimmedQ = snap.q.trim();
  if (trimmedQ) next.set("q", trimmedQ);
  if (snap.coverage !== "all") next.set("coverage", snap.coverage);
  if (snap.states.length > 0) {
    next.set("states", snap.states.join(","));
  } else if (snap.state !== "all") {
    next.set("state", snap.state);
  }
  if (snap.retailer !== "all") next.set("retailer", snap.retailer);
  if (snap.market !== "all") next.set("market", snap.market);
  if (snap.overdue) {
    next.set("overdue", "1");
    if (snap.overdueDays !== 60) {
      next.set("overdueDays", String(snap.overdueDays));
    }
  }
  if (snap.signals) next.set("signals", "1");

  return next;
}

export function buildAccountMapShareUrl(
  originAndPath: string,
  base: URLSearchParams,
  snap: AccountMapViewSnapshot,
): string {
  const cleanBase = stripPlanWaveSearchParams(stripAiWaveSearchParams(base));
  const params = writeAccountMapSearchParams(cleanBase, snap);
  const qs = params.toString();
  return qs ? `${originAndPath}?${qs}` : originAndPath;
}
