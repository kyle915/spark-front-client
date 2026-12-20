import { useRef, useState, type CSSProperties, type ReactNode } from "react";
import { ChevronDown, Download } from "lucide-react";
import { LAYER_PRIORITY, useDismissableLayer } from "@/hooks/useEscapeClose";

export interface PublicExportMenuItem {
  key: string;
  label: string;
  icon: ReactNode;
  onSelect: () => void;
  disabled?: boolean;
  title?: string;
  separatorBefore?: boolean;
  itemClassName?: string;
}

export interface PublicExportMenuProps {
  /** Declarative list of menu items. Ignored when `children` render prop is passed. */
  items?: ReadonlyArray<PublicExportMenuItem>;
  /** Optional render prop for custom menu bodies while sharing menu state and dismiss handling. */
  children?: (close: () => void) => ReactNode;
  menuAriaLabel: string;
  triggerLabel?: ReactNode;
  triggerIcon?: ReactNode;
  triggerAriaLabel?: string;
  triggerTestId?: string;
  menuTestId?: string;
  triggerClassName?: string;
  triggerStyle?: CSSProperties;
  containerClassName?: string;
  menuClassName?: string;
  menuWidthClassName?: string;
  menuShadow?: string;
  showChevron?: boolean;
  chevronStrokeWidth?: number;
}

const DEFAULT_INK = "var(--recap-text, #14160f)";
const DEFAULT_BORDER = "var(--recap-border, #e2e4d8)";

/**
 * Shared dropdown menu shell for public leave-behind export / share actions.
 * Encapsulates open state, outside-click/Escape dismissal, and accessible menu semantics.
 */
export function PublicExportMenu({
  items,
  children,
  menuAriaLabel,
  triggerLabel = "Export",
  triggerIcon,
  triggerAriaLabel,
  triggerTestId,
  menuTestId,
  triggerClassName = "inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition hover:opacity-90 active:scale-[0.98] cursor-pointer whitespace-nowrap",
  triggerStyle,
  containerClassName = "relative sm:hidden",
  menuClassName = "absolute right-0 mt-1.5 rounded-xl p-1.5 z-30 space-y-0.5",
  menuWidthClassName = "w-48",
  menuShadow = "0 12px 28px rgba(20, 22, 15, 0.12)",
  showChevron = true,
  chevronStrokeWidth = 2,
}: PublicExportMenuProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useDismissableLayer(
    open,
    () => setOpen(false),
    containerRef,
    { priority: LAYER_PRIORITY.MENU },
  );

  const close = () => setOpen(false);

  return (
    <div ref={containerRef} className={containerClassName}>
      <button
        type="button"
        data-testid={triggerTestId}
        aria-label={triggerAriaLabel}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className={triggerClassName}
        style={
          triggerStyle ?? {
            background: "#ffffff",
            color: DEFAULT_INK,
            border: `1px solid ${DEFAULT_BORDER}`,
          }
        }
      >
        {triggerIcon ?? <Download size={13} strokeWidth={1.75} aria-hidden="true" />}
        {triggerLabel}
        {showChevron ? (
          <ChevronDown
            size={12}
            strokeWidth={chevronStrokeWidth}
            className={`transition-transform duration-150 ${open ? "rotate-180" : ""}`}
            aria-hidden="true"
          />
        ) : null}
      </button>
      {open ? (
        <div
          role="menu"
          aria-label={menuAriaLabel}
          data-testid={menuTestId}
          className={`${menuClassName} ${menuWidthClassName}`.trim()}
          style={{
            background: "#ffffff",
            border: `1px solid ${DEFAULT_BORDER}`,
            boxShadow: menuShadow,
          }}
        >
          {children
            ? children(close)
            : (items ?? []).map((item) => (
                <div key={item.key}>
                  {item.separatorBefore ? (
                    <div
                      role="separator"
                      className="my-1"
                      style={{ borderTop: `1px solid ${DEFAULT_BORDER}` }}
                    />
                  ) : null}
                  <button
                    type="button"
                    role="menuitem"
                    disabled={item.disabled}
                    title={item.title}
                    onClick={() => {
                      close();
                      item.onSelect();
                    }}
                    className={
                      item.itemClassName ??
                      "w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-left hover:bg-spark-bg cursor-pointer disabled:opacity-50"
                    }
                    style={{ color: DEFAULT_INK }}
                  >
                    {item.icon}
                    <span>{item.label}</span>
                  </button>
                </div>
              ))}
        </div>
      ) : null}
    </div>
  );
}
