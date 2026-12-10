export interface RebateFunnelBenchmarks {
  submittedToVerifiedPct: number | null;
  verifiedToPaidPct: number | null;
  avgVerifiedBasket: number | null;
  basketPerRebateDollar: number | null;
}

export function computeRebateFunnelBenchmarks(input: {
  submitted: number;
  validated: number;
  paid: number;
  rebatePaid: number;
  receiptPurchaseTotal: number;
}): RebateFunnelBenchmarks {
  const { submitted, validated, paid, rebatePaid, receiptPurchaseTotal } = input;
  return {
    submittedToVerifiedPct:
      submitted > 0 ? Math.round((validated / submitted) * 100) : null,
    verifiedToPaidPct:
      validated > 0 ? Math.round((paid / validated) * 100) : null,
    avgVerifiedBasket:
      validated > 0 && receiptPurchaseTotal > 0
        ? receiptPurchaseTotal / validated
        : null,
    basketPerRebateDollar:
      rebatePaid > 0 && receiptPurchaseTotal > 0
        ? receiptPurchaseTotal / rebatePaid
        : null,
  };
}

export function rebateRowApprovalPct(
  validated: number,
  submitted: number,
): number | null {
  if (submitted <= 0) return null;
  return Math.round((validated / submitted) * 100);
}

export function filterRebateRows<T>(
  rows: readonly T[],
  query: string,
  pickText: (row: T) => string,
): T[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...rows];
  return rows.filter((row) => pickText(row).toLowerCase().includes(q));
}

export interface RebateReturnMetrics {
  verifiedRetailReturnMultiple: number | null;
  returnBasis: "paid" | "committed" | null;
  effectiveCostPerVerifiedBuyer: number | null;
  netIncrementalRetailDollars: number | null;
}

/**
 * Computes Verified Retail Return (X.X× retail spend / rebate $),
 * effective Cost per Verified Buyer, and net incremental retail spend.
 * Prioritizes settled `rebatePaid`, falling back to `rebateCommitted` only
 * when payouts have not yet settled so live campaigns still show honest ROAS.
 */
export function computeRebateReturnMetrics(input: {
  sampledConsumers: number;
  submitted: number;
  validated: number;
  paid: number;
  rebatePaid: number;
  rebateCommitted: number;
  receiptPurchaseTotal: number;
  costPerVerifiedBuyer?: number | null;
}): RebateReturnMetrics {
  const {
    validated,
    rebatePaid,
    rebateCommitted,
    receiptPurchaseTotal,
    costPerVerifiedBuyer,
  } = input;

  let verifiedRetailReturnMultiple: number | null = null;
  let returnBasis: RebateReturnMetrics["returnBasis"] = null;
  if (receiptPurchaseTotal > 0 && rebatePaid > 0) {
    verifiedRetailReturnMultiple = receiptPurchaseTotal / rebatePaid;
    returnBasis = "paid";
  } else if (receiptPurchaseTotal > 0 && rebateCommitted > 0) {
    verifiedRetailReturnMultiple = receiptPurchaseTotal / rebateCommitted;
    returnBasis = "committed";
  }

  let effectiveCostPerVerifiedBuyer: number | null = null;
  if (
    costPerVerifiedBuyer != null &&
    Number.isFinite(costPerVerifiedBuyer) &&
    costPerVerifiedBuyer > 0
  ) {
    effectiveCostPerVerifiedBuyer = costPerVerifiedBuyer;
  } else if (validated > 0 && rebatePaid > 0) {
    effectiveCostPerVerifiedBuyer = rebatePaid / validated;
  } else if (validated > 0 && rebateCommitted > 0) {
    effectiveCostPerVerifiedBuyer = rebateCommitted / validated;
  }

  const rebateDenom = rebatePaid > 0 ? rebatePaid : rebateCommitted;
  const netIncrementalRetailDollars =
    receiptPurchaseTotal > 0 && rebateDenom > 0
      ? receiptPurchaseTotal - rebateDenom
      : null;

  return {
    verifiedRetailReturnMultiple,
    returnBasis,
    effectiveCostPerVerifiedBuyer,
    netIncrementalRetailDollars,
  };
}

/** Per-row verified retail return multiple (retail spend ÷ rebate paid). */
export function rebateRowReturnMultiple(
  receiptPurchaseTotal: number,
  rebatePaid: number,
): number | null {
  if (
    !Number.isFinite(receiptPurchaseTotal) ||
    !Number.isFinite(rebatePaid) ||
    receiptPurchaseTotal <= 0 ||
    rebatePaid <= 0
  ) {
    return null;
  }
  return receiptPurchaseTotal / rebatePaid;
}

function fmtBriefUsd(v: number | null | undefined): string {
  if (v == null || !Number.isFinite(v)) return "—";
  return v.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

/** Formats an executive clipboard-ready Rebate & Verified Trial ROI brief. */
export function formatRebateTrialRoiBrief(args: {
  startDate: string;
  endDate: string;
  campaignName?: string | null;
  sampledConsumers: number;
  submitted: number;
  validated: number;
  paid: number;
  rebatePaid: number;
  rebateCommitted: number;
  receiptPurchaseTotal: number;
  costPerVerifiedBuyer?: number | null;
  redemptionRatePct?: number | null;
  approvalRatePct?: number | null;
  medianDaysToRedeem?: number | null;
  topStores?: ReadonlyArray<{
    storeName: string;
    validated: number;
    rebatePaid: number;
    receiptPurchaseTotal: number;
  }>;
  topProducts?: ReadonlyArray<{
    productName: string;
    validated: number;
    rebatePaid: number;
    receiptPurchaseTotal: number;
  }>;
}): string {
  const {
    startDate,
    endDate,
    campaignName,
    sampledConsumers,
    submitted,
    validated,
    paid,
    rebatePaid,
    rebateCommitted,
    receiptPurchaseTotal,
    costPerVerifiedBuyer,
    redemptionRatePct,
    approvalRatePct,
    medianDaysToRedeem,
    topStores = [],
    topProducts = [],
  } = args;

  const metrics = computeRebateReturnMetrics({
    sampledConsumers,
    submitted,
    validated,
    paid,
    rebatePaid,
    rebateCommitted,
    receiptPurchaseTotal,
    costPerVerifiedBuyer,
  });
  const benchmarks = computeRebateFunnelBenchmarks({
    submitted,
    validated,
    paid,
    rebatePaid,
    receiptPurchaseTotal,
  });

  const denomValue = metrics.returnBasis === "committed" ? rebateCommitted : rebatePaid;
  const denomLabel =
    metrics.returnBasis === "committed" ? "rebates committed" : "rebates paid";

  const windowLabel =
    startDate && endDate ? `${startDate} to ${endDate}` : "Selected window";

  const lines: string[] = [
    `Rebate & Trial ROI Brief (${windowLabel})${campaignName ? ` — ${campaignName}` : ""}`,
    `Verified Retail Return: ${
      metrics.verifiedRetailReturnMultiple != null
        ? `${metrics.verifiedRetailReturnMultiple.toFixed(1)}×`
        : "—"
    } (${fmtBriefUsd(receiptPurchaseTotal)} verified retail spend / ${fmtBriefUsd(denomValue)} ${denomLabel}) · Cost per Verified Buyer: ${fmtBriefUsd(metrics.effectiveCostPerVerifiedBuyer)}`,
  ];

  const funnelParts = [
    `${sampledConsumers.toLocaleString("en-US")} sampled`,
    `${submitted.toLocaleString("en-US")} submitted${redemptionRatePct != null ? ` (${redemptionRatePct}% redemption)` : ""}`,
    `${validated.toLocaleString("en-US")} verified${approvalRatePct != null ? ` (${approvalRatePct}% approval)` : ""}`,
    `${paid.toLocaleString("en-US")} paid`,
  ];
  const tailParts: string[] = [];
  if (benchmarks.avgVerifiedBasket != null) {
    tailParts.push(`Avg basket ${fmtBriefUsd(benchmarks.avgVerifiedBasket)}`);
  }
  if (medianDaysToRedeem != null) {
    tailParts.push(`${medianDaysToRedeem}d median redeem`);
  }
  lines.push(
    `Funnel: ${funnelParts.join(" → ")}${tailParts.length > 0 ? ` · ${tailParts.join(" · ")}` : ""}`,
  );

  if (topStores.length > 0) {
    lines.push("", "Top Redeeming Stores:");
    for (const s of topStores.slice(0, 3)) {
      const mult = rebateRowReturnMultiple(s.receiptPurchaseTotal, s.rebatePaid);
      lines.push(
        `- ${s.storeName}: ${s.validated} verified · ${fmtBriefUsd(s.receiptPurchaseTotal)} retail spend${mult != null ? ` (${mult.toFixed(1)}× return)` : ""}`,
      );
    }
  }

  if (topProducts.length > 0) {
    lines.push("", "Top Redeeming SKUs:");
    for (const p of topProducts.slice(0, 3)) {
      const mult = rebateRowReturnMultiple(p.receiptPurchaseTotal, p.rebatePaid);
      lines.push(
        `- ${p.productName}: ${p.validated} verified · ${fmtBriefUsd(p.receiptPurchaseTotal)} retail spend${mult != null ? ` (${mult.toFixed(1)}× return)` : ""}`,
      );
    }
  }

  return lines.join("\n");
}
