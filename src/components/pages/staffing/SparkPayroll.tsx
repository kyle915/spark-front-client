import StatusChip from "@/shared/StatusChip";
import { Fragment, Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { AlertTriangle, Check, CheckCircle2, ChevronDown, Copy, Download, RefreshCw, Search, X } from "lucide-react";
import SparkPageHeader from "@/shared/SparkPageHeader";
import ErrorBoundary from "@/components/ErrorBoundary";
import { PanelSkeleton } from "@/layout/PageSkeletons";
import { LAYER_PRIORITY, useDismissableLayer } from "@/hooks/useEscapeClose";

const LazySparkOverlay = lazy(() => import("@/shared/SparkOverlay"));
const LazySparkConfirm = lazy(() => import("@/shared/SparkConfirm"));
import TimesheetShiftRows from "./TimesheetShiftRows";
import { useLazyLoadQuery, useMutation } from "react-relay/hooks";
import { PayrollTimesheetQuery } from "@/api/queries/PayrollTimesheetQuery";
import type { PayrollTimesheetQuery as PayrollTimesheetQueryType } from "@api/queries/__generated__/PayrollTimesheetQuery.graphql";
import {
  ApprovePayrollHoursMutation,
  MarkPayrollPaidMutation,
  UnapprovePayrollHoursMutation,
} from "@/api/mutations/PayrollMutations";
import type { PayrollMutationsApproveMutation as ApproveType } from "@api/mutations/__generated__/PayrollMutationsApproveMutation.graphql";
import type { PayrollMutationsMarkPaidMutation as MarkPaidType } from "@api/mutations/__generated__/PayrollMutationsMarkPaidMutation.graphql";
import type { PayrollMutationsUnapproveMutation as UnapproveType } from "@api/mutations/__generated__/PayrollMutationsUnapproveMutation.graphql";
import { ReconcileWingspanPayrollMutation } from "@/api/mutations/ReconcileWingspanPayrollMutation";
import type {
  ReconcileWingspanPayrollMutation as ReconcileType,
  ReconcileWingspanPayrollMutation$data,
} from "@api/mutations/__generated__/ReconcileWingspanPayrollMutation.graphql";
import { useTenantSelection } from "@/catalogs/useTenantSelection";
import { useAuthStore } from "@/store/authStore";
import { useAlertStore } from "@/store/alertStore";
import { PayrollHoursCheckQuery } from "@/api/queries/PayrollHoursCheckQuery";
import type { PayrollHoursCheckQuery as HoursCheckQueryType } from "@api/queries/__generated__/PayrollHoursCheckQuery.graphql";
import { BaFlagChip, HoursCheckSummary } from "./HoursCheck";
import { shiftsByAmbassador } from "./hoursCheckData";
import { fetchQuery } from "relay-runtime";
import environment from "@/api/relay/environment";
import { PayrollTimesheetExportQuery } from "@/api/queries/PayrollTimesheetExportQuery";
import type { PayrollTimesheetExportQuery as ExportQueryType } from "@api/queries/__generated__/PayrollTimesheetExportQuery.graphql";
import { timesheetCsv } from "./timesheetCsv";
import { payrollSummaryCsv } from "./payrollSummaryCsv";
import GeofenceBadge from "@/components/staffing/GeofenceBadge";
import { tenantDisplayName } from "@/utils/tenantDisplayName";
import {
  countPayrollQuickFilters,
  filterAndSortPayrollRows,
  formatPayrollCloseoutBrief,
  summarizePayrollRows,
  type PayrollQuickFilter,
  type PayrollSortDir,
  type PayrollSortKey,
} from "./staffingPayrollHelpers";

/**
 * Payroll timesheet — per-BA worked hours, base pay, reimbursements/extras
 * (mileage, extensions, OOP expenses, referral bonuses), HIGH hours-check
 * warnings, Wingspan CSV export, and 1-click Wingspan payout reconciliation.
 */
type Sheet = PayrollTimesheetQueryType["response"]["payrollTimesheet"];
type Row = Sheet["rows"][number];
type ReconcileResult = ReconcileWingspanPayrollMutation$data["reconcileWingspanPayrollApprovals"];

const money = (n: number | null | undefined): string =>
  n == null
    ? "—"
    : `$${n.toLocaleString("en-US", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })}`;

const fmtIsoDate = (raw: string | null | undefined): string => {
  if (!raw) return "—";
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return raw;
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
};

const ymd = (d: Date): string => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
};

function downloadCsv(sheet: Sheet) {
  saveCsv(
    payrollSummaryCsv(sheet),
    `payroll_${sheet.startDate}_to_${sheet.endDate}.csv`,
  );
}

function saveCsv(text: string, filename: string) {
  const blob = new Blob([text], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

const rowExtrasTotal = (r: Row): number =>
  r.mileageReimbursement +
  r.extensionPay +
  r.expenseReimbursement +
  r.referralBonus;

const WingspanReconcileModal: React.FC<{
  startDate: string;
  endDate: string;
  onClose: () => void;
  onApplied: () => void;
}> = ({ startDate, endDate, onClose, onApplied }) => {
  const showAlert = useAlertStore((s) => s.showAlert);
  const [commitReconcile, inFlight] = useMutation<ReconcileType>(
    ReconcileWingspanPayrollMutation,
  );
  const [phase, setPhase] = useState<"previewing" | "ready" | "applying" | "error">(
    "previewing",
  );
  const [preview, setPreview] = useState<ReconcileResult | null>(null);
  const [errorMsg, setErrorMsg] = useState<string>("");

  const runPreview = useCallback(() => {
    setPhase("previewing");
    setErrorMsg("");
    commitReconcile({
      variables: { startDate, endDate, dryRun: true },
      onCompleted: (res) => {
        const payload = res.reconcileWingspanPayrollApprovals;
        setPreview(payload);
        if (!payload.success) {
          setErrorMsg(payload.message || "Couldn't preview Wingspan payouts.");
          setPhase("error");
        } else {
          setPhase("ready");
        }
      },
      onError: (err) => {
        setErrorMsg(err.message || "Couldn't reach Wingspan reconciliation.");
        setPhase("error");
      },
    });
  }, [commitReconcile, startDate, endDate]);

  useEffect(() => {
    runPreview();
  }, [runPreview]);

  const applyStamps = () => {
    if (inFlight || phase === "applying") return;
    setPhase("applying");
    setErrorMsg("");
    commitReconcile({
      variables: { startDate, endDate, dryRun: false },
      onCompleted: (res) => {
        const payload = res.reconcileWingspanPayrollApprovals;
        if (payload.success) {
          showAlert(
            payload.message ||
              `Stamped ${payload.updatedCount} approved payroll row(s) as paid.`,
            "success",
          );
          onApplied();
          onClose();
        } else {
          setErrorMsg(payload.message || "Couldn't apply paid stamps.");
          setPhase("error");
        }
      },
      onError: (err) => {
        setErrorMsg(err.message || "Couldn't apply paid stamps.");
        setPhase("error");
      },
    });
  };

  const saving = phase === "applying";
  const matchCount = preview?.matches.length ?? 0;

  return (
    <Suspense fallback={null}>
      <LazySparkOverlay
        onClose={onClose}
        saving={saving}
        size="lg"
        label="Reconcile Wingspan Payouts"
      >
      <div className="max-h-[84dvh] flex flex-col">
        <div
          className="flex items-start justify-between gap-3 px-5 py-4 shrink-0"
          style={{ borderBottom: "1px solid var(--spark-border)" }}
        >
          <div>
            <p
              className="mono text-[11px] mb-0.5"
              style={{ letterSpacing: "0.16em", color: "var(--spark-text-meta)" }}
            >
              WINGSPAN AUTO-RECONCILIATION
            </p>
            <h2 className="display text-lg font-bold m-0">
              Reconcile Wingspan Payouts
            </h2>
            <p className="text-xs mt-1 m-0" style={{ color: "var(--spark-text-meta)" }}>
              Matches paid Wingspan disbursements against approved-but-unpaid rows for{" "}
              <span className="mono">{startDate}</span> to{" "}
              <span className="mono">{endDate}</span>.
            </p>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            aria-label="Close reconciliation preview"
            className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-transparent border-0 cursor-pointer disabled:opacity-50"
            style={{ color: "var(--spark-text-meta)" }}
          >
            <X size={16} strokeWidth={2} aria-hidden />
          </button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto flex-1">
          {phase === "previewing" ? (
            <div
              className="py-10 text-center text-sm flex flex-col items-center gap-2"
              style={{ color: "var(--spark-text-meta)" }}
            >
              <RefreshCw size={18} className="animate-spin" aria-hidden />
              <span>Checking paid Wingspan disbursements (dry run)…</span>
            </div>
          ) : phase === "error" ? (
            <div
              className="rounded-xl p-4 space-y-3"
              style={{
                background: "rgba(239, 90, 42, 0.08)",
                border: "1px solid rgba(239, 90, 42, 0.35)",
              }}
            >
              <p className="text-sm font-medium m-0" style={{ color: "var(--spark-orange)" }}>
                {errorMsg || "Reconciliation preview failed."}
              </p>
              <button
                type="button"
                onClick={runPreview}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
                style={{
                  background: "transparent",
                  color: "var(--spark-text)",
                  border: "1px solid var(--spark-border)",
                }}
              >
                Retry preview
              </button>
            </div>
          ) : preview && !preview.connected ? (
            <div
              className="rounded-xl p-4 text-sm"
              style={{
                background: "var(--spark-surface-2)",
                border: "1px solid var(--spark-border)",
                color: "var(--spark-text-secondary)",
              }}
            >
              {preview.message ||
                "Wingspan is not connected — configure WINGSPAN_API_KEY to reconcile payouts."}
            </div>
          ) : preview ? (
            <>
              <div className="spark-card overflow-hidden">
                <div
                  className="grid grid-cols-2 sm:grid-cols-4 gap-px"
                  style={{ background: "var(--spark-hairline, var(--spark-border))" }}
                >
                  {[
                    { label: "Approvals checked", value: String(preview.checkedApprovals) },
                    { label: "Wingspan payments", value: String(preview.checkedPayments) },
                    {
                      label: "Matched payouts",
                      value: String(preview.matchedCount),
                      accent: preview.matchedCount > 0,
                    },
                    { label: "Still unmatched", value: String(preview.unmatchedApprovals) },
                  ].map((s) => (
                    <div
                      key={s.label}
                      className="px-3.5 py-3"
                      style={{ background: "var(--spark-surface)" }}
                    >
                      <p
                        className="text-[11px] font-medium m-0"
                        style={{ color: "var(--spark-text-meta)" }}
                      >
                        {s.label}
                      </p>
                      <p
                        className="tab-num text-lg font-bold mt-1 m-0"
                        style={{
                          color: s.accent ? "var(--spark-lime)" : "var(--spark-text)",
                        }}
                      >
                        {s.value}
                      </p>
                    </div>
                  ))}
                </div>
              </div>

              {preview.message ? (
                <p className="text-xs m-0" style={{ color: "var(--spark-text-secondary)" }}>
                  {preview.message}
                </p>
              ) : null}

              {matchCount > 0 ? (
                <div
                  className="rounded-xl overflow-x-auto"
                  style={{ border: "1px solid var(--spark-border)" }}
                >
                  <table className="w-full text-xs" style={{ borderCollapse: "collapse" }}>
                    <thead>
                      <tr
                        style={{
                          background: "var(--spark-surface-2)",
                          color: "var(--spark-text-meta)",
                          borderBottom: "1px solid var(--spark-border)",
                        }}
                      >
                        <th className="px-3 py-2 text-left font-medium">BA email</th>
                        <th className="px-3 py-2 text-left font-medium">Brand</th>
                        <th className="px-3 py-2 text-right font-medium">Expected</th>
                        <th className="px-3 py-2 text-right font-medium">Wingspan paid</th>
                        <th className="px-3 py-2 text-left font-medium">Paid date</th>
                        <th className="px-3 py-2 text-left font-medium">Payment ID</th>
                      </tr>
                    </thead>
                    <tbody>
                      {preview.matches.map((m) => (
                        <tr
                          key={`${m.approvalUuid}-${m.paymentId}`}
                          style={{ borderTop: "1px solid var(--spark-border)" }}
                        >
                          <td className="px-3 py-2 font-medium">{m.ambassadorEmail}</td>
                          <td
                            className="px-3 py-2"
                            style={{ color: "var(--spark-text-secondary)" }}
                          >
                            {m.tenantName}
                          </td>
                          <td className="px-3 py-2 text-right mono tabular-nums">
                            {money(m.expectedAmount)}
                          </td>
                          <td
                            className="px-3 py-2 text-right mono tabular-nums font-semibold"
                            style={{ color: "var(--spark-ok-ink, var(--spark-lime))" }}
                          >
                            {money(m.amount)}
                          </td>
                          <td
                            className="px-3 py-2 mono whitespace-nowrap"
                            style={{ color: "var(--spark-text-secondary)" }}
                          >
                            {fmtIsoDate(m.paidAt)}
                          </td>
                          <td
                            className="px-3 py-2 mono text-[11px]"
                            style={{ color: "var(--spark-text-meta)" }}
                          >
                            {m.paymentId}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div
                  className="rounded-xl p-5 text-center text-xs"
                  style={{
                    background: "var(--spark-surface-2)",
                    color: "var(--spark-text-meta)",
                  }}
                >
                  No new paid Wingspan disbursements matched unpaid approvals in this range.
                </div>
              )}
              <div className="pt-1 flex justify-end">
                <Link
                  to="/pnl"
                  className="text-xs font-medium underline underline-offset-2"
                  style={{ color: "var(--spark-link)" }}
                >
                  Compare variances in Event P&amp;L →
                </Link>
              </div>
            </>
          ) : null}
        </div>

        <div
          className="px-5 py-3.5 flex items-center justify-end gap-2 shrink-0"
          style={{ borderTop: "1px solid var(--spark-border)" }}
        >
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-50"
            style={{
              background: "transparent",
              color: "var(--spark-text)",
              border: "1px solid var(--spark-border)",
            }}
          >
            Close
          </button>
          {preview?.connected && matchCount > 0 ? (
            <button
              type="button"
              disabled={saving || phase === "previewing"}
              onClick={applyStamps}
              className="px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              style={{
                background: "var(--spark-lime)",
                color: "var(--spark-on-accent)",
                border: "none",
              }}
            >
              <CheckCircle2 size={14} strokeWidth={2} aria-hidden />
              <span>
                {saving
                  ? "Applying Paid Stamps…"
                  : `Apply Paid Stamps (${matchCount})`}
              </span>
            </button>
          ) : null}
        </div>
      </div>
      </LazySparkOverlay>
    </Suspense>
  );
};

const Inner: React.FC<{ startDate: string; endDate: string; tenantId: string }> = ({
  startDate,
  endDate,
  tenantId,
}) => {
  const showAlert = useAlertStore((s) => s.showAlert);
  const { tenantMeta, tenantSlug } = useAuthStore();
  const [refreshKey, setRefreshKey] = useState(0);
  const refreshTimesheet = useCallback(() => setRefreshKey((k) => k + 1), []);
  const data = useLazyLoadQuery<PayrollTimesheetQueryType>(
    PayrollTimesheetQuery,
    { startDate, endDate, tenantId },
    {
      fetchPolicy: refreshKey === 0 ? "store-and-network" : "network-only",
      fetchKey: refreshKey,
    },
  );
  const sheet = data?.payrollTimesheet;
  const rows: Row[] = useMemo(() => (sheet?.rows ?? []) as Row[], [sheet?.rows]);
  const [reviewOnly, setReviewOnly] = useState(false);
  const [highOnly, setHighOnly] = useState(false);
  const [baQuery, setBaQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<PayrollQuickFilter>("all");
  const [sortKey, setSortKey] = useState<PayrollSortKey | null>(null);
  const [sortDir, setSortDir] = useState<PayrollSortDir>("desc");
  const [briefCopied, setBriefCopied] = useState(false);
  const [reconcileOpen, setReconcileOpen] = useState(false);
  const [toolsOpen, setToolsOpen] = useState(false);
  const toolsRef = useRef<HTMLDivElement | null>(null);
  useDismissableLayer(toolsOpen, () => setToolsOpen(false), toolsRef, {
    priority: LAYER_PRIORITY.MENU,
  });
  // Hours check: rule-based flags on padded or impossible shifts. Staff
  // decide; nothing here blocks an approval.
  const [explain, setExplain] = useState(false);
  const [lookOnly, setLookOnly] = useState(false);
  const check = useLazyLoadQuery<HoursCheckQueryType>(
    PayrollHoursCheckQuery,
    { startDate, endDate, tenantId, explain },
    { fetchPolicy: "store-and-network", fetchKey: refreshKey },
  )?.payrollHoursCheck;
  const flagsByBa = useMemo(() => shiftsByAmbassador(check), [check]);
  const lookBaUuids = useMemo(() => {
    const set = new Set<string>();
    for (const [uuid, shifts] of flagsByBa.entries()) {
      if (shifts.some((s) => s.needsLook)) set.add(uuid);
    }
    return set;
  }, [flagsByBa]);
  // "Approve all" is two-step: the first click arms it, the second commits.
  // True while an approve-all sits in its undo window.
  const [held, setHeld] = useState(false);
  const [heldPaidUuids, setHeldPaidUuids] = useState<Set<string>>(() => new Set());
  const [confirmMarkAllPaidOpen, setConfirmMarkAllPaidOpen] = useState(false);
  const showUndoable = useAlertStore((s) => s.showUndoable);
  // Which ambassador's shifts are expanded under their row (one at a time).
  const [searchParams] = useSearchParams();
  const [openUuid, setOpenUuid] = useState<string | null>(
    () => searchParams.get("ba") || null,
  );
  const statusCounts = useMemo(
    () => countPayrollQuickFilters(rows, lookBaUuids),
    [rows, lookBaUuids],
  );
  const shown = useMemo(() => {
    const base = rows.filter(
      (r) =>
        (!reviewOnly || r.needsReview) &&
        (!highOnly || r.highHoursCheckWarnings > 0) &&
        (!lookOnly || lookBaUuids.has(r.ambassadorUuid)),
    );
    return filterAndSortPayrollRows(base, {
      query: baQuery,
      statusFilter,
      sortKey,
      sortDir,
      lookBaUuids,
    });
  }, [rows, reviewOnly, highOnly, lookOnly, lookBaUuids, baQuery, statusFilter, sortKey, sortDir]);

  const sliceTotals = useMemo(
    () => summarizePayrollRows(shown, lookBaUuids),
    [shown, lookBaUuids],
  );
  const hasAnyFilter = Boolean(
    reviewOnly || highOnly || lookOnly || baQuery.trim() || statusFilter !== "all",
  );
  const toggleSort = useCallback(
    (key: PayrollSortKey) => {
      if (sortKey === key) {
        setSortDir((prev) => (prev === "asc" ? "desc" : "asc"));
      } else {
        setSortKey(key);
        setSortDir(key === "name" || key === "status" ? "asc" : "desc");
      }
    },
    [sortKey],
  );
  const sortArrow = (key: PayrollSortKey) =>
    sortKey === key ? (sortDir === "asc" ? " ↑" : " ↓") : "";
  const ariaSortFor = (
    key: PayrollSortKey,
  ): "ascending" | "descending" | "none" =>
    sortKey === key ? (sortDir === "asc" ? "ascending" : "descending") : "none";

  const handleCopyCloseoutBrief = async () => {
    const tenantLabel =
      tenantDisplayName(tenantMeta?.requestUrlName, tenantSlug) || "All clients";
    const brief = formatPayrollCloseoutBrief({
      startDate,
      endDate,
      tenantLabel,
      rows: shown,
      totalRowCount: rows.length,
      lookBaUuids,
    });
    try {
      await navigator.clipboard.writeText(brief);
      setBriefCopied(true);
      showAlert("Payroll closeout brief copied to clipboard.", "success");
      window.setTimeout(() => setBriefCopied(false), 2200);
    } catch {
      showAlert("Couldn't copy payroll brief.", "warning");
    }
  };

  const [commitApprove, approving] = useMutation<ApproveType>(ApprovePayrollHoursMutation);
  const [commitMarkPaid, paying] = useMutation<MarkPaidType>(MarkPayrollPaidMutation);
  const [commitUnapprove, unapproving] = useMutation<UnapproveType>(UnapprovePayrollHoursMutation);
  const busy = approving || paying || unapproving;
  // Per-shift time sheet: name, phone, date, location, clock in/out, hours.
  const [exporting, setExporting] = useState(false);
  const downloadTimesheet = async () => {
    setExporting(true);
    try {
      const res = await fetchQuery<ExportQueryType>(
        environment,
        PayrollTimesheetExportQuery,
        { startDate, endDate, tenantId: tenantId || null },
      ).toPromise();
      saveCsv(
        timesheetCsv(res?.payrollTimesheetExport ?? []),
        `timesheet_${startDate}_to_${endDate}.csv`,
      );
    } catch {
      showAlert("Couldn't build the time sheet. Try again.", "error");
    } finally {
      setExporting(false);
    }
  };

  const runPayroll = (
    kind: "approve" | "paid" | "unapprove",
    ambassadorUuids: string[],
  ) => {
    if (ambassadorUuids.length === 0) return;
    const commit =
      kind === "approve" ? commitApprove : kind === "paid" ? commitMarkPaid : commitUnapprove;
    commit({
      variables: { input: { startDate, endDate, tenantId, ambassadorUuids } },
      onCompleted: (resp: Record<string, { success?: boolean; message?: string } | null>) => {
        const r = Object.values(resp)[0];
        showAlert(r?.message || "Done.", r?.success ? "success" : "error");
        if (r?.success) setRefreshKey((k) => k + 1);
      },
      onError: (e) => showAlert(e.message, "error"),
    });
  };
  const unapprovedUuids = rows.filter((r) => !r.approved).map((r) => r.ambassadorUuid);
  const approvedUnpaidRows = rows.filter((r) => r.approved && !r.paidAt);
  const approvedUnpaidUuids = approvedUnpaidRows.map((r) => r.ambassadorUuid);
  const approvedUnpaidShiftCount = approvedUnpaidRows.reduce(
    (sum, r) => sum + r.shifts,
    0,
  );
  const approvedUnpaidPayoutTotal = approvedUnpaidRows.reduce(
    (sum, r) => sum + (r.totalPayout ?? r.estimatedPay ?? 0),
    0,
  );

  const scheduleRowMarkPaid = (row: Row) => {
    const baUuid = row.ambassadorUuid;
    if (busy || heldPaidUuids.has(baUuid)) return;
    const payoutLabel = money(row.totalPayout ?? row.estimatedPay);
    setHeldPaidUuids((prev) => {
      const next = new Set(prev);
      next.add(baUuid);
      return next;
    });
    showUndoable(
      `Marking ${row.name} (${payoutLabel}) paid…`,
      () => {
        setHeldPaidUuids((prev) => {
          const next = new Set(prev);
          next.delete(baUuid);
          return next;
        });
        runPayroll("paid", [baUuid]);
      },
      {
        durationMs: 6000,
        onUndo: () => {
          setHeldPaidUuids((prev) => {
            const next = new Set(prev);
            next.delete(baUuid);
            return next;
          });
        },
      },
    );
  };

  if (!sheet || rows.length === 0) {
    return (
      <p
        className="p-10 text-center text-sm"
        style={{ color: "var(--spark-text-meta)" }}
      >
        No worked shifts in this range.
      </p>
    );
  }

  const totalExtras =
    sheet.totalMileageReimbursement +
    sheet.totalExtensionPay +
    sheet.totalExpenseReimbursement +
    sheet.totalReferralBonus;
  const totalShifts = rows.reduce((sum, r) => sum + r.shifts, 0);
  const extrasParts = [
    sheet.totalMileageReimbursement > 0
      ? `Mileage ${money(sheet.totalMileageReimbursement)}`
      : null,
    sheet.totalExtensionPay > 0
      ? `Ext ${money(sheet.totalExtensionPay)}`
      : null,
    sheet.totalExpenseReimbursement > 0
      ? `OOP ${money(sheet.totalExpenseReimbursement)}`
      : null,
    sheet.totalReferralBonus > 0
      ? `Ref ${money(sheet.totalReferralBonus)}`
      : null,
  ].filter(Boolean);

  return (
    <>
      {/* Close-out financial summary KPI band */}
      <div className="spark-kpi-band mb-4">
        <div
          className="grid grid-cols-2 lg:grid-cols-4 gap-px"
          style={{ background: "var(--spark-hairline, var(--spark-border))" }}
        >
          <div className="px-4 py-3.5" style={{ background: "var(--spark-surface)" }}>
            <p className="text-xs font-medium m-0" style={{ color: "var(--spark-text-meta)" }}>
              Base pay
            </p>
            <p className="tab-num text-xl font-bold mt-1 mb-0">
              {money(sheet.totalEstimatedPay)}
            </p>
            <p className="mono text-[11px] mt-1 mb-0" style={{ color: "var(--spark-text-meta)" }}>
              {rows.length} BA{rows.length === 1 ? "" : "s"} · {sheet.totalHours}h
            </p>
          </div>

          <div className="px-4 py-3.5" style={{ background: "var(--spark-surface)" }}>
            <p className="text-xs font-medium m-0" style={{ color: "var(--spark-text-meta)" }}>
              Extras &amp; reimbursements
            </p>
            <p className="tab-num text-xl font-bold mt-1 mb-0">
              {money(totalExtras)}
            </p>
            <p
              className="mono text-[11px] mt-1 mb-0 truncate"
              style={{ color: "var(--spark-text-meta)" }}
              title={extrasParts.join(" · ") || "No extras in this pay period"}
            >
              {extrasParts.length > 0 ? extrasParts.join(" · ") : "Mileage · ext · OOP · ref"}
            </p>
          </div>

          <div className="px-4 py-3.5" style={{ background: "var(--spark-surface)" }}>
            <p className="text-xs font-medium m-0" style={{ color: "var(--spark-text-meta)" }}>
              Total payout
            </p>
            <p
              className="tab-num text-xl font-bold mt-1 mb-0"
              style={{ color: "var(--spark-ok-ink, var(--spark-lime))" }}
            >
              {money(sheet.totalPayout ?? sheet.totalEstimatedPay)}
            </p>
            <p className="mono text-[11px] mt-1 mb-0" style={{ color: "var(--spark-text-meta)" }}>
              Base pay + approved extras
            </p>
          </div>

          <div className="px-4 py-3.5" style={{ background: "var(--spark-surface)" }}>
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-medium m-0" style={{ color: "var(--spark-text-meta)" }}>
                Hours-check guardrails
              </p>
              {sheet.totalHighHoursCheckWarnings > 0 ? (
                <span
                  className="mono text-[11px] font-bold px-2 py-0.5 rounded-full inline-flex items-center gap-1"
                  style={{
                    background: "rgba(239, 90, 42, 0.14)",
                    color: "var(--spark-orange)",
                    border: "1px solid rgba(239, 90, 42, 0.4)",
                  }}
                >
                  <AlertTriangle size={11} strokeWidth={2.2} aria-hidden />
                  HIGH
                </span>
              ) : null}
            </div>
            <p
              className="tab-num text-xl font-bold mt-1 mb-0"
              style={{
                color:
                  sheet.totalHighHoursCheckWarnings > 0
                    ? "var(--spark-orange)"
                    : "var(--spark-text)",
              }}
            >
              {sheet.totalHighHoursCheckWarnings}{" "}
              <span className="text-sm font-semibold">
                HIGH warning{sheet.totalHighHoursCheckWarnings === 1 ? "" : "s"}
              </span>
            </p>
            <p className="mono text-[11px] mt-1 mb-0" style={{ color: "var(--spark-text-meta)" }}>
              {sheet.flaggedRows} row{sheet.flaggedRows === 1 ? "" : "s"} need review
            </p>
          </div>
        </div>
      </div>

      {check ? (
        <HoursCheckSummary
          report={check}
          lookOnly={lookOnly}
          onToggleLookOnly={() => setLookOnly((v) => !v)}
          explain={explain}
          onExplain={() => setExplain(true)}
        />
      ) : null}

      <div
        data-testid="payroll-command-bar"
        className="spark-card p-3 mb-4 flex flex-wrap items-center justify-between gap-2.5"
      >
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-0">
          <div className="relative">
            <Search
              size={13}
              aria-hidden="true"
              className="absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              style={{ color: "var(--spark-text-meta)" }}
            />
            <input
              type="search"
              data-testid="payroll-ba-search-input"
              value={baQuery}
              onChange={(e) => setBaQuery(e.target.value)}
              placeholder="Search BA, email, or phone…"
              aria-label="Search ambassadors"
              className="text-xs rounded-lg pl-8 pr-3 py-1.5"
              style={{
                background: "var(--spark-bg)",
                color: "var(--spark-text)",
                border: "1px solid var(--spark-border)",
                minWidth: 200,
              }}
            />
          </div>
          <div
            data-testid="payroll-status-pills"
            className="flex items-center gap-1.5 flex-wrap"
            role="group"
            aria-label="Filter payroll rows"
          >
            {(
              [
                { key: "all", label: "All", n: statusCounts.all },
                { key: "flagged", label: "Flagged hours", n: statusCounts.flagged },
                { key: "unapproved", label: "Unapproved", n: statusCounts.unapproved },
                {
                  key: "approved_unpaid",
                  label: "Approved · Unpaid",
                  n: statusCounts.approved_unpaid,
                },
                { key: "has_extras", label: "Has extras", n: statusCounts.has_extras },
              ] as const
            ).map((pill) => {
              const active = statusFilter === pill.key;
              return (
                <button
                  key={pill.key}
                  type="button"
                  onClick={() => setStatusFilter(pill.key)}
                  aria-pressed={active}
                  className="text-xs rounded-full px-3 py-1 font-semibold tab-num cursor-pointer transition"
                  style={
                    active
                      ? {
                          background: "var(--spark-text)",
                          color: "var(--spark-surface)",
                          border: "1px solid var(--spark-text)",
                        }
                      : {
                          background: "transparent",
                          color: "var(--spark-text-secondary)",
                          border: "1px solid var(--spark-border)",
                        }
                  }
                >
                  {pill.label} · {pill.n}
                </button>
              );
            })}
            {sheet.flaggedRows > 0 ? (
              <button
                type="button"
                data-testid="payroll-review-only-pill"
                aria-pressed={reviewOnly}
                onClick={() => setReviewOnly((v) => !v)}
                className="text-xs rounded-full px-3 py-1 font-semibold tab-num cursor-pointer transition"
                style={{
                  color: reviewOnly ? "#ffffff" : "var(--spark-orange)",
                  background: reviewOnly
                    ? "var(--spark-badge-alert-bg, #c2410c)"
                    : "rgba(239,90,42,0.12)",
                  border: `1px solid ${
                    reviewOnly
                      ? "var(--spark-badge-alert-bg, #c2410c)"
                      : "rgba(239,90,42,0.4)"
                  }`,
                }}
              >
                Needs review · {sheet.flaggedRows}
              </button>
            ) : null}
            {sheet.totalHighHoursCheckWarnings > 0 ? (
              <button
                type="button"
                data-testid="payroll-high-only-pill"
                aria-pressed={highOnly}
                onClick={() => setHighOnly((v) => !v)}
                className="text-xs rounded-full px-3 py-1 font-semibold tab-num inline-flex items-center gap-1.5 cursor-pointer transition"
                style={{
                  color: highOnly ? "#ffffff" : "var(--spark-orange)",
                  background: highOnly
                    ? "var(--spark-badge-alert-bg, #c2410c)"
                    : "rgba(239,90,42,0.14)",
                  border: `1px solid ${
                    highOnly
                      ? "var(--spark-badge-alert-bg, #c2410c)"
                      : "rgba(239,90,42,0.48)"
                  }`,
                }}
              >
                <AlertTriangle size={12} strokeWidth={2.2} aria-hidden />
                <span>HIGH warnings · {sheet.totalHighHoursCheckWarnings}</span>
              </button>
            ) : null}
          </div>
          {hasAnyFilter ? (
            <button
              type="button"
              onClick={() => {
                setReviewOnly(false);
                setHighOnly(false);
                setLookOnly(false);
                setBaQuery("");
                setStatusFilter("all");
              }}
              className="text-xs px-2 py-1 underline cursor-pointer bg-transparent border-0"
              style={{ color: "var(--spark-text-secondary)" }}
            >
              Reset
            </button>
          ) : null}
        </div>

        <div className="flex items-center gap-2 shrink-0 ml-auto flex-wrap">
          {unapprovedUuids.length > 0 ? (
            <button
              type="button"
              onClick={() => {
                const uuids = unapprovedUuids;
                setHeld(true);
                showUndoable(
                  `Approving hours for ${uuids.length} ${uuids.length === 1 ? "person" : "people"}.`,
                  () => {
                    setHeld(false);
                    runPayroll("approve", uuids);
                  },
                  { onUndo: () => setHeld(false) },
                );
              }}
              disabled={busy || held}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50"
              style={{
                background: "transparent",
                color: "var(--spark-text)",
                border: "1px solid var(--spark-border)",
              }}
            >
              Approve all ({unapprovedUuids.length})
            </button>
          ) : null}
          {approvedUnpaidUuids.length > 0 ? (
            <button
              type="button"
              data-testid="payroll-mark-all-paid-btn"
              onClick={() => setConfirmMarkAllPaidOpen(true)}
              disabled={busy}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50"
              style={{
                background: "transparent",
                color: "var(--spark-text)",
                border: "1px solid var(--spark-border)",
              }}
            >
              Mark all paid ({approvedUnpaidUuids.length})
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => downloadCsv(sheet)}
            className="px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            style={{
              background: "var(--spark-lime)",
              color: "var(--spark-on-accent)",
              border: "none",
            }}
          >
            <Download size={13} strokeWidth={2} aria-hidden />
            <span>Download CSV</span>
          </button>
          <div ref={toolsRef} className="relative">
            <button
              type="button"
              data-testid="payroll-tools-trigger"
              aria-haspopup="menu"
              aria-expanded={toolsOpen}
              onClick={() => setToolsOpen((v) => !v)}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition"
              style={{
                background: toolsOpen ? "var(--spark-surface-2)" : "transparent",
                color: "var(--spark-text)",
                border: "1px solid var(--spark-border)",
              }}
            >
              <span>Tools</span>
              <ChevronDown size={13} strokeWidth={1.85} aria-hidden="true" />
            </button>
            {toolsOpen ? (
              <div
                role="menu"
                aria-label="Payroll tools"
                className="spark-row-overflow-menu absolute right-0 top-full mt-1.5 z-30 min-w-[230px]"
              >
                <button
                  type="button"
                  role="menuitem"
                  data-testid="payroll-copy-closeout-brief-btn"
                  onClick={() => {
                    setToolsOpen(false);
                    void handleCopyCloseoutBrief();
                  }}
                  className="spark-row-overflow-item"
                  title="Copy payroll closeout summary for finance / ops review"
                >
                  {briefCopied ? (
                    <Check size={13} strokeWidth={2.1} aria-hidden />
                  ) : (
                    <Copy size={13} strokeWidth={1.9} aria-hidden />
                  )}
                  <span>{briefCopied ? "Brief copied" : "Copy Closeout Brief"}</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setToolsOpen(false);
                    setReconcileOpen(true);
                  }}
                  className="spark-row-overflow-item"
                >
                  <RefreshCw size={13} strokeWidth={1.9} aria-hidden />
                  <span>Reconcile Wingspan Payouts</span>
                </button>
                <div className="spark-row-overflow-divider" role="separator" />
                <button
                  type="button"
                  role="menuitem"
                  disabled={exporting}
                  onClick={() => {
                    setToolsOpen(false);
                    void downloadTimesheet();
                  }}
                  className="spark-row-overflow-item disabled:opacity-50"
                  title="One line per shift: name, phone, date, location, check in, check out, hours, mileage, extensions"
                >
                  <Download size={13} strokeWidth={1.9} aria-hidden />
                  <span>{exporting ? "Building…" : "Time sheet (per shift)"}</span>
                </button>
              </div>
            ) : null}
          </div>
        </div>
      </div>

      <div className="spark-table-scroll max-h-[72vh] overflow-y-auto">
        <table className="w-full text-sm" style={{ borderCollapse: "collapse", minWidth: 880 }}>
          <thead className="spark-sticky-thead">
            <tr style={{ borderBottom: "1px solid var(--spark-border)" }}>
              {(
                [
                  { label: "BA", align: "left", key: "name" as PayrollSortKey },
                  { label: "Shifts", align: "right", key: "shifts" as PayrollSortKey },
                  { label: "Hours", align: "right", key: "hours" as PayrollSortKey },
                  { label: "Base pay", align: "right", key: "base_pay" as PayrollSortKey },
                  { label: "Extras", align: "right", key: "extras" as PayrollSortKey },
                  {
                    label: "Total payout",
                    align: "right",
                    key: "total_payout" as PayrollSortKey,
                  },
                  { label: "Status", align: "left", key: "status" as PayrollSortKey },
                  { label: "Notes", align: "left", key: null },
                ] as const
              ).map((h) => (
                <th
                  key={h.label}
                  aria-sort={h.key ? ariaSortFor(h.key) : undefined}
                  className="mono text-[11px] px-3 py-2 whitespace-nowrap"
                  style={{
                    letterSpacing: "0.12em",
                    color: "var(--spark-text-meta)",
                    textAlign: h.align,
                  }}
                >
                  {h.key ? (
                    <button
                      type="button"
                      onClick={() => toggleSort(h.key)}
                      className="inline-flex items-center gap-0.5 uppercase tracking-[0.12em] font-semibold cursor-pointer hover:underline bg-transparent border-0 p-0 text-inherit"
                    >
                      {h.label}
                      {sortArrow(h.key)}
                    </button>
                  ) : (
                    h.label
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.length === 0 ? (
              <tr>
                <td
                  colSpan={8}
                  className="px-4 py-8 text-center text-xs"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  No ambassadors match the current filter.
                </td>
              </tr>
            ) : null}
            {shown.map((r) => {
              const extras = rowExtrasTotal(r);
              const hasHigh = r.highHoursCheckWarnings > 0;
              const breakdown: string[] = [];
              if (r.mileageMiles > 0 || r.mileageReimbursement > 0) {
                breakdown.push(
                  `Mi: ${r.mileageMiles.toFixed(1)} (${money(r.mileageReimbursement)})`,
                );
              }
              if (r.extensionMinutes > 0 || r.extensionPay > 0) {
                breakdown.push(
                  `Ext: +${r.extensionMinutes}m (${money(r.extensionPay)})`,
                );
              }
              if (r.expenseReimbursement > 0) {
                breakdown.push(`OOP: ${money(r.expenseReimbursement)}`);
              }
              if (r.qualifiedReferralsCount > 0 || r.referralBonus > 0) {
                breakdown.push(
                  `Ref: ${r.qualifiedReferralsCount} (${money(r.referralBonus)})`,
                );
              }

              return (
                <Fragment key={r.ambassadorUuid}>
                  <tr
                    style={{
                      borderBottom: "1px solid var(--spark-border)",
                      background: hasHigh ? "rgba(239, 90, 42, 0.06)" : undefined,
                      boxShadow: hasHigh
                        ? "inset 3px 0 0 var(--spark-orange)"
                        : undefined,
                    }}
                  >
                    <td className="px-3 py-2.5">
                      <div className="flex items-center gap-1.5 flex-wrap font-medium">
                        <button
                          type="button"
                          onClick={() =>
                            setOpenUuid((cur) =>
                              cur === r.ambassadorUuid ? null : r.ambassadorUuid,
                            )
                          }
                          aria-expanded={openUuid === r.ambassadorUuid}
                          title="Show the shifts behind this total"
                          className="inline-flex items-center gap-1.5 text-left underline-offset-2 hover:underline"
                          style={{
                            background: "transparent",
                            border: "none",
                            padding: 0,
                            color: "inherit",
                            font: "inherit",
                            cursor: "pointer",
                          }}
                        >
                          <span aria-hidden style={{ color: "var(--spark-text-meta)" }}>
                            {openUuid === r.ambassadorUuid ? "▾" : "▸"}
                          </span>
                          {r.name}
                        </button>
                        {hasHigh ? (
                          <span
                            className="mono text-[11px] font-bold px-1.5 py-0.5 rounded inline-flex items-center gap-1"
                            style={{
                              background: "rgba(239, 90, 42, 0.16)",
                              color: "var(--spark-orange)",
                              border: "1px solid rgba(239, 90, 42, 0.45)",
                            }}
                            title={`${r.highHoursCheckWarnings} high-severity hours-check warning(s) — expand row to review before approving`}
                          >
                            <AlertTriangle size={10} strokeWidth={2.2} aria-hidden />
                            HIGH {r.highHoursCheckWarnings}
                          </span>
                        ) : null}
                        {r.needsReview ? (
                          <StatusChip status="review" small>
                            Review
                          </StatusChip>
                        ) : null}
                        <GeofenceBadge miles={r.geofenceMismatchMiles} compact />
                        <BaFlagChip shifts={flagsByBa.get(r.ambassadorUuid)} />
                      </div>
                      {r.phone ? (
                        <p className="text-xs m-0 mt-0.5" style={{ color: "var(--spark-text-meta)" }}>
                          {r.phone}
                        </p>
                      ) : null}
                      {r.email ? (
                        <p className="text-xs m-0" style={{ color: "var(--spark-text-meta)" }}>
                          {r.email}
                        </p>
                      ) : null}
                    </td>
                    <td
                      className="px-3 py-2.5 text-right"
                      style={{ fontVariantNumeric: "tabular-nums" }}
                    >
                      {r.shifts}
                    </td>
                    <td
                      className="px-3 py-2.5 text-right whitespace-nowrap"
                      style={{ fontVariantNumeric: "tabular-nums" }}
                    >
                      {r.hours}
                      {r.estimatedShifts > 0 ? (
                        <span
                          title={`${r.estimatedShifts} shift(s) used scheduled length (no check-in/out pair)`}
                          style={{ color: "var(--spark-gold)" }}
                        >
                          {" "}~
                        </span>
                      ) : null}
                    </td>
                    <td
                      className="px-3 py-2.5 text-right"
                      style={{ fontVariantNumeric: "tabular-nums" }}
                    >
                      {money(r.estimatedPay)}
                    </td>
                    <td
                      className="px-3 py-2.5 text-right"
                      style={{ fontVariantNumeric: "tabular-nums" }}
                    >
                      {extras > 0 || breakdown.length > 0 ? (
                        <div>
                          <span className="font-medium">{money(extras)}</span>
                          <div className="flex flex-col items-end gap-0.5 mt-0.5">
                            {breakdown.map((item) => (
                              <span
                                key={item}
                                className="mono text-[11px] whitespace-nowrap"
                                style={{ color: "var(--spark-text-meta)" }}
                              >
                                {item}
                              </span>
                            ))}
                          </div>
                        </div>
                      ) : (
                        <span style={{ color: "var(--spark-text-meta)" }}>—</span>
                      )}
                    </td>
                    <td
                      className="px-3 py-2.5 text-right font-bold whitespace-nowrap"
                      style={{ fontVariantNumeric: "tabular-nums" }}
                    >
                      {money(r.totalPayout ?? r.estimatedPay)}
                    </td>
                    <td className="px-3 py-2.5">
                      {r.paidAt ? (
                        <StatusChip status="paid">Paid</StatusChip>
                      ) : r.approved ? (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => scheduleRowMarkPaid(r)}
                            disabled={busy || heldPaidUuids.has(r.ambassadorUuid)}
                            className="px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50"
                            style={{
                              background: "var(--spark-lime)",
                              color: "var(--spark-on-accent)",
                            }}
                          >
                            {heldPaidUuids.has(r.ambassadorUuid)
                              ? "Marking paid…"
                              : "Mark paid"}
                          </button>
                          <button
                            type="button"
                            onClick={() => runPayroll("unapprove", [r.ambassadorUuid])}
                            disabled={busy || heldPaidUuids.has(r.ambassadorUuid)}
                            title="Undo approval"
                            className="text-xs cursor-pointer disabled:opacity-50"
                            style={{ color: "var(--spark-text-meta)" }}
                          >
                            Undo
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => runPayroll("approve", [r.ambassadorUuid])}
                          disabled={busy}
                          className="px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50"
                          style={{
                            background: "transparent",
                            color: "var(--spark-text)",
                            border: "1px solid var(--spark-border)",
                          }}
                        >
                          Approve
                        </button>
                      )}
                    </td>
                    <td
                      className="px-3 py-2.5 text-[11px]"
                      style={{ color: "var(--spark-text-meta)" }}
                    >
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {r.shiftsMissingRate > 0 ? (
                          <button
                            type="button"
                            data-testid="payroll-row-missing-rate-btn"
                            onClick={() => setOpenUuid(r.ambassadorUuid)}
                            title="Expand shifts to set missing hourly rate inline"
                            className="inline-flex items-center rounded-[6px] px-1.5 py-0.5 text-[11px] font-semibold cursor-pointer transition hover:opacity-90"
                            style={{
                              border: "1px dashed var(--spark-orange)",
                              color: "var(--spark-orange)",
                              background: "rgba(239, 90, 42, 0.08)",
                            }}
                          >
                            {r.shiftsMissingRate} no rate
                          </button>
                        ) : null}
                        {r.estimatedShifts > 0 ? (
                          <span>{r.estimatedShifts} unverified</span>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                  {openUuid === r.ambassadorUuid ? (
                    <tr>
                      <td colSpan={8} className="px-3 pb-3">
                        <TimesheetShiftRows
                          startDate={startDate}
                          endDate={endDate}
                          tenantId={tenantId}
                          ambassadorUuid={r.ambassadorUuid}
                          hoursShifts={flagsByBa.get(r.ambassadorUuid)}
                          onChanged={refreshTimesheet}
                          onRateSaved={refreshTimesheet}
                        />
                      </td>
                    </tr>
                  ) : null}
                </Fragment>
              );
            })}
          </tbody>
          {shown.length > 0 ? (
            <tfoot
              className="sticky bottom-0 z-[2]"
              style={{
                background: "var(--spark-surface-2)",
                borderTop: "2px solid var(--spark-border)",
              }}
            >
              <tr>
                <td className="px-3 py-2.5 font-bold whitespace-nowrap">
                  {hasAnyFilter ? `Filtered total (${shown.length})` : "Total"}
                </td>
                <td
                  className="px-3 py-2.5 text-right font-bold"
                  style={{ fontVariantNumeric: "tabular-nums" }}
                >
                  {hasAnyFilter ? sliceTotals.shifts : totalShifts}
                </td>
                <td
                  className="px-3 py-2.5 text-right font-bold"
                  style={{ fontVariantNumeric: "tabular-nums" }}
                >
                  {hasAnyFilter
                    ? Number(sliceTotals.hours.toFixed(2))
                    : sheet.totalHours}
                </td>
                <td
                  className="px-3 py-2.5 text-right font-bold"
                  style={{ fontVariantNumeric: "tabular-nums" }}
                >
                  {money(
                    hasAnyFilter ? sliceTotals.basePay : sheet.totalEstimatedPay,
                  )}
                </td>
                <td
                  className="px-3 py-2.5 text-right font-bold"
                  style={{ fontVariantNumeric: "tabular-nums" }}
                >
                  {money(hasAnyFilter ? sliceTotals.extras : totalExtras)}
                </td>
                <td
                  className="px-3 py-2.5 text-right font-bold"
                  style={{
                    fontVariantNumeric: "tabular-nums",
                    color: "var(--spark-ok-ink, var(--spark-lime))",
                  }}
                >
                  {money(
                    hasAnyFilter
                      ? sliceTotals.totalPayout
                      : (sheet.totalPayout ?? sheet.totalEstimatedPay),
                  )}
                </td>
                <td
                  className="px-3 py-2.5 text-xs tab-num"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  {sliceTotals.paidCount} paid ·{" "}
                  {sliceTotals.approvedCount - sliceTotals.paidCount} ready
                </td>
                <td />
              </tr>
            </tfoot>
          ) : null}
        </table>
      </div>

      <p className="text-[11px] mt-4" style={{ color: "var(--spark-text-meta)" }}>
        Hours run from real check-in to check-out; a <span style={{ color: "var(--spark-gold)" }}>~</span> means a
        shift fell back to its scheduled length (no check-in/out pair). Total payout sums base pay
        (hours × booked rate) plus mileage reimbursement, shift extensions, approved out-of-pocket
        expenses, and qualified referral bonuses.
      </p>

      {reconcileOpen ? (
        <WingspanReconcileModal
          startDate={startDate}
          endDate={endDate}
          onClose={() => setReconcileOpen(false)}
          onApplied={() => setRefreshKey((k) => k + 1)}
        />
      ) : null}

      {confirmMarkAllPaidOpen ? (
        <Suspense fallback={null}>
          <LazySparkConfirm
            kicker="Payroll payout"
            title={`Mark ${approvedUnpaidUuids.length} ${approvedUnpaidUuids.length === 1 ? "BA" : "BAs"} paid?`}
            body={
              <>
                This will mark{" "}
                <strong style={{ color: "var(--spark-text)" }}>
                  {approvedUnpaidUuids.length}{" "}
                  {approvedUnpaidUuids.length === 1 ? "BA" : "BAs"}
                </strong>{" "}
                across{" "}
                <strong className="tab-num" style={{ color: "var(--spark-text)" }}>
                  {approvedUnpaidShiftCount}{" "}
                  {approvedUnpaidShiftCount === 1 ? "shift" : "shifts"}
                </strong>{" "}
                totaling{" "}
                <strong className="tab-num" style={{ color: "var(--spark-ok-ink, var(--spark-lime))" }}>
                  {money(approvedUnpaidPayoutTotal)}
                </strong>{" "}
                as paid for {startDate} to {endDate}.
              </>
            }
            confirmLabel={`Mark paid (${money(approvedUnpaidPayoutTotal)})`}
            busy={paying}
            onConfirm={() => {
              setConfirmMarkAllPaidOpen(false);
              runPayroll("paid", approvedUnpaidUuids);
            }}
            onCancel={() => {
              if (!paying) setConfirmMarkAllPaidOpen(false);
            }}
          />
        </Suspense>
      ) : null}
    </>
  );
};

// Wraps the timesheet with a client (tenant) selector + date window directly
// inside SparkPageHeader's action slot so payroll controls don't stack three
// separate bars above the table.
const Body: React.FC<{
  start: string;
  end: string;
  appliedStart: string;
  appliedEnd: string;
  onStartChange: (next: string) => void;
  onEndChange: (next: string) => void;
  onRun: () => void;
}> = ({
  start,
  end,
  appliedStart,
  appliedEnd,
  onStartChange,
  onEndChange,
  onRun,
}) => {
  const { tenantId, tenantUuid } = useAuthStore();
  const { tenantOptions, selectedTenantId, setSelectedTenantId } =
    useTenantSelection({ tenantId, tenantUuid });

  const controlStyle = {
    background: "var(--spark-bg, #0d0f10)",
    border: "1px solid var(--spark-border)",
    color: "var(--spark-text)",
    borderRadius: 8,
    padding: "6px 10px",
  } as const;

  const headerControls = (
    <div className="flex items-center gap-2 flex-wrap">
      {tenantOptions.length > 1 ? (
        <select
          aria-label="Select client"
          value={selectedTenantId}
          onChange={(e) => setSelectedTenantId(e.target.value)}
          className="text-xs font-medium cursor-pointer max-w-[210px]"
          style={controlStyle}
        >
          {tenantOptions.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      ) : null}
      <input
        type="date"
        aria-label="Pay period start date"
        value={start}
        max={end}
        onChange={(e) => onStartChange(e.target.value)}
        className="text-xs tab-num"
        style={controlStyle}
      />
      <span className="text-xs" style={{ color: "var(--spark-text-meta)" }}>
        –
      </span>
      <input
        type="date"
        aria-label="Pay period end date"
        value={end}
        min={start}
        onChange={(e) => onEndChange(e.target.value)}
        className="text-xs tab-num"
        style={controlStyle}
      />
      <button
        type="button"
        onClick={onRun}
        className="px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
        style={{
          background: "transparent",
          color: "var(--spark-text)",
          border: "1px solid var(--spark-border)",
        }}
      >
        Run
      </button>
    </div>
  );

  return (
    <>
      <SparkPageHeader
        className="mb-5"
        eyebrow="WORKSPACE"
        title="Payroll timesheet"
        support="Close-out hours, base pay, reimbursements, and referral bonuses per BA. Export a Wingspan-ready CSV or auto-reconcile paid disbursements."
        action={headerControls}
      />
      {tenantOptions.length === 0 ? (
        <p className="p-10 text-center text-sm" style={{ color: "var(--spark-text-meta)" }}>
          No client available.
        </p>
      ) : (
        <ErrorBoundary key={`payroll-sheet-${appliedStart}:${appliedEnd}:${selectedTenantId}`}>
          <Suspense fallback={<PanelSkeleton label="Loading payroll" />}>
            <Inner
              key={`${appliedStart}:${appliedEnd}:${selectedTenantId}`}
              startDate={appliedStart}
              endDate={appliedEnd}
              tenantId={selectedTenantId}
            />
          </Suspense>
        </ErrorBoundary>
      )}
    </>
  );
};

export default function SparkPayroll() {
  // Default to the last 14 days (a common pay period).
  const [start, setStart] = useState<string>(() => {
    const d = new Date();
    d.setDate(d.getDate() - 13);
    return ymd(d);
  });
  const [end, setEnd] = useState<string>(() => ymd(new Date()));
  const [applied, setApplied] = useState<{ s: string; e: string }>({
    s: start,
    e: end,
  });

  return (
    <div className="p-5 md:p-8">
      <ErrorBoundary>
        <Suspense
          fallback={
            <>
              <SparkPageHeader
                className="mb-5"
                eyebrow="WORKSPACE"
                title="Payroll timesheet"
                support="Close-out hours, base pay, reimbursements, and referral bonuses per BA. Export a Wingspan-ready CSV or auto-reconcile paid disbursements."
              />
              <PanelSkeleton label="Loading payroll" />
            </>
          }
        >
          <Body
            start={start}
            end={end}
            appliedStart={applied.s}
            appliedEnd={applied.e}
            onStartChange={setStart}
            onEndChange={setEnd}
            onRun={() => setApplied({ s: start, e: end })}
          />
        </Suspense>
      </ErrorBoundary>
    </div>
  );
}
