import { useEffect, useMemo, useRef, useState, type FC } from "react";
import { Map as GMap, useMap } from "@vis.gl/react-google-maps";
import { ExternalLink } from "lucide-react";
import MapSearchControl from "./MapSearchControl";
import type { LatLng } from "./map/mapFit";
import { dotPinSvg } from "./map/markerIcons";
import { MapOverlayAnchor, SparkMapPopoverShell } from "./map/MapOverlayAnchor";
import { mapDirectionsHref } from "./map/mapPopoverPlacement";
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
  heightClassName?: string;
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
  heightClassName = "h-64",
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
  const popoverCardRef = useRef<HTMLDivElement | null>(null);
  const popoverArrowRef = useRef<HTMLSpanElement | null>(null);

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
      <div
        className={`spark-map-print-hide relative w-full ${heightClassName} rounded-2xl overflow-hidden border border-base-100/20`}
      >
        <SparkMapFallback
          label={activeLabel}
          address={activeAddress}
          coordinates={markerPosition}
          authFailed={hasAuthFailure}
          className="h-full w-full"
        />
      </div>
    );
  }

  return (
    <div
      className={`spark-map-print-hide relative w-full ${heightClassName} rounded-2xl overflow-hidden border border-base-100/20`}
    >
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
            <MapOverlayAnchor
              position={markerPosition}
              cardRef={popoverCardRef}
              arrowRef={popoverArrowRef}
              pinOffset={18}
              defaultCardWidth={260}
              defaultCardHeight={124}
            />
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
        <SparkMapPopoverShell
          open={infoOpen && Boolean(activeLabel || activeAddress)}
          onClose={() => setInfoOpen(false)}
          cardRef={popoverCardRef}
          arrowRef={popoverArrowRef}
          title={activeLabel || "Location"}
          widthClassName="w-[min(260px,calc(100%-24px))]"
        >
          <div className="space-y-2">
            {activeAddress ? <p className="m-0 text-xs">{activeAddress}</p> : null}
            <a
              href={mapDirectionsHref(markerPosition)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-[11px] font-semibold no-underline hover:underline"
              style={{ color: "var(--spark-text)" }}
            >
              <span>Directions</span>
              <ExternalLink size={11} aria-hidden="true" />
            </a>
          </div>
        </SparkMapPopoverShell>
      </SparkMapProvider>
    </div>
  );
};

export default LocationMap;
