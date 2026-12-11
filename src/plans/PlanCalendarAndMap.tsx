/**
 * Calendar (week-by-week with explicit dark-week gaps) and Coverage Map
 * views for an Activation Plan's scheduled stops & case drops.
 */

import React, { useMemo, useRef, useState } from "react";
import { Map as GoogleMap } from "@vis.gl/react-google-maps";
import { CalendarDays, MapPin, Plus } from "lucide-react";
import { requestDateKey } from "@/lib/requestDateKey";
import {
  PLAN_CHANNELS,
  PLAN_CHANNEL_ORDER,
  classifyRequestChannelClient,
  extractLatLng,
  parseCasesCount,
  type PlanChannelKey,
} from "./planChannels";
import {
  SPARK_GOOGLE_MAPS_ATTRIBUTION_IDS,
  SparkMapFallback,
  SparkMapProvider,
  getGoogleMapsApiKey,
  useMapsAuthFailure,
} from "@/shared/map/SparkMapProvider";
import { MapCamera } from "@/shared/map/MapCamera";
import {
  MapOverlayAnchor,
  SparkMapPopoverShell,
} from "@/shared/map/MapOverlayAnchor";
import { mapDirectionsHref } from "@/shared/map/mapPopoverPlacement";
import { SvgMarker } from "@/shared/map/SvgMarker";
import { dotPinSvg } from "@/shared/map/markerIcons";
import { useSparkMapStyle } from "@/shared/map/useSparkMapStyle";
import { US_DEFAULT, type LatLng } from "@/shared/map/mapFit";
import { useStoreSheetStore } from "@/store/storeSheetStore";

export interface PlanScheduleRow {
  id: string;
  uuid: string;
  name: string;
  date?: string | null;
  address: string;
  coordinates?: readonly number[] | null;
  casesToBeShipped?: string | null;
  retailer?: { readonly name?: string | null } | null;
  retailerName?: string | null;
  location?: { readonly name?: string | null } | null;
  state?: { readonly code?: string | null } | null;
  requestType?: { readonly name?: string | null } | null;
  status?: { readonly name?: string | null; readonly slug?: string | null } | null;
  event?: { readonly date?: string | null } | null;
  recapsFiledCount?: number | null;
}

const STATUS_DOT: Record<string, string> = {
  done: "var(--spark-lime)",
  scheduled: "var(--spark-sky, #5fb8ef)",
  approved: "#8b5cf6",
  queue: "#eab308",
  pending: "var(--spark-orange, #c8501a)",
  declined: "#dc2626",
};

function rowVenue(r: PlanScheduleRow): string {
  return (
    r.retailer?.name ||
    r.retailerName ||
    r.location?.name ||
    r.name ||
    r.address ||
    "Activation stop"
  );
}

function rowDateIso(r: PlanScheduleRow): string | null {
  return requestDateKey(r.event?.date ?? r.date);
}

function mondayIsoFor(iso: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const dt = new Date(`${iso}T12:00:00Z`);
  if (Number.isNaN(dt.getTime())) return null;
  const day = dt.getUTCDay(); // 0=Sun..6=Sat
  const diff = day === 0 ? -6 : 1 - day;
  dt.setUTCDate(dt.getUTCDate() + diff);
  return dt.toISOString().slice(0, 10);
}

function addDaysIso(iso: string, days: number): string {
  const dt = new Date(`${iso}T12:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

function formatWeekLabel(mondayIso: string): string {
  const start = new Date(`${mondayIso}T12:00:00Z`);
  const end = new Date(`${addDaysIso(mondayIso, 6)}T12:00:00Z`);
  const fmt: Intl.DateTimeFormatOptions = {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  };
  return `${start.toLocaleDateString("en-US", fmt)} – ${end.toLocaleDateString("en-US", fmt)}`;
}

function formatShortDay(iso: string | null): string {
  if (!iso) return "Unscheduled";
  const dt = new Date(`${iso}T12:00:00Z`);
  if (Number.isNaN(dt.getTime())) return iso;
  return dt.toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

export interface PlanCalendarViewProps {
  rows: ReadonlyArray<PlanScheduleRow>;
  startDate?: string | null;
  endDate?: string | null;
  canEdit?: boolean;
  onSelectRow?: (row: PlanScheduleRow) => void;
  onAddForWeek?: (weekMondayIso: string) => void;
}

export const PlanCalendarView: React.FC<PlanCalendarViewProps> = ({
  rows,
  startDate,
  endDate,
  canEdit = false,
  onSelectRow,
  onAddForWeek,
}) => {
  const { weeks, undated } = useMemo(() => {
    const byWeek = new Map<string, PlanScheduleRow[]>();
    const noDate: PlanScheduleRow[] = [];

    for (const r of rows) {
      const iso = rowDateIso(r);
      const mon = iso ? mondayIsoFor(iso) : null;
      if (!mon) {
        noDate.push(r);
        continue;
      }
      const list = byWeek.get(mon) ?? [];
      list.push(r);
      byWeek.set(mon, list);
    }

    const weekKeys = new Set<string>(byWeek.keys());
    const startMon = startDate ? mondayIsoFor(startDate.slice(0, 10)) : null;
    const endMon = endDate ? mondayIsoFor(endDate.slice(0, 10)) : null;

    if (startMon && endMon && startMon <= endMon) {
      let cur = startMon;
      let guard = 0;
      while (cur <= endMon && guard < 26) {
        weekKeys.add(cur);
        cur = addDaysIso(cur, 7);
        guard += 1;
      }
    }

    const sorted = Array.from(weekKeys)
      .sort()
      .map((weekStart) => {
        const items = [...(byWeek.get(weekStart) ?? [])].sort((a, b) =>
          (rowDateIso(a) ?? "").localeCompare(rowDateIso(b) ?? ""),
        );
        return { weekStart, items };
      });

    return { weeks: sorted, undated: noDate };
  }, [rows, startDate, endDate]);

  const darkWeeksCount = weeks.filter((w) => w.items.length === 0).length;

  if (weeks.length === 0 && undated.length === 0) {
    return (
      <div className="text-center py-8 px-4">
        <CalendarDays
          size={24}
          className="mx-auto mb-2 opacity-60"
          aria-hidden="true"
        />
        <p className="text-sm" style={{ color: "var(--plan-muted)" }}>
          No scheduled dates yet. Set a plan start/end window or add an activation
          to populate the weekly calendar.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {darkWeeksCount > 0 ? (
        <div
          className="rounded-xl px-3.5 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2"
          style={{
            background: "rgba(200, 80, 26, 0.1)",
            border: "1px solid rgba(200, 80, 26, 0.28)",
            color: "var(--spark-text)",
          }}
        >
          <span>
            <strong>
              {darkWeeksCount} dark week{darkWeeksCount === 1 ? "" : "s"}
            </strong>{" "}
            inside this campaign window have 0 activations scheduled.
          </span>
        </div>
      ) : null}

      <div className="space-y-2.5">
        {weeks.map(({ weekStart, items }) => {
          const isDark = items.length === 0;
          const totalCases = items.reduce(
            (sum, r) => sum + parseCasesCount(r.casesToBeShipped),
            0,
          );
          return (
            <div
              key={weekStart}
              className="rounded-2xl p-3.5"
              style={{
                border: isDark
                  ? "1px dashed rgba(200, 80, 26, 0.45)"
                  : "1px solid var(--spark-border)",
                background: isDark
                  ? "rgba(200, 80, 26, 0.04)"
                  : "rgba(var(--spark-ink-rgb), 0.015)",
              }}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wider">
                    Week of {formatWeekLabel(weekStart)}
                  </span>
                  <span
                    className="text-xs tab-num"
                    style={{
                      color: isDark
                        ? "var(--spark-orange, #c8501a)"
                        : "var(--plan-faint)",
                    }}
                  >
                    {isDark
                      ? "Dark week · 0 scheduled"
                      : `${items.length} stop${items.length === 1 ? "" : "s"}${
                          totalCases > 0 ? ` · ${totalCases} cases` : ""
                        }`}
                  </span>
                </div>
                {canEdit && onAddForWeek ? (
                  <button
                    type="button"
                    onClick={() => onAddForWeek(weekStart)}
                    className="plans-chip text-xs inline-flex items-center gap-1"
                  >
                    <Plus size={12} aria-hidden="true" />
                    Add stop
                  </button>
                ) : null}
              </div>

              {items.length > 0 ? (
                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  {items.map((r) => {
                    const ch = classifyRequestChannelClient(
                      r.requestType?.name,
                      r.casesToBeShipped,
                    );
                    const chMeta = PLAN_CHANNELS[ch];
                    const slug = (r.status?.slug ?? "pending").toLowerCase();
                    const cases = parseCasesCount(r.casesToBeShipped);
                    return (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => onSelectRow?.(r)}
                        className="text-left rounded-xl px-3 py-2.5 transition hover:opacity-95 cursor-pointer"
                        style={{
                          border: "1px solid var(--spark-border)",
                          background: "var(--spark-surface)",
                        }}
                      >
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <span
                            className="text-[11px] font-medium"
                            style={{ color: "var(--plan-faint)" }}
                          >
                            {formatShortDay(rowDateIso(r))}
                          </span>
                          <span
                            className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full"
                            style={{
                              background: chMeta.badgeBg,
                              color: chMeta.badgeText,
                            }}
                          >
                            {chMeta.shortLabel}
                          </span>
                        </div>
                        <p className="text-sm font-semibold truncate">
                          {rowVenue(r)}
                        </p>
                        <div
                          className="mt-1 flex items-center justify-between gap-2 text-xs"
                          style={{ color: "var(--plan-muted)" }}
                        >
                          <span className="inline-flex items-center gap-1.5 truncate">
                            <span
                              className="inline-block w-2 h-2 rounded-full shrink-0"
                              style={{
                                background:
                                  STATUS_DOT[slug] ?? "var(--spark-text-meta)",
                              }}
                              aria-hidden="true"
                            />
                            {r.status?.name ?? slug}
                          </span>
                          {cases > 0 ? (
                            <span className="tab-num shrink-0 font-medium">
                              {cases} cs
                            </span>
                          ) : null}
                        </div>
                      </button>
                    );
                  })}
                </div>
              ) : null}
            </div>
          );
        })}

        {undated.length > 0 ? (
          <div
            className="rounded-2xl p-3.5"
            style={{ border: "1px solid var(--spark-border)" }}
          >
            <p
              className="text-xs font-semibold uppercase tracking-wider mb-2"
              style={{ color: "var(--plan-faint)" }}
            >
              Unscheduled dates ({undated.length})
            </p>
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {undated.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => onSelectRow?.(r)}
                  className="text-left rounded-xl px-3 py-2 text-sm cursor-pointer"
                  style={{
                    border: "1px solid var(--spark-border)",
                    background: "var(--spark-surface)",
                  }}
                >
                  <span className="font-medium block truncate">
                    {rowVenue(r)}
                  </span>
                  <span
                    className="text-xs block truncate"
                    style={{ color: "var(--plan-faint)" }}
                  >
                    {r.address}
                  </span>
                </button>
              ))}
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
};

export interface PlanCoverageMapViewProps {
  rows: ReadonlyArray<PlanScheduleRow>;
  scopeKey: string;
  onSelectRow?: (row: PlanScheduleRow) => void;
}

export const PlanCoverageMapView: React.FC<PlanCoverageMapViewProps> = ({
  rows,
  scopeKey,
  onSelectRow,
}) => {
  const apiKey = getGoogleMapsApiKey();
  const authFailed = useMapsAuthFailure();
  const { styles, backgroundColor } = useSparkMapStyle();
  const [focus, setFocus] = useState<{ position: LatLng; n: number } | null>(
    null,
  );
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const cardRef = useRef<HTMLDivElement | null>(null);
  const arrowRef = useRef<HTMLSpanElement | null>(null);

  const { plotted, unplotted } = useMemo(() => {
    const withPos: Array<{
      row: PlanScheduleRow;
      position: LatLng;
      channel: PlanChannelKey;
    }> = [];
    const noPos: PlanScheduleRow[] = [];

    for (const row of rows) {
      const pos = extractLatLng(row.coordinates);
      if (!pos) {
        noPos.push(row);
        continue;
      }
      withPos.push({
        row,
        position: pos,
        channel: classifyRequestChannelClient(
          row.requestType?.name,
          row.casesToBeShipped,
        ),
      });
    }
    return { plotted: withPos, unplotted: noPos };
  }, [rows]);

  const points = useMemo(() => plotted.map((p) => p.position), [plotted]);
  const fitKey = useMemo(
    () =>
      plotted
        .map((p) => `${p.row.id}:${p.position.lat.toFixed(3)},${p.position.lng.toFixed(3)}`)
        .join("|"),
    [plotted],
  );

  const activeChannels = useMemo(() => {
    const set = new Set<PlanChannelKey>(plotted.map((p) => p.channel));
    return PLAN_CHANNEL_ORDER.filter((ch) => set.has(ch));
  }, [plotted]);

  const selectedPlotted = useMemo(
    () => (selectedId ? (plotted.find((p) => p.row.id === selectedId) ?? null) : null),
    [plotted, selectedId],
  );

  if (rows.length === 0) {
    return (
      <div className="text-center py-8 px-4">
        <MapPin
          size={24}
          className="mx-auto mb-2 opacity-60"
          aria-hidden="true"
        />
        <p className="text-sm" style={{ color: "var(--plan-muted)" }}>
          No activations on this plan yet to map.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {/* Legend + plotted count */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-3">
          {activeChannels.map((ch) => (
            <span
              key={ch}
              className="inline-flex items-center gap-1.5"
              style={{ color: "var(--plan-muted)" }}
            >
              <span
                className="inline-block w-2.5 h-2.5 rounded-full"
                style={{ background: PLAN_CHANNELS[ch].pinColor }}
                aria-hidden="true"
              />
              {PLAN_CHANNELS[ch].shortLabel}
            </span>
          ))}
        </div>
        <span style={{ color: "var(--plan-faint)" }} className="tab-num">
          {plotted.length} mapped
          {unplotted.length > 0
            ? ` · ${unplotted.length} address-only (pending pin)`
            : ""}
        </span>
      </div>

      {/* Map canvas */}
      <div
        className="relative rounded-2xl overflow-hidden"
        style={{
          height: 360,
          border: "1px solid var(--spark-border)",
          background: backgroundColor,
        }}
      >
        {!apiKey || authFailed ? (
          <SparkMapFallback
            label="Plan coverage map"
            authFailed={authFailed}
            className="h-full w-full"
          />
        ) : plotted.length === 0 ? (
          <div className="h-full w-full flex flex-col items-center justify-center p-6 text-center gap-2">
            <MapPin size={22} className="opacity-60" aria-hidden="true" />
            <p className="text-sm font-medium">
              {unplotted.length} stop{unplotted.length === 1 ? "" : "s"} don’t
              have GPS pins yet
            </p>
            <p
              className="text-xs max-w-sm"
              style={{ color: "var(--plan-muted)" }}
            >
              Stops created from the Account Map wave builder carry GPS
              coordinates automatically. Address-only stops and case drops are
              listed below.
            </p>
          </div>
        ) : (
          <SparkMapProvider apiKey={apiKey}>
            <GoogleMap
              defaultCenter={US_DEFAULT.center}
              defaultZoom={US_DEFAULT.zoom}
              internalUsageAttributionIds={SPARK_GOOGLE_MAPS_ATTRIBUTION_IDS}
              styles={styles}
              backgroundColor={backgroundColor}
              gestureHandling="greedy"
              disableDefaultUI={false}
              streetViewControl={false}
              mapTypeControl={false}
              fullscreenControl={false}
              clickableIcons={false}
              onClick={() => setSelectedId(null)}
              className="w-full h-full"
            >
              <MapCamera
                points={points}
                fitKey={fitKey}
                scope={scopeKey}
                focus={focus}
                showAllLabel="Show all stops"
              />
              {plotted.map(({ row, position, channel }) => {
                const isSelected = selectedId === row.id;
                const color = PLAN_CHANNELS[channel].pinColor;
                return (
                  <SvgMarker
                    key={row.id}
                    position={position}
                    svg={dotPinSvg(color, isSelected ? 26 : 19)}
                    size={isSelected ? 26 : 19}
                    zIndex={isSelected ? 50 : 10}
                    title={`${rowVenue(row)} · ${PLAN_CHANNELS[channel].shortLabel}`}
                    onClick={() => {
                      setSelectedId(row.id);
                      setFocus((prev) => ({
                        position,
                        n: (prev?.n ?? 0) + 1,
                      }));
                    }}
                  />
                );
              })}
              <MapOverlayAnchor
                position={selectedPlotted ? selectedPlotted.position : null}
                cardRef={cardRef}
                arrowRef={arrowRef}
                pinOffset={16}
              />
            </GoogleMap>

            <SparkMapPopoverShell
              open={Boolean(selectedPlotted)}
              onClose={() => setSelectedId(null)}
              cardRef={cardRef}
              arrowRef={arrowRef}
              tone="theme"
              eyebrow={
                selectedPlotted ? (
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      className="inline-block w-2 h-2 rounded-full"
                      style={{
                        background: PLAN_CHANNELS[selectedPlotted.channel].pinColor,
                      }}
                      aria-hidden="true"
                    />
                    {PLAN_CHANNELS[selectedPlotted.channel].shortLabel}
                    {rowDateIso(selectedPlotted.row)
                      ? ` · ${formatShortDay(rowDateIso(selectedPlotted.row)!)}`
                      : ""}
                  </span>
                ) : null
              }
              title={selectedPlotted ? rowVenue(selectedPlotted.row) : ""}
              testId="plan-map-pin-card"
            >
              {selectedPlotted ? (
                <div className="space-y-1.5">
                  {selectedPlotted.row.address ? (
                    <p
                      className="m-0 text-[11px]"
                      style={{ color: "var(--spark-text-meta)" }}
                    >
                      {selectedPlotted.row.address}
                    </p>
                  ) : null}
                  <p className="m-0 text-[12px] tab-num">
                    {selectedPlotted.row.status?.name || "Scheduled"}
                    {parseCasesCount(selectedPlotted.row.casesToBeShipped)
                      ? ` · ${parseCasesCount(selectedPlotted.row.casesToBeShipped)} cs`
                      : ""}
                    {selectedPlotted.row.recapsFiledCount
                      ? ` · ${selectedPlotted.row.recapsFiledCount} recap${selectedPlotted.row.recapsFiledCount === 1 ? "" : "s"}`
                      : ""}
                  </p>
                  <div
                    className="flex flex-wrap items-center gap-2 pt-2 mt-2"
                    style={{ borderTop: "1px solid var(--spark-border)" }}
                  >
                    {onSelectRow ? (
                      <button
                        type="button"
                        className="spark-btn-ghost !px-2 !py-1 !text-[11px] font-semibold"
                        onClick={() => onSelectRow(selectedPlotted.row)}
                      >
                        Inspect stop
                      </button>
                    ) : null}
                    <button
                      type="button"
                      className="spark-btn-ghost !px-2 !py-1 !text-[11px] font-medium"
                      onClick={() =>
                        useStoreSheetStore.getState().openStoreSheet({
                          requestId: selectedPlotted.row.id,
                          storeName: rowVenue(selectedPlotted.row),
                          address: selectedPlotted.row.address || null,
                          state: selectedPlotted.row.state?.code ?? null,
                          fallbackTitle: rowVenue(selectedPlotted.row),
                        })
                      }
                    >
                      Store details
                    </button>
                    <a
                      href={mapDirectionsHref(selectedPlotted.position)}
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
          </SparkMapProvider>
        )}
      </div>

      {/* Interactive stop list */}
      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-60 overflow-y-auto pr-1">
        {rows.map((row) => {
          const pos = extractLatLng(row.coordinates);
          const ch = classifyRequestChannelClient(
            row.requestType?.name,
            row.casesToBeShipped,
          );
          const meta = PLAN_CHANNELS[ch];
          const cases = parseCasesCount(row.casesToBeShipped);
          return (
            <button
              key={row.id}
              type="button"
              onClick={() => {
                setSelectedId(row.id);
                if (pos) {
                  setFocus((prev) => ({
                    position: pos,
                    n: (prev?.n ?? 0) + 1,
                  }));
                }
                onSelectRow?.(row);
              }}
              className="text-left rounded-xl px-3 py-2 transition cursor-pointer"
              style={{
                border:
                  selectedId === row.id
                    ? `1px solid ${meta.pinColor}`
                    : "1px solid var(--spark-border)",
                background: "var(--spark-surface)",
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-medium truncate">
                  {rowVenue(row)}
                </span>
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ background: meta.pinColor }}
                  title={meta.shortLabel}
                />
              </div>
              <p
                className="text-xs truncate mt-0.5"
                style={{ color: "var(--plan-faint)" }}
              >
                {[row.location?.name, row.state?.code]
                  .filter(Boolean)
                  .join(", ") || row.address}
                {cases > 0 ? ` · ${cases} cs` : ""}
                {!pos ? " · no pin" : ""}
              </p>
            </button>
          );
        })}
      </div>
    </div>
  );
};
