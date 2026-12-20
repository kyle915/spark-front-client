import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Link, useSearchParams } from "react-router";
import { useLazyLoadQuery, useMutation } from "react-relay/hooks";
import {
  AlertCircle,
  ArrowUpDown,
  ArrowUpRight,
  Ban,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  FileCheck2,
  FileDown,
  FileText,
  Link2,
  MoreHorizontal,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Send,
  Trash2,
  X,
} from "lucide-react";
import Layout from "@/layout/Layout";
import ErrorBoundary from "@/components/ErrorBoundary";
import { PanelSkeleton } from "@/layout/PageSkeletons";
import SparkEmptyState from "@/shared/SparkEmptyState";
import SparkPageHeader from "@/shared/SparkPageHeader";
import SparkHubTabs from "@/shared/SparkHubTabs";
import { BILLING_HUB_TABS } from "@/shared/sparkHubNav";
import { FusedKpiHeaderBand } from "@/components/charts/FusedKpiHeaderBand";
import { computeMicroBarPct } from "@/components/pages/reports/tableMagnitudeMath";
import { LeafTabs } from "@/motion/LeafTabs";

const LazySparkConfirm = lazy(() => import("@/shared/SparkConfirm"));
const LazySparkOverlay = lazy(() => import("@/shared/SparkOverlay"));
import { LAYER_PRIORITY, useDismissableLayer } from "@/hooks/useEscapeClose";
import { InvoicesQuery } from "@/api/queries/InvoicesQuery";
import type {
  InvoicesQuery as InvoicesQueryType,
  InvoicesQuery$data,
} from "@api/queries/__generated__/InvoicesQuery.graphql";
import { CreateInvoiceMutation } from "@/api/mutations/CreateInvoiceMutation";
import type { CreateInvoiceMutation as CreateInvoiceMutationType } from "@api/mutations/__generated__/CreateInvoiceMutation.graphql";
import { UpdateInvoiceMutation } from "@/api/mutations/UpdateInvoiceMutation";
import type { UpdateInvoiceMutation as UpdateInvoiceMutationType } from "@api/mutations/__generated__/UpdateInvoiceMutation.graphql";
import { SetInvoiceStatusMutation } from "@/api/mutations/SetInvoiceStatusMutation";
import type { SetInvoiceStatusMutation as SetInvoiceStatusMutationType } from "@api/mutations/__generated__/SetInvoiceStatusMutation.graphql";
import { DeleteInvoiceMutation } from "@/api/mutations/DeleteInvoiceMutation";
import type { DeleteInvoiceMutation as DeleteInvoiceMutationType } from "@api/mutations/__generated__/DeleteInvoiceMutation.graphql";
import { GenerateDraftInvoiceMutation } from "@/api/mutations/GenerateDraftInvoiceMutation";
import type { GenerateDraftInvoiceMutation as GenerateDraftInvoiceMutationType } from "@api/mutations/__generated__/GenerateDraftInvoiceMutation.graphql";
import { UnbilledRevenueRollupQuery } from "@/api/queries/UnbilledRevenueRollupQuery";
import type { UnbilledRevenueRollupQuery as UnbilledRevenueRollupQueryType } from "@api/queries/__generated__/UnbilledRevenueRollupQuery.graphql";
import { useAuthStore } from "@/store/authStore";
import { useAlertStore } from "@/store/alertStore";
import useSparkRole from "@/hooks/useSparkRole";
import { apiOrigin } from "@/api/httpClient";
import { parseLocaleNumber } from "@/utils";
import { invoicePublicUrl } from "@/utils/publicHosts";
import {
  ROLLUP_WINDOW_PRESETS,
  rollupWindowDates,
  type RollupWindowPreset,
} from "./unbilledRollupWindow";
import {
  buildBillingAgingBrief,
  buildInvoicesCsv,
  buildUnbilledRollupCsv,
  CLIENT_STATUS_TABS,
  computeDraftInvoiceTotals,
  computeDraftLineAmount,
  computeInvoiceKpis,
  countForInvoiceTab,
  filterBillingInvoices,
  formatBillingDate as formatDate,
  formatMoney,
  isInvoiceOverdue,
  overdueDaysCount,
  parseBillingNumber as num,
  STATUS_TABS,
  stripPct,
  summarizeUnbilledRollup,
  visibleBillingInvoices,
  type InvoiceStatusFilter as StatusFilter,
} from "./billingHelpers";
import { downloadCsvFile } from "@/public/pitch/pitchCsvExport";
import {
  buildSingleInvoiceLineItemsCsv,
  formatInvoiceApSummary,
  formatPaymentFollowUpNote,
  sanitizeInvoiceCsvFilename,
} from "./billingApHelpers";

/**
 * Spark v2 — Billing & Invoices (Stripe + Midday web pattern).
 *
 * Full invoicing ledger: 4-card status KPI strip (Open, Overdue, Paid, Draft),
 * segmented status tabs, instant search, expandable inline line-item preview,
 * right-aligned overflow action menu, responsive line-item editor, share link,
 * and PDF download. The public, no-login twin lives at /invoice/:token.
 */

type Invoice = InvoicesQuery$data["invoices"][number];
type LineItem = Invoice["lineItems"][number];

const invoiceShareUrl = (token: string): string => invoicePublicUrl(token);

const invoicePdfUrl = (token: string): string =>
  `${apiOrigin()}/api/public/invoice/${encodeURIComponent(token)}/pdf`;

const formatDateTime = (raw: string | null | undefined): string => {
  if (!raw) return "";
  try {
    return new Date(raw).toLocaleString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
  } catch {
    return raw;
  }
};

const statusBadgeStyle = (
  status: string,
  overdue: boolean,
): { label: string; style: React.CSSProperties; showAlertIcon?: boolean } => {
  if (overdue) {
    return {
      label: "Overdue",
      showAlertIcon: true,
      style: {
        background: "rgba(225, 29, 72, 0.12)",
        color: "var(--spark-flag-ink, #be123c)",
        border: "1px solid rgba(225, 29, 72, 0.32)",
      },
    };
  }
  switch (status) {
    case "paid":
      return {
        label: "Paid",
        style: {
          background: "var(--spark-ok-bg)",
          color: "var(--spark-ok-ink)",
          border: "1px solid var(--spark-ok-border)",
        },
      };
    case "sent":
      return {
        label: "Sent",
        style: {
          background: "rgba(31, 127, 192, 0.12)",
          color: "var(--spark-sky, #0369a1)",
          border: "1px solid rgba(31, 127, 192, 0.28)",
        },
      };
    case "void":
      return {
        label: "Void",
        style: {
          background: "var(--spark-surface-2)",
          color: "var(--spark-text-meta)",
          border: "1px solid var(--spark-border)",
        },
      };
    case "draft":
      return {
        label: "Draft",
        style: {
          background: "var(--spark-warn-badge-bg)",
          color: "var(--spark-warn-badge-ink)",
          border: "1px solid rgba(154, 114, 0, 0.26)",
        },
      };
    default:
      return {
        label: status,
        style: {
          background: "var(--spark-surface-2)",
          color: "var(--spark-text-secondary)",
          border: "1px solid var(--spark-border)",
        },
      };
  }
};

const inputStyle: React.CSSProperties = {
  background: "var(--spark-field-bg, var(--spark-bg))",
  border: "1px solid var(--spark-border)",
  color: "var(--spark-text)",
  outline: "none",
};

const primaryButton: React.CSSProperties = {
  background: "var(--spark-lime)",
  color: "var(--spark-on-accent)",
  border: "1px solid var(--spark-lime)",
};

const ghostButton: React.CSSProperties = {
  background: "var(--spark-surface)",
  color: "var(--spark-text)",
  border: "1px solid var(--spark-border)",
};

const Field: React.FC<{ label: string; children: React.ReactNode }> = ({
  label,
  children,
}) => (
  <div>
    <label
      className="block text-xs font-medium mb-1.5"
      style={{ color: "var(--spark-text-secondary)" }}
    >
      {label}
    </label>
    {children}
  </div>
);

const ConfirmDialog = LazySparkConfirm;

// ─── Line-item editor (responsive stacked mobile + 5-col desktop) ──────
type DraftLine = {
  key: string;
  description: string;
  quantity: string;
  unitPrice: string;
  eventId: string | null;
};

let lineSeq = 0;
const newLine = (): DraftLine => ({
  key: `l${++lineSeq}`,
  description: "",
  quantity: "1",
  unitPrice: "",
  eventId: null,
});

const parseDraftNum = (raw: string | null | undefined): number =>
  parseLocaleNumber(raw) ?? 0;

const normalizeDraftNum = (raw: string): string => {
  const parsed = parseLocaleNumber(raw);
  return parsed == null ? "" : String(parsed);
};

const lineAmount = (l: DraftLine): number =>
  computeDraftLineAmount({
    quantity: normalizeDraftNum(l.quantity),
    unitPrice: normalizeDraftNum(l.unitPrice),
  });

const LineItemEditor: React.FC<{
  lines: DraftLine[];
  currency: string;
  taxRate: string;
  onChange: (lines: DraftLine[]) => void;
}> = ({ lines, currency, taxRate, onChange }) => {
  const update = (key: string, patch: Partial<DraftLine>) =>
    onChange(lines.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  const remove = (key: string) => onChange(lines.filter((l) => l.key !== key));
  const add = () => onChange([...lines, newLine()]);

  const { subtotal, taxPct, taxAmount, total } = computeDraftInvoiceTotals(
    lines.map((l) => ({
      quantity: normalizeDraftNum(l.quantity),
      unitPrice: normalizeDraftNum(l.unitPrice),
    })),
    normalizeDraftNum(taxRate),
  );

  return (
    <div>
      <div className="flex items-center justify-between gap-2 mb-2.5">
        <span
          className="text-xs font-semibold"
          style={{ color: "var(--spark-text-secondary)" }}
        >
          Line items
        </span>
        <button
          type="button"
          onClick={add}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer transition hover:opacity-85"
          style={{
            background: "var(--spark-surface-2)",
            color: "var(--spark-ok-ink)",
            border: "1px solid var(--spark-border)",
          }}
        >
          <Plus size={12.5} strokeWidth={2.2} aria-hidden />
          <span>Add row</span>
        </button>
      </div>

      {/* Desktop column headers */}
      <div
        className="hidden sm:grid sm:grid-cols-[minmax(0,1fr)_80px_110px_110px_32px] gap-2 px-1 pb-1.5 text-xs font-medium"
        style={{ color: "var(--spark-text-meta)" }}
      >
        <span>Description</span>
        <span className="text-right">Qty</span>
        <span className="text-right">Unit price</span>
        <span className="text-right">Amount</span>
        <span />
      </div>

      <div className="space-y-2.5 sm:space-y-2">
        {lines.map((l, idx) => (
          <div
            key={l.key}
            className="rounded-xl p-3 space-y-2.5 sm:rounded-none sm:p-0 sm:space-y-0 sm:grid sm:grid-cols-[minmax(0,1fr)_80px_110px_110px_32px] sm:gap-2 sm:items-center border sm:border-0"
            style={{
              background: "var(--spark-surface-2)",
              borderColor: "var(--spark-border)",
            }}
          >
            {/* Description (+ mobile header/remove) */}
            <div className="space-y-1 sm:space-y-0 sm:contents">
              <div className="flex items-center justify-between sm:hidden">
                <span
                  className="text-xs font-medium"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  Item {idx + 1}
                </span>
                <button
                  type="button"
                  onClick={() => remove(l.key)}
                  aria-label="Remove line item"
                  className="inline-flex items-center gap-1 text-xs font-medium bg-transparent border-0 p-0 cursor-pointer"
                  style={{ color: "var(--spark-flag-ink, var(--spark-orange))" }}
                >
                  <Trash2 size={12} aria-hidden />
                  <span>Remove</span>
                </button>
              </div>
              <input
                type="text"
                value={l.description}
                onChange={(e) => update(l.key, { description: e.target.value })}
                placeholder="e.g. Field activation, 4 events"
                aria-label="Line item description"
                className="w-full px-3.5 py-2.5 rounded-xl text-sm"
                style={inputStyle}
              />
            </div>

            {/* Qty + Unit Price: 2-col on mobile, transparent grid children on desktop */}
            <div className="grid grid-cols-2 gap-2 sm:contents">
              <label className="block space-y-1 sm:space-y-0">
                <span
                  className="block text-xs font-medium sm:hidden"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  Qty
                </span>
                <input
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  value={l.quantity}
                  onChange={(e) => update(l.key, { quantity: e.target.value })}
                  placeholder="1"
                  aria-label="Quantity"
                  className="w-full px-3.5 py-2.5 rounded-xl text-sm text-right tab-num"
                  style={inputStyle}
                />
              </label>

              <label className="block space-y-1 sm:space-y-0">
                <span
                  className="block text-xs font-medium sm:hidden"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  Unit price
                </span>
                <input
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  value={l.unitPrice}
                  onChange={(e) => update(l.key, { unitPrice: e.target.value })}
                  placeholder="0.00"
                  aria-label="Unit price"
                  className="w-full px-3.5 py-2.5 rounded-xl text-sm text-right tab-num"
                  style={inputStyle}
                />
              </label>
            </div>

            {/* Line amount (stacked right-aligned bar on mobile, column 4 on desktop) */}
            <div className="flex items-center justify-between pt-1 sm:pt-0 sm:block sm:text-right border-t sm:border-0" style={{ borderColor: "var(--spark-hairline, var(--spark-border))" }}>
              <span
                className="text-xs font-medium sm:hidden"
                style={{ color: "var(--spark-text-meta)" }}
              >
                Line amount
              </span>
              <span
                className="mono text-sm font-medium tabular-nums sm:px-1"
                style={{ color: "var(--spark-text)" }}
              >
                {formatMoney(lineAmount(l), currency)}
              </span>
            </div>

            {/* Desktop remove button */}
            <button
              type="button"
              onClick={() => remove(l.key)}
              aria-label="Remove line item"
              title="Remove line"
              className="hidden sm:inline-flex items-center justify-center w-8 h-8 rounded-lg bg-transparent border-0 cursor-pointer transition hover:opacity-80"
              style={{ color: "var(--spark-flag-ink, var(--spark-orange))" }}
            >
              <Trash2 size={14} strokeWidth={1.9} aria-hidden />
            </button>
          </div>
        ))}
        {lines.length === 0 && (
          <p
            className="text-xs py-4 text-center rounded-xl m-0"
            style={{
              color: "var(--spark-text-meta)",
              border: "1px dashed var(--spark-border)",
            }}
          >
            No line items yet. Add a row to start.
          </p>
        )}
      </div>

      {/* Running totals */}
      <div
        className="mt-4 pt-3 space-y-1.5"
        style={{ borderTop: "1px solid var(--spark-border)" }}
      >
        <TotalRow label="Subtotal" value={formatMoney(subtotal, currency)} />
        <TotalRow
          label={`Tax (${taxPct || 0}%)`}
          value={formatMoney(taxAmount, currency)}
        />
        <TotalRow label="Total" value={formatMoney(total, currency)} strong />
      </div>
    </div>
  );
};

const TotalRow: React.FC<{ label: string; value: string; strong?: boolean }> = ({
  label,
  value,
  strong,
}) => (
  <div className="flex items-center justify-between">
    <span
      className={strong ? "text-sm font-semibold" : "text-xs font-medium"}
      style={{
        color: strong ? "var(--spark-text)" : "var(--spark-text-secondary)",
      }}
    >
      {label}
    </span>
    <span
      className={`mono tabular-nums ${strong ? "text-base font-bold" : "text-sm"}`}
      style={{
        color: strong ? "var(--spark-text)" : "var(--spark-text-secondary)",
      }}
    >
      {value}
    </span>
  </div>
);

// ─── Invoice create / edit modal ───────────────────────────────────────
const InvoiceFormModal: React.FC<{
  tenantId: string | null;
  existing: Invoice | null;
  onClose: () => void;
  onSaved: () => void;
}> = ({ tenantId, existing, onClose, onSaved }) => {
  const showAlert = useAlertStore((s) => s.showAlert);
  const [issueDate, setIssueDate] = useState(existing?.issueDate ?? "");
  const [dueDate, setDueDate] = useState(existing?.dueDate ?? "");
  const [taxRate, setTaxRate] = useState(
    existing ? stripPct(existing.taxRate) : "",
  );
  const [notes, setNotes] = useState(existing?.notes ?? "");
  const [lines, setLines] = useState<DraftLine[]>(() => {
    if (existing && existing.lineItems.length > 0) {
      return [...existing.lineItems]
        .sort((a, b) => a.sortOrder - b.sortOrder)
        .map((li: LineItem) => ({
          key: `l${++lineSeq}`,
          description: li.description,
          quantity: stripPct(li.quantity),
          unitPrice: stripPct(li.unitPrice),
          eventId: li.eventId ?? null,
        }));
    }
    return [newLine()];
  });

  const currency = existing?.currency ?? "USD";

  const [createCommit, creating] = useMutation<CreateInvoiceMutationType>(
    CreateInvoiceMutation,
  );
  const [updateCommit, updating] = useMutation<UpdateInvoiceMutationType>(
    UpdateInvoiceMutation,
  );
  const inFlight = creating || updating;

  const save = () => {
    if (inFlight) return;

    const filled = lines.filter(
      (l) =>
        l.description.trim() ||
        parseDraftNum(l.quantity) ||
        parseDraftNum(l.unitPrice),
    );
    if (filled.length === 0) {
      showAlert("Add at least one line item.", "warning");
      return;
    }
    const missingDesc = filled.some((l) => !l.description.trim());
    if (missingDesc) {
      showAlert("Every line item needs a description.", "warning");
      return;
    }

    const taxTrimmed = taxRate.trim();
    const taxNum =
      taxTrimmed === "" ? undefined : parseLocaleNumber(taxTrimmed);
    if (taxNum === null) {
      showAlert("Tax rate must be a number (e.g. 8.5).", "warning");
      return;
    }

    const lineItems = filled.map((l) => ({
      description: l.description.trim(),
      quantity: parseDraftNum(l.quantity),
      unitPrice: parseDraftNum(l.unitPrice),
      eventId: l.eventId || null,
    }));

    if (existing) {
      updateCommit({
        variables: {
          input: {
            id: existing.id,
            issueDate: issueDate.trim() || null,
            dueDate: dueDate.trim() || null,
            notes: notes.trim() || null,
            taxRate: taxNum ?? null,
            lineItems,
          },
        },
        onCompleted: (res) => {
          const payload = res.updateInvoice;
          if (payload?.success) {
            showAlert(payload.message || "Invoice updated.", "success");
            onSaved();
            onClose();
          } else {
            showAlert(payload?.message ?? "Couldn't update the invoice.", "error");
          }
        },
        onError: (err) => showAlert(`Update failed: ${err.message}`, "error"),
      });
    } else {
      createCommit({
        variables: {
          input: {
            tenantId,
            issueDate: issueDate.trim() || null,
            dueDate: dueDate.trim() || null,
            notes: notes.trim() || null,
            taxRate: taxNum ?? null,
            lineItems,
          },
        },
        onCompleted: (res) => {
          const payload = res.createInvoice;
          if (payload?.success) {
            showAlert(payload.message || "Invoice created.", "success");
            onSaved();
            onClose();
          } else {
            showAlert(payload?.message ?? "Couldn't create the invoice.", "error");
          }
        },
        onError: (err) => showAlert(`Create failed: ${err.message}`, "error"),
      });
    }
  };

  return (
    <Suspense fallback={null}>
      <LazySparkOverlay
        onClose={onClose}
        saving={inFlight}
        size="lg"
        label={existing ? `Edit invoice ${existing.number}` : "New invoice"}
      >
      <div className="max-h-[84dvh] flex flex-col">
        <div
          className="flex items-center justify-between px-5 sm:px-6 py-4 shrink-0"
          style={{ borderBottom: "1px solid var(--spark-border)" }}
        >
          <h2
            className="display text-lg font-bold m-0"
            style={{ color: "var(--spark-text)" }}
          >
            {existing ? `Edit invoice ${existing.number}` : "New invoice"}
          </h2>
          <button
            type="button"
            disabled={inFlight}
            onClick={onClose}
            aria-label="Close modal"
            className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-transparent border-0 cursor-pointer disabled:opacity-50 transition hover:bg-[var(--spark-surface-2)]"
            style={{ color: "var(--spark-text-meta)" }}
          >
            <X size={16} strokeWidth={2} aria-hidden />
          </button>
        </div>

        <div className="p-5 sm:p-6 space-y-4 overflow-y-auto flex-1">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <Field label="Issue date">
              <input
                type="date"
                value={issueDate}
                onChange={(e) => setIssueDate(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl text-sm"
                style={inputStyle}
              />
            </Field>
            <Field label="Due date">
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl text-sm"
                style={inputStyle}
              />
            </Field>
            <Field label="Tax rate (%)">
              <input
                type="text"
                inputMode="decimal"
                autoComplete="off"
                value={taxRate}
                onChange={(e) => setTaxRate(e.target.value)}
                placeholder="0"
                className="w-full px-3.5 py-2.5 rounded-xl text-sm tab-num"
                style={inputStyle}
              />
            </Field>
          </div>

          <LineItemEditor
            lines={lines}
            currency={currency}
            taxRate={taxRate}
            onChange={setLines}
          />

          <Field label="Notes">
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={2}
              placeholder="Payment terms, PO number, or note shown on the invoice."
              className="w-full px-3.5 py-2.5 rounded-xl text-sm"
              style={inputStyle}
            />
          </Field>
        </div>

        <div
          className="px-5 sm:px-6 py-3.5 flex justify-end gap-2.5 shrink-0"
          style={{ borderTop: "1px solid var(--spark-border)" }}
        >
          <button
            type="button"
            disabled={inFlight}
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-50"
            style={ghostButton}
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={save}
            disabled={inFlight}
            className="px-4 py-2 rounded-xl text-xs font-bold cursor-pointer disabled:opacity-40"
            style={primaryButton}
          >
            {inFlight
              ? "Saving…"
              : existing
                ? "Save changes"
                : "Create invoice"}
          </button>
        </div>
      </div>
      </LazySparkOverlay>
    </Suspense>
  );
};

// ─── Invoice row with inline line-item preview & right-aligned ... menu ─
const InvoiceRow: React.FC<{
  invoice: Invoice;
  readOnly?: boolean;
  maxInvoiceAmount: number;
  maxInvoiceBalance: number;
  onEdit: () => void;
  onSetStatus: (status: string) => void;
  onDelete: () => void;
  busy: boolean;
}> = ({
  invoice,
  readOnly = false,
  maxInvoiceAmount,
  maxInvoiceBalance,
  onEdit,
  onSetStatus,
  onDelete,
  busy,
}) => {
  const showAlert = useAlertStore((s) => s.showAlert);
  const [expanded, setExpanded] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useDismissableLayer(menuOpen, () => setMenuOpen(false), menuRef, {
    priority: LAYER_PRIORITY.MENU,
  });

  const overdue = isInvoiceOverdue(invoice);
  const pastDueDays = overdue ? overdueDaysCount(invoice.dueDate) : 0;
  const badge = statusBadgeStyle(invoice.status, overdue);
  const totalValue = num(invoice.total);
  const balanceValue = invoice.status === "sent" ? totalValue : 0;
  const total = formatMoney(totalValue, invoice.currency);
  const balance = formatMoney(balanceValue, invoice.currency);
  const amountBarPct = computeMicroBarPct(totalValue, maxInvoiceAmount);
  const balanceBarPct = computeMicroBarPct(balanceValue, maxInvoiceBalance);
  const subtotal = formatMoney(num(invoice.subtotal), invoice.currency);
  const taxAmount = formatMoney(num(invoice.taxAmount), invoice.currency);
  const status = invoice.status;

  const sortedLineItems = useMemo(
    () => [...invoice.lineItems].sort((a, b) => a.sortOrder - b.sortOrder),
    [invoice.lineItems],
  );
  const maxLineAmount = useMemo(
    () => sortedLineItems.reduce((m, li) => Math.max(m, num(li.amount)), 0),
    [sortedLineItems],
  );

  const handleCopyShareLink = async () => {
    const url = invoiceShareUrl(invoice.shareToken);
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      showAlert("Invoice link copied.", "success");
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      showAlert("Couldn't reach the clipboard. Copy the link manually.", "warning");
    }
  };

  const handleCopyApNote = async (mode: "followup" | "summary") => {
    const shareUrl = invoiceShareUrl(invoice.shareToken);
    const pdfUrl = invoicePdfUrl(invoice.shareToken);
    const text =
      mode === "followup"
        ? formatPaymentFollowUpNote(
            { ...invoice, lineItems: sortedLineItems },
            shareUrl,
          )
        : formatInvoiceApSummary(
            { ...invoice, lineItems: sortedLineItems },
            { shareUrl, pdfUrl },
          );
    try {
      await navigator.clipboard.writeText(text);
      showAlert(
        mode === "followup"
          ? `Payment follow-up copied for ${invoice.number}.`
          : `AP summary copied for ${invoice.number}.`,
        "success",
      );
    } catch {
      showAlert("Couldn't reach the clipboard. Copy it manually.", "warning");
    }
  };

  const handleDownloadLineItemsCsv = () => {
    const csv = buildSingleInvoiceLineItemsCsv({
      ...invoice,
      lineItems: sortedLineItems,
    });
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = sanitizeInvoiceCsvFilename(invoice.number);
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div
      className="spark-card transition-colors"
      style={{
        borderColor: overdue ? "rgba(225, 29, 72, 0.34)" : undefined,
      }}
    >
      <div className="p-4 sm:px-5 sm:py-4 flex items-start sm:items-center justify-between gap-3 flex-wrap sm:flex-nowrap">
        {/* Left: expand toggle + invoice identity & dates */}
        <div className="flex items-start gap-2.5 min-w-0 flex-1">
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            aria-expanded={expanded}
            aria-label={`${expanded ? "Collapse" : "Expand"} line items for ${invoice.number}`}
            className="mt-0.5 inline-flex items-center justify-center w-6 h-6 rounded-md shrink-0 bg-transparent border-0 cursor-pointer transition hover:bg-[var(--spark-surface-2)]"
            style={{ color: "var(--spark-text-meta)" }}
          >
            {expanded ? (
              <ChevronDown size={15} strokeWidth={2} aria-hidden />
            ) : (
              <ChevronRight size={15} strokeWidth={2} aria-hidden />
            )}
          </button>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => setExpanded((v) => !v)}
                className="font-bold text-sm sm:text-base bg-transparent border-0 p-0 cursor-pointer hover:underline text-left"
                style={{ color: "var(--spark-text)" }}
              >
                {invoice.number}
              </button>
              <span
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold"
                style={badge.style}
              >
                {badge.showAlertIcon ? (
                  <AlertCircle size={11} strokeWidth={2.2} aria-hidden />
                ) : null}
                <span>
                  {badge.label}
                  {overdue && pastDueDays > 0 ? ` · ${pastDueDays}d` : ""}
                </span>
              </span>
              <span
                className="text-xs font-medium truncate"
                style={{ color: "var(--spark-text-secondary)" }}
              >
                {invoice.clientName}
              </span>
            </div>

            <div
              className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 mt-1 text-xs tab-num"
              style={{ color: "var(--spark-text-meta)" }}
            >
              <span>Issued {formatDate(invoice.issueDate)}</span>
              <span aria-hidden>·</span>
              <span
                style={
                  overdue
                    ? { color: "var(--spark-flag-ink, #be123c)", fontWeight: 600 }
                    : undefined
                }
              >
                Due {formatDate(invoice.dueDate)}
              </span>
              {status === "paid" && invoice.paidAt ? (
                <>
                  <span aria-hidden>·</span>
                  <span>Paid {formatDateTime(invoice.paidAt)}</span>
                </>
              ) : status === "sent" && invoice.sentAt ? (
                <>
                  <span aria-hidden>·</span>
                  <span>Sent {formatDateTime(invoice.sentAt)}</span>
                </>
              ) : null}
              <span aria-hidden>·</span>
              <button
                type="button"
                onClick={() => setExpanded((v) => !v)}
                className="bg-transparent border-0 p-0 text-xs font-medium cursor-pointer hover:underline"
                style={{ color: "var(--spark-text-secondary)" }}
              >
                {invoice.lineItems.length} item
                {invoice.lineItems.length === 1 ? "" : "s"}
              </button>
            </div>
          </div>
        </div>

        {/* Right: amount + AR balance hairline meters + contextual action + ... overflow menu */}
        <div className="flex items-center gap-2.5 sm:gap-3 ml-auto shrink-0">
          <div className="flex items-center gap-3">
            <div className="text-right min-w-[96px]">
              <p
                className="text-xs font-medium m-0 leading-none mb-1"
                style={{ color: "var(--spark-text-meta)" }}
              >
                Amount
              </p>
              <p
                className="display text-base sm:text-lg font-bold tabular-nums m-0 leading-tight"
                style={{ color: "var(--spark-text)", letterSpacing: "-0.02em" }}
              >
                {total}
              </p>
              <div
                className="h-[2px] w-full rounded-full mt-1 overflow-hidden"
                style={{ background: "rgba(var(--spark-ink-rgb), 0.08)" }}
                aria-hidden="true"
              >
                {amountBarPct > 0 ? (
                  <div
                    data-magnitude-bar="invoice-amount"
                    className="h-full rounded-full ml-auto"
                    style={{
                      width: `${amountBarPct}%`,
                      background: "rgba(var(--spark-ink-rgb), 0.42)",
                    }}
                  />
                ) : null}
              </div>
            </div>
            <div className="hidden sm:block text-right min-w-[96px]">
              <p
                className="text-xs font-medium m-0 leading-none mb-1"
                style={{ color: "var(--spark-text-meta)" }}
              >
                Balance
              </p>
              <p
                className="mono text-xs sm:text-sm font-semibold tabular-nums m-0 leading-tight"
                style={{
                  color: overdue
                    ? "var(--spark-flag-ink, #be123c)"
                    : balanceValue > 0
                      ? "var(--spark-text)"
                      : "var(--spark-text-meta)",
                }}
              >
                {balance}
              </p>
              <div
                className="h-[2px] w-full rounded-full mt-1 overflow-hidden"
                style={{ background: "rgba(var(--spark-ink-rgb), 0.08)" }}
                aria-hidden="true"
              >
                {balanceBarPct > 0 ? (
                  <div
                    data-magnitude-bar="invoice-balance"
                    className="h-full rounded-full ml-auto"
                    style={{
                      width: `${balanceBarPct}%`,
                      background: overdue
                        ? "var(--spark-flag-ink, #be123c)"
                        : "var(--spark-sky, #0369a1)",
                    }}
                  />
                ) : null}
              </div>
            </div>
          </div>

          {readOnly ? (
            <a
              href={invoiceShareUrl(invoice.shareToken)}
              target="_blank"
              rel="noreferrer"
              className="spark-btn-ghost !px-2.5 !py-1.5 !text-xs font-semibold inline-flex items-center gap-1 rounded-lg no-underline whitespace-nowrap"
            >
              <span>View invoice</span>
              <ArrowUpRight size={13} strokeWidth={1.9} aria-hidden="true" />
            </a>
          ) : status === "draft" ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => onSetStatus("sent")}
              className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-45 transition hover:opacity-85"
              style={ghostButton}
            >
              <Send size={12.5} strokeWidth={1.9} aria-hidden />
              <span>{busy ? "Updating…" : "Mark sent"}</span>
            </button>
          ) : status === "sent" ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => onSetStatus("paid")}
              className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-45 transition hover:opacity-85"
              style={{
                background: "var(--spark-ok-bg)",
                color: "var(--spark-ok-ink)",
                border: "1px solid var(--spark-ok-border)",
              }}
            >
              <CheckCircle2 size={12.5} strokeWidth={2} aria-hidden />
              <span>{busy ? "Updating…" : "Mark paid"}</span>
            </button>
          ) : null}

          <div ref={menuRef} className="relative">
            <button
              type="button"
              onClick={() => setMenuOpen((v) => !v)}
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              aria-label={`More actions for invoice ${invoice.number}`}
              className="inline-flex items-center justify-center w-8 h-8 rounded-lg cursor-pointer transition hover:bg-[var(--spark-surface-2)]"
              style={{
                background: menuOpen ? "var(--spark-surface-2)" : "transparent",
                color: "var(--spark-text-secondary)",
                border: "1px solid var(--spark-border)",
              }}
            >
              <MoreHorizontal size={15} strokeWidth={2} aria-hidden />
            </button>

            {menuOpen ? (
              <div
                role="menu"
                aria-label={`Actions for ${invoice.number}`}
                className="absolute right-0 mt-1.5 w-52 rounded-xl p-1.5 z-40 space-y-0.5"
                style={{
                  background: "var(--spark-surface)",
                  border: "1px solid var(--spark-border)",
                  boxShadow: "var(--spark-elev-2, 0 14px 36px rgba(0,0,0,0.28))",
                }}
              >
                {!readOnly ? (
                  <>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        onEdit();
                      }}
                      className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-medium text-left bg-transparent border-0 cursor-pointer transition hover:bg-[var(--spark-surface-2)]"
                      style={{ color: "var(--spark-text)" }}
                    >
                      <Pencil size={13.5} strokeWidth={1.85} style={{ color: "var(--spark-text-meta)" }} aria-hidden />
                      <span>Edit invoice</span>
                    </button>

                    {status === "draft" ? (
                      <button
                        type="button"
                        role="menuitem"
                        disabled={busy}
                        onClick={() => {
                          setMenuOpen(false);
                          onSetStatus("sent");
                        }}
                        className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-medium text-left bg-transparent border-0 cursor-pointer disabled:opacity-45 transition hover:bg-[var(--spark-surface-2)]"
                        style={{ color: "var(--spark-text)" }}
                      >
                        <Send size={13.5} strokeWidth={1.85} style={{ color: "var(--spark-sky, #0369a1)" }} aria-hidden />
                        <span>Mark sent</span>
                      </button>
                    ) : null}

                    {status === "sent" ? (
                      <button
                        type="button"
                        role="menuitem"
                        disabled={busy}
                        onClick={() => {
                          setMenuOpen(false);
                          onSetStatus("paid");
                        }}
                        className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-medium text-left bg-transparent border-0 cursor-pointer disabled:opacity-45 transition hover:bg-[var(--spark-surface-2)]"
                        style={{ color: "var(--spark-ok-ink)" }}
                      >
                        <CheckCircle2 size={13.5} strokeWidth={1.9} aria-hidden />
                        <span>Mark paid</span>
                      </button>
                    ) : null}

                    {status === "void" ? (
                      <button
                        type="button"
                        role="menuitem"
                        disabled={busy}
                        onClick={() => {
                          setMenuOpen(false);
                          onSetStatus("draft");
                        }}
                        className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-medium text-left bg-transparent border-0 cursor-pointer disabled:opacity-45 transition hover:bg-[var(--spark-surface-2)]"
                        style={{ color: "var(--spark-text-secondary)" }}
                      >
                        <RotateCcw size={13.5} strokeWidth={1.85} aria-hidden />
                        <span>Reopen as draft</span>
                      </button>
                    ) : null}

                    <div
                      className="my-1 border-t"
                      style={{ borderColor: "var(--spark-hairline, var(--spark-border))" }}
                    />
                  </>
                ) : null}

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    void handleCopyShareLink();
                    setMenuOpen(false);
                  }}
                  className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-medium text-left bg-transparent border-0 cursor-pointer transition hover:bg-[var(--spark-surface-2)]"
                  style={{ color: "var(--spark-text)" }}
                >
                  {copied ? (
                    <Check size={13.5} strokeWidth={2.1} style={{ color: "var(--spark-ok-ink)" }} aria-hidden />
                  ) : (
                    <Link2 size={13.5} strokeWidth={1.85} style={{ color: "var(--spark-text-meta)" }} aria-hidden />
                  )}
                  <span>{copied ? "Link copied" : readOnly ? "Copy link" : "Copy client link"}</span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  data-testid="billing-copy-ap-summary-btn"
                  onClick={() => {
                    void handleCopyApNote(
                      !readOnly && status === "sent" ? "followup" : "summary",
                    );
                    setMenuOpen(false);
                  }}
                  className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-medium text-left bg-transparent border-0 cursor-pointer transition hover:bg-[var(--spark-surface-2)]"
                  style={{ color: "var(--spark-text)" }}
                >
                  <Copy size={13.5} strokeWidth={1.85} style={{ color: "var(--spark-text-meta)" }} aria-hidden />
                  <span>
                    {!readOnly && status === "sent"
                      ? "Copy payment follow-up"
                      : "Copy AP summary"}
                  </span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  data-testid="billing-export-line-items-csv-btn"
                  onClick={() => {
                    handleDownloadLineItemsCsv();
                    setMenuOpen(false);
                  }}
                  className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-medium text-left bg-transparent border-0 cursor-pointer transition hover:bg-[var(--spark-surface-2)]"
                  style={{ color: "var(--spark-text)" }}
                >
                  <Download size={13.5} strokeWidth={1.85} style={{ color: "var(--spark-text-meta)" }} aria-hidden />
                  <span>Export line items CSV</span>
                </button>

                <a
                  role="menuitem"
                  href={invoiceShareUrl(invoice.shareToken)}
                  target="_blank"
                  rel="noreferrer"
                  onClick={() => setMenuOpen(false)}
                  className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-medium no-underline transition hover:bg-[var(--spark-surface-2)]"
                  style={{ color: "var(--spark-text)" }}
                >
                  <ExternalLink size={13.5} strokeWidth={1.85} style={{ color: "var(--spark-text-meta)" }} aria-hidden />
                  <span>Open public view</span>
                </a>

                <a
                  role="menuitem"
                  href={invoicePdfUrl(invoice.shareToken)}
                  target="_blank"
                  rel="noreferrer"
                  onClick={() => setMenuOpen(false)}
                  className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-medium no-underline transition hover:bg-[var(--spark-surface-2)]"
                  style={{ color: "var(--spark-text)" }}
                >
                  <FileDown size={13.5} strokeWidth={1.85} style={{ color: "var(--spark-text-meta)" }} aria-hidden />
                  <span>Download PDF</span>
                </a>

                {!readOnly ? (
                  <>
                    <div
                      className="my-1 border-t"
                      style={{ borderColor: "var(--spark-hairline, var(--spark-border))" }}
                    />
                    {(status === "draft" || status === "sent") ? (
                      <button
                        type="button"
                        role="menuitem"
                        disabled={busy}
                        onClick={() => {
                          setMenuOpen(false);
                          onSetStatus("void");
                        }}
                        className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-medium text-left bg-transparent border-0 cursor-pointer disabled:opacity-45 transition hover:bg-[var(--spark-surface-2)]"
                        style={{ color: "var(--spark-flag-ink, var(--spark-orange))" }}
                      >
                        <Ban size={13.5} strokeWidth={1.85} aria-hidden />
                        <span>Void invoice</span>
                      </button>
                    ) : null}
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        onDelete();
                      }}
                      className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-medium text-left bg-transparent border-0 cursor-pointer transition hover:bg-[var(--spark-surface-2)]"
                      style={{ color: "var(--spark-flag-ink, var(--spark-orange))" }}
                    >
                      <Trash2 size={13.5} strokeWidth={1.85} aria-hidden />
                      <span>Delete invoice</span>
                    </button>
                  </>
                ) : null}
              </div>
            ) : null}
          </div>
        </div>
      </div>

      {/* Expandable inline line-item preview */}
      {expanded ? (
        <div
          className="px-4 sm:px-5 pb-4 pt-3 space-y-3 border-t"
          style={{
            borderColor: "var(--spark-hairline, var(--spark-border))",
            background: "var(--spark-surface-2)",
            borderBottomLeftRadius: "inherit",
            borderBottomRightRadius: "inherit",
          }}
        >
          {sortedLineItems.length > 0 ? (
            <div className="overflow-x-auto max-h-[320px] overflow-y-auto">
              <table className="w-full text-xs text-left border-collapse">
                <thead className="spark-sticky-thead">
                  <tr
                    className="text-[11px]"
                    style={{
                      color: "var(--spark-text-meta)",
                      borderBottom: "1px solid var(--spark-hairline, var(--spark-border))",
                    }}
                  >
                    <th className="py-1.5 pr-3 font-medium">Description</th>
                    <th className="py-1.5 px-2 text-right font-medium">Qty</th>
                    <th className="py-1.5 px-2 text-right font-medium">Unit price</th>
                    <th className="py-1.5 pl-2 text-right font-medium">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {sortedLineItems.map((li) => {
                    const lineBarPct = computeMicroBarPct(
                      num(li.amount),
                      maxLineAmount,
                    );
                    return (
                    <tr
                      key={li.id}
                      style={{
                        borderBottom: "1px solid var(--spark-hairline, var(--spark-border))",
                      }}
                    >
                      <td
                        className="py-2 pr-3 font-medium"
                        style={{ color: "var(--spark-text)" }}
                      >
                        {li.description}
                      </td>
                      <td
                        className="py-2 px-2 text-right mono tabular-nums"
                        style={{ color: "var(--spark-text-secondary)" }}
                      >
                        {li.quantity}
                      </td>
                      <td
                        className="py-2 px-2 text-right mono tabular-nums"
                        style={{ color: "var(--spark-text-secondary)" }}
                      >
                        {formatMoney(num(li.unitPrice), invoice.currency)}
                      </td>
                      <td
                        className="py-2 pl-2 text-right mono font-medium tabular-nums"
                        style={{ color: "var(--spark-text)" }}
                      >
                        <div className="py-0.5 px-1.5">
                          <span>
                            {formatMoney(num(li.amount), invoice.currency)}
                          </span>
                          <div
                            className="h-[2px] w-full rounded-full mt-1 overflow-hidden"
                            style={{ background: "rgba(var(--spark-ink-rgb), 0.08)" }}
                            aria-hidden="true"
                          >
                            {lineBarPct > 0 ? (
                              <div
                                data-magnitude-bar="line-amount"
                                className="h-full w-full rounded-full transition-transform duration-200"
                                style={{
                                  transform: `scaleX(${Math.max(0, Math.min(1, lineBarPct / 100))})`,
                                  transformOrigin: "left center",
                                  background: "rgba(var(--spark-ink-rgb), 0.42)",
                                }}
                              />
                            ) : null}
                          </div>
                        </div>
                      </td>
                    </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-xs m-0" style={{ color: "var(--spark-text-meta)" }}>
              No line items recorded on this invoice.
            </p>
          )}

          <div className="flex flex-wrap items-start justify-between gap-4 pt-1">
            <div className="space-y-2 max-w-lg min-w-0">
              {invoice.notes ? (
                <div className="flex items-start gap-2 text-xs">
                  <FileText
                    size={13.5}
                    strokeWidth={1.85}
                    className="shrink-0 mt-0.5"
                    style={{ color: "var(--spark-text-meta)" }}
                    aria-hidden
                  />
                  <p
                    className="m-0 leading-relaxed"
                    style={{ color: "var(--spark-text-secondary)" }}
                  >
                    {invoice.notes}
                  </p>
                </div>
              ) : null}
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    void handleCopyApNote(
                      !readOnly && status === "sent" ? "followup" : "summary",
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer transition hover:opacity-85"
                  style={ghostButton}
                >
                  <Copy size={12} strokeWidth={1.85} aria-hidden />
                  <span>
                    {!readOnly && status === "sent"
                      ? "Copy payment follow-up"
                      : "Copy AP summary"}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={handleDownloadLineItemsCsv}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer transition hover:opacity-85"
                  style={ghostButton}
                >
                  <Download size={12} strokeWidth={1.85} aria-hidden />
                  <span>Line items CSV</span>
                </button>
              </div>
            </div>

            <div className="ml-auto text-xs space-y-1 min-w-[200px]">
              <div className="flex items-center justify-between gap-4">
                <span style={{ color: "var(--spark-text-meta)" }}>Subtotal</span>
                <span className="mono tabular-nums" style={{ color: "var(--spark-text-secondary)" }}>
                  {subtotal}
                </span>
              </div>
              {num(invoice.taxRate) > 0 || num(invoice.taxAmount) > 0 ? (
                <div className="flex items-center justify-between gap-4">
                  <span style={{ color: "var(--spark-text-meta)" }}>
                    Tax ({stripPct(invoice.taxRate) || "0"}%)
                  </span>
                  <span className="mono tabular-nums" style={{ color: "var(--spark-text-secondary)" }}>
                    {taxAmount}
                  </span>
                </div>
              ) : null}
              <div
                className="flex items-center justify-between gap-4 pt-1 border-t font-semibold"
                style={{ borderColor: "var(--spark-hairline, var(--spark-border))" }}
              >
                <span style={{ color: "var(--spark-text)" }}>Total</span>
                <span className="mono tabular-nums" style={{ color: "var(--spark-text)" }}>
                  {total}
                </span>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
};

function downloadInvoicesCsv(invoices: readonly Invoice[]) {
  const csv = buildInvoicesCsv(invoices);
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `spark-invoices-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

type InvoiceSortKey =
  | "number"
  | "brand"
  | "issued"
  | "due"
  | "status"
  | "subtotal"
  | "total";

// ─── Billing ledger body (KPI strip + segmented tabs + search + rows) ──
const BillingLedgerBody: React.FC<{
  tenantId: string | null;
  status: StatusFilter;
  onStatusChange: (next: StatusFilter) => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  readOnly: boolean;
  refreshKey: number;
  unbilledSlot?: React.ReactNode;
  onEdit: (inv: Invoice) => void;
  onChanged: () => void;
  onMeta: (m: {
    total: number;
    outstanding: string;
    exportCsv?: (() => void) | null;
    copyBrief?: (() => Promise<void>) | null;
  }) => void;
}> = ({
  tenantId,
  status,
  onStatusChange,
  searchQuery,
  onSearchChange,
  readOnly,
  refreshKey,
  unbilledSlot,
  onEdit,
  onChanged,
  onMeta,
}) => {
  const showAlert = useAlertStore((s) => s.showAlert);
  const showUndoable = useAlertStore((s) => s.showUndoable);
  const [sortKey, setSortKey] = useState<InvoiceSortKey>("due");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");

  const data = useLazyLoadQuery<InvoicesQueryType>(
    InvoicesQuery,
    {
      filters: {
        tenantId,
        status: null,
      },
    },
    {
      fetchPolicy: refreshKey > 0 ? "network-only" : "store-and-network",
      fetchKey: refreshKey,
    },
  );

  const allInvoices = useMemo(
    () => visibleBillingInvoices(data?.invoices ?? [], readOnly),
    [data, readOnly],
  );

  const currency = allInvoices[0]?.currency ?? "USD";

  const kpis = useMemo(() => computeInvoiceKpis(allInvoices), [allInvoices]);

  const filteredInvoices = useMemo(
    () => filterBillingInvoices(allInvoices, status, searchQuery),
    [allInvoices, status, searchQuery],
  );

  const sortedInvoices = useMemo(() => {
    const dir = sortDir === "asc" ? 1 : -1;
    return [...filteredInvoices].sort((a, b) => {
      let cmp = 0;
      if (sortKey === "number") {
        cmp = a.number.localeCompare(b.number);
      } else if (sortKey === "brand") {
        cmp = a.clientName.localeCompare(b.clientName);
      } else if (sortKey === "issued") {
        cmp = (a.issueDate ?? "").localeCompare(b.issueDate ?? "");
      } else if (sortKey === "due") {
        const ao = isInvoiceOverdue(a) ? overdueDaysCount(a.dueDate) : -1;
        const bo = isInvoiceOverdue(b) ? overdueDaysCount(b.dueDate) : -1;
        cmp = ao !== bo ? ao - bo : (a.dueDate ?? "").localeCompare(b.dueDate ?? "");
      } else if (sortKey === "status") {
        const sa = isInvoiceOverdue(a) ? "overdue" : a.status;
        const sb = isInvoiceOverdue(b) ? "overdue" : b.status;
        cmp = sa.localeCompare(sb);
      } else if (sortKey === "subtotal") {
        cmp = num(a.subtotal) - num(b.subtotal);
      } else {
        cmp = num(a.total) - num(b.total);
      }
      return cmp !== 0 ? cmp * dir : a.number.localeCompare(b.number);
    });
  }, [filteredInvoices, sortKey, sortDir]);

  const filteredTotals = useMemo(() => {
    let subtotalSum = 0;
    let taxSum = 0;
    let totalSum = 0;
    let overdueSum = 0;
    for (const inv of sortedInvoices) {
      const s = num(inv.subtotal);
      const t = num(inv.total);
      const tx = num(inv.taxAmount);
      subtotalSum += s;
      taxSum += tx > 0 ? tx : Math.max(0, t - s);
      totalSum += t;
      if (isInvoiceOverdue(inv)) overdueSum += t;
    }
    return {
      count: sortedInvoices.length,
      subtotalSum,
      taxSum,
      totalSum,
      overdueSum,
    };
  }, [sortedInvoices]);

  const toggleSort = (key: InvoiceSortKey) => {
    if (sortKey === key) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDir(key === "number" || key === "brand" || key === "status" ? "asc" : "desc");
    }
  };

  const [statusCommit, settingStatus] =
    useMutation<SetInvoiceStatusMutationType>(SetInvoiceStatusMutation);
  const [deleteCommit] = useMutation<DeleteInvoiceMutationType>(
    DeleteInvoiceMutation,
  );
  const [busyId, setBusyId] = useState<string | null>(null);
  const [heldSentIds, setHeldSentIds] = useState<Set<string>>(() => new Set());
  const [pendingStatusConfirm, setPendingStatusConfirm] = useState<{
    invoice: Invoice;
    nextStatus: "void" | "paid";
  } | null>(null);
  const [pendingDelete, setPendingDelete] = useState<Invoice | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  useEffect(() => {
    onMeta({
      total: allInvoices.length,
      outstanding: formatMoney(kpis.openSum, currency),
      exportCsv:
        sortedInvoices.length > 0
          ? () => downloadInvoicesCsv(sortedInvoices)
          : null,
      copyBrief:
        sortedInvoices.length > 0
          ? async () => {
              try {
                await navigator.clipboard.writeText(
                  buildBillingAgingBrief(sortedInvoices, readOnly),
                );
                showAlert(
                  `Copied ${readOnly ? "AP" : "AR"} aging brief (${sortedInvoices.length} invoices).`,
                  "success",
                );
              } catch {
                showAlert("Could not copy aging brief.", "error");
              }
            }
          : null,
    });
  }, [allInvoices.length, kpis.openSum, currency, sortedInvoices, readOnly, showAlert, onMeta]);

  const setStatus = (invoice: Invoice, next: string) => {
    if (busyId) return;
    setBusyId(invoice.id);
    statusCommit({
      variables: { input: { id: invoice.id, status: next } },
      onCompleted: (res) => {
        setBusyId(null);
        const payload = res.setInvoiceStatus;
        if (payload?.success) {
          showAlert(payload.message || "Invoice updated.", "success");
          setPendingStatusConfirm((cur) =>
            cur && cur.invoice.id === invoice.id ? null : cur,
          );
          onChanged();
        } else {
          showAlert(payload?.message ?? "Couldn't update the invoice.", "error");
        }
      },
      onError: (err) => {
        setBusyId(null);
        showAlert(`Update failed: ${err.message}`, "error");
      },
    });
  };

  const requestStatusChange = (invoice: Invoice, next: string) => {
    if (next === "void" || next === "paid") {
      setPendingStatusConfirm({ invoice, nextStatus: next });
      return;
    }
    if (next === "sent") {
      if (busyId === invoice.id || heldSentIds.has(invoice.id)) return;
      const totalStr = formatMoney(num(invoice.total), invoice.currency);
      setHeldSentIds((prev) => {
        const nextSet = new Set(prev);
        nextSet.add(invoice.id);
        return nextSet;
      });
      showUndoable(
        `Marking ${invoice.number} (${totalStr}) as sent…`,
        () => {
          setHeldSentIds((prev) => {
            const nextSet = new Set(prev);
            nextSet.delete(invoice.id);
            return nextSet;
          });
          setStatus(invoice, "sent");
        },
        {
          durationMs: 6000,
          onUndo: () => {
            setHeldSentIds((prev) => {
              const nextSet = new Set(prev);
              nextSet.delete(invoice.id);
              return nextSet;
            });
          },
        },
      );
      return;
    }
    setStatus(invoice, next);
  };

  const confirmDelete = (invoice: Invoice) => {
    if (deletingId) return;
    setDeletingId(invoice.id);
    deleteCommit({
      variables: { input: { id: invoice.id } },
      onCompleted: (res) => {
        setDeletingId(null);
        const payload = res.deleteInvoice;
        if (payload?.success) {
          showAlert(payload.message || "Invoice deleted.", "success");
          setPendingDelete(null);
          onChanged();
        } else {
          showAlert(payload?.message ?? "Couldn't delete the invoice.", "error");
        }
      },
      onError: (err) => {
        setDeletingId(null);
        showAlert(`Delete failed: ${err.message}`, "error");
      },
    });
  };

  const { maxInvoiceAmount, maxInvoiceBalance } = useMemo(() => {
    let maxAmt = 0;
    let maxBal = 0;
    for (const inv of sortedInvoices) {
      const amt = num(inv.total);
      if (amt > maxAmt) maxAmt = amt;
      if (inv.status === "sent" && amt > maxBal) maxBal = amt;
    }
    return { maxInvoiceAmount: maxAmt, maxInvoiceBalance: maxBal };
  }, [sortedInvoices]);

  const visibleTabs = readOnly ? CLIENT_STATUS_TABS : STATUS_TABS;
  const countForTab = (key: StatusFilter): number =>
    countForInvoiceTab(key, allInvoices.length, kpis);

  const totalBilledSum = kpis.paidSum + kpis.openSum;
  const totalBilledCount = kpis.paidCount + kpis.openCount;
  const activeKpiKey: StatusFilter | null =
    status === "all" ||
    status === "paid" ||
    status === "sent" ||
    status === "overdue"
      ? status
      : null;

  const busy = settingStatus;

  return (
    <div className="space-y-5">
      {/* Fused 4-KPI billing status header band */}
      <section className="spark-card overflow-hidden">
        <FusedKpiHeaderBand
          ariaLabel="Billing status summary"
          className="!border-b-0"
          activeKey={activeKpiKey}
          onSelect={(nextKey) => {
            const target = nextKey as StatusFilter;
            onStatusChange(
              target !== "all" && status === target ? "all" : target,
            );
          }}
          items={[
            {
              key: "all",
              label: "Total Billed",
              figure: formatMoney(totalBilledSum, currency),
              note: `${totalBilledCount} issued${!readOnly && kpis.draftCount > 0 ? ` · ${kpis.draftCount} draft` : ""}`,
              title: "Show all invoices",
            },
            {
              key: "paid",
              label: "Collected",
              figure: (
                <span
                  style={{
                    color:
                      kpis.paidCount > 0
                        ? "var(--spark-ok-ink)"
                        : "var(--spark-text)",
                  }}
                >
                  {formatMoney(kpis.paidSum, currency)}
                </span>
              ),
              note: `${kpis.paidCount} ${kpis.paidCount === 1 ? "paid invoice" : "paid invoices"}`,
              title: "Filter to collected (paid) invoices",
            },
            {
              key: "sent",
              label: "Outstanding AR",
              figure: formatMoney(kpis.openSum, currency),
              note: `${kpis.openCount} ${kpis.openCount === 1 ? "open invoice" : "open invoices"}`,
              title: "Filter to open AR invoices",
            },
            {
              key: "overdue",
              label: "Overdue",
              figure: (
                <span
                  style={{
                    color:
                      kpis.overdueCount > 0
                        ? "var(--spark-flag-ink, #be123c)"
                        : "var(--spark-text)",
                  }}
                >
                  {formatMoney(kpis.overdueSum, currency)}
                </span>
              ),
              note:
                kpis.overdueCount > 0
                  ? `${kpis.overdueCount} past due`
                  : "Zero overdue invoices",
              title: "Filter to overdue invoices",
            },
          ]}
        />
      </section>

      {unbilledSlot}

      {/* Segmented status filter tabs + search bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <LeafTabs
          ariaLabel="Filter invoices by status"
          className="overflow-x-auto max-w-full spark-scroll-fade"
          value={status}
          onChange={onStatusChange}
          options={visibleTabs.map((t) => {
            const cnt = countForTab(t.key);
            return {
              key: t.key,
              label: (
                <span className="inline-flex items-center gap-1.5">
                  <span>{t.label}</span>
                  {cnt > 0 ? (
                    <span className="mono text-[11px] opacity-70 tab-num">
                      {cnt}
                    </span>
                  ) : null}
                </span>
              ),
            };
          })}
        />

        <div className="relative flex-1 min-w-[210px] max-w-sm">
          <Search
            size={14}
            strokeWidth={1.9}
            aria-hidden
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2"
            style={{ color: "var(--spark-text-meta)" }}
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search invoice #, brand, or note…"
            aria-label="Search invoices"
            className="w-full pl-9 pr-8 py-2 rounded-xl text-xs"
            style={inputStyle}
          />
          {searchQuery ? (
            <button
              type="button"
              onClick={() => onSearchChange("")}
              aria-label="Clear invoice search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 rounded bg-transparent border-0 cursor-pointer"
              style={{ color: "var(--spark-text-meta)" }}
            >
              <X size={13} />
            </button>
          ) : null}
        </div>
      </div>

      {/* Invoice rows */}
      {filteredInvoices.length === 0 ? (
        allInvoices.length === 0 ? (
          <SparkEmptyState
            illustration="billing"
            title="No invoices yet."
            body={
              readOnly
                ? "Invoices from Ignite for your campaigns and activations will appear here once issued."
                : "Create one to bill a client for a campaign or activation."
            }
          />
        ) : (
          <SparkEmptyState
            illustration="billing"
            title={
              searchQuery.trim()
                ? "No invoices match your search."
                : `No ${status === "sent" && readOnly ? "open" : status} invoices.`
            }
            body="Try clearing the search query or switching to All invoices."
            action={
              <button
                type="button"
                onClick={() => {
                  onStatusChange("all");
                  onSearchChange("");
                }}
                className="px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer"
                style={ghostButton}
              >
                Show all invoices
              </button>
            }
          />
        )
      ) : (
        <div className="space-y-2.5">
          <div
            className="spark-card px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
            role="table"
            aria-label="Sort invoices"
          >
            <div className="flex items-center gap-1.5 flex-wrap" role="row">
              <span
                className="text-[11px] font-medium mr-1"
                style={{ color: "var(--spark-text-meta)" }}
              >
                Sort:
              </span>
              {(
                [
                  ["number", "Invoice #"],
                  ["brand", "Brand"],
                  ["issued", "Issued"],
                  ["due", "Due / Aging"],
                  ["status", "Status"],
                  ["subtotal", "Subtotal"],
                  ["total", "Total"],
                ] as ReadonlyArray<[InvoiceSortKey, string]>
              ).map(([colKey, lbl]) => (
                <span
                  key={colKey}
                  role="columnheader"
                  aria-sort={
                    sortKey === colKey
                      ? sortDir === "asc"
                        ? "ascending"
                        : "descending"
                      : "none"
                  }
                >
                  <button
                    type="button"
                    onClick={() => toggleSort(colKey)}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium cursor-pointer transition"
                    style={{
                      background:
                        sortKey === colKey
                          ? "var(--spark-selected-bg)"
                          : "transparent",
                      color:
                        sortKey === colKey
                          ? "var(--spark-selected-ink)"
                          : "var(--spark-text-secondary)",
                    }}
                  >
                    {lbl}
                    <ArrowUpDown size={10} />
                  </button>
                </span>
              ))}
            </div>
            <div
              className="mono text-[11px] tab-num font-medium"
              style={{ color: "var(--spark-text-secondary)" }}
            >
              {filteredTotals.count} invoice
              {filteredTotals.count === 1 ? "" : "s"} · Subtotal{" "}
              {formatMoney(filteredTotals.subtotalSum, currency)} · Tax{" "}
              {formatMoney(filteredTotals.taxSum, currency)} · Total{" "}
              {formatMoney(filteredTotals.totalSum, currency)}
              {filteredTotals.overdueSum > 0
                ? ` · Overdue ${formatMoney(filteredTotals.overdueSum, currency)}`
                : ""}
            </div>
          </div>
          {sortedInvoices.map((inv) => (
            <InvoiceRow
              key={inv.id}
              invoice={inv}
              readOnly={readOnly}
              maxInvoiceAmount={maxInvoiceAmount}
              maxInvoiceBalance={maxInvoiceBalance}
              busy={(busy && busyId === inv.id) || heldSentIds.has(inv.id)}
              onEdit={() => onEdit(inv)}
              onSetStatus={(next) => requestStatusChange(inv, next)}
              onDelete={() => setPendingDelete(inv)}
            />
          ))}
        </div>
      )}

      {!readOnly && pendingStatusConfirm ? (
        <Suspense fallback={null}>
          <ConfirmDialog
            title={
              pendingStatusConfirm.nextStatus === "void"
                ? `Void ${pendingStatusConfirm.invoice.number}?`
                : `Mark ${pendingStatusConfirm.invoice.number} paid?`
            }
            kicker={
              pendingStatusConfirm.nextStatus === "void"
                ? "Void invoice"
                : "Confirm payment"
            }
            tone={
              pendingStatusConfirm.nextStatus === "void" ? "danger" : "default"
            }
            confirmLabel={
              pendingStatusConfirm.nextStatus === "void"
                ? "Void invoice"
                : `Mark paid (${formatMoney(num(pendingStatusConfirm.invoice.total), pendingStatusConfirm.invoice.currency)})`
            }
            busy={busy && busyId === pendingStatusConfirm.invoice.id}
            body={
              pendingStatusConfirm.nextStatus === "void" ? (
                <>
                  Void{" "}
                  <span
                    className="font-semibold"
                    style={{ color: "var(--spark-text)" }}
                  >
                    {pendingStatusConfirm.invoice.number}
                  </span>{" "}
                  for {pendingStatusConfirm.invoice.clientName} (
                  <span className="tab-num font-semibold">
                    {formatMoney(
                      num(pendingStatusConfirm.invoice.total),
                      pendingStatusConfirm.invoice.currency,
                    )}
                  </span>
                  )? It will be removed from open AR (you can still reopen it as
                  a draft later).
                </>
              ) : (
                <>
                  Record payment received for{" "}
                  <span
                    className="font-semibold"
                    style={{ color: "var(--spark-text)" }}
                  >
                    {pendingStatusConfirm.invoice.number}
                  </span>{" "}
                  ({pendingStatusConfirm.invoice.clientName}) totaling{" "}
                  <span
                    className="tab-num font-semibold"
                    style={{ color: "var(--spark-ok-ink)" }}
                  >
                    {formatMoney(
                      num(pendingStatusConfirm.invoice.total),
                      pendingStatusConfirm.invoice.currency,
                    )}
                  </span>
                  ?
                </>
              )
            }
            onConfirm={() => {
              const target = pendingStatusConfirm;
              setPendingStatusConfirm(null);
              setStatus(target.invoice, target.nextStatus);
            }}
            onCancel={() => {
              if (busy && busyId === pendingStatusConfirm.invoice.id) return;
              setPendingStatusConfirm(null);
            }}
          />
        </Suspense>
      ) : null}

      {!readOnly && pendingDelete && (
        <Suspense fallback={null}>
          <ConfirmDialog
            title="Delete invoice?"
            kicker="Delete"
            tone="danger"
            confirmLabel="Delete invoice"
            busy={deletingId === pendingDelete.id}
            body={
              <>
                <span
                  className="font-semibold"
                  style={{ color: "var(--spark-text)" }}
                >
                  {pendingDelete.number}
                </span>{" "}
                for {pendingDelete.clientName} will be removed. This can&apos;t be
                undone.
              </>
            }
            onConfirm={() => confirmDelete(pendingDelete)}
            onCancel={() => {
              if (deletingId) return;
              setPendingDelete(null);
            }}
          />
        </Suspense>
      )}
    </div>
  );
};

type GenerateTarget = {
  tenantId: string;
  tenantName?: string | null;
  startDate?: string;
  endDate?: string;
};

type BatchDraftProgress = {
  current: number;
  total: number;
  currentBrand: string;
};

type BatchDraftCreatedItem = {
  tenantId: string;
  tenantName: string;
  invoiceId: string;
  invoiceNumber: string;
  total: string;
  currency: string;
  shareToken: string | null;
};

type BatchDraftErrorItem = {
  tenantId: string;
  tenantName: string;
  reason: string;
};

type BatchDraftSummary = {
  attempted: number;
  created: BatchDraftCreatedItem[];
  errors: BatchDraftErrorItem[];
};

function isBatchDraftEligible(row: {
  unbilledEventsCount: number;
  estimatedRevenue: number;
}): boolean {
  return (
    row.unbilledEventsCount > 0 &&
    Number.isFinite(row.estimatedRevenue) &&
    row.estimatedRevenue > 0
  );
}

const UnbilledRevenueRollupCard: React.FC<{
  windowPreset: RollupWindowPreset;
  onChangeWindow: (next: RollupWindowPreset) => void;
  refreshKey: number;
  onGenerateForBrand: (target: GenerateTarget) => void;
  onBatchGenerated: () => void;
  batchSummary: BatchDraftSummary | null;
  onBatchSummaryChange: (next: BatchDraftSummary | null) => void;
  onInspectDraftInvoice: (invoiceNumber: string) => void;
}> = ({
  windowPreset,
  onChangeWindow,
  refreshKey,
  onGenerateForBrand,
  onBatchGenerated,
  batchSummary,
  onBatchSummaryChange,
  onInspectDraftInvoice,
}) => {
  const showAlert = useAlertStore((s) => s.showAlert);
  const { startDate, endDate } = useMemo(
    () => rollupWindowDates(windowPreset),
    [windowPreset],
  );
  const data = useLazyLoadQuery<UnbilledRevenueRollupQueryType>(
    UnbilledRevenueRollupQuery,
    { startDate, endDate },
    {
      fetchPolicy: refreshKey > 0 ? "network-only" : "store-and-network",
      fetchKey: refreshKey,
    },
  );
  const [commitBatchGenerate] = useMutation<GenerateDraftInvoiceMutationType>(
    GenerateDraftInvoiceMutation,
  );
  const rollup = data?.unbilledRevenueRollup;
  const rows = useMemo(() => rollup?.rows ?? [], [rollup]);
  const [expanded, setExpanded] = useState(true);
  const [missingRateOnly, setMissingRateOnly] = useState(false);
  const [rollupSortKey, setRollupSortKey] = useState<
    "brand" | "shifts" | "window" | "revenue"
  >("revenue");
  const [rollupSortDir, setRollupSortDir] = useState<"asc" | "desc">("desc");
  const [selectedTenantIds, setSelectedTenantIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [batchConfirmOpen, setBatchConfirmOpen] = useState(false);
  const [batchProgress, setBatchProgress] = useState<BatchDraftProgress | null>(
    null,
  );
  const selectAllRef = useRef<HTMLInputElement | null>(null);

  const rollupTotals = useMemo(() => summarizeUnbilledRollup(rows), [rows]);

  const visibleRollupRows = useMemo(() => {
    const filtered = missingRateOnly
      ? rows.filter((r) => r.unbilledEventsCount > 0 && r.estimatedRevenue <= 0)
      : rows;
    const dir = rollupSortDir === "asc" ? 1 : -1;
    return [...filtered].sort((a, b) => {
      let cmp = 0;
      if (rollupSortKey === "brand") {
        cmp = a.tenantName.localeCompare(b.tenantName);
      } else if (rollupSortKey === "shifts") {
        cmp = a.unbilledEventsCount - b.unbilledEventsCount;
      } else if (rollupSortKey === "window") {
        cmp = (a.earliestDate ?? "").localeCompare(b.earliestDate ?? "");
      } else {
        cmp = a.estimatedRevenue - b.estimatedRevenue;
      }
      return cmp !== 0 ? cmp * dir : a.tenantName.localeCompare(b.tenantName);
    });
  }, [rows, missingRateOnly, rollupSortKey, rollupSortDir]);

  const visibleTotals = useMemo(
    () => summarizeUnbilledRollup(visibleRollupRows),
    [visibleRollupRows],
  );
  const maxEstimatedRevenue = useMemo(
    () =>
      visibleRollupRows.reduce(
        (m, r) => (Number.isFinite(r.estimatedRevenue) && r.estimatedRevenue > m ? r.estimatedRevenue : m),
        0,
      ),
    [visibleRollupRows],
  );

  const eligibleVisibleRows = useMemo(
    () => visibleRollupRows.filter(isBatchDraftEligible),
    [visibleRollupRows],
  );

  const selectedEligibleRows = useMemo(
    () => eligibleVisibleRows.filter((r) => selectedTenantIds.has(r.tenantId)),
    [eligibleVisibleRows, selectedTenantIds],
  );

  const selectedEstimatedTotal = useMemo(
    () =>
      selectedEligibleRows.reduce(
        (sum, r) =>
          sum + (Number.isFinite(r.estimatedRevenue) ? r.estimatedRevenue : 0),
        0,
      ),
    [selectedEligibleRows],
  );

  const selectedShiftsTotal = useMemo(
    () =>
      selectedEligibleRows.reduce(
        (sum, r) => sum + Math.max(0, r.unbilledEventsCount),
        0,
      ),
    [selectedEligibleRows],
  );

  const allEligibleSelected =
    eligibleVisibleRows.length > 0 &&
    selectedEligibleRows.length === eligibleVisibleRows.length;
  const someEligibleSelected =
    selectedEligibleRows.length > 0 && !allEligibleSelected;

  useEffect(() => {
    if (selectAllRef.current) {
      selectAllRef.current.indeterminate = someEligibleSelected;
    }
  }, [someEligibleSelected]);

  const toggleSelectRow = (tenantId: string) => {
    if (batchProgress) return;
    setSelectedTenantIds((prev) => {
      const next = new Set(prev);
      if (next.has(tenantId)) next.delete(tenantId);
      else next.add(tenantId);
      return next;
    });
  };

  const selectAllEligible = () => {
    if (batchProgress) return;
    setSelectedTenantIds(new Set(eligibleVisibleRows.map((r) => r.tenantId)));
  };

  const toggleSelectAllEligible = () => {
    if (batchProgress) return;
    if (allEligibleSelected) {
      setSelectedTenantIds(new Set());
    } else {
      selectAllEligible();
    }
  };

  const toggleRollupSort = (key: "brand" | "shifts" | "window" | "revenue") => {
    if (rollupSortKey === key) {
      setRollupSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setRollupSortKey(key);
      setRollupSortDir(key === "brand" || key === "window" ? "asc" : "desc");
    }
  };

  const runBatchDraftGeneration = async () => {
    if (!rollup || selectedEligibleRows.length === 0 || batchProgress) return;
    const targets = [...selectedEligibleRows];
    setBatchConfirmOpen(false);
    onBatchSummaryChange(null);

    const created: BatchDraftCreatedItem[] = [];
    const errors: BatchDraftErrorItem[] = [];

    for (let i = 0; i < targets.length; i += 1) {
      const row = targets[i];
      setBatchProgress({
        current: i + 1,
        total: targets.length,
        currentBrand: row.tenantName,
      });
      const rangeStart = row.earliestDate || rollup.startDate;
      const rangeEnd = row.latestDate || rollup.endDate;

      await new Promise<void>((resolve) => {
        commitBatchGenerate({
          variables: {
            input: {
              tenantId: row.tenantId,
              startDate: rangeStart,
              endDate: rangeEnd,
              dueInDays: 30,
              notes: null,
            },
          },
          onCompleted: (res) => {
            const payload = res.generateDraftInvoiceFromEvents;
            if (payload?.success && payload.invoice) {
              created.push({
                tenantId: row.tenantId,
                tenantName: row.tenantName,
                invoiceId: payload.invoice.id,
                invoiceNumber: payload.invoice.number,
                total: payload.invoice.total,
                currency: payload.invoice.currency || "USD",
                shareToken: payload.invoice.shareToken || null,
              });
            } else {
              errors.push({
                tenantId: row.tenantId,
                tenantName: row.tenantName,
                reason:
                  payload?.message ||
                  "No eligible unbilled shifts found in window.",
              });
            }
            resolve();
          },
          onError: (err) => {
            errors.push({
              tenantId: row.tenantId,
              tenantName: row.tenantName,
              reason: err?.message || "Couldn't generate draft invoice.",
            });
            resolve();
          },
        });
      });
    }

    setBatchProgress(null);
    onBatchSummaryChange({
      attempted: targets.length,
      created,
      errors,
    });
    setSelectedTenantIds(new Set());

    if (created.length > 0 && errors.length === 0) {
      showAlert(
        `Generated ${created.length} draft invoice${created.length === 1 ? "" : "s"}.`,
        "success",
      );
    } else if (created.length > 0) {
      showAlert(
        `Generated ${created.length} of ${targets.length} draft invoices (${errors.length} failed).`,
        "warning",
      );
    } else {
      showAlert(
        `Couldn't generate drafts for the ${errors.length} selected brand${errors.length === 1 ? "" : "s"}.`,
        "error",
      );
    }

    if (created.length > 0) {
      onBatchGenerated();
    }
  };

  if (!rollup) return null;

  const hasUnbilled = rollup.totalUnbilledEvents > 0 && rows.length > 0;

  return (
    <section
      aria-label="Unbilled Completed Shifts"
      className="spark-card overflow-hidden"
      style={{
        borderColor: hasUnbilled ? "rgba(245, 158, 11, 0.36)" : undefined,
      }}
    >
      <div className="px-4 py-3 flex items-center justify-between gap-3 flex-wrap">
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
          className="flex items-center gap-2.5 text-left bg-transparent border-0 p-0 cursor-pointer min-w-0 flex-1"
          style={{ color: "var(--spark-text)" }}
        >
          <span
            className="inline-flex items-center justify-center w-6 h-6 rounded-md shrink-0"
            style={{
              background: "var(--spark-surface-2)",
              color: "var(--spark-text-meta)",
            }}
          >
            {expanded ? (
              <ChevronDown size={14} strokeWidth={2} aria-hidden />
            ) : (
              <ChevronRight size={14} strokeWidth={2} aria-hidden />
            )}
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs font-bold tracking-tight">
                Unbilled Completed Shifts
              </span>
              <span
                className="mono text-[11px] font-semibold px-2 py-0.5 rounded-full tab-num"
                style={
                  hasUnbilled
                    ? {
                        background: "var(--spark-warn-badge-bg, rgba(245, 158, 11, 0.14))",
                        color: "var(--spark-warn-badge-ink, var(--spark-gold))",
                        border: "1px solid rgba(245, 158, 11, 0.3)",
                      }
                    : {
                        background: "var(--spark-ok-bg)",
                        color: "var(--spark-ok-ink)",
                        border: "1px solid var(--spark-ok-border)",
                      }
                }
              >
                {rollup.totalUnbilledEvents} shift
                {rollup.totalUnbilledEvents === 1 ? "" : "s"}
              </span>
              {hasUnbilled ? (
                <span
                  className="mono text-xs font-bold tab-num"
                  style={{ color: "var(--spark-text)" }}
                >
                  {formatMoney(rollup.totalEstimatedRevenue, "USD")} est. billable
                </span>
              ) : null}
            </div>
            <p
              className="text-[11px] m-0 mt-0.5"
              style={{ color: "var(--spark-text-meta)" }}
            >
              {hasUnbilled
                ? `Across ${rows.length} brand${rows.length === 1 ? "" : "s"} (${formatDate(rollup.startDate)} – ${formatDate(rollup.endDate)})`
                : `All completed shifts from ${formatDate(rollup.startDate)} – ${formatDate(rollup.endDate)} are invoiced.`}
            </p>
          </div>
        </button>

        <div className="flex items-center gap-2 flex-wrap shrink-0">
          {selectedEligibleRows.length > 0 ? (
            <button
              type="button"
              data-testid="billing-batch-generate-drafts"
              disabled={Boolean(batchProgress)}
              onClick={() => setBatchConfirmOpen(true)}
              className="px-3 py-1 rounded-lg text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer transition hover:opacity-90 disabled:opacity-50"
              style={primaryButton}
            >
              <FileCheck2 size={12} strokeWidth={1.8} aria-hidden />
              <span>
                Generate Drafts for Selected ({selectedEligibleRows.length})
              </span>
            </button>
          ) : null}
          {hasUnbilled &&
          eligibleVisibleRows.length >= 2 &&
          !allEligibleSelected &&
          !batchProgress ? (
            <button
              type="button"
              data-testid="billing-batch-select-all-ready"
              onClick={selectAllEligible}
              className="px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer transition hover:opacity-85"
              style={ghostButton}
            >
              Select all ready ({eligibleVisibleRows.length})
            </button>
          ) : null}
          {selectedEligibleRows.length > 0 && !batchProgress ? (
            <button
              type="button"
              onClick={() => setSelectedTenantIds(new Set())}
              className="px-2 py-1 rounded-lg text-[11px] font-medium cursor-pointer transition hover:opacity-85 bg-transparent border-0"
              style={{ color: "var(--spark-text-meta)" }}
            >
              Clear
            </button>
          ) : null}
          {rollupTotals.brandsMissingRateCard > 0 ? (
            <button
              type="button"
              onClick={() => setMissingRateOnly((v) => !v)}
              aria-pressed={missingRateOnly}
              className="px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer transition"
              style={{
                background: missingRateOnly
                  ? "var(--spark-orange)"
                  : "rgba(245, 158, 11, 0.12)",
                color: missingRateOnly
                  ? "#ffffff"
                  : "var(--spark-warn-badge-ink, var(--spark-gold))",
                border: "1px solid rgba(245, 158, 11, 0.35)",
              }}
            >
              Missing rate card ({rollupTotals.brandsMissingRateCard})
            </button>
          ) : null}
          {hasUnbilled ? (
            <button
              type="button"
              onClick={() =>
                downloadCsvFile(
                  `spark-unbilled-${windowPreset}.csv`,
                  buildUnbilledRollupCsv(
                    visibleRollupRows,
                    rollup.startDate,
                    rollup.endDate,
                  ),
                )
              }
              className="px-2.5 py-1 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
              style={ghostButton}
            >
              <Download size={11.5} />
              Export Unbilled CSV
            </button>
          ) : null}
          <div
            className="inline-flex items-center gap-1 p-0.5 rounded-lg shrink-0"
            role="group"
            aria-label="Unbilled shift window"
            style={{
              background: "var(--spark-surface-2)",
              border: "1px solid var(--spark-border)",
            }}
          >
            {ROLLUP_WINDOW_PRESETS.map((p) => {
              const active = windowPreset === p.key;
              return (
                <button
                  key={p.key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onChangeWindow(p.key)}
                  className="mono text-[11px] font-semibold px-2 py-1 rounded-md border-0 cursor-pointer transition"
                  style={
                    active
                      ? {
                          background: "var(--spark-surface)",
                          color: "var(--spark-text)",
                          boxShadow: "0 1px 2px rgba(0,0,0,0.16)",
                        }
                      : {
                          background: "transparent",
                          color: "var(--spark-text-meta)",
                        }
                  }
                >
                  {p.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {batchProgress ? (
        <div
          data-testid="billing-batch-progress"
          role="status"
          aria-live="polite"
          className="px-4 py-3 border-t space-y-2"
          style={{
            borderColor: "var(--spark-hairline, var(--spark-border))",
            background: "var(--spark-surface-2)",
          }}
        >
          <div className="flex items-center justify-between gap-2 text-xs font-semibold">
            <span style={{ color: "var(--spark-text)" }}>
              Generating {batchProgress.current} of {batchProgress.total}:{" "}
              {batchProgress.currentBrand}…
            </span>
            <span
              className="mono text-[11px] tab-num"
              style={{ color: "var(--spark-text-meta)" }}
            >
              {Math.round((batchProgress.current / batchProgress.total) * 100)}%
            </span>
          </div>
          <div
            className="h-1.5 w-full rounded-full overflow-hidden"
            style={{ background: "var(--spark-border)" }}
          >
            <div
              className="h-full rounded-full transition-[width] duration-200"
              style={{
                width: `${Math.min(
                  100,
                  Math.round(
                    (batchProgress.current / batchProgress.total) * 100,
                  ),
                )}%`,
                background: "var(--spark-lime)",
              }}
            />
          </div>
        </div>
      ) : null}

      {batchSummary && !batchProgress ? (
        <div
          data-testid="billing-batch-summary"
          role="status"
          className="px-4 py-3 border-t space-y-2"
          style={{
            borderColor: "var(--spark-hairline, var(--spark-border))",
            background:
              batchSummary.errors.length === 0
                ? "var(--spark-ok-bg)"
                : "var(--spark-surface-2)",
          }}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              {batchSummary.errors.length === 0 ? (
                <CheckCircle2
                  size={15}
                  className="shrink-0"
                  style={{ color: "var(--spark-ok-ink)" }}
                  aria-hidden
                />
              ) : (
                <AlertCircle
                  size={15}
                  className="shrink-0"
                  style={{ color: "var(--spark-warn-badge-ink, var(--spark-gold))" }}
                  aria-hidden
                />
              )}
              <p
                className="text-xs font-semibold m-0"
                style={{ color: "var(--spark-text)" }}
              >
                Batch draft run complete: {batchSummary.created.length} of{" "}
                {batchSummary.attempted} draft
                {batchSummary.attempted === 1 ? "" : "s"} created
                {batchSummary.errors.length > 0
                  ? ` · ${batchSummary.errors.length} failed`
                  : ""}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onBatchSummaryChange(null)}
              aria-label="Dismiss batch summary"
              className="p-1 rounded-md cursor-pointer bg-transparent border-0 hover:opacity-80"
              style={{ color: "var(--spark-text-meta)" }}
            >
              <X size={13} aria-hidden />
            </button>
          </div>

          {batchSummary.created.length > 0 ? (
            <div className="flex flex-wrap gap-1.5">
              {batchSummary.created.map((item) => (
                <span
                  key={item.invoiceId}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-medium"
                  style={{
                    background: "var(--spark-surface)",
                    border: "1px solid var(--spark-border)",
                    color: "var(--spark-text)",
                  }}
                >
                  <button
                    type="button"
                    onClick={() => onInspectDraftInvoice(item.invoiceNumber)}
                    className="font-semibold underline underline-offset-2 cursor-pointer bg-transparent border-0 p-0"
                    style={{ color: "var(--spark-text)" }}
                    title={`Filter ledger to ${item.invoiceNumber}`}
                  >
                    {item.invoiceNumber}
                  </button>
                  <span style={{ color: "var(--spark-text-meta)" }}>
                    {item.tenantName}
                  </span>
                  <span className="mono tab-num font-semibold">
                    {formatMoney(num(item.total), item.currency)}
                  </span>
                  {item.shareToken ? (
                    <a
                      href={invoiceShareUrl(item.shareToken)}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`Open ${item.invoiceNumber} invoice link`}
                      title="Open invoice link"
                      className="inline-flex items-center hover:opacity-80"
                      style={{ color: "var(--spark-text-meta)" }}
                    >
                      <ExternalLink size={11} aria-hidden />
                    </a>
                  ) : null}
                </span>
              ))}
            </div>
          ) : null}

          {batchSummary.errors.length > 0 ? (
            <ul className="m-0 pl-4 space-y-1 text-[11px]">
              {batchSummary.errors.map((errItem) => (
                <li
                  key={errItem.tenantId}
                  style={{ color: "var(--spark-flag-ink, var(--spark-orange))" }}
                >
                  <span className="font-semibold">{errItem.tenantName}:</span>{" "}
                  {errItem.reason}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}

      {expanded && hasUnbilled ? (
        <div
          className="border-t max-h-[300px] overflow-auto"
          style={{
            borderColor: "var(--spark-hairline, var(--spark-border))",
            background: "var(--spark-surface-2)",
          }}
        >
          <table className="w-full text-xs border-collapse">
            <thead
              className="spark-sticky-thead"
              style={{
                borderBottom: "1px solid var(--spark-border)",
              }}
            >
              <tr className="text-[11px]" style={{ color: "var(--spark-text-meta)" }}>
                <th className="w-10 py-2 pl-4 pr-1 text-left">
                  <input
                    ref={selectAllRef}
                    type="checkbox"
                    data-testid="billing-batch-select-all"
                    checked={allEligibleSelected}
                    disabled={
                      eligibleVisibleRows.length === 0 || Boolean(batchProgress)
                    }
                    onChange={toggleSelectAllEligible}
                    aria-label="Select all ready brands for batch draft invoicing"
                    title={
                      eligibleVisibleRows.length === 0
                        ? "No brands with an active rate card in view"
                        : "Select all ready brands"
                    }
                    className="h-3.5 w-3.5 rounded cursor-pointer disabled:cursor-not-allowed disabled:opacity-40"
                    style={{ accentColor: "var(--spark-lime)" }}
                  />
                </th>
                <th
                  className="text-left py-2 px-3 font-semibold"
                  aria-sort={
                    rollupSortKey === "brand"
                      ? rollupSortDir === "asc"
                        ? "ascending"
                        : "descending"
                      : "none"
                  }
                >
                  <button
                    type="button"
                    onClick={() => toggleRollupSort("brand")}
                    className="inline-flex items-center gap-1 cursor-pointer"
                  >
                    Brand <ArrowUpDown size={10} />
                  </button>
                </th>
                <th
                  className="text-right py-2 px-3 font-semibold"
                  aria-sort={
                    rollupSortKey === "shifts"
                      ? rollupSortDir === "asc"
                        ? "ascending"
                        : "descending"
                      : "none"
                  }
                >
                  <button
                    type="button"
                    onClick={() => toggleRollupSort("shifts")}
                    className="inline-flex items-center gap-1 cursor-pointer ml-auto"
                  >
                    Shifts <ArrowUpDown size={10} />
                  </button>
                </th>
                <th
                  className="text-left py-2 px-3 font-semibold"
                  aria-sort={
                    rollupSortKey === "window"
                      ? rollupSortDir === "asc"
                        ? "ascending"
                        : "descending"
                      : "none"
                  }
                >
                  <button
                    type="button"
                    onClick={() => toggleRollupSort("window")}
                    className="inline-flex items-center gap-1 cursor-pointer"
                  >
                    Window <ArrowUpDown size={10} />
                  </button>
                </th>
                <th
                  className="text-right py-2 px-3 font-semibold"
                  aria-sort={
                    rollupSortKey === "revenue"
                      ? rollupSortDir === "asc"
                        ? "ascending"
                        : "descending"
                      : "none"
                  }
                >
                  <button
                    type="button"
                    onClick={() => toggleRollupSort("revenue")}
                    className="inline-flex items-center gap-1 cursor-pointer ml-auto"
                  >
                    Est. Billable <ArrowUpDown size={10} />
                  </button>
                </th>
                <th className="text-right py-2 px-4 font-semibold">Action</th>
              </tr>
            </thead>
            <tbody>
              {visibleRollupRows.map((row) => {
                const rangeStart = row.earliestDate || rollup.startDate;
                const rangeEnd = row.latestDate || rollup.endDate;
                const eligible = isBatchDraftEligible(row);
                const checked = eligible && selectedTenantIds.has(row.tenantId);
                return (
                  <tr
                    key={row.tenantId}
                    style={{
                      borderBottom:
                        "1px solid var(--spark-hairline, var(--spark-border))",
                      background: checked
                        ? "rgba(var(--spark-accent-rgb), 0.06)"
                        : undefined,
                    }}
                  >
                    <td className="py-2.5 pl-4 pr-1 align-middle">
                      <input
                        type="checkbox"
                        data-testid={`billing-batch-row-checkbox-${row.tenantId}`}
                        checked={checked}
                        disabled={!eligible || Boolean(batchProgress)}
                        onChange={() => toggleSelectRow(row.tenantId)}
                        aria-label={
                          eligible
                            ? `Select ${row.tenantName} for batch draft invoice`
                            : `${row.tenantName} cannot be batch drafted (rate card needed)`
                        }
                        title={
                          eligible
                            ? `Select ${row.tenantName}`
                            : "Rate card needed before generating a draft invoice"
                        }
                        className="h-3.5 w-3.5 rounded cursor-pointer disabled:cursor-not-allowed disabled:opacity-40"
                        style={{ accentColor: "var(--spark-lime)" }}
                      />
                    </td>
                    <td
                      className="py-2.5 px-3 font-semibold"
                      style={{ color: "var(--spark-text)" }}
                    >
                      {row.tenantName}
                    </td>
                    <td className="py-2.5 px-3 text-right mono tab-num">
                      {row.unbilledEventsCount}
                    </td>
                    <td
                      className="py-2.5 px-3 mono text-[11px] tab-num whitespace-nowrap"
                      style={{ color: "var(--spark-text-meta)" }}
                    >
                      {row.earliestDate ? (
                        <>
                          {formatDate(row.earliestDate)}
                          {row.latestDate && row.latestDate !== row.earliestDate
                            ? ` – ${formatDate(row.latestDate)}`
                            : ""}
                        </>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td
                      className="py-2.5 px-3 text-right mono font-bold tab-num"
                      style={{
                        color:
                          row.estimatedRevenue > 0
                            ? "var(--spark-text)"
                            : "var(--spark-warn-badge-ink, var(--spark-gold))",
                      }}
                    >
                      {row.estimatedRevenue > 0 ? (
                        <div className="py-0.5 px-1.5">
                          <span>
                            {formatMoney(row.estimatedRevenue, "USD")}
                          </span>
                          <div
                            className="h-[2px] w-full rounded-full mt-1 overflow-hidden"
                            style={{ background: "rgba(var(--spark-ink-rgb), 0.08)" }}
                            aria-hidden="true"
                          >
                            <div
                              data-magnitude-bar="unbilled-revenue"
                              className="h-full w-full rounded-full transition-transform duration-200"
                              style={{
                                transform: `scaleX(${Math.max(0, Math.min(1, computeMicroBarPct(row.estimatedRevenue, maxEstimatedRevenue) / 100))})`,
                                transformOrigin: "left center",
                                background: "rgba(var(--spark-ink-rgb), 0.42)",
                              }}
                            />
                          </div>
                        </div>
                      ) : (
                        "Rate card needed"
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      <button
                        type="button"
                        disabled={Boolean(batchProgress)}
                        onClick={() =>
                          onGenerateForBrand({
                            tenantId: row.tenantId,
                            tenantName: row.tenantName,
                            startDate: rangeStart,
                            endDate: rangeEnd,
                          })
                        }
                        className="px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition hover:opacity-90 disabled:opacity-50"
                        style={primaryButton}
                      >
                        <FileCheck2 size={12.5} strokeWidth={1.65} aria-hidden />
                        <span>Generate Draft</span>
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot
              className="sticky bottom-0"
              style={{
                background: "var(--spark-surface)",
                borderTop: "1px solid var(--spark-border)",
              }}
            >
              <tr className="font-semibold">
                <td className="py-2 pl-4 pr-1" />
                <td className="py-2 px-3">
                  {visibleTotals.brandCount}{" "}
                  {visibleTotals.brandCount === 1 ? "brand" : "brands"}
                  {visibleTotals.brandsMissingRateCard > 0
                    ? ` (${visibleTotals.brandsMissingRateCard} missing rate card)`
                    : ""}
                </td>
                <td className="py-2 px-3 text-right mono tab-num">
                  {visibleTotals.totalUnbilledEvents}
                </td>
                <td className="py-2 px-3" />
                <td className="py-2 px-3 text-right mono tab-num">
                  {formatMoney(visibleTotals.totalEstimatedRevenue, "USD")}
                </td>
                <td className="py-2 px-4" />
              </tr>
            </tfoot>
          </table>
        </div>
      ) : null}

      {batchConfirmOpen && selectedEligibleRows.length > 0 ? (
        <Suspense fallback={null}>
          <ConfirmDialog
            kicker="Month-end batch"
            title={`Generate ${selectedEligibleRows.length} draft invoice${selectedEligibleRows.length === 1 ? "" : "s"}?`}
            confirmLabel={`Generate ${selectedEligibleRows.length} draft${selectedEligibleRows.length === 1 ? "" : "s"}`}
            busy={Boolean(batchProgress)}
            body={
              <>
                Create{" "}
                <strong style={{ color: "var(--spark-text)" }}>
                  {selectedEligibleRows.length} draft invoice
                  {selectedEligibleRows.length === 1 ? "" : "s"}
                </strong>{" "}
                covering{" "}
                <span className="mono tab-num font-semibold">
                  {selectedShiftsTotal}
                </span>{" "}
                completed shift{selectedShiftsTotal === 1 ? "" : "s"} and{" "}
                <strong
                  className="mono tab-num"
                  style={{ color: "var(--spark-text)" }}
                >
                  {formatMoney(selectedEstimatedTotal, "USD")}
                </strong>{" "}
                in estimated unbilled revenue. Brands run sequentially using
                their active rate cards (Net 30); if any single brand fails, the
                rest still finish.
              </>
            }
            onConfirm={() => void runBatchDraftGeneration()}
            onCancel={() => {
              if (batchProgress) return;
              setBatchConfirmOpen(false);
            }}
          />
        </Suspense>
      ) : null}
    </section>
  );
};

const GenerateFromEventsModal: React.FC<{
  tenantId: string;
  tenantName?: string | null;
  initialStartDate?: string;
  initialEndDate?: string;
  onClose: () => void;
  onGenerated: () => void;
}> = ({
  tenantId,
  tenantName,
  initialStartDate,
  initialEndDate,
  onClose,
  onGenerated,
}) => {
  const showAlert = useAlertStore((s) => s.showAlert);
  const today = useMemo(() => new Date().toISOString().slice(0, 10), []);
  const defaultStart = useMemo(() => {
    const d = new Date();
    d.setDate(1);
    return d.toISOString().slice(0, 10);
  }, []);
  const [startDate, setStartDate] = useState(initialStartDate || defaultStart);
  const [endDate, setEndDate] = useState(initialEndDate || today);
  const [dueInDays, setDueInDays] = useState("30");
  const [notes, setNotes] = useState("");
  const [commitGenerate, generating] =
    useMutation<GenerateDraftInvoiceMutationType>(GenerateDraftInvoiceMutation);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!startDate || !endDate || generating) return;
    commitGenerate({
      variables: {
        input: {
          tenantId,
          startDate,
          endDate,
          dueInDays: Math.max(1, Math.min(180, parseInt(dueInDays || "30", 10) || 30)),
          notes: notes.trim() || null,
        },
      },
      onCompleted: (res) => {
        const payload = res.generateDraftInvoiceFromEvents;
        if (payload?.success) {
          showAlert(
            payload.message || "Draft invoice generated from completed events.",
            "success",
          );
          onGenerated();
          onClose();
        } else {
          showAlert(
            payload?.message ?? "No eligible unbilled events found in that window.",
            "error",
          );
        }
      },
      onError: (err) => {
        showAlert(`Couldn't generate invoice: ${err.message}`, "error");
      },
    });
  };

  return (
    <Suspense fallback={null}>
      <LazySparkOverlay onClose={onClose} saving={generating} size="md">
      <div
        className="p-5 space-y-4"
        style={{
          color: "var(--spark-text)",
        }}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-bold m-0">
              Generate draft from events{tenantName ? ` · ${tenantName}` : ""}
            </h2>
            <p className="text-xs mt-1 m-0" style={{ color: "var(--spark-text-meta)" }}>
              Pulls completed, unbilled shifts in this date range using the brand&apos;s active rate card plus approved pass-through expenses.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="p-1.5 rounded-lg cursor-pointer hover:opacity-80"
            style={{ color: "var(--spark-text-meta)" }}
          >
            <X size={16} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <label className="block space-y-1 text-xs font-medium">
              <span style={{ color: "var(--spark-text-secondary)" }}>Start date</span>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                required
                className="w-full rounded-xl px-3 py-2 text-xs"
                style={{
                  background: "var(--spark-surface-2)",
                  border: "1px solid var(--spark-border)",
                  color: "var(--spark-text)",
                }}
              />
            </label>
            <label className="block space-y-1 text-xs font-medium">
              <span style={{ color: "var(--spark-text-secondary)" }}>End date</span>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                required
                className="w-full rounded-xl px-3 py-2 text-xs"
                style={{
                  background: "var(--spark-surface-2)",
                  border: "1px solid var(--spark-border)",
                  color: "var(--spark-text)",
                }}
              />
            </label>
          </div>
          <label className="block space-y-1 text-xs font-medium">
            <span style={{ color: "var(--spark-text-secondary)" }}>Payment terms (days)</span>
            <input
              type="number"
              min={1}
              max={180}
              value={dueInDays}
              onChange={(e) => setDueInDays(e.target.value)}
              className="w-full rounded-xl px-3 py-2 text-xs"
              style={{
                background: "var(--spark-surface-2)",
                border: "1px solid var(--spark-border)",
                color: "var(--spark-text)",
              }}
            />
          </label>
          <label className="block space-y-1 text-xs font-medium">
            <span style={{ color: "var(--spark-text-secondary)" }}>Notes (optional)</span>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Campaign billing notes or PO reference"
              className="w-full rounded-xl px-3 py-2 text-xs"
              style={{
                background: "var(--spark-surface-2)",
                border: "1px solid var(--spark-border)",
                color: "var(--spark-text)",
              }}
            />
          </label>
          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer"
              style={ghostButton}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={generating}
              className="px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              style={primaryButton}
            >
              <FileCheck2 size={13.5} strokeWidth={1.65} aria-hidden />
              <span>{generating ? "Generating…" : "Generate draft"}</span>
            </button>
          </div>
        </form>
      </div>
      </LazySparkOverlay>
    </Suspense>
  );
};

export default function SparkBilling() {
  const { tenantId } = useAuthStore();
  const { isClient } = useSparkRole();
  const readOnly = isClient;
  const [searchParams] = useSearchParams();
  const urlFilter = searchParams.get("filter");
  const urlClient = searchParams.get("client");
  const urlBrand = searchParams.get("brand");
  const urlStatus = searchParams.get("status") as StatusFilter | null;
  const [refreshKey, setRefreshKey] = useState(0);
  const [status, setStatus] = useState<StatusFilter>(() =>
    urlStatus && ["all", "draft", "sent", "paid", "overdue", "void"].includes(urlStatus)
      ? urlStatus
      : "all",
  );
  const [searchQuery, setSearchQuery] = useState(() => urlBrand ?? "");

  const [modalOpen, setModalOpen] = useState(false);
  const [generateTarget, setGenerateTarget] = useState<GenerateTarget | null>(null);
  const openedFromUrlRef = useRef(false);
  useEffect(() => {
    if (openedFromUrlRef.current || readOnly) return;
    if (urlFilter !== "unbilled") return;
    const targetTenantId = urlClient || tenantId;
    if (!targetTenantId) return;
    openedFromUrlRef.current = true;
    setGenerateTarget({
      tenantId: targetTenantId,
      tenantName: urlBrand || undefined,
    });
  }, [urlFilter, urlClient, urlBrand, tenantId, readOnly]);
  const [rollupWindow, setRollupWindow] = useState<RollupWindowPreset>("90d");
  const [batchSummary, setBatchSummary] = useState<BatchDraftSummary | null>(
    null,
  );
  const [editing, setEditing] = useState<Invoice | null>(null);

  const [meta, setMeta] = useState<{
    total: number;
    outstanding: string;
    exportCsv?: (() => void) | null;
    copyBrief?: (() => Promise<void>) | null;
  }>({
    total: 0,
    outstanding: "",
    exportCsv: null,
    copyBrief: null,
  });

  const onMeta = useCallback(
    (m: {
      total: number;
      outstanding: string;
      exportCsv?: (() => void) | null;
      copyBrief?: (() => Promise<void>) | null;
    }) => setMeta(m),
    [],
  );

  const refresh = useCallback(() => setRefreshKey((k) => k + 1), []);

  const openNew = () => {
    setEditing(null);
    setModalOpen(true);
  };
  const openEdit = (inv: Invoice) => {
    setEditing(inv);
    setModalOpen(true);
  };

  return (
    <Layout>
      <div className="space-y-5 w-full max-w-[1400px] spark-scale">
        <SparkPageHeader
          eyebrow={`Billing · ${meta.total} invoice${meta.total === 1 ? "" : "s"}${meta.outstanding ? ` · ${meta.outstanding} open` : ""}`}
          title="Invoices"
          support={
            readOnly ? (
              "Issued invoices, line items, and PDFs."
            ) : (
              <>
                Client invoices and balances. Payouts live in{" "}
                <Link
                  to="/payments"
                  className="font-medium underline underline-offset-2"
                  style={{ color: "var(--spark-sky, var(--spark-text))" }}
                >
                  Payments
                </Link>
                .
              </>
            )
          }
          action={
            <div className="flex items-center gap-2 flex-wrap">
              {meta.copyBrief ? (
                <button
                  type="button"
                  onClick={() => void meta.copyBrief?.()}
                  className="px-3.5 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition hover:opacity-85"
                  style={ghostButton}
                >
                  <Copy size={13.5} strokeWidth={1.85} aria-hidden="true" />
                  <span>{readOnly ? "Copy AP Aging Brief" : "Copy AR Aging Brief"}</span>
                </button>
              ) : null}
              {meta.exportCsv ? (
                <button
                  type="button"
                  onClick={() => meta.exportCsv?.()}
                  className="px-3.5 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition hover:opacity-85"
                  style={ghostButton}
                >
                  <Download size={13.5} strokeWidth={1.85} aria-hidden="true" />
                  <span>Export CSV</span>
                </button>
              ) : null}
              {!readOnly && tenantId ? (
                <button
                  type="button"
                  onClick={() => setGenerateTarget({ tenantId })}
                  className="px-3.5 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition hover:opacity-85"
                  style={ghostButton}
                >
                  <FileCheck2 size={13.5} strokeWidth={1.65} aria-hidden="true" />
                  <span>Generate from events</span>
                </button>
              ) : null}
              {!readOnly ? (
                <button
                  type="button"
                  onClick={openNew}
                  className="px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition hover:opacity-90"
                  style={primaryButton}
                >
                  <Plus size={14} strokeWidth={2.2} aria-hidden="true" />
                  <span>New invoice</span>
                </button>
              ) : null}
            </div>
          }
        />

        <SparkHubTabs tabs={BILLING_HUB_TABS} ariaLabel="Billing views" />

        <ErrorBoundary key={`billing-ledger-${tenantId ?? "all"}-${refreshKey}`}>
          <Suspense fallback={<PanelSkeleton label="Loading invoices" />}>
            <BillingLedgerBody
              key={`${tenantId ?? "all"}-${readOnly ? "ro" : "rw"}`}
              tenantId={tenantId}
              status={status}
              onStatusChange={setStatus}
              searchQuery={searchQuery}
              onSearchChange={setSearchQuery}
              readOnly={readOnly}
              refreshKey={refreshKey}
              unbilledSlot={
                !readOnly ? (
                  <ErrorBoundary fallback={null}>
                    <Suspense
                      fallback={
                        <div
                          className="min-h-[88px] spark-card p-4 flex items-center justify-between gap-4"
                          aria-busy="true"
                          aria-label="Loading unbilled completed shifts"
                        >
                          <div className="space-y-2">
                            <div className="skeleton-block h-3.5 w-44 rounded" />
                            <div className="skeleton-block h-3 w-64 rounded" />
                          </div>
                          <div className="flex items-center gap-2">
                            <div className="skeleton-block h-7 w-28 rounded-lg" />
                            <div className="skeleton-block h-7 w-36 rounded-lg" />
                          </div>
                        </div>
                      }
                    >
                      <UnbilledRevenueRollupCard
                        windowPreset={rollupWindow}
                        onChangeWindow={setRollupWindow}
                        refreshKey={refreshKey}
                        onGenerateForBrand={(target) => setGenerateTarget(target)}
                        onBatchGenerated={refresh}
                        batchSummary={batchSummary}
                        onBatchSummaryChange={setBatchSummary}
                        onInspectDraftInvoice={(invoiceNumber) => {
                          setStatus("draft");
                          setSearchQuery(invoiceNumber);
                        }}
                      />
                    </Suspense>
                  </ErrorBoundary>
                ) : null
              }
              onEdit={openEdit}
              onChanged={refresh}
              onMeta={onMeta}
            />
          </Suspense>
        </ErrorBoundary>
      </div>

      {!readOnly && modalOpen && (
        <InvoiceFormModal
          tenantId={tenantId}
          existing={editing}
          onClose={() => setModalOpen(false)}
          onSaved={refresh}
        />
      )}
      {!readOnly && generateTarget && (
        <GenerateFromEventsModal
          key={`${generateTarget.tenantId}:${generateTarget.startDate ?? ""}:${generateTarget.endDate ?? ""}`}
          tenantId={generateTarget.tenantId}
          tenantName={generateTarget.tenantName}
          initialStartDate={generateTarget.startDate}
          initialEndDate={generateTarget.endDate}
          onClose={() => setGenerateTarget(null)}
          onGenerated={refresh}
        />
      )}
    </Layout>
  );
}
