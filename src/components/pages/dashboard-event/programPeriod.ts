import {
  computeSnapshotHorizon,
  type ClientSnapshotHorizon,
} from "@/components/pages/client-dashboard/clientSnapshotHelpers";

/** Ranges that are not one of the three shared horizons (30 days, 90 days, this year). */
export type PeriodPreset =
  | "7d"
  | "last_month"
  | "mtd"
  | "qtd"
  | "last_quarter"
  | "ytd"
  | "last_year"
  | "full";

/** The horizon other reporting pages share, plus the exact range picked here when it differs. */
export interface ProgramPeriod {
  horizon: ClientSnapshotHorizon;
  preset: PeriodPreset | null;
}

export interface ProgramWindow {
  heading: string;
  startDate: string;
  endDate: string;
}

export type PeriodKey = ClientSnapshotHorizon | PeriodPreset;

const PERIOD_LABELS: Record<PeriodKey, string> = {
  "7d": "7 days",
  "30d": "30 days",
  "90d": "90 days",
  last_month: "Last month",
  mtd: "Month to date",
  qtd: "Quarter to date",
  last_quarter: "Last quarter",
  ytd: "This year",
  last_year: "Last year",
  full: "Full program",
};

/** Seven days is a staff check on the work; clients read a month or more. */
export function parsePreset(
  raw: string | null | undefined,
  staff: boolean,
): PeriodPreset | null {
  const clean = (raw ?? "").trim().toLowerCase();
  if (clean === "7d") return staff ? "7d" : null;
  if (
    clean === "last_month" ||
    clean === "mtd" ||
    clean === "qtd" ||
    clean === "last_quarter" ||
    clean === "ytd" ||
    clean === "last_year" ||
    clean === "full"
  ) {
    return clean;
  }
  return null;
}

export function parseHorizon(
  raw: string | null | undefined,
): ClientSnapshotHorizon | null {
  const clean = (raw ?? "").trim().toLowerCase();
  return clean === "30d" || clean === "90d" || clean === "ytd" ? clean : null;
}

export function presetToHorizon(preset: PeriodPreset): ClientSnapshotHorizon {
  if (preset === "7d" || preset === "mtd" || preset === "last_month") return "30d";
  if (preset === "qtd" || preset === "last_quarter") return "90d";
  return "ytd";
}

/** The one key that names the picked range, for the date menu. */
export function periodKey({ horizon, preset }: ProgramPeriod): PeriodKey {
  return preset ?? horizon;
}

export function periodFromKey(key: PeriodKey): ProgramPeriod {
  if (key === "30d" || key === "90d" || key === "ytd") {
    return { horizon: key, preset: null };
  }
  return { horizon: presetToHorizon(key), preset: key };
}

/** Month to date is only reachable from an old link, so it is listed only while it is in use. */
export function periodOptions(
  staff: boolean,
  current: PeriodKey,
): ReadonlyArray<{ key: PeriodKey; label: string }> {
  const keys: PeriodKey[] = [
    ...(staff ? (["7d"] as const) : []),
    "30d",
    "90d",
    "last_month",
    ...(current === "mtd" ? (["mtd"] as const) : []),
    "qtd",
    "last_quarter",
    "ytd",
    "last_year",
    "full",
  ];
  return keys.map((key) => ({ key, label: PERIOD_LABELS[key] }));
}

const ymd = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export function computeProgramWindow(
  { horizon, preset }: ProgramPeriod,
  now: Date = new Date(),
): ProgramWindow {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const y = today.getFullYear();
  const m = today.getMonth();
  const until = (heading: string, start: Date): ProgramWindow => ({
    heading,
    startDate: ymd(start),
    endDate: ymd(today),
  });
  switch (preset) {
    case "7d":
      return until("Last 7 days", new Date(y, m, today.getDate() - 6));
    case "last_month": {
      const start = new Date(y, m - 1, 1);
      return { heading: "Last month", startDate: ymd(start), endDate: ymd(new Date(y, m, 0)) };
    }
    case "mtd":
      return until("Month to date", new Date(y, m, 1));
    case "qtd":
      return until("Quarter to date", new Date(y, Math.floor(m / 3) * 3, 1));
    case "last_quarter": {
      const first = Math.floor(m / 3) * 3;
      return {
        heading: "Last quarter",
        startDate: ymd(new Date(y, first - 3, 1)),
        endDate: ymd(new Date(y, first, 0)),
      };
    }
    case "ytd":
      return until("This year", new Date(y, 0, 1));
    case "last_year":
      return { heading: "Last year", startDate: `${y - 1}-01-01`, endDate: `${y - 1}-12-31` };
    case "full":
      return until("Full program", new Date(y - 3, 0, 1));
    default: {
      const { heading, startDate, endDate } = computeSnapshotHorizon(horizon, now);
      return { heading, startDate, endDate };
    }
  }
}

export function stageRange({
  horizon,
  preset,
}: ProgramPeriod): "7d" | "30d" | "90d" | "ytd" {
  return preset === "7d" ? "7d" : horizon;
}
