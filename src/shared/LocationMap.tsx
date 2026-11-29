import { useEffect, useMemo, useRef, useState, type FC } from "react";
import { InfoWindow, Map as GMap, useMap } from "@vis.gl/react-google-maps";
import MapSearchControl from "./MapSearchControl";
import type { LatLng } from "./map/mapFit";
import { PIN_INK, dotPinSvg } from "./map/markerIcons";
import {
  SPARK_GOOGLE_MAPS_ATTRIBUTION_IDS,
  SparkMapFallback,
  SparkMapProvider,
  getGoogleMapsApiKey,
  useMapsAuthFailure,
} from "./map/SparkMapProvider";
import { STATUS_COLOR } from "./map/sparkMapTokens";
import { SvgMarker } from "./map/SvgMarker";
import { useSparkMapStyle } from "./map/useSparkMapStyle";

type CoordinateValue = number | string | null | undefined;

const markerSvg = dotPinSvg(STATUS_COLOR.recent, 18);

const toNumber = (value: CoordinateValue): number => {
  if (typeof value === "number") {
    return value;
  }

  if (typeof value === "string") {
    const parsed = Number.parseFloat(value);
    return Number.isFinite(parsed) ? parsed : Number.NaN;
  }

  return Number.NaN;
};

interface Props {
  coordinates?: readonly CoordinateValue[] | null;
  label?: string | null;
  address?: string | null;
  zoom?: number;
  apiKey?: string;
}

const PanToMarker: FC<{ lat: number; lng: number; minZoom?: number }> = ({
  lat,
  lng,
  minZoom = 13,
}) => {
  const map = useMap();
  const initialRef = useRef<LatLng>({ lat, lng });
  const prevRef = useRef<LatLng | null>(null);

  useEffect(() => {
    if (!map) return;
    const prev = prevRef.current;
    if (!prev) {
      if (lat !== initialRef.current.lat || lng !== initialRef.current.lng) {
        const currentZoom = map.getZoom() ?? 0;
        if (currentZoom < minZoom) {
          map.setZoom(minZoom);
        }
        map.panTo({ lat, lng });
      }
      prevRef.current = { lat, lng };
      return;
    }
    if (prev.lat === lat && prev.lng === lng) return;

    const currentZoom = map.getZoom() ?? 0;
    if (currentZoom < minZoom) {
      map.setZoom(minZoom);
    }
    map.panTo({ lat, lng });
    prevRef.current = { lat, lng };
  }, [map, lat, lng, minZoom]);

  return null;
};

const LocationMap: FC<Props> = ({
  coordinates,
  label,
  address,
  zoom = 13,
  apiKey,
}) => {
  const mapStyle = useSparkMapStyle();
  const authFailed = useMapsAuthFailure();
  const resolvedApiKey = apiKey ?? getGoogleMapsApiKey();
  const hasAuthFailure = Boolean(resolvedApiKey && authFailed);

  const lat = toNumber(coordinates?.[0]);
  const lng = toNumber(coordinates?.[1]);
  const hasValidCoordinates =
    Boolean(coordinates) &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180;

  const position = useMemo<LatLng>(
    () => (hasValidCoordinates ? { lat, lng } : { lat: 0, lng: 0 }),
    [hasValidCoordinates, lat, lng],
  );

  const [markerPosition, setMarkerPosition] = useState<LatLng>(position);
  const [activeLabel, setActiveLabel] = useState<string | null>(label ?? null);
  const [activeAddress, setActiveAddress] = useState<string | null>(
    address ?? null,
  );
  const [infoOpen, setInfoOpen] = useState(false);

  useEffect(() => {
    setMarkerPosition(position);
    setActiveLabel(label ?? null);
    setActiveAddress(address ?? null);
    setInfoOpen(false);
  }, [position, label, address]);

  if (!hasValidCoordinates) {
    return (
      <div className="rounded-2xl bg-base-300/60 border border-base-100/20 p-4 text-sm text-base-content/70">
        There are not enough coordinates to display this map.
      </div>
    );
  }

  if (!resolvedApiKey || hasAuthFailure) {
    return (
      <div className="spark-map-print-hide relative rounded-2xl overflow-hidden border border-base-100/20">
        <SparkMapFallback
          label={activeLabel}
          address={activeAddress}
          coordinates={markerPosition}
          authFailed={hasAuthFailure}
          className="h-64 w-full"
        />
      </div>
    );
  }

  return (
    <div className="spark-map-print-hide relative h-64 w-full rounded-2xl overflow-hidden border border-base-100/20">
      <SparkMapProvider apiKey={resolvedApiKey}>
        <GMap
          defaultCenter={markerPosition}
          defaultZoom={zoom}
          internalUsageAttributionIds={SPARK_GOOGLE_MAPS_ATTRIBUTION_IDS}
          styles={mapStyle.styles as never}
          backgroundColor={mapStyle.backgroundColor}
          gestureHandling="cooperative"
          mapTypeControl={false}
          streetViewControl={false}
          clickableIcons={false}
          style={{ width: "100%", height: "100%" }}
        >
          <PanToMarker
            lat={markerPosition.lat}
            lng={markerPosition.lng}
            minZoom={Math.max(zoom, 13)}
          />
          <SvgMarker
            position={markerPosition}
            svg={markerSvg}
            size={18}
            title={activeLabel ?? undefined}
            onClick={
              activeLabel || activeAddress
                ? () => setInfoOpen((prev) => !prev)
                : undefined
            }
          />
          {infoOpen && (activeLabel || activeAddress) && (
            <InfoWindow
              position={markerPosition}
              pixelOffset={[0, -10]}
              onCloseClick={() => setInfoOpen(false)}
            >
              <div className="space-y-1" style={{ color: PIN_INK }}>
                {activeLabel && (
                  <p className="font-semibold text-sm m-0">{activeLabel}</p>
                )}
                {activeAddress && (
                  <p className="text-xs opacity-80 m-0">{activeAddress}</p>
                )}
              </div>
            </InfoWindow>
          )}
          <MapSearchControl
            onSelect={(result) => {
              setMarkerPosition({ lat: result.lat, lng: result.lng });
              setActiveLabel(result.label);
              setActiveAddress(result.description || activeAddress);
              setInfoOpen(true);
            }}
            placeholder="Search on map"
          />
        </GMap>
      </SparkMapProvider>
    </div>
  );
};

export default LocationMap;
