import { useEffect, useRef, useState, type ReactNode } from "react";
import { Check, Link2, Printer } from "lucide-react";
import { SparkMark } from "@/recap/SparkMark";

export type PublicShareHeaderProps = {
  /** Brand display name for standalone header mode. */
  brandName?: string | null;
  /** Optional brand logo URL for standalone header mode. */
  brandLogoUrl?: string | null;
  brandLogoPlate?: "light" | "dark";
  /** Document title shown in standalone header mode. */
  title?: string | null;
  /** Optional subtitle shown below the title in standalone header mode. */
  subtitle?: string | null;
  /** Optional document status pill shown in standalone header mode. */
  status?: string | null;
  /** Explicit URL copied by Copy link (defaults to window.location.href). */
  shareUrl?: string;
  /** Optional custom handler invoked when Copy link is clicked. Return false to indicate copy failed. */
  onCopyLink?: () => void | boolean | Promise<void | boolean>;
  /** Optional custom handler invoked when Print / Save PDF is clicked. */
  onPrint?: () => void;
  showCopyLink?: boolean;
  showPrint?: boolean;
  copyLabel?: string;
  copiedLabel?: string;
  printLabel?: string;
  copyButtonTestId?: string;
  printButtonTestId?: string;
  /** Page-specific controls placed alongside Copy link and Print / Save PDF. */
  extraActions?: ReactNode;
  /** Controls rendered after Copy link / Print (e.g., primary PDF CTA or More menu). */
  trailingActions?: ReactNode;
  /**
   * When true, renders only the print-hidden action bar so it drops cleanly
   * into `RecapDocument`'s `actions` slot without nesting a duplicate `<header>`.
   */
  embedded?: boolean;
  className?: string;
  ariaLabel?: string;
  dataNoPrint?: boolean;
};

const INK = "var(--recap-text, #14160f)";
const MUTED = "var(--recap-muted, #5c6154)";
const BORDER = "var(--recap-border, #e2e4d8)";

export function PublicShareHeader({
  brandName,
  brandLogoUrl,
  brandLogoPlate = "light",
  title,
  subtitle,
  status,
  shareUrl,
  onCopyLink,
  onPrint,
  showCopyLink = true,
  showPrint = true,
  copyLabel = "Copy link",
  copiedLabel = "Link copied",
  printLabel = "Print / Save PDF",
  copyButtonTestId,
  printButtonTestId,
  extraActions,
  trailingActions,
  embedded = false,
  className = "",
  ariaLabel = "Share and print controls",
  dataNoPrint = true,
}: PublicShareHeaderProps) {
  const [copied, setCopied] = useState(false);
  const [logoFailed, setLogoFailed] = useState(false);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current != null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    setLogoFailed(false);
  }, [brandLogoUrl]);

  const fallbackExecCopy = (value: string): boolean => {
    if (typeof document === "undefined" || typeof document.execCommand !== "function") {
      return false;
    }
    const ta = document.createElement("textarea");
    ta.value = value;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    ta.style.pointerEvents = "none";
    document.body.appendChild(ta);
    try {
      ta.select();
      return document.execCommand("copy");
    } catch {
      return false;
    } finally {
      document.body.removeChild(ta);
    }
  };

  const handleCopy = async () => {
    let ok = false;
    try {
      if (onCopyLink) {
        const result = await onCopyLink();
        ok = result !== false;
      } else if (typeof window !== "undefined") {
        const target = shareUrl || window.location.href;
        if (navigator.clipboard?.writeText) {
          try {
            await navigator.clipboard.writeText(target);
            ok = true;
          } catch {
            ok = fallbackExecCopy(target);
          }
        } else {
          ok = fallbackExecCopy(target);
        }
      }
      if (ok) {
        setCopied(true);
        if (copyTimerRef.current != null) {
          window.clearTimeout(copyTimerRef.current);
        }
        copyTimerRef.current = window.setTimeout(() => setCopied(false), 2000);
      }
    } catch {
      /* restricted clipboard context — keep button responsive */
    }
  };

  const handlePrint = () => {
    if (onPrint) {
      onPrint();
    } else if (typeof window !== "undefined") {
      window.print();
    }
  };

  const controls = (
    <div
      role={embedded ? "region" : undefined}
      aria-label={embedded ? ariaLabel : undefined}
      data-no-print={dataNoPrint ? "true" : undefined}
      className={`no-print print:hidden flex items-center gap-2 flex-wrap ${embedded ? className : ""}`.trim()}
    >
      {extraActions}
      {showCopyLink ? (
        <button
          type="button"
          data-testid={copyButtonTestId}
          onClick={() => void handleCopy()}
          title="Copy link to this page"
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition hover:opacity-85 active:scale-[0.98] cursor-pointer whitespace-nowrap"
          style={{
            background: copied ? "#ebf3e1" : "#ffffff",
            color: copied ? "#2b4c08" : INK,
            border: copied ? "1px solid rgba(43, 76, 8, 0.28)" : `1px solid ${BORDER}`,
          }}
        >
          {copied ? (
            <Check size={13} strokeWidth={1.75} aria-hidden="true" />
          ) : (
            <Link2 size={13} strokeWidth={1.75} aria-hidden="true" />
          )}
          <span>{copied ? copiedLabel : copyLabel}</span>
        </button>
      ) : null}
      {showPrint ? (
        <button
          type="button"
          data-testid={printButtonTestId}
          onClick={handlePrint}
          title="Print or save as PDF"
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition hover:opacity-90 active:scale-[0.98] cursor-pointer whitespace-nowrap"
          style={{
            background: "#14160f",
            color: "#ffffff",
            border: "1px solid #14160f",
          }}
        >
          <Printer size={13} strokeWidth={1.75} aria-hidden="true" />
          <span>{printLabel}</span>
        </button>
      ) : null}
      {trailingActions}
      <span className="sr-only" aria-live="polite">
        {copied ? copiedLabel : ""}
      </span>
    </div>
  );

  if (embedded) {
    return controls;
  }

  const cleanBrand =
    brandName && brandName.trim() && brandName.trim().toLowerCase() !== "spark"
      ? brandName.trim()
      : null;
  const activeLogo =
    brandLogoUrl && brandLogoUrl.trim() && !logoFailed ? brandLogoUrl.trim() : null;

  return (
    <header
      className={`print:hidden no-print border-b px-4 sm:px-6 py-3.5 ${className}`.trim()}
      style={{
        background: "#faf9f5",
        borderColor: BORDER,
        color: INK,
      }}
    >
      <div className="max-w-5xl mx-auto flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          {activeLogo ? (
            brandLogoPlate === "dark" ? (
              <span
                className="inline-flex items-center justify-center rounded-lg px-2 py-1 shrink-0"
                style={{ background: "#0A0B0D" }}
              >
                <img
                  src={activeLogo}
                  alt={cleanBrand ?? "Brand"}
                  onError={() => setLogoFailed(true)}
                  className="h-7 max-h-7 max-w-[8rem] w-auto object-contain"
                />
              </span>
            ) : (
              <img
                src={activeLogo}
                alt={cleanBrand ?? "Brand"}
                onError={() => setLogoFailed(true)}
                className="h-7 max-h-7 max-w-[8rem] w-auto object-contain shrink-0"
              />
            )
          ) : null}
          {cleanBrand || activeLogo ? (
            <span
              aria-hidden="true"
              style={{ width: 1, height: 22, background: BORDER, flexShrink: 0 }}
            />
          ) : null}
          <SparkMark height={32} className="shrink-0" />
          {title || subtitle ? (
            <div className="min-w-0 pl-1">
              {title ? (
                <p
                  className="display font-bold text-sm sm:text-base m-0 truncate"
                  style={{ letterSpacing: "-0.02em", color: INK }}
                >
                  {title}
                </p>
              ) : null}
              {subtitle ? (
                <p className="text-xs m-0 truncate" style={{ color: MUTED }}>
                  {subtitle}
                </p>
              ) : null}
            </div>
          ) : null}
        </div>
        <div className="flex items-center gap-2.5 flex-wrap">
          {status ? (
            <span
              className="px-2.5 py-1 rounded-full text-[11px] font-semibold uppercase tracking-wider"
              style={{
                background: "#ffffff",
                color: MUTED,
                border: `1px solid ${BORDER}`,
              }}
            >
              {status}
            </span>
          ) : null}
          {controls}
        </div>
      </div>
    </header>
  );
}

export default PublicShareHeader;
