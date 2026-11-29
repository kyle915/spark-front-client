/// <reference types="google.maps" />
import { useEffect, useMemo, useState } from "react";
import {
  APIProvider,
  InfoWindow,
  Map as GMap,
  useMap,
  useMapsLibrary,
} from "@vis.gl/react-google-maps";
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
  PIN_INK,
  coveragePinSvg,
} from "@/shared/map/markerIcons";
import { SparkGoogleClusters } from "@/shared/map/SparkGoogleClusters";
import { SvgMarker } from "@/shared/map/SvgMarker";
import { useSparkMapStyle } from "@/shared/map/useSparkMapStyle";
import type { CoverageClass } from "@/shared/map/accountCoverage";
import type { Store } from "./accountStores";
import { storeHref } from "@/lib/storeProfile";
import {
  buildStreetViewStaticUrl,
  fetchPlaceIntel,
  type OptimizedRoute,
  type PlaceIntel,
  type ProspectPin,
} from "./accountMapIntelApi";

/** Text inside a Google InfoWindow: the bubble is white in both appearances. */
const BUBBLE_INK = PIN_INK;
const PIN_SIZE = 22;
const SELECTED_SIZE = 32;
const STORE_ZOOM = 15;

function prospectPinSvg(size = 24): string {
  const half = size / 2;
  const r = half - 2.5;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
    <circle cx="${half}" cy="${half}" r="${r}" fill="#ffffff" stroke="#6366f1" stroke-width="2.2" stroke-dasharray="3 2"/>
    <path d="M${half} ${half - 4.2}v8.4M${half - 4.2} ${half}h8.4" stroke="#4f46e5" stroke-width="2" stroke-linecap="round"/>
  </svg>`;
}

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

function useMapsAuthFailure(): boolean {
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const w = window as unknown as { gm_authFailure?: () => void };
    const previous = w.gm_authFailure;
    w.gm_authFailure = () => {
      setFailed(true);
      previous?.();
    };
    return () => {
      w.gm_authFailure = previous;
    };
  }, []);
  return failed;
}

const LEGEND: ReadonlyArray<CoverageClass> = ["never_visited", "sampled", "repeat"];

export function CoverageMark({
  coverage,
  size = 16,
}: {
  coverage: CoverageClass;
  size?: number;
}) {
  return (
    <span
      aria-hidden="true"
      style={{ display: "block", flexShrink: 0, width: size, height: size, lineHeight: 0 }}
      dangerouslySetInnerHTML={{ __html: coveragePinSvg(coverage, size) }}
    />
  );
}

export function CoverageLegend({ showingProspects = false }: { showingProspects?: boolean }) {
  return (
    <ul
      className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs"
      style={{ color: "var(--spark-text-secondary)" }}
      aria-label="What the pins mean"
    >
      {LEGEND.map((cls) => (
        <li key={cls} className="inline-flex items-center gap-1.5">
          <CoverageMark coverage={cls} />
          {COVERAGE_MARK[cls].label}
        </li>
      ))}
      {showingProspects ? (
        <li className="inline-flex items-center gap-1.5">
          <span
            aria-hidden="true"
            style={{ display: "block", width: 16, height: 16, lineHeight: 0 }}
            dangerouslySetInnerHTML={{ __html: prospectPinSvg(16) }}
          />
          Unpitched nearby door
        </li>
      ) : null}
    </ul>
  );
}

const visitsWords = (n: number): string =>
  n === 0
    ? "No filed visits"
    : n === 1
      ? "1 filed visit"
      : `${n.toLocaleString("en-US")} filed visits`;

function formatDay(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

function StoreCard({
  store,
  tenantId,
  apiKey,
  onSchedule,
  onOnlyRetailer,
}: {
  store: Store;
  tenantId: string | null;
  apiKey: string | undefined;
  onSchedule: (store: Store) => void;
  onOnlyRetailer: (name: string) => void;
}) {
  const [intel, setIntel] = useState<PlaceIntel | null>(null);
  const [loadingIntel, setLoadingIntel] = useState(false);
  const [svHidden, setSvHidden] = useState(false);

  useEffect(() => {
    let active = true;
    setIntel(null);
    setSvHidden(false);
    if (!store.position) return;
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
  }, [tenantId, store.key, store.name, store.address, store.position]);

  const link: React.CSSProperties = {
    color: BUBBLE_INK,
    fontSize: 13,
    fontWeight: 600,
    textDecoration: "underline",
    background: "none",
    border: 0,
    padding: 0,
    cursor: "pointer",
    font: "inherit",
  };
  const lastRequest = formatDay(store.lastRequestDate);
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

  return (
    <div
      style={{
        color: BUBBLE_INK,
        fontSize: 13,
        lineHeight: 1.45,
        minWidth: 235,
        maxWidth: 290,
      }}
    >
      {svUrl ? (
        <div
          style={{
            marginBottom: 8,
            borderRadius: 8,
            overflow: "hidden",
            border: "1px solid rgba(15,23,42,0.1)",
            height: 98,
            background: "#f1f5f9",
          }}
        >
          <img
            src={svUrl}
            alt={`${store.name} storefront`}
            style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
            loading="lazy"
            onError={() => setSvHidden(true)}
          />
        </div>
      ) : null}

      {isClosedPermanently || isClosedTemporarily ? (
        <div
          style={{
            marginBottom: 8,
            padding: "5px 8px",
            borderRadius: 6,
            background: isClosedPermanently ? "#fef2f2" : "#fffbeb",
            border: `1px solid ${isClosedPermanently ? "#fecaca" : "#fde68a"}`,
            color: isClosedPermanently ? "#991b1b" : "#92400e",
            fontSize: 11.5,
            fontWeight: 600,
          }}
        >
          {isClosedPermanently
            ? "⚠ Listed as permanently closed on Google Maps"
            : "⚠ Listed as temporarily closed on Google Maps"}
        </div>
      ) : null}

      {store.market ? <p style={{ fontSize: 12 }}>{store.market}</p> : null}
      <p style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 4 }}>
        <CoverageMark coverage={store.coverage} />
        <span>
          {visitsWords(store.visitCount)}
          {store.planned ? " · Visit planned" : ""}
        </span>
      </p>
      {store.address ? (
        <p style={{ marginTop: 5, fontSize: 12 }}>{store.address}</p>
      ) : null}

      {intel && (intel.rating != null || intel.hoursSummary || intel.openNow != null) ? (
        <div style={{ marginTop: 6, fontSize: 11.5, color: "#334155" }}>
          <p style={{ display: "flex", flexWrap: "wrap", gap: "4px 8px", alignItems: "center" }}>
            {intel.rating != null ? (
              <span style={{ fontWeight: 600 }}>
                ★ {intel.rating.toFixed(1)}
                {intel.userRatingCount != null
                  ? ` (${intel.userRatingCount.toLocaleString("en-US")})`
                  : ""}
              </span>
            ) : null}
            {intel.openNow != null ? (
              <span
                style={{
                  fontWeight: 600,
                  color: intel.openNow ? "#15803d" : "#b91c1c",
                }}
              >
                {intel.openNow ? "Open now" : "Closed now"}
              </span>
            ) : null}
          </p>
          {intel.hoursSummary ? (
            <p style={{ marginTop: 2, color: "#475569" }}>{intel.hoursSummary}</p>
          ) : null}
        </div>
      ) : null}

      {store.source === "requests" ? (
        <p style={{ marginTop: 5, fontSize: 12 }}>
          {lastVisit ? `Last demo: ${lastVisit}` : "No demo filed yet"}
        </p>
      ) : null}
      {lastRequest ? (
        <p style={{ marginTop: 4, fontSize: 12 }}>Latest request: {lastRequest}</p>
      ) : null}
      {store.source === "list" ? (
        <p style={{ marginTop: 4, fontSize: 12 }}>From the uploaded account list</p>
      ) : null}

      {intel?.aiBrief ? (
        <div
          style={{
            marginTop: 8,
            padding: "6px 8px",
            borderRadius: 7,
            background: "#f8fafc",
            border: "1px solid #e2e8f0",
            fontSize: 11.5,
            color: "#1e293b",
          }}
        >
          {intel.aiBrief}
        </div>
      ) : loadingIntel ? (
        <p style={{ marginTop: 6, fontSize: 11, color: "#64748b" }}>
          Loading store hours &amp; recap brief…
        </p>
      ) : null}

      <p style={{ display: "flex", flexWrap: "wrap", gap: "4px 12px", marginTop: 8 }}>
        {store.position ? (
          <a
            href={directionsUrl(store.position)}
            target="_blank"
            rel="noopener noreferrer"
            style={link}
          >
            Directions
          </a>
        ) : null}
        {intel?.googleMapsUri ? (
          <a
            href={intel.googleMapsUri}
            target="_blank"
            rel="noopener noreferrer"
            style={link}
          >
            Google Maps ↗
          </a>
        ) : null}
        {store.source === "requests" && storeHref(store.key) ? (
          <a href={storeHref(store.key) ?? undefined} style={link}>
            Store page
          </a>
        ) : null}
        <button type="button" style={link} onClick={() => onSchedule(store)}>
          Schedule a visit
        </button>
        <button type="button" style={link} onClick={() => onOnlyRetailer(store.name)}>
          Only this retailer
        </button>
      </p>
    </div>
  );
}

function ProspectCard({
  prospect,
  onAddToRoster,
  onScheduleProspect,
  adding,
}: {
  prospect: ProspectPin;
  onAddToRoster?: (p: ProspectPin) => void;
  onScheduleProspect?: (p: ProspectPin) => void;
  adding?: boolean;
}) {
  const link: React.CSSProperties = {
    color: BUBBLE_INK,
    fontSize: 12.5,
    fontWeight: 600,
    textDecoration: "underline",
    background: "none",
    border: 0,
    padding: 0,
    cursor: "pointer",
    font: "inherit",
  };
  return (
    <div style={{ color: BUBBLE_INK, fontSize: 12.5, lineHeight: 1.45, maxWidth: 260 }}>
      <p style={{ fontSize: 11, fontWeight: 600, color: "#4f46e5" }}>
        Unpitched door · {prospect.primaryType}
      </p>
      {prospect.address ? (
        <p style={{ marginTop: 4, fontSize: 12 }}>{prospect.address}</p>
      ) : null}
      {prospect.rating != null ? (
        <p style={{ marginTop: 4, fontSize: 12, fontWeight: 600 }}>
          ★ {prospect.rating.toFixed(1)}
          {prospect.userRatingCount != null
            ? ` (${prospect.userRatingCount.toLocaleString("en-US")} reviews)`
            : ""}
        </p>
      ) : null}
      <p style={{ display: "flex", flexWrap: "wrap", gap: "6px 12px", marginTop: 8 }}>
        {onAddToRoster ? (
          <button
            type="button"
            style={link}
            disabled={adding}
            onClick={() => onAddToRoster(prospect)}
          >
            {adding ? "Adding…" : "+ Add to account list"}
          </button>
        ) : null}
        {onScheduleProspect ? (
          <button
            type="button"
            style={link}
            onClick={() => onScheduleProspect(prospect)}
          >
            Schedule visit
          </button>
        ) : null}
        {prospect.googleMapsUri ? (
          <a
            href={prospect.googleMapsUri}
            target="_blank"
            rel="noopener noreferrer"
            style={link}
          >
            Google Maps ↗
          </a>
        ) : null}
      </p>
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
  focus,
  onSelect,
  onCloseCard,
  onSchedule,
  onOnlyRetailer,
  activeRoute = null,
  prospects = [],
  onAddProspectToRoster,
  onScheduleProspect,
  addingProspectId = null,
}: {
  apiKey: string | undefined;
  tenantId?: string | null;
  /** The stores passing the filters; those without a position are skipped. */
  stores: ReadonlyArray<Store>;
  fitKey: string;
  scope: string;
  selectedKey: string | null;
  /** Bumped by a list click: pan to this store's pin. */
  focus: { key: string; n: number } | null;
  onSelect: (key: string) => void;
  onCloseCard: () => void;
  onSchedule: (store: Store) => void;
  onOnlyRetailer: (name: string) => void;
  activeRoute?: OptimizedRoute | null;
  prospects?: ReadonlyArray<ProspectPin>;
  onAddProspectToRoster?: (p: ProspectPin) => void;
  onScheduleProspect?: (p: ProspectPin) => void;
  addingProspectId?: string | null;
}) {
  const mapStyle = useSparkMapStyle();
  const authFailed = useMapsAuthFailure();
  const [selectedProspectId, setSelectedProspectId] = useState<string | null>(null);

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
      placed.map((s) => ({
        id: s.key,
        position: s.position,
        svg: coveragePinSvg(s.coverage, PIN_SIZE),
        size: PIN_SIZE,
        title: `${s.name}: ${COVERAGE_MARK[s.coverage].label}`,
      })),
    [placed],
  );
  const points = useMemo(() => placed.map((s) => s.position), [placed]);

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
  const selected = placed.find((s) => s.key === selectedKey) ?? null;
  const selectedProspect =
    prospects.find((p) => p.placeId === selectedProspectId) ?? null;
  const focusStore = focus ? placed.find((s) => s.key === focus.key) : null;

  return (
    <APIProvider apiKey={apiKey} libraries={["marker"]}>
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
        internalUsageAttributionIds={["gmp_git_agentskills_v1"]}
        styles={mapStyle.styles as never}
        backgroundColor={mapStyle.backgroundColor}
        gestureHandling="greedy"
        mapTypeControl={false}
        streetViewControl={false}
        zoomControl
        fullscreenControl
        clickableIcons={false}
        style={{ width: "100%", height: "100%" }}
      >
        <SparkGoogleClusters
          pins={pins}
          onSelect={(key) => {
            setSelectedProspectId(null);
            onSelect(key);
          }}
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
              setSelectedProspectId(p.placeId);
            }}
          />
        ))}

        {selected ? (
          <>
            <SvgMarker
              position={selected.position}
              svg={coveragePinSvg(selected.coverage, SELECTED_SIZE)}
              size={SELECTED_SIZE}
              zIndex={100000}
              title={selected.name}
            />
            <InfoWindow
              key={`card-${selected.key}`}
              position={selected.position}
              pixelOffset={[0, -18]}
              onCloseClick={onCloseCard}
              headerContent={
                <span style={{ color: BUBBLE_INK, fontSize: 14, fontWeight: 700 }}>
                  {selected.name}
                </span>
              }
            >
              <StoreCard
                store={selected}
                tenantId={tenantId}
                apiKey={apiKey}
                onSchedule={onSchedule}
                onOnlyRetailer={onOnlyRetailer}
              />
            </InfoWindow>
          </>
        ) : null}

        {selectedProspect ? (
          <InfoWindow
            key={`prospect-card-${selectedProspect.placeId}`}
            position={{ lat: selectedProspect.lat, lng: selectedProspect.lng }}
            pixelOffset={[0, -14]}
            onCloseClick={() => setSelectedProspectId(null)}
            headerContent={
              <span style={{ color: BUBBLE_INK, fontSize: 14, fontWeight: 700 }}>
                {selectedProspect.name}
              </span>
            }
          >
            <ProspectCard
              prospect={selectedProspect}
              onAddToRoster={onAddProspectToRoster}
              onScheduleProspect={onScheduleProspect}
              adding={addingProspectId === selectedProspect.placeId}
            />
          </InfoWindow>
        ) : null}
      </GMap>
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
    </APIProvider>
  );
}
