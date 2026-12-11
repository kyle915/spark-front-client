import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useLazyLoadQuery } from "react-relay/hooks";
import { Map as GMap, useMap } from "@vis.gl/react-google-maps";
import { EventLocationTrailQuery } from "@/api/queries/EventLocationTrailQuery";
import type { EventLocationTrailQuery as EventLocationTrailQueryType } from "@api/queries/__generated__/EventLocationTrailQuery.graphql";
import {
  MapOverlayAnchor,
  SparkMapPopoverShell,
} from "@/shared/map/MapOverlayAnchor";
import { mapDirectionsHref } from "@/shared/map/mapPopoverPlacement";
import {
  SPARK_GOOGLE_MAPS_ATTRIBUTION_IDS,
  SparkMapFallback,
  SparkMapProvider,
  getGoogleMapsApiKey,
  useMapsAuthFailure,
} from "@/shared/map/SparkMapProvider";
import { STATUS_COLOR } from "@/shared/map/sparkMapTokens";
import { SvgMarker } from "@/shared/map/SvgMarker";
import { useAppearance } from "@/theme/appearance";

/**
 * Shift Replay — renders the BA's GPS trail during an activation as
 * a polyline on Google Maps. Powered by the eventLocationTrail query
 * (oldest-first list of LocationPing rows). Embeds inside the Field
 * Reports section on /request/view; renders nothing when the event
 * has zero pings, so unmonitored shifts don't get an empty card.
 *
 * Polyline rendering uses a small wrapper component that subscribes
 * to the Map instance and instantiates google.maps.Polyline directly —
 * @vis.gl/react-google-maps doesn't ship a declarative Polyline.
 */

type TrailPoint = {
  uuid: string;
  lat: number;
  lng: number;
  recordedAt: string;
  source: string;
};

const TRAIL_DARK = "#f2f3ee";
const TRAIL_LIGHT = "#14160f";

const startPinSvg = (fill: string, ring: string, size = 18): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 28 28" aria-hidden="true" focusable="false">` +
  `<circle cx="14" cy="14" r="10.5" fill="none" stroke="rgba(20,22,15,0.7)" stroke-width="4.5"/>` +
  `<circle cx="14" cy="14" r="9.5" fill="${fill}" stroke="${ring}" stroke-width="3"/>` +
  `</svg>`;

const endPinSvg = (ring: string, size = 18): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 28 28" aria-hidden="true" focusable="false">` +
  `<circle cx="14" cy="14" r="10.5" fill="none" stroke="rgba(20,22,15,0.7)" stroke-width="4.5"/>` +
  `<circle cx="14" cy="14" r="9.5" fill="${STATUS_COLOR.unvisited}" stroke="${ring}" stroke-width="3"/>` +
  `<circle cx="14" cy="14" r="3.2" fill="#ffffff"/>` +
  `</svg>`;

const pingDotSvg = (fill: string, size = 10): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 20 20" aria-hidden="true" focusable="false">` +
  `<circle cx="10" cy="10" r="6.5" fill="${fill}" fill-opacity="0.35" stroke="${fill}" stroke-width="2.5"/>` +
  `</svg>`;

const DARK_MAP_STYLES = [
  { elementType: "geometry", stylers: [{ color: "#0a0d09" }] },
  { elementType: "labels.text.stroke", stylers: [{ color: "#0a0d09" }] },
  { elementType: "labels.text.fill", stylers: [{ color: "#8b8e84" }] },
  { featureType: "road", elementType: "geometry", stylers: [{ color: "#1f2418" }] },
  { featureType: "water", elementType: "geometry", stylers: [{ color: "#050605" }] },
];

const LIGHT_MAP_STYLES = [
  { elementType: "geometry", stylers: [{ color: "#f6f6f2" }] },
  { elementType: "labels.text.stroke", stylers: [{ color: "#ffffff" }] },
  { elementType: "labels.text.fill", stylers: [{ color: "#4a4e42" }] },
  { featureType: "road", elementType: "geometry", stylers: [{ color: "#ffffff" }] },
  { featureType: "road", elementType: "geometry.stroke", stylers: [{ color: "#dcddd5" }] },
  { featureType: "water", elementType: "geometry", stylers: [{ color: "#dfe7ee" }] },
  { featureType: "poi.park", elementType: "geometry", stylers: [{ color: "#eaeee4" }] },
];

const fmtTimeLabel = (raw: string): string => {
  try {
    return new Date(raw).toLocaleTimeString("en-US", {
      hour: "numeric",
      minute: "2-digit",
    });
  } catch {
    return raw.slice(11, 16);
  }
};

const fmtDuration = (startIso: string, endIso: string): string => {
  try {
    const ms = new Date(endIso).getTime() - new Date(startIso).getTime();
    if (!Number.isFinite(ms) || ms <= 0) return "—";
    const mins = Math.round(ms / 60_000);
    if (mins < 60) return `${mins}m`;
    const hours = Math.floor(mins / 60);
    const rem = mins % 60;
    return rem === 0 ? `${hours}h` : `${hours}h ${rem}m`;
  } catch {
    return "—";
  }
};

const haversineMeters = (
  a: { lat: number; lng: number },
  b: { lat: number; lng: number },
): number => {
  const R = 6371_000;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const lat1 = (a.lat * Math.PI) / 180;
  const lat2 = (b.lat * Math.PI) / 180;
  const x =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
};

const Polyline: React.FC<{
  points: { lat: number; lng: number }[];
}> = ({ points }) => {
  // Direct Google Maps interop: lazily reaches into the map instance
  // via the imperative API. Strict typing is sidestepped because we
  // don't pull in @types/google.maps here.
  const [, setLoaded] = useState(0);
  useMemo(() => {
    // Re-render once on mount so the map instance is available.
    setLoaded((x) => x + 1);
  }, []);
  // We render the polyline declaratively via the map's internal
  // `__loaded` event hook. @vis.gl/react-google-maps exposes
  // `useMap()` but importing it pulls a context — to keep this
  // panel decoupled, we let the parent pass the Map node and
  // attach the polyline lifecycle via a child useEffect.
  void points;
  return null;
};

const Inner: React.FC<{ eventUuid: string; apiKey: string }> = ({
  eventUuid,
  apiKey,
}) => {
  const appearance = useAppearance();
  const authFailed = useMapsAuthFailure();
  const data = useLazyLoadQuery<EventLocationTrailQueryType>(
    EventLocationTrailQuery,
    { eventUuid },
    { fetchPolicy: "store-or-network" },
  );

  const points: TrailPoint[] = useMemo(
    () =>
      (data?.eventLocationTrail ?? []).map((p) => ({
        uuid: String(p.uuid),
        lat: p.lat,
        lng: p.lng,
        recordedAt: p.recordedAt,
        source: p.source,
      })),
    [data],
  );

  const [openIdx, setOpenIdx] = useState<number | null>(null);

  const stats = useMemo(() => {
    if (points.length < 2) {
      return { distanceM: 0, durationLabel: "—", pings: points.length };
    }
    let d = 0;
    for (let i = 1; i < points.length; i++) {
      d += haversineMeters(points[i - 1], points[i]);
    }
    return {
      distanceM: d,
      durationLabel: fmtDuration(
        points[0].recordedAt,
        points[points.length - 1].recordedAt,
      ),
      pings: points.length,
    };
  }, [points]);

  const center = useMemo(() => {
    if (points.length === 0) return { lat: 39.5, lng: -98.35 };
    const lats = points.map((p) => p.lat).sort((a, b) => a - b);
    const lngs = points.map((p) => p.lng).sort((a, b) => a - b);
    return {
      lat: lats[Math.floor(lats.length / 2)],
      lng: lngs[Math.floor(lngs.length / 2)],
    };
  }, [points]);

  const isLight = appearance === "light";
  const trailInk = isLight ? TRAIL_LIGHT : TRAIL_DARK;
  const pinRing = isLight ? "#ffffff" : "#0a0d09";
  const startSvg = useMemo(
    () => startPinSvg(trailInk, pinRing),
    [trailInk, pinRing],
  );
  const endSvg = useMemo(() => endPinSvg(pinRing), [pinRing]);
  const pingSvg = useMemo(() => pingDotSvg(trailInk), [trailInk]);

  const cardRef = useRef<HTMLDivElement | null>(null);
  const arrowRef = useRef<HTMLSpanElement | null>(null);
  const pathPoints = useMemo(
    () => points.map((p) => ({ lat: p.lat, lng: p.lng })),
    [points],
  );
  const activePoint =
    openIdx != null && points[openIdx] ? points[openIdx] : null;
  const activePosition = useMemo(
    () =>
      activePoint ? { lat: activePoint.lat, lng: activePoint.lng } : null,
    [activePoint],
  );

  if (points.length === 0) return null;

  const fmtMeters = (m: number): string => {
    if (m < 1000) return `${Math.round(m)} m`;
    return `${(m / 1609.344).toFixed(2)} mi`;
  };

  return (
    <div className="spark-card p-6">
      <div className="flex items-center justify-between mb-4 flex-wrap gap-3">
        <div>
          <p
            className="mono text-[10px]"
            style={{
              letterSpacing: "0.18em",
              color: "var(--spark-text-meta)",
            }}
          >
            SHIFT REPLAY
          </p>
          <h2
            className="text-lg font-semibold mt-1"
            style={{ color: "var(--spark-text)" }}
          >
            {points.length} ping{points.length === 1 ? "" : "s"} on the ground
          </h2>
        </div>
        <div className="flex items-center gap-4 text-xs">
          <div>
            <p
              className="tab-num font-bold text-base"
              style={{ color: "var(--spark-lime)" }}
            >
              {stats.durationLabel}
            </p>
            <p className="label-mini">ON-SITE</p>
          </div>
          <div>
            <p className="tab-num font-bold text-base">
              {fmtMeters(stats.distanceM)}
            </p>
            <p className="label-mini">PATH</p>
          </div>
        </div>
      </div>

      <div
        className="overflow-hidden relative rounded-xl border border-[var(--spark-border)]"
        style={{ height: 360 }}
      >
        {authFailed ? (
          <SparkMapFallback
            coordinates={center}
            authFailed
            className="h-full w-full"
          />
        ) : (
          <SparkMapProvider apiKey={apiKey}>
            <GMap
              key={appearance}
              defaultCenter={center}
              defaultZoom={15}
              internalUsageAttributionIds={SPARK_GOOGLE_MAPS_ATTRIBUTION_IDS}
              styles={(isLight ? LIGHT_MAP_STYLES : DARK_MAP_STYLES) as never}
              backgroundColor={isLight ? "#f6f6f2" : "#0a0d09"}
              gestureHandling="greedy"
              onClick={() => setOpenIdx(null)}
              style={{ width: "100%", height: "100%" }}
            >
              {/* Start + end markers */}
              <SvgMarker
                key="start"
                position={{ lat: points[0].lat, lng: points[0].lng }}
                svg={startSvg}
                size={18}
                zIndex={20}
                title="Clock-in"
                onClick={() => setOpenIdx(0)}
              />
              {points.length > 1 && (
                <SvgMarker
                  key="end"
                  position={{
                    lat: points[points.length - 1].lat,
                    lng: points[points.length - 1].lng,
                  }}
                  svg={endSvg}
                  size={18}
                  zIndex={25}
                  title="Clock-out"
                  onClick={() => setOpenIdx(points.length - 1)}
                />
              )}

              {/* Intermediate pings */}
              {points.slice(1, -1).map((p, i) => (
                <SvgMarker
                  key={p.uuid}
                  position={{ lat: p.lat, lng: p.lng }}
                  svg={pingSvg}
                  size={10}
                  zIndex={10}
                  onClick={() => setOpenIdx(i + 1)}
                />
              ))}

              <MapOverlayAnchor
                position={activePosition}
                cardRef={cardRef}
                arrowRef={arrowRef}
                pinOffset={14}
              />

              <PolylineLayer
                points={pathPoints}
                strokeColor={trailInk}
              />
            </GMap>

            <SparkMapPopoverShell
              open={Boolean(activePoint)}
              onClose={() => setOpenIdx(null)}
              cardRef={cardRef}
              arrowRef={arrowRef}
              tone="theme"
              eyebrow={
                activePoint
                  ? fmtTimeLabel(activePoint.recordedAt)
                  : null
              }
              title={
                openIdx == null
                  ? ""
                  : openIdx === 0
                    ? "Clock-in"
                    : openIdx === points.length - 1
                      ? "Clock-out"
                      : `Ping ${openIdx + 1} / ${points.length}`
              }
              testId="shift-replay-pin-card"
            >
              {activePoint && openIdx != null ? (
                <div className="space-y-1.5">
                  {activePoint.source ? (
                    <p
                      className="m-0 text-[11px] uppercase tracking-[0.08em] mono"
                      style={{ color: "var(--spark-text-meta)" }}
                    >
                      {activePoint.source.replace(/_/g, " ")}
                    </p>
                  ) : null}
                  <div
                    className="flex flex-wrap items-center gap-1.5 pt-2 mt-2"
                    style={{ borderTop: "1px solid var(--spark-border)" }}
                  >
                    {points.length > 1 ? (
                      <>
                        <button
                          type="button"
                          className="spark-btn-ghost !px-2 !py-0.5 !text-[11px]"
                          disabled={openIdx <= 0}
                          onClick={() => setOpenIdx(Math.max(0, openIdx - 1))}
                        >
                          ‹ Prev
                        </button>
                        <button
                          type="button"
                          className="spark-btn-ghost !px-2 !py-0.5 !text-[11px]"
                          disabled={openIdx >= points.length - 1}
                          onClick={() =>
                            setOpenIdx(Math.min(points.length - 1, openIdx + 1))
                          }
                        >
                          Next ›
                        </button>
                      </>
                    ) : null}
                    <a
                      href={mapDirectionsHref({
                        lat: activePoint.lat,
                        lng: activePoint.lng,
                      })}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[11px] font-medium underline underline-offset-2 ml-auto"
                      style={{ color: "var(--spark-text-secondary)" }}
                    >
                      Open in Maps ↗
                    </a>
                  </div>
                </div>
              ) : null}
            </SparkMapPopoverShell>
          </SparkMapProvider>
        )}
      </div>
    </div>
  );
};

// PolylineLayer mounts a real google.maps.Polyline by reaching into
// the map instance via @vis.gl/react-google-maps' useMap hook. The
// library's declarative API doesn't cover polylines, so we drop one
// level lower and call .setMap() / .setMap(null) on lifecycle.

const PolylineLayer: React.FC<{
  points: { lat: number; lng: number }[];
  strokeColor: string;
}> = ({ points, strokeColor }) => {
  const map = useMap();
  useEffect(() => {
    if (!map) return;
    // google.maps is loaded by @vis.gl provider; not typed here.
    const g = (window as typeof window & { google?: { maps?: { Polyline?: new (opts: unknown) => { setMap: (m: unknown) => void } } } }).google;
    if (!g?.maps?.Polyline) return;
    const line = new g.maps.Polyline({
      path: points,
      strokeColor,
      strokeOpacity: 0.85,
      strokeWeight: 3,
      geodesic: true,
    });
    line.setMap(map);
    return () => {
      try {
        line.setMap(null);
      } catch {
        /* map unmounted */
      }
    };
  }, [map, points, strokeColor]);
  return null;
};

void Polyline; // legacy export kept for stable diff (Polyline is unused).

export default function ShiftReplayPanel({
  eventUuid,
  apiKey,
}: {
  eventUuid: string;
  apiKey?: string;
}) {
  const resolvedApiKey = apiKey ?? getGoogleMapsApiKey();
  if (!resolvedApiKey || !eventUuid) return null;
  return (
    <Suspense fallback={null}>
      <Inner eventUuid={eventUuid} apiKey={resolvedApiKey} />
    </Suspense>
  );
}
