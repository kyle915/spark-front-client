export const TRACKER_EXPORT_CSV_EVENT = "spark:tracker-export-csv";

export function dispatchTrackerExportCsv(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(TRACKER_EXPORT_CSV_EVENT));
}
