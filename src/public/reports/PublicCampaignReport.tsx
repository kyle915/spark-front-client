import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "react-router";
import {
  ArrowDownToLine,
  Check,
  ChevronDown,
  Copy,
  Download,
  ImageDown,
  Link2,
  Printer,
} from "lucide-react";
import { apiOrigin } from "@/api/httpClient";
import { LAYER_PRIORITY, useDismissableLayer } from "@/hooks/useEscapeClose";
import CampaignReportView from "@/reports/CampaignReportView";
import type { CampaignReportData } from "@/reports/CampaignReportView";
import { buildCampaignFunnel } from "@/reports/campaignFunnel";
import {
  buildCampaignActivationsCsv,
  formatCampaignExecutiveBrief,
} from "@/reports/campaignReportBriefHelpers";
import {
  downloadCsvFile,
  sanitizeCsvFilename,
} from "@/public/pitch/pitchCsvExport";
import { BuyerNextStepCard } from "@/public/pitch/BuyerNextStepCard";
import PublicDeadLink from "@/public/PublicDeadLink";
import { PublicPaperAppearanceGuard } from "@/public/PublicPaperAppearanceGuard";
import { PublicShareHeader } from "@/public/shared/PublicShareHeader";
import { RecapDocument } from "@/recap/RecapDocument";
import { TenantBrandedRecap } from "@/recap/TenantBrandedRecap";
import type { CssVariablesMap } from "@/utils/tenantThemeConfig";
import {
  tenantLogoCandidates,
  tenantLogoPlate,
} from "@/layout/tenantLogo";
import { CopyMorphButton } from "@/motion/CopyMorphButton";
import {
  buildRecapPhotosZipFilename,
  downloadRecapPhotosZip,
} from "@/recap/recapPhotosZip";

/**
 * Public, no-login campaign report — /report/:token.
 *
 * The signed :token in the URL is the only auth (no login, no tenant
 * guard — registered alongside /c/:slug and /receipt-upload/:token). It
 * fetches the report from the no-auth REST surface the backend serves:
 *
 *   GET {API_ORIGIN}/api/public/report/<token>
 *     -> { report: { ...CampaignReport minus shareToken } }
 *     -> 400 (bad token) / 410 (expired) with { error, message }
 *
 *   {API_ORIGIN}/api/public/report/<token>/pdf  (application/pdf)
 *
 * Renders the SAME <CampaignReportView> the admin view uses, wrapped in
 * Spark's light studio paper shell (`PublicPaperAppearanceGuard` +
 * `RecapDocument page`). API_ORIGIN is derived from VITE_GRAPHQL_ENDPOINT,
 * exactly like CampaignUpload.tsx.
 */

type ApiError = { error: string; message: string };

type ReportBrand = {
  name?: string | null;
  logoUrl?: string | null;
  primary?: string | null;
  cssVariables?: CssVariablesMap | null;
};

// Same payload as CampaignReportData, plus optional tenant branding metadata.
type ReportPayload = CampaignReportData & {
  brand?: ReportBrand | null;
  brandLogoUrl?: string | null;
  brandPrimary?: string | null;
  cssVariables?: CssVariablesMap | null;
};

// Friendly copy for the documented backend error codes; falls back to the
// server message (or a generic line) for anything unmapped.
function errorCopy(status: number, code: string, serverMessage?: string): string {
  if (status === 410 || code === "expired" || code === "token_expired") {
    return "This report link has expired. Ask your Ignite contact for a fresh link.";
  }
  if (status === 400 || code === "invalid" || code === "bad_token" || code === "not_found") {
    return "This report link isn't valid. Double-check the link or ask for a new one.";
  }
  return serverMessage || "We couldn't load this report. Please try again.";
}

// Light studio paper shell for the public report surface (`RecapDocument page`
// locked to `data-spark-mode="light"` via `PublicPaperAppearanceGuard`).
const Shell: React.FC<{
  children: React.ReactNode;
  brandName?: string | null;
  brandLogoUrl?: string | null;
  brandLogoPlate?: "light" | "dark";
  brandCssVariables?: CssVariablesMap | null;
  brandPrimary?: string | null;
  status?: string | null;
  actions?: React.ReactNode;
}> = ({
  children,
  brandName,
  brandLogoUrl,
  brandLogoPlate,
  brandCssVariables,
  brandPrimary,
  status,
  actions,
}) => (
  <PublicPaperAppearanceGuard className="min-h-dvh">
    <div
      data-public-leavebehind="campaign-report"
      data-print-doc="campaign-report"
      className="min-h-dvh"
    >
      <TenantBrandedRecap
        cssVariables={brandCssVariables}
        primary={brandPrimary}
        className="min-h-dvh"
      >
        <RecapDocument
          page
          brandName={brandName}
          brandLogoUrl={brandLogoUrl}
          brandLogoPlate={brandLogoPlate}
          status={status}
          actions={actions}
        >
          <main
            className="recap-doc-body"
            style={{
              paddingBottom: "calc(2.5rem + env(safe-area-inset-bottom, 0px))",
            }}
          >
            {children}
          </main>
        </RecapDocument>
      </TenantBrandedRecap>
    </div>
  </PublicPaperAppearanceGuard>
);

type ReportSectionKey =
  | "overview"
  | "funnel"
  | "activations"
  | "photos"
  | "map"
  | "ambassadors"
  | "highlights";

interface ReportSectionJump {
  key: ReportSectionKey;
  id: string;
  label: string;
}

const REPORT_SECTION_IDS: Record<ReportSectionKey, string> = {
  overview: "campaign-report-overview",
  funnel: "campaign-report-funnel",
  activations: "campaign-report-activations",
  photos: "campaign-report-photos",
  map: "campaign-report-map",
  ambassadors: "campaign-report-ambassadors",
  highlights: "campaign-report-highlights",
};

function buildReportJumpSections(
  report: ReportPayload,
): ReportSectionJump[] {
  const items: ReportSectionJump[] = [
    { key: "overview", id: REPORT_SECTION_IDS.overview, label: "Overview" },
  ];
  if (buildCampaignFunnel(report.kpis).length > 1) {
    items.push({ key: "funnel", id: REPORT_SECTION_IDS.funnel, label: "Funnel" });
  }
  if (report.events.length > 0) {
    items.push({
      key: "activations",
      id: REPORT_SECTION_IDS.activations,
      label: "Activations",
    });
  }
  if (report.photos.length > 0) {
    items.push({ key: "photos", id: REPORT_SECTION_IDS.photos, label: "Photos" });
  }
  if (report.events.length > 0) {
    items.push({ key: "map", id: REPORT_SECTION_IDS.map, label: "Map" });
  }
  if (report.ambassadors.length > 0) {
    items.push({
      key: "ambassadors",
      id: REPORT_SECTION_IDS.ambassadors,
      label: "Team",
    });
  }
  if (report.highlights.length > 0) {
    items.push({
      key: "highlights",
      id: REPORT_SECTION_IDS.highlights,
      label: "Highlights",
    });
  }
  return items;
}

const PublicCampaignReport: React.FC = () => {
  const { token } = useParams<{ token: string }>();
  const origin = useMemo(apiOrigin, []);

  const endpoint = token
    ? `${origin}/api/public/report/${encodeURIComponent(token)}`
    : "";
  const pdfUrl = token
    ? `${origin}/api/public/report/${encodeURIComponent(token)}/pdf`
    : "";

  const [report, setReport] = useState<ReportPayload | null>(null);
  const [responseBrand, setResponseBrand] = useState<ReportBrand | null>(null);
  const [loadErr, setLoadErr] = useState<ApiError | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeSection, setActiveSection] =
    useState<ReportSectionKey>("overview");
  const reportBodyRef = useRef<HTMLDivElement | null>(null);
  const [mobileExportOpen, setMobileExportOpen] = useState(false);
  const [copiedMenuLink, setCopiedMenuLink] = useState(false);
  const [copiedMenuBrief, setCopiedMenuBrief] = useState(false);
  const menuLinkTimerRef = useRef<number | null>(null);
  const menuBriefTimerRef = useRef<number | null>(null);
  const mobileExportRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    return () => {
      if (menuLinkTimerRef.current != null) window.clearTimeout(menuLinkTimerRef.current);
      if (menuBriefTimerRef.current != null) window.clearTimeout(menuBriefTimerRef.current);
    };
  }, []);
  const [zipProgress, setZipProgress] = useState<{
    done: number;
    total: number;
  } | null>(null);

  useDismissableLayer(
    mobileExportOpen,
    () => setMobileExportOpen(false),
    mobileExportRef,
    { priority: LAYER_PRIORITY.MENU },
  );

  const jumpSections = useMemo(
    () => (report ? buildReportJumpSections(report) : []),
    [report],
  );

  useEffect(() => {
    if (
      typeof window === "undefined" ||
      typeof IntersectionObserver === "undefined" ||
      !report ||
      jumpSections.length <= 1
    ) {
      return;
    }
    const container = reportBodyRef.current;
    if (!container) return;
    const keyById = new Map<string, ReportSectionKey>(
      jumpSections.map((s) => [s.id, s.key]),
    );
    const targets = jumpSections
      .map((s) => container.querySelector<HTMLElement>(`#${s.id}`))
      .filter((el): el is HTMLElement => Boolean(el));
    if (targets.length === 0) return;

    const visibleMap = new Map<string, IntersectionObserverEntry>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const id = (entry.target as HTMLElement).id;
          if (!id) continue;
          if (entry.isIntersecting) {
            visibleMap.set(id, entry);
          } else {
            visibleMap.delete(id);
          }
        }
        if (visibleMap.size > 0) {
          const topmost = Array.from(visibleMap.values()).sort(
            (a, b) => a.boundingClientRect.top - b.boundingClientRect.top,
          )[0];
          const nextKey = keyById.get((topmost.target as HTMLElement).id);
          if (nextKey) setActiveSection(nextKey);
        }
      },
      { rootMargin: "-15% 0px -65% 0px", threshold: 0 },
    );
    targets.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [report, jumpSections]);

  const scrollToSection = useCallback((key: ReportSectionKey) => {
    setActiveSection(key);
    if (typeof window === "undefined") return;
    if (key === "overview") {
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    const container = reportBodyRef.current;
    if (!container) return;

    let target: HTMLElement | null = container.querySelector<HTMLElement>(
      `#${REPORT_SECTION_IDS[key]}`,
    );
    if (!target) {
      if (key === "funnel") {
        target = container.querySelector<HTMLElement>(
          'section[aria-label="Trial and conversion funnel"]',
        );
      } else if (key !== "photos") {
        const headingNeedle: Record<
          Exclude<ReportSectionKey, "overview" | "photos" | "funnel">,
          string
        > = {
          activations: "Activations in this report",
          map: "Activation map",
          ambassadors: "Brand ambassadors",
          highlights: "Shopper & field highlights",
        };
        const expected = headingNeedle[key];
        const heading = Array.from(container.querySelectorAll("h2")).find(
          (h) => h.textContent?.trim() === expected,
        );
        target =
          (heading?.closest("section") as HTMLElement | null) ?? heading ?? null;
      }
    }

    if (target) {
      const top =
        target.getBoundingClientRect().top + window.scrollY - 88;
      window.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
    }
  }, []);

  const handleDownloadPhotosZip = useCallback(async () => {
    if (!report || report.photos.length === 0 || zipProgress) return;
    setZipProgress({ done: 0, total: report.photos.length });
    try {
      const zipName = buildRecapPhotosZipFilename({
        brand: report.brandName,
        store: report.title,
        fallback: "campaign_report",
      });
      await downloadRecapPhotosZip(
        report.photos.map((p, idx) => ({
          url: p.url,
          prefix: p.caption || `${report.title || "photo"}_${idx + 1}`,
        })),
        zipName,
        {
          onProgress: (done, total) => setZipProgress({ done, total }),
        },
      );
    } finally {
      setZipProgress(null);
    }
  }, [report, zipProgress]);

  useEffect(() => {
    if (!endpoint) {
      setLoading(false);
      setLoadErr({ error: "invalid", message: errorCopy(400, "invalid") });
      return;
    }
    let cancelled = false;
    setLoading(true);
    fetch(endpoint)
      .then(async (res) => {
        const json = await res.json().catch(() => ({}));
        if (cancelled) return;
        if (!res.ok) {
          const code = (json as ApiError).error || "invalid";
          setLoadErr({
            error: code,
            message: errorCopy(res.status, code, (json as ApiError).message),
          });
          setReport(null);
          setResponseBrand(null);
        } else {
          const parsed = json as {
            report?: ReportPayload;
            brand?: ReportBrand | null;
          };
          const payload = parsed.report ?? null;
          if (payload) {
            setReport(payload);
            setResponseBrand(parsed.brand ?? null);
            setLoadErr(null);
          } else {
            setLoadErr({ error: "invalid", message: errorCopy(400, "invalid") });
          }
        }
      })
      .catch(() => {
        if (cancelled) return;
        setLoadErr({
          error: "network",
          message:
            "We couldn't reach the server. Check your connection and try again.",
        });
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [endpoint]);

  if (loading) {
    return (
      <Shell>
        <div
          className="space-y-6"
          aria-busy="true"
          aria-label="Loading campaign report"
        >
          <header className="px-1 pt-1 space-y-2.5">
            <div
              className="skeleton-block rounded-lg"
              style={{ height: 34, width: "min(64%, 420px)" }}
            />
            <div
              className="skeleton-block rounded-md"
              style={{ height: 14, width: "min(44%, 260px)" }}
            />
          </header>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[0, 1, 2, 3].map((i) => (
              <div
                key={i}
                className="rounded-xl p-4 space-y-2"
                style={{
                  background: "var(--recap-surface, #ffffff)",
                  border: "1px solid var(--recap-border, #e2e4d8)",
                }}
              >
                <div
                  className="skeleton-block rounded"
                  style={{ height: 11, width: 76 }}
                />
                <div
                  className="skeleton-block rounded"
                  style={{ height: 26, width: 64 }}
                />
              </div>
            ))}
          </div>
          <div
            className="skeleton-block w-full rounded-xl"
            style={{ height: 260 }}
          />
          <div className="grid grid-cols-1 lg:grid-cols-[1.3fr_1fr] gap-3">
            <div
              className="skeleton-block w-full rounded-xl"
              style={{ aspectRatio: "4 / 3", maxHeight: 340 }}
            />
            <div className="grid grid-cols-2 gap-3">
              {[0, 1, 2, 3].map((i) => (
                <div
                  key={i}
                  className="skeleton-block rounded-xl"
                  style={{ aspectRatio: "4 / 3" }}
                />
              ))}
            </div>
          </div>
        </div>
      </Shell>
    );
  }

  if (loadErr || !report) {
    return (
      <PublicPaperAppearanceGuard className="min-h-dvh">
        <PublicDeadLink
          eyebrow="Campaign report"
          title={
            loadErr?.error === "expired" || loadErr?.error === "token_expired"
              ? "This report link has expired."
              : "We couldn't open this report."
          }
          message={loadErr?.message ?? errorCopy(400, "invalid")}
        />
      </PublicPaperAppearanceGuard>
    );
  }

  const shareUrl = typeof window !== "undefined" ? window.location.href : "";
  const executiveBriefText = formatCampaignExecutiveBrief(report, {
    shareUrl: shareUrl || undefined,
  });
  const handleDownloadActivationsCsv = () => {
    const csv = buildCampaignActivationsCsv(report);
    downloadCsvFile(
      sanitizeCsvFilename(report.title || report.brandName, "activations"),
      csv,
    );
  };
  const brandCssVariables =
    report.brand?.cssVariables ??
    report.cssVariables ??
    responseBrand?.cssVariables ??
    null;
  const brandPrimary =
    report.brand?.primary ??
    report.brandPrimary ??
    responseBrand?.primary ??
    brandCssVariables?.["--color-primary"] ??
    null;
  const brandLogoUrl =
    report.brand?.logoUrl?.trim() ||
    report.brandLogoUrl?.trim() ||
    responseBrand?.logoUrl?.trim() ||
    (report.brandName
      ? (tenantLogoCandidates({ name: report.brandName })[0] ?? null)
      : null);
  const brandLogoPlate = report.brandName
    ? tenantLogoPlate({ name: report.brandName }, true)
    : "light";

  const renderJumpPills = (className: string) => (
    <nav
      aria-label="Report sections"
      data-no-print="true"
      className={`no-print print:hidden items-center gap-1 ${className}`}
    >
      {jumpSections.map((sec) => {
        const active = activeSection === sec.key;
        return (
          <button
            key={sec.key}
            type="button"
            onClick={() => scrollToSection(sec.key)}
            aria-current={active ? "location" : undefined}
            className="px-2.5 py-1 rounded-full text-xs font-medium transition cursor-pointer whitespace-nowrap"
            style={{
              background: active ? "#14160f" : "transparent",
              color: active ? "#f6f6f2" : "var(--recap-muted, #5c6154)",
              border: active
                ? "1px solid #14160f"
                : "1px solid var(--recap-border, #e2e4d8)",
            }}
          >
            {sec.label}
          </button>
        );
      })}
    </nav>
  );

  return (
    <Shell
      brandName={report.brandName}
      brandLogoUrl={brandLogoUrl}
      brandLogoPlate={brandLogoPlate}
      brandCssVariables={brandCssVariables}
      brandPrimary={brandPrimary}
      status="APPROVED"
      actions={
        <div
          role="region"
          aria-label="Campaign report summary bar"
          data-no-print="true"
          className="no-print print:hidden spark-leavebehind-toolbar flex items-center gap-2 flex-wrap"
        >
          {jumpSections.length > 1
            ? renderJumpPills("hidden xl:inline-flex mr-1")
            : null}
          <div className="hidden sm:inline-flex items-center gap-2 flex-wrap">
            <PublicShareHeader
              embedded
              ariaLabel="Campaign report share and print actions"
              shareUrl={shareUrl}
              showCopyLink
              showPrint
              extraActions={
                <>
                  <span data-testid="public-report-copy-brief-btn" className="inline-flex">
                    <CopyMorphButton
                      text={executiveBriefText}
                      label="Copy brief"
                      copiedLabel="Brief copied"
                      title="Copy a plain-text executive summary of KPIs, rebates, and highlights"
                      className="px-3 py-1.5 rounded-lg text-xs font-semibold"
                      style={{
                        border: "1px solid var(--recap-border, #e2e4d8)",
                        background: "transparent",
                        color: "var(--recap-text, #14160f)",
                      }}
                    />
                  </span>
                  {report.events.length > 0 ? (
                    <button
                      type="button"
                      data-testid="public-report-activations-csv-btn"
                      onClick={handleDownloadActivationsCsv}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-[transform,opacity] duration-200 hover:opacity-90 active:scale-[0.98] cursor-pointer"
                      style={{
                        border: "1px solid var(--recap-border, #e2e4d8)",
                        background: "transparent",
                        color: "var(--recap-text, #14160f)",
                        transitionTimingFunction: "cubic-bezier(0.32, 0.72, 0, 1)",
                      }}
                      title="Download activations table as CSV"
                    >
                      <Download size={13} strokeWidth={1.6} aria-hidden />
                      <span>Activations CSV</span>
                    </button>
                  ) : null}
                  {report.photos.length > 0 ? (
                    <button
                      type="button"
                      disabled={Boolean(zipProgress)}
                      onClick={() => void handleDownloadPhotosZip()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-[transform,opacity] duration-200 hover:opacity-90 active:scale-[0.98] cursor-pointer disabled:opacity-60"
                      style={{
                        border: "1px solid var(--recap-border, #e2e4d8)",
                        background: "transparent",
                        color: "var(--recap-text, #14160f)",
                        transitionTimingFunction: "cubic-bezier(0.32, 0.72, 0, 1)",
                      }}
                      title="Download field photos in this report as a .zip archive"
                    >
                      <ImageDown size={13} strokeWidth={1.6} aria-hidden />
                      <span>
                        {zipProgress
                          ? `Zipping ${zipProgress.done}/${zipProgress.total}…`
                          : `Photos .zip (${report.photos.length})`}
                      </span>
                    </button>
                  ) : null}
                </>
              }
            />
          </div>

          <div ref={mobileExportRef} className="relative sm:hidden">
            <button
              type="button"
              data-testid="public-report-mobile-export-btn"
              aria-haspopup="menu"
              aria-expanded={mobileExportOpen}
              onClick={() => setMobileExportOpen((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
              style={{
                border: "1px solid var(--recap-border, #e2e4d8)",
                background: "#ffffff",
                color: "var(--recap-text, #14160f)",
              }}
            >
              <Download size={13} strokeWidth={1.7} aria-hidden />
              <span>Export</span>
              <ChevronDown
                size={12}
                strokeWidth={2}
                className={`transition-transform duration-150 ${mobileExportOpen ? "rotate-180" : ""}`}
                aria-hidden
              />
            </button>
            {mobileExportOpen ? (
              <div
                role="menu"
                aria-label="Export report actions"
                data-testid="public-report-mobile-export-menu"
                className="absolute right-0 mt-1.5 w-52 rounded-xl p-1.5 z-30 space-y-0.5"
                style={{
                  background: "#ffffff",
                  border: "1px solid var(--recap-border, #e2e4d8)",
                  boxShadow: "0 12px 28px rgba(20, 22, 15, 0.12)",
                }}
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMobileExportOpen(false);
                    if (shareUrl && typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
                      void navigator.clipboard.writeText(shareUrl).then(() => {
                        setCopiedMenuLink(true);
                        if (menuLinkTimerRef.current != null) window.clearTimeout(menuLinkTimerRef.current);
                        menuLinkTimerRef.current = window.setTimeout(() => setCopiedMenuLink(false), 1800);
                      }).catch(() => {});
                    }
                  }}
                  className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-left hover:bg-spark-bg cursor-pointer"
                  style={{ color: "var(--recap-text, #14160f)" }}
                >
                  {copiedMenuLink ? (
                    <Check size={13} strokeWidth={1.75} aria-hidden />
                  ) : (
                    <Link2 size={13} strokeWidth={1.7} aria-hidden />
                  )}
                  <span>{copiedMenuLink ? "Copied" : "Copy link"}</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMobileExportOpen(false);
                    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
                      void navigator.clipboard.writeText(executiveBriefText).then(() => {
                        setCopiedMenuBrief(true);
                        if (menuBriefTimerRef.current != null) window.clearTimeout(menuBriefTimerRef.current);
                        menuBriefTimerRef.current = window.setTimeout(() => setCopiedMenuBrief(false), 1800);
                      }).catch(() => {});
                    }
                  }}
                  className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-left hover:bg-spark-bg cursor-pointer"
                  style={{ color: "var(--recap-text, #14160f)" }}
                >
                  {copiedMenuBrief ? (
                    <Check size={13} strokeWidth={1.75} aria-hidden />
                  ) : (
                    <Copy size={13} strokeWidth={1.7} aria-hidden />
                  )}
                  <span>{copiedMenuBrief ? "Brief copied" : "Copy brief"}</span>
                </button>
                {report.events.length > 0 ? (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMobileExportOpen(false);
                      handleDownloadActivationsCsv();
                    }}
                    className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-left hover:bg-spark-bg cursor-pointer"
                    style={{ color: "var(--recap-text, #14160f)" }}
                  >
                    <Download size={13} strokeWidth={1.7} aria-hidden />
                    <span>Activations CSV</span>
                  </button>
                ) : null}
                {report.photos.length > 0 ? (
                  <button
                    type="button"
                    role="menuitem"
                    disabled={Boolean(zipProgress)}
                    onClick={() => {
                      setMobileExportOpen(false);
                      void handleDownloadPhotosZip();
                    }}
                    className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-left hover:bg-spark-bg cursor-pointer disabled:opacity-60"
                    style={{ color: "var(--recap-text, #14160f)" }}
                  >
                    <ImageDown size={13} strokeWidth={1.7} aria-hidden />
                    <span>
                      {zipProgress
                        ? `Zipping ${zipProgress.done}/${zipProgress.total}…`
                        : `Photos .zip (${report.photos.length})`}
                    </span>
                  </button>
                ) : null}
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMobileExportOpen(false);
                    window.print();
                  }}
                  className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-left hover:bg-spark-bg cursor-pointer"
                  style={{ color: "var(--recap-text, #14160f)" }}
                >
                  <Printer size={13} strokeWidth={1.7} aria-hidden />
                  <span>Print</span>
                </button>
              </div>
            ) : null}
          </div>

          <a
            href={pdfUrl}
            target="_blank"
            rel="noreferrer"
            className="group inline-flex items-center gap-2 pl-3.5 pr-1.5 py-1 rounded-lg text-xs font-semibold transition-[transform,opacity] duration-200 hover:opacity-95 active:scale-[0.98]"
            style={{
              background: "#14160f",
              color: "#f6f6f2",
              textDecoration: "none",
              transitionTimingFunction: "cubic-bezier(0.32, 0.72, 0, 1)",
            }}
            title="Download this report as a PDF"
          >
            <span>Download PDF</span>
            <span
              className="inline-flex items-center justify-center w-6 h-6 rounded-md transition-transform duration-200 group-hover:translate-y-0.5"
              style={{ background: "rgba(255, 255, 255, 0.14)" }}
              aria-hidden
            >
              <ArrowDownToLine size={12} strokeWidth={1.6} />
            </span>
          </a>
        </div>
      }
    >
      {jumpSections.length > 1
        ? renderJumpPills("flex xl:hidden sticky top-14 z-20 overflow-x-auto py-2.5 -mt-1 mb-2 bg-spark-bg/95 backdrop-blur-sm")
        : null}
      <div ref={reportBodyRef}>
        <CampaignReportView report={report} />
      </div>
      {token ? (
        <div className="mt-6">
          <BuyerNextStepCard
            kind="report"
            token={token}
            brandName={report.brandName || "Brand"}
            accentHex={brandPrimary || "#14160f"}
          />
        </div>
      ) : null}
    </Shell>
  );
};

export default PublicCampaignReport;
