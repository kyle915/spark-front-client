import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams } from "react-router";
import CampaignReportView from "@/reports/CampaignReportView";
import type { CampaignReportData } from "@/reports/CampaignReportView";
import { computeCampaignConversionPct } from "@/reports/campaignFunnel";
import PublicDeadLink from "@/public/PublicDeadLink";
import { RecapDocument } from "@/recap/RecapDocument";
import { TenantBrandedRecap } from "@/recap/TenantBrandedRecap";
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
 * standalone spark-v2 dark chrome (the admin shell normally applies the
 * theme; a public page must set it itself). API_ORIGIN is derived from
 * VITE_GRAPHQL_ENDPOINT, exactly like CampaignUpload.tsx.
 */

type ApiError = { error: string; message: string };

// Same payload as CampaignReportData, but the public REST shape carries no
// shareToken (the token is already in the URL).
type ReportPayload = CampaignReportData;

function apiOrigin(): string {
  const graphql = import.meta.env.VITE_GRAPHQL_ENDPOINT as string | undefined;
  if (!graphql) return "";
  try {
    return new URL(graphql).origin;
  } catch {
    return "";
  }
}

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

// Standalone dark chrome for the public surface — mirrors the public form
// layout's near-black background + Spark mark, but self-contained.
const Shell: React.FC<{
  children: React.ReactNode;
  brandName?: string | null;
  brandLogoUrl?: string | null;
  brandLogoPlate?: "light" | "dark";
  status?: string | null;
  actions?: React.ReactNode;
}> = ({
  children,
  brandName,
  brandLogoUrl,
  brandLogoPlate,
  status,
  actions,
}) => (
  <TenantBrandedRecap className="min-h-dvh">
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
);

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
  const [loadErr, setLoadErr] = useState<ApiError | null>(null);
  const [loading, setLoading] = useState(true);
  const [scrolled, setScrolled] = useState(false);
  const [zipProgress, setZipProgress] = useState<{
    done: number;
    total: number;
  } | null>(null);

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
    const onScroll = () => setScrolled(window.scrollY > 240);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // Public pages own their theme: force spark-v2 so the brand tokens
  // resolve even when the visitor has never set a theme (no admin shell to
  // apply it). Restore whatever was there on unmount.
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
        } else {
          const payload = (json as { report?: ReportPayload }).report ?? null;
          if (payload) {
            setReport(payload);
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
      <PublicDeadLink
        eyebrow="Campaign report"
        title={
          loadErr?.error === "expired" || loadErr?.error === "token_expired"
            ? "This report link has expired."
            : "We couldn't open this report."
        }
        message={loadErr?.message ?? errorCopy(400, "invalid")}
      />
    );
  }

  const shareUrl = typeof window !== "undefined" ? window.location.href : "";
  const convPct = computeCampaignConversionPct(report.kpis);
  const brandLogoUrl = report.brandName
    ? (tenantLogoCandidates({ name: report.brandName })[0] ?? null)
    : null;
  const brandLogoPlate = report.brandName
    ? tenantLogoPlate({ name: report.brandName }, true)
    : "light";

  return (
    <>
      {scrolled ? (
        <div
          role="region"
          aria-label="Campaign report summary bar"
          className="fixed top-0 inset-x-0 z-40 px-4 py-2.5 transition-all"
          style={{
            background: "rgba(246, 246, 242, 0.92)",
            backdropFilter: "saturate(160%) blur(14px)",
            WebkitBackdropFilter: "saturate(160%) blur(14px)",
            borderBottom: "1px solid var(--recap-border, #e2e4d8)",
            color: "var(--recap-text, #14160f)",
          }}
        >
          <div className="max-w-6xl mx-auto flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              {brandLogoUrl ? (
                <img
                  src={brandLogoUrl}
                  alt={report.brandName || "Brand"}
                  onError={(e) => {
                    e.currentTarget.style.display = "none";
                  }}
                  className="h-6 w-auto max-w-[6.5rem] object-contain rounded shrink-0"
                  style={
                    brandLogoPlate === "dark"
                      ? { background: "#0A0B0D", padding: "3px 6px" }
                      : undefined
                  }
                />
              ) : null}
              <div className="min-w-0">
                <p className="text-xs font-semibold truncate">
                  {report.brandName && !brandLogoUrl
                    ? `${report.brandName} · `
                    : ""}
                  {report.title}
                </p>
                {report.dateRange ? (
                  <p
                    className="text-[11px] truncate"
                    style={{ color: "var(--recap-muted, #5c6154)" }}
                  >
                    {report.dateRange}
                  </p>
                ) : null}
              </div>
            </div>
            <div className="hidden md:flex items-center gap-4 tab-num text-xs">
              <div className="flex items-baseline gap-1.5">
                <span style={{ color: "var(--recap-muted, #5c6154)" }}>Events</span>
                <span className="font-semibold">
                  {report.kpis.events.toLocaleString()}
                </span>
              </div>
              <div className="flex items-baseline gap-1.5">
                <span style={{ color: "var(--recap-muted, #5c6154)" }}>Sampled</span>
                <span className="font-semibold">
                  {report.kpis.samplesDistributed.toLocaleString()}
                </span>
              </div>
              <div className="flex items-baseline gap-1.5">
                <span style={{ color: "var(--recap-muted, #5c6154)" }}>Sold</span>
                <span className="font-semibold">
                  {report.kpis.productsSold.toLocaleString()}
                </span>
              </div>
              {convPct ? (
                <div className="flex items-baseline gap-1.5">
                  <span style={{ color: "var(--recap-muted, #5c6154)" }}>Conv</span>
                  <span className="font-semibold">{convPct}</span>
                </div>
              ) : null}
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <CopyMorphButton
                text={shareUrl}
                label="Copy link"
                copiedLabel="Copied"
                className="hidden sm:inline-flex px-3 py-1.5 rounded-lg text-xs font-semibold"
                style={{
                  border: "1px solid var(--recap-border, #e2e4d8)",
                  background: "transparent",
                  color: "var(--recap-text, #14160f)",
                }}
              />
              {report.photos.length > 0 ? (
                <button
                  type="button"
                  disabled={Boolean(zipProgress)}
                  onClick={() => void handleDownloadPhotosZip()}
                  className="px-3 py-1.5 rounded-lg text-xs font-semibold transition hover:opacity-90 cursor-pointer disabled:opacity-60"
                  style={{
                    border: "1px solid var(--recap-border, #e2e4d8)",
                    background: "#ffffff",
                    color: "var(--recap-text, #14160f)",
                  }}
                >
                  {zipProgress
                    ? `Zipping ${zipProgress.done}/${zipProgress.total}…`
                    : `↓ Photos .zip (${report.photos.length})`}
                </button>
              ) : null}
              <a
                href={pdfUrl}
                target="_blank"
                rel="noreferrer"
                className="px-3 py-1.5 rounded-lg text-xs font-semibold transition hover:opacity-90"
                style={{
                  background: "#14160f",
                  color: "#f6f6f2",
                  textDecoration: "none",
                }}
              >
                ↓ PDF
              </a>
            </div>
          </div>
        </div>
      ) : null}
      <Shell
        brandName={report.brandName}
        brandLogoUrl={brandLogoUrl}
        brandLogoPlate={brandLogoPlate}
        status="APPROVED"
        actions={
          <div className="flex items-center gap-2">
            <CopyMorphButton
              text={shareUrl}
              label="Copy link"
              copiedLabel="Copied"
              className="px-3 py-2 rounded-lg text-xs font-semibold"
              style={{
                border: "1px solid var(--recap-border, #e2e4d8)",
                background: "transparent",
                color: "var(--recap-text, #14160f)",
              }}
            />
            {report.photos.length > 0 ? (
              <button
                type="button"
                disabled={Boolean(zipProgress)}
                onClick={() => void handleDownloadPhotosZip()}
                className="px-3 py-2 rounded-lg text-xs font-semibold transition hover:opacity-90 cursor-pointer disabled:opacity-60"
                style={{
                  border: "1px solid var(--recap-border, #e2e4d8)",
                  background: "transparent",
                  color: "var(--recap-text, #14160f)",
                }}
                title="Download field photos in this report as a .zip archive"
              >
                {zipProgress
                  ? `Zipping ${zipProgress.done}/${zipProgress.total}…`
                  : `↓ Photos .zip (${report.photos.length})`}
              </button>
            ) : null}
            <a
              href={pdfUrl}
              target="_blank"
              rel="noreferrer"
              className="px-3.5 py-2 rounded-lg text-xs font-semibold transition hover:opacity-90"
              style={{
                background: "#14160f",
                color: "#f6f6f2",
                textDecoration: "none",
              }}
              title="Download this report as a PDF"
            >
              ↓ Download PDF
            </a>
          </div>
        }
      >
        <CampaignReportView report={report} />
      </Shell>
    </>
  );
};

export default PublicCampaignReport;
