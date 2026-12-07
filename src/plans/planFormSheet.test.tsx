import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  normalizeChipToken,
  validateChipToken,
} from "@/motion/chipInputHelpers";
import {
  buildAdditionalTeamDetailsFromStaffing,
  composePlanStaffingBrief,
  computePlanDatePreset,
  formatShiftWindowLabel,
  parsePlanStaffingBrief,
} from "./planFormTypes";

interface CommittedMutation {
  variables: Record<string, unknown>;
}

const mocks = vi.hoisted(() => ({
  committed: [] as CommittedMutation[],
  alerts: [] as Array<{ message: string; severity?: string }>,
  catalogProducts: [
    { id: "prod-1", name: "Matcha Mint", isArchived: false },
    { id: "prod-2", name: "Citrus Yuzu", isArchived: false },
  ],
  stores: [
    {
      key: "store-1",
      name: "Walmart Supercenter #101",
      retailerName: "WALMART",
      address: "100 Main St",
      city: "Austin",
      stateCode: "TX",
      lat: 30.2672,
      lng: -97.7431,
      visitCount: 5,
    },
    {
      key: "store-2",
      name: "Kroger #202",
      retailerName: "KROGER",
      address: "200 Oak Ave",
      city: "Los Angeles",
      stateCode: "CA",
      lat: 34.0522,
      lng: -118.2437,
      visitCount: 3,
    },
  ],
}));

vi.mock("react-relay/hooks", () => ({
  useMutation: () => [
    (config: {
      variables: Record<string, unknown>;
      onCompleted?: (resp: Record<string, unknown>) => void;
    }) => {
      mocks.committed.push({ variables: config.variables });
      config.onCompleted?.({
        createActivationPlan: {
          success: true,
          message: "Created",
          activationPlan: { uuid: "plan-uuid-1" },
        },
        updateActivationPlan: {
          success: true,
          message: "Updated",
          activationPlan: { uuid: "plan-uuid-1" },
        },
        addPlanActivation: {
          success: true,
          message: "Added",
        },
      });
    },
    false,
  ],
  useRelayEnvironment: () => ({}),
  fetchQuery: () => ({ toPromise: async () => ({}) }),
}));

vi.mock("@/hooks/useTenantProducts", () => ({
  // Deliberately return a fresh array copy on every render to ensure form sheets
  // NEVER reset user selections even if products references change.
  useTenantProducts: () => mocks.catalogProducts.map((p) => ({ ...p })),
}));

vi.mock("./usePlanAccountStores", () => ({
  usePlanAccountStores: () => ({
    stores: mocks.stores,
    retailerSuggestions: ["WALMART", "KROGER"],
    stateSuggestions: ["TX", "CA", "FL"],
    loading: false,
  }),
}));

vi.mock("@/store/alertStore", () => ({
  useAlertStore: () => ({
    showAlert: (message: string, severity?: string) => {
      mocks.alerts.push({ message, severity });
    },
  }),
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
        <div data-testid="sheet-body">{children}</div>
        {footer ? <div data-testid="sheet-footer">{footer}</div> : null}
      </div>
    ) : null,
}));

vi.mock("@/components/ErrorBoundary", () => ({
  default: ({ children }: { children: ReactNode }) => <>{children}</>,
}));

import { PlanFormSheet } from "./PlanFormSheet";
import { AddPlanActivationSheet } from "./AddPlanActivationSheet";

type EventListenerEntry = {
  fn: (event: ShimEvent) => void;
  capture: boolean;
};

interface ShimEvent {
  type: string;
  bubbles: boolean;
  cancelable: boolean;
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
  selected: boolean;
  selectedIndex: number;
  options: ShimNode[];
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

function installInteractiveDomShim(): () => void {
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
      selected: false,
      selectedIndex: 0,
      get options(): ShimNode[] {
        return node.childNodes.filter((c) => c.tagName === "OPTION");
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
        if (!ref) {
          node.childNodes.push(child);
        } else {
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
        // Capture phase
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
        // Bubble phase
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

  const winObj: Record<string, unknown> = {
    document: docObj,
    HTMLIFrameElement: function HTMLIFrameElement() {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => true,
  };
  docObj.defaultView = winObj;

  g.window = winObj;
  g.document = docObj;
  g.Node = function Node() {};
  g.HTMLElement = function HTMLElement() {};
  g.IS_REACT_ACT_ENVIRONMENT = true;

  return () => {
    g.window = prevWindow;
    g.document = prevDocument;
    g.Node = prevNode;
    g.HTMLElement = prevHTMLElement;
    g.IS_REACT_ACT_ENVIRONMENT = prevActEnv;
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

function findButton(root: ShimNode, textMatch: string): ShimNode {
  const btn = collectNodes(root).find(
    (n) => n.tagName === "BUTTON" && n.textContent.includes(textMatch),
  );
  if (!btn) {
    throw new Error(`Could not find button matching "${textMatch}"`);
  }
  return btn;
}

function findInputsByType(root: ShimNode, inputType: string): ShimNode[] {
  return collectNodes(root).filter(
    (n) => n.tagName === "INPUT" && n.getAttribute("type") === inputType,
  );
}

describe("chipInputHelpers state normalization & validation", () => {
  it("normalizes both 2-letter codes and full US state names", () => {
    expect(normalizeChipToken("tx", "state")).toBe("TX");
    expect(normalizeChipToken("Texas", "state")).toBe("TX");
    expect(normalizeChipToken("california", "state")).toBe("CA");
    expect(normalizeChipToken("New   York", "state")).toBe("NY");
    expect(normalizeChipToken("District of Columbia", "state")).toBe("DC");
    expect(normalizeChipToken("puerto rico", "state")).toBe("PR");
  });

  it("accepts valid US state names/codes and rejects invalid values", () => {
    expect(validateChipToken("TX", "state")).toBeNull();
    expect(validateChipToken("Texas", "state")).toBeNull();
    expect(validateChipToken("New York", "state")).toBeNull();
    expect(validateChipToken("Narnia", "state")).toContain("state");
  });
});

describe("computePlanDatePreset", () => {
  it("computes deterministic local YYYY-MM-DD windows for every preset", () => {
    const midJuly = new Date(2026, 6, 15); // July 15, 2026
    expect(computePlanDatePreset("next_30d", midJuly)).toEqual({
      startDate: "2026-07-15",
      endDate: "2026-08-14",
    });
    expect(computePlanDatePreset("next_60d", midJuly)).toEqual({
      startDate: "2026-07-15",
      endDate: "2026-09-13",
    });
    expect(computePlanDatePreset("this_month", midJuly)).toEqual({
      startDate: "2026-07-01",
      endDate: "2026-07-31",
    });
    expect(computePlanDatePreset("next_month", midJuly)).toEqual({
      startDate: "2026-08-01",
      endDate: "2026-08-31",
    });
    expect(computePlanDatePreset("next_quarter", midJuly)).toEqual({
      startDate: "2026-10-01",
      endDate: "2026-12-31",
    });

    // Year-end rollover into Q1 2027
    const nov20 = new Date(2026, 10, 20);
    expect(computePlanDatePreset("next_quarter", nov20)).toEqual({
      startDate: "2027-01-01",
      endDate: "2027-03-31",
    });
  });
});

describe("PlanFormSheet & AddPlanActivationSheet interactive persistence", () => {
  let cleanupDom: (() => void) | null = null;

  beforeEach(() => {
    mocks.committed.length = 0;
    mocks.alerts.length = 0;
    cleanupDom = installInteractiveDomShim();
  });

  afterEach(() => {
    cleanupDom?.();
    cleanupDom = null;
  });

  it("keeps template, channel, stage, date, state, retailer, and SKU clicks across parent re-renders", async () => {
    const host = document.createElement("div") as unknown as ShimNode;
    const root = createRoot(host as unknown as Element);
    const onOpenChange = vi.fn();
    const onSaved = vi.fn();

    await act(async () => {
      root.render(
        <PlanFormSheet
          open
          onOpenChange={onOpenChange}
          mode="create"
          tenantId="tenant-1"
          isAdmin
          initialValues={{ stage: "active", activationTypes: ["retail"] }}
          onSaved={onSaved}
        />,
      );
    });

    // 1. Click in-drawer template preset ("Buyer & Office Case Drops")
    await act(async () => {
      findButton(host, "Buyer & Office Case Drops").click();
    });
    expect(
      findButton(host, "Buyer & Office Case Drops").getAttribute("aria-pressed"),
    ).toBe("true");
    expect(
      findButton(host, "Product Seeding / Case Drops").getAttribute(
        "aria-pressed",
      ),
    ).toBe("true");

    // 2. Toggle a second Activation Channel card ("Event Activations")
    await act(async () => {
      findButton(host, "Event Activations").click();
    });
    expect(
      findButton(host, "Event Activations").getAttribute("aria-pressed"),
    ).toBe("true");
    expect(
      findButton(host, "Product Seeding / Case Drops").getAttribute(
        "aria-pressed",
      ),
    ).toBe("true");

    // 3. Switch Lifecycle stage pill to "Draft"
    await act(async () => {
      findButton(host, "Draft").click();
    });
    expect(findButton(host, "Draft").getAttribute("aria-checked")).toBe("true");

    // 4. Pick Quick Window "Next 60d"
    const expected60 = computePlanDatePreset("next_60d");
    await act(async () => {
      findButton(host, "Next 60d").click();
    });
    const dateInputsAfter60 = findInputsByType(host, "date");
    expect(dateInputsAfter60[0]?.value).toBe(expected60.startDate);
    expect(dateInputsAfter60[1]?.value).toBe(expected60.endDate);

    // 5. Click Quick-add State pills (+ TX, + CA), Retailer pill (+ WALMART), and Catalog SKU (Matcha Mint)
    await act(async () => {
      findButton(host, "TX").click();
      findButton(host, "CA").click();
      findButton(host, "WALMART").click();
      findButton(host, "Matcha Mint").click();
    });
    expect(findButton(host, "TX").getAttribute("aria-pressed")).toBe("true");
    expect(findButton(host, "CA").getAttribute("aria-pressed")).toBe("true");
    expect(findButton(host, "WALMART").getAttribute("aria-pressed")).toBe(
      "true",
    );
    expect(findButton(host, "Matcha Mint").getAttribute("aria-pressed")).toBe(
      "true",
    );

    // 6. Force parent re-renders with brand-new initialValues object literals
    //    (reproduces the exact bug where unstable props / products wiped the form!)
    for (let i = 0; i < 3; i += 1) {
      await act(async () => {
        root.render(
          <PlanFormSheet
            open
            onOpenChange={onOpenChange}
            mode="create"
            tenantId="tenant-1"
            isAdmin
            initialValues={{ stage: "active", activationTypes: ["retail"] }}
            onSaved={onSaved}
          />,
        );
      });
    }

    // Every single user selection MUST still be intact!
    expect(
      findButton(host, "Event Activations").getAttribute("aria-pressed"),
    ).toBe("true");
    expect(
      findButton(host, "Product Seeding / Case Drops").getAttribute(
        "aria-pressed",
      ),
    ).toBe("true");
    expect(findButton(host, "Draft").getAttribute("aria-checked")).toBe("true");
    expect(findButton(host, "TX").getAttribute("aria-pressed")).toBe("true");
    expect(findButton(host, "CA").getAttribute("aria-pressed")).toBe("true");
    expect(findButton(host, "WALMART").getAttribute("aria-pressed")).toBe(
      "true",
    );
    expect(findButton(host, "Matcha Mint").getAttribute("aria-pressed")).toBe(
      "true",
    );

    // 7. Submit the form and verify mutation input matches every user click
    const form = collectNodes(host).find((n) => n.tagName === "FORM");
    expect(form).toBeTruthy();
    await act(async () => {
      form?.dispatchEvent(makeShimEvent("submit", true));
    });

    expect(mocks.committed).toHaveLength(1);
    const input = mocks.committed[0]?.variables.input as Record<
      string,
      unknown
    >;
    expect(input.name).toBe("Buyer & Office Case Drops");
    expect(input.activationTypes).toEqual([
      "event_activation",
      "product_seeding",
    ]);
    expect(input.stage).toBe("draft");
    expect(input.startDate).toBe(expected60.startDate);
    expect(input.endDate).toBe(expected60.endDate);
    expect(input.markets).toEqual(["TX", "CA"]);
    expect(input.focusRetailers).toEqual(["WALMART"]);
    expect(input.focusSkus).toEqual(["Matcha Mint"]);

    await act(async () => {
      root.unmount();
    });
  });

  it("keeps channel and catalog SKU selections in AddPlanActivationSheet across parent re-renders", async () => {
    const host = document.createElement("div") as unknown as ShimNode;
    const root = createRoot(host as unknown as Element);
    const onOpenChange = vi.fn();
    const onAdded = vi.fn();

    await act(async () => {
      root.render(
        <AddPlanActivationSheet
          open
          onOpenChange={onOpenChange}
          planId="plan-1"
          planName="Q3 Push"
          tenantId="tenant-1"
          planChannels={["retail"]}
          focusSkus={["Matcha Mint"]}
          onAdded={onAdded}
        />,
      );
    });

    // Focus SKU pre-selected once on open
    expect(findButton(host, "Matcha Mint").getAttribute("aria-pressed")).toBe(
      "true",
    );
    expect(findButton(host, "Citrus Yuzu").getAttribute("aria-pressed")).toBe(
      "false",
    );

    // User switches channel to Product Seeding and toggles SKU chips
    await act(async () => {
      findButton(host, "Product Seeding / Case Drops").click();
      findButton(host, "Matcha Mint").click(); // unselect
      findButton(host, "Citrus Yuzu").click(); // select
    });

    // Force parent re-render with fresh inline arrays
    await act(async () => {
      root.render(
        <AddPlanActivationSheet
          open
          onOpenChange={onOpenChange}
          planId="plan-1"
          planName="Q3 Push"
          tenantId="tenant-1"
          planChannels={["retail"]}
          focusSkus={["Matcha Mint"]}
          onAdded={onAdded}
        />,
      );
    });

    expect(
      findButton(host, "Product Seeding / Case Drops").getAttribute(
        "aria-checked",
      ),
    ).toBe("true");
    expect(findButton(host, "Matcha Mint").getAttribute("aria-pressed")).toBe(
      "false",
    );
    expect(findButton(host, "Citrus Yuzu").getAttribute("aria-pressed")).toBe(
      "true",
    );

    await act(async () => {
      root.unmount();
    });
  });

  it("round-trips plan-level BA staffing brief metadata cleanly", () => {
    const composed = composePlanStaffingBrief(
      "Summer festival + street-team sampling push.",
      {
        needsBas: true,
        basPerActivation: 2,
        defaultStartTime: "11:00",
        defaultEndTime: "15:00",
        loadInTime: "45 min prior",
        attireAndRequirements: "Brand tee + black bottoms, TIPS card",
        assetsAndGear: "10x10 tent, 6ft table, cooler + ice",
        staffingScope: "Pour 4oz cold samples and capture crowd photos",
      },
    );
    expect(composed).toContain("[BA Staffing]");
    expect(composed).toContain("BAs per activation: 2");
    expect(composed).toContain("Shift window: 11:00–15:00");

    const parsed = parsePlanStaffingBrief(composed);
    expect(parsed.brief).toBe("Summer festival + street-team sampling push.");
    expect(parsed.staffing).toEqual({
      needsBas: true,
      basPerActivation: 2,
      defaultStartTime: "11:00",
      defaultEndTime: "15:00",
      loadInTime: "45 min prior",
      attireAndRequirements: "Brand tee + black bottoms, TIPS card",
      assetsAndGear: "10x10 tent, 6ft table, cooler + ice",
      staffingScope: "Pour 4oz cold samples and capture crowd photos",
    });

    expect(formatShiftWindowLabel("11:00", "15:00")).toBe(
      "11:00 AM – 3:00 PM",
    );
    expect(buildAdditionalTeamDetailsFromStaffing(parsed.staffing)).toContain(
      "Attire / requirements: Brand tee + black bottoms, TIPS card",
    );

    // Explicit unstaffed marker on a field marketing plan
    const unstaffed = composePlanStaffingBrief(
      "RMM-run run clubs",
      {
        needsBas: false,
        basPerActivation: null,
        defaultStartTime: "",
        defaultEndTime: "",
        loadInTime: "",
        attireAndRequirements: "",
        assetsAndGear: "",
        staffingScope: "",
      },
      { includeUnstaffedMarker: true },
    );
    const parsedUnstaffed = parsePlanStaffingBrief(unstaffed);
    expect(parsedUnstaffed.brief).toBe("RMM-run run clubs");
    expect(parsedUnstaffed.staffing?.needsBas).toBe(false);
  });

  it("populates and persists Field Marketing BA staffing defaults in PlanFormSheet and AddPlanActivationSheet", async () => {
    const host = document.createElement("div") as unknown as ShimNode;
    const root = createRoot(host as unknown as Element);

    await act(async () => {
      root.render(
        <PlanFormSheet
          open
          onOpenChange={vi.fn()}
          mode="create"
          tenantId="tenant-1"
          isAdmin
          onSaved={vi.fn()}
        />,
      );
    });

    // Click "Market Launch (Events + Field)" template -> pre-fills Ignite BAs required + 2 BAs/stop
    await act(async () => {
      findButton(host, "Market Launch (Events + Field)").click();
    });
    expect(
      findButton(host, "Ignite BAs required").getAttribute("aria-checked"),
    ).toBe("true");

    // Submit and confirm conceptBrief carries the structured [BA Staffing] spec
    const form = collectNodes(host).find((n) => n.tagName === "FORM");
    await act(async () => {
      form?.dispatchEvent(makeShimEvent("submit", true));
    });
    expect(mocks.committed).toHaveLength(1);
    const createdInput = mocks.committed[0]?.variables.input as Record<
      string,
      unknown
    >;
    const parsed = parsePlanStaffingBrief(String(createdInput.conceptBrief ?? ""));
    expect(parsed.staffing?.needsBas).toBe(true);
    expect(parsed.staffing?.basPerActivation).toBe(2);
    expect(parsed.staffing?.loadInTime).toBe("45 min prior");
    expect(parsed.staffing?.assetsAndGear).toContain("10x10 branded tent");

    await act(async () => {
      root.unmount();
    });

    // Now open AddPlanActivationSheet with that plan's defaultStaffing and submit a Field Sampling stop
    mocks.committed.length = 0;
    const stopHost = document.createElement("div") as unknown as ShimNode;
    const stopRoot = createRoot(stopHost as unknown as Element);

    await act(async () => {
      stopRoot.render(
        <AddPlanActivationSheet
          open
          onOpenChange={vi.fn()}
          planId="plan-field-1"
          planName="Market Launch (Events + Field)"
          tenantId="tenant-1"
          planChannels={["field_sampling", "event_activation"]}
          defaultDate="2026-08-08"
          defaultStaffing={parsed.staffing}
          onAdded={vi.fn()}
        />,
      );
    });

    // Inherits "Requires Ignite BAs" = true from plan staffing defaults
    expect(
      findButton(stopHost, "Requires Ignite BAs").getAttribute("aria-checked"),
    ).toBe("true");

    // Quick-fill venue + address from Account Map match (React binds onFocus via focusin)
    const searchInput = collectNodes(stopHost).find(
      (n) =>
        n.tagName === "INPUT" &&
        (n.getAttribute("placeholder") ?? "").includes("Search saved stores"),
    );
    expect(searchInput).toBeTruthy();
    await act(async () => {
      searchInput?.dispatchEvent(makeShimEvent("focusin", true));
    });
    await act(async () => {
      findButton(stopHost, "Walmart Supercenter #101").click();
    });

    const stopForm = collectNodes(stopHost).find((n) => n.tagName === "FORM");
    await act(async () => {
      stopForm?.dispatchEvent(makeShimEvent("submit", true));
    });

    expect(mocks.committed).toHaveLength(1);
    const stopInput = mocks.committed[0]?.variables.input as Record<
      string,
      unknown
    >;
    expect(stopInput.channel).toBe("field_sampling");
    expect(stopInput.baCount).toBe(2);
    expect(stopInput.loadInTime).toBe("45 min prior");
    expect(String(stopInput.eventAssetsNeeded ?? "")).toContain(
      "10x10 branded tent",
    );
    expect(String(stopInput.additionalTeamDetails ?? "")).toContain(
      "Brand tee + black bottoms",
    );

    // Switching the field stop to "No Ignite BAs (client-run)" submits baCount: 0
    mocks.committed.length = 0;
    await act(async () => {
      findButton(stopHost, "No Ignite BAs (client-run)").click();
      searchInput?.dispatchEvent(makeShimEvent("focusin", true));
    });
    await act(async () => {
      findButton(stopHost, "Kroger #202").click();
    });
    await act(async () => {
      stopForm?.dispatchEvent(makeShimEvent("submit", true));
    });
    expect(mocks.committed).toHaveLength(1);
    const clientRunInput = mocks.committed[0]?.variables.input as Record<
      string,
      unknown
    >;
    expect(clientRunInput.channel).toBe("field_sampling");
    expect(clientRunInput.baCount).toBe(0);
    expect(clientRunInput.loadInTime).toBeNull();
    expect(clientRunInput.eventAssetsNeeded).toBeNull();
    expect(clientRunInput.additionalTeamDetails).toBeNull();

    await act(async () => {
      stopRoot.unmount();
    });
  });
});
