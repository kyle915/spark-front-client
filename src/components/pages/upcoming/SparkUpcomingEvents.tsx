import { Link, useLocation, useSearchParams } from "react-router";
import { Suspense, useEffect, useMemo, useState } from "react";
import {
  ArrowUpDown,
  CalendarDays,
  Check,
  Copy,
  Download,
  Store,
  Table2,
} from "lucide-react";
import Layout from "@/layout/Layout";
import SparkEmptyState from "@/shared/SparkEmptyState";
import SparkPageHeader from "@/shared/SparkPageHeader";
import SparkHubTabs from "@/shared/SparkHubTabs";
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
import UpcomingList, { UpcomingSkeleton, type UpcomingRow } from "./UpcomingList";
import {
  filterUpcomingRows,
  rowNeedsAttention,
  UPCOMING_HORIZONS,
  type UpcomingAttentionFilter,
  type UpcomingHorizonDays,
} from "./upcomingFilters";
import {
  formatUpcomingLocation as locationOf,
  formatUpcomingTimeRange,
  isDayInUpcomingWindow,
  isUpcomingRowReschedulable,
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

type UpcomingRequestRow = NonNullable<
  NonNullable<RequestsQueryType["response"]["requests"]["edges"][number]>["node"]
>;

type UpcomingViewMode = "list" | "table";
type UpcomingSortKey =
  | "date"
  | "name"
  | "market"
  | "tactic"
  | "staffing"
  | "status";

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
  onExportCsv,
  onCopyBrief,
  briefCopied,
}: {
  horizonDays: UpcomingHorizonDays;
  count?: number;
  onExportCsv?: () => void;
  onCopyBrief?: () => void;
  briefCopied?: boolean;
}) {
  return (
    <SparkPageHeader
      eyebrow="Schedule · Upcoming shifts"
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
  const [searchParams, setSearchParams] = useSearchParams();
  const openStoreSheet = useStoreSheetStore((s) => s.openStoreSheet);
  const scope = useActiveTerritoryScope();
  const setMode = useTerritoryStore((s) => s.setMode);
  const territoryArgs = useMemo(() => territoryFilterArgs(scope), [scope]);
  const [refreshKey, setRefreshKey] = useState(0);
  const [rescheduleRow, setRescheduleRow] = useState<UpcomingRow | null>(null);
  const [attentionFilter, setAttentionFilter] =
    useState<UpcomingAttentionFilter>(() =>
      searchParams.get("filter") === "attention" ? "attention" : "all",
    );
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
        setOrDelete("filter", attentionFilter === "all" ? "" : attentionFilter);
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
    attentionFilter,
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
      first: 500,
      filters: {
        ...(tenantId ? { tenantId } : {}),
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

  const attentionCount = useMemo(
    () => rows.filter(rowNeedsAttention).length,
    [rows],
  );
  const visibleRows = useMemo(
    () => filterUpcomingRows(rows, attentionFilter, searchQuery),
    [rows, attentionFilter, searchQuery],
  );
  const readinessStats = useMemo(
    () => summarizeUpcomingReadiness(visibleRows),
    [visibleRows],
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

  const handleExportCsv = () => {
    downloadCsvFile(
      `spark-upcoming-${horizonDays}d-${today}.csv`,
      buildUpcomingScheduleCsv(sortedTableRows),
    );
  };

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

  return (
    <>
      <UpcomingHeader
        horizonDays={horizonDays}
        count={visibleRows.length}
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
          className="grid grid-cols-2 lg:grid-cols-4 rounded-xl overflow-hidden"
          style={{
            border: "1px solid var(--spark-border)",
            background: "var(--spark-surface)",
          }}
          aria-label="Schedule readiness summary"
        >
          {[
            {
              label: "Total activations",
              value: readinessStats.total,
              tone: "var(--spark-text)",
            },
            {
              label: "Confirmed / staffed",
              value: readinessStats.confirmedOrStaffed,
              tone: "var(--spark-ok-ink, #166534)",
            },
            {
              label: "Open shifts / unstaffed",
              value: readinessStats.unstaffedOrOpen,
              tone:
                readinessStats.unstaffedOrOpen > 0
                  ? "var(--spark-warn-ink, #b45309)"
                  : "var(--spark-text)",
            },
            {
              label: "Pending / missing address",
              value: readinessStats.pendingOrMissingAddress,
              tone:
                readinessStats.pendingOrMissingAddress > 0
                  ? "var(--spark-warn-ink, #b45309)"
                  : "var(--spark-text)",
            },
          ].map((stat, idx) => (
            <div
              key={stat.label}
              className={`px-4 py-3 border-[var(--spark-border)] ${
                idx === 0
                  ? "border-r border-b lg:border-b-0"
                  : idx === 1
                    ? "border-b lg:border-b-0 lg:border-r"
                    : idx === 2
                      ? "border-r"
                      : ""
              }`}
            >
              <div
                className="text-[11px] font-medium"
                style={{ color: "var(--spark-text-meta)" }}
              >
                {stat.label}
              </div>
              <div
                className="text-lg font-bold tabular-nums mt-0.5"
                style={{ color: stat.tone }}
              >
                {stat.value.toLocaleString()}
              </div>
            </div>
          ))}
        </div>
      ) : null}

      <div className="spark-card p-3 flex flex-wrap items-center gap-2.5">
        <div className="pill-group" role="group" aria-label="Upcoming window">
          {UPCOMING_HORIZONS.map((opt) => (
            <button
              key={opt.days}
              type="button"
              onClick={() => onHorizonChange(opt.days)}
              className={`pill-btn ${horizonDays === opt.days ? "on" : ""}`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="pill-group" role="group" aria-label="Attention filter">
          <button
            type="button"
            onClick={() => setAttentionFilter("all")}
            className={`pill-btn ${attentionFilter === "all" ? "on" : ""}`}
          >
            All ({rows.length})
          </button>
          <button
            type="button"
            onClick={() => setAttentionFilter("attention")}
            className={`pill-btn ${attentionFilter === "attention" ? "on" : ""}`}
          >
            Needs attention ({attentionCount})
          </button>
        </div>

        <div className="pill-group" role="group" aria-label="Schedule view mode">
          <button
            type="button"
            onClick={() => setViewMode("list")}
            className={`pill-btn inline-flex items-center gap-1 ${viewMode === "list" ? "on" : ""}`}
          >
            <CalendarDays size={12} />
            Day List
          </button>
          <button
            type="button"
            onClick={() => setViewMode("table")}
            className={`pill-btn inline-flex items-center gap-1 ${viewMode === "table" ? "on" : ""}`}
          >
            <Table2 size={12} />
            Table
          </button>
        </div>

        <input
          type="search"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search venue, market, SKU…"
          aria-label="Filter upcoming shifts"
          className="ml-auto rounded-lg px-3 py-1.5 text-xs flex-1 sm:flex-none min-w-[200px]"
          style={{
            background: "var(--spark-field-bg, var(--spark-surface))",
            border: "1px solid var(--spark-border)",
            color: "var(--spark-text)",
          }}
        />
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
            <>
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
                Create a request
              </Link>
              <Link to="/requests/list" className="spark-btn-ghost">
                Open the tracker
              </Link>
            </>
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
              setAttentionFilter("all");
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
                        className="text-right px-3 py-2.5 font-semibold"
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
                      return (
                        <tr
                          key={`${row.source}-${row.uuid}`}
                          style={{ borderBottom: "1px solid var(--spark-border)" }}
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
                          <td className="px-3 py-2.5 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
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
                                  className="px-2 py-1 rounded-lg text-[11px] font-medium cursor-pointer hover:opacity-80"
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
                  <tfoot
                    className="sticky bottom-0"
                    style={{
                      background: "var(--spark-surface-subtle, var(--spark-surface))",
                      borderTop: "1px solid var(--spark-border)",
                    }}
                  >
                    <tr>
                      <td
                        colSpan={7}
                        className="px-3 py-2 text-xs font-medium tabular-nums"
                        style={{ color: "var(--spark-text-secondary)" }}
                      >
                        {readinessStats.total} shown ·{" "}
                        {readinessStats.confirmedOrStaffed} confirmed/staffed ·{" "}
                        {readinessStats.unstaffedOrOpen} unstaffed ·{" "}
                        {readinessStats.pendingOrMissingAddress} pending/missing address
                      </td>
                    </tr>
                  </tfoot>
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
