import React from "react";
import { InfoWindow, Map as GMap } from "@vis.gl/react-google-maps";
import { MapCamera } from "@/shared/map/MapCamera";
import { FIT_PADDING, fitTarget, US_DEFAULT, type LatLng } from "@/shared/map/mapFit";
import { dotPinSvg, PIN_INK } from "@/shared/map/markerIcons";
import {
  SPARK_GOOGLE_MAPS_ATTRIBUTION_IDS,
  SparkMapFallback,
  SparkMapProvider,
  useMapsAuthFailure,
} from "@/shared/map/SparkMapProvider";
import { SvgMarker } from "@/shared/map/SvgMarker";
import { useSparkMapStyle } from "@/shared/map/useSparkMapStyle";
import {
  CLIENT_LIVE_STATUS_META,
  formatLiveFloorLine,
  formatScheduledWindow,
  type ClientLiveStatus,
} from "./clientLiveHelpers";

export interface ClientLiveMapPin {
  eventUuid: string;
  store: string;
  city: string | null;
  state: string | null;
  startLocal: string | null;
  endLocal: string | null;
  clockInLocal: string | null;
  status: ClientLiveStatus;
  position: LatLng;
}

export const ClientLiveMapView: React.FC<{
  apiKey: string | undefined;
  pins: ReadonlyArray<ClientLiveMapPin>;
  fitKey: string;
  scope: string;
  selectedUuid: string | null;
  focus: { uuid: string; n: number } | null;
  onSelectPin: (uuid: string) => void;
  onCloseCard: () => void;
}> = ({
  apiKey,
  pins,
  fitKey,
  scope,
  selectedUuid,
  focus,
  onSelectPin,
  onCloseCard,
}) => {
  const mapStyle = useSparkMapStyle();
  const authFailed = useMapsAuthFailure();
  const hasAuthFailure = Boolean(apiKey && authFailed);

  const selected = pins.find((p) => p.eventUuid === selectedUuid) ?? null;
  const focusPin = focus
    ? pins.find((p) => p.eventUuid === focus.uuid) ?? null
    : null;
  const points = pins.map((p) => p.position);
  const initial = fitTarget(points);

  return (
    <div
      className="relative w-full h-[280px] sm:h-[320px] rounded-xl overflow-hidden"
      style={{
        border: "1px solid var(--spark-border)",
        background: "var(--spark-surface-2)",
      }}
    >
      {!apiKey || hasAuthFailure || pins.length === 0 ? (
        <SparkMapFallback
          className="w-full h-full"
          label="Today's live field map"
          authFailed={hasAuthFailure}
          message={
            pins.length === 0 && apiKey && !hasAuthFailure
              ? "Store coordinates are unavailable for today's activations; see the store feed below."
              : undefined
          }
        />
      ) : (
        <SparkMapProvider apiKey={apiKey}>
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
            fullscreenControl={false}
            clickableIcons={false}
            style={{ width: "100%", height: "100%" }}
          >
            {pins.map((pin) => {
              const meta = CLIENT_LIVE_STATUS_META[pin.status];
              const isSelected = pin.eventUuid === selectedUuid;
              const size = isSelected ? 26 : 20;
              return (
                <SvgMarker
                  key={pin.eventUuid}
                  position={pin.position}
                  svg={dotPinSvg(meta.color, size)}
                  size={size}
                  zIndex={isSelected ? 1000 : 10 + meta.rank}
                  title={`${pin.store} · ${meta.label}`}
                  onClick={() => onSelectPin(pin.eventUuid)}
                />
              );
            })}

            {selected ? (
              <InfoWindow
                key={`live-card-${selected.eventUuid}`}
                position={selected.position}
                pixelOffset={[0, -14]}
                onCloseClick={onCloseCard}
                headerContent={
                  <span
                    style={{
                      color: PIN_INK,
                      fontSize: 13,
                      fontWeight: 700,
                    }}
                  >
                    {selected.store}
                  </span>
                }
              >
                <div
                  style={{
                    color: PIN_INK,
                    fontSize: 12,
                    lineHeight: 1.45,
                    minWidth: 170,
                    maxWidth: 240,
                  }}
                >
                  {[selected.city, selected.state].filter(Boolean).length > 0 ? (
                    <p style={{ margin: 0 }}>
                      {[selected.city, selected.state].filter(Boolean).join(", ")}
                    </p>
                  ) : null}
                  {formatScheduledWindow(selected.startLocal, selected.endLocal) ? (
                    <p style={{ margin: "3px 0 0" }}>
                      {formatScheduledWindow(selected.startLocal, selected.endLocal)}
                    </p>
                  ) : null}
                  <p style={{ margin: "4px 0 0", fontWeight: 600 }}>
                    {formatLiveFloorLine(selected)}
                  </p>
                </div>
              </InfoWindow>
            ) : null}
          </GMap>
          <MapCamera
            points={points}
            fitKey={fitKey}
            scope={scope}
            focus={
              focus && focusPin
                ? { position: focusPin.position, n: focus.n }
                : null
            }
            showAllLabel="Show all stores"
          />
        </SparkMapProvider>
      )}
    </div>
  );
};

export default ClientLiveMapView;
