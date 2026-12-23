import { countedForConversion } from "@/lib/resultLabels";

/**
 * One rate for the visits shown: units over what each visit's own rate divides
 * by. A visit with nothing to divide by keeps its units out.
 */
export function visitsConversionPct(
  visits: ReadonlyArray<{
    readonly unitsSold?: number | null;
    readonly conversionBase?: number | null;
  }>,
): number | null {
  let units = 0;
  let base = 0;
  for (const v of visits) {
    if (!((v.conversionBase ?? 0) > 0)) continue;
    units += v.unitsSold ?? 0;
    base += v.conversionBase ?? 0;
  }
  return base > 0 ? Math.round((units / base) * 1000) / 10 : null;
}

export interface StoreDossierBriefStore {
  readonly name: string;
  readonly totals: {
    readonly visits: number;
    readonly consumers: number;
    readonly unitsSold: number;
    readonly conversion?: number | null;
    readonly conversionBase?: number | null;
  };
  readonly benchmark?: {
    readonly chainName?: string | null;
    readonly chainAvgConversion?: number | null;
    readonly brandAvgConversion?: number | null;
    readonly conversionVsChainPp?: number | null;
    readonly conversionVsBrandPp?: number | null;
  } | null;
  readonly shelfAudit?: {
    readonly osaRatePct?: number | null;
    readonly priceTagRatePct?: number | null;
    readonly avgFacings?: number | null;
    readonly latestPrice?: string | null;
  } | null;
  readonly posHalo?: {
    readonly available: boolean;
    readonly baselineAvgUnits?: number | null;
    readonly demoWeekLiftPct?: number | null;
    readonly postDemoHaloPct?: number | null;
  } | null;
  readonly products?: ReadonlyArray<{
    readonly label: string;
    readonly samples: number;
    readonly sold?: number | null;
  }>;
  readonly fieldSignals?: {
    readonly hasSignals?: boolean | null;
    readonly managerContact?: string | null;
    readonly managerNote?: string | null;
    readonly reorderDetail?: string | null;
    readonly competitorBrand?: string | null;
    readonly competitorDetail?: string | null;
    readonly stockoutDetail?: string | null;
  } | null;
  readonly comments?: ReadonlyArray<{
    readonly text: string;
    readonly kind?: string | null;
  }> | null;
}

function fmtSigned(val: number | null | undefined, suffix: string): string | null {
  if (val == null || !Number.isFinite(val)) return null;
  const sign = val > 0 ? "+" : "";
  return `${sign}${val}${suffix}`;
}

export function formatStoreDossierBrief(
  brandName: string,
  store: StoreDossierBriefStore,
  location?: string | null,
): string {
  const cleanBrand = (brandName || "Brand").trim();
  const locPart = location?.trim() ? ` (${location.trim()})` : "";
  const convLabel =
    store.totals.conversion != null
      ? [
          `${store.totals.conversion}% conversion`,
          countedForConversion(store.totals.conversionBase),
        ]
          .filter(Boolean)
          .join(", ")
      : "conversion not recorded";

  const lines: string[] = [
    `${cleanBrand} × ${store.name}${locPart} — Verified Store Proof Brief`,
    `Performance: ${store.totals.visits.toLocaleString("en-US")} approved visit${store.totals.visits === 1 ? "" : "s"} · ${store.totals.consumers.toLocaleString("en-US")} sampled · ${store.totals.unitsSold.toLocaleString("en-US")} units sold (${convLabel})`,
  ];

  const benchParts: string[] = [];
  if (store.benchmark?.chainName && store.benchmark.conversionVsChainPp != null) {
    const delta = fmtSigned(store.benchmark.conversionVsChainPp, "pp");
    if (delta) benchParts.push(`${delta} vs ${store.benchmark.chainName} avg`);
  }
  if (store.benchmark?.conversionVsBrandPp != null) {
    const delta = fmtSigned(store.benchmark.conversionVsBrandPp, "pp");
    if (delta) benchParts.push(`${delta} vs brand avg`);
  }
  if (benchParts.length > 0) {
    lines.push(`Benchmarks: ${benchParts.join(" · ")}`);
  }

  if (store.shelfAudit) {
    const shelfParts = [
      store.shelfAudit.osaRatePct != null ? `${store.shelfAudit.osaRatePct}% OSA` : null,
      store.shelfAudit.priceTagRatePct != null
        ? `${store.shelfAudit.priceTagRatePct}% price tag`
        : null,
      store.shelfAudit.avgFacings != null
        ? `${store.shelfAudit.avgFacings} avg facings`
        : null,
      store.shelfAudit.latestPrice ? `$${store.shelfAudit.latestPrice} latest shelf price` : null,
    ].filter(Boolean);
    if (shelfParts.length > 0) {
      lines.push(`Shelf audit: ${shelfParts.join(" · ")}`);
    }
  }

  if (store.posHalo?.available) {
    const haloParts = [
      store.posHalo.baselineAvgUnits != null
        ? `${store.posHalo.baselineAvgUnits} u/wk baseline`
        : null,
      fmtSigned(store.posHalo.demoWeekLiftPct, "%")
        ? `Demo week ${fmtSigned(store.posHalo.demoWeekLiftPct, "%")}`
        : null,
      fmtSigned(store.posHalo.postDemoHaloPct, "%")
        ? `Weeks +1–+4 halo ${fmtSigned(store.posHalo.postDemoHaloPct, "%")}`
        : null,
    ].filter(Boolean);
    if (haloParts.length > 0) {
      lines.push(`POS halo: ${haloParts.join(" · ")}`);
    }
  }

  const topProducts = [...(store.products ?? [])]
    .sort((a, b) => (b.sold ?? 0) - (a.sold ?? 0) || b.samples - a.samples)
    .slice(0, 5);
  if (topProducts.length > 0) {
    lines.push("");
    lines.push("Top SKUs at this door:");
    for (const p of topProducts) {
      const pct =
        p.sold != null && p.samples > 0
          ? ` (${((p.sold / p.samples) * 100).toFixed(1)}% of sampled)`
          : "";
      const soldPart =
        p.sold != null ? `${p.sold.toLocaleString("en-US")} sold / ` : "";
      lines.push(
        `• ${p.label}: ${soldPart}${p.samples.toLocaleString("en-US")} sampled${pct}`,
      );
    }
  }

  if (store.fieldSignals?.hasSignals) {
    const sigLines: string[] = [];
    if (store.fieldSignals.stockoutDetail?.trim()) {
      sigLines.push(`• Stockout risk: ${store.fieldSignals.stockoutDetail.trim()}`);
    }
    if (store.fieldSignals.reorderDetail?.trim()) {
      sigLines.push(`• Reorder opportunity: ${store.fieldSignals.reorderDetail.trim()}`);
    }
    if (
      store.fieldSignals.competitorBrand?.trim() ||
      store.fieldSignals.competitorDetail?.trim()
    ) {
      const comp = [
        store.fieldSignals.competitorBrand?.trim(),
        store.fieldSignals.competitorDetail?.trim(),
      ]
        .filter(Boolean)
        .join(" — ");
      sigLines.push(`• Competitor activity: ${comp}`);
    }
    if (
      store.fieldSignals.managerContact?.trim() ||
      store.fieldSignals.managerNote?.trim()
    ) {
      const mgr = [
        store.fieldSignals.managerContact?.trim(),
        store.fieldSignals.managerNote?.trim(),
      ]
        .filter(Boolean)
        .join(": ");
      sigLines.push(`• Store manager note: ${mgr}`);
    }
    if (sigLines.length > 0) {
      lines.push("", "Field signals:", ...sigLines);
    }
  }

  const quotes = (store.comments ?? [])
    .map((c) => c.text?.trim())
    .filter((t): t is string => Boolean(t))
    .slice(0, 2);
  if (quotes.length > 0) {
    lines.push("", "Shopper feedback:");
    for (const q of quotes) {
      lines.push(`• "${q}"`);
    }
  }

  return lines.join("\n");
}

export type StoreVisitQuickFilter =
  | "all"
  | "with_photos"
  | "shelf_signal"
  | "upcoming";

export interface StoreProfileVisitLike {
  readonly eventUuid: string;
  readonly date?: string | null;
  readonly status: string;
  readonly recapUuid?: string | null;
}

export interface StoreProfilePhotoLike {
  readonly recapUuid?: string | null;
  readonly eventDate?: string | null;
}

export interface StoreProfileShelfCheckLike {
  readonly recapUuid?: string | null;
  readonly eventDate?: string | null;
  readonly productOnShelf?: string | null;
  readonly priceTagVisible?: string | null;
  readonly outOfStockGap?: string | null;
}

export interface StoreProfileSignalsDatesLike {
  readonly hasSignals?: boolean;
  readonly stockoutDate?: string | null;
  readonly reorderDate?: string | null;
  readonly competitorDate?: string | null;
  readonly managerDate?: string | null;
}

export interface StoreVisitClassification<T extends StoreProfileVisitLike> {
  counts: Record<StoreVisitQuickFilter, number>;
  filtered: T[];
  photoInfoByVisitUuid: Map<string, { count: number; firstIndex: number }>;
  shelfSignalVisitUuids: Set<string>;
}

function isoDay(raw: string | null | undefined): string {
  return raw ? String(raw).slice(0, 10) : "";
}

export function classifyAndFilterStoreVisits<T extends StoreProfileVisitLike>(
  visits: ReadonlyArray<T>,
  filter: StoreVisitQuickFilter,
  ctx: {
    photos?: ReadonlyArray<StoreProfilePhotoLike> | null;
    recentShelfChecks?: ReadonlyArray<StoreProfileShelfCheckLike> | null;
    fieldSignals?: StoreProfileSignalsDatesLike | null;
  },
): StoreVisitClassification<T> {
  const photos = ctx.photos ?? [];
  const checks = ctx.recentShelfChecks ?? [];
  const signals = ctx.fieldSignals ?? null;

  const photoByRecap = new Map<string, { count: number; firstIndex: number }>();
  const photoByDay = new Map<string, { count: number; firstIndex: number }>();
  photos.forEach((p, idx) => {
    const r = p.recapUuid?.trim();
    if (r) {
      const cur = photoByRecap.get(r);
      if (cur) cur.count += 1;
      else photoByRecap.set(r, { count: 1, firstIndex: idx });
    }
    const day = isoDay(p.eventDate);
    if (day) {
      const cur = photoByDay.get(day);
      if (cur) cur.count += 1;
      else photoByDay.set(day, { count: 1, firstIndex: idx });
    }
  });

  const shelfRecapUuids = new Set<string>();
  const shelfDays = new Set<string>();
  for (const chk of checks) {
    const hasAudit = Boolean(
      chk.outOfStockGap === "yes" ||
        chk.productOnShelf === "no" ||
        chk.priceTagVisible === "no" ||
        chk.productOnShelf ||
        chk.outOfStockGap,
    );
    if (!hasAudit) continue;
    if (chk.recapUuid?.trim()) shelfRecapUuids.add(chk.recapUuid.trim());
    const d = isoDay(chk.eventDate);
    if (d) shelfDays.add(d);
  }
  if (signals?.hasSignals) {
    for (const raw of [
      signals.stockoutDate,
      signals.reorderDate,
      signals.competitorDate,
      signals.managerDate,
    ]) {
      const d = isoDay(raw);
      if (d) shelfDays.add(d);
    }
  }

  const photoInfoByVisitUuid = new Map<
    string,
    { count: number; firstIndex: number }
  >();
  const shelfSignalVisitUuids = new Set<string>();
  const counts: Record<StoreVisitQuickFilter, number> = {
    all: visits.length,
    with_photos: 0,
    shelf_signal: 0,
    upcoming: 0,
  };

  for (const v of visits) {
    const r = v.recapUuid?.trim() ?? "";
    const d = isoDay(v.date);
    const photoInfo =
      (r ? photoByRecap.get(r) : undefined) ??
      (!r && d ? photoByDay.get(d) : undefined);
    if (photoInfo && photoInfo.count > 0) {
      photoInfoByVisitUuid.set(v.eventUuid, photoInfo);
      counts.with_photos += 1;
    }

    const hasSignal =
      (r !== "" && shelfRecapUuids.has(r)) || (d !== "" && shelfDays.has(d));
    if (hasSignal) {
      shelfSignalVisitUuids.add(v.eventUuid);
      counts.shelf_signal += 1;
    }

    if (v.status === "upcoming") {
      counts.upcoming += 1;
    }
  }

  const filtered = visits.filter((v) => {
    switch (filter) {
      case "with_photos":
        return photoInfoByVisitUuid.has(v.eventUuid);
      case "shelf_signal":
        return shelfSignalVisitUuids.has(v.eventUuid);
      case "upcoming":
        return v.status === "upcoming";
      case "all":
      default:
        return true;
    }
  });

  return {
    counts,
    filtered,
    photoInfoByVisitUuid,
    shelfSignalVisitUuids,
  };
}
