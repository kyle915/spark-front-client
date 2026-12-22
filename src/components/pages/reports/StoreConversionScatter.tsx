import { useEffect, useRef, useState } from "react";
import { useStoreSheetStore } from "@/store/storeSheetStore";

export interface StoreConversionPoint {
  readonly storeKey: string;
  readonly storeName: string;
  readonly state: string;
  readonly consumersSampled: number;
  readonly unitsSold: number;
  readonly conversionBase: number;
  readonly conversionPct: number | null | undefined;
  readonly bucket: string;
}

const DEFAULT_WIDTH = 720;
const H = 260;
const PAD = { left: 44, right: 16, top: 14, bottom: 36 };

/** A round number at or above `max`, so the axis ends on a clean tick. */
// eslint-disable-next-line react-refresh/only-export-components
export function niceCeiling(max: number): number {
  if (!(max > 0)) return 1;
  const unit = 10 ** Math.floor(Math.log10(max));
  return [1, 2, 2.5, 5, 10].map((m) => m * unit).find((v) => v >= max) ?? max;
}

/** Stores with enough samples to rank. The backend decides which those are. */
// eslint-disable-next-line react-refresh/only-export-components
export function rankableStores(
  rows: ReadonlyArray<StoreConversionPoint>,
): StoreConversionPoint[] {
  return rows.filter(
    (r) => r.bucket !== "needs_data" && r.conversionPct != null,
  );
}

/**
 * Each store by how many samples it had and how well they sold. One colour:
 * position carries the meaning, and the table below lists the same stores.
 */
export const StoreConversionScatter: React.FC<{
  rows: ReadonlyArray<StoreConversionPoint>;
  median: number | null | undefined;
}> = ({ rows, median }) => {
  const [active, setActive] = useState<StoreConversionPoint | null>(null);
  // Drawn at its real width, so axis text stays readable on a phone.
  const [W, setWidth] = useState(DEFAULT_WIDTH);
  const frame = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const el = frame.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const watcher = new ResizeObserver(([entry]) => {
      const next = Math.round(entry.contentRect.width);
      if (next > 0) setWidth(next);
    });
    watcher.observe(el);
    return () => watcher.disconnect();
  }, [rows.length]);
  const points = rankableStores(rows);
  if (points.length < 4) return null;

  const maxX = niceCeiling(Math.max(...points.map((p) => p.conversionBase)));
  const maxY = niceCeiling(Math.max(...points.map((p) => p.conversionPct ?? 0)));
  const x = (v: number) =>
    PAD.left + (v / maxX) * (W - PAD.left - PAD.right);
  const y = (v: number) =>
    H - PAD.bottom - (v / maxY) * (H - PAD.top - PAD.bottom);
  const ticks = [0, 0.5, 1];
  const open = (p: StoreConversionPoint) =>
    useStoreSheetStore.getState().openStoreSheet({
      storeName: p.storeName,
      fallbackTitle: p.storeName,
    });

  return (
    <figure ref={frame} className="m-0 mb-4" data-testid="store-conversion-scatter">
      <figcaption
        className="text-xs mb-2 min-h-[1.25rem]"
        style={{ color: "var(--spark-text-secondary)" }}
        aria-live="polite"
      >
        {active
          ? `${active.storeName}: ${active.unitsSold.toLocaleString("en-US")} sold, ${active.conversionBase.toLocaleString("en-US")} samples, ${(active.conversionPct ?? 0).toFixed(1)}% conversion`
          : "Conversion by samples handed out. Stores above the line sell better than your typical store."}
      </figcaption>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        width={W}
        height={H}
        className="block max-w-full"
        role="group"
        aria-label="Stores by samples and conversion"
      >
        {ticks.map((t) => (
          <g key={t}>
            <line
              x1={PAD.left}
              x2={W - PAD.right}
              y1={y(maxY * t)}
              y2={y(maxY * t)}
              stroke="var(--spark-border)"
              strokeWidth={1}
            />
            <text
              x={PAD.left - 8}
              y={y(maxY * t) + 4}
              textAnchor="end"
              fontSize={12}
              fill="var(--spark-text-meta)"
            >
              {Number((maxY * t).toFixed(1))}%
            </text>
            <text
              x={x(maxX * t)}
              y={H - PAD.bottom + 18}
              textAnchor={t === 0 ? "start" : t === 1 ? "end" : "middle"}
              fontSize={12}
              fill="var(--spark-text-meta)"
            >
              {Math.round(maxX * t).toLocaleString("en-US")}
              {t === 1 ? " samples" : ""}
            </text>
          </g>
        ))}
        {median != null && median <= maxY ? (
          <g>
            <line
              x1={PAD.left}
              x2={W - PAD.right}
              y1={y(median)}
              y2={y(median)}
              stroke="var(--spark-text-secondary)"
              strokeWidth={1.5}
              strokeDasharray="4 4"
            />
            <text
              x={W - PAD.right}
              y={y(median) - 6}
              textAnchor="end"
              fontSize={12}
              fill="var(--spark-text-secondary)"
              stroke="var(--spark-surface)"
              strokeWidth={4}
              paintOrder="stroke"
            >
              Median {median.toFixed(1)}%
            </text>
          </g>
        ) : null}
        {points.map((p) => (
          <g
            key={p.storeKey || p.storeName}
            role="button"
            tabIndex={0}
            aria-label={`${p.storeName}, ${(p.conversionPct ?? 0).toFixed(1)}% conversion on ${p.conversionBase} samples`}
            className="cursor-pointer"
            onMouseEnter={() => setActive(p)}
            onMouseLeave={() => setActive(null)}
            onFocus={() => setActive(p)}
            onBlur={() => setActive(null)}
            onClick={() => open(p)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                open(p);
              }
            }}
          >
            <circle
              cx={x(p.conversionBase)}
              cy={y(p.conversionPct ?? 0)}
              r={14}
              fill="transparent"
            />
            <circle
              cx={x(p.conversionBase)}
              cy={y(p.conversionPct ?? 0)}
              r={active === p ? 7 : 5}
              fill="var(--spark-text)"
              fillOpacity={active && active !== p ? 0.35 : 0.8}
              stroke="var(--spark-surface)"
              strokeWidth={2}
            />
          </g>
        ))}
      </svg>
    </figure>
  );
};
