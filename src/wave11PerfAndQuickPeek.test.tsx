import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const hoisted = vi.hoisted(() => ({
  graphqlMock: vi.fn(),
  lazyQueryMock: vi.fn(() => {
    throw new Error("useLazyLoadQuery must not be invoked when preloadedReady=true");
  }),
  roleState: {
    role: "admin" as "admin" | "client",
    isAdmin: true,
    isClient: false,
    canToggleRole: true,
    setRole: vi.fn(),
  },
}));

vi.mock("@/api/relay/environment", () => ({
  executeAuthenticatedGraphQL: hoisted.graphqlMock,
}));

vi.mock("react-relay/hooks", () => ({
  useLazyLoadQuery: hoisted.lazyQueryMock,
  useMutation: () => [vi.fn(), false] as const,
  useRelayEnvironment: () => ({}),
}));

vi.mock("@/hooks/useSparkRole", () => ({
  default: () => hoisted.roleState,
  useSparkRole: () => hoisted.roleState,
}));

vi.mock("@/store/alertStore", () => ({
  useAlertStore: (
    selector: (s: { showAlert: () => void }) => unknown,
  ) => selector({ showAlert: vi.fn() }),
}));

import { DeferredReportBand } from "@/components/pages/reports/DeferredReportBand";
import { useVisibilityInterval } from "@/hooks/useVisibilityInterval";
import {
  fetchQuickPeekBundle,
  type QuickPeekReceiptAudit,
  type QuickPeekReviewerSummary,
} from "@/recap/useQuickPeekPhotos";
import { RecapAiQaCard } from "@/recap/RecapAiQaCard";
import RecapReceiptsPanel from "@/recap/RecapReceiptsPanel";
import "@/requests/RequestQuickPeekSheet";
import { prefetchRequestQuickPeekDetail } from "@/requests/requestQuickPeekPrefetch";

const ROOT = resolve(__dirname, "..");
const readSrc = (rel: string) => readFileSync(resolve(ROOT, rel), "utf8");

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
  addEventListener: () => void;
  removeEventListener: () => void;
}

function installMiniDom(initialVisibility: "visible" | "hidden" = "visible") {
  const g = globalThis as unknown as Record<string, unknown>;
  const prevWindow = g.window;
  const prevDocument = g.document;
  const prevNode = g.Node;
  const prevHTMLElement = g.HTMLElement;
  const prevActEnv = g.IS_REACT_ACT_ENVIRONMENT;

  const docListeners = new Map<string, Array<() => void>>();
  let visibilityState: "visible" | "hidden" = initialVisibility;

  const docObj: Record<string, unknown> = {
    nodeType: 9,
    activeElement: null,
    get visibilityState() {
      return visibilityState;
    },
    addEventListener(type: string, fn: () => void) {
      const list = docListeners.get(type) ?? [];
      list.push(fn);
      docListeners.set(type, list);
    },
    removeEventListener(type: string, fn: () => void) {
      const list = docListeners.get(type);
      if (!list) return;
      docListeners.set(
        type,
        list.filter((entry) => entry !== fn),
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
    let rawText = text;
    const node: MiniNode = {
      nodeType,
      tagName: tagName?.toUpperCase(),
      namespaceURI,
      parentNode: null,
      childNodes: [],
      ownerDocument: docObj,
      nodeValue: nodeType === 3 || nodeType === 8 ? text : undefined,
      data: nodeType === 3 || nodeType === 8 ? text : undefined,
      style: {
        setProperty: () => {},
        removeProperty: () => {},
        getPropertyValue: () => "",
      },
      attributes: attrs,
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
          node.nodeValue = rawText;
          node.data = rawText;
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
      addEventListener: () => {},
      removeEventListener: () => {},
    };
    return node;
  }

  docObj.createElement = (tag: string) => makeNode(1, tag);
  docObj.createElementNS = (ns: string, tag: string) => makeNode(1, tag, "", ns);
  docObj.createTextNode = (t: string) => makeNode(3, undefined, t);
  docObj.createComment = (t: string) => makeNode(8, undefined, t);
  docObj.createDocumentFragment = () => makeNode(11);
  docObj.documentElement = makeNode(1, "html");
  docObj.body = makeNode(1, "body");

  const container = makeNode(1, "div");
  (docObj.body as MiniNode).appendChild(container);

  const winObj: Record<string, unknown> = {
    document: docObj,
    HTMLIFrameElement: function HTMLIFrameElement() {},
    setInterval: globalThis.setInterval.bind(globalThis),
    clearInterval: globalThis.clearInterval.bind(globalThis),
    setTimeout: globalThis.setTimeout.bind(globalThis),
    clearTimeout: globalThis.clearTimeout.bind(globalThis),
    addEventListener: () => {},
    removeEventListener: () => {},
  };
  docObj.defaultView = winObj;

  g.window = winObj;
  g.document = docObj;
  g.Node = function Node() {};
  g.HTMLElement = function HTMLElement() {};
  g.IS_REACT_ACT_ENVIRONMENT = true;

  return {
    container,
    setVisibility(next: "visible" | "hidden") {
      visibilityState = next;
      for (const fn of [...(docListeners.get("visibilitychange") ?? [])]) {
        fn();
      }
    },
    cleanup() {
      g.window = prevWindow;
      g.document = prevDocument;
      g.Node = prevNode;
      g.HTMLElement = prevHTMLElement;
      g.IS_REACT_ACT_ENVIRONMENT = prevActEnv;
    },
  };
}

describe("Wave 11 Perf, Quick-Peek Batching, Deferred Report Bands & Visibility Polling", () => {
  beforeEach(() => {
    hoisted.graphqlMock.mockReset();
    hoisted.lazyQueryMock.mockClear();
    hoisted.roleState = {
      role: "admin",
      isAdmin: true,
      isClient: false,
      canToggleRole: true,
      setRole: vi.fn(),
    };
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("Item 5a: collapses staff Quick-Peek into a single GraphQL POST and skips ops fields for clients", async () => {
    const sampleSummary: QuickPeekReviewerSummary = {
      whatHappened: "Strong weekend turnout at H-E-B Mueller with 140 consumers sampled.",
      followUpQuestion: "Did the backroom restock arrive before 4 PM?",
      cached: true,
      source: "model",
      looksOff: [],
      feedback: {
        themes: ["Loved peach flavor"],
        competitorProducts: [],
        objections: [],
        purchaseIntent: "High",
      },
      visualQaNotes: ["Clean table display"],
      moderationFlags: [],
      safetyWarning: "",
    };

    const sampleAudit: QuickPeekReceiptAudit = {
      waitingCount: 0,
      flagsEnabled: true,
      totals: {
        product: "48.00",
        other: "0.00",
        unitemized: "0.00",
        fees: "0.00",
        tax: "3.96",
        total: "51.96",
        receipts: 1,
      },
      readings: [
        {
          id: "read-1",
          fileId: "file-1",
          fileUrl: "https://storage.googleapis.com/sparkio-new/recaps/r1.jpg",
          status: "read",
          merchant: "H-E-B",
          storeNumber: "102",
          address: "1801 E 51st St",
          city: "Austin",
          stateCode: "TX",
          ticketNumber: "9941",
          register: "4",
          receiptDate: "2026-12-10",
          purchaseTime: "11:15",
          subtotal: "48.00",
          fees: "0.00",
          tax: "3.96",
          total: "51.96",
          cardLast4: "4242",
          confidence: 0.98,
          arithmeticOk: true,
          arithmeticNote: "",
          model: "gpt-5",
          readAt: "2026-12-10T18:00:00Z",
          error: "",
          countedHere: true,
          alsoOnRecapUuids: [],
          lineItems: [],
        },
      ],
      flags: [],
    };

    hoisted.graphqlMock.mockResolvedValueOnce({
      data: {
        customRecap: {
          eventId: "RXZlbnQ6Nzc=",
          customRecapFiles: [
            {
              url: "https://storage.googleapis.com/sparkio-new/recaps/demo-1.jpg",
              displayUrl: "https://storage.googleapis.com/sparkio-new/recaps/demo-1.jpg",
              name: "Display",
              fileType: { name: "image" },
              fileRecapCategory: { name: "Table Set Up" },
            },
          ],
        },
        attendances: {
          edges: [{ node: { geofenceMismatchMiles: 2.4 } }],
        },
        recapReviewerSummary: sampleSummary,
        recapReceiptAudit: sampleAudit,
      },
    });

    const staffBundle = await fetchQuickPeekBundle(
      {
        uuid: "w11-staff-custom-1",
        id: "Q3VzdG9tUmVjYXA6NzAwMQ==",
        eventId: "RXZlbnQ6Nzc=",
        kind: "custom",
        name: "H-E-B Mueller",
        heroImage: null,
        fileCount: 1,
      },
      { includeOps: true },
    );

    expect(hoisted.graphqlMock).toHaveBeenCalledTimes(1);
    const [queryText, vars] = hoisted.graphqlMock.mock.calls[0] as [
      string,
      Record<string, unknown>,
    ];
    expect(queryText).toContain("query QuickPeekRecapBundle");
    expect(queryText).toContain("recapReviewerSummary");
    expect(queryText).toContain("recapReceiptAudit");
    expect(queryText).toContain("geofenceMismatchMiles");
    expect(vars).toMatchObject({
      uuid: "w11-staff-custom-1",
      recapId: "Q3VzdG9tUmVjYXA6NzAwMQ==",
      eventId: "RXZlbnQ6Nzc=",
      isCustom: true,
      isLegacy: false,
      includeAttendance: true,
      includeOps: true,
      includeReceiptAudit: true,
    });
    expect(staffBundle.photos).toHaveLength(1);
    expect(staffBundle.geofenceResolved).toBe(true);
    expect(staffBundle.geofenceMismatchMiles).toBe(2.4);
    expect(staffBundle.reviewerSummary?.whatHappened).toContain("H-E-B Mueller");
    expect(staffBundle.receiptAudit?.totals.total).toBe("51.96");

    // Preloaded RecapAiQaCard and RecapReceiptsPanel render without Relay useLazyLoadQuery
    const qaHtml = renderToStaticMarkup(
      <RecapAiQaCard
        recapId="Q3VzdG9tUmVjYXA6NzAwMQ=="
        isCustom
        compact
        preloadedSummary={sampleSummary}
        preloadedReady
      />,
    );
    expect(qaHtml).toContain("Strong weekend turnout at H-E-B Mueller");
    expect(qaHtml).toContain("No AI anomalies flagged.");

    const receiptsHtml = renderToStaticMarkup(
      <RecapReceiptsPanel
        recapId="Q3VzdG9tUmVjYXA6NzAwMQ=="
        preloadedAudit={sampleAudit}
        preloadedReady
      />,
    );
    expect(receiptsHtml).toContain("H-E-B");
    expect(receiptsHtml).toContain("$51.96");
    expect(hoisted.lazyQueryMock).not.toHaveBeenCalled();

    // Client mode skips all 3 ops fields via @include directives
    hoisted.graphqlMock.mockResolvedValueOnce({
      data: {
        customRecap: {
          eventId: "RXZlbnQ6ODg=",
          customRecapFiles: [],
        },
      },
    });
    await fetchQuickPeekBundle(
      {
        uuid: "w11-client-custom-2",
        id: "Q3VzdG9tUmVjYXA6NzAwMg==",
        eventId: "RXZlbnQ6ODg=",
        kind: "custom",
        name: "Sprouts Austin",
        heroImage: null,
        fileCount: 1,
      },
      { includeOps: false },
    );
    const [, clientVars] = hoisted.graphqlMock.mock.calls[1] as [
      string,
      Record<string, unknown>,
    ];
    expect(clientVars).toMatchObject({
      includeAttendance: false,
      includeOps: false,
      includeReceiptAudit: false,
    });

    // Scalar eventId is selected on slim list queries without nested event {
    expect(readSrc("src/api/queries/CustomRecapsListQuery.ts")).toContain("eventId");
    expect(readSrc("src/api/queries/RecapsListQuery.ts")).toContain("eventId");
    expect(readSrc("src/recap/SparkRecapsList.tsx")).toContain("rawEventId");
  });

  it("Item 5b: parallelizes RequestQuickPeekSheet detail + roster queries when eventId is known and falls back sequentially when absent", async () => {
    let resolveDetail!: (v: unknown) => void;
    let resolveRoster!: (v: unknown) => void;
    const detailDeferred = new Promise((r) => {
      resolveDetail = r;
    });
    const rosterDeferred = new Promise((r) => {
      resolveRoster = r;
    });

    hoisted.graphqlMock.mockImplementation((query: string) => {
      if (query.includes("RequestQuickPeekDetail")) return detailDeferred;
      if (query.includes("RequestQuickPeekRoster")) return rosterDeferred;
      return Promise.resolve({ data: {} });
    });

    prefetchRequestQuickPeekDetail({
      uuid: "w11-req-parallel-1",
      eventId: "RXZlbnQ6NTAx",
      venue: "Total Wine #501",
    });

    // Both POSTs are dispatched concurrently BEFORE either resolves!
    expect(hoisted.graphqlMock).toHaveBeenCalledTimes(2);
    expect(String(hoisted.graphqlMock.mock.calls[0]?.[0])).toContain(
      "RequestQuickPeekDetail",
    );
    expect(String(hoisted.graphqlMock.mock.calls[1]?.[0])).toContain(
      "RequestQuickPeekRoster",
    );
    expect(hoisted.graphqlMock.mock.calls[1]?.[1]).toEqual({
      eventId: "RXZlbnQ6NTAx",
    });

    resolveDetail({
      data: {
        request: {
          notes: "Bring ice",
          onsitePoc: "Sam",
          casesToBeShipped: 3,
          events: [{ id: "RXZlbnQ6NTAx", recaps: [], customRecaps: [] }],
        },
      },
    });
    resolveRoster({
      data: {
        ambassadorEvents: {
          edges: [
            {
              node: {
                isApproved: true,
                confirmedAt: "2026-12-10T10:00:00Z",
                ambassador: {
                  uuid: "ba-1",
                  rating: 4.9,
                  headshotUrl: null,
                  user: { firstName: "Jordan", lastName: "Lee" },
                },
              },
            },
          ],
        },
      },
    });
    await Promise.all([detailDeferred, rosterDeferred]);
    await Promise.resolve();

    // Fallback path when eventId is missing: detail first, then roster from events[0].id
    hoisted.graphqlMock.mockReset();
    let resolveFallbackDetail!: (v: unknown) => void;
    const fallbackDetailDeferred = new Promise((r) => {
      resolveFallbackDetail = r;
    });
    hoisted.graphqlMock.mockImplementation((query: string) => {
      if (query.includes("RequestQuickPeekDetail")) return fallbackDetailDeferred;
      return Promise.resolve({ data: { ambassadorEvents: { edges: [] } } });
    });

    prefetchRequestQuickPeekDetail({
      uuid: "w11-req-fallback-2",
      eventId: null,
      venue: "Kroger #602",
    });
    expect(hoisted.graphqlMock).toHaveBeenCalledTimes(1);
    expect(String(hoisted.graphqlMock.mock.calls[0]?.[0])).toContain(
      "RequestQuickPeekDetail",
    );

    resolveFallbackDetail({
      data: {
        request: {
          notes: "Sequential fallback",
          events: [{ id: "RXZlbnQ6NjAy", recaps: [], customRecaps: [] }],
        },
      },
    });
    await fallbackDetailDeferred;
    await Promise.resolve();
    await Promise.resolve();

    expect(hoisted.graphqlMock).toHaveBeenCalledTimes(2);
    expect(hoisted.graphqlMock.mock.calls[1]?.[1]).toEqual({
      eventId: "RXZlbnQ6NjAy",
    });
  });

  it("Item 6a: viewport-gates DeferredReportBand until IntersectionObserver intersects or forceMount activates", async () => {
    // SSR / missing IntersectionObserver fallback mounts children immediately
    const ssrHtml = renderToStaticMarkup(
      <DeferredReportBand anchorId="report-photos" minHeight={260}>
        <div id="report-photos">Photos content</div>
      </DeferredReportBand>,
    );
    expect(ssrHtml).toContain("Photos content");
    expect(ssrHtml).not.toContain('data-deferred-report-band="pending"');

    const dom = installMiniDom("visible");
    const g = globalThis as unknown as Record<string, unknown>;
    const prevIO = g.IntersectionObserver;
    let capturedCb: IntersectionObserverCallback | null = null;
    let capturedOptions: IntersectionObserverInit | undefined;
    const disconnectSpy = vi.fn();

    class FakeIntersectionObserver {
      constructor(
        cb: IntersectionObserverCallback,
        opts?: IntersectionObserverInit,
      ) {
        capturedCb = cb;
        capturedOptions = opts;
      }
      observe() {}
      unobserve() {}
      disconnect() {
        disconnectSpy();
      }
    }
    g.IntersectionObserver = FakeIntersectionObserver;

    try {
      const root = createRoot(dom.container as unknown as Element);

      await act(async () => {
        root.render(
          <DeferredReportBand anchorId="report-photos" minHeight={280}>
            <div id="report-photos">Deferred gallery</div>
          </DeferredReportBand>,
        );
      });

      expect(capturedOptions).toEqual({ rootMargin: "600px 0px" });
      expect(dom.container.textContent).not.toContain("Deferred gallery");
      expect(dom.container.firstChild?.getAttribute("id")).toBe("report-photos");
      expect(
        dom.container.firstChild?.getAttribute("data-deferred-report-band"),
      ).toBe("pending");

      // Intersection triggers mount and drops the placeholder wrapper
      await act(async () => {
        capturedCb?.(
          [{ isIntersecting: true } as IntersectionObserverEntry],
          {} as IntersectionObserver,
        );
      });
      expect(dom.container.textContent).toContain("Deferred gallery");
      expect(disconnectSpy).toHaveBeenCalled();

      // Separate instance verifies forceMount mounts immediately without intersection
      await act(async () => {
        root.render(
          <DeferredReportBand key="force-test" forceMount={false}>
            <div>Print-ready panel</div>
          </DeferredReportBand>,
        );
      });
      expect(dom.container.textContent).not.toContain("Print-ready panel");

      await act(async () => {
        root.render(
          <DeferredReportBand key="force-test" forceMount>
            <div>Print-ready panel</div>
          </DeferredReportBand>,
        );
      });
      expect(dom.container.textContent).toContain("Print-ready panel");

      await act(async () => {
        root.unmount();
      });
    } finally {
      g.IntersectionObserver = prevIO;
      dom.cleanup();
    }

    const reportsSrc = readSrc("src/components/pages/reports/SparkReports.tsx");
    expect(reportsSrc).toContain("DeferredReportBand");
    expect(reportsSrc).toContain("forceMountBands");
    expect(reportsSrc).toContain('"beforeprint"');
    expect(reportsSrc).toContain('anchorId="report-photos"');
    for (const anchor of [
      'id="report-efficiency"',
      'id="report-markets"',
      'id="report-themes"',
      'id="report-competitors"',
      'id="report-shelf"',
    ]) {
      expect(reportsSrc).toContain(anchor);
    }
  });

  it("Item 6b: scopes /account-map wave selection to listStores and guards pin repair for clients", () => {
    const mapSrc = readSrc("src/components/pages/map/SparkAccountMap.tsx");
    expect(mapSrc).toContain("const { canToggleRole, isClient } = useSparkRole();");
    expect(mapSrc).toContain("if (!canToggleRole || isClient) return;");
    expect(mapSrc).toContain(
      "listStores.length > 0 && listStores.every((s) => selectedWaveMap.has(s.key))",
    );
    expect(mapSrc).toContain("selectManyWaveStores(listStores.map(toWaveStore))");
    expect(mapSrc).toContain(
      "(filtering || Boolean(activeMapBounds)) && listStores.length > 0 && listStores.length <= 50",
    );
    expect(mapSrc).toContain("Book wave ({listStores.length}) →");
    expect(mapSrc).toContain("filteredCount={listStores.length}");

    // Preserve critical source invariants
    expect(mapSrc).toContain("accountMapPageSize(!canToggleRole)");
    expect(mapSrc).toContain('from "./accountMapIntelApi"');
    expect(mapSrc).toContain("memo(function StoreRow");
    expect(mapSrc).toContain("Launch Wave Schedule →");
    expect(mapSrc).not.toContain("#c5f546");
    expect(mapSrc).not.toContain("#fde047");
    expect(mapSrc).not.toContain("#7dd3fc");

    const popoverSrc = readSrc(
      "src/components/pages/map/AccountMapFiltersPopover.tsx",
    );
    expect(popoverSrc).toContain(
      "{filteredCount > 0 && (filtering || hasActiveMapBounds) ? (",
    );
  });

  it("Item 7: pauses polling while hidden, catches up on visibilitychange, and wires live boards cleanly", async () => {
    vi.useFakeTimers();
    const dom = installMiniDom("visible");
    const calls: number[] = [];

    function PollProbe({ version }: { version: number }) {
      useVisibilityInterval(() => {
        calls.push(version);
      }, 60_000);
      return <span>{version}</span>;
    }

    try {
      const root = createRoot(dom.container as unknown as Element);
      await act(async () => {
        root.render(<PollProbe version={1} />);
      });

      // Normal visible tick fires
      await act(async () => {
        vi.advanceTimersByTime(60_000);
      });
      expect(calls).toEqual([1]);

      // Update callback without resetting timer; hide tab -> interval ticks are skipped
      await act(async () => {
        root.render(<PollProbe version={2} />);
      });
      dom.setVisibility("hidden");
      await act(async () => {
        vi.advanceTimersByTime(180_000);
      });
      expect(calls).toEqual([1]);

      // Returning to visible after missed ticks catches up immediately with latest callback
      await act(async () => {
        dom.setVisibility("visible");
      });
      expect(calls).toEqual([1, 2]);

      // Brief tab switch (< intervalMs, no missed tick) does NOT spuriously fire
      await act(async () => {
        vi.advanceTimersByTime(15_000);
        dom.setVisibility("hidden");
        vi.advanceTimersByTime(10_000);
        dom.setVisibility("visible");
      });
      expect(calls).toEqual([1, 2]);

      await act(async () => {
        root.unmount();
      });
    } finally {
      dom.cleanup();
    }

    const liveBoard = readSrc(
      "src/components/pages/staffing/SparkLiveBoard.tsx",
    );
    expect(liveBoard).toContain("useVisibilityInterval(");
    expect(liveBoard).not.toContain("window.setInterval");
    expect(liveBoard).toContain("{canToggleRole ? (");
    expect(liveBoard).toContain("NoShowCascadeAlertsQuery");

    const today = readSrc("src/components/pages/today/SparkToday.tsx");
    expect(today).toContain("useVisibilityInterval(");
    expect(today).not.toContain("window.setInterval");
    expect(today.toLowerCase()).not.toContain("mobile app");

    const clientLive = readSrc(
      "src/components/pages/staffing/SparkClientLive.tsx",
    );
    expect(clientLive).toContain("useVisibilityInterval(");
    expect(clientLive).not.toContain("window.setInterval");
  });
});
