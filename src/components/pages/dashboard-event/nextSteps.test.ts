import { describe, expect, it } from "vitest";
import { goBackWave, nextSteps, type StepSources, type StoreRecommendation } from "./nextSteps";

type Alert = NonNullable<StepSources["insights"]>["alerts"][number];
type Callout = NonNullable<StepSources["callouts"]>[number];
type Tiles = NonNullable<StepSources["tiles"]>;

const rec = (code: string, subject: string, over: Partial<StoreRecommendation> = {}) =>
  ({
    id: `${code}:${subject}`,
    kind: "recommendation",
    code,
    subject,
    text: `${subject} says ${code}.`,
    periodStart: "2026-11-30",
    periodEnd: "2026-12-01",
    isDraft: false,
    scopeKey: `store:${subject}`,
    visitCount: 4,
    comparisonPeriod: "",
    supportedCost: "920.00",
    adjustedPosUnits: 148,
    eligibleStores: [{ storeKey: `s${subject.length}`, storeLabel: subject }],
    currentActionUuid: null,
    currentActionType: null,
    currentActionStatus: null,
    currentActionOwner: null,
    currentActionProvider: null,
    ...over,
  }) as StoreRecommendation;

const alert = (code: string, over: Partial<Alert> = {}) =>
  ({
    id: code,
    kind: "alert",
    code,
    subject: "",
    text: `${code} happened.`,
    periodStart: "2026-11-23",
    periodEnd: "2026-11-29",
    isDraft: false,
    scopeKey: "brand",
    visitCount: null,
    comparisonPeriod: "",
    ...over,
  }) as Alert;

const callout = (kind: string, over: Partial<Callout> = {}) =>
  ({
    key: kind,
    kind,
    text: `${kind} stands out.`,
    numbers: [{ label: "Units sold", value: "12" }],
    link: { store: null, state: null, startDate: "2026-11-02", endDate: "2026-12-01" },
    ...over,
  }) as Callout;

const storeLink = (store: string) => ({
  store,
  state: null,
  startDate: "2026-11-02",
  endDate: "2026-12-01",
});

const tiles: Tiles = {
  generatedAt: "2026-12-01T10:00:00Z",
  scopeLabel: "2026-11-02 → 2026-12-01",
  items: [
    { title: "Units sold", detail: "701 sold.", metric: "701", sentiment: "positive", key: "sales" },
    { title: "New audience", detail: "Nobody.", metric: "0", sentiment: "neutral", key: "new" },
  ],
} as Tiles;

const labels = (step: { main: { label: string }; more: { label: string }[] }) => [
  step.main.label,
  ...step.more.map((a) => a.label),
];

describe("the order of what to do next", () => {
  it("is stock or price, fix, go back, unusual, insight, and newest first in each", () => {
    const steps = nextSteps({
      insights: {
        recommendations: [
          rec("top_store", "Best store"),
          rec("low_sales", "Weak store"),
          rec("repeat_no_product", "Empty shelf", { periodEnd: "2026-11-20" }),
        ],
        alerts: [alert("conversion_drop"), alert("no_product_week")],
      },
      callouts: [callout("week_drop"), callout("state_quiet")],
      tiles,
    });
    expect(steps.map((s) => s.id)).toEqual([
      "finding:no_product_week",
      "finding:repeat_no_product:Empty shelf",
      "finding:low_sales:Weak store",
      "finding:top_store:Best store",
      "callout:week_drop",
      "callout:state_quiet",
      "finding:conversion_drop",
      "insight:sales",
    ]);
  });

  it("is empty when no source has anything", () => {
    expect(nextSteps({})).toEqual([]);
    expect(
      nextSteps({ insights: { recommendations: [], alerts: [] }, callouts: [], tiles: null }),
    ).toEqual([]);
  });
});

describe("one row for the same store and the same reason", () => {
  it("joins a weak store both sources name, and keeps both sets of numbers and dates", () => {
    const steps = nextSteps({
      insights: { recommendations: [rec("low_sales", "Weak  Store")], alerts: [] },
      callouts: [callout("store_below_average", { link: storeLink("weak store") })],
    });
    expect(steps).toHaveLength(1);
    expect(steps[0].text).toBe("Weak  Store says low_sales.");
    expect(steps[0].evidence).toEqual([
      {
        numbers: [
          { label: "Visits", value: "4" },
          { label: "Supported cost", value: "$920.00" },
          { label: "Adjusted register units", value: "148" },
        ],
      },
      {
        text: "store_below_average stands out.",
        dates: "Nov 2 – Dec 1, 2026",
        numbers: [{ label: "Units sold", value: "12" }],
      },
    ]);
    expect(labels(steps[0])).toEqual([
      "Store check",
      "Rebook",
      "Hold",
      "Schedule demo",
      "Build buyer pack",
      "Open store",
      "See the recaps",
      "Plan wave on map",
    ]);
  });

  it("keeps two rows when the reason differs", () => {
    const steps = nextSteps({
      insights: { recommendations: [rec("low_sales", "Store A")], alerts: [] },
      callouts: [callout("store_above_average", { link: storeLink("Store A") })],
    });
    expect(steps.map((s) => s.group)).toEqual(["fix", "go_back"]);
  });

  it("joins last week's missing product to its store only when it is the one store", () => {
    const store = rec("repeat_no_product", "Kroger 12");
    const one = nextSteps({
      insights: {
        recommendations: [store],
        alerts: [
          alert("no_product_week", {
            text: "Product not found at 1 store last week: Kroger 12 (November 24).",
          }),
        ],
      },
    });
    expect(one).toHaveLength(1);
    const two = nextSteps({
      insights: {
        recommendations: [store],
        alerts: [
          alert("no_product_week", {
            text: "Product not found at 2 stores last week: Kroger 12; Kroger 9.",
          }),
        ],
      },
    });
    expect(two).toHaveLength(2);
  });
});

describe("dates", () => {
  const dates = (steps: ReturnType<typeof nextSteps>) => steps.map((s) => s.dates);

  it("are the days each finding looked back over, not the day it was worked out", () => {
    expect(
      dates(
        nextSteps({
          insights: {
            recommendations: [
              rec("repeat_no_product", "A"),
              rec("low_sales", "B"),
              rec("sku_retailer_mismatch", "C", { scopeKey: "sku:4" }),
            ],
            alerts: [alert("no_product_week"), alert("conversion_drop")],
          },
        }),
      ),
    ).toEqual([
      "Nov 2 – Dec 1, 2026",
      "Nov 23 – 29, 2026",
      "Sep 3 – Dec 1, 2026",
      "As of Dec 1, 2026",
      "Nov 2 – 29, 2026",
    ]);
  });

  it("say so when an insight covers every result", () => {
    expect(dates(nextSteps({ tiles: { ...tiles, scopeLabel: null } }))).toEqual([
      "All results so far",
    ]);
    expect(dates(nextSteps({ tiles }))).toEqual(["Nov 2 – Dec 1, 2026"]);
  });
});

describe("actions", () => {
  const only = (sources: StepSources) => nextSteps(sources)[0];
  const forRec = (item: StoreRecommendation) =>
    only({ insights: { recommendations: [item], alerts: [] } });
  const forAlert = (item: Alert) => only({ insights: { recommendations: [], alerts: [item] } });

  it("lead with a rebooking for a store to go back to", () => {
    expect(labels(forRec(rec("top_store", "Best #4")))).toEqual([
      "Rebook",
      "Restock check",
      "Hold",
      "Schedule demo",
      "Build buyer pack",
      "Open store",
    ]);
  });

  it("give the buyer pack the dates on the row", () => {
    const pack = forRec(rec("top_store", "Best #4")).more.find((a) => a.kind === "pack");
    expect(pack).toMatchObject({
      retailer: "Best",
      startDate: "2026-09-03",
      endDate: "2026-12-01",
    });
  });

  it("show the decision once one is taken", () => {
    const step = forRec(
      rec("top_store", "Best", { currentActionType: "hold", currentActionStatus: "open" }),
    );
    expect(step.main).toEqual({ kind: "link", label: "Hold store: open", to: "/buyer-report" });
    expect(labels(step)).toEqual(["Hold store: open", "Open store"]);
  });

  it("only review a draft", () => {
    const step = forRec(rec("top_store", "Best", { isDraft: true }));
    expect(step.draft).toBe(true);
    expect(labels(step)).toEqual(["Review", "Open store"]);
  });

  it("send alerts to where the problem is handled", () => {
    const to = (item: Alert) => {
      const { main } = forAlert(item);
      return main.kind === "link" ? main.to : main.kind === "section" ? main.hash : main.label;
    };
    expect(to(alert("no_product_week"))).toBe(
      "/recaps/list?status=approved&from=2026-11-23&to=2026-11-29",
    );
    expect(to(alert("market_stock_runway", { scopeKey: "market:tx:4" }))).toBe("/inventory");
    expect(to(alert("rebate_budget_cap", { scopeKey: "rebate:4" }))).toBe("/reports/rebates");
    expect(to(alert("goal_plan_off_pace", { scopeKey: "plan:4" }))).toBe("/plans");
    expect(to(alert("goal_plan_off_pace", { scopeKey: "goal:2026:units" }))).toBe("#performance");
    expect(to(alert("msrp_price_drift", { scopeKey: "store:s4", subject: "Shop" }))).toBe(
      "Open store",
    );
    expect(to(alert("chain_conversion_drop", { scopeKey: "chain:x", subject: "Kroger" }))).toBe(
      "/recaps/list?status=approved&retailer=Kroger&from=2026-11-02&to=2026-11-29",
    );
  });

  it("keep the recaps, the map and scheduling on everything that stands out", () => {
    const quiet = only({
      callouts: [callout("state_quiet", { link: { ...storeLink(""), state: "TX" } })],
    });
    expect(quiet.subject).toBe("Texas");
    expect(quiet.main).toEqual({
      kind: "link",
      label: "Plan TX wave on map",
      to: "/account-map?state=TX",
    });
    expect(labels(quiet)).toEqual(["Plan TX wave on map", "See the recaps", "Schedule demo"]);
    expect(
      labels(only({ callouts: [callout("state_waiting_review", { link: { ...storeLink(""), state: "TX" } })] })),
    ).toEqual(["Review the recaps", "Plan TX wave on map", "Schedule demo"]);
  });
});

describe("booking the go-back stores as a wave", () => {
  it("takes each published store once and never a draft or a store to fix", () => {
    const wave = goBackWave([
      rec("top_store", "Alpha", { eligibleStores: [{ storeKey: "s1", storeLabel: "Alpha" }] }),
      rec("top_store", "Alpha again", {
        eligibleStores: [{ storeKey: "s1", storeLabel: "Alpha" }],
      }),
      rec("top_store", "Beta", { eligibleStores: [], scopeKey: "store:e22" }),
      rec("top_store", "Draft", { isDraft: true }),
      rec("low_sales", "Weak"),
    ]);
    expect(wave?.count).toBe(2);
    const params = new URL(`https://x.test${wave?.href}`).searchParams;
    expect(params.get("wave")).toBe("1");
    expect(params.get("waveStores")).toBe("s1,e22");
    expect(params.get("waveNames")).toBe("Alpha|Beta");
  });

  it("is not offered with no store to go back to", () => {
    expect(goBackWave([rec("low_sales", "Weak")])).toBeNull();
  });
});
