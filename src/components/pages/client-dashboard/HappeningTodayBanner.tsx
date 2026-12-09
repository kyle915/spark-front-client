import React, { Suspense, lazy, useEffect, useMemo, useState } from "react";
import { useLazyLoadQuery } from "react-relay/hooks";
import { fetchQuery } from "relay-runtime";
import { ArrowRight, Camera, Clock, MapPin } from "lucide-react";
import environment from "@/api/relay/environment";
import { ClientLiveActivationsQuery } from "@/api/queries/ClientLiveActivationsQuery";
import type { ClientLiveActivationsQuery as ClientLiveActivationsQueryType } from "@api/queries/__generated__/ClientLiveActivationsQuery.graphql";
import { ClientLiveEventCoordsQuery } from "@/api/queries/ClientLiveEventCoordsQuery";
import type { ClientLiveEventCoordsQuery as ClientLiveEventCoordsQueryType } from "@api/queries/__generated__/ClientLiveEventCoordsQuery.graphql";
import { AccountMapQuery } from "@/api/queries/AccountMapQuery";
import type { AccountMapQuery as AccountMapQueryType } from "@api/queries/__generated__/AccountMapQuery.graphql";
import { isPlottable, type LatLng } from "@/shared/map/mapFit";
import { getGoogleMapsApiKey } from "@/shared/map/mapsApiKey";
import { PhotoLightbox, type PhotoLightboxItem } from "@/shared/PhotoLightbox";
import SparkSheet from "@/shared/SparkSheet";
import SparkThumb from "@/shared/SparkThumb";
import { TerritoryScopeBadge } from "@/shared/TerritoryScopeBadge";
import {
  territoryFilterArgs,
  useActiveTerritoryScope,
  useTerritoryStore,
} from "@/store/territoryStore";
import { directThumbUrl, thumbSources } from "@/utils/thumb";
import {
  CLIENT_LIVE_STATUS_META,
  formatBannerBreakdown,
  formatLiveFloorLine,
  formatScheduledWindow,
  sanitizeLiveFeedItem,
} from "./clientLiveHelpers";
import type { ClientLiveMapPin } from "./ClientLiveMapView";

const LazyClientLiveMapView = lazy(() =>
  import("./ClientLiveMapView").then((m) => ({ default: m.ClientLiveMapView })),
);
import { LowStockGuardrailBanner } from "@/components/pages/today/LowStockGuardrailBanner";
import type { LowStockShiftItem } from "@/components/pages/today/lowStockGuardrail";

export const HappeningTodayBanner: React.FC<{ tenantId: string }> = ({
  tenantId,
}) => {
  const scope = useActiveTerritoryScope();
  const setTerritoryMode = useTerritoryStore((s) => s.setMode);
  const territoryArgs = useMemo(() => territoryFilterArgs(scope), [scope]);

  const data = useLazyLoadQuery<ClientLiveActivationsQueryType>(
    ClientLiveActivationsQuery,
    {
      tenantId,
      ...territoryArgs,
    },
    {
      fetchPolicy: "store-or-network",
      fetchKey: `${tenantId}|${scope.states.join(",")}|${scope.chains.join(",")}`,
    },
  );

  const summary = data.clientLiveActivations;
  const [sheetOpen, setSheetOpen] = useState(false);
  const [selectedUuid, setSelectedUuid] = useState<string | null>(null);
  const [focus, setFocus] = useState<{ uuid: string; n: number } | null>(null);
  const [coordsByUuid, setCoordsByUuid] = useState<Record<string, LatLng>>({});
  const [coordsByStoreKey, setCoordsByStoreKey] = useState<
    Record<string, LatLng>
  >({});
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);

  const items = useMemo(() => {
    const raw = summary?.activations ?? [];
    return raw
      .map((a) => sanitizeLiveFeedItem(a))
      .sort(
        (a, b) =>
          CLIENT_LIVE_STATUS_META[b.status].rank -
            CLIENT_LIVE_STATUS_META[a.status].rank ||
          a.store.localeCompare(b.store),
      );
  }, [summary?.activations]);

  const liveDate = summary?.date ?? "";

  useEffect(() => {
    if (!sheetOpen || !tenantId || !liveDate) return;
    let cancelled = false;
    fetchQuery<ClientLiveEventCoordsQueryType>(
      environment,
      ClientLiveEventCoordsQuery,
      {
        filters: {
          tenantId,
          startDate: liveDate,
          endDate: liveDate,
        },
        first: 200,
      },
      { fetchPolicy: "store-or-network" },
    )
      .toPromise()
      .then((res) => {
        if (cancelled) return;
        const map: Record<string, LatLng> = {};
        for (const edge of res?.events?.edges ?? []) {
          const node = edge?.node;
          const coords = node?.coordinates;
          if (
            node?.uuid &&
            Array.isArray(coords) &&
            coords.length >= 2 &&
            isPlottable(coords[0], coords[1])
          ) {
            map[node.uuid] = { lat: coords[0], lng: coords[1] };
          }
        }
        setCoordsByUuid(map);

        const missingAny = items.some((it) => !map[it.eventUuid]);
        if (!missingAny) return;

        void fetchQuery<AccountMapQueryType>(
          environment,
          AccountMapQuery,
          { tenantId, first: 200, offset: 0 },
          { fetchPolicy: "store-or-network" },
        )
          .toPromise()
          .then((pinRes) => {
            if (cancelled) return;
            const fallback: Record<string, LatLng> = {};
            for (const p of pinRes?.accountMapPins ?? []) {
              if (!p || !isPlottable(p.lat, p.lng)) continue;
              const nameKey = (p.retailerName || p.name || "")
                .trim()
                .toLowerCase();
              const stateKey = (p.stateCode || "").trim().toUpperCase();
              if (nameKey) {
                fallback[`${nameKey}|${stateKey}`] = { lat: p.lat, lng: p.lng };
                if (!fallback[`${nameKey}|`]) {
                  fallback[`${nameKey}|`] = { lat: p.lat, lng: p.lng };
                }
              }
            }
            setCoordsByStoreKey(fallback);
          })
          .catch(() => {});
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [sheetOpen, tenantId, liveDate, items]);

  const mappedPins = useMemo<ClientLiveMapPin[]>(() => {
    const out: ClientLiveMapPin[] = [];
    for (const item of items) {
      let pos = coordsByUuid[item.eventUuid] ?? null;
      if (!pos) {
        const nameKey = (item.retailerName || item.store)
          .trim()
          .toLowerCase();
        const stateKey = (item.state || "").trim().toUpperCase();
        pos =
          coordsByStoreKey[`${nameKey}|${stateKey}`] ??
          coordsByStoreKey[`${nameKey}|`] ??
          null;
      }
      if (!pos) continue;
      out.push({
        eventUuid: item.eventUuid,
        store: item.store,
        city: item.city,
        state: item.state,
        startLocal: item.startLocal,
        endLocal: item.endLocal,
        clockInLocal: item.clockInLocal,
        status: item.status,
        position: pos,
      });
    }
    return out;
  }, [items, coordsByUuid, coordsByStoreKey]);

  const photos = useMemo(() => summary?.photos ?? [], [summary?.photos]);
  const lightboxPhotos: PhotoLightboxItem[] = useMemo(
    () =>
      photos.map((p) => ({
        url: p.url,
        thumb: directThumbUrl(p.url, 400) || p.url,
        name: [p.store, p.state].filter(Boolean).join(", "),
        caption: [p.store, p.state, p.category, p.eventDate]
          .filter(Boolean)
          .join(" · "),
      })),
    [photos],
  );

  const lowStockAlerts = useMemo<LowStockShiftItem[]>(
    () =>
      (summary?.lowStockAlerts ?? []).map((a) => ({
        eventUuid: a.eventUuid,
        brandName: a.brandName,
        storeKey: a.storeKey,
        store: a.store,
        retailerName: a.retailerName,
        address: a.address,
        city: a.city,
        state: a.state,
        startTime: a.startTime,
        startLocal: a.startLocal,
        localDate: a.localDate,
        hoursUntilStart: a.hoursUntilStart,
        riskSource: a.riskSource,
        riskDetail: a.riskDetail,
        lastAuditDate: a.lastAuditDate,
        latestFacings: a.latestFacings,
        distributorName: a.distributorName,
      })),
    [summary?.lowStockAlerts],
  );

  // Zero-noise gate: render nothing on quiet days with 0 activations today AND 0 72h low-stock alerts.
  if (!summary || (summary.totalToday < 1 && lowStockAlerts.length < 1)) {
    return null;
  }

  if (summary.totalToday < 1) {
    return <LowStockGuardrailBanner alerts={lowStockAlerts} />;
  }

  const breakdown = formatBannerBreakdown(summary);
  const apiKey = getGoogleMapsApiKey();
  const mapScope = `${tenantId}|${summary.date}|${scope.states.join(",")}|${scope.chains.join(",")}`;
  const fitKey = `${mapScope}|${mappedPins.length}`;

  return (
    <div className="space-y-3">
      <button
        type="button"
        onClick={() => setSheetOpen(true)}
        data-testid="happening-today-banner"
        className="spark-card w-full text-left px-4 py-3 sm:px-5 sm:py-3.5 flex flex-wrap items-center justify-between gap-3 cursor-pointer transition hover:opacity-95 active:scale-[0.995]"
        style={{
          border: "1px solid var(--spark-ok-border, var(--spark-border))",
        }}
      >
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <span className="spark-live-clock-dot" aria-hidden="true" />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span
                className="text-xs font-semibold uppercase tracking-[0.06em]"
                style={{ color: "var(--spark-ok-ink, var(--spark-text))" }}
              >
                Happening today
              </span>
              <span
                className="text-sm font-semibold tab-num"
                style={{ color: "var(--spark-text)" }}
              >
                {breakdown.headline}
              </span>
            </div>
            {breakdown.detail ? (
              <p
                className="text-xs tab-num m-0 mt-0.5"
                style={{ color: "var(--spark-text-secondary)" }}
              >
                {breakdown.detail}
              </p>
            ) : null}
          </div>
        </div>
        <span
          className="inline-flex items-center gap-1.5 text-xs font-semibold shrink-0"
          style={{ color: "var(--spark-text)" }}
        >
          <span>View live map &amp; feed</span>
          <ArrowRight size={13} strokeWidth={2} />
        </span>
      </button>

      {lowStockAlerts.length > 0 ? (
        <LowStockGuardrailBanner alerts={lowStockAlerts} />
      ) : null}

      <SparkSheet
        open={sheetOpen}
        onOpenChange={setSheetOpen}
        dismissDisabled={lightboxIdx !== null}
        side="right"
        size="lg"
        title="Happening today"
        eyebrow={summary.date || "LIVE FIELD STATUS"}
      >
        <div className="space-y-5">
          {scope.active ? (
            <TerritoryScopeBadge
              scope={scope}
              onResetToNational={() => setTerritoryMode("national")}
            />
          ) : null}

          <div className="grid grid-cols-3 gap-2.5">
            {(
              [
                {
                  key: "on_floor",
                  label: "Live on floor",
                  count: summary.onFloorCount,
                },
                {
                  key: "starting_soon",
                  label: "Starting soon",
                  count: summary.startingSoonCount,
                },
                {
                  key: "wrapped",
                  label: "Wrapped",
                  count: summary.wrappedCount,
                },
              ] as const
            ).map((bucket) => (
              <div
                key={bucket.key}
                className="rounded-xl px-3 py-2.5"
                style={{
                  background: "var(--spark-surface-2)",
                  border: "1px solid var(--spark-border)",
                }}
              >
                <div className="flex items-center gap-1.5">
                  <span
                    aria-hidden="true"
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{
                      background: CLIENT_LIVE_STATUS_META[bucket.key].color,
                    }}
                  />
                  <span
                    className="text-xs font-medium truncate"
                    style={{ color: "var(--spark-text-secondary)" }}
                  >
                    {bucket.label}
                  </span>
                </div>
                <p
                  className="text-lg font-bold tab-num m-0 mt-1"
                  style={{ color: "var(--spark-text)" }}
                >
                  {bucket.count}
                </p>
              </div>
            ))}
          </div>

          {lowStockAlerts.length > 0 ? (
            <LowStockGuardrailBanner alerts={lowStockAlerts} />
          ) : null}

          {sheetOpen ? (
            <Suspense
              fallback={
                <div
                  className="rounded-xl h-[240px] skeleton-block"
                  aria-busy="true"
                  aria-label="Loading live map"
                />
              }
            >
              <LazyClientLiveMapView
                apiKey={apiKey}
                pins={mappedPins}
                fitKey={fitKey}
                scope={mapScope}
                selectedUuid={selectedUuid}
                focus={focus}
                onSelectPin={(uuid) => setSelectedUuid(uuid)}
                onCloseCard={() => setSelectedUuid(null)}
              />
            </Suspense>
          ) : null}

          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h3
                className="text-sm font-semibold m-0"
                style={{ color: "var(--spark-text)" }}
              >
                Store feed ({items.length})
              </h3>
              <span
                className="text-xs"
                style={{ color: "var(--spark-text-meta)" }}
              >
                Store-level status only
              </span>
            </div>

            <ul className="space-y-2 m-0 p-0 list-none">
              {items.map((item) => {
                const meta = CLIENT_LIVE_STATUS_META[item.status];
                const windowLabel = formatScheduledWindow(
                  item.startLocal,
                  item.endLocal,
                );
                const statusLine = formatLiveFloorLine(item);
                const place = [item.city, item.state].filter(Boolean).join(", ");
                const hasPin = mappedPins.some(
                  (p) => p.eventUuid === item.eventUuid,
                );
                const isSelected = selectedUuid === item.eventUuid;
                return (
                  <li key={item.eventUuid}>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedUuid(item.eventUuid);
                        if (hasPin) {
                          setFocus((f) => ({
                            uuid: item.eventUuid,
                            n: (f?.n ?? 0) + 1,
                          }));
                        }
                      }}
                      className="w-full text-left rounded-xl px-3.5 py-3 transition cursor-pointer"
                      style={{
                        background: isSelected
                          ? "rgba(var(--spark-ink-rgb), 0.06)"
                          : "var(--spark-surface-2)",
                        border: isSelected
                          ? "1px solid var(--spark-text)"
                          : "1px solid var(--spark-border)",
                      }}
                    >
                      <div className="flex items-start justify-between gap-2.5">
                        <div className="min-w-0">
                          <p
                            className="text-sm font-semibold truncate m-0"
                            style={{ color: "var(--spark-text)" }}
                          >
                            {item.store}
                          </p>
                          <p
                            className="text-xs m-0 mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5"
                            style={{ color: "var(--spark-text-secondary)" }}
                          >
                            {place ? (
                              <span className="inline-flex items-center gap-1">
                                <MapPin size={11} strokeWidth={2} />
                                {place}
                              </span>
                            ) : null}
                            {windowLabel ? (
                              <span className="inline-flex items-center gap-1 tab-num">
                                <Clock size={11} strokeWidth={2} />
                                {windowLabel}
                              </span>
                            ) : null}
                          </p>
                        </div>
                        <span
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold shrink-0"
                          style={{
                            background: "var(--spark-surface)",
                            border: "1px solid var(--spark-border)",
                            color: "var(--spark-text)",
                          }}
                        >
                          <span
                            aria-hidden="true"
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ background: meta.color }}
                          />
                          {statusLine}
                        </span>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>

          {photos.length > 0 ? (
            <div className="space-y-2.5">
              <div className="flex items-center gap-2">
                <Camera
                  size={14}
                  strokeWidth={1.9}
                  style={{ color: "var(--spark-text-secondary)" }}
                />
                <h3
                  className="text-sm font-semibold m-0"
                  style={{ color: "var(--spark-text)" }}
                >
                  Live field photos ({photos.length})
                </h3>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                {photos.map((photo, idx) => (
                  <button
                    key={photo.id}
                    type="button"
                    onClick={() => setLightboxIdx(idx)}
                    aria-label={`View photo from ${photo.store}`}
                    className="group text-left rounded-xl overflow-hidden cursor-pointer bg-transparent p-0"
                    style={{ border: "1px solid var(--spark-border)" }}
                  >
                    <div
                      className="w-full overflow-hidden"
                      style={{
                        aspectRatio: "4 / 3",
                        background: "var(--spark-surface-2)",
                      }}
                    >
                      <SparkThumb
                        sources={thumbSources(photo.url, 800)}
                        alt={`${photo.store}${photo.state ? `, ${photo.state}` : ""}`}
                        className="transition-transform duration-300 group-hover:scale-[1.03]"
                      />
                    </div>
                    <div className="px-2.5 py-2">
                      <p
                        className="text-xs font-medium truncate m-0"
                        style={{ color: "var(--spark-text)" }}
                      >
                        {photo.store}
                      </p>
                      <p
                        className="text-[11px] truncate m-0 mt-0.5"
                        style={{ color: "var(--spark-text-meta)" }}
                      >
                        {[photo.state, photo.category]
                          .filter(Boolean)
                          .join(" · ") || "Field photo"}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      </SparkSheet>

      {lightboxIdx !== null && lightboxPhotos.length > 0 ? (
        <PhotoLightbox
          photos={lightboxPhotos}
          index={lightboxIdx}
          loop={lightboxPhotos.length > 1}
          onClose={() => setLightboxIdx(null)}
          onStep={setLightboxIdx}
        />
      ) : null}
    </div>
  );
};

export default HappeningTodayBanner;
