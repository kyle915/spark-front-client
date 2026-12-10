import { extractRetailerBannerName } from "@/store/buyerPackStore";
import { formatCoveragePercent, formatHonestMoney } from "./pilotHelpers";

export interface PosHaloSummaryLike {
  readonly available?: boolean | null;
  readonly matchedStores?: number | null;
  readonly baselineAvgUnits?: number | null;
  readonly demoWeekLiftPct?: number | null;
  readonly postDemoHaloPct?: number | null;
}

export interface PosStoreWeekLike {
  readonly storeLabel: string;
  readonly weekStart: string;
  readonly demoCount: number;
  readonly adjustedRegisterUnits?: number | string | null;
  readonly incrementalLiftUnits?: number | string | null;
  readonly roi?: number | string | null;
}

export interface PosImportLike {
  readonly retailerBanner?: string | null;
  readonly isActiveVersion?: boolean | null;
}

export interface PosDashboardBriefInput {
  readonly matchedStoreSkuWeeks: number;
  readonly eligibleStoreSkuWeeks: number;
  readonly coverageRatio: number | string | null | undefined;
  readonly repObservedUnits: number | string;
  readonly registerUnits?: number | string | null;
  readonly crewPurchasedUnits: number | string;
  readonly adjustedRegisterUnits?: number | string | null;
  readonly incrementalLiftUnits?: number | string | null;
  readonly incrementalContribution?: number | string | null;
  readonly roi?: number | string | null;
  readonly halo?: PosHaloSummaryLike | null;
  readonly storeWeeks?: readonly PosStoreWeekLike[];
  readonly imports?: readonly PosImportLike[];
}

export interface PosBriefMeta {
  brandName?: string | null;
  periodStart?: string | null;
  periodEnd?: string | null;
  territoryLabel?: string | null;
}

function formatSignedPct(val: number | null | undefined): string | null {
  if (val == null || !Number.isFinite(val)) return null;
  return `${val > 0 ? "+" : ""}${val}%`;
}

export function derivePrimaryPosRetailer(
  pos: Pick<PosDashboardBriefInput, "imports" | "storeWeeks">,
  scopeChains?: readonly string[],
): string {
  const scopedChain = (scopeChains ?? []).find((c) => c.trim().length > 0);
  if (scopedChain) return scopedChain.trim();

  const activeImport = (pos.imports ?? []).find(
    (imp) => imp.isActiveVersion && imp.retailerBanner?.trim(),
  );
  if (activeImport?.retailerBanner?.trim()) {
    return activeImport.retailerBanner.trim();
  }

  const anyImport = (pos.imports ?? []).find((imp) => imp.retailerBanner?.trim());
  if (anyImport?.retailerBanner?.trim()) {
    return anyImport.retailerBanner.trim();
  }

  const firstStore = (pos.storeWeeks ?? [])[0]?.storeLabel;
  return extractRetailerBannerName(firstStore);
}

export function formatPosVelocityBrief(
  pos: PosDashboardBriefInput,
  meta: PosBriefMeta = {},
): string {
  const brand = (meta.brandName || "Brand").trim();
  const windowLabel =
    meta.periodStart && meta.periodEnd
      ? `${meta.periodStart} to ${meta.periodEnd}`
      : meta.periodStart
        ? `Since ${meta.periodStart}`
        : meta.periodEnd
          ? `Through ${meta.periodEnd}`
          : "All available periods";
  const scopePart = meta.territoryLabel ? ` · ${meta.territoryLabel}` : "";

  const lines: string[] = [
    `${brand} — Retailer POS Velocity & Halo Brief (${windowLabel}${scopePart})`,
    `Feed coverage: ${pos.matchedStoreSkuWeeks}/${pos.eligibleStoreSkuWeeks} store × SKU × week cells (${formatCoveragePercent(pos.coverageRatio != null ? String(pos.coverageRatio) : null)})`,
  ];

  const velParts = [
    `Rep-observed: ${pos.repObservedUnits} units`,
    pos.registerUnits != null ? `Raw POS: ${pos.registerUnits} units` : null,
    pos.adjustedRegisterUnits != null
      ? `Adjusted POS: ${pos.adjustedRegisterUnits} units (after -${pos.crewPurchasedUnits} crew units)`
      : null,
  ].filter(Boolean);
  if (velParts.length > 0) {
    lines.push(velParts.join(" · "));
  }

  const liftParts = [
    pos.incrementalLiftUnits ? `Incremental lift: ${pos.incrementalLiftUnits} units` : null,
    pos.roi != null ? `Verified ROI: ${pos.roi}x` : null,
    pos.incrementalContribution != null && String(pos.incrementalContribution).trim() !== ""
      ? `Incremental contribution: ${formatHonestMoney(String(pos.incrementalContribution))}`
      : null,
  ].filter(Boolean);
  if (liftParts.length > 0) {
    lines.push(liftParts.join(" · "));
  }

  if (pos.halo?.available) {
    const haloParts = [
      pos.halo.matchedStores ? `${pos.halo.matchedStores} matched demo stores` : null,
      pos.halo.baselineAvgUnits != null
        ? `Baseline: ${pos.halo.baselineAvgUnits} u/wk`
        : null,
      formatSignedPct(pos.halo.demoWeekLiftPct)
        ? `Demo week: ${formatSignedPct(pos.halo.demoWeekLiftPct)}`
        : null,
      formatSignedPct(pos.halo.postDemoHaloPct)
        ? `Weeks +1–+4 halo: ${formatSignedPct(pos.halo.postDemoHaloPct)}`
        : null,
    ].filter(Boolean);
    if (haloParts.length > 0) {
      lines.push(`2–4 Week POS Halo: ${haloParts.join(" · ")}`);
    }
  }

  const topStoreWeeks = [...(pos.storeWeeks ?? [])]
    .filter((sw) => sw.adjustedRegisterUnits != null)
    .sort(
      (a, b) =>
        Number(b.adjustedRegisterUnits ?? 0) - Number(a.adjustedRegisterUnits ?? 0),
    )
    .slice(0, 3);

  if (topStoreWeeks.length > 0) {
    lines.push("");
    lines.push("Top matched store-weeks:");
    for (const sw of topStoreWeeks) {
      const liftTxt =
        sw.incrementalLiftUnits != null && String(sw.incrementalLiftUnits).trim() !== ""
          ? ` · Lift ${sw.incrementalLiftUnits}`
          : "";
      const roiTxt = sw.roi != null ? ` · ${sw.roi}x ROI` : "";
      lines.push(
        `• ${sw.storeLabel} (${sw.weekStart}): ${sw.adjustedRegisterUnits} adj. POS units (${sw.demoCount} demo${sw.demoCount === 1 ? "" : "s"})${liftTxt}${roiTxt}`,
      );
    }
  }

  return lines.join("\n");
}
