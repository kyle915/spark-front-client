/// <reference types="google.maps" />
import { useEffect, useMemo, useRef } from "react";
import { useMap, useMapsLibrary } from "@vis.gl/react-google-maps";
import {
  MarkerClusterer,
  defaultOnClusterClickHandler,
  type Renderer,
} from "@googlemaps/markerclusterer";
import { clusterSize, clusterSvg, svgDataUrl } from "./markerIcons";

export type SparkGooglePin = {
  id: string;
  position: { lat: number; lng: number };
  /** The mark, as SVG text (see markerIcons.ts). */
  svg: string;
  size: number;
  title?: string;
};

export type SparkGoogleClusterClick = {
  pinIds: string[];
  position: { lat: number; lng: number };
  zoomIn: () => void;
};

/**
 * Pins that group into a count when they would overlap, and split apart as
 * the map zooms in. Clicking a group zooms to its stores, or hands the cluster
 * membership to `onClusterClick` when the caller renders a breakdown card.
 *
 * Image markers, not AdvancedMarkers: those need a `mapId`, and a map with a
 * `mapId` ignores the shared map style. The camera is not moved here — that
 * is MapCamera's job.
 */
export function SparkGoogleClusters({
  pins,
  onSelect,
  onHover,
  onClusterClick,
  groupNoun = "stores",
}: {
  pins: ReadonlyArray<SparkGooglePin>;
  onSelect: (id: string) => void;
  onHover?: (id: string | null) => void;
  onClusterClick?: (cluster: SparkGoogleClusterClick) => void;
  /** For a group's tooltip: "12 stores". */
  groupNoun?: string;
}) {
  const map = useMap();
  // Size / Point and Marker only exist once their libraries have loaded.
  const core = useMapsLibrary("core");
  const markerLib = useMapsLibrary("marker");
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;
  const onHoverRef = useRef(onHover);
  onHoverRef.current = onHover;
  const onClusterClickRef = useRef(onClusterClick);
  onClusterClickRef.current = onClusterClick;
  const pinsRef = useRef(pins);
  pinsRef.current = pins;

  const signature = useMemo(
    () =>
      pins
        .map((p) => `${p.id}:${p.position.lat}:${p.position.lng}:${p.size}:${p.svg.length}:${p.title ?? ""}`)
        .join("|"),
    [pins],
  );

  useEffect(() => {
    if (!map || !core || !markerLib) return;
    const current = pinsRef.current;
    if (current.length === 0) return;

    const icons = new Map<string, google.maps.Icon>();
    const iconFor = (svg: string, size: number): google.maps.Icon => {
      const key = `${size}|${svg}`;
      let icon = icons.get(key);
      if (!icon) {
        icon = {
          url: svgDataUrl(svg),
          scaledSize: new core.Size(size, size),
          anchor: new core.Point(size / 2, size / 2),
        };
        icons.set(key, icon);
      }
      return icon;
    };

    const markerToPinId = new Map<google.maps.Marker, string>();
    const markers = current.map((pin) => {
      const marker = new markerLib.Marker({
        position: pin.position,
        icon: iconFor(pin.svg, pin.size),
        title: pin.title,
      });
      markerToPinId.set(marker, pin.id);
      marker.addListener("click", () => onSelectRef.current(pin.id));
      marker.addListener("mouseover", () => onHoverRef.current?.(pin.id));
      marker.addListener("mouseout", () => onHoverRef.current?.(null));
      return marker;
    });

    const renderer: Renderer = {
      render: ({ count, position }) => {
        const size = clusterSize(count);
        return new markerLib.Marker({
          position,
          icon: iconFor(clusterSvg(size), size),
          label: {
            text: count.toLocaleString("en-US"),
            color: "#ffffff",
            fontSize: "12px",
            fontWeight: "600",
            fontFamily: "'Space Grotesk', system-ui, sans-serif",
          },
          title: `${count.toLocaleString("en-US")} ${groupNoun}`,
          // Groups sit above single pins; bigger groups above smaller ones.
          zIndex: 1000 + count,
        });
      },
    };

    const clusterer = new MarkerClusterer({
      map,
      markers,
      renderer,
      onClusterClick: (event, cluster, targetMap) => {
        const handler = onClusterClickRef.current;
        if (!handler) {
          defaultOnClusterClickHandler(event, cluster, targetMap);
          return;
        }
        const pinIds: string[] = [];
        for (const m of cluster.markers ?? []) {
          const id = markerToPinId.get(m as google.maps.Marker);
          if (id) pinIds.push(id);
        }
        if (pinIds.length === 0) {
          defaultOnClusterClickHandler(event, cluster, targetMap);
          return;
        }
        const pos = cluster.position;
        const lat = typeof pos.lat === "function" ? pos.lat() : Number(pos.lat);
        const lng = typeof pos.lng === "function" ? pos.lng() : Number(pos.lng);
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
          defaultOnClusterClickHandler(event, cluster, targetMap);
          return;
        }
        handler({
          pinIds,
          position: { lat, lng },
          zoomIn: () => {
            if (cluster.bounds) {
              targetMap.fitBounds(cluster.bounds);
            } else {
              defaultOnClusterClickHandler(event, cluster, targetMap);
            }
          },
        });
      },
    });
    return () => {
      clusterer.clearMarkers();
      // Detach the overlay too, or its map listeners outlive this effect.
      (clusterer as unknown as { setMap: (m: null) => void }).setMap(null);
    };
    // `signature` is the identity of the pin set; pins are read through a ref.
  }, [map, core, markerLib, signature, groupNoun]);

  return null;
}

export default SparkGoogleClusters;
