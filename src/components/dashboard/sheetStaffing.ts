/**
 * Rows for the dashboard's "On the sheets today" panel: who the staffing
 * sheets have on each shift, and whether Spark's booking agrees.
 *
 * Spark only reads the sheets. A row that disagrees is information for a
 * person to act on — nothing here books or changes anyone.
 */

export type SheetShift = {
  uuid: string;
  startText: string;
  endText: string;
  storeName: string;
  baName: string;
  brandName: string;
  sourceLabel: string;
  sheetUrl: string;
  match: string;
  bookedNames: ReadonlyArray<string>;
  agrees: boolean | null | undefined;
  /** No Spark event yet, and none is due: Spark makes it at check-in. */
  awaitingCheckin: boolean;
};

export type SheetRow = {
  key: string;
  title: string;
  detail: string;
  verdict: string;
  flagged: boolean;
  waiting: boolean;
  href: string;
};

const hours = (s: SheetShift): string =>
  s.startText && s.endText
    ? `${s.startText}–${s.endText}`
    : s.startText || s.endText;

export function sheetVerdict(s: SheetShift): { text: string; flagged: boolean } {
  if (s.match === "ambiguous") {
    return { text: "Fits more than one Spark event", flagged: true };
  }
  if (s.awaitingCheckin) {
    return { text: "Confirmed, waiting for check-in", flagged: false };
  }
  if (s.match !== "matched" || s.agrees == null) {
    return { text: "No Spark event for this row", flagged: true };
  }
  if (s.agrees) return { text: "Booked in Spark", flagged: false };
  return s.bookedNames.length > 0
    ? { text: `Spark has ${s.bookedNames.join(", ")}`, flagged: true }
    : { text: "Nobody booked in Spark", flagged: true };
}

/** Disagreements first, then by store, so what needs a look is on top. */
export function sheetRows(
  shifts: ReadonlyArray<SheetShift>,
  opts: { showBrand: boolean },
): SheetRow[] {
  return shifts
    .map((s) => {
      const verdict = sheetVerdict(s);
      const parts = [s.baName, hours(s)];
      if (opts.showBrand && s.brandName) parts.push(s.brandName);
      return {
        key: s.uuid,
        title: s.storeName || s.sourceLabel || "Unnamed row",
        detail: parts.filter(Boolean).join(" · "),
        verdict: verdict.text,
        flagged: verdict.flagged,
        waiting: s.awaitingCheckin,
        href: s.sheetUrl,
      };
    })
    .sort(
      (a, b) =>
        Number(b.flagged) - Number(a.flagged) || a.title.localeCompare(b.title),
    );
}

/**
 * "6 shifts, all booked in Spark", "3 shifts, all waiting for check-in" or
 * "6 shifts, 3 booked in Spark, 1 waiting for check-in, 2 do not match Spark".
 */
export function sheetsSummary(rows: ReadonlyArray<SheetRow>): string {
  const total = rows.length;
  const off = rows.filter((row) => row.flagged).length;
  const waiting = rows.filter((row) => row.waiting).length;
  const booked = total - off - waiting;
  const n = (count: number) => count.toLocaleString("en-US");
  const shifts = `${n(total)} ${total === 1 ? "shift" : "shifts"}`;
  const all = total === 1 ? "" : "all ";
  if (booked === total) return `${shifts}, ${all}booked in Spark`;
  if (waiting === total) return `${shifts}, ${all}waiting for check-in`;
  return [
    shifts,
    waiting > 0 && booked > 0 && `${n(booked)} booked in Spark`,
    waiting > 0 && `${n(waiting)} waiting for check-in`,
    off > 0 && `${n(off)} ${off === 1 ? "does" : "do"} not match Spark`,
  ]
    .filter(Boolean)
    .join(", ");
}
