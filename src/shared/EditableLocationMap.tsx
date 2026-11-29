import { useCallback, useEffect, useMemo, useRef, useState, type FC } from "react";
import { Map as GMap, useMap } from "@vis.gl/react-google-maps";
import MapSearchControl from "./MapSearchControl";
import type { LatLng } from "./map/mapFit";
import { dotPinSvg } from "./map/markerIcons";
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

const markerSvg = dotPinSvg(STATUS_COLOR.scheduled, 18);

const DEFAULT_CENTER: LatLng = { lat: 40.7128, lng: -74.006 }; // New York City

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
  onChange?: (coordinates: number[] | null) => void;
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

const EditableLocationMap: FC<Props> = ({
  coordinates,
  onChange,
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
    () => (hasValidCoordinates ? { lat, lng } : DEFAULT_CENTER),
    [hasValidCoordinates, lat, lng],
  );
  const [markerPosition, setMarkerPosition] = useState<LatLng>(position);

  useEffect(() => {
    setMarkerPosition(position);
  }, [position]);

  const handleMapClick = useCallback(
    (clickedLat: number, clickedLng: number) => {
      if (onChange) {
        onChange([clickedLat, clickedLng]);
      }
      setMarkerPosition({ lat: clickedLat, lng: clickedLng });
    },
    [onChange],
  );

  const handleClear = useCallback(() => {
    if (onChange) {
      onChange(null);
    }
    setMarkerPosition(DEFAULT_CENTER);
  }, [onChange]);

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <label className="label">
          <span className="label-text">Coordinates</span>
        </label>
        {hasValidCoordinates && (
          <button
            type="button"
            onClick={handleClear}
            className="btn btn-ghost btn-sm"
          >
            Clear
          </button>
        )}
      </div>

      <div className="relative z-0 h-64 w-full rounded-2xl overflow-hidden border border-base-100/20">
        {!resolvedApiKey || hasAuthFailure ? (
          <>
            <SparkMapFallback
              coordinates={hasValidCoordinates ? markerPosition : null}
              authFailed={hasAuthFailure}
              message={
                hasAuthFailure
                  ? undefined
                  : "Map preview unavailable — use the search box to set coordinates."
              }
              className="h-64 w-full pt-14"
            />
            <MapSearchControl
              onSelect={(result) => handleMapClick(result.lat, result.lng)}
              placeholder="Search location"
            />
          </>
        ) : (
          <SparkMapProvider apiKey={resolvedApiKey}>
            <GMap
              defaultCenter={markerPosition}
              defaultZoom={zoom}
              onClick={(e) => {
                if (e.detail.latLng) {
                  handleMapClick(e.detail.latLng.lat, e.detail.latLng.lng);
                }
              }}
              internalUsageAttributionIds={SPARK_GOOGLE_MAPS_ATTRIBUTION_IDS}
              styles={mapStyle.styles as never}
              backgroundColor={mapStyle.backgroundColor}
              gestureHandling="greedy"
              mapTypeControl={false}
              streetViewControl={false}
              clickableIcons={false}
              style={{ width: "100%", height: "100%" }}
            >
              <PanToMarker
                lat={markerPosition.lat}
                lng={markerPosition.lng}
                minZoom={13}
              />
              <SvgMarker
                position={markerPosition}
                svg={markerSvg}
                size={18}
                draggable
                onDragEnd={(pos) => handleMapClick(pos.lat, pos.lng)}
              />
              <MapSearchControl
                onSelect={(result) => handleMapClick(result.lat, result.lng)}
                placeholder="Search location"
              />
            </GMap>
          </SparkMapProvider>
        )}
      </div>

      {hasValidCoordinates ? (
        <p className="text-sm text-base-content/70">
          Latitude: {lat.toFixed(6)}, Longitude: {lng.toFixed(6)}
        </p>
      ) : (
        <p className="text-sm text-base-content/70">
          Click on the map to set coordinates
        </p>
      )}
    </div>
  );
};

export default EditableLocationMap;
