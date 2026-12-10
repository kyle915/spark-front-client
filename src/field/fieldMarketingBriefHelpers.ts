import {
  booksWithIgnite,
  hasLogged,
  isBooked,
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
