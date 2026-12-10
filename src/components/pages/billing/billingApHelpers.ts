import {
  formatBillingDate,
  formatMoney,
  isInvoiceOverdue,
  overdueDaysCount,
  parseBillingNumber,
  stripPct,
} from "./billingHelpers";

/**
 * Pure AP remittance summary, payment follow-up, and single-invoice line-item
 * CSV export helpers shared by `/invoice/:token` (`PublicInvoice.tsx`) and
 * `/billing` (`SparkBilling.tsx`).
 */

export interface ApInvoiceLineLike {
  readonly description: string;
  readonly quantity: string;
  readonly unitPrice: string;
  readonly amount: string;
}

export interface ApInvoiceSummaryInput {
  readonly number: string;
  readonly status: string;
  readonly clientName: string;
  readonly issueDate?: string | null;
  readonly dueDate?: string | null;
  readonly currency?: string | null;
  readonly notes?: string | null;
  readonly subtotal?: string | null;
  readonly taxRate?: string | null;
  readonly taxAmount?: string | null;
  readonly total?: string | null;
  readonly lineItems: ReadonlyArray<ApInvoiceLineLike>;
}

const FORMULA_PREFIX_RE = /^[=+\-@\t\r]/;

function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  let s = String(value);
  if (typeof value === "string" && FORMULA_PREFIX_RE.test(s)) {
    s = `'${s}`;
  }
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function statusDisplayLabel(status: string, overdue: boolean): string {
  if (overdue) return "Overdue";
  const normalized = (status || "open").trim().toLowerCase();
  return normalized.charAt(0).toUpperCase() + normalized.slice(1);
}

export function formatInvoiceApSummary(
  inv: ApInvoiceSummaryInput,
  opts?: { shareUrl?: string; pdfUrl?: string; now?: Date },
): string {
  const now = opts?.now ?? new Date();
  const currency = (inv.currency || "USD").toUpperCase();
  const overdue = isInvoiceOverdue(inv, now);
  const pastDueDays = overdue ? overdueDaysCount(inv.dueDate, now) : 0;
  const statusText = `${statusDisplayLabel(inv.status, overdue)}${
    pastDueDays > 0 ? ` · ${pastDueDays}d past due` : ""
  }`;

  const subtotal = formatMoney(parseBillingNumber(inv.subtotal), currency);
  const taxAmt = formatMoney(parseBillingNumber(inv.taxAmount), currency);
  const taxPct = stripPct(inv.taxRate) || "0";
  const total = formatMoney(parseBillingNumber(inv.total), currency);

  const lines: string[] = [
    `Invoice ${inv.number} — ${inv.clientName} (${statusText})`,
    `Issued: ${formatBillingDate(inv.issueDate)} · Due: ${formatBillingDate(inv.dueDate)} · Currency: ${currency}`,
  ];

  if (inv.lineItems.length > 0) {
    lines.push("", `Line items (${inv.lineItems.length}):`);
    const preview = inv.lineItems.slice(0, 8);
    for (const item of preview) {
      const unit = formatMoney(parseBillingNumber(item.unitPrice), currency);
      const amt = formatMoney(parseBillingNumber(item.amount), currency);
      lines.push(`• ${item.description} (${item.quantity} × ${unit}) = ${amt}`);
    }
    if (inv.lineItems.length > preview.length) {
      lines.push(`• +${inv.lineItems.length - preview.length} more line item(s)`);
    }
  }

  lines.push(
    "",
    `Subtotal: ${subtotal} · Tax (${taxPct}%): ${taxAmt} · Total: ${total}`,
  );

  if (opts?.shareUrl) {
    lines.push(`Invoice link: ${opts.shareUrl}`);
  }
  if (opts?.pdfUrl) {
    lines.push(`PDF: ${opts.pdfUrl}`);
  }

  return lines.join("\n").trim();
}

export function formatPaymentFollowUpNote(
  inv: ApInvoiceSummaryInput,
  shareUrl: string,
  now: Date = new Date(),
): string {
  const currency = (inv.currency || "USD").toUpperCase();
  const total = formatMoney(parseBillingNumber(inv.total), currency);
  const due = formatBillingDate(inv.dueDate);
  const overdue = isInvoiceOverdue(inv, now);
  const pastDueDays = overdue ? overdueDaysCount(inv.dueDate, now) : 0;
  const timing =
    pastDueDays > 0
      ? `due ${due} (${pastDueDays}d past due)`
      : `due ${due}`;

  return [
    `Hi ${inv.clientName} team — quick follow-up on Invoice ${inv.number} for ${total}, ${timing}.`,
    `Direct invoice & PDF link: ${shareUrl}`,
  ].join("\n");
}

export function buildSingleInvoiceLineItemsCsv(
  inv: ApInvoiceSummaryInput,
): string {
  const currency = (inv.currency || "USD").toUpperCase();
  const header = [
    "Invoice Number",
    "Client",
    "Status",
    "Issue Date",
    "Due Date",
    "Currency",
    "Line #",
    "Description",
    "Quantity",
    "Unit Price",
    "Line Amount",
    "Subtotal",
    "Tax Rate %",
    "Tax Amount",
    "Total",
  ];

  const subtotalVal = parseBillingNumber(inv.subtotal).toFixed(2);
  const taxPctVal = stripPct(inv.taxRate) || "0";
  const taxAmtVal = parseBillingNumber(inv.taxAmount).toFixed(2);
  const totalVal = parseBillingNumber(inv.total).toFixed(2);

  const items =
    inv.lineItems.length > 0
      ? inv.lineItems
      : [
          {
            description: "Invoice summary (no line items)",
            quantity: "1",
            unitPrice: inv.total ?? "0",
            amount: inv.total ?? "0",
          },
        ];

  const rows = items.map((li, idx) => [
    inv.number,
    inv.clientName,
    inv.status,
    inv.issueDate ?? "",
    inv.dueDate ?? "",
    currency,
    idx + 1,
    li.description,
    li.quantity,
    parseBillingNumber(li.unitPrice).toFixed(2),
    parseBillingNumber(li.amount).toFixed(2),
    subtotalVal,
    taxPctVal,
    taxAmtVal,
    totalVal,
  ]);

  return [header, ...rows]
    .map((r) => r.map(escapeCsvCell).join(","))
    .join("\r\n");
}

export function sanitizeInvoiceCsvFilename(invoiceNumber: string): string {
  const cleaned = (invoiceNumber || "invoice")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  return `invoice-${cleaned || "summary"}-line-items.csv`;
}
