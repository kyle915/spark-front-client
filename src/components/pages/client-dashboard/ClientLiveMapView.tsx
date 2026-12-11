import React, { useMemo, useRef } from "react";
import { Map as GMap } from "@vis.gl/react-google-maps";
import { MapCamera } from "@/shared/map/MapCamera";
import { FIT_PADDING, fitTarget, US_DEFAULT, type LatLng } from "@/shared/map/mapFit";
import {
  MapOverlayAnchor,
  SparkMapPopoverShell,
} from "@/shared/map/MapOverlayAnchor";
import { mapDirectionsHref } from "@/shared/map/mapPopoverPlacement";
import { dotPinSvg } from "@/shared/map/markerIcons";
import {
  SPARK_GOOGLE_MAPS_ATTRIBUTION_IDS,
  SparkMapFallback,
  SparkMapProvider,
  useMapsAuthFailure,
} from "@/shared/map/SparkMapProvider";
import { SvgMarker } from "@/shared/map/SvgMarker";
import { useSparkMapStyle } from "@/shared/map/useSparkMapStyle";
import { useStoreSheetStore } from "@/store/storeSheetStore";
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
  const cardRef = useRef<HTMLDivElement | null>(null);
  const arrowRef = useRef<HTMLSpanElement | null>(null);
  const mapStyle = useSparkMapStyle();
  const authFailed = useMapsAuthFailure();
  const hasAuthFailure = Boolean(apiKey && authFailed);

  const points = useMemo(() => pins.map((p) => p.position), [pins]);
  const initial = useMemo(() => fitTarget(points), [points]);

  const selected = pins.find((p) => p.eventUuid === selectedUuid) ?? null;
  const focusPin = focus
    ? pins.find((p) => p.eventUuid === focus.uuid) ?? null
    : null;
  const selectedMeta = selected ? CLIENT_LIVE_STATUS_META[selected.status] : null;
  const placeLabel = selected
    ? [selected.city, selected.state].filter(Boolean).join(", ")
    : "";
  const windowLabel = selected
    ? formatScheduledWindow(selected.startLocal, selected.endLocal)
    : "";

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
            onClick={onCloseCard}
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

            <MapOverlayAnchor
              position={selected ? selected.position : null}
              cardRef={cardRef}
              arrowRef={arrowRef}
              pinOffset={16}
            />
          </GMap>

          <SparkMapPopoverShell
            open={Boolean(selected)}
            onClose={onCloseCard}
            cardRef={cardRef}
            arrowRef={arrowRef}
            tone="theme"
            eyebrow={
              selectedMeta ? (
                <span className="inline-flex items-center gap-1.5">
                  <span
                    className="inline-block w-2 h-2 rounded-full"
                    style={{ background: selectedMeta.color }}
                    aria-hidden="true"
                  />
                  {selectedMeta.label}
                </span>
              ) : null
            }
            title={selected?.store ?? ""}
            testId="client-live-map-pin-card"
          >
            {selected ? (
              <div className="space-y-1">
                {placeLabel ? (
                  <p className="m-0 text-[12px]" style={{ color: "var(--spark-text-meta)" }}>
                    {placeLabel}
                  </p>
                ) : null}
                {windowLabel ? (
                  <p className="m-0 text-[12px] tab-num">{windowLabel}</p>
                ) : null}
                <p
                  className="m-0 text-[12px] font-semibold"
                  style={{ color: "var(--spark-text)" }}
                >
                  {formatLiveFloorLine(selected)}
                </p>
                <div
                  className="flex flex-wrap items-center gap-2 pt-2 mt-2"
                  style={{ borderTop: "1px solid var(--spark-border)" }}
                >
                  <button
                    type="button"
                    className="spark-btn-ghost !px-2 !py-1 !text-[11px] font-semibold"
                    onClick={() =>
                      useStoreSheetStore.getState().openStoreSheet({
                        storeName: selected.store,
                        state: selected.state,
                        fallbackTitle: selected.store,
                      })
                    }
                  >
                    Store details
                  </button>
                  <a
                    href={mapDirectionsHref(selected.position)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[11px] font-medium underline underline-offset-2 ml-auto"
                    style={{ color: "var(--spark-text-secondary)" }}
                  >
                    Directions ↗
                  </a>
                </div>
              </div>
            ) : null}
          </SparkMapPopoverShell>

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
