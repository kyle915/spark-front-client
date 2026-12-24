import type { ProgramStageSummary } from "@/components/charts/ProgramPerformanceStage";

type SummaryFigures = Pick<
  ProgramStageSummary,
  "totalEvents" | "stateCount" | "totalSampled" | "sold" | "sellingApplies"
>;

const count = (n: number, one: string, many: string) =>
  `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

/**
 * One plain sentence built only from approved numbers. Right above the large
 * "Consumers sampled" figure it leaves that one figure to the tile.
 */
export function summarySentence(
  s: SummaryFigures,
  { aboveTheTiles = false }: { aboveTheTiles?: boolean } = {},
): string {
  if (s.totalEvents === 0) return "No approved events in these dates yet.";
  const where = s.stateCount > 0 ? ` in ${count(s.stateCount, "state", "states")}` : "";
  const parts = [
    `${count(s.totalEvents, "event", "events")}${where}`,
    ...(aboveTheTiles ? [] : [`${count(s.totalSampled, "consumer", "consumers")} sampled`]),
  ];
  if (s.sellingApplies && s.sold > 0) {
    parts.push(`${count(s.sold, "unit", "units")} sold`);
  }
  return `${parts.join(", ")}.`;
}

/** Tiles on the picture people paste into a deck. */
export function summaryCardTiles(
  s: SummaryFigures,
): Array<{ label: string; value: string }> {
  const n = (value: number) => value.toLocaleString("en-US");
  return [
    { label: "Consumers sampled", value: n(s.totalSampled) },
    ...(s.sellingApplies
      ? [{ label: "Units sold", value: s.sold > 0 ? n(s.sold) : "—" }]
      : []),
    { label: "Events run", value: n(s.totalEvents) },
    { label: "States", value: n(s.stateCount) },
  ];
}

/**
 * True once a brand has any sign of a running program, so an empty chart is
 * folded away only for brands that have not started.
 */
export function hasLiveProgramSignals(signals: {
  tracker?: number;
  upcoming?: number;
  recapsDue?: number;
  done30d?: number;
  recapsNeedsReview?: number;
  pendingWalkups?: number;
  totalSampled?: number;
  eventsRun?: number;
  weeklySummary?: string | null;
}): boolean {
  const { weeklySummary, ...counts } = signals;
  return (
    Object.values(counts).some((n) => (n ?? 0) > 0) ||
    Boolean((weeklySummary ?? "").trim())
  );
}
