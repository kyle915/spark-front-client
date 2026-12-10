import { useMemo, useState } from "react";
import { InfoWindow, Map as GMap } from "@vis.gl/react-google-maps";
import { MapCamera } from "@/shared/map/MapCamera";
import { FIT_PADDING, fitTarget, US_DEFAULT } from "@/shared/map/mapFit";
import { PIN_INK, dotPinSvg } from "@/shared/map/markerIcons";
import {
  SparkGoogleClusters,
  type SparkGooglePin,
} from "@/shared/map/SparkGoogleClusters";
import {
  SPARK_GOOGLE_MAPS_ATTRIBUTION_IDS,
  SparkMapProvider,
  getGoogleMapsApiKey,
  useMapsAuthFailure,
} from "@/shared/map/SparkMapProvider";
import { sparkMapBackground, sparkMapStyle } from "@/shared/map/sparkMapStyle";
import { STATUS_COLOR } from "@/shared/map/sparkMapTokens";
import type { CampaignReportEventRow } from "./CampaignReportView";

const C = {
  surface: "var(--recap-surface, #ffffff)",
  border: "var(--recap-border, #e2e4d8)",
  text: "var(--recap-text, #14160f)",
  muted: "var(--recap-muted, #5c6154)",
} as const;

const cardStyle: React.CSSProperties = {
  background: C.surface,
  border: `1px solid ${C.border}`,
  borderRadius: 12,
};

const formatEventDate = (raw: string | null | undefined): string => {
  if (!raw) return "—";
  try {
    return new Date(raw).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  } catch {
    return raw;
  }
};

const parseCoords = (
  raw: string | null | undefined,
): { lat: number; lng: number } | null => {
  if (!raw) return null;
  const parts = String(raw)
    .split(/[,;\s]+/)
    .map((p) => Number.parseFloat(p))
    .filter((n) => Number.isFinite(n));
  if (parts.length < 2) return null;
  const [lat, lng] = parts;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
  return { lat, lng };
};

const locationLabel = (e: CampaignReportEventRow): string => {
  const place = [e.city, e.state].filter(Boolean).join(", ");
  return [e.locationName, place].filter(Boolean).join(" · ") || "—";
};

const activationPinSvg = dotPinSvg(STATUS_COLOR.recent, 18);
const LIGHT_MAP_STYLES = sparkMapStyle("light");
const LIGHT_MAP_BG = sparkMapBackground("light");

/**
 * Lazy-loaded Google Maps activation map for Campaign Reports.
 * Kept out of `CampaignReportView.tsx` so `vendor-geo` (134 kB) stays off
 * first paint and is never downloaded when a campaign has zero geocoded pins.
 */
const CampaignActivationMap: React.FC<{
  events: ReadonlyArray<CampaignReportEventRow>;
  apiKey?: string;
}> = ({ events, apiKey }) => {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const authFailed = useMapsAuthFailure();
  const resolvedApiKey = apiKey ?? getGoogleMapsApiKey();
  const hasAuthFailure = Boolean(resolvedApiKey && authFailed);

  const points = useMemo(
    () =>
      events
        .map((e) => ({ event: e, pos: parseCoords(e.coordinates) }))
        .filter(
          (
            p,
          ): p is {
            event: CampaignReportEventRow;
            pos: { lat: number; lng: number };
          } => p.pos !== null,
        ),
    [events],
  );

  const pins = useMemo<SparkGooglePin[]>(
    () =>
      points.map(({ event, pos }) => ({
        id: event.id,
        position: pos,
        svg: activationPinSvg,
        size: 18,
        title: event.name || event.locationName || "Activation",
      })),
    [points],
  );

  const latLngs = useMemo(() => points.map((p) => p.pos), [points]);
  const fitKey = useMemo(
    () => points.map((p) => p.event.id).join(","),
    [points],
  );

  if (points.length === 0 || !resolvedApiKey || hasAuthFailure) {
    return (
      <div style={{ ...cardStyle, padding: 0, overflow: "hidden" }}>
        <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
          {events.length === 0 ? (
            <li style={{ padding: "1.25rem", color: C.muted, fontSize: 14 }}>
              No activation locations yet.
            </li>
          ) : (
            events.map((e, i) => (
              <li
                key={e.id}
                style={{
                  padding: "0.85rem 1.1rem",
                  borderTop: i === 0 ? "none" : `1px solid ${C.border}`,
                  display: "flex",
                  alignItems: "baseline",
                  justifyContent: "space-between",
                  gap: 12,
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <p
                    style={{
                      margin: 0,
                      fontWeight: 600,
                      color: C.text,
                      fontSize: 14,
                    }}
                  >
                    {e.name || e.locationName || "Activation"}
                  </p>
                  <p
                    style={{
                      margin: "2px 0 0",
                      fontSize: 12,
                      color: C.muted,
                    }}
                  >
                    {locationLabel(e)}
                  </p>
                </div>
                <span
                  className="tab-num"
                  style={{ fontSize: 12, color: C.muted, whiteSpace: "nowrap" }}
                >
                  {formatEventDate(e.date)}
                </span>
              </li>
            ))
          )}
        </ul>
      </div>
    );
  }

  const initial = fitTarget(latLngs);
  const selectedPoint = selectedId
    ? (points.find((p) => p.event.id === selectedId) ?? null)
    : null;

  return (
    <div
      style={{
        ...cardStyle,
        padding: 0,
        overflow: "hidden",
        position: "relative",
        height: 340,
      }}
    >
      <SparkMapProvider apiKey={resolvedApiKey}>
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
                  initial.kind === "single"
                    ? initial.center
                    : US_DEFAULT.center,
                defaultZoom: points.length === 1 ? 11 : US_DEFAULT.zoom,
              })}
          internalUsageAttributionIds={SPARK_GOOGLE_MAPS_ATTRIBUTION_IDS}
          styles={LIGHT_MAP_STYLES as never}
          backgroundColor={LIGHT_MAP_BG}
          gestureHandling="cooperative"
          scrollwheel={false}
          mapTypeControl={false}
          streetViewControl={false}
          clickableIcons={false}
          style={{ width: "100%", height: "100%" }}
        >
          <SparkGoogleClusters
            pins={pins}
            onSelect={setSelectedId}
            groupNoun="activations"
          />
          {selectedPoint && (
            <InfoWindow
              key={`act-${selectedPoint.event.id}`}
              position={selectedPoint.pos}
              pixelOffset={[0, -10]}
              onCloseClick={() => setSelectedId(null)}
            >
              <div style={{ minWidth: 140, color: PIN_INK, fontSize: 13 }}>
                <p style={{ margin: 0, fontWeight: 700 }}>
                  {selectedPoint.event.name ||
                    selectedPoint.event.locationName ||
                    "Activation"}
                </p>
                <p style={{ margin: "2px 0 0", fontSize: 12 }}>
                  {locationLabel(selectedPoint.event)}
                </p>
                <p style={{ margin: "4px 0 0", fontSize: 12 }}>
                  {formatEventDate(selectedPoint.event.date)} ·{" "}
                  {selectedPoint.event.recapCount} recap
                  {selectedPoint.event.recapCount === 1 ? "" : "s"}
                </p>
              </div>
            </InfoWindow>
          )}
        </GMap>
        <MapCamera
          points={latLngs}
          fitKey={fitKey}
          scope="campaign-report"
          focus={null}
          focusZoom={11}
          showAllLabel="Show all activations"
        />
      </SparkMapProvider>
    </div>
  );
};

export default CampaignActivationMap;
