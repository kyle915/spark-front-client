import { useCallback, useEffect, useState } from "react";
import { executeAuthenticatedGraphQL } from "@/api/relay/environment";
import { periodEnd } from "./weekCoverage";
import type { StageUnit } from "./weeklyStageSeries";

/** A dated note on the weekly chart. Ignite staff write them; the brand reads them. */
export interface ChartNote {
  id: string;
  date: string;
  kind: string;
  text: string;
}

export const NOTE_KINDS = [
  { value: "launch", label: "Launch" },
  { value: "price_change", label: "Price change" },
  { value: "other", label: "Other" },
] as const;

export const NOTE_MAX = 80;

const NOTES_GQL = `
  query ChartNotes($tenantId: ID!, $startDate: String!, $endDate: String!) {
    chartNotes(tenantId: $tenantId, startDate: $startDate, endDate: $endDate) { id date kind text }
  }
`;
const ADD_GQL = `
  mutation AddChartNote($tenantId: ID!, $date: String!, $kind: String!, $text: String!) {
    addChartNote(tenantId: $tenantId, date: $date, kind: $kind, text: $text) { success message }
  }
`;
const REMOVE_GQL = `
  mutation RemoveChartNote($id: ID!) { removeChartNote(id: $id) { success message } }
`;

/** Notes dated inside the week or month starting at `weekStart` (YYYY-MM-DD). */
export function notesInWeek(
  notes: readonly ChartNote[],
  weekStart: string,
  unit: StageUnit = "week",
): ChartNote[] {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(weekStart)) return [];
  const weekEnd = periodEnd(weekStart, unit);
  return notes.filter((n) => n.date >= weekStart && n.date <= weekEnd);
}

/** "Launch: Peach 12-pack, Dec 3" */
export function noteLabel({ date, kind, text }: ChartNote): string {
  const day = new Date(`${date}T00:00:00Z`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
  const type = NOTE_KINDS.find((k) => k.value === kind && k.value !== "other")?.label;
  return `${type ? `${type}: ` : ""}${text}, ${day}`;
}

type Reply = { success: boolean; message: string } | null | undefined;

export interface ChartNotes {
  notes: readonly ChartNote[];
  /** Resolves to an error to show, or null when it saved. */
  add: (note: Omit<ChartNote, "id">) => Promise<string | null>;
  remove: (id: string) => Promise<string | null>;
}

const NONE: readonly ChartNote[] = [];
const FAILED = "That did not save. Try again.";

export function useChartNotes(
  tenantId: string,
  weeks: ReadonlyArray<{ weekStart: string }>,
  unit: StageUnit = "week",
): ChartNotes {
  const first = weeks[0]?.weekStart ?? "";
  const lastStart = weeks[weeks.length - 1]?.weekStart ?? "";
  const last = lastStart ? periodEnd(lastStart, unit) : "";
  const scope = `${tenantId}|${first}|${last}`;
  const [loaded, setLoaded] = useState<{ scope: string; notes: ChartNote[] } | null>(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    if (!tenantId || !first || !last) return;
    let active = true;
    executeAuthenticatedGraphQL<{ chartNotes?: ChartNote[] | null }>(
      NOTES_GQL,
      { tenantId, startDate: first, endDate: last },
      { operationKind: "query", bypassCache: version > 0 },
    )
      // The chart stands on its own, so a failed load only leaves the notes off.
      .then((res) => active && setLoaded({ scope, notes: res.data?.chartNotes ?? [] }))
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [tenantId, first, last, scope, version]);

  const send = useCallback(
    async (query: string, variables: Record<string, string>, field: string) => {
      try {
        const res = await executeAuthenticatedGraphQL<Record<string, Reply>>(query, variables, {
          operationKind: "mutation",
        });
        const reply = res.data?.[field];
        if (!reply?.success) return reply?.message || FAILED;
        setVersion((v) => v + 1);
        return null;
      } catch {
        return FAILED;
      }
    },
    [],
  );

  return {
    notes: loaded?.scope === scope ? loaded.notes : NONE,
    add: useCallback(
      (note) => send(ADD_GQL, { tenantId, ...note }, "addChartNote"),
      [send, tenantId],
    ),
    remove: useCallback((id) => send(REMOVE_GQL, { id }, "removeChartNote"), [send]),
  };
}
