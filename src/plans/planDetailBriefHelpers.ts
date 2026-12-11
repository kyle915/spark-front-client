/**
 * Pure formatters for Activation Plan brief sharing & Slate CSV export on
 * PlanDetail. Kept Relay-free for direct Vitest coverage.
 */

export interface PlanStopBriefRow {
  date: string;
  venue: string;
  market?: string | null;
  channel: string;
  baCount?: number | null;
  cases?: number | null;
  status: string;
  recaps?: number | null;
}

export interface PlanBriefInput {
  planName: string;
  windowLabel?: string | null;
  stageLabel?: string | null;
  rows: ReadonlyArray<PlanStopBriefRow>;
}

function escapeCsvCell(val: string | number | null | undefined): string {
  const s = val == null ? "" : String(val);
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/**
 * Formats a concise, Slack/email-ready Activation Plan summary brief.
 */
export function buildPlanBriefText(input: PlanBriefInput): string {
  const { planName, windowLabel, stageLabel, rows } = input;
  const totalStops = rows.length;
  const totalBas = rows.reduce((sum, r) => sum + Math.max(0, r.baCount ?? 0), 0);
  const totalCases = rows.reduce((sum, r) => sum + Math.max(0, r.cases ?? 0), 0);
  const totalRecaps = rows.reduce((sum, r) => sum + Math.max(0, r.recaps ?? 0), 0);

  const headerParts = [planName];
  if (windowLabel) headerParts.push(windowLabel);
  if (stageLabel) headerParts.push(stageLabel);

  const lines: string[] = [
    headerParts.join(" · "),
    `Stops: ${totalStops} | BAs: ${totalBas} | Cases: ${totalCases} | Recaps filed: ${totalRecaps}`,
  ];

  if (rows.length > 0) {
    lines.push("");
    for (const r of rows.slice(0, 15)) {
      const marketSuffix = r.market ? ` (${r.market})` : "";
      const casesSuffix = r.cases && r.cases > 0 ? ` · ${r.cases} cs` : "";
      lines.push(
        `- ${r.date} — ${r.venue}${marketSuffix} · ${r.channel} · ${r.status}${casesSuffix}`,
      );
    }
    if (rows.length > 15) {
      lines.push(`…and ${rows.length - 15} more stops`);
    }
  }

  return lines.join("\n");
}

/**
 * Serializes visible Activation Plan stops to RFC 4180 CSV with spreadsheet
 * formula-injection protection.
 */
export function buildPlanStopsCsv(rows: ReadonlyArray<PlanStopBriefRow>): string {
  const headers = [
    "Date",
    "Venue",
    "Market",
    "Channel",
    "BAs Requested",
    "Cases",
    "Status",
    "Recaps Filed",
  ];
  return [
    headers.map(escapeCsvCell).join(","),
    ...rows.map((r) =>
      [
        r.date,
        r.venue,
        r.market ?? "",
        r.channel,
        r.baCount ?? "",
        r.cases ?? 0,
        r.status,
        r.recaps ?? 0,
      ]
        .map(escapeCsvCell)
        .join(","),
    ),
  ].join("\n");
}
