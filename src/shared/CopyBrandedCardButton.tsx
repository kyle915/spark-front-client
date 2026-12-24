import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Check, Download, Image as ImageIcon } from "lucide-react";
import { useAuthStore } from "@/store/authStore";
import { useAlertStore } from "@/store/alertStore";
import { tenantDisplayName } from "@/utils/tenantDisplayName";
import { tenantLogoCandidates } from "@/layout/tenantLogo";
import {
  copyOrDownloadBrandedCard,
  type BrandedCardCopyOutcome,
  type BrandedCardSpec,
} from "./copyBrandedCard";

export type CopyBrandedCardVariant = "default" | "compact" | "overlay" | "lightbox" | "menu";

export interface CopyBrandedCardButtonProps {
  card: BrandedCardSpec;
  variant?: CopyBrandedCardVariant;
  label?: string;
  title?: string;
  className?: string;
  style?: CSSProperties;
  /** Called once the copy is under way, for a menu that closes itself. */
  onStart?: () => void;
}

const VARIANT_CLASSES: Record<CopyBrandedCardVariant, string> = {
  default:
    "dash-btn px-2.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition hover:opacity-85 active:scale-[0.98] cursor-pointer",
  compact:
    "dash-btn px-2 py-1 rounded-md text-xs font-semibold inline-flex items-center justify-center gap-1 transition hover:opacity-85 active:scale-[0.98] cursor-pointer",
  overlay:
    "px-2 py-1 rounded-full text-xs font-semibold inline-flex items-center justify-center gap-1 transition hover:opacity-95 active:scale-[0.98] cursor-pointer",
  lightbox:
    "px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition hover:opacity-95 active:scale-[0.98] cursor-pointer",
  menu: "spark-row-overflow-item",
};

function defaultStyleForVariant(variant: CopyBrandedCardVariant): CSSProperties {
  if (variant === "menu") return {};
  if (variant === "overlay") {
    return {
      background: "rgba(15, 19, 16, 0.76)",
      color: "#f6f6f2",
      border: "1px solid rgba(255, 255, 255, 0.24)",
      backdropFilter: "blur(6px)",
    };
  }
  if (variant === "lightbox") {
    return {
      background: "rgba(10, 13, 9, 0.72)",
      color: "#f2f3ee",
      border: "1px solid rgba(255, 255, 255, 0.34)",
    };
  }
  return {
    border: "1px solid var(--spark-border)",
    background: "var(--spark-surface-2)",
    color: "var(--spark-text)",
  };
}

/**
 * 1-click button that composites a 2× retina co-branded (`Brand × Spark`) PNG
 * card and copies it directly to the clipboard (or downloads a clean PNG when
 * clipboard image write is unavailable).
 *
 * SSR-safe: accesses zero browser globals during render.
 */
export function CopyBrandedCardButton({
  card,
  variant = "default",
  label = "Copy card",
  title = "Copy co-branded PNG card to clipboard",
  className = "",
  style,
  onStart,
}: CopyBrandedCardButtonProps) {
  const tenantMeta = useAuthStore((s) => s.tenantMeta);
  const tenantSlug = useAuthStore((s) => s.tenantSlug);
  const showAlert = useAlertStore((s) => s.showAlert);

  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<BrandedCardCopyOutcome | null>(null);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current != null && typeof window !== "undefined") {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  const handleClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    if (busy) return;

    const resolvedBrandName =
      card.brandName?.trim() ||
      tenantDisplayName(tenantMeta?.requestUrlName, tenantSlug) ||
      "Brand Partner";
    const resolvedCandidates =
      card.brandLogoCandidates && card.brandLogoCandidates.length > 0
        ? card.brandLogoCandidates
        : tenantLogoCandidates({
            requestUrlName: tenantMeta?.requestUrlName,
            tenantSlug,
            image: tenantMeta?.logo ?? card.brandLogoUrl,
          });

    const enrichedSpec: BrandedCardSpec = {
      ...card,
      brandName: resolvedBrandName,
      brandLogoUrl: card.brandLogoUrl ?? tenantMeta?.logo ?? null,
      brandLogoCandidates: resolvedCandidates,
    };

    setBusy(true);
    // Invoke synchronously inside click handler before any `await` so Safari
    // keeps transient user activation for `ClipboardItem`.
    void copyOrDownloadBrandedCard(enrichedSpec)
      .then((res) => {
        setOutcome(res.outcome);
        if (res.outcome === "copied") {
          showAlert("Co-branded card copied to clipboard.", "success");
        } else {
          showAlert("Saved co-branded PNG card.", "info");
        }
        if (typeof window !== "undefined") {
          if (timerRef.current != null) window.clearTimeout(timerRef.current);
          timerRef.current = window.setTimeout(() => setOutcome(null), 1800);
        }
      })
      .catch(() => {
        showAlert("Could not generate co-branded card.", "error");
      })
      .finally(() => {
        setBusy(false);
      });
    onStart?.();
  };

  const iconSize = variant === "compact" || variant === "overlay" ? 11 : 13;
  const displayLabel =
    outcome === "copied"
      ? "Copied card"
      : outcome === "downloaded"
        ? "Saved PNG"
        : busy
          ? "Rendering…"
          : label;

  return (
    <button
      type="button"
      role={variant === "menu" ? "menuitem" : undefined}
      onClick={handleClick}
      aria-busy={busy}
      aria-live="polite"
      title={title}
      className={`${VARIANT_CLASSES[variant]} ${className}`.trim()}
      style={{ ...defaultStyleForVariant(variant), ...style }}
    >
      {outcome === "copied" ? (
        <Check size={iconSize} strokeWidth={2.2} aria-hidden />
      ) : outcome === "downloaded" ? (
        <Download size={iconSize} strokeWidth={2} aria-hidden />
      ) : (
        <ImageIcon size={iconSize} strokeWidth={1.85} aria-hidden />
      )}
      <span>{displayLabel}</span>
    </button>
  );
}

export default CopyBrandedCardButton;
