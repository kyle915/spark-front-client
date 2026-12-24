import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";

const hoisted = vi.hoisted(() => ({
  navigateMock: vi.fn(),
  lazyQueryMock: vi.fn<(...args: unknown[]) => unknown>(() => ({})),
}));

vi.mock("react-router", async () => {
  const actual =
    await vi.importActual<typeof import("react-router")>("react-router");
  return {
    ...actual,
    useNavigate: () => hoisted.navigateMock,
  };
});

vi.mock("react-relay/hooks", () => ({
  useLazyLoadQuery: (...args: unknown[]) => hoisted.lazyQueryMock(...args),
  useMutation: () => [vi.fn(), false] as const,
  useRelayEnvironment: () => ({}),
  usePreloadedQuery: vi.fn(),
  useQueryLoader: () => [null, vi.fn(), vi.fn()],
}));

vi.mock("@/store/alertStore", () => ({
  useAlertStore: (selector?: (s: { showAlert: () => void }) => unknown) => {
    const state = { showAlert: vi.fn() };
    return typeof selector === "function" ? selector(state) : state;
  },
}));

vi.mock("@/hooks/useSparkRole", () => ({
  default: () => ({
    role: "client",
    isAdmin: false,
    isClient: true,
    canToggleRole: false,
    setRole: vi.fn(),
  }),
  useSparkRole: () => ({
    role: "client",
    isAdmin: false,
    isClient: true,
    canToggleRole: false,
    setRole: vi.fn(),
  }),
}));

import { ofSampled } from "@/lib/consumerBreakdown";
import { percentChange } from "@/lib/periodDelta";
import { ReportsKeyTakeaways } from "@/components/pages/reports/SparkReports";
import {
  ExecutiveInsightsSkeleton,
  WhatChangedDriversCard,
  type WhatChangedPayload,
} from "@/components/insights/ExecutiveInsightsStrip";
import {
  DayTimeHeatmap,
  type HeatmapCellData,
} from "@/components/pages/reports/FieldEfficiencySection";
import TenantBaLeaderboard, {
  TenantBaLeaderboardView,
  type BaLeaderboardEntryRow,
} from "@/components/ai/TenantBaLeaderboard";
import { resetEscapeLayersForTesting } from "@/hooks/useEscapeClose";

const ROOT = resolve(__dirname, "..");
const readSrc = (rel: string) => readFileSync(resolve(ROOT, rel), "utf8");

/* ───────────────────── lightweight interactive DOM harness ───────────────────── */

type EventListenerFn = (ev: Record<string, unknown>) => void;

interface MiniNode {
  nodeType: number;
  tagName?: string;
  namespaceURI?: string;
  parentNode: MiniNode | null;
  childNodes: MiniNode[];
  ownerDocument: Record<string, unknown>;
  nodeValue?: string;
  data?: string;
  style: Record<string, unknown>;
  attributes: Map<string, string>;
  listeners: Map<string, Array<{ fn: EventListenerFn; capture: boolean }>>;
  value: string;
  checked: boolean;
  firstChild: MiniNode | null;
  lastChild: MiniNode | null;
  nextSibling: MiniNode | null;
  previousSibling: MiniNode | null;
  textContent: string;
  innerHTML: string;
  className: string;
  appendChild: (c: MiniNode) => MiniNode;
  insertBefore: (c: MiniNode, ref: MiniNode | null) => MiniNode;
  removeChild: (c: MiniNode) => MiniNode;
  replaceChild: (next: MiniNode, prev: MiniNode) => MiniNode;
  setAttribute: (k: string, v: string) => void;
  getAttribute: (k: string) => string | null;
  removeAttribute: (k: string) => void;
  hasAttribute: (k: string) => boolean;
  contains: (other: unknown) => boolean;
  querySelector: (selector: string) => MiniNode | null;
  querySelectorAll: (selector: string) => MiniNode[];
  getBoundingClientRect: () => {
    top: number;
    left: number;
    right: number;
    bottom: number;
    width: number;
    height: number;
  };
  addEventListener: (
    type: string,
    fn: EventListenerFn,
    opts?: boolean | { capture?: boolean },
  ) => void;
  removeEventListener: (
    type: string,
    fn: EventListenerFn,
    opts?: boolean | { capture?: boolean },
  ) => void;
}

function installInteractiveMiniDom() {
  const g = globalThis as unknown as Record<string, unknown>;
  const prevWindow = g.window;
  const prevDocument = g.document;
  const prevNode = g.Node;
  const prevHTMLElement = g.HTMLElement;
  const prevSVGElement = g.SVGElement;
  const prevActEnv = g.IS_REACT_ACT_ENVIRONMENT;

  class FakeNode {}
  class FakeHTMLElement extends FakeNode {}
  class FakeSVGElement extends FakeNode {}

  const docListeners = new Map<
    string,
    Array<{ fn: EventListenerFn; capture: boolean }>
  >();
  const winListeners = new Map<
    string,
    Array<{ fn: EventListenerFn; capture: boolean }>
  >();

  const toCapture = (opts?: boolean | { capture?: boolean }) =>
    typeof opts === "boolean" ? opts : Boolean(opts?.capture);

  const docObj: Record<string, unknown> = {
    nodeType: 9,
    activeElement: null,
    visibilityState: "visible",
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener(
      type: string,
      fn: EventListenerFn,
      opts?: boolean | { capture?: boolean },
    ) {
      const list = docListeners.get(type) ?? [];
      list.push({ fn, capture: toCapture(opts) });
      docListeners.set(type, list);
    },
    removeEventListener(
      type: string,
      fn: EventListenerFn,
      opts?: boolean | { capture?: boolean },
    ) {
      const capture = toCapture(opts);
      const list = docListeners.get(type);
      if (!list) return;
      docListeners.set(
        type,
        list.filter((e) => !(e.fn === fn && e.capture === capture)),
      );
    },
  };

  function makeNode(
    nodeType: number,
    tagName?: string,
    text = "",
    namespaceURI = "http://www.w3.org/1999/xhtml",
  ): MiniNode {
    const attrs = new Map<string, string>();
    const listeners = new Map<
      string,
      Array<{ fn: EventListenerFn; capture: boolean }>
    >();
    let rawText = text;
    const baseProto =
      nodeType === 1
        ? namespaceURI === "http://www.w3.org/2000/svg"
          ? FakeSVGElement.prototype
          : FakeHTMLElement.prototype
        : FakeNode.prototype;

    const node: MiniNode = {
      nodeType,
      tagName: tagName?.toUpperCase(),
      namespaceURI,
      parentNode: null,
      childNodes: [],
      ownerDocument: docObj,
      get nodeValue(): string | undefined {
        return nodeType === 3 || nodeType === 8 ? rawText : undefined;
      },
      set nodeValue(val: string | undefined) {
        if (nodeType === 3 || nodeType === 8) {
          rawText = val == null ? "" : String(val);
        }
      },
      get data(): string | undefined {
        return nodeType === 3 || nodeType === 8 ? rawText : undefined;
      },
      set data(val: string | undefined) {
        if (nodeType === 3 || nodeType === 8) {
          rawText = val == null ? "" : String(val);
        }
      },
      style: {
        setProperty: () => {},
        removeProperty: () => {},
        getPropertyValue: () => "",
      },
      attributes: attrs,
      listeners,
      value: "",
      checked: false,
      get firstChild() {
        return node.childNodes[0] ?? null;
      },
      get lastChild() {
        return node.childNodes[node.childNodes.length - 1] ?? null;
      },
      get nextSibling() {
        if (!node.parentNode) return null;
        const idx = node.parentNode.childNodes.indexOf(node);
        return idx >= 0 ? (node.parentNode.childNodes[idx + 1] ?? null) : null;
      },
      get previousSibling() {
        if (!node.parentNode) return null;
        const idx = node.parentNode.childNodes.indexOf(node);
        return idx > 0 ? (node.parentNode.childNodes[idx - 1] ?? null) : null;
      },
      get textContent(): string {
        if (nodeType === 3) return rawText;
        if (nodeType === 8) return "";
        return node.childNodes.map((c) => c.textContent).join("");
      },
      set textContent(val: string) {
        if (nodeType === 3 || nodeType === 8) {
          rawText = String(val);
          return;
        }
        for (const c of node.childNodes) c.parentNode = null;
        node.childNodes = val ? [makeNode(3, undefined, String(val))] : [];
        for (const c of node.childNodes) c.parentNode = node;
      },
      set innerHTML(_val: string) {
        for (const c of node.childNodes) c.parentNode = null;
        node.childNodes = [];
      },
      get innerHTML(): string {
        return "";
      },
      get className(): string {
        return attrs.get("class") ?? "";
      },
      set className(v: string) {
        attrs.set("class", String(v));
      },
      appendChild(child: MiniNode) {
        return node.insertBefore(child, null);
      },
      insertBefore(child: MiniNode, ref: MiniNode | null) {
        if (child.nodeType === 11) {
          const items = [...child.childNodes];
          for (const item of items) node.insertBefore(item, ref);
          return child;
        }
        if (child.parentNode) child.parentNode.removeChild(child);
        child.parentNode = node;
        if (!ref) node.childNodes.push(child);
        else {
          const idx = node.childNodes.indexOf(ref);
          if (idx >= 0) node.childNodes.splice(idx, 0, child);
          else node.childNodes.push(child);
        }
        return child;
      },
      removeChild(child: MiniNode) {
        const idx = node.childNodes.indexOf(child);
        if (idx >= 0) node.childNodes.splice(idx, 1);
        child.parentNode = null;
        return child;
      },
      replaceChild(next: MiniNode, prev: MiniNode) {
        node.insertBefore(next, prev);
        return node.removeChild(prev);
      },
      setAttribute(k: string, v: string) {
        attrs.set(k, String(v));
      },
      getAttribute(k: string) {
        return attrs.get(k) ?? null;
      },
      removeAttribute(k: string) {
        attrs.delete(k);
      },
      hasAttribute(k: string) {
        return attrs.has(k);
      },
      contains(other: unknown) {
        let cur = other as MiniNode | null;
        while (cur) {
          if (cur === node) return true;
          cur = cur.parentNode;
        }
        return false;
      },
      querySelector(selector: string) {
        const tag = selector.toUpperCase();
        const search = (cur: MiniNode): MiniNode | null => {
          for (const c of cur.childNodes) {
            if (c.tagName === tag) return c;
            const nested = search(c);
            if (nested) return nested;
          }
          return null;
        };
        return search(node);
      },
      querySelectorAll(selector: string) {
        const tag = selector.toUpperCase();
        const found: MiniNode[] = [];
        const search = (cur: MiniNode) => {
          for (const c of cur.childNodes) {
            if (c.tagName === tag) found.push(c);
            search(c);
          }
        };
        search(node);
        return found;
      },
      getBoundingClientRect() {
        return { top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0 };
      },
      addEventListener(
        type: string,
        fn: EventListenerFn,
        opts?: boolean | { capture?: boolean },
      ) {
        const list = listeners.get(type) ?? [];
        list.push({ fn, capture: toCapture(opts) });
        listeners.set(type, list);
      },
      removeEventListener(
        type: string,
        fn: EventListenerFn,
        opts?: boolean | { capture?: boolean },
      ) {
        const capture = toCapture(opts);
        const list = listeners.get(type);
        if (!list) return;
        listeners.set(
          type,
          list.filter((e) => !(e.fn === fn && e.capture === capture)),
        );
      },
    };
    Object.setPrototypeOf(node, baseProto);
    return node;
  }

  docObj.createElement = (tag: string) => makeNode(1, tag);
  docObj.createElementNS = (ns: string, tag: string) =>
    makeNode(1, tag, "", ns);
  docObj.createTextNode = (t: string) => makeNode(3, undefined, t);
  docObj.createComment = (t: string) => makeNode(8, undefined, t);
  docObj.createDocumentFragment = () => makeNode(11);
  docObj.documentElement = makeNode(1, "html");
  docObj.body = makeNode(1, "body");
  (docObj.documentElement as MiniNode).appendChild(docObj.body as MiniNode);

  const container = makeNode(1, "div");
  (docObj.body as MiniNode).appendChild(container);

  const winObj: Record<string, unknown> = {
    document: docObj,
    innerWidth: 1280,
    innerHeight: 800,
    HTMLIFrameElement: function HTMLIFrameElement() {},
    setInterval: globalThis.setInterval.bind(globalThis),
    clearInterval: globalThis.clearInterval.bind(globalThis),
    setTimeout: globalThis.setTimeout.bind(globalThis),
    clearTimeout: globalThis.clearTimeout.bind(globalThis),
    addEventListener(
      type: string,
      fn: EventListenerFn,
      opts?: boolean | { capture?: boolean },
    ) {
      const list = winListeners.get(type) ?? [];
      list.push({ fn, capture: toCapture(opts) });
      winListeners.set(type, list);
    },
    removeEventListener(
      type: string,
      fn: EventListenerFn,
      opts?: boolean | { capture?: boolean },
    ) {
      const capture = toCapture(opts);
      const list = winListeners.get(type);
      if (!list) return;
      winListeners.set(
        type,
        list.filter((e) => !(e.fn === fn && e.capture === capture)),
      );
    },
  };
  docObj.defaultView = winObj;

  g.window = winObj;
  g.document = docObj;
  g.Node = FakeNode;
  g.HTMLElement = FakeHTMLElement;
  g.SVGElement = FakeSVGElement;
  g.IS_REACT_ACT_ENVIRONMENT = true;

  function findAll(root: MiniNode, pred: (n: MiniNode) => boolean): MiniNode[] {
    const out: MiniNode[] = [];
    const visit = (n: MiniNode) => {
      if (pred(n)) out.push(n);
      for (const c of n.childNodes) visit(c);
    };
    visit(root);
    return out;
  }

  function dispatchNodeEvent(
    target: MiniNode,
    type: string,
    extra: Record<string, unknown> = {},
  ) {
    let stopped = false;
    let defaultPrevented = false;
    const ev: Record<string, unknown> = {
      type,
      target,
      currentTarget: target,
      bubbles: true,
      cancelable: true,
      button: 0,
      metaKey: false,
      ctrlKey: false,
      shiftKey: false,
      altKey: false,
      isComposing: false,
      get defaultPrevented() {
        return defaultPrevented;
      },
      preventDefault() {
        defaultPrevented = true;
      },
      stopPropagation() {
        stopped = true;
      },
      stopImmediatePropagation() {
        stopped = true;
      },
      ...extra,
    };

    const ancestors: MiniNode[] = [];
    let cur: MiniNode | null = target;
    while (cur) {
      ancestors.push(cur);
      cur = cur.parentNode;
    }

    for (const entry of [...(winListeners.get(type) ?? [])]) {
      if (entry.capture && !stopped) {
        ev.currentTarget = winObj;
        entry.fn(ev);
      }
    }
    for (const entry of [...(docListeners.get(type) ?? [])]) {
      if (entry.capture && !stopped) {
        ev.currentTarget = docObj;
        entry.fn(ev);
      }
    }
    for (let i = ancestors.length - 1; i >= 0 && !stopped; i--) {
      const node = ancestors[i];
      for (const entry of [...(node.listeners.get(type) ?? [])]) {
        if (entry.capture && !stopped) {
          ev.currentTarget = node;
          entry.fn(ev);
        }
      }
    }
    for (let i = 0; i < ancestors.length && !stopped; i++) {
      const node = ancestors[i];
      for (const entry of [...(node.listeners.get(type) ?? [])]) {
        if (!entry.capture && !stopped) {
          ev.currentTarget = node;
          entry.fn(ev);
        }
      }
    }
    for (const entry of [...(docListeners.get(type) ?? [])]) {
      if (!entry.capture && !stopped) {
        ev.currentTarget = docObj;
        entry.fn(ev);
      }
    }
    for (const entry of [...(winListeners.get(type) ?? [])]) {
      if (!entry.capture && !stopped) {
        ev.currentTarget = winObj;
        entry.fn(ev);
      }
    }
  }

  return {
    container,
    findAll,
    click: (node: MiniNode) => dispatchNodeEvent(node, "click"),
    cleanup: () => {
      g.window = prevWindow;
      g.document = prevDocument;
      g.Node = prevNode;
      g.HTMLElement = prevHTMLElement;
      g.SVGElement = prevSVGElement;
      g.IS_REACT_ACT_ENVIRONMENT = prevActEnv;
    },
  };
}

afterEach(() => {
  hoisted.navigateMock.mockReset();
  hoisted.lazyQueryMock.mockReset();
  resetEscapeLayersForTesting();
});

describe("Wave 14 Track F4 — Reports Waterfalls, Complete Slide Card, Drivers, Heatmap & BA Benchmark", () => {
  it("1. replaces 4× full EventDashboardQuery calls with ONE slim ProgramReportHeaderQuery and defers SampledQuestionNote with shimmer fallbacks", () => {
    const headerQuery = readSrc("src/api/queries/ProgramReportHeaderQuery.ts");
    expect(headerQuery).toContain("query ProgramReportHeaderQuery");
    expect(headerQuery).toContain("eventDashboard(filters: $filters)");
    expect(headerQuery).toContain(
      "priorDashboard: eventDashboard(filters: $priorFilters)",
    );
    expect(headerQuery).toContain("@include(if: $comparePrior)");
    expect(headerQuery).toContain("totalEvents");
    expect(headerQuery).toContain("consumersSampled");
    expect(headerQuery).toContain("brandAwareness");
    expect(headerQuery).toContain("purchaseIntent");
    expect(headerQuery).toContain("brandAwarenessBase");
    expect(headerQuery).toContain("purchaseIntentBase");
    // Must exclude heavy unused EventDashboardQuery subtrees
    for (const heavy of [
      "globalKpis",
      "byRmm",
      "monthlyTrends",
      "goalsProgress",
      "recentEvents",
      "eventDashboardFilterOptions",
    ]) {
      expect(headerQuery, `should exclude ${heavy}`).not.toContain(heavy);
    }
    // Only the counts behind the two rates, so neither is rounded twice.
    const insightFields = [...headerQuery.matchAll(/performanceInsights \{([^}]*)\}/g)].map((m) =>
      m[1].trim().split(/\s+/),
    );
    expect(insightFields).toEqual([
      ["willingToPurchase", "knewAboutBrand"],
      ["willingToPurchase", "knewAboutBrand"],
    ]);

    const reportsSrc = readSrc("src/components/pages/reports/SparkReports.tsx");
    expect(reportsSrc).toContain("ProgramReportHeaderQuery");
    expect(reportsSrc).not.toContain("useEventDashboardData");
    expect(reportsSrc).not.toContain("PriorProgramMetricDelta");

    // SampledQuestionNote is gated behind explicit toggle (no eager TenantRecapFieldTotalsQuery on mount)
    const sampledIdx = reportsSrc.indexOf("<SampledQuestionNote");
    expect(sampledIdx).toBeGreaterThan(0);
    const sampledWindow = reportsSrc.slice(sampledIdx - 560, sampledIdx + 700);
    expect(sampledWindow).toContain("showSampledBreakdown || forceMountBands");
    expect(sampledWindow).toContain('data-testid="toggle-sampled-question-note"');

    // Zero blank min-h fallback divs left in SparkReports
    expect(reportsSrc).not.toMatch(
      /fallback=\{\s*<div className="min-h-\[\d+px\]" aria-hidden="true" \/>\s*\}/,
    );
  });

  it("2. completes #report-kpis Slide Card, wires Geo & Sales cross-filters, KPI explainers, and deterministic Key Takeaways fallback", () => {
    const reportsSrc = readSrc("src/components/pages/reports/SparkReports.tsx");

    // Complete #report-kpis Slide Card includes Units sold, Conversion %, and active comparePrior deltas
    const slideIdx = reportsSrc.indexOf('kind: "kpi-snapshot"');
    expect(slideIdx).toBeGreaterThan(0);
    const slideEndIdx = reportsSrc.indexOf("/>", slideIdx);
    const slideSlice = reportsSrc.slice(slideIdx, slideEndIdx);
    for (const tileLabel of [
      'label: "Consumers sampled"',
      'label: "Units sold"',
      'label: "Conversion %"',
      'label: "Events run"',
      'label: "Purchase intent"',
      'label: "Brand awareness"',
    ]) {
      expect(slideSlice).toContain(tileLabel);
    }
    expect(slideSlice).toContain("countedForConversion(");
    expect(slideSlice).toContain("intent?.basis");

    // Geo Heatmap wired to toggleCrossState + selectedState + onClearState
    const geoIdx = reportsSrc.indexOf("<TenantGeoHeatmap");
    expect(geoIdx).toBeGreaterThan(0);
    const geoEndIdx = reportsSrc.indexOf("/>", geoIdx);
    const geoSlice = reportsSrc.slice(geoIdx, geoEndIdx);
    expect(geoSlice).toContain("onStateSelect={crossFilterState ?? (() => {})}");
    expect(geoSlice).toContain("selectedState={embedded ? undefined : crossState || null}");
    // Inside another page there is no chip to clear a filter with, so nothing sets one.
    expect(reportsSrc).toContain(
      "const crossFilterChain = embedded ? undefined : toggleCrossChain;",
    );
    expect(reportsSrc).toContain(
      "const crossFilterState = embedded ? undefined : toggleCrossState;",
    );
    expect(geoSlice).toContain("onClearState=");

    // SalesConversionVelocityPanel wired to toggleCrossChain
    const salesIdx = reportsSrc.indexOf("<SalesConversionVelocityPanel");
    expect(salesIdx).toBeGreaterThan(0);
    const salesEndIdx = reportsSrc.indexOf("/>", salesIdx);
    const salesSlice = reportsSrc.slice(salesIdx, salesEndIdx);
    expect(salesSlice).toContain("onCrossFilterChain={crossFilterChain}");

    // Plain-English KPI explainers: infoTip + explainSlot + KpiExplainTrigger
    expect(reportsSrc).toContain("infoTip?: string");
    expect(reportsSrc).toContain("explainSlot?: React.ReactNode");
    expect(reportsSrc).toContain('metric="consumers_reached"');
    expect(reportsSrc).toContain('metric="products_sold"');
    expect(reportsSrc).toContain('metric="total_engagements"');
    expect(reportsSrc).toContain("infoTip={CONVERSION_TIP}");
    expect(reportsSrc).toContain("infoTip={PURCHASE_INTENT_TIP}");
    expect(reportsSrc).toContain("infoTip={BRAND_AWARENESS_TIP}");
    expect(reportsSrc).not.toMatch(/\basked\b/);

    // Deterministic Key Takeaways fallback renders cleanly with zero extra queries
    const html = renderToStaticMarkup(
      <ReportsKeyTakeaways
        rangeLabel="Last 90 days"
        consumersSampled={4820}
        approvedRecaps={44}
        unitsSold={1410}
        conversionPct={29.3}
        conversionBase={4812}
        eventsRun={46}
        intent={ofSampled(74, 4100)}
        awareness={ofSampled(41, 4100)}
        consumersChange={percentChange({
          current: 4820,
          previous: 4085,
          currentCount: 44,
          previousCount: 40,
          priorLabel: "the prior 90 days",
        })}
        soldChange={percentChange({
          current: 1410,
          previous: 300,
          currentCount: 44,
          previousCount: 4,
          priorLabel: "the prior 90 days",
        })}
      />,
    );
    expect(html).toContain('data-testid="reports-key-takeaways"');
    expect(html).toContain("4,820 consumers sampled");
    expect(html).toContain("(up 18% from 4,085 in the prior 90 days)");
    // Too few recaps last time, so the units line carries no change.
    expect(html).toContain(
      "1,410 retail and on-premise units sold, 29.3% of 4,812 counted for conversion.",
    );
    expect(html).toContain("Purchase intent: 74%");
    expect(html).toContain("of 4,100 people sampled where an answer was recorded");
    expect(html).toContain("Brand awareness: 41%");

    // Empty metrics produce no fabricated takeaways
    const emptyHtml = renderToStaticMarkup(
      <ReportsKeyTakeaways
        rangeLabel="Last 30 days"
        consumersSampled={0}
        eventsRun={0}
      />,
    );
    expect(emptyHtml).toBe("");
  });

  it("3. fixes ExecutiveInsightsStrip CLS with min-h-[84px] skeleton and wires clickable chain/state/sku whatChanged driver chips", async () => {
    const wcQuery = readSrc("src/api/queries/TenantWhatChangedQuery.ts");
    expect(wcQuery).toContain("conversionDeltaPts");
    expect(wcQuery).toContain("drivers {");
    for (const f of [
      "dimension",
      "key",
      "label",
      "metric",
      "delta",
      "priorValue",
      "currentValue",
      "direction",
      "shareOfChangePct",
    ]) {
      expect(wcQuery, `missing ${f}`).toContain(f);
    }

    const stripSrc = readSrc(
      "src/components/insights/ExecutiveInsightsStrip.tsx",
    );
    expect(stripSrc).toContain("min-h-[84px]");
    expect(stripSrc).toContain("ExecutiveInsightsSkeleton");
    expect(stripSrc).not.toContain("2px solid var(--spark-orange)");

    const reportsSrc = readSrc("src/components/pages/reports/SparkReports.tsx");
    const stripMountIdx = reportsSrc.indexOf("<ExecutiveInsightsStrip");
    expect(stripMountIdx).toBeGreaterThan(0);
    const stripMountEndIdx = reportsSrc.indexOf("/>", stripMountIdx);
    const stripMountSlice = reportsSrc.slice(stripMountIdx, stripMountEndIdx);
    expect(stripMountSlice).toContain("onCrossFilterChain={crossFilterChain}");
    expect(stripMountSlice).toContain("onCrossFilterState={crossFilterState}");

    // Skeleton renders fixed-height hairline box
    const skelHtml = renderToStaticMarkup(<ExecutiveInsightsSkeleton />);
    expect(skelHtml).toContain('data-testid="executive-insights-skeleton"');
    expect(skelHtml).toContain("min-h-[84px]");

    // Interactive click wiring for chain / state / sku driver chips
    const dom = installInteractiveMiniDom();
    const onChain = vi.fn();
    const onState = vi.fn();
    const payload: WhatChangedPayload = {
      text: "Conversion climbed 2.6 pts led by Kroger and Peach 12oz.",
      source: "template",
      conversionDeltaPts: 2.6,
      drivers: [
        {
          dimension: "chain",
          key: "Kroger",
          label: "Kroger",
          metric: "conversion",
          delta: 2.6,
          priorValue: 22.1,
          currentValue: 24.7,
          direction: "up",
          shareOfChangePct: 62,
        },
        {
          dimension: "state",
          key: "TX",
          label: "TX",
          metric: "sampled",
          delta: 184,
          priorValue: 910,
          currentValue: 1094,
          direction: "up",
          shareOfChangePct: 48,
        },
        {
          dimension: "sku",
          key: "Peach 12oz",
          label: "Peach 12oz",
          metric: "conversion",
          delta: 1.4,
          priorValue: 20.0,
          currentValue: 21.4,
          direction: "up",
          shareOfChangePct: 34,
        },
        {
          dimension: "chain",
          key: "Target",
          label: "Target",
          metric: "conversion",
          delta: -1.8,
          priorValue: 26.5,
          currentValue: 24.7,
          direction: "down",
          shareOfChangePct: 22,
        },
      ],
    };

    try {
      const root = createRoot(dom.container as unknown as Element);
      await act(async () => {
        root.render(
          <MemoryRouter>
            <WhatChangedDriversCard
              whatChanged={payload}
              onCrossFilterChain={onChain}
              onCrossFilterState={onState}
            />
          </MemoryRouter>,
        );
      });

      const chips = dom.findAll(
        dom.container,
        (n) => n.getAttribute("data-testid") === "what-changed-driver-chip",
      );
      expect(chips).toHaveLength(4);
      // People first, then points: each kind in the order the server sent it
      expect(chips.map((c) => c.textContent)).toEqual([
        "TX +184 sampled State · 910 to 1,094 · 48% of change",
        "Kroger +2.6 pts Retailer · 22.1% to 24.7% · 62% of change",
        "Peach 12oz +1.4 pts Product · 20.0% to 21.4% · 34% of change",
        "Target \u22121.8 pts Retailer · 26.5% to 24.7% · 22% of change",
      ]);
      const [stateChip, chainChip, skuChip] = chips;

      // Up and down read the same: a change is not an alert
      expect(stripSrc).not.toContain("--spark-orange");

      // Chain chip cross-filters retailer
      await act(async () => {
        dom.click(chainChip);
      });
      expect(onChain).toHaveBeenCalledWith("Kroger");

      // State chip cross-filters state
      await act(async () => {
        dom.click(stateChip);
      });
      expect(onState).toHaveBeenCalledWith("TX");

      // SKU chip navigates to SKU scorecard
      await act(async () => {
        dom.click(skuChip);
      });
      expect(hoisted.navigateMock).toHaveBeenCalledWith(
        "/reports/sku-scorecard?sku=Peach%2012oz",
      );

      await act(async () => {
        root.unmount();
      });
    } finally {
      dom.cleanup();
    }
  });

  it("4. selects samplesPerHour in FieldEfficiencySection and opens clickable DayTimeHeatmap popover with metrics & schedule CTA", async () => {
    const effSrc = readSrc(
      "src/components/pages/reports/FieldEfficiencySection.tsx",
    );
    const heatmapQueryBlock = effSrc.slice(
      effSrc.indexOf("heatmap {"),
      effSrc.indexOf("retailers", effSrc.indexOf("heatmap {")),
    );
    expect(heatmapQueryBlock).toContain("samplesPerHour");

    const cells: HeatmapCellData[] = [
      {
        weekday: "Sat",
        daypart: "Midday",
        recaps: 4,
        sampled: 240,
        sold: 80,
        hours: 7.0,
        samplesPerHour: 34.3,
        unitsPerHour: 11.4,
        conversionPct: 33.3,
        avgUnitsPerVisit: 20.0,
        avgConsumersPerVisit: 60.0,
      },
      {
        weekday: "Fri",
        daypart: "Afternoon",
        recaps: 2,
        sampled: 100,
        sold: 25,
        hours: 4.0,
        samplesPerHour: 25.0,
        unitsPerHour: 6.3,
        conversionPct: 25.0,
        avgUnitsPerVisit: 12.5,
        avgConsumersPerVisit: 50.0,
      },
    ];

    const dom = installInteractiveMiniDom();
    try {
      const root = createRoot(dom.container as unknown as Element);
      await act(async () => {
        root.render(
          <MemoryRouter>
            <DayTimeHeatmap
              cells={cells}
              retailers={["Kroger"]}
              selectedRetailer=""
              onSelectRetailer={vi.fn()}
              periodLabel="Last 90 days"
            />
          </MemoryRouter>,
        );
      });

      const cellBtns = dom.findAll(
        dom.container,
        (n) => n.getAttribute("data-testid") === "heatmap-cell-btn",
      );
      // Only non-empty slots render clickable buttons
      expect(cellBtns).toHaveLength(2);

      // No popover open initially
      expect(
        dom.findAll(
          dom.container,
          (n) => n.getAttribute("data-testid") === "heatmap-cell-popover",
        ),
      ).toHaveLength(0);

      // Click Saturday Midday cell
      const satBtn = cellBtns.find(
        (b) =>
          b.getAttribute("data-weekday") === "Sat" &&
          b.getAttribute("data-daypart") === "Midday",
      );
      expect(satBtn).toBeDefined();

      await act(async () => {
        dom.click(satBtn!);
      });

      const popovers = dom.findAll(
        dom.container,
        (n) => n.getAttribute("data-testid") === "heatmap-cell-popover",
      );
      expect(popovers).toHaveLength(1);
      const popText = popovers[0].textContent;
      expect(popText).toContain("Saturday · Midday");
      expect(popText).toContain("240");
      expect(popText).toContain("80");
      expect(popText).toContain("33.3%");
      expect(popText).toContain("34.3");
      expect(popText).toContain("11.4");
      expect(popText).toContain("4");

      const cta = dom.findAll(
        popovers[0],
        (n) => n.getAttribute("data-testid") === "heatmap-schedule-cta",
      )[0];
      expect(cta).toBeDefined();
      expect(cta.textContent).toContain("Schedule more Saturday Midday demos");
      expect(cta.getAttribute("href")).toBe(
        "/requests/create?day=Saturday&daypart=Midday",
      );

      // Clicking the same cell again closes the popover
      await act(async () => {
        dom.click(satBtn!);
      });
      expect(
        dom.findAll(
          dom.container,
          (n) => n.getAttribute("data-testid") === "heatmap-cell-popover",
        ),
      ).toHaveLength(0);

      await act(async () => {
        root.unmount();
      });
    } finally {
      dom.cleanup();
    }
  });

  it("5. upgrades TenantBaLeaderboardQuery and TenantBaLeaderboard with banner-normalized conversion pills, sorting, and row navigation", async () => {
    const baQuery = readSrc("src/api/queries/TenantBaLeaderboardQuery.ts");
    for (const token of [
      "$states: [String!]",
      "$chains: [String!]",
      "unitsSold",
      "conversionPct",
      "hoursWorked",
      "samplesPerHour",
      "unitsPerHour",
      "reliabilityPct",
      "conversionVsBannerAvgPts",
    ]) {
      expect(baQuery, `missing ${token}`).toContain(token);
    }

    const entries: BaLeaderboardEntryRow[] = [
      {
        baId: "ba-1",
        name: "Maya Lin",
        shiftsWorked: 12,
        recapsFiled: 12,
        consumersReached: 600,
        samplesDistributed: 620,
        unitsSold: 192,
        conversionPct: 32.0,
        hoursWorked: 36.0,
        samplesPerHour: 17.2,
        unitsPerHour: 5.3,
        avgRating: 4.9,
        ratingsCount: 8,
        reliabilityPct: 96,
        conversionVsBannerAvgPts: 4.2,
      },
      {
        baId: "ba-2",
        name: "Devon Brooks",
        shiftsWorked: 8,
        recapsFiled: 7,
        consumersReached: 400,
        samplesDistributed: 400,
        unitsSold: 84,
        conversionPct: 21.0,
        hoursWorked: 24.0,
        samplesPerHour: 16.7,
        unitsPerHour: 3.5,
        avgRating: 4.3,
        ratingsCount: 5,
        reliabilityPct: 78,
        conversionVsBannerAvgPts: -2.1,
      },
    ];

    const dom = installInteractiveMiniDom();
    const onSelect = vi.fn();
    try {
      const root = createRoot(dom.container as unknown as Element);
      await act(async () => {
        root.render(
          <TenantBaLeaderboardView
            items={entries}
            rangeLabel="Last 90 days"
            onSelectBa={onSelect}
          />,
        );
      });

      const fullText = dom.container.textContent;
      expect(fullText).toContain("Maya Lin");
      expect(fullText).toContain("192");
      expect(fullText).toContain("32.0%");
      expect(fullText).toContain("17.2");
      expect(fullText).toContain("96%");
      expect(fullText).toContain("Devon Brooks");
      expect(fullText).toContain("84");
      expect(fullText).toContain("21.0%");
      expect(fullText).toContain("16.7");
      expect(fullText).toContain("78%");

      // Standout vs Banner Avg pills + exact tooltip + semantic colors
      const pills = dom.findAll(
        dom.container,
        (n) => n.getAttribute("data-testid") === "ba-vs-banner-pill",
      );
      expect(pills).toHaveLength(2);
      expect(pills[0].textContent).toBe("+4.2 pts");
      expect(pills[0].style.color).toBe("var(--spark-ok-ink)");
      expect(pills[0].getAttribute("title")).toBe(
        "Conversion compared to brand average at the same retailer banners this ambassador worked",
      );
      expect(pills[1].textContent).toBe("-2.1 pts");
      expect(pills[1].style.color).toBe("var(--spark-orange)");
      expect(pills[1].getAttribute("title")).toBe(
        "Conversion compared to brand average at the same retailer banners this ambassador worked",
      );

      // Sort by vs Banner Avg: first click desc (Maya first), second click asc (Devon first)
      const vsBannerHeaderBtn = dom
        .findAll(dom.container, (n) => n.tagName === "BUTTON")
        .find((b) => b.textContent.includes("vs Banner Avg"));
      expect(vsBannerHeaderBtn).toBeDefined();

      await act(async () => {
        dom.click(vsBannerHeaderBtn!);
      });
      let rows = dom.findAll(
        dom.container,
        (n) => n.getAttribute("data-testid") === "ba-leaderboard-row",
      );
      expect(rows[0].textContent).toContain("Maya Lin");

      await act(async () => {
        dom.click(vsBannerHeaderBtn!);
      });
      rows = dom.findAll(
        dom.container,
        (n) => n.getAttribute("data-testid") === "ba-leaderboard-row",
      );
      expect(rows[0].textContent).toContain("Devon Brooks");

      // Row click invokes onSelectBa
      await act(async () => {
        dom.click(rows[0]);
      });
      expect(onSelect).toHaveBeenCalledWith(entries[1]);

      // Mounted Relay wrapper passes states/chains and navigates on row click
      hoisted.lazyQueryMock.mockReturnValue({ tenantBaLeaderboard: entries });
      await act(async () => {
        root.render(
          <MemoryRouter>
            <TenantBaLeaderboard
              tenantId="tenant-1"
              startDate="2026-09-01"
              endDate="2026-11-30"
              states={["TX"]}
              chains={["Kroger"]}
            />
          </MemoryRouter>,
        );
      });
      expect(hoisted.lazyQueryMock).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          tenantId: "tenant-1",
          states: ["TX"],
          chains: ["Kroger"],
        }),
        expect.anything(),
      );

      const liveRows = dom.findAll(
        dom.container,
        (n) => n.getAttribute("data-testid") === "ba-leaderboard-row",
      );
      await act(async () => {
        dom.click(liveRows[0]);
      });
      expect(hoisted.navigateMock).toHaveBeenCalledWith("/recaps/list", {
        state: { baName: "Maya Lin" },
      });

      await act(async () => {
        root.unmount();
      });
    } finally {
      dom.cleanup();
    }
  });
});
