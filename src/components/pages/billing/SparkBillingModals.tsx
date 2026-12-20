import { lazy, Suspense, useMemo, useState } from "react";
import { useMutation } from "react-relay/hooks";
import { FileCheck2, Plus, Trash2, X } from "lucide-react";
import { CreateInvoiceMutation } from "@/api/mutations/CreateInvoiceMutation";
import type { CreateInvoiceMutation as CreateInvoiceMutationType } from "@api/mutations/__generated__/CreateInvoiceMutation.graphql";
import { UpdateInvoiceMutation } from "@/api/mutations/UpdateInvoiceMutation";
import type { UpdateInvoiceMutation as UpdateInvoiceMutationType } from "@api/mutations/__generated__/UpdateInvoiceMutation.graphql";
import { GenerateDraftInvoiceMutation } from "@/api/mutations/GenerateDraftInvoiceMutation";
import type { GenerateDraftInvoiceMutation as GenerateDraftInvoiceMutationType } from "@api/mutations/__generated__/GenerateDraftInvoiceMutation.graphql";
import type { InvoicesQuery$data } from "@api/queries/__generated__/InvoicesQuery.graphql";
import { useAlertStore } from "@/store/alertStore";
import { parseLocaleNumber } from "@/utils";
const LazySparkOverlay = lazy(() => import("@/shared/SparkOverlay"));
import {
  computeDraftInvoiceTotals,
  computeDraftLineAmount,
  formatMoney,
  stripPct,
} from "./billingHelpers";

export type BillingInvoice = InvoicesQuery$data["invoices"][number];
export type BillingLineItem = BillingInvoice["lineItems"][number];

// eslint-disable-next-line react-refresh/only-export-components
export const inputStyle: React.CSSProperties = {
  background: "var(--spark-field-bg, var(--spark-bg))",
  border: "1px solid var(--spark-border)",
  color: "var(--spark-text)",
  outline: "none",
};

// eslint-disable-next-line react-refresh/only-export-components
export const primaryButton: React.CSSProperties = {
  background: "var(--spark-lime)",
  color: "var(--spark-on-accent)",
  border: "1px solid var(--spark-lime)",
};

// eslint-disable-next-line react-refresh/only-export-components
export const ghostButton: React.CSSProperties = {
  background: "var(--spark-surface)",
  color: "var(--spark-text)",
  border: "1px solid var(--spark-border)",
};

export const Field: React.FC<{ label: string; children: React.ReactNode }> = ({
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

export type DraftLine = {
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

// ─── Line-item editor (responsive stacked mobile + 5-col desktop) ──────
export const LineItemEditor: React.FC<{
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
            <div
              className="flex items-center justify-between pt-1 sm:pt-0 sm:block sm:text-right border-t sm:border-0"
              style={{ borderColor: "var(--spark-hairline, var(--spark-border))" }}
            >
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

// ─── Invoice create / edit modal ───────────────────────────────────────
export const InvoiceFormModal: React.FC<{
  tenantId: string | null;
  existing: BillingInvoice | null;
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
        .map((li: BillingLineItem) => ({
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

// ─── Generate draft invoice from completed events modal ────────────────
export const GenerateFromEventsModal: React.FC<{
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
          dueInDays: Math.max(
            1,
            Math.min(180, parseInt(dueInDays || "30", 10) || 30),
          ),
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
            payload?.message ??
              "No eligible unbilled events found in that window.",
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
              <p
                className="text-xs mt-1 m-0"
                style={{ color: "var(--spark-text-meta)" }}
              >
                Pulls completed, unbilled shifts in this date range using the
                brand&apos;s active rate card plus approved pass-through expenses.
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
                <span style={{ color: "var(--spark-text-secondary)" }}>
                  Start date
                </span>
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
                <span style={{ color: "var(--spark-text-secondary)" }}>
                  End date
                </span>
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
              <span style={{ color: "var(--spark-text-secondary)" }}>
                Payment terms (days)
              </span>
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
              <span style={{ color: "var(--spark-text-secondary)" }}>
                Notes (optional)
              </span>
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
