import { useRef, useState, type ReactNode } from "react";
import { Check, MoreHorizontal } from "lucide-react";
import { LAYER_PRIORITY, useDismissableLayer } from "@/hooks/useEscapeClose";

export interface ChartTool {
  key: string;
  label: ReactNode;
  icon: ReactNode;
  onSelect: () => void;
  /** Leave the menu open so the item can report its own result (e.g. "Copied"). */
  keepOpen?: boolean;
  /** Only offered where the same control is hidden from the chart header. */
  phoneOnly?: boolean;
  /** Set for on/off and pick-one items. */
  checked?: boolean;
  ariaLabel?: string;
  testId?: string;
}

/** The chart's one More menu: image, rows, CSV and expand. */
export const ChartToolsMenu: React.FC<{
  title: string;
  tools: readonly ChartTool[];
  /** View switches that sit beside the menu on wider screens. */
  phoneExtra?: ReactNode;
  className?: string;
}> = ({ title, tools, phoneExtra, className = "" }) => {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement | null>(null);
  useDismissableLayer(open, () => setOpen(false), ref, { priority: LAYER_PRIORITY.MENU });

  return (
    <div ref={ref} className={`relative shrink-0 ${className}`.trim()}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`More actions for ${title}`}
        className="dash-btn is-icon inline-flex items-center justify-center w-8 h-7 rounded-md cursor-pointer border border-spark-border bg-transparent text-spark-secondary transition hover:bg-spark-surface-2"
      >
        <MoreHorizontal size={15} strokeWidth={1.9} aria-hidden="true" />
      </button>
      <div
        role="menu"
        aria-label={`${title} actions`}
        aria-hidden={!open}
        className={`${open ? "block" : "hidden"} absolute right-0 mt-1.5 w-48 rounded-md p-1.5 z-40 bg-spark-surface border border-spark-border`}
        style={{ boxShadow: "var(--spark-elev-2)" }}
      >
        {phoneExtra ? <div className="sm:hidden px-1 pb-1.5">{phoneExtra}</div> : null}
        {tools.map((tool) => (
          <button
            key={tool.key}
            type="button"
            role={tool.checked === undefined ? "menuitem" : "menuitemcheckbox"}
            aria-checked={tool.checked}
            aria-label={tool.ariaLabel}
            data-testid={tool.testId}
            onClick={() => {
              if (!tool.keepOpen) setOpen(false);
              tool.onSelect();
            }}
            className={`${tool.phoneOnly ? "sm:hidden " : ""}w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-medium text-left cursor-pointer border-0 bg-transparent text-spark-text transition hover:bg-spark-surface-2`}
          >
            <span className="inline-flex text-spark-meta" aria-hidden="true">
              {tool.icon}
            </span>
            <span className="flex-1">{tool.label}</span>
            {tool.checked ? <Check size={13} strokeWidth={2} aria-hidden="true" /> : null}
          </button>
        ))}
      </div>
    </div>
  );
};

export default ChartToolsMenu;
