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
