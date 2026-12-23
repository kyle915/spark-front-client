/**
 * Pure helpers for the store page, the links to it and the highlight of
 * the month. No Relay types here, so this is testable on its own.
 */

import { spellingKey } from "@/lib/placeNames";
import { countedForConversion } from "@/lib/resultLabels";

const STORE_KEY = /^[se]\d{1,18}$/;

/** True for a key the server will look up (request-backed `s<pk>` or recap-derived `e<pk>` store). */
export function isStoreKey(key: string | null | undefined): key is string {
  return STORE_KEY.test((key ?? "").trim());
}

/** The store page for a key, or null when the key is not a store's. */
export function storeHref(key: string | null | undefined): string | null {
  return isStoreKey(key) ? `/store/${key.trim()}` : null;
}

export function recapHref(kind: string | null | undefined, uuid: string): string {
  return kind === "legacy" ? `/recap/view/${uuid}` : `/recap/view-custom/${uuid}`;
}

const ISO_DAY = /^(\d{4})-(\d{2})-(\d{2})/;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2026-10-05" -> "Oct 5, 2026". Read as a calendar day, never shifted by zone. */
export function dayLabel(iso: string | null | undefined): string {
  const match = ISO_DAY.exec((iso ?? "").trim());
  if (!match) return "";
  const month = MONTHS[Number(match[2]) - 1];
  return month ? `${month} ${Number(match[3])}, ${match[1]}` : "";
}

const TYPE_LABELS: Record<string, string> = {
  retail: "Retail",
  onprem: "On-Premise",
  event: "Event",
  guerilla: "Guerilla",
  seeding: "Seeding",
};

export const activationLabel = (key: string): string => TYPE_LABELS[key] ?? "";

/**
 * What a visit's status reads as. A brand user never gets
 * `recap_in_review` from the server; if one ever arrived it reads the same
 * as "no approved recap".
 */
export function visitStatusLabel(status: string, isStaff: boolean): string {
  switch (status) {
    case "upcoming":
      return "Upcoming";
    case "recap_approved":
      return "Recap approved";
    case "recap_in_review":
      return isStaff ? "Recap in review" : "No approved recap";
    default:
      return "No approved recap";
  }
}

export const count = (n: number): string => n.toLocaleString("en-US");

/** "16.2%" or "—" when there is no conversion base. */
export const percent = (value: number | null | undefined): string =>
  value == null ? "—" : `${value}%`;

type VisitLike = { readonly date?: string | null; readonly consumers?: number | null };

/**
 * Consumers sampled per visit, oldest first, for the small chart. Empty
 * unless at least three visits have a figure: fewer is a sentence, not a
 * chart.
 */
export function visitSeries(visits: ReadonlyArray<VisitLike>): {
  labels: string[];
  values: number[];
} {
  const rows = visits
    .filter((v) => v.consumers != null && v.date)
    .map((v) => ({ date: v.date as string, value: v.consumers as number }))
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(-24);
  if (rows.length < 3) return { labels: [], values: [] };
  return {
    labels: rows.map((r) => dayLabel(r.date).replace(/, \d{4}$/, "")),
    values: rows.map((r) => r.value),
  };
}

/** Finished visits for the trend chart, oldest first. A visit with no rate keeps
 * a null, which the chart leaves as a gap. */
export function visitChartPoints(
  visits: ReadonlyArray<
    VisitLike & {
      readonly status: string;
      readonly unitsSold?: number | null;
      readonly conversion?: number | null;
    }
  >,
): Array<{ label: string; sampled: number; sold: number; conversion: number | null }> {
  return visits
    .filter((v) => v.status !== "upcoming" && (v.consumers != null || v.unitsSold != null))
    .reverse()
    .map((v) => ({
      label: dayLabel(v.date) || "Visit",
      sampled: v.consumers ?? 0,
      sold: v.unitsSold ?? 0,
      conversion: v.conversion ?? null,
    }));
}

type NamedLink = { readonly name: string; readonly storeKey: string };

/**
 * The chart rows that are one store each, with where they link. A row
 * whose name is a banner with several locations has no link.
 */
export function linksForLabels(
  labels: ReadonlyArray<string>,
  links: ReadonlyArray<NamedLink>,
): Array<{ name: string; href: string }> {
  // Two stores under one spelling are a banner, so neither is linked.
  const byName = new Map<string, string>();
  for (const l of links) {
    const key = spellingKey(l.name);
    const held = byName.get(key);
    byName.set(key, held === undefined || held === l.storeKey ? l.storeKey : "");
  }
  const out: Array<{ name: string; href: string }> = [];
  const seen = new Set<string>();
  for (const label of labels) {
    const key = spellingKey(label);
    const href = storeHref(byName.get(key));
    if (!href || seen.has(key)) continue;
    seen.add(key);
    out.push({ name: label.trim(), href });
  }
  return out;
}

/** "2026-11" for a Date, in the viewer's own calendar. */
export function monthKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

/** The month before "YYYY-MM"; "" when the input is not a month. */
export function previousMonth(month: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(month);
  if (!match) return "";
  const d = new Date(Number(match[1]), Number(match[2]) - 2, 1);
  return monthKey(d);
}

/** The month a "YYYY-MM-DD" date falls in; "" when it is not a date. */
export function monthOfDate(iso: string | null | undefined): string {
  const match = ISO_DAY.exec((iso ?? "").trim());
  return match ? `${match[1]}-${match[2]}` : "";
}

type BestVisitCandidate = {
  readonly date?: string | null;
  readonly status: string;
  readonly consumers?: number | null;
  readonly unitsSold?: number | null;
  readonly conversion?: number | null;
  readonly conversionBase?: number | null;
};

export interface BestStoreVisitSummary<T extends BestVisitCandidate = BestVisitCandidate> {
  visit: T;
  summary: string;
}

/**
 * Picks the strongest completed visit at a store (by units sold, then
 * conversion, then consumers sampled) and formats a concise repeat-booking note.
 */
export function findBestStoreVisit<T extends BestVisitCandidate>(
  visits: ReadonlyArray<T>,
): BestStoreVisitSummary<T> | null {
  const completed = visits.filter(
    (v) =>
      v.status !== "upcoming" &&
      ((v.unitsSold != null && v.unitsSold > 0) ||
        (v.consumers != null && v.consumers > 0)),
  );
  if (completed.length === 0) return null;

  const sorted = [...completed].sort(
    (a, b) =>
      (b.unitsSold ?? -1) - (a.unitsSold ?? -1) ||
      (b.conversion ?? -1) - (a.conversion ?? -1) ||
      (b.consumers ?? -1) - (a.consumers ?? -1) ||
      (b.date ?? "").localeCompare(a.date ?? ""),
  );
  const best = sorted[0];
  const metricParts = [
    best.unitsSold != null ? `${count(best.unitsSold)} sold` : "",
    best.consumers != null ? `${count(best.consumers)} sampled` : "",
    best.conversion != null
      ? [`${best.conversion}% conversion`, countedForConversion(best.conversionBase)]
          .filter(Boolean)
          .join(" ")
      : "",
  ].filter(Boolean);
  const datePart = dayLabel(best.date) || "Prior visit";
  const summary =
    metricParts.length > 0 ? `${datePart} (${metricParts.join(" · ")})` : datePart;
  return { visit: best, summary };
}

export function buildStoreScheduleHref(store: {
  name: string;
  address?: string | null;
  city?: string | null;
  state?: string | null;
  topSkus?: ReadonlyArray<string | null | undefined> | null;
  bestVisitSummary?: string | null;
  logisticsNotes?: string | null;
}): string {
  const market = [store.city, store.state].filter(Boolean).join(", ");
  const params = new URLSearchParams({
    venue: store.name || "Store",
  });
  const addr = (store.address || market || "").trim();
  if (addr) params.set("address", addr);
  if (store.state) params.set("state", store.state);

  const cleanSkus = Array.from(
    new Set(
      (store.topSkus ?? [])
        .map((s) => (s ?? "").trim())
        .filter(Boolean),
    ),
  ).slice(0, 5);
  if (cleanSkus.length > 0) {
    params.set("skus", cleanSkus.join(","));
  }

  const noteLines = [
    store.bestVisitSummary?.trim()
      ? `Repeat best visit — ${store.bestVisitSummary.trim()}`
      : "",
    cleanSkus.length > 0 ? `Proven top SKUs: ${cleanSkus.join(", ")}` : "",
    store.logisticsNotes?.trim()
      ? `Door logistics: ${store.logisticsNotes.trim().slice(0, 320)}`
      : "",
  ].filter(Boolean);
  if (noteLines.length > 0) {
    params.set("notes", noteLines.join("\n").slice(0, 900));
  }

  return `/requests/create?${params.toString()}`;
}

export interface DistributorRestockBriefInput {
  storeName?: string | null;
  address?: string | null;
  distributorName?: string | null;
  managerContact?: string | null;
  managerNote?: string | null;
  signalLabel: string;
  signalDetail: string;
  signalDate?: string | null;
  latestShelfPhotoUrl?: string | null;
}

/**
 * Formats a clipboard-ready distributor restock brief from a store's field
 * signal (stockout or reorder request), manager contact, and latest shelf photo.
 */
export function formatDistributorRestockBrief(
  input: DistributorRestockBriefInput,
): string {
  const storeLabel = (input.storeName || "Store").trim();
  const lines: string[] = [`Distributor Restock Brief — ${storeLabel}`];
  if (input.address?.trim()) {
    lines.push(`Address: ${input.address.trim()}`);
  }
  if (input.distributorName?.trim()) {
    lines.push(`Distributor: ${input.distributorName.trim()}`);
  }
  const contactParts = [
    input.managerContact?.trim(),
    input.managerNote?.trim() &&
    input.managerNote.trim() !== input.managerContact?.trim()
      ? input.managerNote.trim()
      : "",
  ].filter(Boolean);
  if (contactParts.length > 0) {
    lines.push(`Store contact: ${contactParts.join(" — ")}`);
  }
  const dateSuffix = input.signalDate?.trim() ? ` (${input.signalDate.trim()})` : "";
  lines.push(`${input.signalLabel}${dateSuffix}: ${input.signalDetail.trim()}`);
  if (input.latestShelfPhotoUrl?.trim()) {
    lines.push(`Latest shelf photo: ${input.latestShelfPhotoUrl.trim()}`);
  }
  return lines.join("\n");
}
