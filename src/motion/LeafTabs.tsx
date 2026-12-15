import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

export interface LeafTabOption<T extends string> {
  key: T;
  label: React.ReactNode;
  title?: string;
  count?: number | null;
  testId?: string;
}

/**
 * Leaf Tabs — segmented Studio pill bar with a smooth sliding active-pill
 * indicator (measured via offsetLeft/offsetWidth + ResizeObserver).
 * Preserves `.pill-group` and `.pill-btn` visual tokens across light & dark mode.
 */
export function LeafTabs<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  size = "md",
  className = "",
}: {
  options: readonly LeafTabOption<T>[];
  value: T;
  onChange: (next: T) => void;
  ariaLabel?: string;
  size?: "sm" | "md";
  className?: string;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const buttonRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const [indicator, setIndicator] = useState<{
    left: number;
    width: number;
    visible: boolean;
  }>({ left: 0, width: 0, visible: false });

  const measure = useCallback(() => {
    const activeEl = buttonRefs.current[value];
    if (!activeEl) {
      setIndicator((prev) => (prev.visible ? { ...prev, visible: false } : prev));
      return;
    }
    setIndicator({
      left: activeEl.offsetLeft,
      width: activeEl.offsetWidth,
      visible: activeEl.offsetWidth > 0,
    });
  }, [value]);

  useLayoutEffect(() => {
    measure();
  }, [measure, options]);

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

  const sizeBtnClass = size === "sm" ? "!px-2.5 !py-1 !text-xs" : "";

  return (
    <div
      ref={containerRef}
      role="tablist"
      aria-label={ariaLabel}
      className={`pill-group spark-leaf-tabs ${className}`.trim()}
    >
      <span
        aria-hidden="true"
        className="spark-leaf-indicator"
        style={{
          width: indicator.width,
          transform: `translateX(${indicator.left}px)`,
          opacity: indicator.visible ? 1 : 0,
        }}
      />
      {options.map((opt, idx) => {
        const active = opt.key === value;
        const showCount = typeof opt.count === "number" && Number.isFinite(opt.count);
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
            className={`pill-btn spark-leaf-tab-btn whitespace-nowrap inline-flex items-center gap-1.5 ${sizeBtnClass} ${active ? "on" : ""}`.trim()}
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
}

export default LeafTabs;
