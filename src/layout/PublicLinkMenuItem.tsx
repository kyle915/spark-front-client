import { useState } from "react";
import { Check, Link2 } from "lucide-react";
import { usePublicFormLink } from "@/hooks/usePublicFormLink";
import { publicFormCtaLabel } from "./publicFormCtaLabel";

/**
 * Account-menu twin of the public request / check-in link, so it stays
 * one click away without crowding the topbar. Colors come from the menu.
 */
export function PublicLinkMenuItem({
  onDone,
  className,
}: {
  onDone: () => void;
  className: string;
}) {
  const publicForm = usePublicFormLink();
  const [copied, setCopied] = useState(false);
  if (!publicForm?.url) return null;
  const label = publicFormCtaLabel(publicForm.kind);
  const Icon = copied ? Check : Link2;
  return (
    <button
      type="button"
      role="menuitem"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(publicForm.url ?? "");
          setCopied(true);
          window.setTimeout(onDone, 900);
        } catch {
          window.open(publicForm.url ?? "", "_blank", "noopener,noreferrer");
          onDone();
        }
      }}
      className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-[8px] text-[13px] text-left transition-colors cursor-pointer ${className}`}
      style={{ background: "transparent", border: "none", color: "inherit" }}
    >
      <Icon
        size={14}
        strokeWidth={1.85}
        className="shrink-0 opacity-75"
        aria-hidden="true"
      />
      <span className="truncate">
        {copied ? "Link copied" : `Copy ${label.toLowerCase()}`}
      </span>
    </button>
  );
}

export default PublicLinkMenuItem;
