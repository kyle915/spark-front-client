import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import CampaignPhotoHighlights from "./CampaignPhotoHighlights";
import { getGoogleMapsApiKey } from "@/shared/map/mapsApiKey";
import { RecapKpiStrip, type RecapKpiItem } from "@/recap/RecapDetailShell";
import {
  buildCampaignFunnel,
  campaignConversion,
  type CampaignFunnelInput,
} from "./campaignFunnel";
import {
  extractCampaignReportStates,
  filterCampaignReportEvents,
  filterCampaignReportHighlights,
  filterCampaignReportPhotos,
} from "./campaignReportFilter";

const LazyCampaignActivationMap = lazy(() => import("./CampaignActivationMap"));

export type CampaignReportKpis = CampaignFunnelInput;

export type CampaignReportEventRow = {
  id: string;
  name?: string | null;
  date?: string | null;
  locationName?: string | null;
  city?: string | null;
  state?: string | null;
  coordinates?: string | null;
  recapCount: number;
};

export type CampaignReportPhoto = { url: string; caption?: string | null };
export type CampaignReportBa = {
  name: string;
  isExternal: boolean;
  eventCount: number;
};
export type CampaignReportQuote = { text: string; source?: string | null };

export type CampaignReportRebates = {
  submitted: number;
  validated: number;
  paid: number;
  rebatePaid: number;
  rebateCommitted: number;
  receiptPurchaseTotal: number;
  redemptionRatePct?: number | null;
};

export type CampaignReportData = {
  requestId: string;
  brandName: string;
  title: string;
  dateRange?: string | null;
  generatedAt: string;
  kpis: CampaignReportKpis;
  events: ReadonlyArray<CampaignReportEventRow>;
  photos: ReadonlyArray<CampaignReportPhoto>;
  ambassadors: ReadonlyArray<CampaignReportBa>;
  highlights: ReadonlyArray<CampaignReportQuote>;
  rebates?: CampaignReportRebates | null;
};

const C = {
  surface: "var(--recap-surface, #ffffff)",
  border: "var(--recap-border, #e2e4d8)",
  text: "var(--recap-text, #14160f)",
  accent: "var(--recap-heading, #3f5c12)",
  muted: "var(--recap-muted, #5c6154)",
  faint: "var(--recap-faint, #7a7f70)",
} as const;

const cardStyle: React.CSSProperties = {
  background: C.surface,
  border: `1px solid ${C.border}`,
  borderRadius: 12,
};

const nf = (n: number | null | undefined): string =>
  typeof n === "number" && Number.isFinite(n) ? n.toLocaleString("en-US") : "0";

const formatGeneratedAt = (raw: string | null | undefined): string => {
  if (!raw) return "";
  try {
    return new Date(raw).toLocaleString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
  } catch {
    return raw;
  }
};

const formatEventDate = (raw: string | null | undefined): string => {
  if (!raw) return "—";
  try {
    return new Date(raw).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  } catch {
    return raw;
  }
};

const parseCoords = (
  raw: string | null | undefined,
): { lat: number; lng: number } | null => {
  if (!raw) return null;
  const parts = String(raw)
    .split(/[,;\s]+/)
    .map((p) => Number.parseFloat(p))
    .filter((n) => Number.isFinite(n));
  if (parts.length < 2) return null;
  const [lat, lng] = parts;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
  return { lat, lng };
};

const locationLabel = (e: CampaignReportEventRow): string => {
  const place = [e.city, e.state].filter(Boolean).join(", ");
  return [e.locationName, place].filter(Boolean).join(" · ") || "—";
};

const SortIcon: React.FC<{ active: boolean; dir: "asc" | "desc" }> = ({
  active,
  dir,
}) => {
  if (!active) {
    return (
      <ArrowUpDown
        size={12}
        strokeWidth={1.75}
        className="opacity-45 shrink-0"
        aria-hidden="true"
      />
    );
  }
  return dir === "asc" ? (
    <ArrowUp size={12} strokeWidth={1.75} className="shrink-0" aria-hidden="true" />
  ) : (
    <ArrowDown size={12} strokeWidth={1.75} className="shrink-0" aria-hidden="true" />
  );
};

const SectionHeading: React.FC<{
  title: string;
  subtitle?: string;
}> = ({ title, subtitle }) => (
  <div className="mb-3">
    <h2
      className="display font-semibold text-base"
      style={{ letterSpacing: "-0.02em", color: C.text, margin: 0 }}
    >
      {title}
    </h2>
    {subtitle ? (
      <p className="text-xs mt-0.5 m-0" style={{ color: C.muted }}>
        {subtitle}
      </p>
    ) : null}
  </div>
);

const ActivationMap: React.FC<{
  events: ReadonlyArray<CampaignReportEventRow>;
  apiKey?: string;
}> = ({ events, apiKey }) => {
  const resolvedApiKey = apiKey ?? getGoogleMapsApiKey();
  const hasGeocodedPoints = useMemo(
    () => events.some((e) => parseCoords(e.coordinates) !== null),
    [events],
  );

  if (!hasGeocodedPoints || !resolvedApiKey) {
    return (
      <div style={{ ...cardStyle, padding: 0, overflow: "hidden" }}>
        <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
          {events.length === 0 ? (
            <li style={{ padding: "1.25rem", color: C.muted, fontSize: 14 }}>
              No activation locations yet.
            </li>
          ) : (
            events.map((e, i) => (
              <li
                key={e.id}
                style={{
                  padding: "0.85rem 1.1rem",
                  borderTop: i === 0 ? "none" : `1px solid ${C.border}`,
                  display: "flex",
                  alignItems: "baseline",
                  justifyContent: "space-between",
                  gap: 12,
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <p
                    style={{
                      margin: 0,
                      fontWeight: 600,
                      color: C.text,
                      fontSize: 14,
                    }}
                  >
                    {e.name || e.locationName || "Activation"}
                  </p>
                  <p
                    style={{
                      margin: "2px 0 0",
                      fontSize: 12,
                      color: C.muted,
                    }}
                  >
                    {locationLabel(e)}
                  </p>
                </div>
                <span
                  className="tab-num"
                  style={{ fontSize: 12, color: C.muted, whiteSpace: "nowrap" }}
                >
                  {formatEventDate(e.date)}
                </span>
              </li>
            ))
          )}
        </ul>
      </div>
    );
  }

  return (
    <Suspense
      fallback={
        <div
          style={{ ...cardStyle, height: 340 }}
          className="skeleton-block"
          aria-busy="true"
          aria-label="Loading activation map"
        />
      }
    >
      <LazyCampaignActivationMap events={events} apiKey={resolvedApiKey} />
    </Suspense>
  );
};

const CampaignReportView: React.FC<{
  report: CampaignReportData;
  mapApiKey?: string;
}> = ({ report, mapApiKey }) => {
  const { kpis } = report;
  const conversion = useMemo(() => campaignConversion(kpis), [kpis]);
  const funnel = useMemo(() => buildCampaignFunnel(kpis), [kpis]);

  const kpiItems = useMemo<RecapKpiItem[]>(() => {
    const out: RecapKpiItem[] = [
      { label: "Events run", value: nf(kpis.events) },
      { label: "Consumers reached", value: nf(kpis.consumersReached), glow: true },
      { label: "Samples handed out", value: nf(kpis.samplesDistributed) },
      { label: "Units sold", value: nf(kpis.productsSold) },
    ];
    if (conversion) {
      out.push({ label: `Sold, of ${conversion.base}`, value: conversion.pct });
    } else if (kpis.totalEngagements > 0) {
      out.push({ label: "Engagements", value: nf(kpis.totalEngagements) });
    }
    return out;
  }, [kpis, conversion]);

  const packSplit = [
    kpis.cansSold > 0 ? `${nf(kpis.cansSold)} cans sold` : null,
    kpis.packsSold > 0 ? `${nf(kpis.packsSold)} packs sold` : null,
    kpis.brandAwareConsumers > 0
      ? `${nf(kpis.brandAwareConsumers)} already brand-aware`
      : null,
  ].filter(Boolean);

  const [selectedState, setSelectedState] = useState("");
  const [venueQuery, setVenueQuery] = useState("");
  const [eventSort, setEventSort] = useState<{
    key: "name" | "date" | "location" | "recapCount";
    dir: "asc" | "desc";
  }>({ key: "date", dir: "desc" });
  const venueSearchRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (
        t &&
        (t.tagName === "INPUT" ||
          t.tagName === "TEXTAREA" ||
          t.tagName === "SELECT" ||
          t.isContentEditable)
      ) {
        return;
      }
      if (venueSearchRef.current) {
        e.preventDefault();
        venueSearchRef.current.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const reportStates = useMemo(
    () => extractCampaignReportStates(report.events),
    [report.events],
  );
  const isFiltering = Boolean(selectedState || venueQuery.trim());
  const visibleEvents = useMemo(() => {
    const filtered = filterCampaignReportEvents(report.events, {
      state: selectedState,
      query: venueQuery,
    });
    const dir = eventSort.dir === "asc" ? 1 : -1;
    return [...filtered].sort((a, b) => {
      if (eventSort.key === "name") {
        return dir * (a.name ?? "").localeCompare(b.name ?? "");
      }
      if (eventSort.key === "date") {
        return dir * (a.date ?? "").localeCompare(b.date ?? "");
      }
      if (eventSort.key === "location") {
        return dir * locationLabel(a).localeCompare(locationLabel(b));
      }
      return dir * (a.recapCount - b.recapCount);
    });
  }, [report.events, selectedState, venueQuery, eventSort]);

  const toggleEventSort = (key: "name" | "date" | "location" | "recapCount") => {
    setEventSort((prev) =>
      prev.key === key
        ? { key, dir: prev.dir === "asc" ? "desc" : "asc" }
        : { key, dir: key === "name" || key === "location" ? "asc" : "desc" },
    );
  };
  const visiblePhotos = useMemo(() => {
    if (!isFiltering) return report.photos;
    return filterCampaignReportPhotos(report.photos, visibleEvents, {
      state: selectedState,
      query: venueQuery,
    });
  }, [isFiltering, report.photos, visibleEvents, selectedState, venueQuery]);
  const visibleHighlights = useMemo(() => {
    if (!isFiltering) return report.highlights;
    return filterCampaignReportHighlights(
      report.highlights,
      visibleEvents,
      { state: selectedState, query: venueQuery },
    );
  }, [isFiltering, report.highlights, visibleEvents, selectedState, venueQuery]);
  const activeFilterLabel =
    [selectedState || null, venueQuery.trim() ? `“${venueQuery.trim()}”` : null]
      .filter(Boolean)
      .join(" · ") || "this market";
  const photosEmptyForFilter =
    isFiltering && report.photos.length > 0 && visiblePhotos.length === 0;
  const highlightsEmptyForFilter =
    isFiltering && report.highlights.length > 0 && visibleHighlights.length === 0;
  const clearMarketFilter = () => {
    setSelectedState("");
    setVenueQuery("");
  };

  return (
    <div className="space-y-6" style={{ color: C.text }}>
      {/* Editorial masthead (RecapDocument above already carries Brand × Spark mark) */}
      <header id="campaign-report-overview" className="px-1 pt-1">
        <p className="text-xs font-medium m-0" style={{ color: C.muted }}>
          Campaign report
          {report.brandName ? ` · ${report.brandName}` : ""}
          {` · ${nf(kpis.recaps)} filed ${kpis.recaps === 1 ? "recap" : "recaps"}`}
        </p>
        <h1
          className="editorial-serif font-medium mt-1"
          style={{
            fontSize: "clamp(1.7rem, 3.6vw, 2.35rem)",
            margin: 0,
            letterSpacing: "-0.02em",
            lineHeight: 1.12,
          }}
        >
          {report.title}
        </h1>
        <p className="text-xs mt-1.5 m-0 tab-num" style={{ color: C.muted }}>
          {report.dateRange ? `${report.dateRange} · ` : ""}
          Generated {formatGeneratedAt(report.generatedAt)}
        </p>
      </header>

      {/* Connected KPI strip */}
      <div>
        <RecapKpiStrip items={kpiItems} />
        {packSplit.length > 0 ? (
          <p className="text-xs mt-2 px-1 tab-num" style={{ color: C.muted }}>
            {packSplit.join(" · ")}
          </p>
        ) : null}
      </div>

      {/* Visual Trial & Conversion Funnel */}
      {funnel.length > 1 ? (
        <section
          id="campaign-report-funnel"
          aria-label="Trial and conversion funnel"
          style={{ ...cardStyle, padding: "1.25rem 1.35rem" }}
          className="spark-print-keep"
        >
          <SectionHeading
            title="Shopper trial & conversion funnel"
            subtitle="Progression from activation reach through sampling, purchase intent, and units sold."
          />
          <div className="space-y-3 mt-3">
            {funnel.map((stage) => (
              <div key={stage.key} className="space-y-1">
                <div className="flex items-baseline justify-between gap-3 text-sm">
                  <span className="font-medium" style={{ color: C.text }}>
                    {stage.label}
                  </span>
                  <span className="tab-num flex items-baseline gap-2">
                    {stage.rateNote ? (
                      <span className="text-xs" style={{ color: C.muted }}>
                        {stage.rateNote}
                      </span>
                    ) : null}
                    <strong className="font-semibold" style={{ color: C.text }}>
                      {nf(stage.value)}
                    </strong>
                  </span>
                </div>
                <div
                  className="h-2 rounded-sm overflow-hidden"
                  style={{ background: "rgba(20, 22, 15, 0.06)" }}
                  aria-hidden
                >
                  <div
                    className="h-full rounded-sm"
                    style={{
                      width: `${stage.barPct}%`,
                      background:
                        stage.key === "sold" ? C.accent : "rgba(20, 22, 15, 0.78)",
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {/* Consumer Rebate Redemption & Trial Attribution */}
      {report.rebates && report.rebates.submitted > 0 ? (
        <section
          id="campaign-report-rebates"
          aria-label="Consumer rebate redemptions"
          style={{ ...cardStyle, padding: "1.25rem 1.35rem" }}
          className="spark-print-keep"
        >
          <SectionHeading
            title="Consumer rebate redemptions"
            subtitle="Verified shopper rebate submissions attributed to activations in this campaign."
          />
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-3">
            <div>
              <p className="text-xs m-0" style={{ color: C.muted }}>
                Submissions
              </p>
              <p className="display text-2xl font-semibold tab-num m-0 mt-0.5" style={{ color: C.text }}>
                {nf(report.rebates.submitted)}
              </p>
              <p className="text-xs m-0 mt-0.5 tab-num" style={{ color: C.muted }}>
                {nf(report.rebates.validated)} validated · {nf(report.rebates.paid)} paid
              </p>
            </div>
            <div>
              <p className="text-xs m-0" style={{ color: C.muted }}>
                Rebates paid
              </p>
              <p className="display text-2xl font-semibold tab-num m-0 mt-0.5" style={{ color: C.accent }}>
                ${report.rebates.rebatePaid.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </p>
              {report.rebates.rebateCommitted > 0 ? (
                <p className="text-xs m-0 mt-0.5 tab-num" style={{ color: C.muted }}>
                  ${report.rebates.rebateCommitted.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} awaiting payout
                </p>
              ) : null}
            </div>
            <div>
              <p className="text-xs m-0" style={{ color: C.muted }}>
                Receipt purchase volume
              </p>
              <p className="display text-2xl font-semibold tab-num m-0 mt-0.5" style={{ color: C.text }}>
                ${report.rebates.receiptPurchaseTotal.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </p>
            </div>
            <div>
              <p className="text-xs m-0" style={{ color: C.muted }}>
                Redemption rate
              </p>
              <p className="display text-2xl font-semibold tab-num m-0 mt-0.5" style={{ color: C.text }}>
                {report.rebates.redemptionRatePct != null
                  ? `${report.rebates.redemptionRatePct.toFixed(1)}%`
                  : "—"}
              </p>
              <p className="text-xs m-0 mt-0.5" style={{ color: C.muted }}>
                Validated vs. consumers reached
              </p>
            </div>
          </div>
        </section>
      ) : null}

      {/* Event table */}
      <section id="campaign-report-activations" className="spark-print-keep">
        <div className="flex items-end justify-between gap-3 flex-wrap mb-3">
          <SectionHeading
            title="Activations in this report"
            subtitle={
              isFiltering
                ? `Showing ${nf(visibleEvents.length)} of ${nf(report.events.length)} activations`
                : undefined
            }
          />
          {report.events.length > 1 ? (
            <div className="print:hidden flex items-center gap-2 flex-wrap">
              {reportStates.length > 1 ? (
                <div
                  className="flex items-center gap-1 flex-wrap"
                  role="group"
                  aria-label="Filter report by state"
                >
                  {["", ...reportStates].map((st) => {
                    const active = selectedState === st;
                    return (
                      <button
                        key={st || "all"}
                        type="button"
                        onClick={() => setSelectedState(st)}
                        aria-pressed={active}
                        className="px-2.5 py-1 rounded-full text-xs font-semibold cursor-pointer transition"
                        style={{
                          background: active ? "#14160f" : C.surface,
                          color: active ? "#f6f6f2" : C.text,
                          border: `1px solid ${active ? "#14160f" : C.border}`,
                        }}
                      >
                        {st || "All markets"}
                      </button>
                    );
                  })}
                </div>
              ) : null}
              <input
                ref={venueSearchRef}
                type="search"
                value={venueQuery}
                onChange={(e) => setVenueQuery(e.target.value)}
                placeholder="Filter venue or city… (/)"
                aria-label="Filter activations by venue or city"
                className="px-3 py-1.5 rounded-lg text-xs"
                style={{
                  background: C.surface,
                  border: `1px solid ${C.border}`,
                  color: C.text,
                  minWidth: 185,
                }}
              />
              {isFiltering ? (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedState("");
                    setVenueQuery("");
                  }}
                  className="text-xs underline cursor-pointer"
                  style={{ color: C.muted }}
                >
                  Reset
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
        <div style={{ ...cardStyle, overflow: "hidden" }}>
          <div style={{ overflowX: "auto" }}>
            <table
              style={{
                width: "100%",
                borderCollapse: "collapse",
                fontSize: 14,
                minWidth: 560,
              }}
            >
              <thead>
                <tr
                  style={{
                    textAlign: "left",
                    fontSize: 12,
                    color: C.muted,
                    borderBottom: `1px solid ${C.border}`,
                  }}
                >
                  <th
                    style={{ padding: "0.7rem 1rem", fontWeight: 500 }}
                    aria-sort={
                      eventSort.key === "name"
                        ? eventSort.dir === "asc"
                          ? "ascending"
                          : "descending"
                        : "none"
                    }
                  >
                    <button
                      type="button"
                      onClick={() => toggleEventSort("name")}
                      className="inline-flex items-center gap-1 cursor-pointer bg-transparent border-0 p-0"
                      style={{ color: "inherit", fontWeight: 500 }}
                    >
                      <span>Event</span>
                      <SortIcon active={eventSort.key === "name"} dir={eventSort.dir} />
                    </button>
                  </th>
                  <th
                    style={{ padding: "0.7rem 1rem", fontWeight: 500 }}
                    aria-sort={
                      eventSort.key === "date"
                        ? eventSort.dir === "asc"
                          ? "ascending"
                          : "descending"
                        : "none"
                    }
                  >
                    <button
                      type="button"
                      onClick={() => toggleEventSort("date")}
                      className="inline-flex items-center gap-1 cursor-pointer bg-transparent border-0 p-0"
                      style={{ color: "inherit", fontWeight: 500 }}
                    >
                      <span>Date</span>
                      <SortIcon active={eventSort.key === "date"} dir={eventSort.dir} />
                    </button>
                  </th>
                  <th
                    style={{ padding: "0.7rem 1rem", fontWeight: 500 }}
                    aria-sort={
                      eventSort.key === "location"
                        ? eventSort.dir === "asc"
                          ? "ascending"
                          : "descending"
                        : "none"
                    }
                  >
                    <button
                      type="button"
                      onClick={() => toggleEventSort("location")}
                      className="inline-flex items-center gap-1 cursor-pointer bg-transparent border-0 p-0"
                      style={{ color: "inherit", fontWeight: 500 }}
                    >
                      <span>Location</span>
                      <SortIcon active={eventSort.key === "location"} dir={eventSort.dir} />
                    </button>
                  </th>
                  <th
                    style={{ padding: "0.7rem 1rem", textAlign: "right", fontWeight: 500 }}
                    aria-sort={
                      eventSort.key === "recapCount"
                        ? eventSort.dir === "asc"
                          ? "ascending"
                          : "descending"
                        : "none"
                    }
                  >
                    <button
                      type="button"
                      onClick={() => toggleEventSort("recapCount")}
                      className="inline-flex items-center gap-1 cursor-pointer bg-transparent border-0 p-0"
                      style={{ color: "inherit", fontWeight: 500 }}
                    >
                      <span>Recaps</span>
                      <SortIcon active={eventSort.key === "recapCount"} dir={eventSort.dir} />
                    </button>
                  </th>
                </tr>
              </thead>
              <tbody>
                {visibleEvents.length === 0 ? (
                  <tr>
                    <td
                      colSpan={4}
                      style={{
                        padding: "2rem 1rem",
                        textAlign: "center",
                        color: C.muted,
                      }}
                    >
                      {report.events.length === 0
                        ? "No events yet."
                        : "No activations match that market or venue filter."}
                    </td>
                  </tr>
                ) : (
                  visibleEvents.map((e, idx) => (
                    <tr
                      key={e.id}
                      style={idx > 0 ? { borderTop: `1px solid ${C.border}` } : undefined}
                    >
                      <td
                        style={{
                          padding: "0.7rem 1rem",
                          fontWeight: 500,
                          color: C.text,
                        }}
                      >
                        {e.name || "—"}
                      </td>
                      <td
                        className="tab-num whitespace-nowrap"
                        style={{ padding: "0.7rem 1rem", color: C.muted }}
                      >
                        {formatEventDate(e.date)}
                      </td>
                      <td style={{ padding: "0.7rem 1rem", color: C.muted }}>
                        {locationLabel(e)}
                      </td>
                      <td
                        className="tab-num font-semibold"
                        style={{
                          padding: "0.7rem 1rem",
                          textAlign: "right",
                          color: e.recapCount > 0 ? C.accent : C.faint,
                        }}
                      >
                        {nf(e.recapCount)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
              {visibleEvents.length > 0 ? (
                <tfoot>
                  <tr
                    style={{
                      borderTop: `1.5px solid ${C.border}`,
                      fontWeight: 600,
                      fontSize: 13,
                      color: C.text,
                    }}
                  >
                    <td colSpan={3} style={{ padding: "0.7rem 1rem" }}>
                      Total · {nf(visibleEvents.length)}{" "}
                      {visibleEvents.length === 1 ? "activation" : "activations"}
                    </td>
                    <td
                      className="tab-num"
                      style={{
                        padding: "0.7rem 1rem",
                        textAlign: "right",
                        color: C.accent,
                      }}
                    >
                      {nf(visibleEvents.reduce((s, e) => s + e.recapCount, 0))}
                    </td>
                  </tr>
                </tfoot>
              ) : null}
            </table>
          </div>
        </div>
      </section>

      {/* Photo highlights gallery */}
      {photosEmptyForFilter ? (
        <section
          id="campaign-report-photos"
          data-testid="campaign-report-empty-market-filter"
          data-empty-market-filter="true"
          className="spark-print-keep"
          style={{ ...cardStyle, padding: "1.15rem 1.25rem" }}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-0.5">
              <p className="text-sm font-semibold m-0" style={{ color: C.text }}>
                No photos tagged to {activeFilterLabel} in this window
              </p>
              <p className="text-xs m-0" style={{ color: C.muted }}>
                Photos from other markets are hidden to keep attribution accurate.
              </p>
            </div>
            <button
              type="button"
              onClick={clearMarketFilter}
              className="px-3 py-1.5 rounded-full text-xs font-semibold cursor-pointer transition hover:opacity-85"
              style={{
                background: "#14160f",
                color: "#f6f6f2",
                border: "1px solid #14160f",
              }}
            >
              Show all markets
            </button>
          </div>
        </section>
      ) : (
        <CampaignPhotoHighlights photos={visiblePhotos} />
      )}

      {/* Activation map */}
      <section id="campaign-report-map" className="spark-print-keep">
        <SectionHeading title="Activation map" />
        <ActivationMap events={visibleEvents} apiKey={mapApiKey} />
      </section>

      {/* BA roster */}
      {report.ambassadors.length > 0 && (
        <section id="campaign-report-ambassadors" className="spark-print-keep">
          <SectionHeading title="Brand ambassadors" />
          <div
            style={{
              display: "grid",
              gap: 12,
              gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))",
            }}
          >
            {report.ambassadors.map((ba, i) => (
              <div
                key={`${ba.name}-${i}`}
                style={{
                  ...cardStyle,
                  padding: "0.85rem 1rem",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 12,
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <p
                    style={{
                      margin: 0,
                      fontWeight: 600,
                      color: C.text,
                      fontSize: 14,
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {ba.name}
                  </p>
                  <span
                    className={`chip mt-1.5 ${ba.isExternal ? "chip-muted" : "chip-lime"}`}
                  >
                    {ba.isExternal ? "External" : "Roster"}
                  </span>
                </div>
                <div style={{ textAlign: "right" }}>
                  <p
                    className="display tab-num"
                    style={{
                      margin: 0,
                      fontSize: "1.35rem",
                      fontWeight: 600,
                      letterSpacing: "-0.03em",
                      color: C.text,
                      lineHeight: 1,
                    }}
                  >
                    {nf(ba.eventCount)}
                  </p>
                  <p className="text-xs m-0 mt-0.5" style={{ color: C.muted }}>
                    {ba.eventCount === 1 ? "event" : "events"}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Consumer-quote highlights */}
      {visibleHighlights.length > 0 ? (
        <section id="campaign-report-highlights" className="spark-print-keep">
          <SectionHeading title="Shopper & field highlights" />
          <div
            style={{
              display: "grid",
              gap: 12,
              gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
            }}
          >
            {visibleHighlights.map((q, i) => (
              <blockquote
                key={i}
                style={{
                  ...cardStyle,
                  margin: 0,
                  padding: "1rem 1.15rem",
                }}
              >
                <p
                  className="editorial-serif italic"
                  style={{
                    margin: 0,
                    fontSize: 15,
                    lineHeight: 1.55,
                    color: C.text,
                  }}
                >
                  &ldquo;{q.text}&rdquo;
                </p>
                {q.source && (
                  <footer
                    style={{
                      marginTop: 6,
                      fontSize: 12,
                      color: C.muted,
                    }}
                  >
                    — {q.source}
                  </footer>
                )}
              </blockquote>
            ))}
          </div>
        </section>
      ) : highlightsEmptyForFilter ? (
        <section
          id="campaign-report-highlights"
          data-testid={
            photosEmptyForFilter
              ? "campaign-report-empty-market-filter-quotes"
              : "campaign-report-empty-market-filter"
          }
          data-empty-market-filter="true"
          className="spark-print-keep"
          style={{ ...cardStyle, padding: "1.15rem 1.25rem" }}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-0.5">
              <p className="text-sm font-semibold m-0" style={{ color: C.text }}>
                No shopper quotes tagged to {activeFilterLabel} in this window
              </p>
              <p className="text-xs m-0" style={{ color: C.muted }}>
                Quotes from other markets are hidden to keep attribution accurate.
              </p>
            </div>
            <button
              type="button"
              onClick={clearMarketFilter}
              className="px-3 py-1.5 rounded-full text-xs font-semibold cursor-pointer transition hover:opacity-85"
              style={{
                background: "#14160f",
                color: "#f6f6f2",
                border: "1px solid #14160f",
              }}
            >
              Show all markets
            </button>
          </div>
        </section>
      ) : null}
    </div>
  );
};

export default CampaignReportView;
