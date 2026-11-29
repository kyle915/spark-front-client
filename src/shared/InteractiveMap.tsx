import {
  useEffect,
  useMemo,
  useRef,
  type FC,
  type ReactNode,
} from "react";
import { Map as GMap, useMap } from "@vis.gl/react-google-maps";
import MapSearchControl from "./MapSearchControl";
import type { LatLng } from "./map/mapFit";
import {
  SPARK_GOOGLE_MAPS_ATTRIBUTION_IDS,
  SparkMapFallback,
  SparkMapProvider,
  getGoogleMapsApiKey,
  useMapsAuthFailure,
} from "./map/SparkMapProvider";
import { useSparkMapStyle } from "./map/useSparkMapStyle";

export type LatLngInput =
  | readonly [number, number]
  | { readonly lat: number; readonly lng: number };

function normalizeLatLng(input: LatLngInput): LatLng {
  if (Array.isArray(input)) {
    return { lat: input[0], lng: input[1] };
  }
  const obj = input as { readonly lat: number; readonly lng: number };
  return { lat: obj.lat, lng: obj.lng };
}

const PanToCenter: FC<{ lat: number; lng: number; minZoom?: number }> = ({
  lat,
  lng,
  minZoom = 12,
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

interface InteractiveMapProps {
  center: LatLngInput;
  zoom?: number;
  height?: string;
  children?: ReactNode;
  onMapClick?: (lat: number, lng: number) => void;
  className?: string;
  showSearch?: boolean;
  apiKey?: string;
}

const InteractiveMap: FC<InteractiveMapProps> = ({
  center,
  zoom = 12,
  height = "h-full min-h-[240px]",
  children,
  onMapClick,
  className = "",
  showSearch = true,
  apiKey,
}) => {
  const mapStyle = useSparkMapStyle();
  const authFailed = useMapsAuthFailure();
  const resolvedApiKey = apiKey ?? getGoogleMapsApiKey();
  const hasAuthFailure = Boolean(resolvedApiKey && authFailed);
  const centerLatLng = useMemo(() => normalizeLatLng(center), [center]);

  return (
    <div
      className={`relative rounded-2xl overflow-hidden border border-base-100/20 ${height} ${className}`}
    >
      {!resolvedApiKey || hasAuthFailure ? (
        <>
          <SparkMapFallback
            coordinates={centerLatLng}
            authFailed={hasAuthFailure}
            className="h-full w-full min-h-[240px] pt-14"
          />
          {showSearch && (
            <MapSearchControl
              onSelect={(result) => onMapClick?.(result.lat, result.lng)}
              placeholder="Search location"
            />
          )}
        </>
      ) : (
        <SparkMapProvider apiKey={resolvedApiKey}>
          <GMap
            defaultCenter={centerLatLng}
            defaultZoom={zoom}
            onClick={
              onMapClick
                ? (e) => {
                    if (e.detail.latLng) {
                      onMapClick(e.detail.latLng.lat, e.detail.latLng.lng);
                    }
                  }
                : undefined
            }
            internalUsageAttributionIds={SPARK_GOOGLE_MAPS_ATTRIBUTION_IDS}
            styles={mapStyle.styles as never}
            backgroundColor={mapStyle.backgroundColor}
            gestureHandling="greedy"
            mapTypeControl={false}
            streetViewControl={false}
            clickableIcons={false}
            style={{ width: "100%", height: "100%" }}
          >
            <PanToCenter
              lat={centerLatLng.lat}
              lng={centerLatLng.lng}
              minZoom={Math.min(zoom, 12)}
            />
            {children}
            {showSearch && (
              <MapSearchControl
                onSelect={(result) => onMapClick?.(result.lat, result.lng)}
                placeholder="Search location"
              />
            )}
          </GMap>
        </SparkMapProvider>
      )}
    </div>
  );
};

export default InteractiveMap;
