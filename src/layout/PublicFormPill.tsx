import { useEffect, useRef, useState } from "react";
import { Check, Copy, ExternalLink } from "lucide-react";
import { useAlertStore } from "@/store/alertStore";
import { sparkFormUrl } from "@/utils/publicHosts";
import { publicFormCtaLabel, type PublicFormKind } from "./publicFormCtaLabel";

// eslint-disable-next-line react-refresh/only-export-components
export { publicFormCtaLabel };

const PUBLIC_PILL_HINT =
  "Public / external requests — for people who aren’t logged into Spark (non-Spark accounts)";

/**
 * Compact share control for the tenant’s public spark-form / check-in URL.
 * Copy or open for non-Spark accounts — not Create Request.
 */
export function PublicFormPill({
  slug,
  url,
  kind,
  className = "",
}: {
  slug?: string | null;
  url?: string | null;
  kind?: PublicFormKind | null;
  className?: string;
}) {
  const trimmed = slug?.trim() ?? "";
  const { showAlert } = useAlertStore();
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  if (!trimmed) return null;

  const href = url?.trim() || sparkFormUrl(trimmed);
  const label = publicFormCtaLabel(kind);
  const isCheckin = kind === "checkin";
  const copyTitle = isCheckin
    ? "Copy public check-in link for non-Spark accounts (no login)"
    : "Copy external request link for non-Spark accounts (no login)";
  const openTitle = isCheckin
    ? "Open public check-in for non-Spark accounts (no login)"
    : "Open external request form for non-Spark accounts (no login)";

  const copy = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(href);
      setCopied(true);
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
      timerRef.current = window.setTimeout(() => setCopied(false), 1500);
      showAlert("Public link copied to clipboard", "success");
    } catch {
      showAlert("Error copying link", "error");
    }
  };

  const open = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    window.open(href, "_blank", "noopener,noreferrer");
  };

  return (
    <div
      className={`inline-flex items-center gap-2 h-8 px-2.5 rounded-[8px] text-xs ${className}`}
      style={{
        background: "var(--spark-surface)",
        border: "1px solid var(--spark-border)",
      }}
      title={PUBLIC_PILL_HINT}
    >
      <span className="font-medium" style={{ color: "var(--spark-text-secondary)" }}>
        {label}
      </span>
      <span
        className="mono font-medium truncate max-w-[160px]"
        style={{ color: "var(--spark-text)" }}
        title={href}
      >
        {trimmed}
      </span>
      <button
        type="button"
        onClick={copy}
        className="inline-flex items-center justify-center transition hover:opacity-80 cursor-pointer"
        style={{ color: copied ? "var(--spark-ok-ink)" : "var(--spark-text-secondary)" }}
        title={copyTitle}
        aria-label={copyTitle}
      >
        {copied ? (
          <Check size={13} strokeWidth={2} aria-hidden="true" />
        ) : (
          <Copy size={13} strokeWidth={1.85} aria-hidden="true" />
        )}
      </button>
      <button
        type="button"
        onClick={open}
        className="inline-flex items-center justify-center transition hover:opacity-80 cursor-pointer"
        style={{ color: "var(--spark-text-secondary)" }}
        title={openTitle}
        aria-label={openTitle}
      >
        <ExternalLink size={13} strokeWidth={1.85} aria-hidden="true" />
      </button>
    </div>
  );
}

export default PublicFormPill;
