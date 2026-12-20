import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams, useSearchParams } from "react-router";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Eye,
  EyeOff,
  FileDown,
  FileSpreadsheet,
  FileText,
  HelpCircle,
  LayoutGrid,
  Maximize2,
  Minimize2,
  MoreHorizontal,
  Presentation,
  Search,
  Table2,
  X,
} from "lucide-react";
import { computeMicroBarPct } from "@/components/pages/reports/tableMagnitudeMath";
import { LAYER_PRIORITY, useDismissableLayer } from "@/hooks/useEscapeClose";
import PublicDeadLink from "@/public/PublicDeadLink";
import { PublicPaperAppearanceGuard } from "@/public/PublicPaperAppearanceGuard";
import { PublicShareHeader } from "@/public/shared/PublicShareHeader";
import { SparkIllustration } from "@/shared/SparkIllustration";
import {
  SharedPhotoGallerySheet,
  type SharedPhotoGalleryItem,
} from "@/public/SharedPhotoGallerySheet";
import { RecapDocument } from "@/recap/RecapDocument";
import { TenantBrandedRecap } from "@/recap/TenantBrandedRecap";
import { RecapKpiStrip, type RecapKpiItem } from "@/recap/RecapDetailShell";
import { RecapPhotoImg } from "@/recap/RecapPhotoImg";
import { PhotoLightbox, type PhotoLightboxItem } from "@/shared/PhotoLightbox";
import { BeforeAfterPhotoSlider } from "@/components/reports/BeforeAfterPhotoSlider";
import { BuyerNextStepCard } from "./BuyerNextStepCard";

const PitchFootprintMap = lazy(() => import("./PitchFootprintMap"));
import {
  buildPitchExecutiveBrief,
  buildPitchStoreCsv,
  downloadCsvFile,
  sanitizeCsvFilename,
} from "./pitchCsvExport";
import {
  buildPitchSlidePlan,
  fetchPublicPitchPayload,
  fmtPitchNum,
  fmtPitchPct,
  resolveDeckAccentHex,
  type PitchPayload,
  type PitchPhoto,
  type PitchSlideDescriptor,
} from "./pitchDeckTypes";

const muted = "var(--recap-muted, #5c6154)";
const ink = "var(--recap-text, #14160f)";
const border = "var(--recap-border, #e2e4d8)";
const okInk = "#2b4c08";
const okBg = "#ebf3e1";
const okBorder = "rgba(43, 76, 8, 0.24)";
const warnInk = "#a8340f";

function sectionLabel(section: string): string {
  if (section === "liked") return "What shoppers loved";
  if (section === "asked") return "Shopper questions";
  if (section === "passed") return "Objections noted";
  return "Shopper feedback";
}

export interface InstantBuyerQaItem {
  id: string;
  question: string;
  headline: string;
  answer: string;
  supporting?: string;
}

// eslint-disable-next-line react-refresh/only-export-components
export function buildInstantBuyerQaItems(
  deck: PitchPayload,
): InstantBuyerQaItem[] {
  const items: InstantBuyerQaItem[] = [];
  const skus = deck.winningSkus ?? [];
  if (skus.length > 0) {
    const byConv = [...skus].sort((a, b) => {
      const ac = a.conversionPct ?? -1;
      const bc = b.conversionPct ?? -1;
      if (bc !== ac) return bc - ac;
      const au = a.unitsPerDemo ?? -1;
      const bu = b.unitsPerDemo ?? -1;
      if (bu !== au) return bu - au;
      return b.unitsSold - a.unitsSold;
    });
    const topSku = byConv[0];
    const parts = [
      topSku.conversionPct != null
        ? `${fmtPitchPct(topSku.conversionPct)} sample-to-purchase conversion`
        : null,
      topSku.unitsPerDemo != null
        ? `${topSku.unitsPerDemo} units/demo`
        : null,
      `${fmtPitchNum(topSku.unitsSold)} units sold across ${fmtPitchNum(topSku.demosCount)} demos`,
      topSku.sharePct != null
        ? `${fmtPitchPct(topSku.sharePct)} unit share`
        : null,
    ].filter(Boolean);
    items.push({
      id: "top-sku",
      question: "Top converting SKU",
      headline: topSku.skuName,
      answer: `${topSku.skuName} led the scorecard with ${parts.join(", ")}.`,
      supporting: topSku.topQuote ? `Shopper note: “${topSku.topQuote}”` : undefined,
    });
  }

  const merch = deck.merchandisingLift;
  const shelf = deck.shelfCompliance;
  if (merch?.available) {
    const topPlacement = [...(merch.placements ?? [])].sort(
      (a, b) => (b.avgUnitsPerDemo ?? -1) - (a.avgUnitsPerDemo ?? -1),
    )[0];
    const detailParts: string[] = [];
    if (merch.secondaryDisplayMultiplier != null) {
      detailParts.push(
        `Secondary displays (cooler/endcap) delivered ${merch.secondaryDisplayMultiplier.toFixed(2)}x velocity vs. main aisle${
          merch.aisleAvgUnits != null
            ? ` (${merch.aisleAvgUnits} avg units/demo baseline)`
            : ""
        }.`,
      );
    } else if (topPlacement) {
      detailParts.push(
        `${topPlacement.label} led placement velocity at ${
          topPlacement.avgUnitsPerDemo ?? "—"
        } units/demo${
          topPlacement.liftVsAislePct != null
            ? ` (${fmtPitchPct(topPlacement.liftVsAislePct, true)} vs. main aisle)`
            : ""
        }.`,
      );
    }
    if (merch.promoTag?.unitsMultiplier != null) {
      detailParts.push(
        `Visible promo tags added ${merch.promoTag.unitsMultiplier.toFixed(2)}x units/demo${
          merch.promoTag.conversionDeltaPts != null
            ? ` (${merch.promoTag.conversionDeltaPts > 0 ? "+" : ""}${merch.promoTag.conversionDeltaPts} pp conversion)`
            : ""
        }.`,
      );
    }
    if (detailParts.length > 0) {
      items.push({
        id: "display-lift",
        question: "Secondary display lift",
        headline:
          merch.secondaryDisplayMultiplier != null
            ? `${merch.secondaryDisplayMultiplier.toFixed(2)}x velocity`
            : topPlacement?.label || "Merchandising lift",
        answer: detailParts.join(" "),
        supporting:
          merch.auditedVisits > 0
            ? `Measured across ${fmtPitchNum(merch.auditedVisits)} audited placement demos.`
            : undefined,
      });
    }
  } else if (shelf?.available && shelf.auditedVisits > 0) {
    items.push({
      id: "display-lift",
      question: "Shelf OSA & compliance",
      headline: fmtPitchPct(shelf.osaRatePct),
      answer: `On-shelf availability measured ${fmtPitchPct(shelf.osaRatePct)} (${shelf.onShelfCount} of ${shelf.auditedVisits} audited visits) with ${fmtPitchPct(shelf.priceTagRatePct)} price-tag compliance.`,
      supporting:
        shelf.avgFacings != null || shelf.medianPrice
          ? [
              shelf.avgFacings != null ? `${shelf.avgFacings} avg facings` : null,
              shelf.medianPrice ? `$${shelf.medianPrice} median shelf price` : null,
            ]
              .filter(Boolean)
              .join(" · ")
          : undefined,
    });
  }

  const halo = deck.posHalo;
  const kpis = deck.kpis || {};
  if (halo?.available && (halo.postDemoHaloPct != null || halo.demoWeekLiftPct != null)) {
    const haloParts: string[] = [];
    if (halo.demoWeekLiftPct != null) {
      haloParts.push(
        `demo-week register sales jumped ${fmtPitchPct(halo.demoWeekLiftPct, true)}`,
      );
    }
    if (halo.postDemoHaloPct != null) {
      haloParts.push(
        `Weeks +1–+4 sustained a ${fmtPitchPct(halo.postDemoHaloPct, true)} post-demo halo`,
      );
    }
    items.push({
      id: "pos-halo",
      question: "2–4 wk POS halo",
      headline:
        halo.postDemoHaloPct != null
          ? fmtPitchPct(halo.postDemoHaloPct, true)
          : fmtPitchPct(halo.demoWeekLiftPct, true),
      answer: `Across ${fmtPitchNum(halo.matchedStores)} matched POS doors${
        halo.baselineAvgUnits != null
          ? ` (${halo.baselineAvgUnits} u/wk baseline)`
          : ""
      }, ${haloParts.join(" and ")}.`,
      supporting: halo.note || undefined,
    });
  } else if (kpis.samplingLiftPct != null) {
    items.push({
      id: "pos-halo",
      question: "2–4 wk POS halo",
      headline: fmtPitchPct(kpis.samplingLiftPct, true),
      answer: `Matched retailer register sales showed ${fmtPitchPct(kpis.samplingLiftPct, true)} POS lift${
        kpis.adjustedRegisterUnits != null
          ? ` (${fmtPitchNum(kpis.adjustedRegisterUnits)} register POS units)`
          : ""
      }.`,
    });
  }

  const topStores = deck.topStoreWins ?? [];
  if (topStores.length > 0) {
    const sortedStores = [...topStores].sort(
      (a, b) =>
        Number(b.adjustedRegisterUnits ?? b.repObservedUnits ?? 0) -
        Number(a.adjustedRegisterUnits ?? a.repObservedUnits ?? 0),
    );
    const best = sortedStores[0];
    const bestUnits = Number(
      best.adjustedRegisterUnits ?? best.repObservedUnits ?? 0,
    );
    const unitKind =
      best.adjustedRegisterUnits != null ? "register POS units" : "rep units";
    const locSuffix = [best.retailerBanner, best.market]
      .filter(Boolean)
      .join(" · ");
    items.push({
      id: "top-store",
      question: "Top store velocity",
      headline: `${best.storeLabel || "Top door"} · ${fmtPitchNum(bestUnits)} units`,
      answer: `${best.storeLabel || "Top door"}${
        locSuffix ? ` (${locSuffix})` : ""
      } led velocity with ${fmtPitchNum(bestUnits)} ${unitKind} across ${fmtPitchNum(
        best.visits,
      )} ${Number(best.visits) === 1 ? "demo" : "demos"} and ${fmtPitchNum(
        best.samplesDistributed,
      )} samples.`,
      supporting: best.highlight || undefined,
    });
  } else if ((deck.retailerBreakdown ?? []).length > 0) {
    const topRet = [...(deck.retailerBreakdown ?? [])].sort(
      (a, b) =>
        Number(b.adjustedRegisterUnits ?? b.repObservedUnits ?? 0) -
        Number(a.adjustedRegisterUnits ?? a.repObservedUnits ?? 0),
    )[0];
    const retUnits = Number(
      topRet.adjustedRegisterUnits ?? topRet.repObservedUnits ?? 0,
    );
    items.push({
      id: "top-store",
      question: "Top banner velocity",
      headline: `${topRet.retailerBanner || "Top banner"} · ${fmtPitchNum(retUnits)} units`,
      answer: `${topRet.retailerBanner || "Top banner"} led with ${fmtPitchNum(retUnits)} units across ${fmtPitchNum(topRet.storesCount)} doors and ${fmtPitchNum(topRet.visits)} demos.`,
    });
  }

  if (items.length === 0 && (kpis.totalVisits || kpis.repObservedUnits)) {
    items.push({
      id: "program-summary",
      question: "Program headline",
      headline: `${fmtPitchNum(kpis.storesActivated)} doors · ${fmtPitchNum(kpis.totalVisits)} demos`,
      answer: `Verified field execution across ${fmtPitchNum(kpis.storesActivated)} doors delivered ${fmtPitchNum(kpis.totalSamplesDistributed)} samples and ${fmtPitchNum(kpis.repObservedUnits)} units sold.`,
    });
  }

  return items;
}

function PitchMicroBar({
  pct,
  color,
  kind,
}: {
  pct: number;
  color: string;
  kind: string;
}) {
  if (pct <= 0) return null;
  return (
    <span
      aria-hidden="true"
      data-pitch-microbar={kind}
      className="block w-full h-1 rounded-full mt-1 overflow-hidden"
      style={{ background: "#e8eae1" }}
    >
      <span
        className="block h-full rounded-full"
        style={{ width: `${pct}%`, background: color }}
      />
    </span>
  );
}

function buildPitchGalleryItems(
  photos: ReadonlyArray<PitchPhoto>,
): SharedPhotoGalleryItem[] {
  const categories = new Set(
    photos.map((p) => (p.category || "").trim()).filter(Boolean),
  );
  const stores = new Set(
    photos.map((p) => (p.store || "").trim()).filter(Boolean),
  );
  const retailers = new Set(
    photos.map((p) => (p.retailer || "").trim()).filter(Boolean),
  );

  return photos.map((p) => {
    let group = "In-store proof";
    if (categories.size >= 2) {
      group = (p.category || "").trim() || "In-store proof";
    } else if (stores.size >= 2) {
      group = (p.store || "").trim() || (p.retailer || "").trim() || "In-store proof";
    } else if (retailers.size >= 2) {
      group = (p.retailer || "").trim() || "In-store proof";
    } else {
      group =
        (p.category || "").trim() ||
        (p.store || "").trim() ||
        (p.retailer || "").trim() ||
        "In-store proof";
    }

    return {
      id: p.id,
      url: p.url,
      title: p.store || p.retailer || "Verified retail door",
      caption: p.caption || p.store || p.retailer || undefined,
      group,
      meta: [p.market, p.eventDate].filter(Boolean).join(" · ") || undefined,
    };
  });
}

function PitchSortTh({
  label,
  active,
  dir,
  align = "right",
  onClick,
  className = "",
}: {
  label: string;
  active: boolean;
  dir: "asc" | "desc";
  align?: "left" | "right";
  onClick: () => void;
  className?: string;
}) {
  const ariaSort: "ascending" | "descending" | "none" = active
    ? dir === "asc"
      ? "ascending"
      : "descending"
    : "none";
  return (
    <th
      scope="col"
      aria-sort={ariaSort}
      className={`py-2.5 px-3 font-semibold select-none ${
        align === "right" ? "text-right" : "text-left"
      } ${className}`.trim()}
    >
      <button
        type="button"
        onClick={onClick}
        className={`inline-flex items-center gap-1 cursor-pointer transition hover:opacity-80 ${
          align === "right" ? "flex-row-reverse" : ""
        }`}
        style={{ color: active ? ink : muted }}
      >
        <span>{label}</span>
        {active ? (
          dir === "asc" ? (
            <ArrowUp size={11} strokeWidth={2.2} aria-hidden />
          ) : (
            <ArrowDown size={11} strokeWidth={2.2} aria-hidden />
          )
        ) : (
          <ArrowUpDown size={11} strokeWidth={1.7} className="opacity-45" aria-hidden />
        )}
      </button>
    </th>
  );
}

function MiniSlidePreview({
  slide,
  accentHex,
  coverImageUrl,
  shelfConceptImageUrl,
}: {
  slide: PitchSlideDescriptor;
  accentHex: string;
  coverImageUrl?: string | null;
  shelfConceptImageUrl?: string | null;
}) {
  if (slide.id.startsWith("photos-") && "photos" in slide) {
    const thumbs = slide.photos.slice(0, 3);
    return (
      <div className="grid grid-cols-3 gap-1 h-10">
        {thumbs.map((p, idx) => (
          <RecapPhotoImg
            key={p.id || `${p.url}-${idx}`}
            displayUrl={p.url}
            rawUrl={p.url}
            width={400}
            alt=""
            className="w-full h-full rounded-[4px]"
            style={{ background: "#eeefe8" }}
          />
        ))}
      </div>
    );
  }

  if (slide.id === "cover") {
    if (coverImageUrl) {
      return (
        <div className="grid grid-cols-12 gap-1.5 h-10 items-center">
          <div className="col-span-7 space-y-1.5">
            <div
              className="h-2 w-full rounded-sm"
              style={{ background: "#14160f", opacity: 0.85 }}
            />
            <div
              className="h-1.5 w-3/4 rounded-sm"
              style={{ background: "#c8ccbe" }}
            />
            <div className="grid grid-cols-4 gap-0.5 pt-0.5">
              {[0, 1, 2, 3].map((n) => (
                <div
                  key={n}
                  className="h-2 rounded-[2px]"
                  style={{
                    background: n === 3 ? accentHex : "#eeefe8",
                    opacity: n === 3 ? 0.85 : 1,
                  }}
                />
              ))}
            </div>
          </div>
          <div className="col-span-5 h-full rounded-[4px] overflow-hidden bg-recap-text">
            <img
              src={coverImageUrl}
              alt=""
              loading="lazy"
              className="w-full h-full object-cover"
            />
          </div>
        </div>
      );
    }
    return (
      <div className="space-y-1.5 h-10 flex flex-col justify-center">
        <div
          className="h-2 w-4/5 rounded-sm"
          style={{ background: "#14160f", opacity: 0.85 }}
        />
        <div
          className="h-1.5 w-3/5 rounded-sm"
          style={{ background: "#c8ccbe" }}
        />
        <div className="grid grid-cols-4 gap-1 pt-0.5">
          {[0, 1, 2, 3].map((n) => (
            <div
              key={n}
              className="h-2.5 rounded-[3px]"
              style={{
                background: n === 3 ? accentHex : "#eeefe8",
                opacity: n === 3 ? 0.85 : 1,
              }}
            />
          ))}
        </div>
      </div>
    );
  }

  if (slide.id === "halo") {
    const bars = [38, 92, 68, 56, 50];
    return (
      <div className="flex items-end gap-1 h-10 px-1 pt-1">
        {bars.map((h, i) => (
          <div
            key={i}
            className="flex-1 rounded-t-[2px]"
            style={{
              height: `${h}%`,
              background: i === 0 ? "#c8ccbe" : accentHex,
              opacity: i === 0 ? 0.85 : 0.85,
            }}
          />
        ))}
      </div>
    );
  }

  if (slide.id === "shelf") {
    return (
      <div className="space-y-2 h-10 flex flex-col justify-center">
        <div className="h-2 w-full rounded-full overflow-hidden" style={{ background: "#e5e7dd" }}>
          <div className="h-full w-[88%] rounded-full" style={{ background: okInk }} />
        </div>
        <div className="h-2 w-full rounded-full overflow-hidden" style={{ background: "#e5e7dd" }}>
          <div className="h-full w-[78%] rounded-full" style={{ background: accentHex }} />
        </div>
      </div>
    );
  }

  if (slide.id === "merchandising") {
    return (
      <div className="grid grid-cols-2 gap-1 h-10 items-center">
        <div
          className="h-full rounded-[4px] p-1 flex flex-col justify-end gap-0.5"
          style={{ background: okBg, border: `1px solid ${okBorder}` }}
        >
          <div className="h-2 w-3/4 rounded-sm" style={{ background: okInk }} />
          <div className="h-1 w-1/2 rounded-sm" style={{ background: accentHex }} />
        </div>
        <div
          className="h-full rounded-[4px] overflow-hidden grid grid-cols-2"
          style={{ border: "1px solid #e2e4d8" }}
        >
          <div style={{ background: "#d4d7cb" }} />
          <div style={{ background: accentHex, opacity: 0.85 }} />
        </div>
      </div>
    );
  }

  if (slide.id === "shelf-concept") {
    if (shelfConceptImageUrl) {
      return (
        <div className="h-10 w-full rounded-[4px] overflow-hidden bg-recap-text">
          <img
            src={shelfConceptImageUrl}
            alt=""
            loading="lazy"
            className="w-full h-full object-cover"
          />
        </div>
      );
    }
    return (
      <div className="space-y-1.5 h-10 flex flex-col justify-center">
        <div className="h-2.5 w-full rounded-[3px]" style={{ background: accentHex, opacity: 0.7 }} />
        <div className="h-2 w-full rounded-[3px]" style={{ background: "#d4d7cb" }} />
        <div className="h-1.5 w-3/4 rounded-[3px]" style={{ background: "#e2e4d8" }} />
      </div>
    );
  }

  if (slide.id === "footprint") {
    return (
      <div className="grid grid-cols-12 gap-1.5 h-10 items-center">
        <div
          className="col-span-7 h-full rounded-[4px] p-1 grid grid-cols-3 gap-0.5"
          style={{ background: "#f4f5ef", border: "1px solid #e2e4d8" }}
        >
          {[0.3, 0.85, 0.45, 0.65, 0.9, 0.25].map((op, i) => (
            <div
              key={i}
              className="rounded-[2px]"
              style={{ background: accentHex, opacity: op }}
            />
          ))}
        </div>
        <div className="col-span-5 space-y-1">
          <div className="h-1.5 w-full rounded-sm" style={{ background: "#d4d7cb" }} />
          <div className="h-1.5 w-4/5 rounded-sm" style={{ background: "#e2e4d8" }} />
          <div className="h-1.5 w-3/5 rounded-sm" style={{ background: "#e2e4d8" }} />
        </div>
      </div>
    );
  }

  if (slide.id === "kpis" || slide.id === "stores") {
    return (
      <div className="grid grid-cols-2 gap-1 h-10">
        {[0, 1, 2, 3].map((i) => (
          <div
            key={i}
            className="rounded-[4px] p-1 flex flex-col justify-center gap-0.5"
            style={{ background: "#f4f5ef", border: "1px solid #e2e4d8" }}
          >
            <div
              className="h-1 w-2/3 rounded-sm"
              style={{ background: i === 0 ? accentHex : "#14160f", opacity: 0.7 }}
            />
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-1.5 h-10 flex flex-col justify-center">
      <div className="h-1.5 w-full rounded-sm" style={{ background: "#d4d7cb" }} />
      <div className="h-1.5 w-5/6 rounded-sm" style={{ background: "#e2e4d8" }} />
      <div className="h-1.5 w-2/3 rounded-sm" style={{ background: "#e2e4d8" }} />
    </div>
  );
}

/**
 * Canva-inspired horizontal bottom slide-thumbnail filmstrip for Deck mode.
 */
export function PitchSlideFilmstrip({
  slides,
  activeSlide,
  onSelect,
  accentHex,
  coverImageUrl,
  shelfConceptImageUrl,
  presenting = false,
  onTogglePresent,
  stageTheme = "light",
}: {
  slides: ReadonlyArray<PitchSlideDescriptor>;
  activeSlide: number;
  onSelect: (index: number) => void;
  accentHex: string;
  coverImageUrl?: string | null;
  shelfConceptImageUrl?: string | null;
  presenting?: boolean;
  onTogglePresent?: () => void;
  stageTheme?: "light" | "dark";
}) {
  const cardRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const clamped = Math.min(Math.max(0, activeSlide), Math.max(0, slides.length - 1));
  const current = slides[clamped];
  const isDarkStage = stageTheme === "dark";

  useEffect(() => {
    const el = cardRefs.current[clamped];
    if (el && typeof el.scrollIntoView === "function") {
      el.scrollIntoView({
        behavior: "smooth",
        inline: "nearest",
        block: "nearest",
      });
    }
  }, [clamped]);

  if (slides.length <= 1) return null;

  const navBg = isDarkStage ? "rgba(255, 255, 255, 0.06)" : "#ffffff";
  const navBorder = isDarkStage ? "rgba(255, 255, 255, 0.14)" : border;
  const primaryText = isDarkStage ? "#f4f5ef" : ink;
  const secondaryText = isDarkStage ? "rgba(244, 245, 239, 0.72)" : muted;
  const ctrlBg = isDarkStage ? "rgba(255, 255, 255, 0.1)" : "#f6f6f2";

  return (
    <nav
      aria-label="Slide filmstrip"
      data-no-print="true"
      className="no-print print:hidden rounded-xl p-3 space-y-2.5"
      style={{
        background: navBg,
        border: `1px solid ${navBorder}`,
        boxShadow: isDarkStage
          ? "0 12px 32px rgba(0, 0, 0, 0.45)"
          : "var(--spark-elev-1, 0 8px 24px rgba(20, 22, 15, 0.08))",
      }}
    >
      <div className="flex items-center justify-between gap-2 px-1">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className="mono text-xs font-semibold tab-num shrink-0"
            style={{ color: primaryText }}
          >
            {clamped + 1} / {slides.length}
          </span>
          {current ? (
            <span
              className="text-xs font-medium truncate"
              style={{ color: secondaryText }}
            >
              {current.title}
            </span>
          ) : null}
        </div>
        <div className="flex items-center gap-2.5 shrink-0">
          <span
            className="hidden sm:inline mono text-xs"
            style={{ color: secondaryText }}
          >
            Use ← → keys
          </span>
          {onTogglePresent ? (
            <button
              type="button"
              onClick={onTogglePresent}
              className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold transition hover:opacity-85 active:scale-[0.98] cursor-pointer"
              style={{
                background: presenting
                  ? isDarkStage
                    ? "#f4f5ef"
                    : "#14160f"
                  : ctrlBg,
                color: presenting
                  ? isDarkStage
                    ? "#0e100c"
                    : "#ffffff"
                  : primaryText,
                border: `1px solid ${
                  presenting
                    ? isDarkStage
                      ? "#f4f5ef"
                      : "#14160f"
                    : navBorder
                }`,
              }}
            >
              {presenting ? (
                <Minimize2 size={12} strokeWidth={2} aria-hidden="true" />
              ) : (
                <Maximize2 size={12} strokeWidth={2} aria-hidden="true" />
              )}
              <span>{presenting ? "Exit" : "Present"}</span>
            </button>
          ) : null}
        </div>
      </div>

      <div className="flex items-center gap-2">
        <button
          type="button"
          aria-label="Previous slide"
          disabled={clamped <= 0}
          onClick={() => onSelect(Math.max(0, clamped - 1))}
          className="inline-flex items-center justify-center w-8 h-8 rounded-full shrink-0 disabled:opacity-35 cursor-pointer transition hover:opacity-85"
          style={{
            background: ctrlBg,
            border: `1px solid ${navBorder}`,
            color: primaryText,
          }}
        >
          <ChevronLeft size={15} />
        </button>

        <div
          role="tablist"
          aria-label="Deck slides"
          className="flex items-stretch gap-2.5 overflow-x-auto py-1 px-0.5 flex-1 min-w-0"
        >
          {slides.map((s, idx) => {
            const active = idx === clamped;
            return (
              <button
                key={s.id}
                ref={(el) => {
                  cardRefs.current[idx] = el;
                }}
                type="button"
                role="tab"
                aria-selected={active}
                aria-current={active ? "step" : undefined}
                onClick={() => onSelect(idx)}
                className={`shrink-0 w-[156px] sm:w-[168px] rounded-xl overflow-hidden text-left transition cursor-pointer flex flex-col focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 ${
                  isDarkStage ? "focus-visible:ring-white/80" : "focus-visible:ring-recap-text"
                }`}
                style={{
                  background: "#ffffff",
                  border: active
                    ? isDarkStage
                      ? `2px solid ${accentHex}`
                      : "2px solid #14160f"
                    : "1px solid #e2e4d8",
                  boxShadow: active
                    ? isDarkStage
                      ? "0 0 0 2px rgba(255, 255, 255, 0.22)"
                      : "0 0 0 2px rgba(20, 22, 15, 0.14)"
                    : "var(--spark-elev-0, none)",
                }}
              >
                <div className="h-1 w-full shrink-0" style={{ background: accentHex }} />
                <div className="p-2 flex-1 flex flex-col justify-between gap-2">
                  <MiniSlidePreview
                    slide={s}
                    accentHex={accentHex}
                    coverImageUrl={coverImageUrl}
                    shelfConceptImageUrl={shelfConceptImageUrl}
                  />
                  <div className="flex items-baseline justify-between gap-1.5">
                    <span
                      className="text-xs font-semibold truncate"
                      style={{ color: active ? ink : muted }}
                    >
                      {s.label}
                    </span>
                    <span
                      className="mono text-xs tab-num shrink-0"
                      style={{ color: active ? ink : muted }}
                    >
                      {String(idx + 1).padStart(2, "0")}
                    </span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          aria-label="Next slide"
          disabled={clamped >= slides.length - 1}
          onClick={() => onSelect(Math.min(slides.length - 1, clamped + 1))}
          className="inline-flex items-center justify-center w-8 h-8 rounded-full shrink-0 disabled:opacity-35 cursor-pointer transition hover:opacity-85"
          style={{
            background: ctrlBg,
            border: `1px solid ${navBorder}`,
            color: primaryText,
          }}
        >
          <ChevronRight size={15} />
        </button>
      </div>
    </nav>
  );
}

function pitchPasscodeStorageKey(token: string): string {
  return `@spark.pitch.passcode.${token}`;
}

function readStoredPitchPasscode(token: string | undefined): string | null {
  if (!token || typeof window === "undefined") return null;
  try {
    return window.sessionStorage.getItem(pitchPasscodeStorageKey(token));
  } catch {
    return null;
  }
}

function writeStoredPitchPasscode(token: string | undefined, code: string): void {
  if (!token || typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(pitchPasscodeStorageKey(token), code);
  } catch {
    /* ignore storage restrictions */
  }
}

function clearStoredPitchPasscode(token: string | undefined): void {
  if (!token || typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(pitchPasscodeStorageKey(token));
  } catch {
    /* ignore storage restrictions */
  }
}

/**
 * Public, no-login Retail Buyer QBR / Line-Review Deck (`/pitch/:token`).
 * Renders a co-branded 6–8 slide interactive web presentation (plus print/scroll
 * view), US choropleth activation footprint map, 2–4 week post-demo POS lift
 * halo, OSA / shelf compliance, AI-distilled shopper voice, curated shelf
 * photos with lightbox, and native `.pptx` + PDF downloads.
 */
const PublicPitch: React.FC = () => {
  const { token } = useParams<{ token: string }>();
  const [searchParams] = useSearchParams();
  const initialViewParam = searchParams.get("view");
  const autoPrint = searchParams.get("print") === "1";
  const autoPrintedRef = useRef(false);
  const [data, setData] = useState<PitchPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [passcode, setPasscode] = useState("");
  const [showPasscode, setShowPasscode] = useState(false);
  const [unlocking, setUnlocking] = useState(false);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [galleryOpen, setGalleryOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [mobileSlideJumpOpen, setMobileSlideJumpOpen] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedBrief, setCopiedBrief] = useState(false);
  const moreContainerRef = useRef<HTMLDivElement | null>(null);
  const mobileSlideJumpRef = useRef<HTMLDivElement | null>(null);
  const copyTimerRef = useRef<number | null>(null);
  const briefTimerRef = useRef<number | null>(null);
  const [retailerSort, setRetailerSort] = useState<{
    key: "retailer" | "stores" | "visits" | "samples" | "repUnits" | "registerUnits" | "costPerUnit";
    dir: "asc" | "desc";
  }>({ key: "repUnits", dir: "desc" });
  const [stateSort, setStateSort] = useState<{
    key: "state" | "stores" | "visits" | "samples" | "units";
    dir: "asc" | "desc";
  }>({ key: "visits", dir: "desc" });
  const [showAllStates, setShowAllStates] = useState(false);
  const [placementSort, setPlacementSort] = useState<{
    key: "label" | "visits" | "avgUnitsPerDemo" | "conversionPct" | "liftVsAislePct";
    dir: "asc" | "desc";
  }>({ key: "avgUnitsPerDemo", dir: "desc" });
  const [skuSort, setSkuSort] = useState<{
    key: "skuName" | "demosCount" | "samplesCount" | "unitsSold" | "unitsPerDemo" | "conversionPct" | "sharePct";
    dir: "asc" | "desc";
  }>({ key: "unitsSold", dir: "desc" });
  const [showAllSkus, setShowAllSkus] = useState(false);
  const [doorSearch, setDoorSearch] = useState("");
  const [doorViewMode, setDoorViewMode] = useState<"cards" | "table">("cards");
  const [doorSort, setDoorSort] = useState<{
    key: "store" | "visits" | "samples" | "units";
    dir: "asc" | "desc";
  }>({ key: "units", dir: "desc" });
  const [showAllDoors, setShowAllDoors] = useState(false);
  const [viewMode, setViewMode] = useState<"readout" | "deck" | "scroll">(() =>
    initialViewParam === "readout"
      ? "readout"
      : initialViewParam === "scroll"
        ? "scroll"
        : "deck",
  );
  const [activeSlide, setActiveSlide] = useState(0);
  const [merchPairIdx, setMerchPairIdx] = useState(0);
  const [voiceThemeFilter, setVoiceThemeFilter] = useState<string | null>(null);
  const [photoCategoryFilter, setPhotoCategoryFilter] = useState<string | null>(
    null,
  );
  const [activeBuyerQaId, setActiveBuyerQaId] = useState<string | null>(null);
  const [exportingPptx, setExportingPptx] = useState(false);
  const [pptxNotice, setPptxNotice] = useState<string | null>(null);
  const [presenting, setPresenting] = useState(false);
  const [projectorFilmstripOpen, setProjectorFilmstripOpen] = useState(false);
  const deckStageRef = useRef<HTMLDivElement | null>(null);
  const prevFocusBeforePresentRef = useRef<HTMLElement | null>(null);
  const deckSwipeStartRef = useRef<{ x: number; y: number } | null>(null);
  const enteredFullscreenRef = useRef(false);

  useDismissableLayer(moreOpen, () => setMoreOpen(false), moreContainerRef, {
    priority: LAYER_PRIORITY.MENU,
  });

  useDismissableLayer(
    mobileSlideJumpOpen,
    () => setMobileSlideJumpOpen(false),
    mobileSlideJumpRef,
    { priority: LAYER_PRIORITY.MENU },
  );

  useEffect(() => {
    return () => {
      if (copyTimerRef.current != null) window.clearTimeout(copyTimerRef.current);
      if (briefTimerRef.current != null) window.clearTimeout(briefTimerRef.current);
    };
  }, []);

  const load = useCallback(
    (
      code?: string,
      opts?: { fromStorage?: boolean; keepGateMounted?: boolean },
    ) => {
      if (!token) {
        setLoading(false);
        setError("This link isn't valid. Double-check it or ask for a new one.");
        return;
      }
      if (!opts?.keepGateMounted) {
        setLoading(true);
      }
      fetchPublicPitchPayload(token, code)
        .then(({ status, payload }) => {
          if (status === 429 || payload?.error === "rate_limited") {
            setError(
              payload?.message ||
                "Too many passcode attempts. Please wait a minute and try again.",
            );
            setData((prev) =>
              prev
                ? { ...prev, locked: true, requiresPasscode: true }
                : { ...(payload ?? {}), locked: true, requiresPasscode: true },
            );
            return;
          }
          if (!payload) {
            setError(
              "This link isn't valid. Double-check it or ask for a new one.",
            );
            setData(null);
            return;
          }
          if (status === 403 && payload.error === "passcode_required") {
            clearStoredPitchPasscode(token);
            setError(opts?.fromStorage ? null : "Incorrect passcode. Try again.");
            setData(
              (prev) =>
                prev ?? { ...payload, locked: true, requiresPasscode: true },
            );
            return;
          }
          if (status < 200 || status >= 300) {
            if (status === 403) {
              clearStoredPitchPasscode(token);
            }
            setError(
              status === 410
                ? "This Buyer Pitch Deck has expired. Ask for a fresh link."
                : status === 403
                  ? "This Buyer Pitch Deck link has been revoked."
                  : payload.message ||
                    "This link isn't valid. Double-check it or ask for a new one.",
            );
            setData(null);
            return;
          }
          if (code && !payload.locked) {
            writeStoredPitchPasscode(token, code);
          }
          setError(null);
          setData(payload);
          setActiveSlide(0);
          setVoiceThemeFilter(null);
          setPhotoCategoryFilter(null);
          setActiveBuyerQaId(null);
        })
        .catch(() => {
          setError(
            "We couldn't reach the server. Check your connection and try again.",
          );
          if (!opts?.keepGateMounted) {
            setData(null);
          }
        })
        .finally(() => {
          setLoading(false);
          setUnlocking(false);
        });
    },
    [token],
  );

  useEffect(() => {
    const stored = readStoredPitchPasscode(token);
    load(stored || undefined, { fromStorage: Boolean(stored) });
  }, [load, token]);

  const slides = useMemo(
    () => (data && !data.locked ? buildPitchSlidePlan(data) : []),
    [data],
  );

  useEffect(() => {
    if (!autoPrint || autoPrintedRef.current || loading || !data || data.locked) {
      return;
    }
    autoPrintedRef.current = true;
    const t = window.setTimeout(() => {
      window.print();
    }, 350);
    return () => window.clearTimeout(t);
  }, [autoPrint, loading, data]);

  useEffect(() => {
    if (
      viewMode !== "deck" ||
      (slides.length <= 1 && !presenting) ||
      lightboxIndex !== null ||
      galleryOpen
    ) {
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      ) {
        return;
      }
      if ((e.key === "ArrowRight" || e.key === "PageDown") && slides.length > 1) {
        e.preventDefault();
        setActiveSlide((i) => Math.min(slides.length - 1, i + 1));
      } else if ((e.key === "ArrowLeft" || e.key === "PageUp") && slides.length > 1) {
        e.preventDefault();
        setActiveSlide((i) => Math.max(0, i - 1));
      } else if (e.key === "Escape" && presenting) {
        e.preventDefault();
        setPresenting(false);
        setProjectorFilmstripOpen(false);
        if (typeof document !== "undefined" && document.fullscreenElement) {
          void document.exitFullscreen?.().catch(() => {});
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [viewMode, slides.length, lightboxIndex, galleryOpen, presenting]);

  useEffect(() => {
    if (typeof document === "undefined") return;
    const onFullscreenChange = () => {
      if (!document.fullscreenElement && enteredFullscreenRef.current) {
        enteredFullscreenRef.current = false;
        setPresenting(false);
      }
    };
    document.addEventListener("fullscreenchange", onFullscreenChange);
    return () => document.removeEventListener("fullscreenchange", onFullscreenChange);
  }, []);

  useEffect(() => {
    if (viewMode !== "deck" && presenting) {
      setPresenting(false);
      if (typeof document !== "undefined" && document.fullscreenElement) {
        void document.exitFullscreen?.().catch(() => {});
      }
    }
  }, [viewMode, presenting]);

  const handleTogglePresent = useCallback(() => {
    if (presenting) {
      enteredFullscreenRef.current = false;
      setPresenting(false);
      setProjectorFilmstripOpen(false);
      if (typeof document !== "undefined" && document.fullscreenElement) {
        void document.exitFullscreen?.().catch(() => {});
      }
      return;
    }
    setProjectorFilmstripOpen(false);
    setPresenting(true);
    const stageEl = deckStageRef.current;
    if (stageEl && typeof stageEl.requestFullscreen === "function") {
      void stageEl
        .requestFullscreen()
        .then(() => {
          enteredFullscreenRef.current = true;
        })
        .catch(() => {
          // Graceful full-viewport presentation fallback when Fullscreen API is unavailable
          enteredFullscreenRef.current = false;
        });
    }
  }, [presenting]);

  useEffect(() => {
    if (!presenting || typeof document === "undefined") return;
    prevFocusBeforePresentRef.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const raf = window.requestAnimationFrame(() => {
      deckStageRef.current?.focus();
    });
    return () => {
      window.cancelAnimationFrame(raf);
      document.body.style.overflow = prevOverflow;
      prevFocusBeforePresentRef.current?.focus();
    };
  }, [presenting]);

  const handleCopyLink = useCallback(async (): Promise<boolean> => {
    const shareUrl =
      typeof window !== "undefined" ? window.location.href : "";
    if (!shareUrl || typeof navigator === "undefined" || !navigator.clipboard?.writeText) {
      return false;
    }
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      if (copyTimerRef.current != null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        setCopiedLink(false);
      }, 1800);
      return true;
    } catch {
      // Clipboard blocked
      return false;
    }
  }, []);

  const handleCopyBrief = useCallback(async () => {
    if (!data) return;
    const shareUrl =
      typeof window !== "undefined" ? window.location.href : "";
    const brief = buildPitchExecutiveBrief(data, shareUrl);
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard) {
        await navigator.clipboard.writeText(brief);
      }
      setCopiedBrief(true);
      if (briefTimerRef.current != null) {
        window.clearTimeout(briefTimerRef.current);
      }
      briefTimerRef.current = window.setTimeout(() => {
        setCopiedBrief(false);
      }, 1800);
    } catch {
      // Clipboard blocked
    }
  }, [data]);

  const handleDownloadPptx = async () => {
    if (!data || exportingPptx) return;
    setExportingPptx(true);
    setPptxNotice(null);
    try {
      const { downloadBuyerDeckPptx } = await import("./buyerDeckPptx");
      const count = await downloadBuyerDeckPptx(data);
      setPptxNotice(`Downloaded ${count}-slide PowerPoint (.pptx).`);
      window.setTimeout(() => setPptxNotice(null), 3500);
    } catch {
      setPptxNotice("Could not generate PowerPoint right now. Try Save PDF.");
    } finally {
      setExportingPptx(false);
    }
  };

  if (loading && !data) {
    return (
      <PublicPaperAppearanceGuard className="min-h-dvh">
        <div data-public-leavebehind="pitch-deck">
          <RecapDocument page>
            <main
              className="recap-doc-body space-y-6"
              aria-busy="true"
              aria-label="Loading Buyer Pitch Deck"
            >
              <div className="space-y-2.5 pt-1">
                <div
                  className="skeleton-block rounded-md"
                  style={{ height: 12, width: "min(36%, 180px)" }}
                />
                <div
                  className="skeleton-block rounded-lg"
                  style={{ height: 34, width: "min(62%, 400px)" }}
                />
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {[0, 1, 2, 3].map((i) => (
                  <div
                    key={i}
                    className="rounded-xl p-4 space-y-2 bg-recap-surface border border-recap-border"
                  >
                    <div
                      className="skeleton-block rounded"
                      style={{ height: 11, width: 72 }}
                    />
                    <div
                      className="skeleton-block rounded"
                      style={{ height: 28, width: 64 }}
                    />
                  </div>
                ))}
              </div>
              <div
                className="rounded-2xl p-5 sm:p-6 space-y-4 bg-recap-surface border border-recap-border"
              >
                <div
                  className="skeleton-block rounded-lg w-full"
                  style={{ height: 220 }}
                />
                <div className="grid grid-cols-3 gap-3">
                  {[0, 1, 2].map((i) => (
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

  if (error && !data) {
    return (
      <PublicPaperAppearanceGuard className="min-h-dvh">
        <PublicDeadLink
          eyebrow="Buyer Pitch Deck"
          title="This link isn't available"
          message={error}
        />
      </PublicPaperAppearanceGuard>
    );
  }

  const brandDisplayName = data?.brandName || data?.brand?.name || null;

  if (data?.locked || (data?.requiresPasscode && !data.kpis)) {
    const gateAccent = resolveDeckAccentHex(data);
    return (
      <PublicPaperAppearanceGuard className="min-h-dvh">
        <TenantBrandedRecap
          cssVariables={data.brand?.cssVariables}
          primary={data.brand?.primary}
          className="min-h-dvh"
        >
          <div data-public-leavebehind="pitch-deck">
            <RecapDocument page brandName={brandDisplayName} status="Buyer deck">
              <main className="recap-doc-body max-w-md mx-auto py-4">
                <div
                  data-testid="pitch-passcode-gate"
                  className="rounded-xl overflow-hidden"
                  style={{
                    background: "#ffffff",
                    border: `1px solid ${border}`,
                    boxShadow: "var(--spark-elev-1, 0 8px 24px rgba(20, 22, 15, 0.08))",
                  }}
                >
                  <div className="h-1.5 w-full" style={{ background: gateAccent }} />
                  <div className="p-6 sm:p-8 space-y-4">
                    <SparkIllustration
                      kind="pitch-folio"
                      size="md"
                      className="mx-auto mb-2"
                    />
                    <p
                      className="text-xs font-medium text-center text-recap-muted"
                    >
                      {brandDisplayName || "Brand"} · Private Client Dossier
                    </p>
                    <h1
                      className="editorial-serif text-2xl sm:text-3xl font-medium text-center"
                      style={{ color: ink, letterSpacing: "-0.02em", lineHeight: 1.12 }}
                    >
                      {data.title || "Buyer Pitch Deck"}
                    </h1>
                    {data.subtitle ? (
                      <p className="text-sm text-center text-recap-muted">
                        {data.subtitle}
                      </p>
                    ) : null}
                    <p className="text-sm text-center leading-relaxed text-recap-muted">
                      This deck is passcode-protected. Enter the code from your brand
                      contact to view the slides, POS lift halo, and store photos.
                    </p>
                    {error ? (
                      <p
                        role="alert"
                        className="text-sm font-medium text-center"
                        style={{ color: "#9c2d14" }}
                      >
                        {error}
                      </p>
                    ) : null}
                    <form
                      className="space-y-3 pt-1"
                      onSubmit={(e) => {
                        e.preventDefault();
                        setUnlocking(true);
                        load(passcode, { keepGateMounted: true });
                      }}
                    >
                      <div className="relative flex items-center">
                        <input
                          type={showPasscode ? "text" : "password"}
                          value={passcode}
                          onChange={(e) => setPasscode(e.target.value)}
                          placeholder="Enter passcode"
                          aria-label="Deck passcode"
                          className="w-full min-h-[44px] pl-3.5 pr-12 py-2.5 rounded-lg border text-sm bg-recap-surface text-recap-text border-recap-border"
                          autoComplete="current-password"
                        />
                        <button
                          type="button"
                          data-testid="pitch-passcode-toggle"
                          aria-label={showPasscode ? "Hide passcode" : "Show passcode"}
                          aria-pressed={showPasscode}
                          onClick={() => setShowPasscode((v) => !v)}
                          className="absolute right-1 inline-flex items-center justify-center min-w-[40px] min-h-[40px] rounded-md text-recap-muted hover:text-recap-text transition cursor-pointer"
                        >
                          {showPasscode ? (
                            <EyeOff size={16} strokeWidth={1.75} aria-hidden="true" />
                          ) : (
                            <Eye size={16} strokeWidth={1.75} aria-hidden="true" />
                          )}
                        </button>
                      </div>
                      <button
                        type="submit"
                        disabled={unlocking || passcode.trim().length < 4}
                        className="w-full min-h-[44px] px-4 py-2.5 rounded-lg text-sm font-semibold disabled:opacity-50 transition active:scale-[0.98] cursor-pointer"
                        style={{
                          background: ink,
                          color: "#ffffff",
                          border: `1px solid ${ink}`,
                        }}
                      >
                        {unlocking ? "Unlocking…" : "Unlock deck"}
                      </button>
                    </form>
                  </div>
                </div>
              </main>
            </RecapDocument>
          </div>
        </TenantBrandedRecap>
      </PublicPaperAppearanceGuard>
    );
  }

  if (!data) {
    return (
      <PublicPaperAppearanceGuard className="min-h-dvh">
        <PublicDeadLink
          eyebrow="Buyer Pitch Deck"
          title="This link isn't available"
          message={
            error ||
            "This link isn't valid. Double-check it or ask for a new one."
          }
        />
      </PublicPaperAppearanceGuard>
    );
  }

  const kpis = data.kpis || {};
  const photos = data.photos || [];
  const sellStory = (data.sellStory || data.introNote || "").trim();
  const accentHex = resolveDeckAccentHex(data);
  const scopeLabel = [data.retailerFilter, data.marketFilter]
    .filter(Boolean)
    .join(" · ");
  const periodLabel =
    data.periodStart && data.periodEnd
      ? `${data.periodStart} → ${data.periodEnd}`
      : "";

  const lightbox: PhotoLightboxItem[] = photos.map((p) => {
    const store = (p.store || p.retailer || "").trim();
    const secondary = [store, p.category].filter(Boolean).join(" · ");
    const sellCaption = (p.caption || "").trim();
    let caption = sellCaption;
    if (sellCaption && secondary) {
      const alreadyNamesStore =
        !!store && sellCaption.toLowerCase().includes(store.toLowerCase());
      caption = alreadyNamesStore
        ? sellCaption
        : `${sellCaption} · ${secondary}`;
    } else if (!sellCaption) {
      caption = secondary;
    }
    return {
      url: p.url,
      caption,
      name: store || p.category || undefined,
    };
  });
  const galleryPhotos = buildPitchGalleryItems(photos);

  const winningSkus = data.winningSkus || [];
  const toggleRetailerSort = (key: typeof retailerSort.key) =>
    setRetailerSort((prev) =>
      prev.key === key
        ? { key, dir: prev.dir === "desc" ? "asc" : "desc" }
        : { key, dir: key === "retailer" ? "asc" : "desc" },
    );
  const toggleStateSort = (key: typeof stateSort.key) =>
    setStateSort((prev) =>
      prev.key === key
        ? { key, dir: prev.dir === "desc" ? "asc" : "desc" }
        : { key, dir: key === "state" ? "asc" : "desc" },
    );
  const togglePlacementSort = (key: typeof placementSort.key) =>
    setPlacementSort((prev) =>
      prev.key === key
        ? { key, dir: prev.dir === "desc" ? "asc" : "desc" }
        : { key, dir: key === "label" ? "asc" : "desc" },
    );
  const toggleSkuSort = (key: typeof skuSort.key) =>
    setSkuSort((prev) =>
      prev.key === key
        ? { key, dir: prev.dir === "desc" ? "asc" : "desc" }
        : { key, dir: key === "skuName" ? "asc" : "desc" },
    );
  const toggleDoorSort = (key: typeof doorSort.key) =>
    setDoorSort((prev) =>
      prev.key === key
        ? { key, dir: prev.dir === "desc" ? "asc" : "desc" }
        : { key, dir: key === "store" ? "asc" : "desc" },
    );

  const sortedRetailers = [...(data.retailerBreakdown || [])].sort((a, b) => {
    const dir = retailerSort.dir === "asc" ? 1 : -1;
    switch (retailerSort.key) {
      case "retailer":
        return dir * (a.retailerBanner || "").localeCompare(b.retailerBanner || "");
      case "stores":
        return dir * (Number(a.storesCount ?? 0) - Number(b.storesCount ?? 0));
      case "visits":
        return dir * (Number(a.visits ?? 0) - Number(b.visits ?? 0));
      case "samples":
        return dir * (Number(a.samplesDistributed ?? 0) - Number(b.samplesDistributed ?? 0));
      case "registerUnits":
        return dir * (Number(a.adjustedRegisterUnits ?? -1) - Number(b.adjustedRegisterUnits ?? -1));
      case "costPerUnit":
        return dir * (Number(a.costPerUnitSold ?? 0) - Number(b.costPerUnitSold ?? 0));
      case "repUnits":
      default:
        return dir * (Number(a.repObservedUnits ?? 0) - Number(b.repObservedUnits ?? 0));
    }
  });
  const retailerTotals = sortedRetailers.reduce(
    (acc, r) => {
      acc.stores += Number(r.storesCount ?? 0);
      acc.visits += Number(r.visits ?? 0);
      acc.samples += Number(r.samplesDistributed ?? 0);
      acc.repUnits += Number(r.repObservedUnits ?? 0);
      if (r.adjustedRegisterUnits != null) {
        acc.hasRegister = true;
        acc.registerUnits += Number(r.adjustedRegisterUnits);
      }
      if (r.supportedCost != null) {
        const parsed = Number(String(r.supportedCost).replace(/[^0-9.-]/g, ""));
        if (Number.isFinite(parsed)) acc.supportedCost += parsed;
      }
      return acc;
    },
    { stores: 0, visits: 0, samples: 0, repUnits: 0, registerUnits: 0, hasRegister: false, supportedCost: 0 },
  );
  const retailerWeightedCostPerUnit =
    retailerTotals.supportedCost > 0 && (retailerTotals.hasRegister ? retailerTotals.registerUnits : retailerTotals.repUnits) > 0
      ? (
          retailerTotals.supportedCost /
          (retailerTotals.hasRegister ? retailerTotals.registerUnits : retailerTotals.repUnits)
        ).toFixed(2)
      : null;

  const sortedFootprintStates = [...(data.footprint?.states || [])].sort((a, b) => {
    const dir = stateSort.dir === "asc" ? 1 : -1;
    switch (stateSort.key) {
      case "state":
        return dir * a.state.localeCompare(b.state);
      case "stores":
        return dir * (a.stores - b.stores);
      case "samples":
        return dir * (a.samples - b.samples);
      case "units":
        return dir * (Number(a.registerUnits ?? a.repUnits) - Number(b.registerUnits ?? b.repUnits));
      case "visits":
      default:
        return dir * (a.visits - b.visits);
    }
  });
  const footprintTotals = sortedFootprintStates.reduce(
    (acc, st) => {
      acc.stores += Number(st.stores || 0);
      acc.visits += Number(st.visits || 0);
      acc.samples += Number(st.samples || 0);
      acc.units += Number(st.registerUnits ?? st.repUnits ?? 0);
      return acc;
    },
    { stores: 0, visits: 0, samples: 0, units: 0 },
  );

  const sortedPlacements = [...(data.merchandisingLift?.placements || [])].sort((a, b) => {
    const dir = placementSort.dir === "asc" ? 1 : -1;
    switch (placementSort.key) {
      case "label":
        return dir * a.label.localeCompare(b.label);
      case "visits":
        return dir * (a.visits - b.visits);
      case "conversionPct":
        return dir * (Number(a.conversionPct ?? -1) - Number(b.conversionPct ?? -1));
      case "liftVsAislePct":
        return dir * (Number(a.liftVsAislePct ?? -999) - Number(b.liftVsAislePct ?? -999));
      case "avgUnitsPerDemo":
      default:
        return dir * (Number(a.avgUnitsPerDemo ?? -1) - Number(b.avgUnitsPerDemo ?? -1));
    }
  });
  const placementTotals = sortedPlacements.reduce(
    (acc, pl) => {
      acc.visits += Number(pl.visits || 0);
      acc.unitsSold += Number(pl.unitsSold || 0);
      if (pl.conversionPct != null) {
        acc.convWeightedSum += Number(pl.conversionPct) * Number(pl.visits || 0);
        acc.convWeight += Number(pl.visits || 0);
      }
      return acc;
    },
    { visits: 0, unitsSold: 0, convWeightedSum: 0, convWeight: 0 },
  );
  const placementWeightedUnitsPerDemo =
    placementTotals.visits > 0
      ? Math.round((placementTotals.unitsSold / placementTotals.visits) * 10) / 10
      : null;
  const placementWeightedConv =
    placementTotals.convWeight > 0
      ? Math.round((placementTotals.convWeightedSum / placementTotals.convWeight) * 10) / 10
      : null;

  const sortedWinningSkus = [...winningSkus].sort((a, b) => {
    const dir = skuSort.dir === "asc" ? 1 : -1;
    switch (skuSort.key) {
      case "skuName":
        return dir * a.skuName.localeCompare(b.skuName);
      case "demosCount":
        return dir * (a.demosCount - b.demosCount);
      case "samplesCount":
        return dir * (a.samplesCount - b.samplesCount);
      case "unitsPerDemo":
        return dir * (Number(a.unitsPerDemo ?? -1) - Number(b.unitsPerDemo ?? -1));
      case "conversionPct":
        return dir * (Number(a.conversionPct ?? -1) - Number(b.conversionPct ?? -1));
      case "sharePct":
        return dir * (Number(a.sharePct ?? -1) - Number(b.sharePct ?? -1));
      case "unitsSold":
      default:
        return dir * (a.unitsSold - b.unitsSold);
    }
  });
  const skuTotals = sortedWinningSkus.reduce(
    (acc, s) => {
      acc.demos += Number(s.demosCount || 0);
      acc.samples += Number(s.samplesCount || 0);
      acc.units += Number(s.unitsSold || 0);
      acc.share += Number(s.sharePct || 0);
      return acc;
    },
    { demos: 0, samples: 0, units: 0, share: 0 },
  );
  const skuWeightedUnitsPerDemo =
    skuTotals.demos > 0 ? Math.round((skuTotals.units / skuTotals.demos) * 10) / 10 : null;
  const skuWeightedConv =
    skuTotals.samples > 0 ? Math.round((skuTotals.units / skuTotals.samples) * 1000) / 10 : null;

  const doorQuery = doorSearch.trim().toLowerCase();
  const filteredSortedDoors = [...(data.topStoreWins || [])]
    .filter((row) => {
      if (!doorQuery) return true;
      return (
        (row.storeLabel || "").toLowerCase().includes(doorQuery) ||
        (row.retailerBanner || "").toLowerCase().includes(doorQuery) ||
        (row.market || "").toLowerCase().includes(doorQuery)
      );
    })
    .sort((a, b) => {
      const dir = doorSort.dir === "asc" ? 1 : -1;
      switch (doorSort.key) {
        case "store":
          return dir * (a.storeLabel || "").localeCompare(b.storeLabel || "");
        case "visits":
          return dir * (Number(a.visits ?? 0) - Number(b.visits ?? 0));
        case "samples":
          return dir * (Number(a.samplesDistributed ?? 0) - Number(b.samplesDistributed ?? 0));
        case "units":
        default:
          return (
            dir *
            (Number(a.adjustedRegisterUnits ?? a.repObservedUnits ?? 0) -
              Number(b.adjustedRegisterUnits ?? b.repObservedUnits ?? 0))
          );
      }
    });
  const doorTotals = filteredSortedDoors.reduce<{
    visits: number;
    samples: number;
    units: number;
  }>(
    (acc, d) => {
      acc.visits += Number(d.visits ?? 0);
      acc.samples += Number(d.samplesDistributed ?? 0);
      acc.units += Number(d.adjustedRegisterUnits ?? d.repObservedUnits ?? 0);
      return acc;
    },
    { visits: 0, samples: 0, units: 0 },
  );
  const totalVisitsNum = Number(kpis.totalVisits || 0);
  const totalSamplesNum = Number(kpis.totalSamplesDistributed || 0);
  const repUnitsNum = Number(kpis.repObservedUnits || 0);
  const unitsPerDemoVal =
    kpis.unitsPerDemo != null
      ? Number(kpis.unitsPerDemo)
      : totalVisitsNum > 0
        ? Math.round((repUnitsNum / totalVisitsNum) * 10) / 10
        : null;
  const conversionPctVal =
    kpis.conversionPct != null
      ? Number(kpis.conversionPct)
      : totalSamplesNum > 0 && repUnitsNum > 0 && repUnitsNum <= totalSamplesNum
        ? Math.round((repUnitsNum / totalSamplesNum) * 1000) / 10
        : null;

  const kpiItems: RecapKpiItem[] = [
    { label: "Verified doors", value: fmtPitchNum(kpis.storesActivated) },
    { label: "Demos completed", value: fmtPitchNum(kpis.totalVisits) },
    {
      label: "Units / demo",
      value: unitsPerDemoVal != null ? `${unitsPerDemoVal}` : "—",
      glow: true,
    },
    {
      label: "Conversion",
      value: conversionPctVal != null ? fmtPitchPct(conversionPctVal) : "—",
    },
    {
      label: "Samples handed out",
      value: fmtPitchNum(kpis.totalSamplesDistributed),
    },
    {
      label: "Units sold",
      value: fmtPitchNum(kpis.repObservedUnits),
    },
  ];
  if (kpis.adjustedRegisterUnits != null) {
    kpiItems.push({
      label: "Register POS units",
      value: fmtPitchNum(kpis.adjustedRegisterUnits),
    });
  }
  if (kpis.samplingLiftPct != null) {
    kpiItems.push({
      label: "POS lift",
      value: fmtPitchPct(kpis.samplingLiftPct, true),
    });
  }

  if (data.includeCosts) {
    kpiItems.push(
      {
        label: "Supported spend",
        value:
          kpis.totalSupportedCost != null
            ? `$${fmtPitchNum(kpis.totalSupportedCost)}`
            : "—",
      },
      {
        label: "Cost / unit sold",
        value:
          kpis.costPerUnitSold != null
            ? `$${fmtPitchNum(kpis.costPerUnitSold)}`
            : "—",
      },
    );
  }

  const clampedSlide = Math.min(activeSlide, Math.max(0, slides.length - 1));

  // Column maximums for proportional horizontal micro-bars across buyer tables
  const retailerMaxSamples = Math.max(
    0,
    ...sortedRetailers.map((r) => Number(r.samplesDistributed ?? 0)),
  );
  const retailerMaxRepUnits = Math.max(
    0,
    ...sortedRetailers.map((r) => Number(r.repObservedUnits ?? 0)),
  );
  const retailerMaxRegisterUnits = Math.max(
    0,
    ...sortedRetailers.map((r) => Number(r.adjustedRegisterUnits ?? 0)),
  );
  const footprintMaxVisits = Math.max(
    0,
    ...sortedFootprintStates.map((st) => Number(st.visits ?? 0)),
  );
  const footprintMaxUnits = Math.max(
    0,
    ...sortedFootprintStates.map((st) =>
      Number(st.registerUnits ?? st.repUnits ?? 0),
    ),
  );
  const placementMaxUnits = Math.max(
    0,
    ...sortedPlacements.map((pl) => Number(pl.avgUnitsPerDemo ?? 0)),
  );
  const placementMaxConv = Math.max(
    0,
    ...sortedPlacements.map((pl) => Number(pl.conversionPct ?? 0)),
  );
  const skuMaxSamples = Math.max(
    0,
    ...sortedWinningSkus.map((s) => Number(s.samplesCount ?? 0)),
  );
  const skuMaxUnits = Math.max(
    0,
    ...sortedWinningSkus.map((s) => Number(s.unitsSold ?? 0)),
  );
  const skuMaxUnitsPerDemo = Math.max(
    0,
    ...sortedWinningSkus.map((s) => Number(s.unitsPerDemo ?? 0)),
  );
  const doorMaxSamples = Math.max(
    0,
    ...filteredSortedDoors.map((d) => Number(d.samplesDistributed ?? 0)),
  );
  const doorMaxUnits = Math.max(
    0,
    ...filteredSortedDoors.map((d) =>
      Number(d.adjustedRegisterUnits ?? d.repObservedUnits ?? 0),
    ),
  );
  const haloMaxAvgUnits = Math.max(
    0,
    ...(data.posHalo?.weeks ?? []).map((w) => Number(w.avgUnits ?? 0)),
  );

  // Interactive Shopper Voice quote list + theme filter
  const allVoiceQuotes = (() => {
    const voice = data.shopperVoice;
    if (!voice) return [];
    if (voice.quotes && voice.quotes.length > 0) return voice.quotes;
    return (voice.themes ?? [])
      .filter((t) => Boolean(t.quote))
      .map((t) => ({
        section: t.section,
        label: t.label,
        quote: t.quote || "",
      }));
  })();
  const filteredVoiceQuotes = (() => {
    if (!voiceThemeFilter) return allVoiceQuotes;
    const needle = voiceThemeFilter.trim().toLowerCase();
    const matched = allVoiceQuotes.filter(
      (q) => (q.label || "").trim().toLowerCase() === needle,
    );
    if (matched.length > 0) return matched;
    const themeFallback = (data.shopperVoice?.themes ?? []).find(
      (t) => (t.label || "").trim().toLowerCase() === needle && Boolean(t.quote),
    );
    return themeFallback
      ? [
          {
            section: themeFallback.section,
            label: themeFallback.label,
            quote: themeFallback.quote || "",
          },
        ]
      : [];
  })();

  // Interactive Field Photography category/group filter
  const photoFilterMeta = (() => {
    const catCounts = new Map<string, number>();
    let explicitCats = 0;
    for (const p of photos) {
      const cat = (p.category || "").trim();
      if (cat) {
        explicitCats += 1;
        catCounts.set(cat, (catCounts.get(cat) ?? 0) + 1);
      }
    }
    if (explicitCats > 0) {
      const entries = Array.from(catCounts.entries());
      if (explicitCats < photos.length) {
        entries.push(["Other", photos.length - explicitCats]);
      }
      return {
        mode: "category" as const,
        pills: entries.map(([label, count]) => ({ label, count })),
      };
    }
    const locCounts = new Map<string, number>();
    for (const p of photos) {
      const loc = (p.market || p.retailer || "").trim();
      if (loc) locCounts.set(loc, (locCounts.get(loc) ?? 0) + 1);
    }
    return {
      mode: "location" as const,
      pills: Array.from(locCounts.entries()).map(([label, count]) => ({
        label,
        count,
      })),
    };
  })();

  const matchesPhotoFilter = (p: PitchPhoto, activeFilter: string | null) => {
    if (!activeFilter) return true;
    if (photoFilterMeta.mode === "category") {
      const cat = (p.category || "").trim() || "Other";
      return cat === activeFilter;
    }
    const loc = (p.market || p.retailer || "").trim();
    return loc === activeFilter;
  };

  const filteredReadoutPhotos = photoCategoryFilter
    ? photos.filter((p) => matchesPhotoFilter(p, photoCategoryFilter))
    : photos;

  const buyerQaItems = buildInstantBuyerQaItems(data);
  const activeBuyerQa =
    buyerQaItems.find((item) => item.id === activeBuyerQaId) ?? null;

  const renderSlideCard = (slide: PitchSlideDescriptor, idx: number) => {
    const isHiddenInDeck = viewMode === "deck" && idx !== clampedSlide;
    return (
      <section
        key={slide.id}
        aria-label={slide.title}
        className={`rounded-xl overflow-hidden transition spark-print-keep-together ${
          isHiddenInDeck ? "hidden print:block" : "block"
        }${idx < slides.length - 1 ? " print:break-after-page" : ""}`}
        style={{
          background: "#ffffff",
          border: presenting
            ? "1px solid rgba(255, 255, 255, 0.14)"
            : `1px solid ${border}`,
          boxShadow: presenting
            ? "0 24px 64px -16px rgba(0, 0, 0, 0.65), 0 0 0 1px rgba(255, 255, 255, 0.08)"
            : "var(--spark-elev-1, 0 8px 24px rgba(20, 22, 15, 0.08))",
        }}
      >
        <div className="h-1.5 w-full" style={{ background: accentHex }} />

        <div className="p-6 sm:p-8 space-y-6">
          {slide.id === "cover" ? (
            <div className="space-y-6">
              {data.brand?.pitchCoverImageUrl ? (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
                  <div className="lg:col-span-7 space-y-4">
                    <div className="space-y-2.5">
                      <p
                        className="text-xs font-medium text-recap-muted"
                      >
                        {brandDisplayName || "Brand"} · Retail Buyer QBR
                        {data.buyerName ? ` · Prepared for ${data.buyerName}` : ""}
                      </p>
                      <h1
                        className="editorial-serif text-3xl sm:text-4xl font-medium"
                        style={{
                          color: ink,
                          letterSpacing: "-0.02em",
                          lineHeight: 1.08,
                        }}
                      >
                        {data.title || "Buyer Pitch Deck"}
                      </h1>
                      {data.subtitle ? (
                        <p className="text-base sm:text-lg text-recap-muted">
                          {data.subtitle}
                        </p>
                      ) : null}
                      <p className="text-sm tab-num text-recap-muted">
                        {[periodLabel, scopeLabel].filter(Boolean).join(" · ")}
                      </p>
                    </div>
                    {sellStory ? (
                      <div
                        className="rounded-xl p-4"
                        style={{
                          background: "#f8f8f4",
                          border: `1px solid ${border}`,
                        }}
                      >
                        <p
                          className="text-sm sm:text-[15px] leading-relaxed text-recap-text"
                        >
                          {sellStory}
                        </p>
                      </div>
                    ) : null}
                  </div>
                  <div className="lg:col-span-5 space-y-2">
                    <div
                      data-testid="public-pitch-deck-cover-hero"
                      className="aspect-[16/9] w-full rounded-xl overflow-hidden editorial-photo-frame"
                      style={{
                        background: "#14160f",
                        border: `1px solid ${border}`,
                        boxShadow: "var(--spark-elev-1, 0 8px 24px rgba(20, 22, 15, 0.08))",
                      }}
                    >
                      <img
                        src={data.brand.pitchCoverImageUrl}
                        alt={`${brandDisplayName || "Brand"} buyer pitch cover`}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    {data.brand.pitchCoverNote ? (
                      <p className="text-xs leading-snug text-recap-muted">
                        {data.brand.pitchCoverNote}
                      </p>
                    ) : null}
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
                  <div className="lg:col-span-7 space-y-4">
                    <div className="space-y-2.5">
                      <p
                        className="text-xs font-medium text-recap-muted"
                      >
                        {brandDisplayName || "Brand"} · Retail Buyer QBR
                        {data.buyerName ? ` · Prepared for ${data.buyerName}` : ""}
                      </p>
                      <h1
                        className="editorial-serif text-3xl sm:text-5xl font-medium"
                        style={{
                          color: ink,
                          letterSpacing: "-0.02em",
                          lineHeight: 1.08,
                        }}
                      >
                        {data.title || "Buyer Pitch Deck"}
                      </h1>
                      {data.subtitle ? (
                        <p className="text-base sm:text-lg text-recap-muted">
                          {data.subtitle}
                        </p>
                      ) : null}
                      <p className="text-sm tab-num text-recap-muted">
                        {[periodLabel, scopeLabel].filter(Boolean).join(" · ")}
                      </p>
                    </div>

                    {sellStory ? (
                      <div
                        className="rounded-xl p-5"
                        style={{
                          background: "#f8f8f4",
                          border: `1px solid ${border}`,
                        }}
                      >
                        <p
                          className="text-[15px] sm:text-base leading-relaxed text-recap-text"
                        >
                          {sellStory}
                        </p>
                      </div>
                    ) : null}
                  </div>

                  {/* Clean architectural editorial fallback cover when no hero photo is set */}
                  <div className="lg:col-span-5">
                    <div
                      data-testid="public-pitch-editorial-fallback-cover"
                      className="aspect-[16/10] w-full rounded-xl overflow-hidden flex flex-col justify-between p-5 sm:p-6"
                      style={{
                        backgroundColor: "#f7f7f2",
                        backgroundImage:
                          "linear-gradient(to right, rgba(20, 22, 15, 0.055) 1px, transparent 1px), linear-gradient(to bottom, rgba(20, 22, 15, 0.055) 1px, transparent 1px)",
                        backgroundSize: "24px 24px",
                        border: `1px solid ${border}`,
                      }}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className="h-1.5 w-12 rounded-full"
                          style={{ background: accentHex }}
                        />
                        <span
                          className="text-xs font-medium text-recap-muted"
                        >
                          Field Proof Dossier
                        </span>
                      </div>

                      <div className="space-y-1.5 py-2">
                        <p
                          className="editorial-serif text-2xl sm:text-3xl font-medium leading-tight"
                          style={{ color: ink, letterSpacing: "-0.02em" }}
                        >
                          {brandDisplayName || data.title || "Brand Dossier"}
                        </p>
                        <p
                          className="text-xs font-medium text-recap-muted"
                        >
                          {[data.retailerFilter || "Retail Buyer QBR", data.marketFilter]
                            .filter(Boolean)
                            .join(" · ")}
                        </p>
                      </div>

                      <div
                        className="pt-3 flex items-center justify-between gap-2 text-xs mono tab-num border-t border-recap-border text-recap-muted"
                      >
                        <span>
                          {fmtPitchNum(kpis.storesActivated)} doors ·{" "}
                          {fmtPitchNum(kpis.totalVisits)} demos
                        </span>
                        <span>{periodLabel || "Verified"}</span>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
                {[
                  { label: "Visits", value: fmtPitchNum(kpis.totalVisits) },
                  {
                    label: "Stores activated",
                    value: fmtPitchNum(kpis.storesActivated),
                  },
                  {
                    label: "Samples handed out",
                    value: fmtPitchNum(kpis.totalSamplesDistributed),
                  },
                  kpis.samplingLiftPct != null
                    ? {
                        label: "Matched POS lift",
                        value: fmtPitchPct(kpis.samplingLiftPct, true),
                        accent: true,
                      }
                    : {
                        label: "Rep-observed units",
                        value: fmtPitchNum(kpis.repObservedUnits),
                        accent: true,
                      },
                ].map((stat) => (
                  <div
                    key={stat.label}
                    className="rounded-xl p-4"
                    style={{
                      background: "#fafaf6",
                      border: `1px solid ${border}`,
                    }}
                  >
                    <p
                      className="text-xs font-medium text-recap-muted"
                    >
                      {stat.label}
                    </p>
                    <p
                      className="display text-2xl sm:text-3xl font-bold mt-1 tab-num"
                      style={{ color: stat.accent ? okInk : ink }}
                    >
                      {stat.value}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div>
                  <p
                    className="text-xs font-medium text-recap-muted"
                  >
                    {brandDisplayName || "Brand"} · {slide.label}
                    {data.deckType === "post_wave_followup" ? " · Post-Wave Follow-Up" : ""}
                  </p>
                  <h2
                    className="display text-2xl font-bold mt-1"
                    style={{ color: ink, letterSpacing: "-0.025em" }}
                  >
                    {slide.title}
                  </h2>
                </div>
                {slide.id.startsWith("photos-") && photos.length > 0 ? (
                  <button
                    type="button"
                    onClick={() => setGalleryOpen(true)}
                    className="no-print print:hidden px-3 py-1.5 rounded-lg text-xs font-semibold transition hover:opacity-85 cursor-pointer bg-recap-surface text-recap-text border border-recap-border"
                  >
                    View all {photos.length} photos
                  </button>
                ) : null}
              </div>

              {(() => {
                const noteKey = slide.id.startsWith("photos-") ? "photos" : slide.id;
                const customNote = data.slideConfig?.slideNotes?.[noteKey]?.trim();
                return customNote ? (
                  <p
                    className="text-sm rounded-xl px-4 py-2.5 m-0"
                    style={{
                      background: okBg,
                      color: okInk,
                      border: `1px solid ${okBorder}`,
                    }}
                  >
                    {customNote}
                  </p>
                ) : null;
              })()}

              {slide.id === "kpis" ? (
                <div className="space-y-6">
                  <RecapKpiStrip items={kpiItems} />
                  {sortedRetailers.length > 0 ? (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr
                            className="border-b border-recap-border text-recap-muted"
                          >
                            <PitchSortTh
                              label="Retailer Banner"
                              align="left"
                              active={retailerSort.key === "retailer"}
                              dir={retailerSort.dir}
                              onClick={() => toggleRetailerSort("retailer")}
                              className="py-2 pl-0 pr-3"
                            />
                            <PitchSortTh
                              label="Doors"
                              active={retailerSort.key === "stores"}
                              dir={retailerSort.dir}
                              onClick={() => toggleRetailerSort("stores")}
                              className="py-2"
                            />
                            <PitchSortTh
                              label="Visits"
                              active={retailerSort.key === "visits"}
                              dir={retailerSort.dir}
                              onClick={() => toggleRetailerSort("visits")}
                              className="py-2"
                            />
                            <PitchSortTh
                              label="Samples"
                              active={retailerSort.key === "samples"}
                              dir={retailerSort.dir}
                              onClick={() => toggleRetailerSort("samples")}
                              className="py-2"
                            />
                            <PitchSortTh
                              label="Rep Units"
                              active={retailerSort.key === "repUnits"}
                              dir={retailerSort.dir}
                              onClick={() => toggleRetailerSort("repUnits")}
                              className="py-2"
                            />
                            <PitchSortTh
                              label="Register POS"
                              active={retailerSort.key === "registerUnits"}
                              dir={retailerSort.dir}
                              onClick={() => toggleRetailerSort("registerUnits")}
                              className="py-2"
                            />
                            {data.includeCosts ? (
                              <PitchSortTh
                                label="Cost / Unit"
                                active={retailerSort.key === "costPerUnit"}
                                dir={retailerSort.dir}
                                onClick={() => toggleRetailerSort("costPerUnit")}
                                className="py-2 pr-0"
                              />
                            ) : null}
                          </tr>
                        </thead>
                        <tbody>
                          {sortedRetailers.map((row, rIdx) => (
                            <tr
                              key={`${row.retailerBanner}-${rIdx}`}
                              className="border-b border-recap-border"
                            >
                              <td
                                className="py-2.5 pr-3 font-semibold text-recap-text"
                              >
                                {row.retailerBanner || "Retailer"}
                              </td>
                              <td className="py-2.5 px-3 text-right tab-num">
                                {fmtPitchNum(row.storesCount)}
                              </td>
                              <td className="py-2.5 px-3 text-right tab-num">
                                {fmtPitchNum(row.visits)}
                              </td>
                              <td className="py-2.5 px-3 text-right tab-num">
                                <div className="inline-flex flex-col items-end min-w-[54px]">
                                  <span>{fmtPitchNum(row.samplesDistributed)}</span>
                                  <PitchMicroBar
                                    pct={computeMicroBarPct(
                                      Number(row.samplesDistributed ?? 0),
                                      retailerMaxSamples,
                                    )}
                                    color="rgba(20, 22, 15, 0.32)"
                                    kind="retailer-samples"
                                  />
                                </div>
                              </td>
                              <td className="py-2.5 px-3 text-right tab-num font-semibold">
                                <div className="inline-flex flex-col items-end min-w-[54px]">
                                  <span>{fmtPitchNum(row.repObservedUnits)}</span>
                                  <PitchMicroBar
                                    pct={computeMicroBarPct(
                                      Number(row.repObservedUnits ?? 0),
                                      retailerMaxRepUnits,
                                    )}
                                    color={accentHex}
                                    kind="retailer-units"
                                  />
                                </div>
                              </td>
                              <td className="py-2.5 px-3 text-right tab-num">
                                {row.adjustedRegisterUnits != null ? (
                                  <div className="inline-flex flex-col items-end min-w-[54px]">
                                    <span>
                                      {fmtPitchNum(row.adjustedRegisterUnits)}
                                    </span>
                                    <PitchMicroBar
                                      pct={computeMicroBarPct(
                                        Number(row.adjustedRegisterUnits),
                                        retailerMaxRegisterUnits,
                                      )}
                                      color={okInk}
                                      kind="retailer-register"
                                    />
                                  </div>
                                ) : (
                                  "—"
                                )}
                              </td>
                              {data.includeCosts ? (
                                <td className="py-2.5 pl-3 text-right tab-num">
                                  {row.costPerUnitSold != null
                                    ? `$${row.costPerUnitSold}`
                                    : "—"}
                                </td>
                              ) : null}
                            </tr>
                          ))}
                        </tbody>
                        <tfoot>
                          <tr
                            className="font-semibold tab-num"
                            style={{ background: "#f8f8f4", color: ink }}
                          >
                            <td className="py-2 pr-3">
                              Total ({sortedRetailers.length}{" "}
                              {sortedRetailers.length === 1 ? "banner" : "banners"})
                            </td>
                            <td className="py-2 px-3 text-right">
                              {fmtPitchNum(retailerTotals.stores)}
                            </td>
                            <td className="py-2 px-3 text-right">
                              {fmtPitchNum(retailerTotals.visits)}
                            </td>
                            <td className="py-2 px-3 text-right">
                              {fmtPitchNum(retailerTotals.samples)}
                            </td>
                            <td className="py-2 px-3 text-right">
                              {fmtPitchNum(retailerTotals.repUnits)}
                            </td>
                            <td className="py-2 px-3 text-right">
                              {retailerTotals.hasRegister
                                ? fmtPitchNum(retailerTotals.registerUnits)
                                : "—"}
                            </td>
                            {data.includeCosts ? (
                              <td className="py-2 pl-3 text-right">
                                {retailerWeightedCostPerUnit
                                  ? `$${retailerWeightedCostPerUnit}`
                                  : "—"}
                              </td>
                            ) : null}
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  ) : null}
                </div>
              ) : null}

              {slide.id === "footprint" && data.footprint ? (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                  <div
                    className="lg:col-span-7 rounded-xl p-3 bg-recap-surface border border-recap-border"
                  >
                    <Suspense
                      fallback={
                        <div
                          className="w-full aspect-[800/490] rounded-xl spark-skeleton-bar"
                          aria-hidden="true"
                        />
                      }
                    >
                      <PitchFootprintMap
                        states={data.footprint.states || []}
                        accentHex={accentHex}
                      />
                    </Suspense>
                    <p
                      className="text-xs mt-2 px-1 tab-num text-recap-muted"
                    >
                      {data.footprint.statesCount}{" "}
                      {data.footprint.statesCount === 1 ? "state" : "states"} ·{" "}
                      {data.footprint.marketsCount}{" "}
                      {data.footprint.marketsCount === 1 ? "market" : "markets"}{" "}
                      activated · Hover any shaded state for totals
                    </p>
                  </div>
                  <div className="lg:col-span-5 space-y-3">
                    <p
                      className="text-xs font-semibold text-recap-muted"
                    >
                      Active states & markets
                    </p>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs border-collapse">
                        <thead>
                          <tr
                            className="border-b border-recap-border text-recap-muted uppercase tracking-wider"
                          >
                            <PitchSortTh
                              label="State"
                              align="left"
                              active={stateSort.key === "state"}
                              dir={stateSort.dir}
                              onClick={() => toggleStateSort("state")}
                              className="!py-1.5 !pl-0 !pr-2"
                            />
                            <PitchSortTh
                              label="Doors"
                              active={stateSort.key === "stores"}
                              dir={stateSort.dir}
                              onClick={() => toggleStateSort("stores")}
                              className="!py-1.5 !px-2"
                            />
                            <PitchSortTh
                              label="Visits"
                              active={stateSort.key === "visits"}
                              dir={stateSort.dir}
                              onClick={() => toggleStateSort("visits")}
                              className="!py-1.5 !px-2"
                            />
                            <PitchSortTh
                              label="Samples"
                              active={stateSort.key === "samples"}
                              dir={stateSort.dir}
                              onClick={() => toggleStateSort("samples")}
                              className="!py-1.5 !px-2"
                            />
                            <PitchSortTh
                              label="Units"
                              active={stateSort.key === "units"}
                              dir={stateSort.dir}
                              onClick={() => toggleStateSort("units")}
                              className="!py-1.5 !pl-2 !pr-0"
                            />
                          </tr>
                        </thead>
                        <tbody>
                          {sortedFootprintStates.map((st, rowIdx) => (
                            <tr
                              key={st.state}
                              className={`border-b border-recap-border ${
                                !showAllStates && rowIdx >= 6
                                  ? "hidden print:table-row"
                                  : ""
                              }`.trim()}
                            >
                              <td
                                className="py-2 pr-2 font-semibold text-recap-text"
                              >
                                {st.state}
                              </td>
                              <td className="py-2 px-2 text-right tab-num">
                                {fmtPitchNum(st.stores)}
                              </td>
                              <td className="py-2 px-2 text-right tab-num">
                                <div className="inline-flex flex-col items-end min-w-[44px]">
                                  <span>{fmtPitchNum(st.visits)}</span>
                                  <PitchMicroBar
                                    pct={computeMicroBarPct(
                                      st.visits,
                                      footprintMaxVisits,
                                    )}
                                    color="rgba(20, 22, 15, 0.32)"
                                    kind="footprint-visits"
                                  />
                                </div>
                              </td>
                              <td className="py-2 px-2 text-right tab-num">
                                {fmtPitchNum(st.samples)}
                              </td>
                              <td className="py-2 pl-2 text-right tab-num font-semibold">
                                <div className="inline-flex flex-col items-end min-w-[48px]">
                                  <span>
                                    {fmtPitchNum(st.registerUnits ?? st.repUnits)}
                                  </span>
                                  <PitchMicroBar
                                    pct={computeMicroBarPct(
                                      Number(st.registerUnits ?? st.repUnits ?? 0),
                                      footprintMaxUnits,
                                    )}
                                    color={accentHex}
                                    kind="footprint-units"
                                  />
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                        {sortedFootprintStates.length > 0 ? (
                          <tfoot>
                            <tr
                              className="font-semibold tab-num"
                              style={{ background: "#f8f8f4", color: ink }}
                            >
                              <td className="py-2 pr-2">
                                Total ({sortedFootprintStates.length})
                              </td>
                              <td className="py-2 px-2 text-right">
                                {fmtPitchNum(footprintTotals.stores)}
                              </td>
                              <td className="py-2 px-2 text-right">
                                {fmtPitchNum(footprintTotals.visits)}
                              </td>
                              <td className="py-2 px-2 text-right">
                                {fmtPitchNum(footprintTotals.samples)}
                              </td>
                              <td className="py-2 pl-2 text-right">
                                {fmtPitchNum(footprintTotals.units)}
                              </td>
                            </tr>
                          </tfoot>
                        ) : null}
                      </table>
                    </div>
                    {sortedFootprintStates.length > 6 ? (
                      <div className="no-print print:hidden flex justify-end">
                        <button
                          type="button"
                          onClick={() => setShowAllStates((v) => !v)}
                          className="text-xs font-semibold px-2.5 py-1 rounded-md cursor-pointer transition hover:opacity-80 bg-recap-surface text-recap-text border border-recap-border"
                        >
                          {showAllStates
                            ? "Show top 6 states"
                            : `Show all ${sortedFootprintStates.length} states`}
                        </button>
                      </div>
                    ) : null}
                  </div>
                </div>
              ) : null}

              {slide.id === "halo" ? (
                data.posHalo?.available && data.posHalo.weeks.length > 0 ? (
                  <div className="space-y-5">
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      {[
                        {
                          label: "Pre-demo baseline",
                          value:
                            data.posHalo.baselineAvgUnits != null
                              ? `${data.posHalo.baselineAvgUnits} u/wk`
                              : "—",
                        },
                        {
                          label: "Demo week lift",
                          value: fmtPitchPct(data.posHalo.demoWeekLiftPct, true),
                          highlight: true,
                        },
                        {
                          label: "2–4 wk post-demo halo",
                          value: fmtPitchPct(data.posHalo.postDemoHaloPct, true),
                          highlight: true,
                        },
                        {
                          label: "Matched POS doors",
                          value: fmtPitchNum(data.posHalo.matchedStores),
                        },
                      ].map((m) => (
                        <div
                          key={m.label}
                          className="rounded-xl p-3.5"
                          style={{
                            border: `1px solid ${border}`,
                            background: "#fafaf6",
                          }}
                        >
                          <p
                            className="text-xs font-medium text-recap-muted"
                          >
                            {m.label}
                          </p>
                          <p
                            className="display text-xl sm:text-2xl font-bold mt-1 tab-num"
                            style={{ color: m.highlight ? okInk : ink }}
                          >
                            {m.value}
                          </p>
                        </div>
                      ))}
                    </div>

                    <div
                      className="rounded-xl p-5 space-y-4"
                      style={{
                        border: `1px solid ${border}`,
                        background: "#fafaf6",
                      }}
                    >
                      <p className="text-xs font-medium text-recap-muted">
                        Average matched register units per store-SKU-week
                      </p>
                      <div className="grid grid-cols-2 sm:grid-cols-6 gap-3 items-end min-h-[190px] pt-4">
                        {(() => {
                          const maxVal = Math.max(
                            1,
                            ...data.posHalo.weeks.map((w) => w.avgUnits),
                          );
                          return data.posHalo.weeks.map((w) => {
                            const pct = Math.max(
                              10,
                              Math.round((w.avgUnits / maxVal) * 140),
                            );
                            const isDemoOrPost = w.offset >= 0;
                            return (
                              <div
                                key={w.offset}
                                className="flex flex-col items-center gap-1.5"
                              >
                                {isDemoOrPost && w.liftPct != null ? (
                                  <span
                                    className="text-xs font-semibold px-1.5 py-0.5 rounded tab-num"
                                    style={{
                                      background:
                                        w.liftPct >= 0 ? okBg : "#f3f4ef",
                                      color: w.liftPct >= 0 ? okInk : muted,
                                    }}
                                  >
                                    {fmtPitchPct(w.liftPct, true)}
                                  </span>
                                ) : (
                                  <span className="text-xs text-recap-muted">
                                    Base
                                  </span>
                                )}
                                <span
                                  className="text-xs font-bold tab-num text-recap-text"
                                >
                                  {w.avgUnits}
                                </span>
                                <div
                                  className="w-full max-w-[68px] rounded-t-lg transition-[height,background-color]"
                                  style={{
                                    height: pct,
                                    background: isDemoOrPost
                                      ? accentHex
                                      : "#c8ccbe",
                                  }}
                                />
                                <span
                                  className="text-xs font-medium text-center leading-tight text-recap-text"
                                >
                                  {w.label}
                                </span>
                              </div>
                            );
                          });
                        })()}
                      </div>
                      {data.posHalo.note ? (
                        <p className="text-xs text-recap-muted">
                          {data.posHalo.note}
                        </p>
                      ) : null}
                    </div>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div
                      className="rounded-xl p-5 space-y-3"
                      style={{
                        border: `1px solid ${border}`,
                        background: "#fafaf6",
                      }}
                    >
                      <p className="text-xs font-medium text-recap-muted">
                        Top activated doors: units sold vs samples distributed
                      </p>
                      {(() => {
                        const top = (data.topStoreWins || []).slice(0, 6);
                        const maxU = Math.max(
                          1,
                          ...top.map((r) =>
                            Number(
                              r.adjustedRegisterUnits ?? r.repObservedUnits ?? 0,
                            ),
                          ),
                        );
                        return (
                          <div className="space-y-2.5">
                            {top.map((r, rIdx) => {
                              const units = Number(
                                r.adjustedRegisterUnits ??
                                  r.repObservedUnits ??
                                  0,
                              );
                              const widthPct = computeMicroBarPct(units, maxU);
                              return (
                                <div
                                  key={`${r.storeLabel}-${rIdx}`}
                                  className="space-y-1"
                                >
                                  <div className="flex items-center justify-between text-xs gap-2">
                                    <span
                                      className="font-semibold truncate text-recap-text"
                                    >
                                      {r.storeLabel || "Store"}
                                    </span>
                                    <span
                                      className="tab-num shrink-0 text-recap-muted"
                                    >
                                      <strong className="text-recap-text">
                                        {fmtPitchNum(units)}
                                      </strong>{" "}
                                      units · {fmtPitchNum(r.samplesDistributed)}{" "}
                                      samples
                                    </span>
                                  </div>
                                  <div
                                    className="h-2.5 w-full rounded-full overflow-hidden"
                                    style={{ background: "#e8eae1" }}
                                  >
                                    <div
                                      className="h-full rounded-full"
                                      style={{
                                        width: `${widthPct}%`,
                                        background: accentHex,
                                      }}
                                    />
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        );
                      })()}
                    </div>
                    <p className="text-xs text-recap-muted">
                      {data.posHalo?.note ||
                        "Connect retailer POS sales feeds to unlock 2–4 week post-demo register velocity halo alongside rep-observed velocity."}
                    </p>
                  </div>
                )
              ) : null}

              {slide.id === "shelf" && data.shelfCompliance ? (
                <div className="space-y-5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {[
                      {
                        label: "On-Shelf Availability (OSA)",
                        value: fmtPitchPct(data.shelfCompliance.osaRatePct),
                        pct: data.shelfCompliance.osaRatePct ?? 0,
                        detail: `${data.shelfCompliance.onShelfCount} of ${data.shelfCompliance.auditedVisits} audited visits confirmed on shelf`,
                        ok: (data.shelfCompliance.osaRatePct ?? 0) >= 85,
                      },
                      {
                        label: "Price Tag Compliance",
                        value: fmtPitchPct(data.shelfCompliance.priceTagRatePct),
                        pct: data.shelfCompliance.priceTagRatePct ?? 0,
                        detail: `${data.shelfCompliance.priceTagVisibleCount} of ${data.shelfCompliance.auditedVisits} audited visits with legible shelf price tag`,
                        ok: (data.shelfCompliance.priceTagRatePct ?? 0) >= 80,
                      },
                    ].map((meter) => (
                      <div
                        key={meter.label}
                        className="rounded-xl p-5 space-y-3"
                        style={{
                          border: `1px solid ${border}`,
                          background: "#fafaf6",
                        }}
                      >
                        <div className="flex items-baseline justify-between gap-2">
                          <p
                            className="text-xs font-medium text-recap-muted"
                          >
                            {meter.label}
                          </p>
                          <span
                            className="display text-3xl font-bold tab-num"
                            style={{ color: meter.ok ? okInk : warnInk }}
                          >
                            {meter.value}
                          </span>
                        </div>
                        <div
                          className="h-3 w-full rounded-full overflow-hidden"
                          style={{ background: "#e5e7dd" }}
                        >
                          <div
                            className="h-full rounded-full"
                            style={{
                              width: `${Math.min(100, Math.max(0, meter.pct))}%`,
                              background: meter.ok ? okInk : warnInk,
                            }}
                          />
                        </div>
                        <p className="text-xs text-recap-muted">
                          {meter.detail}
                        </p>
                      </div>
                    ))}
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    {[
                      {
                        label: "Audited visits",
                        value: fmtPitchNum(data.shelfCompliance.auditedVisits),
                      },
                      {
                        label: "Avg facings",
                        value:
                          data.shelfCompliance.avgFacings != null
                            ? String(data.shelfCompliance.avgFacings)
                            : "—",
                      },
                      {
                        label: "Median shelf price",
                        value: data.shelfCompliance.medianPrice
                          ? `$${data.shelfCompliance.medianPrice}`
                          : "—",
                      },
                      {
                        label: "OOS gaps flagged",
                        value: fmtPitchNum(data.shelfCompliance.oosGapsFlagged),
                      },
                    ].map((cell) => (
                      <div
                        key={cell.label}
                        className="rounded-xl p-4 bg-recap-surface border border-recap-border"
                      >
                        <p
                          className="text-xs font-medium text-recap-muted"
                        >
                          {cell.label}
                        </p>
                        <p
                          className="display text-2xl font-bold mt-1 tab-num text-recap-text"
                        >
                          {cell.value}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}

              {slide.id === "merchandising" && data.merchandisingLift?.available ? (
                <div className="space-y-5">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div
                      className="rounded-xl p-4"
                      style={{
                        border: `1px solid ${okBorder}`,
                        background: okBg,
                      }}
                    >
                      <p
                        className="text-xs font-semibold"
                        style={{ color: okInk }}
                      >
                        Cooler / Endcap vs. Main Aisle
                      </p>
                      <p
                        className="display text-2xl font-bold mt-1 tab-num"
                        style={{ color: okInk }}
                      >
                        {data.merchandisingLift.secondaryDisplayMultiplier != null
                          ? `${data.merchandisingLift.secondaryDisplayMultiplier.toFixed(2)}x`
                          : data.merchandisingLift.placements[0]?.avgUnitsPerDemo != null
                            ? `${data.merchandisingLift.placements[0].avgUnitsPerDemo} units/demo`
                            : "—"}
                      </p>
                      <p className="text-xs mt-1" style={{ color: okInk }}>
                        {data.merchandisingLift.aisleAvgUnits != null
                          ? `vs. ${data.merchandisingLift.aisleAvgUnits} avg units/demo on main aisle`
                          : `${fmtPitchNum(data.merchandisingLift.auditedVisits)} audited placement demos`}
                      </p>
                    </div>

                    <div
                      className="rounded-xl p-4 bg-recap-surface border border-recap-border"
                    >
                      <p
                        className="text-xs font-medium text-recap-muted"
                      >
                        Promo-Tag Velocity Lift
                      </p>
                      <p
                        className="display text-2xl font-bold mt-1 tab-num text-recap-text"
                      >
                        {data.merchandisingLift.promoTag?.unitsMultiplier != null
                          ? `${data.merchandisingLift.promoTag.unitsMultiplier.toFixed(2)}x`
                          : data.merchandisingLift.promoTag?.conversionDeltaPts != null
                            ? `${data.merchandisingLift.promoTag.conversionDeltaPts > 0 ? "+" : ""}${data.merchandisingLift.promoTag.conversionDeltaPts} pp`
                            : "—"}
                      </p>
                      <p className="text-xs mt-1 text-recap-muted">
                        {data.merchandisingLift.promoTag?.conversionDeltaPts != null
                          ? `${data.merchandisingLift.promoTag.conversionDeltaPts > 0 ? "+" : ""}${data.merchandisingLift.promoTag.conversionDeltaPts} pp conversion with visible promo tag`
                          : "Promo shelf tag vs. standard everyday shelf tag"}
                      </p>
                    </div>

                    <div
                      className="rounded-xl p-4 bg-recap-surface border border-recap-border"
                    >
                      <p
                        className="text-xs font-medium text-recap-muted"
                      >
                        Optimal Price &amp; Shelf Facings
                      </p>
                      <p
                        className="display text-2xl font-bold mt-1 tab-num text-recap-text"
                      >
                        {data.merchandisingLift.priceElasticity?.optimalTierLabel ||
                          (data.merchandisingLift.beforeAfterPairs[0]?.latestFacings != null
                            ? `${data.merchandisingLift.beforeAfterPairs[0].latestFacings} facings`
                            : "Verified")}
                      </p>
                      <p className="text-xs mt-1 text-recap-muted">
                        {data.merchandisingLift.priceElasticity?.promoVsPremiumMultiplier != null
                          ? `${data.merchandisingLift.priceElasticity.promoVsPremiumMultiplier.toFixed(2)}x volume vs. premium price tier`
                          : `${data.merchandisingLift.beforeAfterPairs.length} repeat-visit shelf progressions`}
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                    {data.merchandisingLift.placements.length > 0 ? (
                      <div
                        className={
                          data.merchandisingLift.beforeAfterPairs.some(
                            (p) => p.beforePhotoUrl && p.afterPhotoUrl,
                          )
                            ? "lg:col-span-6 space-y-3"
                            : "lg:col-span-12 space-y-3"
                        }
                      >
                        <h3
                          className="text-sm font-semibold m-0 text-recap-text"
                        >
                          Velocity by In-Store Placement
                        </h3>
                        <div
                          className="overflow-x-auto rounded-xl border border-recap-border"
                        >
                          <table className="w-full text-xs sm:text-sm border-collapse">
                            <thead>
                              <tr
                                className="text-left text-xs uppercase tracking-wider"
                                style={{
                                  background: "#f8f8f4",
                                  color: muted,
                                  borderBottom: `1px solid ${border}`,
                                }}
                              >
                                <PitchSortTh
                                  label="Placement"
                                  align="left"
                                  active={placementSort.key === "label"}
                                  dir={placementSort.dir}
                                  onClick={() => togglePlacementSort("label")}
                                />
                                <PitchSortTh
                                  label="Demos"
                                  active={placementSort.key === "visits"}
                                  dir={placementSort.dir}
                                  onClick={() => togglePlacementSort("visits")}
                                />
                                <PitchSortTh
                                  label="Units / Demo"
                                  active={placementSort.key === "avgUnitsPerDemo"}
                                  dir={placementSort.dir}
                                  onClick={() => togglePlacementSort("avgUnitsPerDemo")}
                                />
                                <PitchSortTh
                                  label="Conv %"
                                  active={placementSort.key === "conversionPct"}
                                  dir={placementSort.dir}
                                  onClick={() => togglePlacementSort("conversionPct")}
                                />
                                <PitchSortTh
                                  label="Lift vs. Aisle"
                                  active={placementSort.key === "liftVsAislePct"}
                                  dir={placementSort.dir}
                                  onClick={() => togglePlacementSort("liftVsAislePct")}
                                />
                              </tr>
                            </thead>
                            <tbody>
                              {sortedPlacements.map((pl) => (
                                <tr
                                  key={pl.level || pl.label}
                                  className="border-b border-recap-border"
                                >
                                  <td className="py-2.5 px-3 font-semibold text-recap-text">
                                    {pl.label}
                                  </td>
                                  <td className="py-2.5 px-3 text-right tab-num text-recap-text">
                                    {fmtPitchNum(pl.visits)}
                                  </td>
                                  <td className="py-2.5 px-3 text-right tab-num font-semibold text-recap-text">
                                    <div className="inline-flex flex-col items-end min-w-[56px]">
                                      <span>
                                        {pl.avgUnitsPerDemo != null
                                          ? pl.avgUnitsPerDemo
                                          : "—"}
                                      </span>
                                      <PitchMicroBar
                                        pct={computeMicroBarPct(
                                          pl.avgUnitsPerDemo,
                                          placementMaxUnits,
                                        )}
                                        color={accentHex}
                                        kind="placement-units"
                                      />
                                    </div>
                                  </td>
                                  <td className="py-2.5 px-3 text-right tab-num text-recap-text">
                                    <div className="inline-flex flex-col items-end min-w-[52px]">
                                      <span>{fmtPitchPct(pl.conversionPct)}</span>
                                      <PitchMicroBar
                                        pct={computeMicroBarPct(
                                          pl.conversionPct,
                                          placementMaxConv,
                                        )}
                                        color={okInk}
                                        kind="placement-conv"
                                      />
                                    </div>
                                  </td>
                                  <td
                                    className="py-2.5 px-3 text-right tab-num font-semibold"
                                    style={{
                                      color:
                                        (pl.liftVsAislePct ?? 0) > 0 ? okInk : muted,
                                    }}
                                  >
                                    {pl.liftVsAislePct != null
                                      ? fmtPitchPct(pl.liftVsAislePct, true)
                                      : "Baseline"}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                            <tfoot>
                              <tr
                                className="font-semibold tab-num"
                                style={{ background: "#f8f8f4", color: ink }}
                              >
                                <td className="py-2.5 px-3">Weighted avg / total</td>
                                <td className="py-2.5 px-3 text-right">
                                  {fmtPitchNum(placementTotals.visits)}
                                </td>
                                <td className="py-2.5 px-3 text-right">
                                  {placementWeightedUnitsPerDemo != null
                                    ? placementWeightedUnitsPerDemo
                                    : "—"}
                                </td>
                                <td className="py-2.5 px-3 text-right">
                                  {fmtPitchPct(placementWeightedConv)}
                                </td>
                                <td className="py-2.5 px-3 text-right text-recap-muted">
                                  {data.merchandisingLift.secondaryDisplayMultiplier != null
                                    ? `${data.merchandisingLift.secondaryDisplayMultiplier.toFixed(2)}x`
                                    : "—"}
                                </td>
                              </tr>
                            </tfoot>
                          </table>
                        </div>
                      </div>
                    ) : null}

                    {(() => {
                      const photoPairs = data.merchandisingLift.beforeAfterPairs.filter(
                        (p) => p.beforePhotoUrl && p.afterPhotoUrl,
                      );
                      if (photoPairs.length === 0) return null;
                      const safeIdx = Math.min(merchPairIdx, photoPairs.length - 1);
                      const pair = photoPairs[safeIdx];
                      return (
                        <div
                          className={
                            data.merchandisingLift.placements.length > 0
                              ? "lg:col-span-6 space-y-2.5"
                              : "lg:col-span-12 space-y-2.5"
                          }
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <h3
                              className="text-sm font-semibold m-0 text-recap-text"
                            >
                              Repeat-Visit Shelf Progression · {pair.storeName}
                            </h3>
                            {photoPairs.length > 1 ? (
                              <div className="flex flex-wrap gap-1">
                                {photoPairs.map((cand, cIdx) => (
                                  <button
                                    key={`${cand.storeName}-${cIdx}`}
                                    type="button"
                                    onClick={() => setMerchPairIdx(cIdx)}
                                    className="px-2 py-0.5 rounded-full text-xs font-medium cursor-pointer"
                                    style={
                                      cIdx === safeIdx
                                        ? {
                                            background: ink,
                                            color: "#ffffff",
                                          }
                                        : {
                                            background: "#f4f5ef",
                                            color: muted,
                                            border: `1px solid ${border}`,
                                          }
                                    }
                                  >
                                    {cand.storeName}
                                  </button>
                                ))}
                              </div>
                            ) : null}
                          </div>
                          <BeforeAfterPhotoSlider
                            beforeUrl={pair.beforePhotoUrl!}
                            afterUrl={pair.afterPhotoUrl!}
                            beforeDate={pair.beforePhotoDate || pair.firstDate}
                            afterDate={pair.afterPhotoDate || pair.latestDate}
                            storeName={pair.storeName}
                            firstFacings={pair.firstFacings}
                            latestFacings={pair.latestFacings}
                            facingsDelta={pair.facingsDelta}
                            visitCount={pair.visitCount}
                            lightTheme
                          />
                        </div>
                      );
                    })()}
                  </div>
                </div>
              ) : null}

              {slide.id === "shelf-concept" && data.brand?.shelfConceptImageUrl ? (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span
                      className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold"
                      style={{
                        background: "#f4f5ef",
                        color: ink,
                        border: `1px solid ${border}`,
                      }}
                    >
                      {data.brand.shelfConceptFormat || "16:9 Retailer Lookbook Plate"}
                    </span>
                    <span className="mono text-xs text-recap-muted">
                      Proposed retail placement
                    </span>
                  </div>
                  <div
                    data-testid="public-pitch-shelf-concept-plate"
                    className="aspect-[16/9] w-full rounded-xl overflow-hidden editorial-photo-frame"
                    style={{
                      background: "#14160f",
                      border: `1px solid ${border}`,
                      boxShadow: "var(--spark-elev-1, 0 8px 24px rgba(20, 22, 15, 0.08))",
                    }}
                  >
                    <img
                      src={data.brand.shelfConceptImageUrl}
                      alt={`${brandDisplayName || "Brand"} proposed shelf and cold-box placement`}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  {data.brand.shelfConceptNote ? (
                    <div
                      className="rounded-xl p-4"
                      style={{
                        background: "#fafaf6",
                        border: `1px solid ${border}`,
                      }}
                    >
                      <p
                        className="text-xs font-semibold mb-1 text-recap-muted"
                      >
                        Merchandising &amp; Fixture Spec
                      </p>
                      <p className="text-sm leading-relaxed text-recap-text">
                        {data.brand.shelfConceptNote}
                      </p>
                    </div>
                  ) : null}
                </div>
              ) : null}

              {slide.id === "stores" ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {(data.topStoreWins || []).map((row, i) => (
                    <div
                      key={`${row.storeLabel}-${i}`}
                      className="rounded-xl p-4 space-y-1.5"
                      style={{
                        border: `1px solid ${border}`,
                        background: "#fafaf6",
                      }}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="font-semibold text-sm text-recap-text">
                          {String(row.storeLabel || "Store")}
                        </p>
                        <span
                          className="text-xs font-medium px-2 py-0.5 rounded-md shrink-0 tab-num bg-recap-surface text-recap-muted border border-recap-border"
                        >
                          {fmtPitchNum(row.visits)}{" "}
                          {Number(row.visits) === 1 ? "visit" : "visits"}
                        </span>
                      </div>
                      {[row.retailerBanner, row.market].filter(Boolean).length >
                      0 ? (
                        <p className="text-xs text-recap-muted">
                          {[row.retailerBanner, row.market]
                            .filter(Boolean)
                            .join(" · ")}
                        </p>
                      ) : null}
                      <p
                        className="text-xs pt-0.5 tab-num font-medium text-recap-text"
                      >
                        {fmtPitchNum(row.samplesDistributed)} samples ·{" "}
                        {fmtPitchNum(row.repObservedUnits)} rep units
                        {row.adjustedRegisterUnits != null
                          ? ` · ${fmtPitchNum(row.adjustedRegisterUnits)} register`
                          : ""}
                      </p>
                      {row.highlight ? (
                        <p
                          className="text-xs pt-1 leading-snug text-recap-muted"
                        >
                          {String(row.highlight)}
                        </p>
                      ) : null}
                    </div>
                  ))}
                </div>
              ) : null}

              {slide.id === "skus" && sortedWinningSkus.length > 0 ? (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm border-collapse">
                    <thead>
                      <tr
                        className="text-left text-xs uppercase tracking-wider border-b border-recap-border text-recap-muted"
                      >
                        <PitchSortTh
                          label="SKU"
                          align="left"
                          active={skuSort.key === "skuName"}
                          dir={skuSort.dir}
                          onClick={() => toggleSkuSort("skuName")}
                          className="py-2 pl-0 pr-3"
                        />
                        <PitchSortTh
                          label="Demos"
                          active={skuSort.key === "demosCount"}
                          dir={skuSort.dir}
                          onClick={() => toggleSkuSort("demosCount")}
                          className="py-2"
                        />
                        <PitchSortTh
                          label="Sampled"
                          active={skuSort.key === "samplesCount"}
                          dir={skuSort.dir}
                          onClick={() => toggleSkuSort("samplesCount")}
                          className="py-2"
                        />
                        <PitchSortTh
                          label="Units sold"
                          active={skuSort.key === "unitsSold"}
                          dir={skuSort.dir}
                          onClick={() => toggleSkuSort("unitsSold")}
                          className="py-2"
                        />
                        <PitchSortTh
                          label="Units / demo"
                          active={skuSort.key === "unitsPerDemo"}
                          dir={skuSort.dir}
                          onClick={() => toggleSkuSort("unitsPerDemo")}
                          className="py-2"
                        />
                        <PitchSortTh
                          label="Conversion"
                          active={skuSort.key === "conversionPct"}
                          dir={skuSort.dir}
                          onClick={() => toggleSkuSort("conversionPct")}
                          className="py-2"
                        />
                        <PitchSortTh
                          label="Share"
                          active={skuSort.key === "sharePct"}
                          dir={skuSort.dir}
                          onClick={() => toggleSkuSort("sharePct")}
                          className="py-2 pr-0"
                        />
                      </tr>
                    </thead>
                    <tbody>
                      {sortedWinningSkus.map((sku, sIdx) => (
                        <tr
                          key={`${sku.skuName}-${sIdx}`}
                          className="border-b border-recap-border"
                        >
                          <td className="py-2.5 pr-3">
                            <p className="font-semibold text-recap-text">
                              {sku.skuName}
                            </p>
                            {sku.category ? (
                              <p className="text-xs text-recap-muted">
                                {sku.category}
                              </p>
                            ) : null}
                          </td>
                          <td className="py-2.5 px-3 text-right tab-num text-recap-text">
                            {fmtPitchNum(sku.demosCount)}
                          </td>
                          <td className="py-2.5 px-3 text-right tab-num text-recap-text">
                            <div className="inline-flex flex-col items-end min-w-[54px]">
                              <span>{fmtPitchNum(sku.samplesCount)}</span>
                              <PitchMicroBar
                                pct={computeMicroBarPct(
                                  sku.samplesCount,
                                  skuMaxSamples,
                                )}
                                color="rgba(20, 22, 15, 0.32)"
                                kind="sku-samples"
                              />
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-right tab-num font-semibold text-recap-text">
                            <div className="inline-flex flex-col items-end min-w-[54px]">
                              <span>{fmtPitchNum(sku.unitsSold)}</span>
                              <PitchMicroBar
                                pct={computeMicroBarPct(
                                  sku.unitsSold,
                                  skuMaxUnits,
                                )}
                                color={accentHex}
                                kind="sku-units"
                              />
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-right tab-num font-semibold" style={{ color: okInk }}>
                            <div className="inline-flex flex-col items-end min-w-[48px]">
                              <span>
                                {sku.unitsPerDemo != null ? sku.unitsPerDemo : "—"}
                              </span>
                              <PitchMicroBar
                                pct={computeMicroBarPct(
                                  sku.unitsPerDemo,
                                  skuMaxUnitsPerDemo,
                                )}
                                color={okInk}
                                kind="sku-velocity"
                              />
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-right tab-num text-recap-text">
                            {fmtPitchPct(sku.conversionPct)}
                          </td>
                          <td className="py-2.5 pl-3 text-right tab-num text-recap-muted">
                            {fmtPitchPct(sku.sharePct)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr
                        className="font-semibold tab-num text-xs sm:text-sm"
                        style={{ background: "#f8f8f4", color: ink }}
                      >
                        <td className="py-2.5 pr-3">
                          Total ({sortedWinningSkus.length}{" "}
                          {sortedWinningSkus.length === 1 ? "SKU" : "SKUs"})
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          {fmtPitchNum(skuTotals.demos)}
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          {fmtPitchNum(skuTotals.samples)}
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          {fmtPitchNum(skuTotals.units)}
                        </td>
                        <td className="py-2.5 px-3 text-right" style={{ color: okInk }}>
                          {skuWeightedUnitsPerDemo != null ? skuWeightedUnitsPerDemo : "—"}
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          {fmtPitchPct(skuWeightedConv)}
                        </td>
                        <td className="py-2.5 pl-3 text-right text-recap-muted">
                          {skuTotals.share > 0 ? fmtPitchPct(Math.round(skuTotals.share)) : "—"}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              ) : null}

              {slide.id === "voice" && data.shopperVoice ? (
                <div className="space-y-4">
                  {data.shopperVoice.themes.length > 0 ? (
                    <div
                      className="flex flex-wrap items-center gap-2"
                      role="group"
                      aria-label="Filter shopper quotes by theme"
                    >
                      <button
                        type="button"
                        aria-pressed={voiceThemeFilter === null}
                        onClick={() => setVoiceThemeFilter(null)}
                        className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold cursor-pointer transition"
                        style={
                          voiceThemeFilter === null
                            ? {
                                background: ink,
                                color: "#ffffff",
                                border: `1px solid ${ink}`,
                              }
                            : {
                                background: "#ffffff",
                                color: ink,
                                border: `1px solid ${border}`,
                              }
                        }
                      >
                        <span>All</span>
                        <span className="tab-num opacity-75">
                          · {allVoiceQuotes.length}
                        </span>
                      </button>
                      {data.shopperVoice.themes.map((t, tIdx) => {
                        const active = voiceThemeFilter === t.label;
                        return (
                          <button
                            key={`${t.label}-${tIdx}`}
                            type="button"
                            aria-pressed={active}
                            onClick={() =>
                              setVoiceThemeFilter((prev) =>
                                prev === t.label ? null : t.label,
                              )
                            }
                            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium cursor-pointer transition"
                            style={
                              active
                                ? {
                                    background: ink,
                                    color: "#ffffff",
                                    border: `1px solid ${ink}`,
                                  }
                                : {
                                    background: t.section === "liked" ? okBg : "#f4f5ef",
                                    color: t.section === "liked" ? okInk : ink,
                                    border: `1px solid ${
                                      t.section === "liked" ? okBorder : border
                                    }`,
                                  }
                            }
                          >
                            <span>{t.label}</span>
                            {t.recapCount > 0 ? (
                              <span className="tab-num opacity-75">
                                · {t.recapCount}
                              </span>
                            ) : null}
                          </button>
                        );
                      })}
                      {voiceThemeFilter ? (
                        <button
                          type="button"
                          onClick={() => setVoiceThemeFilter(null)}
                          className="text-xs font-semibold underline bg-transparent border-0 p-0 ml-1 cursor-pointer text-recap-muted"
                        >
                          Clear ({filteredVoiceQuotes.length} of {allVoiceQuotes.length})
                        </button>
                      ) : null}
                    </div>
                  ) : null}

                  {filteredVoiceQuotes.length === 0 ? (
                    <div
                      className="rounded-xl p-4 flex flex-wrap items-center justify-between gap-2 text-xs"
                      style={{ background: "#fafaf6", border: `1px solid ${border}` }}
                    >
                      <span className="text-recap-muted">
                        No verbatim quotes tagged to “{voiceThemeFilter}”.
                      </span>
                      <button
                        type="button"
                        onClick={() => setVoiceThemeFilter(null)}
                        className="font-semibold underline bg-transparent border-0 p-0 cursor-pointer text-recap-text"
                      >
                        Show all quotes
                      </button>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {filteredVoiceQuotes.slice(0, 6).map((q, qIdx) => (
                        <blockquote
                          key={`${q.label}-${qIdx}`}
                          className="rounded-xl p-4 space-y-2 m-0"
                          style={{
                            border: `1px solid ${border}`,
                            background: "#fafaf6",
                          }}
                        >
                          <p
                            className="text-xs font-semibold"
                            style={{
                              color: q.section === "liked" ? okInk : muted,
                            }}
                          >
                            {q.label || sectionLabel(q.section)}
                          </p>
                          <p
                            className="editorial-serif italic text-[15px] leading-relaxed text-recap-text"
                          >
                            “{q.quote}”
                          </p>
                        </blockquote>
                      ))}
                    </div>
                  )}
                  <p className="text-xs tab-num text-recap-muted">
                    {voiceThemeFilter
                      ? `Showing ${filteredVoiceQuotes.length} of ${allVoiceQuotes.length} quotes · `
                      : ""}
                    Synthesized from {fmtPitchNum(data.shopperVoice.commentCount)}{" "}
                    verified shopper comments across{" "}
                    {fmtPitchNum(data.shopperVoice.recapCount)} approved recaps.
                  </p>
                </div>
              ) : null}

              {slide.id.startsWith("photos-") && "photos" in slide ? (
                <div className="space-y-3">
                  {photoFilterMeta.pills.length > 0 ? (
                    <div
                      className="no-print print:hidden flex flex-wrap items-center gap-1.5"
                      role="group"
                      aria-label="Filter proof photos by category"
                    >
                      <button
                        type="button"
                        aria-pressed={photoCategoryFilter === null}
                        onClick={() => setPhotoCategoryFilter(null)}
                        className="px-2.5 py-1 rounded-full text-xs font-semibold cursor-pointer transition"
                        style={
                          photoCategoryFilter === null
                            ? {
                                background: ink,
                                color: "#ffffff",
                                border: `1px solid ${ink}`,
                              }
                            : {
                                background: "#ffffff",
                                color: ink,
                                border: `1px solid ${border}`,
                              }
                        }
                      >
                        All ({photos.length})
                      </button>
                      {photoFilterMeta.pills.map((pill) => {
                        const active = photoCategoryFilter === pill.label;
                        return (
                          <button
                            key={pill.label}
                            type="button"
                            aria-pressed={active}
                            onClick={() =>
                              setPhotoCategoryFilter((prev) =>
                                prev === pill.label ? null : pill.label,
                              )
                            }
                            className="px-2.5 py-1 rounded-full text-xs font-medium cursor-pointer transition tab-num"
                            style={
                              active
                                ? {
                                    background: ink,
                                    color: "#ffffff",
                                    border: `1px solid ${ink}`,
                                  }
                                : {
                                    background: "#f4f5ef",
                                    color: ink,
                                    border: `1px solid ${border}`,
                                  }
                            }
                          >
                            {pill.label} ({pill.count})
                          </button>
                        );
                      })}
                      {photoCategoryFilter ? (
                        <button
                          type="button"
                          onClick={() => setPhotoCategoryFilter(null)}
                          className="text-xs font-semibold underline bg-transparent border-0 p-0 ml-1 cursor-pointer text-recap-muted"
                        >
                          Clear
                        </button>
                      ) : null}
                    </div>
                  ) : null}
                  {(() => {
                    const slideVisiblePhotos = photoCategoryFilter
                      ? filteredReadoutPhotos
                      : slide.photos;
                    if (slideVisiblePhotos.length === 0) {
                      return (
                        <div
                          className="rounded-xl p-4 flex flex-wrap items-center justify-between gap-2 text-xs"
                          style={{
                            background: "#fafaf6",
                            border: `1px solid ${border}`,
                          }}
                        >
                          <span className="text-recap-muted">
                            No photos tagged to “{photoCategoryFilter}”.
                          </span>
                          <button
                            type="button"
                            onClick={() => setPhotoCategoryFilter(null)}
                            className="font-semibold underline bg-transparent border-0 p-0 cursor-pointer text-recap-text"
                          >
                            Show all photos
                          </button>
                        </div>
                      );
                    }
                    return (
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                        {slideVisiblePhotos.map((p) => {
                          const globalIdx = photos.findIndex(
                            (all) =>
                              (p.id && all.id === p.id) || all.url === p.url,
                          );
                          return (
                            <button
                              key={p.id || p.url}
                              type="button"
                              className="rounded-xl overflow-hidden text-left transition hover:opacity-95 cursor-pointer bg-recap-surface border border-recap-border"
                              onClick={() =>
                                setLightboxIndex(globalIdx >= 0 ? globalIdx : 0)
                              }
                            >
                              <RecapPhotoImg
                                displayUrl={p.url}
                                rawUrl={p.url}
                                width={800}
                                alt={p.caption || p.store || "Demo photo"}
                                className="w-full aspect-[4/3]"
                              />
                              <div className="p-2.5 space-y-0.5">
                                <p
                                  className="text-xs font-semibold text-recap-text"
                                >
                                  {p.store || p.retailer || "Store"}
                                </p>
                                {p.caption ? (
                                  <p
                                    className="text-xs leading-snug text-recap-text"
                                  >
                                    {p.caption}
                                  </p>
                                ) : null}
                                <p
                                  className="text-xs tab-num text-recap-muted"
                                >
                                  {[p.market, p.eventDate]
                                    .filter(Boolean)
                                    .join(" · ")}
                                </p>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    );
                  })()}
                </div>
              ) : null}
            </>
          )}
        </div>
      </section>
    );
  };

  return (
    <PublicPaperAppearanceGuard className="min-h-dvh">
      <TenantBrandedRecap
        cssVariables={data.brand?.cssVariables}
        primary={data.brand?.primary}
        className="min-h-dvh"
      >
        <div data-public-leavebehind="pitch-deck">
          <RecapDocument
            page
            brandName={brandDisplayName}
            actions={
              <PublicShareHeader
                embedded
                ariaLabel="Buyer deck share and print actions"
                onCopyLink={handleCopyLink}
                showCopyLink
                showPrint
                copiedLabel="Copied"
                printLabel="Save PDF"
                className="shrink-0 spark-leavebehind-toolbar bg-recap-surface text-recap-text border border-recap-border"
                extraActions={
                  <>
              <button
                type="button"
                aria-label="Switch presentation layout"
                onClick={() =>
                  setViewMode((m) => (m === "readout" ? "deck" : "readout"))
                }
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition hover:opacity-85 cursor-pointer whitespace-nowrap"
              >
                {viewMode === "readout" ? (
                  <>
                    <Presentation size={13} strokeWidth={1.75} />
                    <span>Deck</span>
                  </>
                ) : (
                  <>
                    <FileText size={13} strokeWidth={1.75} />
                    <span>Readout</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => void handleCopyBrief()}
                className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition hover:opacity-85 cursor-pointer whitespace-nowrap"
                style={{
                  border: `1px solid ${copiedBrief ? okBorder : border}`,
                  background: copiedBrief ? okBg : "#ffffff",
                  color: copiedBrief ? okInk : ink,
                }}
              >
                {copiedBrief ? (
                  <Check size={13} strokeWidth={1.75} />
                ) : (
                  <Copy size={13} strokeWidth={1.75} />
                )}
                <span className="hidden md:inline">
                  {copiedBrief ? "Brief copied" : "Copy brief"}
                </span>
              </button>
              <button
                type="button"
                disabled={exportingPptx}
                onClick={() => void handleDownloadPptx()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-[transform,opacity] duration-150 hover:opacity-90 active:scale-[0.98] disabled:opacity-60 cursor-pointer whitespace-nowrap"
                style={{
                  background: "#14160f",
                  color: "#ffffff",
                  border: "1px solid #14160f",
                }}
              >
                <Download size={13.5} strokeWidth={1.75} aria-hidden />
                <span>{exportingPptx ? "Building .pptx…" : "Download .pptx"}</span>
              </button>
                  </>
                }
                trailingActions={
              <div ref={moreContainerRef} className="relative">
                <button
                  type="button"
                  aria-label="More options"
                  aria-haspopup="menu"
                  aria-expanded={moreOpen}
                  onClick={() => setMoreOpen((v) => !v)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition hover:opacity-85 cursor-pointer"
                  style={{
                    border: `1px solid ${border}`,
                    background: "#ffffff",
                    color: ink,
                  }}
                >
                  <MoreHorizontal size={14} strokeWidth={1.75} />
                  <span className="hidden sm:inline">More</span>
                </button>
                {moreOpen ? (
                  <div
                    role="menu"
                    aria-label="Deck actions"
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
                      onClick={() => void handleCopyLink()}
                      className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-left transition hover:bg-spark-bg cursor-pointer"
                      style={{ color: ink }}
                    >
                      <span className="inline-flex items-center gap-2">
                        {copiedLink ? (
                          <Check size={13} strokeWidth={1.75} style={{ color: okInk }} />
                        ) : (
                          <Copy size={13} strokeWidth={1.75} />
                        )}
                        {copiedLink ? "Copied" : "Copy link"}
                      </span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        void handleCopyBrief();
                        setMoreOpen(false);
                      }}
                      className="sm:hidden w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-left transition hover:bg-spark-bg cursor-pointer"
                      style={{ color: ink }}
                    >
                      <span className="inline-flex items-center gap-2">
                        {copiedBrief ? (
                          <Check size={13} strokeWidth={1.75} style={{ color: okInk }} />
                        ) : (
                          <Copy size={13} strokeWidth={1.75} />
                        )}
                        {copiedBrief ? "Brief copied" : "Copy brief"}
                      </span>
                    </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMoreOpen(false);
                    const csv = buildPitchStoreCsv(data);
                    downloadCsvFile(
                      sanitizeCsvFilename(data.title || brandDisplayName || undefined, "store-data"),
                      csv,
                    );
                  }}
                  className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-left transition hover:bg-spark-bg cursor-pointer"
                  style={{ color: ink }}
                >
                  <FileSpreadsheet size={13} strokeWidth={1.85} />
                  Download CSV
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMoreOpen(false);
                    window.print();
                  }}
                  className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-left transition hover:bg-spark-bg cursor-pointer"
                  style={{ color: ink }}
                >
                  <FileDown size={13} strokeWidth={1.85} />
                  Save PDF
                </button>
                <div
                  role="separator"
                  className="my-1"
                  style={{ borderTop: `1px solid ${border}` }}
                />
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setViewMode("readout");
                    setMoreOpen(false);
                  }}
                  className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-left transition hover:bg-spark-bg cursor-pointer"
                  style={{ color: ink }}
                >
                  <span className="inline-flex items-center gap-2">
                    <FileText size={13} strokeWidth={1.85} />
                    Readout
                  </span>
                  {viewMode === "readout" ? (
                    <Check size={13} strokeWidth={2} style={{ color: okInk }} />
                  ) : null}
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setViewMode("deck");
                    setMoreOpen(false);
                  }}
                  className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-left transition hover:bg-spark-bg cursor-pointer"
                  style={{ color: ink }}
                >
                  <span className="inline-flex items-center gap-2">
                    <Presentation size={13} strokeWidth={1.85} />
                    Deck
                  </span>
                  {viewMode === "deck" ? (
                    <Check size={13} strokeWidth={2} style={{ color: okInk }} />
                  ) : null}
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setViewMode("scroll");
                    setMoreOpen(false);
                  }}
                  className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-left transition hover:bg-spark-bg cursor-pointer"
                  style={{ color: ink }}
                >
                  <span className="inline-flex items-center gap-2">
                    <LayoutGrid size={13} strokeWidth={1.85} />
                    All slides
                  </span>
                  {viewMode === "scroll" ? (
                    <Check size={13} strokeWidth={2} style={{ color: okInk }} />
                  ) : null}
                </button>
              </div>
            ) : null}
          </div>
                }
              />
      }
    >
      <main className="recap-doc-body space-y-5">
        {pptxNotice ? (
          <div
            role="status"
            data-no-print="true"
            className="no-print print:hidden rounded-lg px-3.5 py-2 text-xs font-medium"
            style={{
              background: okBg,
              color: okInk,
              border: `1px solid ${okBorder}`,
            }}
          >
            {pptxNotice}
          </div>
        ) : null}

        {!presenting && buyerQaItems.length > 0 ? (
          <section
            data-testid="public-pitch-buyer-qa"
            aria-label="Instant buyer Q&A"
            data-no-print="true"
            className="no-print print:hidden rounded-xl p-3.5 sm:p-4 space-y-3 bg-recap-surface border border-recap-border"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center gap-1.5">
                <HelpCircle
                  size={13.5}
                  strokeWidth={2}
                  className="text-recap-muted"
                  aria-hidden="true"
                />
                <span
                  className="text-xs font-semibold text-recap-muted"
                >
                  Instant Buyer Q&amp;A
                </span>
              </div>
              <span className="text-xs text-recap-muted">
                Computed directly from verified deck numbers
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Quick buyer questions">
              {buyerQaItems.map((item) => {
                const active = activeBuyerQaId === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() =>
                      setActiveBuyerQaId((prev) =>
                        prev === item.id ? null : item.id,
                      )
                    }
                    className="px-3 py-1.5 rounded-full text-xs font-semibold cursor-pointer transition"
                    style={
                      active
                        ? {
                            background: ink,
                            color: "#ffffff",
                            border: `1px solid ${ink}`,
                          }
                        : {
                            background: "#f8f8f4",
                            color: ink,
                            border: `1px solid ${border}`,
                          }
                    }
                  >
                    {item.question}
                  </button>
                );
              })}
            </div>
            {activeBuyerQa ? (
              <div
                data-testid="public-pitch-buyer-qa-answer"
                className="rounded-lg p-3.5 space-y-1.5"
                style={{
                  background: okBg,
                  border: `1px solid ${okBorder}`,
                }}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p
                      className="text-xs font-semibold m-0"
                      style={{ color: okInk }}
                    >
                      {activeBuyerQa.question} · {activeBuyerQa.headline}
                    </p>
                    <p
                      className="text-sm leading-relaxed m-0 mt-1 tab-num text-recap-text"
                    >
                      {activeBuyerQa.answer}
                    </p>
                    {activeBuyerQa.supporting ? (
                      <p
                        className="text-xs m-0 mt-1 text-recap-muted"
                      >
                        {activeBuyerQa.supporting}
                      </p>
                    ) : null}
                  </div>
                  <button
                    type="button"
                    aria-label="Close buyer answer"
                    onClick={() => setActiveBuyerQaId(null)}
                    className="p-1 rounded-md bg-transparent border-0 cursor-pointer shrink-0 text-recap-muted"
                  >
                    <X size={14} aria-hidden="true" />
                  </button>
                </div>
              </div>
            ) : null}
          </section>
        ) : null}

        {viewMode === "readout" ? (
          <article
            aria-label="Retail Buyer Proof Readout"
            className="rounded-xl overflow-hidden print:rounded-none print:shadow-none"
            style={{
              background: "#ffffff",
              border: `1px solid ${border}`,
              boxShadow: "var(--spark-elev-1, 0 8px 24px rgba(20, 22, 15, 0.08))",
            }}
          >
            <div className="h-1.5 w-full" style={{ background: accentHex }} />
            {data.brand?.pitchCoverImageUrl ? (
              <div
                data-testid="public-pitch-hero-cover"
                className="relative w-full aspect-[16/9] max-h-[340px] print:max-h-56 overflow-hidden editorial-photo-frame"
                style={{
                  background: "#14160f",
                  borderBottom: `1px solid ${border}`,
                }}
              >
                <img
                  src={data.brand.pitchCoverImageUrl}
                  alt={`${brandDisplayName || "Brand"} buyer proof pack editorial hero`}
                  className="w-full h-full object-cover"
                />
              </div>
            ) : null}
            <div className="p-6 sm:p-8 space-y-7">
              {/* Executive Masthead */}
              <header
                className="pb-5 space-y-2 border-b border-recap-border"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p
                    className="text-xs font-medium text-recap-muted"
                  >
                    {[
                      brandDisplayName || "Brand",
                      data.retailerFilter
                        ? `${data.retailerFilter} Buyer Readout`
                        : "Retail Buyer Proof Pack",
                      data.buyerName ? `Prepared for ${data.buyerName}` : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                  {periodLabel ? (
                    <span
                      className="text-xs font-medium px-2.5 py-1 rounded-md tab-num"
                      style={{
                        background: "#f4f5ef",
                        color: ink,
                        border: `1px solid ${border}`,
                      }}
                    >
                      {periodLabel}
                      {data.marketFilter ? ` · ${data.marketFilter}` : ""}
                    </span>
                  ) : null}
                </div>
                <h1
                  className="editorial-serif text-2xl sm:text-4xl font-medium"
                  style={{ color: ink, letterSpacing: "-0.02em", lineHeight: 1.1 }}
                >
                  {data.title || "Retail Buyer Proof Pack"}
                </h1>
                {data.subtitle ? (
                  <p className="text-sm sm:text-base text-recap-muted">
                    {data.subtitle}
                  </p>
                ) : null}
                {sellStory ? (
                  <p
                    className="text-sm sm:text-[15px] leading-relaxed pt-1 text-recap-text"
                  >
                    {sellStory}
                  </p>
                ) : null}
              </header>

              {/* Verified Velocity & Conversion Strip */}
              <section aria-label="Verified velocity metrics" className="spark-print-keep-together">
                <RecapKpiStrip items={kpiItems} />
              </section>

              {/* Executive Proof Summary: US Footprint, 2–4 Week POS Halo & Shelf Audit / OSA */}
              {((data.footprint && (data.footprint.states?.length ?? 0) > 0) ||
                (data.posHalo?.available && data.posHalo.weeks.length > 0) ||
                (data.shelfCompliance?.available && data.shelfCompliance.auditedVisits > 0)) ? (
                <div className="space-y-4">
                  {data.footprint && (data.footprint.states?.length ?? 0) > 0 ? (
                    <section
                      aria-label="US activation footprint summary"
                      className="rounded-xl p-4 sm:p-5 space-y-3 break-inside-avoid spark-print-keep-together"
                      style={{
                        background: "#fafaf6",
                        border: `1px solid ${border}`,
                      }}
                    >
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <h2
                          className="display text-base sm:text-lg font-semibold m-0"
                          style={{ color: ink, letterSpacing: "-0.02em" }}
                        >
                          US Footprint
                        </h2>
                        <span className="text-xs tab-num text-recap-muted">
                          {data.footprint.statesCount}{" "}
                          {data.footprint.statesCount === 1 ? "state" : "states"} ·{" "}
                          {data.footprint.marketsCount}{" "}
                          {data.footprint.marketsCount === 1 ? "market" : "markets"}
                        </span>
                      </div>
                      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
                        <div
                          className="lg:col-span-6 rounded-lg p-2.5 bg-recap-surface border border-recap-border"
                        >
                          <Suspense
                            fallback={
                              <div
                                className="w-full aspect-[800/490] rounded-xl spark-skeleton-bar"
                                aria-hidden="true"
                              />
                            }
                          >
                            <PitchFootprintMap
                              states={data.footprint.states || []}
                              accentHex={accentHex}
                            />
                          </Suspense>
                        </div>
                        <div className="lg:col-span-6 grid grid-cols-2 sm:grid-cols-3 gap-2">
                          {(showAllStates
                            ? sortedFootprintStates
                            : sortedFootprintStates.slice(0, 6)
                          ).map((st) => (
                            <div
                              key={st.state}
                              className="rounded-lg px-3 py-2 bg-recap-surface border border-recap-border"
                            >
                              <div className="flex items-baseline justify-between gap-1">
                                <span className="text-xs font-bold text-recap-text">
                                  {st.state}
                                </span>
                                <span className="text-xs tab-num text-recap-muted">
                                  {fmtPitchNum(st.stores)} {st.stores === 1 ? "door" : "doors"}
                                </span>
                              </div>
                              <p className="text-xs tab-num m-0 mt-0.5 text-recap-muted">
                                {fmtPitchNum(st.visits)} demos · {fmtPitchNum(st.registerUnits ?? st.repUnits)} u
                              </p>
                            </div>
                          ))}
                        </div>
                      </div>
                      <div
                        className="overflow-x-auto rounded-lg bg-recap-surface border border-recap-border"
                      >
                        <table className="w-full text-xs border-collapse">
                          <thead>
                            <tr
                              className="text-left text-xs uppercase tracking-wider"
                              style={{
                                background: "#f8f8f4",
                                color: muted,
                                borderBottom: `1px solid ${border}`,
                              }}
                            >
                              <PitchSortTh
                                label="State"
                                align="left"
                                active={stateSort.key === "state"}
                                dir={stateSort.dir}
                                onClick={() => toggleStateSort("state")}
                              />
                              <PitchSortTh
                                label="Doors"
                                active={stateSort.key === "stores"}
                                dir={stateSort.dir}
                                onClick={() => toggleStateSort("stores")}
                              />
                              <PitchSortTh
                                label="Demos"
                                active={stateSort.key === "visits"}
                                dir={stateSort.dir}
                                onClick={() => toggleStateSort("visits")}
                              />
                              <PitchSortTh
                                label="Sampled"
                                active={stateSort.key === "samples"}
                                dir={stateSort.dir}
                                onClick={() => toggleStateSort("samples")}
                              />
                              <PitchSortTh
                                label="Units"
                                active={stateSort.key === "units"}
                                dir={stateSort.dir}
                                onClick={() => toggleStateSort("units")}
                              />
                            </tr>
                          </thead>
                          <tbody>
                            {sortedFootprintStates.map((st, idx) => (
                              <tr
                                key={st.state}
                                className={
                                  !showAllStates && idx >= 6
                                    ? "hidden print:table-row"
                                    : undefined
                                }
                                style={{ borderBottom: `1px solid ${border}` }}
                              >
                                <td className="py-2 px-3 font-semibold text-recap-text">
                                  {st.state}
                                </td>
                                <td className="py-2 px-3 text-right tab-num text-recap-text">
                                  {fmtPitchNum(st.stores)}
                                </td>
                                <td className="py-2 px-3 text-right tab-num text-recap-text">
                                  <div className="inline-flex flex-col items-end min-w-[44px]">
                                    <span>{fmtPitchNum(st.visits)}</span>
                                    <PitchMicroBar
                                      pct={computeMicroBarPct(
                                        st.visits,
                                        footprintMaxVisits,
                                      )}
                                      color="rgba(20, 22, 15, 0.32)"
                                      kind="readout-state-visits"
                                    />
                                  </div>
                                </td>
                                <td className="py-2 px-3 text-right tab-num text-recap-text">
                                  {fmtPitchNum(st.samples)}
                                </td>
                                <td className="py-2 px-3 text-right tab-num font-semibold text-recap-text">
                                  <div className="inline-flex flex-col items-end min-w-[48px]">
                                    <span>
                                      {fmtPitchNum(st.registerUnits ?? st.repUnits)}
                                    </span>
                                    <PitchMicroBar
                                      pct={computeMicroBarPct(
                                        Number(st.registerUnits ?? st.repUnits ?? 0),
                                        footprintMaxUnits,
                                      )}
                                      color={accentHex}
                                      kind="readout-state-units"
                                    />
                                  </div>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                          <tfoot>
                            <tr
                              className="font-semibold tab-num"
                              style={{ background: "#f8f8f4", color: ink }}
                            >
                              <td className="py-2 px-3">
                                Total ({sortedFootprintStates.length}{" "}
                                {sortedFootprintStates.length === 1 ? "state" : "states"})
                              </td>
                              <td className="py-2 px-3 text-right">
                                {fmtPitchNum(footprintTotals.stores)}
                              </td>
                              <td className="py-2 px-3 text-right">
                                {fmtPitchNum(footprintTotals.visits)}
                              </td>
                              <td className="py-2 px-3 text-right">
                                {fmtPitchNum(footprintTotals.samples)}
                              </td>
                              <td className="py-2 px-3 text-right">
                                {fmtPitchNum(footprintTotals.units)}
                              </td>
                            </tr>
                          </tfoot>
                        </table>
                      </div>
                      {sortedFootprintStates.length > 6 ? (
                        <div className="no-print print:hidden flex justify-end">
                          <button
                            type="button"
                            onClick={() => setShowAllStates((v) => !v)}
                            className="text-xs font-semibold px-2.5 py-1 rounded-md cursor-pointer transition hover:opacity-80 bg-recap-surface text-recap-text border border-recap-border"
                          >
                            {showAllStates
                              ? "Show top 6 states"
                              : `Show all ${sortedFootprintStates.length} states`}
                          </button>
                        </div>
                      ) : null}
                    </section>
                  ) : null}

                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">
                    {data.posHalo?.available && data.posHalo.weeks.length > 0 ? (
                      <section
                        aria-label="2 to 4 week POS halo summary"
                        className={`rounded-xl p-4 sm:p-5 space-y-3 break-inside-avoid spark-print-keep-together ${
                          !(data.shelfCompliance?.available && data.shelfCompliance.auditedVisits > 0)
                            ? "lg:col-span-2"
                            : ""
                        }`}
                        style={{
                          background: "#fafaf6",
                          border: `1px solid ${border}`,
                        }}
                      >
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                          <h2
                            className="display text-base sm:text-lg font-semibold m-0"
                            style={{ color: ink, letterSpacing: "-0.02em" }}
                          >
                            2–4 Week POS Halo
                          </h2>
                          <span className="text-xs tab-num text-recap-muted">
                            {fmtPitchNum(data.posHalo.matchedStores)} matched POS doors
                          </span>
                        </div>
                        <div className="grid grid-cols-3 gap-2">
                          {[
                            {
                              label: "Baseline",
                              value:
                                data.posHalo.baselineAvgUnits != null
                                  ? `${data.posHalo.baselineAvgUnits} u/wk`
                                  : "—",
                              accent: false,
                            },
                            {
                              label: "Demo wk",
                              value: fmtPitchPct(data.posHalo.demoWeekLiftPct, true),
                              accent: true,
                            },
                            {
                              label: "Wk +1–+4",
                              value: fmtPitchPct(data.posHalo.postDemoHaloPct, true),
                              accent: true,
                            },
                          ].map((cell) => (
                            <div
                              key={cell.label}
                              className="rounded-lg p-2.5"
                              style={{
                                background: cell.accent ? okBg : "#ffffff",
                                border: `1px solid ${cell.accent ? okBorder : border}`,
                              }}
                            >
                              <p
                                className="text-xs font-medium m-0"
                                style={{ color: cell.accent ? okInk : muted }}
                              >
                                {cell.label}
                              </p>
                              <p
                                className="display text-lg font-bold mt-0.5 m-0 tab-num"
                                style={{ color: cell.accent ? okInk : ink }}
                              >
                                {cell.value}
                              </p>
                            </div>
                          ))}
                        </div>
                        <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5 text-xs tab-num">
                          {data.posHalo.weeks.slice(0, 6).map((w) => (
                            <div
                              key={w.offset}
                              className="rounded-md px-2 py-1.5 text-center bg-recap-surface"
                            >
                              <div className="truncate text-recap-muted">{w.label}</div>
                              <div className="font-bold mt-0.5 text-recap-text">{w.avgUnits} u</div>
                              <PitchMicroBar
                                pct={computeMicroBarPct(
                                  w.avgUnits,
                                  haloMaxAvgUnits,
                                )}
                                color={w.offset >= 0 ? accentHex : "#c8ccbe"}
                                kind="readout-halo-week"
                              />
                              {w.offset >= 0 && w.liftPct != null ? (
                                <div style={{ color: w.liftPct >= 0 ? okInk : warnInk }}>
                                  {fmtPitchPct(w.liftPct, true)}
                                </div>
                              ) : null}
                            </div>
                          ))}
                        </div>
                      </section>
                    ) : null}

                    {data.shelfCompliance?.available && data.shelfCompliance.auditedVisits > 0 ? (
                      <section
                        aria-label="Shelf audit and OSA summary"
                        className={`rounded-xl p-4 sm:p-5 space-y-3 break-inside-avoid spark-print-keep-together ${
                          !(data.posHalo?.available && data.posHalo.weeks.length > 0)
                            ? "lg:col-span-2"
                            : ""
                        }`}
                        style={{
                          background: "#fafaf6",
                          border: `1px solid ${border}`,
                        }}
                      >
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                          <h2
                            className="display text-base sm:text-lg font-semibold m-0"
                            style={{ color: ink, letterSpacing: "-0.02em" }}
                          >
                            Shelf Audit &amp; OSA
                          </h2>
                          <span className="text-xs tab-num text-recap-muted">
                            {fmtPitchNum(data.shelfCompliance.auditedVisits)} audited visits
                          </span>
                        </div>
                        <div className="space-y-2.5">
                          {[
                            {
                              label: "On-Shelf Availability (OSA)",
                              value: fmtPitchPct(data.shelfCompliance.osaRatePct),
                              pct: data.shelfCompliance.osaRatePct ?? 0,
                              ok: (data.shelfCompliance.osaRatePct ?? 0) >= 85,
                            },
                            {
                              label: "Price Tag Compliance",
                              value: fmtPitchPct(data.shelfCompliance.priceTagRatePct),
                              pct: data.shelfCompliance.priceTagRatePct ?? 0,
                              ok: (data.shelfCompliance.priceTagRatePct ?? 0) >= 80,
                            },
                          ].map((m) => (
                            <div key={m.label} className="space-y-1">
                              <div className="flex items-baseline justify-between gap-2 text-xs">
                                <span className="font-medium text-recap-text">{m.label}</span>
                                <span
                                  className="font-bold tab-num"
                                  style={{ color: m.ok ? okInk : warnInk }}
                                >
                                  {m.value}
                                </span>
                              </div>
                              <div
                                className="h-2 rounded-full overflow-hidden"
                                style={{ background: "#e5e7dd" }}
                              >
                                <div
                                  className="h-full rounded-full"
                                  style={{
                                    width: `${Math.min(100, Math.max(0, m.pct))}%`,
                                    background: m.ok ? okInk : warnInk,
                                  }}
                                />
                              </div>
                            </div>
                          ))}
                        </div>
                        <div className="grid grid-cols-3 gap-3 pt-2.5 border-t border-recap-border text-xs tab-num">
                          <div>
                            <div className="text-xs font-medium text-recap-muted">Facings</div>
                            <div className="font-bold mt-0.5 text-recap-text">
                              {data.shelfCompliance.avgFacings != null
                                ? String(data.shelfCompliance.avgFacings)
                                : "—"}
                            </div>
                          </div>
                          <div>
                            <div className="text-xs font-medium text-recap-muted">Median price</div>
                            <div className="font-bold mt-0.5 text-recap-text">
                              {data.shelfCompliance.medianPrice
                                ? `$${data.shelfCompliance.medianPrice}`
                                : "—"}
                            </div>
                          </div>
                          <div>
                            <div className="text-xs font-medium text-recap-muted">OOS gaps</div>
                            <div className="font-bold mt-0.5 text-recap-text">
                              {fmtPitchNum(data.shelfCompliance.oosGapsFlagged)}
                            </div>
                          </div>
                        </div>
                      </section>
                    ) : null}
                  </div>
                </div>
              ) : null}

              {/* Retailer Banner Breakdown Readout */}
              {sortedRetailers.length > 0 ? (
                <section
                  aria-label="Retailer banner breakdown"
                  className="space-y-3 break-inside-avoid"
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h2
                      className="display text-lg font-semibold m-0"
                      style={{ color: ink, letterSpacing: "-0.02em" }}
                    >
                      Retailer Banner Breakdown
                    </h2>
                    <span className="text-xs tab-num text-recap-muted">
                      {sortedRetailers.length}{" "}
                      {sortedRetailers.length === 1 ? "banner" : "banners"} · click any column to sort
                    </span>
                  </div>
                  <div
                    className="overflow-x-auto rounded-lg border border-recap-border"
                  >
                    <table className="w-full text-sm border-collapse">
                      <thead>
                        <tr
                          className="text-left text-xs uppercase tracking-wider"
                          style={{
                            background: "#f8f8f4",
                            color: muted,
                            borderBottom: `1px solid ${border}`,
                          }}
                        >
                          <PitchSortTh
                            label="Retailer Banner"
                            align="left"
                            active={retailerSort.key === "retailer"}
                            dir={retailerSort.dir}
                            onClick={() => toggleRetailerSort("retailer")}
                          />
                          <PitchSortTh
                            label="Doors"
                            active={retailerSort.key === "stores"}
                            dir={retailerSort.dir}
                            onClick={() => toggleRetailerSort("stores")}
                          />
                          <PitchSortTh
                            label="Demos"
                            active={retailerSort.key === "visits"}
                            dir={retailerSort.dir}
                            onClick={() => toggleRetailerSort("visits")}
                          />
                          <PitchSortTh
                            label="Sampled"
                            active={retailerSort.key === "samples"}
                            dir={retailerSort.dir}
                            onClick={() => toggleRetailerSort("samples")}
                          />
                          <PitchSortTh
                            label="Rep Units"
                            active={retailerSort.key === "repUnits"}
                            dir={retailerSort.dir}
                            onClick={() => toggleRetailerSort("repUnits")}
                          />
                          <PitchSortTh
                            label="Register POS"
                            active={retailerSort.key === "registerUnits"}
                            dir={retailerSort.dir}
                            onClick={() => toggleRetailerSort("registerUnits")}
                          />
                          {data.includeCosts ? (
                            <PitchSortTh
                              label="Cost / Unit"
                              active={retailerSort.key === "costPerUnit"}
                              dir={retailerSort.dir}
                              onClick={() => toggleRetailerSort("costPerUnit")}
                            />
                          ) : null}
                        </tr>
                      </thead>
                      <tbody>
                        {sortedRetailers.map((row, rIdx) => (
                          <tr
                            key={`${row.retailerBanner}-${rIdx}`}
                            className="border-b border-recap-border"
                          >
                            <td className="py-2.5 px-3 font-semibold text-recap-text">
                              {row.retailerBanner || "Retailer"}
                            </td>
                            <td className="py-2.5 px-3 text-right tab-num text-recap-text">
                              {fmtPitchNum(row.storesCount)}
                            </td>
                            <td className="py-2.5 px-3 text-right tab-num text-recap-text">
                              {fmtPitchNum(row.visits)}
                            </td>
                            <td className="py-2.5 px-3 text-right tab-num text-recap-text">
                              <div className="inline-flex flex-col items-end min-w-[54px]">
                                <span>{fmtPitchNum(row.samplesDistributed)}</span>
                                <PitchMicroBar
                                  pct={computeMicroBarPct(
                                    Number(row.samplesDistributed ?? 0),
                                    retailerMaxSamples,
                                  )}
                                  color="rgba(20, 22, 15, 0.32)"
                                  kind="readout-retailer-samples"
                                />
                              </div>
                            </td>
                            <td className="py-2.5 px-3 text-right tab-num font-semibold text-recap-text">
                              <div className="inline-flex flex-col items-end min-w-[54px]">
                                <span>{fmtPitchNum(row.repObservedUnits)}</span>
                                <PitchMicroBar
                                  pct={computeMicroBarPct(
                                    Number(row.repObservedUnits ?? 0),
                                    retailerMaxRepUnits,
                                  )}
                                  color={accentHex}
                                  kind="readout-retailer-units"
                                />
                              </div>
                            </td>
                            <td className="py-2.5 px-3 text-right tab-num text-recap-text">
                              {row.adjustedRegisterUnits != null ? (
                                <div className="inline-flex flex-col items-end min-w-[54px]">
                                  <span>
                                    {fmtPitchNum(row.adjustedRegisterUnits)}
                                  </span>
                                  <PitchMicroBar
                                    pct={computeMicroBarPct(
                                      Number(row.adjustedRegisterUnits),
                                      retailerMaxRegisterUnits,
                                    )}
                                    color={okInk}
                                    kind="readout-retailer-register"
                                  />
                                </div>
                              ) : (
                                "—"
                              )}
                            </td>
                            {data.includeCosts ? (
                              <td className="py-2.5 px-3 text-right tab-num text-recap-text">
                                {row.costPerUnitSold != null ? `$${row.costPerUnitSold}` : "—"}
                              </td>
                            ) : null}
                          </tr>
                        ))}
                      </tbody>
                      <tfoot>
                        <tr
                          className="font-semibold tab-num"
                          style={{ background: "#f8f8f4", color: ink }}
                        >
                          <td className="py-2.5 px-3">
                            Total ({sortedRetailers.length}{" "}
                            {sortedRetailers.length === 1 ? "banner" : "banners"})
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            {fmtPitchNum(retailerTotals.stores)}
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            {fmtPitchNum(retailerTotals.visits)}
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            {fmtPitchNum(retailerTotals.samples)}
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            {fmtPitchNum(retailerTotals.repUnits)}
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            {retailerTotals.hasRegister
                              ? fmtPitchNum(retailerTotals.registerUnits)
                              : "—"}
                          </td>
                          {data.includeCosts ? (
                            <td className="py-2.5 px-3 text-right">
                              {retailerWeightedCostPerUnit
                                ? `$${retailerWeightedCostPerUnit}`
                                : "—"}
                            </td>
                          ) : null}
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                </section>
              ) : null}

              {/* Merchandising & Promo Lift Readout Strip */}
              {data.merchandisingLift?.available ? (
                <section
                  aria-label="Merchandising and promo lift"
                  className="space-y-3 break-inside-avoid"
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <h2
                      className="display text-lg font-semibold"
                      style={{ color: ink, letterSpacing: "-0.02em" }}
                    >
                      Merchandising &amp; Promo Lift
                    </h2>
                    <span className="text-xs tab-num text-recap-muted">
                      Observed velocity lift from secondary displays &amp; promo tags
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    {data.merchandisingLift.secondaryDisplayMultiplier != null ? (
                      <div
                        className="rounded-lg p-3.5"
                        style={{ background: okBg, border: `1px solid ${okBorder}` }}
                      >
                        <p className="text-xs font-semibold m-0" style={{ color: okInk }}>
                          Cooler / Endcap Multiplier
                        </p>
                        <p className="text-xl font-bold tab-num m-0 mt-1" style={{ color: okInk }}>
                          {data.merchandisingLift.secondaryDisplayMultiplier.toFixed(2)}x velocity
                        </p>
                      </div>
                    ) : null}
                    {data.merchandisingLift.promoTag?.unitsMultiplier != null ? (
                      <div
                        className="rounded-lg p-3.5"
                        style={{ background: "#fafaf6", border: `1px solid ${border}` }}
                      >
                        <p className="text-xs font-medium m-0 text-recap-muted">
                          Promo-Tag Lift
                        </p>
                        <p className="text-xl font-bold tab-num m-0 mt-1 text-recap-text">
                          {data.merchandisingLift.promoTag.unitsMultiplier.toFixed(2)}x units/demo
                        </p>
                      </div>
                    ) : null}
                    {data.merchandisingLift.priceElasticity?.optimalTierLabel ? (
                      <div
                        className="rounded-lg p-3.5"
                        style={{ background: "#fafaf6", border: `1px solid ${border}` }}
                      >
                        <p className="text-xs font-medium m-0 text-recap-muted">
                          Top Converting Price Tier
                        </p>
                        <p className="text-xl font-bold tab-num m-0 mt-1 text-recap-text">
                          {data.merchandisingLift.priceElasticity.optimalTierLabel}
                        </p>
                      </div>
                    ) : null}
                  </div>
                  {sortedPlacements.length > 0 ? (
                    <div
                      className="overflow-x-auto rounded-lg border border-recap-border"
                    >
                      <table className="w-full text-sm border-collapse">
                        <thead>
                          <tr
                            className="text-left text-xs uppercase tracking-wider"
                            style={{
                              background: "#f8f8f4",
                              color: muted,
                              borderBottom: `1px solid ${border}`,
                            }}
                          >
                            <PitchSortTh
                              label="Placement"
                              align="left"
                              active={placementSort.key === "label"}
                              dir={placementSort.dir}
                              onClick={() => togglePlacementSort("label")}
                            />
                            <PitchSortTh
                              label="Demos"
                              active={placementSort.key === "visits"}
                              dir={placementSort.dir}
                              onClick={() => togglePlacementSort("visits")}
                            />
                            <PitchSortTh
                              label="Units / Demo"
                              active={placementSort.key === "avgUnitsPerDemo"}
                              dir={placementSort.dir}
                              onClick={() => togglePlacementSort("avgUnitsPerDemo")}
                            />
                            <PitchSortTh
                              label="Conversion"
                              active={placementSort.key === "conversionPct"}
                              dir={placementSort.dir}
                              onClick={() => togglePlacementSort("conversionPct")}
                            />
                            <PitchSortTh
                              label="Lift vs. Aisle"
                              active={placementSort.key === "liftVsAislePct"}
                              dir={placementSort.dir}
                              onClick={() => togglePlacementSort("liftVsAislePct")}
                            />
                          </tr>
                        </thead>
                        <tbody>
                          {sortedPlacements.map((pl) => (
                            <tr
                              key={pl.level || pl.label}
                              className="border-b border-recap-border"
                            >
                              <td className="py-2.5 px-3 font-semibold text-recap-text">
                                {pl.label}
                              </td>
                              <td className="py-2.5 px-3 text-right tab-num text-recap-text">
                                {fmtPitchNum(pl.visits)}
                              </td>
                              <td className="py-2.5 px-3 text-right tab-num font-semibold text-recap-text">
                                <div className="inline-flex flex-col items-end min-w-[56px]">
                                  <span>
                                    {pl.avgUnitsPerDemo != null
                                      ? pl.avgUnitsPerDemo
                                      : "—"}
                                  </span>
                                  <PitchMicroBar
                                    pct={computeMicroBarPct(
                                      pl.avgUnitsPerDemo,
                                      placementMaxUnits,
                                    )}
                                    color={accentHex}
                                    kind="readout-placement-units"
                                  />
                                </div>
                              </td>
                              <td className="py-2.5 px-3 text-right tab-num text-recap-text">
                                <div className="inline-flex flex-col items-end min-w-[52px]">
                                  <span>{fmtPitchPct(pl.conversionPct)}</span>
                                  <PitchMicroBar
                                    pct={computeMicroBarPct(
                                      pl.conversionPct,
                                      placementMaxConv,
                                    )}
                                    color={okInk}
                                    kind="readout-placement-conv"
                                  />
                                </div>
                              </td>
                              <td
                                className="py-2.5 px-3 text-right tab-num font-semibold"
                                style={{
                                  color: (pl.liftVsAislePct ?? 0) > 0 ? okInk : muted,
                                }}
                              >
                                {pl.liftVsAislePct != null
                                  ? fmtPitchPct(pl.liftVsAislePct, true)
                                  : "Baseline"}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                        <tfoot>
                          <tr
                            className="font-semibold tab-num"
                            style={{ background: "#f8f8f4", color: ink }}
                          >
                            <td className="py-2.5 px-3">Weighted avg / total</td>
                            <td className="py-2.5 px-3 text-right">
                              {fmtPitchNum(placementTotals.visits)}
                            </td>
                            <td className="py-2.5 px-3 text-right">
                              {placementWeightedUnitsPerDemo != null
                                ? placementWeightedUnitsPerDemo
                                : "—"}
                            </td>
                            <td className="py-2.5 px-3 text-right">
                              {fmtPitchPct(placementWeightedConv)}
                            </td>
                            <td className="py-2.5 px-3 text-right text-recap-muted">
                              {data.merchandisingLift.secondaryDisplayMultiplier != null
                                ? `${data.merchandisingLift.secondaryDisplayMultiplier.toFixed(2)}x`
                                : "—"}
                            </td>
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  ) : null}
                </section>
              ) : null}

              {/* Winning SKUs from SKU Scorecard */}
              {sortedWinningSkus.length > 0 ? (
                <section
                  aria-label="Winning SKUs"
                  className="space-y-3 break-inside-avoid"
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h2
                      className="display text-lg font-semibold m-0"
                      style={{ color: ink, letterSpacing: "-0.02em" }}
                    >
                      Winning SKUs
                    </h2>
                    <span className="text-xs tab-num text-recap-muted">
                      Verified in-store velocity &amp; sample-to-purchase conversion
                    </span>
                  </div>
                  <div className="overflow-x-auto rounded-lg border border-recap-border">
                    <table className="w-full text-sm border-collapse">
                      <thead>
                        <tr
                          className="text-left text-xs uppercase tracking-wider"
                          style={{
                            background: "#f8f8f4",
                            color: muted,
                            borderBottom: `1px solid ${border}`,
                          }}
                        >
                          <PitchSortTh
                            label="Product / SKU"
                            align="left"
                            active={skuSort.key === "skuName"}
                            dir={skuSort.dir}
                            onClick={() => toggleSkuSort("skuName")}
                          />
                          <PitchSortTh
                            label="Demos"
                            active={skuSort.key === "demosCount"}
                            dir={skuSort.dir}
                            onClick={() => toggleSkuSort("demosCount")}
                          />
                          <PitchSortTh
                            label="Sampled"
                            active={skuSort.key === "samplesCount"}
                            dir={skuSort.dir}
                            onClick={() => toggleSkuSort("samplesCount")}
                          />
                          <PitchSortTh
                            label="Units sold"
                            active={skuSort.key === "unitsSold"}
                            dir={skuSort.dir}
                            onClick={() => toggleSkuSort("unitsSold")}
                          />
                          <PitchSortTh
                            label="Units / demo"
                            active={skuSort.key === "unitsPerDemo"}
                            dir={skuSort.dir}
                            onClick={() => toggleSkuSort("unitsPerDemo")}
                          />
                          <PitchSortTh
                            label="Conversion"
                            active={skuSort.key === "conversionPct"}
                            dir={skuSort.dir}
                            onClick={() => toggleSkuSort("conversionPct")}
                          />
                          <PitchSortTh
                            label="Share"
                            active={skuSort.key === "sharePct"}
                            dir={skuSort.dir}
                            onClick={() => toggleSkuSort("sharePct")}
                          />
                        </tr>
                      </thead>
                      <tbody>
                        {sortedWinningSkus.map((sku, idx) => (
                          <tr
                            key={`${sku.skuName}-${idx}`}
                            className={
                              !showAllSkus && idx >= 6
                                ? "hidden print:table-row"
                                : undefined
                            }
                            style={{ borderBottom: `1px solid ${border}` }}
                          >
                            <td className="py-2.5 px-3">
                              <p className="font-semibold text-recap-text">
                                {sku.skuName}
                              </p>
                              {sku.category ? (
                                <p className="text-xs text-recap-muted">
                                  {sku.category}
                                </p>
                              ) : null}
                            </td>
                            <td className="py-2.5 px-3 text-right tab-num text-recap-text">
                              {fmtPitchNum(sku.demosCount)}
                            </td>
                            <td className="py-2.5 px-3 text-right tab-num text-recap-text">
                              <div className="inline-flex flex-col items-end min-w-[54px]">
                                <span>{fmtPitchNum(sku.samplesCount)}</span>
                                <PitchMicroBar
                                  pct={computeMicroBarPct(
                                    sku.samplesCount,
                                    skuMaxSamples,
                                  )}
                                  color="rgba(20, 22, 15, 0.32)"
                                  kind="readout-sku-samples"
                                />
                              </div>
                            </td>
                            <td className="py-2.5 px-3 text-right tab-num font-semibold text-recap-text">
                              <div className="inline-flex flex-col items-end min-w-[54px]">
                                <span>{fmtPitchNum(sku.unitsSold)}</span>
                                <PitchMicroBar
                                  pct={computeMicroBarPct(
                                    sku.unitsSold,
                                    skuMaxUnits,
                                  )}
                                  color={accentHex}
                                  kind="readout-sku-units"
                                />
                              </div>
                            </td>
                            <td className="py-2.5 px-3 text-right tab-num font-semibold" style={{ color: okInk }}>
                              <div className="inline-flex flex-col items-end min-w-[48px]">
                                <span>
                                  {sku.unitsPerDemo != null ? sku.unitsPerDemo : "—"}
                                </span>
                                <PitchMicroBar
                                  pct={computeMicroBarPct(
                                    sku.unitsPerDemo,
                                    skuMaxUnitsPerDemo,
                                  )}
                                  color={okInk}
                                  kind="readout-sku-velocity"
                                />
                              </div>
                            </td>
                            <td className="py-2.5 px-3 text-right tab-num text-recap-text">
                              {fmtPitchPct(sku.conversionPct)}
                            </td>
                            <td className="py-2.5 px-3 text-right tab-num text-recap-muted">
                              {fmtPitchPct(sku.sharePct)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot>
                        <tr
                          className="font-semibold tab-num"
                          style={{ background: "#f8f8f4", color: ink }}
                        >
                          <td className="py-2.5 px-3">
                            Total ({sortedWinningSkus.length}{" "}
                            {sortedWinningSkus.length === 1 ? "SKU" : "SKUs"})
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            {fmtPitchNum(skuTotals.demos)}
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            {fmtPitchNum(skuTotals.samples)}
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            {fmtPitchNum(skuTotals.units)}
                          </td>
                          <td className="py-2.5 px-3 text-right" style={{ color: okInk }}>
                            {skuWeightedUnitsPerDemo != null ? skuWeightedUnitsPerDemo : "—"}
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            {fmtPitchPct(skuWeightedConv)}
                          </td>
                          <td className="py-2.5 px-3 text-right text-recap-muted">
                            {skuTotals.share > 0 ? fmtPitchPct(Math.round(skuTotals.share)) : "—"}
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                  {sortedWinningSkus.length > 6 ? (
                    <div className="no-print print:hidden flex justify-end">
                      <button
                        type="button"
                        onClick={() => setShowAllSkus((v) => !v)}
                        className="text-xs font-semibold px-2.5 py-1 rounded-md cursor-pointer transition hover:opacity-80 bg-recap-surface text-recap-text border border-recap-border"
                      >
                        {showAllSkus
                          ? "Show top 6 SKUs"
                          : `Show all ${sortedWinningSkus.length} SKUs`}
                      </button>
                    </div>
                  ) : null}
                </section>
              ) : null}

              {/* Two-column Buyer Proof: Top Doors + Verbatim Shopper Quotes */}
              {((data.topStoreWins && data.topStoreWins.length > 0) ||
                (data.shopperVoice?.available &&
                  ((data.shopperVoice.quotes && data.shopperVoice.quotes.length > 0) ||
                    (data.shopperVoice.themes && data.shopperVoice.themes.length > 0)))) ? (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
                  {data.topStoreWins && data.topStoreWins.length > 0 ? (
                    <section className="space-y-3 break-inside-avoid">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h2
                          className="display text-lg font-semibold m-0"
                          style={{ color: ink, letterSpacing: "-0.02em" }}
                        >
                          Top performing doors
                        </h2>
                        <div className="no-print print:hidden flex items-center gap-1.5">
                          <div className="relative">
                            <Search
                              size={12}
                              aria-hidden
                              className="absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none text-recap-muted"
                            />
                            <input
                              type="search"
                              value={doorSearch}
                              onChange={(e) => setDoorSearch(e.target.value)}
                              placeholder="Filter doors…"
                              aria-label="Filter top performing doors"
                              className="pl-6 pr-2 py-1 rounded-md text-xs w-32 sm:w-36 bg-recap-surface text-recap-text border border-recap-border"
                            />
                          </div>
                          <div
                            className="inline-flex rounded-md p-0.5"
                            style={{
                              border: `1px solid ${border}`,
                              background: "#fafaf6",
                            }}
                          >
                            <button
                              type="button"
                              aria-pressed={doorViewMode === "cards"}
                              onClick={() => setDoorViewMode("cards")}
                              className="px-2 py-0.5 rounded text-xs font-semibold cursor-pointer transition"
                              style={{
                                background:
                                  doorViewMode === "cards" ? "#ffffff" : "transparent",
                                color: doorViewMode === "cards" ? ink : muted,
                              }}
                            >
                              Cards
                            </button>
                            <button
                              type="button"
                              aria-pressed={doorViewMode === "table"}
                              onClick={() => setDoorViewMode("table")}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-semibold cursor-pointer transition"
                              style={{
                                background:
                                  doorViewMode === "table" ? "#ffffff" : "transparent",
                                color: doorViewMode === "table" ? ink : muted,
                              }}
                            >
                              <Table2 size={11} aria-hidden />
                              Table
                            </button>
                          </div>
                        </div>
                      </div>
                      {filteredSortedDoors.length === 0 ? (
                        <p className="text-xs m-0 text-recap-muted">
                          No doors match “{doorSearch}”.
                        </p>
                      ) : doorViewMode === "table" ? (
                        <div
                          className="overflow-x-auto rounded-lg border border-recap-border"
                        >
                          <table className="w-full text-xs border-collapse">
                            <thead>
                              <tr
                                className="text-left text-xs uppercase tracking-wider"
                                style={{
                                  background: "#f8f8f4",
                                  color: muted,
                                  borderBottom: `1px solid ${border}`,
                                }}
                              >
                                <PitchSortTh
                                  label="Store"
                                  align="left"
                                  active={doorSort.key === "store"}
                                  dir={doorSort.dir}
                                  onClick={() => toggleDoorSort("store")}
                                />
                                <PitchSortTh
                                  label="Demos"
                                  active={doorSort.key === "visits"}
                                  dir={doorSort.dir}
                                  onClick={() => toggleDoorSort("visits")}
                                />
                                <PitchSortTh
                                  label="Sampled"
                                  active={doorSort.key === "samples"}
                                  dir={doorSort.dir}
                                  onClick={() => toggleDoorSort("samples")}
                                />
                                <PitchSortTh
                                  label="Units"
                                  active={doorSort.key === "units"}
                                  dir={doorSort.dir}
                                  onClick={() => toggleDoorSort("units")}
                                />
                              </tr>
                            </thead>
                            <tbody>
                              {filteredSortedDoors.map((row, idx) => (
                                <tr
                                  key={`${row.storeLabel}-${idx}`}
                                  className={
                                    !showAllDoors && idx >= 5
                                      ? "hidden print:table-row"
                                      : undefined
                                  }
                                  style={{ borderBottom: `1px solid ${border}` }}
                                >
                                  <td className="py-2 px-3">
                                    <p className="font-semibold m-0 text-recap-text">
                                      {row.storeLabel || "Store"}
                                    </p>
                                    {row.market ? (
                                      <p className="text-xs m-0 text-recap-muted">
                                        {row.market}
                                      </p>
                                    ) : null}
                                  </td>
                                  <td className="py-2 px-3 text-right tab-num text-recap-text">
                                    {fmtPitchNum(row.visits)}
                                  </td>
                                  <td className="py-2 px-3 text-right tab-num text-recap-text">
                                    <div className="inline-flex flex-col items-end min-w-[48px]">
                                      <span>
                                        {fmtPitchNum(row.samplesDistributed)}
                                      </span>
                                      <PitchMicroBar
                                        pct={computeMicroBarPct(
                                          Number(row.samplesDistributed ?? 0),
                                          doorMaxSamples,
                                        )}
                                        color="rgba(20, 22, 15, 0.32)"
                                        kind="readout-door-samples"
                                      />
                                    </div>
                                  </td>
                                  <td className="py-2 px-3 text-right tab-num font-semibold text-recap-text">
                                    <div className="inline-flex flex-col items-end min-w-[48px]">
                                      <span>
                                        {fmtPitchNum(
                                          row.adjustedRegisterUnits ??
                                            row.repObservedUnits,
                                        )}
                                      </span>
                                      <PitchMicroBar
                                        pct={computeMicroBarPct(
                                          Number(
                                            row.adjustedRegisterUnits ??
                                              row.repObservedUnits ??
                                              0,
                                          ),
                                          doorMaxUnits,
                                        )}
                                        color={accentHex}
                                        kind="readout-door-units"
                                      />
                                    </div>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                            <tfoot>
                              <tr
                                className="font-semibold tab-num"
                                style={{ background: "#f8f8f4", color: ink }}
                              >
                                <td className="py-2 px-3">
                                  Total ({filteredSortedDoors.length}{" "}
                                  {filteredSortedDoors.length === 1 ? "door" : "doors"})
                                </td>
                                <td className="py-2 px-3 text-right">
                                  {fmtPitchNum(doorTotals.visits)}
                                </td>
                                <td className="py-2 px-3 text-right">
                                  {fmtPitchNum(doorTotals.samples)}
                                </td>
                                <td className="py-2 px-3 text-right">
                                  {fmtPitchNum(doorTotals.units)}
                                </td>
                              </tr>
                            </tfoot>
                          </table>
                        </div>
                      ) : (
                        <div
                          className="divide-y"
                          style={{
                            borderTop: `1px solid ${border}`,
                            borderBottom: `1px solid ${border}`,
                            borderColor: border,
                          }}
                        >
                          {(showAllDoors
                            ? filteredSortedDoors
                            : filteredSortedDoors.slice(0, 5)
                          ).map((row, idx) => (
                            <div
                              key={`${row.storeLabel}-${idx}`}
                              className="py-2.5 flex items-center justify-between gap-3 border-recap-border"
                            >
                              <div className="min-w-0">
                                <p
                                  className="text-sm font-semibold truncate text-recap-text"
                                >
                                  {row.storeLabel || "Store"}
                                </p>
                                <p className="text-xs truncate text-recap-muted">
                                  {[
                                    row.market,
                                    `${fmtPitchNum(row.visits)} ${
                                      Number(row.visits) === 1 ? "demo" : "demos"
                                    }`,
                                    `${fmtPitchNum(row.samplesDistributed)} sampled`,
                                  ]
                                    .filter(Boolean)
                                    .join(" · ")}
                                </p>
                              </div>
                              <div className="text-right shrink-0 tab-num">
                                <p className="text-sm font-bold text-recap-text">
                                  {fmtPitchNum(
                                    row.adjustedRegisterUnits ?? row.repObservedUnits,
                                  )}{" "}
                                  units
                                </p>
                                {row.highlight ? (
                                  <p className="text-xs" style={{ color: okInk }}>
                                    {row.highlight}
                                  </p>
                                ) : null}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                      {filteredSortedDoors.length > 5 ? (
                        <div className="no-print print:hidden flex justify-end">
                          <button
                            type="button"
                            onClick={() => setShowAllDoors((v) => !v)}
                            className="text-xs font-semibold px-2.5 py-1 rounded-md cursor-pointer transition hover:opacity-80 bg-recap-surface text-recap-text border border-recap-border"
                          >
                            {showAllDoors
                              ? "Show top 5 doors"
                              : `Show all ${filteredSortedDoors.length} doors`}
                          </button>
                        </div>
                      ) : null}
                    </section>
                  ) : null}

                  {data.shopperVoice?.available ? (
                    <section className="space-y-3 break-inside-avoid">
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <h2
                          className="display text-lg font-semibold m-0"
                          style={{ color: ink, letterSpacing: "-0.02em" }}
                        >
                          Real shopper feedback
                        </h2>
                        {voiceThemeFilter ? (
                          <span className="text-xs tab-num text-recap-muted">
                            {filteredVoiceQuotes.length} of {allVoiceQuotes.length} quotes
                          </span>
                        ) : null}
                      </div>
                      {data.shopperVoice.themes.length > 0 ? (
                        <div
                          className="flex flex-wrap items-center gap-1.5"
                          role="group"
                          aria-label="Filter shopper feedback by theme"
                        >
                          <button
                            type="button"
                            aria-pressed={voiceThemeFilter === null}
                            onClick={() => setVoiceThemeFilter(null)}
                            className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold cursor-pointer transition"
                            style={
                              voiceThemeFilter === null
                                ? {
                                    background: ink,
                                    color: "#ffffff",
                                    border: `1px solid ${ink}`,
                                  }
                                : {
                                    background: "#ffffff",
                                    color: ink,
                                    border: `1px solid ${border}`,
                                  }
                            }
                          >
                            All
                          </button>
                          {data.shopperVoice.themes.slice(0, 5).map((t, idx) => {
                            const active = voiceThemeFilter === t.label;
                            return (
                              <button
                                key={`${t.label}-${idx}`}
                                type="button"
                                aria-pressed={active}
                                onClick={() =>
                                  setVoiceThemeFilter((prev) =>
                                    prev === t.label ? null : t.label,
                                  )
                                }
                                className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium cursor-pointer transition"
                                style={
                                  active
                                    ? {
                                        background: ink,
                                        color: "#ffffff",
                                        border: `1px solid ${ink}`,
                                      }
                                    : {
                                        background:
                                          t.section === "liked" ? okBg : "#f4f5ef",
                                        color: t.section === "liked" ? okInk : ink,
                                        border: `1px solid ${
                                          t.section === "liked" ? okBorder : border
                                        }`,
                                      }
                                }
                              >
                                <span>{t.label}</span>
                                {t.recapCount > 0 ? (
                                  <span className="tab-num opacity-75">
                                    · {t.recapCount}
                                  </span>
                                ) : null}
                              </button>
                            );
                          })}
                          {voiceThemeFilter ? (
                            <button
                              type="button"
                              onClick={() => setVoiceThemeFilter(null)}
                              className="text-xs font-semibold underline bg-transparent border-0 p-0 ml-1 cursor-pointer text-recap-muted"
                            >
                              Clear
                            </button>
                          ) : null}
                        </div>
                      ) : null}
                      {filteredVoiceQuotes.length === 0 ? (
                        <div
                          className="rounded-lg px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                          style={{
                            background: "#fafaf6",
                            border: `1px solid ${border}`,
                          }}
                        >
                          <span className="text-recap-muted">
                            No quotes tagged to “{voiceThemeFilter}”.
                          </span>
                          <button
                            type="button"
                            onClick={() => setVoiceThemeFilter(null)}
                            className="font-semibold underline bg-transparent border-0 p-0 cursor-pointer text-recap-text"
                          >
                            Show all
                          </button>
                        </div>
                      ) : (
                        <div className="space-y-2.5">
                          {filteredVoiceQuotes.slice(0, 4).map((q, idx) => (
                            <blockquote
                              key={`${q.label}-${idx}`}
                              className="rounded-lg px-3.5 py-2.5 m-0"
                              style={{
                                background: "#fafaf6",
                                border: `1px solid ${border}`,
                              }}
                            >
                              <p
                                className="editorial-serif italic text-[15px] leading-snug text-recap-text"
                              >
                                “{q.quote}”
                              </p>
                              <p
                                className="text-xs mt-1 font-medium text-recap-muted"
                              >
                                {q.label || sectionLabel(q.section)}
                              </p>
                            </blockquote>
                          ))}
                        </div>
                      )}
                    </section>
                  ) : null}
                </div>
              ) : null}

              {/* Curated Field & Shelf Proof Photos */}
              {data.brand?.shelfConceptImageUrl ? (
                <section
                  data-testid="public-pitch-readout-shelf-concept"
                  className="space-y-3"
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <div>
                      <p
                        className="text-xs font-medium text-recap-muted"
                      >
                        Fixture &amp; Merchandising Concept
                      </p>
                      <h2
                        className="editorial-serif text-2xl font-medium text-recap-text"
                      >
                        Proposed Shelf &amp; Cold-Box Placement
                      </h2>
                    </div>
                    {data.brand.shelfConceptFormat ? (
                      <span
                        className="text-xs font-medium px-2.5 py-0.5 rounded-full"
                        style={{
                          background: "#f4f5ef",
                          color: ink,
                          border: `1px solid ${border}`,
                        }}
                      >
                        {data.brand.shelfConceptFormat}
                      </span>
                    ) : null}
                  </div>
                  <div
                    className="aspect-[16/9] w-full rounded-xl overflow-hidden editorial-photo-frame"
                    style={{
                      background: "#14160f",
                      border: `1px solid ${border}`,
                    }}
                  >
                    <img
                      src={data.brand.shelfConceptImageUrl}
                      alt={`${brandDisplayName || "Brand"} proposed shelf and cold-box placement`}
                      className="w-full h-full object-cover"
                      loading="lazy"
                    />
                  </div>
                  {data.brand.shelfConceptNote ? (
                    <p className="text-sm leading-relaxed text-recap-muted">
                      {data.brand.shelfConceptNote}
                    </p>
                  ) : null}
                </section>
              ) : null}

              {photos.length > 0 ? (
                <section
                  aria-label="In-store field and shelf photos"
                  className="space-y-3 spark-print-keep-together"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-baseline gap-2.5 flex-wrap">
                      <h2
                        className="display text-lg font-semibold"
                        style={{ color: ink, letterSpacing: "-0.02em" }}
                      >
                        In-store &amp; shelf proof
                      </h2>
                      <span className="text-xs tab-num text-recap-muted">
                        {photoCategoryFilter
                          ? `${filteredReadoutPhotos.length} of ${photos.length}`
                          : photos.length}{" "}
                        verified activation{" "}
                        {photos.length === 1 ? "photo" : "photos"}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setGalleryOpen(true)}
                      className="no-print print:hidden px-3 py-1.5 rounded-lg text-xs font-semibold transition hover:opacity-85 cursor-pointer bg-recap-surface text-recap-text border border-recap-border"
                    >
                      View all {photos.length}{" "}
                      {photos.length === 1 ? "photo" : "photos"}
                    </button>
                  </div>
                  {photoFilterMeta.pills.length > 0 ? (
                    <div
                      className="no-print print:hidden flex flex-wrap items-center gap-1.5"
                      role="group"
                      aria-label="Filter field photos by category"
                    >
                      <button
                        type="button"
                        aria-pressed={photoCategoryFilter === null}
                        onClick={() => setPhotoCategoryFilter(null)}
                        className="px-2.5 py-1 rounded-full text-xs font-semibold cursor-pointer transition"
                        style={
                          photoCategoryFilter === null
                            ? {
                                background: ink,
                                color: "#ffffff",
                                border: `1px solid ${ink}`,
                              }
                            : {
                                background: "#ffffff",
                                color: ink,
                                border: `1px solid ${border}`,
                              }
                        }
                      >
                        All ({photos.length})
                      </button>
                      {photoFilterMeta.pills.map((pill) => {
                        const active = photoCategoryFilter === pill.label;
                        return (
                          <button
                            key={pill.label}
                            type="button"
                            aria-pressed={active}
                            onClick={() =>
                              setPhotoCategoryFilter((prev) =>
                                prev === pill.label ? null : pill.label,
                              )
                            }
                            className="px-2.5 py-1 rounded-full text-xs font-medium cursor-pointer transition tab-num"
                            style={
                              active
                                ? {
                                    background: ink,
                                    color: "#ffffff",
                                    border: `1px solid ${ink}`,
                                  }
                                : {
                                    background: "#f4f5ef",
                                    color: ink,
                                    border: `1px solid ${border}`,
                                  }
                            }
                          >
                            {pill.label} ({pill.count})
                          </button>
                        );
                      })}
                      {photoCategoryFilter ? (
                        <button
                          type="button"
                          onClick={() => setPhotoCategoryFilter(null)}
                          className="text-xs font-semibold underline bg-transparent border-0 p-0 ml-1 cursor-pointer text-recap-muted"
                        >
                          Clear
                        </button>
                      ) : null}
                    </div>
                  ) : null}
                  {filteredReadoutPhotos.length === 0 ? (
                    <div
                      className="rounded-xl p-4 flex flex-wrap items-center justify-between gap-2 text-xs"
                      style={{
                        background: "#fafaf6",
                        border: `1px solid ${border}`,
                      }}
                    >
                      <span className="text-recap-muted">
                        No photos tagged to “{photoCategoryFilter}”.
                      </span>
                      <button
                        type="button"
                        onClick={() => setPhotoCategoryFilter(null)}
                        className="font-semibold underline bg-transparent border-0 p-0 cursor-pointer text-recap-text"
                      >
                        Show all photos
                      </button>
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                      {filteredReadoutPhotos.slice(0, 6).map((p, idx) => {
                        const overflowCount = Math.max(
                          0,
                          filteredReadoutPhotos.length - 6,
                        );
                        const isOverflowTile = idx === 5 && overflowCount > 0;
                        const globalIdx = photos.findIndex(
                          (all) =>
                            (p.id && all.id === p.id) || all.url === p.url,
                        );
                        return (
                          <button
                            key={p.id || p.url}
                            type="button"
                            onClick={() =>
                              isOverflowTile
                                ? setGalleryOpen(true)
                                : setLightboxIndex(globalIdx >= 0 ? globalIdx : idx)
                            }
                            aria-label={
                              isOverflowTile
                                ? `View all ${filteredReadoutPhotos.length} photos (${overflowCount} more)`
                                : p.caption ||
                                  p.store ||
                                  "In-store activation photo"
                            }
                            className="rounded-lg overflow-hidden editorial-photo-frame text-left transition hover:opacity-95 cursor-pointer break-inside-avoid bg-recap-surface border border-recap-border"
                          >
                            <div className="relative">
                              <RecapPhotoImg
                                displayUrl={p.url}
                                rawUrl={p.url}
                                width={800}
                                alt={
                                  p.caption ||
                                  p.store ||
                                  "In-store activation photo"
                                }
                                className="w-full aspect-[4/3]"
                              />
                              {isOverflowTile ? (
                                <span
                                  className="no-print print:hidden absolute inset-0 flex items-center justify-center font-semibold text-sm tab-num"
                                  style={{
                                    background: "rgba(20, 22, 15, 0.58)",
                                    backdropFilter: "blur(4px)",
                                    WebkitBackdropFilter: "blur(4px)",
                                    color: "#ffffff",
                                  }}
                                >
                                  +{overflowCount} more
                                </span>
                              ) : null}
                            </div>
                            <div className="p-2.5 space-y-0.5">
                              <p
                                className="text-xs font-semibold truncate text-recap-text"
                              >
                                {p.store || p.retailer || "Verified retail door"}
                              </p>
                              <p
                                className="text-xs tab-num truncate text-recap-muted"
                              >
                                {[p.market, p.eventDate]
                                  .filter(Boolean)
                                  .join(" · ")}
                              </p>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </section>
              ) : null}

              {token ? (
                <BuyerNextStepCard
                  kind="pitch"
                  token={token}
                  brandName={brandDisplayName || "this brand"}
                  defaultCompany={data.buyerName || data.retailerFilter}
                  accentHex={accentHex}
                />
              ) : null}

              <footer
                className="pt-4 flex flex-wrap items-center justify-between gap-2 text-xs border-t border-recap-border text-recap-muted"
              >
                <span>
                  Verified field activation data compiled from approved recaps on Spark by Ignite Productions.
                </span>
                {periodLabel ? <span className="tab-num">{periodLabel}</span> : null}
              </footer>
            </div>
          </article>
        ) : (
          <div className="space-y-4">
            <div
              ref={deckStageRef}
              onTouchStart={
                viewMode === "deck" && slides.length > 1
                  ? (e) => {
                      const target = e.target as HTMLElement | null;
                      if (
                        target?.closest(
                          'input, textarea, select, button, a, [role="slider"]',
                        )
                      ) {
                        deckSwipeStartRef.current = null;
                        return;
                      }
                      const touch = e.touches[0];
                      if (touch) {
                        deckSwipeStartRef.current = {
                          x: touch.clientX,
                          y: touch.clientY,
                        };
                      }
                    }
                  : undefined
              }
              onTouchEnd={
                viewMode === "deck" && slides.length > 1
                  ? (e) => {
                      const start = deckSwipeStartRef.current;
                      deckSwipeStartRef.current = null;
                      if (!start) return;
                      const touch = e.changedTouches[0];
                      if (!touch) return;
                      const dx = touch.clientX - start.x;
                      const dy = touch.clientY - start.y;
                      if (
                        Math.abs(dx) >= 48 &&
                        Math.abs(dx) > Math.abs(dy) * 1.25
                      ) {
                        if (dx < 0) {
                          setActiveSlide((i) =>
                            Math.min(slides.length - 1, i + 1),
                          );
                        } else {
                          setActiveSlide((i) => Math.max(0, i - 1));
                        }
                      }
                    }
                  : undefined
              }
              role={presenting ? "dialog" : undefined}
              aria-modal={presenting ? true : undefined}
              aria-label={
                presenting
                  ? `${data.title || brandDisplayName || "Buyer pitch deck"} presentation`
                  : undefined
              }
              tabIndex={presenting ? -1 : undefined}
              data-testid={presenting ? "pitch-projector-stage" : undefined}
              data-presenting={presenting ? "true" : "false"}
              className={
                presenting
                  ? "fixed inset-0 z-50 overflow-y-auto p-4 sm:p-8 flex flex-col justify-between gap-4"
                  : "space-y-4"
              }
              style={
                presenting
                  ? {
                      background: "#0e100c",
                      color: "#f4f5ef",
                    }
                  : undefined
              }
            >
              {presenting ? (
                <div
                  data-no-print="true"
                  className="no-print print:hidden w-full max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-3 pb-2"
                  style={{ borderBottom: "1px solid rgba(255, 255, 255, 0.1)" }}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      aria-hidden
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ background: accentHex }}
                    />
                    <span
                      className="mono text-xs font-semibold tab-num shrink-0"
                      style={{ color: "#f4f5ef" }}
                    >
                      {clampedSlide + 1} / {slides.length}
                    </span>
                    <span
                      className="text-xs font-medium truncate"
                      style={{ color: "rgba(244, 245, 239, 0.72)" }}
                    >
                      {slides[clampedSlide]?.title || data.title || "Buyer Pitch Deck"}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className="hidden md:inline mono text-xs mr-1"
                      style={{ color: "rgba(244, 245, 239, 0.56)" }}
                    >
                      ← / → · Esc
                    </span>
                    {slides.length > 1 ? (
                      <>
                        <button
                          type="button"
                          aria-label="Previous slide"
                          disabled={clampedSlide <= 0}
                          onClick={() => setActiveSlide((i) => Math.max(0, i - 1))}
                          className="inline-flex items-center justify-center w-8 h-8 rounded-full disabled:opacity-35 cursor-pointer transition hover:opacity-85"
                          style={{
                            background: "rgba(255, 255, 255, 0.1)",
                            border: "1px solid rgba(255, 255, 255, 0.16)",
                            color: "#f4f5ef",
                          }}
                        >
                          <ChevronLeft size={15} />
                        </button>
                        <button
                          type="button"
                          aria-label="Next slide"
                          disabled={clampedSlide >= slides.length - 1}
                          onClick={() =>
                            setActiveSlide((i) => Math.min(slides.length - 1, i + 1))
                          }
                          className="inline-flex items-center justify-center w-8 h-8 rounded-full disabled:opacity-35 cursor-pointer transition hover:opacity-85"
                          style={{
                            background: "rgba(255, 255, 255, 0.1)",
                            border: "1px solid rgba(255, 255, 255, 0.16)",
                            color: "#f4f5ef",
                          }}
                        >
                          <ChevronRight size={15} />
                        </button>
                        <button
                          type="button"
                          aria-expanded={projectorFilmstripOpen}
                          aria-controls="pitch-projector-filmstrip"
                          onClick={() => setProjectorFilmstripOpen((v) => !v)}
                          className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold cursor-pointer transition hover:opacity-90 active:scale-[0.98]"
                          style={{
                            background: projectorFilmstripOpen
                              ? "rgba(255, 255, 255, 0.2)"
                              : "rgba(255, 255, 255, 0.08)",
                            color: "#f4f5ef",
                            border: "1px solid rgba(255, 255, 255, 0.18)",
                          }}
                        >
                          <LayoutGrid size={12.5} strokeWidth={2} aria-hidden="true" />
                          <span>
                            {projectorFilmstripOpen ? "Hide filmstrip" : "Show filmstrip"}
                          </span>
                        </button>
                      </>
                    ) : null}
                    <button
                      type="button"
                      onClick={handleTogglePresent}
                      className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold cursor-pointer transition hover:opacity-90 active:scale-[0.98]"
                      style={{
                        background: "#f4f5ef",
                        color: "#0e100c",
                        border: "1px solid #f4f5ef",
                      }}
                    >
                      <Minimize2 size={12.5} strokeWidth={2} aria-hidden="true" />
                      <span>Exit fullscreen</span>
                    </button>
                  </div>
                </div>
              ) : null}

              <div
                className={
                  presenting
                    ? "w-full max-w-6xl mx-auto my-auto space-y-6"
                    : "space-y-6"
                }
              >
                {slides.map((slide, idx) => renderSlideCard(slide, idx))}
              </div>

              {viewMode === "deck" && slides.length === 1 && !presenting ? (
                <div data-no-print="true" className="no-print print:hidden flex justify-end">
                  <button
                    type="button"
                    onClick={handleTogglePresent}
                    className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition hover:opacity-85 cursor-pointer bg-recap-surface text-recap-text border border-recap-border"
                  >
                    <Maximize2 size={12.5} strokeWidth={2} aria-hidden="true" />
                    <span>Present</span>
                  </button>
                </div>
              ) : null}

              {viewMode === "deck" &&
              slides.length > 1 &&
              (!presenting || projectorFilmstripOpen) ? (
                <div
                  id={presenting ? "pitch-projector-filmstrip" : undefined}
                  className={
                    presenting
                      ? "w-full max-w-6xl mx-auto"
                      : "hidden sm:block"
                  }
                >
                  <PitchSlideFilmstrip
                    slides={slides}
                    activeSlide={clampedSlide}
                    onSelect={setActiveSlide}
                    accentHex={accentHex}
                    coverImageUrl={data.brand?.pitchCoverImageUrl}
                    shelfConceptImageUrl={data.brand?.shelfConceptImageUrl}
                    presenting={presenting}
                    onTogglePresent={handleTogglePresent}
                    stageTheme={presenting ? "dark" : "light"}
                  />
                </div>
              ) : null}

              {viewMode === "deck" && slides.length > 1 && !presenting ? (
                <div
                  data-testid="public-pitch-mobile-slide-bar"
                  role="region"
                  aria-label="Mobile slide controls"
                  data-no-print="true"
                  className="sm:hidden no-print print:hidden sticky bottom-[calc(0.75rem+env(safe-area-inset-bottom,0px))] z-20 rounded-full px-2.5 py-2 flex items-center justify-between gap-2"
                  style={{
                    background: "#ffffff",
                    border: `1px solid ${border}`,
                    boxShadow: "var(--spark-elev-2, 0 18px 36px rgba(20, 22, 15, 0.1))",
                  }}
                >
                  <button
                    type="button"
                    disabled={clampedSlide <= 0}
                    onClick={() => {
                      setMobileSlideJumpOpen(false);
                      setActiveSlide((i) => Math.max(0, i - 1));
                    }}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-semibold disabled:opacity-35 cursor-pointer"
                    style={{
                      background: "#f6f6f2",
                      border: `1px solid ${border}`,
                      color: ink,
                    }}
                  >
                    <ChevronLeft size={14} strokeWidth={1.75} aria-hidden="true" />
                    <span>Prev</span>
                  </button>
                  <div ref={mobileSlideJumpRef} className="relative">
                    <button
                      type="button"
                      data-testid="public-pitch-mobile-slide-jump-btn"
                      aria-haspopup="menu"
                      aria-expanded={mobileSlideJumpOpen}
                      aria-label={`Jump to slide (currently slide ${clampedSlide + 1} of ${slides.length})`}
                      onClick={() => setMobileSlideJumpOpen((v) => !v)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full mono text-xs font-semibold tab-num text-recap-text cursor-pointer transition hover:opacity-80"
                      style={{ background: "transparent", border: "none" }}
                    >
                      <span>
                        Slide {clampedSlide + 1} / {slides.length}
                      </span>
                      <ChevronDown
                        size={13}
                        strokeWidth={1.75}
                        className={`transition-transform duration-150 ${mobileSlideJumpOpen ? "rotate-180" : ""}`}
                        aria-hidden="true"
                      />
                    </button>
                    {mobileSlideJumpOpen ? (
                      <div
                        role="menu"
                        aria-label="Jump to slide"
                        data-testid="public-pitch-mobile-slide-jump-menu"
                        className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 w-64 max-h-72 overflow-y-auto rounded-xl p-1.5 z-30 space-y-0.5"
                        style={{
                          background: "#ffffff",
                          border: `1px solid ${border}`,
                          boxShadow: "var(--spark-elev-2, 0 18px 36px rgba(20, 22, 15, 0.1))",
                        }}
                      >
                        {slides.map((s, slideIdx) => {
                          const isCurrent = slideIdx === clampedSlide;
                          return (
                            <button
                              key={s.id}
                              type="button"
                              role="menuitem"
                              aria-current={isCurrent ? "page" : undefined}
                              onClick={() => {
                                setActiveSlide(slideIdx);
                                setMobileSlideJumpOpen(false);
                              }}
                              className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs text-left transition hover:bg-spark-bg cursor-pointer"
                              style={{
                                background: isCurrent ? "#f4f5ef" : "transparent",
                                color: ink,
                                fontWeight: isCurrent ? 600 : 500,
                              }}
                            >
                              <span className="flex items-center gap-2 min-w-0">
                                <span className="mono text-xs tab-num text-recap-muted shrink-0">
                                  {slideIdx + 1}
                                </span>
                                <span className="truncate">{s.label}</span>
                              </span>
                              {isCurrent ? (
                                <Check
                                  size={13}
                                  strokeWidth={1.75}
                                  style={{ color: okInk }}
                                  className="shrink-0"
                                  aria-hidden="true"
                                />
                              ) : null}
                            </button>
                          );
                        })}
                      </div>
                    ) : null}
                  </div>
                  <button
                    type="button"
                    disabled={clampedSlide >= slides.length - 1}
                    onClick={() => {
                      setMobileSlideJumpOpen(false);
                      setActiveSlide((i) => Math.min(slides.length - 1, i + 1));
                    }}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-semibold disabled:opacity-35 cursor-pointer"
                    style={{
                      background: "#14160f",
                      border: "1px solid #14160f",
                      color: "#ffffff",
                    }}
                  >
                    <span>Next</span>
                    <ChevronRight size={14} strokeWidth={1.75} aria-hidden="true" />
                  </button>
                </div>
              ) : null}
            </div>

            {token ? (
              <BuyerNextStepCard
                kind="pitch"
                token={token}
                brandName={brandDisplayName || "this brand"}
                defaultCompany={data.buyerName || data.retailerFilter}
                accentHex={accentHex}
              />
            ) : null}
          </div>
        )}

        <SharedPhotoGallerySheet
          open={galleryOpen}
          onClose={() => setGalleryOpen(false)}
          title={`${brandDisplayName || "Brand"} · In-store & shelf photos`}
          photos={galleryPhotos}
          onSelectPhoto={(idx) => setLightboxIndex(idx)}
        />

        {lightboxIndex !== null && lightbox[lightboxIndex] && (
          <PhotoLightbox
            photos={lightbox}
            index={lightboxIndex}
            onClose={() => setLightboxIndex(null)}
            onStep={setLightboxIndex}
          />
        )}
      </main>
          </RecapDocument>
        </div>
      </TenantBrandedRecap>
    </PublicPaperAppearanceGuard>
  );
};

export default PublicPitch;
