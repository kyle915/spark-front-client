export type ProgramSharePayload = {
  brand: string;
  generatedAt: string;
  totals: {
    activations: number;
    events: number;
    consumersReached: number;
    samplesDistributed: number;
    productsSold: number;
    states: number;
  };
  /** `activations` counts approved recaps, `events` the events they came from. */
  markets: { state: string; activations: number; events?: number }[];
  photos: { url: string; caption: string }[];
};

export type ProgramStat = { label: string; value: string };

const fmt = (n: number) => n.toLocaleString("en-US");

/** Headline tiles. A figure the program never recorded is left out rather
 *  than shown as 0. */
export const programStats = (t: ProgramSharePayload["totals"]): ProgramStat[] => {
  const out: ProgramStat[] = [];
  const add = (label: string, n: number) => {
    if (Number.isFinite(n) && n > 0) out.push({ label, value: fmt(n) });
  };
  add(t.events === 1 ? "Event" : "Events", t.events);
  add("Consumers reached", t.consumersReached);
  add("Samples handed out", t.samplesDistributed);
  add("Products sold", t.productsSold);
  add(t.states === 1 ? "State" : "States", t.states);
  return out;
};

/**
 * One count per state, biggest first: events, or approved recaps when the
 * page's data has no event counts. `total` is what each state's share is of.
 */
export function programMarketCounts(data: Pick<ProgramSharePayload, "totals" | "markets">) {
  const byEvents = data.markets.every((m) => typeof m.events === "number");
  const markets = data.markets.map((m) => ({
    state: m.state,
    count: byEvents ? (m.events ?? 0) : m.activations,
    recaps: m.activations,
  }));
  const headline = byEvents ? data.totals.events : data.totals.activations;
  return {
    unit: byEvents ? ("events" as const) : ("approved recaps" as const),
    markets,
    total: Math.max(1, headline || markets.reduce((sum, m) => sum + m.count, 0)),
  };
}

export const programLinkUrl = (origin: string, token: string): string =>
  `${origin.replace(/\/$/, "")}/program/${encodeURIComponent(token)}`;


const shortDate = (iso: string): string => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? ""
    : d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
};

/** "Opened 12 times, last Nov 9, 2026 · Works until Dec 10, 2026" */
export const shareStatusLine = (s: {
  views: number;
  lastViewedAt: string | null;
  expiresAt: string | null;
}): string => {
  const parts: string[] = [];
  if (s.views > 0) {
    const last = s.lastViewedAt ? shortDate(s.lastViewedAt) : "";
    parts.push(
      `Opened ${s.views.toLocaleString("en-US")} time${s.views === 1 ? "" : "s"}` +
        (last ? `, last ${last}` : ""),
    );
  } else {
    parts.push("Not opened yet");
  }
  const until = s.expiresAt ? shortDate(s.expiresAt) : "";
  parts.push(until ? `Works until ${until}` : "No end date");
  return parts.join(" · ");
};
