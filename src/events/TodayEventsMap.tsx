import { useState, Suspense, useEffect, useMemo } from "react";
import { Circle, InfoWindow } from "@vis.gl/react-google-maps";
import { useLazyLoadQuery } from "react-relay";

import Layout from "@/layout/Layout";
import InteractiveMap from "@/shared/InteractiveMap";
import { PIN_INK, dotPinSvg } from "@/shared/map/markerIcons";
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

import { LocateFixed, MapPin } from "lucide-react";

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
        <div className="bg-base-200/80 backdrop-blur-sm p-4 rounded-xl text-sm">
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
        <InfoWindow
          key={`ev-${selectedId}`}
          position={selected.position}
          pixelOffset={[0, -10]}
          onCloseClick={() => setSelectedId(null)}
        >
          <div style={{ minWidth: 200, color: PIN_INK, fontSize: 13 }}>
            <p className="font-semibold m-0">{selected.name}</p>
            {selected.address ? (
              <p className="text-xs mt-1 mb-0">{selected.address}</p>
            ) : null}
            <p className="text-[11px] mt-1.5 mb-0">
              {selected.type} · {selected.status}
            </p>
            <p className="text-[11px] mt-0.5 mb-0">
              {selected.startTime} – {selected.endTime}
            </p>
          </div>
        </InfoWindow>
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
        <div className="flex items-center gap-2 text-3xl font-bold text-primary text-shadow-2xs text-shadow-primary-100">
          <div className="p-2 rounded-xl bg-primary/10 text-primary">
            <MapPin className="w-8 h-8" />
          </div>
          <h1>Nearby Events</h1>
        </div>

        <p className="text-sm text-base-content/60">
          Showing events around the selected location
        </p>
      </div>

      <div className="w-full rounded-3xl bg-base-200/80 text-base-content border border-base-100/30 shadow-2xl backdrop-blur-sm">
        <div className="p-8 md:p-10 space-y-8">
          <div className="flex flex-col h-[calc(100vh-100px)] gap-4">
            {/* =========================
                CONTROL PANEL
            ========================= */}
            <div className="flex justify-end gap-6 bg-base-200 rounded-2xl">
              <div className="flex flex-wrap items-center gap-5">
                {/* LOCATION ACTIONS */}
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    className="btn btn-sm btn-outline flex items-center gap-2"
                    onClick={locateUser}
                  >
                    <LocateFixed className="w-4 h-4" />
                    My location
                  </button>
                </div>

                {/* DIVIDER */}
                <div className="hidden md:block h-6 w-px bg-base-300" />

                <div className="flex flex-col gap-2 ">
                  {/* RANGE */}
                  <div className="w-56 space-y-1">
                    <div className="flex justify-between items-center text-xs text-base-content/60">
                      <span>Radius</span>
                      <span className="font-medium text-base-content">
                        {range} miles
                      </span>
                    </div>
                    <input
                      type="range"
                      min={35}
                      max={75}
                      value={range}
                      onChange={(e) => setRange(Number(e.target.value))}
                      className="range range-primary range-sm"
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
                <InfoWindow
                  position={centerLatLng}
                  pixelOffset={[0, -10]}
                  onCloseClick={() => setCenterInfoOpen(false)}
                >
                  <div className="text-sm" style={{ color: PIN_INK }}>
                    <strong>Search center</strong>
                    <p className="text-xs opacity-80 m-0 mt-0.5">
                      Events are searched around this point
                    </p>
                  </div>
                </InfoWindow>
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
                  <div className="absolute top-4 left-4 badge badge-ghost animate-pulse z-10">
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
