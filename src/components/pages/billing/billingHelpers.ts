export type InvoiceStatusFilter =
  | "all"
  | "draft"
  | "sent"
  | "overdue"
  | "paid"
  | "void";

export type InvoiceBucket =
  | "open"
  | "overdue"
  | "paid"
  | "draft"
  | "void"
  | "other";

export const STATUS_TABS: ReadonlyArray<{
  key: InvoiceStatusFilter;
  label: string;
}> = [
  { key: "all", label: "All" },
  { key: "draft", label: "Draft" },
  { key: "sent", label: "Sent" },
  { key: "overdue", label: "Overdue" },
  { key: "paid", label: "Paid" },
  { key: "void", label: "Void" },
];

export const CLIENT_STATUS_TABS: ReadonlyArray<{
  key: InvoiceStatusFilter;
  label: string;
}> = [
  { key: "all", label: "All" },
  { key: "sent", label: "Open" },
  { key: "overdue", label: "Overdue" },
  { key: "paid", label: "Paid" },
  { key: "void", label: "Void" },
];

export interface BillingInvoiceLike {
  readonly number: string;
  readonly status: string;
  readonly clientName: string;
  readonly issueDate?: string | null;
  readonly dueDate?: string | null;
  readonly paidAt?: string | null;
  readonly subtotal?: string | null;
  readonly taxRate?: string | null;
  readonly taxAmount?: string | null;
  readonly total?: string | null;
  readonly currency?: string | null;
  readonly notes?: string | null;
  readonly lineItems: ReadonlyArray<{
    readonly description: string;
  }>;
}

export interface BillingKpiSummary {
  openSum: number;
  openCount: number;
  overdueSum: number;
  overdueCount: number;
  paidSum: number;
  paidCount: number;
  draftSum: number;
  draftCount: number;
  voidSum: number;
  voidCount: number;
}

export interface UnbilledRollupRowLike {
  readonly tenantId: string;
  readonly tenantName: string;
  readonly unbilledEventsCount: number;
  readonly estimatedRevenue: number;
  readonly earliestDate?: string | null;
  readonly latestDate?: string | null;
}

export interface UnbilledRollupTotals {
  brandCount: number;
  totalUnbilledEvents: number;
  totalEstimatedRevenue: number;
  brandsMissingRateCard: number;
}

export function todayLocalYmd(now: Date = new Date()): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

export function isInvoiceOverdue(
  invoice: Pick<BillingInvoiceLike, "status" | "dueDate">,
  now: Date = new Date(),
): boolean {
  if (invoice.status !== "sent" || !invoice.dueDate) return false;
  const dueYmd = invoice.dueDate.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dueYmd)) return false;
  return dueYmd < todayLocalYmd(now);
}

export function overdueDaysCount(
  dueDate: string | null | undefined,
  now: Date = new Date(),
): number {
  if (!dueDate) return 0;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(dueDate);
  if (!m) return 0;
  const due = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const diff = Math.floor((today.getTime() - due.getTime()) / 86_400_000);
  return diff > 0 ? diff : 0;
}

export function classifyInvoiceBucket(
  invoice: Pick<BillingInvoiceLike, "status" | "dueDate">,
  now: Date = new Date(),
): InvoiceBucket {
  if (invoice.status === "sent") {
    return isInvoiceOverdue(invoice, now) ? "overdue" : "open";
  }
  if (
    invoice.status === "paid" ||
    invoice.status === "draft" ||
    invoice.status === "void"
  ) {
    return invoice.status;
  }
  return "other";
}

export function formatBillingDate(raw: string | null | undefined): string {
  if (!raw) return "—";
  const ymd = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw.trim());
  if (ymd) {
    return new Date(
      Number(ymd[1]),
      Number(ymd[2]) - 1,
      Number(ymd[3]),
    ).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  }
  try {
    return new Date(raw).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  } catch {
    return raw;
  }
}

export function parseBillingNumber(raw: string | null | undefined): number {
  if (raw == null) return 0;
  const n = Number(String(raw).trim().replace(/[$,]/g, ""));
  return Number.isFinite(n) ? n : 0;
}

export function stripPct(raw: string | null | undefined): string {
  if (raw == null) return "";
  return String(raw).trim().replace(/[$%,]/g, "");
}

export function formatMoney(amount: number, currency: string): string {
  const code = (currency || "USD").toUpperCase();
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: code,
    }).format(amount);
  } catch {
    return `${code} ${amount.toFixed(2)}`;
  }
}

export function computeDraftLineAmount(line: {
  quantity: string;
  unitPrice: string;
}): number {
  return parseBillingNumber(line.quantity) * parseBillingNumber(line.unitPrice);
}

export function computeDraftInvoiceTotals(
  lines: ReadonlyArray<{ quantity: string; unitPrice: string }>,
  taxRate: string,
): {
  subtotal: number;
  taxPct: number;
  taxAmount: number;
  total: number;
} {
  const subtotal = lines.reduce(
    (sum, line) => sum + computeDraftLineAmount(line),
    0,
  );
  const taxPct = parseBillingNumber(taxRate);
  const taxAmount = subtotal * (taxPct / 100);
  const total = subtotal + taxAmount;
  return { subtotal, taxPct, taxAmount, total };
}

export function visibleBillingInvoices<T extends { status: string }>(
  invoices: readonly T[],
  readOnly: boolean,
): T[] {
  return readOnly
    ? invoices.filter((inv) => inv.status !== "draft")
    : [...invoices];
}

export function computeInvoiceKpis(
  invoices: ReadonlyArray<Pick<BillingInvoiceLike, "status" | "dueDate" | "total">>,
  now: Date = new Date(),
): BillingKpiSummary {
  let openSum = 0;
  let openCount = 0;
  let overdueSum = 0;
  let overdueCount = 0;
  let paidSum = 0;
  let paidCount = 0;
  let draftSum = 0;
  let draftCount = 0;
  let voidSum = 0;
  let voidCount = 0;

  for (const inv of invoices) {
    const amt = parseBillingNumber(inv.total);
    if (inv.status === "sent") {
      openSum += amt;
      openCount += 1;
      if (isInvoiceOverdue(inv, now)) {
        overdueSum += amt;
        overdueCount += 1;
      }
    } else if (inv.status === "paid") {
      paidSum += amt;
      paidCount += 1;
    } else if (inv.status === "draft") {
      draftSum += amt;
      draftCount += 1;
    } else if (inv.status === "void") {
      voidSum += amt;
      voidCount += 1;
    }
  }

  return {
    openSum,
    openCount,
    overdueSum,
    overdueCount,
    paidSum,
    paidCount,
    draftSum,
    draftCount,
    voidSum,
    voidCount,
  };
}

export function countForInvoiceTab(
  key: InvoiceStatusFilter,
  totalCount: number,
  kpis: BillingKpiSummary,
): number {
  switch (key) {
    case "all":
      return totalCount;
    case "draft":
      return kpis.draftCount;
    case "sent":
      return kpis.openCount;
    case "overdue":
      return kpis.overdueCount;
    case "paid":
      return kpis.paidCount;
    case "void":
      return kpis.voidCount;
  }
}

export function filterBillingInvoices<T extends BillingInvoiceLike>(
  invoices: readonly T[],
  status: InvoiceStatusFilter,
  searchQuery: string,
  now: Date = new Date(),
): T[] {
  const q = searchQuery.trim().toLowerCase();
  return invoices.filter((inv) => {
    if (status === "overdue") {
      if (!isInvoiceOverdue(inv, now)) return false;
    } else if (status !== "all") {
      if (inv.status !== status) return false;
    }
    if (!q) return true;
    return (
      inv.number.toLowerCase().includes(q) ||
      inv.clientName.toLowerCase().includes(q) ||
      (inv.notes || "").toLowerCase().includes(q) ||
      inv.lineItems.some((li) => li.description.toLowerCase().includes(q))
    );
  });
}

export function buildInvoicesCsv(
  invoices: ReadonlyArray<BillingInvoiceLike>,
  now: Date = new Date(),
): string {
  const esc = (v: string | number | null | undefined) => {
    const s = v == null ? "" : String(v);
    const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
    return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  const headers = [
    "Invoice #",
    "Status",
    "Client",
    "Issued",
    "Due Date",
    "Days Overdue",
    "Paid At",
    "Subtotal",
    "Tax Rate (%)",
    "Tax Amount",
    "Total",
    "Currency",
    "Notes",
  ];
  const rows = invoices.map((inv) => {
    const overdue = isInvoiceOverdue(inv, now);
    const daysOverdue = overdue ? overdueDaysCount(inv.dueDate, now) : 0;
    const sub = parseBillingNumber(inv.subtotal);
    const tot = parseBillingNumber(inv.total);
    const taxAmt =
      inv.taxAmount != null
        ? inv.taxAmount
        : Math.max(0, tot - sub).toFixed(2);
    return [
      inv.number,
      overdue ? "overdue" : inv.status,
      inv.clientName,
      inv.issueDate,
      inv.dueDate,
      daysOverdue,
      inv.paidAt,
      inv.subtotal,
      inv.taxRate,
      taxAmt,
      inv.total,
      inv.currency,
      inv.notes,
    ];
  });
  return `\uFEFF${[
    headers.map(esc).join(","),
    ...rows.map((r) => r.map(esc).join(",")),
  ].join("\n")}`;
}

export function buildUnbilledRollupCsv(
  rows: ReadonlyArray<UnbilledRollupRowLike>,
  fallbackStart?: string | null,
  fallbackEnd?: string | null,
): string {
  const esc = (v: string | number | null | undefined) => {
    const s = v == null ? "" : String(v);
    const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
    return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  const headers = [
    "Brand",
    "Completed Unbilled Shifts",
    "Earliest Shift",
    "Latest Shift",
    "Est. Billable (USD)",
    "Rate Card Status",
  ];
  const lines = [
    headers.map(esc).join(","),
    ...rows.map((r) =>
      [
        r.tenantName,
        r.unbilledEventsCount,
        r.earliestDate ?? fallbackStart ?? "",
        r.latestDate ?? fallbackEnd ?? "",
        r.estimatedRevenue > 0 ? r.estimatedRevenue.toFixed(2) : "0.00",
        r.estimatedRevenue > 0 ? "Configured" : "Missing rate card",
      ]
        .map(esc)
        .join(","),
    ),
  ];
  return `\uFEFF${lines.join("\n")}\n`;
}

export function buildBillingAgingBrief(
  invoices: ReadonlyArray<BillingInvoiceLike>,
  readOnly: boolean,
  now: Date = new Date(),
): string {
  const currency = invoices[0]?.currency || "USD";
  let subtotal = 0;
  let total = 0;
  let overdueTotal = 0;
  let overdueCount = 0;
  for (const inv of invoices) {
    const s = parseBillingNumber(inv.subtotal);
    const t = parseBillingNumber(inv.total);
    subtotal += s;
    total += t;
    if (isInvoiceOverdue(inv, now)) {
      overdueTotal += t;
      overdueCount += 1;
    }
  }
  const title = readOnly ? "AP Aging Brief" : "AR Aging Brief";
  const lines = [
    `${title} — ${invoices.length} invoice${invoices.length === 1 ? "" : "s"} · Subtotal ${formatMoney(subtotal, currency)} · Total ${formatMoney(total, currency)} · Overdue ${formatMoney(overdueTotal, currency)} (${overdueCount})`,
    "",
  ];
  for (const inv of invoices.slice(0, 25)) {
    const overdue = isInvoiceOverdue(inv, now);
    const days = overdue ? overdueDaysCount(inv.dueDate, now) : 0;
    const statusText = overdue ? `OVERDUE ${days}d` : inv.status.toUpperCase();
    lines.push(
      `• ${inv.number} · ${inv.clientName} · ${formatMoney(parseBillingNumber(inv.total), inv.currency || currency)} · ${statusText}${inv.dueDate ? ` · Due ${inv.dueDate.slice(0, 10)}` : ""}`,
    );
  }
  if (invoices.length > 25) {
    lines.push(`…and ${invoices.length - 25} more invoices.`);
  }
  return lines.join("\n");
}

export function summarizeUnbilledRollup(
  rows: ReadonlyArray<UnbilledRollupRowLike>,
): UnbilledRollupTotals {
  let totalUnbilledEvents = 0;
  let totalEstimatedRevenue = 0;
  let brandsMissingRateCard = 0;

  for (const row of rows) {
    totalUnbilledEvents += Math.max(0, row.unbilledEventsCount);
    const rev = Number.isFinite(row.estimatedRevenue) ? row.estimatedRevenue : 0;
    totalEstimatedRevenue += Math.max(0, rev);
    if (row.unbilledEventsCount > 0 && rev <= 0) {
      brandsMissingRateCard += 1;
    }
  }

  return {
    brandCount: rows.length,
    totalUnbilledEvents,
    totalEstimatedRevenue,
    brandsMissingRateCard,
  };
}
