/**
 * The rows of the staff "What to do next" card, worked out from the store
 * findings, the things that stand out and the insights. No React in here, so
 * the order, the merging and the actions are tested on their own.
 */
import type { TenantCalloutsQuery$data } from "@api/queries/__generated__/TenantCalloutsQuery.graphql";
import type { TenantInsightsQuery$data } from "@api/queries/__generated__/TenantInsightsQuery.graphql";
import type { TenantStoreInsightsQuery$data } from "@api/queries/__generated__/TenantStoreInsightsQuery.graphql";
import { formatFriendlyDateRange } from "@/components/charts/programPerformanceHelpers";
import { calloutRecapsHref, WAITING_REVIEW_KIND } from "@/lib/dashboardExplain";
import { groupRecommendations, insightLabel } from "@/lib/storeInsights";
import { storeActionLabel, type StoreActionTypeKind } from "@/pilot/pilotHelpers";
import { US_STATES } from "@/shared/usStateList";
import { extractRetailerBannerName } from "@/store/buyerPackStore";

type StoreInsights = NonNullable<TenantStoreInsightsQuery$data["tenantStoreInsights"]>;
export type StoreRecommendation = StoreInsights["recommendations"][number];
type Alert = StoreInsights["alerts"][number];
type Callout = TenantCalloutsQuery$data["tenantCallouts"][number];
type Insights = TenantInsightsQuery$data["tenantInsights"];

/** The order of the list, always the same: this is not a score. */
const GROUPS = ["stock_or_price", "fix", "go_back", "unusual", "other"] as const;
type Group = (typeof GROUPS)[number];

export type StepAction =
  | { kind: "link"; label: string; to: string }
  /** A section of this same page. */
  | { kind: "section"; label: string; hash: string }
  /** Opens the form that records a decision about the store. */
  | { kind: "decide"; label: string; decision: StoreActionTypeKind }
  | { kind: "store"; label: string; store: string }
  | { kind: "pack"; label: string; retailer: string; startDate: string; endDate: string };

/** The figures behind a row, shown in its menu. */
export interface StepEvidence {
  text?: string;
  dates?: string;
  numbers: { label: string; value: string }[];
}

export interface NextStep {
  id: string;
  group: Group;
  subject: string;
  /** Set when the subject is one store with a page of its own. */
  store: string | null;
  label: string;
  text: string;
  /** The dates the sentence covers. */
  dates: string;
  /** Last of those dates, for newest first. */
  end: string;
  draft: boolean;
  recommendation: StoreRecommendation | null;
  evidence: StepEvidence[];
  main: StepAction;
  more: StepAction[];
}

const REVIEW: StepAction = {
  kind: "link",
  label: "Review",
  to: "/weekly-summaries?view=insights",
};

const FINDING_GROUP: Record<string, Group> = {
  no_product_week: "stock_or_price",
  repeat_no_product: "stock_or_price",
  market_stock_runway: "stock_or_price",
  msrp_price_drift: "stock_or_price",
  low_sales: "fix",
  top_store: "go_back",
};

const CALLOUT_GROUP: Record<string, Group> = {
  store_below_average: "fix",
  store_above_average: "go_back",
};

const CALLOUT_LABEL: Record<string, string> = {
  store_below_average: "Below average",
  store_above_average: "Above average",
  state_quiet: "No recent recaps",
  [WAITING_REVIEW_KIND]: "Waiting for review",
  product_no_sales: "Low product sales",
  week_drop: "Fewer people sampled",
};

/** Findings and callouts that say the same thing about a store. */
const REASON: Record<string, string> = {
  low_sales: "low",
  store_below_average: "low",
  top_store: "high",
  store_above_average: "high",
};

/** How many days, up to its last date, a finding looks back over. The rest are a state on that date. */
const LOOK_BACK_DAYS: Record<string, number> = {
  top_store: 90,
  low_sales: 90,
  repeat_no_product: 30,
  conversion_drop: 28,
  chain_conversion_drop: 28,
};

const sameName = (a: string, b: string) =>
  a.trim().replace(/\s+/g, " ").toLowerCase() === b.trim().replace(/\s+/g, " ").toLowerCase();

const daysBefore = (ymd: string, days: number): string => {
  const day = new Date(`${ymd}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() - days);
  return day.toISOString().slice(0, 10);
};

function findingWindow(f: { code: string; periodStart: string; periodEnd: string }) {
  const days = LOOK_BACK_DAYS[f.code];
  if (days) return { startDate: daysBefore(f.periodEnd, days - 1), endDate: f.periodEnd };
  if (f.code === "no_product_week") return { startDate: f.periodStart, endDate: f.periodEnd };
  return null;
}

const recaps = (
  link: Parameters<typeof calloutRecapsHref>[0],
  kind?: string,
): StepAction => ({
  kind: "link",
  label: kind === WAITING_REVIEW_KIND ? "Review the recaps" : "See the recaps",
  to: calloutRecapsHref(link, kind),
});

const scheduleDemo = (store?: string | null): StepAction => ({
  kind: "link",
  label: "Schedule demo",
  to: store ? `/requests/create?venue=${encodeURIComponent(store)}` : "/requests/create",
});

const planOnMap = (state?: string | null): StepAction => ({
  kind: "link",
  label: state ? `Plan ${state} wave on map` : "Plan wave on map",
  to: state ? `/account-map?state=${encodeURIComponent(state)}` : "/account-map",
});

const openStore = (store: string): StepAction => ({ kind: "store", label: "Open store", store });

/** What a finding about the program, not one store, leads to. */
function programAction(
  { code, scopeKey, subject }: { code: string; scopeKey: string; subject: string },
  dates: { startDate: string; endDate: string } | null,
): StepAction {
  switch (code) {
    case "market_stock_runway":
      return { kind: "link", label: "Check stock", to: "/inventory" };
    case "rebate_budget_cap":
      return { kind: "link", label: "See rebates", to: "/reports/rebates" };
    case "goal_plan_off_pace":
      return scopeKey.startsWith("plan:")
        ? { kind: "link", label: "See plans", to: "/plans" }
        : { kind: "section", label: "See results", hash: "#performance" };
    case "store_fatigue_rebook":
      return { kind: "section", label: "See repeat visits", hash: "#report-cohorts" };
    case "sku_retailer_mismatch":
      return { kind: "section", label: "See products", hash: "#report-products" };
    case "chain_conversion_drop":
      return recaps({ store: subject, ...dates });
    default:
      return dates ? recaps(dates) : REVIEW;
  }
}

function recommendationActions(
  item: StoreRecommendation,
  store: string,
  dates: { startDate: string; endDate: string },
): StepAction[] {
  if (item.currentActionType) {
    const decided = storeActionLabel(item.currentActionType as StoreActionTypeKind);
    return [
      { kind: "link", label: `${decided}: ${item.currentActionStatus}`, to: "/buyer-report" },
      openStore(store),
    ];
  }
  const rebook: StepAction = { kind: "decide", label: "Rebook", decision: "rebook" };
  const check: StepAction = {
    kind: "decide",
    label: item.code === "low_sales" ? "Store check" : "Restock check",
    decision: "restock",
  };
  const hold: StepAction = { kind: "decide", label: "Hold", decision: "hold" };
  const retailer = extractRetailerBannerName(store);
  return [
    ...(item.code === "top_store" ? [rebook, check] : [check, rebook]),
    hold,
    scheduleDemo(store),
    ...(retailer
      ? [{ kind: "pack" as const, label: "Build buyer pack", retailer, ...dates }]
      : []),
    openStore(store),
  ];
}

function findingStep(item: StoreRecommendation | Alert): NextStep {
  const isStore = item.scopeKey.startsWith("store:") && Boolean(item.subject.trim());
  const store = isStore ? item.subject.trim() : null;
  const dates = findingWindow(item);
  const recommendation = "eligibleStores" in item ? item : null;
  const label = insightLabel(item.code);

  let actions: StepAction[];
  if (item.isDraft) actions = [REVIEW, ...(store ? [openStore(store)] : [])];
  else if (recommendation && store && dates)
    actions = recommendationActions(recommendation, store, dates);
  else if (store) actions = [openStore(store), recaps({ store })];
  else actions = [programAction(item, dates)];

  const numbers = [
    ...(item.visitCount != null ? [{ label: "Visits", value: String(item.visitCount) }] : []),
    ...(recommendation?.supportedCost && Number(recommendation.supportedCost) > 0
      ? [{ label: "Supported cost", value: `$${recommendation.supportedCost}` }]
      : []),
    ...(recommendation?.adjustedPosUnits != null
      ? [{ label: "Adjusted register units", value: String(recommendation.adjustedPosUnits) }]
      : []),
  ];
  return {
    id: `finding:${item.id}`,
    group: FINDING_GROUP[item.code] ?? "unusual",
    subject:
      item.code === "store_fatigue_rebook"
        ? "Repeat visits"
        : item.subject.trim().replace(/^(Rebate Cap|Plan Pacing) · /, "") || label,
    store,
    label,
    text: item.text,
    dates: dates
      ? formatFriendlyDateRange(dates.startDate, dates.endDate)
      : `As of ${formatFriendlyDateRange(item.periodEnd, item.periodEnd)}`,
    end: item.periodEnd,
    draft: item.isDraft,
    recommendation,
    evidence: numbers.length > 0 ? [{ numbers }] : [],
    main: actions[0],
    more: actions.slice(1),
  };
}

function calloutStep(c: Callout): NextStep {
  const store = c.link.store?.trim() || null;
  const state = c.link.state?.trim() || null;
  const label = CALLOUT_LABEL[c.kind] ?? "Stands out";
  const see = recaps(c.link, c.kind);
  const map = planOnMap(state);
  const demo = scheduleDemo(store);
  const actions =
    c.kind === "store_above_average"
      ? [demo, see, map]
      : c.kind === "state_quiet"
        ? [map, see, demo]
        : [see, map, demo];
  return {
    id: `callout:${c.key}`,
    group: CALLOUT_GROUP[c.kind] ?? "unusual",
    subject: store ?? (US_STATES.find((s) => s.code === state)?.name || state || label),
    store,
    label,
    text: c.text,
    dates: formatFriendlyDateRange(c.link.startDate ?? "", c.link.endDate ?? ""),
    end: c.link.endDate ?? "",
    draft: false,
    recommendation: null,
    evidence: c.numbers.length > 0 ? [{ numbers: c.numbers.map((n) => ({ ...n })) }] : [],
    main: actions[0],
    more: [...actions.slice(1), ...(store ? [openStore(store)] : [])],
  };
}

function insightSteps(insights: Insights): NextStep[] {
  const [start = "", end = ""] = (insights.scopeLabel ?? "").split(" → ");
  const dated = /^\d{4}-\d{2}-\d{2}$/.test(start) && /^\d{4}-\d{2}-\d{2}$/.test(end);
  return insights.items
    .filter((item) => item.metric !== "0")
    .map((item, i) => ({
      id: `insight:${item.key ?? i}`,
      group: "other",
      subject: item.metric ? `${item.title}: ${item.metric}` : item.title,
      store: null,
      label: "Insight",
      text: item.detail,
      dates: dated ? formatFriendlyDateRange(start, end) : "All results so far",
      end: dated ? end : "",
      draft: false,
      recommendation: null,
      evidence: [],
      main: { kind: "section", label: "See all numbers", hash: "#report-totals" },
      more: [],
    }));
}

const sameAction = (a: StepAction, b: StepAction) => a.kind === b.kind && a.label === b.label;

/** Adds what a second source says about the same store and reason to the first one's row. */
function merge(step: NextStep, other: NextStep): NextStep {
  const known = [step.main, ...step.more];
  return {
    ...step,
    end: step.end > other.end ? step.end : other.end,
    evidence: [
      ...step.evidence,
      { text: other.text, dates: other.dates, numbers: other.evidence.flatMap((e) => e.numbers) },
    ],
    more: [
      ...step.more,
      ...[other.main, ...other.more].filter((a) => !known.some((b) => sameAction(a, b))),
    ],
  };
}

export interface StepSources {
  insights?: StoreInsights | null;
  callouts?: readonly Callout[] | null;
  tiles?: Insights | null;
}

/** Every row, in order: group first, then newest, then the order its source gave. */
export function nextSteps({ insights, callouts, tiles }: StepSources): NextStep[] {
  const steps = (insights?.recommendations ?? []).map(findingStep);
  const join = (other: NextStep, matches: (step: NextStep) => boolean) => {
    const at = steps.findIndex(matches);
    if (at < 0) steps.push(other);
    else steps[at] = merge(steps[at], other);
  };
  for (const alert of insights?.alerts ?? []) {
    // Last week's list of stores with no product is this store alone.
    join(
      findingStep(alert),
      (step) =>
        alert.code === "no_product_week" &&
        /\b1 store\b/.test(alert.text) &&
        step.recommendation?.code === "repeat_no_product" &&
        alert.text.toLowerCase().includes(step.subject.toLowerCase()),
    );
  }
  for (const callout of callouts ?? []) {
    join(
      calloutStep(callout),
      (step) =>
        Boolean(REASON[callout.kind]) &&
        REASON[step.recommendation?.code ?? ""] === REASON[callout.kind] &&
        sameName(step.subject, callout.link.store ?? ""),
    );
  }
  if (tiles) steps.push(...insightSteps(tiles));
  return steps
    .map((step, index) => ({ step, index }))
    .sort(
      (a, b) =>
        GROUPS.indexOf(a.step.group) - GROUPS.indexOf(b.step.group) ||
        b.step.end.localeCompare(a.step.end) ||
        a.index - b.index,
    )
    .map(({ step }) => step);
}

/** Every published "go back" store as one wave on the map, or null when there is none. */
export function goBackWave(
  recommendations: readonly StoreRecommendation[],
): { count: number; href: string } | null {
  const stores = new Map<string, string>();
  for (const item of groupRecommendations(recommendations).goBack) {
    if (item.isDraft) continue;
    const scope = item.scopeKey.replace(/^store:/, "");
    const eligible = item.eligibleStores.length
      ? item.eligibleStores
      : /^[se]\d{1,18}$/.test(scope)
        ? [{ storeKey: scope, storeLabel: item.subject }]
        : [];
    for (const { storeKey, storeLabel } of eligible) {
      const key = storeKey.trim();
      if (key && !stores.has(key)) stores.set(key, (storeLabel || item.subject).trim());
    }
  }
  if (stores.size === 0) return null;
  const params = new URLSearchParams({ wave: "1", waveStores: [...stores.keys()].join(",") });
  const names = [...stores.values()].filter(Boolean);
  if (names.length > 0) params.set("waveNames", names.join("|"));
  return { count: stores.size, href: `/account-map?${params.toString()}` };
}
