import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Download,
} from "lucide-react";
import {
  DEFAULT_DARK_THEME_CSS_VARIABLES,
  DEFAULT_LIGHT_THEME_CSS_VARIABLES,
  type CssVariablesMap,
} from "@utils/tenantThemeConfig";
import {
  contrastRatio,
  evaluateElementContrast,
  parseCssColor,
} from "@/theme/wcagContrast";
import { LeafTabs, type LeafTabOption } from "@/motion/LeafTabs";
import { SparkMark } from "@/recap/SparkMark";

export interface ThemeLivePreviewProps {
  draft?: CssVariablesMap;
  colorScheme?: "light" | "dark";
  logoUrl?: string | null;
  brandName?: string;
}

type SpecimenWindow = "30d" | "90d" | "ytd";

const SPECIMEN_WINDOWS: readonly LeafTabOption<SpecimenWindow>[] = [
  { key: "30d", label: "30d" },
  { key: "90d", label: "90d" },
  { key: "ytd", label: "YTD" },
];

const SPECIMEN_METRICS: Record<
  SpecimenWindow,
  { sampled: string; sampledMeta: string; conversion: string; conversionMeta: string }
> = {
  "30d": {
    sampled: "1,420",
    sampledMeta: "14 retail demos",
    conversion: "34.8%",
    conversionMeta: "Retail + On-Premise",
  },
  "90d": {
    sampled: "4,890",
    sampledMeta: "46 retail demos",
    conversion: "36.2%",
    conversionMeta: "Retail + On-Premise",
  },
  ytd: {
    sampled: "12,640",
    sampledMeta: "118 retail demos",
    conversion: "35.4%",
    conversionMeta: "Retail + On-Premise",
  },
};

export function ThemeLivePreview({
  draft,
  colorScheme = "light",
  logoUrl = null,
  brandName = "Brand Workspace",
}: ThemeLivePreviewProps = {}) {
  const [windowKey, setWindowKey] = useState<SpecimenWindow>("30d");
  const [logoFailed, setLogoFailed] = useState(false);

  useEffect(() => {
    setLogoFailed(false);
  }, [logoUrl]);

  const defaults =
    colorScheme === "dark"
      ? DEFAULT_DARK_THEME_CSS_VARIABLES
      : DEFAULT_LIGHT_THEME_CSS_VARIABLES;

  const primaryRaw =
    draft?.["--color-primary"]?.trim() || defaults["--color-primary"] || "#14160F";
  const primaryContentRaw =
    draft?.["--color-primary-content"]?.trim() ||
    defaults["--color-primary-content"] ||
    "#FFFFFF";

  const contrast = useMemo(() => {
    const primaryRgba = parseCssColor(primaryRaw) ?? { r: 20, g: 22, b: 15, a: 1 };
    const primaryContentRgba = parseCssColor(primaryContentRaw) ?? {
      r: 255,
      g: 255,
      b: 255,
      a: 1,
    };

    const ctaEval = evaluateElementContrast({
      foreground: primaryContentRgba,
      backgroundLayers: [primaryRgba],
      fallbackBackground: colorScheme === "dark" ? "#0A0B0D" : "#FFFFFF",
      fontSizePx: 13,
      fontWeight: 600,
    });
    const ctaRatio = contrastRatio(ctaEval.effectiveFg, ctaEval.effectiveBg);

    const paperEval = evaluateElementContrast({
      foreground: primaryRgba,
      backgroundLayers: ["#FFFFFF"],
      fallbackBackground: "#FFFFFF",
      fontSizePx: 14,
      fontWeight: 600,
    });
    const paperRatio = contrastRatio(paperEval.effectiveFg, paperEval.effectiveBg);

    const whiteOnPrimary = contrastRatio(
      { r: 255, g: 255, b: 255, a: 1 },
      primaryRgba,
    );
    const darkOnPrimary = contrastRatio(
      { r: 17, g: 19, b: 21, a: 1 },
      primaryRgba,
    );
    const leaveBehindCtaInk =
      whiteOnPrimary >= darkOnPrimary ? "#FFFFFF" : "#111315";

    return {
      ctaEval,
      ctaRatio,
      paperEval,
      paperRatio,
      leaveBehindCtaInk,
    };
  }, [primaryRaw, primaryContentRaw, colorScheme]);

  const metrics = SPECIMEN_METRICS[windowKey];
  const displayBrand = brandName.trim() || "Brand Workspace";
  const activeLogoUrl =
    logoUrl && logoUrl.trim() && !logoFailed ? logoUrl.trim() : null;

  const okPillStyle = {
    background: "var(--spark-ok-bg)",
    color: "var(--spark-ok-ink)",
    border: "1px solid var(--spark-ok-border)",
  } as const;

  const warnPillStyle = {
    background: "var(--spark-warn-badge-bg)",
    color: "var(--spark-warn-badge-ink)",
    border: "1px solid var(--spark-warn-border)",
  } as const;

  return (
    <div className="spark-card p-5 space-y-4">
      {/* Header + Live WCAG 2.1 contrast badges */}
      <div className="space-y-2.5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="spark-section-kicker m-0">Live brand specimen</p>
            <h2
              className="text-sm font-semibold m-0 mt-0.5 truncate"
              style={{ color: "var(--spark-text)" }}
            >
              {displayBrand}
            </h2>
          </div>
          <span
            className="text-[11px] font-medium px-2 py-0.5 rounded-md shrink-0"
            style={{
              background: "var(--spark-surface-2)",
              color: "var(--spark-text-secondary)",
              border: "1px solid var(--spark-border)",
            }}
          >
            {colorScheme === "dark" ? "Dark scheme" : "Light scheme"}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <span
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold tab-num"
            style={contrast.ctaEval.passes ? okPillStyle : warnPillStyle}
            title="WCAG 2.1 contrast of --color-primary-content on --color-primary"
          >
            {contrast.ctaEval.passes ? (
              <CheckCircle2 size={12} strokeWidth={1.75} aria-hidden="true" />
            ) : (
              <AlertTriangle size={12} strokeWidth={1.75} aria-hidden="true" />
            )}
            <span>
              CTA {contrast.ctaRatio.toFixed(1)}:1 ·{" "}
              {contrast.ctaEval.forbiddenNeonLime
                ? "Neon on light"
                : contrast.ctaEval.passes
                  ? "AA"
                  : "Low contrast"}
            </span>
          </span>

          <span
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold tab-num"
            style={contrast.paperEval.passes ? okPillStyle : warnPillStyle}
            title="WCAG 2.1 contrast of --color-primary on white paper (#FFFFFF)"
          >
            {contrast.paperEval.passes ? (
              <CheckCircle2 size={12} strokeWidth={1.75} aria-hidden="true" />
            ) : (
              <AlertTriangle size={12} strokeWidth={1.75} aria-hidden="true" />
            )}
            <span>
              Paper {contrast.paperRatio.toFixed(1)}:1 ·{" "}
              {contrast.paperEval.forbiddenNeonLime
                ? "Neon on light"
                : contrast.paperEval.passes
                  ? "AA"
                  : "Below 4.5:1"}
            </span>
          </span>
        </div>
      </div>

      {/* Interactive window switcher + Fused 2-cell KPI specimen */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <span
            className="text-xs font-medium"
            style={{ color: "var(--spark-text-secondary)" }}
          >
            KPI band preview
          </span>
          <LeafTabs<SpecimenWindow>
            size="sm"
            ariaLabel="Preview date window"
            options={SPECIMEN_WINDOWS}
            value={windowKey}
            onChange={setWindowKey}
          />
        </div>

        <div className="spark-kpi-band grid grid-cols-2 divide-x divide-[var(--spark-hairline)]">
          <div className="p-3.5 space-y-1">
            <div className="flex items-center gap-1.5">
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ background: primaryRaw }}
                aria-hidden="true"
              />
              <span
                className="text-xs font-medium truncate"
                style={{ color: "var(--spark-text-meta)" }}
              >
                Consumers sampled
              </span>
            </div>
            <p
              className="display text-xl font-bold tab-num m-0"
              style={{
                color: "var(--spark-text)",
                letterSpacing: "-0.02em",
              }}
            >
              {metrics.sampled}
            </p>
            <p
              className="text-[11px] m-0"
              style={{ color: "var(--spark-text-meta)" }}
            >
              {metrics.sampledMeta}
            </p>
          </div>

          <div className="p-3.5 space-y-1">
            <span
              className="text-xs font-medium block truncate"
              style={{ color: "var(--spark-text-meta)" }}
            >
              Conversion
            </span>
            <p
              className="display text-xl font-bold tab-num m-0"
              style={{
                color: "var(--spark-text)",
                letterSpacing: "-0.02em",
              }}
            >
              {metrics.conversion}
            </p>
            <p
              className="text-[11px] m-0"
              style={{ color: "var(--spark-text-meta)" }}
            >
              {metrics.conversionMeta}
            </p>
          </div>
        </div>
      </div>

      {/* Studio CTA buttons */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          className="spark-press inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-[8px] text-xs font-semibold cursor-pointer border-0"
          style={{
            background: primaryRaw,
            color: primaryContentRaw,
          }}
        >
          <span>Share recap</span>
          <ArrowUpRight size={13} strokeWidth={1.75} aria-hidden="true" />
        </button>

        <button
          type="button"
          className="spark-btn-ghost !py-1.5 !px-3 !text-xs font-semibold"
        >
          <Download size={13} strokeWidth={1.75} aria-hidden="true" />
          <span>Export CSV</span>
        </button>
      </div>

      {/* Miniature Light-Paper Shared Recap Masthead */}
      <div className="space-y-1.5">
        <span className="spark-section-kicker block">
          Shared recap leave-behind (light paper)
        </span>
        <div
          className="rounded-xl overflow-hidden"
          style={{
            background: "#FFFFFF",
            color: "#14160F",
            border: "1px solid #E2E4D8",
            boxShadow: "0 1px 2px rgba(20, 22, 15, 0.04)",
          }}
        >
          <div style={{ height: 3, background: primaryRaw }} aria-hidden="true" />
          <div className="p-3.5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                {activeLogoUrl ? (
                  <img
                    src={activeLogoUrl}
                    alt={`${displayBrand} logo`}
                    onError={() => setLogoFailed(true)}
                    className="h-6 max-w-[96px] w-auto object-contain shrink-0"
                  />
                ) : (
                  <span
                    className="display font-bold text-sm truncate"
                    style={{
                      letterSpacing: "-0.02em",
                      color: contrast.paperEval.passes ? primaryRaw : "#14160F",
                    }}
                  >
                    {displayBrand}
                  </span>
                )}
                <span
                  aria-hidden="true"
                  style={{
                    width: 1,
                    height: 18,
                    background: "#E2E4D8",
                    flexShrink: 0,
                  }}
                />
                <SparkMark height={20} className="shrink-0" />
              </div>

              <span
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold shrink-0"
                style={{
                  background: "rgba(63, 92, 18, 0.11)",
                  color: "#2B4C08",
                  border: "1px solid rgba(63, 92, 18, 0.28)",
                }}
              >
                Approved
              </span>
            </div>

            <div
              className="pt-2.5 flex items-end justify-between gap-3"
              style={{ borderTop: "1px solid #ECEEE4" }}
            >
              <div className="min-w-0">
                <p
                  className="text-xs font-semibold m-0 truncate"
                  style={{ color: "#14160F" }}
                >
                  Whole Foods · Austin Lamar
                </p>
                <p
                  className="text-[11px] m-0 mt-0.5"
                  style={{ color: "#52554A" }}
                >
                  Retail sampling recap · 142 sampled
                </p>
              </div>
              <span
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[6px] text-[11px] font-semibold shrink-0"
                style={{
                  background: primaryRaw,
                  color: contrast.leaveBehindCtaInk,
                }}
              >
                <span>Open</span>
                <ArrowUpRight size={11} strokeWidth={1.75} aria-hidden="true" />
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
