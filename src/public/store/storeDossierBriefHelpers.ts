export interface StoreDossierBriefStore {
  readonly name: string;
  readonly totals: {
    readonly visits: number;
    readonly consumers: number;
    readonly unitsSold: number;
    readonly conversion?: number | null;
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
    store.totals.conversion != null ? `${store.totals.conversion}% conv` : "— conv";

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
          ? ` (${((p.sold / p.samples) * 100).toFixed(1)}% conv)`
          : "";
      const soldPart =
        p.sold != null ? `${p.sold.toLocaleString("en-US")} sold / ` : "";
      lines.push(
        `• ${p.label}: ${soldPart}${p.samples.toLocaleString("en-US")} sampled${pct}`,
      );
    }
  }

  return lines.join("\n");
}
