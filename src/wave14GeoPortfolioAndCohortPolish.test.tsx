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
}));

vi.mock("@/store/alertStore", () => ({
  useAlertStore: (selector: (s: { showAlert: () => void }) => unknown) =>
    selector({ showAlert: vi.fn() }),
}));

vi.mock("@/hooks/useSparkRole", () => ({
  default: () => ({
    role: "admin",
    isAdmin: true,
    isClient: false,
    canToggleRole: true,
    setRole: vi.fn(),
  }),
  useSparkRole: () => ({
    role: "admin",
    isAdmin: true,
    isClient: false,
    canToggleRole: true,
    setRole: vi.fn(),
  }),
}));

import TenantGeoHeatmap, {
  buildStateRecapsHref,
  resolveTenantGeoStateSelect,
} from "@/components/ai/TenantGeoHeatmap";
import GeoHeatmapView, {
  computeGeoMetricValue,
  formatGeoMetricValue,
  isGeoRateMetric,
  type GeoRow,
} from "@/components/ai/GeoHeatmapView";
import { FusedKpiHeaderBand } from "@/components/charts/FusedKpiHeaderBand";
import { resetEscapeLayersForTesting } from "@/hooks/useEscapeClose";
import {
  CohortAndRepeatSection,
  SalesConversionVelocityPanel,
  SalesConversionVelocityView,
} from "@/components/pages/reports/CohortAndRepeatSection";
import {
  avgSampledPerEvent,
  brandAttentionReasons,
  brandNeedsAttention,
  buildPortfolioCsv,
  computePortfolioTakeaways,
  filterAndSortPortfolioBrands,
  PortfolioBodyView,
  type PortfolioBrandRow,
  type PortfolioDataLike,
} from "@/components/pages/portfolio/SparkPortfolio";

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

    // Capture phase: window -> document -> root -> target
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

    // Bubble phase: target -> root -> document -> window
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
    body: docObj.body as MiniNode,
    findAll,
    byTestId: (id: string) =>
      findAll(container, (n) => n.getAttribute("data-testid") === id)[0] ??
      null,
    click: (node: MiniNode) => dispatchNodeEvent(node, "click"),
    pressEscape: () =>
      dispatchNodeEvent(docObj.body as MiniNode, "keydown", { key: "Escape" }),
    outsideClick: () => dispatchNodeEvent(docObj.body as MiniNode, "mousedown"),
    cleanup: () => {
      resetEscapeLayersForTesting();
      g.window = prevWindow;
      g.document = prevDocument;
      g.Node = prevNode;
      g.HTMLElement = prevHTMLElement;
      g.SVGElement = prevSVGElement;
      g.IS_REACT_ACT_ENVIRONMENT = prevActEnv;
    },
  };
}

/* ───────────────────────────── fixtures ───────────────────────────── */

const TEN_STATES: GeoRow[] = [
  { state: "TX", eventCount: 12, recapCount: 12, consumersReached: 960, samplesDistributed: 960, productsSold: 288, totalEngagements: 960 },
  { state: "CA", eventCount: 10, recapCount: 10, consumersReached: 800, samplesDistributed: 800, productsSold: 160, totalEngagements: 800 },
  { state: "NY", eventCount: 8, recapCount: 8, consumersReached: 600, samplesDistributed: 600, productsSold: 150, totalEngagements: 600 },
  { state: "FL", eventCount: 6, recapCount: 6, consumersReached: 480, samplesDistributed: 480, productsSold: 96, totalEngagements: 480 },
  { state: "IL", eventCount: 5, recapCount: 5, consumersReached: 350, samplesDistributed: 350, productsSold: 70, totalEngagements: 350 },
  { state: "CO", eventCount: 4, recapCount: 4, consumersReached: 320, samplesDistributed: 320, productsSold: 96, totalEngagements: 320 },
  { state: "WA", eventCount: 4, recapCount: 4, consumersReached: 240, samplesDistributed: 240, productsSold: 48, totalEngagements: 240 },
  { state: "OR", eventCount: 3, recapCount: 3, consumersReached: 210, samplesDistributed: 210, productsSold: 42, totalEngagements: 210 },
  { state: "AZ", eventCount: 2, recapCount: 2, consumersReached: 180, samplesDistributed: 180, productsSold: 54, totalEngagements: 180 },
  { state: "NV", eventCount: 2, recapCount: 2, consumersReached: 100, samplesDistributed: 100, productsSold: 40, totalEngagements: 100 },
];

const PORTFOLIO_BRANDS: PortfolioBrandRow[] = [
  {
    tenantId: "t-1",
    tenantUuid: "u-1",
    tenantName: "Sparkling Citrus Co.",
    recapsApproved: 20,
    eventsApproved: 16,
    consumersSampled: 2400,
    unitsSold: 600,
    conversionPct: 25.0,
    conversionSold: 500,
    conversionBase: 2000,
    spendAmount: 8500,
    budgetTarget: 10000,
    pacingPct: 85,
    upcomingShifts: 12,
    pendingRecaps: 0,
    posActiveImports: 2,
  },
  {
    tenantId: "t-2",
    tenantUuid: "u-2",
    tenantName: "Alpine Cold Brew",
    recapsApproved: 10,
    eventsApproved: 10,
    consumersSampled: 1000,
    unitsSold: 380,
    conversionPct: 38.0,
    conversionSold: 380,
    conversionBase: 1000,
    spendAmount: 11800,
    budgetTarget: 10000,
    pacingPct: 118,
    upcomingShifts: 6,
    pendingRecaps: 4,
    posActiveImports: 1,
  },
  {
    tenantId: "t-3",
    tenantUuid: "u-3",
    tenantName: "Botanical Tonic",
    recapsApproved: 8,
    eventsApproved: 8,
    consumersSampled: 640,
    unitsSold: 128,
    conversionPct: 20.0,
    conversionSold: 128,
    conversionBase: 640,
    spendAmount: 2400,
    budgetTarget: 8000,
    pacingPct: 30,
    upcomingShifts: 3,
    pendingRecaps: 0,
    posActiveImports: 0,
  },
  {
    tenantId: "t-4",
    tenantUuid: "u-4",
    tenantName: "=FORMULA_BRAND",
    recapsApproved: 4,
    eventsApproved: 4,
    consumersSampled: 400,
    unitsSold: 0,
    conversionPct: null,
    conversionSold: 0,
    conversionBase: 0,
    spendAmount: 1500,
    budgetTarget: 0,
    pacingPct: null,
    upcomingShifts: 2,
    pendingRecaps: 1,
    posActiveImports: 0,
  },
];

const PORTFOLIO_DATA: PortfolioDataLike = {
  canAccessPortfolio: true,
  brandCount: 4,
  startDate: "2026-11-12",
  endDate: "2026-12-12",
  totalRecapsApproved: 42,
  totalConsumersSampled: 4440,
  totalUnitsSold: 1108,
  overallConversionPct: 27.7,
  totalConversionBase: 3640,
  priorTotalRecapsApproved: 30,
  priorTotalConsumersSampled: 3700,
  priorTotalUnitsSold: 100,
  conversionDeltaPp: null,
  totalSpendAmount: 24200,
  totalBudgetTarget: 28000,
  overallPacingPct: 86,
  totalUpcomingShifts: 23,
  totalPendingRecaps: 5,
  caveat: "Approved recaps only; pacing excludes pending invoices.",
  brands: PORTFOLIO_BRANDS,
};

afterEach(() => {
  hoisted.navigateMock.mockReset();
  hoisted.lazyQueryMock.mockReset();
});

/* ─────────────────────── 1. TenantGeoHeatmap & GeoHeatmapView ─────────────────────── */

describe("Wave 14 #2A — TenantGeoHeatmap Navigation Fix & GeoHeatmapView Upgrades", () => {
  it("does NOT auto-navigate when onStateSelect is provided, and DOES navigate when omitted", async () => {
    const nav = vi.fn();
    const onSelect = vi.fn();

    resolveTenantGeoStateSelect({
      code: "TX",
      onStateSelect: onSelect,
      navigate: nav,
    });
    expect(onSelect).toHaveBeenCalledWith("TX");
    expect(nav).not.toHaveBeenCalled();

    resolveTenantGeoStateSelect({ code: "CA", navigate: nav });
    expect(nav).toHaveBeenCalledWith("/requests/list?market=CA");
    expect(buildStateRecapsHref("tx")).toBe(
      "/recaps/list?state=TX&status=approved",
    );

    // Mount real TenantGeoHeatmap with mocked query + click a state row
    hoisted.lazyQueryMock.mockReturnValue({
      tenantMarketPerformance: TEN_STATES.slice(0, 3),
    });

    const dom = installInteractiveMiniDom();
    const root = createRoot(dom.container as unknown as Element);
    const parentFilter = vi.fn();
    try {
      await act(async () => {
        root.render(
          <MemoryRouter>
            <TenantGeoHeatmap
              tenantId="tenant-1"
              rangeLabel="30d"
              onStateSelect={parentFilter}
            />
          </MemoryRouter>,
        );
      });

      const txBtn = dom.findAll(
        dom.container,
        (n) => n.tagName === "BUTTON" && n.textContent.includes("Texas"),
      )[0];
      expect(txBtn).toBeTruthy();

      await act(async () => {
        dom.click(txBtn);
      });
      expect(parentFilter).toHaveBeenCalledWith("TX");
      expect(hoisted.navigateMock).not.toHaveBeenCalled();

      // Re-render WITHOUT onStateSelect — clicking California navigates to tracker
      await act(async () => {
        root.render(
          <MemoryRouter>
            <TenantGeoHeatmap tenantId="tenant-1" rangeLabel="30d" />
          </MemoryRouter>,
        );
      });

      const caBtn = dom.findAll(
        dom.container,
        (n) => n.tagName === "BUTTON" && n.textContent.includes("California"),
      )[0];
      expect(caBtn).toBeTruthy();

      await act(async () => {
        dom.click(caBtn);
      });
      expect(hoisted.navigateMock).toHaveBeenCalledWith(
        "/requests/list?market=CA",
      );

      await act(async () => {
        root.unmount();
      });
    } finally {
      dom.cleanup();
    }
  });

  it("supports Conversion % and Avg / event modes via .pill-group / .pill-btn and hides Conversion % without sales", async () => {
    expect(isGeoRateMetric("conversionPct")).toBe(true);
    expect(isGeoRateMetric("avgPerEvent")).toBe(true);
    expect(isGeoRateMetric("consumersReached")).toBe(false);
    expect(computeGeoMetricValue(TEN_STATES[0], "conversionPct")).toBe(30.0);
    expect(computeGeoMetricValue(TEN_STATES[9], "conversionPct")).toBe(40.0);
    expect(computeGeoMetricValue(TEN_STATES[0], "avgPerEvent")).toBe(80);
    expect(formatGeoMetricValue(30, "conversionPct")).toBe("30.0%");
    expect(formatGeoMetricValue(62.5, "avgPerEvent")).toBe("62.5");

    // Without sales data, Conversion % pill is hidden cleanly
    const noSalesHtml = renderToStaticMarkup(
      <MemoryRouter>
        <GeoHeatmapView
          rows={[
            {
              state: "TX",
              eventCount: 4,
              recapCount: 4,
              consumersReached: 300,
              samplesDistributed: 300,
              productsSold: 0,
              totalEngagements: 300,
            },
          ]}
        />
      </MemoryRouter>,
    );
    expect(noSalesHtml).toContain("pill-group");
    expect(noSalesHtml).toContain("Avg / event");
    expect(noSalesHtml).not.toContain("Conversion %");

    // Interactive switching to Conversion % & Avg / event
    const dom = installInteractiveMiniDom();
    const root = createRoot(dom.container as unknown as Element);
    try {
      await act(async () => {
        root.render(
          <MemoryRouter>
            <GeoHeatmapView rows={TEN_STATES} rangeLabel="30d" />
          </MemoryRouter>,
        );
      });

      const pills = dom.byTestId("geo-metric-pills");
      expect(pills).toBeTruthy();
      expect(pills?.className).toContain("pill-group");

      const convBtn = dom.findAll(
        dom.container,
        (n) => n.tagName === "BUTTON" && n.textContent === "Conversion %",
      )[0];
      expect(convBtn).toBeTruthy();

      await act(async () => {
        dom.click(convBtn);
      });
      // Nevada has 40/100 = 40.0%, highest conversion %
      expect(dom.container.textContent).toContain("40.0%");
      expect(dom.container.textContent).toContain("Weighted avg across mapped states");

      const avgBtn = dom.findAll(
        dom.container,
        (n) => n.tagName === "BUTTON" && n.textContent === "Avg / event",
      )[0];
      expect(avgBtn).toBeTruthy();

      await act(async () => {
        dom.click(avgBtn);
      });
      // Arizona has 180 / 2 = 90 avg/event
      expect(dom.container.textContent).toContain("90");
      expect(dom.container.textContent).toContain("Weighted avg across mapped states");

      await act(async () => {
        root.unmount();
      });
    } finally {
      dom.cleanup();
    }
  });

  it("replaces mobile hover dead-end with Show all N states toggle and tap-to-inspect state summary strip", async () => {
    const geoSrc = readSrc("src/components/ai/GeoHeatmapView.tsx");
    expect(geoSrc).not.toContain("Hover the map for");

    const dom = installInteractiveMiniDom();
    const root = createRoot(dom.container as unknown as Element);
    const onClear = vi.fn();
    try {
      await act(async () => {
        root.render(
          <MemoryRouter>
            <GeoHeatmapView
              rows={TEN_STATES}
              rangeLabel="Last 30d"
              onClearState={onClear}
            />
          </MemoryRouter>,
        );
      });

      // Initially top 8 states shown; 9th & 10th (AZ, NV) hidden until expanded
      expect(dom.container.textContent).toContain("Texas");
      expect(dom.container.textContent).not.toContain("Nevada");
      const showAllBtn = dom.byTestId("geo-show-all-states-btn");
      expect(showAllBtn?.textContent).toBe("Show all 10 states");

      await act(async () => {
        dom.click(showAllBtn!);
      });
      expect(dom.container.textContent).toContain("Arizona");
      expect(dom.container.textContent).toContain("Nevada");
      expect(dom.byTestId("geo-show-all-states-btn")?.textContent).toBe(
        "Show top 8",
      );

      // Tap Texas -> mobile/desktop state summary strip appears with full metrics + recaps link + Clear
      const txBtn = dom.findAll(
        dom.container,
        (n) => n.tagName === "BUTTON" && n.textContent.includes("Texas"),
      )[0];
      await act(async () => {
        dom.click(txBtn);
      });

      const strip = dom.byTestId("geo-selected-state-strip");
      expect(strip).toBeTruthy();
      expect(strip?.textContent).toContain("Texas");
      expect(strip?.textContent).toContain("12"); // events
      expect(strip?.textContent).toContain("960"); // sampled
      expect(strip?.textContent).toContain("288"); // sold
      expect(strip?.textContent).toContain("30.0%"); // conversion
      expect(strip?.textContent).toContain("80"); // avg/event

      const recapsLink = dom.byTestId("geo-view-state-recaps-link");
      expect(recapsLink?.textContent).toContain("View TX recaps ↗");
      expect(recapsLink?.getAttribute("href")).toBe(
        "/recaps/list?state=TX&status=approved",
      );

      // Clear dismisses strip and invokes onClearState
      const clearBtn = dom.byTestId("geo-clear-state-btn");
      expect(clearBtn).toBeTruthy();
      await act(async () => {
        dom.click(clearBtn!);
      });
      expect(dom.byTestId("geo-selected-state-strip")).toBeNull();
      expect(onClear).toHaveBeenCalledTimes(1);

      await act(async () => {
        root.unmount();
      });
    } finally {
      dom.cleanup();
    }
  });
});

/* ─────────────────────── 2. FusedKpiHeaderBand Formula Explainers ─────────────────────── */

describe("Wave 14 #3B — FusedKpiHeaderBand Formula Explainer Popover & explainSlot", () => {
  it("renders (?) trigger and explainSlot, prevents tab switch on click, and closes on Escape or outside click", async () => {
    const onSelect = vi.fn();
    const onSlotClick = vi.fn();

    const items = [
      {
        key: "sampled",
        label: "Consumers sampled",
        figure: "4,200",
        infoTip: "Sum of consumers sampled across all approved recaps in range.",
      },
      {
        key: "conversion",
        label: "Conversion %",
        figure: "24.5%",
        explainSlot: (
          <button
            type="button"
            data-testid="custom-explain-trigger"
            onClick={onSlotClick}
          >
            Explain
          </button>
        ),
      },
    ];

    // SSR verifies no nested <button> inside <button> and correct aria-label
    const ssrHtml = renderToStaticMarkup(
      <FusedKpiHeaderBand
        items={items}
        activeKey="sampled"
        onSelect={onSelect}
      />,
    );
    expect(ssrHtml).toContain('aria-label="How Consumers sampled is calculated"');
    expect(ssrHtml).toContain('data-testid="custom-explain-trigger"');
    expect(ssrHtml).not.toMatch(/<button\b(?:(?!<\/button>)[\s\S])*?<button\b/i);

    // Interactive behavior in DOM
    const dom = installInteractiveMiniDom();
    const root = createRoot(dom.container as unknown as Element);
    try {
      await act(async () => {
        root.render(
          <FusedKpiHeaderBand
            items={items}
            activeKey="sampled"
            onSelect={onSelect}
          />,
        );
      });

      const infoTrigger = dom.byTestId("fused-kpi-info-trigger");
      expect(infoTrigger).toBeTruthy();
      expect(infoTrigger?.getAttribute("aria-expanded")).toBe("false");

      // Clicking (?) opens popover WITHOUT calling onSelect
      await act(async () => {
        dom.click(infoTrigger!);
      });
      expect(onSelect).not.toHaveBeenCalled();
      const popover = dom.byTestId("fused-kpi-info-popover");
      expect(popover).toBeTruthy();
      expect(popover?.textContent).toContain(
        "Sum of consumers sampled across all approved recaps in range.",
      );
      expect(infoTrigger?.getAttribute("aria-expanded")).toBe("true");

      // Escape closes popover
      await act(async () => {
        dom.pressEscape();
      });
      expect(dom.byTestId("fused-kpi-info-popover")).toBeNull();

      // Re-open and close via outside click
      await act(async () => {
        dom.click(infoTrigger!);
      });
      expect(dom.byTestId("fused-kpi-info-popover")).toBeTruthy();
      await act(async () => {
        dom.outsideClick();
      });
      expect(dom.byTestId("fused-kpi-info-popover")).toBeNull();

      // Clicking custom explainSlot invokes its handler WITHOUT switching KPI tab
      const slotBtn = dom.byTestId("custom-explain-trigger");
      expect(slotBtn).toBeTruthy();
      await act(async () => {
        dom.click(slotBtn!);
      });
      expect(onSlotClick).toHaveBeenCalledTimes(1);
      expect(onSelect).not.toHaveBeenCalled();

      // Clicking the KPI tab button itself DOES switch tabs
      const convTab = dom.findAll(
        dom.container,
        (n) =>
          n.getAttribute("role") === "tab" &&
          n.textContent.includes("Conversion %"),
      )[0];
      expect(convTab).toBeTruthy();
      await act(async () => {
        dom.click(convTab);
      });
      expect(onSelect).toHaveBeenCalledWith("conversion");

      await act(async () => {
        root.unmount();
      });
    } finally {
      dom.cleanup();
    }

    // Theme tokens check
    const bandSrc = readSrc("src/components/charts/FusedKpiHeaderBand.tsx");
    expect(bandSrc).toContain("var(--spark-surface)");
    expect(bandSrc).toContain("var(--spark-border)");
    expect(bandSrc).toContain("var(--spark-elev-2)");
  });
});

/* ─────────────────────── 3. CohortAndRepeatSection Polish ─────────────────────── */

describe("Wave 14 #1C/#4C — CohortAndRepeatSection Ranked Bars & Sticky Column", () => {
  const longChainName =
    "Whole Foods Market Regional Flagship — Pacific Northwest Banner";
  const velocityRows = [
    {
      cohortKey: "wfm",
      label: longChainName,
      visits: 14,
      unitsSold: 420,
      conversionPct: 31.2,
    },
    {
      cohortKey: "heb",
      label: "H-E-B Central Market",
      visits: 10,
      unitsSold: 280,
      conversionPct: 26.4,
    },
  ];

  it("converts SalesConversionVelocityPanel to horizontal RankedBarList with # Absolute / % Relative and onCrossFilterChain", async () => {
    const onCross = vi.fn();

    const dom = installInteractiveMiniDom();
    const root = createRoot(dom.container as unknown as Element);
    try {
      await act(async () => {
        root.render(
          <MemoryRouter>
            <SalesConversionVelocityView
              rows={velocityRows}
              totalUnitsSold={700}
              overallConversionPct={29.1}
              mode="sold"
              onCrossFilterChain={onCross}
            />
          </MemoryRouter>,
        );
      });

      // Full non-truncated banner name + RankedBarList + # Absolute / % Relative toggle
      expect(dom.container.textContent).toContain(longChainName);
      expect(dom.container.textContent).toContain("# Absolute");
      expect(dom.container.textContent).toContain("% Relative");
      const list = dom.findAll(
        dom.container,
        (n) => n.getAttribute("data-ranked-bar-list") === "true",
      )[0];
      expect(list).toBeTruthy();

      // Switch to % Relative mode
      const relBtn = dom.findAll(
        dom.container,
        (n) => n.tagName === "BUTTON" && n.textContent === "% Relative",
      )[0];
      expect(relBtn).toBeTruthy();
      await act(async () => {
        dom.click(relBtn);
      });
      expect(dom.container.textContent).toContain("60.0%");

      // Click banner bar -> triggers onCrossFilterChain
      const wfmBtn = dom.findAll(
        dom.container,
        (n) => n.tagName === "BUTTON" && n.textContent.includes(longChainName),
      )[0];
      expect(wfmBtn).toBeTruthy();
      await act(async () => {
        dom.click(wfmBtn);
      });
      expect(onCross).toHaveBeenCalledWith(longChainName);

      // Conversion mode renders % formatted values and also supports onCrossFilterChain
      await act(async () => {
        root.render(
          <MemoryRouter>
            <SalesConversionVelocityView
              rows={velocityRows}
              totalUnitsSold={700}
              overallConversionPct={29.1}
              mode="conversion"
              onCrossFilterChain={onCross}
            />
          </MemoryRouter>,
        );
      });
      expect(dom.container.textContent).toContain("31.2%");
      expect(dom.container.textContent).toContain("29.1% overall");

      await act(async () => {
        root.unmount();
      });
    } finally {
      dom.cleanup();
    }

    // Panel passes through Relay query data + onCrossFilterChain
    hoisted.lazyQueryMock.mockReturnValue({
      tenantCohortMatrix: {
        totalUnitsSold: 700,
        overallConversionPct: 29.1,
        rows: velocityRows,
      },
    });
    const panelHtml = renderToStaticMarkup(
      <MemoryRouter>
        <SalesConversionVelocityPanel
          tenantId="t-1"
          startDate="2026-11-01"
          endDate="2026-12-01"
          mode="sold"
          onCrossFilterChain={() => {}}
        />
      </MemoryRouter>,
    );
    expect(panelHtml).toContain('data-ranked-bar-list="true"');
    expect(panelHtml).toContain(longChainName);
  });

  it("pins Column 1 of CohortMatrixBody with sticky left-0 z-[1] and surface background", () => {
    hoisted.lazyQueryMock.mockReturnValue({
      tenantCohortMatrix: {
        totalVisits: 24,
        totalConsumers: 2200,
        totalUnitsSold: 700,
        overallConversionPct: 31.8,
        targetMsrp: 3.99,
        rows: [
          {
            cohortKey: "wfm",
            label: longChainName,
            visits: 14,
            uniqueStores: 7,
            consumers: 1350,
            unitsSold: 420,
            conversionPct: 31.1,
            avgUnitsPerDemo: 30.0,
            osaRatePct: 92,
            avgShelfPrice: 3.99,
            priceVariancePct: 0,
            posLiftPct: 18,
            costPerUnit: 2.1,
          },
        ],
      },
    });

    const html = renderToStaticMarkup(
      <MemoryRouter>
        <CohortAndRepeatSection
          tenantId="t-1"
          startDate="2026-11-01"
          endDate="2026-12-01"
          onCrossFilterChain={() => {}}
        />
      </MemoryRouter>,
    );
    expect(html).toContain("sticky left-0 z-[1]");
    expect(html).toContain("sticky left-0 z-[3]");
    expect(html).toContain("background:var(--spark-surface)");
    expect(html).toContain(longChainName);
  });
});

/* ─────────────────────── 4. SparkPortfolio Executive Overhaul ─────────────────────── */

describe("Wave 14 #4B — Multi-Brand Portfolio Overhaul", () => {
  it("computes attention flags, takeaways, sorting (nulls sink last), search, and formula-safe CSV export", () => {
    // 20 recaps on 16 events: averages divide by events.
    expect(avgSampledPerEvent(PORTFOLIO_BRANDS[0])).toBe(150);
    expect(brandNeedsAttention(PORTFOLIO_BRANDS[0])).toBe(false);
    expect(brandAttentionReasons(PORTFOLIO_BRANDS[1])).toEqual([
      "Over budget (118%)",
      "4 pending recaps",
    ]);
    expect(brandAttentionReasons(PORTFOLIO_BRANDS[2])).toEqual([
      "Low pacing (30%)",
    ]);
    expect(brandAttentionReasons(PORTFOLIO_BRANDS[3])).toEqual([
      "1 pending recap",
    ]);

    const takeaways = computePortfolioTakeaways(PORTFOLIO_BRANDS);
    expect(takeaways.topConverting?.tenantName).toBe("Alpine Cold Brew");
    expect(takeaways.topVolume?.tenantName).toBe("Sparkling Citrus Co.");
    expect(takeaways.attentionBrands.map((a) => a.brand.tenantName)).toEqual([
      "Alpine Cold Brew",
      "=FORMULA_BRAND",
      "Botanical Tonic",
    ]);

    // Sorting by conversion % sinks null conversion brand last in both directions
    const convDesc = filterAndSortPortfolioBrands(PORTFOLIO_BRANDS, {
      search: "",
      needsAttentionOnly: false,
      sortKey: "conversionPct",
      sortDir: "desc",
    });
    expect(convDesc.map((b) => b.tenantName)).toEqual([
      "Alpine Cold Brew",
      "Sparkling Citrus Co.",
      "Botanical Tonic",
      "=FORMULA_BRAND",
    ]);

    const convAsc = filterAndSortPortfolioBrands(PORTFOLIO_BRANDS, {
      search: "",
      needsAttentionOnly: false,
      sortKey: "conversionPct",
      sortDir: "asc",
    });
    expect(convAsc[3].tenantName).toBe("=FORMULA_BRAND");

    // Search + Needs attention filter
    const flagged = filterAndSortPortfolioBrands(PORTFOLIO_BRANDS, {
      search: "",
      needsAttentionOnly: true,
      sortKey: "pendingRecaps",
      sortDir: "desc",
    });
    expect(flagged.map((b) => b.tenantName)).toEqual([
      "Alpine Cold Brew",
      "=FORMULA_BRAND",
      "Botanical Tonic",
    ]);

    const searched = filterAndSortPortfolioBrands(PORTFOLIO_BRANDS, {
      search: "citrus",
      needsAttentionOnly: false,
      sortKey: "tenantName",
      sortDir: "asc",
    });
    expect(searched.map((b) => b.tenantName)).toEqual(["Sparkling Citrus Co."]);

    // CSV escapes formula injection cells cleanly
    const csv = buildPortfolioCsv(PORTFOLIO_BRANDS);
    const [header, first] = csv.split("\n");
    expect(header).toContain("Brand,Events,Consumers Sampled");
    expect(
      header.endsWith("Attention Flags,Approved recaps,Conversion base,Conversion units"),
    ).toBe(true);
    expect(first).toMatch(/^Sparkling Citrus Co\.,16,2400,.*,20,2000,500$/);
    expect(csv).toContain("'=FORMULA_BRAND");
    expect(csv).toContain("Over budget (118%); 4 pending recaps");
  });

  it("renders Takeaways, RankedBarList velocity comparison, sortable sticky matrix, pacing bars, and standard pill-group controls", async () => {
    const portfolioSrc = readSrc(
      "src/components/pages/portfolio/SparkPortfolio.tsx",
    );
    expect(portfolioSrc).toContain('data-testid="portfolio-range-pills"');
    expect(portfolioSrc).toContain("pill-group");
    expect(portfolioSrc).toContain("pill-btn");

    const onOpenBrand = vi.fn();
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <PortfolioBodyView
          portfolio={PORTFOLIO_DATA}
          onOpenBrand={onOpenBrand}
        />
      </MemoryRouter>,
    );

    expect(html).toContain('data-testid="portfolio-key-takeaways"');
    expect(html).toContain('data-testid="portfolio-velocity-comparison"');
    expect(html).toContain('data-testid="portfolio-export-csv-btn"');
    expect(html).toContain('data-testid="portfolio-needs-attention-btn"');
    expect(html).toContain('data-ranked-bar-list="true"');
    expect(html).toContain("sticky left-0 z-[1]");
    expect(html).toContain('data-pacing-bar="true"');
    expect(html).toContain('data-volume-microbar="sampled"');
    expect(html).toContain('data-volume-microbar="sold"');
    expect(html).toContain("aria-sort=");
    expect(html).toContain("Alpine Cold Brew");
    expect(html).toContain("Sparkling Citrus Co.");
    expect(html).toContain("3 brands flagged");

    // The footer percent is the brands' conversion units over their base.
    expect(((500 + 380 + 128) / (2000 + 1000 + 640)) * 100).toBeCloseTo(27.7, 1);
    expect(html).toMatch(/27\.7%<span[^>]*>of 3,640 counted for conversion/);
    expect(html).toMatch(/25\.0%<span[^>]*>of 2,000 counted for conversion/);
    // Totals follow the shared change rule: a percent, or the earlier figure.
    expect(html).toContain("+20%");
    expect(html).toContain("Up from 100");
    expect(html).not.toContain("&gt;+500%");

    // Interactive filter, sort, comparison metric toggle, and brand click
    const dom = installInteractiveMiniDom();
    const root = createRoot(dom.container as unknown as Element);
    try {
      await act(async () => {
        root.render(
          <MemoryRouter>
            <PortfolioBodyView
              portfolio={PORTFOLIO_DATA}
              onOpenBrand={onOpenBrand}
            />
          </MemoryRouter>,
        );
      });

      // Toggle "Needs attention" -> excludes healthy "Sparkling Citrus Co." from table tbody
      const attentionBtn = dom.byTestId("portfolio-needs-attention-btn");
      expect(attentionBtn?.getAttribute("aria-pressed")).toBe("false");
      await act(async () => {
        dom.click(attentionBtn!);
      });
      expect(attentionBtn?.getAttribute("aria-pressed")).toBe("true");
      const tbody = dom.findAll(dom.container, (n) => n.tagName === "TBODY")[0];
      expect(tbody.textContent).not.toContain("Sparkling Citrus Co.");
      expect(tbody.textContent).toContain("Alpine Cold Brew");

      // Click "Conv %" header -> sorts table with aria-sort="descending"
      const convHeaderBtn = dom.findAll(
        dom.container,
        (n) => n.tagName === "BUTTON" && n.textContent === "Conv %",
      )[0];
      await act(async () => {
        dom.click(convHeaderBtn);
      });
      const convTh = convHeaderBtn.parentNode;
      expect(convTh?.getAttribute("aria-sort")).toBe("descending");

      // Switch Brand Velocity Comparison to "Avg / event"
      const metricGroup = dom.byTestId("portfolio-velocity-metric-toggle");
      const avgMetricBtn = dom.findAll(
        metricGroup!,
        (n) => n.tagName === "BUTTON" && n.textContent === "Avg / event",
      )[0];
      expect(avgMetricBtn).toBeTruthy();
      await act(async () => {
        dom.click(avgMetricBtn);
      });
      const comparisonSection = dom.byTestId("portfolio-velocity-comparison");
      expect(comparisonSection?.textContent).toContain("150");

      // Clicking a brand bar opens that brand's workspace
      const firstBarBtn = dom.findAll(
        comparisonSection!,
        (n) =>
          n.tagName === "BUTTON" &&
          n.textContent.includes("Sparkling Citrus Co."),
      )[0];
      expect(firstBarBtn).toBeTruthy();
      await act(async () => {
        dom.click(firstBarBtn);
      });
      expect(onOpenBrand).toHaveBeenCalledWith("u-1", "t-1", "/");

      await act(async () => {
        root.unmount();
      });
    } finally {
      dom.cleanup();
    }
  });
});
