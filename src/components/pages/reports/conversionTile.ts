/** The conversion tile, to one decimal like every other conversion. A sampled base with no sales is 0.0%, not a blank. */
export function conversionFigure(
  sold: number,
  sampled: number,
  pct: number | null | undefined,
): string {
  if (sampled <= 0) return "—";
  if (typeof pct === "number" && Number.isFinite(pct)) return `${pct.toFixed(1)}%`;
  if (sold === 0) return "0.0%";
  return "—";
}
