/**
 * Pure filtering, overdue Demo Kit chase-brief, and formula-safe CSV helpers
 * for Admin Inventory & Kits (`/inventory` · `SparkInventory.tsx`).
 */

export type DemoKitQuickFilter =
  | "all"
  | "with_ba"
  | "overdue"
  | "return_requested"
  | "in_storage";

export interface DemoKitFilterCounts {
  all: number;
  with_ba: number;
  overdue: number;
  return_requested: number;
  in_storage: number;
}

export interface DemoKitFilterableRow {
  readonly kit: {
    readonly status: string;
    readonly kitName: string;
    readonly kitCode: string;
    readonly market: string;
    readonly contents: string;
    readonly ambassadorName?: string | null;
    readonly trackingNumber: string;
    readonly notes: string;
  };
  readonly overdueDays: number;
}

export function countDemoKitFilters(
  kitsWithOverdue: ReadonlyArray<{
    readonly kit: { readonly status: string };
    readonly overdueDays: number;
  }>,
): DemoKitFilterCounts {
  let with_ba = 0;
  let overdue = 0;
  let return_requested = 0;
  let in_storage = 0;

  for (const { kit, overdueDays } of kitsWithOverdue) {
    if (kit.status === "with_ba" || kit.status === "shipped") with_ba += 1;
    if (overdueDays > 0) overdue += 1;
    if (kit.status === "return_requested") return_requested += 1;
    if (kit.status === "in_storage") in_storage += 1;
  }

  return {
    all: kitsWithOverdue.length,
    with_ba,
    overdue,
    return_requested,
    in_storage,
  };
}

export function filterDemoKits<T extends DemoKitFilterableRow>(
  kitsWithOverdue: readonly T[],
  opts: {
    filter: DemoKitQuickFilter;
    normalizedSearch: string;
  },
): T[] {
  return kitsWithOverdue.filter(({ kit, overdueDays }) => {
    switch (opts.filter) {
      case "with_ba":
        if (kit.status !== "with_ba" && kit.status !== "shipped") return false;
        break;
      case "overdue":
        if (overdueDays <= 0) return false;
        break;
      case "return_requested":
        if (kit.status !== "return_requested") return false;
        break;
      case "in_storage":
        if (kit.status !== "in_storage") return false;
        break;
      case "all":
      default:
        break;
    }

    if (opts.normalizedSearch) {
      const hay = `${kit.kitName} ${kit.kitCode} ${kit.market} ${kit.contents} ${kit.ambassadorName ?? ""} ${kit.trackingNumber} ${kit.notes}`.toLowerCase();
      if (!hay.includes(opts.normalizedSearch)) return false;
    }
    return true;
  });
}

export function formatOverdueKitChaseBrief(opts: {
  brandName?: string | null;
  kits: ReadonlyArray<{
    readonly kit: {
      readonly kitCode: string;
      readonly kitName: string;
      readonly market: string;
      readonly ambassadorName?: string | null;
      readonly ambassadorPhone?: string | null;
      readonly returnDueAt?: string | null;
      readonly trackingNumber?: string | null;
    };
    readonly overdueDays: number;
  }>;
}): string {
  const brand = (opts.brandName || "Brand").trim();
  const dateIso = new Date().toISOString().slice(0, 10);
  const overdue = opts.kits
    .filter((k) => k.overdueDays > 0)
    .sort((a, b) => b.overdueDays - a.overdueDays);

  if (overdue.length === 0) {
    return `${brand} — Demo Kit Return Chase List (${dateIso})\nZero overdue demo kits — all checked-out kits are within their return window.`;
  }

  const lines: string[] = [
    `${brand} — Overdue Demo Kit Chase List (${dateIso})`,
    `${overdue.length} overdue kit${overdue.length === 1 ? "" : "s"} awaiting check-in:`,
    "",
  ];

  for (const { kit, overdueDays } of overdue) {
    const ba = kit.ambassadorName
      ? `${kit.ambassadorName}${kit.ambassadorPhone ? ` (${kit.ambassadorPhone})` : ""}`
      : "Unassigned";
    const market = kit.market ? ` · ${kit.market}` : "";
    const due = kit.returnDueAt ? ` · due ${kit.returnDueAt}` : "";
    const tracking = kit.trackingNumber ? ` · tracking ${kit.trackingNumber}` : "";
    lines.push(
      `• [${overdueDays}d overdue] ${kit.kitCode} (${kit.kitName})${market} — ${ba}${due}${tracking}`,
    );
  }

  return lines.join("\n").trim();
}

const FORMULA_PREFIX_RE = /^[=+\-@\t\r]/;

function escCell(value: unknown): string {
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

function buildCsv(
  headers: readonly string[],
  rows: ReadonlyArray<ReadonlyArray<unknown>>,
): string {
  return [headers, ...rows]
    .map((r) => r.map(escCell).join(","))
    .join("\r\n");
}

export function buildAdminStockCsv(
  items: ReadonlyArray<{
    readonly market: string;
    readonly storageAddress?: string | null;
    readonly skuLabel: string;
    readonly quantityOnHand: number;
    readonly unitType: string;
    readonly unitsPerCase: number;
    readonly lowStockThreshold: number;
    readonly upcomingDemosInMarket?: number | null;
    readonly estimatedCasesNeeded?: number | null;
    readonly estimatedWeeksOfSupply?: number | null;
    readonly projectedRunoutDate?: string | null;
    readonly isLowStock: boolean;
    readonly notes?: string | null;
  }>,
): string {
  return buildCsv(
    [
      "Market",
      "Storage Address",
      "SKU / Item",
      "On Hand",
      "Unit Type",
      "Units / Case",
      "Low Threshold",
      "Upcoming 60d Demos",
      "Est. Cases Needed",
      "Weeks of Supply",
      "Est. Runout Date",
      "Status",
      "Notes",
    ],
    items.map((item) => [
      item.market,
      item.storageAddress ?? "",
      item.skuLabel,
      item.quantityOnHand,
      item.unitType,
      item.unitsPerCase,
      item.lowStockThreshold,
      item.upcomingDemosInMarket ?? 0,
      item.estimatedCasesNeeded != null
        ? item.estimatedCasesNeeded.toFixed(1)
        : "",
      item.estimatedWeeksOfSupply != null
        ? item.estimatedWeeksOfSupply.toFixed(1)
        : "",
      item.projectedRunoutDate ?? "",
      item.isLowStock ? "Low stock" : "Healthy",
      item.notes ?? "",
    ]),
  );
}

export function buildDemoKitsCsv(
  kitsWithOverdue: ReadonlyArray<{
    readonly kit: {
      readonly kitCode: string;
      readonly kitName: string;
      readonly status: string;
      readonly market: string;
      readonly ambassadorName?: string | null;
      readonly ambassadorPhone?: string | null;
      readonly returnDueAt?: string | null;
      readonly trackingNumber: string;
      readonly contents: string;
      readonly notes: string;
    };
    readonly overdueDays: number;
  }>,
): string {
  return buildCsv(
    [
      "Kit Code",
      "Kit Name",
      "Status",
      "Overdue Days",
      "Market",
      "Custodian",
      "Phone",
      "Return Due",
      "Tracking #",
      "Contents",
      "Notes",
    ],
    kitsWithOverdue.map(({ kit, overdueDays }) => [
      kit.kitCode,
      kit.kitName,
      kit.status,
      overdueDays > 0 ? overdueDays : "",
      kit.market,
      kit.ambassadorName ?? "Storage Hub",
      kit.ambassadorPhone ?? "",
      kit.returnDueAt ?? "",
      kit.trackingNumber,
      kit.contents,
      kit.notes,
    ]),
  );
}

export function buildInventoryMovementsCsv(
  movements: ReadonlyArray<{
    readonly createdAt: string;
    readonly market: string;
    readonly skuLabel: string;
    readonly movementType: string;
    readonly quantityDelta: number;
    readonly quantityAfter: number;
    readonly trackingNumber: string;
    readonly note: string;
    readonly eventName?: string | null;
    readonly actorName?: string | null;
  }>,
): string {
  return buildCsv(
    [
      "Timestamp",
      "Market",
      "SKU",
      "Movement Type",
      "Change",
      "Balance After",
      "Tracking #",
      "Note / Event",
      "Recorded By",
    ],
    movements.map((m) => [
      m.createdAt.slice(0, 16).replace("T", " "),
      m.market,
      m.skuLabel,
      m.movementType,
      m.quantityDelta,
      m.quantityAfter,
      m.trackingNumber,
      m.note || m.eventName || "",
      m.actorName ?? "",
    ]),
  );
}
