import { act, startTransition, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { runAccountMapPinRepair, type AccountMapPinRepairResult } from "./accountMapIntelApi";

type ShimNode = {
  nodeType: number;
  tagName?: string;
  namespaceURI?: string;
  parentNode: ShimNode | null;
  childNodes: ShimNode[];
  ownerDocument: unknown;
  nodeValue?: string;
  data?: string;
  style?: Record<string, unknown>;
  attributes?: Map<string, string>;
  dataset?: Record<string, string>;
  textContent: string;
  innerHTML?: string;
  className?: string;
  firstChild: ShimNode | null;
  lastChild: ShimNode | null;
  nextSibling: ShimNode | null;
  previousSibling: ShimNode | null;
  appendChild: (child: ShimNode) => ShimNode;
  insertBefore: (child: ShimNode, ref: ShimNode | null) => ShimNode;
  removeChild: (child: ShimNode) => ShimNode;
  replaceChild: (next: ShimNode, prev: ShimNode) => ShimNode;
  setAttribute: (k: string, v: string) => void;
  getAttribute: (k: string) => string | null;
  removeAttribute: (k: string) => void;
  hasAttribute: (k: string) => boolean;
  addEventListener: () => void;
  removeEventListener: () => void;
  dispatchEvent: () => boolean;
  contains: (target: ShimNode | null) => boolean;
  focus: () => void;
  blur: () => void;
};

function installDomShim(): () => void {
  const g = globalThis as Record<string, unknown>;
  const hadWindow = "window" in g;
  const hadDocument = "document" in g;
  const hadActEnv = "IS_REACT_ACT_ENVIRONMENT" in g;
  const prevWindow = g.window;
  const prevDocument = g.document;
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
    let rawText = text;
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
          for (const item of items) {
            node.insertBefore(item, ref);
          }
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
      dispatchEvent: () => true,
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

  g.document = docObj;
  g.window = winObj;
  g.IS_REACT_ACT_ENVIRONMENT = true;

  return () => {
    if (hadWindow) g.window = prevWindow;
    else delete g.window;
    if (hadDocument) g.document = prevDocument;
    else delete g.document;
    if (hadActEnv) g.IS_REACT_ACT_ENVIRONMENT = prevActEnv;
    else delete g.IS_REACT_ACT_ENVIRONMENT;
  };
}

let cleanupDom: (() => void) | null = null;
afterEach(() => {
  cleanupDom?.();
  cleanupDom = null;
});

describe("runAccountMapPinRepair", () => {
  it("runs up to maxPasses while pins remain and invokes onRepaired once", async () => {
    const repairFn = vi
      .fn<() => Promise<AccountMapPinRepairResult>>()
      .mockResolvedValueOnce({ repaired: 4, remaining: 2, lookupAvailable: true })
      .mockResolvedValueOnce({ repaired: 2, remaining: 0, lookupAvailable: true });
    const onRepaired = vi.fn();

    const triggered = await runAccountMapPinRepair({
      tenantId: "tenant-brew-dr",
      limit: 25,
      maxPasses: 3,
      repairFn,
      onRepaired,
    });

    expect(triggered).toBe(true);
    expect(repairFn).toHaveBeenCalledTimes(2);
    expect(repairFn).toHaveBeenCalledWith("tenant-brew-dr", 25);
    expect(onRepaired).toHaveBeenCalledTimes(1);
  });

  it("stops early without triggering refetch when zero pins were repaired", async () => {
    const repairFn = vi
      .fn<() => Promise<AccountMapPinRepairResult>>()
      .mockResolvedValueOnce({ repaired: 0, remaining: 3, lookupAvailable: true });
    const onRepaired = vi.fn();

    const triggered = await runAccountMapPinRepair({
      tenantId: "tenant-1",
      repairFn,
      onRepaired,
    });

    expect(triggered).toBe(false);
    expect(repairFn).toHaveBeenCalledTimes(1);
    expect(onRepaired).not.toHaveBeenCalled();
  });

  it("skips onRepaired when unmounted mid-flight", async () => {
    let active = true;
    const repairFn = vi.fn(async () => {
      active = false;
      return { repaired: 3, remaining: 0, lookupAvailable: true };
    });
    const onRepaired = vi.fn();

    const triggered = await runAccountMapPinRepair({
      tenantId: "tenant-1",
      isActive: () => active,
      repairFn,
      onRepaired,
    });

    expect(triggered).toBe(false);
    expect(onRepaired).not.toHaveBeenCalled();
  });

  it("bumps waveRefreshKey via startTransition to switch fetchPolicy to network-only", async () => {
    cleanupDom = installDomShim();
    const seenPolicies: Array<{ fetchPolicy: string; fetchKey: number }> = [];
    const repairFn = vi
      .fn<() => Promise<AccountMapPinRepairResult>>()
      .mockResolvedValueOnce({ repaired: 6, remaining: 0, lookupAvailable: true });

    function RepairHarness() {
      const [waveRefreshKey, setWaveRefreshKey] = useState(0);
      seenPolicies.push({
        fetchPolicy: waveRefreshKey > 0 ? "network-only" : "store-or-network",
        fetchKey: waveRefreshKey,
      });

      useEffect(() => {
        let active = true;
        void runAccountMapPinRepair({
          tenantId: "brew-dr",
          isActive: () => active,
          repairFn,
          onRepaired: () => {
            startTransition(() => {
              setWaveRefreshKey((k) => k + 1);
            });
          },
        });
        return () => {
          active = false;
        };
      }, []);

      return null;
    }

    const container = document.createElement("div") as unknown as Element;
    const root = createRoot(container);
    await act(async () => {
      root.render(<RepairHarness />);
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(seenPolicies[0]).toEqual({ fetchPolicy: "store-or-network", fetchKey: 0 });
    expect(seenPolicies[seenPolicies.length - 1]).toEqual({
      fetchPolicy: "network-only",
      fetchKey: 1,
    });

    await act(async () => {
      root.unmount();
    });
  });
});
