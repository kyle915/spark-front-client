import { Link, useLocation, useNavigate, useSearchParams } from "react-router";
import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowUpDown,
  CalendarPlus,
  Check,
  Copy,
  Download,
  Eye,
  Search,
  Store,
} from "lucide-react";
import Layout from "@/layout/Layout";
import SparkEmptyState from "@/shared/SparkEmptyState";
import SparkPageHeader from "@/shared/SparkPageHeader";
import SparkHubTabs from "@/shared/SparkHubTabs";
import { LeafTabs } from "@/motion/LeafTabs";
import { SCHEDULE_HUB_TABS } from "@/shared/sparkHubNav";
import { useAllEventPages } from "@/hooks/useAllEventPages";
import { useAllConnectionPages } from "@/hooks/useAllConnectionPages";
import { addDaysIso, opsTodayIso, venueDayOf } from "@/utils/venueDay";
import { RequestsQuery } from "@/api/queries/RequestsQuery";
import type { RequestsQuery as RequestsQueryType } from "@api/queries/__generated__/RequestsQuery.graphql";
import ChangeEventDateDialog from "@/events/ChangeEventDateDialog";
import { useAuthStore } from "@/store/authStore";
import { useStoreSheetStore } from "@/store/storeSheetStore";
import useSparkRole from "@/hooks/useSparkRole";
import LinkedSheetChip from "@/components/inputs/LinkedSheetChip";
import TerritoryScopeBadge from "@/shared/TerritoryScopeBadge";
import { matchesTerritoryEvent } from "@/shared/usStates";
import {
  territoryFilterArgs,
  useActiveTerritoryScope,
  useTerritoryStore,
} from "@/store/territoryStore";
import { downloadCsvFile } from "@/public/pitch/pitchCsvExport";
import {
  buildShiftsIcs,
  downloadShiftsIcs,
  type BookedShiftCalendarData,
} from "@/public/jobs/shiftCalendar";
import { stepQuickPeekIndex, type QuickPeekItem } from "@/requests/quickPeekNav";
import { isEditableElement } from "@/requests/trackerKeyboardNav";
import UpcomingList, { UpcomingSkeleton, type UpcomingRow } from "./UpcomingList";
import {
  filterUpcomingRows,
  rowNeedsAttention,
  UPCOMING_HORIZONS,
  type UpcomingHorizonDays,
} from "./upcomingFilters";
import {
  formatUpcomingDayHeading,
  formatUpcomingLocation as locationOf,
  formatUpcomingTimeRange,
  isDayInUpcomingWindow,
  isUpcomingRowReschedulable,
  parseVenueClock,
  shouldIncludeUpcomingRequest,
  sortUpcomingRows,
} from "./upcomingHelpers";
import {
  buildUpcomingScheduleBrief,
  buildUpcomingScheduleCsv,
  resolveUpcomingStaffingReadiness,
  staffingReadinessLabel,
  summarizeUpcomingReadiness,
} from "./upcomingBriefHelpers";
import { ACTIVE_STATUS_SLUGS } from "@/requests/masterTrackerFilters";

const RequestQuickPeekSheet = lazy(
  () => import("@/requests/RequestQuickPeekSheet"),
);

type UpcomingRequestRow = NonNullable<
  NonNullable<RequestsQueryType["response"]["requests"]["edges"][number]>["node"]
>;

type UpcomingViewMode = "list" | "table";
type UpcomingReadinessFilter =
  | "all"
  | "confirmed"
  | "unstaffed"
  | "pending"
  | "attention";
type UpcomingSortKey =
  | "date"
  | "name"
  | "market"
  | "tactic"
  | "staffing"
  | "status";

const VALID_READINESS_FILTERS = new Set<UpcomingReadinessFilter>([
  "all",
  "confirmed",
  "unstaffed",
  "pending",
  "attention",
]);

function upcomingRowKey(row: Pick<UpcomingRow, "source" | "uuid">): string {
  return `${row.source}-${row.uuid}`;
}

function resolveIsoDateTime(
  dateYmd: string,
  rawClock: string | null | undefined,
  fallbackHour = 12,
): string {
  const trimmed = (rawClock ?? "").trim();
  if (trimmed && /^\d{4}-\d{2}-\d{2}/.test(trimmed) && Number.isFinite(Date.parse(trimmed))) {
    return trimmed;
  }
  const clock = parseVenueClock(trimmed);
  if (clock) {
    return `${dateYmd}T${String(clock.h).padStart(2, "0")}:${clock.m}:00`;
  }
  return `${dateYmd}T${String(fallbackHour).padStart(2, "0")}:00:00`;
}

function upcomingRowToCalendarShift(row: UpcomingRow): BookedShiftCalendarData {
  const startsAt = resolveIsoDateTime(row.date, row.startRaw, 12);
  const endsAt = row.endRaw ? resolveIsoDateTime(row.date, row.endRaw, 16) : undefined;
  const marketLabel = [row.market, row.stateCode].filter(Boolean).join(", ");
  const briefParts = [
    marketLabel ? `Market: ${marketLabel}` : "",
    row.requestType ? `Tactic: ${row.requestType}` : "",
    `Staffing: ${staffingReadinessLabel(row)}`,
    row.status ? `Status: ${row.status}` : "",
    row.productNames && row.productNames.length > 0
      ? `Products: ${row.productNames.join(", ")}`
      : "",
  ].filter(Boolean);
  return {
    id: upcomingRowKey(row),
    title: row.name,
    typeLabel: row.requestType ?? undefined,
    venue: row.name,
    address: row.address ?? (row.location || undefined),
    startsAt,
    endsAt,
    timezone: row.timezoneLabel ?? undefined,
    brief: briefParts.join(" · "),
  };
}

function downloadMultiShiftIcs(
  shifts: ReadonlyArray<BookedShiftCalendarData>,
  filename: string,
): void {
  if (typeof document === "undefined" || shifts.length === 0) return;
  const ics = buildShiftsIcs(shifts);
  const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = "noopener";
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function upcomingRowToQuickPeekItem(
  row: UpcomingRow,
  isClient: boolean,
): QuickPeekItem {
  const t = formatUpcomingTimeRange(row.startRaw, row.endRaw);
  const marketLabel = [row.market, row.stateCode].filter(Boolean).join(", ");
  const fullHref =
    row.source === "event"
      ? `/event/view/${row.uuid}`
      : `/request/view/${row.uuid}`;
  return {
    uuid: row.requestUuid || row.uuid,
    id: row.globalRequestId || row.eventId || row.uuid,
    reqLabel:
      row.requestType || (row.source === "event" ? "Activation" : "Request"),
    venue: row.name,
    market: marketLabel || null,
    address: row.address ?? (row.location || null),
    dateLabel: formatUpcomingDayHeading(row.date),
    timeLabel: t.end ? `${t.startFull} – ${t.end}` : t.startFull,
    statusLabel: row.status || row.statusSlug || "Approved",
    statusSlug: row.statusSlug || "approved",
    type: row.requestType ?? null,
    skus: row.productNames,
    staffingSummary: staffingReadinessLabel(row),
    schedulingStatusLabel: row.schedulingStatus ?? null,
    eventId: row.eventId ?? null,
    eventUuid: row.eventUuid ?? (row.source === "event" ? row.uuid : null),
    recapEventUuid: row.recapEventUuid ?? null,
    recapCount: row.recapsFiledCount,
    assignedBaCount: row.assignedBaCount,
    confirmedBaCount: row.confirmedBaCount,
    openShiftsOpen: row.openShiftsCount,
    fullHref,
    editHref:
      !isClient && row.requestUuid ? `/request/edit/${row.requestUuid}` : null,
  };
}

function matchesReadinessFilter(
  row: UpcomingRow,
  filter: UpcomingReadinessFilter,
): boolean {
  if (filter === "all") return true;
  if (filter === "attention") return rowNeedsAttention(row);
  if (filter === "confirmed") {
    const state = resolveUpcomingStaffingReadiness(row);
    return state === "confirmed" || state === "staffed";
  }
  if (filter === "unstaffed") {
    return resolveUpcomingStaffingReadiness(row) === "unstaffed";
  }
  const slug = (row.statusSlug || "").toLowerCase();
  return slug === "pending" || slug === "queue" || row.hasAddress === false;
}

function countOpenShifts(req?: UpcomingRequestRow | null): number {
  if (!req?.openShifts) return 0;
  return req.openShifts.filter(
    (s) => (s?.status ?? "").toLowerCase() === "open",
  ).length;
}

function extractRequestEnrichment(req?: UpcomingRequestRow | null) {
  if (!req) return {};
  const products = (req.products ?? [])
    .map((p) => (p?.name ?? "").trim())
    .filter(Boolean);
  return {
    globalRequestId: req.id ? String(req.id) : null,
    requestUuid: req.uuid ? String(req.uuid) : null,
    eventId: req.event?.id ? String(req.event.id) : null,
    eventUuid: req.event?.uuid ? String(req.event.uuid) : null,
    recapsFiledCount:
      typeof req.recapsFiledCount === "number" ? req.recapsFiledCount : undefined,
    recapEventUuid: req.recapEventUuid ? String(req.recapEventUuid) : null,
    assignedBaCount:
      typeof req.event?.assignedAmbassadorsCount === "number"
        ? req.event.assignedAmbassadorsCount
        : undefined,
    confirmedBaCount:
      typeof req.event?.confirmedAmbassadorsCount === "number"
        ? req.event.confirmedAmbassadorsCount
        : undefined,
    openShiftsCount: countOpenShifts(req),
    schedulingStatus: req.schedulingStatus ?? null,
    requestType: req.requestType?.name ?? null,
    market: req.market ?? req.location?.name ?? null,
    stateCode: req.state?.code ?? req.retailer?.location?.state?.code ?? null,
    productNames: products.length > 0 ? products : undefined,
  };
}

function UpcomingHeader({
  horizonDays,
  count,
  onExportIcs,
  onExportCsv,
  onCopyBrief,
  briefCopied,
}: {
  horizonDays: UpcomingHorizonDays;
  count?: number;
  onExportIcs?: () => void;
  onExportCsv?: () => void;
  onCopyBrief?: () => void;
  briefCopied?: boolean;
}) {
  return (
    <SparkPageHeader
      title="Upcoming"
      support={
        count === undefined
          ? `Next ${horizonDays} days`
          : `Next ${horizonDays} days · ${count} ${count === 1 ? "event" : "events"}`
      }
      action={
        <div className="flex flex-wrap items-center gap-2">
          {onCopyBrief ? (
            <button
              type="button"
              onClick={onCopyBrief}
              className="spark-btn-ghost inline-flex items-center gap-1.5 text-xs"
            >
              {briefCopied ? <Check size={13} /> : <Copy size={13} />}
              {briefCopied ? "Brief copied" : "Copy Schedule Brief"}
            </button>
          ) : null}
          {onExportIcs ? (
            <button
              type="button"
              onClick={onExportIcs}
              className="spark-btn-ghost inline-flex items-center gap-1.5 text-xs"
            >
              <CalendarPlus size={13} />
              Export .ics
            </button>
          ) : null}
          {onExportCsv ? (
            <button
              type="button"
              onClick={onExportCsv}
              className="spark-btn-ghost inline-flex items-center gap-1.5 text-xs"
            >
              <Download size={13} />
              Export CSV
            </button>
          ) : null}
          <LinkedSheetChip />
        </div>
      }
    />
  );
}

const VALID_UPCOMING_HORIZONS = new Set<UpcomingHorizonDays>(
  UPCOMING_HORIZONS.map((opt) => opt.days),
);
const VALID_UPCOMING_SORTS = new Set<UpcomingSortKey>([
  "date",
  "name",
  "market",
  "tactic",
  "staffing",
  "status",
]);

function parseHorizonParam(raw: string | null): UpcomingHorizonDays {
  const num = raw ? Number.parseInt(raw, 10) : NaN;
  if (VALID_UPCOMING_HORIZONS.has(num as UpcomingHorizonDays)) {
    return num as UpcomingHorizonDays;
  }
  return 7;
}

const Inner: React.FC<{
  isClient: boolean;
  horizonDays: UpcomingHorizonDays;
  onHorizonChange: (days: UpcomingHorizonDays) => void;
}> = ({ isClient, horizonDays, onHorizonChange }) => {
  const { tenantId } = useAuthStore();
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const openStoreSheet = useStoreSheetStore((s) => s.openStoreSheet);
  const scope = useActiveTerritoryScope();
  const setMode = useTerritoryStore((s) => s.setMode);
  const territoryArgs = useMemo(() => territoryFilterArgs(scope), [scope]);
  const [refreshKey, setRefreshKey] = useState(0);
  const [rescheduleRow, setRescheduleRow] = useState<UpcomingRow | null>(null);
  const [peekKey, setPeekKey] = useState<string | null>(null);
  const [readinessFilter, setReadinessFilter] =
    useState<UpcomingReadinessFilter>(() => {
      const raw = searchParams.get("filter") as UpcomingReadinessFilter | null;
      return raw && VALID_READINESS_FILTERS.has(raw) ? raw : "all";
    });
  const [searchQuery, setSearchQuery] = useState(
    () => searchParams.get("q") ?? "",
  );
  const [viewMode, setViewMode] = useState<UpcomingViewMode>(() =>
    searchParams.get("view") === "table" ? "table" : "list",
  );
  const [sortKey, setSortKey] = useState<UpcomingSortKey>(() => {
    const raw = searchParams.get("sort") as UpcomingSortKey | null;
    return raw && VALID_UPCOMING_SORTS.has(raw) ? raw : "date";
  });
  const [sortDir, setSortDir] = useState<"asc" | "desc">(() =>
    searchParams.get("dir") === "desc" ? "desc" : "asc",
  );
  const [briefCopied, setBriefCopied] = useState(false);

  useEffect(() => {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        const setOrDelete = (k: string, v: string) => {
          if (v) next.set(k, v);
          else next.delete(k);
        };
        setOrDelete("days", horizonDays === 7 ? "" : String(horizonDays));
        setOrDelete("view", viewMode === "list" ? "" : viewMode);
        setOrDelete("filter", readinessFilter === "all" ? "" : readinessFilter);
        setOrDelete("q", searchQuery.trim());
        setOrDelete("sort", sortKey === "date" ? "" : sortKey);
        setOrDelete("dir", sortDir === "asc" ? "" : sortDir);
        return next.toString() === prev.toString() ? prev : next;
      },
      { replace: true },
    );
  }, [
    horizonDays,
    viewMode,
    readinessFilter,
    searchQuery,
    sortKey,
    sortDir,
    setSearchParams,
  ]);

  const today = useMemo(() => opsTodayIso(), []);
  const end = useMemo(
    () => addDaysIso(today, horizonDays),
    [today, horizonDays],
  );

  const requestsVars = useMemo(
    () => ({
      first: 150,
      filters: {
        ...(tenantId ? { tenantId } : {}),
        statusSlugs: [...ACTIVE_STATUS_SLUGS],
        startDate: addDaysIso(today, -1),
        endDate: addDaysIso(end, 1),
        ...territoryArgs,
      },
    }),
    [tenantId, today, end, territoryArgs],
  );

  const { events, loadingMore: loadingMoreEvents } = useAllEventPages(
    {
      ...(tenantId ? { tenantId } : {}),
      startDate: addDaysIso(today, -1),
      endDate: addDaysIso(end, 1),
    },
    { fetchKey: refreshKey },
  );

  const { nodes: requests, loadingMore: loadingMoreRequests } =
    useAllConnectionPages<RequestsQueryType, UpcomingRequestRow>(
      RequestsQuery,
      requestsVars,
      (response) => response.requests,
    );
  const loadingMore = loadingMoreEvents || loadingMoreRequests;

  const rows: UpcomingRow[] = useMemo(() => {
    const out: UpcomingRow[] = [];
    const reqByEventUuid = new Map<string, UpcomingRequestRow>();
    for (const r of requests) {
      const evUuid = r.event?.uuid ? String(r.event.uuid) : "";
      if (evUuid && !reqByEventUuid.has(evUuid)) {
        reqByEventUuid.set(evUuid, r);
      }
    }

    for (const n of events) {
      if (isClient && scope.active && !matchesTerritoryEvent(n, scope)) continue;
      const day = venueDayOf(n);
      if (!isDayInUpcomingWindow(day, today, end)) continue;
      const name = n.name ?? "Untitled";
      const linkedReq = reqByEventUuid.get(String(n.uuid));
      const enriched = extractRequestEnrichment(linkedReq);
      out.push({
        uuid: String(n.uuid),
        name,
        date: day!,
        sortAt: n.startTime ?? n.date ?? "",
        startRaw: n.startTime ?? null,
        endRaw: n.endTime ?? null,
        location: locationOf(name, n.request?.retailer?.name, n.address),
        address: n.address ?? null,
        status: n.status?.name ?? "",
        statusSlug: (n.status?.slug ?? n.status?.name ?? "")
          .toString()
          .toLowerCase(),
        source: "event",
        hasAddress: Boolean((n.address ?? "").trim()),
        timezoneLabel: n.timezone?.code ?? n.timezone?.name ?? null,
        ...enriched,
        requestUuid:
          enriched.requestUuid ??
          (n.request?.uuid ? String(n.request.uuid) : null),
        globalRequestId:
          enriched.globalRequestId ??
          (n.request?.id ? String(n.request.id) : null),
        eventId: n.id ? String(n.id) : enriched.eventId ?? null,
        eventUuid: String(n.uuid),
      });
    }

    const seenEventUuids = new Set(out.map((r) => r.uuid));
    for (const r of requests) {
      const day = venueDayOf(r);
      if (!isDayInUpcomingWindow(day, today, end)) continue;
      const slug = (r.status?.slug ?? r.status?.name ?? "")
        .toString()
        .toLowerCase();
      if (
        !shouldIncludeUpcomingRequest(
          { statusSlug: slug, eventUuid: r.event?.uuid },
          seenEventUuids,
        )
      ) {
        continue;
      }
      const name = r.retailer?.name ?? r.name ?? "Untitled";
      const enriched = extractRequestEnrichment(r);
      out.push({
        uuid: String(r.uuid),
        name,
        date: day!,
        sortAt: r.startTime ?? r.date ?? "",
        startRaw: r.startTime ?? null,
        endRaw: r.endTime ?? null,
        location: locationOf(name, null, r.address),
        address: r.address ?? null,
        status: r.status?.name ?? "Pending",
        statusSlug: slug || "pending",
        source: "request",
        hasAddress: Boolean((r.address ?? "").trim()),
        ...enriched,
      });
    }

    return sortUpcomingRows(out);
  }, [events, requests, today, end, isClient, scope]);

  const searchFilteredRows = useMemo(
    () => filterUpcomingRows(rows, "all", searchQuery),
    [rows, searchQuery],
  );
  const readinessStats = useMemo(
    () => summarizeUpcomingReadiness(searchFilteredRows),
    [searchFilteredRows],
  );
  const visibleRows = useMemo(
    () =>
      searchFilteredRows.filter((row) =>
        matchesReadinessFilter(row, readinessFilter),
      ),
    [searchFilteredRows, readinessFilter],
  );

  const sortedTableRows = useMemo(() => {
    const dir = sortDir === "asc" ? 1 : -1;
    const rankReadiness = (row: UpcomingRow): number => {
      const r = resolveUpcomingStaffingReadiness(row);
      if (r === "unstaffed") return 0;
      if (r === "pending") return 1;
      if (r === "staffed") return 2;
      if (r === "confirmed") return 3;
      if (r === "drop_only") return 4;
      return 5;
    };
    return [...visibleRows].sort((a, b) => {
      let cmp = 0;
      if (sortKey === "date") {
        cmp = `${a.date} ${a.sortAt}`.localeCompare(`${b.date} ${b.sortAt}`);
      } else if (sortKey === "name") {
        cmp = a.name.localeCompare(b.name);
      } else if (sortKey === "market") {
        const ma = [a.market, a.stateCode].filter(Boolean).join(", ");
        const mb = [b.market, b.stateCode].filter(Boolean).join(", ");
        cmp = ma.localeCompare(mb);
      } else if (sortKey === "tactic") {
        cmp = (a.requestType ?? "").localeCompare(b.requestType ?? "");
      } else if (sortKey === "staffing") {
        cmp = rankReadiness(a) - rankReadiness(b);
      } else {
        cmp = (a.status || a.statusSlug).localeCompare(
          b.status || b.statusSlug,
        );
      }
      return cmp !== 0
        ? cmp * dir
        : `${a.date} ${a.sortAt}`.localeCompare(`${b.date} ${b.sortAt}`);
    });
  }, [visibleRows, sortKey, sortDir]);

  const toggleSort = (key: UpcomingSortKey) => {
    if (sortKey === key) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDir("asc");
    }
  };

  const orderedRows = viewMode === "table" ? sortedTableRows : visibleRows;

  const peekIndex = useMemo(
    () =>
      peekKey
        ? orderedRows.findIndex((r) => upcomingRowKey(r) === peekKey)
        : -1,
    [orderedRows, peekKey],
  );

  const peekRow = peekIndex >= 0 ? orderedRows[peekIndex] : null;
  const peekItem = useMemo(
    () => (peekRow ? upcomingRowToQuickPeekItem(peekRow, isClient) : null),
    [peekRow, isClient],
  );
  const nextPeekItem = useMemo(() => {
    if (peekIndex < 0 || peekIndex + 1 >= orderedRows.length) return null;
    return upcomingRowToQuickPeekItem(orderedRows[peekIndex + 1], isClient);
  }, [orderedRows, peekIndex, isClient]);

  const handleStepPeek = useCallback(
    (delta: 1 | -1) => {
      if (orderedRows.length === 0) return;
      const cur = peekIndex >= 0 ? peekIndex : 0;
      const nextIdx = stepQuickPeekIndex(cur, orderedRows.length, delta);
      const nextRow = orderedRows[nextIdx];
      if (nextRow) setPeekKey(upcomingRowKey(nextRow));
    },
    [orderedRows, peekIndex],
  );

  const handleOpenPeek = useCallback((row: UpcomingRow) => {
    setPeekKey(upcomingRowKey(row));
  }, []);

  // J / K keyboard stepping to open QuickPeek directly from the schedule list.
  useEffect(() => {
    if (peekKey !== null || orderedRows.length === 0) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
      if (isEditableElement(e.target)) return;
      if (
        typeof document !== "undefined" &&
        document.querySelector(
          '[role="dialog"], [aria-modal="true"], [data-vaul-drawer][data-state="open"], [data-spark-command-palette-open="true"]',
        )
      ) {
        return;
      }
      if (e.key === "j" || e.key === "J") {
        e.preventDefault();
        setPeekKey(upcomingRowKey(orderedRows[0]));
      } else if (e.key === "k" || e.key === "K") {
        e.preventDefault();
        setPeekKey(upcomingRowKey(orderedRows[orderedRows.length - 1]));
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [peekKey, orderedRows]);

  const handleExportCsv = () => {
    downloadCsvFile(
      `spark-upcoming-${horizonDays}d-${today}.csv`,
      buildUpcomingScheduleCsv(sortedTableRows),
    );
  };

  const handleExportAllIcs = () => {
    if (orderedRows.length === 0) return;
    downloadMultiShiftIcs(
      orderedRows.map(upcomingRowToCalendarShift),
      `spark-upcoming-${horizonDays}d-${today}.ics`,
    );
  };

  const handleExportRowIcs = useCallback((row: UpcomingRow) => {
    downloadShiftsIcs([upcomingRowToCalendarShift(row)]);
  }, []);

  const handleCopyBrief = async () => {
    const brief = buildUpcomingScheduleBrief(
      sortedTableRows,
      horizonDays,
      scope.active ? scope.summaryLabel : null,
    );
    try {
      await navigator.clipboard.writeText(brief);
      setBriefCopied(true);
      window.setTimeout(() => setBriefCopied(false), 2000);
    } catch {
      /* ignore clipboard denial */
    }
  };

  const peekStore = (row: UpcomingRow) =>
    openStoreSheet({
      requestId:
        row.globalRequestId ??
        (row.source === "request" ? row.uuid : undefined),
      storeName: row.name,
      address: row.address ?? null,
      fallbackTitle: row.name,
    });

  const handleSelectReadinessTile = (key: UpcomingReadinessFilter) => {
    setReadinessFilter((cur) => (cur === key && key !== "all" ? "all" : key));
  };

  const filtersActive = readinessFilter !== "all" || Boolean(searchQuery.trim());

  return (
    <>
      <UpcomingHeader
        horizonDays={horizonDays}
        count={visibleRows.length}
        onExportIcs={orderedRows.length > 0 ? handleExportAllIcs : undefined}
        onExportCsv={rows.length > 0 ? handleExportCsv : undefined}
        onCopyBrief={rows.length > 0 ? () => void handleCopyBrief() : undefined}
        briefCopied={briefCopied}
      />

      <TerritoryScopeBadge
        scope={scope}
        onResetToNational={() => setMode("national")}
      />

      {rows.length > 0 ? (
        <div
          className="spark-kpi-band"
          data-testid="upcoming-readiness-kpi-band"
          role="tablist"
          aria-label="Filter upcoming activations by readiness"
        >
          <div
            className="grid grid-cols-2 lg:grid-cols-4 gap-px"
            style={{ background: "var(--spark-hairline, var(--spark-border))" }}
          >
            {(
              [
                {
                  key: "all" as const,
                  label: "Total activations",
                  value: readinessStats.total,
                  tone: "var(--spark-text)",
                },
                {
                  key: "confirmed" as const,
                  label: "Confirmed / staffed",
                  value: readinessStats.confirmedOrStaffed,
                  tone: "var(--spark-ok-ink, #166534)",
                },
                {
                  key: "unstaffed" as const,
                  label: "Open shifts / unstaffed",
                  value: readinessStats.unstaffedOrOpen,
                  tone:
                    readinessStats.unstaffedOrOpen > 0
                      ? "var(--spark-warn-ink, #b45309)"
                      : "var(--spark-text)",
                },
                {
                  key: "pending" as const,
                  label: "Pending / missing address",
                  value: readinessStats.pendingOrMissingAddress,
                  tone:
                    readinessStats.pendingOrMissingAddress > 0
                      ? "var(--spark-warn-ink, #b45309)"
                      : "var(--spark-text)",
                },
              ] as const
            ).map((stat) => {
              const active = readinessFilter === stat.key;
              return (
                <button
                  key={stat.key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => handleSelectReadinessTile(stat.key)}
                  className="px-4 py-3 text-left cursor-pointer transition relative"
                  style={{
                    background: active
                      ? "color-mix(in srgb, var(--spark-lime) 8%, var(--spark-surface))"
                      : "var(--spark-surface)",
                    boxShadow: active
                      ? "inset 0 -2px 0 var(--spark-lime)"
                      : "none",
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className="text-xs font-medium"
                      style={{ color: "var(--spark-text-meta)" }}
                    >
                      {stat.label}
                    </span>
                    {active ? (
                      <span
                        className="w-1.5 h-1.5 rounded-full shrink-0"
                        style={{ background: "var(--spark-lime)" }}
                        aria-hidden="true"
                      />
                    ) : null}
                  </div>
                  <div
                    className="text-lg font-bold tabular-nums mt-0.5"
                    style={{ color: stat.tone }}
                  >
                    {stat.value.toLocaleString()}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <LeafTabs
            ariaLabel="Upcoming window"
            value={String(horizonDays)}
            onChange={(next) =>
              onHorizonChange(Number(next) as UpcomingHorizonDays)
            }
            options={UPCOMING_HORIZONS.map((opt) => ({
              key: String(opt.days),
              label: opt.label,
            }))}
          />
          <LeafTabs
            ariaLabel="Schedule view mode"
            value={viewMode}
            onChange={setViewMode}
            options={[
              { key: "list", label: "Day List" },
              { key: "table", label: "Table" },
            ]}
          />
          {filtersActive ? (
            <button
              type="button"
              onClick={() => {
                setReadinessFilter("all");
                setSearchQuery("");
              }}
              className="text-xs underline px-1.5 py-1 cursor-pointer"
              style={{ color: "var(--spark-text-meta)" }}
            >
              Reset filter
            </button>
          ) : null}
        </div>

        <div className="flex items-center gap-2.5 flex-1 sm:flex-none justify-end min-w-[220px]">
          {orderedRows.length > 0 ? (
            <span
              className="hidden xl:inline mono text-xs shrink-0"
              style={{ color: "var(--spark-text-meta)" }}
            >
              J / K quick-peek
            </span>
          ) : null}
          <div className="relative flex-1 sm:flex-none min-w-[220px] sm:min-w-[240px]">
            <Search
              size={13}
              aria-hidden="true"
              className="absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
              style={{ color: "var(--spark-text-meta)" }}
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search venue, market, or SKU…"
              aria-label="Filter upcoming shifts"
              className="w-full rounded-lg pl-8 pr-3 py-1.5 text-xs"
              style={{
                background: "var(--spark-field-bg, var(--spark-surface))",
                border: "1px solid var(--spark-border)",
                color: "var(--spark-text)",
              }}
            />
          </div>
        </div>
      </div>

      {rows.length === 0 ? (
        <SparkEmptyState
          illustration="calendar"
          title={
            isClient && scope.active && scope.summaryLabel
              ? `Nothing scheduled in ${scope.summaryLabel} in the next ${horizonDays} days`
              : `Nothing scheduled in the next ${horizonDays} days`
          }
          body={
            isClient && scope.active
              ? "Switch to All National to view upcoming activations outside your pinned territory."
              : isClient
                ? "Your requests show here once they're approved or waiting for approval."
                : "Approved events and pending requests show here."
          }
          action={
            <div className="flex flex-col items-center gap-3 w-full">
              <div
                data-testid="upcoming-empty-range-pills"
                role="group"
                aria-label="Quick upcoming date range"
                className="inline-flex items-center gap-1.5 flex-wrap justify-center"
              >
                {UPCOMING_HORIZONS.map((opt) => {
                  const active = horizonDays === opt.days;
                  return (
                    <button
                      key={opt.days}
                      type="button"
                      aria-pressed={active}
                      onClick={() => onHorizonChange(opt.days)}
                      className="px-3 py-1.5 rounded-full text-xs font-semibold tab-num cursor-pointer transition"
                      style={
                        active
                          ? {
                              background: "var(--spark-text)",
                              color: "var(--spark-surface)",
                              border: "1px solid var(--spark-text)",
                            }
                          : {
                              background: "var(--spark-surface)",
                              color: "var(--spark-text-secondary)",
                              border: "1px solid var(--spark-border)",
                            }
                      }
                    >
                      Next {opt.days} days
                    </button>
                  );
                })}
              </div>
              <div className="flex items-center gap-2 flex-wrap justify-center">
                {isClient && scope.active ? (
                  <button
                    type="button"
                    onClick={() => setMode("national")}
                    className="spark-btn-ghost"
                  >
                    Switch to All National
                  </button>
                ) : null}
                <Link to="/requests/create" className="spark-btn-primary">
                  Create Request
                </Link>
                <Link to="/requests/list" className="spark-btn-ghost">
                  Open the tracker
                </Link>
              </div>
            </div>
          }
        />
      ) : visibleRows.length === 0 ? (
        <div
          className="spark-card p-6 text-center text-sm"
          style={{ color: "var(--spark-text-meta)" }}
        >
          No upcoming shifts match your filter.{" "}
          <button
            type="button"
            onClick={() => {
              setReadinessFilter("all");
              setSearchQuery("");
            }}
            className="underline font-semibold cursor-pointer"
            style={{ color: "var(--spark-text)" }}
          >
            Reset filters
          </button>
        </div>
      ) : (
        <>
          {viewMode === "list" ? (
            <UpcomingList
              rows={visibleRows}
              today={today}
              activeKey={peekKey}
              onPeek={handleOpenPeek}
              onDownloadIcs={handleExportRowIcs}
              onReschedule={(row) => setRescheduleRow(row)}
              onPeekStore={peekStore}
            />
          ) : (
            <div className="spark-card overflow-hidden">
              <div className="overflow-x-auto max-h-[68vh]">
                <table className="w-full text-xs border-collapse">
                  <thead
                    className="sticky top-0 z-10"
                    style={{
                      background: "var(--spark-surface-subtle, var(--spark-surface))",
                      borderBottom: "1px solid var(--spark-border)",
                    }}
                  >
                    <tr>
                      {(
                        [
                          ["date", "Date / Time"],
                          ["name", "Event / Retailer"],
                          ["market", "Market"],
                          ["tactic", "Tactic"],
                          ["staffing", "Staffing"],
                          ["status", "Status"],
                        ] as ReadonlyArray<[UpcomingSortKey, string]>
                      ).map(([colKey, label]) => (
                        <th
                          key={colKey}
                          scope="col"
                          aria-sort={
                            sortKey === colKey
                              ? sortDir === "asc"
                                ? "ascending"
                                : "descending"
                              : "none"
                          }
                          className="text-left px-3 py-2.5 font-semibold whitespace-nowrap"
                          style={{ color: "var(--spark-text-secondary)" }}
                        >
                          <button
                            type="button"
                            onClick={() => toggleSort(colKey)}
                            className="inline-flex items-center gap-1 cursor-pointer hover:opacity-80"
                          >
                            {label}
                            <ArrowUpDown size={11} />
                          </button>
                        </th>
                      ))}
                      <th
                        scope="col"
                        className="text-right px-3 py-2.5 font-semibold min-w-[108px]"
                        style={{ color: "var(--spark-text-secondary)" }}
                      >
                        Actions
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {sortedTableRows.map((row) => {
                      const t = formatUpcomingTimeRange(row.startRaw, row.endRaw);
                      const to =
                        row.source === "event"
                          ? `/event/view/${row.uuid}`
                          : `/request/view/${row.uuid}`;
                      const readiness = resolveUpcomingStaffingReadiness(row);
                      const marketLabel = [row.market, row.stateCode]
                        .filter(Boolean)
                        .join(", ");
                      const rowKey = upcomingRowKey(row);
                      const isRowActive = peekKey === rowKey;
                      return (
                        <tr
                          key={rowKey}
                          onClick={(e) => {
                            if (
                              (e.target as HTMLElement | null)?.closest(
                                "button, a",
                              )
                            ) {
                              return;
                            }
                            handleOpenPeek(row);
                          }}
                          className="spark-row-hover cursor-pointer transition-colors"
                          style={{
                            borderBottom: "1px solid var(--spark-border)",
                            background: isRowActive
                              ? "var(--spark-selected-row, rgba(var(--spark-ink-rgb), 0.05))"
                              : undefined,
                          }}
                        >
                          <td className="px-3 py-2.5 whitespace-nowrap tabular-nums">
                            <div
                              className="font-medium"
                              style={{ color: "var(--spark-text)" }}
                            >
                              {row.date}
                            </div>
                            <div style={{ color: "var(--spark-text-meta)" }}>
                              {t.end ? `${t.start} – ${t.end}` : t.start}
                            </div>
                          </td>
                          <td className="px-3 py-2.5 min-w-[200px]">
                            <Link
                              to={to}
                              state={{
                                from: `${location.pathname}${location.search}`,
                                fromLabel: "Upcoming",
                              }}
                              onClick={(e) => {
                                if (
                                  !e.metaKey &&
                                  !e.ctrlKey &&
                                  !e.shiftKey &&
                                  !e.altKey &&
                                  e.button === 0
                                ) {
                                  e.preventDefault();
                                  handleOpenPeek(row);
                                }
                              }}
                              className="font-semibold hover:underline"
                              style={{ color: "var(--spark-text)" }}
                            >
                              {row.name}
                            </Link>
                            {row.location ? (
                              <div
                                className="truncate max-w-[300px]"
                                style={{ color: "var(--spark-text-meta)" }}
                              >
                                {row.location}
                              </div>
                            ) : null}
                          </td>
                          <td
                            className="px-3 py-2.5 whitespace-nowrap"
                            style={{ color: "var(--spark-text-secondary)" }}
                          >
                            {marketLabel || "—"}
                          </td>
                          <td
                            className="px-3 py-2.5 whitespace-nowrap"
                            style={{ color: "var(--spark-text-secondary)" }}
                          >
                            {row.requestType || "—"}
                          </td>
                          <td className="px-3 py-2.5 whitespace-nowrap">
                            <span
                              className={`chip chip-sm ${
                                readiness === "confirmed"
                                  ? "chip-lime"
                                  : readiness === "unstaffed"
                                    ? "chip-orange"
                                    : "chip-muted"
                              }`}
                            >
                              {staffingReadinessLabel(row)}
                            </span>
                          </td>
                          <td className="px-3 py-2.5 whitespace-nowrap">
                            <span
                              className={`chip chip-sm ${
                                row.statusSlug === "pending" ||
                                row.statusSlug === "queue"
                                  ? "chip-orange"
                                  : "chip-muted"
                              }`}
                            >
                              {row.status || row.statusSlug || "Approved"}
                            </span>
                            {row.hasAddress === false ? (
                              <span className="chip chip-sm chip-orange ml-1">
                                Needs address
                              </span>
                            ) : null}
                          </td>
                          <td className="px-3 py-2.5 text-right whitespace-nowrap min-w-[108px]">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleOpenPeek(row)}
                                className="p-1.5 rounded-lg cursor-pointer hover:opacity-80"
                                style={{
                                  border: "1px solid var(--spark-border)",
                                  color: "var(--spark-text-secondary)",
                                }}
                                aria-label={`Quick peek ${row.name}`}
                                title="Quick peek (J/K to step)"
                              >
                                <Eye size={13} />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleExportRowIcs(row)}
                                className="p-1.5 rounded-lg cursor-pointer hover:opacity-80"
                                style={{
                                  border: "1px solid var(--spark-border)",
                                  color: "var(--spark-text-secondary)",
                                }}
                                aria-label={`Download .ics calendar invite for ${row.name}`}
                                title="Download .ics invite"
                              >
                                <CalendarPlus size={13} />
                              </button>
                              <button
                                type="button"
                                onClick={() => peekStore(row)}
                                className="p-1.5 rounded-lg cursor-pointer hover:opacity-80"
                                style={{
                                  border: "1px solid var(--spark-border)",
                                  color: "var(--spark-text-secondary)",
                                }}
                                aria-label={`Peek store profile for ${row.name}`}
                                title="Store profile & history"
                              >
                                <Store size={13} />
                              </button>
                              {isUpcomingRowReschedulable(row) ? (
                                <button
                                  type="button"
                                  onClick={() => setRescheduleRow(row)}
                                  className="px-2 py-1 rounded-lg text-xs font-medium cursor-pointer hover:opacity-80"
                                  style={{
                                    border: "1px solid var(--spark-border)",
                                    color: "var(--spark-text-secondary)",
                                  }}
                                >
                                  Change date
                                </button>
                              ) : null}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
          {loadingMore ? (
            <p className="text-xs" style={{ color: "var(--spark-text-meta)" }}>
              Loading more events…
            </p>
          ) : null}
          {rescheduleRow ? (
            <ChangeEventDateDialog
              open
              onClose={() => setRescheduleRow(null)}
              eventUuid={rescheduleRow.uuid}
              date={rescheduleRow.date}
              startTime={rescheduleRow.startRaw}
              endTime={rescheduleRow.endRaw}
              storeName={rescheduleRow.name}
              timezoneLabel={rescheduleRow.timezoneLabel}
              onChanged={() => {
                setRescheduleRow(null);
                setRefreshKey((k) => k + 1);
              }}
            />
          ) : null}
          {peekItem ? (
            <Suspense fallback={null}>
              <RequestQuickPeekSheet
                open
                onOpenChange={(next) => {
                  if (!next) setPeekKey(null);
                }}
                item={peekItem}
                nextItem={nextPeekItem}
                index={peekIndex >= 0 ? peekIndex : 0}
                total={orderedRows.length}
                onStep={handleStepPeek}
                onOpenFull={(item) => {
                  setPeekKey(null);
                  navigate(item.fullHref, {
                    state: {
                      from: `${location.pathname}${location.search}`,
                      fromLabel: "Upcoming",
                    },
                  });
                }}
              />
            </Suspense>
          ) : null}
        </>
      )}
    </>
  );
};

export default function SparkUpcomingEvents() {
  const { isClient } = useSparkRole();
  const [searchParams] = useSearchParams();
  const [horizonDays, setHorizonDays] = useState<UpcomingHorizonDays>(() =>
    parseHorizonParam(searchParams.get("days")),
  );

  return (
    <Layout>
      <div className="space-y-5 w-full spark-scale">
        <SparkHubTabs tabs={SCHEDULE_HUB_TABS} ariaLabel="Schedule views" />
        <Suspense
          fallback={
            <>
              <UpcomingHeader horizonDays={horizonDays} />
              <UpcomingSkeleton />
            </>
          }
        >
          <Inner
            isClient={isClient}
            horizonDays={horizonDays}
            onHorizonChange={setHorizonDays}
          />
        </Suspense>
      </div>
    </Layout>
  );
}
