/** A percent change beyond this prints as "Up from N" instead. */
export const ABSURD_PCT_THRESHOLD = 500;

/**
 * Change in a rate (conversion, trial %) between two periods — always in
 * percentage points, never a relative %. `sparseNote` is the API's shared
 * recap-count rule; when it is set the change is hidden and the note says why.
 */
export type RateDelta =
  | { kind: "pts"; pts: number }
  | { kind: "sparse"; note: string }
  | { kind: "none" };

export function computeRateDelta(
  cur: number | null | undefined,
  prev: number | null | undefined,
  sparseNote: string | null | undefined,
): RateDelta {
  if (sparseNote) return { kind: "sparse", note: sparseNote };
  if (cur == null || prev == null) return { kind: "none" };
  return { kind: "pts", pts: Math.round((cur - prev) * 10) / 10 };
}

type AudienceBase = { firstTimeBase: number; consumersSampled: number };

/**
 * Label of the period whose recaps didn't all ask the audience questions
 * (first-time / brand-aware / willing), or null when both sides asked
 * everywhere. Such a period's counts and trial % can't be compared.
 */
export function audienceGapLabel(
  current: AudienceBase | null | undefined,
  previous: AudienceBase | null | undefined,
  currentLabel: string,
  previousLabel: string,
): string | null {
  if (!current || !previous) return null;
  if (previous.firstTimeBase < previous.consumersSampled) return previousLabel;
  if (current.firstTimeBase < current.consumersSampled) return currentLabel;
  return null;
}

/** "+1.4 pts" / "-0.3 pts" / "+0.0 pts"; "n/a" when hidden or not comparable. */
export function formatRateDeltaLabel(delta: RateDelta): string {
  if (delta.kind !== "pts") return "n/a";
  return delta.pts < 0
    ? `${delta.pts.toFixed(1)} pts`
    : `+${delta.pts.toFixed(1)} pts`;
}

/*
 * One rule for every "since last period" figure. Mirrors recaps/period_change.py:
 * keep the constants and the order of checks the same on both sides.
 */
export const MIN_COMPARE_RECAPS = 10;
export const POINTS_MIN_BASE = 100;

export type PeriodChange = {
  kind: "change" | "flat" | "new" | "large" | "hidden" | "none";
  /** What the badge prints. Empty for hidden and none: show no badge. */
  text: string;
  direction: "up" | "down" | null;
  /** Full sentence for the tooltip and screen readers. */
  explanation: string;
  /** Why no change is shown. Only set for hidden and new. */
  note: string | null;
  /** The earlier value, to print beside the badge. Only set for change and flat. */
  previousText?: string;
};

const NO_CHANGE: PeriodChange = {
  kind: "none",
  text: "",
  direction: null,
  explanation: "",
  note: null,
};

type ChangeCounts = {
  /** Approved recaps behind each side. */
  currentCount: number;
  previousCount: number;
  /** "the prior 30 days", "last month". */
  priorLabel?: string;
};

function hiddenChange(note: string): PeriodChange {
  return { kind: "hidden", text: "", direction: null, explanation: note, note };
}

function thinChange(
  currentCount: number,
  previousCount: number,
  priorLabel: string,
): PeriodChange | null {
  const thinPrior = previousCount < MIN_COMPARE_RECAPS;
  if (!thinPrior && currentCount >= MIN_COMPARE_RECAPS) return null;
  const side = thinPrior ? priorLabel : "this period";
  const count = thinPrior ? previousCount : currentCount;
  return hiddenChange(
    `No change shown: ${side} had ${count.toLocaleString("en-US")} approved recap${
      count === 1 ? "" : "s"
    }. A comparison needs at least ${MIN_COMPARE_RECAPS}.`,
  );
}

/** Change in a total. */
export function percentChange({
  current,
  previous,
  currentCount,
  previousCount,
  priorLabel = "the prior period",
}: ChangeCounts & {
  current: number | null | undefined;
  previous: number | null | undefined;
}): PeriodChange {
  if (current == null || previous == null || (!current && !previous)) {
    return NO_CHANGE;
  }
  if (!previousCount) {
    const note = `No approved recaps in ${priorLabel}, so there is nothing to compare.`;
    return { kind: "new", text: "New", direction: null, explanation: note, note };
  }
  const thin = thinChange(currentCount, previousCount, priorLabel);
  if (thin) return thin;
  if (!previous) return hiddenChange(`No change shown: 0 in ${priorLabel}.`);

  const pct = ((current - previous) / previous) * 100;
  const from = previous.toLocaleString("en-US", { maximumFractionDigits: 1 });
  if (Math.abs(pct) < 0.5) {
    return {
      kind: "flat",
      text: "No change",
      direction: null,
      explanation: `About the same as ${from} in ${priorLabel}`,
      note: null,
      previousText: from,
    };
  }
  const direction = pct > 0 ? "up" : "down";
  if (Math.abs(pct) > ABSURD_PCT_THRESHOLD) {
    return {
      kind: "large",
      text: `Up from ${from}`,
      direction,
      explanation: `Up from ${from} in ${priorLabel}`,
      note: null,
    };
  }
  const rounded = Math.round(Math.abs(pct));
  return {
    kind: "change",
    text: `${pct > 0 ? "+" : "-"}${rounded}%`,
    direction,
    explanation: `${pct > 0 ? "Up" : "Down"} ${rounded}% from ${from} in ${priorLabel}`,
    note: null,
    previousText: from,
  };
}

/** Change in a rate, in percentage points. Never "New" and never a percent. */
export function pointChange({
  current,
  previous,
  currentCount,
  previousCount,
  currentBase,
  previousBase,
  priorLabel = "the prior period",
}: ChangeCounts & {
  current: number | null | undefined;
  previous: number | null | undefined;
  /** What each rate divides by, when it is known. */
  currentBase?: number | null;
  previousBase?: number | null;
}): PeriodChange {
  if (current == null || previous == null) return NO_CHANGE;
  const thin = thinChange(currentCount, previousCount, priorLabel);
  if (thin) return thin;
  for (const [side, base] of [
    [priorLabel, previousBase],
    ["this period", currentBase],
  ] as const) {
    if (base != null && base < POINTS_MIN_BASE) {
      return hiddenChange(
        `No change shown: the rate for ${side} rests on ${base.toLocaleString(
          "en-US",
        )} people or samples. A comparison needs at least ${POINTS_MIN_BASE}.`,
      );
    }
  }
  const points = Math.round((current - previous) * 10) / 10;
  const previousText = `${previous.toFixed(1)}%`;
  if (Math.abs(points) < 0.2) {
    return {
      kind: "flat",
      text: "No change",
      direction: null,
      explanation: `About the same as ${previousText} in ${priorLabel}`,
      note: null,
      previousText,
    };
  }
  const size = Math.abs(points).toFixed(1);
  return {
    kind: "change",
    text: `${points > 0 ? "+" : "-"}${size} pts`,
    direction: points > 0 ? "up" : "down",
    explanation: `${points > 0 ? "Up" : "Down"} ${size} points from ${previousText} in ${priorLabel}`,
    note: null,
    previousText,
  };
}

export type ChangeBadge = {
  direction: "up" | "down" | "flat";
  label: string;
  explanation: string;
};

/** What a badge shows for a change, or null when there is nothing to show. */
export const changeBadge = (change: PeriodChange): ChangeBadge | null =>
  change.text
    ? {
        direction: change.direction ?? "flat",
        label: change.text,
        explanation: change.explanation,
      }
    : null;

/** Why changes are missing, said once for a group of figures. */
export const hiddenChangeNote = (
  changes: ReadonlyArray<PeriodChange | null | undefined>,
): string | null =>
  changes.find((change) => change?.kind === "hidden")?.note ?? null;

/**
 * The same badge for a change the API already worked out and checked. The API
 * sends null when there are too few recaps to compare.
 */
export function givenChangeBadge(
  value: number | null | undefined,
  unit: "percent" | "points",
  priorLabel = "the prior period",
): ChangeBadge | null {
  if (value == null || !Number.isFinite(value)) return null;
  const size = Math.abs(value);
  if (size < (unit === "percent" ? 0.5 : 0.2)) {
    return {
      direction: "flat",
      label: "No change",
      explanation: `About the same as ${priorLabel}`,
    };
  }
  const up = value > 0;
  const shown = unit === "percent" ? String(Math.round(size)) : size.toFixed(1);
  return {
    direction: up ? "up" : "down",
    label: `${up ? "+" : "-"}${shown}${unit === "percent" ? "%" : " pts"}`,
    explanation: `${up ? "Up" : "Down"} ${shown}${unit === "percent" ? "%" : " points"} from ${priorLabel}`,
  };
}
