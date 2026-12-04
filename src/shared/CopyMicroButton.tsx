import React, { useEffect, useRef, useState } from "react";
import { Check, Copy } from "lucide-react";

export interface CopyMicroButtonProps {
  value: string;
  label?: string;
  className?: string;
  alwaysVisible?: boolean;
}

/**
 * Quiet, hover-revealed 1-click copy icon (`REQ-####`, store `#`, venue address).
 * Swaps to a crisp checkmark for 1.2s without firing noisy alert toasts or
 * triggering parent row/card click handlers.
 */
export const CopyMicroButton: React.FC<CopyMicroButtonProps> = ({
  value,
  label = "Copy",
  className = "",
  alwaysVisible = false,
}) => {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current != null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  const trimmed = (value ?? "").trim();
  if (!trimmed) return null;

  const visibilityClass = alwaysVisible
    ? "opacity-75 hover:opacity-100"
    : "opacity-0 group-hover:opacity-80 group-focus-within:opacity-80 hover:!opacity-100 focus-visible:!opacity-100";

  return (
    <button
      type="button"
      aria-label={copied ? `${label} copied` : label}
      title={copied ? "Copied" : `${label}: ${trimmed}`}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        if (typeof navigator === "undefined" || !navigator.clipboard) return;
        void navigator.clipboard
          .writeText(trimmed)
          .then(() => {
            setCopied(true);
            if (timerRef.current != null) {
              window.clearTimeout(timerRef.current);
            }
            timerRef.current = window.setTimeout(() => {
              timerRef.current = null;
              setCopied(false);
            }, 1200);
          })
          .catch(() => {});
      }}
      className={`inline-flex items-center justify-center w-5 h-5 rounded-[5px] align-middle transition-opacity cursor-pointer shrink-0 ${visibilityClass} ${className}`.trim()}
      style={{
        color: copied ? "var(--spark-ok-ink, var(--spark-lime))" : "var(--spark-text-meta)",
        background: "transparent",
        border: 0,
      }}
    >
      {copied ? (
        <Check size={11.5} strokeWidth={2.25} />
      ) : (
        <Copy size={11} strokeWidth={1.75} />
      )}
    </button>
  );
};

export default CopyMicroButton;
