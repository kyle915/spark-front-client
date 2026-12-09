import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const hoisted = vi.hoisted(() => {
  const approvedNode = {
    id: "Q3VzdG9tUmVjYXA6OTk=",
    uuid: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
    name: "Tom Thumb 2580",
    createdAt: "2026-12-06T16:00:00Z",
    eventDate: "2026-12-06",
    eventRetailer: "Tom Thumb 2580",
    eventState: "TX",
    approved: true,
    approvedAt: "2026-12-06T20:28:00Z",
    approvedBy: { firstName: "Kyle", lastName: "C", username: "kyle" },
    fileCount: 1,
    heroImageUrl: null,
    totalEngagements: 17,
    consumersSampled: 17,
    productsSold: 0,
    isDryDemo: false,
    peopleEngaged: 17,
    cansSold: null,
    packsSold: null,
    accountSpendAmount: 33,
    ambassadorName: "Germanely P.",
    isExternalBa: false,
    isThirdParty: false,
    excludeFromAggregates: false,
    sourceLabel: "",
    storeMappingStatus: "",
    ambassadorId: null,
    requestUuid: null,
    requestShortId: null,
    requestType: "Retail Sampling",
    shareToken: "tok-1",
    sharedAt: null,
    archivedAt: null,
    event: {
      id: "RXZlbnQ6MQ==",
      uuid: "11111111-1111-1111-1111-111111111111",
      name: "Tom Thumb 2580",
      date: "2026-12-06",
      request: {
        uuid: "22222222-2222-2222-2222-222222222222",
        shortId: "REQ-1",
        typeOfEvent: "Retail Sampling",
      },
      venue: { name: "Tom Thumb 2580", state: "TX" },
    },
  };
  const draftNode = {
    ...approvedNode,
    id: "Q3VzdG9tUmVjYXA6MTAw",
    uuid: "bbbbbbbb-cccc-dddd-eeee-ffffffffffff",
    name: "Kroger 412",
    eventRetailer: "Kroger 412",
    approved: false,
    approvedAt: null,
    approvedBy: null,
  };
  return {
    isClient: false,
    useDraft: false,
    kindsRes: { recapListKinds: { hasLegacy: false, hasCustom: true } },
    customApprovedRes: {
      customRecaps: {
        totalCount: 1,
        pageInfo: { endCursor: null, hasNextPage: false },
        edges: [{ node: approvedNode }],
      },
    },
    customDraftRes: {
      customRecaps: {
        totalCount: 1,
        pageInfo: { endCursor: null, hasNextPage: false },
        edges: [{ node: draftNode }],
      },
    },
    legacyRes: {
      recaps: {
        totalCount: 0,
        pageInfo: { endCursor: null, hasNextPage: false },
        edges: [],
      },
    },
    rmmRes: { users: { edges: [] } },
    emptyRes: {},
  };
});

vi.mock("@/hooks/useSparkRole", () => ({
  default: () => ({
    role: hoisted.isClient ? "client" : "admin",
    isClient: hoisted.isClient,
    isAdmin: !hoisted.isClient,
    canToggleRole: true,
    setRole: vi.fn(),
  }),
  useSparkRole: () => ({
    role: hoisted.isClient ? "client" : "admin",
    isClient: hoisted.isClient,
    isAdmin: !hoisted.isClient,
    canToggleRole: true,
    setRole: vi.fn(),
  }),
}));

vi.mock("@/layout/Layout", () => ({
  default: ({ children }: { children: ReactNode }) => (
    <div data-testid="layout">{children}</div>
  ),
}));

vi.mock("@/shared/SparkSheet", () => ({
  default: ({
    open,
    title,
    footer,
    children,
  }: {
    open: boolean;
    title: string;
    footer?: ReactNode;
    children: ReactNode;
  }) =>
    open ? (
      <div data-testid="mock-spark-sheet" aria-label={title}>
        {children}
        {footer}
      </div>
    ) : null,
}));

vi.mock("react-relay/hooks", () => ({
  useRelayEnvironment: () => hoisted.emptyRes,
  useMutation: () => [vi.fn(), false],
  useLazyLoadQuery: (query: unknown) => {
    const q = query as {
      params?: { name?: string };
      default?: { params?: { name?: string } };
    };
    const name = q?.params?.name ?? q?.default?.params?.name ?? "";
    if (name.includes("RecapListKinds")) return hoisted.kindsRes;
    if (name.includes("CustomRecapsList")) {
      return hoisted.useDraft
        ? hoisted.customDraftRes
        : hoisted.customApprovedRes;
    }
    if (name.includes("RecapsList")) return hoisted.legacyRes;
    if (name.includes("RmmClients")) return hoisted.rmmRes;
    return hoisted.emptyRes;
  },
}));

vi.mock("relay-runtime", async (importOriginal) => {
  const actual = await importOriginal<typeof import("relay-runtime")>();
  return {
    ...actual,
    fetchQuery: () => ({
      toPromise: async () => ({
        recapListKinds: { hasLegacy: false, hasCustom: true },
        recapReviewFlags: [],
        recapReviewTriage: [],
      }),
    }),
  };
});

vi.mock("@/recap/useRecapTypeCounts", () => ({
  useRecapTypeCounts: () => ({ counts: null, loading: false }),
}));

vi.mock("@/recap/useQuickPeekPhotos", () => ({
  useQuickPeekPhotos: () => ({ photos: [], loadingPhotos: false }),
  fetchQuickPeekPhotos: async () => [],
  prefetchQuickPeekPhotos: () => {},
}));

vi.mock("@/recap/RecapAiQaCard", () => ({
  RecapAiQaCard: () => null,
}));

vi.mock("@/recap/prefetchRecapDetail", () => ({
  prefetchRecapDetails: () => {},
}));

vi.mock("@/hooks/useSidebarCounts", () => ({
  default: () => ({}),
  refreshSidebarCounts: () => {},
}));

vi.mock("@/motion/CountReel", () => ({
  CountReel: ({ value }: { value: number }) => <span>{value}</span>,
}));

import { useAuthStore } from "@/store/authStore";
import {
  buildTerritoryStorageKey,
  useActiveTerritoryScope,
  useTerritoryStore,
  type ActiveTerritoryScope,
} from "@/store/territoryStore";
import SparkRecapsList from "./SparkRecapsList";

type EventListenerEntry = {
  fn: (event: ShimEvent) => void;
  capture: boolean;
};

interface ShimEvent {
  type: string;
  bubbles: boolean;
  cancelable: boolean;
  button: number;
  metaKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
  target: ShimNode | null;
  currentTarget: ShimNode | null;
  defaultPrevented: boolean;
  propagationStopped: boolean;
  preventDefault: () => void;
  stopPropagation: () => void;
  stopImmediatePropagation: () => void;
}

interface ShimNode {
  nodeType: number;
  tagName?: string;
  namespaceURI?: string;
  parentNode: ShimNode | null;
  childNodes: ShimNode[];
  ownerDocument: Record<string, unknown>;
  nodeValue?: string;
  data?: string;
  style: Record<string, unknown>;
  attributes: Map<string, string>;
  dataset: Record<string, string>;
  classList: {
    add: () => void;
    remove: () => void;
    contains: () => boolean;
    toggle: () => void;
  };
  value: string;
  checked: boolean;
  disabled: boolean;
  type: string;
  firstChild: ShimNode | null;
  lastChild: ShimNode | null;
  nextSibling: ShimNode | null;
  previousSibling: ShimNode | null;
  textContent: string;
  innerHTML: string;
  className: string;
  appendChild: (c: ShimNode) => ShimNode;
  insertBefore: (c: ShimNode, ref: ShimNode | null) => ShimNode;
  removeChild: (c: ShimNode) => ShimNode;
  replaceChild: (next: ShimNode, prev: ShimNode) => ShimNode;
  setAttribute: (k: string, v: string) => void;
  getAttribute: (k: string) => string | null;
  removeAttribute: (k: string) => void;
  hasAttribute: (k: string) => boolean;
  addEventListener: (
    type: string,
    fn: (e: ShimEvent) => void,
    opts?: boolean | { capture?: boolean },
  ) => void;
  removeEventListener: (
    type: string,
    fn: (e: ShimEvent) => void,
    opts?: boolean | { capture?: boolean },
  ) => void;
  dispatchEvent: (event: ShimEvent) => boolean;
  click: () => void;
  contains: (other: ShimNode | null) => boolean;
  focus: () => void;
  blur: () => void;
}

function makeShimEvent(type: string, bubbles = true): ShimEvent {
  const evt: ShimEvent = {
    type,
    bubbles,
    cancelable: true,
    button: 0,
    metaKey: false,
    ctrlKey: false,
    shiftKey: false,
    altKey: false,
    target: null,
    currentTarget: null,
    defaultPrevented: false,
    propagationStopped: false,
    preventDefault() {
      evt.defaultPrevented = true;
    },
    stopPropagation() {
      evt.propagationStopped = true;
    },
    stopImmediatePropagation() {
      evt.propagationStopped = true;
    },
  };
  return evt;
}

function installDomShim(): {
  container: ShimNode;
  cleanup: () => void;
} {
  const g = globalThis as unknown as Record<string, unknown>;
  const prevWindow = g.window;
  const prevDocument = g.document;
  const prevNode = g.Node;
  const prevHTMLElement = g.HTMLElement;
  const prevActEnv = g.IS_REACT_ACT_ENVIRONMENT;

  const docObj: Record<string, unknown> = {
    nodeType: 9,
    activeElement: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => true,
  };

  function makeNode(
    nodeType: number,
    tagName?: string,
    text = "",
    namespaceURI = "http://www.w3.org/1999/xhtml",
  ): ShimNode {
    const attrs = new Map<string, string>();
    const listeners = new Map<string, EventListenerEntry[]>();
    let rawText = text;
    let rawValue = "";
    let rawChecked = false;

    const node: ShimNode = {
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
      dataset: {},
      classList: {
        add: () => {},
        remove: () => {},
        contains: () => false,
        toggle: () => {},
      },
      get value() {
        return rawValue;
      },
      set value(v: string) {
        rawValue = String(v ?? "");
        attrs.set("value", rawValue);
      },
      get checked() {
        return rawChecked;
      },
      set checked(v: boolean) {
        rawChecked = Boolean(v);
      },
      get disabled() {
        return attrs.has("disabled");
      },
      set disabled(v: boolean) {
        if (v) attrs.set("disabled", "");
        else attrs.delete("disabled");
      },
      get type() {
        return attrs.get("type") ?? "";
      },
      set type(v: string) {
        attrs.set("type", String(v));
      },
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
      appendChild(child: ShimNode) {
        return node.insertBefore(child, null);
      },
      insertBefore(child: ShimNode, ref: ShimNode | null) {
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
      removeChild(child: ShimNode) {
        const idx = node.childNodes.indexOf(child);
        if (idx >= 0) node.childNodes.splice(idx, 1);
        child.parentNode = null;
        return child;
      },
      replaceChild(next: ShimNode, prev: ShimNode) {
        node.insertBefore(next, prev);
        return node.removeChild(prev);
      },
      setAttribute(k: string, v: string) {
        attrs.set(k, String(v));
        if (k === "value") rawValue = String(v);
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
      addEventListener(type, fn, opts) {
        const capture =
          typeof opts === "boolean" ? opts : Boolean(opts?.capture);
        const list = listeners.get(type) ?? [];
        list.push({ fn, capture });
        listeners.set(type, list);
      },
      removeEventListener(type, fn, opts) {
        const capture =
          typeof opts === "boolean" ? opts : Boolean(opts?.capture);
        const list = listeners.get(type);
        if (!list) return;
        listeners.set(
          type,
          list.filter((e) => !(e.fn === fn && e.capture === capture)),
        );
      },
      dispatchEvent(event: ShimEvent) {
        event.target = node;
        const path: ShimNode[] = [];
        let cur: ShimNode | null = node;
        while (cur) {
          path.push(cur);
          cur = cur.parentNode;
        }
        for (let i = path.length - 1; i >= 0; i -= 1) {
          if (event.propagationStopped) break;
          const el = path[i];
          const entries =
            (el as unknown as { __listeners?: Map<string, EventListenerEntry[]> })
              .__listeners?.get(event.type) ?? [];
          for (const entry of entries) {
            if (!entry.capture) continue;
            event.currentTarget = el;
            entry.fn(event);
          }
        }
        for (let i = 0; i < path.length; i += 1) {
          if (event.propagationStopped) break;
          if (i > 0 && !event.bubbles) break;
          const el = path[i];
          const entries =
            (el as unknown as { __listeners?: Map<string, EventListenerEntry[]> })
              .__listeners?.get(event.type) ?? [];
          for (const entry of entries) {
            if (entry.capture) continue;
            event.currentTarget = el;
            entry.fn(event);
          }
        }
        return !event.defaultPrevented;
      },
      click() {
        node.dispatchEvent(makeShimEvent("click", true));
      },
      contains(target: ShimNode | null) {
        let cur = target;
        while (cur) {
          if (cur === node) return true;
          cur = cur.parentNode;
        }
        return false;
      },
      focus: () => {},
      blur: () => {},
    };
    (node as unknown as { __listeners: Map<string, EventListenerEntry[]> }).__listeners =
      listeners;
    return node;
  }

  docObj.createElement = (tag: string) => makeNode(1, tag);
  docObj.createElementNS = (ns: string, tag: string) => makeNode(1, tag, "", ns);
  docObj.createTextNode = (t: string) => makeNode(3, undefined, t);
  docObj.createComment = (t: string) => makeNode(8, undefined, t);
  docObj.createDocumentFragment = () => makeNode(11);
  docObj.documentElement = makeNode(1, "html");
  docObj.head = makeNode(1, "head");
  docObj.body = makeNode(1, "body");
  docObj.getElementById = () => null;
  docObj.querySelector = () => null;
  docObj.querySelectorAll = () => [];

  const container = makeNode(1, "div");
  (docObj.body as ShimNode).appendChild(container);

  const winObj: Record<string, unknown> = {
    document: docObj,
    HTMLIFrameElement: function HTMLIFrameElement() {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => true,
    setTimeout: globalThis.setTimeout.bind(globalThis),
    clearTimeout: globalThis.clearTimeout.bind(globalThis),
    location: {
      origin: "https://client.igniteproductions.co",
      pathname: "/recaps/list",
    },
  };
  docObj.defaultView = winObj;

  g.window = winObj;
  g.document = docObj;
  g.Node = function Node() {};
  g.HTMLElement = function HTMLElement() {};
  g.IS_REACT_ACT_ENVIRONMENT = true;

  return {
    container,
    cleanup: () => {
      g.window = prevWindow;
      g.document = prevDocument;
      g.Node = prevNode;
      g.HTMLElement = prevHTMLElement;
      g.IS_REACT_ACT_ENVIRONMENT = prevActEnv;
    },
  };
}

function collectNodes(root: ShimNode): ShimNode[] {
  const out: ShimNode[] = [];
  const walk = (n: ShimNode) => {
    out.push(n);
    for (const c of n.childNodes) walk(c);
  };
  walk(root);
  return out;
}

function LocationEcho() {
  const loc = useLocation();
  return (
    <div data-testid="full-recap-page">
      {loc.pathname}
      {loc.search}
    </div>
  );
}

describe("SparkRecapsList stability & Quick Peek Open full recap navigation", () => {
  let dom: { container: ShimNode; cleanup: () => void };

  beforeEach(() => {
    vi.useFakeTimers();
    dom = installDomShim();
    useAuthStore.setState({
      token: null,
      tenantId: "VGVuYW50OjE=",
      tenantUuid: "tenant-uuid-1",
      tenantSlug: "liquid-death",
      user: { id: "VXNlcjox", uuid: "user-1", email: "kyle@ignite.co" } as never,
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    dom.cleanup();
  });

  it("keeps useActiveTerritoryScope referentially stable across re-renders in admin and client modes", async () => {
    const captured: ActiveTerritoryScope[] = [];
    function Probe({ tick }: { tick: number }) {
      captured.push(useActiveTerritoryScope());
      return <span>{tick}</span>;
    }

    hoisted.isClient = false;
    const root = createRoot(dom.container as unknown as Element);
    await act(async () => {
      root.render(<Probe tick={1} />);
    });
    await act(async () => {
      root.render(<Probe tick={2} />);
    });
    expect(captured.length).toBeGreaterThanOrEqual(2);
    expect(captured[captured.length - 1]).toBe(captured[captured.length - 2]);

    hoisted.isClient = true;
    await act(async () => {
      useTerritoryStore.setState({
        activeContextKey: buildTerritoryStorageKey("VXNlcjox", "tenant-uuid-1"),
        territory: { states: ["TX"], chains: ["Kroger"], mode: "territory" },
      });
    });
    const beforeLen = captured.length;
    await act(async () => {
      root.render(<Probe tick={3} />);
    });
    await act(async () => {
      root.render(<Probe tick={4} />);
    });
    expect(captured.length).toBeGreaterThanOrEqual(beforeLen + 2);
    expect(captured[captured.length - 1]).toBe(captured[captured.length - 2]);
    expect(captured[captured.length - 1].active).toBe(true);

    await act(async () => {
      useTerritoryStore.setState({
        territory: { states: [], chains: [], mode: "national" },
      });
      root.unmount();
    });
  });

  it("renders Admin /recaps/list Needs review without React #185 and opens full recap from Quick Peek", async () => {
    hoisted.isClient = false;
    hoisted.useDraft = true;
    const root = createRoot(dom.container as unknown as Element);
    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={["/recaps/list"]}>
          <Routes>
            <Route path="/recaps/list" element={<SparkRecapsList />} />
            <Route path="/recap/view-custom/:uuid" element={<LocationEcho />} />
          </Routes>
        </MemoryRouter>,
      );
      await vi.runAllTimersAsync();
    });

    const rowLink = collectNodes(dom.container).find(
      (n) =>
        n.tagName === "A" &&
        n.getAttribute("href")?.includes("bbbbbbbb-cccc-dddd-eeee-ffffffffffff"),
    );
    expect(rowLink).toBeDefined();

    await act(async () => {
      rowLink!.click();
      await vi.dynamicImportSettled();
    });

    const openFullEl = collectNodes(dom.container).find(
      (n) => n.tagName === "A" && n.textContent.includes("Open full recap"),
    );
    expect(openFullEl).toBeDefined();
    expect(openFullEl!.getAttribute("href")).toContain(
      "/recap/view-custom/bbbbbbbb-cccc-dddd-eeee-ffffffffffff",
    );

    await act(async () => {
      openFullEl!.click();
    });

    expect(dom.container.textContent).toContain(
      "/recap/view-custom/bbbbbbbb-cccc-dddd-eeee-ffffffffffff",
    );

    await act(async () => {
      root.unmount();
    });
  });

  it("navigates to full recap when clicking Open full recap in Quick Peek (Client)", async () => {
    hoisted.isClient = true;
    hoisted.useDraft = false;
    const root = createRoot(dom.container as unknown as Element);
    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={["/recaps/list"]}>
          <Routes>
            <Route path="/recaps/list" element={<SparkRecapsList />} />
            <Route path="/recap/view-custom/:uuid" element={<LocationEcho />} />
          </Routes>
        </MemoryRouter>,
      );
      await vi.runAllTimersAsync();
    });

    const cardLink = collectNodes(dom.container).find(
      (n) =>
        n.tagName === "A" &&
        n.getAttribute("aria-label") === "Open recap Tom Thumb 2580",
    );
    expect(cardLink).toBeDefined();

    await act(async () => {
      cardLink!.click();
      await vi.dynamicImportSettled();
    });

    const openFullEl = collectNodes(dom.container).find(
      (n) => n.tagName === "A" && n.textContent.includes("Open full recap"),
    );
    expect(openFullEl).toBeDefined();
    expect(openFullEl!.getAttribute("href")).toContain(
      "/recap/view-custom/aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
    );

    await act(async () => {
      openFullEl!.click();
    });

    expect(dom.container.textContent).toContain(
      "/recap/view-custom/aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
    );

    await act(async () => {
      root.unmount();
    });
  });
});
