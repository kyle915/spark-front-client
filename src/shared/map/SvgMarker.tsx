import { memo, useMemo } from "react";
import { Marker, useMapsLibrary } from "@vis.gl/react-google-maps";
import { svgDataUrl } from "./markerIcons";

export interface SvgMarkerProps {
  position: { lat: number; lng: number };
  svg: string;
  size: number;
  title?: string;
  zIndex?: number;
  opacity?: number;
  draggable?: boolean;
  clickable?: boolean;
  onClick?: () => void;
  onDragEnd?: (pos: { lat: number; lng: number }) => void;
}

/**
 * One pin drawn from SVG text, centred on its position.
 *
 * An image marker rather than an AdvancedMarker on purpose: AdvancedMarkers
 * need a `mapId`, and a map with a `mapId` ignores the shared map style
 * (sparkMapStyle.ts).
 *
 * Memoized with value comparison on `position` so parent re-renders do not
 * re-run `@vis.gl/react-google-maps`'s `marker.setOptions(...)` effect.
 */
export const SvgMarker = memo(
  function SvgMarker({
    position,
    svg,
    size,
    title,
    zIndex,
    opacity,
    draggable,
    clickable,
    onClick,
    onDragEnd,
  }: SvgMarkerProps) {
    // Size and Point only exist once the Maps library has loaded.
    const core = useMapsLibrary("core");
    // google.maps.Marker lives in the "marker" library; wait for it too.
    const markerLib = useMapsLibrary("marker");
    const icon = useMemo(
      () =>
        core
          ? {
              url: svgDataUrl(svg),
              scaledSize: new core.Size(size, size),
              anchor: new core.Point(size / 2, size / 2),
            }
          : null,
      [core, svg, size],
    );
    const stablePosition = useMemo(
      () => ({ lat: position.lat, lng: position.lng }),
      [position.lat, position.lng],
    );
    if (!icon || !markerLib) return null;
    return (
      <Marker
        position={stablePosition}
        icon={icon}
        title={title}
        zIndex={zIndex}
        opacity={opacity}
        draggable={draggable}
        {...(clickable !== undefined ? { clickable } : {})}
        onClick={onClick}
        onDragEnd={
          onDragEnd
            ? (e) => {
                if (e.latLng) {
                  onDragEnd({ lat: e.latLng.lat(), lng: e.latLng.lng() });
                }
              }
            : undefined
        }
      />
    );
  },
  (prev, next) =>
    prev.position.lat === next.position.lat &&
    prev.position.lng === next.position.lng &&
    prev.svg === next.svg &&
    prev.size === next.size &&
    prev.title === next.title &&
    prev.zIndex === next.zIndex &&
    prev.opacity === next.opacity &&
    prev.draggable === next.draggable &&
    prev.clickable === next.clickable &&
    prev.onClick === next.onClick &&
    prev.onDragEnd === next.onDragEnd,
);

export default SvgMarker;
