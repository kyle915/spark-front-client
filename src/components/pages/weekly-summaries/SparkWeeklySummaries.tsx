import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router";
import { useLazyLoadQuery, useMutation } from "react-relay/hooks";
import { Download } from "lucide-react";
import { Link } from "react-router";
import Layout from "@/layout/Layout";
import { PanelSkeleton } from "@/layout/PageSkeletons";
import LeafTabs from "@/motion/LeafTabs";
import SparkPageHeader from "@/shared/SparkPageHeader";
import SparkConfirm from "@/shared/SparkConfirm";
import SparkSheet from "@/shared/SparkSheet";
import ErrorBoundary from "@/components/ErrorBoundary";
import {
  downloadCsvFile,
  escapeCsvCell,
  sanitizeCsvFilename,
} from "@/public/pitch/pitchCsvExport";
import { useAlertStore } from "@/store/alertStore";
import { useAuthStore } from "@/store/authStore";
import { WeeklyClientSummariesQuery } from "@/api/queries/WeeklyClientSummariesQuery";
import type { WeeklyClientSummariesQuery as WeekQueryType } from "@api/queries/__generated__/WeeklyClientSummariesQuery.graphql";
import {
  GenerateWeeklyClientSummaryMutation,
  SaveWeeklyClientSummaryMutation,
  SetWeeklyClientSummaryReviewedMutation,
} from "@/api/mutations/WeeklyClientSummaryMutations";
import type { WeeklyClientSummaryMutationsGenerateMutation } from "@api/mutations/__generated__/WeeklyClientSummaryMutationsGenerateMutation.graphql";
import type { WeeklyClientSummaryMutationsSaveMutation } from "@api/mutations/__generated__/WeeklyClientSummaryMutationsSaveMutation.graphql";
import type { WeeklyClientSummaryMutationsReviewedMutation } from "@api/mutations/__generated__/WeeklyClientSummaryMutationsReviewedMutation.graphql";
import {
  isEdited,
  monthLabel,
  recapBasis,
  shiftMonth,
  shiftWeek,
  statusLine,
  weekLabel,
  writtenLine,
  type SummaryPeriod,
} from "@/lib/weeklySummary";

/**
 * Current-period bounds allow staff to step up through the active in-progress
 * week/month (e.g. to inspect recaps already filed this week) while preventing
 * navigation into future periods that have not started yet.
 */
function currentMondayIso(today: Date = new Date()): string {
  const utc = new Date(Date.UTC(today.getFullYear(), today.getMonth(), today.getDate()));
  return shiftWeek(utc.toISOString().slice(0, 10), 0);
}

function currentMonthIso(today: Date = new Date()): string {
  return new Date(Date.UTC(today.getFullYear(), today.getMonth(), 1))
    .toISOString()
    .slice(0, 10);
}
import StoreInsightsReview from "@/components/pages/weekly-summaries/StoreInsightsReview";
import SendWeeklySummaryModal from "@/components/pages/weekly-summaries/SendWeeklySummaryModal";

/**
 * Client summaries: Ignite staff only (route is wrapped in AdminOnly, and
 * the server returns nothing to anyone else).
 *
 * One short written summary per brand for a finished week, and a client
 * email draft per brand for a finished month. Scheduled jobs draft them;
 * here staff read a draft, fix the wording, mark it reviewed, and Send
 * branded HTML to brand recipients (stamps sentAt / sentBy).
 */

const META = { color: "var(--spark-text-meta)" } as const;
const SECONDARY = { color: "var(--spark-text-secondary)" } as const;

type Week = NonNullable<WeekQueryType["response"]["weeklyClientSummaries"]>;
type Row = Week["rows"][number];
type Summary = NonNullable<Row["summary"]>;

const BrandSummary: React.FC<{
  row: Row;
  weekStart: string;
  weekEnd: string;
  period: SummaryPeriod;
  first: boolean;
}> = ({ row, weekStart, weekEnd, period, first }) => {
  const showAlert = useAlertStore((s) => s.showAlert);
  const [summary, setSummary] = useState<Summary | null>(row.summary ?? null);
  const [text, setText] = useState(row.summary?.text ?? "");
  const [problem, setProblem] = useState<string | null>(null);
  const [sendOpen, setSendOpen] = useState(false);
  const [confirmRewrite, setConfirmRewrite] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);

  const [generate, writing] = useMutation<WeeklyClientSummaryMutationsGenerateMutation>(
    GenerateWeeklyClientSummaryMutation,
  );
  const [save, saving] = useMutation<WeeklyClientSummaryMutationsSaveMutation>(
    SaveWeeklyClientSummaryMutation,
  );
  const [review, reviewing] = useMutation<WeeklyClientSummaryMutationsReviewedMutation>(
    SetWeeklyClientSummaryReviewedMutation,
  );
  const busy = writing || saving || reviewing;

  const take = (
    result: { ok: boolean; reason: string | null | undefined; summary: Summary | null | undefined },
    fallback: string,
    keepText = false,
  ): boolean => {
    if (!result.ok || !result.summary) {
      setProblem(result.reason || fallback);
      return false;
    }
    setProblem(null);
    setSummary(result.summary);
    if (!keepText) setText(result.summary.text);
    return true;
  };

  const dirty = summary ? isEdited(text, summary.text) : false;
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;

  useEffect(() => {
    if (dirtyRef.current) return;
    setSummary(row.summary ?? null);
    setText(row.summary?.text ?? "");
  }, [row.summary]);

  const reviewed = summary?.status === "reviewed";

  const runGenerate = () => {
    setConfirmRewrite(false);
    generate({
      variables: { tenantId: row.tenantId, weekStart, period },
      onCompleted: (res) => {
        take(res.generateWeeklyClientSummary, "The summary could not be written right now.");
      },
      onError: () => setProblem("The summary could not be written right now."),
    });
  };

  const write = () => {
    if (busy) return;
    if (summary && (dirty || summary.editedBody.trim() || reviewed)) {
      setConfirmRewrite(true);
      return;
    }
    runGenerate();
  };

  const saveEdits = (then?: (saved: Summary) => void) => {
    if (!summary || busy) return;
    save({
      variables: { id: summary.id, editedBody: text },
      onCompleted: (res) => {
        const result = res.saveWeeklyClientSummary;
        if (take(result, "The edit could not be saved.") && result.summary) {
          if (then) then(result.summary);
          else showAlert("Saved.", "success");
        }
      },
      onError: () => setProblem("The edit could not be saved."),
    });
  };

  const setReviewed = (id: string, next: boolean) => {
    review({
      variables: { id, reviewed: next },
      onCompleted: (res) => {
        take(res.setWeeklyClientSummaryReviewed, "That could not be saved.", true);
      },
      onError: () => setProblem("That could not be saved."),
    });
  };

  const toggleReviewed = () => {
    if (!summary || busy) return;
    // Marking it reviewed keeps what is in the box, so save that first.
    if (!reviewed && dirty) saveEdits((saved) => setReviewed(saved.id, true));
    else setReviewed(summary.id, !reviewed);
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text.trim());
      showAlert("Copied.", "success");
    } catch {
      showAlert("Could not copy. Select the text and copy it by hand.", "error");
    }
  };

  const openSend = () => {
    if (!summary || busy || !text.trim()) return;
    if (dirty) {
      saveEdits((saved) => {
        setSummary(saved);
        setSendOpen(true);
      });
      return;
    }
    setSendOpen(true);
  };

  const boxId = `client-summary-${period}-${row.tenantId}`;
  const monthly = period === "month";
  const periodLabel = monthly
    ? monthLabel(weekStart)
    : weekLabel(weekStart, weekEnd);

  return (
    <li
      className="py-6 first:pt-0 last:pb-0"
      style={first ? undefined : { borderTop: "1px solid var(--spark-border)" }}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 className="text-base font-semibold" style={{ color: "var(--spark-text)" }}>
          <label htmlFor={boxId}>{row.tenantName}</label>
        </h2>
        {summary ? (
          <p className="text-xs" style={summary.sentAt || reviewed ? SECONDARY : META}>
            {statusLine(summary)}
          </p>
        ) : null}
      </div>
      <p className="text-xs mt-1" style={META}>
        {recapBasis(row.approvedRecaps, row.pendingRecaps, period)}
      </p>

      {summary ? (
        <>
          <textarea
            id={boxId}
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={monthly ? 12 : 9}
            disabled={busy}
            className="spark-input w-full mt-3 rounded-xl px-3 py-2.5 text-sm leading-relaxed"
            style={{ resize: "vertical" }}
          />
          <p className="text-xs mt-1.5" style={META}>
            {writtenLine(summary)}
            {dirty ? " You have changes that are not saved." : ""}
          </p>
          <div className="flex flex-wrap items-center gap-2 mt-3">
            <button
              type="button"
              className="spark-btn-ghost"
              onClick={() => saveEdits()}
              disabled={busy || !dirty}
              style={{ opacity: busy || !dirty ? 0.5 : 1 }}
            >
              {saving ? "Saving" : "Save edits"}
            </button>
            <button type="button" className="spark-btn-ghost" onClick={copy} disabled={!text.trim()}>
              Copy
            </button>
            <button
              type="button"
              className="spark-btn-primary"
              onClick={openSend}
              disabled={busy || !text.trim()}
              style={{ opacity: busy || !text.trim() ? 0.5 : 1 }}
            >
              {summary.sentAt ? "Send again" : "Send"}
            </button>
            <button
              type="button"
              className="spark-btn-ghost"
              onClick={toggleReviewed}
              disabled={busy}
            >
              {reviewed ? "Back to draft" : "Mark reviewed"}
            </button>
            <button type="button" className="spark-btn-ghost" onClick={write} disabled={busy}>
              {writing ? "Writing" : "Write again"}
            </button>
            {row.approvedRecaps > 0 ? (
              <button
                type="button"
                className="spark-btn-ghost"
                onClick={() => setPreviewOpen(true)}
              >
                Preview recaps ({row.approvedRecaps})
              </button>
            ) : null}
          </div>
        </>
      ) : (
        <div className="flex flex-wrap items-center gap-3 mt-3">
          <p className="text-sm" style={META}>
            {monthly ? "No email drafted for this month yet." : "No summary written for this week yet."}
          </p>
          {row.approvedRecaps > 0 ? (
            <button type="button" className="spark-btn-ghost" onClick={write} disabled={busy}>
              {writing ? "Writing" : monthly ? "Write draft" : "Write summary"}
            </button>
          ) : null}
        </div>
      )}

      {problem ? (
        <p className="text-sm mt-2" role="status" style={{ color: "var(--spark-orange)" }}>
          {problem}
        </p>
      ) : null}

      {sendOpen && summary ? (
        <SendWeeklySummaryModal
          summaryId={summary.id}
          tenantName={row.tenantName}
          periodLabel={periodLabel}
          suggestedRecipients={row.suggestedRecipients ?? []}
          onClose={() => setSendOpen(false)}
          onSent={(next) => {
            setSummary(next);
            setText(next.text);
            setProblem(null);
          }}
        />
      ) : null}

      {confirmRewrite ? (
        <SparkConfirm
          tone="danger"
          kicker="Rewrite summary"
          title="Write this summary again?"
          body="The current text, including any edits, will be replaced and returned to draft status."
          confirmLabel="Write again"
          busy={writing}
          onConfirm={runGenerate}
          onCancel={() => setConfirmRewrite(false)}
        />
      ) : null}

      <SparkSheet
        open={previewOpen}
        onOpenChange={setPreviewOpen}
        side="right"
        eyebrow={`${periodLabel} · ${row.approvedRecaps} approved${row.pendingRecaps > 0 ? ` · ${row.pendingRecaps} awaiting review` : ""}`}
        title={`${row.tenantName} · Approved recaps`}
      >
        <div className="space-y-4 text-sm">
          <div
            className="rounded-xl p-4 whitespace-pre-wrap leading-relaxed"
            style={{
              background: "var(--spark-surface-2)",
              border: "1px solid var(--spark-border)",
              color: "var(--spark-text)",
            }}
          >
            {text.trim() || "No draft text written yet for this period."}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              to="/recaps/list?status=approved"
              className="spark-btn-primary no-underline"
              onClick={() => setPreviewOpen(false)}
            >
              Open approved recaps →
            </Link>
            {row.pendingRecaps > 0 ? (
              <Link
                to="/recaps/list?status=needs_review"
                className="spark-btn-ghost no-underline"
                onClick={() => setPreviewOpen(false)}
              >
                Review pending ({row.pendingRecaps})
              </Link>
            ) : null}
          </div>
        </div>
      </SparkSheet>
    </li>
  );
};

type SummaryQueueFilter = "all" | "needs_draft" | "draft" | "reviewed" | "sent";

function classifySummaryRow(row: Row): Exclude<SummaryQueueFilter, "all"> {
  const s = row.summary;
  if (!s) return "needs_draft";
  if (s.sentAt) return "sent";
  if (s.status === "reviewed") return "reviewed";
  return "draft";
}

const WeekBody: React.FC<{
  period: SummaryPeriod;
  weekStart: string | null;
  onWeek: (weekStart: string) => void;
}> = ({ period, weekStart, onWeek }) => {
  const { tenantId: activeTenantId } = useAuthStore();
  const [scopeMode, setScopeMode] = useState<"workspace" | "all">(() =>
    activeTenantId ? "workspace" : "all",
  );
  const [statusFilter, setStatusFilter] = useState<SummaryQueueFilter>("all");
  const [brandQuery, setBrandQuery] = useState("");
  const brandSearchRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (
        t &&
        (t.tagName === "INPUT" ||
          t.tagName === "TEXTAREA" ||
          t.tagName === "SELECT" ||
          t.isContentEditable)
      ) {
        return;
      }
      if (brandSearchRef.current) {
        e.preventDefault();
        brandSearchRef.current.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const data = useLazyLoadQuery<WeekQueryType>(
    WeeklyClientSummariesQuery,
    { weekStart, period },
    { fetchPolicy: "store-and-network" },
  );
  const week = data.weeklyClientSummaries;

  const scopedRows = useMemo(() => {
    if (!week) return [];
    return scopeMode === "workspace" && activeTenantId
      ? week.rows.filter((r) => String(r.tenantId) === String(activeTenantId))
      : week.rows;
  }, [week, scopeMode, activeTenantId]);

  const queueCounts = useMemo(() => {
    const counts = {
      all: scopedRows.length,
      needs_draft: 0,
      draft: 0,
      reviewed: 0,
      sent: 0,
    };
    for (const r of scopedRows) {
      counts[classifySummaryRow(r)] += 1;
    }
    return counts;
  }, [scopedRows]);

  const visibleRows = useMemo(() => {
    const q = brandQuery.trim().toLowerCase();
    return scopedRows.filter((r) => {
      if (statusFilter !== "all" && classifySummaryRow(r) !== statusFilter) {
        return false;
      }
      if (q && !r.tenantName.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [scopedRows, statusFilter, brandQuery]);

  const scopeOptions = useMemo(
    () =>
      [
        { key: "workspace" as const, label: "This workspace" },
        { key: "all" as const, label: "All brands", count: week?.rows.length ?? 0 },
      ] as const,
    [week?.rows.length],
  );

  const statusOptions = useMemo(
    () =>
      [
        { key: "all" as const, label: "All", count: queueCounts.all },
        { key: "needs_draft" as const, label: "Needs draft", count: queueCounts.needs_draft },
        { key: "draft" as const, label: "Draft", count: queueCounts.draft },
        { key: "reviewed" as const, label: "Reviewed", count: queueCounts.reviewed },
        { key: "sent" as const, label: "Sent", count: queueCounts.sent },
      ] as const,
    [queueCounts],
  );

  // With no week asked for, the server answers with the last finished one;
  // the arrows step from whichever week came back.

  if (!week) {
    return (
      <p className="text-sm" style={META}>
        Client summaries are for Ignite staff.
      </p>
    );
  }

  const monthly = period === "month";
  const currentBound = monthly ? currentMonthIso() : currentMondayIso();
  const latest = week.weekStart >= currentBound;
  const isCurrentPeriod = week.weekStart === currentBound;
  const step = (by: number) =>
    onWeek(monthly ? shiftMonth(week.weekStart, by) : shiftWeek(week.weekStart, by));

  const exportStatusCsv = () => {
    const rows: unknown[][] = [
      ["Brand", "Period", "Status", "Approved Recaps", "Pending Recaps", "Sent At", "Summary Preview"],
      ...visibleRows.map((r) => {
        const st = classifySummaryRow(r);
        const label =
          st === "needs_draft"
            ? "Needs draft"
            : st === "sent"
              ? "Sent"
              : st === "reviewed"
                ? "Reviewed"
                : "Draft";
        return [
          r.tenantName,
          monthly ? monthLabel(week.weekStart) : weekLabel(week.weekStart, week.weekEnd),
          label,
          r.approvedRecaps,
          r.pendingRecaps,
          r.summary?.sentAt ?? "",
          (r.summary?.text ?? "").slice(0, 180),
        ];
      }),
    ];
    const csv = rows.map((row) => row.map(escapeCsvCell).join(",")).join("\r\n");
    downloadCsvFile(
      sanitizeCsvFilename(`client-summaries-${period}-${week.weekStart}`, "status"),
      csv,
    );
  };

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            className="spark-btn-ghost"
            onClick={() => step(-1)}
          >
            {monthly ? "Earlier month" : "Earlier week"}
          </button>
          <p className="text-sm font-medium inline-flex items-center gap-2" style={{ color: "var(--spark-text)" }}>
            <span>
              {monthly ? monthLabel(week.weekStart) : weekLabel(week.weekStart, week.weekEnd)}
            </span>
            {isCurrentPeriod ? (
              <span
                className="text-[11px] font-medium px-2 py-0.5 rounded-full"
                style={{
                  background: "var(--spark-surface-2)",
                  border: "1px solid var(--spark-border)",
                  color: "var(--spark-text-meta)",
                }}
              >
                In progress
              </span>
            ) : null}
          </p>
          <button
            type="button"
            className="spark-btn-ghost"
            onClick={() => step(1)}
            disabled={latest}
            style={{ opacity: latest ? 0.5 : 1 }}
          >
            {monthly ? "Later month" : "Later week"}
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {activeTenantId ? (
            <LeafTabs<"workspace" | "all">
              size="sm"
              ariaLabel="Workspace scope"
              value={scopeMode}
              onChange={setScopeMode}
              options={scopeOptions}
            />
          ) : null}
          <button
            type="button"
            onClick={exportStatusCsv}
            disabled={visibleRows.length === 0}
            className="spark-btn-ghost inline-flex items-center gap-1.5 text-xs disabled:opacity-50"
          >
            <Download size={13} strokeWidth={1.75} aria-hidden="true" />
            Export Status CSV
          </button>
        </div>
      </div>

      {/* 4-cell summary progress strip */}
      <div className="spark-kpi-band">
        <div
          className="grid grid-cols-2 lg:grid-cols-4 gap-px"
          style={{ background: "var(--spark-hairline, var(--spark-border))" }}
        >
          <div className="px-4 py-3.5" style={{ background: "var(--spark-surface)" }}>
            <p className="text-xs font-medium m-0" style={META}>
              Brands in period
            </p>
            <p
              className="display tab-num text-xl font-bold mt-1 mb-0"
              style={{ color: "var(--spark-text)", letterSpacing: "-0.02em" }}
            >
              {queueCounts.all.toLocaleString()}
            </p>
            <p className="text-xs mt-1 mb-0" style={META}>
              {scopeMode === "workspace" && activeTenantId
                ? "Active workspace"
                : "Across all brands"}
            </p>
          </div>
          <div className="px-4 py-3.5" style={{ background: "var(--spark-surface)" }}>
            <p className="text-xs font-medium m-0" style={META}>
              Reviewed or sent
            </p>
            <p
              className="display tab-num text-xl font-bold mt-1 mb-0"
              style={{
                color:
                  queueCounts.all > 0 &&
                  queueCounts.reviewed + queueCounts.sent === queueCounts.all
                    ? "var(--spark-ok-ink)"
                    : "var(--spark-text)",
                letterSpacing: "-0.02em",
              }}
            >
              {(queueCounts.reviewed + queueCounts.sent).toLocaleString()} of{" "}
              {queueCounts.all.toLocaleString()}
            </p>
            <p className="text-xs mt-1 mb-0 tab-num" style={META}>
              {queueCounts.sent} sent · {queueCounts.reviewed} reviewed
            </p>
          </div>
          <div className="px-4 py-3.5" style={{ background: "var(--spark-surface)" }}>
            <p className="text-xs font-medium m-0" style={META}>
              Drafts ready
            </p>
            <p
              className="display tab-num text-xl font-bold mt-1 mb-0"
              style={{ color: "var(--spark-text)", letterSpacing: "-0.02em" }}
            >
              {queueCounts.draft.toLocaleString()}
            </p>
            <p className="text-xs mt-1 mb-0" style={META}>
              Waiting for review
            </p>
          </div>
          <div className="px-4 py-3.5" style={{ background: "var(--spark-surface)" }}>
            <p className="text-xs font-medium m-0" style={META}>
              Needs draft
            </p>
            <p
              className="display tab-num text-xl font-bold mt-1 mb-0"
              style={{
                color:
                  queueCounts.all === 0
                    ? "var(--spark-text-meta)"
                    : queueCounts.needs_draft > 0
                      ? "var(--spark-orange)"
                      : "var(--spark-ok-ink)",
                letterSpacing: "-0.02em",
              }}
            >
              {queueCounts.needs_draft.toLocaleString()}
            </p>
            <p className="text-xs mt-1 mb-0" style={META}>
              {queueCounts.all === 0
                ? "No brands in period"
                : queueCounts.needs_draft > 0
                  ? "Ready to write"
                  : "All drafted"}
            </p>
          </div>
        </div>
      </div>

      {scopedRows.length > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <LeafTabs<SummaryQueueFilter>
            size="sm"
            ariaLabel="Filter summaries by status"
            value={statusFilter}
            onChange={setStatusFilter}
            className="flex-wrap"
            options={statusOptions}
          />
          <input
            ref={brandSearchRef}
            type="search"
            value={brandQuery}
            onChange={(e) => setBrandQuery(e.target.value)}
            placeholder="Filter brands… (/)"
            aria-label="Filter brands"
            className="spark-input text-xs px-3 py-1.5 rounded-xl w-48"
          />
        </div>
      ) : null}

      <section className="spark-card p-5 sm:p-6">
        {visibleRows.length === 0 ? (
          <div className="text-sm flex flex-wrap items-center gap-3" style={META}>
            <span>
              {scopedRows.length === 0
                ? `No approved or waiting recaps for ${scopeMode === "workspace" ? "this workspace" : "any brand"} in this ${period}.`
                : "No brands match those status or search filters."}
            </span>
            {scopedRows.length > 0 ? (
              <button
                type="button"
                onClick={() => {
                  setStatusFilter("all");
                  setBrandQuery("");
                }}
                className="underline font-semibold"
                style={{ color: "var(--spark-text)" }}
              >
                Reset filters
              </button>
            ) : scopeMode === "workspace" && week.rows.length > 0 ? (
              <button
                type="button"
                onClick={() => setScopeMode("all")}
                className="underline font-semibold"
                style={{ color: "var(--spark-text)" }}
              >
                Show all {week.rows.length} brands →
              </button>
            ) : null}
          </div>
        ) : (
          <ul className="m-0 p-0 list-none">
            {visibleRows.map((row, i) => (
              <BrandSummary
                key={`${period}|${week.weekStart}|${row.tenantId}`}
                row={row}
                weekStart={week.weekStart}
                weekEnd={week.weekEnd}
                period={period}
                first={i === 0}
              />
            ))}
          </ul>
        )}
      </section>
    </>
  );
};

type View = SummaryPeriod | "insights";

const VIEW_LABELS: Record<View, string> = {
  week: "Weekly",
  month: "Monthly",
  insights: "Store insights",
};

const VIEW_OPTIONS = [
  { key: "week" as const, label: VIEW_LABELS.week },
  { key: "month" as const, label: VIEW_LABELS.month },
  { key: "insights" as const, label: VIEW_LABELS.insights },
] as const;

export default function SparkWeeklySummaries() {
  const [params, setParams] = useSearchParams();
  const view: View = params.get("view") === "insights" ? "insights" : params.get("view") === "month" ? "month" : "week";
  const period: SummaryPeriod = view === "month" ? "month" : "week";
  const [weekStart, setWeekStart] = useState<string | null>(null);
  const choose = (next: View) => {
    if (next === view) return;
    // Start each view on its own last finished week or month.
    setWeekStart(null);
    const nextParams = new URLSearchParams(params);
    if (next === "week") nextParams.delete("view");
    else nextParams.set("view", next);
    setParams(nextParams, { replace: true });
  };
  return (
    <Layout>
      <div className="spark-scale w-full max-w-[1440px] flex flex-col gap-4">
        <SparkPageHeader
          title="Client summaries"
          infoTip="Weekly briefs, monthly email drafts, and store recommendations written from approved recaps."
          action={
            <LeafTabs<View>
              ariaLabel="View"
              size="sm"
              value={view}
              onChange={choose}
              options={VIEW_OPTIONS}
            />
          }
        />
        <p className="text-xs sm:hidden" style={META}>
          Written from approved recaps. Use Send to email the branded summary to the brand.
        </p>
        {view === "insights" ? (
          <p className="text-sm" style={SECONDARY}>
            Where to go next and alerts, worked out each day from approved recaps. A brand sees a
            finding only once it is published here. Publishing sends nothing.
          </p>
        ) : null}
        <ErrorBoundary
          key={`${view}|${weekStart ?? "latest"}`}
          fallback={
            <p className="text-sm" style={META}>
              {view === "insights" ? "Store insights could not load." : "Client summaries could not load."}
            </p>
          }
        >
          <Suspense
            fallback={<PanelSkeleton label="Loading client summaries" />}
          >
            {view === "insights" ? (
              <StoreInsightsReview />
            ) : (
              <WeekBody period={period} weekStart={weekStart} onWeek={setWeekStart} />
            )}
          </Suspense>
        </ErrorBoundary>
      </div>
    </Layout>
  );
}
