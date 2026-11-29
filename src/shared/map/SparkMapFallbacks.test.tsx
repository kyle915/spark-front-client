import { act } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import TodayMapView from "@/components/pages/today/TodayMapView";
import CampaignReportView, {
  type CampaignReportData,
} from "@/reports/CampaignReportView";
import EditableLocationMap from "@/shared/EditableLocationMap";
import InteractiveMap from "@/shared/InteractiveMap";
import LocationMap from "@/shared/LocationMap";
import { dotPinSvg } from "@/shared/map/markerIcons";
import {
  getGoogleMapsApiKey,
  resetMapsAuthFailureForTesting,
} from "@/shared/map/SparkMapProvider";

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
  classList?: {
    add: () => void;
    remove: () => void;
    contains: () => boolean;
    toggle: () => void;
  };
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
      classList: {
        add: () => {},
        remove: () => {},
        contains: () => false,
        toggle: () => {},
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
          for (const item of items) {
            node.insertBefore(item, ref);
          }
          return child;
        }
        if (child.parentNode) {
          child.parentNode.removeChild(child);
        }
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

  g.window = winObj;
  g.document = docObj;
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

const SAMPLE_REPORT: CampaignReportData = {
  requestId: "req-1",
  brandName: "Solis Botanicals",
  title: "Q4 Texas Tasting Tour",
  dateRange: "Nov 1 – Nov 30, 2026",
  generatedAt: "2026-11-28T12:00:00Z",
  kpis: {
    events: 2,
    recaps: 2,
    consumersReached: 420,
    samplesDistributed: 310,
    productsSold: 84,
    cansSold: 60,
    packsSold: 24,
    totalEngagements: 420,
    firstTimeConsumers: 210,
    brandAwareConsumers: 90,
    willingToPurchase: 240,
  },
  events: [
    {
      id: "ev-1",
      name: "Central Market North Lamar",
      date: "2026-11-12",
      locationName: "Central Market",
      city: "Austin",
      state: "TX",
      coordinates: "30.3054, -97.7438",
      recapCount: 2,
    },
  ],
  photos: [],
  ambassadors: [],
  highlights: [],
};

describe("Google Maps unmocked fallbacks & helpers", () => {
  it("builds valid SVG dot pin markup with requested color and size", () => {
    const svg = dotPinSvg("#ef5a2a", 20);
    expect(svg).toContain('width="20"');
    expect(svg).toContain('height="20"');
    expect(svg).toContain('fill="#ef5a2a"');
  });

  it("returns undefined from getGoogleMapsApiKey when unset in test env", () => {
    expect(getGoogleMapsApiKey()).toBeUndefined();
  });

  it("renders TodayMapView fallback when apiKey is missing", () => {
    const html = renderToStaticMarkup(
      <TodayMapView
        apiKey={undefined}
        pins={[]}
        bas={[]}
        fitKey="k1"
        scope="s1"
        selectedUuid={null}
        focus={null}
        nameOf={(u) => u}
        onSelectPin={() => {}}
        onCloseCard={() => {}}
        onOpenEvent={() => {}}
      />,
    );
    expect(html).toContain(
      "The map is off: no Google Maps key is set for this build.",
    );
  });

  it("renders LocationMap invalid-coordinates fallback for missing or invalid coordinates", () => {
    const missingHtml = renderToStaticMarkup(<LocationMap coordinates={null} />);
    expect(missingHtml).toContain(
      "There are not enough coordinates to display this map.",
    );

    const outOfRangeHtml = renderToStaticMarkup(
      <LocationMap coordinates={[120, -97.74]} />,
    );
    expect(outOfRangeHtml).toContain(
      "There are not enough coordinates to display this map.",
    );
  });

  it("renders LocationMap !apiKey fallback with label, address, coordinates, and Google Maps link", () => {
    const html = renderToStaticMarkup(
      <LocationMap
        coordinates={[30.2672, -97.7431]}
        label="Whole Foods Market"
        address="525 N Lamar Blvd, Austin, TX"
        apiKey=""
      />,
    );
    expect(html).toContain("spark-map-print-hide");
    expect(html).toContain("Whole Foods Market");
    expect(html).toContain("525 N Lamar Blvd, Austin, TX");
    expect(html).toContain("30.26720, -97.74310");
    expect(html).toContain(
      "https://www.google.com/maps/dir/?api=1&amp;destination=30.2672,-97.7431",
    );
  });

  it("renders EditableLocationMap !apiKey fallback with search input, Clear button, and coordinate readout", () => {
    const withCoords = renderToStaticMarkup(
      <EditableLocationMap coordinates={[30.2672, -97.7431]} apiKey="" />,
    );
    expect(withCoords).toContain("Coordinates");
    expect(withCoords).toContain("Clear");
    expect(withCoords).toContain("Latitude: 30.267200, Longitude: -97.743100");
    expect(withCoords).toContain('placeholder="Search location"');

    const empty = renderToStaticMarkup(
      <EditableLocationMap coordinates={null} apiKey="" />,
    );
    expect(empty).not.toContain(">Clear<");
    expect(empty).toContain("Click on the map to set coordinates");
  });

  it("renders InteractiveMap !apiKey fallback and respects showSearch prop", () => {
    const withSearch = renderToStaticMarkup(
      <InteractiveMap center={[30.2672, -97.7431]} apiKey="" />,
    );
    expect(withSearch).toContain("30.26720, -97.74310");
    expect(withSearch).toContain('placeholder="Search location"');

    const withoutSearch = renderToStaticMarkup(
      <InteractiveMap
        center={{ lat: 30.2672, lng: -97.7431 }}
        showSearch={false}
        apiKey=""
      />,
    );
    expect(withoutSearch).toContain("30.26720, -97.74310");
    expect(withoutSearch).not.toContain('placeholder="Search location"');
  });

  it("renders CampaignReportView activation location list fallback when mapApiKey is absent", () => {
    const html = renderToStaticMarkup(
      <CampaignReportView report={SAMPLE_REPORT} mapApiKey="" />,
    );
    expect(html).toContain("Activation map");
    expect(html).toContain("Central Market North Lamar");
    expect(html).toContain("Central Market · Austin, TX");
  });

  describe("multi-map useMapsAuthFailure() registry", () => {
    let cleanupDom: (() => void) | null = null;

    afterEach(() => {
      resetMapsAuthFailureForTesting();
      cleanupDom?.();
      cleanupDom = null;
    });

    it("preserves remaining map auth-failure detection across out-of-order unmounts and forwards original handler", async () => {
      cleanupDom = installDomShim();
      const externalHandler = vi.fn();
      (window as unknown as { gm_authFailure?: () => void }).gm_authFailure =
        externalHandler;

      const hostA = document.createElement("div");
      const hostB = document.createElement("div");
      const rootA = createRoot(hostA);
      const rootB = createRoot(hostB);

      await act(async () => {
        rootA.render(
          <LocationMap coordinates={[30.2672, -97.7431]} apiKey="test-key" />,
        );
        rootB.render(
          <EditableLocationMap
            coordinates={[30.2672, -97.7431]}
            apiKey="test-key"
          />,
        );
      });

      expect(hostB.textContent).not.toContain("Google rejected this site");

      // Unmount earlier-mounted map A before map B
      await act(async () => {
        rootA.unmount();
      });

      expect(hostB.textContent).not.toContain("Google rejected this site");

      await act(async () => {
        (window as unknown as { gm_authFailure?: () => void }).gm_authFailure?.();
      });

      expect(externalHandler).toHaveBeenCalledTimes(1);
      expect(hostB.textContent).toContain("Google rejected this site");

      await act(async () => {
        rootB.unmount();
      });

      expect(
        (window as unknown as { gm_authFailure?: () => void }).gm_authFailure,
      ).toBe(externalHandler);
    });

    it("reports missing-key message when !resolvedApiKey even if another map hit gm_authFailure", async () => {
      cleanupDom = installDomShim();
      const hostKeyed = document.createElement("div");
      const hostMissing = document.createElement("div");
      const rootKeyed = createRoot(hostKeyed);
      const rootMissing = createRoot(hostMissing);

      await act(async () => {
        rootKeyed.render(
          <LocationMap coordinates={[30.2672, -97.7431]} apiKey="test-key" />,
        );
      });

      await act(async () => {
        (window as unknown as { gm_authFailure?: () => void }).gm_authFailure?.();
      });

      expect(hostKeyed.textContent).toContain("Google rejected this site");

      await act(async () => {
        rootMissing.render(
          <div>
            <LocationMap coordinates={[30.2672, -97.7431]} apiKey="" />
            <EditableLocationMap coordinates={[30.2672, -97.7431]} apiKey="" />
            <InteractiveMap center={[30.2672, -97.7431]} apiKey="" />
            <TodayMapView
              apiKey={undefined}
              pins={[]}
              bas={[]}
              fitKey="k1"
              scope="s1"
              selectedUuid={null}
              focus={null}
              nameOf={(u) => u}
              onSelectPin={() => {}}
              onCloseCard={() => {}}
              onOpenEvent={() => {}}
            />
          </div>,
        );
      });

      expect(hostMissing.textContent).toContain(
        "no Google Maps key is configured",
      );
      expect(hostMissing.textContent).toContain(
        "Map preview unavailable — use the search box to set coordinates.",
      );
      expect(hostMissing.textContent).toContain(
        "The map is off: no Google Maps key is set for this build.",
      );
      expect(hostMissing.textContent).not.toContain("Google rejected this site");

      await act(async () => {
        rootKeyed.unmount();
        rootMissing.unmount();
      });
    });
  });
});
