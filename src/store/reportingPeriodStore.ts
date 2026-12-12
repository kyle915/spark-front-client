import { create } from "zustand";

/**
 * Shared reporting-period store across Client Home (`Overview` / `Program Report`),
 * `SkuScorecardPage`, `ShelfVoicePage`, `BuyerReportPage`, and `SparkReports`.
 *
 * Persisted to `sessionStorage` so switching Home to `90d` carries straight into
 * every drill-down report without losing context, while explicit URL query params
 * (`?range=`, `?period=`) always take precedence on deep links.
 */
export type SharedReportingPeriod = "30d" | "90d" | "180d" | "ytd";

const STORAGE_KEY = "spark:reporting-period:v1";

const VALID_PERIODS = new Set<SharedReportingPeriod>([
  "30d",
  "90d",
  "180d",
  "ytd",
]);

export function normalizeSharedPeriod(
  raw: string | null | undefined,
): SharedReportingPeriod | null {
  const clean = (raw || "").trim().toLowerCase();
  if (clean === "30" || clean === "30d") return "30d";
  if (clean === "90" || clean === "90d" || clean === "qtd") return "90d";
  if (clean === "180" || clean === "180d") return "180d";
  if (clean === "ytd") return "ytd";
  return null;
}

function readStoredPeriod(): SharedReportingPeriod | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    if (raw && VALID_PERIODS.has(raw as SharedReportingPeriod)) {
      return raw as SharedReportingPeriod;
    }
  } catch {
    /* storage unavailable */
  }
  return null;
}

function writeStoredPeriod(period: SharedReportingPeriod): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(STORAGE_KEY, period);
  } catch {
    /* storage unavailable */
  }
}

export function periodToClientHorizon(
  period: SharedReportingPeriod | null | undefined,
): "30d" | "90d" | "ytd" {
  if (period === "90d" || period === "180d") return "90d";
  if (period === "ytd") return "ytd";
  return "30d";
}

export function periodToScorecardRangeKey(
  period: SharedReportingPeriod | null | undefined,
  fallback: "30" | "90" | "180" | "ytd" = "90",
): "30" | "90" | "180" | "ytd" {
  if (period === "30d") return "30";
  if (period === "90d") return "90";
  if (period === "180d") return "180";
  if (period === "ytd") return "ytd";
  return fallback;
}

export function periodToPilotPeriodKey(
  period: SharedReportingPeriod | null | undefined,
  fallback: "30d" | "90d" | "180d" | "ytd" = "90d",
): "30d" | "90d" | "180d" | "ytd" {
  if (period && VALID_PERIODS.has(period)) return period;
  return fallback;
}

interface ReportingPeriodState {
  /** Explicitly selected period in this session (null = page keeps its own default). */
  period: SharedReportingPeriod | null;
  setPeriod: (next: SharedReportingPeriod) => void;
  clearPeriod: () => void;
}

export const useReportingPeriodStore = create<ReportingPeriodState>((set) => ({
  period: readStoredPeriod(),
  setPeriod: (next) => {
    const normalized = normalizeSharedPeriod(next) ?? "30d";
    writeStoredPeriod(normalized);
    set({ period: normalized });
  },
  clearPeriod: () => {
    if (typeof window !== "undefined") {
      try {
        window.sessionStorage.removeItem(STORAGE_KEY);
      } catch {
        /* ignore */
      }
    }
    set({ period: null });
  },
}));
