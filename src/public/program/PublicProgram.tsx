import { useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "react-router";
import { Check, ChevronDown, Copy, Download, Link2, Printer } from "lucide-react";
import { LAYER_PRIORITY, useDismissableLayer } from "@/hooks/useEscapeClose";
import PublicDeadLink from "@/public/PublicDeadLink";
import { PublicPaperAppearanceGuard } from "@/public/PublicPaperAppearanceGuard";
import { BuyerNextStepCard } from "@/public/pitch/BuyerNextStepCard";
import {
  buildProgramSummaryCsv,
  downloadCsvFile,
  sanitizeCsvFilename,
} from "@/public/pitch/pitchCsvExport";
import { formatProgramShareBrief } from "@/reports/campaignReportBriefHelpers";
import { RecapDocument } from "@/recap/RecapDocument";
import { TenantBrandedRecap } from "@/recap/TenantBrandedRecap";
import { RecapKpiStrip } from "@/recap/RecapDetailShell";
import { PhotoLightbox } from "@/shared/PhotoLightbox";
import RecapPhotoImg from "@/recap/RecapPhotoImg";
import { directThumbUrl } from "@/utils/thumb";
import type { CssVariablesMap } from "@/utils/tenantThemeConfig";
import { programStats, type ProgramSharePayload } from "./programShare";

function apiOrigin(): string {
  const graphql = import.meta.env.VITE_GRAPHQL_ENDPOINT as string | undefined;
  if (!graphql) return "";
  try {
    return new URL(graphql).origin;
  } catch {
    return "";
  }
}

const muted = "var(--recap-muted, #5c6154)";
const text = "var(--recap-text, #14160f)";
const border = "var(--recap-border, #e2e4d8)";
const PHOTO_PREVIEW_CAP = 8;

type ProgramBrandMeta = {
  name?: string | null;
  logoUrl?: string | null;
  primary?: string | null;
  cssVariables?: CssVariablesMap | null;
};

type ProgramSharePhoto = ProgramSharePayload["photos"][number] & {
  state?: string | null;
};

type ProgramSharePayloadWithWindow = Omit<ProgramSharePayload, "photos"> & {
  photos: ProgramSharePhoto[];
  brandMeta?: ProgramBrandMeta | null;
  brandLogoUrl?: string | null;
  periodStart?: string | null;
  periodEnd?: string | null;
};

function formatMetaDate(iso: string | null | undefined): string {
  if (!iso) return "";
  const trimmed = iso.trim();
  const ymd = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  const d = ymd
    ? new Date(Number(ymd[1]), Number(ymd[2]) - 1, Number(ymd[3]))
    : new Date(trimmed);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export interface ProgramProofTriptychPhoto {
  url: string;
  caption?: string | null;
}

/**
 * Above-the-fold 3-photo editorial proof triptych masthead strip for public
 * program summaries. Gracefully omits when zero photos exist.
 */
export function ProgramProofTriptych({
  photos,
  totalCount,
  onInspect,
}: {
  photos: readonly ProgramProofTriptychPhoto[];
  totalCount: number;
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
      data-testid="program-proof-triptych"
      className="space-y-2.5"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2 px-0.5">
        <span
          className="mono text-xs font-semibold uppercase tracking-[0.12em]"
          style={{ color: muted }}
        >
          Verified field proof
        </span>
        <span className="text-xs tab-num" style={{ color: muted }}>
          {totalCount} {totalCount === 1 ? "photo" : "photos"} · click to zoom
        </span>
      </div>
      <div className={`grid ${gridClass} gap-3`}>
        {triptych.map((p, idx) => (
          <button
            key={`${p.url}-${idx}`}
            type="button"
            onClick={() => onInspect(idx)}
            aria-label={p.caption || `Inspect field proof photo ${idx + 1}`}
            className="group relative overflow-hidden editorial-photo-frame text-left p-0 bg-transparent cursor-zoom-in rounded-xl"
            style={{
              background: "#ffffff",
              border: `1px solid ${border}`,
            }}
            title={p.caption || "Inspect field photo"}
          >
            <RecapPhotoImg
              displayUrl={p.url}
              rawUrl={p.url}
              width={800}
              preferDirectThumb
              eager
              alt={p.caption || `Field proof photo ${idx + 1}`}
              className="w-full aspect-[16/10]"
              imgClassName="transition-transform duration-200 group-hover:scale-[1.02]"
            />
            {p.caption ? (
              <span
                className="block px-3 py-1.5 text-xs truncate"
                style={{
                  background: "#ffffff",
                  color: muted,
                  borderTop: `1px solid ${border}`,
                }}
              >
                {p.caption}
              </span>
            ) : null}
          </button>
        ))}
      </div>
    </section>
  );
}

/**
 * Public, no-login live program microsite (/program/:token).
 * Editorial leave-behind with co-branded header, KPI strip, proportional
 * market-share bars, and click-to-zoom PhotoLightbox.
 */
const PublicProgram: React.FC = () => {
  const { token } = useParams<{ token: string }>();
  const origin = useMemo(apiOrigin, []);
  const [data, setData] = useState<ProgramSharePayloadWithWindow | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);
  const [selectedMarket, setSelectedMarket] = useState<string>("");
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedBrief, setCopiedBrief] = useState(false);
  const [mobileExportOpen, setMobileExportOpen] = useState(false);
  const mobileExportRef = useRef<HTMLDivElement | null>(null);
  const copyTimerRef = useRef<number | null>(null);

  useDismissableLayer(
    mobileExportOpen,
    () => setMobileExportOpen(false),
    mobileExportRef,
    { priority: LAYER_PRIORITY.MENU },
  );

  useEffect(() => {
    return () => {
      if (copyTimerRef.current != null) window.clearTimeout(copyTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!token) {
      setLoading(false);
      setError("This link isn't valid. Double-check it or ask for a new one.");
      return;
    }
    let cancelled = false;
    fetch(`${origin}/api/public/program/${encodeURIComponent(token)}`)
      .then(async (res) => {
        const json = await res.json().catch(() => null);
        if (cancelled) return;
        if (res.ok && json && typeof json.brand === "string") {
          setData(json as ProgramSharePayloadWithWindow);
          return;
        }
        setError(
          res.status === 410
            ? "This link has expired. Ask your Ignite contact for a fresh one."
            : res.status === 404
              ? "This program page is no longer shared."
              : "This link isn't valid. Double-check it or ask for a new one.",
        );
      })
      .catch(() => {
        if (!cancelled) {
          setError("We couldn't reach the server. Check your connection and try again.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [origin, token]);

  if (loading) {
    return (
      <PublicPaperAppearanceGuard className="min-h-dvh">
        <RecapDocument page>
          <main
            className="recap-doc-body space-y-6"
            aria-busy="true"
            aria-label="Loading field program summary"
          >
            <header className="px-1 pt-1 space-y-2">
              <div
                className="skeleton-block rounded"
                style={{ height: 12, width: 140 }}
              />
              <div
                className="skeleton-block rounded-lg"
                style={{ height: 34, width: "min(56%, 320px)" }}
              />
            </header>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {[0, 1, 2, 3].map((i) => (
                <div
                  key={i}
                  className="rounded-2xl p-4 space-y-2"
                  style={{
                    background: "#ffffff",
                    border: `1px solid ${border}`,
                  }}
                >
                  <div
                    className="skeleton-block rounded"
                    style={{ height: 11, width: 70 }}
                  />
                  <div
                    className="skeleton-block rounded"
                    style={{ height: 26, width: 58 }}
                  />
                </div>
              ))}
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
              {[0, 1, 2, 3].map((i) => (
                <div
                  key={i}
                  className="skeleton-block rounded-xl"
                  style={{ aspectRatio: "4 / 3" }}
                />
              ))}
            </div>
          </main>
        </RecapDocument>
      </PublicPaperAppearanceGuard>
    );
  }
  if (error || !data) {
    return (
      <PublicPaperAppearanceGuard className="min-h-dvh">
        <PublicDeadLink
          eyebrow="Field program"
          title="This program page is unavailable."
          message={error ?? ""}
        />
      </PublicPaperAppearanceGuard>
    );
  }

  const stats = programStats(data.totals);
  const topMarkets = data.markets.slice(0, 12);
  const totalMarketActs = Math.max(
    1,
    data.totals.activations ||
      data.markets.reduce((sum, m) => sum + m.activations, 0),
  );
  const maxMarketActs = Math.max(
    1,
    ...topMarkets.map((m) => m.activations),
  );
  const convRate =
    data.totals.productsSold > 0 &&
    (data.totals.samplesDistributed > 0 || data.totals.consumersReached > 0)
      ? (() => {
          const base =
            data.totals.samplesDistributed > 0
              ? data.totals.samplesDistributed
              : data.totals.consumersReached;
          const pct = (data.totals.productsSold / base) * 100;
          return pct <= 100 ? `${pct.toFixed(1)}%` : null;
        })()
      : null;

  const marketPhotoMatches = selectedMarket
    ? data.photos.filter((p) => {
        const needle = selectedMarket.trim().toLowerCase();
        const photoState = (p.state || "").trim().toLowerCase();
        if (photoState && photoState === needle) return true;
        return (p.caption || "").toLowerCase().includes(needle);
      })
    : data.photos;
  const activePhotos =
    selectedMarket && marketPhotoMatches.length > 0
      ? marketPhotoMatches
      : data.photos;
  const marketPhotosFallback = Boolean(
    selectedMarket && data.photos.length > 0 && marketPhotoMatches.length === 0,
  );

  const lightboxItems = activePhotos.map((p) => ({
    url: p.url,
    thumb: directThumbUrl(p.url, 400) || p.url,
    caption: p.caption || undefined,
  }));
  const previewPhotos = activePhotos.slice(0, PHOTO_PREVIEW_CAP);
  const overflowPhotoCount = Math.max(0, activePhotos.length - PHOTO_PREVIEW_CAP);
  const updatedDateLabel = formatMetaDate(data.generatedAt);
  const periodStartLabel = formatMetaDate(data.periodStart) || data.periodStart || "";
  const periodEndLabel = formatMetaDate(data.periodEnd) || data.periodEnd || "";
  const periodWindowLabel =
    periodStartLabel && periodEndLabel
      ? `${periodStartLabel} → ${periodEndLabel}`
      : periodStartLabel
        ? `Since ${periodStartLabel}`
        : periodEndLabel
          ? `Through ${periodEndLabel}`
          : "All-time approved activations";
  const dateWindowMeta = [
    periodWindowLabel,
    updatedDateLabel ? `Updated ${updatedDateLabel}` : "",
  ]
    .filter(Boolean)
    .join(" · ");

  const brandMeta = data.brandMeta ?? null;
  const brandDisplayName = brandMeta?.name?.trim() || data.brand;
  const brandLogoUrl =
    brandMeta?.logoUrl?.trim() || data.brandLogoUrl?.trim() || null;
  const brandCssVariables = brandMeta?.cssVariables ?? null;
  const brandPrimary =
    brandMeta?.primary ?? brandCssVariables?.["--color-primary"] ?? null;

  const handleCopyLink = async () => {
    const shareUrl = typeof window !== "undefined" ? window.location.href : "";
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      if (copyTimerRef.current != null) window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = window.setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      /* clipboard unavailable */
    }
  };

  const handleCopyBrief = async () => {
    const shareUrl = typeof window !== "undefined" ? window.location.href : "";
    const brief = formatProgramShareBrief(data, {
      shareUrl: shareUrl || undefined,
      stateFilter: selectedMarket || undefined,
    });
    try {
      await navigator.clipboard.writeText(brief);
      setCopiedBrief(true);
      if (copyTimerRef.current != null) window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = window.setTimeout(() => setCopiedBrief(false), 2000);
    } catch {
      /* clipboard unavailable */
    }
  };

  const handleDownloadCsv = () => {
    const csv = buildProgramSummaryCsv(data);
    downloadCsvFile(
      sanitizeCsvFilename(data.brand, "program-summary"),
      csv,
    );
  };

  return (
    <PublicPaperAppearanceGuard className="min-h-dvh">
      <TenantBrandedRecap
        cssVariables={brandCssVariables}
        primary={brandPrimary}
        className="min-h-dvh"
      >
        <RecapDocument
          page
          brandName={brandDisplayName}
          brandLogoUrl={brandLogoUrl}
          status="APPROVED"
        actions={
          <div
            data-no-print="true"
            className="no-print print:hidden flex items-center gap-2 shrink-0"
          >
            <div className="hidden sm:inline-flex items-center gap-2 flex-wrap">
              <button
                type="button"
                data-testid="public-program-copy-link-btn"
                onClick={() => void handleCopyLink()}
                className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition hover:opacity-90 active:scale-[0.98] cursor-pointer whitespace-nowrap"
                style={{
                  background: "#ffffff",
                  color: text,
                  border: `1px solid ${border}`,
                }}
                title="Copy link to this field program page"
              >
                {copiedLink ? (
                  <Check size={13} strokeWidth={2.1} aria-hidden="true" />
                ) : (
                  <Link2 size={13} strokeWidth={1.9} aria-hidden="true" />
                )}
                <span>{copiedLink ? "Link copied" : "Copy link"}</span>
              </button>
              <button
                type="button"
                data-testid="public-program-copy-brief-btn"
                onClick={() => void handleCopyBrief()}
                className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition hover:opacity-90 active:scale-[0.98] cursor-pointer whitespace-nowrap"
                style={{
                  background: "#ffffff",
                  color: text,
                  border: `1px solid ${border}`,
                }}
                title="Copy a plain-text executive summary of this program"
              >
                {copiedBrief ? (
                  <Check size={13} strokeWidth={2.1} aria-hidden="true" />
                ) : (
                  <Copy size={13} strokeWidth={1.9} aria-hidden="true" />
                )}
                <span>{copiedBrief ? "Brief copied" : "Copy brief"}</span>
              </button>
              <button
                type="button"
                onClick={handleDownloadCsv}
                className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition hover:opacity-90 active:scale-[0.98] cursor-pointer whitespace-nowrap"
                style={{
                  background: "#ffffff",
                  color: text,
                  border: `1px solid ${border}`,
                }}
              >
                <Download size={13} strokeWidth={1.9} aria-hidden="true" />
                <span>Download CSV</span>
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

            <div ref={mobileExportRef} className="relative sm:hidden">
              <button
                type="button"
                data-testid="public-program-mobile-export-btn"
                aria-haspopup="menu"
                aria-expanded={mobileExportOpen}
                onClick={() => setMobileExportOpen((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition hover:opacity-90 active:scale-[0.98] cursor-pointer whitespace-nowrap"
                style={{
                  background: "#14160f",
                  color: "#ffffff",
                  border: "1px solid #14160f",
                }}
              >
                <Download size={13} strokeWidth={1.9} aria-hidden="true" />
                <span>Export / Share</span>
                <ChevronDown
                  size={12}
                  strokeWidth={2}
                  className={`transition-transform duration-150 ${mobileExportOpen ? "rotate-180" : ""}`}
                  aria-hidden="true"
                />
              </button>
              {mobileExportOpen ? (
                <div
                  role="menu"
                  aria-label="Export or share program"
                  data-testid="public-program-mobile-export-menu"
                  className="absolute right-0 mt-1.5 w-48 rounded-xl p-1.5 z-30 space-y-0.5"
                  style={{
                    background: "#ffffff",
                    border: `1px solid ${border}`,
                    boxShadow: "0 12px 28px rgba(20, 22, 15, 0.12)",
                  }}
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      void handleCopyLink();
                      setMobileExportOpen(false);
                    }}
                    className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-left hover:bg-[#f6f6f2] cursor-pointer"
                    style={{ color: text }}
                  >
                    {copiedLink ? (
                      <Check size={13} strokeWidth={2.1} aria-hidden="true" />
                    ) : (
                      <Link2 size={13} strokeWidth={1.85} aria-hidden="true" />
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
                    className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-left hover:bg-[#f6f6f2] cursor-pointer"
                    style={{ color: text }}
                  >
                    {copiedBrief ? (
                      <Check size={13} strokeWidth={2.1} aria-hidden="true" />
                    ) : (
                      <Copy size={13} strokeWidth={1.85} aria-hidden="true" />
                    )}
                    <span>{copiedBrief ? "Brief copied" : "Copy brief"}</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMobileExportOpen(false);
                      handleDownloadCsv();
                    }}
                    className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-left hover:bg-[#f6f6f2] cursor-pointer"
                    style={{ color: text }}
                  >
                    <Download size={13} strokeWidth={1.85} aria-hidden="true" />
                    <span>Download CSV</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMobileExportOpen(false);
                      window.print();
                    }}
                    className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-left hover:bg-[#f6f6f2] cursor-pointer"
                    style={{ color: text }}
                  >
                    <Printer size={13} strokeWidth={1.85} aria-hidden="true" />
                    <span>Print / Save PDF</span>
                  </button>
                </div>
              ) : null}
            </div>
          </div>
        }
      >
        <main className="recap-doc-body space-y-8">
          <header className="px-1 pt-1 space-y-1.5">
            <p className="text-xs font-medium m-0" style={{ color: muted }}>
              Live field program summary
            </p>
            <h1
              className="editorial-serif font-medium mt-1"
              style={{
                fontSize: "clamp(1.85rem, 4vw, 2.75rem)",
                letterSpacing: "-0.02em",
                lineHeight: 1.08,
                color: text,
                margin: 0,
              }}
            >
              {brandDisplayName}
            </h1>
            {dateWindowMeta ? (
              <p
                className="text-xs tab-num m-0"
                style={{ color: muted }}
              >
                {dateWindowMeta}
              </p>
            ) : null}
          </header>

          {activePhotos.length > 0 ? (
            <ProgramProofTriptych
              photos={activePhotos}
              totalCount={activePhotos.length}
              onInspect={(idx) => setLightboxIdx(idx)}
            />
          ) : null}

          {stats.length > 0 ? (
            <section aria-label="Program totals">
              <RecapKpiStrip
                items={[
                  ...stats.map((s, idx) => ({
                    label: s.label,
                    value: s.value,
                    glow: idx === 0,
                  })),
                  ...(convRate ? [{ label: "Conversion", value: convRate }] : []),
                ]}
              />
            </section>
          ) : (
            <p className="text-sm" style={{ color: muted }}>
              Results will appear here once the first activations are approved.
            </p>
          )}

          {data.photos.length > 0 ? (
            <section aria-label="From the field">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <div className="flex items-baseline gap-2 flex-wrap">
                  <h2
                    className="display text-lg font-semibold m-0"
                    style={{ letterSpacing: "-0.02em", color: text }}
                  >
                    From the field
                  </h2>
                  <span className="text-xs tab-num" style={{ color: muted }}>
                    {activePhotos.length} {activePhotos.length === 1 ? "photo" : "photos"}
                    {selectedMarket && !marketPhotosFallback ? ` in ${selectedMarket}` : ""}
                    {marketPhotosFallback ? ` · showing all (captions untagged for ${selectedMarket})` : ""}
                    {" · click to zoom"}
                  </span>
                </div>
                {overflowPhotoCount > 0 ? (
                  <button
                    type="button"
                    onClick={() => setLightboxIdx(0)}
                    className="no-print print:hidden rounded-full px-3 py-1 text-xs font-semibold transition hover:opacity-85 cursor-pointer"
                    style={{
                      background: "#ffffff",
                      color: text,
                      border: `1px solid ${border}`,
                    }}
                  >
                    View all {activePhotos.length} photos
                  </button>
                ) : null}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                {previewPhotos.map((p, idx) => {
                  const isOverflowTile =
                    idx === previewPhotos.length - 1 && overflowPhotoCount > 0;
                  return (
                    <button
                      key={`${p.url}-${idx}`}
                      type="button"
                      onClick={() => setLightboxIdx(idx)}
                      aria-label={
                        isOverflowTile
                          ? `View all ${activePhotos.length} photos (+${overflowPhotoCount} more)`
                          : p.caption || "Inspect field photo"
                      }
                      className="group relative overflow-hidden editorial-photo-frame text-left p-0 bg-transparent cursor-pointer"
                      style={{
                        borderRadius: 10,
                        border: `1px solid ${border}`,
                      }}
                      title={p.caption || "Inspect field photo"}
                    >
                      <div className="relative">
                        <RecapPhotoImg
                          displayUrl={p.url}
                          rawUrl={p.url}
                          width={800}
                          preferDirectThumb
                          eager={idx < 4}
                          alt={p.caption || "Field photo"}
                          className="w-full aspect-[4/3]"
                          imgClassName="transition-transform duration-200 group-hover:scale-[1.02]"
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
                      {p.caption ? (
                        <span
                          className="block px-2.5 py-1.5 text-xs truncate"
                          style={{
                            background: "#ffffff",
                            color: muted,
                            borderTop: `1px solid ${border}`,
                          }}
                        >
                          {p.caption}
                        </span>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            </section>
          ) : null}

          {topMarkets.length > 0 ? (
            <section
              aria-label="Where we activated"
              className="rounded-2xl p-5 sm:p-6"
              style={{
                background: "#ffffff",
                border: `1px solid ${border}`,
                boxShadow: "0 1px 3px rgba(20, 22, 15, 0.04)",
              }}
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3">
                <h2
                  className="display text-lg font-semibold m-0"
                  style={{ letterSpacing: "-0.02em", color: text }}
                >
                  Where we activated
                </h2>
                <span className="text-xs tab-num" style={{ color: muted }}>
                  {selectedMarket
                    ? `Focused on ${selectedMarket}`
                    : `Top ${topMarkets.length} ${topMarkets.length === 1 ? "market" : "markets"}`}
                </span>
              </div>
              {topMarkets.length > 1 ? (
                <div
                  className="no-print print:hidden flex flex-wrap items-center gap-1.5 mb-4"
                  role="group"
                  aria-label="Filter program by state"
                  data-testid="public-program-market-pills"
                >
                  <button
                    type="button"
                    onClick={() => setSelectedMarket("")}
                    aria-pressed={!selectedMarket}
                    className="px-2.5 py-1 rounded-full text-xs font-semibold cursor-pointer transition"
                    style={{
                      background: !selectedMarket ? "#14160f" : "#ffffff",
                      color: !selectedMarket ? "#f6f6f2" : text,
                      border: `1px solid ${!selectedMarket ? "#14160f" : border}`,
                    }}
                  >
                    All markets
                  </button>
                  {topMarkets.map((m) => {
                    const active = selectedMarket === m.state;
                    return (
                      <button
                        key={m.state}
                        type="button"
                        onClick={() =>
                          setSelectedMarket((prev) =>
                            prev === m.state ? "" : m.state,
                          )
                        }
                        aria-pressed={active}
                        className="px-2.5 py-1 rounded-full text-xs font-semibold cursor-pointer transition tab-num"
                        style={{
                          background: active ? "#14160f" : "#ffffff",
                          color: active ? "#f6f6f2" : text,
                          border: `1px solid ${active ? "#14160f" : border}`,
                        }}
                      >
                        {m.state} ({m.activations})
                      </button>
                    );
                  })}
                </div>
              ) : null}
              <ul className="grid sm:grid-cols-2 gap-x-8 gap-y-3 text-sm list-none p-0 m-0">
                {topMarkets.map((m) => {
                  const barPct = Math.min(
                    100,
                    Math.max(4, Math.round((m.activations / maxMarketActs) * 100)),
                  );
                  const sharePct = Math.round(
                    (m.activations / totalMarketActs) * 100,
                  );
                  const isSelected = selectedMarket === m.state;
                  const dimmed = Boolean(selectedMarket && !isSelected);
                  return (
                    <li
                      key={m.state}
                      className="space-y-1 transition-opacity"
                      style={{ opacity: dimmed ? 0.42 : 1 }}
                    >
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedMarket((prev) =>
                            prev === m.state ? "" : m.state,
                          )
                        }
                        className="w-full text-left bg-transparent border-0 p-0 cursor-pointer space-y-1"
                        title={`Highlight ${m.state}`}
                      >
                        <div className="flex items-baseline justify-between gap-3">
                          <span className="font-semibold" style={{ color: text }}>
                            {m.state}
                          </span>
                          <span className="tab-num text-xs" style={{ color: muted }}>
                            <strong className="font-semibold text-sm" style={{ color: text }}>
                              {m.activations.toLocaleString("en-US")}
                            </strong>
                            {sharePct > 0 ? ` · ${sharePct}%` : ""}
                          </span>
                        </div>
                        <div
                          className="h-1.5 rounded-sm overflow-hidden"
                          style={{ background: "rgba(20, 22, 15, 0.06)" }}
                          aria-hidden
                        >
                          <div
                            className="h-full rounded-sm"
                            style={{
                              width: `${barPct}%`,
                              background: isSelected
                                ? "#3f5c12"
                                : "rgba(20, 22, 15, 0.72)",
                            }}
                          />
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          ) : null}

          {token ? (
            <BuyerNextStepCard
              kind="program"
              token={token}
              brandName={brandDisplayName}
              accentHex={brandPrimary || "#14160f"}
            />
          ) : null}

          <p className="text-xs pt-2" style={{ color: muted }}>
            Compiled from approved activations on Spark by Ignite Productions. Figures update automatically as recaps are approved.
          </p>
        </main>
        </RecapDocument>
      </TenantBrandedRecap>

      {lightboxIdx !== null && lightboxItems.length > 0 ? (
        <PhotoLightbox
          photos={lightboxItems}
          index={lightboxIdx}
          onClose={() => setLightboxIdx(null)}
          onStep={setLightboxIdx}
          loop
        />
      ) : null}
    </PublicPaperAppearanceGuard>
  );
};

export default PublicProgram;
