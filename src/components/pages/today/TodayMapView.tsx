import { useMemo, useRef, useState } from "react";
import { Map as GMap } from "@vis.gl/react-google-maps";
import { MapCamera } from "@/shared/map/MapCamera";
import { FIT_PADDING } from "@/shared/map/mapFit";
import {
  MapOverlayAnchor,
  SparkMapPopoverShell,
} from "@/shared/map/MapOverlayAnchor";
import { mapDirectionsHref } from "@/shared/map/mapPopoverPlacement";
import { phoneDotSvg } from "@/shared/map/markerIcons";
import {
  SPARK_GOOGLE_MAPS_ATTRIBUTION_IDS,
  SparkMapProvider,
  useMapsAuthFailure,
} from "@/shared/map/SparkMapProvider";
import { SvgMarker } from "@/shared/map/SvgMarker";
import { useSparkMapStyle } from "@/shared/map/useSparkMapStyle";
import { useStoreSheetStore } from "@/store/storeSheetStore";
import {
  LEGEND_ORDER,
  STATUS_META,
  US_DEFAULT,
  baMarkerTitle,
  cardLines,
  fitTarget,
  locationAgeWords,
  type BaMarker,
  type EventPin,
  type EventStatus,
  type LatLng,
  type NameFormatter,
} from "./todayMap";
import { statusPinSvg } from "./statusPinSvg";

/**
 * The Today map: one pin per event with a position, smaller dots for the
 * phones of people on the clock, a legend in words. All derivation lives in
 * todayMap.ts; this file only draws. The camera (MapCamera) and the map
 * style (useSparkMapStyle) are shared with the Account Map.
 */

/** The status mark: used on the map, in the legend, in list rows, on cards.
 *  One drawing (statusPinSvg.ts) for all of them. */
export function StatusPin({
  status,
  size = 28,
}: {
  status: EventStatus;
  size?: number;
}) {
  return (
    <span
      aria-hidden="true"
      style={{ display: "block", flexShrink: 0, width: size, height: size, lineHeight: 0 }}
      // Our own fixed SVG text built from a status and a number; no user input.
      dangerouslySetInnerHTML={{ __html: statusPinSvg(status, size) }}
    />
  );
}

function PhoneDot({ size = 12 }: { size?: number }) {
  return (
    <span
      aria-hidden="true"
      style={{ display: "block", flexShrink: 0, width: size, height: size, lineHeight: 0 }}
      dangerouslySetInnerHTML={{ __html: phoneDotSvg(size) }}
    />
  );
}

function EventCard({
  pin,
  nameOf,
  onOpenEvent,
}: {
  pin: EventPin;
  nameOf: NameFormatter;
  onOpenEvent: (uuid: string) => void;
}) {
  const c = cardLines(pin, nameOf);
  const storeTitle = pin.place || pin.name;
  return (
    <div className="space-y-1.5">
      {c.place ? (
        <p className="text-[12px] m-0" style={{ color: "var(--spark-text-meta)" }}>
          {c.place}
        </p>
      ) : null}
      <p
        className="flex items-center gap-1.5 text-[12px] font-medium m-0"
        style={{ color: "var(--spark-text)" }}
      >
        <StatusPin status={pin.status} size={16} />
        <span>
          {c.status} · {c.time}
        </span>
      </p>
      {c.people.length > 0 ? (
        <ul className="m-0 p-0 list-none space-y-0.5 text-[12px]">
          {c.people.map((line, i) => (
            <li key={`${i}-${line}`}>{line}</li>
          ))}
        </ul>
      ) : (
        <p className="text-[12px] m-0" style={{ color: "var(--spark-text-meta)" }}>
          {c.peopleNote}
        </p>
      )}
      {c.address ? (
        <p className="text-[11px] m-0" style={{ color: "var(--spark-text-meta)" }}>
          {c.address}
        </p>
      ) : null}
      <div
        className="flex flex-wrap items-center gap-2 pt-2 mt-2"
        style={{ borderTop: "1px solid var(--spark-border)" }}
      >
        <button
          type="button"
          className="spark-btn-ghost !px-2 !py-1 !text-[11px] font-semibold"
          onClick={() => onOpenEvent(pin.uuid)}
        >
          Open event
        </button>
        {storeTitle ? (
          <button
            type="button"
            className="spark-btn-ghost !px-2 !py-1 !text-[11px] font-medium"
            onClick={() =>
              useStoreSheetStore.getState().openStoreSheet({
                storeName: storeTitle,
                address: pin.address || null,
                fallbackTitle: storeTitle,
              })
            }
          >
            Store details
          </button>
        ) : null}
        {c.directionsUrl ? (
          <a
            href={c.directionsUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[11px] font-medium underline underline-offset-2 ml-auto"
            style={{ color: "var(--spark-text-secondary)" }}
          >
            Directions ↗
          </a>
        ) : null}
      </div>
    </div>
  );
}

export function MapLegend({ showPhones }: { showPhones: boolean }) {
  return (
    <ul
      className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs"
      style={{ color: "var(--spark-text-secondary)" }}
      aria-label="What the pins mean"
    >
      {LEGEND_ORDER.map((status) => (
        <li key={status} className="inline-flex items-center gap-1.5">
          <StatusPin status={status} size={16} />
          {STATUS_META[status].label}
        </li>
      ))}
      {showPhones ? (
        <li className="inline-flex items-center gap-1.5">
          <PhoneDot size={12} />
          Ambassador's phone
        </li>
      ) : null}
    </ul>
  );
}

export default function TodayMapView({
  apiKey,
  pins,
  bas,
  fitKey,
  scope,
  selectedUuid,
  focus,
  nameOf,
  onSelectPin,
  onCloseCard,
  onOpenEvent,
}: {
  apiKey: string | undefined;
  pins: ReadonlyArray<EventPin>;
  /** Already empty for brand clients. */
  bas: ReadonlyArray<BaMarker>;
  fitKey: string;
  scope: string;
  selectedUuid: string | null;
  /** Bumped by a list click: pan to this event's pin. */
  focus: { uuid: string; n: number } | null;
  nameOf: NameFormatter;
  onSelectPin: (uuid: string) => void;
  onCloseCard: () => void;
  onOpenEvent: (uuid: string) => void;
}) {
  const [openBa, setOpenBa] = useState<string | null>(null);
  const cardRef = useRef<HTMLDivElement | null>(null);
  const arrowRef = useRef<HTMLSpanElement | null>(null);
  const mapStyle = useSparkMapStyle();
  const authFailed = useMapsAuthFailure();
  const hasAuthFailure = Boolean(apiKey && authFailed);

  const points = useMemo<LatLng[]>(
    () => [...pins.map((p) => p.position), ...bas.map((b) => b.position)],
    [pins, bas],
  );
  const initial = useMemo(() => fitTarget(points), [points]);

  if (!apiKey) {
    return (
      <div className="absolute inset-0 grid place-items-center px-6">
        <p className="text-sm" style={{ color: "var(--spark-text-meta)" }}>
          The map is off: no Google Maps key is set for this build.
        </p>
      </div>
    );
  }

  if (hasAuthFailure) {
    return (
      <div className="absolute inset-0 grid place-items-center px-6 text-center">
        <p className="text-sm max-w-sm" style={{ color: "var(--spark-text-meta)" }}>
          Google rejected this site&rsquo;s Maps key, so the map can&rsquo;t
          draw. An admin needs to allow this origin on the Maps key in Google
          Cloud.
        </p>
      </div>
    );
  }

  const selected = pins.find((p) => p.uuid === selectedUuid) ?? null;
  const focusPin = focus ? pins.find((p) => p.uuid === focus.uuid) : null;
  const ba = openBa ? (bas.find((b) => b.key === openBa) ?? null) : null;
  const activePosition = selected
    ? selected.position
    : ba
      ? ba.position
      : null;

  const dismissPopover = () => {
    setOpenBa(null);
    onCloseCard();
  };

  return (
    <SparkMapProvider apiKey={apiKey}>
      <div className="relative w-full h-full overflow-hidden">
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
                  initial.kind === "single" ? initial.center : US_DEFAULT.center,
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
          fullscreenControl
          clickableIcons={false}
          onClick={dismissPopover}
          style={{ width: "100%", height: "100%" }}
        >
          {bas.map((b) => (
            <SvgMarker
              key={`ba-${b.key}`}
              position={b.position}
              svg={phoneDotSvg(14)}
              size={14}
              zIndex={1}
              opacity={b.stale ? 0.55 : 1}
              title={baMarkerTitle(b)}
              onClick={() => {
                onCloseCard();
                setOpenBa(b.key);
              }}
            />
          ))}

          {pins.map((p) => {
            const isSelected = p.uuid === selectedUuid;
            const size = isSelected ? 38 : 28;
            return (
              <SvgMarker
                key={`ev-${p.uuid}`}
                position={p.position}
                svg={statusPinSvg(p.status, size)}
                size={size}
                zIndex={isSelected ? 1000 : 10 + STATUS_META[p.status].rank}
                title={`${p.name}: ${STATUS_META[p.status].label}`}
                onClick={() => {
                  setOpenBa(null);
                  onSelectPin(p.uuid);
                }}
              />
            );
          })}

          <MapOverlayAnchor
            position={activePosition}
            cardRef={cardRef}
            arrowRef={arrowRef}
            pinOffset={selected ? 22 : 12}
          />
        </GMap>

        <SparkMapPopoverShell
          open={Boolean(selected || ba)}
          onClose={dismissPopover}
          cardRef={cardRef}
          arrowRef={arrowRef}
          tone="theme"
          eyebrow={
            selected
              ? selected.brandName || "Today's activation"
              : "Live ambassador fix"
          }
          title={selected ? selected.name : ba?.name ?? ""}
          testId="today-map-pin-card"
        >
          {selected ? (
            <EventCard
              pin={selected}
              nameOf={nameOf}
              onOpenEvent={onOpenEvent}
            />
          ) : ba ? (
            <div className="space-y-1.5">
              <p className="m-0">On the clock at {ba.eventName}</p>
              <p className="text-[11px] m-0" style={{ color: "var(--spark-text-meta)" }}>
                {locationAgeWords(ba.ageMin)}
              </p>
              <div
                className="flex items-center gap-2 pt-2 mt-2"
                style={{ borderTop: "1px solid var(--spark-border)" }}
              >
                <button
                  type="button"
                  className="spark-btn-ghost !px-2 !py-1 !text-[11px] font-semibold"
                  onClick={() => onOpenEvent(ba.eventUuid)}
                >
                  Open event
                </button>
                <a
                  href={mapDirectionsHref(ba.position)}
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
            focus && focusPin ? { position: focusPin.position, n: focus.n } : null
          }
          showAllLabel={pins.length > 0 ? "Show all events" : "Show everyone"}
        />
      </div>
    </SparkMapProvider>
  );
}
