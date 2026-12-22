export function askSparkPendingStage(elapsedMs: number, isClient = false): string {
  const noun = isClient ? "your program data" : "program data";
  if (elapsedMs < 1800) {
    return `Checking ${noun}…`;
  }
  if (elapsedMs < 4000) {
    return "Cross-checking approved recaps & KPIs…";
  }
  return "Drafting grounded answer…";
}

export function formatGroundingSummary(opts: {
  sourceCount?: number;
  scopeLabel?: string;
  thoughtSeconds?: number | null;
  hasChart?: boolean;
}): string {
  const parts: string[] = [];
  if (opts.sourceCount && opts.sourceCount > 0) {
    parts.push(
      `Grounded in ${opts.sourceCount} ${opts.sourceCount === 1 ? "source" : "sources"}`,
    );
  } else if (opts.scopeLabel) {
    parts.push(`Grounded in ${opts.scopeLabel}`);
  } else {
    parts.push("Grounded in approved program data");
  }
  if (opts.hasChart) {
    parts.push("chart verified");
  }
  if (opts.thoughtSeconds != null && opts.thoughtSeconds > 0) {
    parts.push(`${opts.thoughtSeconds}s`);
  }
  return parts.join(" · ");
}

const DAY_SPAN_RE = /^(\d{4}-\d{2}-\d{2}) to (\d{4}-\d{2}-\d{2})$/;
const WEEK_RE = /^week of (\d{4}-\d{2}-\d{2})$/;

function dayLabel(iso: string, withYear: boolean): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    ...(withYear ? { year: "numeric" } : {}),
    timeZone: "UTC",
  });
}

function spanLabel(span: string): string {
  const week = WEEK_RE.exec(span);
  if (week) return `week of ${dayLabel(week[1], true)}`;
  const days = DAY_SPAN_RE.exec(span);
  if (!days) return span;
  const [, start, end] = days;
  if (start === end) return dayLabel(start, true);
  const sameYear = start.slice(0, 4) === end.slice(0, 4);
  return `${dayLabel(start, !sameYear)} – ${dayLabel(end, true)}`;
}

/**
 * The dates the server really queried for an answer, from each source's
 * `detail` ("2026-12-01 to 2026-12-21; ..."). Null when it returned none: the
 * panel's default window is not proof of what an answer covered.
 */
export function askSparkAnswerDates(
  sources: ReadonlyArray<{ readonly tool: string; readonly detail: string }>,
): string | null {
  const labels = new Set<string>();
  for (const source of sources) {
    // A proposed wave's detail describes future shifts, not queried data.
    if (source.tool === "propose_demo_wave") continue;
    for (const part of (source.detail ?? "").split(";")) {
      const span = part.trim();
      if (span) labels.add(spanLabel(span));
    }
  }
  return labels.size > 0 ? [...labels].join("; ") : null;
}

export function askSparkAnswerBasis(
  brandName: string | null | undefined,
  dates: string | null,
): string | null {
  if (!dates) return null;
  return brandName?.trim() ? `${brandName.trim()} · ${dates}` : dates;
}
