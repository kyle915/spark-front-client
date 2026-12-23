import type { Page } from "@playwright/test";
import { withCountFields } from "./countFields";

/**
 * A made-up brand whose retailers can be combined, separated and undone, with
 * the same answers the server gives. The dashboard's results and the Edit
 * retailer panel read the same rows, so a save shows in both.
 */

type Vars = Record<string, unknown>;
type Typed = { name: string; spellings?: string[]; events: number; movesWith?: string };
export type MadeUpStore = {
  /** The row these names make on their own. */
  chain: string;
  sampledPerEvent: number;
  typed: Typed[];
  venue?: boolean;
};
type Alias = { uuid: string; name: string; to: string; batch: string };

/** Answers for a page that only opens the panel, with one retailer to choose. */
export const RETAILER_NAMES_QUERIES: Record<string, (vars: Vars) => Record<string, unknown>> = {
  RetailerNamesQuery: ({ retailer }) => ({
    retailerNames: {
      retailer: retailer ?? "",
      events: retailer ? 2 : 0,
      recaps: retailer ? 2 : 0,
      movesAsOne: false,
      typedNames: retailer
        ? [{ name: retailer, spellings: [retailer], events: 2, recaps: 2, movesWith: "" }]
        : [],
      combined: [],
      retailers: [{ name: "Total Wine & More", events: 9, recaps: 9 }],
    },
  }),
  CombineRetailerNamesMutation: ({ retailer, canonicalName }) => ({
    combineRetailerNames: {
      ok: true,
      message: `${retailer} now counts under ${canonicalName}.`,
      needsConfirm: false,
      retailer: canonicalName,
      undoId: "made-up-undo",
    },
  }),
  UndoRetailerNamesMutation: () => ({
    undoRetailerNames: {
      ok: true,
      message: "Undone. Reports show the names as they were before.",
    },
  }),
  StoreNameSuggestionsQuery: () => ({
    storeNameSuggestions: { maxGroupSize: 8, groups: [], accepted: [] },
  }),
};

export const BRAND: MadeUpStore[] = [
  {
    chain: "Total Wine & More",
    sampledPerEvent: 72,
    typed: [{ name: "Total Wine & More", events: 9 }],
  },
  { chain: "H-E-B", sampledPerEvent: 61, typed: [{ name: "H-E-B", events: 6 }] },
  {
    chain: "Hill Country Market",
    sampledPerEvent: 44,
    typed: [
      { name: "Hill Country Market", events: 4, spellings: ["Hill Country Market", "HILL COUNTRY MARKET"] },
      { name: "Hill Country Mkt", events: 1 },
    ],
  },
  {
    chain: "Riverside Pavilion",
    sampledPerEvent: 90,
    venue: true,
    typed: [{ name: "Riverside Pavilion", events: 2 }],
  },
  { chain: "Total Vine", sampledPerEvent: 38, typed: [{ name: "Total Vine", events: 2 }] },
  { chain: "Spec's", sampledPerEvent: 30, typed: [{ name: "Spec's", events: 1 }] },
];

const KNOWN_CHAINS = ["Total Wine & More", "H-E-B", "Spec's"];
const events = (n: number) => `${n} event${n === 1 ? "" : "s"}`;
const letters = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, "");

/** Shared two-letter pieces: enough to put the closest spelling first. */
function closeness(a: string, b: string): number {
  const pairs = (text: string) =>
    new Set(Array.from({ length: Math.max(0, text.length - 1) }, (_, i) => text.slice(i, i + 2)));
  const [x, y] = [pairs(letters(a)), pairs(letters(b))];
  return (2 * [...x].filter((p) => y.has(p)).length) / (x.size + y.size || 1);
}

export async function installRetailerNames(
  page: Page,
  options: {
    stores?: MadeUpStore[];
    /** How long a save takes. */
    saveMs?: number;
    /** For this long after a save the results still have the old names. */
    lateMs?: number;
  } = {},
) {
  const stores = options.stores ?? BRAND;
  const state = {
    aliases: [] as Alias[],
    /** What a copy of the server that has not caught up still shows. */
    before: [] as Alias[],
    lateUntil: 0,
    failNames: false,
    failSave: false,
    failResults: false,
    saves: [] as Vars[],
    undone: [] as string[],
    separated: [] as string[],
  };
  let made = 0;

  const rows = (aliases: Alias[]) => {
    const byName = new Map<
      string,
      { name: string; events: number; sampled: number; venue: boolean; typed: Typed[] }
    >();
    for (const store of stores) {
      for (const typed of store.typed) {
        const name = aliases.find((a) => a.name === typed.name)?.to ?? store.chain;
        const row = byName.get(name) ?? { name, events: 0, sampled: 0, venue: false, typed: [] };
        row.events += typed.events;
        row.sampled += typed.events * store.sampledPerEvent;
        row.venue ||= Boolean(store.venue);
        row.typed.push(typed);
        byName.set(name, row);
      }
    }
    return [...byName.values()].sort((a, b) => b.sampled - a.sampled);
  };

  const names = (retailer: string | null) => {
    const all = rows(state.aliases).filter((r) => !r.venue);
    const row = all.find((r) => r.name === retailer);
    const others = all
      .filter((r) => r !== row)
      .map((r) => ({ name: r.name, events: r.events, recaps: r.events }));
    others.sort((a, b) =>
      row ? closeness(b.name, row.name) - closeness(a.name, row.name) : b.events - a.events,
    );
    const combined = state.aliases.filter((a) => row && a.to === row.name);
    return {
      retailer: row?.name ?? "",
      events: row?.events ?? 0,
      recaps: row?.events ?? 0,
      movesAsOne: false,
      typedNames: (row?.typed ?? []).map((t) => ({
        name: t.name,
        spellings: t.spellings ?? [t.name],
        events: t.events,
        recaps: t.events,
        movesWith: t.movesWith ?? "",
      })),
      combined: combined.map((a) => {
        const typed = row?.typed.find((t) => t.name === a.name);
        return {
          uuid: a.uuid,
          name: a.name,
          canonicalName: a.to,
          events: typed?.events ?? 0,
          recaps: typed?.events ?? 0,
        };
      }),
      retailers: others,
    };
  };

  const answer = (over: Record<string, unknown>) => ({
    ok: false,
    message: "",
    needsConfirm: false,
    retailer: "",
    undoId: "",
    ...over,
  });

  const combine = (vars: Vars) => {
    state.saves.push(vars);
    const retailer = String(vars.retailer);
    const to = String(vars.canonicalName);
    const all = rows(state.aliases);
    const row = all.find((r) => r.name === retailer);
    if (!row) {
      return answer({
        message: `${retailer} is not a retailer of its own any more. Open this again to see the latest names.`,
      });
    }
    if (letters(to) === "store") {
      return answer({ message: "“Store” is not a store name. Enter the retailer's name." });
    }
    const target = all.find((r) => r.name === to);
    const chosen = Array.isArray(vars.names) ? (vars.names as string[]) : null;
    const moving = row.typed.filter((t) => !chosen || chosen.includes(t.name));
    const count = moving.reduce((sum, t) => sum + t.events, 0);
    const known = KNOWN_CHAINS.includes(retailer);
    if (!vars.confirm && target && (known || count > target.events)) {
      const lead = known ? `${retailer} is a well-known chain. It` : retailer;
      return answer({
        needsConfirm: true,
        message: `${lead} covers ${events(count)} and ${to} covers ${events(target.events)}. Count ${retailer} under ${to} anyway?`,
      });
    }
    state.before = state.aliases;
    state.lateUntil = Date.now() + (options.lateMs ?? 0);
    const batch = `undo-${(made += 1)}`;
    const moved = new Set(moving.map((t) => t.name));
    state.aliases = [
      ...state.aliases.filter((a) => !moved.has(a.name)),
      ...[...moved].map((name) => ({ uuid: `alias-${(made += 1)}`, name, to, batch })),
    ];
    const what = chosen ? `What you chose from ${retailer}` : retailer;
    return answer({
      ok: true,
      message: target ? `${what} now counts under ${to}.` : `${what} now shows as ${to}.`,
      retailer: to,
      undoId: batch,
    });
  };

  const results = () => {
    const all = rows(Date.now() < state.lateUntil ? state.before : state.aliases);
    const recaps = all.reduce((sum, r) => sum + r.events, 0);
    const total = all.reduce((sum, r) => sum + r.sampled, 0);
    const shown = all.map((r) => ({
      label: r.name,
      kind: r.venue ? "venue" : "named",
      consumers: r.sampled,
      recaps: r.events,
    }));
    const weekStart = new Date(Date.now() - 7 * 86_400_000).toISOString().slice(0, 10);
    const breakdown = {
      total,
      recaps,
      byWeek: [{ weekStart, consumers: total, recaps }],
      byStore: shown,
      byRetailer: shown,
      byState: [{ label: "TX", kind: "named", consumers: total, recaps }],
    };
    const metrics = {
      totalEvents: recaps,
      consumersSampled: total,
      brandAwareness: 0,
      purchaseIntent: 0,
      brandAwarenessBase: 0,
      purchaseIntentBase: 0,
    };
    return withCountFields({
      currentBreakdown: breakdown,
      tenantConsumerBreakdown: breakdown,
      priorBreakdown: { total: 0, recaps: 0, byWeek: [], byStore: [] },
      tenantConversionKpis: {
        sold: 0,
        engagements: 0,
        pct: null,
        previousSold: 0,
        previousEngagements: 0,
        previousPct: null,
        recaps,
        previousRecaps: 0,
      },
      tenantChannelSplit: null,
      // The rest of the report's overview, which has nothing about names.
      eventDashboard: { metrics, performanceInsights: null },
      priorDashboard: { metrics, performanceInsights: null },
      tenantSkuPulse: null,
      tenantRequestsRollup: null,
      tenantPhotoGallery: { total: 0, photos: [] },
    });
  };

  await page.route(/graphql$/, async (route) => {
    let body: { query?: string; variables?: Vars } | null = null;
    try {
      body = route.request().postDataJSON() as typeof body;
    } catch {
      // Not a question to the server; the shared answers take it.
    }
    const op = body?.query?.match(/^\s*(?:query|mutation)\s+(\w+)/)?.[1] ?? "";
    const vars = body?.variables ?? {};
    const send = (data: unknown) => route.fulfill({ json: { data } });
    const fail = (message: string) =>
      route.fulfill({ json: { data: null, errors: [{ message }] } });

    switch (op) {
      case "ClientHomeOverviewQuery":
      case "ProgramPerformanceStageQuery":
      case "ProgramReportOverviewQuery":
      case "ConsumerBreakdownQuery":
        return state.failResults ? fail("The results are away.") : send(results());
      case "RetailerNamesQuery":
        return state.failNames
          ? fail("The names are away.")
          : send({ retailerNames: names((vars.retailer as string | null) ?? null) });
      case "CombineRetailerNamesMutation": {
        const saved = state.failSave ? null : combine(vars);
        if (options.saveMs) await new Promise((done) => setTimeout(done, options.saveMs));
        return saved ? send({ combineRetailerNames: saved }) : fail("The server is away.");
      }
      case "UndoRetailerNamesMutation": {
        const id = String(vars.undoId);
        state.undone.push(id);
        state.aliases = state.aliases.filter((a) => a.batch !== id);
        return send({
          undoRetailerNames: {
            ok: true,
            message: "Undone. Reports show the names as they were before.",
          },
        });
      }
      case "UndoStoreNameAliasMutation": {
        const uuid = String(vars.aliasUuid);
        state.separated.push(uuid);
        state.aliases = state.aliases.filter((a) => a.uuid !== uuid);
        return send({ undoStoreNameAlias: { ok: true, message: "", changed: 1 } });
      }
      case "StoreNameSuggestionsQuery":
        return send({
          storeNameSuggestions: {
            maxGroupSize: 8,
            groups: [],
            accepted: state.aliases.map((a) => ({
              uuid: a.uuid,
              name: a.name,
              canonicalName: a.to,
              records: 2,
            })),
          },
        });
      default:
        return route.fallback();
    }
  });
  return state;
}
