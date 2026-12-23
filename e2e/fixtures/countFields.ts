import { chainLabel } from "../../src/shared/chainNames";

/**
 * Adds the event and approved-recap counts to mocked results, so the fixtures
 * only spell out `recaps`. In these fixtures every recap is its own event and
 * records a sampled count, so all four counts are equal.
 */
type Row = Record<string, unknown>;

const withCounts = (row: Row): Row => ({
  events: row.recaps,
  approvedRecaps: row.recaps,
  approvedEvents: row.recaps,
  ...row,
});

const rows = (value: unknown): Row[] => (Array.isArray(value) ? (value as Row[]) : []);

/** The stores added up by chain, the way the server sends its retailer rows. */
function byChain(stores: Row[]): Row[] {
  const chains = new Map<string, Row>();
  for (const store of stores) {
    const label = store.kind === "named" ? chainLabel(String(store.label)) : String(store.label);
    const row = chains.get(label) ?? { label, kind: store.kind, consumers: 0, recaps: 0 };
    chains.set(label, {
      ...row,
      consumers: Number(row.consumers) + Number(store.consumers),
      recaps: Number(row.recaps) + Number(store.recaps),
    });
  }
  return [...chains.values()];
}

/**
 * The months the server would send. Every sampled week counts in the month it
 * starts, which is close enough for a fixture.
 */
function months(weeks: Row[], adds: string[]): Row[] {
  const totals = new Map<string, Row>();
  for (const week of weeks) {
    const monthStart = `${String(week.weekStart).slice(0, 7)}-01`;
    const row = totals.get(monthStart) ?? { monthStart };
    for (const key of adds) row[key] = Number(row[key] ?? 0) + Number(week[key] ?? 0);
    totals.set(monthStart, row);
  }
  return [...totals.values()];
}

const SAMPLED = ["consumers", "recaps", "events", "approvedRecaps", "approvedEvents"];
const soldMonths = (weeks: unknown): Row[] =>
  months(rows(weeks), ["sold", "base", "recaps", "events"]).map((month) => ({
    ...month,
    pct: Number(month.base) > 0 ? (Number(month.sold) / Number(month.base)) * 100 : null,
  }));

function breakdown(value: Row): Row {
  const stores = rows(value.byStore);
  const states = rows(value.byState);
  const retailers = byChain(stores);
  const weeks = rows(value.byWeek).map(withCounts);
  return {
    storeCount: stores.length,
    stateCount: states.length,
    retailerCount: retailers.length,
    ...withCounts(value),
    byWeek: weeks,
    byMonth: months(weeks, SAMPLED),
    byStore: stores.map((s) => ({ storeKey: null, ...withCounts(s) })),
    byRetailer: rows(value.byRetailer ?? retailers).map(withCounts),
    byState: states.map(withCounts),
  };
}

const conversion = (value: Row): Row => ({
  events: value.recaps,
  previousEvents: value.previousRecaps,
  byWeek: [],
  previousByWeek: [],
  byMonth: soldMonths(value.byWeek),
  previousByMonth: soldMonths(value.previousByWeek),
  ...value,
});

const channelSplit = (value: Row): Row => ({ totalEvents: value.totalRecaps, ...value });

const FILL: Record<string, (value: Row) => Row> = {
  currentBreakdown: breakdown,
  priorBreakdown: breakdown,
  tenantConsumerBreakdown: breakdown,
  tenantConversionKpis: conversion,
  tenantChannelSplit: channelSplit,
};

export function withCountFields<T>(data: T): T {
  if (!data || typeof data !== "object") return data;
  return Object.fromEntries(
    Object.entries(data).map(([key, value]) => [
      key,
      value && FILL[key] ? FILL[key](value as Row) : value,
    ]),
  ) as T;
}
