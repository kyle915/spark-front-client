import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useInRouterContext } from "react-router";
import { X } from "lucide-react";
import { geoAlbersUsa, geoPath } from "d3-geo";
import { feature } from "topojson-client";
import statesTopoJson from "us-atlas/states-10m.json";
import { EmptySection } from "@/shared/EmptySection";
import { inkRgba } from "@/theme/chartInk";
import { useAppearance } from "@/theme/appearance";
import { chartSurface } from "@/lib/sparkChart";
import {
  NO_DATA_FILL,
  focusBox,
  labelInk,
  rampColor,
  rampPosition,
  shareLabel,
  type Box,
  type Mode,
} from "@/lib/geoHeatmap";
import { useFoldNumber } from "@/shared/foldOnPhone";
import { SectionFinding } from "@/components/pages/reports/SectionFinding";
import { mapFinding } from "@/components/pages/reports/sectionFindings";

/**
 * The Geographic performance card, drawn from rows already loaded (see
 * <TenantGeoHeatmap> for the query). A US map shaded by the chosen KPI in
 * steps of the page ink (more = stronger), each active state labelled with its value,
 * a ranked list beside it, and a hover tooltip per state. When all the
 * activity sits in one corner of the country the map frames those states
 * instead of showing a mostly empty US; a button switches to the full map.
 */

export type GeoRow = {
  readonly state: string;
  readonly eventCount: number;
  readonly recapCount: number;
  readonly consumersReached: number;
  readonly samplesDistributed: number;
  readonly productsSold: number;
  readonly totalEngagements: number;
};

export type MetricKey =
  | "consumersReached"
  | "samplesDistributed"
  | "productsSold"
  | "conversionPct"
  | "avgPerEvent"
  | "totalEngagements"
  | "eventCount";

export interface GeoMetricOption {
  key: MetricKey;
  label: string;
  fullLabel: string;
  isRate?: boolean;
}

const METRICS: GeoMetricOption[] = [
  { key: "consumersReached", label: "Sampled", fullLabel: "Consumers sampled" },
  { key: "eventCount", label: "Events", fullLabel: "Events" },
  { key: "productsSold", label: "Units sold", fullLabel: "Products sold" },
  { key: "conversionPct", label: "Conversion %", fullLabel: "Conversion %", isRate: true },
  { key: "avgPerEvent", label: "Avg / event", fullLabel: "Avg / event", isRate: true },
  { key: "samplesDistributed", label: "Samples", fullLabel: "Samples handed out" },
  { key: "totalEngagements", label: "Engagements", fullLabel: "Total engagements" },
];

/** What a state's share is a share of: only states on the map count toward it. */
function mappedTotalName({ key, fullLabel }: GeoMetricOption): string {
  return `${key === "consumersReached" ? "consumers" : fullLabel.toLowerCase()} in mapped states`;
}

const fmt = (n: number) => Math.round(n).toLocaleString("en-US");

/** What the number under the map's metric counts, for the sentence above it. */
const METRIC_WORDS: Record<MetricKey, [one: string, many: string]> = {
  consumersReached: ["consumer sampled", "consumers sampled"],
  eventCount: ["event", "events"],
  productsSold: ["unit sold", "units sold"],
  conversionPct: ["conversion", "conversion"],
  avgPerEvent: ["consumer sampled per event", "consumers sampled per event"],
  samplesDistributed: ["sample handed out", "samples handed out"],
  totalEngagements: ["engagement", "engagements"],
};

const mapFigure = (value: number, key: MetricKey): string =>
  `${formatGeoMetricValue(value, key)} ${METRIC_WORDS[key][value === 1 ? 0 : 1]}`;

// eslint-disable-next-line react-refresh/only-export-components
export function isGeoRateMetric(key: MetricKey): boolean {
  return key === "conversionPct" || key === "avgPerEvent";
}

// eslint-disable-next-line react-refresh/only-export-components
export function computeGeoMetricValue(row: GeoRow, key: MetricKey): number {
  if (key === "conversionPct") {
    if (row.consumersReached <= 0 || row.productsSold <= 0) return 0;
    return Math.round((row.productsSold / row.consumersReached) * 1000) / 10;
  }
  if (key === "avgPerEvent") {
    if (row.eventCount <= 0 || row.consumersReached <= 0) return 0;
    return Math.round((row.consumersReached / row.eventCount) * 10) / 10;
  }
  return row[key] ?? 0;
}

// eslint-disable-next-line react-refresh/only-export-components
export function formatGeoMetricValue(value: number, key: MetricKey): string {
  if (!Number.isFinite(value)) return "—";
  if (key === "conversionPct") return `${value.toFixed(1)}%`;
  if (key === "avgPerEvent") {
    return value.toLocaleString("en-US", {
      minimumFractionDigits: Number.isInteger(value) ? 0 : 1,
      maximumFractionDigits: 1,
    });
  }
  return fmt(value);
}

const defaultRecapsHrefForState = (code: string) =>
  `/recaps/list?state=${encodeURIComponent(code.toUpperCase())}&status=approved`;

const RouterSafeLink: React.FC<{
  to: string;
  className?: string;
  style?: React.CSSProperties;
  "data-testid"?: string;
  children: React.ReactNode;
}> = ({ to, className, style, "data-testid": testId, children }) => {
  const inRouter = useInRouterContext();
  if (inRouter) {
    return (
      <Link to={to} className={className} style={style} data-testid={testId}>
        {children}
      </Link>
    );
  }
  return (
    <a href={to} className={className} style={style} data-testid={testId}>
      {children}
    </a>
  );
};

const META = { color: "var(--spark-text-meta)" } as const;
const SECONDARY = { color: "var(--spark-text-secondary)" } as const;
const TEXT = { color: "var(--spark-text)" } as const;

/* ─────────────────────── 2-letter code → FIPS / name ─────────────────────── */

// us-atlas keys each state by its 2-digit FIPS id; the backend keys rows by
// the 2-letter postal code. Includes DC.
const STATE_BY_CODE: Record<string, { fips: string; name: string }> = {
  AL: { fips: "01", name: "Alabama" },
  AK: { fips: "02", name: "Alaska" },
  AZ: { fips: "04", name: "Arizona" },
  AR: { fips: "05", name: "Arkansas" },
  CA: { fips: "06", name: "California" },
  CO: { fips: "08", name: "Colorado" },
  CT: { fips: "09", name: "Connecticut" },
  DE: { fips: "10", name: "Delaware" },
  DC: { fips: "11", name: "District of Columbia" },
  FL: { fips: "12", name: "Florida" },
  GA: { fips: "13", name: "Georgia" },
  HI: { fips: "15", name: "Hawaii" },
  ID: { fips: "16", name: "Idaho" },
  IL: { fips: "17", name: "Illinois" },
  IN: { fips: "18", name: "Indiana" },
  IA: { fips: "19", name: "Iowa" },
  KS: { fips: "20", name: "Kansas" },
  KY: { fips: "21", name: "Kentucky" },
  LA: { fips: "22", name: "Louisiana" },
  ME: { fips: "23", name: "Maine" },
  MD: { fips: "24", name: "Maryland" },
  MA: { fips: "25", name: "Massachusetts" },
  MI: { fips: "26", name: "Michigan" },
  MN: { fips: "27", name: "Minnesota" },
  MS: { fips: "28", name: "Mississippi" },
  MO: { fips: "29", name: "Missouri" },
  MT: { fips: "30", name: "Montana" },
  NE: { fips: "31", name: "Nebraska" },
  NV: { fips: "32", name: "Nevada" },
  NH: { fips: "33", name: "New Hampshire" },
  NJ: { fips: "34", name: "New Jersey" },
  NM: { fips: "35", name: "New Mexico" },
  NY: { fips: "36", name: "New York" },
  NC: { fips: "37", name: "North Carolina" },
  ND: { fips: "38", name: "North Dakota" },
  OH: { fips: "39", name: "Ohio" },
  OK: { fips: "40", name: "Oklahoma" },
  OR: { fips: "41", name: "Oregon" },
  PA: { fips: "42", name: "Pennsylvania" },
  RI: { fips: "44", name: "Rhode Island" },
  SC: { fips: "45", name: "South Carolina" },
  SD: { fips: "46", name: "South Dakota" },
  TN: { fips: "47", name: "Tennessee" },
  TX: { fips: "48", name: "Texas" },
  UT: { fips: "49", name: "Utah" },
  VT: { fips: "50", name: "Vermont" },
  VA: { fips: "51", name: "Virginia" },
  WA: { fips: "53", name: "Washington" },
  WV: { fips: "54", name: "West Virginia" },
  WI: { fips: "55", name: "Wisconsin" },
  WY: { fips: "56", name: "Wyoming" },
};

const CODE_BY_FIPS: Record<string, string> = Object.fromEntries(
  Object.entries(STATE_BY_CODE).map(([code, v]) => [v.fips, code]),
);

const codeForGeoId = (id: string | number | undefined): string | undefined => {
  if (id == null) return undefined;
  const key = typeof id === "number" ? String(id).padStart(2, "0") : id;
  return CODE_BY_FIPS[key];
};

const stateName = (code: string) => STATE_BY_CODE[code]?.name ?? code;

/* ─────────────────────── geometry ─────────────────────── */

const MAP_W = 800;
const MAP_H = 500;

type StateShape = {
  code: string;
  d: string;
  /** Where the label goes, in map units. */
  cx: number;
  cy: number;
  bounds: Box;
};

/* eslint-disable @typescript-eslint/no-explicit-any -- topojson/d3-geo decode:
   the us-atlas Topology is a hand-shimmed JSON module, so topojson's
   feature() and d3-geo's projection get the structural objects via `any`
   (the published topojson-client recipe). */
const STATE_FEATURES: { id?: string | number }[] = (
  feature(statesTopoJson as any, (statesTopoJson as any).objects.states) as any
).features;
const projection = geoAlbersUsa().fitSize([MAP_W, MAP_H], {
  type: "FeatureCollection",
  features: STATE_FEATURES,
} as any);
const pathGen = geoPath(projection);
/* eslint-enable @typescript-eslint/no-explicit-any */

// A few states' geometric centres fall somewhere awkward (Florida's in the
// panhandle bend, Michigan's in the lake); nudge their labels, in map units.
const LABEL_NUDGE: Record<string, [number, number]> = {
  FL: [14, 16],
  MI: [12, 18],
  LA: [-8, 0],
  KY: [6, 2],
  WV: [-2, 4],
  ID: [0, 16],
  VA: [8, 2],
  MD: [-6, -2],
  CA: [-8, 0],
};

const SHAPES: StateShape[] = STATE_FEATURES.flatMap((feat) => {
  const code = codeForGeoId(feat.id);
  const d = pathGen(feat as never);
  if (!code || !d) return [];
  const [cx, cy] = pathGen.centroid(feat as never);
  const [[x0, y0], [x1, y1]] = pathGen.bounds(feat as never);
  const [nx, ny] = LABEL_NUDGE[code] ?? [0, 0];
  return [
    {
      code,
      d,
      cx: cx + nx,
      cy: cy + ny,
      bounds: { x: x0, y: y0, w: x1 - x0, h: y1 - y0 },
    },
  ];
});
const SHAPE_BY_CODE = Object.fromEntries(SHAPES.map((s) => [s.code, s]));

// Hit-testing for label placement: the state outlines as Path2D, tested on
// a throwaway canvas. Missing outside a browser, where labels are skipped.
const hitCtx: CanvasRenderingContext2D | null = (() => {
  try {
    return typeof document === "undefined"
      ? null
      : document.createElement("canvas").getContext("2d");
  } catch {
    return null;
  }
})();
const outlines = new Map<string, Path2D>();
const outline = (shape: StateShape): Path2D | null => {
  if (typeof Path2D === "undefined") return null;
  let p = outlines.get(shape.code);
  if (!p) {
    p = new Path2D(shape.d);
    outlines.set(shape.code, p);
  }
  return p;
};

const LABEL_FONT = "'Geist', 'Helvetica Neue', Arial, sans-serif";

/** On-screen width in px of a two-line label (code over value). */
const labelWidthPx = (code: string, value: string): number => {
  if (!hitCtx) return (Math.max(code.length, value.length) * 8) + 6;
  hitCtx.font = `500 12px ${LABEL_FONT}`;
  const a = hitCtx.measureText(code).width;
  hitCtx.font = `700 13px ${LABEL_FONT}`;
  const b = hitCtx.measureText(value).width;
  return Math.max(a, b) + 4;
};

/** Whether a w×h box centred on (x, y), in map units, sits inside the state. */
const boxInside = (shape: StateShape, x: number, y: number, w: number, h: number): boolean => {
  const path = outline(shape);
  if (!hitCtx || !path) return false;
  for (const fx of [-0.5, -0.25, 0, 0.25, 0.5]) {
    for (const fy of [-0.5, -0.25, 0, 0.25, 0.5]) {
      if (!hitCtx.isPointInPath(path, x + fx * w, y + fy * h)) return false;
    }
  }
  return true;
};

/**
 * Where a w×h label fits inside a state: its centre first, then a few
 * nearby spots. Null when it fits nowhere, and the label then stands beside
 * the state with a line to it.
 */
const labelSpot = (shape: StateShape, w: number, h: number): [number, number] | null => {
  if (shape.bounds.w < w || shape.bounds.h < h) return null;
  // Candidate centres on a grid over the state's box, nearest the
  // geometric centre first.
  const { cx, cy, bounds } = shape;
  const spots: [number, number][] = [[cx, cy]];
  const N = 8;
  for (let i = 0; i <= N; i++) {
    for (let j = 0; j <= N; j++) {
      const x = bounds.x + w / 2 + ((bounds.w - w) * i) / N;
      const y = bounds.y + h / 2 + ((bounds.h - h) * j) / N;
      spots.push([x, y]);
    }
  }
  spots.sort((p, q) => Math.hypot(p[0] - cx, p[1] - cy) - Math.hypot(q[0] - cx, q[1] - cy));
  for (const [x, y] of spots) {
    if (boxInside(shape, x, y, w, h)) return [x, y];
  }
  return null;
};

const overlaps = (a: Box, b: Box): boolean =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** Whether a box lies over none of these states. */
const boxClear = (box: Box, shapes: readonly StateShape[]): boolean => {
  if (!hitCtx) return false;
  for (const shape of shapes) {
    if (!overlaps(box, shape.bounds)) continue;
    const path = outline(shape);
    if (!path) return false;
    for (let i = 0; i <= 4; i++) {
      for (let j = 0; j <= 4; j++) {
        if (hitCtx.isPointInPath(path, box.x + (box.w * i) / 4, box.y + (box.h * j) / 4)) return false;
      }
    }
  }
  return true;
};

/**
 * Where a w×h label sits beside a state too narrow to hold it: the nearest
 * open water, or else a state with nothing to show. Never on another label or
 * on a state that has a figure, and its line crosses no such state either.
 * Null when there is none.
 */
const besideSpot = (
  shape: StateShape,
  w: number,
  h: number,
  view: Box,
  taken: Box[],
  active: ReadonlySet<string>,
): { spot: [number, number]; leader: Leader | null } | null => {
  const { cx, cy, bounds } = shape;
  const left = bounds.x - 1.6 * w;
  const top = bounds.y - 1.6 * h;
  const N = 28;
  const spots: [number, number][] = [];
  for (let i = 0; i <= N; i++) {
    for (let j = 0; j <= N; j++) {
      spots.push([left + ((bounds.w + 3.2 * w) * i) / N, top + ((bounds.h + 3.2 * h) * j) / N]);
    }
  }
  spots.sort((p, q) => Math.hypot(p[0] - cx, p[1] - cy) - Math.hypot(q[0] - cx, q[1] - cy));
  const busy = SHAPES.filter((s) => active.has(s.code));
  const others = busy.filter((s) => s.code !== shape.code);
  const free = (over: readonly StateShape[]) => {
    for (const spot of spots) {
      const box = { x: spot[0] - w / 2, y: spot[1] - h / 2, w, h };
      const inView =
        box.x >= view.x &&
        box.y >= view.y &&
        box.x + w <= view.x + view.w &&
        box.y + h <= view.y + view.h;
      if (!inView || taken.some((t) => overlaps(box, t)) || !boxClear(box, over)) continue;
      const leader = leaderLine(shape, spot, w, h);
      if (!leader || !lineCrosses(leader, others)) return { spot, leader };
    }
    return null;
  };
  return free(SHAPES) ?? free(busy);
};

/** Whether a line passes over any of these states. */
const lineCrosses = ({ x1, y1, x2, y2 }: Leader, shapes: readonly StateShape[]): boolean => {
  if (!hitCtx) return false;
  const STEPS = 24;
  return shapes.some((shape) => {
    const path = outline(shape);
    if (!path) return false;
    for (let i = 0; i <= STEPS; i++) {
      const at = i / STEPS;
      if (hitCtx.isPointInPath(path, x1 + (x2 - x1) * at, y1 + (y2 - y1) * at)) return true;
    }
    return false;
  });
};

/** The line from a label beside its state to the nearest place well inside that state. */
const leaderLine = (
  shape: StateShape,
  [x, y]: [number, number],
  w: number,
  h: number,
): Leader | null => {
  const path = outline(shape);
  if (!hitCtx || !path) return null;
  const { bounds } = shape;
  const N = 32;
  const inset = Math.min(bounds.w, bounds.h) * 0.12;
  let end: [number, number] | null = null;
  for (let i = 0; i <= N; i++) {
    for (let j = 0; j <= N; j++) {
      const px = bounds.x + (bounds.w * i) / N;
      const py = bounds.y + (bounds.h * j) / N;
      const wellInside = [[0, 0], [-inset, 0], [inset, 0], [0, -inset], [0, inset]].every(
        ([dx, dy]) => hitCtx.isPointInPath(path, px + dx, py + dy),
      );
      if (wellInside && (!end || Math.hypot(px - x, py - y) < Math.hypot(end[0] - x, end[1] - y))) {
        end = [px, py];
      }
    }
  }
  if (!end) return null;
  // Start at the label's edge on the way to the state.
  const dx = end[0] - x;
  const dy = end[1] - y;
  const edge = Math.min(
    dx === 0 ? Infinity : w / 2 / Math.abs(dx),
    dy === 0 ? Infinity : h / 2 / Math.abs(dy),
  );
  return edge < 1 ? { x1: x + dx * edge, y1: y + dy * edge, x2: end[0], y2: end[1] } : null;
};

const unionBox = (boxes: Box[]): Box | null => {
  if (boxes.length === 0) return null;
  const x0 = Math.min(...boxes.map((b) => b.x));
  const y0 = Math.min(...boxes.map((b) => b.y));
  const x1 = Math.max(...boxes.map((b) => b.x + b.w));
  const y1 = Math.max(...boxes.map((b) => b.y + b.h));
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
};

/** Width of the element, kept current as the layout changes. */
function useWidth<T extends HTMLElement>() {
  const ref = useRef<T | null>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    setWidth(el.getBoundingClientRect().width);
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}

type Leader = { x1: number; y1: number; x2: number; y2: number };
type MapLabel = {
  code: string;
  text: string;
  x: number;
  y: number;
  ink: string;
  halo: string;
  box: Box;
  leader?: Leader | null;
};

/* ─────────────────────── tooltip ─────────────────────── */

type Tip = { code: string; x: number; y: number; above: boolean };

const Tooltip: React.FC<{
  row: GeoRow;
  metric: GeoMetricOption;
  total: number;
  x: number;
  y: number;
  flip: boolean;
  /** Open upward (cursor in the lower half of the map). */
  above: boolean;
}> = ({ row, metric, total, x, y, flip, above }) => {
  const convVal = computeGeoMetricValue(row, "conversionPct");
  const avgVal = computeGeoMetricValue(row, "avgPerEvent");
  const allOtherRows: { key: MetricKey | "recaps"; label: string; display: string }[] = [
    { key: "eventCount", label: "Events", display: fmt(row.eventCount) },
    { key: "recaps", label: "Recaps", display: fmt(row.recapCount) },
    { key: "consumersReached", label: "Consumers sampled", display: fmt(row.consumersReached) },
    { key: "productsSold", label: "Products sold", display: fmt(row.productsSold) },
    ...(convVal > 0
      ? [{ key: "conversionPct" as const, label: "Conversion %", display: `${convVal.toFixed(1)}%` }]
      : []),
    ...(avgVal > 0
      ? [
          {
            key: "avgPerEvent" as const,
            label: "Avg / event",
            display: formatGeoMetricValue(avgVal, "avgPerEvent"),
          },
        ]
      : []),
  ];
  const others = allOtherRows.filter((r) => r.key !== metric.key);
  const value = computeGeoMetricValue(row, metric.key);
  const rate = isGeoRateMetric(metric.key);
  const share = !rate ? shareLabel(value, total) : "";
  const rateSub =
    metric.key === "conversionPct"
      ? `${fmt(row.productsSold)} / ${fmt(row.consumersReached)} sampled`
      : metric.key === "avgPerEvent"
        ? `${fmt(row.eventCount)} ${row.eventCount === 1 ? "event" : "events"}`
        : "";

  return (
    <div
      role="tooltip"
      className="pointer-events-none absolute z-20"
      style={{
        left: flip ? undefined : x + 14,
        right: flip ? `calc(100% - ${x - 14}px)` : undefined,
        top: above ? undefined : y + 14,
        bottom: above ? `calc(100% - ${y - 14}px)` : undefined,
        minWidth: 210,
        background: "var(--spark-surface)",
        border: "1px solid var(--spark-border)",
        borderRadius: "var(--spark-radius-control)",
        padding: "10px 12px",
        boxShadow: "var(--spark-elev-2)",
      }}
    >
      <p className="text-[13px] font-semibold m-0" style={TEXT}>
        {stateName(row.state.toUpperCase())}
      </p>
      <p className="m-0 mt-1 mb-2 flex items-baseline gap-2 flex-wrap">
        <span className="tab-num text-lg font-semibold" style={TEXT}>
          {formatGeoMetricValue(value, metric.key)}
        </span>
        <span className="text-xs" style={SECONDARY}>
          {metric.fullLabel.toLowerCase()}
          {share ? ` · ${share} of ${mappedTotalName(metric)}` : rateSub ? ` · ${rateSub}` : ""}
        </span>
      </p>
      <div className="grid gap-1" style={{ borderTop: "1px solid var(--spark-hairline)", paddingTop: 8 }}>
        {others.map((r) => (
          <div key={r.label} className="flex items-center justify-between gap-4">
            <span className="text-xs" style={META}>
              {r.label}
            </span>
            <span className="tab-num text-xs font-medium" style={TEXT}>
              {r.display}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
};

/* ─────────────────────── card ─────────────────────── */

const LIST_ROWS = 8;
const NO_STATES = "No activity in a US state in these dates yet.";

const Card: React.FC<{
  children: React.ReactNode;
  finding?: string | null;
  meta?: React.ReactNode;
  controls?: React.ReactNode;
}> = ({
  children,
  finding,
  meta,
  controls,
}) => (
  <div className="spark-card p-5 sm:p-6">
    <div className="flex items-start justify-between mb-4 flex-wrap gap-3">
      <div>
        <h2 className="spark-section-title" data-fold-title>Geographic performance</h2>
        <SectionFinding text={finding} />
        {meta ? (
          <p className="spark-section-note">{meta}</p>
        ) : null}
      </div>
      {controls}
    </div>
    {children}
  </div>
);

export const GeoHeatmapView: React.FC<{
  rows: readonly GeoRow[];
  rangeLabel?: string;
  onSelectState?: (code: string) => void;
  /** Optional controlled 2-letter state code synced with a parent filter. */
  selectedState?: string | null;
  /** Optional callback when the user clears the inspected state strip. */
  onClearState?: () => void;
  /** Optional custom link builder for "View <ST> recaps ↗". */
  recapsHrefForState?: (code: string) => string;
  /** Initial metric mode. */
  initialMetric?: MetricKey;
}> = ({
  rows,
  rangeLabel,
  onSelectState,
  selectedState,
  onClearState,
  recapsHrefForState = defaultRecapsHrefForState,
  initialMetric = "consumersReached",
}) => {
  const mode: Mode = useAppearance();
  const [metricKey, setMetricKey] = useState<MetricKey>(initialMetric);
  const [hover, setHover] = useState<string | null>(null);
  const [tip, setTip] = useState<Tip | null>(null);
  const [showFullMap, setShowFullMap] = useState(false);
  const [showAllStates, setShowAllStates] = useState(false);
  const [inspectedCode, setInspectedCode] = useState<string | null>(null);
  const [mapRef, mapWidth] = useWidth<HTMLDivElement>();

  const availableMetrics = useMemo(() => {
    const hasSalesData = rows.some(
      (r) => r.productsSold > 0 && r.consumersReached > 0,
    );
    const hasAvgData = rows.some(
      (r) => r.eventCount > 0 && r.consumersReached > 0,
    );
    const hasDistinctSamples = rows.some(
      (r) => r.samplesDistributed > 0 && r.samplesDistributed !== r.consumersReached,
    );
    const hasDistinctEngagements = rows.some(
      (r) => r.totalEngagements > 0 && r.totalEngagements !== r.consumersReached,
    );
    return METRICS.filter((m) => {
      if (m.key === "conversionPct") return hasSalesData;
      if (m.key === "avgPerEvent") return hasAvgData;
      if (m.key === "samplesDistributed") return hasDistinctSamples;
      if (m.key === "totalEngagements") return hasDistinctEngagements;
      return true;
    });
  }, [rows]);

  const effectiveMetricKey: MetricKey = availableMetrics.some(
    (m) => m.key === metricKey,
  )
    ? metricKey
    : (availableMetrics[0]?.key ?? "consumersReached");

  const metric =
    availableMetrics.find((m) => m.key === effectiveMetricKey) ?? METRICS[0];
  const isRate = isGeoRateMetric(effectiveMetricKey);

  const { byCode, ranked, max, min, total, weightedOverall } = useMemo(() => {
    const byCode: Record<string, GeoRow> = {};
    for (const r of rows) {
      const code = r.state?.toUpperCase();
      if (code && STATE_BY_CODE[code]) byCode[code] = r;
    }
    const ranked = Object.values(byCode)
      .filter((r) => computeGeoMetricValue(r, effectiveMetricKey) > 0)
      .sort(
        (a, b) =>
          computeGeoMetricValue(b, effectiveMetricKey) -
            computeGeoMetricValue(a, effectiveMetricKey) ||
          b.consumersReached - a.consumersReached,
      );
    const values = ranked.map((r) =>
      computeGeoMetricValue(r, effectiveMetricKey),
    );
    let weightedOverall = 0;
    if (effectiveMetricKey === "conversionPct") {
      const sumSold = ranked.reduce((s, r) => s + r.productsSold, 0);
      const sumSampled = ranked.reduce((s, r) => s + r.consumersReached, 0);
      weightedOverall =
        sumSampled > 0 ? Math.round((sumSold / sumSampled) * 1000) / 10 : 0;
    } else if (effectiveMetricKey === "avgPerEvent") {
      const sumSampled = ranked.reduce((s, r) => s + r.consumersReached, 0);
      const sumEvents = ranked.reduce((s, r) => s + r.eventCount, 0);
      weightedOverall =
        sumEvents > 0 ? Math.round((sumSampled / sumEvents) * 10) / 10 : 0;
    }
    return {
      byCode,
      ranked,
      max: values[0] ?? 0,
      min: values[values.length - 1] ?? 0,
      total: values.reduce((s, v) => s + v, 0),
      weightedOverall,
    };
  }, [rows, effectiveMetricKey]);

  const activeSelectedCode =
    (selectedState !== undefined ? selectedState : inspectedCode)?.toUpperCase() ??
    null;
  const selectedRow = activeSelectedCode ? byCode[activeSelectedCode] : undefined;

  const fillFor = (code: string): string => {
    const row = byCode[code];
    const v = row ? computeGeoMetricValue(row, effectiveMetricKey) : 0;
    return v > 0 ? rampColor(rampPosition(v, max), mode) : NO_DATA_FILL[mode];
  };

  const focus = useMemo(
    () =>
      focusBox(
        unionBox(ranked.flatMap((r) => SHAPE_BY_CODE[r.state.toUpperCase()]?.bounds ?? [])),
        { w: MAP_W, h: MAP_H },
      ),
    [ranked],
  );
  const view: Box = focus && !showFullMap ? focus : { x: 0, y: 0, w: MAP_W, h: MAP_H };
  // Map units per screen pixel, so labels stay a fixed on-screen size
  // whatever the zoom or the card width.
  const unitsPerPx = mapWidth > 0 ? view.w / mapWidth : 0;

  const labels = useMemo(() => {
    if (!(unitsPerPx > 0)) return [];
    const taken: Box[] = [];
    const inside: MapLabel[] = [];
    const narrow: { shape: StateShape; text: string; w: number; h: number }[] = [];
    for (const r of ranked) {
      const code = r.state.toUpperCase();
      const shape = SHAPE_BY_CODE[code];
      if (!shape) continue;
      const text = formatGeoMetricValue(
        computeGeoMetricValue(r, effectiveMetricKey),
        effectiveMetricKey,
      );
      const needW = labelWidthPx(code, text) * unitsPerPx;
      const needH = 30 * unitsPerPx;
      const spot = labelSpot(shape, needW, needH);
      if (!spot) {
        narrow.push({ shape, text, w: needW, h: needH });
        continue;
      }
      const fill = fillFor(code);
      const box = { x: spot[0] - needW / 2, y: spot[1] - needH / 2, w: needW, h: needH };
      taken.push(box);
      inside.push({ code, text, x: spot[0], y: spot[1], ink: labelInk(fill), halo: fill, box });
    }
    const active = new Set(ranked.map((r) => r.state.toUpperCase()));
    const beside = narrow.flatMap(({ shape, text, w, h }): MapLabel[] => {
      const found = besideSpot(shape, w, h, view, taken, active);
      if (!found) return [];
      const { spot, leader } = found;
      const box = { x: spot[0] - w / 2, y: spot[1] - h / 2, w, h };
      taken.push(box);
      return [
        {
          code: shape.code,
          text,
          x: spot[0],
          y: spot[1],
          ink: "var(--spark-text)",
          // Over a state with nothing to show the halo is that state's own fill.
          halo: boxClear(box, SHAPES) ? "var(--spark-surface)" : NO_DATA_FILL[mode],
          box,
          leader,
        },
      ];
    });
    return [...inside, ...beside];
    // fillFor reads byCode/max/mode, all covered by ranked + effectiveMetricKey + mode.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ranked, effectiveMetricKey, unitsPerPx, mode, view.x, view.y, view.w, view.h]);

  // When zoomed in, name the neighbouring states quietly so the frame is
  // easy to place. On the full map they would only add noise.
  const zoomed = view.w < MAP_W;
  const contextLabels = useMemo(() => {
    if (!zoomed || !(unitsPerPx > 0)) return [];
    const activeCodes = new Set(ranked.map((r) => r.state.toUpperCase()));
    return SHAPES.flatMap((shape) => {
      if (activeCodes.has(shape.code)) return [];
      const b = shape.bounds;
      // Only states at least partly in frame.
      if (b.x + b.w < view.x || b.x > view.x + view.w || b.y + b.h < view.y || b.y > view.y + view.h) {
        return [];
      }
      const spot = labelSpot(shape, (labelWidthPx(shape.code, "") + 2) * unitsPerPx, 16 * unitsPerPx);
      if (!spot) return [];
      const [x, y] = spot;
      const inFrame =
        x > view.x + 10 * unitsPerPx &&
        x < view.x + view.w - 10 * unitsPerPx &&
        y > view.y + 10 * unitsPerPx &&
        y < view.y + view.h - 10 * unitsPerPx;
      const box = { x: x - 10 * unitsPerPx, y: y - 8 * unitsPerPx, w: 20 * unitsPerPx, h: 16 * unitsPerPx };
      return inFrame && !labels.some((l) => overlaps(l.box, box)) ? [{ code: shape.code, x, y }] : [];
    });
  }, [zoomed, unitsPerPx, ranked, labels, view.x, view.y, view.w, view.h]);

  const select = (code: string) => {
    const normalized = code.toUpperCase();
    setInspectedCode(normalized);
    onSelectState?.(normalized);
  };

  const clearSelection = () => {
    setInspectedCode(null);
    onClearState?.();
  };

  const scope = rangeLabel ? rangeLabel : "All time";

  const stateCount = ranked.length
    ? `${ranked.length} ${ranked.length === 1 ? "state" : "states"}`
    : null;
  useFoldNumber(rows.length > 0 ? stateCount : NO_STATES);

  if (rows.length === 0) {
    return (
      <EmptySection title="Geographic performance">
        {NO_STATES}
      </EmptySection>
    );
  }

  const controls = (
    <div
      className="pill-group flex-wrap max-w-full"
      role="group"
      aria-label="Metric shown on the map"
      data-testid="geo-metric-pills"
    >
      {availableMetrics.map((m) => {
        const active = m.key === effectiveMetricKey;
        return (
          <button
            key={m.key}
            type="button"
            aria-pressed={active}
            onClick={() => {
              setMetricKey(m.key);
              setShowFullMap(false);
            }}
            className={`pill-btn whitespace-nowrap ${active ? "on" : ""}`}
          >
            {m.label}
          </button>
        );
      })}
    </div>
  );

  const meta = `${stateCount ?? "0 states"} · ${scope}`;
  const finding = mapFinding(
    ranked.map((r) => ({
      name: stateName(r.state.toUpperCase()),
      value: computeGeoMetricValue(r, effectiveMetricKey),
      events: r.eventCount,
    })),
    (value) => mapFigure(value, effectiveMetricKey),
    isGeoRateMetric(effectiveMetricKey),
  );
  const tipRow = tip ? byCode[tip.code] : undefined;
  const stroke = chartSurface();
  const hoverStroke = mode === "light" ? "#171a1c" : "#f2f3ee";
  const highlightedCode = hover ?? (selectedRow ? activeSelectedCode : null);
  const visibleRows = showAllStates ? ranked : ranked.slice(0, LIST_ROWS);
  const selectedConv = selectedRow
    ? computeGeoMetricValue(selectedRow, "conversionPct")
    : 0;
  const selectedAvg = selectedRow
    ? computeGeoMetricValue(selectedRow, "avgPerEvent")
    : 0;

  return (
    <Card finding={finding} meta={meta} controls={controls}>
      {selectedRow && activeSelectedCode ? (
        <div
          data-testid="geo-selected-state-strip"
          className="mb-5 rounded-xl px-4 py-3 space-y-2.5"
          style={{
            background: "var(--spark-surface-2)",
            border: "1px solid var(--spark-border)",
          }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span
                className="inline-flex items-center px-1.5 py-0.5 rounded text-xs font-semibold tab-num"
                style={{
                  background: "var(--spark-surface)",
                  border: "1px solid var(--spark-border)",
                  color: "var(--spark-text)",
                }}
              >
                {activeSelectedCode}
              </span>
              <span className="text-sm font-semibold truncate" style={TEXT}>
                {stateName(activeSelectedCode)}
              </span>
              <span className="text-xs hidden sm:inline" style={META}>
                · {scope}
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <RouterSafeLink
                to={recapsHrefForState(activeSelectedCode)}
                data-testid="geo-view-state-recaps-link"
                className="text-xs font-semibold no-underline hover:underline whitespace-nowrap"
                style={{ color: "var(--spark-ok-ink, var(--spark-text))" }}
              >
                View {activeSelectedCode} recaps ↗
              </RouterSafeLink>
              <button
                type="button"
                data-testid="geo-clear-state-btn"
                onClick={clearSelection}
                aria-label="Clear selected state"
                className="spark-btn-ghost !py-1 !px-2 !text-xs inline-flex items-center gap-1 cursor-pointer"
              >
                <X size={12} aria-hidden="true" />
                <span>Clear</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
            {[
              { label: "Events", value: fmt(selectedRow.eventCount) },
              { label: "Sampled", value: fmt(selectedRow.consumersReached) },
              { label: "Units sold", value: fmt(selectedRow.productsSold) },
              {
                label: "Conversion %",
                value: selectedConv > 0 ? `${selectedConv.toFixed(1)}%` : "—",
              },
              {
                label: "Avg / event",
                value:
                  selectedAvg > 0
                    ? formatGeoMetricValue(selectedAvg, "avgPerEvent")
                    : "—",
              },
            ].map((stat) => (
              <div
                key={stat.label}
                className="rounded-lg px-2.5 py-1.5"
                style={{
                  background: "var(--spark-surface)",
                  border: "1px solid var(--spark-hairline, var(--spark-border))",
                }}
              >
                <p className="text-xs m-0" style={META}>
                  {stat.label}
                </p>
                <p className="tab-num text-sm font-semibold m-0 mt-0.5" style={TEXT}>
                  {stat.value}
                </p>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      <div className="grid grid-cols-1 lg:grid-cols-5 print:grid-cols-5 gap-6 lg:gap-8">
        {/* Map */}
        <div className="lg:col-span-3 print:col-span-3 min-w-0">
          <div ref={mapRef} className="relative" onMouseLeave={() => setTip(null)}>
            {ranked.length === 0 ? (
              <p className="text-sm py-10 text-center m-0" style={META}>
                No states with {metric.fullLabel.toLowerCase()} in this range.
              </p>
            ) : (
              <svg
                viewBox={`${view.x} ${view.y} ${view.w} ${view.h}`}
                role="img"
                aria-label={`US map shaded by ${metric.fullLabel.toLowerCase()}. ${ranked
                  .slice(0, 5)
                  .map(
                    (r) =>
                      `${stateName(r.state.toUpperCase())} ${formatGeoMetricValue(computeGeoMetricValue(r, effectiveMetricKey), effectiveMetricKey)}`,
                  )
                  .join(", ")}.`}
                preserveAspectRatio="xMidYMid meet"
                style={{ width: "100%", height: "auto", maxHeight: 340, display: "block" }}
              >
                {SHAPES.map((s) => {
                  const row = byCode[s.code];
                  const active =
                    (row ? computeGeoMetricValue(row, effectiveMetricKey) : 0) > 0;
                  return (
                    <path
                      key={s.code}
                      data-state-code={s.code}
                      d={s.d}
                      fill={fillFor(s.code)}
                      // While one state is hovered, the others step back.
                      opacity={highlightedCode && highlightedCode !== s.code && active ? 0.55 : 1}
                      stroke={stroke}
                      strokeWidth={1}
                      vectorEffect="non-scaling-stroke"
                      style={{ cursor: active ? "pointer" : "default" }}
                      onMouseEnter={(e) => {
                        setHover(active ? s.code : null);
                        if (!active) return setTip(null);
                        const box = e.currentTarget.ownerSVGElement?.parentElement?.getBoundingClientRect();
                        if (!box) return;
                        const y = e.clientY - box.top;
                        setTip({ code: s.code, x: e.clientX - box.left, y, above: y > box.height / 2 });
                      }}
                      onMouseMove={(e) => {
                        if (!active) return;
                        const box = e.currentTarget.ownerSVGElement?.parentElement?.getBoundingClientRect();
                        if (!box) return;
                        const y = e.clientY - box.top;
                        setTip({ code: s.code, x: e.clientX - box.left, y, above: y > box.height / 2 });
                      }}
                      onMouseLeave={() => {
                        setHover((h) => (h === s.code ? null : h));
                        setTip(null);
                      }}
                      onClick={() => active && select(s.code)}
                    />
                  );
                })}
                {/* Hovered or selected state's outline on top, so its full edge shows. */}
                {highlightedCode && SHAPE_BY_CODE[highlightedCode] ? (
                  <path
                    d={SHAPE_BY_CODE[highlightedCode].d}
                    fill="none"
                    stroke={hoverStroke}
                    strokeWidth={2}
                    vectorEffect="non-scaling-stroke"
                    pointerEvents="none"
                  />
                ) : null}
                {contextLabels.map((l) => (
                  <text
                    key={`ctx-${l.code}`}
                    x={l.x}
                    y={l.y}
                    dy={4 * unitsPerPx}
                    textAnchor="middle"
                    pointerEvents="none"
                    fill={inkRgba(0.55)}
                    fontSize={12 * unitsPerPx}
                    style={{ fontFamily: LABEL_FONT }}
                  >
                    {l.code}
                  </text>
                ))}
                {labels.map((l) =>
                  l.leader ? (
                    <line
                      key={`line-${l.code}`}
                      {...l.leader}
                      pointerEvents="none"
                      stroke="var(--spark-text)"
                      strokeWidth={unitsPerPx}
                    />
                  ) : null,
                )}
                {labels.map((l) => (
                  <text
                    key={l.code}
                    data-state-label={l.code}
                    x={l.x}
                    y={l.y}
                    textAnchor="middle"
                    pointerEvents="none"
                    fill={l.ink}
                    stroke={l.halo}
                    strokeWidth={3 * unitsPerPx}
                    strokeLinejoin="round"
                    paintOrder="stroke"
                    fontSize={12 * unitsPerPx}
                    style={{ fontFamily: LABEL_FONT }}
                  >
                    <tspan x={l.x} dy={-4 * unitsPerPx} fontSize={12 * unitsPerPx} fontWeight={500}>
                      {l.code}
                    </tspan>
                    <tspan x={l.x} dy={15 * unitsPerPx} fontSize={13 * unitsPerPx} fontWeight={700}>
                      {l.text}
                    </tspan>
                  </text>
                ))}
              </svg>
            )}
            {tip && tipRow ? (
              <Tooltip
                row={tipRow}
                metric={metric}
                total={total}
                x={tip.x}
                y={tip.y}
                flip={mapWidth > 0 && tip.x > mapWidth - 230}
                above={tip.above}
              />
            ) : null}
          </div>

          {/* Legend */}
          {ranked.length > 0 ? (
            <div className="flex items-center gap-x-5 gap-y-2 mt-4 flex-wrap text-xs" style={SECONDARY}>
              <span className="font-medium" style={TEXT}>
                {metric.fullLabel}
              </span>
              {ranked.length === 1 ? (
                <span className="flex items-center gap-2">
                  <Swatch color={fillFor(ranked[0].state.toUpperCase())} />
                  <span className="tab-num">
                    {formatGeoMetricValue(max, effectiveMetricKey)}
                  </span>
                </span>
              ) : (
                <span className="flex items-center gap-2">
                  <span>{isRate ? "Lower" : "Fewer"}</span>
                  <span className="tab-num" style={TEXT}>
                    {formatGeoMetricValue(min, effectiveMetricKey)}
                  </span>
                  <span aria-hidden="true" className="flex overflow-hidden rounded-[3px]">
                    {[0, 0.25, 0.5, 0.75, 1].map((step) => (
                      <span
                        key={step}
                        style={{
                          width: 22,
                          height: 10,
                          background: rampColor(
                            rampPosition(min + (max - min) * step, max),
                            mode,
                          ),
                        }}
                      />
                    ))}
                  </span>
                  <span className="tab-num" style={TEXT}>
                    {formatGeoMetricValue(max, effectiveMetricKey)}
                  </span>
                  <span>{isRate ? "Higher" : "More"}</span>
                </span>
              )}
              <span className="flex items-center gap-2">
                <Swatch color={NO_DATA_FILL[mode]} border />
                <span>No activity</span>
              </span>
              {focus ? (
                <button
                  type="button"
                  onClick={() => setShowFullMap((v) => !v)}
                  className="text-xs underline underline-offset-2 cursor-pointer ml-auto"
                  style={{ ...SECONDARY, background: "none", border: 0, padding: 0 }}
                >
                  {showFullMap ? "Zoom to active states" : "Show full US map"}
                </button>
              ) : null}
            </div>
          ) : null}
        </div>

        {/* Ranked list */}
        <div className="lg:col-span-2 print:col-span-2 min-w-0">
          <div className="flex items-baseline justify-between gap-3 mb-2">
            <p className="text-[13px] font-medium m-0 whitespace-nowrap" style={SECONDARY}>
              By state
            </p>
            <p className="text-xs m-0" style={META}>
              {effectiveMetricKey === "conversionPct"
                ? "Sold / sampled"
                : effectiveMetricKey === "avgPerEvent"
                  ? "Events"
                  : `Share of ${mappedTotalName(metric)}`}
            </p>
          </div>
          {ranked.length === 0 ? (
            <p className="text-[13px] m-0" style={META}>
              No states with {metric.fullLabel.toLowerCase()} yet.
            </p>
          ) : (
            <>
              <ul
                className={`m-0 p-0 list-none ${
                  showAllStates
                    ? "max-h-[420px] overflow-y-auto spark-scroll-thin pr-1"
                    : ""
                }`}
              >
                {visibleRows.map((r) => {
                  const code = r.state.toUpperCase();
                  const value = computeGeoMetricValue(r, effectiveMetricKey);
                  const active = hover === code || activeSelectedCode === code;
                  const secondary =
                    effectiveMetricKey === "conversionPct"
                      ? `${fmt(r.productsSold)}/${fmt(r.consumersReached)}`
                      : effectiveMetricKey === "avgPerEvent"
                        ? `${fmt(r.eventCount)} ev`
                        : shareLabel(value, total);
                  return (
                    <li key={code}>
                      <button
                        data-print-keep
                        type="button"
                        onClick={() => select(code)}
                        onMouseEnter={() => setHover(code)}
                        onMouseLeave={() => setHover((h) => (h === code ? null : h))}
                        onFocus={() => setHover(code)}
                        onBlur={() => setHover((h) => (h === code ? null : h))}
                        aria-pressed={activeSelectedCode === code}
                        title={`Inspect ${stateName(code)} metrics`}
                        className="spark-rank-row w-full cursor-pointer"
                        style={active ? { background: inkRgba(0.06) } : undefined}
                      >
                        <span className="spark-rank-line">
                          <span className="spark-rank-name">
                            <span className="spark-rank-label">{stateName(code)}</span>
                            <span className="spark-rank-sub">{` ${code}`}</span>
                          </span>
                          <span
                            className="spark-rank-figures"
                            style={{ gridTemplateColumns: "auto minmax(3.25rem, max-content)" }}
                          >
                            <span>{formatGeoMetricValue(value, effectiveMetricKey)}</span>
                            <span>{secondary}</span>
                          </span>
                        </span>
                        <span aria-hidden="true" className="spark-bar">
                          <span
                            style={{
                              width: `${max > 0 ? Math.max(2, (value / max) * 100) : 0}%`,
                            }}
                          />
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
              {ranked.length > LIST_ROWS ? (
                <div className="mt-2.5 flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-xs tab-num" style={META}>
                    {showAllStates
                      ? `Showing all ${ranked.length} states`
                      : `Showing top ${LIST_ROWS} of ${ranked.length} states`}
                  </span>
                  <button
                    type="button"
                    data-testid="geo-show-all-states-btn"
                    aria-expanded={showAllStates}
                    onClick={() => setShowAllStates((v) => !v)}
                    className="spark-btn-ghost !py-1 !px-2.5 !text-xs font-medium cursor-pointer whitespace-nowrap"
                  >
                    {showAllStates
                      ? `Show top ${LIST_ROWS}`
                      : `Show all ${ranked.length} states`}
                  </button>
                </div>
              ) : null}
              <p className="text-xs m-0 mt-3 flex justify-between gap-3" style={META}>
                <span>
                  {isRate
                    ? "Weighted avg across mapped states"
                    : "Total across mapped states"}
                </span>
                <span className="tab-num font-semibold" style={TEXT}>
                  {isRate
                    ? formatGeoMetricValue(weightedOverall, effectiveMetricKey)
                    : formatGeoMetricValue(total, effectiveMetricKey)}
                </span>
              </p>
            </>
          )}
          <p className="text-xs m-0 mt-3" style={META}>
            Placed by each event's state. Events without a US state are not on the map, so this
            total can be lower than the headline.
          </p>
        </div>
      </div>
    </Card>
  );
};

const Swatch: React.FC<{ color: string; border?: boolean }> = ({ color, border }) => (
  <span
    aria-hidden="true"
    style={{
      width: 14,
      height: 10,
      borderRadius: 3,
      background: color,
      boxShadow: border ? "inset 0 0 0 1px var(--spark-border)" : undefined,
    }}
  />
);

export default GeoHeatmapView;
