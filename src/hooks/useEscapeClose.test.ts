import { act, createElement, useRef, useState, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useLegalGateStore } from "@/legal/acceptance/legalGateStore";
import {
  LAYER_PRIORITY,
  resetEscapeLayersForTesting,
  useAppEscapeFallback,
  useDismissableLayer,
  useEscapeClose,
  useEscapeToClose,
} from "./useEscapeClose";

let capturedDrawerOnOpenChange: ((next: boolean) => void) | null = null;
let capturedDrawerDismissible: boolean | undefined;

vi.mock("vaul", () => ({
  Drawer: {
    Root: ({
      children,
      onOpenChange,
      dismissible,
    }: {
      children: ReactNode;
      onOpenChange?: (next: boolean) => void;
      dismissible?: boolean;
    }) => {
      capturedDrawerOnOpenChange = onOpenChange ?? null;
      capturedDrawerDismissible = dismissible;
      return createElement("div", { "data-vaul-root": "true" }, children);
    },
    Portal: ({ children }: { children: ReactNode }) => createElement("div", null, children),
    Overlay: () => createElement("div", { "data-vaul-overlay": "true" }),
    Content: ({ children }: { children: ReactNode }) => createElement("div", null, children),
    Title: ({ children }: { children: ReactNode }) => createElement("h2", null, children),
    Description: ({ children }: { children: ReactNode }) => createElement("p", null, children),
  },
}));

import { SparkSheet } from "@/shared/SparkSheet";

type ListenerEntry = {
  fn: (e: unknown) => void;
  capture: boolean;
};

type ShimElement = {
  nodeType: number;
  tagName?: string;
  namespaceURI?: string;
  parentNode: ShimElement | null;
  childNodes: ShimElement[];
  ownerDocument: unknown;
  nodeValue?: string;
  data?: string;
  style?: Record<string, unknown>;
  attributes: Map<string, string>;
  dataset: Record<string, string>;
  open?: boolean;
  textContent: string;
  innerHTML?: string;
  className: string;
  firstChild: ShimElement | null;
  lastChild: ShimElement | null;
  nextSibling: ShimElement | null;
  previousSibling: ShimElement | null;
  appendChild: (child: ShimElement) => ShimElement;
  insertBefore: (child: ShimElement, ref: ShimElement | null) => ShimElement;
  removeChild: (child: ShimElement) => ShimElement;
  replaceChild: (next: ShimElement, prev: ShimElement) => ShimElement;
  setAttribute: (k: string, v: string) => void;
  getAttribute: (k: string) => string | null;
  removeAttribute: (k: string) => void;
  hasAttribute: (k: string) => boolean;
  addEventListener: () => void;
  removeEventListener: () => void;
  dispatchEvent: () => boolean;
  contains: (target: ShimElement | null) => boolean;
  closest: (selector: string) => ShimElement | null;
  querySelector: (selector: string) => ShimElement | null;
  focus: () => void;
  blur: () => void;
};

function installEscapeDomShim(options?: { withPointerEvent?: boolean }) {
  const g = globalThis as Record<string, unknown>;
  const hadWindow = "window" in g;
  const hadDocument = "document" in g;
  const hadActEnv = "IS_REACT_ACT_ENVIRONMENT" in g;
  const hadNode = "Node" in g;
  const prevWindow = g.window;
  const prevDocument = g.document;
  const prevActEnv = g.IS_REACT_ACT_ENVIRONMENT;
  const prevNode = g.Node;

  const winListeners = new Map<string, ListenerEntry[]>();
  const docListeners = new Map<string, ListenerEntry[]>();

  function addTo(
    map: Map<string, ListenerEntry[]>,
    type: string,
    fn: (e: unknown) => void,
    opts?: boolean | { capture?: boolean },
  ) {
    const capture = typeof opts === "boolean" ? opts : Boolean(opts?.capture);
    const list = map.get(type) ?? [];
    list.push({ fn, capture });
    map.set(type, list);
  }

  function removeFrom(
    map: Map<string, ListenerEntry[]>,
    type: string,
    fn: (e: unknown) => void,
    opts?: boolean | { capture?: boolean },
  ) {
    const capture = typeof opts === "boolean" ? opts : Boolean(opts?.capture);
    const list = map.get(type);
    if (!list) return;
    map.set(
      type,
      list.filter((entry) => entry.fn !== fn || entry.capture !== capture),
    );
  }

  const selectorMatches = new Map<string, ShimElement[]>();

  function matchesSimpleSelector(el: ShimElement, selector: string): boolean {
    if (selector.startsWith(".")) {
      const cls = selector.slice(1);
      return el.className.split(/\s+/).includes(cls);
    }
    if (selector === "details[open]") {
      return el.tagName === "DETAILS" && Boolean(el.open);
    }
    return el.tagName?.toLowerCase() === selector.toLowerCase();
  }

  function walkDescendants(root: ShimElement, out: ShimElement[] = []): ShimElement[] {
    for (const c of root.childNodes) {
      out.push(c);
      walkDescendants(c, out);
    }
    return out;
  }

  class ShimNodeBase {}

  const docObj: Record<string, unknown> = {
    nodeType: 9,
    activeElement: null as ShimElement | null,
    addEventListener: (
      type: string,
      fn: (e: unknown) => void,
      opts?: boolean | { capture?: boolean },
    ) => addTo(docListeners, type, fn, opts),
    removeEventListener: (
      type: string,
      fn: (e: unknown) => void,
      opts?: boolean | { capture?: boolean },
    ) => removeFrom(docListeners, type, fn, opts),
  };

  function makeNode(
    nodeType: number,
    tagName?: string,
    text = "",
    namespaceURI = "http://www.w3.org/1999/xhtml",
  ): ShimElement {
    const attrs = new Map<string, string>();
    let rawText = text;
    const node: ShimElement = {
      nodeType,
      tagName: tagName?.toUpperCase(),
      namespaceURI,
      parentNode: null as ShimElement | null,
      childNodes: [] as ShimElement[],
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
      open: false,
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
      appendChild(child: ShimElement) {
        return node.insertBefore(child, null);
      },
      insertBefore(child: ShimElement, ref: ShimElement | null) {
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
      removeChild(child: ShimElement) {
        const idx = node.childNodes.indexOf(child);
        if (idx >= 0) node.childNodes.splice(idx, 1);
        child.parentNode = null;
        return child;
      },
      replaceChild(next: ShimElement, prev: ShimElement) {
        node.insertBefore(next, prev);
        return node.removeChild(prev);
      },
      setAttribute(k: string, v: string) {
        attrs.set(k, String(v));
        if (k === "open") node.open = true;
      },
      getAttribute(k: string) {
        return attrs.get(k) ?? null;
      },
      removeAttribute(k: string) {
        attrs.delete(k);
        if (k === "open") node.open = false;
      },
      hasAttribute(k: string) {
        return attrs.has(k);
      },
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => true,
      contains(target: ShimElement | null) {
        let cur = target;
        while (cur) {
          if (cur === node) return true;
          cur = cur.parentNode;
        }
        return false;
      },
      closest(selector: string) {
        let cur: ShimElement | null = node;
        while (cur) {
          if (matchesSimpleSelector(cur, selector)) return cur;
          cur = cur.parentNode;
        }
        return null;
      },
      querySelector(selector: string) {
        return (
          walkDescendants(node).find((d) => matchesSimpleSelector(d, selector)) ?? null
        );
      },
      focus() {
        docObj.activeElement = node;
      },
      blur() {
        if (docObj.activeElement === node) {
          docObj.activeElement = docObj.body as ShimElement;
        }
      },
    };
    Object.setPrototypeOf(node, ShimNodeBase.prototype);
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
  docObj.querySelectorAll = (selector: string) => {
    if (selectorMatches.has(selector)) return selectorMatches.get(selector) ?? [];
    return walkDescendants(docObj.body as ShimElement).filter((el) =>
      matchesSimpleSelector(el, selector),
    );
  };
  docObj.querySelector = (selector: string) => {
    const all = (docObj.querySelectorAll as (s: string) => ShimElement[])(selector);
    return all[0] ?? null;
  };

  const winObj: Record<string, unknown> = {
    document: docObj,
    HTMLIFrameElement: function HTMLIFrameElement() {},
    addEventListener: (
      type: string,
      fn: (e: unknown) => void,
      opts?: boolean | { capture?: boolean },
    ) => addTo(winListeners, type, fn, opts),
    removeEventListener: (
      type: string,
      fn: (e: unknown) => void,
      opts?: boolean | { capture?: boolean },
    ) => removeFrom(winListeners, type, fn, opts),
  };
  if (options?.withPointerEvent !== false) {
    winObj.PointerEvent = function PointerEvent() {};
  }
  docObj.defaultView = winObj;

  g.window = winObj;
  g.document = docObj;
  g.Node = ShimNodeBase;
  g.IS_REACT_ACT_ENVIRONMENT = true;

  function dispatchEscape(target?: ShimElement | null) {
    let defaultPrevented = false;
    let propagationStopped = false;
    const event = {
      key: "Escape",
      isComposing: false,
      target: target ?? (docObj.activeElement as ShimElement | null) ?? docObj.body,
      get defaultPrevented() {
        return defaultPrevented;
      },
      preventDefault() {
        defaultPrevented = true;
      },
      stopPropagation() {
        propagationStopped = true;
      },
    };

    const run = (list: ListenerEntry[] | undefined, capture: boolean) => {
      for (const entry of [...(list ?? [])]) {
        if (entry.capture === capture && !propagationStopped) {
          entry.fn(event);
        }
      }
    };

    // Browser dispatch order: window(capture) -> document(capture) -> document(bubble) -> window(bubble)
    run(winListeners.get("keydown"), true);
    if (!propagationStopped) run(docListeners.get("keydown"), true);
    if (!propagationStopped) run(docListeners.get("keydown"), false);
    if (!propagationStopped) run(winListeners.get("keydown"), false);

    return {
      defaultPrevented,
      propagationStopped,
    };
  }

  function dispatchOutside(
    eventType: "pointerdown" | "mousedown",
    target: ShimElement,
  ) {
    const event = { target };
    for (const entry of [...(docListeners.get(eventType) ?? [])]) {
      if (entry.capture) entry.fn(event);
    }
    for (const entry of [...(docListeners.get(eventType) ?? [])]) {
      if (!entry.capture) entry.fn(event);
    }
  }

  return {
    document: docObj,
    body: docObj.body as ShimElement,
    makeElement: (tag: string, className = "") => {
      const el = makeNode(1, tag);
      if (className) el.className = className;
      return el;
    },
    setSelectorMatches: (selector: string, matches: ShimElement[]) => {
      selectorMatches.set(selector, matches);
    },
    clearSelectorMatches: (selector: string) => {
      selectorMatches.delete(selector);
    },
    dispatchEscape,
    dispatchOutside,
    cleanup: () => {
      resetEscapeLayersForTesting();
      useLegalGateStore.getState().clear();
      if (hadWindow) g.window = prevWindow;
      else delete g.window;
      if (hadDocument) g.document = prevDocument;
      else delete g.document;
      if (hadNode) g.Node = prevNode;
      else delete g.Node;
      if (hadActEnv) g.IS_REACT_ACT_ENVIRONMENT = prevActEnv;
      else delete g.IS_REACT_ACT_ENVIRONMENT;
    },
  };
}

let shim: ReturnType<typeof installEscapeDomShim> | null = null;
afterEach(() => {
  shim?.cleanup();
  shim = null;
});

describe("useEscapeClose LIFO stack, useDismissableLayer, and useAppEscapeFallback", () => {
  it("closes layers in priority-banded LIFO order and preserves order when onClose identity changes", async () => {
    shim = installEscapeDomShim();
    expect(useEscapeToClose).toBe(useEscapeClose);

    const closedOrder: string[] = [];
    let bumpRender: (() => void) | null = null;

    function StackHarness() {
      const [filterOpen, setFilterOpen] = useState(true);
      const [menuOpen, setMenuOpen] = useState(true);
      const [sheetOpen, setSheetOpen] = useState(true);
      const [topOpen, setTopOpen] = useState(true);
      const [renderTick, setRenderTick] = useState(0);
      bumpRender = () => setRenderTick((t) => t + 1);

      // Deliberately register SHEET before FILTER to test priority banding
      useEscapeClose(
        sheetOpen,
        () => {
          closedOrder.push(`sheet-${renderTick}`);
          setSheetOpen(false);
        },
        { priority: LAYER_PRIORITY.SHEET },
      );
      useEscapeClose(
        filterOpen,
        () => {
          closedOrder.push("filter");
          setFilterOpen(false);
        },
        { priority: LAYER_PRIORITY.FILTER },
      );
      useEscapeClose(
        menuOpen,
        () => {
          closedOrder.push("menu");
          setMenuOpen(false);
        },
        { priority: LAYER_PRIORITY.MENU },
      );
      useEscapeClose(
        topOpen,
        () => {
          closedOrder.push("top");
          setTopOpen(false);
        },
        { priority: LAYER_PRIORITY.TOP },
      );

      return null;
    }

    const container = shim.makeElement("div") as unknown as Element;
    const root = createRoot(container);
    await act(async () => {
      root.render(createElement(StackHarness));
    });

    // Re-render before pressing Escape to verify latest callback is invoked without reordering
    await act(async () => {
      bumpRender?.();
    });

    await act(async () => {
      shim!.dispatchEscape();
    });
    expect(closedOrder).toEqual(["top"]);

    await act(async () => {
      shim!.dispatchEscape();
    });
    expect(closedOrder).toEqual(["top", "sheet-1"]);

    await act(async () => {
      shim!.dispatchEscape();
    });
    expect(closedOrder).toEqual(["top", "sheet-1", "menu"]);

    await act(async () => {
      shim!.dispatchEscape();
    });
    expect(closedOrder).toEqual(["top", "sheet-1", "menu", "filter"]);

    await act(async () => {
      root.unmount();
    });
  });

  it("consumes Escape in capture phase even when focus is inside input/select/textarea and stops lower listeners", async () => {
    shim = installEscapeDomShim();
    const docBubbleSpy = vi.fn();
    (shim.document.addEventListener as (t: string, f: () => void, c?: boolean) => void)(
      "keydown",
      docBubbleSpy,
      false,
    );

    const onClose = vi.fn();
    function InputHarness() {
      useEscapeClose(true, onClose, { priority: LAYER_PRIORITY.FILTER });
      return null;
    }

    const inputEl = shim.makeElement("input");
    shim.body.appendChild(inputEl);
    inputEl.focus();

    const container = shim.makeElement("div") as unknown as Element;
    const root = createRoot(container);
    await act(async () => {
      root.render(createElement(InputHarness));
    });

    let res!: { defaultPrevented: boolean; propagationStopped: boolean };
    await act(async () => {
      res = shim!.dispatchEscape(inputEl);
    });

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(res.defaultPrevented).toBe(true);
    expect(res.propagationStopped).toBe(true);
    expect(docBubbleSpy).not.toHaveBeenCalled();

    await act(async () => {
      root.unmount();
    });
  });

  it("blocks Escape and outside click while saving=true (without falling through to underlying layers), and allows when ignoreWhileSaving=false", async () => {
    shim = installEscapeDomShim();
    const lowerClose = vi.fn();
    const upperClose = vi.fn();
    const forceClose = vi.fn();

    function SavingHarness({
      saving,
      ignoreWhileSaving,
      useForce,
    }: {
      saving: boolean;
      ignoreWhileSaving: boolean;
      useForce?: boolean;
    }) {
      const boxRef = useRef<HTMLElement | null>(null);
      useEscapeClose(true, lowerClose, { priority: LAYER_PRIORITY.MENU });
      useDismissableLayer(
        true,
        useForce ? forceClose : upperClose,
        boxRef,
        { priority: LAYER_PRIORITY.SHEET, saving, ignoreWhileSaving },
      );
      return null;
    }

    const container = shim.makeElement("div") as unknown as Element;
    const root = createRoot(container);
    await act(async () => {
      root.render(
        createElement(SavingHarness, { saving: true, ignoreWhileSaving: true }),
      );
    });

    const outsideEl = shim.makeElement("div");
    await act(async () => {
      const res = shim!.dispatchEscape();
      expect(res.propagationStopped).toBe(true);
      shim!.dispatchOutside("pointerdown", outsideEl);
    });

    expect(upperClose).not.toHaveBeenCalled();
    expect(lowerClose).not.toHaveBeenCalled();

    await act(async () => {
      root.render(
        createElement(SavingHarness, {
          saving: true,
          ignoreWhileSaving: false,
          useForce: true,
        }),
      );
    });

    await act(async () => {
      shim!.dispatchEscape();
    });
    expect(forceClose).toHaveBeenCalledTimes(1);
    expect(lowerClose).not.toHaveBeenCalled();

    await act(async () => {
      root.unmount();
    });
  });

  it("falls back to mousedown when PointerEvent is absent and respects containerRef & ignoreRefs", async () => {
    shim = installEscapeDomShim({ withPointerEvent: false });
    const onClose = vi.fn();
    const insideEl = shim.makeElement("button");
    const containerEl = shim.makeElement("div");
    containerEl.appendChild(insideEl);
    const ignoredBtn = shim.makeElement("button");
    const outsideEl = shim.makeElement("div");

    function DismissHarness() {
      const containerRef = useRef<HTMLElement | null>(
        containerEl as unknown as HTMLElement,
      );
      const ignoreRef = useRef<HTMLElement | null>(
        ignoredBtn as unknown as HTMLElement,
      );
      useDismissableLayer(true, onClose, containerRef, {
        ignoreRefs: [ignoreRef],
        priority: LAYER_PRIORITY.MENU,
      });
      return null;
    }

    const container = shim.makeElement("div") as unknown as Element;
    const root = createRoot(container);
    await act(async () => {
      root.render(createElement(DismissHarness));
    });

    await act(async () => {
      shim!.dispatchOutside("mousedown", insideEl);
      shim!.dispatchOutside("mousedown", ignoredBtn);
    });
    expect(onClose).not.toHaveBeenCalled();

    await act(async () => {
      shim!.dispatchOutside("mousedown", outsideEl);
    });
    expect(onClose).toHaveBeenCalledTimes(1);

    await act(async () => {
      root.unmount();
    });
  });

  it("yields to :popover-open native popovers and never dismisses when legal gate is active", async () => {
    shim = installEscapeDomShim();
    const onClose = vi.fn();

    function GuardHarness() {
      useEscapeClose(true, onClose, { priority: LAYER_PRIORITY.TOP });
      useAppEscapeFallback();
      return null;
    }

    const detailsEl = shim.makeElement("details");
    detailsEl.setAttribute("open", "");
    shim.body.appendChild(detailsEl);

    const container = shim.makeElement("div") as unknown as Element;
    const root = createRoot(container);
    await act(async () => {
      root.render(createElement(GuardHarness));
    });

    // 1. Native :popover-open present -> yields
    const nativePopover = shim.makeElement("div");
    shim.setSelectorMatches(":popover-open", [nativePopover]);
    await act(async () => {
      shim!.dispatchEscape();
    });
    expect(onClose).not.toHaveBeenCalled();
    expect(detailsEl.open).toBe(true);
    shim.clearSelectorMatches(":popover-open");

    // 2. Legal gate via Zustand store -> yields
    useLegalGateStore.getState().markRequired("v2");
    await act(async () => {
      shim!.dispatchEscape();
    });
    expect(onClose).not.toHaveBeenCalled();
    expect(detailsEl.open).toBe(true);
    useLegalGateStore.getState().clear();

    // 3. Legal gate via .legal-gate DOM element -> yields
    const legalDiv = shim.makeElement("div", "legal-gate");
    shim.body.appendChild(legalDiv);
    await act(async () => {
      shim!.dispatchEscape();
    });
    expect(onClose).not.toHaveBeenCalled();
    expect(detailsEl.open).toBe(true);
    shim.body.removeChild(legalDiv);

    // 4. Now layer closes cleanly
    await act(async () => {
      shim!.dispatchEscape();
    });
    expect(onClose).toHaveBeenCalledTimes(1);

    await act(async () => {
      root.unmount();
    });
  });

  it("useAppEscapeFallback closes innermost <details open> restoring summary focus, then blurs DaisyUI .dropdown", async () => {
    shim = installEscapeDomShim();

    function FallbackHarness() {
      useAppEscapeFallback();
      return null;
    }

    const outerDetails = shim.makeElement("details");
    outerDetails.setAttribute("open", "");
    const outerSummary = shim.makeElement("summary");
    outerDetails.appendChild(outerSummary);

    const innerDetails = shim.makeElement("details");
    innerDetails.setAttribute("open", "");
    const innerSummary = shim.makeElement("summary");
    const innerInput = shim.makeElement("input");
    innerDetails.appendChild(innerSummary);
    innerDetails.appendChild(innerInput);
    outerDetails.appendChild(innerDetails);

    const dropdown = shim.makeElement("div", "dropdown");
    const dropdownBtn = shim.makeElement("button");
    dropdown.appendChild(dropdownBtn);

    shim.body.appendChild(outerDetails);
    shim.body.appendChild(dropdown);

    const container = shim.makeElement("div") as unknown as Element;
    const root = createRoot(container);
    await act(async () => {
      root.render(createElement(FallbackHarness));
    });

    innerInput.focus();
    await act(async () => {
      shim!.dispatchEscape(innerInput);
    });
    expect(innerDetails.open).toBe(false);
    expect(innerDetails.hasAttribute("open")).toBe(false);
    expect(outerDetails.open).toBe(true);
    expect(shim.document.activeElement).toBe(innerSummary);

    // Next Escape closes outer <details open>
    await act(async () => {
      shim!.dispatchEscape();
    });
    expect(outerDetails.open).toBe(false);

    // Next Escape blurs focused element inside DaisyUI .dropdown
    dropdownBtn.focus();
    expect(shim.document.activeElement).toBe(dropdownBtn);
    await act(async () => {
      shim!.dispatchEscape(dropdownBtn);
    });
    expect(shim.document.activeElement).toBe(shim.body);

    await act(async () => {
      root.unmount();
    });
  });

  it("orders POPOVER (35) above SHEET (30) and below TOP (40)", async () => {
    shim = installEscapeDomShim();
    const closed: string[] = [];

    function PopoverHarness() {
      const [sheetOpen, setSheetOpen] = useState(true);
      const [popoverOpen, setPopoverOpen] = useState(true);
      const [topOpen, setTopOpen] = useState(true);

      useEscapeClose(
        sheetOpen,
        () => {
          closed.push("sheet");
          setSheetOpen(false);
        },
        { priority: LAYER_PRIORITY.SHEET },
      );
      useEscapeClose(
        popoverOpen,
        () => {
          closed.push("popover");
          setPopoverOpen(false);
        },
        { priority: LAYER_PRIORITY.POPOVER },
      );
      useEscapeClose(
        topOpen,
        () => {
          closed.push("top");
          setTopOpen(false);
        },
        { priority: LAYER_PRIORITY.TOP },
      );
      return null;
    }

    const container = shim.makeElement("div") as unknown as Element;
    const root = createRoot(container);
    await act(async () => {
      root.render(createElement(PopoverHarness));
    });

    await act(async () => {
      shim!.dispatchEscape();
    });
    expect(closed).toEqual(["top"]);

    await act(async () => {
      shim!.dispatchEscape();
    });
    expect(closed).toEqual(["top", "popover"]);

    await act(async () => {
      shim!.dispatchEscape();
    });
    expect(closed).toEqual(["top", "popover", "sheet"]);

    await act(async () => {
      root.unmount();
    });
  });

  it("SparkSheet enforces dismissDisabled on Escape, Drawer.Root onOpenChange, and Close button", async () => {
    shim = installEscapeDomShim();
    capturedDrawerOnOpenChange = null;
    capturedDrawerDismissible = undefined;
    const onOpenChange = vi.fn();

    const container = shim.makeElement("div") as unknown as Element;
    const root = createRoot(container);
    await act(async () => {
      root.render(
        createElement(SparkSheet, {
          open: true,
          onOpenChange,
          title: "Test Sheet",
          dismissDisabled: true,
          children: createElement("div", null, "Body"),
        }),
      );
    });

    expect(capturedDrawerDismissible).toBe(false);
    const closeBtn = (container as unknown as ShimElement).querySelector("button");
    expect(closeBtn).not.toBeNull();
    expect(closeBtn?.hasAttribute("disabled")).toBe(true);
    expect(closeBtn?.getAttribute("aria-disabled")).toBe("true");

    await act(async () => {
      shim!.dispatchEscape();
      capturedDrawerOnOpenChange?.(false);
    });
    expect(onOpenChange).not.toHaveBeenCalled();

    await act(async () => {
      root.render(
        createElement(SparkSheet, {
          open: true,
          onOpenChange,
          title: "Test Sheet",
          dismissDisabled: false,
          children: createElement("div", null, "Body"),
        }),
      );
    });

    expect(capturedDrawerDismissible).toBe(true);
    const enabledCloseBtn = (container as unknown as ShimElement).querySelector("button");
    expect(enabledCloseBtn?.hasAttribute("disabled")).toBe(false);

    await act(async () => {
      shim!.dispatchEscape();
      capturedDrawerOnOpenChange?.(false);
    });
    expect(onOpenChange).toHaveBeenCalledTimes(2);
    expect(onOpenChange).toHaveBeenCalledWith(false);

    await act(async () => {
      root.unmount();
    });
  });
});
