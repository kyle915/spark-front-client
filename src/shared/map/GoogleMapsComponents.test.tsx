import { act, createContext, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const fakeMap = {
  addListener: () => ({ remove: () => {} }),
  getZoom: () => captured.zoom,
  setZoom: vi.fn(),
  panTo: vi.fn(),
  moveCamera: () => {},
  fitBounds: () => {},
};

const captured = {
  apiProviderCalls: [] as Array<Record<string, unknown>>,
  mapCalls: [] as Array<Record<string, unknown>>,
  markerCalls: [] as Array<Record<string, unknown>>,
  infoWindowCalls: [] as Array<Record<string, unknown>>,
  currentMap: fakeMap as typeof fakeMap | null,
  zoom: 13,
  trailPoints: [
    {
      uuid: "p1",
      lat: 30.2672,
      lng: -97.7431,
      recordedAt: "2026-11-28T16:00:00Z",
      source: "clock_in",
    },
    {
      uuid: "p2",
      lat: 30.269,
      lng: -97.745,
      recordedAt: "2026-11-28T17:30:00Z",
      source: "ping",
    },
    {
      uuid: "p3",
      lat: 30.271,
      lng: -97.747,
      recordedAt: "2026-11-28T19:00:00Z",
      source: "clock_out",
    },
  ],
};

vi.mock("react-relay/hooks", () => ({
  useLazyLoadQuery: () => ({
    eventLocationTrail: captured.trailPoints,
  }),
}));

vi.mock("@vis.gl/react-google-maps", () => {
  const APIProviderContext = createContext<unknown>(null);
  const GoogleMapsContext = createContext<unknown>(null);

  return {
    APIProviderContext,
    GoogleMapsContext,
    APIProvider: ({
      children,
      ...props
    }: { children?: ReactNode } & Record<string, unknown>) => {
      captured.apiProviderCalls.push(props);
      return (
        <APIProviderContext.Provider
          value={{ mapInstances: { default: captured.currentMap } }}
        >
          <div data-mock="api-provider">{children}</div>
        </APIProviderContext.Provider>
      );
    },
    Map: ({
      children,
      ...props
    }: { children?: ReactNode } & Record<string, unknown>) => {
      captured.mapCalls.push(props);
      return (
        <GoogleMapsContext.Provider value={{ map: captured.currentMap }}>
          <div data-mock="gmap">{children}</div>
        </GoogleMapsContext.Provider>
      );
    },
    Marker: (props: Record<string, unknown>) => {
      captured.markerCalls.push(props);
      return <div data-mock="marker" />;
    },
    InfoWindow: ({
      children,
      ...props
    }: { children?: ReactNode } & Record<string, unknown>) => {
      captured.infoWindowCalls.push(props);
      return <div data-mock="info-window">{children}</div>;
    },
    Circle: () => <div data-mock="circle" />,
    useMap: () => captured.currentMap,
    useMapsLibrary: (name: string) => {
      if (name === "core") {
        return {
          Size: class Size {
            w: number;
            h: number;
            constructor(w: number, h: number) {
              this.w = w;
              this.h = h;
            }
          },
          Point: class Point {
            x: number;
            y: number;
            constructor(x: number, y: number) {
              this.x = x;
              this.y = y;
            }
          },
        };
      }
      if (name === "marker") {
        return {
          Marker: class MockMarker {
            addListener() {
              return { remove: () => {} };
            }
          },
        };
      }
      return {};
    },
  };
});

import ShiftReplayPanel from "@/requests/ShiftReplayPanel";
import TodayMapView from "@/components/pages/today/TodayMapView";
import CampaignActivationMap from "@/reports/CampaignActivationMap";
import type { CampaignReportData } from "@/reports/CampaignReportView";
import EditableLocationMap from "@/shared/EditableLocationMap";
import InteractiveMap from "@/shared/InteractiveMap";
import LocationMap from "@/shared/LocationMap";
import {
  SPARK_GOOGLE_MAPS_ATTRIBUTION_IDS,
  SPARK_GOOGLE_MAPS_LIBRARIES,
  SparkMapProvider,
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
    events: 1,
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

describe("Google Maps components with mocked @vis.gl/react-google-maps", () => {
  let cleanupDom: (() => void) | null = null;

  beforeEach(() => {
    captured.apiProviderCalls.length = 0;
    captured.mapCalls.length = 0;
    captured.markerCalls.length = 0;
    captured.infoWindowCalls.length = 0;
    captured.currentMap = fakeMap;
    captured.zoom = 13;
    fakeMap.panTo.mockClear();
    fakeMap.setZoom.mockClear();
  });

  afterEach(() => {
    resetMapsAuthFailureForTesting();
    vi.unstubAllEnvs();
    cleanupDom?.();
    cleanupDom = null;
  });

  it("avoids nesting APIProvider when SparkMapProvider is already inside one", () => {
    renderToStaticMarkup(
      <SparkMapProvider apiKey="test-key">
        <SparkMapProvider apiKey="test-key">
          <span>inner</span>
        </SparkMapProvider>
      </SparkMapProvider>,
    );
    expect(captured.apiProviderCalls).toHaveLength(1);
    expect(captured.apiProviderCalls[0]?.libraries).toBe(
      SPARK_GOOGLE_MAPS_LIBRARIES,
    );
  });

  it("passes internalUsageAttributionIds onto TodayMapView GMap when apiKey is set", () => {
    const html = renderToStaticMarkup(
      <TodayMapView
        apiKey="test-key"
        pins={[
          {
            uuid: "ev-1",
            name: "Whole Foods Lamar",
            place: "Whole Foods",
            brandName: "Solis",
            address: "525 N Lamar Blvd",
            timeLabel: "11:00 AM – 3:00 PM",
            startLabel: "11:00 AM",
            endLabel: "3:00 PM",
            startAt: null,
            endAt: null,
            position: { lat: 30.27, lng: -97.75 },
            positionSource: "event",
            hasBoard: true,
            assigned: [],
            status: "not_started",
          },
        ]}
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
    expect(html).toContain('data-mock="gmap"');
    expect(captured.mapCalls).toHaveLength(1);
    expect(captured.mapCalls[0]?.internalUsageAttributionIds).toEqual(
      SPARK_GOOGLE_MAPS_ATTRIBUTION_IDS,
    );
  });

  it("renders LocationMap via Google Maps with attribution ID and search control", () => {
    const html = renderToStaticMarkup(
      <LocationMap
        coordinates={[30.2672, -97.7431]}
        label="Whole Foods Market"
        address="525 N Lamar Blvd"
        apiKey="test-key"
      />,
    );
    expect(html).toContain('data-mock="gmap"');
    expect(html).toContain('data-mock="marker"');
    expect(html).toContain('placeholder="Search on map"');
    expect(captured.mapCalls[0]?.internalUsageAttributionIds).toEqual([
      "gmp_git_agentskills_v1",
    ]);
    expect(captured.mapCalls[0]?.defaultCenter).toEqual({
      lat: 30.2672,
      lng: -97.7431,
    });
  });

  it("renders EditableLocationMap with click-to-place, draggable marker, and attribution ID", () => {
    const onChange = vi.fn();
    const html = renderToStaticMarkup(
      <EditableLocationMap
        coordinates={[30.2672, -97.7431]}
        onChange={onChange}
        apiKey="test-key"
      />,
    );
    expect(html).toContain('data-mock="gmap"');
    expect(html).toContain("Clear");
    expect(captured.mapCalls[0]?.internalUsageAttributionIds).toEqual([
      "gmp_git_agentskills_v1",
    ]);

    const mapOnClick = captured.mapCalls[0]?.onClick as
      | ((e: { detail: { latLng: { lat: number; lng: number } | null } }) => void)
      | undefined;
    expect(mapOnClick).toBeTypeOf("function");
    mapOnClick?.({ detail: { latLng: { lat: 30.28, lng: -97.74 } } });
    expect(onChange).toHaveBeenCalledWith([30.28, -97.74]);

    expect(captured.markerCalls[0]?.draggable).toBe(true);
    const markerDragEnd = captured.markerCalls[0]?.onDragEnd as
      | ((e: { latLng: { lat: () => number; lng: () => number } | null }) => void)
      | undefined;
    markerDragEnd?.({ latLng: { lat: () => 30.29, lng: () => -97.73 } });
    expect(onChange).toHaveBeenCalledWith([30.29, -97.73]);
  });

  it("normalizes InteractiveMap tuple/object centers and fires onMapClick", () => {
    const onMapClick = vi.fn();
    renderToStaticMarkup(
      <InteractiveMap
        center={[30.2672, -97.7431]}
        onMapClick={onMapClick}
        apiKey="test-key"
      />,
    );
    expect(captured.mapCalls[0]?.defaultCenter).toEqual({
      lat: 30.2672,
      lng: -97.7431,
    });
    expect(captured.mapCalls[0]?.internalUsageAttributionIds).toEqual([
      "gmp_git_agentskills_v1",
    ]);
    const mapOnClick = captured.mapCalls[0]?.onClick as
      | ((e: { detail: { latLng: { lat: number; lng: number } | null } }) => void)
      | undefined;
    mapOnClick?.({ detail: { latLng: { lat: 31.1, lng: -96.2 } } });
    expect(onMapClick).toHaveBeenCalledWith(31.1, -96.2);
  });

  it("renders CampaignReportView ActivationMap with light Google Map styling and attribution ID", () => {
    const html = renderToStaticMarkup(
      <CampaignActivationMap events={SAMPLE_REPORT.events} apiKey="test-key" />,
    );
    expect(html).toContain('data-mock="gmap"');
    expect(captured.mapCalls[0]?.internalUsageAttributionIds).toEqual([
      "gmp_git_agentskills_v1",
    ]);
    expect(captured.mapCalls[0]?.gestureHandling).toBe("cooperative");
    expect(captured.mapCalls[0]?.scrollwheel).toBe(false);
    expect(captured.mapCalls[0]?.backgroundColor).toBe("#f1f1ee");
  });

  it("renders ShiftReplayPanel without mapId, with attribution ID, styles, and SvgMarker pins", () => {
    expect(renderToStaticMarkup(<ShiftReplayPanel eventUuid="ev-1" />)).toBe("");

    const html = renderToStaticMarkup(
      <ShiftReplayPanel eventUuid="ev-1" apiKey="test-replay-key" />,
    );
    expect(html).toContain('data-mock="gmap"');
    expect(html).toContain("3 pings on the ground");

    expect(captured.apiProviderCalls).toHaveLength(1);
    expect(captured.mapCalls).toHaveLength(1);
    expect(captured.mapCalls[0]).not.toHaveProperty("mapId");
    expect(captured.mapCalls[0]?.internalUsageAttributionIds).toEqual([
      "gmp_git_agentskills_v1",
    ]);
    expect(Array.isArray(captured.mapCalls[0]?.styles)).toBe(true);

    // 3 trail points => Clock-in, Clock-out, and 1 intermediate ping via SvgMarker -> Marker
    expect(captured.markerCalls).toHaveLength(3);
    const titles = captured.markerCalls.map((m) => m.title);
    expect(titles).toContain("Clock-in");
    expect(titles).toContain("Clock-out");
    for (const marker of captured.markerCalls) {
      const icon = marker.icon as { url?: string } | undefined;
      expect(icon?.url).toContain("data:image/svg+xml");
    }
  });

  it("falls back to SparkMapFallback in ShiftReplayPanel when gm_authFailure fires", async () => {
    cleanupDom = installDomShim();
    const host = document.createElement("div");
    const root = createRoot(host);

    await act(async () => {
      root.render(<ShiftReplayPanel eventUuid="ev-1" apiKey="test-replay-key" />);
    });
    expect(host.textContent).toContain("3 pings on the ground");

    await act(async () => {
      (window as unknown as { gm_authFailure?: () => void }).gm_authFailure?.();
    });
    expect(host.textContent).toContain("Google rejected this site");

    await act(async () => {
      root.unmount();
    });
  });

  it("pans InteractiveMap (PanToCenter) when center changes before useMap() resolves", async () => {
    cleanupDom = installDomShim();
    captured.currentMap = null;
    captured.zoom = 9;
    const host = document.createElement("div");
    const root = createRoot(host);

    // Initial mount while Maps SDK is still loading (map === null)
    await act(async () => {
      root.render(
        <InteractiveMap
          center={[40.7128, -74.006]}
          zoom={12}
          apiKey="test-key"
        />,
      );
    });
    expect(fakeMap.panTo).not.toHaveBeenCalled();

    // Geolocation updates center before map finishes loading
    await act(async () => {
      root.render(
        <InteractiveMap
          center={[30.2672, -97.7431]}
          zoom={12}
          apiKey="test-key"
        />,
      );
    });
    expect(fakeMap.panTo).not.toHaveBeenCalled();

    // Maps SDK finishes loading: useMap() transitions from null to fakeMap
    captured.currentMap = fakeMap;
    await act(async () => {
      root.render(
        <InteractiveMap
          center={[30.2672, -97.7431]}
          zoom={12}
          apiKey="test-key"
        />,
      );
    });
    expect(fakeMap.setZoom).toHaveBeenCalledWith(12);
    expect(fakeMap.panTo).toHaveBeenCalledTimes(1);
    expect(fakeMap.panTo).toHaveBeenCalledWith({ lat: 30.2672, lng: -97.7431 });

    // Subsequent update when map is already loaded also pans
    await act(async () => {
      root.render(
        <InteractiveMap
          center={[30.3054, -97.7438]}
          zoom={12}
          apiKey="test-key"
        />,
      );
    });
    expect(fakeMap.panTo).toHaveBeenCalledTimes(2);
    expect(fakeMap.panTo).toHaveBeenLastCalledWith({
      lat: 30.3054,
      lng: -97.7438,
    });

    await act(async () => {
      root.unmount();
    });
  });

  it("pans LocationMap and EditableLocationMap (PanToMarker) when coordinates change before useMap() resolves", async () => {
    cleanupDom = installDomShim();

    // 1. LocationMap
    captured.currentMap = null;
    captured.zoom = 10;
    const hostLoc = document.createElement("div");
    const rootLoc = createRoot(hostLoc);

    await act(async () => {
      rootLoc.render(
        <LocationMap coordinates={[40.7128, -74.006]} apiKey="test-key" />,
      );
    });
    await act(async () => {
      rootLoc.render(
        <LocationMap coordinates={[30.2672, -97.7431]} apiKey="test-key" />,
      );
    });
    expect(fakeMap.panTo).not.toHaveBeenCalled();

    captured.currentMap = fakeMap;
    await act(async () => {
      rootLoc.render(
        <LocationMap coordinates={[30.2672, -97.7431]} apiKey="test-key" />,
      );
    });
    expect(fakeMap.setZoom).toHaveBeenCalledWith(13);
    expect(fakeMap.panTo).toHaveBeenCalledWith({ lat: 30.2672, lng: -97.7431 });

    // 2. EditableLocationMap
    fakeMap.panTo.mockClear();
    fakeMap.setZoom.mockClear();
    captured.currentMap = null;
    const hostEdit = document.createElement("div");
    const rootEdit = createRoot(hostEdit);

    await act(async () => {
      rootEdit.render(
        <EditableLocationMap coordinates={null} apiKey="test-key" />,
      );
    });
    await act(async () => {
      rootEdit.render(
        <EditableLocationMap
          coordinates={[30.291, -97.739]}
          apiKey="test-key"
        />,
      );
    });
    expect(fakeMap.panTo).not.toHaveBeenCalled();

    captured.currentMap = fakeMap;
    await act(async () => {
      rootEdit.render(
        <EditableLocationMap
          coordinates={[30.291, -97.739]}
          apiKey="test-key"
        />,
      );
    });
    expect(fakeMap.setZoom).toHaveBeenCalledWith(13);
    expect(fakeMap.panTo).toHaveBeenCalledWith({ lat: 30.291, lng: -97.739 });

    await act(async () => {
      rootLoc.unmount();
      rootEdit.unmount();
    });
  });
});
