import { act, type ReactElement, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({
  telemetry: {} as Record<string, unknown>,
  chatQuality: null as Record<string, unknown> | null,
  health: null as Record<string, unknown> | null,
  receipts: [] as { apply: boolean }[],
  requested: [] as string[],
  telemetryDown: false,
}));

vi.mock("@/api/httpClient", () => ({
  apiOrigin: () => "",
  requestJson: async (url: string, init: RequestInit) => {
    if (url.endsWith("/requeue-receipts")) {
      const { apply } = JSON.parse(String(init.body)) as { apply: boolean };
      api.receipts.push({ apply });
      return {
        ok: true,
        receipts: {
          dryRun: !apply,
          sinceDays: 45,
          found: 3,
          tooOld: 2,
          byBrand: [
            { brand: "Liquid Death", count: 2 },
            { brand: "Torch", count: 1 },
          ],
          requeued: apply ? 3 : 0,
        },
      };
    }
    api.requested.push(url);
    if (api.telemetryDown) throw new Error("down");
    return { ok: true, telemetry: api.telemetry, chatQuality: api.chatQuality };
  },
  postGql: async (query: string) =>
    query.includes("SystemHealth") ? { systemHealth: api.health } : Promise.reject(new Error("off")),
}));
vi.mock("@/layout/Layout", () => ({
  default: ({ children }: { children: ReactNode }) => <main>{children}</main>,
}));
vi.mock("@/shared/SparkPageHeader", () => ({ default: () => null }));
vi.mock("@/components/pages/clients/adminOpsClient", () => ({
  fetchSystemOpsSummary: async () => null,
}));
vi.mock("@/motion/LeafTabs", () => ({
  default: ({
    options,
    onChange,
  }: {
    options: { key: string; label: string; count?: number | null }[];
    onChange: (key: string) => void;
  }) =>
    options.map((o) => (
      <button key={o.key} onClick={() => onChange(o.key)}>
        {o.label}
        {o.count != null ? ` ${o.count}` : ""}
      </button>
    )),
}));

import AdminAiSpendCard from "./AdminAiSpendCard";
import SparkSystemHealth from "@/components/pages/system-health/SparkSystemHealth";
import { aiRowLabel } from "./adminAiTelemetryClient";

/** Just enough of a page for React to render, run effects and take a click. */
class FakeNode {
  parentNode: FakeNode | null = null;
  childNodes: FakeNode[] = [];
  nodeValue: string | null = null;
  namespaceURI = "http://www.w3.org/1999/xhtml";
  attributes: Record<string, string> = {};
  style: Record<string, unknown> = { setProperty: () => {} };
  listeners: { type: string; capture: boolean; fn: (event: unknown) => void }[] = [];
  nodeType: number;
  nodeName: string;
  ownerDocument: unknown;
  constructor(nodeType: number, nodeName: string, ownerDocument: unknown) {
    this.nodeType = nodeType;
    this.nodeName = nodeName;
    this.ownerDocument = ownerDocument;
  }
  get tagName() {
    return this.nodeName;
  }
  get firstChild() {
    return this.childNodes[0] ?? null;
  }
  get lastChild() {
    return this.childNodes[this.childNodes.length - 1] ?? null;
  }
  get nextSibling(): FakeNode | null {
    const siblings = this.parentNode?.childNodes ?? [];
    return siblings[siblings.indexOf(this) + 1] ?? null;
  }
  get textContent(): string {
    return this.nodeValue ?? this.childNodes.map((c) => c.textContent).join("");
  }
  set textContent(text: string) {
    this.childNodes = [];
    if (text) {
      const child = new FakeNode(3, "#text", this.ownerDocument);
      child.nodeValue = text;
      this.appendChild(child);
    }
  }
  appendChild(child: FakeNode) {
    return this.insertBefore(child, null);
  }
  insertBefore(child: FakeNode, before: FakeNode | null) {
    child.parentNode?.removeChild(child);
    const at = before ? this.childNodes.indexOf(before) : this.childNodes.length;
    this.childNodes.splice(at, 0, child);
    child.parentNode = this;
    return child;
  }
  removeChild(child: FakeNode) {
    this.childNodes.splice(this.childNodes.indexOf(child), 1);
    child.parentNode = null;
    return child;
  }
  setAttribute(name: string, value: string) {
    this.attributes[name] = String(value);
  }
  removeAttribute(name: string) {
    delete this.attributes[name];
  }
  addEventListener(type: string, fn: (event: unknown) => void, options?: unknown) {
    this.listeners.push({ type, fn, capture: options === true });
  }
  removeEventListener() {}
  find(tag: string, text: string): FakeNode | null {
    if (this.nodeName === tag && this.textContent.includes(text)) return this;
    for (const child of this.childNodes) {
      const hit = child.find(tag, text);
      if (hit) return hit;
    }
    return null;
  }
}

let host: FakeNode;
let root: Root | null = null;

beforeEach(() => {
  const doc: Record<string, unknown> = {
    nodeType: 9,
    addEventListener: () => {},
    removeEventListener: () => {},
    activeElement: null,
  };
  doc.createElement = (tag: string) => new FakeNode(1, tag.toUpperCase(), doc);
  doc.createElementNS = (_ns: string, tag: string) => new FakeNode(1, tag, doc);
  doc.createTextNode = (text: string) => {
    const node = new FakeNode(3, "#text", doc);
    node.nodeValue = text;
    return node;
  };
  const win = {
    document: doc,
    event: undefined,
    addEventListener: () => {},
    removeEventListener: () => {},
    HTMLIFrameElement: class {},
  };
  doc.defaultView = win;
  vi.stubGlobal("window", win);
  vi.stubGlobal("document", doc);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  host = new FakeNode(1, "DIV", doc);
  api.telemetry = snapshot();
  api.chatQuality = null;
  api.health = null;
  api.receipts = [];
  api.requested = [];
  api.telemetryDown = false;
});

afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  vi.unstubAllGlobals();
});

async function show(ui: ReactElement): Promise<void> {
  root = createRoot(host as unknown as Element);
  await act(async () => root?.render(ui));
}

async function click(text: string): Promise<void> {
  const target = host.find("BUTTON", text);
  if (!target) throw new Error(`No button says "${text}"`);
  const event = {
    type: "click",
    target,
    bubbles: true,
    cancelable: true,
    button: 0,
    timeStamp: Date.now(),
    preventDefault: () => {},
    stopPropagation: () => {},
  };
  await act(async () => {
    for (const listener of host.listeners) {
      if (listener.type === "click") listener.fn(event);
    }
  });
}

const row = (key: string, spendUsd: number, calls = 4) => ({
  key,
  calls,
  errors: 0,
  fallbacks: 0,
  inputTokens: 1000,
  cachedTokens: 0,
  outputTokens: 200,
  cacheHitRatePct: 0,
  spendUsd,
});

/** What the new back end sends. */
function snapshot(over: Record<string, unknown> = {}) {
  return {
    windowHours: 168,
    calls: 10,
    errors: 1,
    fallbacks: 2,
    claudeTakeovers: 2,
    flexCalls: 0,
    flexFallbacks: 0,
    flexSharePct: 0,
    inputTokens: 1000,
    cachedTokens: 0,
    outputTokens: 200,
    reasoningTokens: 0,
    cacheHitRatePct: 0,
    avgLatencyMs: 900,
    windowSpendUsd: 7.5,
    dailySpendUsd: 2,
    dailyWarnUsd: 5,
    dailyCapUsd: 10,
    warnExceeded: false,
    capExceeded: false,
    recordedCalls: 10,
    unrecordedCalls: 0,
    unrecordedSpendUsd: 0,
    promptCacheRetention: "24h",
    storeDisabled: true,
    providers: {
      openaiConfigured: true,
      anthropicConfigured: true,
      proseProvider: "openai",
      askSparkProvider: "openai",
      failoverEnabled: true,
    },
    byFeature: [row("receipt_reading", 5), row("ask_spark", 2.5, 6)],
    byModel: [row("gpt-6.1-terra", 7.5, 10)],
    byProvider: [row("openai", 7), row("anthropic", 0.5, 6)],
    byTenant: [row("7:Liquid Death", 6), row("platform", 1.5, 6)],
    ...over,
  };
}

/** What both back ends send after a restart: a total, and nothing behind it. */
const NOTHING_SAVED = {
  windowSpendUsd: 3.2,
  calls: 40,
  errors: 0,
  fallbacks: 0,
  claudeTakeovers: 0,
  inputTokens: 0,
  outputTokens: 0,
  avgLatencyMs: 0,
  recordedCalls: 0,
  unrecordedCalls: 40,
  unrecordedSpendUsd: 3.2,
  byFeature: [],
  byModel: [],
  byProvider: [],
  byTenant: [],
};

const card = (
  <MemoryRouter>
    <AdminAiSpendCard />
  </MemoryRouter>
);
const healthPage = (
  <MemoryRouter initialEntries={["/system-health?tab=ai"]}>
    <SparkSystemHealth />
  </MemoryRouter>
);

describe("Settings AI card", () => {
  it("splits the cost by feature, model, provider and brand in plain names", async () => {
    await show(card);
    expect(host.textContent).toContain("Receipt reading");
    expect(host.textContent).not.toContain("receipt_reading");
    expect(host.textContent).toContain("Ask Spark60%$2.50");
    expect(host.textContent).toContain("Claude took over 2 times");

    await click("Provider");
    expect(host.textContent).toContain("OpenAI40%$7.00");
    expect(host.textContent).toContain("Claude60%$0.50");

    await click("Brand");
    expect(host.textContent).toContain("Liquid Death");
    expect(host.textContent).not.toContain("7:Liquid Death");
    expect(host.textContent).toContain("No brand recorded");
  });

  it("says not recorded instead of 0 when only the total was saved", async () => {
    api.telemetry = snapshot(NOTHING_SAVED);
    await show(card);
    expect(host.textContent).toContain("7d est. spend$3.20");
    expect(host.textContent).toContain("Tokens not recorded");
    expect(host.textContent).toContain("Not recorded for the last 7d.");
    expect(host.textContent).toContain("Claude taking over: not recorded");
    expect(host.textContent).toContain("40 calls ($3.20) were saved without these details");
    expect(host.textContent).not.toContain("0 / 0");
    expect(host.textContent).not.toContain("Feature (0)");
  });

  it("does the same with the back end that is live today", async () => {
    const old: Record<string, unknown> = snapshot({ ...NOTHING_SAVED, dailyCapUsd: 50 });
    for (const key of [
      "claudeTakeovers", "dailyWarnUsd", "warnExceeded", "recordedCalls",
      "unrecordedCalls", "unrecordedSpendUsd", "byProvider",
    ]) {
      delete old[key];
    }
    api.telemetry = old;
    await show(card);
    expect(host.textContent).toContain("Not recorded for the last 7d.");
    expect(host.textContent).toContain("40 calls were saved without these details");
    expect(host.textContent).toContain("of the $50.00 daily stop (4%).");
    expect(host.textContent).not.toContain("Warning at");
    expect(host.find("BUTTON", "Provider")).toBeNull();
  });

  it("shows the warning, then the stop", async () => {
    api.telemetry = snapshot({ dailySpendUsd: 6, warnExceeded: true });
    await show(card);
    expect(host.textContent).toContain("Daily warning reached, catch-up jobs are paused");
    expect(host.textContent).toContain(
      "Last 24 hours: $6.00 of the $10.00 daily stop (60%). Warning at $5.00.",
    );

    api.telemetry = snapshot({ dailySpendUsd: 11, warnExceeded: true, capExceeded: true });
    await click("30d");
    expect(host.textContent).toContain("Daily stop reached, AI is paused");
  });

  it("does not invent a stop when none is set", async () => {
    api.telemetry = snapshot({ dailyCapUsd: 0, dailyWarnUsd: 0 });
    await show(card);
    expect(host.textContent).toContain("No daily stop is set.");
    expect(host.textContent).not.toContain("$50");
  });

  it("does not present missing Ask Spark figures as zeros", async () => {
    api.chatQuality = {
      turnsTotal: 12, tokensRecorded: false, cacheHitPct: 0, avgReasoningTokens: 0,
      thumbsUp: null, thumbsDown: 3, unsupportedTurns: 0, topThumbsDownClusters: [],
    };
    await show(card);
    expect(host.textContent).toContain("Cache hitNot recorded");
    expect(host.textContent).toContain("Thumbs up: not recorded");
    expect(host.textContent).not.toContain("% helpful");
  });

  it("only checks receipts first, and puts them back on a second click", async () => {
    await show(card);
    expect(api.receipts).toEqual([]);

    await click("Check receipts");
    expect(api.receipts).toEqual([{ apply: false }]);
    expect(host.textContent).toContain(
      "3 receipts from the last 45 days: Liquid Death 2, Torch 1.",
    );
    expect(host.textContent).toContain("2 receipts on older recaps");

    await click("Put 3 receipts back in line");
    expect(api.receipts).toEqual([{ apply: false }, { apply: true }]);
    expect(host.textContent).toContain("3 receipts back in line.");
    expect(host.find("BUTTON", "back in line")).toBeNull();
  });
});

describe("System Health AI tab", () => {
  const health = (ai: Record<string, unknown>) => {
    const basics: Record<string, unknown> = { ...ai, windowHours: 24 };
    for (const key of ["byProvider", "recordedCalls", "unrecordedCalls", "dailyWarnUsd"]) {
      delete basics[key];
    }
    return {
      serverTime: "2026-12-21T12:00:00Z", gitSha: "abc", revision: "r1", databaseOk: true,
      errors24h: 0, errors7d: 0, distinctSignatures: 0, recentErrors: [], cronRuns: [],
      aiTelemetry: basics,
    };
  };

  it("loads the full split for the last 24 hours", async () => {
    api.health = health(snapshot());
    api.telemetry = snapshot({ windowHours: 24, dailySpendUsd: 6, warnExceeded: true });
    await show(healthPage);
    expect(api.requested).toEqual(["/api/admin/ai-telemetry?hours=24"]);
    expect(host.textContent).toContain("Receipt reading");
    expect(host.textContent).toContain("Daily warning reached, catch-up jobs are paused");
    await click("Provider 2");
    expect(host.textContent).toContain("OpenAI");
  });

  it("keeps the basics when the full split cannot load", async () => {
    api.health = health(snapshot());
    api.telemetryDown = true;
    await show(healthPage);
    expect(host.textContent).toContain("Receipt reading");
    expect(host.find("BUTTON", "Provider")).toBeNull();
  });

  it("says not recorded instead of 0", async () => {
    api.health = health(snapshot(NOTHING_SAVED));
    api.telemetry = snapshot({ ...NOTHING_SAVED, windowHours: 24 });
    await show(healthPage);
    expect(host.textContent).toContain("Cache hit rateNot recorded");
    expect(host.textContent).toContain("Fallbacks / errorsNot recorded");
    expect(host.textContent).toContain("Avg latencyNot recorded");
    expect(host.textContent).toContain("40 calls · tokens not recorded");
    expect(host.textContent).toContain("Not recorded for the last 24h.");
  });
});

it("names rows in plain words", () => {
  expect(aiRowLabel("feature", "recap_photo_tags")).toBe("Recap photo tags");
  expect(aiRowLabel("feature", "recap_qa")).toBe("Recap QA");
  expect(aiRowLabel("feature", "unknown")).toBe("Not labeled");
  expect(aiRowLabel("tenant", "12:")).toBe("Brand 12");
  expect(aiRowLabel("tenant", "Liquid Death")).toBe("Liquid Death");
  expect(aiRowLabel("model", "gpt-6.1-terra")).toBe("gpt-6.1-terra");
});
