import React, { useEffect, useRef, useState } from "react";
import { Calendar, Check, ChevronDown, Database, Layers, MapPin, X } from "lucide-react";
import { SparkThinkingDots } from "./AskSparkPopoverFrame";
import {
  askSparkPendingStage,
  formatGroundingSummary,
} from "./askSparkGrounding";
import {
  useReportingPeriodStore,
  type SharedReportingPeriod,
} from "@/store/reportingPeriodStore";
import {
  channelLensLabel,
  useChannelLensStore,
  type ChannelLens,
} from "@/store/channelLensStore";

const CANONICAL_CLIENT_ORIGIN = "https://client.igniteproductions.co";

const ASK_SPARK_WINDOW_OPTIONS: ReadonlyArray<{
  readonly key: SharedReportingPeriod;
  readonly shortLabel: string;
  readonly longLabel: string;
}> = [
  { key: "30d", shortLabel: "30d", longLabel: "Last 30 days" },
  { key: "90d", shortLabel: "90d", longLabel: "Last 90 days" },
  { key: "180d", shortLabel: "180d", longLabel: "Last 180 days" },
  { key: "ytd", shortLabel: "YTD", longLabel: "Year to date" },
] as const;

function localYmd(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/**
 * Resolves the active Ask Spark reporting window (`30d` / `90d` / `180d` / `ytd`)
 * into inclusive calendar-day `startDate` / `endDate` bounds matching Spark's
 * dashboard & report conventions.
 */
// eslint-disable-next-line react-refresh/only-export-components
export function resolveAskSparkDateWindow(
  period: SharedReportingPeriod | null | undefined,
  now: Date = new Date(),
): {
  reportingPeriod: SharedReportingPeriod;
  label: string;
  longLabel: string;
  startDate: string;
  endDate: string;
} {
  const effective: SharedReportingPeriod = period ?? "30d";
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const endDate = localYmd(today);
  if (effective === "ytd") {
    return {
      reportingPeriod: "ytd",
      label: "YTD",
      longLabel: "Year to date",
      startDate: `${today.getFullYear()}-01-01`,
      endDate,
    };
  }
  const days = effective === "180d" ? 180 : effective === "90d" ? 90 : 30;
  const start = new Date(today);
  start.setDate(today.getDate() - (days - 1));
  const opt =
    ASK_SPARK_WINDOW_OPTIONS.find((o) => o.key === effective) ??
    ASK_SPARK_WINDOW_OPTIONS[0];
  return {
    reportingPeriod: effective,
    label: opt.shortLabel,
    longLabel: opt.longLabel,
    startDate: localYmd(start),
    endDate,
  };
}

/**
 * Formats an Ask Spark markdown answer into Slack-ready mrkdwn:
 * - Prepends a crisp 1-line context header (brand, active date window, territory).
 * - Converts `**bold**` -> `*bold*` and markdown headings -> `*Heading*`.
 * - Converts list markers to `• ` so bullets stay distinct from bold emphasis.
 * - Expands relative internal Spark links (`[Store](/store/...)`, `(/recap/...)`,
 *   `(/requests/...)`) into canonical `<https://client.igniteproductions.co/...|label>` Slack links.
 */
// eslint-disable-next-line react-refresh/only-export-components
export function formatAskSparkForSlack(
  markdown: string,
  meta: {
    brandName?: string | null;
    windowLabel?: string | null;
    territoryLabel?: string | null;
    channelLabel?: string | null;
  } = {},
): string {
  const headerParts: string[] = [];
  const cleanBrand = meta.brandName?.trim();
  const cleanWindow = meta.windowLabel?.trim();
  const cleanTerritory = meta.territoryLabel?.trim();
  const cleanChannel = meta.channelLabel?.trim();
  headerParts.push(cleanBrand ? `*Ask Spark · ${cleanBrand}*` : "*Ask Spark*");
  if (cleanWindow) headerParts.push(cleanWindow);
  if (cleanChannel) headerParts.push(`Channel: ${cleanChannel}`);
  if (cleanTerritory) headerParts.push(`Territory: ${cleanTerritory}`);
  const header = headerParts.join(" · ");

  const raw = (markdown ?? "").replace(/\r\n/g, "\n").trim();
  if (!raw) return header;

  const transformed = raw
    // Normalize markdown list markers before converting **bold** -> *bold*
    .replace(/^([ \t]*)[-*]\s+/gm, "$1• ")
    // Convert markdown headings into Slack bold lines
    .replace(/^#{1,6}\s+(.+)$/gm, (_m, heading: string) => {
      const stripped = heading.replace(/\*\*(.+?)\*\*/g, "$1").trim();
      return `*${stripped}*`;
    })
    // Convert **bold** and __bold__ to Slack *bold*
    .replace(/\*\*([^*\n]+?)\*\*/g, "*$1*")
    .replace(/__([^_\n]+?)__/g, "*$1*")
    // Expand relative markdown links [label](/path) into canonical client Slack links
    .replace(
      /\[([^\]]+)\]\((\/[^)\s]+)\)/g,
      (_m, label: string, relPath: string) =>
        `<${CANONICAL_CLIENT_ORIGIN}${relPath}|${label}>`,
    )
    // Convert absolute markdown links [label](https://...) into Slack links
    .replace(
      /\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g,
      (_m, label: string, url: string) => `<${url}|${label}>`,
    );

  return `${header}\n${transformed}`;
}

/**
 * Interactive Ask Spark Date Window indicator pill synced 2-way with
 * `useReportingPeriodStore` (`30d` / `90d` / `180d` / `YTD`).
 */
export const AskSparkDateWindowPill: React.FC<{
  className?: string;
}> = ({ className = "" }) => {
  const period = useReportingPeriodStore((s) => s.period);
  const setPeriod = useReportingPeriodStore((s) => s.setPeriod);
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const win = resolveAskSparkDateWindow(period);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown, true);
    };
  }, [open]);

  return (
    <div ref={menuRef} className={`relative inline-flex ${className}`.trim()}>
      <button
        type="button"
        data-testid="ask-spark-date-window-pill"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        title={`Synced reporting window: ${win.longLabel} (${win.startDate} to ${win.endDate}) — click to switch`}
        className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-medium transition hover:opacity-85 cursor-pointer"
        style={{
          background: "var(--spark-surface-2)",
          border: "1px solid var(--spark-border)",
          color: "var(--spark-text-secondary)",
        }}
      >
        <Calendar size={10} strokeWidth={2.1} className="shrink-0" aria-hidden="true" />
        <span className="tab-num">Window: {win.label}</span>
        <ChevronDown
          size={10}
          strokeWidth={2}
          className="shrink-0 opacity-75"
          aria-hidden="true"
        />
      </button>
      {open ? (
        <div
          role="menu"
          aria-label="Ask Spark reporting date window"
          className="spark-popover absolute left-0 top-full mt-1 w-44 rounded-xl p-1 z-40 space-y-0.5"
          style={{
            background: "var(--spark-surface)",
            border: "1px solid var(--spark-border)",
            boxShadow: "var(--spark-elev-2)",
          }}
        >
          {ASK_SPARK_WINDOW_OPTIONS.map((opt) => {
            const active = win.reportingPeriod === opt.key;
            return (
              <button
                key={opt.key}
                type="button"
                role="menuitemradio"
                aria-checked={active}
                onClick={() => {
                  setPeriod(opt.key);
                  setOpen(false);
                }}
                className="w-full flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-[11.5px] transition hover:bg-[var(--spark-surface-2)] cursor-pointer border-0"
                style={{
                  background: active ? "var(--spark-surface-2)" : "transparent",
                  color: active ? "var(--spark-text)" : "var(--spark-text-secondary)",
                  fontWeight: active ? 600 : 500,
                }}
              >
                <span>{opt.longLabel}</span>
                <span className="inline-flex items-center gap-1 text-[10.5px] tab-num" style={{ color: "var(--spark-text-meta)" }}>
                  <span>{opt.shortLabel}</span>
                  {active ? <Check size={11} strokeWidth={2.2} style={{ color: "var(--spark-text)" }} /> : null}
                </span>
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
};

/**
 * Appends `?channel=<lens>` to a Spark route path when a non-`"all"` channel
 * lens is active, preserving any existing query parameters cleanly.
 */
// eslint-disable-next-line react-refresh/only-export-components
export function appendChannelToPath(
  pathname: string | null | undefined,
  lens: ChannelLens,
): string {
  const base = (pathname ?? "").trim() || "/";
  if (lens === "all") return base;
  const [pathPart, rawQuery = ""] = base.split("?");
  const params = new URLSearchParams(rawQuery);
  params.set("channel", lens);
  const qs = params.toString();
  return `${pathPart || "/"}${qs ? `?${qs}` : ""}`;
}

/**
 * Prepends a compact channel focus cue to outgoing Ask Spark prompts when a
 * non-`"all"` channel lens is active so the model prioritizes that channel's
 * metrics from `channel_split`.
 */
// eslint-disable-next-line react-refresh/only-export-components
export function applyChannelPromptContext(
  question: string,
  lens: ChannelLens,
): string {
  const clean = question.trim();
  if (!clean || lens === "all") return clean;
  if (/^\[channel:/i.test(clean)) return clean;
  const prefix = `[Channel: ${channelLensLabel(lens)}] `;
  const combined = `${prefix}${clean}`;
  return combined.length <= 500 ? combined : combined.slice(0, 500);
}

/**
 * Quiet dismissible active Channel Lens pill for Ask Spark drawers/pop-ups.
 * Renders only when `useChannelLensStore().lens !== "all"`; clicking resets
 * the lens back to All channels.
 */
export const AskSparkChannelPill: React.FC<{
  className?: string;
}> = ({ className = "" }) => {
  const lens = useChannelLensStore((s) => s.lens);
  const resetLens = useChannelLensStore((s) => s.resetLens);
  if (lens === "all") return null;
  const label = channelLensLabel(lens);

  return (
    <button
      type="button"
      data-testid="ask-spark-channel-pill"
      onClick={() => resetLens()}
      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-medium max-w-full transition hover:opacity-85 cursor-pointer ${className}`.trim()}
      style={{
        background: "var(--spark-surface-2)",
        border: "1px solid var(--spark-border)",
        color: "var(--spark-text-secondary)",
      }}
      title={`Focused on ${label} — click to reset to All channels`}
      aria-label={`Channel lens: ${label}. Click to reset to All channels.`}
    >
      <Layers size={10} strokeWidth={2.1} className="shrink-0" aria-hidden="true" />
      <span className="truncate">{label}</span>
      <X size={10} strokeWidth={2.2} className="shrink-0 opacity-70" aria-hidden="true" />
    </button>
  );
};

/**
 * Compact active Territory Scope indicator pill for Ask Spark drawers/pop-ups
 * so users always see when answers are filtered to specific states or chains.
 */
export const AskSparkTerritoryPill: React.FC<{
  states?: readonly string[];
  chains?: readonly string[];
  summaryLabel?: string;
  className?: string;
}> = ({ states = [], chains = [], summaryLabel, className = "" }) => {
  if (states.length === 0 && chains.length === 0) return null;
  const fallbackParts: string[] = [];
  if (states.length > 0) fallbackParts.push(states.join(", "));
  if (chains.length > 0) fallbackParts.push(chains.join(", "));
  const label = (summaryLabel && summaryLabel.trim()) || fallbackParts.join(" · ");

  return (
    <span
      data-testid="ask-spark-territory-pill"
      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-medium max-w-full ${className}`.trim()}
      style={{
        background: "var(--spark-ok-bg, var(--spark-surface-2))",
        border: "1px solid var(--spark-ok-border, var(--spark-border))",
        color: "var(--spark-ok-ink, var(--spark-text-secondary))",
      }}
      title={`Scoped to territory: ${label}`}
    >
      <MapPin size={10} strokeWidth={2.1} className="shrink-0" />
      <span className="truncate">Territory: {label}</span>
    </span>
  );
};

/**
 * Progressive step-status indicator while Ask Spark queries program data.
 */
export const AskSparkPendingStatus: React.FC<{
  isClient?: boolean;
}> = ({ isClient = false }) => {
  const [elapsedMs, setElapsedMs] = useState(0);

  useEffect(() => {
    const start = Date.now();
    const id = window.setInterval(() => {
      setElapsedMs(Date.now() - start);
    }, 600);
    return () => window.clearInterval(id);
  }, []);

  return <SparkThinkingDots label={askSparkPendingStage(elapsedMs, isClient)} />;
};

/**
 * BoardUI-inspired compact collapsible grounding/evidence disclosure bar
 * rendered on Ask Spark answers.
 */
export const AskSparkEvidenceBar: React.FC<{
  sourceCount?: number;
  scopeLabel?: string;
  thoughtSeconds?: number | null;
  hasChart?: boolean;
  defaultOpen?: boolean;
  children?: React.ReactNode;
}> = ({
  sourceCount = 0,
  scopeLabel,
  thoughtSeconds,
  hasChart = false,
  defaultOpen = false,
  children,
}) => {
  const [open, setOpen] = useState(defaultOpen);
  const summary = formatGroundingSummary({
    sourceCount,
    scopeLabel,
    thoughtSeconds,
    hasChart,
  });
  const expandable = Boolean(children);

  return (
    <div className="mb-2">
      {expandable ? (
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-medium transition hover:opacity-85 cursor-pointer"
          style={{
            background: "var(--spark-surface-2)",
            border: "1px solid var(--spark-hairline, var(--spark-border))",
            color: "var(--spark-text-meta)",
          }}
        >
          <Database
            size={10.5}
            strokeWidth={2}
            style={{ color: "var(--spark-ok-ink, var(--spark-lime))" }}
          />
          <span>{summary}</span>
          <ChevronDown
            size={11}
            strokeWidth={2}
            style={{
              transform: open ? "rotate(180deg)" : "rotate(0deg)",
              transition: "transform 180ms ease",
            }}
          />
        </button>
      ) : (
        <span
          className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-medium"
          style={{
            background: "var(--spark-surface-2)",
            border: "1px solid var(--spark-hairline, var(--spark-border))",
            color: "var(--spark-text-meta)",
          }}
        >
          <Database
            size={10.5}
            strokeWidth={2}
            style={{ color: "var(--spark-ok-ink, var(--spark-lime))" }}
          />
          <span>{summary}</span>
        </span>
      )}
      {expandable && open ? <div className="mt-2">{children}</div> : null}
    </div>
  );
};
