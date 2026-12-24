import { displayPersonName } from "@/utils/personDisplay";
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { useLazyLoadQuery, useMutation } from "react-relay/hooks";
import { StaffingBoardQuery } from "@/api/queries/StaffingBoardQuery";
import type { StaffingBoardQuery as StaffingBoardQueryType } from "@api/queries/__generated__/StaffingBoardQuery.graphql";
import StaffingRoster from "./StaffingRoster";
import FindAmbassadors from "./FindAmbassadors";
import { shiftTime } from "@/components/dashboard/todayAttention";
import { AmbassadorsListQuery } from "@/api/queries/AmbassadorsListQuery";
import type { AmbassadorsListQuery as AmbassadorsListQueryType } from "@api/queries/__generated__/AmbassadorsListQuery.graphql";
import { BulkAssignAmbassadorMutation } from "@/api/mutations/BulkAssignAmbassadorMutation";
import type { BulkAssignAmbassadorMutation as BulkAssignAmbassadorMutationType } from "@api/mutations/__generated__/BulkAssignAmbassadorMutation.graphql";
import { RebookLastCrewMutation } from "@/api/mutations/RebookLastCrewMutation";
import type { RebookLastCrewMutation as RebookLastCrewMutationType } from "@api/mutations/__generated__/RebookLastCrewMutation.graphql";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { useAuthStore } from "@/store/authStore";
import SparkPageHeader from "@/shared/SparkPageHeader";
import SparkHubTabs from "@/shared/SparkHubTabs";
import ErrorBoundary from "@/components/ErrorBoundary";

const LazyInviteBAModal = lazy(() => import("@/requests/InviteBAModal"));
const LazySparkOverlay = lazy(() => import("@/shared/SparkOverlay"));
const LazySparkSheet = lazy(() => import("@/shared/SparkSheet"));
import SparkEmptyState from "@/shared/SparkEmptyState";
import { SCHEDULE_HUB_TABS } from "@/shared/sparkHubNav";
import { PanelSkeleton } from "@/layout/PageSkeletons";
import {
  AlertTriangle,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  RotateCw,
  UserSearch,
  X,
} from "lucide-react";
import IgniteStaffingQueuePanel from "@/components/staffing/IgniteStaffingQueuePanel";
import { tenantDisplayName } from "@/utils/tenantDisplayName";
import {
  ALL_CLIENTS,
  clientOptions,
  defaultClientScope,
  tenantKey,
} from "./staffingBoardScope";
import {
  countStaffingQuickFilters,
  formatOpenShiftsDispatchBrief,
  matchesStaffingQuickFilter,
  type StaffingQuickFilter,
} from "./staffingPayrollHelpers";
import { parseMondayOfDateYmd } from "@/components/dashboard/staffingGlanceHelpers";
import { detectBoardConflictsByAmbassador } from "@/components/pages/calendar/baConflictHelpers";

/**
 * Staffing Board — a week grid of shifts × dates so an admin can see who's
 * assigned where at a glance and fill gaps fast. Rows = venue (store/event),
 * columns = the 7 days in view. An empty/under-staffed cell opens the existing
 * assign flow (InviteBAModal, which defaults to "Assign now"). Unstaffed shifts
 * are counted + highlighted so gaps can't hide.
 *
 * Bulk mode: flip "Bulk assign" on, tap every slot you want to fill, then pick
 * ONE BA to book onto all of them at once (bulkAssignAmbassadorToEvents).
 */
type Shift = StaffingBoardQueryType["response"]["staffingBoard"][number];

// Local YYYY-MM-DD for a Date (grid columns + query range), no tz surprises.
const ymd = (d: Date): string => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
};

// Bucket key for a shift's date — take the calendar day verbatim off the ISO
// string (event.date is midnight UTC; slicing avoids a tz shift).
const shiftDayKey = (iso: string | null | undefined): string | null => {
  if (!iso) return null;
  return String(iso).slice(0, 10);
};

const initials = (name: string): string =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase() || "BA";

const shortBaLabel = (name: string): string => {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "BA";
  if (parts.length === 1) return parts[0].slice(0, 10);
  return `${parts[0]} ${parts[parts.length - 1][0]?.toUpperCase() ?? ""}.`;
};

type AssignTarget = {
  eventId: string;
  eventDate: string | null;
  eventAddress: string | null;
  alreadyIds: string[];
};

// The ambassadors list returns at most 50 rows a request, newest first, so
// the picker searches on the server instead of filtering one page.
const PICKER_PAGE = 50;

/** One page of active BAs matching `search`, alphabetical. */
const BulkBaPickerResults: React.FC<{
  search: string;
  busy: boolean;
  onPick: (ambassadorId: string, name: string) => void;
}> = ({ search, busy, onPick }) => {
  const data = useLazyLoadQuery<AmbassadorsListQueryType>(
    AmbassadorsListQuery,
    {
      first: PICKER_PAGE,
      filters: { isActive: true, name: search || null },
    },
    { fetchPolicy: "store-or-network" },
  );

  const people = useMemo(() => {
    const rows = (data?.ambassadors?.edges ?? [])
      .map((e) => e?.node)
      .filter(Boolean)
      .map((n) => {
        const first = n?.user?.firstName ?? "";
        const last = n?.user?.lastName ?? "";
        const name = displayPersonName(`${first} ${last}`.trim() || n?.user?.email) || "BA";
        return { id: n!.id as string, name };
      });
    return rows.sort((a, b) => a.name.localeCompare(b.name));
  }, [data]);
  const total = data?.ambassadors?.totalCount ?? people.length;

  if (people.length === 0) {
    return (
      <p className="p-6 text-center text-sm" style={{ color: "var(--spark-text-meta)" }}>
        No active BAs match.
      </p>
    );
  }
  return (
    <>
      {total > people.length ? (
        <p className="px-2 pb-2 text-xs" style={{ color: "var(--spark-text-meta)" }}>
          Showing {people.length} of {total}. Type a name to find anyone else.
        </p>
      ) : null}
      {people.map((p) => (
        <button
          key={p.id}
          disabled={busy}
          onClick={() => onPick(p.id, p.name)}
          className="w-full flex items-center gap-3 px-2 py-2 rounded-lg text-left"
          style={{ opacity: busy ? 0.5 : 1 }}
          onMouseEnter={(e) =>
            (e.currentTarget.style.background = "rgba(var(--spark-ink-rgb),0.05)")
          }
          onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
        >
          <span
            className="grid place-items-center rounded-md text-xs font-bold shrink-0"
            style={{
              width: 28,
              height: 28,
              background: "rgba(var(--spark-accent-rgb),0.15)",
              color: "var(--spark-ok-ink)",
            }}
          >
            {initials(p.name)}
          </span>
          <span className="text-sm">{p.name}</span>
        </button>
      ))}
    </>
  );
};

/**
 * A compact "pick one BA" modal for bulk assignment — searches the tenant's
 * active BAs on the server and hands the chosen ambassador global-id back.
 * Loads its own query lazily so the board isn't slowed by it until opened.
 */
export const BulkBaPicker: React.FC<{
  count: number;
  busy: boolean;
  onPick: (ambassadorId: string, name: string) => void;
  onClose: () => void;
}> = ({ count, busy, onPick, onClose }) => {
  const [q, setQ] = useState("");
  const search = useDebouncedValue(q.trim(), 250);

  return (
    <Suspense fallback={null}>
      <LazySparkOverlay onClose={onClose} saving={busy} size="md" label="Assign a BA">
      <div
        className="overflow-hidden flex flex-col"
        style={{ maxHeight: "80vh" }}
      >
        <div
          className="pb-4"
          style={{ borderBottom: "1px solid var(--spark-border)" }}
        >
          <h3 className="text-base font-bold">Assign a BA</h3>
          <p className="text-xs" style={{ color: "var(--spark-text-meta)" }}>
            Books this BA onto the {count} selected shift
            {count === 1 ? "" : "s"}.
          </p>
        </div>
        <div className="pt-3 pb-2">
          <input
            autoFocus
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search BAs by name…"
            aria-label="Search BAs by name"
            disabled={busy}
            className="w-full rounded-lg px-3 py-2 text-sm"
            style={{
              background: "var(--spark-bg, #0d0f10)",
              border: "1px solid var(--spark-border)",
              color: "var(--spark-text)",
            }}
          />
        </div>
        <div className="overflow-y-auto pb-3" style={{ minHeight: 80 }}>
          <Suspense
            fallback={
              <p className="p-6 text-center text-sm" style={{ color: "var(--spark-text-meta)" }}>
                Searching…
              </p>
            }
          >
            <BulkBaPickerResults search={search} busy={busy} onPick={onPick} />
          </Suspense>
        </div>
        <div
          className="pt-3 flex justify-end"
          style={{ borderTop: "1px solid var(--spark-border)" }}
        >
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="px-4 py-2 rounded-xl text-sm font-semibold disabled:opacity-50"
            style={{
              background: "transparent",
              color: "var(--spark-text)",
              border: "1px solid var(--spark-border)",
            }}
          >
            Cancel
          </button>
        </div>
      </div>
      </LazySparkOverlay>
    </Suspense>
  );
};

type VenueDisplay = {
  title: string;
  subtitle: string | null;
  fullTitle: string;
};

/**
 * Row title for a shift. Prefer the store; otherwise use the event name
 * with its leading "11/10/2026 - " date stripped (the day is already the
 * column) and any trailing " · Retail Sampling" type suffix removed.
 */
function venueLabel(
  store: string | null | undefined,
  eventName: string | null | undefined,
): string {
  const st = (store ?? "").trim();
  if (st) return st;
  const cleaned = (eventName ?? "")
    .trim()
    .replace(/^\d{1,2}\/\d{1,2}\/\d{2,4}\s*[-–—]\s*/, "")
    .replace(/\s+·\s+[^·]+$/, "")
    .trim();
  return cleaned || (eventName ?? "").trim() || "(shift)";
}

/**
 * Separate chain/store name from inline street addresses so venue rows align
 * cleanly across the board instead of mixing bare names and full addresses.
 */
function splitVenueDisplay(
  store: string | null | undefined,
  eventName: string | null | undefined,
  address: string | null | undefined,
): VenueDisplay {
  const raw = venueLabel(store, eventName);
  const addrTrimmed = (address ?? "").trim();

  let title = raw;
  let detail: string | null = null;

  const dashMatch = raw.match(/^(.+?)\s+[—–-]\s+(\d+.*)$/);
  const commaMatch = raw.match(/^(.+?)\s*,\s*(\d+\s+.+)$/);
  const parenMatch = raw.match(/^(.+?)\s*\((\d+[^)]*)\)\s*$/);

  if (dashMatch) {
    title = dashMatch[1].trim();
    detail = dashMatch[2].trim();
  } else if (commaMatch) {
    title = commaMatch[1].trim();
    detail = commaMatch[2].trim();
  } else if (parenMatch) {
    title = parenMatch[1].trim();
    detail = parenMatch[2].trim();
  }

  if (!detail && addrTrimmed && addrTrimmed.toLowerCase() !== title.toLowerCase()) {
    detail = addrTrimmed;
  }

  const fullTitle =
    detail && !raw.toLowerCase().includes(detail.toLowerCase())
      ? `${raw} — ${detail}`
      : raw;

  return { title, subtitle: detail, fullTitle };
}

const Inner: React.FC<{
  weekStart: Date;
  refreshKey: number;
  onAssigned: () => void;
}> = ({ weekStart, refreshKey, onAssigned }) => {
  const days = useMemo(
    () =>
      Array.from({ length: 7 }, (_, i) => {
        const d = new Date(weekStart);
        d.setDate(weekStart.getDate() + i);
        return d;
      }),
    [weekStart],
  );
  const startDate = ymd(days[0]);
  const endDate = ymd(days[6]);

  // Board filters — client, unstaffed-only, and a venue search. The board
  // scopes server-side when a client is chosen so busy multi-client weeks
  // never drop that client's shifts past the 600-row cap, while "All clients"
  // fetches across every workspace. Previously seen brand options are retained
  // in knownBrandsRef so switching back to another brand stays one click away.
  const { tenantId, tenantSlug, tenantMeta } = useAuthStore();
  const currentKey = tenantKey(tenantId);
  const [searchParams] = useSearchParams();
  const filterParam = searchParams.get("filter");
  const [brandFilter, setBrandFilter] = useState(() =>
    defaultClientScope(tenantId),
  );
  const [quickFilter, setQuickFilter] = useState<StaffingQuickFilter>(() =>
    filterParam === "unstaffed" ? "unstaffed" : "all",
  );
  useEffect(() => {
    if (filterParam === "unstaffed") {
      setQuickFilter("unstaffed");
    }
  }, [filterParam]);
  const [view, setView] = useState<"venue" | "person">("venue");
  const [gridMode, setGridMode] = useState<"week" | "active" | "agenda">("week");
  const [venueQuery, setVenueQuery] = useState("");
  const [conflictsOnly, setConflictsOnly] = useState(false);
  const [briefCopied, setBriefCopied] = useState(false);
  const gridScrollRef = useRef<HTMLDivElement | null>(null);
  const stickyVenueHeaderRef = useRef<HTMLDivElement | null>(null);

  const data = useLazyLoadQuery<StaffingBoardQueryType>(
    StaffingBoardQuery,
    { startDate, endDate, tenantId: brandFilter || null },
    { fetchKey: refreshKey, fetchPolicy: "store-and-network" },
  );
  const allShifts: Shift[] = useMemo(
    () => (data?.staffingBoard ?? []).filter(Boolean) as Shift[],
    [data],
  );

  const knownBrandsRef = useRef<Map<string, string>>(new Map());
  const brands = useMemo(() => {
    const fresh = clientOptions(allShifts, {
      key: currentKey,
      fallbackName:
        tenantDisplayName(tenantMeta?.requestUrlName, tenantSlug) ||
        "This workspace",
    });
    for (const b of fresh) {
      knownBrandsRef.current.set(b.key, b.name);
    }
    return [...knownBrandsRef.current.entries()]
      .map(([key, name]) => ({ key, name }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [allShifts, currentKey, tenantMeta?.requestUrlName, tenantSlug]);
  const brandScopedShifts: Shift[] = useMemo(() => {
    if (!brandFilter) return allShifts;
    return allShifts.filter((s) => tenantKey(s.tenantId) === brandFilter);
  }, [allShifts, brandFilter]);

  const quickCounts = useMemo(
    () => countStaffingQuickFilters(brandScopedShifts),
    [brandScopedShifts],
  );

  const boardConflicts = useMemo(
    () => detectBoardConflictsByAmbassador(brandScopedShifts),
    [brandScopedShifts],
  );
  const effectiveConflictsOnly =
    conflictsOnly && boardConflicts.totalConflictCount > 0;

  const shifts: Shift[] = useMemo(() => {
    const q = venueQuery.trim().toLowerCase();
    return brandScopedShifts.filter((s) => {
      if (!matchesStaffingQuickFilter(s, quickFilter)) return false;
      if (
        effectiveConflictsOnly &&
        !boardConflicts.conflictedEventUuids.has(s.eventUuid)
      ) {
        return false;
      }
      if (q) {
        const assignedNames = s.assigned.map((a) => a.name).join(" ");
        const hay =
          `${s.store ?? ""} ${s.eventName ?? ""} ${s.address ?? ""} ${s.brandName ?? ""} ${assignedNames}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    brandScopedShifts,
    quickFilter,
    effectiveConflictsOnly,
    boardConflicts.conflictedEventUuids,
    venueQuery,
  ]);
  const defaultBrand = defaultClientScope(tenantId);
  const filtersActive = Boolean(
    quickFilter !== "all" ||
      effectiveConflictsOnly ||
      venueQuery.trim() ||
      (brandFilter && brandFilter !== defaultBrand),
  );
  const isCountFiltered = shifts.length !== allShifts.length;
  const clearFilters = () => {
    setBrandFilter(ALL_CLIENTS);
    setQuickFilter("all");
    setConflictsOnly(false);
    setVenueQuery("");
  };

  const scopeLabel = useMemo(() => {
    if (!brandFilter) return "All clients";
    return (
      brands.find((b) => b.key === brandFilter)?.name ||
      tenantDisplayName(tenantMeta?.requestUrlName, tenantSlug) ||
      "Selected client"
    );
  }, [brandFilter, brands, tenantMeta?.requestUrlName, tenantSlug]);

  const handleCopyOpenBrief = async () => {
    const rangeLabel = `${startDate} to ${endDate}`;
    const text = formatOpenShiftsDispatchBrief({
      scopeLabel,
      rangeLabel,
      shifts,
    });
    try {
      await navigator.clipboard.writeText(text);
      setBriefCopied(true);
      setBanner({ ok: true, text: "Open shifts dispatch brief copied to clipboard." });
      window.setTimeout(() => setBriefCopied(false), 2200);
      window.setTimeout(() => setBanner(null), 4000);
    } catch {
      setBanner({ ok: false, text: "Could not copy open shifts brief." });
    }
  };

  const [assign, setAssign] = useState<AssignTarget | null>(null);

  // Bulk assign
  const [bulkMode, setBulkMode] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [pickerOpen, setPickerOpen] = useState(false);
  const [banner, setBanner] = useState<{ ok: boolean; text: string } | null>(
    null,
  );
  const [commitBulk, isAssigning] = useMutation<BulkAssignAmbassadorMutationType>(
    BulkAssignAmbassadorMutation,
  );
  const [commitRebook, isRebooking] =
    useMutation<RebookLastCrewMutationType>(RebookLastCrewMutation);
  const [rebookingId, setRebookingId] = useState<string | null>(null);

  const runRebook = (eventId: string) => {
    setRebookingId(eventId);
    commitRebook({
      variables: { input: { eventId } },
      onCompleted: (res) => {
        setRebookingId(null);
        const r = res?.rebookLastCrew;
        setBanner({ ok: !!r?.success, text: r?.message || "Re-booked." });
        if (r?.success) onAssigned();
        window.setTimeout(() => setBanner(null), 6000);
      },
      onError: (err) => {
        setRebookingId(null);
        setBanner({ ok: false, text: err?.message || "Re-book failed." });
      },
    });
  };

  const toggleSelect = (eventId: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(eventId)) next.delete(eventId);
      else next.add(eventId);
      return next;
    });

  const toggleSelectMany = (eventIds: string[]) => {
    if (eventIds.length === 0) return;
    setSelected((prev) => {
      const next = new Set(prev);
      const allChecked = eventIds.every((id) => next.has(id));
      for (const id of eventIds) {
        if (allChecked) next.delete(id);
        else next.add(id);
      }
      return next;
    });
  };

  const exitBulk = () => {
    setBulkMode(false);
    setSelected(new Set());
    setPickerOpen(false);
  };

  const bulkBarVisible = bulkMode || selected.size > 0;

  const runBulkAssign = (ambassadorId: string, name: string) => {
    const eventIds = [...selected];
    if (eventIds.length === 0) return;
    commitBulk({
      variables: { input: { ambassadorId, eventIds } },
      onCompleted: (res) => {
        const r = res?.bulkAssignAmbassadorToEvents;
        setPickerOpen(false);
        setSelected(new Set());
        setBanner({
          ok: !!r?.success,
          text:
            r?.message ||
            `Assigned ${name} to ${eventIds.length} shift${eventIds.length === 1 ? "" : "s"}.`,
        });
        onAssigned();
        window.setTimeout(() => setBanner(null), 6000);
      },
      onError: (err) => {
        setPickerOpen(false);
        setBanner({ ok: false, text: err?.message || "Bulk assign failed." });
      },
    });
  };

  // Group into rows by venue (store || event name), keep the brand for the
  // row label, and index each shift by its day so cell lookup is O(1).
  const {
    rows,
    byRowDay,
    dayShiftCount,
    unstaffed,
    risk24hUnconfirmed,
    risk24hUnstaffed,
  } = useMemo(() => {
    const rowMap = new Map<
      string,
      {
        key: string;
        label: string;
        title: string;
        subtitle: string | null;
        fullTitle: string;
        brand: string;
      }
    >();
    const cell = new Map<string, Shift[]>(); // `${rowKey}|${dayKey}` → shifts
    const countsByDay = new Map<string, number>();
    let unstaffedCount = 0;
    let unconfirmed24h = 0;
    let unstaffed24h = 0;
    const nowMs = Date.now();
    const horizonMs = nowMs + 24 * 60 * 60 * 1000;
    for (const s of shifts) {
      const label = venueLabel(s.store, s.eventName);
      const display = splitVenueDisplay(s.store, s.eventName, s.address);
      const rowKey = `${s.brandName}::${label}`;
      if (!rowMap.has(rowKey)) {
        rowMap.set(rowKey, {
          key: rowKey,
          label,
          title: display.title,
          subtitle: display.subtitle,
          fullTitle: display.fullTitle,
          brand: s.brandName,
        });
      }
      const dayKey = shiftDayKey(s.date);
      if (dayKey) {
        countsByDay.set(dayKey, (countsByDay.get(dayKey) ?? 0) + 1);
        const k = `${rowKey}|${dayKey}`;
        const arr = cell.get(k) ?? [];
        arr.push(s);
        cell.set(k, arr);
      }
      if (!s.isStaffed) unstaffedCount += 1;
      const startIso = s.startTime || (dayKey ? `${dayKey}T23:59:59` : null);
      const startMs = startIso ? new Date(startIso).getTime() : NaN;
      if (Number.isFinite(startMs) && startMs >= nowMs - 2 * 60 * 60 * 1000 && startMs <= horizonMs) {
        if (!s.isStaffed) unstaffed24h += 1;
        else if (s.assigned.some((ba) => !ba.isApproved)) unconfirmed24h += 1;
      }
    }
    const rowList = [...rowMap.values()].sort((a, b) =>
      (a.brand + a.title + (a.subtitle ?? "")).localeCompare(
        b.brand + b.title + (b.subtitle ?? ""),
      ),
    );
    return {
      rows: rowList,
      byRowDay: cell,
      dayShiftCount: countsByDay,
      unstaffed: unstaffedCount,
      risk24hUnconfirmed: unconfirmed24h,
      risk24hUnstaffed: unstaffed24h,
    };
  }, [shifts]);

  const activeDays = useMemo(
    () => days.filter((d) => (dayShiftCount.get(ymd(d)) ?? 0) > 0),
    [days, dayShiftCount],
  );
  const firstPopulatedDayKey = activeDays[0] ? ymd(activeDays[0]) : null;
  const displayedDays = useMemo(
    () =>
      gridMode === "active" && activeDays.length > 0 ? activeDays : days,
    [gridMode, activeDays, days],
  );

  // Auto-scroll horizontally to the first populated day column when empty
  // leading days (e.g. Mon–Thu) would otherwise push weekend shifts off-screen.
  useEffect(() => {
    const scroller = gridScrollRef.current;
    if (!scroller || view !== "venue" || gridMode !== "week") return;
    if (!firstPopulatedDayKey) {
      scroller.scrollLeft = 0;
      return;
    }
    const frame = window.requestAnimationFrame(() => {
      const container = gridScrollRef.current;
      if (!container) return;
      const colEl = container.querySelector<HTMLElement>(
        `[data-day-key="${firstPopulatedDayKey}"]`,
      );
      if (!colEl || container.scrollWidth <= container.clientWidth) {
        container.scrollLeft = 0;
        return;
      }
      const stickyWidth = stickyVenueHeaderRef.current?.offsetWidth ?? 200;
      container.scrollLeft = Math.max(0, colEl.offsetLeft - stickyWidth);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [view, gridMode, startDate, firstPopulatedDayKey, rows.length]);

  const agendaDayGroups = useMemo(
    () =>
      activeDays.map((day) => {
        const dayKey = ymd(day);
        const dayShifts = shifts
          .filter((s) => shiftDayKey(s.date) === dayKey)
          .sort((a, b) =>
            (a.startLocal ?? a.startTime ?? "").localeCompare(
              b.startLocal ?? b.startTime ?? "",
            ),
          );
        return { day, dayKey, shifts: dayShifts };
      }),
    [activeDays, shifts],
  );

  const openAssign = (s: Shift) =>
    setAssign({
      eventId: s.eventId,
      eventDate: s.date ?? null,
      eventAddress: s.address ?? null,
      alreadyIds: s.assigned.filter((a) => a.isApproved).map((a) => a.ambassadorId),
    });

  return (
    <>
      <div className="flex items-center gap-3 mb-4 flex-wrap">
        {unstaffed > 0 ? (
          <span
            className="label-mini"
            style={{
              color: "var(--spark-flag-ink)",
              background: "rgba(239,90,42,0.12)",
              border: "1px solid rgba(239,90,42,0.35)",
              padding: "3px 10px",
              borderRadius: "var(--spark-radius-control)",
            }}
          >
            {`${unstaffed} shift${unstaffed === 1 ? "" : "s"} unstaffed`}
          </span>
        ) : shifts.length > 0 ? (
          <span
            className="inline-flex items-center gap-1.5 text-xs font-medium"
            style={{ color: "var(--spark-ok-ink)" }}
          >
            <span
              className="w-1.5 h-1.5 rounded-full shrink-0"
              style={{ background: "var(--spark-ok-ink)" }}
              aria-hidden
            />
            All shifts staffed
          </span>
        ) : null}
        <span
          className="text-xs font-medium tab-num"
          style={{ color: "var(--spark-text-meta)" }}
        >
          {allShifts.length === 0
            ? "No shifts this week"
            : isCountFiltered
              ? `${shifts.length} of ${allShifts.length} shifts this week`
              : `${shifts.length} shift${shifts.length === 1 ? "" : "s"} this week`}
        </span>
        <div className="ml-auto flex items-center gap-2 flex-wrap">
          <button
            type="button"
            data-testid="staffing-copy-open-brief-btn"
            onClick={() => void handleCopyOpenBrief()}
            className="mono text-xs rounded-full inline-flex items-center gap-1.5 cursor-pointer"
            style={{
              padding: "4px 12px",
              color: "var(--spark-text)",
              background: "transparent",
              border: "1px solid var(--spark-border)",
            }}
            title="Copy unstaffed shifts in this view grouped by date for recruiter threads"
          >
            {briefCopied ? (
              <Check size={12} strokeWidth={2.2} aria-hidden="true" />
            ) : (
              <Copy size={12} strokeWidth={1.9} aria-hidden="true" />
            )}
            <span>{briefCopied ? "Brief copied" : "Copy Open Shifts Brief"}</span>
          </button>
          <button
            hidden={view === "person"}
            onClick={() => (bulkBarVisible ? exitBulk() : setBulkMode(true))}
            className="mono text-xs rounded-full cursor-pointer"
            style={{
              padding: "4px 12px",
              color: bulkBarVisible ? "var(--spark-selected-ink)" : "var(--spark-ok-ink)",
              background: bulkBarVisible ? "var(--spark-selected-bg)" : "transparent",
              border: `1px solid ${bulkBarVisible ? "var(--spark-ok-ink)" : "var(--spark-ok-border, rgba(var(--spark-accent-rgb),0.35))"}`,
            }}
          >
            {bulkBarVisible ? "Clear selection" : "Bulk assign"}
          </button>
        </div>
      </div>

      <div className="flex items-center gap-2 mb-4 flex-wrap">
        <div className="pill-group" role="group" aria-label="Board view">
          <button
            type="button"
            className={`pill-btn ${view === "venue" ? "on" : ""}`}
            aria-pressed={view === "venue"}
            onClick={() => setView("venue")}
          >
            By venue
          </button>
          <button
            type="button"
            className={`pill-btn ${view === "person" ? "on" : ""}`}
            aria-pressed={view === "person"}
            onClick={() => {
              exitBulk();
              setView("person");
            }}
          >
            By person
          </button>
        </div>
        {view === "venue" ? (
          <div className="pill-group" role="group" aria-label="Day layout">
            <button
              type="button"
              className={`pill-btn ${gridMode === "week" ? "on" : ""}`}
            aria-pressed={gridMode === "week"}
              onClick={() => setGridMode("week")}
            >
              All days
            </button>
            <button
              type="button"
              data-testid="staffing-active-days-toggle"
              className={`pill-btn ${gridMode === "active" ? "on" : ""}`}
            aria-pressed={gridMode === "active"}
              onClick={() => setGridMode("active")}
            >
              Active days{activeDays.length > 0 && activeDays.length < 7 ? ` (${activeDays.length})` : ""}
            </button>
            <button
              type="button"
              data-testid="staffing-agenda-toggle"
              className={`pill-btn ${gridMode === "agenda" ? "on" : ""}`}
              aria-pressed={gridMode === "agenda"}
              onClick={() => setGridMode("agenda")}
            >
              Agenda
            </button>
          </div>
        ) : null}
        <select
          value={brandFilter}
          onChange={(e) => setBrandFilter(e.target.value)}
          aria-label="Filter by client"
          className="text-sm rounded-xl px-3 py-2"
          style={{
            background: "transparent",
            color: "var(--spark-text)",
            border: "1px solid var(--spark-border)",
          }}
        >
          <option value={ALL_CLIENTS}>All clients ({brands.length})</option>
          {brands.map((b) => (
            <option key={b.key} value={b.key}>
              {b.key === currentKey ? `${b.name} (this workspace)` : b.name}
            </option>
          ))}
        </select>
        <input
          value={venueQuery}
          onChange={(e) => setVenueQuery(e.target.value)}
          placeholder="Search venue, brand, or BA…"
          aria-label="Search venue, brand, or BA"
          className="text-sm rounded-xl px-3 py-2"
          style={{
            background: "transparent",
            color: "var(--spark-text)",
            border: "1px solid var(--spark-border)",
            minWidth: 240,
            maxWidth: "100%",
          }}
        />
        <div
          data-testid="staffing-quick-filter-pills"
          className="flex items-center gap-1.5 flex-wrap"
          role="group"
          aria-label="Filter staffing status"
        >
          {(
            [
              { key: "all", label: "All", n: quickCounts.all, warn: false },
              {
                key: "unstaffed",
                label: "Unstaffed",
                n: quickCounts.unstaffed,
                warn: quickCounts.unstaffed > 0,
              },
              {
                key: "next_72h_gaps",
                label: "Next 72h gaps",
                n: quickCounts.next_72h_gaps,
                warn: quickCounts.next_72h_gaps > 0,
              },
              {
                key: "staffed",
                label: "Fully staffed",
                n: quickCounts.staffed,
                warn: false,
              },
            ] as const
          ).map((pill) => {
            const active = quickFilter === pill.key;
            return (
              <button
                key={pill.key}
                type="button"
                onClick={() => setQuickFilter(pill.key)}
                aria-pressed={active}
                className="text-xs rounded-md px-3 py-1.5 font-semibold tab-num cursor-pointer transition"
                style={
                  active
                    ? {
                        color: pill.warn
                          ? "var(--spark-on-accent)"
                          : "var(--spark-surface)",
                        background: pill.warn
                          ? "var(--spark-orange)"
                          : "var(--spark-text)",
                        border: `1px solid ${pill.warn ? "var(--spark-orange)" : "var(--spark-text)"}`,
                      }
                    : {
                        color: pill.warn
                          ? "var(--spark-orange)"
                          : "var(--spark-text-secondary)",
                        background: "transparent",
                        border: `1px solid ${pill.warn ? "rgba(239,90,42,0.4)" : "var(--spark-border)"}`,
                      }
                }
              >
                {pill.label} · {pill.n}
              </button>
            );
          })}
          {risk24hUnconfirmed > 0 ? (
            <Link
              to="/event-confirmation"
              data-testid="staffing-risk-24h-unconfirmed"
              className="text-xs rounded-md px-3 py-1.5 font-semibold tab-num inline-flex items-center gap-1.5 no-underline transition hover:opacity-85"
              style={{
                color: "var(--spark-warn-badge-ink)",
                background: "var(--spark-warn-bg)",
                border: "1px solid var(--spark-warn-border)",
              }}
              title="Shifts starting within 24h with unconfirmed BAs. Open Event Confirmations."
            >
              <AlertTriangle size={12} strokeWidth={2} aria-hidden="true" />
              <span>{risk24hUnconfirmed} &lt;24h unconfirmed</span>
            </Link>
          ) : null}
          {risk24hUnstaffed > 0 ? (
            <Link
              to="/live-board"
              data-testid="staffing-risk-24h-unstaffed"
              className="text-xs rounded-md px-3 py-1.5 font-semibold tab-num inline-flex items-center gap-1.5 no-underline transition hover:opacity-85"
              style={{
                color: "var(--spark-danger-ink)",
                background: "var(--spark-danger-bg)",
                border: "1px solid var(--spark-danger-border)",
              }}
              title="Unstaffed shifts starting within 24h. Open Live Board."
            >
              <AlertTriangle size={12} strokeWidth={2} aria-hidden="true" />
              <span>{risk24hUnstaffed} &lt;24h unstaffed</span>
            </Link>
          ) : null}
          {boardConflicts.totalConflictCount > 0 ? (
            <button
              type="button"
              data-testid="staffing-conflicts-filter"
              aria-pressed={effectiveConflictsOnly}
              onClick={() => setConflictsOnly((v) => !v)}
              className="text-xs rounded-md px-3 py-1.5 font-semibold tab-num inline-flex items-center gap-1.5 cursor-pointer transition"
              style={
                effectiveConflictsOnly
                  ? {
                      color: "var(--spark-badge-alert-ink)",
                      background: "var(--spark-badge-alert-bg)",
                      border: "1px solid var(--spark-badge-alert-bg)",
                    }
                  : {
                      color: "var(--spark-danger-ink)",
                      background: "var(--spark-danger-bg)",
                      border: "1px solid var(--spark-danger-border)",
                    }
              }
              title="Isolate shifts with double-booked BAs or <30m cross-venue turnarounds"
            >
              <AlertTriangle size={12} strokeWidth={2.2} aria-hidden />
              <span>
                {boardConflicts.totalConflictCount}{" "}
                {boardConflicts.totalConflictCount === 1
                  ? "conflict"
                  : "conflicts"}
              </span>
            </button>
          ) : null}
        </div>
        {filtersActive && (
          <button
            type="button"
            onClick={clearFilters}
            className="text-sm px-2 py-2 underline"
            style={{ color: "var(--spark-text-secondary)" }}
          >
            Clear filters
          </button>
        )}
      </div>

      {banner && (
        <div
          className="mb-4 px-4 py-2.5 rounded-xl text-sm"
          style={{
            color: banner.ok ? "var(--spark-ok-ink)" : "var(--spark-orange)",
            background: banner.ok
              ? "rgba(var(--spark-accent-rgb),0.1)"
              : "rgba(239,90,42,0.1)",
            border: `1px solid ${banner.ok ? "rgba(var(--spark-accent-rgb),0.3)" : "rgba(239,90,42,0.3)"}`,
          }}
        >
          {banner.text}
        </div>
      )}

      {bulkBarVisible && (
        <p className="text-xs mb-3" style={{ color: "var(--spark-text-meta)" }}>
          Check any venue row or shift slot, then assign one BA across all selected
          shifts.
        </p>
      )}

      {rows.length === 0 ? (
        <SparkEmptyState
          illustration="calendar"
          title={
            filtersActive
              ? "No shifts match these filters"
              : "No shifts scheduled this week"
          }
          body={
            filtersActive
              ? "Clear the client, search, or unstaffed filter to see the full week."
              : "Use Prev or Next above to inspect another week."
          }
          action={
            filtersActive ? (
              <button
                type="button"
                onClick={clearFilters}
                className="px-4 py-2 rounded-xl text-sm font-semibold cursor-pointer"
                style={{
                  background: "var(--spark-surface-2)",
                  color: "var(--spark-text)",
                  border: "1px solid var(--spark-border)",
                }}
              >
                Clear filters
              </button>
            ) : brandFilter ? (
              <button
                type="button"
                onClick={() => setBrandFilter(ALL_CLIENTS)}
                className="px-4 py-2 rounded-xl text-sm font-semibold cursor-pointer"
                style={{
                  background: "var(--spark-surface-2)",
                  color: "var(--spark-text)",
                  border: "1px solid var(--spark-border)",
                }}
              >
                Show all clients
              </button>
            ) : undefined
          }
        />
      ) : view === "person" ? (
        <div style={{ paddingBottom: bulkBarVisible ? 80 : 0 }}>
          <StaffingRoster
            days={days}
            shifts={shifts}
            showBrand={!brandFilter}
            conflictsByBa={boardConflicts.byAmbassadorUuid}
            venueOf={(s) => venueLabel(s.store, s.eventName)}
            hoursOf={(s) =>
              [shiftTime(s.startLocal ?? s.startTime), shiftTime(s.endLocal ?? s.endTime)]
                .filter(Boolean)
                .join("–")
            }
            onOpen={openAssign}
          />
        </div>
      ) : gridMode === "agenda" ? (
        <div
          data-testid="staffing-agenda-view"
          className="space-y-4"
          style={{ paddingBottom: bulkBarVisible ? 96 : 0 }}
        >
          {agendaDayGroups.map(({ day, dayKey, shifts: dayShifts }) => (
            <section
              key={dayKey}
              className="spark-card overflow-hidden"
              aria-label={`Shifts on ${day.toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" })}`}
            >
              <div
                className="px-4 py-2.5 flex items-center justify-between gap-2"
                style={{
                  borderBottom: "1px solid var(--spark-border)",
                  background: "var(--spark-surface-2)",
                }}
              >
                <h2 className="text-sm font-semibold m-0">
                  {day.toLocaleDateString(undefined, {
                    weekday: "long",
                    month: "short",
                    day: "numeric",
                  })}
                </h2>
                <span
                  className="text-xs mono tab-num"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  {dayShifts.length} shift{dayShifts.length === 1 ? "" : "s"}
                </span>
              </div>
              <div className="divide-y divide-[var(--spark-border)]">
                {dayShifts.map((s) => {
                  const display = splitVenueDisplay(s.store, s.eventName, s.address);
                  const isSel = selected.has(s.eventId);
                  const hasShiftOverlap =
                    boardConflicts.overlapEventUuids.has(s.eventUuid);
                  const hasShiftTightGap =
                    boardConflicts.tightTurnaroundEventUuids.has(s.eventUuid);
                  return (
                    <div
                      key={s.eventUuid}
                      className="px-4 py-3 flex items-center gap-3 flex-wrap sm:flex-nowrap"
                      style={{
                        background: isSel
                          ? "rgba(var(--spark-accent-rgb),0.14)"
                          : s.isStaffed
                            ? "var(--spark-surface)"
                            : "rgba(239,90,42,0.05)",
                        borderLeft: hasShiftOverlap
                          ? "3px solid var(--spark-badge-alert-bg)"
                          : hasShiftTightGap
                            ? "3px solid var(--spark-warn-ink)"
                            : !s.isStaffed
                              ? "3px solid var(--spark-orange)"
                              : undefined,
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={isSel}
                        onChange={() => toggleSelect(s.eventId)}
                        aria-label={`Select ${display.title} shift on ${dayKey}`}
                        className="w-4 h-4 shrink-0 cursor-pointer accent-[var(--spark-lime)]"
                      />
                      <span
                        className="mono text-xs tab-num shrink-0 sm:w-[116px]"
                        style={{ color: "var(--spark-text-secondary)" }}
                      >
                        {s.startTime
                          ? `${shiftTime(s.startLocal ?? s.startTime)}${s.endTime ? `–${shiftTime(s.endLocal ?? s.endTime)}` : ""}`
                          : "Time TBD"}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p
                          className="text-sm font-semibold m-0 truncate"
                          title={display.fullTitle}
                        >
                          {display.title}
                        </p>
                        <p
                          className="text-xs m-0 truncate"
                          style={{ color: "var(--spark-text-meta)" }}
                          title={display.subtitle ?? s.brandName}
                        >
                          {display.subtitle ? `${display.subtitle} · ${s.brandName}` : s.brandName}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 flex-wrap sm:max-w-[260px]">
                        {hasShiftOverlap ? (
                          <span
                            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded mono text-xs font-semibold"
                            style={{
                              background: "var(--spark-badge-alert-bg)",
                              color: "var(--spark-badge-alert-ink)",
                            }}
                          >
                            <AlertTriangle size={11} strokeWidth={2} aria-hidden />
                            Conflict
                          </span>
                        ) : null}
                        {hasShiftTightGap ? (
                          <span
                            className="inline-flex items-center px-1.5 py-0.5 rounded mono text-xs font-semibold"
                            style={{
                              background: "var(--spark-warn-bg)",
                              color: "var(--spark-warn-badge-ink)",
                              border: "1px solid var(--spark-warn-border)",
                            }}
                          >
                            &lt;30m gap
                          </span>
                        ) : null}
                        {s.assigned.length > 0 ? (
                          s.assigned.map((a) => (
                            <span
                              key={a.ambassadorUuid}
                              title={a.name}
                              className="inline-flex items-center gap-1.5 text-xs font-medium rounded-md px-2 py-0.5"
                              style={
                                a.isApproved
                                  ? {
                                      color: "var(--spark-text)",
                                      background: "var(--spark-surface-2)",
                                    }
                                  : {
                                      background: "rgba(255,196,0,0.2)",
                                      color: "var(--spark-gold)",
                                      border: "1px solid var(--spark-gold)",
                                    }
                              }
                            >
                              {a.isApproved ? (
                                <span
                                  aria-hidden="true"
                                  className="w-1.5 h-1.5 rounded-full shrink-0"
                                  style={{ background: "var(--spark-ok-ink)" }}
                                />
                              ) : null}
                              <span className="truncate">{shortBaLabel(a.name)}</span>
                            </span>
                          ))
                        ) : (
                          <span
                            className="text-xs font-semibold"
                            style={{ color: "var(--spark-orange)" }}
                          >
                            Unstaffed
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            bulkMode ? toggleSelect(s.eventId) : openAssign(s)
                          }
                          className="mono text-xs rounded-lg px-2.5 py-1.5 cursor-pointer"
                          style={{
                            color: bulkMode
                              ? isSel
                                ? "var(--spark-on-accent)"
                                : "var(--spark-ok-ink)"
                              : s.isStaffed
                                ? "var(--spark-text-secondary)"
                                : "var(--spark-ok-ink)",
                            background: bulkMode
                              ? isSel
                                ? "var(--spark-lime)"
                                : "rgba(var(--spark-accent-rgb),0.1)"
                              : s.isStaffed
                                ? "transparent"
                                : "rgba(var(--spark-accent-rgb),0.1)",
                            border: `1px solid ${
                              bulkMode
                                ? "rgba(var(--spark-accent-rgb),0.4)"
                                : s.isStaffed
                                  ? "var(--spark-border)"
                                  : "rgba(var(--spark-accent-rgb),0.3)"
                            }`,
                          }}
                        >
                          {bulkMode
                            ? isSel
                              ? "Selected"
                              : "Select"
                            : s.assigned.length === 0
                              ? "Assign"
                              : "Add BA"}
                        </button>
                        {!bulkMode && s.assigned.length === 0 ? (
                          <button
                            type="button"
                            onClick={() => runRebook(s.eventId)}
                            disabled={isRebooking}
                            className="mono text-xs rounded-lg px-2.5 py-1.5 cursor-pointer"
                            style={{
                              color: "var(--spark-text-secondary)",
                              background: "transparent",
                              border: "1px solid var(--spark-border)",
                              opacity:
                                isRebooking && rebookingId === s.eventId ? 0.5 : undefined,
                            }}
                          >
                            {rebookingId === s.eventId ? "…" : "Last crew"}
                          </button>
                        ) : null}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      ) : (
        <>
          {/* Mobile stacked venue cards (<md) */}
          <div
            data-testid="staffing-mobile-cards"
            className="md:hidden space-y-3"
            style={{ paddingBottom: bulkBarVisible ? 96 : 0 }}
          >
            {rows.map((row) => {
              const rowDayEntries = displayedDays
                .map((d) => ({
                  day: d,
                  dayKey: ymd(d),
                  cellShifts: byRowDay.get(`${row.key}|${ymd(d)}`) ?? [],
                }))
                .filter((entry) => entry.cellShifts.length > 0);
              const rowEventIds = rowDayEntries.flatMap((e) =>
                e.cellShifts.map((s) => s.eventId),
              );
              const rowAllSelected =
                rowEventIds.length > 0 &&
                rowEventIds.every((id) => selected.has(id));
              return (
                <div key={row.key} className="spark-card p-3.5 space-y-3">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <input
                      type="checkbox"
                      checked={rowAllSelected}
                      onChange={() => toggleSelectMany(rowEventIds)}
                      aria-label={`Select all shifts for ${row.title}`}
                      className="mt-0.5 w-4 h-4 shrink-0 cursor-pointer accent-[var(--spark-lime)]"
                    />
                    <div className="min-w-0 flex-1">
                      <p
                        className="text-sm font-semibold m-0 truncate"
                        title={row.fullTitle}
                      >
                        {row.title}
                      </p>
                      {row.subtitle ? (
                        <p
                          className="text-xs m-0 truncate"
                          style={{ color: "var(--spark-text-meta)" }}
                          title={row.subtitle}
                        >
                          {row.subtitle}
                        </p>
                      ) : null}
                      <p className="text-xs m-0 truncate text-spark-meta">
                        {row.brand}
                      </p>
                    </div>
                  </div>
                  <div className="space-y-2">
                    {rowDayEntries.map(({ day, dayKey, cellShifts }) => (
                      <div key={dayKey} className="space-y-1.5">
                        <p className="label-mini m-0">
                          {day.toLocaleDateString(undefined, {
                            weekday: "short",
                            month: "numeric",
                            day: "numeric",
                          })}
                        </p>
                        {cellShifts.map((s) => {
                          const isSel = selected.has(s.eventId);
                          const hasShiftOverlap =
                            boardConflicts.overlapEventUuids.has(s.eventUuid);
                          const hasShiftTightGap =
                            boardConflicts.tightTurnaroundEventUuids.has(s.eventUuid);
                          const shiftConflictMessages: string[] = [];
                          const shiftOvertimeBas: string[] = [];
                          for (const a of s.assigned) {
                            const baRes = boardConflicts.byAmbassadorUuid.get(
                              a.ambassadorUuid,
                            );
                            if (!baRes) continue;
                            const details = baRes.byShiftId.get(s.eventUuid) ?? [];
                            for (const det of details) {
                              shiftConflictMessages.push(`${a.name}: ${det.summary}`);
                            }
                            if (baRes.isOvertime) {
                              shiftOvertimeBas.push(
                                `${a.name} (${baRes.totalCombinedWeeklyHours.toFixed(1)}h)`,
                              );
                            }
                          }
                          return (
                            <div
                              key={s.eventUuid}
                              className="rounded-lg p-2.5 space-y-2"
                              style={{
                                background: isSel
                                  ? "rgba(var(--spark-accent-rgb),0.18)"
                                  : s.isStaffed
                                    ? "var(--spark-surface)"
                                    : "rgba(239,90,42,0.06)",
                                border: `1px solid ${
                                  isSel
                                    ? "var(--spark-ok-ink)"
                                    : hasShiftOverlap
                                      ? "var(--spark-danger-border)"
                                      : s.isStaffed
                                        ? "var(--spark-border)"
                                        : "rgba(239,90,42,0.25)"
                                }`,
                                borderLeft: hasShiftOverlap
                                  ? "3px solid var(--spark-badge-alert-bg)"
                                  : hasShiftTightGap
                                    ? "3px solid var(--spark-warn-ink)"
                                    : undefined,
                              }}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-xs mono tab-num text-spark-meta">
                                  {s.startTime
                                    ? `${shiftTime(s.startLocal ?? s.startTime)}${s.endTime ? `–${shiftTime(s.endLocal ?? s.endTime)}` : ""}`
                                    : "Time TBD"}
                                </span>
                                <input
                                  type="checkbox"
                                  checked={isSel}
                                  onChange={() => toggleSelect(s.eventId)}
                                  aria-label={`Select ${venueLabel(s.store, s.eventName)} shift on ${dayKey}`}
                                  className="w-4 h-4 shrink-0 cursor-pointer accent-[var(--spark-lime)]"
                                />
                              </div>
                              {hasShiftOverlap ||
                              hasShiftTightGap ||
                              shiftOvertimeBas.length > 0 ? (
                                <div className="flex flex-wrap gap-1">
                                  {hasShiftOverlap ? (
                                    <span
                                      title={shiftConflictMessages.join(" · ")}
                                      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-xs font-semibold"
                                      style={{
                                        background: "var(--spark-badge-alert-bg)",
                                        color: "var(--spark-badge-alert-ink)",
                                      }}
                                    >
                                      <AlertTriangle size={11} strokeWidth={2} aria-hidden />
                                      Conflict
                                    </span>
                                  ) : null}
                                  {hasShiftTightGap ? (
                                    <span
                                      title={shiftConflictMessages.join(" · ")}
                                      className="inline-flex items-center px-1.5 py-0.5 rounded text-xs font-semibold"
                                      style={{
                                        background: "var(--spark-warn-bg)",
                                        color: "var(--spark-warn-badge-ink)",
                                        border: "1px solid var(--spark-warn-border)",
                                      }}
                                    >
                                      &lt;30m gap
                                    </span>
                                  ) : null}
                                  {shiftOvertimeBas.length > 0 ? (
                                    <span
                                      title={`40h+ OT this week: ${shiftOvertimeBas.join(", ")}`}
                                      className="inline-flex items-center px-1.5 py-0.5 rounded text-xs font-semibold tab-num"
                                      style={{
                                        background: "var(--spark-warn-bg)",
                                        color: "var(--spark-warn-badge-ink)",
                                        border: "1px solid var(--spark-warn-border)",
                                      }}
                                    >
                                      40h+ OT
                                    </span>
                                  ) : null}
                                </div>
                              ) : null}
                              {s.assigned.length > 0 ? (
                                <div className="flex flex-wrap gap-1.5">
                                  {s.assigned.map((a) =>
                                    a.isApproved ? (
                                      <span
                                        key={a.ambassadorUuid}
                                        className="inline-flex items-center gap-1.5 text-xs font-medium max-w-full"
                                        style={{ color: "var(--spark-text)" }}
                                      >
                                        <span
                                          aria-hidden="true"
                                          className="w-1.5 h-1.5 rounded-full shrink-0"
                                          style={{ background: "var(--spark-ok-ink)" }}
                                        />
                                        <span className="truncate">
                                          {shortBaLabel(a.name)}
                                        </span>
                                      </span>
                                    ) : (
                                      <span
                                        key={a.ambassadorUuid}
                                        className="inline-flex items-center gap-1 rounded-md px-2.5 py-0.5 text-xs font-semibold max-w-full"
                                        style={{
                                          background: "rgba(255,196,0,0.2)",
                                          color: "var(--spark-gold)",
                                          border: "1px solid var(--spark-gold)",
                                        }}
                                      >
                                        <span className="truncate">
                                          {shortBaLabel(a.name)}
                                        </span>
                                      </span>
                                    ),
                                  )}
                                </div>
                              ) : (
                                <p className="text-xs m-0" style={{ color: "var(--spark-orange)" }}>
                                  Unstaffed
                                </p>
                              )}
                              <div className="flex items-center gap-2 pt-0.5">
                                <button
                                  type="button"
                                  onClick={() =>
                                    bulkMode
                                      ? toggleSelect(s.eventId)
                                      : openAssign(s)
                                  }
                                  className="flex-1 text-xs font-semibold rounded-lg py-1.5 px-2.5 cursor-pointer"
                                  style={{
                                    color: bulkMode
                                      ? isSel
                                        ? "var(--spark-on-accent)"
                                        : "var(--spark-ok-ink)"
                                      : s.isStaffed
                                        ? "var(--spark-text-secondary)"
                                        : "var(--spark-ok-ink)",
                                    background: bulkMode
                                      ? isSel
                                        ? "var(--spark-lime)"
                                        : "rgba(var(--spark-accent-rgb),0.1)"
                                      : s.isStaffed
                                        ? "transparent"
                                        : "rgba(var(--spark-accent-rgb),0.1)",
                                    border: `1px solid ${
                                      bulkMode
                                        ? "rgba(var(--spark-accent-rgb),0.4)"
                                        : s.isStaffed
                                          ? "var(--spark-border)"
                                          : "rgba(var(--spark-accent-rgb),0.3)"
                                    }`,
                                  }}
                                >
                                  {bulkMode
                                    ? isSel
                                      ? "Selected"
                                      : "Select"
                                    : s.assigned.length === 0
                                      ? "Assign"
                                      : "Add BA"}
                                </button>
                                {!bulkMode && s.assigned.length === 0 ? (
                                  <button
                                    type="button"
                                    onClick={() => runRebook(s.eventId)}
                                    disabled={isRebooking}
                                    className="text-xs font-medium rounded-lg py-1.5 px-2.5 cursor-pointer"
                                    style={{
                                      color: "var(--spark-text-secondary)",
                                      background: "transparent",
                                      border: "1px solid var(--spark-border)",
                                      opacity:
                                        isRebooking && rebookingId === s.eventId
                                          ? 0.5
                                          : undefined,
                                    }}
                                  >
                                    {rebookingId === s.eventId ? "…" : "Last crew"}
                                  </button>
                                ) : null}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>

          <div ref={gridScrollRef} className="hidden md:block overflow-x-auto">
            <div
              style={{
                minWidth:
                  displayedDays.length === 7
                    ? 200 + 7 * 112
                    : Math.max(520, 200 + displayedDays.length * 160),
                paddingBottom: bulkBarVisible ? 80 : 0,
              }}
            >
              {/* Header row: venue + displayed days */}
              <div
                className="grid"
                style={{
                  gridTemplateColumns:
                    displayedDays.length === 7
                      ? "200px repeat(7, minmax(112px, 1fr))"
                      : `200px repeat(${displayedDays.length}, minmax(160px, 1fr))`,
                  borderBottom: "1px solid var(--spark-border)",
                }}
              >
                <div
                  ref={stickyVenueHeaderRef}
                  className="label-mini px-3 py-2"
                  style={{
                    position: "sticky",
                    left: 0,
                    zIndex: 3,
                    background: "var(--spark-surface)",
                    boxShadow: "1px 0 0 var(--spark-border)",
                    color: "var(--spark-text-meta)",
                  }}
                >
                  Venue
                </div>
                {displayedDays.map((d) => {
                  const dk = ymd(d);
                  const count = dayShiftCount.get(dk) ?? 0;
                  return (
                    <div
                      key={dk}
                      data-day-key={dk}
                      className="label-mini px-2 py-2 text-center"
                      style={{
                        color: "var(--spark-text-meta)",
                        borderLeft: "1px solid var(--spark-border)",
                        opacity: count > 0 ? 1 : 0.6,
                      }}
                    >
                      {d.toLocaleDateString(undefined, { weekday: "short" })}
                      <br />
                      <span
                        className="tab-num"
                        style={{ color: "var(--spark-text-meta)" }}
                      >
                        {d.toLocaleDateString(undefined, {
                          month: "numeric",
                          day: "numeric",
                        })}
                        {count > 0 ? ` · ${count}` : ""}
                      </span>
                    </div>
                  );
                })}
              </div>

            {/* Body rows */}
            {rows.map((row) => {
              const rowEventIds = displayedDays.flatMap((d) =>
                (byRowDay.get(`${row.key}|${ymd(d)}`) ?? []).map((s) => s.eventId),
              );
              const rowAllSelected =
                rowEventIds.length > 0 &&
                rowEventIds.every((id) => selected.has(id));
              return (
              <div
                key={row.key}
                className="grid"
                style={{
                  gridTemplateColumns:
                    displayedDays.length === 7
                      ? "200px repeat(7, minmax(112px, 1fr))"
                      : `200px repeat(${displayedDays.length}, minmax(160px, 1fr))`,
                  borderBottom: "1px solid var(--spark-border)",
                }}
              >
                <div
                  className="px-3 py-2.5 min-w-0 flex items-start gap-2"
                  style={{
                    position: "sticky",
                    left: 0,
                    zIndex: 2,
                    background: "var(--spark-surface)",
                    boxShadow: "1px 0 0 var(--spark-border)",
                  }}
                >
                  <input
                    type="checkbox"
                    checked={rowAllSelected}
                    onChange={() => toggleSelectMany(rowEventIds)}
                    aria-label={`Select all shifts for ${row.title}`}
                    title={`Select all shifts for ${row.title} this week`}
                    className="mt-0.5 w-3.5 h-3.5 shrink-0 cursor-pointer accent-[var(--spark-lime)]"
                  />
                  <div className="min-w-0 flex-1 flex flex-col justify-start">
                    <p
                      className="text-sm font-medium leading-tight truncate m-0"
                      title={row.fullTitle}
                    >
                      {row.title}
                    </p>
                    {row.subtitle ? (
                      <p
                        className="text-xs leading-tight truncate m-0 mt-0.5"
                        style={{ color: "var(--spark-text-meta)" }}
                        title={row.subtitle}
                      >
                        {row.subtitle}
                      </p>
                    ) : null}
                    <p
                      className="mono text-xs leading-tight truncate m-0 mt-0.5"
                      style={{
                        color: "var(--spark-text-meta)",
                      }}
                    >
                      {row.brand}
                    </p>
                  </div>
                </div>
                {displayedDays.map((d) => {
                  const cellShifts = byRowDay.get(`${row.key}|${ymd(d)}`) ?? [];
                  return (
                    <div
                      key={ymd(d)}
                      className="px-1.5 py-1.5 flex flex-col gap-1.5"
                      style={{ borderLeft: "1px solid var(--spark-border)" }}
                    >
                      {cellShifts.map((s) => {
                        const isSel = selected.has(s.eventId);
                        const hasShiftOverlap =
                          boardConflicts.overlapEventUuids.has(s.eventUuid);
                        const hasShiftTightGap =
                          boardConflicts.tightTurnaroundEventUuids.has(s.eventUuid);
                        const shiftConflictMessages: string[] = [];
                        const shiftOvertimeBas: string[] = [];
                        for (const a of s.assigned) {
                          const baRes = boardConflicts.byAmbassadorUuid.get(
                            a.ambassadorUuid,
                          );
                          if (!baRes) continue;
                          const details = baRes.byShiftId.get(s.eventUuid) ?? [];
                          for (const d of details) {
                            shiftConflictMessages.push(`${a.name}: ${d.summary}`);
                          }
                          if (baRes.isOvertime) {
                            shiftOvertimeBas.push(
                              `${a.name} (${baRes.totalCombinedWeeklyHours.toFixed(1)}h)`,
                            );
                          }
                        }
                        return (
                          <div
                            key={s.eventUuid}
                            className="group rounded-lg p-1.5"
                            style={{
                              background: isSel
                                ? "rgba(var(--spark-accent-rgb),0.18)"
                                : s.isStaffed
                                  ? "var(--spark-surface)"
                                  : "rgba(239,90,42,0.06)",
                              border: `1px solid ${
                                isSel
                                  ? "var(--spark-ok-ink)"
                                  : hasShiftOverlap
                                    ? "var(--spark-danger-border)"
                                    : s.isStaffed
                                      ? "var(--spark-border)"
                                      : "rgba(239,90,42,0.25)"
                              }`,
                              borderLeft: hasShiftOverlap
                                ? "3px solid var(--spark-badge-alert-bg)"
                                : hasShiftTightGap
                                  ? "3px solid var(--spark-warn-ink)"
                                  : undefined,
                            }}
                          >
                            <div className="flex items-center justify-between gap-1 mb-1">
                              {s.startTime ? (
                                <p
                                  className="mono text-xs m-0 truncate"
                                  style={{ color: "var(--spark-text-meta)" }}
                                >
                                  {shiftTime(s.startLocal ?? s.startTime)}
                                  {s.endTime ? `–${shiftTime(s.endLocal ?? s.endTime)}` : ""}
                                </p>
                              ) : (
                                <span />
                              )}
                              <input
                                type="checkbox"
                                checked={isSel}
                                onChange={() => toggleSelect(s.eventId)}
                                aria-label={`Select ${venueLabel(s.store, s.eventName)} shift on ${ymd(d)}`}
                                className="w-3.5 h-3.5 shrink-0 cursor-pointer accent-[var(--spark-lime)]"
                              />
                            </div>
                            {hasShiftOverlap ||
                            hasShiftTightGap ||
                            shiftOvertimeBas.length > 0 ? (
                              <div className="flex flex-wrap gap-1 mb-1">
                                {hasShiftOverlap ? (
                                  <span
                                    data-testid="staffing-shift-conflict-badge"
                                    title={shiftConflictMessages.join(" · ")}
                                    className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded mono text-xs font-semibold"
                                    style={{
                                      background: "var(--spark-badge-alert-bg)",
                                      color: "var(--spark-badge-alert-ink)",
                                    }}
                                  >
                                    <AlertTriangle size={9} strokeWidth={2.2} aria-hidden />
                                    Conflict
                                  </span>
                                ) : null}
                                {hasShiftTightGap ? (
                                  <span
                                    data-testid="staffing-shift-tight-gap-badge"
                                    title={shiftConflictMessages.join(" · ")}
                                    className="inline-flex items-center px-1.5 py-0.5 rounded mono text-xs font-semibold"
                                    style={{
                                      background: "var(--spark-warn-bg)",
                                      color: "var(--spark-warn-badge-ink)",
                                      border: "1px solid var(--spark-warn-border)",
                                    }}
                                  >
                                    &lt;30m gap
                                  </span>
                                ) : null}
                                {shiftOvertimeBas.length > 0 ? (
                                  <span
                                    data-testid="staffing-shift-ot-badge"
                                    title={`40h+ OT this week: ${shiftOvertimeBas.join(", ")}`}
                                    className="inline-flex items-center px-1.5 py-0.5 rounded mono text-xs font-semibold tab-num"
                                    style={{
                                      background: "var(--spark-warn-bg)",
                                      color: "var(--spark-warn-badge-ink)",
                                      border: "1px solid var(--spark-warn-border)",
                                    }}
                                  >
                                    40h+ OT
                                  </span>
                                ) : null}
                              </div>
                            ) : null}
                            <div className="flex flex-wrap gap-1 mb-1">
                              {s.assigned.map((a) => {
                                const certTitle =
                                  a.certStatus === "certified"
                                    ? " · Brand certified"
                                    : a.certStatus === "needs_recert"
                                      ? " · Brand re-cert needed"
                                      : a.certStatus === "uncertified"
                                        ? " · Not brand certified yet"
                                        : "";
                                return a.isApproved ? (
                                  <span
                                    key={a.ambassadorUuid}
                                    title={`${a.name}${certTitle}`}
                                    className="inline-flex items-center gap-1.5 text-xs font-medium max-w-full"
                                    style={{ color: "var(--spark-text)" }}
                                  >
                                    {a.certStatus === "needs_recert" ? (
                                      <RotateCw
                                        size={9}
                                        strokeWidth={2.4}
                                        aria-hidden="true"
                                        className="shrink-0"
                                        style={{ color: "var(--spark-warn-ink)" }}
                                      />
                                    ) : (
                                      <span
                                        aria-hidden="true"
                                        className="inline-block w-1.5 h-1.5 rounded-full shrink-0"
                                        style={{
                                          background:
                                            a.certStatus === "uncertified"
                                              ? "var(--spark-orange)"
                                              : "var(--spark-ok-ink)",
                                        }}
                                      />
                                    )}
                                    <span className="truncate">
                                      {shortBaLabel(a.name)}
                                    </span>
                                  </span>
                                ) : (
                                  <span
                                    key={a.ambassadorUuid}
                                    title={`${a.name} (pending)${certTitle}`}
                                    className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-semibold max-w-full"
                                    style={{
                                      background: "rgba(255,196,0,0.2)",
                                      color: "var(--spark-gold)",
                                      border: "1px solid var(--spark-gold)",
                                    }}
                                  >
                                    <span className="truncate">
                                      {shortBaLabel(a.name)}
                                    </span>
                                    {a.certStatus === "certified" ? (
                                      <span
                                        aria-hidden="true"
                                        className="inline-block w-1.5 h-1.5 rounded-full shrink-0"
                                        style={{ background: "var(--spark-ok-ink)" }}
                                      />
                                    ) : a.certStatus === "needs_recert" ? (
                                      <RotateCw
                                        size={9}
                                        strokeWidth={2.4}
                                        aria-hidden="true"
                                        className="shrink-0"
                                      />
                                    ) : a.certStatus === "uncertified" ? (
                                      <span
                                        aria-hidden="true"
                                        className="inline-block w-1.5 h-1.5 rounded-full shrink-0"
                                        style={{ background: "var(--spark-orange)" }}
                                      />
                                    ) : null}
                                  </span>
                                );
                              })}
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                bulkMode
                                  ? toggleSelect(s.eventId)
                                  : openAssign(s)
                              }
                              className={`mono text-xs w-full rounded cursor-pointer transition-opacity ${
                                !bulkMode && s.isStaffed
                                  ? "opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100"
                                  : ""
                              }`}
                              style={{
                                padding: "3px 0",
                                color: bulkMode
                                  ? isSel
                                    ? "var(--spark-on-accent)"
                                    : "var(--spark-ok-ink)"
                                  : s.isStaffed
                                    ? "rgba(var(--spark-ink-rgb),0.55)"
                                    : "var(--spark-ok-ink)",
                                background: bulkMode
                                  ? isSel
                                    ? "var(--spark-lime)"
                                    : "rgba(var(--spark-accent-rgb),0.1)"
                                  : s.isStaffed
                                    ? "transparent"
                                    : "rgba(var(--spark-accent-rgb),0.1)",
                                border: `1px solid ${
                                  bulkMode
                                    ? "rgba(var(--spark-accent-rgb),0.4)"
                                    : s.isStaffed
                                      ? "var(--spark-border)"
                                      : "rgba(var(--spark-accent-rgb),0.3)"
                                }`,
                              }}
                            >
                              {bulkMode
                                ? isSel
                                  ? "Selected"
                                  : "Select"
                                : s.assigned.length === 0
                                  ? "Assign"
                                  : "Add"}
                            </button>
                            {!bulkMode && s.assigned.length === 0 ? (
                              <button
                                type="button"
                                onClick={() => runRebook(s.eventId)}
                                disabled={isRebooking}
                                className={`mono text-xs w-full rounded mt-1 cursor-pointer transition-opacity ${
                                  s.isStaffed
                                    ? "opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100"
                                    : ""
                                }`}
                                style={{
                                  padding: "3px 0",
                                  color: "var(--spark-text-secondary)",
                                  background: "transparent",
                                  border: "1px solid var(--spark-border)",
                                  opacity: isRebooking && rebookingId === s.eventId ? 0.5 : undefined,
                                }}
                                title="Book the crew who worked this venue last time"
                              >
                                {rebookingId === s.eventId ? "…" : "Last crew"}
                              </button>
                            ) : null}
                          </div>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
              );
            })}
          </div>
        </div>
        </>
      )}

      {/* Floating bulk assignment bar — auto-reveals on first checkbox click */}
      {bulkBarVisible && (
        <div
          className="spark-floating-bulk-bar fixed bottom-5 left-1/2 -translate-x-1/2 z-30"
          role="region"
          aria-label="Bulk assign selected shifts"
        >
          <div className="spark-floating-bulk-pill">
            <span className="spark-floating-bulk-count tab-num">
              {selected.size} shift{selected.size === 1 ? "" : "s"} selected
            </span>
            <button
              type="button"
              onClick={exitBulk}
              disabled={isAssigning}
              aria-label="Clear shift selection"
              title="Clear selection"
              className="spark-floating-bulk-clear"
            >
              <X size={13} strokeWidth={2} aria-hidden />
            </button>
            <span className="spark-floating-bulk-divider" aria-hidden="true" />
            <button
              type="button"
              onClick={() => setPickerOpen(true)}
              disabled={selected.size === 0 || isAssigning}
              className="spark-floating-bulk-primary"
            >
              {isAssigning ? "Assigning…" : "Assign a BA →"}
            </button>
          </div>
        </div>
      )}

      {pickerOpen && (
        <Suspense fallback={null}>
          <BulkBaPicker
            count={selected.size}
            busy={isAssigning}
            onPick={runBulkAssign}
            onClose={() => setPickerOpen(false)}
          />
        </Suspense>
      )}

      {assign && (
        <Suspense fallback={null}>
          <LazyInviteBAModal
            eventId={assign.eventId}
            alreadyInvitedAmbassadorIds={assign.alreadyIds}
            eventDate={assign.eventDate}
            eventAddress={assign.eventAddress}
            onClose={() => setAssign(null)}
            onInvited={() => {
              onAssigned();
            }}
          />
        </Suspense>
      )}
    </>
  );
};

export default function SparkStaffingBoard() {
  const { tenantId } = useAuthStore();
  const [searchParams] = useSearchParams();
  const dateParam = searchParams.get("date");
  // Start the window on the Monday of `?date=` when deep-linked, else current week.
  const [weekStart, setWeekStart] = useState<Date>(() => {
    const fromParam = parseMondayOfDateYmd(dateParam);
    if (fromParam) return fromParam;
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    const dow = (d.getDay() + 6) % 7; // 0 = Monday
    d.setDate(d.getDate() - dow);
    return d;
  });
  useEffect(() => {
    const fromParam = parseMondayOfDateYmd(dateParam);
    if (fromParam) setWeekStart(fromParam);
  }, [dateParam]);
  const [refreshKey, setRefreshKey] = useState(0);
  const [findBasOpen, setFindBasOpen] = useState(false);
  const bump = () => setRefreshKey((k) => k + 1);

  const shift = (weeks: number) => {
    const d = new Date(weekStart);
    d.setDate(weekStart.getDate() + weeks * 7);
    setWeekStart(d);
  };

  const rangeLabel = useMemo(() => {
    const end = new Date(weekStart);
    end.setDate(weekStart.getDate() + 6);
    const fmt = (d: Date) =>
      d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
    return `${fmt(weekStart)} – ${fmt(end)}`;
  }, [weekStart]);

  return (
    <div className="space-y-5 spark-scale">
      <SparkHubTabs tabs={SCHEDULE_HUB_TABS} ariaLabel="Schedule views" />
      <SparkPageHeader
        title="Staffing board"
        support="Who's on which shift this week. Tap a slot to assign."
        action={
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => setFindBasOpen(true)}
              aria-expanded={findBasOpen}
              className="px-3 py-2 rounded-lg text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer spark-row-hover"
              style={{
                background: "var(--spark-surface)",
                color: "var(--spark-text)",
                border: "1px solid var(--spark-border)",
              }}
            >
              <UserSearch size={15} strokeWidth={1.85} aria-hidden="true" />
              <span>Find available BAs</span>
            </button>
            <button
              type="button"
              onClick={() => shift(-1)}
              aria-label="Previous week"
              className="px-3 py-2 rounded-lg text-sm font-semibold inline-flex items-center gap-1 cursor-pointer"
              style={{
                background: "transparent",
                color: "var(--spark-text)",
                border: "1px solid var(--spark-border)",
              }}
            >
              <ChevronLeft size={15} strokeWidth={1.75} aria-hidden />
              <span className="hidden sm:inline">Prev</span>
            </button>
            <span
              className="mono text-[12px] px-2 whitespace-nowrap tab-num"
              style={{ color: "var(--spark-text)" }}
            >
              {rangeLabel}
            </span>
            <button
              type="button"
              onClick={() => shift(1)}
              aria-label="Next week"
              className="px-3 py-2 rounded-lg text-sm font-semibold inline-flex items-center gap-1 cursor-pointer"
              style={{
                background: "transparent",
                color: "var(--spark-text)",
                border: "1px solid var(--spark-border)",
              }}
            >
              <span className="hidden sm:inline">Next</span>
              <ChevronRight size={15} strokeWidth={1.75} aria-hidden />
            </button>
          </div>
        }
      />

      <IgniteStaffingQueuePanel tenantId={tenantId} />

      <ErrorBoundary key={`staffing-board-${tenantId ?? "none"}-${weekStart}-${refreshKey}`}>
        <Suspense fallback={<PanelSkeleton label="Loading staffing board" />}>
          <Inner
            key={tenantId ?? "none"}
            weekStart={weekStart}
            refreshKey={refreshKey}
            onAssigned={bump}
          />
        </Suspense>
      </ErrorBoundary>

      {findBasOpen ? (
        <Suspense fallback={null}>
          <LazySparkSheet
            open={findBasOpen}
            onOpenChange={setFindBasOpen}
            side="right"
            size="lg"
            eyebrow="Staffing search"
            title="Find available BAs"
          >
            <FindAmbassadors />
          </LazySparkSheet>
        </Suspense>
      ) : null}
    </div>
  );
}
