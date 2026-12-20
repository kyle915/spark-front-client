import React, { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { useParams } from "react-router";
import {
  Archive,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  Download,
  Link2,
  Printer,
  Send,
} from "lucide-react";
import { apiOrigin } from "@/api/httpClient";
import {
  inkOnAccent,
  safeButtonAccent,
} from "@/components/pages/checkin/checkinStyles";
import { LAYER_PRIORITY, useDismissableLayer } from "@/hooks/useEscapeClose";
import PublicDeadLink from "@/public/PublicDeadLink";
import { PublicPaperAppearanceGuard } from "@/public/PublicPaperAppearanceGuard";
import {
  downloadCsvFile,
  escapeCsvCell,
  sanitizeCsvFilename,
} from "@/public/pitch/pitchCsvExport";
import {
  buildRecapPhotosZipFilename,
  downloadRecapPhotosZip,
} from "@/recap/recapPhotosZip";
import { RecapDocument } from "@/recap/RecapDocument";
import { RecapKpiStrip } from "@/recap/RecapDetailShell";
import { PhotoLightbox, type PhotoLightboxItem } from "@/shared/PhotoLightbox";
import RecapPhotoImg from "@/recap/RecapPhotoImg";
import { directThumbUrl } from "@/utils/thumb";
import { formatEventDate } from "@/utils/eventLabel";
import { BeforeAfterPhotoSlider } from "@/components/reports/BeforeAfterPhotoSlider";
import {
  StoreFieldSignalsStrip,
  type StoreFieldSignalsData,
} from "@/components/reports/StoreFieldSignalsStrip";
import { formatStoreDossierBrief } from "./storeDossierBriefHelpers";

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
  rebates?: {
    submitted: number;
    validated: number;
    paid: number;
    receiptPurchaseTotal?: number | null;
    redemptionRatePct?: number | null;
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

  if (
    store.benchmark &&
    (store.benchmark.brandAvgConversion != null ||
      store.benchmark.chainAvgConversion != null)
  ) {
    rows.push([]);
    rows.push(["Store Benchmarks"]);
    rows.push(["Metric", "Value"]);
    if (store.benchmark.chainName && store.benchmark.chainAvgConversion != null) {
      rows.push([
        `${store.benchmark.chainName} Avg Conversion %`,
        `${store.benchmark.chainAvgConversion}%`,
      ]);
      if (store.benchmark.conversionVsChainPp != null) {
        rows.push([
          `vs ${store.benchmark.chainName} (pp)`,
          store.benchmark.conversionVsChainPp,
        ]);
      }
    }
    if (store.benchmark.brandAvgConversion != null) {
      rows.push(["Brand Avg Conversion %", `${store.benchmark.brandAvgConversion}%`]);
      if (store.benchmark.conversionVsBrandPp != null) {
        rows.push(["vs Brand Avg (pp)", store.benchmark.conversionVsBrandPp]);
      }
    }
  }

  if (store.shelfAudit && store.shelfAudit.auditedVisits > 0) {
    rows.push([]);
    rows.push(["Shelf Audit & Pricing"]);
    rows.push(["Metric", "Value"]);
    rows.push(["Audited Visits", store.shelfAudit.auditedVisits]);
    if (store.shelfAudit.osaRatePct != null) {
      rows.push(["OSA %", `${store.shelfAudit.osaRatePct}%`]);
    }
    if (store.shelfAudit.priceTagRatePct != null) {
      rows.push(["Price Tag %", `${store.shelfAudit.priceTagRatePct}%`]);
    }
    rows.push(["OOS Gap Visits", store.shelfAudit.oosGapVisits]);
    if (store.shelfAudit.avgFacings != null) {
      rows.push(["Avg Facings", store.shelfAudit.avgFacings]);
    }
    if (store.shelfAudit.latestPrice) {
      rows.push(["Latest Price", `$${store.shelfAudit.latestPrice}`]);
    }
    if (store.shelfAudit.targetMsrp) {
      rows.push(["Target MSRP", `$${store.shelfAudit.targetMsrp}`]);
    }
    if (store.shelfAudit.priceDriftPct != null) {
      rows.push(["Price Drift %", `${store.shelfAudit.priceDriftPct}%`]);
    }
  }

  if (store.posHalo?.available) {
    rows.push([]);
    rows.push(["2-4 Week POS Halo"]);
    rows.push(["Metric", "Value"]);
    if (store.posHalo.baselineAvgUnits != null) {
      rows.push(["Baseline Units / Wk", store.posHalo.baselineAvgUnits]);
    }
    if (store.posHalo.demoWeekLiftPct != null) {
      rows.push(["Demo Week Lift %", `${store.posHalo.demoWeekLiftPct}%`]);
    }
    if (store.posHalo.postDemoHaloPct != null) {
      rows.push(["Post-Demo Halo (Wks +1-+4) %", `${store.posHalo.postDemoHaloPct}%`]);
    }
    if ((store.posHalo.weeks?.length ?? 0) > 0) {
      rows.push(["Week", "Avg Units", "Lift %"]);
      for (const w of store.posHalo.weeks ?? []) {
        rows.push([w.label, w.avgUnits, w.liftPct != null ? `${w.liftPct}%` : ""]);
      }
    }
  }

  if (store.rebates && store.rebates.submitted > 0) {
    rows.push([]);
    rows.push(["Consumer Rebate Redemptions"]);
    rows.push(["Metric", "Value"]);
    rows.push(["Submitted", store.rebates.submitted]);
    rows.push(["Validated", store.rebates.validated]);
    rows.push(["Paid", store.rebates.paid]);
    if (store.rebates.receiptPurchaseTotal != null) {
      rows.push([
        "Receipt Purchase Total",
        `$${store.rebates.receiptPurchaseTotal.toFixed(2)}`,
      ]);
    }
    if (store.rebates.redemptionRatePct != null) {
      rows.push(["Redemption Rate %", `${store.rebates.redemptionRatePct}%`]);
    }
  }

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

function buildStoreBriefWithRebates(
  brandName: string,
  store: StoreDossierStoreData,
  location: string,
): string {
  const base = formatStoreDossierBrief(brandName, store, location);
  if (!store.rebates || store.rebates.submitted <= 0) return base;
  const parts = [
    `${store.rebates.submitted.toLocaleString("en-US")} submitted`,
    `${store.rebates.validated.toLocaleString("en-US")} validated`,
    `${store.rebates.paid.toLocaleString("en-US")} paid`,
    store.rebates.receiptPurchaseTotal != null
      ? `$${store.rebates.receiptPurchaseTotal.toLocaleString("en-US", {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        })} receipt volume`
      : null,
    store.rebates.redemptionRatePct != null
      ? `${store.rebates.redemptionRatePct.toFixed(1)}% redemption rate`
      : null,
  ].filter(Boolean);
  return `${base}\nConsumer rebates: ${parts.join(" · ")}`;
}

const DossierSortIcon: React.FC<{ active: boolean; dir: "asc" | "desc" }> = ({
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

type StoreBuyerIntent = "sample_cases" | "expansion_doors" | "buyer_call";

const STORE_INTENT_OPTIONS: ReadonlyArray<{
  value: StoreBuyerIntent;
  label: string;
  subjectPrefix: string;
  bodyHint: string;
}> = [
  {
    value: "sample_cases",
    label: "Request sample cases",
    subjectPrefix: "Buyer sample case request",
    bodyHint: "Which flavors, pack sizes, or distribution centers should we send samples to?",
  },
  {
    value: "expansion_doors",
    label: "Expand to more doors",
    subjectPrefix: "Door expansion inquiry",
    bodyHint: "Share target regions, reset timing, or additional stores in this banner…",
  },
  {
    value: "buyer_call",
    label: "Schedule buyer call",
    subjectPrefix: "Buyer call request",
    bodyHint: "Share a couple of times that work this week or next to review this door…",
  },
];

function StoreBuyerNextStepCard({
  token,
  brandName,
  store,
  location,
  accentHex = "#14160f",
}: {
  token: string;
  brandName: string;
  store: StoreDossierStoreData;
  location: string;
  accentHex?: string;
}) {
  const [intent, setIntent] = useState<StoreBuyerIntent>("sample_cases");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [company, setCompany] = useState(
    () => store.benchmark?.chainName || store.name || "",
  );
  const [storesCount, setStoresCount] = useState("");
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sentMessage, setSentMessage] = useState<string | null>(null);
  const [copiedSummary, setCopiedSummary] = useState(false);
  const summaryTimerRef = useRef<number | null>(null);
  const radioRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const selectedAccentBg = safeButtonAccent(accentHex);
  const selectedAccentInk = inkOnAccent(selectedAccentBg);

  useEffect(() => {
    return () => {
      if (summaryTimerRef.current != null) window.clearTimeout(summaryTimerRef.current);
    };
  }, []);

  const handleRadioKeyDown = (e: KeyboardEvent<HTMLButtonElement>, idx: number) => {
    let nextIdx: number | null = null;
    if (e.key === "ArrowRight" || e.key === "ArrowDown") {
      nextIdx = (idx + 1) % STORE_INTENT_OPTIONS.length;
    } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
      nextIdx = (idx - 1 + STORE_INTENT_OPTIONS.length) % STORE_INTENT_OPTIONS.length;
    }
    if (nextIdx === null) return;
    e.preventDefault();
    setIntent(STORE_INTENT_OPTIONS[nextIdx].value);
    radioRefs.current[nextIdx]?.focus();
  };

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

  const handleCopySummary = async () => {
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard) {
        await navigator.clipboard.writeText(fullBody);
        setCopiedSummary(true);
        if (summaryTimerRef.current != null) window.clearTimeout(summaryTimerRef.current);
        summaryTimerRef.current = window.setTimeout(() => setCopiedSummary(false), 2200);
      }
    } catch {
      /* clipboard blocked */
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    const cleanEmail = email.trim();
    if (!cleanName) {
      setError("Please enter your name.");
      return;
    }
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(cleanEmail)) {
      setError("Please enter a valid work email.");
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const origin = apiOrigin();
      const endpoint = `${origin}/api/public/store-dossier/${encodeURIComponent(token)}/inquiry`;
      const res = await fetch(endpoint, {
        method: "POST",
        credentials: "omit",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: cleanName,
          email: cleanEmail,
          company: company.trim(),
          intent,
          storesCount: storesCount.trim(),
          note: note.trim(),
        }),
      });
      const json = (await res.json().catch(() => null)) as
        | { ok?: boolean; message?: string }
        | null;
      if (res.ok && json?.ok) {
        setSentMessage(
          json.message ||
            `Request sent — the ${brandName} team will follow up shortly.`,
        );
        setNote("");
        return;
      }
      setError(
        json?.message ||
          "We couldn't submit your request right now. Please try again in a moment.",
      );
    } catch {
      setError("Network error — please check your connection and try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section
      aria-label="Buyer next steps"
      data-no-print="true"
      className="no-print print:hidden rounded-2xl p-5 sm:p-6 space-y-4"
      style={{
        background: "#ffffff",
        border: `1px solid ${border}`,
        boxShadow: "var(--spark-elev-1, 0 8px 24px rgba(20, 22, 15, 0.08))",
      }}
    >
      <div className="space-y-1">
          <p
            className="text-xs font-medium m-0"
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
            Send a direct request to the {brandName} team with this store&apos;s verified performance attached. Replies go straight to your inbox.
          </p>
        </div>

        {sentMessage ? (
          <div
            role="status"
            className="rounded-xl p-4 flex flex-wrap items-center justify-between gap-3"
            style={{
              background: okBg,
              border: `1px solid ${okBorder}`,
              color: okInk,
            }}
          >
            <div className="flex items-start gap-2.5">
              <CheckCircle2 size={18} strokeWidth={2} className="shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <p className="text-sm font-semibold m-0">{sentMessage}</p>
                <p className="text-xs m-0 opacity-85">
                  They can reply directly to {email}.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => void handleCopySummary()}
                className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition hover:opacity-85 cursor-pointer"
                style={{
                  background: "#ffffff",
                  color: ink,
                  border: `1px solid ${border}`,
                }}
              >
                {copiedSummary ? (
                  <Check size={12.5} strokeWidth={2.2} style={{ color: okInk }} aria-hidden="true" />
                ) : (
                  <Copy size={12.5} strokeWidth={1.85} aria-hidden="true" />
                )}
                <span>{copiedSummary ? "Summary copied" : "Copy inquiry summary"}</span>
              </button>
              <button
                type="button"
                onClick={() => setSentMessage(null)}
                className="text-xs font-semibold underline underline-offset-2 cursor-pointer"
                style={{ color: okInk, background: "transparent", border: "none" }}
              >
                Send another request
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5" noValidate>
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Store inquiry topic">
              {STORE_INTENT_OPTIONS.map((opt, idx) => {
                const selected = intent === opt.value;
                return (
                  <button
                    key={opt.value}
                    ref={(el) => {
                      radioRefs.current[idx] = el;
                    }}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    tabIndex={selected ? 0 : -1}
                    onClick={() => setIntent(opt.value)}
                    onKeyDown={(e) => handleRadioKeyDown(e, idx)}
                    className="px-3 py-1.5 rounded-full text-xs font-semibold transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-recap-text focus-visible:ring-offset-2"
                    style={{
                      background: selected ? selectedAccentBg : "#f6f6f2",
                      color: selected ? selectedAccentInk : ink,
                      border: `1px solid ${selected ? selectedAccentBg : border}`,
                    }}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block space-y-1">
                <span className="text-xs font-medium" style={{ color: ink }}>
                  Your name <span style={{ color: "#a8340f" }}>*</span>
                </span>
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Jordan Rivera"
                  className="w-full rounded-lg px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-recap-text focus-visible:ring-offset-1"
                  style={{
                    background: "#fafaf7",
                    border: `1px solid ${border}`,
                    color: ink,
                  }}
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-medium" style={{ color: ink }}>
                  Work email <span style={{ color: "#a8340f" }}>*</span>
                </span>
                <input
                  type="email"
                  required
                  maxLength={160}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="jordan@retailer.com"
                  className="w-full rounded-lg px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-recap-text focus-visible:ring-offset-1"
                  style={{
                    background: "#fafaf7",
                    border: `1px solid ${border}`,
                    color: ink,
                  }}
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-medium" style={{ color: ink }}>
                  Retailer / Company
                </span>
                <input
                  type="text"
                  maxLength={120}
                  value={company}
                  onChange={(e) => setCompany(e.target.value)}
                  placeholder={store.name}
                  className="w-full rounded-lg px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-recap-text focus-visible:ring-offset-1"
                  style={{
                    background: "#fafaf7",
                    border: `1px solid ${border}`,
                    color: ink,
                  }}
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-medium" style={{ color: ink }}>
                  Estimated door count{" "}
                  <span className="font-normal" style={{ color: muted }}>
                    (optional)
                  </span>
                </span>
                <input
                  type="text"
                  maxLength={40}
                  value={storesCount}
                  onChange={(e) => setStoresCount(e.target.value)}
                  placeholder="e.g. 25 stores / Midwest region"
                  className="w-full rounded-lg px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-recap-text focus-visible:ring-offset-1"
                  style={{
                    background: "#fafaf7",
                    border: `1px solid ${border}`,
                    color: ink,
                  }}
                />
              </label>
            </div>

            <label className="block space-y-1">
              <span className="text-xs font-medium" style={{ color: ink }}>
                Notes{" "}
                <span className="font-normal" style={{ color: muted }}>
                  (optional)
                </span>
              </span>
              <textarea
                rows={2}
                maxLength={1000}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder={activeIntent.bodyHint}
                className="w-full rounded-lg px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-recap-text focus-visible:ring-offset-1 resize-y"
                style={{
                  background: "#fafaf7",
                  border: `1px solid ${border}`,
                  color: ink,
                }}
              />
            </label>

            {error ? (
              <p
                role="alert"
                className="text-xs font-medium m-0"
                style={{ color: "#a8340f" }}
              >
                {error}
              </p>
            ) : null}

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
                <span>{copiedSummary ? "Summary copied" : "Copy inquiry summary"}</span>
              </button>

              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-semibold transition hover:opacity-90 active:scale-[0.98] disabled:opacity-60 cursor-pointer"
                style={{
                  background: "#14160f",
                  color: "#ffffff",
                  border: "1px solid #14160f",
                }}
              >
                <Send size={13} strokeWidth={2} aria-hidden="true" />
                <span>{submitting ? "Sending…" : activeIntent.label}</span>
              </button>
            </div>
          </form>
        )}
    </section>
  );
}

export interface StoreProofTriptychPhoto {
  url: string;
  category?: string;
  eventDate?: string | null;
}

/**
 * Above-the-fold 3-photo proof triptych masthead strip for shared Store
 * Dossiers. Gracefully omits when zero photos exist.
 */
export function StoreProofTriptych({
  photos,
  totalCount,
  storeName,
  onInspect,
}: {
  photos: readonly StoreProofTriptychPhoto[];
  totalCount: number;
  storeName: string;
  onInspect: (idx: number) => void;
}) {
  const triptych = photos.slice(0, 3);
  if (triptych.length === 0) return null;

  const gridClass =
    triptych.length === 1
      ? "grid-cols-1 max-w-2xl"
      : triptych.length === 2
        ? "grid-cols-1 sm:grid-cols-2"
        : "grid-cols-1 sm:grid-cols-3";

  return (
    <section
      aria-label="In-store proof highlights"
      data-testid="store-dossier-proof-triptych"
      className="space-y-2.5 spark-print-keep-together"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2 px-0.5">
        <span
          className="text-xs font-medium"
          style={{ color: muted }}
        >
          In-store proof · {storeName}
        </span>
        <span className="text-xs tab-num" style={{ color: muted }}>
          {totalCount} {totalCount === 1 ? "photo" : "photos"} · click to zoom
        </span>
      </div>
      <div className={`grid ${gridClass} gap-3`}>
        {triptych.map((p, idx) => {
          const caption = [p.category, p.eventDate].filter(Boolean).join(" · ");
          return (
            <button
              key={`${p.url}-${idx}`}
              type="button"
              onClick={() => onInspect(idx)}
              aria-label={caption || `Inspect ${storeName} photo ${idx + 1}`}
              className="group relative rounded-xl overflow-hidden editorial-photo-frame text-left cursor-zoom-in block p-0 bg-transparent"
              style={{
                background: "#ffffff",
                border: `1px solid ${border}`,
              }}
            >
              <RecapPhotoImg
                displayUrl={p.url}
                rawUrl={p.url}
                width={800}
                preferDirectThumb
                eager
                alt={p.category || `${storeName} proof photo ${idx + 1}`}
                className="w-full aspect-[16/10]"
                imgClassName="transition-transform duration-200 group-hover:scale-[1.02]"
              />
              {caption ? (
                <span
                  className="block px-3 py-1.5 text-xs truncate"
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
  );
}

export const PublicStoreDossier: React.FC = () => {
  const { token } = useParams<{ token: string }>();
  const [data, setData] = useState<StoreDossierPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedBrief, setCopiedBrief] = useState(false);
  const copyLinkTimerRef = useRef<number | null>(null);
  const copyBriefTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyLinkTimerRef.current != null) window.clearTimeout(copyLinkTimerRef.current);
      if (copyBriefTimerRef.current != null) window.clearTimeout(copyBriefTimerRef.current);
    };
  }, []);
  const [zipBusy, setZipBusy] = useState(false);
  const [mobileExportOpen, setMobileExportOpen] = useState(false);
  const mobileExportRef = useRef<HTMLDivElement | null>(null);
  const [showAllVisits, setShowAllVisits] = useState(false);
  const [showAllQuotes, setShowAllQuotes] = useState(false);

  useDismissableLayer(
    mobileExportOpen,
    () => setMobileExportOpen(false),
    mobileExportRef,
    { priority: LAYER_PRIORITY.MENU },
  );
  const [prodSort, setProdSort] = useState<{
    key: "label" | "samples" | "sold" | "conv";
    dir: "asc" | "desc";
  }>({ key: "samples", dir: "desc" });
  const [visitSort, setVisitSort] = useState<{
    key: "date" | "consumers" | "unitsSold" | "conversion";
    dir: "asc" | "desc";
  }>({ key: "date", dir: "desc" });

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

  const rawProducts = data?.profile?.products ?? data?.store?.products;
  const rawVisits = data?.profile?.visits ?? data?.store?.visits;

  const sortedProducts = useMemo(() => {
    const list = [...(rawProducts ?? [])];
    const dir = prodSort.dir === "asc" ? 1 : -1;
    return list.sort((a, b) => {
      if (prodSort.key === "label") return dir * a.label.localeCompare(b.label);
      if (prodSort.key === "samples") return dir * (a.samples - b.samples);
      if (prodSort.key === "sold") return dir * ((a.sold ?? -1) - (b.sold ?? -1));
      const convA = a.sold != null && a.samples > 0 ? a.sold / a.samples : -1;
      const convB = b.sold != null && b.samples > 0 ? b.sold / b.samples : -1;
      return dir * (convA - convB);
    });
  }, [rawProducts, prodSort]);

  const sortedVisits = useMemo(() => {
    const list = [...(rawVisits ?? [])];
    const dir = visitSort.dir === "asc" ? 1 : -1;
    return list.sort((a, b) => {
      if (visitSort.key === "date") {
        return dir * (a.date ?? "").localeCompare(b.date ?? "");
      }
      if (visitSort.key === "consumers") {
        return dir * ((a.consumers ?? -1) - (b.consumers ?? -1));
      }
      if (visitSort.key === "unitsSold") {
        return dir * ((a.unitsSold ?? -1) - (b.unitsSold ?? -1));
      }
      return dir * ((a.conversion ?? -1) - (b.conversion ?? -1));
    });
  }, [rawVisits, visitSort]);

  const toggleProdSort = (key: "label" | "samples" | "sold" | "conv") => {
    setProdSort((prev) =>
      prev.key === key
        ? { key, dir: prev.dir === "asc" ? "desc" : "asc" }
        : { key, dir: key === "label" ? "asc" : "desc" },
    );
  };

  const toggleVisitSort = (key: "date" | "consumers" | "unitsSold" | "conversion") => {
    setVisitSort((prev) =>
      prev.key === key
        ? { key, dir: prev.dir === "asc" ? "desc" : "asc" }
        : { key, dir: "desc" },
    );
  };

  if (loading) {
    return (
      <PublicPaperAppearanceGuard className="min-h-dvh">
        <div data-public-leavebehind="store-dossier">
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
                  className="rounded-xl p-4 space-y-2"
                  style={{ background: "#ffffff", border: `1px solid ${border}` }}
                >
                  <div className="skeleton-block rounded" style={{ height: 11, width: 78 }} />
                  <div className="skeleton-block rounded" style={{ height: 26, width: 64 }} />
                </div>
              ))}
            </div>
            <div
              className="rounded-xl p-5 space-y-3"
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
        </div>
      </PublicPaperAppearanceGuard>
    );
  }

  const store = data?.profile ?? data?.store;
  if (error || !data || !store) {
    return (
      <PublicPaperAppearanceGuard className="min-h-dvh">
        <PublicDeadLink
          eyebrow="Store Dossier"
          title="Store dossier unavailable."
          message={error || "This store dossier link has expired or is no longer available."}
        />
      </PublicPaperAppearanceGuard>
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
    boxShadow: "var(--spark-elev-1, 0 8px 24px rgba(20, 22, 15, 0.08))",
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopiedLink(true);
      if (copyLinkTimerRef.current != null) window.clearTimeout(copyLinkTimerRef.current);
      copyLinkTimerRef.current = window.setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      /* ignore clipboard restrictions */
    }
  };

  const handleCopyBrief = async () => {
    const brief = buildStoreBriefWithRebates(brandName, store, location);
    try {
      await navigator.clipboard.writeText(brief);
      setCopiedBrief(true);
      if (copyBriefTimerRef.current != null) window.clearTimeout(copyBriefTimerRef.current);
      copyBriefTimerRef.current = window.setTimeout(() => setCopiedBrief(false), 2000);
    } catch {
      /* ignore clipboard restrictions */
    }
  };

  const handleExportCsv = () => {
    const csv = buildStoreDossierCsv(brandName, store, location);
    downloadCsvFile(
      sanitizeCsvFilename(`${brandName}-${store.name}`, "store-dossier"),
      csv,
    );
  };

  const handleDownloadPhotosZip = async () => {
    if (zipBusy || allPhotos.length === 0) return;
    setZipBusy(true);
    try {
      const zipName = buildRecapPhotosZipFilename({
        brand: brandName,
        store: store.name,
        date: store.totals.lastVisit ?? undefined,
        fallback: "store-photos",
      });
      await downloadRecapPhotosZip(
        allPhotos.map((p) => ({
          url: p.url,
          prefix: [p.eventDate, p.category].filter(Boolean).join("_"),
        })),
        zipName,
      );
    } finally {
      setZipBusy(false);
    }
  };

  return (
    <PublicPaperAppearanceGuard className="min-h-dvh">
      <div data-public-leavebehind="store-dossier">
      <RecapDocument
        page
        brandName={brandName}
        brandLogoUrl={brandLogoUrl}
        status="Store dossier"
        actions={
          <div
            data-no-print="true"
            className="no-print print:hidden spark-leavebehind-toolbar flex items-center justify-end gap-2 shrink-0"
          >
            <div className="hidden sm:inline-flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                data-testid="dossier-copy-link-btn"
                onClick={() => void handleCopyLink()}
                className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition hover:opacity-90 active:scale-[0.98] cursor-pointer whitespace-nowrap"
                style={{
                  background: "#ffffff",
                  color: ink,
                  border: `1px solid ${border}`,
                }}
              >
                {copiedLink ? (
                  <Check size={13} strokeWidth={1.75} style={{ color: okInk }} aria-hidden="true" />
                ) : (
                  <Link2 size={13} strokeWidth={1.75} aria-hidden="true" />
                )}
                <span>{copiedLink ? "Link copied" : "Copy link"}</span>
              </button>
              <button
                type="button"
                data-testid="dossier-copy-brief-btn"
                onClick={() => void handleCopyBrief()}
                className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition hover:opacity-90 active:scale-[0.98] cursor-pointer whitespace-nowrap"
                style={{
                  background: "#ffffff",
                  color: ink,
                  border: `1px solid ${border}`,
                }}
              >
                {copiedBrief ? (
                  <Check size={13} strokeWidth={1.75} style={{ color: okInk }} aria-hidden="true" />
                ) : (
                  <Copy size={13} strokeWidth={1.75} aria-hidden="true" />
                )}
                <span>{copiedBrief ? "Brief copied" : "Copy Store Brief"}</span>
              </button>
              <button
                type="button"
                onClick={handleExportCsv}
                className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition hover:opacity-90 active:scale-[0.98] cursor-pointer whitespace-nowrap"
                style={{
                  background: "#ffffff",
                  color: ink,
                  border: `1px solid ${border}`,
                }}
              >
                <Download size={13} strokeWidth={1.75} aria-hidden="true" />
                <span>Export CSV</span>
              </button>
              {allPhotos.length > 0 ? (
                <button
                  type="button"
                  disabled={zipBusy}
                  onClick={() => void handleDownloadPhotosZip()}
                  className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition hover:opacity-90 active:scale-[0.98] cursor-pointer disabled:opacity-50 whitespace-nowrap"
                  style={{
                    background: "#ffffff",
                    color: ink,
                    border: `1px solid ${border}`,
                  }}
                >
                  <Archive size={13} strokeWidth={1.75} aria-hidden="true" />
                  <span>{zipBusy ? "Zipping…" : "Photos (.zip)"}</span>
                </button>
              ) : null}
            </div>

            <div ref={mobileExportRef} className="relative sm:hidden">
              <button
                type="button"
                data-testid="dossier-mobile-export-btn"
                aria-haspopup="menu"
                aria-expanded={mobileExportOpen}
                onClick={() => setMobileExportOpen((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition hover:opacity-90 active:scale-[0.98] cursor-pointer whitespace-nowrap"
                style={{
                  background: "#ffffff",
                  color: ink,
                  border: `1px solid ${border}`,
                }}
              >
                <Download size={13} strokeWidth={1.75} aria-hidden="true" />
                <span>Export</span>
                <ChevronDown
                  size={12}
                  strokeWidth={1.75}
                  className={`transition-transform duration-150 ${mobileExportOpen ? "rotate-180" : ""}`}
                  aria-hidden="true"
                />
              </button>
              {mobileExportOpen ? (
                <div
                  role="menu"
                  aria-label="Export store dossier actions"
                  data-testid="dossier-mobile-export-menu"
                  className="absolute right-0 mt-1.5 w-48 rounded-xl p-1.5 z-30 space-y-0.5"
                  style={{
                    background: "#ffffff",
                    border: `1px solid ${border}`,
                    boxShadow: "var(--spark-elev-2, 0 18px 36px rgba(20, 22, 15, 0.1))",
                  }}
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      void handleCopyLink();
                      setMobileExportOpen(false);
                    }}
                    className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-left hover:bg-spark-bg cursor-pointer"
                    style={{ color: ink }}
                  >
                    {copiedLink ? (
                      <Check size={13} strokeWidth={1.75} style={{ color: okInk }} aria-hidden="true" />
                    ) : (
                      <Link2 size={13} strokeWidth={1.75} aria-hidden="true" />
                    )}
                    <span>{copiedLink ? "Link copied" : "Copy link"}</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      void handleCopyBrief();
                      setMobileExportOpen(false);
                    }}
                    className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-left hover:bg-spark-bg cursor-pointer"
                    style={{ color: ink }}
                  >
                    {copiedBrief ? (
                      <Check size={13} strokeWidth={1.75} style={{ color: okInk }} aria-hidden="true" />
                    ) : (
                      <Copy size={13} strokeWidth={1.75} aria-hidden="true" />
                    )}
                    <span>{copiedBrief ? "Brief copied" : "Copy Store Brief"}</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMobileExportOpen(false);
                      handleExportCsv();
                    }}
                    className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-left hover:bg-spark-bg cursor-pointer"
                    style={{ color: ink }}
                  >
                    <Download size={13} strokeWidth={1.75} aria-hidden="true" />
                    <span>Export CSV</span>
                  </button>
                  {allPhotos.length > 0 ? (
                    <button
                      type="button"
                      role="menuitem"
                      disabled={zipBusy}
                      onClick={() => {
                        setMobileExportOpen(false);
                        void handleDownloadPhotosZip();
                      }}
                      className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-left hover:bg-spark-bg cursor-pointer disabled:opacity-50"
                      style={{ color: ink }}
                    >
                      <Archive size={13} strokeWidth={1.75} aria-hidden="true" />
                      <span>{zipBusy ? "Zipping…" : "Photos (.zip)"}</span>
                    </button>
                  ) : null}
                </div>
              ) : null}
            </div>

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
              <Printer size={13} strokeWidth={1.75} aria-hidden="true" />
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
              className="editorial-serif font-medium m-0"
              style={{
                fontSize: "clamp(1.75rem, 4.1vw, 2.5rem)",
                letterSpacing: "-0.02em",
                lineHeight: 1.1,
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

          {allPhotos.length > 0 ? (
            <StoreProofTriptych
              photos={allPhotos}
              totalCount={allPhotos.length}
              storeName={store.name}
              onInspect={(idx) => setLightboxIdx(idx)}
            />
          ) : null}

          <section aria-label="Store totals" className="spark-print-keep-together">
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
              className="rounded-xl p-4 flex flex-wrap items-center gap-2 text-xs tab-num spark-print-keep-together"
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
            <section className="rounded-xl p-5" style={paperCardStyle}>
              <StoreFieldSignalsStrip signals={store.fieldSignals} />
            </section>
          ) : null}

          {store.shelfBeforeAfter?.beforePhotoUrl &&
          store.shelfBeforeAfter?.afterPhotoUrl ? (
            <section className="rounded-xl p-5 space-y-3 spark-print-keep-together" style={paperCardStyle}>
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
            <section className="rounded-xl p-5 space-y-3 spark-print-keep-together" style={paperCardStyle}>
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
            <section className="rounded-xl p-5 space-y-3 spark-print-keep-together" style={paperCardStyle}>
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
                    className="rounded-lg p-2.5"
                    style={{ background: "#f6f6f2" }}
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

          {store.rebates && store.rebates.submitted > 0 ? (
            <section
              aria-label="Consumer rebate redemptions"
              data-testid="store-dossier-rebates"
              className="rounded-xl p-5 space-y-3 spark-print-keep-together"
              style={paperCardStyle}
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="display text-base font-bold m-0" style={{ color: ink }}>
                  Consumer Rebate Redemptions
                </h2>
                <span className="text-xs tab-num" style={{ color: muted }}>
                  Verified shopper receipts at this door
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm tab-num">
                <div>
                  <p className="text-xs m-0" style={{ color: muted }}>Submitted</p>
                  <p className="font-bold m-0 mt-0.5" style={{ color: ink }}>
                    {store.rebates.submitted.toLocaleString("en-US")}
                  </p>
                </div>
                <div>
                  <p className="text-xs m-0" style={{ color: muted }}>Validated / Paid</p>
                  <p className="font-bold m-0 mt-0.5" style={{ color: okInk }}>
                    {store.rebates.validated.toLocaleString("en-US")} /{" "}
                    {store.rebates.paid.toLocaleString("en-US")}
                  </p>
                </div>
                <div>
                  <p className="text-xs m-0" style={{ color: muted }}>Receipt purchase total</p>
                  <p className="font-bold m-0 mt-0.5" style={{ color: ink }}>
                    {store.rebates.receiptPurchaseTotal != null
                      ? `$${store.rebates.receiptPurchaseTotal.toLocaleString("en-US", {
                          minimumFractionDigits: 2,
                          maximumFractionDigits: 2,
                        })}`
                      : "—"}
                  </p>
                </div>
                <div>
                  <p className="text-xs m-0" style={{ color: muted }}>Redemption rate</p>
                  <p className="font-bold m-0 mt-0.5" style={{ color: ink }}>
                    {store.rebates.redemptionRatePct != null
                      ? `${store.rebates.redemptionRatePct.toFixed(1)}%`
                      : "—"}
                  </p>
                </div>
              </div>
            </section>
          ) : null}

          {store.products && store.products.length > 0 ? (
            <section
              aria-label="Product breakdown"
              className="rounded-xl p-5 space-y-3"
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
                      className="text-xs uppercase tracking-wider"
                      style={{ color: muted, borderBottom: `1px solid ${border}` }}
                    >
                      <th
                        className="text-left py-2 pr-3 font-semibold"
                        aria-sort={
                          prodSort.key === "label"
                            ? prodSort.dir === "asc"
                              ? "ascending"
                              : "descending"
                            : "none"
                        }
                      >
                        <button
                          type="button"
                          onClick={() => toggleProdSort("label")}
                          className="inline-flex items-center gap-1 cursor-pointer bg-transparent border-0 p-0 uppercase tracking-wider font-semibold"
                          style={{ color: "inherit" }}
                        >
                          <span>SKU</span>
                          <DossierSortIcon active={prodSort.key === "label"} dir={prodSort.dir} />
                        </button>
                      </th>
                      <th
                        className="text-right py-2 px-3 font-semibold"
                        aria-sort={
                          prodSort.key === "samples"
                            ? prodSort.dir === "asc"
                              ? "ascending"
                              : "descending"
                            : "none"
                        }
                      >
                        <button
                          type="button"
                          onClick={() => toggleProdSort("samples")}
                          className="inline-flex items-center gap-1 cursor-pointer bg-transparent border-0 p-0 uppercase tracking-wider font-semibold"
                          style={{ color: "inherit" }}
                        >
                          <span>Samples</span>
                          <DossierSortIcon active={prodSort.key === "samples"} dir={prodSort.dir} />
                        </button>
                      </th>
                      <th
                        className="text-right py-2 px-3 font-semibold"
                        aria-sort={
                          prodSort.key === "sold"
                            ? prodSort.dir === "asc"
                              ? "ascending"
                              : "descending"
                            : "none"
                        }
                      >
                        <button
                          type="button"
                          onClick={() => toggleProdSort("sold")}
                          className="inline-flex items-center gap-1 cursor-pointer bg-transparent border-0 p-0 uppercase tracking-wider font-semibold"
                          style={{ color: "inherit" }}
                        >
                          <span>Units Sold</span>
                          <DossierSortIcon active={prodSort.key === "sold"} dir={prodSort.dir} />
                        </button>
                      </th>
                      <th
                        className="text-right py-2 pl-3 font-semibold"
                        aria-sort={
                          prodSort.key === "conv"
                            ? prodSort.dir === "asc"
                              ? "ascending"
                              : "descending"
                            : "none"
                        }
                      >
                        <button
                          type="button"
                          onClick={() => toggleProdSort("conv")}
                          className="inline-flex items-center gap-1 cursor-pointer bg-transparent border-0 p-0 uppercase tracking-wider font-semibold"
                          style={{ color: "inherit" }}
                        >
                          <span>Conversion %</span>
                          <DossierSortIcon active={prodSort.key === "conv"} dir={prodSort.dir} />
                        </button>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {sortedProducts.map((p, i) => {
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
                  <tfoot>
                    {(() => {
                      const totSamples = sortedProducts.reduce((s, p) => s + p.samples, 0);
                      const hasSold = sortedProducts.some((p) => p.sold != null);
                      const totSold = sortedProducts.reduce((s, p) => s + (p.sold ?? 0), 0);
                      const totConv =
                        hasSold && totSamples > 0
                          ? `${((totSold / totSamples) * 100).toFixed(1)}%`
                          : "—";
                      return (
                        <tr
                          className="font-semibold"
                          style={{ borderTop: `1.5px solid ${border}`, background: "#fafaf6" }}
                        >
                          <td className="py-2.5 pr-3" style={{ color: ink }}>
                            Total ({sortedProducts.length} {sortedProducts.length === 1 ? "SKU" : "SKUs"})
                          </td>
                          <td className="py-2.5 px-3 text-right tab-num" style={{ color: ink }}>
                            {totSamples.toLocaleString("en-US")}
                          </td>
                          <td className="py-2.5 px-3 text-right tab-num" style={{ color: ink }}>
                            {hasSold ? totSold.toLocaleString("en-US") : "—"}
                          </td>
                          <td className="py-2.5 pl-3 text-right tab-num" style={{ color: muted }}>
                            {totConv}
                          </td>
                        </tr>
                      );
                    })()}
                  </tfoot>
                </table>
              </div>
            </section>
          ) : null}

          {allPhotos.length > 0 ? (
            <section
              aria-label="In-store proof photos"
              className="rounded-xl p-5 space-y-3 spark-print-keep-together"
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
                      className="group relative rounded-xl overflow-hidden editorial-photo-frame text-left cursor-zoom-in block p-0 bg-transparent"
                      style={{ border: `1px solid ${border}` }}
                    >
                      <div className="relative">
                        <RecapPhotoImg
                          displayUrl={p.url}
                          rawUrl={p.url}
                          width={400}
                          preferDirectThumb
                          eager={idx < 4}
                          alt={p.category || "Store photo"}
                          className="w-full aspect-[4/3]"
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
                          className="block px-2 py-1 text-xs truncate"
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
            <section className="rounded-xl p-5 space-y-3" style={paperCardStyle}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="display text-base font-bold m-0" style={{ color: ink }}>
                  Visit History ({store.visits.length})
                </h2>
                {store.visits.length > 20 ? (
                  <button
                    type="button"
                    onClick={() => setShowAllVisits((v) => !v)}
                    className="no-print print:hidden text-xs font-semibold px-3 py-1 rounded-full cursor-pointer transition hover:opacity-85"
                    style={{
                      background: "#fafaf6",
                      color: ink,
                      border: `1px solid ${border}`,
                    }}
                  >
                    {showAllVisits
                      ? "Show recent 20"
                      : `Show all ${store.visits.length} visits`}
                  </button>
                ) : null}
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs sm:text-sm border-collapse">
                  <thead>
                    <tr
                      className="text-xs uppercase tracking-wider"
                      style={{ color: muted, borderBottom: `1px solid ${border}` }}
                    >
                      <th
                        className="text-left py-2 pr-3 font-semibold"
                        aria-sort={
                          visitSort.key === "date"
                            ? visitSort.dir === "asc"
                              ? "ascending"
                              : "descending"
                            : "none"
                        }
                      >
                        <button
                          type="button"
                          onClick={() => toggleVisitSort("date")}
                          className="inline-flex items-center gap-1 cursor-pointer bg-transparent border-0 p-0 uppercase tracking-wider font-semibold"
                          style={{ color: "inherit" }}
                        >
                          <span>Date</span>
                          <DossierSortIcon active={visitSort.key === "date"} dir={visitSort.dir} />
                        </button>
                      </th>
                      <th
                        className="text-right py-2 px-3 font-semibold"
                        aria-sort={
                          visitSort.key === "consumers"
                            ? visitSort.dir === "asc"
                              ? "ascending"
                              : "descending"
                            : "none"
                        }
                      >
                        <button
                          type="button"
                          onClick={() => toggleVisitSort("consumers")}
                          className="inline-flex items-center gap-1 cursor-pointer bg-transparent border-0 p-0 uppercase tracking-wider font-semibold"
                          style={{ color: "inherit" }}
                        >
                          <span>Sampled</span>
                          <DossierSortIcon active={visitSort.key === "consumers"} dir={visitSort.dir} />
                        </button>
                      </th>
                      <th
                        className="text-right py-2 px-3 font-semibold"
                        aria-sort={
                          visitSort.key === "unitsSold"
                            ? visitSort.dir === "asc"
                              ? "ascending"
                              : "descending"
                            : "none"
                        }
                      >
                        <button
                          type="button"
                          onClick={() => toggleVisitSort("unitsSold")}
                          className="inline-flex items-center gap-1 cursor-pointer bg-transparent border-0 p-0 uppercase tracking-wider font-semibold"
                          style={{ color: "inherit" }}
                        >
                          <span>Units sold</span>
                          <DossierSortIcon active={visitSort.key === "unitsSold"} dir={visitSort.dir} />
                        </button>
                      </th>
                      <th
                        className="text-right py-2 pl-3 font-semibold"
                        aria-sort={
                          visitSort.key === "conversion"
                            ? visitSort.dir === "asc"
                              ? "ascending"
                              : "descending"
                            : "none"
                        }
                      >
                        <button
                          type="button"
                          onClick={() => toggleVisitSort("conversion")}
                          className="inline-flex items-center gap-1 cursor-pointer bg-transparent border-0 p-0 uppercase tracking-wider font-semibold"
                          style={{ color: "inherit" }}
                        >
                          <span>Conv %</span>
                          <DossierSortIcon active={visitSort.key === "conversion"} dir={visitSort.dir} />
                        </button>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {(showAllVisits ? sortedVisits : sortedVisits.slice(0, 20)).map((v, i) => (
                      <tr
                        key={`${v.date}-${i}`}
                        style={i > 0 ? { borderTop: `1px solid ${border}` } : undefined}
                      >
                        <td className="py-2 pr-3 font-medium tab-num" style={{ color: ink }}>
                          {v.date ? formatEventDate(v.date) || v.date : "—"}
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
                  <tfoot>
                    {(() => {
                      const shown = showAllVisits ? sortedVisits : sortedVisits.slice(0, 20);
                      const sumSampled = shown.reduce((s, v) => s + (v.consumers ?? 0), 0);
                      const sumSold = shown.reduce((s, v) => s + (v.unitsSold ?? 0), 0);
                      const avgConv =
                        sumSampled > 0 ? `${((sumSold / sumSampled) * 100).toFixed(1)}%` : "—";
                      return (
                        <tr
                          className="font-semibold"
                          style={{ borderTop: `1.5px solid ${border}`, background: "#fafaf6" }}
                        >
                          <td className="py-2 pr-3" style={{ color: ink }}>
                            {showAllVisits || sortedVisits.length <= 20
                              ? `All ${sortedVisits.length} visits`
                              : `Showing 20 of ${sortedVisits.length} visits`}
                          </td>
                          <td className="py-2 px-3 text-right tab-num" style={{ color: ink }}>
                            {sumSampled.toLocaleString("en-US")}
                          </td>
                          <td className="py-2 px-3 text-right tab-num" style={{ color: ink }}>
                            {sumSold.toLocaleString("en-US")}
                          </td>
                          <td className="py-2 pl-3 text-right tab-num" style={{ color: muted }}>
                            {avgConv}
                          </td>
                        </tr>
                      );
                    })()}
                  </tfoot>
                </table>
              </div>
            </section>
          ) : null}

          {store.comments.length > 0 ? (
            <section className="rounded-xl p-5 space-y-3" style={paperCardStyle}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="display text-base font-bold m-0" style={{ color: ink }}>
                  Shopper Quotes ({store.comments.length})
                </h2>
                {store.comments.length > 8 ? (
                  <button
                    type="button"
                    onClick={() => setShowAllQuotes((q) => !q)}
                    className="no-print print:hidden text-xs font-semibold px-3 py-1 rounded-full cursor-pointer transition hover:opacity-85"
                    style={{
                      background: "#fafaf6",
                      color: ink,
                      border: `1px solid ${border}`,
                    }}
                  >
                    {showAllQuotes
                      ? "Show top 8"
                      : `Show all ${store.comments.length} quotes`}
                  </button>
                ) : null}
              </div>
              <ul className="m-0 p-0 list-none space-y-3">
                {(showAllQuotes ? store.comments : store.comments.slice(0, 8)).map((c, idx) => (
                  <li
                    key={idx}
                    className="editorial-serif italic text-[15px] leading-relaxed pl-3.5 py-1"
                    style={{
                      borderLeft: `2px solid ${border}`,
                      color: ink,
                    }}
                  >
                    “{c.text}”
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {token ? (
            <StoreBuyerNextStepCard
              token={token}
              brandName={brandName}
              store={store}
              location={location}
              accentHex={data.brand?.primary || "#14160f"}
            />
          ) : null}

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
      </div>
    </PublicPaperAppearanceGuard>
  );
};

export default PublicStoreDossier;
