export function parseReferralCodeParam(params: URLSearchParams): string {
  const raw = params.get("ref") || params.get("referralCode") || "";
  return raw.trim().toUpperCase().slice(0, 32);
}

export function formatShiftKindLabel(shiftKind?: string | null): string {
  if (shiftKind === "retail_sampling") return "Retail Sampling";
  if (shiftKind === "plan") return "Field Event";
  return "";
}

export function formatHourlyRate(rate?: number | null): string {
  if (typeof rate !== "number" || !Number.isFinite(rate) || rate <= 0) return "";
  const formatted = Number.isInteger(rate) ? String(rate) : rate.toFixed(2);
  return `$${formatted}/hr`;
}

export function formatEstimatedPayout(payout?: number | null): string {
  if (typeof payout !== "number" || !Number.isFinite(payout) || payout <= 0) return "";
  const formatted = Number.isInteger(payout) ? String(payout) : payout.toFixed(2);
  return `Est. $${formatted}`;
}
