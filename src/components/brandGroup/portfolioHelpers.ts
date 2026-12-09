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
