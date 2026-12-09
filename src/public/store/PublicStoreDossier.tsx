import React, { useEffect, useState } from "react";
import { useParams } from "react-router";
import { Check, Copy, Download, Mail, Printer } from "lucide-react";
import PublicDeadLink from "@/public/PublicDeadLink";
import {
  downloadCsvFile,
  escapeCsvCell,
  sanitizeCsvFilename,
} from "@/public/pitch/pitchCsvExport";
import { RecapDocument } from "@/recap/RecapDocument";
import { RecapKpiStrip } from "@/recap/RecapDetailShell";
import { PhotoLightbox, type PhotoLightboxItem } from "@/shared/PhotoLightbox";
import { directThumbUrl, handleThumbError } from "@/utils/thumb";
import { BeforeAfterPhotoSlider } from "@/components/reports/BeforeAfterPhotoSlider";
import {
  StoreFieldSignalsStrip,
  type StoreFieldSignalsData,
} from "@/components/reports/StoreFieldSignalsStrip";

interface StoreDossierStoreData {
  storeKey: string;
  name: string;
  address: string;
  city: string;
  state: string;
  summary?: string | null;
  visitTotal?: number;
  totals: {
    visits: number;
    upcoming: number;
    approvedRecaps: number;
    consumers: number;
    unitsSold: number;
    conversion?: number | null;
    averageConsumers?: number | null;
    averageUnitsSold?: number | null;
    firstVisit?: string | null;
    lastVisit?: string | null;
  };
  benchmark?: {
    brandAvgConversion?: number | null;
    chainName?: string | null;
    chainAvgConversion?: number | null;
    conversionVsBrandPp?: number | null;
    conversionVsChainPp?: number | null;
  } | null;
  shelfAudit?: {
    auditedVisits: number;
    osaRatePct?: number | null;
    priceTagRatePct?: number | null;
    oosGapVisits: number;
    avgFacings?: number | null;
    latestPrice?: string | null;
    targetMsrp?: string | null;
    priceDriftPct?: number | null;
  } | null;
  shelfBeforeAfter?: {
    beforePhotoUrl: string;
    afterPhotoUrl: string;
    beforeDate: string;
    afterDate: string;
    firstFacings?: number | null;
    latestFacings?: number | null;
    facingsDelta?: number | null;
    visitCount?: number;
  } | null;
  fieldSignals?: StoreFieldSignalsData | null;
  posHalo?: {
    available: boolean;
    note?: string;
    baselineAvgUnits?: number | null;
    demoWeekLiftPct?: number | null;
    postDemoHaloPct?: number | null;
    weeks?: Array<{ label: string; avgUnits: number; liftPct?: number | null }>;
  } | null;
  visits: Array<{
    date?: string | null;
    activationType?: string;
    status: string;
    consumers?: number | null;
    unitsSold?: number | null;
    conversion?: number | null;
  }>;
  products: Array<{ label: string; samples: number; sold?: number | null }>;
  comments: Array<{ text: string; kind?: string }>;
  photos: Array<{ url: string; category?: string; eventDate?: string | null }>;
}

interface StoreDossierPayload {
  ok?: boolean;
  brand?: {
    name?: string;
    logoUrl?: string | null;
    primary?: string | null;
  };
  brandName?: string;
  brandLogoUrl?: string | null;
  profile?: StoreDossierStoreData;
  store?: StoreDossierStoreData;
}

const ink = "var(--recap-text, #14160f)";
const muted = "var(--recap-muted, #5c6154)";
const border = "var(--recap-border, #e2e4d8)";
const okInk = "#2b4c08";
const okBg = "#ebf3e1";
const okBorder = "rgba(43, 76, 8, 0.24)";
const warnInk = "#9f1239";
const warnBg = "#fff1f2";
const warnBorder = "rgba(159, 18, 57, 0.24)";

const GALLERY_PREVIEW_CAP = 8;
const IGNITE_INQUIRY_EMAIL = "staffing@igniteproductions.co";

function apiOrigin(): string {
  const graphql = import.meta.env.VITE_GRAPHQL_ENDPOINT as string | undefined;
  if (!graphql) return "";
  try {
    return new URL(graphql).origin;
  } catch {
    return "";
  }
}

function deltaBadgeStyle(deltaPp: number | null | undefined): React.CSSProperties {
  if (deltaPp == null) {
    return {
      background: "#f4f5ef",
      color: muted,
      border: `1px solid ${border}`,
    };
  }
  if (deltaPp < 0) {
    return {
      background: warnBg,
      color: warnInk,
      border: `1px solid ${warnBorder}`,
    };
  }
  return {
    background: okBg,
    color: okInk,
    border: `1px solid ${okBorder}`,
  };
}

function buildStoreDossierCsv(
  brandName: string,
  store: StoreDossierStoreData,
  location: string,
): string {
  const rows: unknown[][] = [
    ["Store Dossier Export", store.name],
    ["Brand", brandName],
    ...(location ? [["Location", location]] : []),
    [],
    ["Store Totals"],
    ["Metric", "Value"],
    ["Approved Visits", store.totals.visits],
    ["Consumers Sampled", store.totals.consumers],
    ["Units Sold", store.totals.unitsSold],
    [
      "Conversion %",
      store.totals.conversion != null ? `${store.totals.conversion}%` : "",
    ],
  ];

  if (store.products && store.products.length > 0) {
    rows.push([]);
    rows.push(["Product Breakdown"]);
    rows.push(["SKU", "Samples", "Units Sold", "Conversion %"]);
    for (const p of store.products) {
      const conv =
        p.sold != null && p.samples > 0
          ? `${((p.sold / p.samples) * 100).toFixed(1)}%`
          : "";
      rows.push([p.label, p.samples, p.sold ?? "", conv]);
    }
  }

  if (store.visits && store.visits.length > 0) {
    rows.push([]);
    rows.push(["Visit History"]);
    rows.push(["Date", "Status", "Consumers Sampled", "Units Sold", "Conversion %"]);
    for (const v of store.visits) {
      rows.push([
        v.date ?? "",
        v.status,
        v.consumers ?? "",
        v.unitsSold ?? "",
        v.conversion != null ? `${v.conversion}%` : "",
      ]);
    }
  }

  return rows
    .map((r) => r.map(escapeCsvCell).join(","))
    .join("\r\n");
}

type StoreBuyerIntent = "rebook_store" | "sample_cases" | "expand_chain";

const STORE_INTENT_OPTIONS: ReadonlyArray<{
  value: StoreBuyerIntent;
  label: string;
  subjectPrefix: string;
  bodyHint: string;
}> = [
  {
    value: "rebook_store",
    label: "Schedule next demo at this door",
    subjectPrefix: "Schedule follow-up demo",
    bodyHint: "We'd like to schedule an upcoming in-store demo at this location.",
  },
  {
    value: "sample_cases",
    label: "Request buyer sample cases",
    subjectPrefix: "Buyer sample case request",
    bodyHint: "Please send buyer review sample cases for this account.",
  },
  {
    value: "expand_chain",
    label: "Expand to additional doors",
    subjectPrefix: "Chain expansion inquiry",
    bodyHint: "We'd like to discuss expanding demos across additional doors in this banner.",
  },
];

function StoreBuyerNextStepCard({
  brandName,
  store,
  location,
}: {
  brandName: string;
  store: StoreDossierStoreData;
  location: string;
}) {
  const [intent, setIntent] = useState<StoreBuyerIntent>("rebook_store");
  const [note, setNote] = useState("");
  const [copiedSummary, setCopiedSummary] = useState(false);

  const activeIntent =
    STORE_INTENT_OPTIONS.find((opt) => opt.value === intent) ??
    STORE_INTENT_OPTIONS[0];

  const shareUrl =
    typeof window !== "undefined" ? window.location.href : "";
  const summaryLines = [
    `${activeIntent.subjectPrefix}: ${brandName} @ ${store.name}`,
    location ? `Location: ${location}` : null,
    `Store performance: ${store.totals.visits.toLocaleString("en-US")} visits · ${store.totals.consumers.toLocaleString("en-US")} sampled · ${store.totals.unitsSold.toLocaleString("en-US")} units sold${store.totals.conversion != null ? ` (${store.totals.conversion}% conversion)` : ""}`,
    note.trim() ? `Notes: ${note.trim()}` : activeIntent.bodyHint,
    shareUrl ? `Store dossier: ${shareUrl}` : null,
  ].filter(Boolean);
  const fullBody = summaryLines.join("\n");
  const mailtoHref = `mailto:${IGNITE_INQUIRY_EMAIL}?subject=${encodeURIComponent(
    `${activeIntent.subjectPrefix} — ${brandName} (${store.name})`,
  )}&body=${encodeURIComponent(fullBody)}`;

  const handleCopySummary = async () => {
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard) {
        await navigator.clipboard.writeText(fullBody);
        setCopiedSummary(true);
        window.setTimeout(() => setCopiedSummary(false), 2200);
      }
    } catch {
      /* clipboard blocked */
    }
  };

  return (
    <section
      aria-label="Buyer next steps"
      className="no-print print:hidden rounded-[1.5rem] p-1.5"
      style={{
        background: "rgba(20, 22, 15, 0.035)",
        border: "1px solid rgba(20, 22, 15, 0.07)",
      }}
    >
      <div
        className="rounded-[1.125rem] p-5 sm:p-6 space-y-4"
        style={{
          background: "#ffffff",
          border: `1px solid ${border}`,
          boxShadow:
            "inset 0 1px 0 rgba(255,255,255,0.85), 0 8px 24px -18px rgba(20,22,15,0.12)",
        }}
      >
        <div className="space-y-1">
          <p
            className="text-[11px] font-semibold uppercase tracking-[0.08em] m-0"
            style={{ color: muted }}
          >
            Next step for retail buyers
          </p>
          <h2
            className="display text-lg sm:text-xl font-semibold m-0"
            style={{ letterSpacing: "-0.02em", color: ink }}
          >
            Follow up on {brandName} at {store.name}
          </h2>
          <p className="text-xs sm:text-sm m-0" style={{ color: muted }}>
            Choose a next step to email the {brandName} &amp; Ignite field team with this store&apos;s verified performance attached.
          </p>
        </div>

        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Store inquiry topic">
          {STORE_INTENT_OPTIONS.map((opt) => {
            const selected = intent === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                role="radio"
                aria-checked={selected}
                onClick={() => setIntent(opt.value)}
                className="px-3 py-1.5 rounded-full text-xs font-semibold transition cursor-pointer"
                style={{
                  background: selected ? "#14160f" : "#f6f6f2",
                  color: selected ? "#ffffff" : ink,
                  border: `1px solid ${selected ? "#14160f" : border}`,
                }}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        <label className="block space-y-1">
          <span className="text-xs font-medium" style={{ color: ink }}>
            Note for the brand team{" "}
            <span className="font-normal" style={{ color: muted }}>
              (optional)
            </span>
          </span>
          <textarea
            rows={2}
            maxLength={600}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={activeIntent.bodyHint}
            className="w-full rounded-lg px-3 py-2 text-sm outline-none resize-y"
            style={{
              background: "#fafaf7",
              border: `1px solid ${border}`,
              color: ink,
            }}
          />
        </label>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <button
            type="button"
            onClick={() => void handleCopySummary()}
            className="inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold transition hover:opacity-85 cursor-pointer"
            style={{
              background: "#ffffff",
              color: ink,
              border: `1px solid ${border}`,
            }}
          >
            {copiedSummary ? (
              <Check size={13} strokeWidth={2.2} style={{ color: okInk }} aria-hidden="true" />
            ) : (
              <Copy size={13} strokeWidth={1.85} aria-hidden="true" />
            )}
            <span>{copiedSummary ? "Summary copied ✓" : "Copy inquiry summary"}</span>
          </button>

          <a
            href={mailtoHref}
            className="inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-semibold no-underline transition hover:opacity-90 active:scale-[0.98]"
            style={{
              background: "#14160f",
              color: "#ffffff",
              border: "1px solid #14160f",
            }}
          >
            <Mail size={13} strokeWidth={2} aria-hidden="true" />
            <span>Email brand team</span>
          </a>
        </div>
      </div>
    </section>
  );
}

export const PublicStoreDossier: React.FC = () => {
  const { token } = useParams<{ token: string }>();
  const [data, setData] = useState<StoreDossierPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    const prev = root.getAttribute("data-theme");
    root.setAttribute("data-theme", "spark-v2");
    return () => {
      if (prev) root.setAttribute("data-theme", prev);
      else root.removeAttribute("data-theme");
    };
  }, []);

  useEffect(() => {
    let active = true;
    if (!token) {
      setError("This store dossier link isn't valid. Double-check it or ask for a new one.");
      setLoading(false);
      return;
    }
    const base = apiOrigin();
    fetch(`${base}/api/public/store-dossier/${encodeURIComponent(token)}`, {
      credentials: "omit",
    })
      .then(async (res) => {
        if (!res.ok) {
          throw new Error(
            res.status === 410
              ? "This store dossier link has expired. Ask your Ignite contact for a fresh one."
              : "This store dossier link has expired or is invalid.",
          );
        }
        return (await res.json()) as StoreDossierPayload;
      })
      .then((json) => {
        if (active) {
          setData(json);
          setError(null);
        }
      })
      .catch((e: Error) => {
        if (active) setError(e.message || "Could not load store dossier.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token]);

  if (loading) {
    return (
      <RecapDocument page>
        <main
          className="recap-doc-body space-y-6"
          aria-busy="true"
          aria-label="Loading store dossier"
        >
          <header className="px-1 pt-1 space-y-2.5">
            <div className="skeleton-block rounded" style={{ height: 12, width: 150 }} />
            <div className="skeleton-block rounded-lg" style={{ height: 34, width: "min(60%, 360px)" }} />
            <div className="skeleton-block rounded" style={{ height: 14, width: "min(44%, 260px)" }} />
          </header>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[0, 1, 2, 3].map((i) => (
              <div
                key={i}
                className="rounded-2xl p-4 space-y-2"
                style={{ background: "#ffffff", border: `1px solid ${border}` }}
              >
                <div className="skeleton-block rounded" style={{ height: 11, width: 78 }} />
                <div className="skeleton-block rounded" style={{ height: 26, width: 64 }} />
              </div>
            ))}
          </div>
          <div
            className="rounded-2xl p-5 space-y-3"
            style={{ background: "#ffffff", border: `1px solid ${border}` }}
          >
            <div className="skeleton-block rounded" style={{ height: 16, width: 160 }} />
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {[0, 1, 2, 3].map((i) => (
                <div
                  key={i}
                  className="skeleton-block rounded-xl"
                  style={{ aspectRatio: "4 / 3" }}
                />
              ))}
            </div>
          </div>
        </main>
      </RecapDocument>
    );
  }

  const store = data?.profile ?? data?.store;
  if (error || !data || !store) {
    return (
      <PublicDeadLink
        eyebrow="Store Dossier"
        title="Store dossier unavailable."
        message={error || "This store dossier link has expired or is no longer available."}
      />
    );
  }

  const brandName = data.brand?.name || data.brandName || "Brand";
  const brandLogoUrl = data.brand?.logoUrl ?? data.brandLogoUrl ?? null;
  const location = store.address || [store.city, store.state].filter(Boolean).join(", ");
  const allPhotos = store.photos ?? [];
  const previewPhotos = allPhotos.slice(0, GALLERY_PREVIEW_CAP);
  const overflowPhotoCount = Math.max(0, allPhotos.length - GALLERY_PREVIEW_CAP);
  const lightboxPhotos: PhotoLightboxItem[] = allPhotos.map((p) => ({
    url: p.url,
    thumb: directThumbUrl(p.url, 400) || p.url,
    caption: [p.category, p.eventDate].filter(Boolean).join(" · ") || undefined,
    name: store.name,
  }));

  const dateWindow =
    store.totals.firstVisit && store.totals.lastVisit
      ? store.totals.firstVisit === store.totals.lastVisit
        ? store.totals.lastVisit
        : `${store.totals.firstVisit} → ${store.totals.lastVisit}`
      : store.totals.lastVisit || "";

  const paperCardStyle: React.CSSProperties = {
    background: "#ffffff",
    border: `1px solid ${border}`,
    boxShadow: "0 1px 3px rgba(20, 22, 15, 0.04)",
  };

  return (
    <>
      <RecapDocument
        page
        brandName={brandName}
        brandLogoUrl={brandLogoUrl}
        status="Store dossier"
        actions={
          <div className="no-print print:hidden flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                const csv = buildStoreDossierCsv(brandName, store, location);
                downloadCsvFile(
                  sanitizeCsvFilename(`${brandName}-${store.name}`, "store-dossier"),
                  csv,
                );
              }}
              className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition hover:opacity-90 active:scale-[0.98] cursor-pointer whitespace-nowrap"
              style={{
                background: "#ffffff",
                color: ink,
                border: `1px solid ${border}`,
              }}
            >
              <Download size={13} strokeWidth={1.9} aria-hidden="true" />
              <span>Export CSV</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition hover:opacity-90 active:scale-[0.98] cursor-pointer whitespace-nowrap"
              style={{
                background: "#14160f",
                color: "#ffffff",
                border: "1px solid #14160f",
              }}
            >
              <Printer size={13} strokeWidth={1.9} aria-hidden="true" />
              <span>Print / Save PDF</span>
            </button>
          </div>
        }
      >
        <main className="recap-doc-body space-y-6">
          <header className="px-1 pt-1 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-medium m-0" style={{ color: muted }}>
                {brandName} · Verified Store Dossier
              </p>
              {dateWindow ? (
                <span
                  className="text-xs font-medium px-2.5 py-0.5 rounded-md tab-num"
                  style={{
                    background: "#ffffff",
                    color: muted,
                    border: `1px solid ${border}`,
                  }}
                >
                  {dateWindow}
                </span>
              ) : null}
            </div>
            <h1
              className="display font-semibold m-0"
              style={{
                fontSize: "clamp(1.65rem, 4vw, 2.4rem)",
                letterSpacing: "-0.03em",
                lineHeight: 1.08,
                color: ink,
              }}
            >
              {store.name}
            </h1>
            {location ? (
              <p className="text-sm m-0" style={{ color: muted }}>
                {location}
              </p>
            ) : null}
            {store.summary ? (
              <p
                className="text-sm pt-1 max-w-3xl leading-relaxed m-0"
                style={{ color: ink }}
              >
                {store.summary}
              </p>
            ) : null}
          </header>

          <section aria-label="Store totals">
            <RecapKpiStrip
              items={[
                {
                  label: "Approved visits",
                  value: store.totals.visits.toLocaleString("en-US"),
                },
                {
                  label: "Consumers sampled",
                  value: store.totals.consumers.toLocaleString("en-US"),
                },
                {
                  label: "Units sold",
                  value: store.totals.unitsSold.toLocaleString("en-US"),
                  glow: true,
                },
                {
                  label: "Conversion",
                  value:
                    store.totals.conversion != null
                      ? `${store.totals.conversion}%`
                      : "—",
                },
              ]}
            />
          </section>

          {store.benchmark &&
          (store.benchmark.brandAvgConversion != null ||
            store.benchmark.chainAvgConversion != null) ? (
            <section
              aria-label="Store conversion benchmarks"
              className="rounded-2xl p-4 flex flex-wrap items-center gap-2 text-xs tab-num"
              style={paperCardStyle}
            >
              {store.benchmark.chainName &&
              store.benchmark.chainAvgConversion != null ? (
                <span
                  className="px-2.5 py-1 rounded-lg font-semibold"
                  style={deltaBadgeStyle(store.benchmark.conversionVsChainPp)}
                >
                  vs {store.benchmark.chainName} avg ({store.benchmark.chainAvgConversion}%):{" "}
                  {store.benchmark.conversionVsChainPp != null
                    ? `${store.benchmark.conversionVsChainPp > 0 ? "+" : ""}${store.benchmark.conversionVsChainPp}pp`
                    : "—"}
                </span>
              ) : null}
              {store.benchmark.brandAvgConversion != null ? (
                <span
                  className="px-2.5 py-1 rounded-lg font-semibold"
                  style={deltaBadgeStyle(store.benchmark.conversionVsBrandPp)}
                >
                  vs Brand avg ({store.benchmark.brandAvgConversion}%):{" "}
                  {store.benchmark.conversionVsBrandPp != null
                    ? `${store.benchmark.conversionVsBrandPp > 0 ? "+" : ""}${store.benchmark.conversionVsBrandPp}pp`
                    : "—"}
                </span>
              ) : null}
            </section>
          ) : null}

          {store.fieldSignals?.hasSignals ? (
            <section className="rounded-2xl p-5" style={paperCardStyle}>
              <StoreFieldSignalsStrip signals={store.fieldSignals} />
            </section>
          ) : null}

          {store.shelfBeforeAfter?.beforePhotoUrl &&
          store.shelfBeforeAfter?.afterPhotoUrl ? (
            <section className="rounded-2xl p-5 space-y-3" style={paperCardStyle}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="display text-base font-bold m-0" style={{ color: ink }}>
                  Before / After Shelf Progression
                </h2>
                <span className="text-xs tab-num" style={{ color: muted }}>
                  {store.shelfBeforeAfter.beforeDate} →{" "}
                  {store.shelfBeforeAfter.afterDate}
                </span>
              </div>
              <BeforeAfterPhotoSlider
                beforeUrl={store.shelfBeforeAfter.beforePhotoUrl}
                afterUrl={store.shelfBeforeAfter.afterPhotoUrl}
                beforeDate={store.shelfBeforeAfter.beforeDate}
                afterDate={store.shelfBeforeAfter.afterDate}
                storeName={store.name}
                firstFacings={store.shelfBeforeAfter.firstFacings}
                latestFacings={store.shelfBeforeAfter.latestFacings}
                facingsDelta={store.shelfBeforeAfter.facingsDelta}
                visitCount={store.shelfBeforeAfter.visitCount}
                lightTheme
              />
            </section>
          ) : null}

          {store.shelfAudit && store.shelfAudit.auditedVisits > 0 ? (
            <section className="rounded-2xl p-5 space-y-3" style={paperCardStyle}>
              <h2 className="display text-base font-bold m-0" style={{ color: ink }}>
                Shelf Audit &amp; Pricing
              </h2>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm tab-num">
                <div>
                  <p className="text-xs m-0" style={{ color: muted }}>OSA %</p>
                  <p className="font-bold m-0 mt-0.5" style={{ color: ink }}>
                    {store.shelfAudit.osaRatePct != null ? `${store.shelfAudit.osaRatePct}%` : "—"}
                  </p>
                </div>
                <div>
                  <p className="text-xs m-0" style={{ color: muted }}>Price tag %</p>
                  <p className="font-bold m-0 mt-0.5" style={{ color: ink }}>
                    {store.shelfAudit.priceTagRatePct != null
                      ? `${store.shelfAudit.priceTagRatePct}%`
                      : "—"}
                  </p>
                </div>
                <div>
                  <p className="text-xs m-0" style={{ color: muted }}>Avg facings</p>
                  <p className="font-bold m-0 mt-0.5" style={{ color: ink }}>
                    {store.shelfAudit.avgFacings ?? "—"}
                  </p>
                </div>
                <div>
                  <p className="text-xs m-0" style={{ color: muted }}>Latest price</p>
                  <p className="font-bold m-0 mt-0.5" style={{ color: ink }}>
                    {store.shelfAudit.latestPrice ? `$${store.shelfAudit.latestPrice}` : "—"}
                  </p>
                </div>
              </div>
            </section>
          ) : null}

          {store.posHalo?.available && (store.posHalo.weeks?.length ?? 0) > 0 ? (
            <section className="rounded-2xl p-5 space-y-3" style={paperCardStyle}>
              <h2 className="display text-base font-bold m-0" style={{ color: ink }}>
                2–4 Week POS Halo
              </h2>
              <p className="text-xs m-0 tab-num" style={{ color: muted }}>
                Baseline: {store.posHalo.baselineAvgUnits ?? "—"} u/wk
                {store.posHalo.demoWeekLiftPct != null
                  ? ` · Demo week: ${store.posHalo.demoWeekLiftPct > 0 ? "+" : ""}${store.posHalo.demoWeekLiftPct}%`
                  : ""}
                {store.posHalo.postDemoHaloPct != null
                  ? ` · Weeks +1–+4 halo: ${store.posHalo.postDemoHaloPct > 0 ? "+" : ""}${store.posHalo.postDemoHaloPct}%`
                  : ""}
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-6 gap-2 pt-1 text-xs tab-num">
                {store.posHalo.weeks?.map((w) => (
                  <div
                    key={w.label}
                    className="rounded-xl p-2.5"
                    style={{ background: "#fafaf6", border: `1px solid ${border}` }}
                  >
                    <div style={{ color: muted }}>{w.label}</div>
                    <div className="font-bold text-sm mt-0.5" style={{ color: ink }}>
                      {w.avgUnits} u
                    </div>
                    {w.liftPct != null ? (
                      <div
                        className="font-semibold"
                        style={{
                          color: w.liftPct > 0 ? okInk : w.liftPct < 0 ? warnInk : muted,
                        }}
                      >
                        {w.liftPct > 0 ? "+" : ""}{w.liftPct}%
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>
            </section>
          ) : null}

          {store.products && store.products.length > 0 ? (
            <section
              aria-label="Product breakdown"
              className="rounded-2xl p-5 space-y-3"
              style={paperCardStyle}
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="display text-base font-bold m-0" style={{ color: ink }}>
                  Product Breakdown
                </h2>
                <span className="text-xs tab-num" style={{ color: muted }}>
                  {store.products.length} {store.products.length === 1 ? "SKU" : "SKUs"} sampled
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs sm:text-sm border-collapse">
                  <thead>
                    <tr
                      className="text-[11px] uppercase tracking-wider"
                      style={{ color: muted, borderBottom: `1px solid ${border}` }}
                    >
                      <th className="text-left py-2 pr-3 font-semibold">SKU</th>
                      <th className="text-right py-2 px-3 font-semibold">Samples</th>
                      <th className="text-right py-2 px-3 font-semibold">Units Sold</th>
                      <th className="text-right py-2 pl-3 font-semibold">Conversion %</th>
                    </tr>
                  </thead>
                  <tbody>
                    {store.products.map((p, i) => {
                      const convPct =
                        p.sold != null && p.samples > 0
                          ? `${((p.sold / p.samples) * 100).toFixed(1)}%`
                          : "—";
                      return (
                        <tr
                          key={`${p.label}-${i}`}
                          style={i > 0 ? { borderTop: `1px solid ${border}` } : undefined}
                        >
                          <td className="py-2.5 pr-3 font-semibold" style={{ color: ink }}>
                            {p.label}
                          </td>
                          <td className="py-2.5 px-3 text-right tab-num" style={{ color: ink }}>
                            {p.samples.toLocaleString("en-US")}
                          </td>
                          <td className="py-2.5 px-3 text-right tab-num font-semibold" style={{ color: ink }}>
                            {p.sold != null ? p.sold.toLocaleString("en-US") : "—"}
                          </td>
                          <td className="py-2.5 pl-3 text-right tab-num" style={{ color: muted }}>
                            {convPct}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          ) : null}

          {allPhotos.length > 0 ? (
            <section
              aria-label="In-store proof photos"
              className="rounded-2xl p-5 space-y-3"
              style={paperCardStyle}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="display text-base font-bold m-0" style={{ color: ink }}>
                  In-Store Proof ({allPhotos.length})
                </h2>
                {allPhotos.length > 1 ? (
                  <button
                    type="button"
                    onClick={() => setLightboxIdx(0)}
                    className="no-print print:hidden text-xs font-semibold px-3 py-1 rounded-full cursor-pointer transition hover:opacity-85"
                    style={{
                      background: "#fafaf6",
                      color: ink,
                      border: `1px solid ${border}`,
                    }}
                  >
                    View all {allPhotos.length} photos
                  </button>
                ) : null}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {previewPhotos.map((p, idx) => {
                  const isOverflowTile =
                    idx === previewPhotos.length - 1 && overflowPhotoCount > 0;
                  const caption = [p.category, p.eventDate].filter(Boolean).join(" · ");
                  return (
                    <button
                      key={`${p.url}-${idx}`}
                      type="button"
                      onClick={() => setLightboxIdx(idx)}
                      aria-label={
                        isOverflowTile
                          ? `View all ${allPhotos.length} photos (+${overflowPhotoCount} more)`
                          : caption || "Store photo"
                      }
                      className="group relative rounded-xl overflow-hidden text-left cursor-zoom-in block p-0 bg-transparent"
                      style={{ border: `1px solid ${border}` }}
                    >
                      <div className="relative">
                        <img
                          src={directThumbUrl(p.url, 400)}
                          onError={(e) => handleThumbError(e.currentTarget, p.url, 400)}
                          alt={p.category || "Store photo"}
                          loading="lazy"
                          className="w-full aspect-[4/3] object-cover block transition-transform duration-200 group-hover:scale-[1.02]"
                        />
                        {isOverflowTile ? (
                          <span
                            className="no-print print:hidden absolute inset-0 flex items-center justify-center font-semibold text-sm tab-num"
                            style={{
                              background: "rgba(20, 22, 15, 0.62)",
                              color: "#ffffff",
                            }}
                          >
                            +{overflowPhotoCount} more
                          </span>
                        ) : null}
                      </div>
                      {caption ? (
                        <span
                          className="block px-2 py-1 text-[11px] truncate"
                          style={{
                            background: "#ffffff",
                            color: muted,
                            borderTop: `1px solid ${border}`,
                          }}
                        >
                          {caption}
                        </span>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            </section>
          ) : null}

          {store.visits.length > 0 ? (
            <section className="rounded-2xl p-5 space-y-3" style={paperCardStyle}>
              <h2 className="display text-base font-bold m-0" style={{ color: ink }}>
                Visit History
              </h2>
              <div className="overflow-x-auto">
                <table className="w-full text-xs sm:text-sm border-collapse">
                  <thead>
                    <tr
                      className="text-[11px] uppercase tracking-wider"
                      style={{ color: muted, borderBottom: `1px solid ${border}` }}
                    >
                      <th className="text-left py-2 pr-3 font-semibold">Date</th>
                      <th className="text-right py-2 px-3 font-semibold">Sampled</th>
                      <th className="text-right py-2 px-3 font-semibold">Units sold</th>
                      <th className="text-right py-2 pl-3 font-semibold">Conv %</th>
                    </tr>
                  </thead>
                  <tbody>
                    {store.visits.slice(0, 20).map((v, i) => (
                      <tr
                        key={`${v.date}-${i}`}
                        style={i > 0 ? { borderTop: `1px solid ${border}` } : undefined}
                      >
                        <td className="py-2 pr-3 font-medium" style={{ color: ink }}>
                          {v.date || "—"}
                        </td>
                        <td className="py-2 px-3 text-right tab-num" style={{ color: ink }}>
                          {v.consumers != null ? v.consumers.toLocaleString("en-US") : "—"}
                        </td>
                        <td className="py-2 px-3 text-right tab-num font-semibold" style={{ color: ink }}>
                          {v.unitsSold != null ? v.unitsSold.toLocaleString("en-US") : "—"}
                        </td>
                        <td className="py-2 pl-3 text-right tab-num" style={{ color: muted }}>
                          {v.conversion != null ? `${v.conversion}%` : "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          ) : null}

          {store.comments.length > 0 ? (
            <section className="rounded-2xl p-5 space-y-3" style={paperCardStyle}>
              <h2 className="display text-base font-bold m-0" style={{ color: ink }}>
                Shopper Quotes
              </h2>
              <ul className="m-0 p-0 list-none space-y-2">
                {store.comments.slice(0, 8).map((c, idx) => (
                  <li
                    key={idx}
                    className="text-sm rounded-xl p-3 leading-relaxed"
                    style={{
                      background: "#fafaf6",
                      border: `1px solid ${border}`,
                      color: ink,
                    }}
                  >
                    “{c.text}”
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          <StoreBuyerNextStepCard
            brandName={brandName}
            store={store}
            location={location}
          />

          <p className="text-xs pt-2" style={{ color: muted }}>
            Compiled from approved activations on Spark by Ignite Productions. Figures update automatically as recaps are approved.
          </p>
        </main>
      </RecapDocument>

      {lightboxIdx !== null && lightboxPhotos[lightboxIdx] ? (
        <PhotoLightbox
          photos={lightboxPhotos}
          index={lightboxIdx}
          onClose={() => setLightboxIdx(null)}
          onStep={setLightboxIdx}
          loop
        />
      ) : null}
    </>
  );
};

export default PublicStoreDossier;
