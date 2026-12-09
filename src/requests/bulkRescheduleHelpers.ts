/**
 * Pure validation and summary formatting helpers for BulkRescheduleModal.
 */

export const MIN_BULK_DELTA_DAYS = -180;
export const MAX_BULK_DELTA_DAYS = 365;
export const MAX_BULK_RESCHEDULE_EVENTS = 50;

export function validateBulkDeltaDays(
  raw: string | number,
): { ok: true; value: number } | { ok: false; error: string } {
  const text = typeof raw === "number" ? String(raw) : raw.trim();
  if (!text) {
    return { ok: false, error: "Enter a number of days to shift." };
  }
  if (!/^[+-]?\d+$/.test(text)) {
    return { ok: false, error: "Shift days must be a whole number." };
  }
  const value = Number.parseInt(text, 10);
  if (!Number.isFinite(value) || value === 0) {
    return { ok: false, error: "Shift days must be non-zero." };
  }
  if (value < MIN_BULK_DELTA_DAYS || value > MAX_BULK_DELTA_DAYS) {
    return {
      ok: false,
      error: `Shift days must be between ${MIN_BULK_DELTA_DAYS} and +${MAX_BULK_DELTA_DAYS}.`,
    };
  }
  return { ok: true, value };
}

export function validateBulkTargetDate(
  raw: string,
): { ok: true; value: string } | { ok: false; error: string } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: false, error: "Choose a target date." };
  }
  const m = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) {
    return { ok: false, error: "Target date must be YYYY-MM-DD." };
  }
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const dt = new Date(year, month - 1, day);
  if (
    dt.getFullYear() !== year ||
    dt.getMonth() !== month - 1 ||
    dt.getDate() !== day
  ) {
    return { ok: false, error: "Choose a valid calendar date." };
  }
  return { ok: true, value: trimmed };
}

export function formatBulkRescheduleSummary(result: {
  movedCount: number;
  skippedCount: number;
  message?: string | null;
}): string {
  const moved = Math.max(0, result.movedCount);
  const skipped = Math.max(0, result.skippedCount);
  if (moved === 0) {
    return (
      (result.message ?? "").trim() ||
      (skipped > 0
        ? `No events moved (${skipped} skipped).`
        : "No events were moved.")
    );
  }
  const movedLabel = `Moved ${moved} event${moved === 1 ? "" : "s"}`;
  if (skipped > 0) {
    return `${movedLabel} (${skipped} skipped)`;
  }
  return movedLabel;
}
