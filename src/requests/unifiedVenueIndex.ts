import type { CoverageClass } from "@/shared/map/accountCoverage";
import type { LatLng } from "@/shared/map/mapFit";
import {
  buildStores,
  cleanStoreLabel,
  marketFromAddress,
  normaliseAddress,
  type ListEntry,
  type PinRow,
} from "@/components/pages/map/accountStores";

export interface PriorRequestEdgeNode {
  name?: string | null;
  date?: string | null;
  address?: string | null;
  distributorId?: string | null;
  requestTypeId?: string | null;
  retailerName?: string | null;
}

export interface UnifiedVenueSuggestion {
  key: string;
  name: string;
  address: string;
  market: string;
  state: string;
  coverage: CoverageClass;
  visitCount: number;
  requestCount: number;
  planned: boolean;
  lastVisitDate: string | null;
  lastRequestDate: string | null;
  position: LatLng | null;
  distributorId: string | null;
  requestTypeId: string | null;
  onAccountList: boolean;
  storeNumberHint: string | null;
}

/** Extract a store number such as `#2544` or `Store 389` when present. */
export function extractStoreNumberHint(
  ...candidates: Array<string | null | undefined>
): string | null {
  for (const raw of candidates) {
    if (!raw) continue;
    const hashMatch = raw.match(/[#№]\s*([A-Za-z0-9-]{1,12})\b/);
    if (hashMatch?.[1]) return hashMatch[1];
    const wordMatch = raw.match(/\bstore\s+#?\s*([0-9][A-Za-z0-9-]{0,11})\b/i);
    if (wordMatch?.[1]) return wordMatch[1];
  }
  return null;
}

/** Inline coverage pill text shown in the `+ New Request` store dropdown. */
export function formatCoverageBadge(
  coverage: CoverageClass,
  visitCount: number,
  planned: boolean,
): string {
  if (coverage === "repeat" || visitCount >= 2) {
    const n = Math.max(2, visitCount);
    return `Repeat · ${n.toLocaleString("en-US")} visits`;
  }
  if (coverage === "sampled" || visitCount === 1) {
    return "Sampled";
  }
  if (planned) {
    return "Visit planned";
  }
  return "Never visited";
}

/** Calendar-safe short date formatter for `YYYY-MM-DD` and ISO timestamps. */
export function formatShortDemoDate(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const trimmed = iso.trim();
  const dateOnly = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const d = dateOnly
    ? new Date(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3]))
    : new Date(trimmed);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function formatVenueSubMeta(v: {
  lastVisitDate: string | null;
  onAccountList: boolean;
  requestCount: number;
}): string {
  const demoDay = formatShortDemoDate(v.lastVisitDate);
  if (demoDay) return `Last demo ${demoDay}`;
  if (v.onAccountList && v.requestCount === 0) return "Account roster";
  if (v.requestCount > 0) {
    return `${v.requestCount.toLocaleString("en-US")} prior ${
      v.requestCount === 1 ? "request" : "requests"
    }`;
  }
  return "Account map";
}

type CollapsedRequestMeta = {
  name: string;
  address: string;
  market: string;
  state: string;
  count: number;
  lastDate: string;
  distributorId: string | null;
  requestTypeId: string | null;
};

/**
 * Merge Account Map doors (recap-discovered `e<pk>` stores + request-placed `s<pk>`
 * stores + uploaded Account Roster CSV doors) with prior `Request` history so
 * `+ New Request` searches every physical door the brand touches.
 */
export function buildUnifiedVenueIndex({
  requestNodes = [],
  mapPins = [],
  accountList = [],
}: {
  requestNodes?: ReadonlyArray<PriorRequestEdgeNode>;
  mapPins?: ReadonlyArray<PinRow>;
  accountList?: ReadonlyArray<ListEntry>;
}): UnifiedVenueSuggestion[] {
  const stores = buildStores(mapPins, accountList);

  const reqByAddress = new Map<string, CollapsedRequestMeta>();
  const reqByNameState = new Map<string, CollapsedRequestMeta>();
  const stateDistributor = new Map<string, { date: string; distributorId: string }>();
  const allCollapsedReqs: CollapsedRequestMeta[] = [];
  const collapsedByKey = new Map<string, CollapsedRequestMeta>();

  for (const r of requestNodes) {
    const rawName = r.retailerName || r.name || "";
    const cleanName = cleanStoreLabel(rawName);
    if (!cleanName) continue;
    const addr = (r.address ?? "").trim();
    const parsed = marketFromAddress(addr);
    const state = parsed.state;
    const market = [parsed.city, state].filter(Boolean).join(", ");
    const date = r.date ?? "";
    const distId = r.distributorId ? String(r.distributorId) : null;
    const typeId = r.requestTypeId ? String(r.requestTypeId) : null;

    if (state && distId) {
      const prevStateDist = stateDistributor.get(state);
      if (!prevStateDist || date >= prevStateDist.date) {
        stateDistributor.set(state, { date, distributorId: distId });
      }
    }

    const dedupeKey = `${cleanName.toLowerCase()}|${normaliseAddress(addr)}`;
    const existing = collapsedByKey.get(dedupeKey);
    if (!existing) {
      const entry: CollapsedRequestMeta = {
        name: cleanName,
        address: addr,
        market,
        state,
        count: 1,
        lastDate: date,
        distributorId: distId,
        requestTypeId: typeId,
      };
      collapsedByKey.set(dedupeKey, entry);
      allCollapsedReqs.push(entry);
    } else {
      existing.count += 1;
      if (date >= existing.lastDate) {
        existing.lastDate = date;
        if (distId) existing.distributorId = distId;
        if (typeId) existing.requestTypeId = typeId;
      }
    }
  }

  for (const entry of allCollapsedReqs) {
    const normAddr = normaliseAddress(entry.address);
    if (normAddr) {
      const prev = reqByAddress.get(normAddr);
      if (!prev || entry.count > prev.count || entry.lastDate > prev.lastDate) {
        reqByAddress.set(normAddr, entry);
      }
    }
    const nameStateKey = `${entry.name.toLowerCase()}|${entry.state}`;
    const prevNs = reqByNameState.get(nameStateKey);
    if (!prevNs || entry.count > prevNs.count || entry.lastDate > prevNs.lastDate) {
      reqByNameState.set(nameStateKey, entry);
    }
  }

  const matchedReqSet = new Set<CollapsedRequestMeta>();
  const unified: UnifiedVenueSuggestion[] = [];

  for (const s of stores) {
    const normAddr = normaliseAddress(s.address);
    const reqMatch =
      (normAddr ? reqByAddress.get(normAddr) : undefined) ??
      reqByNameState.get(`${s.name.toLowerCase()}|${s.state}`);
    if (reqMatch) matchedReqSet.add(reqMatch);

    const fallbackDist = s.state
      ? stateDistributor.get(s.state)?.distributorId ?? null
      : null;

    unified.push({
      key: s.key,
      name: s.name,
      address: s.address,
      market: s.market,
      state: s.state,
      coverage: s.coverage,
      visitCount: s.visitCount,
      requestCount: reqMatch?.count ?? (s.source === "requests" ? Math.max(1, s.visitCount) : 0),
      planned: s.planned,
      lastVisitDate: s.lastVisitDate,
      lastRequestDate: s.lastRequestDate ?? reqMatch?.lastDate ?? null,
      position: s.position,
      distributorId: reqMatch?.distributorId ?? fallbackDist,
      requestTypeId: reqMatch?.requestTypeId ?? null,
      onAccountList: s.onList || s.source === "list",
      storeNumberHint: extractStoreNumberHint(s.name, s.address),
    });
  }

  // Keep any prior request venues that had no geocoded map pin yet.
  for (const entry of allCollapsedReqs) {
    if (matchedReqSet.has(entry)) continue;
    const normAddr = normaliseAddress(entry.address);
    if (
      normAddr &&
      unified.some((u) => normaliseAddress(u.address) === normAddr)
    ) {
      continue;
    }
    unified.push({
      key: `req:${entry.name.toLowerCase()}|${normAddr}`,
      name: entry.name,
      address: entry.address,
      market: entry.market,
      state: entry.state,
      coverage: "never_visited",
      visitCount: 0,
      requestCount: entry.count,
      planned: true,
      lastVisitDate: null,
      lastRequestDate: entry.lastDate || null,
      position: null,
      distributorId:
        entry.distributorId ??
        (entry.state ? stateDistributor.get(entry.state)?.distributorId ?? null : null),
      requestTypeId: entry.requestTypeId,
      onAccountList: false,
      storeNumberHint: extractStoreNumberHint(entry.name, entry.address),
    });
  }

  unified.sort((a, b) => {
    if (b.visitCount !== a.visitCount) return b.visitCount - a.visitCount;
    if (b.requestCount !== a.requestCount) return b.requestCount - a.requestCount;
    const aDay = a.lastVisitDate ?? a.lastRequestDate ?? "";
    const bDay = b.lastVisitDate ?? b.lastRequestDate ?? "";
    if (bDay !== aDay) return bDay.localeCompare(aDay);
    return a.name.localeCompare(b.name);
  });

  return unified;
}

/**
 * Search and rank unified Account Map + Request venues for `+ New Request`.
 * When `query` is empty (input focused), returns top repeat/roster doors immediately.
 */
export function matchUnifiedVenues(
  index: ReadonlyArray<UnifiedVenueSuggestion>,
  rawQuery: string,
  limit = 8,
): UnifiedVenueSuggestion[] {
  if (index.length === 0 || limit <= 0) return [];
  const q = rawQuery.trim().toLowerCase();
  if (!q) {
    return index.slice(0, Math.min(6, limit));
  }

  const tokens = q.split(/\s+/).filter(Boolean);
  const scored: Array<{ item: UnifiedVenueSuggestion; score: number }> = [];

  for (const item of index) {
    const nameLower = item.name.toLowerCase();
    const addrLower = item.address.toLowerCase();
    const marketLower = item.market.toLowerCase();
    const stateLower = item.state.toLowerCase();
    const haystack = `${nameLower} ${addrLower} ${marketLower} ${stateLower}`;

    if (!tokens.every((t) => haystack.includes(t))) continue;

    let score = 0;
    if (nameLower === q) score += 1200;
    else if (nameLower.startsWith(q)) score += 700;
    else if (nameLower.includes(` ${q}`)) score += 400;
    else if (nameLower.includes(q)) score += 250;

    if (marketLower.startsWith(q) || stateLower === q) score += 180;
    if (addrLower.includes(q)) score += 110;

    // Favor full 5-digit ZIP addresses and proven repeat/sampled doors.
    if (/\b\d{5}\b/.test(item.address)) score += 45;
    score += Math.min(200, item.visitCount * 12) + Math.min(80, item.requestCount * 4);

    scored.push({ item, score });
  }

  scored.sort(
    (a, b) => b.score - a.score || a.item.name.localeCompare(b.item.name),
  );
  return scored.slice(0, limit).map((s) => s.item);
}
