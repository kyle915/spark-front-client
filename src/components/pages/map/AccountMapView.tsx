/// <reference types="google.maps" />
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  APIProvider,
  Map as GMap,
  useMap,
  useMapsLibrary,
} from "@vis.gl/react-google-maps";
import {
  AlertTriangle,
  CalendarPlus,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Navigation,
  Star,
  X,
  ZoomIn,
} from "lucide-react";
import { LAYER_PRIORITY, useEscapeClose } from "@/hooks/useEscapeClose";
import useSparkRole from "@/hooks/useSparkRole";
import { MapCamera } from "@/shared/map/MapCamera";
import {
  FIT_PADDING,
  directionsUrl,
  fitTarget,
  US_DEFAULT,
  type LatLng,
} from "@/shared/map/mapFit";
import {
  COVERAGE_MARK,
  coveragePinSvg,
  hoveredCoveragePinSvg,
} from "@/shared/map/markerIcons";
import {
  SparkGoogleClusters,
  type SparkGoogleClusterClick,
} from "@/shared/map/SparkGoogleClusters";
import {
  SPARK_GOOGLE_MAPS_ATTRIBUTION_IDS,
  SPARK_GOOGLE_MAPS_LIBRARIES,
  useMapsAuthFailure,
} from "@/shared/map/SparkMapProvider";
import { SvgMarker } from "@/shared/map/SvgMarker";
import { useSparkMapStyle } from "@/shared/map/useSparkMapStyle";
import { CoverageLegend, CoverageMark } from "./AccountMapLegend";
import { prospectPinSvg } from "./accountMapPinSvg";
export { CoverageLegend, CoverageMark };
import type { Store } from "./accountStores";
import { isStoreKey, storeHref } from "@/lib/storeProfile";
import {
  extractRetailerBannerName,
  useBuyerPackStore,
} from "@/store/buyerPackStore";
import {
  computeMapPopoverPlacement,
  shouldDismissSwipeDown,
  type MapViewportBoundsLike,
} from "./storeMapPolish";
import {
  buildStreetViewStaticUrl,
  fetchPlaceIntel,
  fetchStorePinKpis,
  type OptimizedRoute,
  type PlaceIntel,
  type ProspectPin,
  type StorePinKpis,
} from "./accountMapIntelApi";
import { CanEdit } from "@/shared/ViewOnly";

const PIN_SIZE = 22;
const HOVER_SIZE = 30;
const SELECTED_SIZE = 32;
const STORE_ZOOM = 15;
const CARD_WIDTH = 320;

function stopBadgeSvg(stepNumber: number, size = 26): string {
  const half = size / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
    <circle cx="${half}" cy="${half}" r="${half - 1.5}" fill="#111827" stroke="#ffffff" stroke-width="2"/>
    <text x="${half}" y="${half + 4}" text-anchor="middle" fill="#ffffff" font-family="system-ui, sans-serif" font-size="11" font-weight="700">${stepNumber}</text>
  </svg>`;
}

function MapRoutePolyline({
  route,
  storesByKey,
}: {
  route: OptimizedRoute | null;
  storesByKey: Record<string, Store>;
}) {
  const map = useMap();
  const mapsLib = useMapsLibrary("maps");

  useEffect(() => {
    if (!map || !mapsLib || !route?.ok || route.path.length < 2) return;
    const poly = new mapsLib.Polyline({
      path: route.path.map((p) => ({ lat: p.lat, lng: p.lng })),
      geodesic: true,
      strokeColor: "#111827",
      strokeOpacity: 0.88,
      strokeWeight: 3.5,
      map,
    });
    return () => {
      poly.setMap(null);
    };
  }, [map, mapsLib, route]);

  if (!route?.ok) return null;
  return (
    <>
      {route.orderedKeys.map((key, idx) => {
        const s = storesByKey[key];
        if (!s?.position) return null;
        return (
          <SvgMarker
            key={`route-step-${key}`}
            position={s.position}
            svg={stopBadgeSvg(idx + 1, 26)}
            size={26}
            zIndex={90000 + idx}
            title={`Stop ${idx + 1}: ${s.name}`}
          />
        );
      })}
    </>
  );
}

/**
 * 60fps DOM-direct coordinate projector for the desktop `.spark-card` popover.
 * Uses `google.maps.OverlayView` projection inside `draw()` so panning and
 * zooming reposition the card via `translate3d` with zero React re-renders.
 */
function MapOverlayAnchor({
  position,
  cardRef,
  arrowRef,
}: {
  position: LatLng | null;
  cardRef: React.RefObject<HTMLDivElement | null>;
  arrowRef: React.RefObject<HTMLSpanElement | null>;
}) {
  const map = useMap();
  const mapsLib = useMapsLibrary("maps");
  const posRef = useRef(position);
  posRef.current = position;

  useEffect(() => {
    if (!position || !map || !mapsLib || typeof mapsLib.OverlayView !== "function") {
      const el = cardRef.current;
      if (el) {
        el.style.transform = "translate3d(16px, 16px, 0)";
        el.style.opacity = position ? "1" : "0";
      }
      return;
    }

    const activeMap = map;

    class AnchorOverlay extends mapsLib.OverlayView {
      onAdd() {}
      draw() {
        const target = posRef.current;
        const cardEl = cardRef.current;
        if (!target || !cardEl) return;
        const proj = this.getProjection();
        if (!proj) return;
        const mapDiv = activeMap.getDiv?.();
        const cw = mapDiv?.clientWidth || 680;
        const ch = mapDiv?.clientHeight || 520;
        const pt = proj.fromLatLngToContainerPixel(
          new google.maps.LatLng(target.lat, target.lng),
        );
        if (!pt) return;
        const cardW = cardEl.offsetWidth || CARD_WIDTH;
        const cardH = cardEl.offsetHeight || 260;
        const p = computeMapPopoverPlacement({
          pinX: pt.x,
          pinY: pt.y,
          containerWidth: cw,
          containerHeight: ch,
          cardWidth: cardW,
          cardHeight: cardH,
        });
        cardEl.style.transform = `translate3d(${p.left}px, ${p.top}px, 0)`;
        cardEl.style.opacity = p.visible ? "1" : "0";
        cardEl.style.pointerEvents = p.visible ? "auto" : "none";
        cardEl.dataset.placement = p.placement;

        const arrowEl = arrowRef.current;
        if (arrowEl) {
          arrowEl.style.left = `${p.arrowOffsetX - 6}px`;
          if (p.placement === "above") {
            arrowEl.style.bottom = "-6px";
            arrowEl.style.top = "auto";
            arrowEl.style.borderTop = "none";
            arrowEl.style.borderLeft = "none";
            arrowEl.style.borderRight = "1px solid var(--spark-border)";
            arrowEl.style.borderBottom = "1px solid var(--spark-border)";
          } else {
            arrowEl.style.top = "-6px";
            arrowEl.style.bottom = "auto";
            arrowEl.style.borderBottom = "none";
            arrowEl.style.borderRight = "none";
            arrowEl.style.borderLeft = "1px solid var(--spark-border)";
            arrowEl.style.borderTop = "1px solid var(--spark-border)";
          }
        }
      }
      onRemove() {}
    }

    const overlay = new AnchorOverlay();
    overlay.setMap(map);

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined" && cardRef.current) {
      ro = new ResizeObserver(() => {
        overlay.draw();
      });
      ro.observe(cardRef.current);
    }

    const boundsListener = map.addListener("bounds_changed", () => {
      overlay.draw();
    });
    const idleListener = map.addListener("idle", () => {
      overlay.draw();
    });

    // Trigger an immediate projection pass when selected pin changes.
    overlay.draw();

    return () => {
      ro?.disconnect();
      boundsListener.remove();
      idleListener.remove();
      overlay.setMap(null);
    };
  }, [map, mapsLib, position, cardRef, arrowRef]);

  return null;
}

/**
 * Reports viewport bounds from Google Maps `bounds_changed` and `idle` events
 * after a genuine user drag or zoom gesture — single source of truth without
 * DOM anchor scraping or MutationObserver feedback loops.
 */
function MapViewportIdleTracker({
  scope,
  focusN,
  resetNonce = 0,
  onUserViewportChange,
}: {
  scope: string;
  focusN: number;
  resetNonce?: number;
  onUserViewportChange?: (bounds: MapViewportBoundsLike) => void;
}) {
  const map = useMap();
  const callbackRef = useRef(onUserViewportChange);
  callbackRef.current = onUserViewportChange;
  const programmaticRef = useRef(true);
  const userGestureRef = useRef(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    programmaticRef.current = true;
    userGestureRef.current = false;
    if (timerRef.current != null) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      programmaticRef.current = false;
      timerRef.current = null;
    }, 900);
    return () => {
      if (timerRef.current != null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [scope, focusN, resetNonce]);

  useEffect(() => {
    if (!map) return;
    const emitBounds = () => {
      const b = map.getBounds?.();
      const ne = b?.getNorthEast?.();
      const sw = b?.getSouthWest?.();
      if (!ne || !sw) return;
      callbackRef.current?.({
        north: ne.lat(),
        south: sw.lat(),
        east: ne.lng(),
        west: sw.lng(),
      });
    };
    const listeners = [
      map.addListener("dragstart", () => {
        programmaticRef.current = false;
        userGestureRef.current = true;
      }),
      map.addListener("zoom_changed", () => {
        if (!programmaticRef.current) {
          userGestureRef.current = true;
        }
      }),
      map.addListener("bounds_changed", () => {
        if (programmaticRef.current || !userGestureRef.current) return;
        emitBounds();
      }),
      map.addListener("idle", () => {
        if (programmaticRef.current) {
          programmaticRef.current = false;
          return;
        }
        if (!userGestureRef.current) return;
        userGestureRef.current = false;
        emitBounds();
      }),
    ];
    return () => {
      for (const l of listeners) l.remove();
    };
  }, [map]);

  return null;
}

function healthPinSvg(tone: "healthy" | "overdue" | "signal" | "unvisited", size = 22): string {
  const half = size / 2;
  const r = half - 2;
  const fill =
    tone === "healthy"
      ? "#2b4c08"
      : tone === "signal"
        ? "#c2410c"
        : tone === "overdue"
          ? "#b45309"
          : "#6b7280";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
    <circle cx="${half}" cy="${half}" r="${r}" fill="${fill}" stroke="#ffffff" stroke-width="2"/>
  </svg>`;
}

function formatDay(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

function StoreCardBody({
  store,
  tenantId,
  isClient,
  apiKey,
  pinIndex,
  totalPins,
  onStepPin,
  onClose,
  onOpenProfile,
  onSchedule,
  onOnlyRetailer,
  compact = false,
}: {
  store: Store;
  tenantId: string | null;
  isClient: boolean;
  apiKey: string | undefined;
  pinIndex: number;
  totalPins: number;
  onStepPin?: (delta: -1 | 1) => void;
  onClose: () => void;
  onOpenProfile?: (store: Store) => void;
  onSchedule?: (store: Store) => void;
  onOnlyRetailer: (name: string) => void;
  compact?: boolean;
}) {
  const [intel, setIntel] = useState<PlaceIntel | null>(null);
  const [kpis, setKpis] = useState<StorePinKpis | null>(null);
  const [loadingIntel, setLoadingIntel] = useState(false);
  const [svHidden, setSvHidden] = useState(false);

  useEffect(() => {
    let active = true;
    setIntel(null);
    setKpis(null);
    setSvHidden(false);
    if (tenantId && isStoreKey(store.key) && (store.visitCount > 0 || store.planned)) {
      fetchStorePinKpis({ tenantId, storeKey: store.key, isClient }).then((res) => {
        if (active && res) setKpis(res);
      });
    }
    if (!store.position) return () => { active = false; };
    setLoadingIntel(true);
    fetchPlaceIntel({
      tenantId,
      storeKey: store.key,
      name: store.name,
      address: store.address,
      lat: store.position.lat,
      lng: store.position.lng,
    })
      .then((res) => {
        if (active) setIntel(res);
      })
      .finally(() => {
        if (active) setLoadingIntel(false);
      });
    return () => {
      active = false;
    };
  }, [tenantId, isClient, store.key, store.name, store.address, store.position, store.visitCount, store.planned]);

  const lastVisit = formatDay(store.lastVisitDate);
  const svUrl =
    intel?.hasStreetView && store.position && !svHidden
      ? buildStreetViewStaticUrl({
          apiKey,
          lat: store.position.lat,
          lng: store.position.lng,
          panoId: intel.streetViewPanoId,
          heading: intel.streetViewHeading,
        })
      : null;

  const isClosedPermanently = intel?.businessStatus === "CLOSED_PERMANENTLY";
  const isClosedTemporarily = intel?.businessStatus === "CLOSED_TEMPORARILY";
  const visitsValue = kpis ? kpis.visits : store.visitCount;
  const sampledValue =
    kpis != null
      ? kpis.consumers.toLocaleString("en-US")
      : store.visitCount > 0
        ? "—"
        : "0";
  const conversionValue =
    kpis?.conversion != null ? `${kpis.conversion.toFixed(1)}%` : "—";
  const directHref = storeHref(store.key);

  return (
    <div className="overflow-hidden rounded-[inherit]">
      {svUrl && !compact ? (
        <div
          className="relative w-full h-[108px] overflow-hidden"
          style={{
            background: "var(--spark-surface-2)",
            borderBottom: "1px solid var(--spark-border)",
          }}
        >
          <img
            src={svUrl}
            alt={`${store.name} storefront`}
            className="w-full h-full object-cover block"
            loading="lazy"
            onError={() => setSvHidden(true)}
          />
          <div
            aria-hidden
            className="pointer-events-none absolute inset-x-0 bottom-0 h-12"
            style={{
              background:
                "linear-gradient(to top, rgba(12, 14, 12, 0.72), rgba(12, 14, 12, 0))",
            }}
          />
          {intel && (intel.openNow != null || intel.rating != null) ? (
            <div className="absolute bottom-2 left-3 right-3 flex items-center justify-between gap-2 text-xs font-semibold">
              {intel.openNow != null ? (
                <span
                  className="px-2 py-0.5 rounded-full"
                  style={{
                    background: "rgba(12, 14, 12, 0.76)",
                    color: intel.openNow ? "#86efac" : "#fca5a5",
                    backdropFilter: "blur(6px)",
                  }}
                >
                  {intel.openNow ? "Open now" : "Closed now"}
                </span>
              ) : (
                <span />
              )}
              {intel.rating != null ? (
                <span
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full tab-num"
                  style={{
                    background: "rgba(12, 14, 12, 0.76)",
                    color: "#f8fafc",
                    backdropFilter: "blur(6px)",
                  }}
                >
                  <Star size={10.5} strokeWidth={2.2} fill="currentColor" />
                  {intel.rating.toFixed(1)}
                  {intel.userRatingCount != null
                    ? ` (${intel.userRatingCount.toLocaleString("en-US")})`
                    : ""}
                </span>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}

      <div className="p-3.5 space-y-2.5 text-xs" style={{ color: "var(--spark-text)" }}>
        {/* Header + [ / ] pin stepper + close */}
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <h4 className="font-bold text-sm leading-snug truncate m-0">
              {store.name}
            </h4>
            <p
              className="text-xs truncate mt-0.5"
              style={{ color: "var(--spark-text-meta)" }}
            >
              {store.address || store.market || "Store location"}
            </p>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {onStepPin && totalPins > 1 ? (
              <div
                className="inline-flex items-center rounded-lg overflow-hidden"
                style={{
                  border: "1px solid var(--spark-border)",
                  background: "var(--spark-surface-2)",
                }}
                title="Step pins with [ and ] keys"
              >
                <button
                  type="button"
                  onClick={() => onStepPin(-1)}
                  aria-label="Previous store pin"
                  className="p-1 hover:opacity-80 cursor-pointer transition"
                  style={{ color: "var(--spark-text-secondary)" }}
                >
                  <ChevronLeft size={13} strokeWidth={2} />
                </button>
                <span
                  className="px-1.5 text-xs font-medium tab-num select-none"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  {pinIndex >= 0 ? pinIndex + 1 : 1}/{totalPins}
                </span>
                <button
                  type="button"
                  onClick={() => onStepPin(1)}
                  aria-label="Next store pin"
                  className="p-1 hover:opacity-80 cursor-pointer transition"
                  style={{ color: "var(--spark-text-secondary)" }}
                >
                  <ChevronRight size={13} strokeWidth={2} />
                </button>
              </div>
            ) : null}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close store card"
              className="p-1 rounded-lg hover:opacity-80 cursor-pointer transition"
              style={{
                color: "var(--spark-text-meta)",
                background: "var(--spark-surface-2)",
                border: "1px solid var(--spark-border)",
              }}
            >
              <X size={13} strokeWidth={2} />
            </button>
          </div>
        </div>

        {isClosedPermanently || isClosedTemporarily ? (
          <div
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold"
            style={{
              background: "rgba(220, 38, 38, 0.1)",
              border: "1px solid rgba(220, 38, 38, 0.28)",
              color: "var(--spark-text)",
            }}
          >
            <AlertTriangle size={12.5} strokeWidth={2} className="shrink-0" />
            <span>
              {isClosedPermanently
                ? "Listed as permanently closed on Google Maps"
                : "Listed as temporarily closed on Google Maps"}
            </span>
          </div>
        ) : null}

        {/* Coverage + Last Demo line */}
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <span className="inline-flex items-center gap-1.5 font-medium">
            <CoverageMark coverage={store.coverage} size={15} />
            <span>
              {COVERAGE_MARK[store.coverage].label}
              {store.planned ? " · Planned" : ""}
            </span>
          </span>
          <span className="text-xs tab-num" style={{ color: "var(--spark-text-meta)" }}>
            {lastVisit
              ? `Last demo ${lastVisit}`
              : store.source === "list"
                ? "Account roster"
                : "No demo filed yet"}
          </span>
        </div>

        {/* Tabular KPI readout */}
        <dl
          className="grid grid-cols-3 m-0 rounded-xl overflow-hidden"
          style={{
            background: "var(--spark-surface-2)",
            border: "1px solid var(--spark-border)",
          }}
        >
          <div className="px-2.5 py-2">
            <dt className="text-xs uppercase tracking-wider" style={{ color: "var(--spark-text-meta)" }}>
              Visits
            </dt>
            <dd className="m-0 mt-0.5 text-xs font-bold tab-num">
              {visitsValue.toLocaleString("en-US")}
            </dd>
          </div>
          <div
            className="px-2.5 py-2"
            style={{ borderLeft: "1px solid var(--spark-border)" }}
          >
            <dt className="text-xs uppercase tracking-wider" style={{ color: "var(--spark-text-meta)" }}>
              Sampled
            </dt>
            <dd className="m-0 mt-0.5 text-xs font-bold tab-num">{sampledValue}</dd>
          </div>
          <div
            className="px-2.5 py-2"
            style={{ borderLeft: "1px solid var(--spark-border)" }}
          >
            <dt className="text-xs uppercase tracking-wider" style={{ color: "var(--spark-text-meta)" }}>
              Conv.
            </dt>
            <dd className="m-0 mt-0.5 text-xs font-bold tab-num">{conversionValue}</dd>
          </div>
        </dl>

        {/* AI Recap Brief / Hours when available */}
        {!compact && intel?.aiBrief ? (
          <p
            className="px-2.5 py-2 rounded-lg text-xs leading-relaxed m-0"
            style={{
              background: "var(--spark-surface-2)",
              border: "1px solid var(--spark-border)",
              color: "var(--spark-text-secondary)",
            }}
          >
            {intel.aiBrief}
          </p>
        ) : !compact && loadingIntel ? (
          <div className="skeleton-block h-6 w-full rounded-lg" />
        ) : null}

        {/* Primary & Secondary CTAs */}
        <div className="grid grid-cols-2 gap-2 pt-0.5">
          {onOpenProfile ? (
            <button
              type="button"
              onClick={() => onOpenProfile(store)}
              className="spark-btn-ghost text-xs font-semibold py-2 px-3 rounded-xl text-center cursor-pointer active:scale-[0.98] transition"
            >
              Store profile
            </button>
          ) : directHref ? (
            <a
              href={directHref}
              className="spark-btn-ghost text-xs font-semibold py-2 px-3 rounded-xl text-center no-underline active:scale-[0.98] transition"
            >
              Store profile
            </a>
          ) : (
            <button
              type="button"
              onClick={() => onOnlyRetailer(store.name)}
              className="spark-btn-ghost text-xs font-semibold py-2 px-3 rounded-xl text-center cursor-pointer active:scale-[0.98] transition"
            >
              Same retailer
            </button>
          )}
          <CanEdit>
          <button
            type="button"
            onClick={() => onSchedule?.(store)}
            className="text-xs font-semibold py-2 px-3 rounded-xl text-center cursor-pointer active:scale-[0.98] transition"
            style={{
              background: "var(--spark-lime)",
              color: "var(--spark-on-accent)",
              border: "1px solid var(--spark-lime)",
            }}
          >
            Schedule visit
          </button>
          </CanEdit>
        </div>

        {/* Footer utility links */}
        <div
          className="flex items-center justify-between gap-2 pt-1 text-xs flex-wrap"
          style={{ color: "var(--spark-text-meta)" }}
        >
          <div className="inline-flex items-center gap-3">
            {store.position ? (
              <a
                href={directionsUrl(store.position)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 hover:underline"
                style={{ color: "var(--spark-text-secondary)" }}
              >
                <Navigation size={11} strokeWidth={1.9} />
                Directions
              </a>
            ) : null}
            {!store.unnamed && extractRetailerBannerName(store.name) ? (
              <CanEdit>
              <button
                type="button"
                onClick={() =>
                  useBuyerPackStore.getState().openBuyerPack({
                    retailer: extractRetailerBannerName(store.name),
                    market: store.state || "",
                    tenantId,
                    autoGenerate: true,
                  })
                }
                className="inline-flex items-center gap-1 hover:underline bg-transparent border-0 p-0 cursor-pointer font-medium"
                style={{ color: "var(--spark-text-secondary)" }}
                title={`Build Buyer Pitch Pack for ${extractRetailerBannerName(store.name)}`}
              >
                Build Buyer Pack
              </button>
              </CanEdit>
            ) : null}
            {intel?.googleMapsUri ? (
              <a
                href={intel.googleMapsUri}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 hover:underline"
                style={{ color: "var(--spark-text-secondary)" }}
              >
                Google Maps
                <ExternalLink size={10.5} strokeWidth={1.9} />
              </a>
            ) : null}
          </div>
          {!store.unnamed ? (
            <button
              type="button"
              onClick={() => onOnlyRetailer(store.name)}
              className="underline cursor-pointer"
              style={{
                color: "var(--spark-text-secondary)",
                background: "none",
                border: 0,
                padding: 0,
              }}
            >
              Only this retailer
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function ProspectCardBody({
  prospect,
  onClose,
  onAddToRoster,
  onScheduleProspect,
  adding,
}: {
  prospect: ProspectPin;
  onClose: () => void;
  onAddToRoster?: (p: ProspectPin) => void;
  onScheduleProspect?: (p: ProspectPin) => void;
  adding?: boolean;
}) {
  return (
    <div className="p-3.5 space-y-2.5 text-xs" style={{ color: "var(--spark-text)" }}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p
            className="text-xs font-semibold uppercase tracking-wider"
            style={{ color: "var(--spark-text-meta)" }}
          >
            Unpitched door · {prospect.primaryType}
          </p>
          <h4 className="font-bold text-sm leading-snug truncate mt-0.5 m-0">
            {prospect.name}
          </h4>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close prospect card"
          className="p-1 rounded-lg hover:opacity-80 cursor-pointer"
          style={{
            color: "var(--spark-text-meta)",
            background: "var(--spark-surface-2)",
            border: "1px solid var(--spark-border)",
          }}
        >
          <X size={13} strokeWidth={2} />
        </button>
      </div>

      {prospect.address ? (
        <p className="text-xs m-0" style={{ color: "var(--spark-text-secondary)" }}>
          {prospect.address}
        </p>
      ) : null}

      {prospect.rating != null ? (
        <p className="inline-flex items-center gap-1 font-semibold tab-num m-0">
          <Star size={11.5} strokeWidth={2} fill="currentColor" />
          {prospect.rating.toFixed(1)}
          {prospect.userRatingCount != null
            ? ` (${prospect.userRatingCount.toLocaleString("en-US")} reviews)`
            : ""}
        </p>
      ) : null}

      <div className="flex flex-wrap items-center gap-2 pt-0.5">
        {onAddToRoster ? (
          <button
            type="button"
            disabled={adding}
            onClick={() => onAddToRoster(prospect)}
            className="spark-btn-ghost text-xs font-semibold py-1.5 px-3 rounded-xl cursor-pointer active:scale-[0.98] transition"
          >
            {adding ? "Adding…" : "+ Add to roster"}
          </button>
        ) : null}
        {onScheduleProspect ? (
          <button
            type="button"
            onClick={() => onScheduleProspect(prospect)}
            className="text-xs font-semibold py-1.5 px-3 rounded-xl cursor-pointer active:scale-[0.98] transition"
            style={{
              background: "var(--spark-lime)",
              color: "var(--spark-on-accent)",
              border: "1px solid var(--spark-lime)",
            }}
          >
            Schedule visit
          </button>
        ) : null}
        {prospect.googleMapsUri ? (
          <a
            href={prospect.googleMapsUri}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-xs hover:underline ml-auto"
            style={{ color: "var(--spark-text-secondary)" }}
          >
            Maps
            <ExternalLink size={10.5} strokeWidth={1.9} />
          </a>
        ) : null}
      </div>
    </div>
  );
}

function ClusterCardBody({
  stores,
  onClose,
  onZoomIn,
  onAddClusterToWave,
}: {
  stores: ReadonlyArray<Store>;
  onClose: () => void;
  onZoomIn: () => void;
  onAddClusterToWave?: (stores: ReadonlyArray<Store>) => void;
}) {
  const breakdown = useMemo(() => {
    let neverVisited = 0;
    let sampled = 0;
    let repeat = 0;
    let planned = 0;
    const markets = new Set<string>();
    for (const s of stores) {
      if (s.coverage === "never_visited") neverVisited += 1;
      else if (s.coverage === "sampled") sampled += 1;
      else if (s.coverage === "repeat") repeat += 1;
      if (s.planned) planned += 1;
      if (s.market) markets.add(s.market);
      else if (s.state) markets.add(s.state);
    }
    const topMarkets = Array.from(markets).slice(0, 2);
    const subtitle =
      topMarkets.length > 0
        ? `${topMarkets.join(" · ")}${markets.size > 2 ? ` +${markets.size - 2} more` : ""}`
        : "Grouped store pins";
    return {
      total: stores.length,
      neverVisited,
      sampled,
      repeat,
      planned,
      subtitle,
    };
  }, [stores]);

  return (
    <div
      data-testid="spark-map-cluster-card"
      className="p-3.5 space-y-2.5 text-xs"
      style={{ color: "var(--spark-text)" }}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <p
            className="text-xs font-semibold uppercase tracking-wider m-0"
            style={{ color: "var(--spark-text-meta)" }}
          >
            Cluster breakdown
          </p>
          <h4 className="font-bold text-sm leading-snug truncate mt-0.5 m-0 tab-num">
            {breakdown.total.toLocaleString("en-US")}{" "}
            {breakdown.total === 1 ? "store" : "stores"}
          </h4>
          <p
            className="text-xs truncate mt-0.5 m-0"
            style={{ color: "var(--spark-text-meta)" }}
          >
            {breakdown.subtitle}
            {breakdown.planned > 0 ? ` · ${breakdown.planned} planned` : ""}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close cluster card"
          className="p-1 rounded-lg hover:opacity-80 cursor-pointer transition"
          style={{
            color: "var(--spark-text-meta)",
            background: "var(--spark-surface-2)",
            border: "1px solid var(--spark-border)",
          }}
        >
          <X size={13} strokeWidth={2} />
        </button>
      </div>

      <dl
        className="grid grid-cols-3 m-0 rounded-xl overflow-hidden"
        style={{
          background: "var(--spark-surface-2)",
          border: "1px solid var(--spark-border)",
        }}
      >
        <div className="px-2.5 py-2">
          <dt
            className="flex items-center gap-1 text-xs font-medium"
            style={{ color: "var(--spark-text-meta)" }}
          >
            <CoverageMark coverage="never_visited" size={10} />
            <span className="truncate">Never</span>
          </dt>
          <dd className="m-0 mt-0.5 text-sm font-bold tab-num">
            {breakdown.neverVisited.toLocaleString("en-US")}
          </dd>
        </div>
        <div
          className="px-2.5 py-2"
          style={{ borderLeft: "1px solid var(--spark-border)" }}
        >
          <dt
            className="flex items-center gap-1 text-xs font-medium"
            style={{ color: "var(--spark-text-meta)" }}
          >
            <CoverageMark coverage="sampled" size={10} />
            <span className="truncate">Sampled</span>
          </dt>
          <dd className="m-0 mt-0.5 text-sm font-bold tab-num">
            {breakdown.sampled.toLocaleString("en-US")}
          </dd>
        </div>
        <div
          className="px-2.5 py-2"
          style={{ borderLeft: "1px solid var(--spark-border)" }}
        >
          <dt
            className="flex items-center gap-1 text-xs font-medium"
            style={{ color: "var(--spark-text-meta)" }}
          >
            <CoverageMark coverage="repeat" size={10} />
            <span className="truncate">Repeat</span>
          </dt>
          <dd className="m-0 mt-0.5 text-sm font-bold tab-num">
            {breakdown.repeat.toLocaleString("en-US")}
          </dd>
        </div>
      </dl>

      {breakdown.total > 50 ? (
        <p className="text-xs m-0" style={{ color: "var(--spark-text-meta)" }}>
          50-door wave batch cap applies when adding large clusters.
        </p>
      ) : null}

      <div className="grid grid-cols-2 gap-2 pt-0.5">
        <button
          type="button"
          onClick={() => {
            onClose();
            onZoomIn();
          }}
          className="spark-btn-ghost text-xs font-semibold py-2 px-2.5 rounded-xl inline-flex items-center justify-center gap-1.5 cursor-pointer active:scale-[0.98] transition"
        >
          <ZoomIn size={12.5} strokeWidth={1.9} aria-hidden="true" />
          <span>Zoom in</span>
        </button>
        {onAddClusterToWave ? (
          <button
            type="button"
            data-testid="cluster-add-to-wave-btn"
            onClick={() => {
              onAddClusterToWave(stores);
              onClose();
            }}
            className="text-xs font-semibold py-2 px-2.5 rounded-xl inline-flex items-center justify-center gap-1.5 cursor-pointer active:scale-[0.98] transition"
            style={{
              background: "var(--spark-lime)",
              color: "var(--spark-on-accent)",
              border: "1px solid var(--spark-lime)",
            }}
          >
            <CalendarPlus size={12.5} strokeWidth={1.9} aria-hidden="true" />
            <span>Add cluster to wave</span>
          </button>
        ) : null}
      </div>
    </div>
  );
}

function MobileBottomPinSheet({
  onDismiss,
  children,
}: {
  onDismiss: () => void;
  children: React.ReactNode;
}) {
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const touchStart = useRef<{ y: number; t: number } | null>(null);

  return (
    <div
      ref={sheetRef}
      role="dialog"
      aria-label="Selected store details"
      onTouchStart={(e) => {
        const y = e.touches[0]?.clientY;
        if (typeof y === "number") {
          touchStart.current = { y, t: performance.now() };
          if (sheetRef.current) sheetRef.current.style.transition = "none";
        }
      }}
      onTouchMove={(e) => {
        if (!touchStart.current || !sheetRef.current) return;
        const dy = Math.max(0, (e.touches[0]?.clientY ?? 0) - touchStart.current.y);
        sheetRef.current.style.transform = `translate3d(0, ${Math.round(dy)}px, 0)`;
      }}
      onTouchEnd={(e) => {
        if (!touchStart.current || !sheetRef.current) return;
        const endY = e.changedTouches[0]?.clientY ?? touchStart.current.y;
        const dy = endY - touchStart.current.y;
        const dt = Math.max(1, performance.now() - touchStart.current.t);
        touchStart.current = null;
        if (shouldDismissSwipeDown(dy, dy / dt)) {
          onDismiss();
          return;
        }
        sheetRef.current.style.transition =
          "transform 200ms cubic-bezier(0.22, 1, 0.36, 1)";
        sheetRef.current.style.transform = "translate3d(0, 0, 0)";
      }}
      className="md:hidden absolute bottom-2.5 left-2.5 right-2.5 z-20 spark-card shadow-2xl pointer-events-auto"
      style={{
        background: "var(--spark-surface)",
        border: "1px solid var(--spark-border)",
        boxShadow:
          "0 18px 42px rgba(10, 12, 10, 0.34), inset 0 1px 0 rgba(255, 255, 255, 0.06)",
      }}
    >
      <div className="pt-2 flex justify-center">
        <span
          aria-hidden
          className="block w-9 h-1 rounded-full"
          style={{ background: "rgba(var(--spark-ink-rgb), 0.18)" }}
        />
      </div>
      {children}
    </div>
  );
}

export default function AccountMapView({
  apiKey,
  tenantId = null,
  stores,
  fitKey,
  scope,
  selectedKey,
  hoveredKey = null,
  focus,
  onSelect,
  onHoverPin,
  onStepPin,
  onCloseCard,
  onOpenProfile,
  onSchedule,
  onOnlyRetailer,
  activeRoute = null,
  prospects = [],
  onAddProspectToRoster,
  onScheduleProspect,
  addingProspectId = null,
  pinColorMode = "status",
  signalKeys,
  overdueKeys,
  onUserViewportChange,
  onResetViewport,
  onAddClusterToWave,
}: {
  apiKey: string | undefined;
  tenantId?: string | null;
  /** The stores passing the filters; those without a position are skipped. */
  stores: ReadonlyArray<Store>;
  fitKey: string;
  scope: string;
  selectedKey: string | null;
  hoveredKey?: string | null;
  /** Bumped by a list click: pan to this store's pin. */
  focus: { key: string; n: number } | null;
  onSelect: (key: string) => void;
  onHoverPin?: (key: string | null) => void;
  onStepPin?: (delta: -1 | 1) => void;
  onCloseCard: () => void;
  onOpenProfile?: (store: Store) => void;
  onSchedule?: (store: Store) => void;
  onOnlyRetailer: (name: string) => void;
  activeRoute?: OptimizedRoute | null;
  prospects?: ReadonlyArray<ProspectPin>;
  onAddProspectToRoster?: (p: ProspectPin) => void;
  onScheduleProspect?: (p: ProspectPin) => void;
  addingProspectId?: string | null;
  pinColorMode?: "status" | "health";
  signalKeys?: ReadonlySet<string>;
  overdueKeys?: ReadonlySet<string>;
  onUserViewportChange?: (bounds: MapViewportBoundsLike) => void;
  onResetViewport?: () => void;
  onAddClusterToWave?: (stores: ReadonlyArray<Store>) => void;
}) {
  const { isClient } = useSparkRole();
  const mapStyle = useSparkMapStyle();
  const authFailed = useMapsAuthFailure();
  const [selectedProspectId, setSelectedProspectId] = useState<string | null>(null);
  const [selectedCluster, setSelectedCluster] = useState<{
    stores: Store[];
    position: LatLng;
    zoomIn: () => void;
  } | null>(null);
  const [resetNonce, setResetNonce] = useState(0);
  const desktopCardRef = useRef<HTMLDivElement | null>(null);
  const desktopArrowRef = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    setSelectedCluster(null);
  }, [scope, selectedKey]);

  const placed = useMemo(
    () => stores.filter((s): s is Store & { position: LatLng } => s.position !== null),
    [stores],
  );
  const storesByKey = useMemo(() => {
    const out: Record<string, Store> = {};
    for (const s of placed) out[s.key] = s;
    return out;
  }, [placed]);
  const pins = useMemo(
    () =>
      placed.map((s) => {
        let svg = coveragePinSvg(s.coverage, PIN_SIZE);
        let statusText = COVERAGE_MARK[s.coverage].label;
        if (pinColorMode === "health") {
          const isSignal = Boolean(signalKeys?.has(s.key));
          const isOverdue = Boolean(overdueKeys?.has(s.key));
          const tone = isSignal
            ? "signal"
            : isOverdue
              ? "overdue"
              : s.coverage === "never_visited"
                ? "unvisited"
                : "healthy";
          svg = healthPinSvg(tone, PIN_SIZE);
          statusText =
            tone === "signal"
              ? "OOS / Reorder signal"
              : tone === "overdue"
                ? "Overdue (>60d)"
                : tone === "unvisited"
                  ? "Unvisited door"
                  : "Active healthy door";
        }
        return {
          id: s.key,
          position: s.position,
          svg,
          size: PIN_SIZE,
          title: `${s.name}: ${statusText}`,
        };
      }),
    [placed, pinColorMode, signalKeys, overdueKeys],
  );
  const points = useMemo(() => placed.map((s) => s.position), [placed]);

  const selectedIndex = useMemo(
    () => (selectedKey ? placed.findIndex((s) => s.key === selectedKey) : -1),
    [placed, selectedKey],
  );
  const selected = selectedIndex >= 0 ? placed[selectedIndex] : null;
  const hoveredStore = useMemo(
    () =>
      hoveredKey && hoveredKey !== selectedKey
        ? placed.find((s) => s.key === hoveredKey) ?? null
        : null,
    [hoveredKey, placed, selectedKey],
  );
  const selectedProspect = useMemo(
    () => prospects.find((p) => p.placeId === selectedProspectId) ?? null,
    [prospects, selectedProspectId],
  );
  const activeLat = selected
    ? selected.position.lat
    : selectedProspect
      ? selectedProspect.lat
      : selectedCluster
        ? selectedCluster.position.lat
        : null;
  const activeLng = selected
    ? selected.position.lng
    : selectedProspect
      ? selectedProspect.lng
      : selectedCluster
        ? selectedCluster.position.lng
        : null;
  const activeAnchorPos = useMemo<LatLng | null>(
    () =>
      activeLat != null && activeLng != null
        ? { lat: activeLat, lng: activeLng }
        : null,
    [activeLat, activeLng],
  );

  const dismissActiveCard = useCallback(() => {
    if (selectedProspectId) setSelectedProspectId(null);
    if (selectedCluster) setSelectedCluster(null);
    if (selectedKey) onCloseCard();
  }, [onCloseCard, selectedCluster, selectedKey, selectedProspectId]);

  const handleClusterClick = useCallback(
    (cluster: SparkGoogleClusterClick) => {
      const matched = cluster.pinIds
        .map((id) => storesByKey[id])
        .filter((s): s is Store => Boolean(s));
      if (matched.length === 0) {
        cluster.zoomIn();
        return;
      }
      if (selectedKey) onCloseCard();
      setSelectedProspectId(null);
      setSelectedCluster({
        stores: matched,
        position: cluster.position,
        zoomIn: cluster.zoomIn,
      });
    },
    [onCloseCard, selectedKey, storesByKey],
  );

  useEscapeClose(
    Boolean(selected || selectedProspect || selectedCluster),
    dismissActiveCard,
    { priority: LAYER_PRIORITY.MENU },
  );

  if (!apiKey) {
    return (
      <div className="absolute inset-0 grid place-items-center px-6">
        <p className="text-sm" style={{ color: "var(--spark-text-meta)" }}>
          The map is off: no Google Maps key is set for this build.
        </p>
      </div>
    );
  }

  if (authFailed) {
    return (
      <div className="absolute inset-0 grid place-items-center px-6 text-center">
        <p className="text-sm max-w-sm" style={{ color: "var(--spark-text-meta)" }}>
          Google turned down this site&rsquo;s map key, so the map can&rsquo;t
          draw. The store list still works. An admin needs to allow this web
          address on the Maps key in Google Cloud.
        </p>
      </div>
    );
  }

  const initial = fitTarget(points);
  const focusStore = focus ? placed.find((s) => s.key === focus.key) : null;

  return (
    <APIProvider apiKey={apiKey} libraries={SPARK_GOOGLE_MAPS_LIBRARIES}>
      <div className="relative w-full h-full overflow-hidden">
        <GMap
          {...(initial.kind === "bounds"
            ? {
                defaultBounds: {
                  north: initial.north,
                  south: initial.south,
                  east: initial.east,
                  west: initial.west,
                  padding: FIT_PADDING,
                },
              }
            : {
                defaultCenter:
                  initial.kind === "single" ? initial.center : US_DEFAULT.center,
                defaultZoom:
                  initial.kind === "single" ? initial.zoom : US_DEFAULT.zoom,
              })}
          internalUsageAttributionIds={SPARK_GOOGLE_MAPS_ATTRIBUTION_IDS}
          styles={mapStyle.styles as never}
          backgroundColor={mapStyle.backgroundColor}
          gestureHandling="greedy"
          mapTypeControl={false}
          streetViewControl={false}
          zoomControl
          fullscreenControl
          clickableIcons={false}
          onClick={dismissActiveCard}
          style={{ width: "100%", height: "100%" }}
        >
          <SparkGoogleClusters
            pins={pins}
            onHover={onHoverPin}
            onSelect={(key) => {
              setSelectedProspectId(null);
              setSelectedCluster(null);
              onSelect(key);
            }}
            onClusterClick={handleClusterClick}
          />

          <MapRoutePolyline route={activeRoute} storesByKey={storesByKey} />

          {prospects.map((p) => (
            <SvgMarker
              key={`prospect-${p.placeId}`}
              position={{ lat: p.lat, lng: p.lng }}
              svg={prospectPinSvg(24)}
              size={24}
              zIndex={85000}
              title={`Unpitched: ${p.name}`}
              onClick={() => {
                onCloseCard();
                setSelectedCluster(null);
                setSelectedProspectId(p.placeId);
              }}
            />
          ))}

          {hoveredStore ? (
            <SvgMarker
              key={`hover-${hoveredStore.key}`}
              position={hoveredStore.position}
              svg={hoveredCoveragePinSvg(hoveredStore.coverage, HOVER_SIZE)}
              size={HOVER_SIZE}
              zIndex={95000}
              clickable={false}
              title={hoveredStore.name}
            />
          ) : null}

          {selected ? (
            <SvgMarker
              position={selected.position}
              svg={hoveredCoveragePinSvg(selected.coverage, SELECTED_SIZE)}
              size={SELECTED_SIZE}
              zIndex={100000}
              clickable={false}
              title={selected.name}
            />
          ) : null}

          <MapViewportIdleTracker
            scope={scope}
            focusN={focus?.n ?? 0}
            resetNonce={resetNonce}
            onUserViewportChange={onUserViewportChange}
          />

          <MapOverlayAnchor
            position={activeAnchorPos}
            cardRef={desktopCardRef}
            arrowRef={desktopArrowRef}
          />
        </GMap>

        {/* Desktop custom `.spark-card` map popover (replaces stock Google InfoWindow) */}
        {selected || selectedProspect || selectedCluster ? (
          <div
            ref={desktopCardRef}
            data-testid="spark-map-pin-card"
            onWheelCapture={(e) => e.stopPropagation()}
            className="hidden md:block absolute top-0 left-0 z-20 w-[320px] spark-card will-change-transform"
            style={{
              transform: "translate3d(16px, 16px, 0)",
              background: "var(--spark-surface)",
              border: "1px solid var(--spark-border)",
              boxShadow:
                "0 20px 44px rgba(10, 12, 10, 0.28), inset 0 1px 0 rgba(255, 255, 255, 0.06)",
            }}
          >
            {selected ? (
              <StoreCardBody
                key={`desktop-store-${selected.key}`}
                store={selected}
                tenantId={tenantId}
                isClient={isClient}
                apiKey={apiKey}
                pinIndex={selectedIndex}
                totalPins={placed.length}
                onStepPin={onStepPin}
                onClose={dismissActiveCard}
                onOpenProfile={onOpenProfile}
                onSchedule={onSchedule}
                onOnlyRetailer={onOnlyRetailer}
              />
            ) : selectedProspect ? (
              <ProspectCardBody
                key={`desktop-prospect-${selectedProspect.placeId}`}
                prospect={selectedProspect}
                onClose={dismissActiveCard}
                onAddToRoster={onAddProspectToRoster}
                onScheduleProspect={onScheduleProspect}
                adding={addingProspectId === selectedProspect.placeId}
              />
            ) : selectedCluster ? (
              <ClusterCardBody
                stores={selectedCluster.stores}
                onClose={dismissActiveCard}
                onZoomIn={selectedCluster.zoomIn}
                onAddClusterToWave={onAddClusterToWave}
              />
            ) : null}
            <span
              ref={desktopArrowRef}
              aria-hidden
              className="pointer-events-none absolute w-3 h-3 rotate-45"
              style={{
                bottom: -6,
                left: 154,
                background: "var(--spark-surface)",
                borderRight: "1px solid var(--spark-border)",
                borderBottom: "1px solid var(--spark-border)",
              }}
            />
          </div>
        ) : null}

        {/* Mobile swipeable bottom store sheet */}
        {selected || selectedProspect || selectedCluster ? (
          <MobileBottomPinSheet onDismiss={dismissActiveCard}>
            {selected ? (
              <StoreCardBody
                key={`mobile-store-${selected.key}`}
                store={selected}
                tenantId={tenantId}
                isClient={isClient}
                apiKey={apiKey}
                pinIndex={selectedIndex}
                totalPins={placed.length}
                onStepPin={onStepPin}
                onClose={dismissActiveCard}
                onOpenProfile={onOpenProfile}
                onSchedule={onSchedule}
                onOnlyRetailer={onOnlyRetailer}
                compact
              />
            ) : selectedProspect ? (
              <ProspectCardBody
                key={`mobile-prospect-${selectedProspect.placeId}`}
                prospect={selectedProspect}
                onClose={dismissActiveCard}
                onAddToRoster={onAddProspectToRoster}
                onScheduleProspect={onScheduleProspect}
                adding={addingProspectId === selectedProspect.placeId}
              />
            ) : selectedCluster ? (
              <ClusterCardBody
                stores={selectedCluster.stores}
                onClose={dismissActiveCard}
                onZoomIn={selectedCluster.zoomIn}
                onAddClusterToWave={onAddClusterToWave}
              />
            ) : null}
          </MobileBottomPinSheet>
        ) : null}

        <span
          onClickCapture={() => {
            setResetNonce((n) => n + 1);
            onResetViewport?.();
          }}
        >
          <MapCamera
            points={points}
            fitKey={fitKey}
            scope={scope}
            focus={
              focus && focusStore ? { position: focusStore.position, n: focus.n } : null
            }
            focusZoom={STORE_ZOOM}
            showAllLabel="Show all stores"
          />
        </span>
      </div>
    </APIProvider>
  );
}
