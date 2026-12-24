import React, { useMemo, useRef, useState } from "react";
import { Link } from "react-router";
import { Map as GMap } from "@vis.gl/react-google-maps";
import { FIT_PADDING, fitTarget, US_DEFAULT } from "@/shared/map/mapFit";
import {
  MapOverlayAnchor,
  SparkMapPopoverShell,
} from "@/shared/map/MapOverlayAnchor";
import { mapDirectionsHref } from "@/shared/map/mapPopoverPlacement";
import { dotPinSvg } from "@/shared/map/markerIcons";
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
import { useAuthStore } from "@/store/authStore";
import { useStoreSheetStore } from "@/store/storeSheetStore";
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
  const cardRef = useRef<HTMLDivElement | null>(null);
  const arrowRef = useRef<HTMLSpanElement | null>(null);
  const hasWorkspaceSession = Boolean(useAuthStore((s) => s.token));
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
  const initial = useMemo(() => fitTarget(latLngs), [latLngs]);

  if (points.length === 0 || !apiKey || authFailed) return null;

  const selectedPoint = selectedId
    ? (points.find((p) => p.id === selectedId) ?? null)
    : null;
  const mapStyles = sparkMapStyle(tone);
  const mapBg = sparkMapBackground(tone);
  const isLight = tone === "light";
  const arrowBorderColor = isLight
    ? "rgba(23, 26, 28, 0.14)"
    : "rgba(255, 255, 255, 0.14)";

  return (
    <div
      data-map-tone={tone}
      style={{
        borderRadius: "var(--spark-radius-control)",
        border: isLight
          ? "1px solid var(--spark-border, rgba(23, 26, 28, 0.1))"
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
              color: isLight ? "var(--spark-text, #171a1c)" : "var(--spark-text)",
            }}
          >
            Live shift map ({points.length} {points.length === 1 ? "pin" : "pins"})
          </span>
          <span
            style={{
              fontSize: 12,
              color: isLight ? "var(--spark-text-meta, rgba(23, 26, 28,0.64))" : "var(--spark-text-meta)",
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
            borderRadius: "var(--spark-radius-control)",
            border: isLight
              ? "1px solid var(--spark-border, rgba(23, 26, 28, 0.14))"
              : "1px solid var(--spark-border)",
            background: "transparent",
            color: isLight ? "var(--spark-text, #171a1c)" : "var(--spark-text)",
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
              ? "1px solid var(--spark-border, rgba(23, 26, 28, 0.1))"
              : "1px solid var(--spark-border)",
            position: "relative",
            overflow: "hidden",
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
              onClick={() => setSelectedId(null)}
              style={{ width: "100%", height: "100%" }}
            >
              <SparkGoogleClusters
                pins={pins}
                onSelect={setSelectedId}
                groupNoun="shifts"
              />
              <MapOverlayAnchor
                position={
                  selectedPoint
                    ? { lat: selectedPoint.lat, lng: selectedPoint.lng }
                    : null
                }
                cardRef={cardRef}
                arrowRef={arrowRef}
                pinOffset={16}
                arrowBorderColor={arrowBorderColor}
              />
            </GMap>

            <SparkMapPopoverShell
              open={Boolean(selectedPoint)}
              onClose={() => setSelectedId(null)}
              cardRef={cardRef}
              arrowRef={arrowRef}
              tone={tone}
              eyebrow={selectedPoint?.kind === "ba_gps" ? "Live BA GPS" : "Live shift"}
              title={selectedPoint?.title ?? ""}
              testId="live-shift-map-pin-card"
            >
              {selectedPoint ? (
                <div className="space-y-1.5">
                  <p className="m-0 text-[12px]">{selectedPoint.subtitle}</p>
                  {hasWorkspaceSession && selectedPoint.address ? (
                    <p
                      className="m-0 text-xs"
                      style={{
                        color: isLight ? "#5b6469" : "#8b9498",
                      }}
                    >
                      {selectedPoint.address}
                    </p>
                  ) : null}
                  <div
                    className="flex flex-wrap items-center gap-2 pt-2 mt-2"
                    style={{ borderTop: `1px solid ${arrowBorderColor}` }}
                  >
                    {hasWorkspaceSession && selectedPoint.requestUuid ? (
                      <Link
                        to={`/request/view/${selectedPoint.requestUuid}`}
                        className="spark-btn-ghost !px-2 !py-1 !text-xs font-semibold no-underline"
                      >
                        Open request
                      </Link>
                    ) : null}
                    {hasWorkspaceSession && selectedPoint.storeName ? (
                      <button
                        type="button"
                        className="spark-btn-ghost !px-2 !py-1 !text-xs font-medium"
                        onClick={() =>
                          useStoreSheetStore.getState().openStoreSheet({
                            storeName: selectedPoint.storeName!,
                            address: selectedPoint.address ?? null,
                            fallbackTitle: selectedPoint.storeName!,
                          })
                        }
                      >
                        Store details
                      </button>
                    ) : null}
                    <a
                      href={mapDirectionsHref({
                        lat: selectedPoint.lat,
                        lng: selectedPoint.lng,
                      })}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-xs font-medium underline underline-offset-2 ml-auto"
                      style={{ color: isLight ? "#434a4e" : "#c5cbcd" }}
                    >
                      Directions ↗
                    </a>
                  </div>
                </div>
              ) : null}
            </SparkMapPopoverShell>
          </SparkMapProvider>
        </div>
      ) : null}
    </div>
  );
};

export default LiveShiftMapPanel;
