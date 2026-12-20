import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "react-router";
import {
  CalendarPlus,
  Check,
  Copy,
  FileSpreadsheet,
  Images,
  Link2,
  MoreHorizontal,
  Printer,
} from "lucide-react";
import { apiOrigin } from "@/api/httpClient";
import { LAYER_PRIORITY, useDismissableLayer } from "@/hooks/useEscapeClose";
import {
  RecapClientSignoff,
  type SignoffStatus,
} from "@/recap/RecapClientSignoff";
import { TenantBrandedRecap } from "@/recap/TenantBrandedRecap";
import { recapBrandBtn } from "@/recap/recapBrandStyle";
import { RecapDocument } from "@/recap/RecapDocument";
import {
  tenantLogoCandidates,
  tenantLogoPlate,
} from "@/layout/tenantLogo";
import { RecapKpiStrip } from "@/recap/RecapDetailShell";
import { RecapShareFieldSections } from "@/recap/RecapFieldRows";
import { BuyerNextStepCard } from "@/public/pitch/BuyerNextStepCard";
import PublicDeadLink from "@/public/PublicDeadLink";
import { PublicPaperAppearanceGuard } from "@/public/PublicPaperAppearanceGuard";
import { formatMetaDate } from "@/public/program/PublicProgram";
import { PublicShareHeader } from "@/public/shared/PublicShareHeader";
import {
  SharedPhotoGallerySheet,
  type SharedPhotoGalleryItem,
} from "@/public/SharedPhotoGallerySheet";
import { RecapComments } from "./RecapComments";
import type { RecapCommentItem } from "./recapCommentValidation";
import { PhotoLightbox } from "@/shared/PhotoLightbox";
import { RecapVideoPlayer } from "@/shared/RecapVideoPlayer";
import { DownloadRingButton } from "@/motion/FeedbackActionButton";
import {
  buildRecapPhotosZipFilename,
  downloadRecapPhotosZip,
} from "@/recap/recapPhotosZip";
import {
  downloadCsvFile,
  escapeCsvCell,
  sanitizeCsvFilename,
} from "@/public/pitch/pitchCsvExport";
import { buildRepeatDemoHref } from "@/recap/repeatDemoUrl";
import { formatClientSafeRecapTitle } from "@/recap/clientRecapTitle";
import RecapPhotoImg from "@/recap/RecapPhotoImg";
import { recapFileKind, recapVideoPlayUrl } from "@/utils/recapFileUrl";
import type { CssVariablesMap } from "@/utils/tenantThemeConfig";

/**
 * Public, no-login recap — /r/:token.
 * Tenant-branded, photo-first leave-behind. Admin chrome is not mounted.
 */

type ApiError = { error: string; message: string };

/**
 * Compact floating Slite-style bottom pill docked at the viewport edge for
 * client sign-off on shared public recaps (mirrors PublicApproveDock).
 */
export const PublicRecapSignoffDock: React.FC<{
  onSignOff: () => void;
  onGreat?: () => void;
  onFeedback?: () => void;
  busy?: boolean;
}> = ({ onSignOff, onGreat, onFeedback, busy }) => (
  <div
    role="region"
    aria-label="Recap review actions"
    className="no-print print:hidden fixed bottom-[calc(1rem+env(safe-area-inset-bottom,0px))] inset-x-4 z-30 mx-auto max-w-md rounded-xl sm:rounded-full px-4 py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 sm:gap-2.5"
    style={{
      background: "#ffffff",
      border: "1px solid #dcddd5",
      boxShadow:
        "0 10px 28px rgba(20, 22, 15, 0.10), 0 1px 3px rgba(20, 22, 15, 0.05)",
    }}
  >
    <span
      className="text-xs font-medium text-center sm:text-left sm:truncate"
      style={{ color: "rgba(20, 22, 15, 0.72)" }}
    >
      {onGreat ? "How does this recap look?" : "Ready to sign off on this activation?"}
    </span>
    {onGreat && onFeedback ? (
      <div className="flex items-center justify-center sm:justify-end gap-1.5 shrink-0 flex-wrap">
        <button
          type="button"
          disabled={busy}
          onClick={onGreat}
          className="px-3.5 py-1.5 rounded-full text-xs font-semibold cursor-pointer transition hover:opacity-90 disabled:opacity-50"
          style={recapBrandBtn()}
        >
          {busy ? "Saving…" : "This is great"}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={onFeedback}
          className="px-3 py-1.5 rounded-full text-xs font-semibold cursor-pointer transition hover:opacity-85 disabled:opacity-50"
          style={{
            background: "transparent",
            border: "1px solid #d5d7ce",
            color: "#14160f",
          }}
        >
          Leave feedback
        </button>
      </div>
    ) : (
      <button
        type="button"
        onClick={onSignOff}
        className="w-full sm:w-auto px-3.5 py-1.5 rounded-full text-xs font-semibold cursor-pointer transition hover:opacity-90 shrink-0"
        style={recapBrandBtn()}
      >
        Sign off
      </button>
    )}
  </div>
);

function readSignoffIntent(): "great" | "feedback" | null {
  if (typeof window === "undefined") return null;
  const val = new URLSearchParams(window.location.search).get("signoff");
  if (val === "great" || val === "feedback") return val;
  return null;
}

function isLikelyAutomatedPreview(): boolean {
  if (typeof navigator === "undefined") return true;
  if (navigator.webdriver) return true;
  return /HeadlessChrome|PhantomJS|bot|crawler|spider|preview|scanner|Proofpoint|Mimecast|Barracuda|SafeLinks/i.test(
    navigator.userAgent || "",
  );
}

type PublicKpi = { label: string; value: number | null };
type PublicSample = { name: string | null; quantity: number | null };
type PublicField = {
  section: string;
  name: string;
  value: string | null;
  imageUrl: string | null;
};
type PublicPhoto = {
  url: string;
  rawUrl?: string | null;
  name: string | null;
  category: string;
};
type PublicBrand = {
  name: string | null;
  logoUrl?: string | null;
  colorScheme: string | null;
  primary: string | null;
  cssVariables: CssVariablesMap | null;
  requestUrlName?: string | null;
  tenantSlug?: string | null;
};
type PublicSignoff = {
  status: SignoffStatus | string;
  comment: string;
  at: string | null;
  resolutionNote?: string | null;
  resolvedAt?: string | null;
  resolvedBy?: string | null;
};
type PublicRecapPayload = {
  kind: "legacy" | "custom";
  name: string;
  date: string | null;
  retailer: string | null;
  venue: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  approved: boolean;
  ambassadorName: string | null;
  templateName: string | null;
  kpis: PublicKpi[];
  samples: PublicSample[];
  fields: PublicField[];
  photos: PublicPhoto[];
  brand?: PublicBrand | null;
  clientSignoff?: PublicSignoff | null;
  comments?: RecapCommentItem[];
  sharedAt?: string | null;
  viewCount?: number | null;
  lastViewedAt?: string | null;
};

function errorCopy(status: number, code: string, serverMessage?: string): string {
  if (status === 410 || code === "expired" || code === "token_expired") {
    return "This recap link has expired. Ask your Ignite contact for a fresh link.";
  }
  if (
    status === 400 ||
    code === "invalid" ||
    code === "bad_token" ||
    code === "not_found"
  ) {
    return "This recap link isn't valid. Double-check the link or ask for a new one.";
  }
  return serverMessage || "We couldn't load this recap. Please try again.";
}

const fmtNum = (v: number | null | undefined) =>
  typeof v === "number" ? v.toLocaleString() : "—";

const SKU_FIELD_NAME_RE =
  /\b(?:sku|skus|product|products|flavor|flavors|varieties|items sampled)\b/i;
const NON_SKU_VALUE_RE = /^(?:yes|no|n\/a|none|null|true|false|\d+(?:\.\d+)?)$/i;

function extractTopRecapSkuNames(recap: PublicRecapPayload): string[] {
  const fromSamples = [...(recap.samples ?? [])]
    .sort((a, b) => Number(b.quantity ?? 0) - Number(a.quantity ?? 0))
    .map((s) => (s.name || "").trim())
    .filter(Boolean);
  const seen = new Set<string>();
  const out: string[] = [];
  for (const name of fromSamples) {
    const k = name.toLowerCase();
    if (!seen.has(k)) {
      seen.add(k);
      out.push(name);
    }
    if (out.length >= 5) return out;
  }
  if (out.length === 0) {
    for (const field of recap.fields ?? []) {
      if (!field.value || !SKU_FIELD_NAME_RE.test(field.name || "")) continue;
      for (const part of field.value.split(/[,;\n]+/)) {
        const clean = part.trim();
        if (!clean || clean.length < 2 || NON_SKU_VALUE_RE.test(clean)) continue;
        const k = clean.toLowerCase();
        if (!seen.has(k)) {
          seen.add(k);
          out.push(clean);
        }
        if (out.length >= 5) return out;
      }
    }
  }
  return out;
}

const fmtDate = (raw: string | null | undefined) => {
  if (!raw) return "—";
  return (
    formatMetaDate(raw, {
      weekday: "short",
      month: "short",
      day: "numeric",
      year: "numeric",
    }) || raw
  );
};

const PublicRecap: React.FC = () => {
  const { token } = useParams<{ token: string }>();
  const origin = useMemo(apiOrigin, []);
  const endpoint = token
    ? `${origin}/api/public/recap/${encodeURIComponent(token)}`
    : "";
  const pdfUrl = token
    ? `${origin}/api/public/recap/${encodeURIComponent(token)}/pdf`
    : "";
  const signoffUrl = token
    ? `${origin}/api/public/recap/${encodeURIComponent(token)}/signoff`
    : "";
  const commentsUrl = token
    ? `${origin}/api/public/recap/${encodeURIComponent(token)}/comments`
    : "";

  const [recap, setRecap] = useState<PublicRecapPayload | null>(null);
  const [loadErr, setLoadErr] = useState<ApiError | null>(null);
  const [loading, setLoading] = useState(true);
  const [signoffBusy, setSignoffBusy] = useState(false);
  const [signoffError, setSignoffError] = useState<string | null>(null);
  const [feedbackTrigger, setFeedbackTrigger] = useState<number>(() =>
    readSignoffIntent() === "feedback" ? 1 : 0,
  );
  const pendingIntentRef = useRef<"great" | "feedback" | null>(
    readSignoffIntent(),
  );
  const [commentBusy, setCommentBusy] = useState(false);
  const [commentError, setCommentError] = useState<string | null>(null);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [zipBusy, setZipBusy] = useState(false);
  const [photoCategory, setPhotoCategory] = useState<string>("all");
  const [galleryOpen, setGalleryOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [copiedMenuLink, setCopiedMenuLink] = useState(false);
  const [copiedMenuBrief, setCopiedMenuBrief] = useState(false);
  const menuLinkTimerRef = useRef<number | null>(null);
  const menuBriefTimerRef = useRef<number | null>(null);
  const moreContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    return () => {
      if (menuLinkTimerRef.current != null) window.clearTimeout(menuLinkTimerRef.current);
      if (menuBriefTimerRef.current != null) window.clearTimeout(menuBriefTimerRef.current);
    };
  }, []);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [playingVideo, setPlayingVideo] = useState<{
    url: string;
    name: string | null;
  } | null>(null);

  useDismissableLayer(moreOpen, () => setMoreOpen(false), moreContainerRef, {
    priority: LAYER_PRIORITY.MENU,
  });

  useEffect(() => {
    setPhotoCategory("all");
    setGalleryOpen(false);
    setMoreOpen(false);
    setLightboxIndex(null);
  }, [endpoint]);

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
          setRecap(null);
        } else {
          const payload = (json as { recap?: PublicRecapPayload }).recap ?? null;
          if (payload) {
            setRecap(payload);
            setLoadErr(null);
            // Fire-and-forget view analytics — optional token tracking.
            if (!isLikelyAutomatedPreview()) {
              fetch(`${endpoint}/view`, { method: "POST" }).catch(() => {});
            }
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

  const brand = recap?.brand;
  const brandName = brand?.name || "Spark";

  const submitSignoff = useCallback(
    async (status: "looks_good" | "has_feedback", comment: string) => {
      if (!signoffUrl) return;
      setSignoffBusy(true);
      setSignoffError(null);
      try {
        const res = await fetch(signoffUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status, comment }),
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) {
          setSignoffError(
            (json as ApiError).message || "Couldn't save your sign-off.",
          );
          return;
        }
        const payload = (json as { recap?: PublicRecapPayload }).recap;
        if (payload) setRecap(payload);
      } catch {
        setSignoffError("Couldn't reach Spark right now — please try again.");
      } finally {
        setSignoffBusy(false);
      }
    },
    [signoffUrl],
  );

  useEffect(() => {
    if (loading || !recap) return;
    const intent = pendingIntentRef.current;
    if (!intent) return;
    pendingIntentRef.current = null;

    if (typeof window !== "undefined") {
      try {
        const url = new URL(window.location.href);
        if (url.searchParams.has("signoff")) {
          url.searchParams.delete("signoff");
          window.history.replaceState(
            window.history.state,
            "",
            `${url.pathname}${url.search}${url.hash}`,
          );
        }
      } catch {
        // Ignore history restrictions in sandboxed environments.
      }
      window.requestAnimationFrame(() => {
        document
          .getElementById("public-recap-signoff")
          ?.scrollIntoView({ behavior: "smooth", block: "center" });
      });
    }

    if (
      intent === "great" &&
      !recap.clientSignoff?.status &&
      !isLikelyAutomatedPreview()
    ) {
      const fireGreat = () => {
        void submitSignoff("looks_good", "");
      };
      if (
        typeof document === "undefined" ||
        document.visibilityState === "visible"
      ) {
        fireGreat();
      } else {
        const onVisible = () => {
          if (document.visibilityState === "visible") {
            document.removeEventListener("visibilitychange", onVisible);
            fireGreat();
          }
        };
        document.addEventListener("visibilitychange", onVisible);
        return () => document.removeEventListener("visibilitychange", onVisible);
      }
    }
    return undefined;
  }, [loading, recap, submitSignoff]);

  const submitComment = async (input: {
    authorName: string;
    authorEmail: string;
    body: string;
  }): Promise<boolean> => {
    if (!commentsUrl) return false;
    setCommentBusy(true);
    setCommentError(null);
    try {
      const res = await fetch(commentsUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setCommentError(
          (json as ApiError).message || "Couldn't post your comment.",
        );
        return false;
      }
      const payload = (json as { recap?: PublicRecapPayload }).recap;
      if (payload) setRecap(payload);
      return true;
    } catch {
      setCommentError("We couldn't post your comment. Check your connection and try again.");
      return false;
    } finally {
      setCommentBusy(false);
    }
  };

  const triggerPdfDownload = () => {
    if (!pdfUrl) return;
    setPdfBusy(true);
    window.open(pdfUrl, "_blank", "noopener,noreferrer");
    window.setTimeout(() => setPdfBusy(false), 750);
  };

  const scrollToSignoff = () => {
    const el = document.getElementById("public-recap-signoff");
    el?.scrollIntoView({ behavior: "smooth", block: "center" });
  };

  const handleDownloadPhotosZip = useCallback(async () => {
    if (!recap || zipBusy) return;
    const recapPhotos = (recap.photos ?? []).filter(
      (p) => recapFileKind(p.url) !== "video" && recapFileKind(p.url) !== "pdf",
    );
    if (recapPhotos.length === 0) return;
    setZipBusy(true);
    try {
      const cleanName =
        formatClientSafeRecapTitle(recap.name, {
          brandName: recap.brand?.name ?? null,
          retailerName: recap.retailer,
          locationLabel: recap.venue || recap.address,
        }) || recap.name;
      const zipName = buildRecapPhotosZipFilename({
        brand: recap.brand?.name,
        store: recap.venue || recap.retailer || cleanName,
        date: recap.date,
        fallback: cleanName,
      });
      await downloadRecapPhotosZip(
        recapPhotos.map((p) => ({
          url: p.url,
          fallbackUrl: p.rawUrl ?? undefined,
          name: p.name,
        })),
        zipName,
      );
    } finally {
      setZipBusy(false);
    }
  }, [recap, zipBusy]);

  const brandLogoUrl =
    brand?.logoUrl?.trim() ||
    (brandName !== "Spark"
      ? (tenantLogoCandidates({ name: brandName })[0] ?? null)
      : null);
  const brandLogoPlate =
    brandName !== "Spark"
      ? tenantLogoPlate({ name: brandName }, true)
      : "light";

  const showSignoffDock = Boolean(recap && !recap.clientSignoff?.status);

  const shell = (children: React.ReactNode, actions?: React.ReactNode) => (
    <PublicPaperAppearanceGuard className="min-h-[100dvh]">
      <TenantBrandedRecap
        cssVariables={brand?.cssVariables}
        primary={brand?.primary}
        className="min-h-[100dvh]"
      >
        <RecapDocument
          page
          status={recap ? (recap.approved ? "APPROVED" : "DRAFT") : null}
          brandName={brandName !== "Spark" ? brandName : null}
          brandLogoUrl={brandLogoUrl}
          brandLogoPlate={brandLogoPlate}
          actions={actions}
        >
          <main
            className={`recap-doc-body ${
              showSignoffDock
                ? "pb-[calc(7.5rem+env(safe-area-inset-bottom,0px))] sm:pb-[calc(5.5rem+env(safe-area-inset-bottom,0px))]"
                : "pb-[calc(2.5rem+env(safe-area-inset-bottom,0px))]"
            }`}
          >
            {children}
          </main>
        </RecapDocument>
      </TenantBrandedRecap>
    </PublicPaperAppearanceGuard>
  );

  if (loading) {
    return shell(
      <div className="space-y-6" aria-busy="true" aria-label="Loading recap">
        <header className="px-1 pt-1 space-y-2.5">
          <div
            className="skeleton-block rounded-lg"
            style={{ height: 34, width: "min(68%, 420px)" }}
          />
          <div
            className="skeleton-block rounded-md"
            style={{ height: 14, width: "min(48%, 280px)" }}
          />
        </header>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {[0, 1, 2, 3].map((i) => (
            <div
              key={i}
              className="rounded-xl p-4 space-y-2"
              style={{ border: "1px solid var(--recap-border, #e2e4d8)" }}
            >
              <div className="skeleton-block rounded" style={{ height: 11, width: 72 }} />
              <div className="skeleton-block rounded" style={{ height: 26, width: 56 }} />
            </div>
          ))}
        </div>
        <div className="flex flex-col xl:flex-row gap-6 items-start">
          <div className="order-1 w-full xl:order-2 xl:w-[min(42%,32rem)] xl:shrink-0 space-y-3">
            <div
              className="skeleton-block w-full rounded-xl"
              style={{ aspectRatio: "4 / 3", maxHeight: "min(50vh, 420px)" }}
            />
            <div className="grid grid-cols-2 gap-2.5">
              <div className="skeleton-block rounded-lg aspect-[4/3]" />
              <div className="skeleton-block rounded-lg aspect-[4/3]" />
            </div>
          </div>
          <div className="order-2 flex-1 w-full xl:order-1 space-y-3">
            {[0, 1, 2, 3].map((i) => (
              <div
                key={i}
                className="rounded-xl p-5 space-y-2.5"
                style={{ border: "1px solid var(--recap-border, #e2e4d8)" }}
              >
                <div className="skeleton-block rounded" style={{ height: 12, width: "32%" }} />
                <div className="skeleton-block rounded" style={{ height: 16, width: "78%" }} />
              </div>
            ))}
          </div>
        </div>
      </div>,
    );
  }

  if (loadErr || !recap) {
    return (
      <PublicPaperAppearanceGuard className="min-h-[100dvh]">
        <PublicDeadLink
          eyebrow="Shared recap"
          title={
            loadErr?.error === "expired" || loadErr?.error === "token_expired"
              ? "This recap link has expired."
              : "We couldn't open this recap."
          }
          message={loadErr?.message ?? errorCopy(400, "invalid")}
        />
      </PublicPaperAppearanceGuard>
    );
  }

  const place = [recap.retailer, recap.venue, recap.city, recap.state]
    .filter(Boolean)
    .join(" · ");
  const displayTitle =
    formatClientSafeRecapTitle(recap.name, {
      brandName: brand?.name ?? null,
      retailerName: recap.retailer,
      locationLabel: recap.venue || place || recap.address,
    }) || recap.name;
  const kpis = (recap.kpis ?? []).filter((k) => k.value != null);
  const allPhotos = recap.photos ?? [];
  const photos = allPhotos.filter(
    (p) => recapFileKind(p.url) !== "video" && recapFileKind(p.url) !== "pdf",
  );
  const videos = allPhotos.filter((p) => recapFileKind(p.url) === "video");
  const categoryCounts = new Map<string, number>();
  for (const p of photos) {
    const cat = (p.category || "").trim();
    if (cat) categoryCounts.set(cat, (categoryCounts.get(cat) ?? 0) + 1);
  }
  const photoCategories = Array.from(categoryCounts.entries()).map(
    ([name, count]) => ({ name, count }),
  );
  const visiblePhotos =
    photoCategory === "all"
      ? photos
      : photos.filter((p) => (p.category || "").trim() === photoCategory);
  const hero = visiblePhotos[0];
  const restPhotos = visiblePhotos.slice(1);
  const lightboxPhotos = visiblePhotos.map((p) => ({
    name: p.name ?? p.category ?? "Photo",
    url: p.url,
    rawUrl: p.rawUrl ?? undefined,
    caption: p.category || undefined,
  }));
  const galleryPhotos: SharedPhotoGalleryItem[] = photos.map((p, idx) => ({
    url: p.url,
    title: p.name || p.category || `Photo ${idx + 1}`,
    caption: p.name || undefined,
    group: (p.category || "").trim() || "Recap photos",
    meta: recap.date ? fmtDate(recap.date) : undefined,
  }));
  const shareUrl = typeof window !== "undefined" ? window.location.href : "";

  const recapBriefText = (() => {
    const lines = [
      `${brandName} — ${displayTitle}`,
      [place || recap.address, fmtDate(recap.date)].filter(Boolean).join(" · "),
      kpis.length > 0
        ? kpis
            .slice(0, 4)
            .map((k) =>
              `${k.label}: ${
                typeof k.value === "number" && k.label.includes("$")
                  ? `$${k.value.toFixed(2)}`
                  : fmtNum(k.value)
              }`,
            )
            .join(" · ")
        : null,
      (recap.samples ?? []).length > 0
        ? `Products: ${(recap.samples ?? [])
            .filter((s) => s.name)
            .slice(0, 6)
            .map((s) => `${s.name}${s.quantity != null ? ` (${s.quantity})` : ""}`)
            .join(", ")}`
        : null,
      shareUrl ? `Recap link: ${shareUrl}` : null,
    ].filter(Boolean);
    return lines.join("\n");
  })();

  const handleExportRecapCsv = () => {
    const rows: unknown[][] = [
      ["Field Recap Export", displayTitle],
      ["Brand", brandName],
      ["Date", recap.date ?? ""],
      ["Location", place || recap.address || ""],
      ["Status", recap.approved ? "Approved" : "Draft"],
    ];
    if (kpis.length > 0) {
      rows.push([], ["Key Metrics"], ["Metric", "Value"]);
      for (const k of kpis) rows.push([k.label, k.value ?? ""]);
    }
    if ((recap.samples ?? []).length > 0) {
      rows.push([], ["Products Sampled"], ["Product", "Quantity"]);
      for (const s of recap.samples ?? []) {
        rows.push([s.name ?? "", s.quantity ?? ""]);
      }
    }
    if ((recap.fields ?? []).length > 0) {
      rows.push([], ["Recap Fields"], ["Section", "Field", "Value"]);
      for (const f of recap.fields ?? []) {
        if (!f.value && !f.imageUrl) continue;
        rows.push([f.section, f.name, f.value || f.imageUrl || ""]);
      }
    }
    const csv = rows.map((r) => r.map(escapeCsvCell).join(",")).join("\r\n");
    downloadCsvFile(
      sanitizeCsvFilename(`${brandName}-${displayTitle}`, "recap"),
      csv,
    );
  };

  return (
    <>
      {shell(
        <div className="space-y-6">
          {/* Editorial title + venue/date dateline (co-branded mark sits in sticky header) */}
          <header className="px-1 pt-1">
            <h1
              className="editorial-serif font-medium"
              style={{
                letterSpacing: "-0.02em",
                fontSize: "clamp(1.6rem, 3.4vw, 2.25rem)",
                lineHeight: 1.12,
                margin: 0,
                color: "var(--recap-text, #14160f)",
              }}
            >
              {displayTitle}
            </h1>
            <p className="mt-1.5 recap-doc-kicker">
              {place || recap.address || "—"}
              {" · "}
              {fmtDate(recap.date)}
              {recap.ambassadorName ? ` · ${recap.ambassadorName}` : ""}
            </p>
          </header>

          {/* Engagements / Sold / Conv / Photos — under title, above photos. */}
          {kpis.length > 0 ? (
            <RecapKpiStrip
              items={kpis.slice(0, 4).map((k, i) => ({
                label: k.label,
                value:
                  typeof k.value === "number" && k.label.includes("$")
                    ? `$${k.value.toFixed(2)}`
                    : fmtNum(k.value),
                glow: i === 0,
              }))}
            />
          ) : null}

          {/* Match client: fields fill a 2-col grid; media on the right (xl flex). */}
          <div className="flex flex-col xl:flex-row gap-6 items-start">
            {(photos.length > 0 || videos.length > 0) && (
              <div className="order-1 w-full xl:order-2 xl:w-[min(42%,32rem)] xl:shrink-0 xl:sticky xl:top-20 space-y-4">
                {photos.length > 0 ? (
                  <section aria-label="Recap photos">
                    {photoCategories.length >= 2 ? (
                      <div
                        role="tablist"
                        aria-label="Filter photos by category"
                        className="flex items-center gap-1.5 flex-wrap mb-3"
                      >
                        <button
                          type="button"
                          role="tab"
                          aria-selected={photoCategory === "all"}
                          onClick={() => {
                            setPhotoCategory("all");
                            setLightboxIndex(null);
                          }}
                          className="px-2.5 py-1 rounded-full text-xs font-semibold cursor-pointer transition"
                          style={{
                            background:
                              photoCategory === "all"
                                ? "var(--recap-text, #14160f)"
                                : "transparent",
                            color:
                              photoCategory === "all"
                                ? "#f6f6f2"
                                : "var(--recap-muted, #5c6154)",
                            border: "1px solid var(--recap-border, #e2e4d8)",
                          }}
                        >
                          All ({photos.length})
                        </button>
                        {photoCategories.map((cat) => {
                          const active = photoCategory === cat.name;
                          return (
                            <button
                              key={cat.name}
                              type="button"
                              role="tab"
                              aria-selected={active}
                              onClick={() => {
                                setPhotoCategory(cat.name);
                                setLightboxIndex(null);
                              }}
                              className="px-2.5 py-1 rounded-full text-xs font-semibold cursor-pointer transition"
                              style={{
                                background: active
                                  ? "var(--recap-text, #14160f)"
                                  : "transparent",
                                color: active
                                  ? "#f6f6f2"
                                  : "var(--recap-muted, #5c6154)",
                                border: "1px solid var(--recap-border, #e2e4d8)",
                              }}
                            >
                              {cat.name} ({cat.count})
                            </button>
                          );
                        })}
                      </div>
                    ) : null}
                    {hero && (
                      <button
                        type="button"
                        onClick={() => setLightboxIndex(0)}
                        className="block w-full overflow-hidden rounded-xl editorial-photo-frame text-left"
                        style={{
                          border: "1px solid var(--recap-border, #e2e4d8)",
                          background: "var(--recap-surface, #fff)",
                          padding: 0,
                          cursor: "zoom-in",
                        }}
                      >
                        <RecapPhotoImg
                          displayUrl={hero.url}
                          rawUrl={hero.rawUrl}
                          width={800}
                          preferDirectThumb
                          eager
                          alt={hero.name ?? "Recap photo"}
                          className="w-full"
                          style={{
                            aspectRatio: "4 / 3",
                            maxHeight: "min(50vh, 420px)",
                            minHeight: 180,
                          }}
                        />
                      </button>
                    )}
                    {restPhotos.length > 0 && (
                      <div className="mt-3 grid grid-cols-2 gap-2.5 sm:[grid-template-columns:repeat(auto-fill,minmax(120px,1fr))]">
                        {restPhotos.map((p, i) => (
                          <button
                            key={p.url}
                            type="button"
                            onClick={() => setLightboxIndex(i + 1)}
                            className="block overflow-hidden rounded-lg editorial-photo-frame text-left"
                            style={{
                              border: "1px solid var(--recap-border, #e2e4d8)",
                              padding: 0,
                              cursor: "zoom-in",
                              background: "transparent",
                            }}
                          >
                            <RecapPhotoImg
                              displayUrl={p.url}
                              rawUrl={p.rawUrl}
                              width={400}
                              preferDirectThumb
                              eager={i < 12}
                              alt={p.name ?? "Recap photo"}
                              className="w-full aspect-[4/3] object-cover"
                            />
                          </button>
                        ))}
                      </div>
                    )}
                    <div className="mt-2.5 flex items-center justify-between gap-2 flex-wrap">
                      <p
                        className="mono text-xs m-0"
                        style={{
                          letterSpacing: "0.12em",
                          color: "var(--recap-muted, #5c6154)",
                        }}
                      >
                        {visiblePhotos.length} PHOTO{visiblePhotos.length === 1 ? "" : "S"} · TAP TO ENLARGE
                      </p>
                      <button
                        type="button"
                        onClick={() => setGalleryOpen(true)}
                        className="px-2.5 py-1 rounded-lg text-xs font-semibold transition hover:opacity-85 cursor-pointer"
                        style={{
                          background: "var(--recap-surface, #ffffff)",
                          border: "1px solid var(--recap-border, #e2e4d8)",
                          color: "var(--recap-text, #14160f)",
                        }}
                      >
                        View all {photos.length}{" "}
                        {photos.length === 1 ? "photo" : "photos"}
                      </button>
                    </div>
                  </section>
                ) : null}

                {videos.length > 0 ? (
                  <section aria-label="Recap videos" className="space-y-2">
                    <p
                      className="mono text-xs"
                      style={{
                        letterSpacing: "0.12em",
                        color: "var(--recap-muted, #5c6154)",
                      }}
                    >
                      {videos.length} VIDEO{videos.length === 1 ? "" : "S"}
                    </p>
                    <div className="grid grid-cols-2 gap-2.5 sm:[grid-template-columns:repeat(auto-fill,minmax(120px,1fr))]">
                      {videos.map((p) => (
                        <button
                          key={p.url}
                          type="button"
                          onClick={() => setPlayingVideo({ url: p.url, name: p.name })}
                          className="relative block aspect-[4/3] w-full overflow-hidden rounded-lg text-left"
                          style={{
                            border: "1px solid var(--recap-border, #e2e4d8)",
                            color: "var(--recap-heading, #3f5c12)",
                            fontWeight: 800,
                            letterSpacing: "0.12em",
                            fontSize: 12,
                            background: "var(--recap-surface, #fff)",
                            padding: 0,
                            cursor: "pointer",
                          }}
                        >
                          <video
                            src={p.url}
                            muted
                            playsInline
                            preload="metadata"
                            className="pointer-events-none h-full w-full object-cover"
                          />
                          <span
                            className="absolute inset-0 flex items-center justify-center"
                            style={{ background: "rgba(10,13,9,0.28)" }}
                          >
                            PLAY
                          </span>
                        </button>
                      ))}
                    </div>
                  </section>
                ) : null}
              </div>
            )}

            <div className="order-2 xl:order-1 flex-1 min-w-0 grid grid-cols-1 md:grid-cols-2 gap-6">
              <RecapShareFieldSections
                className="contents"
                sections={Array.from(
                  (recap.fields ?? []).reduce((map, field) => {
                    const key = field.section || "Details";
                    const list = map.get(key) ?? [];
                    list.push(field);
                    map.set(key, list);
                    return map;
                  }, new Map<string, PublicField[]>()),
                ).map(([name, fields]) => ({ name, fields }))}
              />

              <div className="md:col-span-2 space-y-6">
                <div id="public-recap-signoff">
                  {signoffError ? (
                    <div
                      role="alert"
                      className="mb-3 rounded-lg px-3.5 py-2.5 text-xs font-medium"
                      style={{
                        background: "rgba(239, 90, 42, 0.1)",
                        border: "1px solid rgba(239, 90, 42, 0.32)",
                        color: "#9a3412",
                      }}
                    >
                      {signoffError}
                    </div>
                  ) : null}
                  <RecapClientSignoff
                    existingStatus={recap.clientSignoff?.status}
                    existingComment={recap.clientSignoff?.comment}
                    existingAt={recap.clientSignoff?.at}
                    resolutionNote={recap.clientSignoff?.resolutionNote}
                    resolvedAt={recap.clientSignoff?.resolvedAt}
                    resolvedBy={recap.clientSignoff?.resolvedBy}
                    busy={signoffBusy}
                    feedbackTrigger={feedbackTrigger}
                    onSubmit={submitSignoff}
                  />
                </div>

                {recap.approved ? (
                  <RecapComments
                    comments={recap.comments ?? []}
                    busy={commentBusy}
                    error={commentError}
                    onSubmit={submitComment}
                  />
                ) : null}
              </div>
            </div>
          </div>

          {token ? (
            <BuyerNextStepCard
              kind="recap"
              token={token}
              brandName={brandName}
              defaultCompany={recap.retailer || undefined}
              accentHex={
                brand?.primary ||
                brand?.cssVariables?.["--color-primary"] ||
                "#14160f"
              }
            />
          ) : null}
        </div>,
        (() => {
          const topSkuNames = extractTopRecapSkuNames(recap);
          const repeatHref = buildRepeatDemoHref({
            isAuthenticated: false,
            requestUrlName: recap.brand?.requestUrlName,
            tenantSlug: recap.brand?.tenantSlug,
            storeName: recap.venue || recap.retailer || displayTitle,
            address: recap.address,
            skuNames: topSkuNames,
            sourceLabel: recap.date || "shared recap",
          });
          return (
            <div
              role="region"
              aria-label="Recap summary bar"
              className="no-print print:hidden flex flex-col items-start sm:items-end gap-1 max-w-full"
            >
              <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
                {repeatHref ? (
                  <a
                    href={repeatHref}
                    className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-semibold no-underline transition hover:opacity-85 whitespace-nowrap"
                    style={{
                      background: "#ffffff",
                      border: "1px solid var(--recap-border, #e2e4d8)",
                      color: "var(--recap-text, #14160f)",
                    }}
                    title="Request a follow-up demo at this store pre-filled with store and SKU details"
                  >
                    <CalendarPlus size={14} strokeWidth={1.85} aria-hidden />
                    <span>Book Repeat Demo</span>
                  </a>
                ) : null}
                <PublicShareHeader
                  embedded
                  ariaLabel="Recap share and print actions"
                  shareUrl={shareUrl}
                  showCopyLink={!repeatHref}
                  showPrint
                  className={repeatHref ? "hidden sm:inline-flex" : ""}
                />
                <DownloadRingButton
                  busy={pdfBusy}
                  idleLabel="Download PDF"
                  busyLabel="Opening PDF…"
                  doneLabel="PDF opened"
                  onClick={triggerPdfDownload}
                  className="px-2.5 sm:px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap"
                  style={recapBrandBtn()}
                  title="Download branded PDF matching this recap"
                />
                <div ref={moreContainerRef} className="relative">
                  <button
                    type="button"
                    aria-label="More options"
                    aria-haspopup="menu"
                    aria-expanded={moreOpen}
                    onClick={() => setMoreOpen((v) => !v)}
                    className="inline-flex items-center gap-1 px-2 sm:px-2.5 py-1.5 rounded-lg text-xs font-semibold transition hover:opacity-85 cursor-pointer"
                    style={{
                      border: "1px solid var(--recap-border, #e2e4d8)",
                      background: "#ffffff",
                      color: "var(--recap-text, #14160f)",
                    }}
                  >
                    <MoreHorizontal size={14} strokeWidth={1.9} aria-hidden />
                    <span className="hidden sm:inline">More</span>
                  </button>
                  {moreOpen ? (
                    <div
                      role="menu"
                      aria-label="Recap actions"
                      className="absolute right-0 mt-1.5 w-52 rounded-xl p-1.5 z-30 space-y-0.5"
                      style={{
                        background: "#ffffff",
                        border: "1px solid var(--recap-border, #e2e4d8)",
                        boxShadow: "0 12px 28px rgba(20, 22, 15, 0.1)",
                      }}
                    >
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setMoreOpen(false);
                          if (shareUrl && typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
                            void navigator.clipboard.writeText(shareUrl).then(() => {
                              setCopiedMenuLink(true);
                              if (menuLinkTimerRef.current != null) window.clearTimeout(menuLinkTimerRef.current);
                              menuLinkTimerRef.current = window.setTimeout(() => setCopiedMenuLink(false), 1800);
                            }).catch(() => {});
                          }
                        }}
                        className="w-full flex items-center gap-2 px-2.5 py-2 rounded-md text-xs font-medium text-left transition hover:bg-spark-bg cursor-pointer"
                        style={{ color: "var(--recap-text, #14160f)" }}
                        title="Copy public link to this recap"
                      >
                        {copiedMenuLink ? (
                          <Check size={14} strokeWidth={1.85} aria-hidden />
                        ) : (
                          <Link2 size={14} strokeWidth={1.85} aria-hidden />
                        )}
                        <span>{copiedMenuLink ? "Copied" : "Share"}</span>
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setMoreOpen(false);
                          if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
                            void navigator.clipboard.writeText(recapBriefText).then(() => {
                              setCopiedMenuBrief(true);
                              if (menuBriefTimerRef.current != null) window.clearTimeout(menuBriefTimerRef.current);
                              menuBriefTimerRef.current = window.setTimeout(() => setCopiedMenuBrief(false), 1800);
                            }).catch(() => {});
                          }
                        }}
                        className="w-full flex items-center gap-2 px-2.5 py-2 rounded-md text-xs font-medium text-left transition hover:bg-spark-bg cursor-pointer"
                        style={{ color: "var(--recap-text, #14160f)" }}
                        title="Copy a plain-text summary of this recap"
                      >
                        {copiedMenuBrief ? (
                          <Check size={14} strokeWidth={1.85} aria-hidden />
                        ) : (
                          <Copy size={14} strokeWidth={1.85} aria-hidden />
                        )}
                        <span>{copiedMenuBrief ? "Brief copied" : "Copy Recap Brief"}</span>
                      </button>
                      <div
                        role="separator"
                        className="my-1"
                        style={{ borderTop: "1px solid var(--recap-border, #e2e4d8)" }}
                      />
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setMoreOpen(false);
                          handleExportRecapCsv();
                        }}
                        className="w-full flex items-center gap-2 px-2.5 py-2 rounded-md text-xs font-medium text-left transition hover:bg-spark-bg cursor-pointer"
                        style={{ color: "var(--recap-text, #14160f)" }}
                        title="Export recap metrics, SKUs, and field responses as CSV"
                      >
                        <FileSpreadsheet size={14} strokeWidth={1.85} aria-hidden />
                        <span>Export CSV</span>
                      </button>
                      {photos.length > 0 ? (
                        <button
                          type="button"
                          role="menuitem"
                          disabled={zipBusy}
                          onClick={() => {
                            setMoreOpen(false);
                            void handleDownloadPhotosZip();
                          }}
                          className="w-full flex items-center gap-2 px-2.5 py-2 rounded-md text-xs font-medium text-left transition hover:bg-spark-bg cursor-pointer disabled:opacity-60"
                          style={{ color: "var(--recap-text, #14160f)" }}
                          title="Download all recap photos as a single ZIP archive"
                        >
                          <Images size={14} strokeWidth={1.85} aria-hidden />
                          <span>
                            {zipBusy ? "Zipping…" : `Photos (.zip) · ${photos.length}`}
                          </span>
                        </button>
                      ) : null}
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setMoreOpen(false);
                          window.print();
                        }}
                        className="w-full flex items-center gap-2 px-2.5 py-2 rounded-md text-xs font-medium text-left transition hover:bg-spark-bg cursor-pointer"
                        style={{ color: "var(--recap-text, #14160f)" }}
                        title="Print a clean 1-page buyer summary"
                      >
                        <Printer size={14} strokeWidth={1.85} aria-hidden />
                        <span>Print 1-Pager</span>
                      </button>
                    </div>
                  ) : null}
                </div>
              </div>
              {repeatHref ? (
                <span
                  data-testid="public-recap-repeat-hint"
                  className="hidden sm:inline text-xs leading-tight"
                  style={{ color: "var(--recap-muted, #5c6154)" }}
                >
                  Prefills venue &amp; SKUs in the booking form
                </span>
              ) : null}
            </div>
          );
        })(),
      )}

      {showSignoffDock ? (
        <PublicRecapSignoffDock
          onSignOff={scrollToSignoff}
          onGreat={() => {
            scrollToSignoff();
            void submitSignoff("looks_good", "");
          }}
          onFeedback={() => {
            setFeedbackTrigger((n) => n + 1);
            scrollToSignoff();
          }}
          busy={signoffBusy}
        />
      ) : null}

      <SharedPhotoGallerySheet
        open={galleryOpen}
        onClose={() => setGalleryOpen(false)}
        title={recap.retailer || displayTitle || "Recap photos"}
        photos={galleryPhotos}
        initialGroup={photoCategory}
        onSelectPhoto={(idx) => {
          setPhotoCategory("all");
          setLightboxIndex(idx);
        }}
        onDownloadZip={photos.length > 0 ? handleDownloadPhotosZip : undefined}
        zipBusy={zipBusy}
        zipLabel={`Photos .zip (${photos.length})`}
      />

      {lightboxIndex != null && lightboxPhotos.length > 0 && (
        <PhotoLightbox
          photos={lightboxPhotos}
          index={lightboxIndex}
          loop={lightboxPhotos.length > 1}
          onClose={() => setLightboxIndex(null)}
          onStep={setLightboxIndex}
        />
      )}
      {playingVideo ? (
        <RecapVideoPlayer
          src={recapVideoPlayUrl(playingVideo.url)}
          fileUrl={playingVideo.url}
          name={playingVideo.name || "Video"}
          onClose={() => setPlayingVideo(null)}
        />
      ) : null}
    </>
  );
};

export default PublicRecap;
