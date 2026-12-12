import {
  lazy,
  Suspense,
  startTransition,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  usePreloadedQuery,
  useQueryLoader,
  type PreloadedQuery,
} from "react-relay/hooks";
import { Link, useLocation, useNavigate } from "react-router";
import { Check, Copy, Download } from "lucide-react";
import Layout from "@/layout/Layout";
import { DashboardSkeleton } from "@/layout/PageSkeletons";
import { useAllEventPages } from "@/hooks/useAllEventPages";
import { addDaysIso, opsTodayIso, venueDayOf } from "@/utils/venueDay";
import { RecentLocationPingsQuery } from "@/api/queries/RecentLocationPingsQuery";
import type { RecentLocationPingsQuery as RecentLocationPingsQueryType } from "@api/queries/__generated__/RecentLocationPingsQuery.graphql";
import { LiveShiftBoardQuery } from "@/api/queries/LiveShiftBoardQuery";
import type { LiveShiftBoardQuery as LiveShiftBoardQueryType } from "@api/queries/__generated__/LiveShiftBoardQuery.graphql";
import { UpcomingLowStockShiftsQuery } from "@/api/queries/UpcomingLowStockShiftsQuery";
import type { UpcomingLowStockShiftsQuery as UpcomingLowStockShiftsQueryType } from "@api/queries/__generated__/UpcomingLowStockShiftsQuery.graphql";
import { LowStockGuardrailBanner } from "./LowStockGuardrailBanner";
import type { LowStockShiftItem } from "./lowStockGuardrail";
import { useAuthStore } from "@/store/authStore";
import { useAlertStore } from "@/store/alertStore";
import useSparkRole from "@/hooks/useSparkRole";
import { useVisibilityInterval } from "@/hooks/useVisibilityInterval";
import useSidebarCounts from "@/hooks/useSidebarCounts";
import { showsMissingRecaps } from "@/field/missingRecaps";
import ErrorBoundary from "@/components/ErrorBoundary";
import useBaLabel from "@/hooks/useBaLabel";
import { SparkBentoTile } from "@/shared/SparkStatBlocks";
import { todayGroundKpis, todayShowsGroundTiles } from "@/shared/sparkStat";
import SparkPageHeader from "@/shared/SparkPageHeader";
import SparkHubTabs from "@/shared/SparkHubTabs";
import TerritoryScopeBadge from "@/shared/TerritoryScopeBadge";
import { SCHEDULE_HUB_TABS } from "@/shared/sparkHubNav";
import {
  matchesTerritoryScope,
  useActiveTerritoryScope,
  useTerritoryStore,
} from "@/store/territoryStore";
import { downloadCsvFile } from "@/public/pitch/pitchCsvExport";
import { MapLegend, StatusPin } from "./TodayMapPinLegend";

const TodayMapView = lazy(() => import("./TodayMapView"));
import {
  STATUS_META,
  baMarkers,
  buildTodayEvents,
  eventPins,
  fitKey as pinSetKey,
  mapCoverage,
  peopleLines,
  todayCounts,
  type BoardRow,
  type ListedEvent,
  type PingRow,
  type TodayEvent,
} from "./todayMap";

/**
 * Today: every event on today's board as a pin and a row. The pin and the
 * row say the same thing (one status per event), and each leads to the
 * other. All of the deciding happens in todayMap.ts.
 */

const prefersReducedMotion = (): boolean =>
  typeof window !== "undefined" &&
  typeof window.matchMedia === "function" &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const plural = (n: number, one: string, many: string): string =>
  n === 1 ? one : many;

/** Live queue counts that already exist. Not a new KPI. */
function TodayQueueLine() {
  const counts = useSidebarCounts();
  const { tenantSlug, tenantMeta } = useAuthStore();
  const missingOn = showsMissingRecaps(tenantSlug, tenantMeta?.requestUrlName);
  const parts: { to: string; text: string }[] = [
    {
      to: "/recaps/list?status=needs_review",
      text: `${counts.recapsNeedsReview.toLocaleString("en-US")} ${
        counts.recapsNeedsReview === 1 ? "recap needs review" : "recaps need review"
      }`,
    },
  ];
  if (missingOn) {
    parts.push({
      to: "/recaps/missing",
      text: `${counts.recapsDue.toLocaleString("en-US")} missing ${
        counts.recapsDue === 1 ? "recap" : "recaps"
      }`,
    });
  }
  parts.push({
    to: "/approvals",
    text: `${counts.approvals.toLocaleString("en-US")} ${
      counts.approvals === 1 ? "approval" : "approvals"
    }`,
  });
  return (
    <p className="text-sm" style={{ color: "var(--spark-text-secondary)" }}>
      {parts.map((part, index) => (
        <span key={part.to}>
          {index > 0 ? " · " : null}
          <Link to={part.to} className="underline" style={{ color: "var(--spark-text)" }}>
            {part.text}
          </Link>
        </span>
      ))}
    </p>
  );
}

function EventRow({
  event,
  selected,
  people,
  onShowOnMap,
  rowRef,
  returnState,
}: {
  event: TodayEvent;
  selected: boolean;
  people: string[];
  onShowOnMap: (uuid: string) => void;
  rowRef: (el: HTMLLIElement | null) => void;
  returnState: { from: string; fromLabel: string };
}) {
  const onMap = event.position !== null;
  const noShow = event.status === "no_show";
  const body = (
    <div className="flex items-start gap-3">
      <span className="mt-0.5">
        <StatusPin status={event.status} size={20} />
      </span>
      <div className="flex-1 min-w-0">
        <p className="font-semibold text-sm truncate">{event.name}</p>
        <p
          className="text-xs mt-0.5 truncate"
          style={{
            color:
              noShow || event.status === "late"
                ? "var(--spark-orange)"
                : "var(--spark-text-secondary)",
          }}
        >
          {STATUS_META[event.status].label}
          {event.place ? (
            <span style={{ color: "var(--spark-text-meta)" }}> · {event.place}</span>
          ) : null}
        </p>
        {event.address ? (
          <p
            className="text-xs mt-1 truncate"
            style={{ color: "var(--spark-text-meta)" }}
          >
            {event.address}
          </p>
        ) : null}
        {people.map((line, i) => (
          <p
            key={`${i}-${line}`}
            className="text-xs mt-1 truncate"
            style={{ color: "var(--spark-text-secondary)" }}
          >
            {line}
          </p>
        ))}
      </div>
      <div className="text-right shrink-0">
        <p className="text-sm font-semibold tabular-nums">
          {event.startLabel || "No time"}
        </p>
        {event.endLabel ? (
          <p
            className="text-xs mt-0.5 tabular-nums"
            style={{ color: "var(--spark-text-meta)" }}
          >
            to {event.endLabel}
          </p>
        ) : null}
      </div>
    </div>
  );
  return (
    <li
      ref={rowRef}
      aria-current={selected ? "true" : undefined}
      style={{
        borderBottom: "1px solid var(--spark-border)",
        background: selected ? "rgba(var(--spark-ink-rgb), 0.04)" : undefined,
        boxShadow: selected ? "inset 3px 0 0 var(--spark-text)" : undefined,
      }}
    >
      {onMap ? (
        <button
          type="button"
          onClick={() => onShowOnMap(event.uuid)}
          title="Show on the map"
          className="spark-row-hover block w-full text-left px-4 pt-3 pb-1.5 cursor-pointer focus-visible:outline-2 focus-visible:-outline-offset-2"
          style={{ color: "var(--spark-text)", outlineColor: "var(--spark-text)" }}
        >
          {body}
        </button>
      ) : (
        <div className="px-4 pt-3 pb-1.5">{body}</div>
      )}
      <p
        className="flex flex-wrap gap-x-3 px-4 pb-3 pl-12 text-xs"
        style={{ color: "var(--spark-text-meta)" }}
      >
        {onMap ? null : <span>No map position</span>}
        <Link
          to={`/event/view/${event.uuid}`}
          state={returnState}
          className="underline"
          style={{ color: "var(--spark-text-secondary)" }}
        >
          Open event
        </Link>
      </p>
    </li>
  );
}

const TodayLowStockSection: React.FC<{
  queryRef: PreloadedQuery<UpcomingLowStockShiftsQueryType>;
}> = ({ queryRef }) => {
  const lowStockData = usePreloadedQuery<UpcomingLowStockShiftsQueryType>(
    UpcomingLowStockShiftsQuery,
    queryRef,
  );
  const lowStockAlerts = useMemo<LowStockShiftItem[]>(
    () =>
      (lowStockData?.upcomingLowStockShifts ?? []).map((a) => ({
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
    [lowStockData?.upcomingLowStockShifts],
  );
  if (lowStockAlerts.length === 0) return null;
  return <LowStockGuardrailBanner alerts={lowStockAlerts} />;
};

const TodayPingsLoader: React.FC<{
  queryRef: PreloadedQuery<RecentLocationPingsQueryType>;
  onLoaded: (pings: PingRow[]) => void;
}> = ({ queryRef, onLoaded }) => {
  const pingData = usePreloadedQuery<RecentLocationPingsQueryType>(
    RecentLocationPingsQuery,
    queryRef,
  );
  useEffect(() => {
    const pings: PingRow[] = (pingData?.recentLocationPings ?? []).map((p) => ({
      ambassadorUuid: String(p.ambassadorUuid),
      eventUuid: String(p.eventUuid),
      lat: p.lat,
      lng: p.lng,
      recordedAt: p.recordedAt,
    }));
    onLoaded(pings);
  }, [pingData, onLoaded]);
  return null;
};

const Inner: React.FC<{
  apiKey: string | undefined;
  pingQueryRef: PreloadedQuery<RecentLocationPingsQueryType> | null;
  shiftQueryRef: PreloadedQuery<LiveShiftBoardQueryType>;
  lowStockQueryRef: PreloadedQuery<UpcomingLowStockShiftsQueryType>;
  now: Date;
}> = ({ apiKey, pingQueryRef, shiftQueryRef, lowStockQueryRef, now }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const returnState = useMemo(
    () => ({
      from: `${location.pathname}${location.search}`,
      fromLabel: "Today",
    }),
    [location.pathname, location.search],
  );
  const { tenantId } = useAuthStore();
  const showAlert = useAlertStore((s) => s.showAlert);
  const { isClient } = useSparkRole();
  const territoryScope = useActiveTerritoryScope();
  const setTerritoryMode = useTerritoryStore((s) => s.setMode);
  const baLabel = useBaLabel();
  const nameOf = useCallback((name: string) => baLabel(name), [baLabel]);
  const [pings, setPings] = useState<PingRow[]>([]);
  const [briefCopied, setBriefCopied] = useState(false);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        (e.target as HTMLElement | null)?.isContentEditable
      ) {
        return;
      }
      e.preventDefault();
      searchInputRef.current?.focus();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  // The ops day (Pacific), the same "today" the live board uses, never the
  // viewer's browser day.
  const today = useMemo(() => opsTodayIso(), []);

  // The API filters by the UTC day; a venue's day spans that day and the
  // next (an evening shift out west is stored on the next UTC date), so ask
  // for a day either side and keep the venue's day below.
  const { events: todaysEvents } = useAllEventPages({
    ...(tenantId ? { tenantId } : {}),
    startDate: addDaysIso(today, -1),
    endDate: addDaysIso(today, 1),
  });

  const listed: ListedEvent[] = useMemo(() => {
    return (
      todaysEvents
        .filter((n) => venueDayOf(n) === today)
        .map((n) => {
          // Coordinates are stored as [lat, lng] (ArrayField of floats).
          const c = n.coordinates ?? null;
          return {
            uuid: String(n.uuid),
            name: n.name ?? "",
            retailer: n.request?.retailer?.name ?? "",
            address: n.address ?? "",
            date: today,
            startTime: n.startTime ?? null,
            endTime: n.endTime ?? null,
            coords:
              c && c.length >= 2
                ? { lat: c[0] as number, lng: c[1] as number }
                : null,
          };
        })
    );
  }, [todaysEvents, today]);

  const shiftData = usePreloadedQuery<LiveShiftBoardQueryType>(
    LiveShiftBoardQuery,
    shiftQueryRef,
  );

  const board: BoardRow[] = useMemo(() => {
    return (shiftData?.liveShiftBoard ?? [])
      .filter((row): row is NonNullable<typeof row> => Boolean(row))
      .map((row) => ({
        eventUuid: String(row.eventUuid),
        eventName: row.eventName ?? "",
        brandName: row.brandName ?? "",
        store: row.store ?? "",
        address: row.address ?? "",
        date: row.date ?? null,
        localDate: row.localDate ?? null,
        startTime: row.startTime ?? null,
        endTime: row.endTime ?? null,
        startLocal: row.startLocal ?? null,
        endLocal: row.endLocal ?? null,
        lat: row.lat ?? null,
        lng: row.lng ?? null,
        locationSource: row.locationSource ?? null,
        assigned: (row.assigned ?? [])
          .filter((ba): ba is NonNullable<typeof ba> => Boolean(ba))
          .map((ba) => ({
            ambassadorUuid: String(ba.ambassadorUuid),
            name: ba.name ?? "",
            status: ba.status ?? "",
            clockInAt: ba.clockInAt ?? null,
            clockOutAt: ba.clockOutAt ?? null,
            lat: ba.lat ?? null,
            lng: ba.lng ?? null,
            locationAt: ba.locationAt ?? null,
          })),
      }));
  }, [shiftData]);

  const events = useMemo(() => {
    const all = buildTodayEvents({ listed, board, now, today });
    if (!territoryScope.active) return all;
    return all.filter((e) =>
      matchesTerritoryScope(territoryScope, {
        storeLabel: e.name,
        retailer: e.place,
        market: e.address,
        text: e.address,
      }),
    );
  }, [listed, board, now, today, territoryScope]);

  // Brand users never get ambassador phone locations: the markers are an
  // Ignite-ops tool. Their names come through `useBaLabel` ("First L.").
  const bas = useMemo(() => {
    if (isClient) return [];
    return baMarkers(events, pings, now);
  }, [isClient, pings, events, now]);

  const counts = useMemo(() => todayCounts(events, now), [events, now]);
  const coverage = useMemo(() => mapCoverage(events, bas.length), [events, bas]);
  const scope = `${tenantId ?? "all"}|${today}`;

  const clockSummary = useMemo(() => {
    let clockedOut = 0;
    let noShows = 0;
    for (const e of events) {
      for (const ba of e.assigned) {
        if (ba.status === "clocked_out") clockedOut += 1;
        else if (ba.status === "no_show" || ba.status === "missed") noShows += 1;
      }
    }
    return { clockedOut, noShows };
  }, [events]);

  const [statusFilter, setStatusFilter] = useState<
    "all" | "on_clock" | "starting_soon" | "attention"
  >("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [mobileView, setMobileView] = useState<"map" | "list">("map");

  const filterBuckets = useMemo(() => {
    let onClock = 0;
    let startingSoon = 0;
    let attention = 0;
    for (const e of events) {
      if (e.status === "on_clock") onClock += 1;
      else if (e.status === "not_started") startingSoon += 1;
      else if (
        e.status === "no_show" ||
        e.status === "late" ||
        e.status === "unstaffed"
      ) {
        attention += 1;
      }
    }
    return {
      all: events.length,
      on_clock: onClock,
      starting_soon: startingSoon,
      attention,
    };
  }, [events]);

  const filteredEvents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return events.filter((e) => {
      if (statusFilter === "on_clock" && e.status !== "on_clock") return false;
      if (statusFilter === "starting_soon" && e.status !== "not_started") {
        return false;
      }
      if (
        statusFilter === "attention" &&
        e.status !== "no_show" &&
        e.status !== "late" &&
        e.status !== "unstaffed"
      ) {
        return false;
      }
      if (!q) return true;
      const baNames = e.assigned.map((a) => `${a.name} ${nameOf(a.name)}`).join(" ");
      const haystack = `${e.name} ${e.place} ${e.address} ${e.brandName} ${baNames}`.toLowerCase();
      return haystack.includes(q);
    });
  }, [events, statusFilter, searchQuery, nameOf]);

  const filteredPins = useMemo(
    () => eventPins(filteredEvents),
    [filteredEvents],
  );
  const filteredEventIds = useMemo(
    () => new Set(filteredEvents.map((e) => e.uuid)),
    [filteredEvents],
  );
  const filteredBas = useMemo(
    () => bas.filter((b) => filteredEventIds.has(b.eventUuid)),
    [bas, filteredEventIds],
  );
  const filteredPinSet = useMemo(
    () => pinSetKey(scope, filteredPins, filteredBas),
    [scope, filteredPins, filteredBas],
  );

  const [selectedUuid, setSelectedUuid] = useState<string | null>(null);
  const [focus, setFocus] = useState<{ uuid: string; n: number } | null>(null);
  const rowEls = useRef(new Map<string, HTMLLIElement>());

  // List → map: pan to the pin and open its card (also reveal map on mobile).
  const showOnMap = useCallback((uuid: string) => {
    setMobileView("map");
    setSelectedUuid(uuid);
    setFocus((f) => ({ uuid, n: (f?.n ?? 0) + 1 }));
  }, []);
  // Map → list: highlight the row and bring it into view.
  const selectFromMap = useCallback((uuid: string) => {
    setSelectedUuid(uuid);
    rowEls.current.get(uuid)?.scrollIntoView({
      block: "nearest",
      behavior: prefersReducedMotion() ? "auto" : "smooth",
    });
  }, []);
  const closeCard = useCallback(() => setSelectedUuid(null), []);
  const openEvent = useCallback(
    (uuid: string) => navigate(`/event/view/${uuid}`, { state: returnState }),
    [navigate, returnState],
  );

  const tiles = todayShowsGroundTiles(counts) ? (
    <div className="spark-bento" aria-label="Today on the ground">
      {todayGroundKpis(counts).map((k) => (
        <SparkBentoTile key={k.label} {...k} />
      ))}
    </div>
  ) : null;

  const handleCopyTodayBrief = useCallback(() => {
    const lines = [
      `Today Brief · ${today} (${filteredEvents.length} shifts · ${counts.onClock} on clock · ${clockSummary.noShows} no-shows)`,
      ...filteredEvents.slice(0, 25).map(
        (e) =>
          `- ${e.startLabel || "TBD"}${e.endLabel ? `–${e.endLabel}` : ""} · ${e.name}${e.place ? ` (${e.place})` : ""} [${STATUS_META[e.status].label}]`,
      ),
    ];
    void navigator.clipboard?.writeText(lines.join("\n"));
    setBriefCopied(true);
    showAlert("Today brief copied.", "success");
    window.setTimeout(() => setBriefCopied(false), 2000);
  }, [today, filteredEvents, counts.onClock, clockSummary.noShows, showAlert]);

  const handleExportTodayCsv = useCallback(() => {
    const esc = (v: string) => {
      const safe = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
      return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
    };
    const csv = [
      ["Date", "Event", "Store", "Address", "Start", "End", "Status", "Staff"].join(","),
      ...filteredEvents.map((e) =>
        [
          today,
          e.name,
          e.place,
          e.address,
          e.startLabel || "",
          e.endLabel || "",
          STATUS_META[e.status].label,
          peopleLines(e, nameOf).join("; "),
        ]
          .map(esc)
          .join(","),
      ),
    ].join("\n");
    downloadCsvFile(`spark-today-${today}.csv`, `\uFEFF${csv}`);
    showAlert(`Exported ${filteredEvents.length} shifts to CSV.`, "success");
  }, [filteredEvents, today, nameOf, showAlert]);

  if (coverage.layout === "empty") {
    return (
      <div className="space-y-4">
        {!isClient && pingQueryRef ? (
          <ErrorBoundary fallback={null}>
            <Suspense fallback={null}>
              <TodayPingsLoader queryRef={pingQueryRef} onLoaded={setPings} />
            </Suspense>
          </ErrorBoundary>
        ) : null}
        <TerritoryScopeBadge
          scope={territoryScope}
          onResetToNational={() => setTerritoryMode("national")}
        />
        {tiles}
        <ErrorBoundary fallback={null}>
          <Suspense fallback={null}>
            <TodayLowStockSection queryRef={lowStockQueryRef} />
          </Suspense>
        </ErrorBoundary>
        <p
          className="spark-card px-4 py-3 text-sm"
          style={{ color: "var(--spark-text-secondary)" }}
        >
          No events on the books today.{" "}
          <Link
            to="/upcoming"
            className="underline"
            style={{ color: "var(--spark-text)" }}
          >
            See upcoming events
          </Link>
        </p>
        {!isClient ? (
          <ErrorBoundary fallback={null}>
            <Suspense fallback={null}>
              <TodayQueueLine />
            </Suspense>
          </ErrorBoundary>
        ) : null}
      </div>
    );
  }

  const showMap = coverage.layout === "map";
  const filtersActive = statusFilter !== "all" || searchQuery.trim().length > 0;

  return (
    <div className="space-y-4">
      {!isClient && pingQueryRef ? (
        <ErrorBoundary fallback={null}>
          <Suspense fallback={null}>
            <TodayPingsLoader queryRef={pingQueryRef} onLoaded={setPings} />
          </Suspense>
        </ErrorBoundary>
      ) : null}
      <TerritoryScopeBadge
        scope={territoryScope}
        onResetToNational={() => setTerritoryMode("national")}
      />
      {tiles}
      <ErrorBoundary fallback={null}>
        <Suspense fallback={null}>
          <TodayLowStockSection queryRef={lowStockQueryRef} />
        </Suspense>
      </ErrorBoundary>

      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="pill-group flex-wrap" role="group" aria-label="Filter today's shifts by status">
          {(
            [
              { id: "all", label: "All", count: filterBuckets.all },
              { id: "on_clock", label: "On the clock", count: filterBuckets.on_clock },
              { id: "starting_soon", label: "Starting soon", count: filterBuckets.starting_soon },
              { id: "attention", label: "Needs attention", count: filterBuckets.attention },
            ] as const
          ).map((pill) => {
            const isAlert = pill.id === "attention" && pill.count > 0;
            return (
              <button
                key={pill.id}
                type="button"
                onClick={() => setStatusFilter(pill.id)}
                className={`pill-btn inline-flex items-center gap-1.5 ${statusFilter === pill.id ? "on" : ""}`}
                style={isAlert ? { color: "var(--spark-orange)" } : undefined}
              >
                <span>{pill.label}</span>
                <span
                  className="tab-num"
                  style={{
                    opacity: isAlert ? 1 : 0.72,
                    fontWeight: isAlert ? 700 : undefined,
                  }}
                >
                  {pill.count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <input
            ref={searchInputRef}
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search store, market, or BA… (/)"
            aria-label="Search today's events by store, market, or BA"
            className="px-3 py-1.5 rounded-[8px] text-xs"
            style={{
              background: "var(--spark-bg)",
              border: "1px solid var(--spark-border)",
              color: "var(--spark-text)",
              minWidth: 215,
            }}
          />
          <button
            type="button"
            onClick={handleCopyTodayBrief}
            disabled={filteredEvents.length === 0}
            className="spark-btn-ghost inline-flex items-center gap-1.5 text-xs px-2.5 py-1.5 rounded-[8px] cursor-pointer disabled:opacity-50"
          >
            {briefCopied ? <Check size={13} /> : <Copy size={13} />}
            {briefCopied ? "Brief copied" : "Copy Today Brief"}
          </button>
          <button
            type="button"
            onClick={handleExportTodayCsv}
            disabled={filteredEvents.length === 0}
            className="spark-btn-ghost inline-flex items-center gap-1.5 text-xs px-2.5 py-1.5 rounded-[8px] cursor-pointer disabled:opacity-50"
          >
            <Download size={13} />
            Export CSV
          </button>
          {showMap ? (
            <div
              className="pill-group lg:hidden"
              role="group"
              aria-label="Switch between map and list"
            >
              <button
                type="button"
                onClick={() => setMobileView("map")}
                className={`pill-btn ${mobileView === "map" ? "on" : ""}`}
              >
                Map
              </button>
              <button
                type="button"
                onClick={() => setMobileView("list")}
                className={`pill-btn ${mobileView === "list" ? "on" : ""}`}
              >
                List
              </button>
            </div>
          ) : null}
        </div>
      </div>

      {!showMap && coverage.note ? (
        <p className="text-sm" style={{ color: "var(--spark-text-meta)" }}>
          {coverage.note}
        </p>
      ) : null}
      <div
        className={
          showMap
            ? "grid gap-5 grid-cols-1 lg:grid-cols-[minmax(0,1fr)_400px] 2xl:grid-cols-[minmax(0,1fr)_460px]"
            : "grid gap-5 grid-cols-1"
        }
      >
        {showMap ? (
          <div
            className={`spark-card overflow-hidden order-1 flex-col h-[460px] lg:h-[calc(100dvh-250px)] lg:min-h-[580px] lg:max-h-[820px] ${
              mobileView === "map" ? "flex" : "hidden lg:flex"
            }`}
          >
            <div className="relative flex-1 min-h-0">
              <Suspense
                fallback={
                  <div
                    className="absolute inset-0 grid place-items-center text-xs"
                    style={{ color: "var(--spark-text-meta)" }}
                  >
                    Loading map…
                  </div>
                }
              >
                <TodayMapView
                  apiKey={apiKey}
                  pins={filteredPins}
                  bas={filteredBas}
                  fitKey={filteredPinSet}
                  scope={scope}
                  selectedUuid={selectedUuid}
                  focus={focus}
                  nameOf={nameOf}
                  onSelectPin={selectFromMap}
                  onCloseCard={closeCard}
                  onOpenEvent={openEvent}
                />
              </Suspense>
            </div>
            <div
              className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-x-6 gap-y-1.5"
              style={{ borderTop: "1px solid var(--spark-border)" }}
            >
              <MapLegend showPhones={filteredBas.length > 0} />
              {coverage.note ? (
                <p className="text-xs" style={{ color: "var(--spark-text-meta)" }}>
                  {coverage.note}
                </p>
              ) : null}
            </div>
          </div>
        ) : null}

        {/* Roster rail */}
        <div
          className={`spark-card overflow-hidden flex-col order-2 ${
            showMap
              ? `${mobileView === "list" ? "flex" : "hidden lg:flex"} min-h-[280px] max-h-[560px] lg:max-h-[calc(100dvh-250px)] lg:h-[calc(100dvh-250px)] lg:min-h-[580px]`
              : "flex"
          }`}
        >
          <div
            className="p-4 flex items-start justify-between gap-3"
            style={{ borderBottom: "1px solid var(--spark-border)" }}
          >
            <div className="min-w-0">
              <h3 className="font-bold">
                Today
                <span
                  className="text-xs font-normal ml-2 tab-num"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  {filtersActive
                    ? `${filteredEvents.length} of ${events.length} ${plural(events.length, "event", "events")}`
                    : `${events.length} ${plural(events.length, "event", "events")}`}
                </span>
              </h3>
              <p className="text-xs mt-1 tab-num" style={{ color: "var(--spark-text-meta)" }}>
                {counts.onClock} clocked in · {clockSummary.clockedOut} clocked out ·{" "}
                <span
                  style={{
                    color:
                      clockSummary.noShows > 0 ? "var(--spark-orange)" : undefined,
                  }}
                >
                  {clockSummary.noShows} {plural(clockSummary.noShows, "no-show", "no-shows")}
                </span>
              </p>
            </div>
            {!isClient ? (
              <Link
                to="/live-board"
                className="text-xs underline shrink-0"
                style={{ color: "var(--spark-text)" }}
              >
                On the clock
              </Link>
            ) : null}
          </div>
          {filteredEvents.length === 0 ? (
            <div
              className="p-6 text-center text-sm space-y-2"
              style={{ color: "var(--spark-text-meta)" }}
            >
              <p>No shifts match this filter.</p>
              <button
                type="button"
                onClick={() => {
                  setStatusFilter("all");
                  setSearchQuery("");
                }}
                className="underline font-semibold text-xs cursor-pointer"
                style={{ color: "var(--spark-text)" }}
              >
                Reset filters
              </button>
            </div>
          ) : (
            <ul className="overflow-y-auto flex-1 spark-scroll-thin">
              {filteredEvents.map((e) => (
                <EventRow
                  key={e.uuid}
                  event={e}
                  selected={e.uuid === selectedUuid}
                  people={peopleLines(e, nameOf)}
                  onShowOnMap={showOnMap}
                  returnState={returnState}
                  rowRef={(el) => {
                    if (el) rowEls.current.set(e.uuid, el);
                    else rowEls.current.delete(e.uuid);
                  }}
                />
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
};

const TodayPreloader: React.FC<{ apiKey: string | undefined }> = ({ apiKey }) => {
  const { tenantId } = useAuthStore();
  const { isClient } = useSparkRole();
  const [tick, setTick] = useState(0);
  const [now, setNow] = useState(() => new Date());

  const [pingQueryRef, loadPings] = useQueryLoader<RecentLocationPingsQueryType>(
    RecentLocationPingsQuery,
  );
  const [shiftQueryRef, loadShifts] = useQueryLoader<LiveShiftBoardQueryType>(
    LiveShiftBoardQuery,
  );
  const [lowStockQueryRef, loadLowStock] =
    useQueryLoader<UpcomingLowStockShiftsQueryType>(UpcomingLowStockShiftsQuery);

  // Re-read the board and locations every minute when the tab is visible inside
  // startTransition so the page and map camera stay put while queries refresh.
  useVisibilityInterval(() => {
    startTransition(() => {
      setTick((t) => t + 1);
      setNow(new Date());
    });
  }, 60_000);

  useEffect(() => {
    const fire = () => {
      // Clients never receive BA phone GPS pings — skip the query completely
      // on mount and 60s polls instead of firing an empty/discarded request.
      if (!isClient) {
        loadPings(
          { withinMinutes: 120, tenantId: tenantId || null },
          { fetchPolicy: "network-only" },
        );
      }
      loadShifts(
        { tenantId: tenantId || null },
        { fetchPolicy: tick === 0 ? "store-and-network" : "network-only" },
      );
      loadLowStock(
        { tenantId: tenantId || null, hours: 72 },
        { fetchPolicy: tick === 0 ? "store-or-network" : "network-only" },
      );
    };
    if (tick > 0) {
      startTransition(fire);
    } else {
      fire();
    }
  }, [tenantId, isClient, tick, loadPings, loadShifts, loadLowStock]);

  if (!shiftQueryRef || !lowStockQueryRef || (!isClient && !pingQueryRef)) {
    return <DashboardSkeleton />;
  }

  return (
    <Inner
      apiKey={apiKey}
      pingQueryRef={isClient ? null : (pingQueryRef ?? null)}
      shiftQueryRef={shiftQueryRef}
      lowStockQueryRef={lowStockQueryRef}
      now={now}
    />
  );
};

export default function SparkToday() {
  const { isClient } = useSparkRole();
  const apiKey = (import.meta as { env?: Record<string, string> }).env
    ?.VITE_GOOGLE_MAPS_API_KEY;

  return (
    <Layout>
      <div className="space-y-5 w-full spark-fade-in spark-scale">
        <SparkHubTabs tabs={SCHEDULE_HUB_TABS} ariaLabel="Schedule views" />
        <SparkPageHeader
          title={isClient ? "Today's activations" : "Today, on the ground"}
          infoTip={
            isClient
              ? "Live schedule and check-in status across today's activations."
              : "Live bookings and check-ins for today. Punch edits live under On the clock."
          }
        />

        <Suspense fallback={<DashboardSkeleton />}>
          <TodayPreloader apiKey={apiKey} />
        </Suspense>
      </div>
    </Layout>
  );
}
