import { Fragment, lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router";
import {
  AlertTriangle,
  Copy,
  Download,
  ExternalLink,
  MoreHorizontal,
  Send,
  Trash2,
  X,
} from "lucide-react";
import Layout from "@/layout/Layout";
import { InkSwitch } from "@/motion/InkSwitch";
import { LeafTabs } from "@/motion/LeafTabs";
import SparkEmptyState from "@/shared/SparkEmptyState";
import { SparkIllustration } from "@/shared/SparkIllustration";
import SparkPageHeader from "@/shared/SparkPageHeader";
import SparkHubTabs from "@/shared/SparkHubTabs";
import { requestsHubTabsFor } from "@/shared/sparkHubNav";
import type { SparkIllustrationKind } from "@/shared/sparkIllustrationRegistry";
import { useAuthStore } from "@/store/authStore";
import {
  PLAN_ACTIVITIES,
  emptyPlanForm,
  forecastText,
  formFromRow,
  planInput,
  whole,
  type PlanFormState,
} from "./fieldMarketingForm";
import useSparkRole from "@/hooks/useSparkRole";
import ActivationPlansPipelineCard from "@/plans/ActivationPlansPipelineCard";
import { postGql } from "./fieldMarketingGql";
import { resultsBadge } from "./planResultsFormat";
import ProgramSwitch from "./ProgramSwitch";
import ScorecardKpiCard from "./ScorecardKpiCard";
import PreviewDataBadge from "@/shared/PreviewDataBadge";
import {
  fieldMarketingCsvFilename,
  isPreviewRecord,
  isStrictTorchTenant,
  isTorchTenant,
  TORCH_FALLBACK_MANAGERS,
} from "./torch";
import {
  downloadCsv,
  fieldMarketingCsv,
  matchesTactic,
} from "./fieldMarketingExport";
import {
  booksWithIgnite,
  deleteConfirmCopy,
  hasLogged,
  isBooked,
  requestFormHref,
  rowStatus,
  showsCans,
  showsDays,
  showsPours,
} from "./fieldMarketingRules";
import {
  classifyFieldPlanRows,
  effectiveFieldPlanMetrics,
  filterFieldPlanRows,
  formatRmmFieldPlanBrief,
  getFieldPlanBookingGaps,
  sortFieldPlanRows,
  summarizeFieldPlanTotals,
  type FieldPlanQuickFilter,
  type FieldPlanSortDir,
  type FieldPlanSortKey,
} from "./fieldMarketingBriefHelpers";
import type { Board, FmEvent } from "./fieldMarketingTypes";
import { CanEdit } from "@/shared/ViewOnly";

const LazySparkConfirm = lazy(() => import("@/shared/SparkConfirm"));
const LazyFieldMarketingCalendar = lazy(() => import("./FieldMarketingCalendar"));
const LazyFieldMarketingPlanForm = lazy(() => import("./FieldMarketingPlanForm"));
const LazyJobBoardPanel = lazy(() => import("./JobBoardPanel"));
const LazyPlanResultsSheet = lazy(() => import("./PlanResultsSheet"));

/**
 * Torch Plans = field marketing planner (merged with Activation Plans nav).
 * Dense month table, filter by market/RMM, projected KPI rollups, push to Ignite.
 */

type MutatedEvent = {
  id: string;
  requestCode: string | null;
  status: string;
  market?: string | null;
  startsOn?: string | null;
};

type DeletePayload = {
  deleteFieldMarketing: {
    success: boolean;
    message: string;
    requestCode: string | null;
    requestCancelled: boolean;
    canUndo: boolean;
  };
};

type Toast = { message: string; undoId: string | null };

const EVENT_FIELDS = `
  id market marketLabel managerName activity activityLabel name startsOn days setupDay
  address notes samplingFormat samplingLabel supportType supportLabel supportOther
  skuNames needsFieldSupport ambassadorCount supportTimes startTime endTime supportScope
  plannedFullCans plannedPourSamples plannedEmails
  loggedFullCans loggedPourSamples loggedEmails loggedDays loggedCases
  status requestCode requestUuid requestCancelled canBook deleteEffect
  deletedAt deletedByName deleteCancelledRequest resultsCounted resultsPending
`;

const BOARD = `
  query FieldMarketingBoard($month: String, $tenantId: ID, $market: String, $quarter: String, $activity: String, $includeDeleted: Boolean!) {
    fieldMarketing(month: $month, tenantId: $tenantId, market: $market, quarter: $quarter, activity: $activity, includeDeleted: $includeDeleted) {
      available
      month
      monthLabel
      canRestore
      managers { market marketLabel name email phone }
      kpis { key label detail target planned logged unit note }
      skus
      events { ${EVENT_FIELDS} }
      deletedEvents { ${EVENT_FIELDS} }
    }
  }
`;

const PLAN = `
  mutation PlanFieldMarketing($input: PlanFieldMarketingInput!) {
    planFieldMarketing(input: $input) {
      success
      message
      event { id requestCode status market startsOn }
    }
  }
`;

const UPDATE = `
  mutation UpdateFieldMarketing($input: UpdateFieldMarketingInput!) {
    updateFieldMarketing(input: $input) {
      success
      message
      event { id requestCode status market startsOn }
    }
  }
`;

const SUBMIT = `
  mutation SubmitFieldMarketing($input: SubmitFieldMarketingInput!) {
    submitFieldMarketing(input: $input) {
      success
      message
      event { id requestCode status market startsOn }
    }
  }
`;

const LOG = `
  mutation LogFieldMarketing($input: LogFieldMarketingInput!) {
    logFieldMarketing(input: $input) {
      success
      message
    }
  }
`;

const FORECAST = `
  mutation ForecastFieldMarketing($input: ForecastFieldMarketingInput!) {
    forecastFieldMarketing(input: $input) {
      success
      message
    }
  }
`;

const DELETE = `
  mutation DeleteFieldMarketing($input: DeleteFieldMarketingInput!) {
    deleteFieldMarketing(input: $input) {
      success
      message
      requestCode
      requestCancelled
      canUndo
    }
  }
`;

const RESTORE = `
  mutation RestoreFieldMarketing($input: RestoreFieldMarketingInput!) {
    restoreFieldMarketing(input: $input) {
      success
      message
    }
  }
`;

const TACTICS = [{ id: "", label: "All tactics" }, ...PLAN_ACTIVITIES];

const PLAN_VIEW_OPTIONS = [
  { key: "list" as const, label: "List" },
  { key: "calendar" as const, label: "Calendar" },
] as const;

const FILTER_SELECT_CLASS =
  "rounded-lg border border-spark-border bg-spark-surface text-spark-text px-2.5 py-1.5 text-xs font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-spark-text/20";
const FILTER_INPUT_CLASS =
  "rounded-lg border border-spark-border bg-spark-surface text-spark-text placeholder:text-spark-meta px-2.5 py-1.5 text-xs transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-spark-text/20";

const ORANGE = "var(--spark-orange, #ef5a2a)";
const DANGER_INK = "var(--spark-flag-ink, #a8340f)";

function fmtDay(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  if (!y || !m || !d) return iso;
  return new Date(y, m - 1, d).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
}

function fmtNum(value: number | null | undefined): string {
  if (value == null) return "—";
  return value.toLocaleString();
}

function currentMonthKey(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

const VALID_STATUS_FILTERS = new Set<FieldPlanQuickFilter>([
  "all",
  "draft",
  "booked",
  "needs_results",
  "missing_address",
]);

const VALID_SORT_KEYS = new Set<FieldPlanSortKey>([
  "date",
  "market",
  "rmm",
  "activity",
  "name",
  "days",
  "cans",
  "pours",
  "cases",
  "emails",
  "status",
]);

function parseStatusFilterParam(raw: string | null): FieldPlanQuickFilter {
  if (raw && VALID_STATUS_FILTERS.has(raw as FieldPlanQuickFilter)) {
    return raw as FieldPlanQuickFilter;
  }
  return "all";
}

function parseSortKeyParam(raw: string | null): FieldPlanSortKey | null {
  if (raw && VALID_SORT_KEYS.has(raw as FieldPlanSortKey)) {
    return raw as FieldPlanSortKey;
  }
  return null;
}

function fieldTacticIllustration(tacticId: string): SparkIllustrationKind {
  if (tacticId === "event_activation") return "channel-event";
  if (tacticId === "product_seeding") return "channel-seeding";
  return "channel-field";
}

function BookingReadinessBadge({ row }: { row: FmEvent }) {
  if (row.status === "submitted" || !booksWithIgnite(row)) return null;
  const gaps = getFieldPlanBookingGaps(row);
  if (gaps.length === 0) {
    return (
      <span
        data-testid="field-plan-readiness-badge"
        className="inline-flex items-center gap-1.5 text-xs font-medium"
        style={{ color: "var(--spark-ok-ink)" }}
      >
        <span
          className="w-1.5 h-1.5 rounded-full shrink-0"
          style={{ background: "var(--spark-ok-ink)" }}
          aria-hidden="true"
        />
        Ready to book
      </span>
    );
  }
  return (
    <span
      data-testid="field-plan-readiness-badge"
      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-xs font-medium"
      style={{
        color: "var(--spark-warn-badge-ink)",
        background: "var(--spark-warn-bg)",
        border: "1px solid var(--spark-warn-border)",
      }}
    >
      <AlertTriangle size={11} strokeWidth={1.75} aria-hidden="true" />
      {gaps.join(" · ")}
    </span>
  );
}

export default function FieldMarketing() {
  const { tenantId, tenantSlug, tenantMeta } = useAuthStore();
  const strictTorch = isStrictTorchTenant(tenantSlug, tenantMeta?.requestUrlName);
  const { isClient } = useSparkRole();
  const [searchParams, setSearchParams] = useSearchParams();
  const [resultsFor, setResultsFor] = useState<FmEvent | null>(null);
  // Default: all plans (no date filter). Optional month narrows the table + KPIs.
  const [month, setMonth] = useState(() => {
    const raw = searchParams.get("month") ?? "";
    return /^\d{4}-\d{2}$/.test(raw) ? raw : "";
  });
  const [marketFilter, setMarketFilter] = useState(() => searchParams.get("market") ?? "");
  const [tactic, setTactic] = useState(() => searchParams.get("tactic") ?? "");
  const [searchQuery, setSearchQuery] = useState(() => searchParams.get("q") ?? "");
  const [statusFilter, setStatusFilter] = useState<FieldPlanQuickFilter>(() =>
    parseStatusFilterParam(searchParams.get("status")),
  );
  const [briefCopied, setBriefCopied] = useState(false);
  const [showDeleted, setShowDeleted] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [revealKey, setRevealKey] = useState(0);
  const [board, setBoard] = useState<Board | null>(null);
  const [error, setError] = useState("");
  const [formError, setFormError] = useState("");
  const [notice, setNotice] = useState("");
  const [toast, setToast] = useState<Toast | null>(null);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState<PlanFormState>(emptyPlanForm);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [loggingId, setLoggingId] = useState<string | null>(null);
  const [showPlanForm, setShowPlanForm] = useState(false);
  const [view, setView] = useState<"list" | "calendar">(() =>
    searchParams.get("view") === "calendar" ? "calendar" : "list",
  );
  const [exportQuarter, setExportQuarter] = useState("");
  const [exporting, setExporting] = useState(false);
  const [confirmRow, setConfirmRow] = useState<FmEvent | null>(null);
  const [confirmBulk, setConfirmBulk] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [logDraft, setLogDraft] = useState({
    cans: "",
    pours: "",
    emails: "",
    days: "",
    cases: "",
  });
  const [forecastId, setForecastId] = useState<string | null>(null);
  const [forecastDraft, setForecastDraft] = useState({
    cans: "",
    pours: "",
    emails: "",
    setupDay: false,
  });
  const [sortKey, setSortKey] = useState<FieldPlanSortKey | null>(() =>
    parseSortKeyParam(searchParams.get("sort")),
  );
  const [sortDir, setSortDir] = useState<FieldPlanSortDir>(() =>
    searchParams.get("dir") === "asc" ? "asc" : "desc",
  );
  const [openActionMenuId, setOpenActionMenuId] = useState<string | null>(null);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const loadSeq = useRef(0);
  const formRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const next = new URLSearchParams(searchParams);
    const setOrDelete = (key: string, val: string) => {
      if (val) next.set(key, val);
      else next.delete(key);
    };
    setOrDelete("month", month);
    setOrDelete("market", marketFilter);
    setOrDelete("tactic", tactic);
    setOrDelete("status", statusFilter === "all" ? "" : statusFilter);
    setOrDelete("q", searchQuery.trim());
    setOrDelete("view", view === "list" ? "" : view);
    setOrDelete("sort", sortKey ?? "");
    setOrDelete("dir", sortKey ? sortDir : "");
    if (next.toString() !== searchParams.toString()) {
      setSearchParams(next, { replace: true });
    }
  }, [
    month,
    marketFilter,
    tactic,
    statusFilter,
    searchQuery,
    view,
    sortKey,
    sortDir,
    searchParams,
    setSearchParams,
  ]);

  useEffect(() => {
    if (!openActionMenuId && !exportMenuOpen) return;
    const onDocClick = () => {
      setOpenActionMenuId(null);
      setExportMenuOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpenActionMenuId(null);
        setExportMenuOpen(false);
      }
    };
    document.addEventListener("click", onDocClick);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("click", onDocClick);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [openActionMenuId, exportMenuOpen]);

  const reload = useCallback(() => setReloadKey((k) => k + 1), []);

  // On phones the form opens below the fold; bring it to the tap.
  useEffect(() => {
    if (!revealKey) return;
    const node = formRef.current;
    if (!node) return;
    // The sticky topbar wraps to ~150px on phones and would cover the form.
    const topbar = document.querySelector<HTMLElement>("header.sticky");
    node.style.scrollMarginTop = `${(topbar?.offsetHeight ?? 0) + 12}px`;
    node.querySelector<HTMLElement>("select, input")?.focus({ preventScroll: true });
    node.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [revealKey]);

  useEffect(() => {
    const seq = ++loadSeq.current;
    setLoading(true);
    setError("");
    postGql<{ fieldMarketing: Board }>(BOARD, {
      month: month || null,
      tenantId: tenantId || null,
      market: marketFilter || null,
      activity: tactic || null,
      includeDeleted: showDeleted,
    })
      .then((data) => {
        if (seq !== loadSeq.current) return;
        setBoard(data.fieldMarketing);
        setSelected(new Set());
      })
      .catch((err) => {
        if (seq !== loadSeq.current) return;
        setError(err instanceof Error ? err.message : "Could not load the plan.");
      })
      .finally(() => {
        if (seq === loadSeq.current) setLoading(false);
      });
  }, [tenantId, month, marketFilter, tactic, showDeleted, reloadKey]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 10000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const skuOptions = board?.skus ?? [];
  const managers = board?.managers?.length
    ? board.managers
    : strictTorch
      ? TORCH_FALLBACK_MANAGERS
      : [];
  const events = useMemo(() => {
    const rows = board?.events ?? [];
    return rows.filter((row) => matchesTactic(row.activity, tactic));
  }, [board?.events, tactic]);
  const deletedEvents = board?.deletedEvents ?? [];
  const kpis = board?.kpis ?? [];

  const filterCounts = useMemo(
    () => classifyFieldPlanRows(events),
    [events],
  );

  const visibleEvents = useMemo(
    () => filterFieldPlanRows(events, { query: searchQuery, statusFilter }),
    [events, searchQuery, statusFilter],
  );

  const sortedVisibleEvents = useMemo(
    () =>
      sortKey ? sortFieldPlanRows(visibleEvents, sortKey, sortDir) : visibleEvents,
    [visibleEvents, sortKey, sortDir],
  );

  const filteredTotals = useMemo(
    () => summarizeFieldPlanTotals(sortedVisibleEvents),
    [sortedVisibleEvents],
  );

  const toggleSort = useCallback(
    (key: FieldPlanSortKey) => {
      if (sortKey === key) {
        setSortDir((prev) => (prev === "asc" ? "desc" : "asc"));
      } else {
        setSortKey(key);
        const numericDefaultDesc =
          key === "date" ||
          key === "days" ||
          key === "cans" ||
          key === "pours" ||
          key === "cases" ||
          key === "emails";
        setSortDir(numericDefaultDesc ? "desc" : "asc");
      }
    },
    [sortKey],
  );

  const sortArrow = (key: FieldPlanSortKey) =>
    sortKey === key ? (sortDir === "asc" ? " ↑" : " ↓") : "";

  const ariaSortFor = (
    key: FieldPlanSortKey,
  ): "ascending" | "descending" | "none" =>
    sortKey === key ? (sortDir === "asc" ? "ascending" : "descending") : "none";

  const hasLocalFilter = Boolean(searchQuery.trim()) || statusFilter !== "all";

  const draftRows = useMemo(
    () => visibleEvents.filter((row) => row.status !== "submitted"),
    [visibleEvents],
  );

  const selectedDraftIds = useMemo(
    () => draftRows.filter((row) => selected.has(row.id)).map((row) => row.id),
    [draftRows, selected],
  );

  const selectedBookingGapSummary = useMemo(() => {
    let withGaps = 0;
    let missingAddress = 0;
    let missingDate = 0;
    let missingShift = 0;
    for (const row of draftRows) {
      if (!selected.has(row.id)) continue;
      const gaps = getFieldPlanBookingGaps(row);
      if (gaps.length > 0) {
        withGaps += 1;
        if (gaps.includes("Missing address")) missingAddress += 1;
        if (gaps.includes("Missing date")) missingDate += 1;
        if (gaps.includes("Missing shift time")) missingShift += 1;
      }
    }
    const parts: string[] = [];
    if (missingAddress > 0) parts.push(`${missingAddress} missing address`);
    if (missingDate > 0) parts.push(`${missingDate} missing date`);
    if (missingShift > 0) parts.push(`${missingShift} missing shift window`);
    return { withGaps, missingAddress, missingDate, missingShift, parts };
  }, [draftRows, selected]);

  const summaryLine = useMemo(() => {
    if (!events.length) return "Nothing in the plan for this filter.";
    const booked = visibleEvents.filter(isBooked).length;
    const cancelled = visibleEvents.filter((row) => row.requestCancelled).length;
    const confirmed = visibleEvents.filter(
      (row) => row.status === "submitted" && !isBooked(row) && !row.requestCancelled,
    ).length;
    const parts = [
      hasLocalFilter
        ? `Showing ${visibleEvents.length} of ${events.length} in plan`
        : `${events.length} in plan`,
      `${draftRows.length} draft`,
      `${booked} booked with Ignite`,
    ];
    if (confirmed > 0) parts.push(`${confirmed} confirmed (no request)`);
    if (cancelled > 0) parts.push(`${cancelled} request cancelled`);
    return parts.join(" · ");
  }, [events.length, visibleEvents, hasLocalFilter, draftRows.length]);

  const activeManager = marketFilter
    ? managers.find((m) => m.market === marketFilter)
    : null;

  /** Show the touched row: drop the month filter and follow it to its market. */
  function reloadShowing(rowMarket?: string | null) {
    setMonth("");
    if (rowMarket && marketFilter && rowMarket !== marketFilter) {
      setMarketFilter(rowMarket);
    }
    reload();
  }

  function openNewForm() {
    if (showPlanForm && !editingId) {
      setShowPlanForm(false);
      return;
    }
    setEditingId(null);
    setFormError("");
    setForm({ ...emptyPlanForm, market: marketFilter || emptyPlanForm.market });
    setShowPlanForm(true);
    revealForm();
  }

  function openEdit(row: FmEvent) {
    setEditingId(row.id);
    setFormError("");
    setForm(formFromRow(row));
    setShowPlanForm(true);
    setView("list");
    revealForm();
  }

  function revealForm() {
    setRevealKey((k) => k + 1);
  }

  function closeForm() {
    setShowPlanForm(false);
    setEditingId(null);
    setFormError("");
    setForm({ ...emptyPlanForm, market: marketFilter || emptyPlanForm.market });
  }

  async function save(submit: boolean) {
    setSaving(true);
    setFormError("");
    setNotice("");
    try {
      const input = { ...planInput(form), tenantId: tenantId || null };
      let ev: MutatedEvent | null;
      if (editingId) {
        const data = await postGql<{ updateFieldMarketing: { event: MutatedEvent | null } }>(
          UPDATE,
          { input: { ...input, eventId: editingId } },
        );
        ev = data.updateFieldMarketing.event;
        if (submit && ev) {
          const booked = await postGql<{ submitFieldMarketing: { event: MutatedEvent | null } }>(
            SUBMIT,
            { input: { eventId: ev.id, tenantId: tenantId || null } },
          );
          ev = booked.submitFieldMarketing.event;
        }
      } else {
        const data = await postGql<{ planFieldMarketing: { event: MutatedEvent | null } }>(
          PLAN,
          { input: { ...input, submit } },
        );
        ev = data.planFieldMarketing.event;
      }
      const code = ev?.requestCode;
      const savedMarket = form.market;
      closeForm();
      setNotice(
        submit
          ? code
            ? `Submitted to Ignite · ${code}`
            : "Submitted to Ignite."
          : editingId
            ? "Plan updated."
            : "Saved to the plan.",
      );
      reloadShowing(savedMarket);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Could not save.");
    } finally {
      setSaving(false);
    }
  }

  async function pushToIgnite(ids: string[]) {
    if (!ids.length) return;
    setSubmitting(true);
    setError("");
    setNotice("");
    const codes: string[] = [];
    let lastMarket: string | null = null;
    let done = 0;
    try {
      for (const eventId of ids) {
        const data = await postGql<{ submitFieldMarketing: { event: MutatedEvent | null } }>(
          SUBMIT,
          { input: { eventId, tenantId: tenantId || null } },
        );
        const ev = data.submitFieldMarketing.event;
        if (ev?.requestCode) codes.push(ev.requestCode);
        if (ev?.market) lastMarket = ev.market;
        done += 1;
      }
      setNotice(
        codes.length
          ? `Pushed to Ignite · ${codes.join(", ")}`
          : `Pushed ${ids.length} to Ignite.`,
      );
      reloadShowing(lastMarket);
    } catch (err) {
      const reason = err instanceof Error ? err.message : "Could not submit.";
      setError(done ? `${done} of ${ids.length} booked. Then: ${reason}` : reason);
      reload();
    } finally {
      setSubmitting(false);
    }
  }

  async function logEvent(row: FmEvent) {
    setError("");
    setNotice("");
    const optional = (raw: string): number | null => {
      const trimmed = raw.trim();
      if (!trimmed) return null;
      const value = Number(trimmed);
      if (!Number.isFinite(value)) throw new Error("Use whole numbers.");
      return Math.round(value);
    };
    try {
      await postGql(LOG, {
        input: {
          eventId: row.id,
          loggedFullCans: showsCans(row.activity)
            ? optional(logDraft.cans)
            : null,
          loggedPourSamples: showsPours(row.activity)
            ? optional(logDraft.pours)
            : null,
          loggedEmails: optional(logDraft.emails),
          loggedDays: showsDays(row.activity) ? optional(logDraft.days) : null,
          loggedCases:
            row.activity === "product_seeding" ? optional(logDraft.cases) : null,
          tenantId: tenantId || null,
        },
      });
      setLoggingId(null);
      setNotice("Logged. Scorecard logged totals update from this.");
      reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not log.");
    }
  }

  function openLogEditor(row: FmEvent) {
    setForecastId(null);
    if (loggingId === row.id) {
      setLoggingId(null);
      return;
    }
    setLoggingId(row.id);
    setLogDraft({
      cans: row.loggedFullCans != null ? String(row.loggedFullCans) : "",
      pours: row.loggedPourSamples != null ? String(row.loggedPourSamples) : "",
      emails: row.loggedEmails != null ? String(row.loggedEmails) : "",
      days: row.loggedDays != null ? String(row.loggedDays) : "",
      cases: row.loggedCases != null ? String(row.loggedCases) : "",
    });
  }

  function openForecast(row: FmEvent) {
    if (forecastId === row.id) {
      setForecastId(null);
      return;
    }
    setLoggingId(null);
    setForecastId(row.id);
    setForecastDraft({
      cans: forecastText(row.plannedFullCans),
      pours: forecastText(row.plannedPourSamples),
      emails: forecastText(row.plannedEmails),
      setupDay: Boolean(row.setupDay),
    });
  }

  async function saveForecast(row: FmEvent) {
    setError("");
    setNotice("");
    try {
      await postGql(FORECAST, {
        input: {
          eventId: row.id,
          plannedFullCans: showsCans(row.activity) ? whole(forecastDraft.cans) : null,
          plannedPourSamples: showsPours(row.activity) ? whole(forecastDraft.pours) : null,
          plannedEmails: whole(forecastDraft.emails),
          setupDay: showsDays(row.activity) ? forecastDraft.setupDay : null,
          tenantId: tenantId || null,
        },
      });
      setForecastId(null);
      setNotice("Forecast saved. Planned on the scorecard uses it.");
      reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save the forecast.");
    }
  }

  function dropRows(ids: string[]) {
    const gone = new Set(ids);
    setBoard((prev) =>
      prev ? { ...prev, events: prev.events.filter((row) => !gone.has(row.id)) } : prev,
    );
    setSelected((prev) => new Set([...prev].filter((id) => !gone.has(id))));
    if (loggingId && gone.has(loggingId)) setLoggingId(null);
    if (forecastId && gone.has(forecastId)) setForecastId(null);
    if (editingId && gone.has(editingId)) closeForm();
  }

  async function deleteRow(row: FmEvent) {
    setDeleting(true);
    setError("");
    setNotice("");
    const snapshot = board;
    dropRows([row.id]);
    setConfirmRow(null);
    try {
      const data = await postGql<DeletePayload>(DELETE, {
        input: { eventId: row.id, tenantId: tenantId || null },
      });
      const res = data.deleteFieldMarketing;
      setToast({
        message: res.canUndo && res.requestCancelled
          ? `${res.message} Undo brings back the plan only.`
          : res.message,
        undoId: res.canUndo ? row.id : null,
      });
      reload();
    } catch (err) {
      setBoard(snapshot);
      setError(err instanceof Error ? err.message : "Could not delete.");
    } finally {
      setDeleting(false);
    }
  }

  async function deleteSelectedDrafts() {
    const ids = selectedDraftIds;
    if (!ids.length) return;
    setDeleting(true);
    setError("");
    setNotice("");
    setConfirmBulk(false);
    dropRows(ids);
    let done = 0;
    try {
      for (const eventId of ids) {
        await postGql<DeletePayload>(DELETE, {
          input: { eventId, tenantId: tenantId || null },
        });
        done += 1;
      }
      setToast({ message: `Deleted ${done} draft${done === 1 ? "" : "s"}.`, undoId: null });
    } catch (err) {
      const reason = err instanceof Error ? err.message : "Could not delete.";
      setError(done ? `${done} of ${ids.length} deleted. Then: ${reason}` : reason);
    } finally {
      setDeleting(false);
      reload();
    }
  }

  async function restore(id: string) {
    setRestoringId(id);
    setError("");
    try {
      const data = await postGql<{ restoreFieldMarketing: { message: string } }>(RESTORE, {
        input: { eventId: id, tenantId: tenantId || null },
      });
      setToast(null);
      setNotice(data.restoreFieldMarketing.message);
      reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not restore.");
    } finally {
      setRestoringId(null);
    }
  }

  function toggleAllDrafts() {
    if (selectedDraftIds.length === draftRows.length && draftRows.length > 0) {
      setSelected(new Set());
      return;
    }
    setSelected(new Set(draftRows.map((row) => row.id)));
  }

  async function exportPlan() {
    setExporting(true);
    setError("");
    try {
      const quarter = exportQuarter.trim();
      const data = await postGql<{ fieldMarketing: Board }>(BOARD, {
        month: quarter ? null : month || null,
        quarter: quarter || null,
        tenantId: tenantId || null,
        market: marketFilter || null,
        activity: tactic || null,
        includeDeleted: false,
      });
      const tacticFiltered = (data.fieldMarketing.events ?? []).filter((row) =>
        matchesTactic(row.activity, tactic),
      );
      const filteredRows = filterFieldPlanRows(tacticFiltered, {
        query: searchQuery,
        statusFilter,
      });
      const rows = sortKey
        ? sortFieldPlanRows(filteredRows, sortKey, sortDir)
        : filteredRows;
      const stamp = quarter || month || "all";
      downloadCsv(
        fieldMarketingCsvFilename(tenantSlug || tenantMeta?.requestUrlName, stamp),
        fieldMarketingCsv(rows),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not export.");
    } finally {
      setExporting(false);
    }
  }

  function toggleRow(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  const copyRmmBrief = async () => {
    const brief = formatRmmFieldPlanBrief({
      scopeLabel: month ? board?.monthLabel || month : "All plans",
      marketLabel: activeManager?.marketLabel ?? (marketFilter || null),
      managerName: activeManager?.name ?? null,
      kpis,
      rows: visibleEvents,
    });
    try {
      await navigator.clipboard.writeText(brief);
      setBriefCopied(true);
      setNotice("Copied RMM plan brief.");
      window.setTimeout(() => setBriefCopied(false), 2000);
    } catch {
      setError("Couldn't copy the plan brief to the clipboard.");
    }
  };

  const statusFilterOptions = useMemo(
    () =>
      [
        { key: "all" as const, label: `All (${filterCounts.all})` },
        { key: "draft" as const, label: `Draft / Unbooked (${filterCounts.draft})` },
        { key: "booked" as const, label: `Booked (${filterCounts.booked})` },
        { key: "needs_results" as const, label: `Needs Results (${filterCounts.needs_results})` },
        { key: "missing_address" as const, label: `Missing Address (${filterCounts.missing_address})` },
      ] as const,
    [filterCounts],
  );

  const confirmCopy = confirmRow ? deleteConfirmCopy(confirmRow) : null;
  const activeChannelIllustration = fieldTacticIllustration(tactic);

  const renderListEmptyState = () =>
    events.length > 0 && hasLocalFilter ? (
      <div className="py-10 px-4 text-center space-y-2" role="status">
        <p
          className="text-sm font-semibold m-0"
          style={{ color: "var(--spark-text)" }}
        >
          No matching plan rows
        </p>
        <p className="text-xs m-0" style={{ color: "var(--spark-text-meta)" }}>
          Clear your search or status filter to see all plans.
        </p>
        <div className="pt-1.5">
          <button
            type="button"
            className="spark-btn-ghost !px-3 !py-1.5 !text-xs"
            onClick={() => {
              setSearchQuery("");
              setStatusFilter("all");
            }}
          >
            Reset filters
          </button>
        </div>
      </div>
    ) : (
      <SparkEmptyState
        illustration="channel-field"
        illustrationSize="sm"
        title="No field activations planned yet"
        body={`No plan rows${month ? " for this month" : ""}${marketFilter ? " and market" : ""}${tactic ? " and tactic" : ""}. Add to plan to start.`}
        action={
          <CanEdit>
          <button
            type="button"
            className="spark-btn-primary"
            onClick={openNewForm}
          >
            + Add to plan
          </button>
          </CanEdit>
        }
      />
    );

  const renderRowStatusBadges = (
    row: FmEvent,
    booked: boolean,
    badgeText: string | null,
    inline = false,
  ) => (
    <div
      className={
        inline
          ? "flex flex-wrap items-center gap-1.5"
          : "flex flex-col items-start gap-1.5"
      }
    >
      {booked && row.requestUuid ? (
        <Link
          to={`/request/view/${row.requestUuid}`}
          className="inline-flex items-center gap-1.5 text-xs font-medium transition-colors no-underline hover:underline underline-offset-2"
          style={{ color: "var(--spark-ok-ink)" }}
          title="Open the request"
        >
          <span
            className="w-1.5 h-1.5 rounded-full shrink-0"
            style={{ background: "var(--spark-ok-ink)" }}
            aria-hidden="true"
          />
          {rowStatus(row)} ↗
        </Link>
      ) : row.requestCancelled ? (
        <span
          className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-semibold"
          style={{
            color: "var(--spark-danger-ink, var(--spark-flag-ink))",
            background: "var(--spark-danger-bg, rgba(210, 72, 27, 0.14))",
            border:
              "1px solid var(--spark-danger-border, rgba(210, 72, 27, 0.4))",
          }}
        >
          {rowStatus(row)}
        </span>
      ) : (
        <span
          className="inline-flex items-center gap-1.5 text-xs font-medium"
          style={{
            color:
              row.status === "submitted"
                ? "var(--spark-info-ink)"
                : hasLogged(row)
                  ? "var(--spark-text)"
                  : "var(--spark-text-secondary)",
          }}
        >
          <span
            className="w-1.5 h-1.5 rounded-full shrink-0"
            style={{
              background:
                row.status === "submitted"
                  ? "var(--spark-info-ink)"
                  : hasLogged(row)
                    ? "var(--spark-ok-ink)"
                    : "var(--spark-warn-ink)",
            }}
            aria-hidden="true"
          />
          {rowStatus(row)}
        </span>
      )}
      {badgeText ? (
        row.resultsCounted ? (
          <button
            type="button"
            className="inline-flex items-center gap-1.5 text-xs font-medium cursor-pointer transition-opacity hover:opacity-80 bg-transparent border-0 p-0"
            style={{ color: "var(--spark-ok-ink)" }}
            onClick={() => setResultsFor(row)}
            title="Planned vs actual from the recaps pushed to this plan"
          >
            <span
              className="w-1.5 h-1.5 rounded-full shrink-0"
              style={{ background: "var(--spark-ok-ink)" }}
              aria-hidden="true"
            />
            {badgeText}
          </button>
        ) : (
          <button
            type="button"
            className="inline-flex items-center mono text-xs font-semibold px-2.5 py-0.5 rounded-full cursor-pointer transition-opacity hover:opacity-85"
            style={{
              letterSpacing: "0.02em",
              color: DANGER_INK,
              background: "rgba(210, 72, 27, 0.12)",
              border: "1px solid rgba(210, 72, 27, 0.38)",
            }}
            onClick={() => setResultsFor(row)}
            title="Planned vs actual from the recaps pushed to this plan"
          >
            {badgeText}
          </button>
        )
      ) : null}
    </div>
  );

  const renderForecastForm = (row: FmEvent) => (
    <form
      className="flex flex-wrap gap-3 items-end"
      onSubmit={(e) => {
        e.preventDefault();
        void saveForecast(row);
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") setForecastId(null);
      }}
    >
      <p
        className="text-xs font-semibold w-full m-0"
        style={{ color: "var(--spark-text)" }}
      >
        Forecast · {row.name}
        <span
          className="font-normal ml-1.5"
          style={{ color: "var(--spark-text-meta)" }}
        >
          (blank = not forecast · Enter to save, Esc to close)
        </span>
      </p>
      {showsCans(row.activity) ? (
        <label className="text-xs space-y-1">
          <span
            className="block"
            style={{ color: "var(--spark-text-meta)" }}
          >
            Planned full cans
          </span>
          <input
            className="spark-input rounded-lg px-2.5 py-1.5 text-xs w-32"
            inputMode="numeric"
            value={forecastDraft.cans}
            onChange={(e) =>
              setForecastDraft({
                ...forecastDraft,
                cans: e.target.value,
              })
            }
          />
        </label>
      ) : null}
      {showsPours(row.activity) ? (
        <label className="text-xs space-y-1">
          <span
            className="block"
            style={{ color: "var(--spark-text-meta)" }}
          >
            Planned 4oz pours
          </span>
          <input
            className="spark-input rounded-lg px-2.5 py-1.5 text-xs w-32"
            inputMode="numeric"
            value={forecastDraft.pours}
            onChange={(e) =>
              setForecastDraft({
                ...forecastDraft,
                pours: e.target.value,
              })
            }
          />
        </label>
      ) : null}
      <label className="text-xs space-y-1">
        <span
          className="block"
          style={{ color: "var(--spark-text-meta)" }}
        >
          Planned emails
        </span>
        <input
          className="spark-input rounded-lg px-2.5 py-1.5 text-xs w-32"
          inputMode="numeric"
          value={forecastDraft.emails}
          onChange={(e) =>
            setForecastDraft({
              ...forecastDraft,
              emails: e.target.value,
            })
          }
        />
      </label>
      {showsDays(row.activity) ? (
        <div className="pb-1.5">
          <InkSwitch
            checked={forecastDraft.setupDay}
            onChange={(next) =>
              setForecastDraft({
                ...forecastDraft,
                setupDay: next,
              })
            }
            label={
              <span
                className="text-xs"
                style={{ color: "var(--spark-text-secondary)" }}
              >
                Setup / load-in day (doesn't count as an event day)
              </span>
            }
          />
        </div>
      ) : null}
      <div className="flex items-center gap-2 ml-auto">
        <button type="submit" className="spark-btn-primary">
          Save forecast
        </button>
        <button
          type="button"
          className="spark-btn-ghost"
          onClick={() => setForecastId(null)}
        >
          Cancel
        </button>
      </div>
    </form>
  );

  const renderLogForm = (row: FmEvent) => (
    <form
      className="flex flex-wrap gap-3 items-end"
      onSubmit={(e) => {
        e.preventDefault();
        void logEvent(row);
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") setLoggingId(null);
      }}
    >
      <p
        className="text-xs font-semibold w-full m-0"
        style={{ color: "var(--spark-text)" }}
      >
        Log results · {row.name}
        <span
          className="font-normal ml-1.5"
          style={{ color: "var(--spark-text-meta)" }}
        >
          (Enter to save, Esc to close)
        </span>
      </p>
      {showsCans(row.activity) ? (
        <label className="text-xs space-y-1">
          <span
            className="block"
            style={{ color: "var(--spark-text-meta)" }}
          >
            Cans logged
          </span>
          <input
            className="spark-input rounded-lg px-2.5 py-1.5 text-xs w-32"
            inputMode="numeric"
            placeholder="Cans logged"
            value={logDraft.cans}
            onChange={(e) =>
              setLogDraft({ ...logDraft, cans: e.target.value })
            }
          />
        </label>
      ) : null}
      {showsPours(row.activity) ? (
        <label className="text-xs space-y-1">
          <span
            className="block"
            style={{ color: "var(--spark-text-meta)" }}
          >
            Pours logged
          </span>
          <input
            className="spark-input rounded-lg px-2.5 py-1.5 text-xs w-32"
            inputMode="numeric"
            placeholder="Pours logged"
            value={logDraft.pours}
            onChange={(e) =>
              setLogDraft({
                ...logDraft,
                pours: e.target.value,
              })
            }
          />
        </label>
      ) : null}
      {row.activity === "product_seeding" ? (
        <label className="text-xs space-y-1">
          <span
            className="block"
            style={{ color: "var(--spark-text-meta)" }}
          >
            Cases seeded
          </span>
          <input
            className="spark-input rounded-lg px-2.5 py-1.5 text-xs w-32"
            inputMode="numeric"
            placeholder="Cases seeded"
            value={logDraft.cases}
            onChange={(e) =>
              setLogDraft({
                ...logDraft,
                cases: e.target.value,
              })
            }
          />
        </label>
      ) : null}
      {showsDays(row.activity) ? (
        <label className="text-xs space-y-1">
          <span
            className="block"
            style={{ color: "var(--spark-text-meta)" }}
          >
            Days logged
          </span>
          <input
            className="spark-input rounded-lg px-2.5 py-1.5 text-xs w-28"
            inputMode="numeric"
            placeholder="Days logged"
            value={logDraft.days}
            onChange={(e) =>
              setLogDraft({ ...logDraft, days: e.target.value })
            }
          />
        </label>
      ) : null}
      <label className="text-xs space-y-1">
        <span
          className="block"
          style={{ color: "var(--spark-text-meta)" }}
        >
          Emails logged
        </span>
        <input
          className="spark-input rounded-lg px-2.5 py-1.5 text-xs w-32"
          inputMode="numeric"
          placeholder="Emails logged"
          value={logDraft.emails}
          onChange={(e) =>
            setLogDraft({ ...logDraft, emails: e.target.value })
          }
        />
      </label>
      <div className="flex items-center gap-2 ml-auto">
        <button type="submit" className="spark-btn-primary">
          {row.activity === "retail_support" ||
          row.activity === "sales_support"
            ? "Save / mark done"
            : "Save logged"}
        </button>
        <button
          type="button"
          className="spark-btn-ghost"
          onClick={() => setLoggingId(null)}
        >
          Cancel
        </button>
      </div>
    </form>
  );

  return (
    <Layout>
      <div className="space-y-5 w-full spark-fade-in">
        {!isClient ? (
          <SparkHubTabs
            tabs={requestsHubTabsFor(
              isTorchTenant(tenantSlug, tenantMeta?.requestUrlName),
            )}
            ariaLabel="Requests sections"
          />
        ) : null}
        <SparkPageHeader
          eyebrow="Torch THC · Plans"
          title="Plans"
          infoTip="Filter by market, RMM, or month and push rows to Ignite to execute. Retail sampling stays on Master Tracker."
          action={
            <SparkIllustration
              kind={activeChannelIllustration}
              size="xs"
              className="hidden sm:block shrink-0"
            />
          }
        />
        <ProgramSwitch active="field" />

        <ActivationPlansPipelineCard tenantId={tenantId} />

        {!isClient ? (
          <Suspense fallback={null}>
            <LazyJobBoardPanel tenantId={tenantId} />
          </Suspense>
        ) : null}

        {board && !board.available ? (
          <p className="spark-support">
            Plans (field marketing) is the Torch THC program. Switch to that brand.
          </p>
        ) : null}

        {error ? (
          <p className="text-sm font-medium" role="alert" style={{ color: DANGER_INK }}>
            {error}
          </p>
        ) : null}
        {notice ? (
          <p className="text-sm font-medium text-spark-ok-ink">
            {notice}
          </p>
        ) : null}

        {/* 2-row Linear command bar */}
        <section
          data-testid="field-command-bar"
          aria-label="Field marketing filters and actions"
          className="spark-card p-3 space-y-2.5"
        >
          {/* Row 1: View, scope selectors, search, export, primary CTA */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <LeafTabs
                size="sm"
                ariaLabel="Plan view"
                value={view}
                onChange={(next) => {
                  setView(next);
                  if (next === "calendar" && !month) setMonth(currentMonthKey());
                }}
                options={PLAN_VIEW_OPTIONS}
              />
              <select
                aria-label="Filter by month"
                className={FILTER_SELECT_CLASS}
                value={month}
                onChange={(e) => setMonth(e.target.value)}
              >
                <option value="">All months</option>
                {Array.from({ length: 18 }, (_, i) => {
                  const cursor = new Date();
                  cursor.setDate(1);
                  cursor.setMonth(cursor.getMonth() - 6 + i);
                  const key = `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, "0")}`;
                  const label = cursor.toLocaleDateString(undefined, {
                    month: "short",
                    year: "numeric",
                  });
                  return (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  );
                })}
              </select>
              <select
                aria-label="Filter by market"
                className={FILTER_SELECT_CLASS}
                value={marketFilter}
                onChange={(e) => setMarketFilter(e.target.value)}
              >
                <option value="">All markets</option>
                {managers.map((manager) => (
                  <option key={manager.market} value={manager.market}>
                    {manager.marketLabel}
                  </option>
                ))}
              </select>
              <select
                aria-label="Filter by tactic"
                className={FILTER_SELECT_CLASS}
                value={tactic}
                onChange={(e) => setTactic(e.target.value)}
              >
                {TACTICS.map((row) => (
                  <option key={row.id || "all"} value={row.id}>
                    {row.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                type="search"
                data-testid="field-plan-search-input"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search venue, RMM, SKU, or REQ-…"
                aria-label="Search field marketing plans"
                className={`${FILTER_INPUT_CLASS} w-48 sm:w-56`}
              />
              <button
                type="button"
                className="spark-btn-ghost !px-2.5 !py-1.5 !text-xs inline-flex items-center gap-1.5"
                data-testid="field-plan-copy-brief-btn"
                disabled={loading || visibleEvents.length === 0}
                onClick={() => void copyRmmBrief()}
                title="Copy a plain-text summary of visible scorecard totals and priority plan follow-ups"
              >
                <Copy size={12.5} strokeWidth={1.75} aria-hidden="true" />
                <span>{briefCopied ? "Copied brief" : "Copy RMM Brief"}</span>
              </button>
              <div
                className="relative"
                onClick={(e) => e.stopPropagation()}
              >
                <button
                  type="button"
                  className="spark-btn-ghost !px-2.5 !py-1.5 !text-xs inline-flex items-center gap-1.5"
                  aria-expanded={exportMenuOpen}
                  aria-haspopup="menu"
                  onClick={() => {
                    setOpenActionMenuId(null);
                    setExportMenuOpen((prev) => !prev);
                  }}
                >
                  <Download size={12.5} strokeWidth={1.75} aria-hidden="true" />
                  <span>{exporting ? "Exporting…" : "Export"}</span>
                </button>
                {exportMenuOpen ? (
                  <div
                    role="menu"
                    className="absolute right-0 top-full mt-1.5 w-56 rounded-xl p-3 z-30 space-y-2.5 shadow-lg bg-spark-surface border border-spark-border"
                  >
                    <label className="block space-y-1">
                      <span className="label-mini block text-spark-meta">
                        Export range
                      </span>
                      <select
                        className={`${FILTER_SELECT_CLASS} w-full`}
                        value={exportQuarter}
                        onChange={(e) => setExportQuarter(e.target.value)}
                        aria-label="Export range"
                      >
                        <option value="">
                          {month ? "Selected month" : "All dates"}
                        </option>
                        {[0, 1].flatMap((offset) => {
                          const year = new Date().getFullYear() + offset;
                          return [1, 2, 3, 4].map((q) => (
                            <option key={`${year}-Q${q}`} value={`${year}-Q${q}`}>
                              {year} Q{q}
                            </option>
                          ));
                        })}
                      </select>
                    </label>
                    <button
                      type="button"
                      role="menuitem"
                      className="spark-btn-primary w-full !py-1.5 !text-xs"
                      disabled={exporting}
                      onClick={() => {
                        setExportMenuOpen(false);
                        void exportPlan();
                      }}
                    >
                      <Download size={12.5} strokeWidth={1.75} aria-hidden="true" />
                      <span>{exporting ? "Exporting…" : "Download CSV"}</span>
                    </button>
                  </div>
                ) : null}
              </div>
              <CanEdit>
              <button
                type="button"
                className="spark-btn-primary !px-3 !py-1.5 !text-xs"
                onClick={openNewForm}
              >
                {showPlanForm && !editingId ? "Close form" : "+ Add to plan"}
              </button>
              </CanEdit>
            </div>
          </div>

          {/* Row 2: Status quick-filters + live summary / RMM contact */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-spark-hairline">
            <div className="flex flex-wrap items-center gap-2">
              <LeafTabs
                size="sm"
                ariaLabel="Plan status filter"
                className="flex-wrap"
                value={statusFilter}
                onChange={setStatusFilter}
                options={statusFilterOptions}
              />
              {hasLocalFilter || marketFilter || tactic || month ? (
                <button
                  type="button"
                  className="spark-btn-ghost !px-2.5 !py-1 !text-xs"
                  onClick={() => {
                    setSearchQuery("");
                    setStatusFilter("all");
                    setMarketFilter("");
                    setTactic("");
                    setMonth("");
                  }}
                >
                  Reset
                </button>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs text-spark-meta">
              <span className="font-medium tab-num">
                {loading ? "Loading…" : summaryLine}
              </span>
              {activeManager ? (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-spark-secondary">
                    {activeManager.email || activeManager.phone ? "RMM" : "Market"}{" "}
                    <span className="font-medium text-spark-text">{activeManager.name}</span>
                    {activeManager.email ? (
                      <>
                        {" "}
                        <a
                          href={`mailto:${activeManager.email}`}
                          className="underline underline-offset-2 text-spark-text"
                        >
                          {activeManager.email}
                        </a>
                      </>
                    ) : null}
                  </span>
                </>
              ) : null}
            </div>
          </div>
        </section>

        {showPlanForm ? (
          <div ref={formRef}>
            <Suspense
              fallback={
                <div className="spark-card p-6 text-xs text-spark-meta">
                  Loading plan editor…
                </div>
              }
            >
              <LazyFieldMarketingPlanForm
                form={form}
                onChange={setForm}
                managers={managers}
                skuOptions={skuOptions}
                editing={Boolean(editingId)}
                saving={saving}
                error={formError}
                onSave={(submit) => void save(submit)}
                onCancel={closeForm}
              />
            </Suspense>
          </div>
        ) : null}

        {kpis.length > 0 ? (
          <div className="space-y-2">
            <section
              data-testid="field-kpi-band"
              className="spark-kpi-band"
              aria-label="Field marketing scorecard"
            >
              <div className="grid sm:grid-cols-2 xl:grid-cols-5 gap-px bg-spark-hairline">
                {kpis.map((kpi) => (
                  <ScorecardKpiCard
                    key={kpi.key}
                    kpi={kpi}
                    showTarget={Boolean(month) && !tactic}
                    className="p-4 flex flex-col justify-between bg-spark-surface"
                  />
                ))}
              </div>
            </section>
            <details className="text-xs text-spark-meta">
              <summary className="cursor-pointer select-none inline-flex items-center gap-1.5 font-medium hover:underline underline-offset-2">
                How scorecard numbers work
              </summary>
              <p className="mt-2 rounded-lg px-3.5 py-2.5 leading-relaxed max-w-4xl bg-spark-surface-2 border border-spark-hairline text-spark-secondary">
                Big number is the actual for the current filter
                {marketFilter ? " and market" : ""}
                {tactic ? " and tactic" : ""}: a plan's logged result, else the
                approved recaps attached to it. It stays a dash until one of those
                comes in.
                {month && !tactic
                  ? " Targets are the monthly scorecard for the selected month."
                  : tactic
                    ? " One tactic isn't scored against the whole monthly target."
                    : " All months isn't scored against one month's targets (1,152 cans / 3,456 pours / …)."}{" "}
                Planned is the plan forecast (blank = not forecast). Full cans and
                4oz pours come from each recap's own counts. Cans are never
                converted into pours. Setup / load-in plans aren't event days.
                Deleted plans never count.
              </p>
            </details>
          </div>
        ) : null}

        {view === "calendar" ? (
          <Suspense
            fallback={
              <div className="spark-card p-8 text-center text-xs text-spark-meta">
                Loading calendar view…
              </div>
            }
          >
            <LazyFieldMarketingCalendar
              month={month || currentMonthKey()}
              events={visibleEvents}
              onMonth={setMonth}
            />
          </Suspense>
        ) : (
        <section className="spark-card overflow-hidden">
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="text-left text-xs font-semibold uppercase tracking-[0.08em] bg-spark-surface-2 border-b border-spark-border text-spark-meta">
                  <th className="px-3.5 py-2.5 w-10">
                    <CanEdit>
                    <input
                      type="checkbox"
                      className="h-3.5 w-3.5 rounded cursor-pointer align-middle"
                      style={{ accentColor: "var(--spark-lime)" }}
                      checked={
                        draftRows.length > 0 &&
                        selectedDraftIds.length === draftRows.length
                      }
                      onChange={toggleAllDrafts}
                      aria-label="Select all drafts"
                    />
                    </CanEdit>
                  </th>
                  <th className="px-3 py-2.5" aria-sort={ariaSortFor("date")}>
                    <button
                      type="button"
                      className="inline-flex items-center gap-0.5 uppercase tracking-[0.08em] font-semibold cursor-pointer hover:underline bg-transparent border-0 p-0 text-inherit"
                      onClick={() => toggleSort("date")}
                    >
                      Date{sortArrow("date")}
                    </button>
                  </th>
                  <th className="px-3 py-2.5" aria-sort={ariaSortFor("market")}>
                    <button
                      type="button"
                      className="inline-flex items-center gap-0.5 uppercase tracking-[0.08em] font-semibold cursor-pointer hover:underline bg-transparent border-0 p-0 text-inherit"
                      onClick={() => toggleSort("market")}
                    >
                      Market{sortArrow("market")}
                    </button>
                  </th>
                  <th
                    className="px-3 py-2.5 hidden 2xl:table-cell"
                    aria-sort={ariaSortFor("rmm")}
                  >
                    <button
                      type="button"
                      className="inline-flex items-center gap-0.5 uppercase tracking-[0.08em] font-semibold cursor-pointer hover:underline bg-transparent border-0 p-0 text-inherit"
                      onClick={() => toggleSort("rmm")}
                    >
                      RMM{sortArrow("rmm")}
                    </button>
                  </th>
                  <th className="px-3 py-2.5" aria-sort={ariaSortFor("activity")}>
                    <button
                      type="button"
                      className="inline-flex items-center gap-0.5 uppercase tracking-[0.08em] font-semibold cursor-pointer hover:underline bg-transparent border-0 p-0 text-inherit"
                      onClick={() => toggleSort("activity")}
                    >
                      Activity{sortArrow("activity")}
                    </button>
                  </th>
                  <th className="px-3 py-2.5" aria-sort={ariaSortFor("name")}>
                    <button
                      type="button"
                      className="inline-flex items-center gap-0.5 uppercase tracking-[0.08em] font-semibold cursor-pointer hover:underline bg-transparent border-0 p-0 text-inherit"
                      onClick={() => toggleSort("name")}
                    >
                      Name{sortArrow("name")}
                    </button>
                  </th>
                  <th
                    className="px-2.5 py-2.5 text-right"
                    aria-sort={ariaSortFor("days")}
                  >
                    <button
                      type="button"
                      className="inline-flex items-center justify-end gap-0.5 uppercase tracking-[0.08em] font-semibold cursor-pointer hover:underline bg-transparent border-0 p-0 text-inherit"
                      onClick={() => toggleSort("days")}
                    >
                      Days{sortArrow("days")}
                    </button>
                  </th>
                  <th
                    className="px-2.5 py-2.5 text-right"
                    aria-sort={ariaSortFor("cans")}
                  >
                    <button
                      type="button"
                      className="inline-flex items-center justify-end gap-0.5 uppercase tracking-[0.08em] font-semibold cursor-pointer hover:underline bg-transparent border-0 p-0 text-inherit"
                      onClick={() => toggleSort("cans")}
                    >
                      Cans{sortArrow("cans")}
                    </button>
                  </th>
                  <th
                    className="px-2.5 py-2.5 text-right"
                    aria-sort={ariaSortFor("pours")}
                  >
                    <button
                      type="button"
                      className="inline-flex items-center justify-end gap-0.5 uppercase tracking-[0.08em] font-semibold cursor-pointer hover:underline bg-transparent border-0 p-0 text-inherit"
                      onClick={() => toggleSort("pours")}
                    >
                      Pours{sortArrow("pours")}
                    </button>
                  </th>
                  <th
                    className="px-2.5 py-2.5 text-right"
                    aria-sort={ariaSortFor("cases")}
                  >
                    <button
                      type="button"
                      className="inline-flex items-center justify-end gap-0.5 uppercase tracking-[0.08em] font-semibold cursor-pointer hover:underline bg-transparent border-0 p-0 text-inherit"
                      onClick={() => toggleSort("cases")}
                    >
                      Cases{sortArrow("cases")}
                    </button>
                  </th>
                  <th
                    className="px-2.5 py-2.5 text-right"
                    aria-sort={ariaSortFor("emails")}
                  >
                    <button
                      type="button"
                      className="inline-flex items-center justify-end gap-0.5 uppercase tracking-[0.08em] font-semibold cursor-pointer hover:underline bg-transparent border-0 p-0 text-inherit"
                      onClick={() => toggleSort("emails")}
                    >
                      Emails{sortArrow("emails")}
                    </button>
                  </th>
                  <th className="px-3 py-2.5" aria-sort={ariaSortFor("status")}>
                    <button
                      type="button"
                      className="inline-flex items-center gap-0.5 uppercase tracking-[0.08em] font-semibold cursor-pointer hover:underline bg-transparent border-0 p-0 text-inherit"
                      onClick={() => toggleSort("status")}
                    >
                      Status{sortArrow("status")}
                    </button>
                  </th>
                  <th className="px-3 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {visibleEvents.length === 0 && !loading ? (
                  <tr>
                    <td colSpan={13} className="p-4">
                      {renderListEmptyState()}
                    </td>
                  </tr>
                ) : null}
                {sortedVisibleEvents.map((row, rowIndex) => {
                  const isDraft = row.status !== "submitted";
                  const booked = isBooked(row);
                  const metrics = effectiveFieldPlanMetrics(row);
                  const cansVal = metrics.cans;
                  const poursVal = metrics.pours;
                  const casesVal = metrics.cases;
                  const emailsVal = metrics.emails;
                  const badgeText = resultsBadge(
                    row.resultsCounted,
                    isClient ? 0 : row.resultsPending,
                  );
                  const isForecastOpen = forecastId === row.id;
                  const isLogOpen = loggingId === row.id;
                  const isMenuOpen = openActionMenuId === row.id;
                  const flipMenuUp =
                    sortedVisibleEvents.length >= 2 &&
                    rowIndex >= sortedVisibleEvents.length - 2;
                  return (
                    <Fragment key={row.id}>
                    <tr
                      className="spark-row-hover transition-colors"
                      style={{
                        borderBottom:
                          isForecastOpen || isLogOpen
                            ? "none"
                            : "1px solid var(--spark-hairline)",
                        boxShadow: row.setupDay
                          ? `inset 3px 0 0 ${ORANGE}`
                          : undefined,
                      }}
                    >
                      <td className="px-3.5 py-3 align-top">
                        {isDraft ? (
                          <CanEdit>
                          <input
                            type="checkbox"
                            className="h-3.5 w-3.5 rounded mt-0.5 cursor-pointer"
                            style={{ accentColor: "var(--spark-lime)" }}
                            checked={selected.has(row.id)}
                            onChange={() => toggleRow(row.id)}
                            aria-label={`Select ${row.name}`}
                          />
                          </CanEdit>
                        ) : null}
                      </td>
                      <td className="px-3 py-3 align-top whitespace-nowrap tabular-nums">
                        <span
                          className="block text-[13px] font-semibold leading-snug"
                          style={{ color: "var(--spark-text)" }}
                        >
                          {fmtDay(row.startsOn)}
                        </span>
                        {row.supportTimes ? (
                          <span
                            className="block mt-0.5 text-xs"
                            style={{ color: "var(--spark-text-meta)" }}
                          >
                            {row.supportTimes}
                          </span>
                        ) : null}
                      </td>
                      <td
                        className="px-3 py-3 align-top whitespace-nowrap text-[13px] font-medium"
                        style={{ color: "var(--spark-text)" }}
                      >
                        {row.marketLabel}
                      </td>
                      <td
                        className="px-3 py-3 align-top whitespace-nowrap text-[13px] hidden 2xl:table-cell"
                        style={{ color: "var(--spark-text-secondary)" }}
                      >
                        {row.managerName}
                      </td>
                      <td className="px-3 py-3 align-top min-w-[185px] max-w-[260px]">
                        <span
                          className="block text-[13px] font-medium leading-snug"
                          style={{ color: "var(--spark-text)" }}
                          title={row.activityLabel}
                        >
                          {row.activityLabel}
                        </span>
                        {row.setupDay ? (
                          <span
                            className="block mt-0.5 text-xs font-medium"
                            style={{ color: DANGER_INK }}
                          >
                            Setup / load-in · not an event day
                          </span>
                        ) : null}
                        {row.supportLabel ? (
                          <span
                            className="block mt-0.5 text-xs truncate"
                            style={{ color: "var(--spark-text-meta)" }}
                          >
                            {row.supportOther
                              ? `${row.supportLabel}: ${row.supportOther}`
                              : row.supportLabel}
                          </span>
                        ) : null}
                        {row.samplingLabel ? (
                          <span
                            className="block mt-0.5 text-xs"
                            style={{ color: "var(--spark-text-meta)" }}
                          >
                            {row.samplingLabel}
                          </span>
                        ) : null}
                        {row.skuNames?.length ? (
                          <span
                            className="block mt-0.5 text-xs truncate"
                            style={{ color: "var(--spark-text-meta)" }}
                            title={row.skuNames.join(", ")}
                          >
                            {row.skuNames.join(", ")}
                          </span>
                        ) : null}
                      </td>
                      <td className="px-3 py-3 align-top min-w-[200px] max-w-[320px]">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className="text-[13px] font-semibold leading-snug"
                            style={{ color: "var(--spark-text)" }}
                            title={row.name}
                          >
                            {row.name}
                          </span>
                          {isPreviewRecord(row.notes) ? <PreviewDataBadge /> : null}
                        </div>
                        {row.address ? (
                          <span
                            className="block mt-0.5 text-xs truncate"
                            style={{ color: "var(--spark-text-meta)" }}
                            title={row.address}
                          >
                            {row.address}
                          </span>
                        ) : !isDraft && booksWithIgnite(row) ? (
                          <span
                            className="block mt-0.5 text-xs font-medium"
                            style={{ color: DANGER_INK }}
                          >
                            Needs address
                          </span>
                        ) : null}
                        {isDraft && booksWithIgnite(row) ? (
                          <div className="mt-1">
                            <BookingReadinessBadge row={row} />
                          </div>
                        ) : null}
                      </td>
                      <td className="px-2.5 py-3 align-top text-right tabular-nums text-[13px] whitespace-nowrap">
                        {!showsDays(row.activity) ? (
                          <span style={{ color: "var(--spark-faint)" }}>—</span>
                        ) : row.setupDay ? (
                          <span
                            className="inline-block px-1.5 py-0.5 rounded text-xs font-semibold"
                            style={{
                              color: "var(--spark-warn-badge-ink)",
                              background: "var(--spark-warn-badge-bg)",
                            }}
                          >
                            Setup
                          </span>
                        ) : (
                          <span
                            className="font-semibold"
                            style={{ color: "var(--spark-text)" }}
                          >
                            {row.days}
                          </span>
                        )}
                      </td>
                      <td
                        className={`px-2.5 py-3 align-top text-right tabular-nums text-[13px] whitespace-nowrap ${cansVal != null ? "font-semibold" : ""}`}
                        style={{
                          color: cansVal != null ? "var(--spark-text)" : "var(--spark-faint)",
                        }}
                      >
                        {fmtNum(cansVal)}
                      </td>
                      <td
                        className={`px-2.5 py-3 align-top text-right tabular-nums text-[13px] whitespace-nowrap ${poursVal != null ? "font-semibold" : ""}`}
                        style={{
                          color: poursVal != null ? "var(--spark-text)" : "var(--spark-faint)",
                        }}
                      >
                        {fmtNum(poursVal)}
                      </td>
                      <td
                        className={`px-2.5 py-3 align-top text-right tabular-nums text-[13px] whitespace-nowrap ${casesVal != null ? "font-semibold" : ""}`}
                        style={{
                          color: casesVal != null ? "var(--spark-text)" : "var(--spark-faint)",
                        }}
                      >
                        {fmtNum(casesVal)}
                      </td>
                      <td
                        className={`px-2.5 py-3 align-top text-right tabular-nums text-[13px] whitespace-nowrap ${emailsVal != null ? "font-semibold" : ""}`}
                        style={{
                          color: emailsVal != null ? "var(--spark-text)" : "var(--spark-faint)",
                        }}
                      >
                        {fmtNum(emailsVal)}
                      </td>
                      <td className="px-3 py-3 align-top whitespace-nowrap">
                        {renderRowStatusBadges(row, booked, badgeText)}
                      </td>
                      <td className="px-3 py-3 align-top text-right whitespace-nowrap">
                        <CanEdit>
                        <div className="inline-flex items-center justify-end gap-1.5 whitespace-nowrap relative">
                          {row.canBook ? (
                            <button
                              type="button"
                              className="spark-btn-ghost !px-2.5 !py-1 !text-xs font-medium"
                              disabled={submitting}
                              onClick={() => void pushToIgnite([row.id])}
                              title={
                                booksWithIgnite(row)
                                  ? "Book as Event Activation on the tracker"
                                  : "Confirm on the plan (no Ignite request for this tactic)"
                              }
                            >
                              {booksWithIgnite(row)
                                ? row.requestCancelled
                                  ? "Book again"
                                  : "Book Ignite"
                                : "Confirm"}
                            </button>
                          ) : (
                            <button
                              type="button"
                              className="spark-btn-ghost !px-2.5 !py-1 !text-xs font-medium"
                              aria-expanded={isLogOpen}
                              style={
                                isLogOpen
                                  ? {
                                      background: "var(--spark-surface-2)",
                                      borderColor: "var(--spark-text)",
                                    }
                                  : undefined
                              }
                              onClick={() => openLogEditor(row)}
                            >
                              Log
                            </button>
                          )}
                          <div
                            className="relative inline-block"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              className="spark-btn-ghost !px-2 !py-1 !text-xs inline-flex items-center justify-center"
                              aria-label={`More actions for ${row.name}`}
                              aria-expanded={isMenuOpen}
                              onClick={() => {
                                setExportMenuOpen(false);
                                setOpenActionMenuId((cur) =>
                                  cur === row.id ? null : row.id,
                                );
                              }}
                            >
                              <MoreHorizontal size={14} strokeWidth={1.75} aria-hidden="true" />
                            </button>
                            {isMenuOpen ? (
                              <div
                                role="menu"
                                className={`absolute right-0 ${flipMenuUp ? "bottom-full mb-1" : "top-full mt-1"} w-44 rounded-lg py-1 z-30 text-left shadow-lg bg-spark-surface border border-spark-border`}
                              >
                                {booked ? (
                                  <button
                                    type="button"
                                    role="menuitem"
                                    className="w-full px-3 py-1.5 text-xs text-left text-spark-text spark-row-hover cursor-pointer bg-transparent border-0"
                                    onClick={() => {
                                      setOpenActionMenuId(null);
                                      openForecast(row);
                                    }}
                                  >
                                    {isForecastOpen ? "Close forecast" : "Forecast"}
                                  </button>
                                ) : null}
                                {row.canBook ? (
                                  <button
                                    type="button"
                                    role="menuitem"
                                    className="w-full px-3 py-1.5 text-xs text-left text-spark-text spark-row-hover cursor-pointer bg-transparent border-0"
                                    onClick={() => {
                                      setOpenActionMenuId(null);
                                      openLogEditor(row);
                                    }}
                                  >
                                    {isLogOpen ? "Close log" : "Log results"}
                                  </button>
                                ) : null}
                                <button
                                  type="button"
                                  role="menuitem"
                                  className="w-full px-3 py-1.5 text-xs text-left text-spark-text spark-row-hover cursor-pointer bg-transparent border-0"
                                  onClick={() => {
                                    setOpenActionMenuId(null);
                                    openEdit(row);
                                  }}
                                >
                                  Edit details
                                </button>
                                {row.canBook && booksWithIgnite(row) ? (
                                  <a
                                    role="menuitem"
                                    className="flex items-center justify-between w-full px-3 py-1.5 text-xs text-left text-spark-text no-underline spark-row-hover"
                                    href={requestFormHref(row)}
                                    onClick={() => setOpenActionMenuId(null)}
                                  >
                                    <span>Open full form</span>
                                    <ExternalLink size={11.5} strokeWidth={1.75} aria-hidden="true" />
                                  </a>
                                ) : null}
                                <div className="my-1 border-t border-spark-hairline" />
                                <button
                                  type="button"
                                  role="menuitem"
                                  className="w-full px-3 py-1.5 text-xs text-left font-medium spark-row-hover cursor-pointer bg-transparent border-0"
                                  style={{ color: DANGER_INK }}
                                  disabled={deleting}
                                  onClick={() => {
                                    setOpenActionMenuId(null);
                                    setConfirmRow(row);
                                  }}
                                  aria-label={`Delete ${row.name}`}
                                >
                                  Delete plan
                                </button>
                              </div>
                            ) : null}
                          </div>
                        </div>
                        </CanEdit>
                      </td>
                    </tr>
                    {isForecastOpen ? (
                      <tr
                        data-testid="field-plan-inline-editor"
                        style={{
                          background: "var(--spark-surface-2)",
                          borderBottom: "1px solid var(--spark-border)",
                        }}
                      >
                        <td colSpan={13} className="px-4 py-3">
                          {renderForecastForm(row)}
                        </td>
                      </tr>
                    ) : null}
                    {isLogOpen ? (
                      <tr
                        data-testid="field-plan-inline-editor"
                        style={{
                          background: "var(--spark-surface-2)",
                          borderBottom: "1px solid var(--spark-border)",
                        }}
                      >
                        <td colSpan={13} className="px-4 py-3">
                          {renderLogForm(row)}
                        </td>
                      </tr>
                    ) : null}
                    </Fragment>
                  );
                })}
              </tbody>
              {sortedVisibleEvents.length > 0 ? (
                <tfoot
                  className="sticky bottom-0 z-[2]"
                  style={{
                    background: "var(--spark-surface-2)",
                    borderTop: "2px solid var(--spark-border)",
                  }}
                >
                  <tr className="text-[12px] font-semibold">
                    <td className="px-3.5 py-2.5" />
                    <td
                      className="px-3 py-2.5 whitespace-nowrap"
                      style={{ color: "var(--spark-text)" }}
                    >
                      Filtered totals
                    </td>
                    <td
                      className="px-3 py-2.5 whitespace-nowrap tab-num font-normal"
                      style={{ color: "var(--spark-text-meta)" }}
                    >
                      {filteredTotals.rowCount}{" "}
                      {filteredTotals.rowCount === 1 ? "plan" : "plans"}
                    </td>
                    <td className="px-3 py-2.5 hidden 2xl:table-cell" />
                    <td
                      className="px-3 py-2.5 text-xs font-normal whitespace-nowrap"
                      style={{ color: "var(--spark-text-meta)" }}
                    >
                      {filteredTotals.bookedCount} booked · {filteredTotals.draftCount} draft
                    </td>
                    <td
                      className="px-3 py-2.5 text-xs font-normal whitespace-nowrap"
                      style={{ color: "var(--spark-text-meta)" }}
                    >
                      {filteredTotals.setupCount > 0
                        ? `${filteredTotals.setupCount} setup excl.`
                        : ""}
                    </td>
                    <td
                      className="px-2.5 py-2.5 text-right tab-num whitespace-nowrap"
                      style={{ color: "var(--spark-text)" }}
                    >
                      {filteredTotals.eventDays > 0
                        ? fmtNum(filteredTotals.eventDays)
                        : "—"}
                    </td>
                    <td
                      className="px-2.5 py-2.5 text-right tab-num whitespace-nowrap"
                      style={{ color: "var(--spark-text)" }}
                    >
                      {filteredTotals.cans > 0 ? fmtNum(filteredTotals.cans) : "—"}
                    </td>
                    <td
                      className="px-2.5 py-2.5 text-right tab-num whitespace-nowrap"
                      style={{ color: "var(--spark-text)" }}
                    >
                      {filteredTotals.pours > 0 ? fmtNum(filteredTotals.pours) : "—"}
                    </td>
                    <td
                      className="px-2.5 py-2.5 text-right tab-num whitespace-nowrap"
                      style={{ color: "var(--spark-text)" }}
                    >
                      {filteredTotals.cases > 0 ? fmtNum(filteredTotals.cases) : "—"}
                    </td>
                    <td
                      className="px-2.5 py-2.5 text-right tab-num whitespace-nowrap"
                      style={{ color: "var(--spark-text)" }}
                    >
                      {filteredTotals.emails > 0
                        ? fmtNum(filteredTotals.emails)
                        : "—"}
                    </td>
                    <td
                      className="px-3 py-2.5 text-xs font-normal whitespace-nowrap tab-num"
                      style={{ color: "var(--spark-text-meta)" }}
                    >
                      {filteredTotals.resultsCounted > 0
                        ? `${filteredTotals.resultsCounted} recaps in`
                        : ""}
                    </td>
                    <td className="px-3 py-2.5" />
                  </tr>
                </tfoot>
              ) : null}
            </table>
          </div>
          <div
            className="md:hidden divide-y divide-spark-hairline"
            data-testid="field-marketing-mobile-cards"
          >
            {visibleEvents.length === 0 && !loading ? (
              <div className="p-4">{renderListEmptyState()}</div>
            ) : null}
            {draftRows.length > 0 ? (
              <div className="px-3.5 py-2 bg-spark-surface-2 flex items-center justify-between text-xs text-spark-meta">
                <CanEdit>
                <label className="inline-flex items-center gap-2 cursor-pointer select-none font-medium text-spark-text">
                  <input
                    type="checkbox"
                    className="h-3.5 w-3.5 rounded cursor-pointer"
                    style={{ accentColor: "var(--spark-lime)" }}
                    checked={
                      draftRows.length > 0 &&
                      selectedDraftIds.length === draftRows.length
                    }
                    onChange={toggleAllDrafts}
                    aria-label="Select all drafts on mobile"
                  />
                  Select all drafts ({draftRows.length})
                </label>
                </CanEdit>
                {selectedDraftIds.length > 0 ? (
                  <span className="tab-num font-medium text-spark-text">
                    {selectedDraftIds.length} selected
                  </span>
                ) : null}
              </div>
            ) : null}
            {sortedVisibleEvents.map((row) => {
              const isDraft = row.status !== "submitted";
              const booked = isBooked(row);
              const metrics = effectiveFieldPlanMetrics(row);
              const cansVal = metrics.cans;
              const poursVal = metrics.pours;
              const casesVal = metrics.cases;
              const emailsVal = metrics.emails;
              const badgeText = resultsBadge(
                row.resultsCounted,
                isClient ? 0 : row.resultsPending,
              );
              const isForecastOpen = forecastId === row.id;
              const isLogOpen = loggingId === row.id;
              return (
                <div
                  key={row.id}
                  className="p-3.5 space-y-2.5"
                  style={{
                    boxShadow: row.setupDay
                      ? `inset 3px 0 0 ${ORANGE}`
                      : undefined,
                  }}
                >
                  {/* Top row: checkbox + date / market / tactic */}
                  <div className="flex items-start gap-2.5">
                    {isDraft ? (
                      <CanEdit>
                      <input
                        type="checkbox"
                        className="h-4 w-4 rounded mt-0.5 shrink-0 cursor-pointer"
                        style={{ accentColor: "var(--spark-lime)" }}
                        checked={selected.has(row.id)}
                        onChange={() => toggleRow(row.id)}
                        aria-label={`Select ${row.name} on mobile`}
                      />
                      </CanEdit>
                    ) : null}
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-spark-meta tabular-nums">
                        <span className="font-semibold text-spark-text">
                          {fmtDay(row.startsOn)}
                        </span>
                        {row.supportTimes ? (
                          <span>· {row.supportTimes}</span>
                        ) : null}
                        <span>· {row.marketLabel}</span>
                        <span>· {row.activityLabel}</span>
                        {row.setupDay ? (
                          <span
                            className="inline-block px-1.5 py-0.5 rounded text-xs font-semibold"
                            style={{
                              color: "var(--spark-warn-badge-ink)",
                              background: "var(--spark-warn-badge-bg)",
                            }}
                          >
                            Setup
                          </span>
                        ) : null}
                      </div>

                      <div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <p className="text-sm font-semibold leading-snug text-spark-text m-0">
                            {row.name}
                          </p>
                          {isPreviewRecord(row.notes) ? <PreviewDataBadge /> : null}
                        </div>
                        {row.address ? (
                          <p className="text-xs text-spark-meta mt-0.5 m-0">
                            {row.address}
                          </p>
                        ) : !isDraft && booksWithIgnite(row) ? (
                          <p
                            className="text-xs font-medium mt-0.5 m-0"
                            style={{ color: DANGER_INK }}
                          >
                            Needs address
                          </p>
                        ) : null}
                      </div>

                      {isDraft && booksWithIgnite(row) ? (
                        <div className="pt-0.5">
                          <BookingReadinessBadge row={row} />
                        </div>
                      ) : null}
                    </div>
                  </div>

                  {/* Planned/logged metric grid */}
                  <div className="grid grid-cols-4 gap-1.5 rounded-lg p-2 bg-spark-surface-2 border border-spark-hairline tabular-nums">
                    <div>
                      <span className="block text-xs uppercase tracking-[0.06em] text-spark-meta">
                        Cans
                      </span>
                      <span
                        className={`text-xs ${cansVal != null ? "font-semibold" : ""}`}
                        style={{
                          color:
                            cansVal != null
                              ? "var(--spark-text)"
                              : "var(--spark-faint)",
                        }}
                      >
                        {fmtNum(cansVal)}
                      </span>
                    </div>
                    <div>
                      <span className="block text-xs uppercase tracking-[0.06em] text-spark-meta">
                        Pours
                      </span>
                      <span
                        className={`text-xs ${poursVal != null ? "font-semibold" : ""}`}
                        style={{
                          color:
                            poursVal != null
                              ? "var(--spark-text)"
                              : "var(--spark-faint)",
                        }}
                      >
                        {fmtNum(poursVal)}
                      </span>
                    </div>
                    <div>
                      <span className="block text-xs uppercase tracking-[0.06em] text-spark-meta">
                        Cases
                      </span>
                      <span
                        className={`text-xs ${casesVal != null ? "font-semibold" : ""}`}
                        style={{
                          color:
                            casesVal != null
                              ? "var(--spark-text)"
                              : "var(--spark-faint)",
                        }}
                      >
                        {fmtNum(casesVal)}
                      </span>
                    </div>
                    <div>
                      <span className="block text-xs uppercase tracking-[0.06em] text-spark-meta">
                        Emails
                      </span>
                      <span
                        className={`text-xs ${emailsVal != null ? "font-semibold" : ""}`}
                        style={{
                          color:
                            emailsVal != null
                              ? "var(--spark-text)"
                              : "var(--spark-faint)",
                        }}
                      >
                        {fmtNum(emailsVal)}
                      </span>
                    </div>
                  </div>

                  {/* Status / recap results badges */}
                  {renderRowStatusBadges(row, booked, badgeText, true)}

                  {/* 1-tap action bar */}
                  <CanEdit>
                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                    {row.canBook ? (
                      <button
                        type="button"
                        className="spark-btn-primary !px-2.5 !py-1.5 !text-xs font-medium"
                        disabled={submitting}
                        onClick={() => void pushToIgnite([row.id])}
                        title={
                          booksWithIgnite(row)
                            ? "Book as Event Activation on the tracker"
                            : "Confirm on the plan (no Ignite request for this tactic)"
                        }
                      >
                        {booksWithIgnite(row)
                          ? row.requestCancelled
                            ? "Book again"
                            : "Book Ignite"
                          : "Confirm"}
                      </button>
                    ) : null}
                    <button
                      type="button"
                      className="spark-btn-ghost !px-2.5 !py-1.5 !text-xs font-medium"
                      aria-expanded={isLogOpen}
                      style={
                        isLogOpen
                          ? {
                              background: "var(--spark-surface-2)",
                              borderColor: "var(--spark-text)",
                            }
                          : undefined
                      }
                      onClick={() => openLogEditor(row)}
                    >
                      {isLogOpen ? "Close log" : "Log"}
                    </button>
                    <button
                      type="button"
                      className="spark-btn-ghost !px-2.5 !py-1.5 !text-xs font-medium"
                      onClick={() => openEdit(row)}
                    >
                      Edit
                    </button>
                    {booked ? (
                      <button
                        type="button"
                        className="spark-btn-ghost !px-2.5 !py-1.5 !text-xs font-medium"
                        aria-expanded={isForecastOpen}
                        onClick={() => openForecast(row)}
                      >
                        {isForecastOpen ? "Close forecast" : "Forecast"}
                      </button>
                    ) : null}
                    <button
                      type="button"
                      className="spark-btn-ghost !px-2 !py-1.5 !text-xs ml-auto inline-flex items-center justify-center"
                      style={{ color: DANGER_INK }}
                      disabled={deleting}
                      onClick={() => setConfirmRow(row)}
                      aria-label={`Delete ${row.name} on mobile`}
                    >
                      <Trash2 size={13.5} strokeWidth={1.75} aria-hidden="true" />
                    </button>
                  </div>
                  </CanEdit>

                  {isForecastOpen ? (
                    <div className="rounded-lg p-3 bg-spark-surface-2 border border-spark-border">
                      {renderForecastForm(row)}
                    </div>
                  ) : null}
                  {isLogOpen ? (
                    <div className="rounded-lg p-3 bg-spark-surface-2 border border-spark-border">
                      {renderLogForm(row)}
                    </div>
                  ) : null}
                </div>
              );
            })}
            {sortedVisibleEvents.length > 0 ? (
              <div className="px-3.5 py-2.5 bg-spark-surface-2 text-xs text-spark-meta flex flex-wrap items-center justify-between gap-2 tab-num">
                <span className="font-semibold text-spark-text">
                  Filtered totals · {filteredTotals.rowCount}{" "}
                  {filteredTotals.rowCount === 1 ? "plan" : "plans"}
                </span>
                <span>
                  {filteredTotals.bookedCount} booked · {filteredTotals.draftCount} draft
                  {filteredTotals.resultsCounted > 0
                    ? ` · ${filteredTotals.resultsCounted} recaps in`
                    : ""}
                </span>
              </div>
            ) : null}
          </div>
        </section>
        )}

        {board?.canRestore ? (
          <div className="space-y-2.5">
            <InkSwitch
              checked={showDeleted}
              onChange={setShowDeleted}
              label={
                <span
                  className="text-xs font-medium"
                  style={{ color: "var(--spark-text-secondary)" }}
                >
                  Show deleted plans (Ignite admins)
                </span>
              }
            />
            {showDeleted ? (
              <section className="spark-card overflow-hidden">
                <p
                  className="px-4 pt-3.5 pb-2 text-xs"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  Restoring brings the plan back. A request the delete cancelled stays
                  cancelled. Book the plan again if it's back on.
                </p>
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-sm">
                    <thead>
                      <tr
                        className="text-left text-xs font-semibold uppercase tracking-[0.08em]"
                        style={{
                          background: "var(--spark-surface-2)",
                          borderTop: "1px solid var(--spark-hairline)",
                          borderBottom: "1px solid var(--spark-border)",
                          color: "var(--spark-text-meta)",
                        }}
                      >
                        <th className="px-3.5 py-2.5">Date</th>
                        <th className="px-3 py-2.5">Market</th>
                        <th className="px-3 py-2.5">Name</th>
                        <th className="px-3 py-2.5">Deleted</th>
                        <th className="px-3 py-2.5">Request</th>
                        <th className="px-3 py-2.5 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {deletedEvents.length === 0 ? (
                        <tr>
                          <td
                            colSpan={6}
                            className="px-4 py-8 text-center text-sm"
                            style={{ color: "var(--spark-text-meta)" }}
                          >
                            No deleted plans for this filter.
                          </td>
                        </tr>
                      ) : null}
                      {deletedEvents.map((row) => (
                        <tr
                          key={row.id}
                          className="spark-row-hover"
                          style={{ borderBottom: "1px solid var(--spark-hairline)" }}
                        >
                          <td
                            className="px-3.5 py-2.5 whitespace-nowrap tabular-nums text-[13px] font-medium"
                            style={{ color: "var(--spark-text)" }}
                          >
                            {fmtDay(row.startsOn)}
                          </td>
                          <td
                            className="px-3 py-2.5 whitespace-nowrap text-[13px]"
                            style={{ color: "var(--spark-text)" }}
                          >
                            {row.marketLabel}
                          </td>
                          <td className="px-3 py-2.5 text-[13px]">
                            <span
                              className="block truncate max-w-[260px] font-medium"
                              style={{ color: "var(--spark-text)" }}
                            >
                              {row.name}
                            </span>
                            <span
                              className="block text-xs"
                              style={{ color: "var(--spark-text-meta)" }}
                            >
                              {row.activityLabel}
                            </span>
                          </td>
                          <td
                            className="px-3 py-2.5 text-xs whitespace-nowrap"
                            style={{ color: "var(--spark-text-secondary)" }}
                          >
                            {row.deletedAt ? new Date(row.deletedAt).toLocaleString() : ""}
                            {row.deletedByName ? ` · ${row.deletedByName}` : ""}
                          </td>
                          <td
                            className="px-3 py-2.5 text-xs whitespace-nowrap"
                            style={{ color: "var(--spark-text-secondary)" }}
                          >
                            {row.requestCode
                              ? row.deleteCancelledRequest
                                ? `${row.requestCode} cancelled`
                                : row.requestUuid
                                  ? `${row.requestCode} kept`
                                  : `${row.requestCode} cancelled`
                              : "—"}
                          </td>
                          <td className="px-3 py-2.5 text-right">
                            <CanEdit>
                            <button
                              type="button"
                              className="spark-btn-ghost !px-2.5 !py-1 !text-xs font-medium"
                              disabled={restoringId === row.id}
                              onClick={() => void restore(row.id)}
                            >
                              {restoringId === row.id ? "Restoring…" : "Restore"}
                            </button>
                            </CanEdit>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            ) : null}
          </div>
        ) : null}

        {!marketFilter && managers.length ? (
          <details className="text-sm">
            <summary className="cursor-pointer label-mini text-spark-meta mb-2 select-none">
              RMM directory
            </summary>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4 mt-2">
              {managers.map((manager) => (
                <div key={manager.market} className="spark-card p-3.5 space-y-0.5">
                  <p className="font-semibold text-sm text-spark-text">
                    {manager.marketLabel}
                  </p>
                  <p className="text-sm text-spark-secondary">
                    {manager.name}
                  </p>
                  {manager.phone ? (
                    <p className="text-xs text-spark-meta">
                      {manager.phone}
                    </p>
                  ) : null}
                  {manager.email ? (
                    <a
                      href={`mailto:${manager.email}`}
                      className="inline-block text-xs underline underline-offset-2 pt-0.5 text-spark-text"
                    >
                      {manager.email}
                    </a>
                  ) : null}
                </div>
              ))}
            </div>
          </details>
        ) : null}
      </div>

      {confirmRow && confirmCopy ? (
        <Suspense fallback={null}>
          <LazySparkConfirm
            tone="danger"
            kicker="Delete plan"
            title={confirmCopy.title}
            body={confirmCopy.body}
            confirmLabel={confirmCopy.confirmLabel}
            busy={deleting}
            onConfirm={() => void deleteRow(confirmRow)}
            onCancel={() => setConfirmRow(null)}
          />
        </Suspense>
      ) : null}
      {confirmBulk ? (
        <Suspense fallback={null}>
          <LazySparkConfirm
            tone="danger"
            kicker="Delete plans"
            title={`Delete ${selectedDraftIds.length} draft${selectedDraftIds.length === 1 ? "" : "s"}?`}
            body="Drafts aren't booked, so no request changes. They come off the board and out of the projected totals."
            confirmLabel={`Delete ${selectedDraftIds.length}`}
            busy={deleting}
            onConfirm={() => void deleteSelectedDrafts()}
            onCancel={() => setConfirmBulk(false)}
          />
        </Suspense>
      ) : null}
      {selectedDraftIds.length > 0 ? (
        <div
          className="spark-floating-bulk-bar flex flex-col items-center gap-1.5"
          role="region"
          aria-label="Bulk actions for selected field plans"
        >
          {selected.size > 0 && selectedBookingGapSummary.withGaps > 0 ? (
            <div
              data-testid="field-plan-readiness-summary"
              role="status"
              className="rounded-full shadow-md"
              style={{ background: "var(--spark-surface)" }}
            >
              <div
                className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium"
                style={{
                  color: "var(--spark-warn-badge-ink)",
                  background: "var(--spark-warn-bg)",
                  border: "1px solid var(--spark-warn-border)",
                }}
              >
                <AlertTriangle size={13} strokeWidth={1.75} aria-hidden="true" />
                <span className="tab-num">
                  {selectedBookingGapSummary.withGaps}{" "}
                  {selectedBookingGapSummary.withGaps === 1
                    ? "selected plan has"
                    : "selected plans have"}{" "}
                  booking gaps ({selectedBookingGapSummary.parts.join(", ")}) before batch booking
                </span>
              </div>
            </div>
          ) : null}
          <div className="spark-floating-bulk-pill">
            <span className="spark-floating-bulk-count tab-num">
              {selectedDraftIds.length} draft{selectedDraftIds.length === 1 ? "" : "s"} selected
            </span>
            <button
              type="button"
              onClick={() => setSelected(new Set())}
              disabled={submitting || deleting}
              aria-label="Clear selection"
              title="Clear selection"
              className="spark-floating-bulk-clear"
            >
              <X size={13} strokeWidth={1.75} aria-hidden="true" />
            </button>
            <span className="spark-floating-bulk-divider" aria-hidden="true" />
            <button
              type="button"
              disabled={deleting}
              onClick={() => setConfirmBulk(true)}
              className="spark-floating-bulk-danger"
            >
              <Trash2 size={13.5} strokeWidth={1.75} aria-hidden="true" />
              <span className="tab-num">Delete {selectedDraftIds.length}</span>
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => void pushToIgnite(selectedDraftIds)}
              className="spark-floating-bulk-primary"
            >
              <Send size={13.5} strokeWidth={1.75} aria-hidden="true" />
              <span className="tab-num">
                {submitting
                  ? "Booking…"
                  : `Book ${selectedDraftIds.length} with Ignite`}
              </span>
            </button>
          </div>
        </div>
      ) : null}
      {toast ? (
        <div
          className="spark-toast fixed bottom-[calc(4.5rem+env(safe-area-inset-bottom,0px))] md:bottom-6 left-1/2 -translate-x-1/2 z-40 px-4 py-3 flex items-center gap-3 max-w-[min(92vw,520px)]"
          role="status"
        >
          <p className="text-sm">{toast.message}</p>
          {toast.undoId ? (
            <button
              type="button"
              className="spark-btn-ghost !px-2.5 !py-1 text-xs shrink-0"
              disabled={restoringId === toast.undoId}
              onClick={() => toast.undoId && void restore(toast.undoId)}
            >
              Undo
            </button>
          ) : null}
          <button
            type="button"
            className="h-6 w-6 rounded inline-flex items-center justify-center opacity-65 hover:opacity-100 shrink-0 cursor-pointer bg-transparent border-0"
            aria-label="Dismiss"
            onClick={() => setToast(null)}
          >
            <X size={13} strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>
      ) : null}
      {resultsFor ? (
        <Suspense fallback={null}>
          <LazyPlanResultsSheet
            planId={resultsFor.id}
            planName={resultsFor.name}
            open
            onOpenChange={(next) => {
              if (!next) setResultsFor(null);
            }}
            isClient={isClient}
          />
        </Suspense>
      ) : null}
    </Layout>
  );
}
