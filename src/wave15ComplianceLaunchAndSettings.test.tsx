import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const hoisted = vi.hoisted(() => ({
  navigateMock: vi.fn(),
  showAlertMock: vi.fn(),
  lazyQueryMock: vi.fn<(...args: unknown[]) => unknown>(() => ({})),
  useMutationQueue: [] as Array<[ReturnType<typeof vi.fn>, boolean]>,
  mutationHandlerMap: new Map<unknown, ReturnType<typeof vi.fn>>(),
  commitMutationMock: vi.fn(),
  executeGraphQLMock: vi.fn(),
  refreshSidebarCountsMock: vi.fn(),
  isAdminRef: { current: true },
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
  useMutation: (mutation: unknown) => {
    const fn = hoisted.mutationHandlerMap.get(mutation) ?? vi.fn();
    return [fn, false] as const;
  },
  useRelayEnvironment: () => ({ __mockEnv: true }),
}));

vi.mock("relay-runtime", async () => {
  const actual =
    await vi.importActual<typeof import("relay-runtime")>("relay-runtime");
  return {
    ...actual,
    commitMutation: (...args: unknown[]) => hoisted.commitMutationMock(...args),
  };
});

vi.mock("@/api/relay/environment", () => ({
  executeAuthenticatedGraphQL: (...args: unknown[]) =>
    hoisted.executeGraphQLMock(...args),
  isAuthErrorMessage: () => false,
}));

vi.mock("@/hooks/useSidebarCounts", () => ({
  refreshSidebarCounts: (...args: unknown[]) =>
    hoisted.refreshSidebarCountsMock(...args),
}));

vi.mock("@/layout/Layout", () => ({
  default: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="mock-layout">{children}</div>
  ),
}));

vi.mock("@/components/pages/walkups/CheckinQr", () => ({
  default: ({ url }: { url: string }) => <div data-testid="mock-qr">{url}</div>,
}));

vi.mock("@/components/pages/talent/BAProfileModal", () => ({
  default: ({
    ambassadorUuid,
    fallbackName,
    onClose,
  }: {
    ambassadorUuid: string;
    fallbackName?: string;
    onClose: () => void;
  }) => (
    <div data-testid="mock-ba-profile-modal" data-uuid={ambassadorUuid}>
      <span>{fallbackName}</span>
      <button type="button" onClick={onClose}>
        Close profile
      </button>
    </div>
  ),
}));

vi.mock("@/components/integrations/LinkedSheetIntegrationPanel", () => ({
  default: () => <div data-testid="mock-linked-sheet-panel" />,
}));

vi.mock("@/components/settings/AdminAiSpendCard", () => ({
  default: () => <div data-testid="mock-ai-spend-card" />,
}));

vi.mock("@/hooks/useLinkedSheetUrl", () => ({
  default: () => ({
    url: "https://docs.google.com/spreadsheets/d/abc123",
    setUrl: vi.fn(async () => ({ ok: true })),
    saving: false,
  }),
  useLinkedSheetUrl: () => ({
    url: "https://docs.google.com/spreadsheets/d/abc123",
    setUrl: vi.fn(async () => ({ ok: true })),
    saving: false,
  }),
}));

vi.mock("@/hooks/useSparkRole", () => ({
  default: () => ({
    role: hoisted.isAdminRef.current ? "admin" : "client",
    isAdmin: hoisted.isAdminRef.current,
    isClient: !hoisted.isAdminRef.current,
    canToggleRole: true,
    setRole: vi.fn(),
  }),
  useSparkRole: () => ({
    role: hoisted.isAdminRef.current ? "admin" : "client",
    isAdmin: hoisted.isAdminRef.current,
    isClient: !hoisted.isAdminRef.current,
    canToggleRole: true,
    setRole: vi.fn(),
  }),
}));

vi.mock("@/store/alertStore", () => ({
  useAlertStore: (selector?: (s: { showAlert: typeof hoisted.showAlertMock }) => unknown) => {
    const state = { showAlert: hoisted.showAlertMock };
    return typeof selector === "function" ? selector(state) : state;
  },
}));

import {
  AnalyzeAmbassadorDocumentMutation,
  VerifyAmbassadorDocumentMutation,
} from "@/api/mutations/ComplianceDocumentsMutations";
import { CreateAnnouncementMutation } from "@/api/mutations/CreateAnnouncementMutation";
import { DeleteAnnouncementMutation } from "@/api/mutations/DeleteAnnouncementMutation";
import { resetEscapeLayersForTesting } from "@/hooks/useEscapeClose";
import { useAuthStore } from "@/store/authStore";
import SparkComplianceQueue from "@/components/pages/people/SparkComplianceQueue";
import SparkPendingAmbassadors from "@/components/pages/people/SparkPendingAmbassadors";
import SparkNewClient from "@/components/pages/clients/SparkNewClient";
import SparkAnnouncements from "@/components/pages/announcements/SparkAnnouncements";
import SparkSettings from "@/components/pages/settings/SparkSettings";

const ROOT = resolve(__dirname, "..");
const readSrc = (rel: string) => readFileSync(resolve(ROOT, rel), "utf8");

/* ───────────────────── Lightweight Interactive Mini-DOM ───────────────────── */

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
  defaultValue: string;
  checked: boolean;
  defaultChecked: boolean;
  selected: boolean;
  defaultSelected: boolean;
  indeterminate: boolean;
  disabled: boolean;
  multiple: boolean;
  readonly options: MiniNode[];
  type: string;
  firstChild: MiniNode | null;
  lastChild: MiniNode | null;
  nextSibling: MiniNode | null;
  previousSibling: MiniNode | null;
  textContent: string;
  innerHTML: string;
  className: string;
  focus: () => void;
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
    let rawValue = "";
    let rawDefaultValue = "";
    let dirtyValue = false;
    let rawChecked = false;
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
      get value() {
        return rawValue;
      },
      set value(v: string) {
        dirtyValue = true;
        rawValue = v == null ? "" : String(v);
      },
      get defaultValue() {
        return rawDefaultValue;
      },
      set defaultValue(v: string) {
        rawDefaultValue = v == null ? "" : String(v);
        if (!dirtyValue) rawValue = rawDefaultValue;
      },
      get checked() {
        return rawChecked;
      },
      set checked(v: boolean) {
        rawChecked = Boolean(v);
      },
      defaultChecked: false,
      selected: false,
      defaultSelected: false,
      indeterminate: false,
      disabled: false,
      multiple: false,
      get options() {
        return node.querySelectorAll("option");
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
          return;
        }
        if (tagName?.toUpperCase() === "TEXTAREA" && !dirtyValue) {
          rawValue = String(val);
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
      focus() {
        docObj.activeElement = node;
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
        if (k === "disabled") node.disabled = true;
      },
      getAttribute(k: string) {
        return attrs.get(k) ?? null;
      },
      removeAttribute(k: string) {
        attrs.delete(k);
        if (k === "disabled") node.disabled = false;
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
        return node.querySelectorAll(selector)[0] ?? null;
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

  function invokeReactProp(node: MiniNode, propName: string, payload: unknown) {
    const reactPropsKey = Object.keys(node).find((k) =>
      k.startsWith("__reactProps$"),
    );
    if (!reactPropsKey) return false;
    const props = (node as unknown as Record<string, Record<string, unknown>>)[
      reactPropsKey
    ];
    const fn = props?.[propName];
    if (typeof fn === "function") {
      fn(payload);
      return true;
    }
    return false;
  }

  function setValue(node: MiniNode, next: string) {
    node.value = next;
    if (
      !invokeReactProp(node, "onChange", {
        target: node,
        currentTarget: node,
        preventDefault: () => {},
        stopPropagation: () => {},
      })
    ) {
      dispatchNodeEvent(node, "input");
      dispatchNodeEvent(node, "change");
    }
  }

  function toggleCheckbox(node: MiniNode) {
    node.checked = !node.checked;
    if (
      !invokeReactProp(node, "onChange", {
        target: node,
        currentTarget: node,
        preventDefault: () => {},
        stopPropagation: () => {},
      })
    ) {
      dispatchNodeEvent(node, "click");
      dispatchNodeEvent(node, "change");
    }
  }

  return {
    container,
    body: docObj.body as MiniNode,
    findAll,
    byTestId: (id: string) =>
      findAll(container, (n) => n.getAttribute("data-testid") === id)[0] ??
      null,
    click: (node: MiniNode) => {
      if (node.disabled) return;
      dispatchNodeEvent(node, "click");
    },
    setValue,
    toggleCheckbox,
    pressEscape: () =>
      dispatchNodeEvent(docObj.body as MiniNode, "keydown", { key: "Escape" }),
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

let activeCleanup: (() => void) | null = null;
let activeRoot: ReturnType<typeof createRoot> | null = null;

beforeEach(() => {
  vi.clearAllMocks();
  hoisted.mutationHandlerMap.clear();
  hoisted.isAdminRef.current = true;
  useAuthStore.setState({
    tenantId: "Tenant:10",
    tenantUuid: "uuid-tenant-10",
    tenantSlug: "acme-drinks",
    tenantMeta: {
      logo: null,
      requestUrlName: "acme-drinks",
      checkinCode: "AC-123456",
    },
  });
});

afterEach(() => {
  if (activeRoot) {
    act(() => {
      activeRoot?.unmount();
    });
    activeRoot = null;
  }
  if (activeCleanup) {
    activeCleanup();
    activeCleanup = null;
  }
});

/* ───────────────────── Item #6a: Compliance Review Queue ───────────────────── */

describe("Wave 15 Item #6a — SparkComplianceQueue side-by-side preview triage, bulk verify & BA profile jump", () => {
  const sampleQueueData = {
    complianceDocumentsSummary: {
      pendingCount: 2,
      expiringSoonCount: 1,
      expiredCount: 0,
      totalAttentionCount: 3,
    },
    complianceDocumentsQueue: [
      {
        id: "doc-1",
        uuid: "doc-uuid-1",
        ambassadorId: "amb-1",
        ambassadorUuid: "ba-uuid-maya",
        ambassadorName: "Maya Rivera",
        ambassadorEmail: "maya@example.com",
        docType: "alcohol_cert",
        docTypeLabel: "Alcohol Server Cert",
        title: "TABC Certificate 2026",
        fileUrl: "https://cdn.example.com/certs/maya-tabc.jpg",
        originalFilename: "maya-tabc.jpg",
        expiresOn: null,
        expiryState: "valid",
        status: "active",
        verificationStatus: "pending",
        verifiedByName: null,
        verifiedAt: null,
        rejectionReason: null,
        createdAt: "2026-12-10T12:00:00Z",
        aiVerification: null,
      },
      {
        id: "doc-2",
        uuid: "doc-uuid-2",
        ambassadorId: "amb-2",
        ambassadorUuid: "ba-uuid-liam",
        ambassadorName: "Liam Chen",
        ambassadorEmail: "liam@example.com",
        docType: "food_handler",
        docTypeLabel: "Food Handler Card",
        title: "Texas Food Handler",
        fileUrl: "https://cdn.example.com/certs/liam-food.pdf",
        originalFilename: "liam-food.pdf",
        expiresOn: "2027-08-01",
        expiryState: "valid",
        status: "active",
        verificationStatus: "pending",
        verifiedByName: null,
        verifiedAt: null,
        rejectionReason: null,
        createdAt: "2026-12-11T12:00:00Z",
        aiVerification: null,
      },
    ],
  };

  it("fuses KPI + status filter into one .spark-kpi-band and fixes Confirm reject contrast token", () => {
    const src = readSrc("src/components/pages/people/SparkComplianceQueue.tsx");
    expect(src).toContain('className="spark-kpi-band"');
    expect(src).toContain('background: "var(--spark-badge-alert-bg, #c2410c)"');
    expect(src).not.toContain('background: "var(--spark-orange)"');
    expect(src).toContain("Blurry / unreadable photo");
    expect(src).toContain("Expired certificate");
    expect(src).toContain("Name does not match BA");
    expect(src).toContain("Wrong document type");
  });

  it("never offers an AI scan for a government ID or driver's license", async () => {
    const [license, card] = sampleQueueData.complianceDocumentsQueue;
    hoisted.lazyQueryMock.mockReturnValue({
      ...sampleQueueData,
      complianceDocumentsQueue: [
        { ...license, docType: "drivers_license", docTypeLabel: "Driver's License", title: "Driver's license" },
        card,
      ],
    });
    const analyzeFn = vi.fn();
    hoisted.mutationHandlerMap.set(AnalyzeAmbassadorDocumentMutation, analyzeFn);

    const dom = installInteractiveMiniDom();
    activeCleanup = dom.cleanup;
    activeRoot = createRoot(dom.container as unknown as Element);
    await act(async () => {
      activeRoot!.render(
        <MemoryRouter>
          <SparkComplianceQueue />
        </MemoryRouter>,
      );
    });
    expect(dom.container.textContent).toContain("Select unscanned (1)");
    // Two rows, one scan button: the certificate's.
    const scanButtons = () =>
      dom.findAll(
        dom.container,
        (n) => n.tagName === "BUTTON" && n.textContent.trim() === "AI Scan",
      );
    expect(scanButtons()).toHaveLength(1);

    const preview = dom.findAll(
      dom.container,
      (n) => n.tagName === "BUTTON" && n.textContent.includes("Preview"),
    )[0];
    await act(async () => {
      dom.click(preview);
    });
    const studio = dom.byTestId("compliance-preview-studio");
    expect(studio?.textContent).toContain("Driver's license");
    expect(studio?.textContent).toContain("are not sent to AI");
    expect(
      dom.findAll(studio!, (n) => n.tagName === "BUTTON" && n.textContent.includes("AI Scan")),
    ).toHaveLength(0);
    expect(analyzeFn).not.toHaveBeenCalled();
  });

  it("opens 2-column Preview Triage Studio, runs live AI Scan, uses preset Reject reasons, Verify & next, and BA profile jump", async () => {
    hoisted.lazyQueryMock.mockReturnValue(sampleQueueData);

    const verifyCalls: Array<Record<string, unknown>> = [];
    const verifyFn = vi.fn((cfg: { variables: { input: Record<string, unknown> }; onCompleted?: (res: unknown) => void }) => {
      verifyCalls.push(cfg.variables.input);
      cfg.onCompleted?.({
        verifyAmbassadorDocument: {
          success: true,
          message:
            cfg.variables.input.decision === "VERIFY"
              ? "Credential verified."
              : "Credential rejected.",
          document: {
            id: cfg.variables.input.documentId,
            expiresOn: cfg.variables.input.expiresOn ?? null,
            expiryState: "valid",
            verificationStatus:
              cfg.variables.input.decision === "VERIFY" ? "verified" : "rejected",
            verifiedByName: "Kyle",
            verifiedAt: "2026-12-12T00:00:00Z",
            rejectionReason: cfg.variables.input.rejectionReason ?? null,
          },
        },
      });
    });

    const analyzeFn = vi.fn((cfg: { variables: { documentId: string }; onCompleted?: (res: unknown) => void }) => {
      cfg.onCompleted?.({
        analyzeAmbassadorDocument: {
          success: true,
          message: "AI scan complete.",
          document: {
            id: cfg.variables.documentId,
            expiresOn: "2028-04-15",
            expiryState: "valid",
            aiVerification: {
              checked: true,
              detectedDocType: "alcohol_cert",
              holderName: "Maya Rivera",
              holderNameMatches: true,
              issuingState: "TX",
              certificateNumber: "TABC-88219",
              expiresOn: "2028-04-15",
              isExpired: false,
              isBlurryOrUnreadable: false,
              confidence: "high",
              warnings: [],
              summary: "Valid Texas TABC server certificate matching Maya Rivera.",
              checkedAt: "2026-12-12T00:00:00Z",
            },
          },
        },
      });
    });

    hoisted.mutationHandlerMap.set(VerifyAmbassadorDocumentMutation, verifyFn);
    hoisted.mutationHandlerMap.set(AnalyzeAmbassadorDocumentMutation, analyzeFn);

    const dom = installInteractiveMiniDom();
    activeCleanup = dom.cleanup;
    activeRoot = createRoot(dom.container as unknown as Element);

    await act(async () => {
      activeRoot!.render(
        <MemoryRouter>
          <SparkComplianceQueue />
        </MemoryRouter>,
      );
    });

    // Click ambassador name in row to jump to BAProfileModal
    const mayaProfileBtn = dom.findAll(
      dom.container,
      (n) => n.tagName === "BUTTON" && n.textContent.trim() === "Maya Rivera",
    )[0];
    expect(mayaProfileBtn).toBeTruthy();

    await act(async () => {
      dom.click(mayaProfileBtn);
    });
    const profileModal = dom.byTestId("mock-ba-profile-modal");
    expect(profileModal).toBeTruthy();
    expect(profileModal?.getAttribute("data-uuid")).toBe("ba-uuid-maya");

    const closeProfileBtn = dom.findAll(
      profileModal!,
      (n) => n.tagName === "BUTTON" && n.textContent.includes("Close profile"),
    )[0];
    await act(async () => {
      dom.click(closeProfileBtn);
    });
    expect(dom.byTestId("mock-ba-profile-modal")).toBeNull();

    // Open Preview Triage Studio for doc-1
    const previewBtns = dom.findAll(
      dom.container,
      (n) => n.tagName === "BUTTON" && n.textContent.includes("Preview"),
    );
    expect(previewBtns.length).toBe(2);
    await act(async () => {
      dom.click(previewBtns[0]);
    });

    const studio = dom.byTestId("compliance-preview-studio");
    expect(studio).toBeTruthy();
    expect(studio?.textContent).toContain("TABC Certificate 2026");
    expect(studio?.textContent).toContain("1 of 2");

    // Run inline AI Scan inside preview modal
    const modalAiScanBtn = dom.findAll(
      studio!,
      (n) => n.tagName === "BUTTON" && n.textContent.includes("AI Scan"),
    )[0];
    expect(modalAiScanBtn).toBeTruthy();

    await act(async () => {
      dom.click(modalAiScanBtn);
    });
    expect(analyzeFn).toHaveBeenCalledTimes(1);
    expect(studio?.textContent).toContain("TABC-88219");
    expect(studio?.textContent).toContain("Name matches");
    const expiryInput = dom.findAll(
      studio!,
      (n) =>
        n.tagName === "INPUT" && n.getAttribute("aria-label") === "Expires On",
    )[0];
    expect(expiryInput?.value).toBe("2028-04-15");

    // Click Verify & next -> verifies doc-1 with AI-extracted date & advances to doc-2
    const verifyNextBtn = dom.byTestId("compliance-verify-next-btn");
    expect(verifyNextBtn).toBeTruthy();
    await act(async () => {
      dom.click(verifyNextBtn!);
    });

    expect(verifyCalls).toHaveLength(1);
    expect(verifyCalls[0]).toMatchObject({
      documentId: "doc-1",
      decision: "VERIFY",
      expiresOn: "2028-04-15",
    });

    // Studio stays open and advances to doc-2 (Liam Chen)
    const studioAfterAdvance = dom.byTestId("compliance-preview-studio");
    expect(studioAfterAdvance).toBeTruthy();
    expect(studioAfterAdvance?.textContent).toContain("Texas Food Handler");
    expect(studioAfterAdvance?.textContent).toContain("Liam Chen");

    // Open inline Reject drawer, pick 1-tap preset, confirm reject
    const modalRejectToggle = dom.findAll(
      studioAfterAdvance!,
      (n) => n.tagName === "BUTTON" && n.textContent.trim() === "Reject",
    )[0];
    await act(async () => {
      dom.click(modalRejectToggle);
    });

    const rejectDrawer = dom.byTestId("compliance-preview-reject-drawer");
    expect(rejectDrawer).toBeTruthy();
    const blurryPreset = dom.findAll(
      rejectDrawer!,
      (n) =>
        n.tagName === "BUTTON" &&
        n.textContent.trim() === "Blurry / unreadable photo",
    )[0];
    await act(async () => {
      dom.click(blurryPreset);
    });

    const confirmRejectBtn = dom.findAll(
      rejectDrawer!,
      (n) => n.tagName === "BUTTON" && n.textContent.trim() === "Confirm reject",
    )[0];
    expect(confirmRejectBtn?.style.background).toBe(
      "var(--spark-badge-alert-bg, #c2410c)",
    );
    await act(async () => {
      dom.click(confirmRejectBtn);
    });

    expect(verifyCalls).toHaveLength(2);
    expect(verifyCalls[1]).toMatchObject({
      documentId: "doc-2",
      decision: "REJECT",
      rejectionReason: "Blurry / unreadable photo",
    });
  });

  it("supports multi-select Bulk Verify and Bulk AI Scan via .spark-floating-bulk-bar with single end refresh", async () => {
    hoisted.lazyQueryMock.mockReturnValue(sampleQueueData);

    const bulkMutations: Array<{ mutation: unknown; variables: unknown }> = [];
    hoisted.commitMutationMock.mockImplementation(
      (
        _env: unknown,
        cfg: {
          mutation: unknown;
          variables: Record<string, unknown>;
          onCompleted?: (res: unknown) => void;
        },
      ) => {
        bulkMutations.push({
          mutation: cfg.mutation,
          variables: cfg.variables,
        });
        if (cfg.mutation === VerifyAmbassadorDocumentMutation) {
          const inp = cfg.variables.input as { documentId: string };
          cfg.onCompleted?.({
            verifyAmbassadorDocument: {
              success: true,
              message: "Verified",
              document: {
                id: inp.documentId,
                verificationStatus: "verified",
                expiresOn: null,
                expiryState: "valid",
                verifiedByName: "Kyle",
              },
            },
          });
        } else {
          cfg.onCompleted?.({
            analyzeAmbassadorDocument: {
              success: true,
              message: "Scanned",
              document: {
                id: cfg.variables.documentId,
                expiresOn: "2028-01-01",
                expiryState: "valid",
                aiVerification: {
                  checked: true,
                  confidence: "high",
                  expiresOn: "2028-01-01",
                  warnings: [],
                  summary: "Looks good",
                },
              },
            },
          });
        }
      },
    );

    const dom = installInteractiveMiniDom();
    activeCleanup = dom.cleanup;
    activeRoot = createRoot(dom.container as unknown as Element);

    await act(async () => {
      activeRoot!.render(
        <MemoryRouter>
          <SparkComplianceQueue />
        </MemoryRouter>,
      );
    });

    // Click select-all checkbox
    const selectAll = dom.findAll(
      dom.container,
      (n) =>
        n.tagName === "INPUT" &&
        n.getAttribute("aria-label") ===
          "Select all visible compliance credentials",
    )[0];
    expect(selectAll).toBeTruthy();

    await act(async () => {
      dom.toggleCheckbox(selectAll);
    });

    const bulkScanBtn = dom.byTestId("compliance-bulk-scan-btn");
    const bulkVerifyBtn = dom.byTestId("compliance-bulk-verify-btn");
    expect(bulkScanBtn?.textContent).toContain("Bulk AI Scan (2)");
    expect(bulkVerifyBtn?.textContent).toContain("Bulk Verify (2)");

    // Run Bulk AI Scan
    await act(async () => {
      dom.click(bulkScanBtn!);
    });
    expect(bulkMutations.filter((m) => m.mutation === AnalyzeAmbassadorDocumentMutation)).toHaveLength(2);
    expect(hoisted.refreshSidebarCountsMock).toHaveBeenCalledTimes(1);

    // Run Bulk Verify
    await act(async () => {
      dom.click(bulkVerifyBtn!);
    });
    expect(bulkMutations.filter((m) => m.mutation === VerifyAmbassadorDocumentMutation)).toHaveLength(2);
    expect(hoisted.refreshSidebarCountsMock).toHaveBeenCalledTimes(2);
  });
});

/* ───────────────────── Item #6b: Pending Ambassadors Mobile Fix ───────────────────── */

describe("Wave 15 Item #6b — SparkPendingAmbassadors mobile cards, dock clearance & clean empty copy", () => {
  it("replaces NEW_AMBASSADOR_ALERT_EMAILS with human-readable empty state copy", () => {
    const src = readSrc(
      "src/components/pages/people/SparkPendingAmbassadors.tsx",
    );
    expect(src).not.toContain("NEW_AMBASSADOR_ALERT_EMAILS");
    expect(src).toContain(
      "New ambassador applications will appear here as soon as someone signs",
    );
    expect(src).toContain("bottom-[4.5rem] md:bottom-5");

    hoisted.lazyQueryMock.mockReturnValue({
      pendingAmbassadors: {
        totalCount: 0,
        pageInfo: { hasNextPage: false },
        edges: [],
      },
    });
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <SparkPendingAmbassadors />
      </MemoryRouter>,
    );
    expect(html).not.toContain("NEW_AMBASSADOR_ALERT_EMAILS");
    expect(html).toContain(
      "New ambassador applications will appear here as soon as someone signs up.",
    );
  });

  it("renders mobile card layout alongside desktop table and positions floating bulk bar above mobile dock", async () => {
    hoisted.lazyQueryMock.mockReturnValue({
      pendingAmbassadors: {
        totalCount: 1,
        pageInfo: { hasNextPage: false },
        edges: [
          {
            node: {
              id: "amb-99",
              uuid: "aaaa-bbbb-cccc-9999",
              phone: "512-555-0199",
              createdAt: "2026-12-10T10:00:00Z",
              user: {
                firstName: "Sofia",
                lastName: "Mendez",
                email: "sofia@example.com",
              },
            },
          },
        ],
      },
    });

    const dom = installInteractiveMiniDom();
    activeCleanup = dom.cleanup;
    activeRoot = createRoot(dom.container as unknown as Element);

    await act(async () => {
      activeRoot!.render(
        <MemoryRouter>
          <SparkPendingAmbassadors />
        </MemoryRouter>,
      );
    });

    const mobileCards = dom.byTestId("pending-ambassadors-mobile-cards");
    expect(mobileCards).toBeTruthy();
    expect(mobileCards?.className).toContain("md:hidden");
    expect(mobileCards?.textContent).toContain("Sofia Mendez");
    expect(mobileCards?.textContent).toContain("Approve →");

    const desktopWrapper = dom.findAll(
      dom.container,
      (n) => n.tagName === "DIV" && n.className.includes("hidden md:block"),
    )[0];
    expect(desktopWrapper).toBeTruthy();

    // Select Sofia to mount floating bulk bar
    const selectCheckbox = dom.findAll(
      mobileCards!,
      (n) =>
        n.tagName === "INPUT" &&
        n.getAttribute("aria-label") === "Select Sofia Mendez",
    )[0];
    await act(async () => {
      dom.toggleCheckbox(selectCheckbox);
    });

    const bulkBar = dom.findAll(
      dom.container,
      (n) =>
        n.tagName === "DIV" &&
        n.className.includes("spark-floating-bulk-bar"),
    )[0];
    expect(bulkBar).toBeTruthy();
    expect(bulkBar?.className).toContain("bottom-[4.5rem] md:bottom-5");
  });
});

/* ───────────────────── Item #7a: New Client Launch Dropped Data Fix ───────────────────── */

describe("Wave 15 Item #7a — SparkNewClient dropped data persistence, copy/contrast polish & Open Brand Workspace", () => {
  it("removes internal codename, sets crisp ink default brandColor, and replaces all hardcoded #ef5a2a with var(--spark-orange)", () => {
    const src = readSrc("src/components/pages/clients/SparkNewClient.tsx");
    expect(src).not.toContain("Drink Lyft");
    expect(src).toContain(
      "Launch a new client workspace with defaults, recap template, and",
    );
    expect(src).toContain('brandColor: "#14160f"');
    expect(src).not.toContain('brandColor: "#f2f3ee"');
    expect(src).not.toContain("#ef5a2a");
    expect(src).toContain('color: "var(--spark-orange)"');
  });

  it("renders editable Brand Kit notes from AI auto-fill, persists notes + RMM + linked sheet on launch, and opens new workspace", async () => {
    const gqlCalls: Array<{ query: string; variables: Record<string, unknown> }> = [];
    let userLookupCalls = 0;

    hoisted.executeGraphQLMock.mockImplementation(
      async (query: string, variables: Record<string, unknown>) => {
        gqlCalls.push({ query, variables });

        if (query.includes("tenantLaunchDonors")) {
          return { data: { tenantLaunchDonors: [] } };
        }
        if (query.includes("draftBrandKitFromWebsite")) {
          return {
            data: {
              draftBrandKitFromWebsite: {
                success: true,
                message: "Drafted.",
                brandName: "Solstice Tonic",
                brandSummary: "Botanical citrus sparkling tonic.",
                talkingPoints: "Zero sugar, real yuzu juice.",
                targetMsrp: "3.99",
                suggestedSkus: ["Yuzu Ginger 12oz", "Blood Orange 12oz"],
                competitors: ["Spindrift"],
              },
            },
          };
        }
        if (query.includes("previewTenantLaunch")) {
          return {
            data: {
              previewTenantLaunch: {
                success: true,
                message: "OK",
                preview: {
                  slug: "solstice-tonic",
                  existingTenant: null,
                  existingCheckinCode: null,
                  checkinUrl: "https://client.igniteproductions.co/checkin/ST-123456",
                  sparkFormUrl: "https://client.igniteproductions.co/spark-form/solstice-tonic",
                  locationMode: "store",
                  catalogCount: 2,
                  errors: [],
                  sections: [],
                  photoBuckets: [{ name: "Sampling photos", helper: null, min: 1 }],
                  productFields: [],
                  swapChanges: [],
                  warnings: [],
                },
              },
            },
          };
        }
        if (query.includes("launchTenant(")) {
          return {
            data: {
              launchTenant: {
                success: true,
                message: "Launched.",
                checkinCode: "ST-778899",
                checkinUrl: "https://client.igniteproductions.co/checkin/ST-778899",
                sparkFormUrl: "https://client.igniteproductions.co/spark-form/solstice-tonic",
                catalogCreated: 2,
                catalogReused: 0,
                warnings: [],
                tenant: {
                  id: "Tenant:900",
                  uuid: "uuid-solstice-900",
                  name: "Solstice Tonic",
                  slug: "solstice-tonic",
                  requestUrlName: "solstice-tonic",
                  image: null,
                  checkinCode: "ST-778899",
                },
              },
            },
          };
        }
        if (query.includes("inviteUser(")) {
          return { data: { inviteUser: { success: true, message: "Invited." } } };
        }
        if (query.includes("setBaProductNotes(")) {
          return {
            data: { setBaProductNotes: { notes: variables.notes, hasMaterial: true } },
          };
        }
        if (query.includes("FindLaunchRmmUser")) {
          userLookupCalls += 1;
          if (userLookupCalls === 1) {
            return { data: { users: { edges: [] } } };
          }
          return {
            data: {
              users: {
                edges: [
                  { node: { id: "User:55", email: "rmm@solsticetonic.com" } },
                ],
              },
            },
          };
        }
        if (query.includes("setDefaultExternalRmm(")) {
          return {
            data: {
              setDefaultExternalRmm: { success: true, message: "RMM assigned." },
            },
          };
        }
        if (query.includes("setLinkedSheet(")) {
          return {
            data: {
              setLinkedSheet: {
                success: true,
                message: "Sheet saved.",
                tenant: {
                  id: "Tenant:900",
                  linkedSheetUrl: "https://docs.google.com/spreadsheets/d/solstice",
                },
              },
            },
          };
        }
        return { data: {} };
      },
    );

    const dom = installInteractiveMiniDom();
    activeCleanup = dom.cleanup;
    activeRoot = createRoot(dom.container as unknown as Element);

    await act(async () => {
      activeRoot!.render(
        <MemoryRouter>
          <SparkNewClient />
        </MemoryRouter>,
      );
    });

    // Step 1: AI Auto-fill from URL
    const urlInput = dom.findAll(
      dom.container,
      (n) =>
        n.tagName === "INPUT" &&
        n.getAttribute("aria-label") === "Brand website URL",
    )[0];
    await act(async () => {
      dom.setValue(urlInput, "https://solsticetonic.com");
    });

    const autoFillBtn = dom.findAll(
      dom.container,
      (n) =>
        n.tagName === "BUTTON" && n.textContent.includes("Auto-fill from URL"),
    )[0];
    await act(async () => {
      dom.click(autoFillBtn);
    });

    const clickContinue = async () => {
      const btn = dom.findAll(
        dom.container,
        (n) => n.tagName === "BUTTON" && n.textContent.includes("Continue →"),
      )[0];
      expect(btn).toBeTruthy();
      await act(async () => {
        dom.click(btn);
      });
    };

    // Step 1 -> Step 2 (template) -> Step 3 (catalog)
    await clickContinue();
    await clickContinue();

    // Step 3: Verify editable Brand Kit notes textarea has AI-drafted copy and can be edited
    const notesTextarea = dom.byTestId("launch-brand-kit-notes");
    expect(notesTextarea).toBeTruthy();
    expect(notesTextarea?.value).toContain("Botanical citrus sparkling tonic.");
    expect(notesTextarea?.value).toContain("Zero sugar, real yuzu juice.");

    await act(async () => {
      dom.setValue(
        notesTextarea!,
        `${notesTextarea!.value}\nServe chilled over ice.`,
      );
    });

    // Step 3 -> Step 4 (walkup)
    await clickContinue();

    const inputsStep4 = dom.findAll(
      dom.container,
      (n) => n.tagName === "INPUT",
    );
    // [codePrefix, primaryContactName, primaryContactEmail, rmmEmail, linkedSheetUrl]
    expect(inputsStep4.length).toBe(5);
    await act(async () => {
      dom.setValue(inputsStep4[1], "Alex Founder");
      dom.setValue(inputsStep4[2], "alex@solsticetonic.com");
      dom.setValue(inputsStep4[3], "rmm@solsticetonic.com");
      dom.setValue(
        inputsStep4[4],
        "https://docs.google.com/spreadsheets/d/solstice",
      );
    });

    // Step 4 -> Step 5 (review)
    await clickContinue();

    // Preview form -> verify RMM, linked sheet, and Brand Kit notes appear in preview -> Launch tenant
    const previewBtn = dom.findAll(
      dom.container,
      (n) => n.tagName === "BUTTON" && n.textContent.includes("Preview form"),
    )[0];
    await act(async () => {
      dom.click(previewBtn);
    });
    expect(dom.container.textContent).toContain("rmm@solsticetonic.com");
    expect(dom.container.textContent).toContain(
      "https://docs.google.com/spreadsheets/d/solstice",
    );
    expect(dom.container.textContent).toContain("Brand Kit notes: ready to save");

    const launchBtn = dom.findAll(
      dom.container,
      (n) =>
        n.tagName === "BUTTON" && n.textContent.includes("Launch tenant →"),
    )[0];
    await act(async () => {
      dom.click(launchBtn);
    });

    // Assert every persistence mutation fired cleanly
    const notesCall = gqlCalls.find((c) => c.query.includes("setBaProductNotes"));
    expect(notesCall).toBeTruthy();
    expect(notesCall?.variables).toMatchObject({
      tenantId: "Tenant:900",
    });
    expect(String(notesCall?.variables.notes)).toContain("Serve chilled over ice.");

    const sheetCall = gqlCalls.find((c) => c.query.includes("setLinkedSheet"));
    expect(sheetCall).toBeTruthy();
    expect(sheetCall?.variables).toEqual({
      input: {
        tenantId: "Tenant:900",
        sheetUrl: "https://docs.google.com/spreadsheets/d/solstice",
      },
    });

    const rmmInviteCall = gqlCalls.find(
      (c) =>
        c.query.includes("InviteDefaultRmm") &&
        (c.variables.input as Record<string, unknown>)?.email ===
          "rmm@solsticetonic.com",
    );
    expect(rmmInviteCall).toBeTruthy();

    const rmmAssignCall = gqlCalls.find((c) =>
      c.query.includes("setDefaultExternalRmm"),
    );
    expect(rmmAssignCall).toBeTruthy();
    expect(rmmAssignCall?.variables).toEqual({
      input: { tenantId: "Tenant:900", userId: "User:55" },
    });

    // Post-launch screen shows setup confirmations + Open Brand Workspace -> button
    expect(dom.container.textContent).toContain(
      "Brand Kit summary, talking points & notes saved.",
    );
    expect(dom.container.textContent).toContain(
      "Default RMM invited & assigned: rmm@solsticetonic.com.",
    );
    expect(dom.container.textContent).toContain(
      "Linked Google Sheet saved to workspace.",
    );

    const openWorkspaceBtn = dom.byTestId("launch-open-workspace-btn");
    expect(openWorkspaceBtn).toBeTruthy();
    await act(async () => {
      dom.click(openWorkspaceBtn!);
    });

    expect(useAuthStore.getState().tenantId).toBe("Tenant:900");
    expect(useAuthStore.getState().tenantUuid).toBe("uuid-solstice-900");
    expect(useAuthStore.getState().tenantSlug).toBe("solstice-tonic");
    expect(hoisted.navigateMock).toHaveBeenCalledWith("/");
  });
});

/* ───────────────────── Item #7b: People Light-Mode Switches ───────────────────── */

describe("Wave 15 Item #7b — SparkPeople light-mode switch contrast fix", () => {
  it("uses InkSwitch (var(--spark-on-accent) thumb) on BOTH Monthly Client Report and Weekly Client Digest toggles", () => {
    const src = readSrc("src/components/pages/people/SparkPeople.tsx");
    expect(src).not.toContain('reportEnabled ? "#0a0d09"');
    expect(src).not.toContain('digestEnabled ? "#0a0d09"');
    expect(src).toContain("<InkSwitch");
    expect(src).toContain("checked={reportEnabled}");
    expect(src).toContain("checked={digestEnabled}");
  });
});

/* ───────────────────── Item #7c: Announcements Polish ───────────────────── */

describe("Wave 15 Item #7c — SparkAnnouncements SparkOverlay, draft safety, audience filter & orange token", () => {
  it("uses SparkOverlay instead of hand-rolled position:fixed modal and replaces hardcoded rgba(255,90,42,0.95)", () => {
    const src = readSrc(
      "src/components/pages/announcements/SparkAnnouncements.tsx",
    );
    expect(src).toContain("import SparkOverlay from");
    expect(src).not.toContain('position: "fixed"');
    expect(src).not.toContain("rgba(255,90,42,0.95)");
    expect(src).toContain('color: "var(--spark-orange)"');
  });

  it("filters announcements by audience tabs and protects unsaved draft from scrim click", async () => {
    hoisted.lazyQueryMock.mockReturnValue({
      announcementsAdmin: [
        {
          uuid: "ann-1",
          title: "BA Shift Briefing",
          body: "Arrive 15 minutes early.",
          audience: "all_bas",
          publishedAt: "2026-12-10T10:00:00Z",
          createdByName: "Kyle",
        },
        {
          uuid: "ann-2",
          title: "Q1 Client Rollout",
          body: "New recap portal live.",
          audience: "all_clients",
          publishedAt: "2026-12-11T10:00:00Z",
          createdByName: "Kyle",
        },
      ],
    });
    hoisted.mutationHandlerMap.set(CreateAnnouncementMutation, vi.fn());
    hoisted.mutationHandlerMap.set(DeleteAnnouncementMutation, vi.fn());

    const dom = installInteractiveMiniDom();
    activeCleanup = dom.cleanup;
    activeRoot = createRoot(dom.container as unknown as Element);

    await act(async () => {
      activeRoot!.render(
        <MemoryRouter>
          <SparkAnnouncements />
        </MemoryRouter>,
      );
    });

    // Audience filter .pill-group
    const filterBar = dom.byTestId("announcements-audience-filter");
    expect(filterBar).toBeTruthy();
    expect(filterBar?.className).toContain("pill-group");
    expect(dom.container.textContent).toContain("BA Shift Briefing");
    expect(dom.container.textContent).toContain("Q1 Client Rollout");

    const clientsTab = dom.findAll(
      filterBar!,
      (n) => n.tagName === "BUTTON" && n.textContent.trim() === "Clients",
    )[0];
    await act(async () => {
      dom.click(clientsTab);
    });
    expect(dom.container.textContent).not.toContain("BA Shift Briefing");
    expect(dom.container.textContent).toContain("Q1 Client Rollout");

    const ambassadorsTab = dom.findAll(
      filterBar!,
      (n) => n.tagName === "BUTTON" && n.textContent.trim() === "Ambassadors",
    )[0];
    await act(async () => {
      dom.click(ambassadorsTab);
    });
    expect(dom.container.textContent).toContain("BA Shift Briefing");
    expect(dom.container.textContent).not.toContain("Q1 Client Rollout");

    // Open New announcement -> SparkOverlay dialog
    const newBtn = dom.findAll(
      dom.container,
      (n) =>
        n.tagName === "BUTTON" &&
        n.textContent.includes("New announcement"),
    )[0];
    await act(async () => {
      dom.click(newBtn);
    });

    const dialog = dom.findAll(
      dom.container,
      (n) => n.getAttribute("role") === "dialog",
    )[0];
    expect(dialog).toBeTruthy();

    // Type an unsaved draft
    const titleInput = dom.findAll(
      dialog,
      (n) => n.tagName === "INPUT" && n.type === "text",
    )[0];
    await act(async () => {
      dom.setValue(titleInput, "Weekend Holiday Coverage");
    });

    // Clicking scrim must NOT close or wipe the unsaved draft!
    const scrim = dom.findAll(
      dom.container,
      (n) => n.className.includes("spark-overlay-scrim"),
    )[0];
    await act(async () => {
      dom.click(scrim);
    });
    expect(
      dom.findAll(dom.container, (n) => n.getAttribute("role") === "dialog")
        .length,
    ).toBe(1);
    expect(titleInput.value).toBe("Weekend Holiday Coverage");

    // Pressing Escape closes modal via useEscapeClose without wiping the draft
    await act(async () => {
      dom.pressEscape();
    });
    expect(
      dom.findAll(dom.container, (n) => n.getAttribute("role") === "dialog")
        .length,
    ).toBe(0);
    expect(dom.container.textContent).toContain("Resume draft");
  });
});

/* ───────────────────── Item #7d: Settings Polish ───────────────────── */

describe("Wave 15 Item #7d — SparkSettings Lucide icons, responsive flex-wrap & admin quick links", () => {
  it("replaces raw Unicode glyphs with Lucide icons, wraps integration rows for 375px phones, and renders admin quick links", async () => {
    const src = readSrc("src/components/pages/settings/SparkSettings.tsx");
    expect(src).not.toContain("▦");
    expect(src).not.toContain("○");
    expect(src).not.toContain("◇");
    expect(src).toContain("LayoutGrid");
    expect(src).toContain("Circle");
    expect(src).toContain("Diamond");
    expect(src).toContain("flex-wrap items-center justify-between gap-3");

    hoisted.lazyQueryMock.mockReturnValue({
      myPreferences: {
        prefs: {
          timezone: "America/Chicago",
          currency: "USD ($)",
          activations: { retail: true, onprem: true, event: true },
        },
      },
    });

    const dom = installInteractiveMiniDom();
    activeCleanup = dom.cleanup;
    activeRoot = createRoot(dom.container as unknown as Element);

    await act(async () => {
      activeRoot!.render(
        <MemoryRouter>
          <SparkSettings />
        </MemoryRouter>,
      );
    });

    const links = dom.findAll(dom.container, (n) => n.tagName === "A");
    const clientProfileLink = links.find((a) =>
      a.textContent.includes("Client profile"),
    );
    const customizeThemeLink = links.find((a) =>
      a.textContent.includes("Customize theme"),
    );
    expect(clientProfileLink?.getAttribute("href")).toBe(
      "/clients/Tenant%3A10",
    );
    expect(customizeThemeLink?.getAttribute("href")).toBe("/customize-theme");
    expect(dom.container.textContent).not.toContain("▦");
    expect(dom.container.textContent).not.toContain("○");
    expect(dom.container.textContent).not.toContain("◇");
    const svgs = dom.findAll(dom.container, (n) => n.tagName === "SVG");
    expect(svgs.length).toBeGreaterThanOrEqual(3);
  });
});
