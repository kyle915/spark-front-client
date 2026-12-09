export type RollupWindowPreset = "30d" | "90d" | "quarter" | "ytd";

export const ROLLUP_WINDOW_PRESETS: Array<{ key: RollupWindowPreset; label: string }> = [
  { key: "30d", label: "30d" },
  { key: "90d", label: "90d" },
  { key: "quarter", label: "Quarter" },
  { key: "ytd", label: "YTD" },
];

function localYmd(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function rollupWindowDates(
  preset: RollupWindowPreset,
  now: Date = new Date(),
): { startDate: string; endDate: string } {
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const start = new Date(end);
  if (preset === "30d") {
    start.setDate(start.getDate() - 29);
  } else if (preset === "90d") {
    start.setDate(start.getDate() - 89);
  } else if (preset === "quarter") {
    const qMonth = Math.floor(end.getMonth() / 3) * 3;
    start.setMonth(qMonth, 1);
  } else {
    start.setMonth(0, 1);
  }
  return { startDate: localYmd(start), endDate: localYmd(end) };
}
