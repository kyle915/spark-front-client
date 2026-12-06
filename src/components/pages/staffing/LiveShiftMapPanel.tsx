import React, { useMemo, useState } from "react";
import { InfoWindow, Map as GMap } from "@vis.gl/react-google-maps";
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
import type { LiveShiftMapPoint } from "./liveBoardFilters";

const PIN_SVG_BY_TONE: Record<LiveShiftMapPoint["tone"], string> = {
  on_clock: dotPinSvg("#84cc16", 18),
  late: dotPinSvg("#ef5a2a", 18),
  awaiting: dotPinSvg("#eab308", 18),
  done: dotPinSvg("#38bdf8", 18),
  upcoming: dotPinSvg("#94a3b8", 16),
};

export const LiveShiftMapPanel: React.FC<{
  points: ReadonlyArray<LiveShiftMapPoint>;
  tone?: "dark" | "light";
  defaultOpen?: boolean;
}> = ({ points, tone = "dark", defaultOpen = false }) => {
  const [open, setOpen] = useState(defaultOpen);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const apiKey = getGoogleMapsApiKey();
  const authFailed = useMapsAuthFailure();

  const pins = useMemo<SparkGooglePin[]>(
    () =>
      points.map((pt) => ({
        id: pt.id,
        position: { lat: pt.lat, lng: pt.lng },
        svg: PIN_SVG_BY_TONE[pt.tone],
        size: pt.tone === "upcoming" ? 16 : 18,
        title: pt.title,
      })),
    [points],
  );

  const latLngs = useMemo(
    () => points.map((p) => ({ lat: p.lat, lng: p.lng })),
    [points],
  );

  if (points.length === 0 || !apiKey || authFailed) return null;

  const initial = fitTarget(latLngs);
  const selectedPoint = selectedId
    ? (points.find((p) => p.id === selectedId) ?? null)
    : null;
  const mapStyles = sparkMapStyle(tone);
  const mapBg = sparkMapBackground(tone);
  const isLight = tone === "light";

  return (
    <div
      data-map-tone={tone}
      style={{
        borderRadius: 16,
        border: isLight
          ? "1px solid var(--spark-border, rgba(20, 22, 15, 0.1))"
          : "1px solid var(--spark-border)",
        background: isLight
          ? "var(--spark-surface, #ffffff)"
          : "var(--spark-surface, rgba(var(--spark-ink-rgb),0.02))",
        overflow: "hidden",
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 10,
          padding: "10px 14px",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <span
            className="tab-num"
            style={{
              fontSize: 12,
              fontWeight: 700,
              color: isLight ? "var(--spark-text, #14160f)" : "var(--spark-text)",
            }}
          >
            Live shift map ({points.length} {points.length === 1 ? "pin" : "pins"})
          </span>
          <span
            style={{
              fontSize: 11,
              color: isLight ? "var(--spark-text-meta, rgba(20,22,15,0.64))" : "var(--spark-text-meta)",
            }}
          >
            ● Lime on clock · ● Orange late · ● Gold awaiting
          </span>
        </div>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          style={{
            fontSize: 12,
            fontWeight: 600,
            padding: "4px 10px",
            borderRadius: 8,
            border: isLight
              ? "1px solid var(--spark-border, rgba(20, 22, 15, 0.14))"
              : "1px solid var(--spark-border)",
            background: "transparent",
            color: isLight ? "var(--spark-text, #14160f)" : "var(--spark-text)",
            cursor: "pointer",
          }}
        >
          {open ? "Hide map" : "Show map"}
        </button>
      </div>

      {open ? (
        <div
          style={{
            height: 300,
            borderTop: isLight
              ? "1px solid var(--spark-border, rgba(20, 22, 15, 0.1))"
              : "1px solid var(--spark-border)",
            position: "relative",
          }}
        >
          <SparkMapProvider apiKey={apiKey}>
            <GMap
              key={tone}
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
                    defaultZoom: points.length === 1 ? 12 : US_DEFAULT.zoom,
                  })}
              internalUsageAttributionIds={SPARK_GOOGLE_MAPS_ATTRIBUTION_IDS}
              styles={mapStyles as never}
              backgroundColor={mapBg}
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
                groupNoun="shifts"
              />
              {selectedPoint ? (
                <InfoWindow
                  key={`live-pt-${selectedPoint.id}`}
                  position={{ lat: selectedPoint.lat, lng: selectedPoint.lng }}
                  pixelOffset={[0, -10]}
                  onCloseClick={() => setSelectedId(null)}
                >
                  <div style={{ minWidth: 140, color: PIN_INK, fontSize: 13 }}>
                    <p style={{ margin: 0, fontWeight: 700 }}>
                      {selectedPoint.title}
                    </p>
                    <p style={{ margin: "2px 0 0", fontSize: 12 }}>
                      {selectedPoint.subtitle}
                    </p>
                  </div>
                </InfoWindow>
              ) : null}
            </GMap>
          </SparkMapProvider>
        </div>
      ) : null}
    </div>
  );
};

export default LiveShiftMapPanel;
