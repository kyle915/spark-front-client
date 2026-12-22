export type ReportRangeKey = "30" | "90" | "180" | "ytd" | "custom";
export type ReportLens = "overview" | "stores" | "shelf" | "photos";
export type ReportPhotosMode = "best" | "all";

export const REPORT_LENSES: ReadonlyArray<{ value: ReportLens; label: string }> = [
  { value: "overview", label: "Overview" },
  { value: "stores", label: "Stores & Velocity" },
  { value: "shelf", label: "Shopper & Shelf" },
  { value: "photos", label: "Photos & Proof" },
];

export interface ReportsUrlPatch {
  range?: ReportRangeKey;
  from?: string;
  to?: string;
  comparePrior?: boolean;
  photos?: ReportPhotosMode;
  lens?: ReportLens;
  chain?: string;
  state?: string;
  exportCsv?: boolean;
}

const VALID_RANGES = new Set<string>(["30", "90", "180", "ytd", "custom"]);
const VALID_LENSES = new Set<string>(["overview", "stores", "shelf", "photos"]);
const YMD_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Unknown lenses are dropped; links saved with the retired "all" open Overview. */
export function normalizeReportLens(raw: string | null | undefined): ReportLens | null {
  const value = (raw || "").trim().toLowerCase();
  if (value === "all") return "overview";
  return VALID_LENSES.has(value) ? (value as ReportLens) : null;
}

export function parseReportsUrlParams(search: string): ReportsUrlPatch {
  const params = new URLSearchParams(search);
  const out: ReportsUrlPatch = {};

  const rawRange = (params.get("range") || "").trim().toLowerCase().replace(/d$/, "");
  if (VALID_RANGES.has(rawRange)) {
    out.range = rawRange as ReportRangeKey;
  }

  const rawFrom = (params.get("from") || "").trim();
  if (YMD_RE.test(rawFrom)) out.from = rawFrom;

  const rawTo = (params.get("to") || "").trim();
  if (YMD_RE.test(rawTo)) out.to = rawTo;

  const rawCompare = (params.get("compare") || "").trim().toLowerCase();
  if (rawCompare === "1" || rawCompare === "true") out.comparePrior = true;
  else if (rawCompare === "0" || rawCompare === "false") out.comparePrior = false;

  const rawPhotos = (params.get("photos") || "").trim().toLowerCase();
  if (rawPhotos === "best" || rawPhotos === "all") out.photos = rawPhotos;

  const lens = normalizeReportLens(params.get("lens"));
  if (lens) out.lens = lens;

  const rawChain = (params.get("chain") || "").trim();
  if (rawChain) out.chain = rawChain.slice(0, 80);

  const rawState = (params.get("state") || "").trim().toUpperCase();
  if (/^[A-Z]{2}$/.test(rawState)) out.state = rawState;

  if ((params.get("export") || "").trim().toLowerCase() === "csv") {
    out.exportCsv = true;
  }

  return out;
}

export function buildReportsUrlParams(state: {
  range: ReportRangeKey;
  from: string;
  to: string;
  comparePrior: boolean;
  photos: ReportPhotosMode;
  lens: ReportLens;
  chain: string;
  stateCode: string;
}): URLSearchParams {
  const params = new URLSearchParams();
  if (state.range !== "90") params.set("range", state.range);
  if (state.range === "custom" && YMD_RE.test(state.from)) {
    params.set("from", state.from);
  }
  if (state.range === "custom" && YMD_RE.test(state.to)) {
    params.set("to", state.to);
  }
  if (state.comparePrior) params.set("compare", "1");
  if (state.photos !== "best") params.set("photos", state.photos);
  if (state.lens !== "overview") params.set("lens", state.lens);
  if (state.chain.trim()) params.set("chain", state.chain.trim());
  if (state.stateCode.trim()) params.set("state", state.stateCode.trim().toUpperCase());
  return params;
}

export type ReportSectionBand = "overview" | "stores" | "shelf" | "photos";

export function isBandVisibleInLens(
  band: ReportSectionBand,
  lens: ReportLens,
): boolean {
  return band === lens;
}
