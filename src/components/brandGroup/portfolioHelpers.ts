export interface BrandCompareRow {
  tenantPk: number;
  name: string;
  recaps: number;
  retailRecaps: number;
  otherRecaps: number;
  coActivationRecaps: number;
  consumersSampled: number;
  unitsSold: number;
  conversionPct: number | null;
}

export interface BrandPortfolioFinancialRow {
  tenantPk: number;
  name: string;
  openRequests: number;
  upcomingEvents: number;
  invoicedCents: number;
  outstandingCents: number;
  overdueCents: number;
}

export interface BrandPortfolioEventRow {
  eventUuid: string;
  tenantPk: number;
  brandName: string;
  name: string;
  address: string;
  city: string;
  state: string;
  startsAt: string | null;
  endsAt: string | null;
  status: string;
  latitude: number | null;
  longitude: number | null;
}

export interface BrandPortfolioStoreRow {
  storeName: string;
  address: string;
  city: string;
  state: string;
  latitude: number | null;
  longitude: number | null;
  brandNames: string[];
  eventsCount: number;
  unitsSold: number;
  consumersSampled: number;
  conversionPct: number | null;
}

export interface BrandPortfolioPhotoRow {
  url: string;
  thumbUrl: string;
  brandName: string;
  storeName: string;
  eventDate: string;
  caption: string;
}

export interface BrandGroupPortfolioData {
  groupPk: number;
  groupName: string;
  startDate: string | null;
  endDate: string | null;
  compare: {
    groupPk: number;
    groupName: string;
    startDate: string | null;
    endDate: string | null;
    coActivationsOnly: boolean;
    brands: BrandCompareRow[];
    activations: number;
    coActivations: number;
    notes: string[];
  };
  brandFinancials: BrandPortfolioFinancialRow[];
  upcomingEvents: BrandPortfolioEventRow[];
  mapStores: BrandPortfolioStoreRow[];
  recentPhotos: BrandPortfolioPhotoRow[];
  qbrHighlights: string[];
}

export interface JoinedPortfolioBrandRow extends BrandCompareRow {
  openRequests: number;
  upcomingEvents: number;
  invoicedCents: number;
  outstandingCents: number;
  overdueCents: number;
}

export interface PortfolioRollup {
  totalActivations: number;
  coActivations: number;
  totalRecaps: number;
  totalSampled: number;
  totalUnitsSold: number;
  portfolioConversionPct: number | null;
  totalOpenRequests: number;
  totalUpcomingShifts: number;
  totalInvoicedCents: number;
  totalOutstandingCents: number;
  totalOverdueCents: number;
}

export function formatUsdFromCents(cents: number | null | undefined): string {
  const safe = Number.isFinite(cents) ? Number(cents) : 0;
  const dollars = safe / 100;
  const hasCents = Math.abs(safe % 100) > 0;
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: hasCents ? 2 : 0,
    maximumFractionDigits: hasCents ? 2 : 0,
  }).format(dollars);
}

export function joinPortfolioBrandRows(
  brands: ReadonlyArray<BrandCompareRow>,
  financials: ReadonlyArray<BrandPortfolioFinancialRow>,
): JoinedPortfolioBrandRow[] {
  const finByPk = new Map<number, BrandPortfolioFinancialRow>();
  for (const row of financials) {
    finByPk.set(row.tenantPk, row);
  }
  const seen = new Set<number>();
  const joined: JoinedPortfolioBrandRow[] = brands.map((b) => {
    seen.add(b.tenantPk);
    const fin = finByPk.get(b.tenantPk);
    return {
      ...b,
      openRequests: fin?.openRequests ?? 0,
      upcomingEvents: fin?.upcomingEvents ?? 0,
      invoicedCents: fin?.invoicedCents ?? 0,
      outstandingCents: fin?.outstandingCents ?? 0,
      overdueCents: fin?.overdueCents ?? 0,
    };
  });

  // Include any brand that has financial/pipeline activity even if 0 recaps in window.
  for (const fin of financials) {
    if (seen.has(fin.tenantPk)) continue;
    joined.push({
      tenantPk: fin.tenantPk,
      name: fin.name,
      recaps: 0,
      retailRecaps: 0,
      otherRecaps: 0,
      coActivationRecaps: 0,
      consumersSampled: 0,
      unitsSold: 0,
      conversionPct: null,
      openRequests: fin.openRequests,
      upcomingEvents: fin.upcomingEvents,
      invoicedCents: fin.invoicedCents,
      outstandingCents: fin.outstandingCents,
      overdueCents: fin.overdueCents,
    });
  }

  return joined;
}

export function computePortfolioRollup(
  portfolio: BrandGroupPortfolioData,
): PortfolioRollup {
  const brands = portfolio.compare.brands;
  const financials = portfolio.brandFinancials;

  const totalRecaps = brands.reduce((s, b) => s + b.recaps, 0);
  const totalSampled = brands.reduce((s, b) => s + b.consumersSampled, 0);
  const totalUnitsSold = brands.reduce((s, b) => s + b.unitsSold, 0);

  // Respect retail+on-premise-only conversion semantics: weight per-brand
  // canonical conversionPct by consumersSampled for brands with a conversion %.
  let convWeightedNum = 0;
  let convWeightDenom = 0;
  for (const b of brands) {
    if (b.conversionPct != null && Number.isFinite(b.conversionPct)) {
      const weight = b.consumersSampled > 0 ? b.consumersSampled : b.retailRecaps > 0 ? b.retailRecaps : 1;
      convWeightedNum += b.conversionPct * weight;
      convWeightDenom += weight;
    }
  }
  const portfolioConversionPct =
    convWeightDenom > 0 ? Math.round((convWeightedNum / convWeightDenom) * 10) / 10 : null;

  const totalOpenRequests = financials.reduce((s, f) => s + f.openRequests, 0);
  const totalUpcomingShifts =
    financials.length > 0
      ? financials.reduce((s, f) => s + f.upcomingEvents, 0)
      : portfolio.upcomingEvents.length;
  const totalInvoicedCents = financials.reduce((s, f) => s + f.invoicedCents, 0);
  const totalOutstandingCents = financials.reduce((s, f) => s + f.outstandingCents, 0);
  const totalOverdueCents = financials.reduce((s, f) => s + f.overdueCents, 0);

  return {
    totalActivations: portfolio.compare.activations,
    coActivations: portfolio.compare.coActivations,
    totalRecaps,
    totalSampled,
    totalUnitsSold,
    portfolioConversionPct,
    totalOpenRequests,
    totalUpcomingShifts,
    totalInvoicedCents,
    totalOutstandingCents,
    totalOverdueCents,
  };
}

function escapeCsvCell(value: string | number | null | undefined): string {
  const str = value == null ? "" : String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildPortfolioCsv(portfolio: BrandGroupPortfolioData): string {
  const rows = joinPortfolioBrandRows(
    portfolio.compare.brands,
    portfolio.brandFinancials,
  );
  const rollup = computePortfolioRollup(portfolio);

  const header = [
    "Brand",
    "Recaps",
    "Retail Recaps",
    "Event Recaps",
    "Co-Activation Recaps",
    "Consumers Sampled",
    "Units Sold",
    "Conversion %",
    "Open Requests",
    "Upcoming Shifts",
    "Invoiced (USD)",
    "Outstanding (USD)",
    "Overdue (USD)",
  ];

  const lines: string[] = [header.map(escapeCsvCell).join(",")];

  for (const r of rows) {
    lines.push(
      [
        r.name,
        r.recaps,
        r.retailRecaps,
        r.otherRecaps,
        r.coActivationRecaps,
        r.consumersSampled,
        r.unitsSold,
        r.conversionPct == null ? "" : r.conversionPct.toFixed(1),
        r.openRequests,
        r.upcomingEvents,
        (r.invoicedCents / 100).toFixed(2),
        (r.outstandingCents / 100).toFixed(2),
        (r.overdueCents / 100).toFixed(2),
      ]
        .map(escapeCsvCell)
        .join(","),
    );
  }

  lines.push(
    [
      `TOTAL (${portfolio.groupName})`,
      rollup.totalRecaps,
      rows.reduce((s, r) => s + r.retailRecaps, 0),
      rows.reduce((s, r) => s + r.otherRecaps, 0),
      rollup.coActivations,
      rollup.totalSampled,
      rollup.totalUnitsSold,
      rollup.portfolioConversionPct == null
        ? ""
        : rollup.portfolioConversionPct.toFixed(1),
      rollup.totalOpenRequests,
      rollup.totalUpcomingShifts,
      (rollup.totalInvoicedCents / 100).toFixed(2),
      (rollup.totalOutstandingCents / 100).toFixed(2),
      (rollup.totalOverdueCents / 100).toFixed(2),
    ]
      .map(escapeCsvCell)
      .join(","),
  );

  return lines.join("\r\n") + "\r\n";
}

export function buildGoogleMapsStoreUrl(store: {
  latitude?: number | null;
  longitude?: number | null;
  storeName: string;
  address: string;
  city: string;
  state: string;
}): string {
  if (
    store.latitude != null &&
    store.longitude != null &&
    Number.isFinite(store.latitude) &&
    Number.isFinite(store.longitude)
  ) {
    return `https://www.google.com/maps/search/?api=1&query=${store.latitude},${store.longitude}`;
  }
  const query = [store.storeName, store.address, store.city, store.state]
    .map((s) => s.trim())
    .filter(Boolean)
    .join(", ");
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query || "USA")}`;
}

export function formatPortfolioDateTime(raw: string | null | undefined): string {
  if (!raw) return "TBD";
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return raw;
  return d.toLocaleString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function portfolioPortalPath(isClient: boolean): string {
  return isClient ? "/client-dashboard#compare" : "/#compare";
}

export interface EnrichedPortfolioBrandRow extends JoinedPortfolioBrandRow {
  sampledPerDemo: number | null;
  unitsPerDemo: number | null;
  sampledSharePct: number;
  unitsSharePct: number;
  recapsSharePct: number;
}

export interface PortfolioVelocityBaseline {
  sampledPerDemo: number | null;
  unitsPerDemo: number | null;
}

export type PortfolioBrandSortKey =
  | "name"
  | "recaps"
  | "consumersSampled"
  | "sampledPerDemo"
  | "unitsSold"
  | "unitsPerDemo"
  | "conversionPct"
  | "openRequests"
  | "upcomingEvents"
  | "outstandingCents";

export type PortfolioSortDir = "asc" | "desc";

export interface EnrichedPortfolioStoreRow extends BrandPortfolioStoreRow {
  unitsPerDemo: number | null;
  sampledPerDemo: number | null;
}

export type PortfolioStoreSortKey =
  | "storeName"
  | "brandCount"
  | "eventsCount"
  | "consumersSampled"
  | "unitsSold"
  | "unitsPerDemo"
  | "conversionPct";

const round1 = (n: number): number => Math.round(n * 10) / 10;

/**
 * Joins brand compare & financial rows and computes normalized per-demo
 * velocity (`Sampled / Demo`, `Units / Demo`) plus portfolio-share percentages
 * so emerging high-velocity sister brands can be compared fairly against
 * high-volume flagship brands.
 */
export function enrichPortfolioBrandRows(
  brands: ReadonlyArray<BrandCompareRow>,
  financials: ReadonlyArray<BrandPortfolioFinancialRow>,
): EnrichedPortfolioBrandRow[] {
  const joined = joinPortfolioBrandRows(brands, financials);
  const totalRecaps = joined.reduce((s, r) => s + Math.max(0, r.recaps), 0);
  const totalSampled = joined.reduce(
    (s, r) => s + Math.max(0, r.consumersSampled),
    0,
  );
  const totalUnits = joined.reduce((s, r) => s + Math.max(0, r.unitsSold), 0);

  return joined.map((r) => {
    const sampledPerDemo =
      r.recaps > 0 ? round1(r.consumersSampled / r.recaps) : null;
    const unitDenom =
      r.retailRecaps > 0
        ? r.retailRecaps
        : r.recaps > 0 && r.unitsSold > 0
          ? r.recaps
          : 0;
    const unitsPerDemo = unitDenom > 0 ? round1(r.unitsSold / unitDenom) : null;
    const sampledSharePct =
      totalSampled > 0 ? round1((r.consumersSampled / totalSampled) * 100) : 0;
    const unitsSharePct =
      totalUnits > 0 ? round1((r.unitsSold / totalUnits) * 100) : 0;
    const recapsSharePct =
      totalRecaps > 0 ? round1((r.recaps / totalRecaps) * 100) : 0;

    return {
      ...r,
      sampledPerDemo,
      unitsPerDemo,
      sampledSharePct,
      unitsSharePct,
      recapsSharePct,
    };
  });
}

/** Weighted portfolio-wide per-demo baseline (`Sampled / Demo` and `Units / Demo`). */
export function computePortfolioVelocityBaseline(
  brands: ReadonlyArray<BrandCompareRow>,
): PortfolioVelocityBaseline {
  let totalRecaps = 0;
  let totalSampled = 0;
  let totalUnitDemos = 0;
  let totalUnits = 0;

  for (const b of brands) {
    if (b.recaps > 0) {
      totalRecaps += b.recaps;
      totalSampled += Math.max(0, b.consumersSampled);
    }
    const unitDenom =
      b.retailRecaps > 0
        ? b.retailRecaps
        : b.recaps > 0 && b.unitsSold > 0
          ? b.recaps
          : 0;
    if (unitDenom > 0) {
      totalUnitDemos += unitDenom;
      totalUnits += Math.max(0, b.unitsSold);
    }
  }

  return {
    sampledPerDemo: totalRecaps > 0 ? round1(totalSampled / totalRecaps) : null,
    unitsPerDemo: totalUnitDemos > 0 ? round1(totalUnits / totalUnitDemos) : null,
  };
}

/**
 * Sorts enriched portfolio brand rows across all 10 columns.
 * Missing (`null` / non-finite) efficiency or conversion metrics always sink to
 * the bottom in both ascending and descending order.
 */
export function sortPortfolioBrandRows<T extends EnrichedPortfolioBrandRow>(
  rows: readonly T[],
  sortKey: PortfolioBrandSortKey,
  sortDir: PortfolioSortDir,
): T[] {
  const dir = sortDir === "asc" ? 1 : -1;
  return [...rows].sort((a, b) => {
    if (sortKey === "name") {
      const cmp = a.name.localeCompare(b.name, undefined, {
        sensitivity: "base",
      });
      if (cmp !== 0) return cmp * dir;
      return b.unitsSold - a.unitsSold;
    }

    const av = a[sortKey];
    const bv = b[sortKey];
    const aValid = typeof av === "number" && Number.isFinite(av);
    const bValid = typeof bv === "number" && Number.isFinite(bv);

    if (!aValid && !bValid) {
      return b.unitsSold - a.unitsSold || a.name.localeCompare(b.name);
    }
    if (!aValid) return 1;
    if (!bValid) return -1;

    if (av !== bv) return (av - bv) * dir;
    return b.unitsSold - a.unitsSold || a.name.localeCompare(b.name);
  });
}

/** Enriches portfolio store footprint rows with per-demo velocity metrics. */
export function enrichPortfolioStoreRows(
  stores: ReadonlyArray<BrandPortfolioStoreRow>,
): EnrichedPortfolioStoreRow[] {
  return stores.map((st) => ({
    ...st,
    unitsPerDemo:
      st.eventsCount > 0 ? round1(st.unitsSold / st.eventsCount) : null,
    sampledPerDemo:
      st.eventsCount > 0 ? round1(st.consumersSampled / st.eventsCount) : null,
  }));
}

/**
 * Sorts enriched portfolio store rows across all 7 sortable columns, keeping
 * missing (`null`) metrics pinned to the bottom in both directions.
 */
export function sortPortfolioStoreRows<T extends EnrichedPortfolioStoreRow>(
  rows: readonly T[],
  sortKey: PortfolioStoreSortKey,
  sortDir: PortfolioSortDir,
): T[] {
  const dir = sortDir === "asc" ? 1 : -1;
  return [...rows].sort((a, b) => {
    if (sortKey === "storeName") {
      const cmp = a.storeName.localeCompare(b.storeName, undefined, {
        sensitivity: "base",
      });
      if (cmp !== 0) return cmp * dir;
      return b.unitsSold - a.unitsSold;
    }

    const av = sortKey === "brandCount" ? a.brandNames.length : a[sortKey];
    const bv = sortKey === "brandCount" ? b.brandNames.length : b[sortKey];
    const aValid = typeof av === "number" && Number.isFinite(av);
    const bValid = typeof bv === "number" && Number.isFinite(bv);

    if (!aValid && !bValid) {
      return b.unitsSold - a.unitsSold || a.storeName.localeCompare(b.storeName);
    }
    if (!aValid) return 1;
    if (!bValid) return -1;

    if (av !== bv) return (av - bv) * dir;
    return b.unitsSold - a.unitsSold || a.storeName.localeCompare(b.storeName);
  });
}

/** Formats an executive clipboard-ready Multi-Brand Portfolio QBR brief. */
export function formatPortfolioQbrBrief(
  portfolio: BrandGroupPortfolioData,
): string {
  const rollup = computePortfolioRollup(portfolio);
  const baseline = computePortfolioVelocityBaseline(portfolio.compare.brands);
  const enriched = enrichPortfolioBrandRows(
    portfolio.compare.brands,
    portfolio.brandFinancials,
  );
  const velocityRanked = sortPortfolioBrandRows(
    enriched.filter((b) => b.recaps > 0 || b.unitsSold > 0),
    "unitsPerDemo",
    "desc",
  );

  const windowLabel =
    portfolio.startDate && portfolio.endDate
      ? `${portfolio.startDate} to ${portfolio.endDate}`
      : "All time";
  const coTag = portfolio.compare.coActivationsOnly
    ? " · Co-activations only"
    : "";

  const totalsParts = [
    `${rollup.totalActivations.toLocaleString("en-US")} activations (${rollup.coActivations.toLocaleString("en-US")} co-activations)`,
    `${rollup.totalRecaps.toLocaleString("en-US")} recaps`,
    `${rollup.totalSampled.toLocaleString("en-US")} sampled${baseline.sampledPerDemo != null ? ` (${baseline.sampledPerDemo.toFixed(1)}/demo)` : ""}`,
    `${rollup.totalUnitsSold.toLocaleString("en-US")} units sold${baseline.unitsPerDemo != null ? ` (${baseline.unitsPerDemo.toFixed(1)}/demo)` : ""}`,
  ];
  if (rollup.portfolioConversionPct != null) {
    totalsParts.push(`${rollup.portfolioConversionPct.toFixed(1)}% conversion`);
  }

  const lines: string[] = [
    `${portfolio.groupName} — Portfolio QBR Brief (${windowLabel}${coTag})`,
    `Portfolio Rollup: ${totalsParts.join(" · ")}`,
    `Pipeline & Billing: ${rollup.totalUpcomingShifts.toLocaleString("en-US")} upcoming shifts · ${rollup.totalOpenRequests.toLocaleString("en-US")} open requests · ${formatUsdFromCents(rollup.totalInvoicedCents)} invoiced · ${formatUsdFromCents(rollup.totalOutstandingCents)} outstanding${rollup.totalOverdueCents > 0 ? ` (${formatUsdFromCents(rollup.totalOverdueCents)} overdue)` : ""}`,
  ];

  if (velocityRanked.length > 0) {
    lines.push("", "Brand Velocity Leaderboard (Normalized per Demo):");
    for (const b of velocityRanked) {
      const parts = [
        b.unitsPerDemo != null
          ? `${b.unitsPerDemo.toFixed(1)} units/demo`
          : "— units/demo",
        b.sampledPerDemo != null
          ? `${b.sampledPerDemo.toFixed(1)} sampled/demo`
          : "— sampled/demo",
        `${b.unitsSold.toLocaleString("en-US")} units (${b.unitsSharePct.toFixed(1)}% share)`,
        `${b.recaps.toLocaleString("en-US")} demos`,
      ];
      if (b.conversionPct != null) {
        parts.push(`${b.conversionPct.toFixed(1)}% conv`);
      }
      lines.push(`- ${b.name}: ${parts.join(" · ")}`);
    }
  }

  if (portfolio.qbrHighlights.length > 0) {
    lines.push("", "QBR Highlights:");
    for (const hl of portfolio.qbrHighlights.slice(0, 4)) {
      lines.push(`- ${hl}`);
    }
  }

  if (portfolio.mapStores.length > 0) {
    const topDoors = sortPortfolioStoreRows(
      enrichPortfolioStoreRows(portfolio.mapStores),
      "unitsSold",
      "desc",
    ).slice(0, 3);
    lines.push("", "Top Portfolio Doors:");
    for (const st of topDoors) {
      const loc = [st.city, st.state].filter(Boolean).join(", ");
      lines.push(
        `- ${st.storeName}${loc ? ` (${loc})` : ""}: ${st.unitsSold.toLocaleString("en-US")} units${st.unitsPerDemo != null ? ` (${st.unitsPerDemo.toFixed(1)} u/demo)` : ""} across ${st.eventsCount} demos · ${st.brandNames.join(", ")}`,
      );
    }
  }

  return lines.join("\n");
}
