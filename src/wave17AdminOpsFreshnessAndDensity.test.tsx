import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const hoisted = vi.hoisted(() => ({
  roleState: {
    role: "admin" as "admin" | "client",
    isAdmin: true,
    isClient: false,
    canToggleRole: true,
    setRole: vi.fn(),
  },
}));

vi.mock("@/hooks/useSparkRole", () => ({
  default: () => hoisted.roleState,
  useSparkRole: () => hoisted.roleState,
}));

import { formatOpsFreshnessLabel } from "@/components/pages/dashboard-event/DashboardEvent";
import {
  CrossTenantOpsTriageStrip,
  type OpsTriageBrandRow,
  type OpsTriagePayload,
} from "@/components/dashboard/CrossTenantOpsTriageStrip";

const ROOT = resolve(__dirname, "..");
const read = (rel: string) => readFileSync(resolve(ROOT, rel), "utf8");

interface MiniNode {
  nodeType: number;
  tagName?: string;
  namespaceURI?: string;
  parentNode: MiniNode | null;
  childNodes: MiniNode[];
  ownerDocument: Record<string, unknown>;
  nodeValue?: string;
  data?: string;
  style: {
    setProperty: (k: string, v: string) => void;
    removeProperty: (k: string) => void;
    getPropertyValue: (k: string) => string;
  };
  attributes: Map<string, string>;
  firstChild: MiniNode | null;
  lastChild: MiniNode | null;
  nextSibling: MiniNode | null;
  previousSibling: MiniNode | null;
  textContent: string;
  innerHTML: string;
  className: string;
  appendChild: (child: MiniNode) => MiniNode;
  insertBefore: (child: MiniNode, ref: MiniNode | null) => MiniNode;
  removeChild: (child: MiniNode) => MiniNode;
  replaceChild: (next: MiniNode, prev: MiniNode) => MiniNode;
  setAttribute: (k: string, v: string) => void;
  getAttribute: (k: string) => string | null;
  removeAttribute: (k: string) => void;
  hasAttribute: (k: string) => boolean;
  addEventListener: () => void;
  removeEventListener: () => void;
}

function installMiniDom() {
  const g = globalThis as unknown as Record<string, unknown>;
  const prevWindow = g.window;
  const prevDocument = g.document;
  const prevNode = g.Node;
  const prevHTMLElement = g.HTMLElement;
  const prevActEnv = g.IS_REACT_ACT_ENVIRONMENT;

  const docObj: Record<string, unknown> = {
    nodeType: 9,
    activeElement: null,
    visibilityState: "visible",
    addEventListener: () => {},
    removeEventListener: () => {},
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
        if (nodeType === 3) return String(node.nodeValue ?? rawText);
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
  docObj.createElementNS = (ns: string, tag: string) =>
    makeNode(1, tag, "", ns);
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
    cleanup() {
      g.window = prevWindow;
      g.document = prevDocument;
      g.Node = prevNode;
      g.HTMLElement = prevHTMLElement;
      g.IS_REACT_ACT_ENVIRONMENT = prevActEnv;
    },
  };
}

function makeBrand(over: Partial<OpsTriageBrandRow> = {}): OpsTriageBrandRow {
  return {
    id: "VGVuYW50VHlwZTox",
    uuid: "11111111-1111-1111-1111-111111111111",
    name: "Torch THC",
    tenantSlug: "keee-torch-thc",
    requestUrlName: "keee-torch-thc",
    checkinCode: "TH-2HRV3D",
    logo: null,
    pendingApprovals: 2,
    overdueApprovals72h: 1,
    recapsNeedsReview: 1,
    overdueRecaps24h: 0,
    pendingWalkups: 0,
    pendingReceipts: 0,
    awaitingPayoutReceipts: 0,
    totalActionable: 3,
    urgencyScore: 20,
    ...over,
  };
}

function makePayload(pendingApprovals: number): OpsTriagePayload {
  const brand = makeBrand({
    pendingApprovals,
    totalActionable: pendingApprovals + 1,
  });
  return {
    ok: true,
    totals: {
      pendingApprovals,
      overdueApprovals72h: 1,
      recapsNeedsReview: 1,
      overdueRecaps24h: 0,
      pendingWalkups: 0,
      pendingReceipts: 0,
      awaitingPayoutReceipts: 0,
      totalActionable: pendingApprovals + 1,
      brandsWithWork: 1,
    },
    brands: [brand],
  };
}

describe("Wave 17 Track C — Admin Ops Live Freshness Bar & Above-the-Fold Density", () => {
  beforeEach(() => {
    hoisted.roleState = {
      role: "admin",
      isAdmin: true,
      isClient: false,
      canToggleRole: true,
      setRole: vi.fn(),
    };
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("1. Formats relative freshness labels cleanly from elapsed seconds", () => {
    expect(formatOpsFreshnessLabel(-5)).toBe("Updated just now");
    expect(formatOpsFreshnessLabel(Number.NaN)).toBe("Updated just now");
    expect(formatOpsFreshnessLabel(0)).toBe("Updated just now");
    expect(formatOpsFreshnessLabel(30)).toBe("Updated just now");
    expect(formatOpsFreshnessLabel(44)).toBe("Updated just now");
    expect(formatOpsFreshnessLabel(45)).toBe("Updated 1m ago");
    expect(formatOpsFreshnessLabel(60)).toBe("Updated 1m ago");
    expect(formatOpsFreshnessLabel(119)).toBe("Updated 1m ago");
    expect(formatOpsFreshnessLabel(120)).toBe("Updated 2m ago");
    expect(formatOpsFreshnessLabel(300)).toBe("Updated 5m ago");
    expect(formatOpsFreshnessLabel(3600)).toBe("Updated 1h ago");
  });

  it("2. Wires ops-live-freshness-bar, 1-click ops-refresh-btn, refreshTick/key fan-out, jump pills, and tighter stack density in DashboardEvent.tsx", () => {
    const dashSrc = read(
      "src/components/pages/dashboard-event/DashboardEvent.tsx",
    );

    // Live freshness bar shell & aria semantics
    expect(dashSrc).toContain('data-testid="ops-live-freshness-bar"');
    expect(dashSrc).toContain('aria-label="Live ops status"');
    expect(dashSrc).toContain('data-testid="ops-refresh-btn"');
    expect(dashSrc).toContain("spark-live-clock-dot");
    expect(dashSrc).toContain("formatOpsFreshnessLabel");
    expect(dashSrc).toContain("FRESHNESS_TICK_MS = 30_000");

    // 1-click refresh fan-out without full-page reload (Wave 20: startTransition avoids Suspense unmount flash on TodaysSnapshot)
    expect(dashSrc).toContain("setOpsRefreshKey((k) => k + 1)");
    expect(dashSrc).toContain("startTransition");
    expect(dashSrc).toMatch(
      /<LazyCrossTenantOpsTriageStrip[\s\S]*refreshTick=\{opsRefreshKey\}/,
    );
    expect(dashSrc).toContain("<TodaysSnapshot />");
    expect(dashSrc).toMatch(
      /<TodayAttentionPanels[\s\S]*key=\{opsRefreshKey\}/,
    );
    expect(dashSrc).toContain("<StaffingGlanceCard key={opsRefreshKey} />");
    expect(dashSrc).toContain("<ClockSummaryCard key={opsRefreshKey} />");

    // Compact jump pills covering Triage, Staffing, Clock, Analytics -> #ops-triage, #ops-staffing, #live-clock, #performance
    expect(dashSrc).toContain('label: "Triage", targetId: "ops-triage"');
    expect(dashSrc).toContain('label: "Staffing", targetId: "ops-staffing"');
    expect(dashSrc).toContain('label: "Clock", targetId: "live-clock"');
    expect(dashSrc).toContain('label: "Analytics", targetId: "performance"');
    expect(dashSrc).toContain("if (targetId === \"performance\") {");
    expect(dashSrc).toContain("jumpToPerformance();");

    // Tighter above-the-fold vertical stack gaps
    expect(dashSrc).toMatch(
      /id="ops-triage"[\s\S]{0,120}className="space-y-3 lg:space-y-3\.5"/,
    );
    expect(dashSrc).toMatch(
      /id="live-clock"[\s\S]{0,120}className="spark-dash-rail space-y-4 lg:space-y-5"/,
    );

    // Guardrails: zero Sparkles icon, zero legacy cockpit nav label
    expect(dashSrc).not.toMatch(/\bSparkles\b/);
    expect(dashSrc).not.toContain("Ops cockpit navigation");
  });

  it("3. CrossTenantOpsTriageStrip accepts refreshTick and re-fetches /api/admin/ops-triage when refreshTick increments", async () => {
    const stripSrc = read(
      "src/components/dashboard/CrossTenantOpsTriageStrip.tsx",
    );
    expect(stripSrc).toContain("refreshTick?: number;");
    expect(stripSrc).toContain(
      "[isClient, isAdmin, initialData, load, refreshTick]",
    );

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => makePayload(2),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => makePayload(7),
      });
    vi.stubGlobal("fetch", fetchMock);

    const dom = installMiniDom();
    const root = createRoot(dom.container as unknown as Element);

    try {
      // Initial mount triggers first fetch
      await act(async () => {
        root.render(
          <MemoryRouter>
            <CrossTenantOpsTriageStrip refreshTick={0} />
          </MemoryRouter>,
        );
      });
      await act(async () => {
        await Promise.resolve();
      });

      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(String(fetchMock.mock.calls[0]?.[0])).toContain(
        "/api/admin/ops-triage?limit=20",
      );
      expect(dom.container.textContent).toContain("2 approvals");

      // Re-rendering with same refreshTick does NOT re-fetch
      await act(async () => {
        root.render(
          <MemoryRouter>
            <CrossTenantOpsTriageStrip refreshTick={0} />
          </MemoryRouter>,
        );
      });
      expect(fetchMock).toHaveBeenCalledTimes(1);

      // Incrementing refreshTick triggers a clean re-fetch and updates counts
      await act(async () => {
        root.render(
          <MemoryRouter>
            <CrossTenantOpsTriageStrip refreshTick={1} />
          </MemoryRouter>,
        );
      });
      await act(async () => {
        await Promise.resolve();
      });

      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(String(fetchMock.mock.calls[1]?.[0])).toContain(
        "/api/admin/ops-triage?limit=20",
      );
      expect(dom.container.textContent).toContain("7 approvals");
    } finally {
      await act(async () => {
        root.unmount();
      });
      dom.cleanup();
    }
  });

  it("4. CrossTenantOpsTriageStrip respects initialData on mount but re-fetches when refreshTick increments", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce({
      ok: true,
      json: async () => makePayload(9),
    });
    vi.stubGlobal("fetch", fetchMock);

    const dom = installMiniDom();
    const root = createRoot(dom.container as unknown as Element);

    try {
      const seed = makePayload(3);
      await act(async () => {
        root.render(
          <MemoryRouter>
            <CrossTenantOpsTriageStrip initialData={seed} refreshTick={0} />
          </MemoryRouter>,
        );
      });

      expect(fetchMock).toHaveBeenCalledTimes(0);
      expect(dom.container.textContent).toContain("3 approvals");

      await act(async () => {
        root.render(
          <MemoryRouter>
            <CrossTenantOpsTriageStrip initialData={seed} refreshTick={1} />
          </MemoryRouter>,
        );
      });
      await act(async () => {
        await Promise.resolve();
      });

      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(dom.container.textContent).toContain("9 approvals");
    } finally {
      await act(async () => {
        root.unmount();
      });
      dom.cleanup();
    }
  });
});
