import { useState, Suspense, useEffect, useMemo, useRef } from "react";
import { Circle } from "@vis.gl/react-google-maps";
import { useLazyLoadQuery } from "react-relay";

import Layout from "@/layout/Layout";
import InteractiveMap from "@/shared/InteractiveMap";
import { dotPinSvg } from "@/shared/map/markerIcons";
import { MapOverlayAnchor, SparkMapPopoverShell } from "@/shared/map/MapOverlayAnchor";
import { mapDirectionsHref } from "@/shared/map/mapPopoverPlacement";
import {
  SparkGoogleClusters,
  type SparkGooglePin,
} from "@/shared/map/SparkGoogleClusters";
import { STATUS_COLOR } from "@/shared/map/sparkMapTokens";
import { SvgMarker } from "@/shared/map/SvgMarker";
import { useSparkMapStyle } from "@/shared/map/useSparkMapStyle";
import { useAuthStore } from "@/store/authStore";

import { TodayEventsCoordinatesQuery } from "@/api/queries/TodayEventsCoordinatesQuery";
import type { TodayEventsCoordinatesQuery as TodayEventsCoordinatesQueryType } from "@/api/queries/__generated__/TodayEventsCoordinatesQuery.graphql";

import { ExternalLink, LocateFixed, MapPin } from "lucide-react";

const searchCenterSvg = dotPinSvg(STATUS_COLOR.scheduled, 18);
const eventPinSvg = dotPinSvg(STATUS_COLOR.unvisited, 18);

// =========================
// EVENTS LAYER
// =========================
const EventsMapLayer = ({
  coordinates,
  range,
  unit,
}: {
  coordinates: number[];
  range: number;
  unit: "MILES";
}) => {
  const { tenantId } = useAuthStore();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const eventCardRef = useRef<HTMLDivElement | null>(null);
  const eventArrowRef = useRef<HTMLSpanElement | null>(null);

  const data = useLazyLoadQuery<TodayEventsCoordinatesQueryType>(
    TodayEventsCoordinatesQuery,
    {
      coordinates,
      range,
      unit,
      filters: { tenantId: tenantId || "" },
    },
    { fetchPolicy: "store-or-network" },
  );

  const events = useMemo(
    () => data.todayEventsCoordinates?.edges ?? [],
    [data.todayEventsCoordinates],
  );

  const { pins, byId } = useMemo(() => {
    const nextPins: SparkGooglePin[] = [];
    const map = new Map<
      string,
      {
        name: string;
        address: string;
        type: string;
        status: string;
        startTime: string;
        endTime: string;
        position: { lat: number; lng: number };
      }
    >();

    for (const { node } of events) {
      const coords = node.request?.coordinates;
      if (typeof coords?.[0] !== "number" || typeof coords?.[1] !== "number") {
        continue;
      }
      const position = { lat: coords[0], lng: coords[1] };
      nextPins.push({
        id: node.id,
        position,
        svg: eventPinSvg,
        size: 18,
        title: node.name ?? "Event",
      });
      map.set(node.id, {
        name: node.name ?? "Event",
        address: node.address ?? "",
        type: node.eventType?.name ?? "",
        status: node.status?.name ?? "",
        startTime: node.startTime ?? "",
        endTime: node.endTime ?? "",
        position,
      });
    }

    return { pins: nextPins, byId: map };
  }, [events]);

  const selected = selectedId ? (byId.get(selectedId) ?? null) : null;

  if (events.length === 0) {
    return (
      <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-10">
        <div
          className="px-4 py-3 rounded-xl text-sm"
          style={{
            background: "var(--spark-surface)",
            border: "1px solid var(--spark-border)",
            color: "var(--spark-text-secondary)",
          }}
        >
          No events found in this area
        </div>
      </div>
    );
  }

  return (
    <>
      <SparkGoogleClusters
        pins={pins}
        onSelect={setSelectedId}
        groupNoun="events"
      />
      {selected && (
        <>
          <MapOverlayAnchor
            position={selected.position}
            cardRef={eventCardRef}
            arrowRef={eventArrowRef}
            pinOffset={18}
            defaultCardWidth={268}
            defaultCardHeight={148}
          />
          <SparkMapPopoverShell
            open
            onClose={() => setSelectedId(null)}
            cardRef={eventCardRef}
            arrowRef={eventArrowRef}
            eyebrow={
              [selected.type, selected.status].filter(Boolean).join(" · ") ||
              "Event"
            }
            title={selected.name}
            widthClassName="w-[min(268px,calc(100%-24px))]"
          >
            <div className="space-y-1.5">
              {selected.address ? (
                <p className="m-0 text-xs">{selected.address}</p>
              ) : null}
              {selected.startTime || selected.endTime ? (
                <p className="m-0 text-[11px] tab-num" style={{ color: "var(--spark-text-meta)" }}>
                  {selected.startTime} – {selected.endTime}
                </p>
              ) : null}
              <a
                href={mapDirectionsHref(selected.position)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[11px] font-semibold no-underline hover:underline pt-0.5"
                style={{ color: "var(--spark-text)" }}
              >
                <span>Directions</span>
                <ExternalLink size={11} aria-hidden="true" />
              </a>
            </div>
          </SparkMapPopoverShell>
        </>
      )}
    </>
  );
};

// =========================
// PAGE
// =========================
const TodayEventsMap = () => {
  const [center, setCenter] = useState<[number, number]>([40.7128, -74.006]);
  const [range, setRange] = useState(35);
  const [centerInfoOpen, setCenterInfoOpen] = useState(false);
  const centerCardRef = useRef<HTMLDivElement | null>(null);
  const centerArrowRef = useRef<HTMLSpanElement | null>(null);
  const { appearance } = useSparkMapStyle();
  const unit = "MILES";

  // ===== Actions =====
  const locateUser = () => {
    navigator.geolocation?.getCurrentPosition((pos) =>
      setCenter([pos.coords.latitude, pos.coords.longitude]),
    );
  };

  useEffect(() => {
    locateUser();
  }, []);

  const radius = useMemo(() => range * 1609.34, [range]);
  const centerLatLng = useMemo(
    () => ({ lat: center[0], lng: center[1] }),
    [center],
  );
  const circleColor = appearance === "light" ? "#1f5fa8" : "#f2f3ee";

  return (
    <Layout>
      <div className="flex flex-col gap-2 mb-4">
        <div className="flex items-center gap-2.5 text-3xl font-bold" style={{ color: "var(--spark-text)" }}>
          <div
            className="p-2 rounded-xl"
            style={{
              background: "var(--spark-surface-2)",
              border: "1px solid var(--spark-border)",
              color: "var(--spark-text)",
            }}
          >
            <MapPin className="w-6 h-6" strokeWidth={1.75} />
          </div>
          <h1 className="display m-0">Nearby Events</h1>
        </div>

        <p className="text-sm m-0" style={{ color: "var(--spark-text-meta)" }}>
          Showing events around the selected location
        </p>
      </div>

      <div className="spark-card w-full">
        <div className="p-6 md:p-8 space-y-6">
          <div className="flex flex-col h-[calc(100dvh-140px)] gap-4">
            {/* =========================
                CONTROL PANEL
            ========================= */}
            <div className="flex justify-end gap-6 rounded-xl">
              <div className="flex flex-wrap items-center gap-5">
                {/* LOCATION ACTIONS */}
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    className="spark-btn-ghost !py-1.5 !px-3 !text-xs inline-flex items-center gap-2 cursor-pointer"
                    onClick={locateUser}
                  >
                    <LocateFixed className="w-4 h-4" strokeWidth={1.75} />
                    My location
                  </button>
                </div>

                {/* DIVIDER */}
                <div
                  className="hidden md:block h-6 w-px"
                  style={{ background: "var(--spark-border)" }}
                />

                <div className="flex flex-col gap-2">
                  {/* RANGE */}
                  <div className="w-56 space-y-1">
                    <div
                      className="flex justify-between items-center text-xs"
                      style={{ color: "var(--spark-text-meta)" }}
                    >
                      <span>Radius</span>
                      <span
                        className="font-medium tab-num"
                        style={{ color: "var(--spark-text)" }}
                      >
                        {range} miles
                      </span>
                    </div>
                    <input
                      type="range"
                      min={35}
                      max={75}
                      value={range}
                      onChange={(e) => setRange(Number(e.target.value))}
                      aria-label="Search radius in miles"
                      className="w-full cursor-pointer accent-[var(--spark-accent-lime)]"
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* =========================
                MAP
            ========================= */}
            <InteractiveMap
              center={center}
              zoom={11}
              height="flex-1 min-h-[360px]"
              onMapClick={(lat, lng) => setCenter([lat, lng])}
            >
              <SvgMarker
                position={centerLatLng}
                svg={searchCenterSvg}
                size={18}
                title="Search center"
                onClick={() => setCenterInfoOpen((prev) => !prev)}
              />
              {centerInfoOpen && (
                <>
                  <MapOverlayAnchor
                    position={centerLatLng}
                    cardRef={centerCardRef}
                    arrowRef={centerArrowRef}
                    pinOffset={18}
                    defaultCardWidth={236}
                    defaultCardHeight={104}
                  />
                  <SparkMapPopoverShell
                    open
                    onClose={() => setCenterInfoOpen(false)}
                    cardRef={centerCardRef}
                    arrowRef={centerArrowRef}
                    title="Search center"
                    widthClassName="w-[min(236px,calc(100%-24px))]"
                  >
                    <p className="m-0 text-xs">
                      Events are searched around this point ({range} mi radius).
                    </p>
                  </SparkMapPopoverShell>
                </>
              )}

              <Circle
                center={centerLatLng}
                radius={radius}
                clickable={false}
                strokeColor={circleColor}
                strokeOpacity={0.65}
                strokeWeight={1.5}
                fillColor={circleColor}
                fillOpacity={0.08}
              />

              <Suspense
                fallback={
                  <div className="absolute top-4 left-4 chip chip-sm chip-muted animate-pulse z-10">
                    Loading events…
                  </div>
                }
              >
                <EventsMapLayer
                  coordinates={center}
                  range={range}
                  unit={unit}
                />
              </Suspense>
            </InteractiveMap>
          </div>
        </div>
      </div>
    </Layout>
  );
};

export default TodayEventsMap;
