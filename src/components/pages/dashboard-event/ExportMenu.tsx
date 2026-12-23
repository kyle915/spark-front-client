import React, { useEffect, useRef, useState, type ReactNode } from "react";
import {
  ChevronDown,
  Copy,
  Download,
  EyeOff,
  Image as ImageIcon,
  Link2,
  MonitorPlay,
} from "lucide-react";
import { CanEdit } from "@/shared/ViewOnly";

const ICON = { size: 13, strokeWidth: 1.75, "aria-hidden": true } as const;

const Item: React.FC<{
  icon: ReactNode;
  children: ReactNode;
  onSelect: () => void;
  disabled?: boolean;
  testId?: string;
}> = ({ icon, children, onSelect, disabled, testId }) => (
  <button
    type="button"
    role="menuitem"
    disabled={disabled}
    data-testid={testId}
    onClick={onSelect}
    className="w-full text-left px-3 py-2 text-xs font-medium flex items-center gap-2 bg-transparent border-0 cursor-pointer hover:bg-spark-surface-2 text-spark-text disabled:opacity-50 disabled:cursor-not-allowed max-sm:min-h-[44px]"
  >
    {icon}
    <span>{children}</span>
  </button>
);

/** Every way to take this page somewhere else, behind one button. */
export const ExportMenu: React.FC<{
  /** False until the figures are in. Until then nothing that carries figures can be copied. */
  ready: boolean;
  /** The figures could not be read, so waiting for them is no use. */
  failed?: boolean;
  /** The menu opened, so the page can start loading its results. */
  onOpen: () => void;
  onCopyBrief: () => void;
  onCsv: () => void;
  onCopyLink: () => void;
  onPresent: () => void;
  onCopyCard: () => void;
  /** Staff only: fold the results away and keep the work queue. */
  onHideResults?: () => void;
}> = ({
  ready,
  failed,
  onOpen,
  onCopyBrief,
  onCsv,
  onCopyLink,
  onPresent,
  onCopyCard,
  onHideResults,
}) => {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const buttonRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      buttonRef.current?.focus();
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const pick = (run: () => void) => () => {
    setOpen(false);
    run();
  };

  return (
    <div className="relative shrink-0" ref={rootRef}>
      <button
        ref={buttonRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => {
          if (!open) onOpen();
          setOpen(!open);
        }}
        className="inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-[8px] cursor-pointer transition hover:bg-spark-surface-2 bg-spark-surface text-spark-text border border-spark-border whitespace-nowrap max-sm:min-h-[44px]"
      >
        <Download {...ICON} />
        <span>Export</span>
        <ChevronDown {...ICON} />
      </button>
      {open ? (
        <div
          role="menu"
          aria-label="Export options"
          className="absolute right-0 mt-1.5 w-56 rounded-[8px] py-1 shadow-lg z-30 bg-spark-surface border border-spark-border"
        >
          {ready ? null : (
            <p className="m-0 px-3 py-2 text-xs text-spark-meta">
              {failed ? "Results did not load" : "Loading results"}
            </p>
          )}
          <Item icon={<Copy {...ICON} />} disabled={!ready} onSelect={pick(onCopyBrief)}>
            Copy brief
          </Item>
          <Item icon={<Download {...ICON} />} disabled={!ready} onSelect={pick(onCsv)}>
            CSV
          </Item>
          <CanEdit>
            <Item
              icon={<Link2 {...ICON} />}
              testId="share-executive-snapshot-btn"
              onSelect={pick(onCopyLink)}
            >
              Copy link to this view
            </Item>
          </CanEdit>
          <Item icon={<MonitorPlay {...ICON} />} onSelect={pick(onPresent)}>
            Present
          </Item>
          <Item icon={<ImageIcon {...ICON} />} disabled={!ready} onSelect={pick(onCopyCard)}>
            Copy card
          </Item>
          {onHideResults ? (
            <div className="mt-1 pt-1 border-t border-spark-hairline">
              <Item icon={<EyeOff {...ICON} />} onSelect={pick(onHideResults)}>
                Hide results
              </Item>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
};

export default ExportMenu;
