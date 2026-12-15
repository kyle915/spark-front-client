import type { RecapActivationFilter } from "@/lib/activationBucket";
import { CLIENT_ORIGIN } from "@/utils/publicHosts";
import type { RecapListStatus } from "./recapListFilters";

export const CLIENT_PUBLIC_ORIGIN = CLIENT_ORIGIN;

export interface BuildRecapViewShareUrlOptions {
  isClient: boolean;
  origin: string;
  search: string;
  retailerFilter: string;
  stateFilter: string;
  baName: string;
  statusFilter: string;
  activationFilter: string;
  dateFrom: string;
  dateTo: string;
}

export interface ClientStarterRecapPreset {
  name: string;
  search: string;
  retailerFilter: string;
  stateFilter: string;
  baName: string;
  statusFilter: RecapListStatus;
  activationFilter: RecapActivationFilter;
  dateFrom: string;
  dateTo: string;
}

function formatLocalIsoDate(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/**
 * Mints a shareable deep-link to `/recaps/list` that restores the active
 * filter view. Brand client links always target the canonical client host and
 * omit staff-only parameters (`ba`) and default client statuses (`approved` / `all`).
 */
export function buildRecapViewShareUrl(
  opts: BuildRecapViewShareUrlOptions,
): string {
  const baseOrigin = opts.isClient
    ? CLIENT_PUBLIC_ORIGIN
    : (opts.origin || "").trim().replace(/\/+$/, "");

  const params = new URLSearchParams();

  const q = opts.search.trim();
  if (q) params.set("q", q);

  const retailer = opts.retailerFilter.trim();
  if (retailer && retailer !== "all") params.set("retailer", retailer);

  const state = opts.stateFilter.trim();
  if (state && state !== "all") params.set("state", state);

  const activation = opts.activationFilter.trim();
  if (activation && activation !== "all") params.set("activation", activation);

  const rawStatus = opts.statusFilter.trim();
  const normalizedStatus = rawStatus === "draft" ? "needs_review" : rawStatus;
  if (!opts.isClient && normalizedStatus) {
    params.set("status", normalizedStatus);
  }

  const from = opts.dateFrom.trim();
  if (from) params.set("from", from);

  const to = opts.dateTo.trim();
  if (to) params.set("to", to);

  if (!opts.isClient) {
    const ba = opts.baName.trim();
    if (ba) params.set("ba", ba);
  }

  const qs = params.toString();
  const basePath = `${baseOrigin}/recaps/list`;
  return qs ? `${basePath}?${qs}` : basePath;
}

/**
 * Starter pinned filter views shown to brand clients before they pin custom
 * presets. Uses the last 30 inclusive calendar days (local time).
 */
export function clientStarterRecapPresets(
  now: Date = new Date(),
): ClientStarterRecapPreset[] {
  const end = new Date(now.getTime());
  const start = new Date(end.getTime());
  start.setDate(start.getDate() - 29);
  const dateFrom = formatLocalIsoDate(start);
  const dateTo = formatLocalIsoDate(end);

  return [
    {
      name: "Retail · 30d",
      search: "",
      retailerFilter: "all",
      stateFilter: "all",
      baName: "",
      statusFilter: "approved",
      activationFilter: "retail",
      dateFrom,
      dateTo,
    },
    {
      name: "Events · 30d",
      search: "",
      retailerFilter: "all",
      stateFilter: "all",
      baName: "",
      statusFilter: "approved",
      activationFilter: "event",
      dateFrom,
      dateTo,
    },
  ];
}
