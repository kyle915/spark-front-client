import { escapeCsvCell } from "@/public/pitch/pitchCsvExport";
import {
  programMarketCounts,
  type ProgramSharePayload,
} from "@/public/program/programShare";
import type { CampaignReportData } from "./CampaignReportView";
import { campaignConversion } from "./campaignFunnel";

/**
 * Pure executive brief and activations CSV helpers shared by
 * `/program/:token` (`PublicProgram.tsx`), `/report/:token`
 * (`PublicCampaignReport.tsx`), and `/report-view/:requestId`
 * (`CampaignReportAdminView.tsx`).
 */

const nf = (n: number | null | undefined): string =>
  typeof n === "number" && Number.isFinite(n) ? n.toLocaleString("en-US") : "0";

const money = (n: number | null | undefined): string =>
  typeof n === "number" && Number.isFinite(n)
    ? `$${n.toLocaleString("en-US", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })}`
    : "$0.00";

export function formatProgramShareBrief(
  data: ProgramSharePayload & {
    periodStart?: string | null;
    periodEnd?: string | null;
  },
  opts?: { shareUrl?: string; stateFilter?: string },
): string {
  const period =
    data.periodStart && data.periodEnd
      ? `${data.periodStart} to ${data.periodEnd}`
      : "All approved events";
  const t = data.totals;
  const conversion = campaignConversion(t);
  const { unit, markets } = programMarketCounts(data);

  const lines: string[] = [
    `${data.brand} — Field Program Summary (${period})`,
  ];

  const kpiParts: string[] = [];
  if (t.events > 0) kpiParts.push(`${nf(t.events)} ${t.events === 1 ? "event" : "events"}`);
  if (t.consumersReached > 0) kpiParts.push(`${nf(t.consumersReached)} consumers reached`);
  if (t.samplesDistributed > 0) kpiParts.push(`${nf(t.samplesDistributed)} samples handed out`);
  if (t.productsSold > 0) kpiParts.push(`${nf(t.productsSold)} units sold`);
  if (conversion) kpiParts.push(`sold ${conversion.pct} of ${conversion.base}`);
  if (t.states > 0) kpiParts.push(`${nf(t.states)} ${t.states === 1 ? "state" : "states"}`);

  if (kpiParts.length > 0) {
    lines.push(kpiParts.join(" · "));
  }

  const focusState = (opts?.stateFilter ?? "").trim();
  const focusMarket = focusState
    ? markets.find(
        (m) => m.state.toLowerCase() === focusState.toLowerCase(),
      )
    : null;

  if (focusMarket) {
    lines.push(
      `Market focus: ${focusMarket.state} (${nf(focusMarket.count)} ${unit})`,
    );
  } else if (markets.length > 0) {
    const top = markets
      .slice(0, 5)
      .map((m) => `${m.state} (${nf(m.count)})`)
      .join(", ");
    lines.push(`Top markets by ${unit}: ${top}`);
  }

  if (opts?.shareUrl) {
    lines.push(`Live program page: ${opts.shareUrl}`);
  }

  return lines.join("\n").trim();
}

export function formatCampaignExecutiveBrief(
  report: CampaignReportData,
  opts?: { shareUrl?: string },
): string {
  const { kpis } = report;
  const conversion = campaignConversion(kpis);
  const windowLabel = report.dateRange ? ` (${report.dateRange})` : "";

  const lines: string[] = [
    `${report.brandName} — ${report.title}${windowLabel}`,
  ];

  const kpiParts = [
    `${nf(kpis.events)} events`,
    `${nf(kpis.recaps)} recaps`,
    `${nf(kpis.consumersReached)} consumers reached`,
    `${nf(kpis.samplesDistributed)} samples handed out`,
    `${nf(kpis.productsSold)} units sold`,
  ];
  if (conversion) kpiParts.push(`sold ${conversion.pct} of ${conversion.base}`);
  lines.push(kpiParts.join(" · "));

  if (report.rebates && report.rebates.submitted > 0) {
    const r = report.rebates;
    const rate =
      r.redemptionRatePct != null
        ? ` · ${r.redemptionRatePct.toFixed(1)}% redemption`
        : "";
    lines.push(
      `Verified rebates: ${nf(r.submitted)} submitted (${nf(r.validated)} validated, ${nf(r.paid)} paid) · ${money(r.rebatePaid)} paid · ${money(r.receiptPurchaseTotal)} receipt spend${rate}`,
    );
  }

  const quotes = report.highlights.filter((h) => h.text?.trim()).slice(0, 2);
  if (quotes.length > 0) {
    lines.push("", "Shopper highlights:");
    for (const q of quotes) {
      const src = q.source ? ` — ${q.source}` : "";
      lines.push(`• "${q.text.trim()}"${src}`);
    }
  }

  if (opts?.shareUrl) {
    lines.push("", `Full report: ${opts.shareUrl}`);
  }

  return lines.join("\n").trim();
}

export function buildCampaignActivationsCsv(report: CampaignReportData): string {
  const header = [
    "Campaign",
    "Brand",
    "Event",
    "Date",
    "Venue",
    "City",
    "State",
    "Filed Recaps",
  ];

  const rows = report.events.map((e) => [
    report.title,
    report.brandName,
    e.name ?? "",
    e.date ? e.date.slice(0, 10) : "",
    e.locationName ?? "",
    e.city ?? "",
    e.state ?? "",
    e.recapCount,
  ]);

  return [header, ...rows]
    .map((r) => r.map(escapeCsvCell).join(","))
    .join("\r\n");
}
