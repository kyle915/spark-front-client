import {
  booksWithIgnite,
  hasLogged,
  isBooked,
  rowStatus,
  showsDays,
} from "./fieldMarketingRules";
import type { FmEvent, Kpi } from "./fieldMarketingTypes";

/**
 * Pure filtering, status classification, and weekly RMM brief helpers
 * for `/field-marketing` (`FieldMarketing.tsx`).
 */

export type FieldPlanQuickFilter =
  | "all"
  | "draft"
  | "booked"
  | "needs_results"
  | "missing_address";

export interface FieldPlanFilterCounts {
  all: number;
  draft: number;
  booked: number;
  needs_results: number;
  missing_address: number;
}

export function isFieldPlanDraft(row: FmEvent): boolean {
  return row.status !== "submitted";
}

export function isFieldPlanBookedActive(row: FmEvent): boolean {
  return isBooked(row) && !row.requestCancelled;
}

export function isFieldPlanNeedsResults(row: FmEvent): boolean {
  return !row.setupDay && !hasLogged(row) && row.resultsCounted === 0;
}

export function isFieldPlanMissingAddress(row: FmEvent): boolean {
  return booksWithIgnite(row) && !row.address?.trim();
}

export function getFieldPlanBookingGaps(
  row: Pick<
    FmEvent,
    | "status"
    | "activity"
    | "address"
    | "startsOn"
    | "needsFieldSupport"
    | "supportTimes"
    | "startTime"
  >,
): string[] {
  if (row.status === "submitted" || !booksWithIgnite(row)) {
    return [];
  }
  const gaps: string[] = [];
  if (!row.address?.trim()) {
    gaps.push("Missing address");
  }
  if (!row.startsOn?.trim()) {
    gaps.push("Missing date");
  }
  if (
    row.needsFieldSupport &&
    !row.supportTimes?.trim() &&
    !row.startTime?.trim()
  ) {
    gaps.push("Missing shift time");
  }
  return gaps;
}

export function classifyFieldPlanRows(
  rows: readonly FmEvent[],
): FieldPlanFilterCounts {
  let draft = 0;
  let booked = 0;
  let needs_results = 0;
  let missing_address = 0;

  for (const row of rows) {
    if (isFieldPlanDraft(row)) draft += 1;
    if (isFieldPlanBookedActive(row)) booked += 1;
    if (isFieldPlanNeedsResults(row)) needs_results += 1;
    if (isFieldPlanMissingAddress(row)) missing_address += 1;
  }

  return {
    all: rows.length,
    draft,
    booked,
    needs_results,
    missing_address,
  };
}

export function filterFieldPlanRows(
  rows: readonly FmEvent[],
  opts: {
    query: string;
    statusFilter: FieldPlanQuickFilter;
  },
): FmEvent[] {
  const q = opts.query.trim().toLowerCase();
  return rows.filter((row) => {
    switch (opts.statusFilter) {
      case "draft":
        if (!isFieldPlanDraft(row)) return false;
        break;
      case "booked":
        if (!isFieldPlanBookedActive(row)) return false;
        break;
      case "needs_results":
        if (!isFieldPlanNeedsResults(row)) return false;
        break;
      case "missing_address":
        if (!isFieldPlanMissingAddress(row)) return false;
        break;
      case "all":
      default:
        break;
    }

    if (!q) return true;
    const hay = [
      row.name,
      row.marketLabel,
      row.managerName,
      row.activityLabel,
      row.address,
      row.requestCode ?? "",
      (row.skuNames ?? []).join(" "),
      row.notes,
    ]
      .join(" ")
      .toLowerCase();
    return hay.includes(q);
  });
}

function fmtBriefNumber(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return "—";
  return Math.round(value).toLocaleString("en-US");
}

function fmtShortIsoDay(iso: string): string {
  const parts = iso.slice(0, 10).split("-").map(Number);
  if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) return iso;
  return new Date(parts[0], parts[1] - 1, parts[2]).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
}

export function formatRmmFieldPlanBrief(opts: {
  scopeLabel: string;
  marketLabel?: string | null;
  managerName?: string | null;
  kpis: readonly Kpi[];
  rows: readonly FmEvent[];
}): string {
  const counts = classifyFieldPlanRows(opts.rows);
  const marketSuffix = opts.marketLabel
    ? ` (${opts.marketLabel}${opts.managerName ? ` · ${opts.managerName}` : ""})`
    : "";

  const lines: string[] = [
    `Field Marketing Plan Brief — ${opts.scopeLabel}${marketSuffix}`,
  ];

  const statusParts = [
    `${counts.all} activation${counts.all === 1 ? "" : "s"}`,
    `${counts.booked} booked with Ignite`,
    `${counts.draft} draft`,
    `${counts.needs_results} awaiting results`,
  ];
  if (counts.missing_address > 0) {
    statusParts.push(`${counts.missing_address} missing address`);
  }
  lines.push(statusParts.join(" · "));

  if (opts.kpis.length > 0) {
    lines.push("", "Scorecard:");
    for (const kpi of opts.kpis) {
      const actualText =
        kpi.logged != null ? fmtBriefNumber(kpi.logged) : "0";
      const plannedText =
        kpi.planned != null ? fmtBriefNumber(kpi.planned) : "—";
      const targetText =
        kpi.target > 0 ? ` (target ${fmtBriefNumber(kpi.target)})` : "";
      lines.push(
        `• ${kpi.label}: ${actualText} actual / ${plannedText} planned${targetText}`,
      );
    }
  }

  const priorityRows: Array<{ tag: string; row: FmEvent }> = [];
  const seen = new Set<string>();
  const pushPriority = (tag: string, list: FmEvent[]) => {
    for (const row of list) {
      if (priorityRows.length >= 6) break;
      if (seen.has(row.id)) continue;
      seen.add(row.id);
      priorityRows.push({ tag, row });
    }
  };

  pushPriority(
    "Needs address",
    opts.rows.filter(isFieldPlanMissingAddress),
  );
  pushPriority(
    "Unbooked draft",
    opts.rows.filter(isFieldPlanDraft),
  );
  pushPriority(
    "Needs results",
    opts.rows.filter(isFieldPlanNeedsResults),
  );

  if (priorityRows.length > 0) {
    lines.push("", "Priority follow-ups:");
    for (const { tag, row } of priorityRows) {
      const day = row.startsOn ? fmtShortIsoDay(row.startsOn) : "TBD";
      const req = row.requestCode ? ` · ${row.requestCode}` : "";
      lines.push(
        `• [${tag}] ${day} · ${row.marketLabel || row.market} — ${row.name}${req}`,
      );
    }
  }

  return lines.join("\n").trim();
}

export type FieldPlanSortKey =
  | "date"
  | "market"
  | "rmm"
  | "activity"
  | "name"
  | "days"
  | "cans"
  | "pours"
  | "cases"
  | "emails"
  | "status";

export type FieldPlanSortDir = "asc" | "desc";

export interface FieldPlanRowMetrics {
  days: number | null;
  cans: number | null;
  pours: number | null;
  cases: number | null;
  emails: number | null;
}

export function effectiveFieldPlanMetrics(row: FmEvent): FieldPlanRowMetrics {
  return {
    days: !showsDays(row.activity) || row.setupDay ? null : row.days,
    cans: row.loggedFullCans ?? (row.plannedFullCans || null),
    pours: row.loggedPourSamples ?? (row.plannedPourSamples || null),
    cases: row.loggedCases,
    emails: row.loggedEmails ?? (row.plannedEmails || null),
  };
}

function compareNullableNum(
  a: number | null,
  b: number | null,
  dir: FieldPlanSortDir,
): number {
  if (a == null && b == null) return 0;
  if (a == null) return 1;
  if (b == null) return -1;
  return dir === "asc" ? a - b : b - a;
}

function compareText(a: string, b: string, dir: FieldPlanSortDir): number {
  const cmp = a.localeCompare(b, undefined, { sensitivity: "base" });
  return dir === "asc" ? cmp : -cmp;
}

export function sortFieldPlanRows(
  rows: readonly FmEvent[],
  sortKey: FieldPlanSortKey,
  sortDir: FieldPlanSortDir,
): FmEvent[] {
  const copy = [...rows];
  copy.sort((a, b) => {
    const ma = effectiveFieldPlanMetrics(a);
    const mb = effectiveFieldPlanMetrics(b);
    let cmp = 0;
    switch (sortKey) {
      case "date":
        cmp = compareText(a.startsOn || "", b.startsOn || "", sortDir);
        break;
      case "market":
        cmp = compareText(a.marketLabel || a.market || "", b.marketLabel || b.market || "", sortDir);
        break;
      case "rmm":
        cmp = compareText(a.managerName || "", b.managerName || "", sortDir);
        break;
      case "activity":
        cmp = compareText(a.activityLabel || a.activity || "", b.activityLabel || b.activity || "", sortDir);
        break;
      case "name":
        cmp = compareText(a.name || "", b.name || "", sortDir);
        break;
      case "days":
        cmp = compareNullableNum(ma.days, mb.days, sortDir);
        break;
      case "cans":
        cmp = compareNullableNum(ma.cans, mb.cans, sortDir);
        break;
      case "pours":
        cmp = compareNullableNum(ma.pours, mb.pours, sortDir);
        break;
      case "cases":
        cmp = compareNullableNum(ma.cases, mb.cases, sortDir);
        break;
      case "emails":
        cmp = compareNullableNum(ma.emails, mb.emails, sortDir);
        break;
      case "status":
        cmp = compareText(rowStatus(a), rowStatus(b), sortDir);
        break;
    }
    if (cmp !== 0) return cmp;
    const dateTie = (b.startsOn || "").localeCompare(a.startsOn || "");
    if (dateTie !== 0) return dateTie;
    return (a.name || "").localeCompare(b.name || "");
  });
  return copy;
}

export interface FieldPlanSliceTotals {
  rowCount: number;
  bookedCount: number;
  draftCount: number;
  setupCount: number;
  eventDays: number;
  cans: number;
  pours: number;
  cases: number;
  emails: number;
  resultsCounted: number;
}

export function summarizeFieldPlanTotals(
  rows: readonly FmEvent[],
): FieldPlanSliceTotals {
  let bookedCount = 0;
  let draftCount = 0;
  let setupCount = 0;
  let eventDays = 0;
  let cans = 0;
  let pours = 0;
  let cases = 0;
  let emails = 0;
  let resultsCounted = 0;

  for (const row of rows) {
    if (isFieldPlanBookedActive(row)) bookedCount += 1;
    if (isFieldPlanDraft(row)) draftCount += 1;
    if (row.setupDay) setupCount += 1;
    const m = effectiveFieldPlanMetrics(row);
    if (m.days != null) eventDays += m.days;
    if (m.cans != null) cans += m.cans;
    if (m.pours != null) pours += m.pours;
    if (m.cases != null) cases += m.cases;
    if (m.emails != null) emails += m.emails;
    resultsCounted += row.resultsCounted || 0;
  }

  return {
    rowCount: rows.length,
    bookedCount,
    draftCount,
    setupCount,
    eventDays,
    cans,
    pours,
    cases,
    emails,
    resultsCounted,
  };
}
