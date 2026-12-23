import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

export interface LeafTabOption<T extends string> {
  key: T;
  label: React.ReactNode;
  title?: string;
  count?: number | null;
  testId?: string;
}

/**
 * On phones a date range is one native menu instead of a sideways-scrolling
 * pill row. Matched on the control's own label so every page gets it.
 */
const DATE_RANGE_LABEL = /\b(date|range|window|horizon|timeframe)\b/i;

function optionText<T extends string>(opt: LeafTabOption<T>): string | null {
  const text = typeof opt.label === "string" ? opt.label : opt.title;
  if (!text) return null;
  return typeof opt.count === "number" && Number.isFinite(opt.count)
    ? `${text} (${opt.count})`
    : text;
}

/**
 * Leaf Tabs — segmented Studio pill bar (default) or bottom-underline tab bar
 * with a smooth sliding indicator (measured via offsetLeft/offsetWidth + ResizeObserver).
 * Preserves `.pill-group` and `.pill-btn` visual tokens across light & dark mode.
 */
export function LeafTabs<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  size = "md",
  variant = "pill",
  className = "",
}: {
  options: readonly LeafTabOption<T>[];
  value: T;
  onChange: (next: T) => void;
  ariaLabel?: string;
  size?: "sm" | "md";
  variant?: "pill" | "underline";
  className?: string;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const buttonRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const [indicator, setIndicator] = useState<{
    left: number;
    width: number;
    visible: boolean;
    /** Set only when the tabs wrap onto more than one line. */
    row?: { top: number; height: number; bottom: "auto" };
  }>({ left: 0, width: 0, visible: false });

  const measure = useCallback(() => {
    const activeEl = buttonRefs.current[value];
    if (!activeEl) {
      setIndicator((prev) => (prev.visible ? { ...prev, visible: false } : prev));
      return;
    }
    const { offsetTop: top, offsetHeight: height } = activeEl;
    const wrapped =
      variant === "pill" && (containerRef.current?.clientHeight ?? 0) >= height * 2;
    setIndicator({
      left: activeEl.offsetLeft,
      width: activeEl.offsetWidth,
      visible: activeEl.offsetWidth > 0,
      row: wrapped ? { top, height, bottom: "auto" } : undefined,
    });
  }, [value, variant]);

  useLayoutEffect(() => {
    measure();
  }, [measure, options, variant, size]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [measure]);

  const handleKeyDown = (
    e: React.KeyboardEvent<HTMLButtonElement>,
    idx: number,
  ) => {
    if (options.length < 2) return;
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      e.preventDefault();
      const delta = e.key === "ArrowRight" ? 1 : -1;
      const next = options[(idx + delta + options.length) % options.length];
      if (!next) return;
      onChange(next.key);
      buttonRefs.current[next.key]?.focus();
    }
  };

  const isUnderline = variant === "underline";
  const sizeBtnClass = isUnderline
    ? size === "sm"
      ? "px-1 py-1.5 text-xs"
      : "px-1 py-2 text-sm"
    : size === "sm"
      ? "!px-2.5 !py-1 !text-xs"
      : "";

  const containerClass = isUnderline
    ? `spark-leaf-tabs spark-leaf-tabs--underline ${className}`.trim()
    : `pill-group spark-leaf-tabs ${className}`.trim();

  const indicatorClass = isUnderline
    ? "spark-leaf-indicator--underline"
    : "spark-leaf-indicator";

  const phoneMenu =
    DATE_RANGE_LABEL.test(ariaLabel ?? "") &&
    options.length > 2 &&
    options.every((opt) => optionText(opt) !== null);

  const tabs = (
    <div
      ref={containerRef}
      role="tablist"
      aria-label={ariaLabel}
      className={
        phoneMenu ? `${containerClass} spark-leaf-tabs--menu-on-phone` : containerClass
      }
    >
      <span
        aria-hidden="true"
        className={indicatorClass}
        style={{
          width: indicator.width,
          transform: `translateX(${indicator.left}px)`,
          opacity: indicator.visible ? 1 : 0,
          ...indicator.row,
        }}
      />
      {options.map((opt, idx) => {
        const active = opt.key === value;
        const showCount = typeof opt.count === "number" && Number.isFinite(opt.count);
        const btnClass = isUnderline
          ? `spark-leaf-tab-btn spark-leaf-tab-btn--underline whitespace-nowrap inline-flex items-center gap-1.5 ${sizeBtnClass} ${active ? "on" : ""}`.trim()
          : `pill-btn spark-leaf-tab-btn whitespace-nowrap inline-flex items-center gap-1.5 ${sizeBtnClass} ${active ? "on" : ""}`.trim();
        return (
          <button
            key={opt.key}
            ref={(node) => {
              buttonRefs.current[opt.key] = node;
            }}
            type="button"
            role="tab"
            aria-selected={active}
            data-testid={opt.testId}
            title={opt.title}
            onClick={() => onChange(opt.key)}
            onKeyDown={(e) => handleKeyDown(e, idx)}
            className={btnClass}
          >
            <span>{opt.label}</span>
            {showCount ? (
              <span
                className="text-xs tab-num px-1.5 py-0.5 rounded-full leading-none"
                style={{
                  background: active
                    ? "rgba(var(--spark-ink-rgb), 0.1)"
                    : "rgba(var(--spark-ink-rgb), 0.06)",
                  color: active ? "var(--spark-text)" : "var(--spark-text-meta)",
                }}
              >
                {opt.count}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );

  if (!phoneMenu) return tabs;
  const known = options.some((opt) => opt.key === value);
  return (
    <>
      <select
        className="spark-phone-range-menu"
        aria-label={ariaLabel}
        value={known ? value : ""}
        onChange={(e) => onChange(e.target.value as T)}
      >
        {known ? null : (
          <option value="" disabled>
            Choose dates
          </option>
        )}
        {options.map((opt) => (
          <option key={opt.key} value={opt.key}>
            {optionText(opt)}
          </option>
        ))}
      </select>
      {tabs}
    </>
  );
}

export default LeafTabs;
