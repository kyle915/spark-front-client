import { perEvent } from "@/lib/consumerBreakdown";
import type { RankedBarListInputRow } from "./rankedBarListMath";
import {
  formatStageValue,
  type StageMetric,
  type StageMode,
  type StageNoun,
} from "./weeklyStageSeries";

/**
 * The ranked lists under the main chart. Rows are always ordered by their
 * total, so one good demo never puts a store on top; "Per demo" only changes
 * the second figure. Rows that name no place are said in words, not drawn.
 */
export interface StagePlaceRow {
  readonly label: string;
  readonly kind: string;
  readonly consumers: number;
  readonly recaps: number;
  /** Events with a sampled number: only ever divided by. */
  readonly events: number;
  readonly approvedEvents: number;
  readonly storeKey?: string | null;
}

export interface StageListRow extends RankedBarListInputRow {
  readonly storeKey?: string | null;
}

export interface StageExportList {
  readonly heading: string;
  readonly categoryHeader: string;
  readonly valueHeader: string;
  readonly secondaryHeader?: string;
  readonly rows: ReadonlyArray<{
    readonly label: string;
    readonly value: number;
    readonly secondary?: string | number | null;
  }>;
}

export interface StagePlaceList {
  readonly rows: StageListRow[];
  /** Everything the list covers, named or not, so shares stay honest. */
  readonly total: number;
  /** Counted, but not one of the rows. */
  readonly beyond: number;
  readonly missing: number;
}

const isPlace = (kind: string) => kind === "named" || kind === "venue";

/** "41 per demo", or null when the row has no sample count to divide. */
export function perDemoText(
  total: number,
  events: number,
  metric: StageMetric,
  noun: StageNoun,
): string | null {
  const each = perEvent(total, events);
  return each === null ? null : `${formatStageValue(each, metric, "perDemo")} per ${noun}`;
}

export function stagePlaceList(
  source: ReadonlyArray<StagePlaceRow> | null | undefined,
  { metric, mode, noun }: { metric: "sampled" | "events"; mode: StageMode; noun: StageNoun },
): StagePlaceList {
  const valueOf = (row: StagePlaceRow) =>
    metric === "events" ? row.approvedEvents : row.consumers;
  const all = source ?? [];
  const sum = (kind: string) =>
    all.filter((row) => row.kind === kind).reduce((total, row) => total + valueOf(row), 0);
  const places = all.filter((row) => isPlace(row.kind) && row.label.trim() && valueOf(row) > 0);
  const rows = places
    .map((row) => ({
      key: `${row.kind}:${row.storeKey || row.label.trim().toLowerCase()}`,
      label: row.label.trim(),
      value: valueOf(row),
      venue: row.kind === "venue",
      storeKey: row.storeKey ?? null,
      ...(metric === "events"
        ? { secondaryText: null }
        : mode === "perDemo"
          ? { secondaryText: perDemoText(row.consumers, row.events, metric, noun) }
          : {}),
    }))
    .sort((a, b) => b.value - a.value || a.label.localeCompare(b.label));
  const beyond = sum("other");
  const missing = sum("missing");
  return {
    rows,
    total: rows.reduce((total, row) => total + row.value, 0) + beyond + missing,
    beyond,
    missing,
  };
}

const count = (n: number) => n.toLocaleString("en-US");

/** What the rows leave out, in one line, or null when they cover everything. */
export function placeListNote({
  list,
  metric,
  places,
  missingText,
  approvedEvents,
}: {
  list: StagePlaceList;
  metric: "sampled" | "events";
  /** "stores", "retailers", "states". */
  places: string;
  /** "with no store on the event". */
  missingText: string;
  approvedEvents: number;
}): string | null {
  const unit = (n: number) => (metric === "events" ? (n === 1 ? "event" : "events") : "sampled");
  const parts: string[] = [];
  if (list.beyond > 0) parts.push(`${count(list.beyond)} ${unit(list.beyond)} at other ${places}.`);
  if (list.missing > 0) parts.push(`${count(list.missing)} ${unit(list.missing)} ${missingText}.`);
  const unplaced = metric === "events" ? Math.max(0, approvedEvents - list.total) : 0;
  if (list.total > 0 && unplaced > 0) {
    parts.push(
      `${count(unplaced)} ${unit(unplaced)} ${unplaced === 1 ? "has" : "have"} no sample count and ${
        unplaced === 1 ? "is" : "are"
      } not placed here.`,
    );
  }
  return parts.length > 0 ? parts.join(" ") : null;
}
