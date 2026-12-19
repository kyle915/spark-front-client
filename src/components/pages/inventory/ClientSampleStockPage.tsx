import React, { lazy, Suspense, useMemo, useState } from "react";
import { Link } from "react-router";
import { useLazyLoadQuery, useMutation } from "react-relay/hooks";
import { AlertTriangle, ArrowUpRight, Copy, Download, Package, Search, Send, Truck, X } from "lucide-react";
import Layout from "@/layout/Layout";
import { toSafeExternalHref } from "@/utils/safeUrl";
import SparkPageHeader from "@/shared/SparkPageHeader";
import SparkEmptyState from "@/shared/SparkEmptyState";
import { PanelSkeleton } from "@/layout/PageSkeletons";
import { InventoryWorkspaceQuery } from "@/api/queries/InventoryQueries";
import type { InventoryQueriesWorkspaceQuery as WorkspaceQueryType } from "@api/queries/__generated__/InventoryQueriesWorkspaceQuery.graphql";
import { LogClientReplenishmentShipmentMutation } from "@/api/mutations/InventoryMutations";
import type { InventoryMutationsLogClientReplenishmentShipmentMutation as LogShipmentType } from "@api/mutations/__generated__/InventoryMutationsLogClientReplenishmentShipmentMutation.graphql";
import { useAuthStore } from "@/store/authStore";
import { useAlertStore } from "@/store/alertStore";
import ErrorBoundary from "@/components/ErrorBoundary";
import type { RestockTargetStockItem } from "./RequestRestockSheet";
import {
  computeRunwayBarMeta,
  format3plRestockBrief,
  sortSampleStockItems,
  summarizeSampleStockTotals,
  type SampleStockSortDir,
  type SampleStockSortKey,
} from "./sampleStockRunwayHelpers";
import { computeMicroBarPct } from "@/components/pages/reports/tableMagnitudeMath";

const SparkSheet = lazy(() => import("@/shared/SparkSheet"));
const LazyRequestRestockSheet = lazy(() => import("./RequestRestockSheet"));

const META = { color: "var(--spark-text-meta)" } as const;
const FIELD_STYLE = {
  border: "1px solid var(--spark-border)",
  background: "var(--spark-field-bg, var(--spark-surface))",
  color: "var(--spark-text)",
} as const;
const PRIMARY_BTN = {
  background: "var(--spark-lime)",
  color: "var(--spark-on-accent)",
  border: "1px solid var(--spark-lime)",
} as const;

function downloadStockCsv(
  filename: string,
  headers: string[],
  rows: (string | number | null | undefined)[][],
) {
  const esc = (v: string | number | null | undefined) => {
    const s = v == null ? "" : String(v);
    const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
    return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  const csv = [headers.map(esc).join(","), ...rows.map((r) => r.map(esc).join(","))].join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

const SampleStockBody: React.FC<{
  tenantId: string;
  fetchKey: number;
  bump: () => void;
}> = ({ tenantId, fetchKey, bump }) => {
  const showAlert = useAlertStore((s) => s.showAlert);
  const tenantSlug = useAuthStore((s) => s.tenantSlug);
  const data = useLazyLoadQuery<WorkspaceQueryType>(
    InventoryWorkspaceQuery,
    { tenantId },
    { fetchPolicy: "store-and-network", fetchKey },
  );
  const ws = data.inventoryWorkspace;
  const stockItems = useMemo(() => ws?.stockItems ?? [], [ws?.stockItems]);
  const movements = useMemo(() => ws?.recentMovements ?? [], [ws?.recentMovements]);

  const [commitShipment, loggingShipment] = useMutation<LogShipmentType>(
    LogClientReplenishmentShipmentMutation,
  );
  const [shipmentSheetOpen, setShipmentSheetOpen] = useState(false);
  const [restockItem, setRestockItem] = useState<RestockTargetStockItem | null>(
    null,
  );
  const [selectedUuid, setSelectedUuid] = useState<string>("");
  const activeUuid = selectedUuid || stockItems[0]?.uuid || "";
  const [qtyDelta, setQtyDelta] = useState("10");
  const [trackingNumber, setTrackingNumber] = useState("");
  const [note, setNote] = useState("");
  const [marketFilter, setMarketFilter] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [lowStockOnly, setLowStockOnly] = useState(false);
  const [sortKey, setSortKey] = useState<SampleStockSortKey | null>(null);
  const [sortDir, setSortDir] = useState<SampleStockSortDir>("asc");

  const openShipmentDrawer = (stockUuid?: string) => {
    setSelectedUuid(stockUuid || stockItems[0]?.uuid || "");
    setQtyDelta("10");
    setTrackingNumber("");
    setNote("");
    setShipmentSheetOpen(true);
  };

  const markets = useMemo(
    () =>
      Array.from(new Set(stockItems.map((i) => i.market).filter(Boolean))).sort((a, b) =>
        a.localeCompare(b),
      ),
    [stockItems],
  );

  const visibleItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return stockItems.filter((i) => {
      if (marketFilter !== "all" && i.market !== marketFilter) return false;
      if (lowStockOnly && !i.isLowStock) return false;
      if (q) {
        const hay = `${i.market} ${i.skuLabel ?? ""} ${i.productName ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [stockItems, marketFilter, lowStockOnly, searchQuery]);

  const sortedVisibleItems = useMemo(
    () =>
      sortKey ? sortSampleStockItems(visibleItems, sortKey, sortDir) : visibleItems,
    [visibleItems, sortKey, sortDir],
  );

  const stockTotals = useMemo(
    () => summarizeSampleStockTotals(sortedVisibleItems),
    [sortedVisibleItems],
  );

  const { maxOnHand, maxUpcomingDemos } = useMemo(() => {
    let onHand = 0;
    let demos = 0;
    for (const item of sortedVisibleItems) {
      if (item.quantityOnHand > onHand) onHand = item.quantityOnHand;
      const upcoming = item.upcomingDemosInMarket || 0;
      if (upcoming > demos) demos = upcoming;
    }
    return { maxOnHand: onHand, maxUpcomingDemos: demos };
  }, [sortedVisibleItems]);

  const toggleSort = (key: SampleStockSortKey) => {
    if (sortKey === key) {
      setSortDir((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDir(
        key === "runway" || key === "market" || key === "sku" ? "asc" : "desc",
      );
    }
  };
  const sortArrow = (key: SampleStockSortKey) =>
    sortKey === key ? (sortDir === "asc" ? " ↑" : " ↓") : "";
  const ariaSortFor = (
    key: SampleStockSortKey,
  ): "ascending" | "descending" | "none" =>
    sortKey === key ? (sortDir === "asc" ? "ascending" : "descending") : "none";

  const selectedItem = useMemo(
    () => stockItems.find((i) => i.uuid === activeUuid) ?? stockItems[0] ?? null,
    [stockItems, activeUuid],
  );

  const filtersActive =
    marketFilter !== "all" || lowStockOnly || searchQuery.trim().length > 0;

  const totalUpcomingDemos = useMemo(
    () => stockItems.reduce((sum, i) => sum + (i.upcomingDemosInMarket || 0), 0),
    [stockItems],
  );

  const handleLogShipment = (e: React.FormEvent) => {
    e.preventDefault();
    const targetUuid = activeUuid;
    const qty = Number.parseInt(qtyDelta, 10);
    if (!targetUuid || !Number.isFinite(qty) || qty <= 0) {
      showAlert("Enter a positive shipment quantity.", "warning");
      return;
    }
    commitShipment({
      variables: {
        tenantId,
        stockItemUuid: targetUuid,
        quantityDelta: qty,
        trackingNumber: trackingNumber.trim(),
        note: note.trim(),
      },
      onCompleted: (res) => {
        const out = res.logClientReplenishmentShipment;
        if (out?.ok) {
          showAlert(out.message || "Inbound replenishment logged.", "success");
          setTrackingNumber("");
          setNote("");
          setShipmentSheetOpen(false);
          bump();
        } else {
          showAlert(out?.message || "Could not log replenishment shipment.", "error");
        }
      },
      onError: () => showAlert("Could not log replenishment shipment.", "error"),
    });
  };

  if (!ws || stockItems.length === 0) {
    return (
      <SparkEmptyState
        illustration="inventory"
        title="No market sample stock tracked yet"
        body="Once your Ignite field team sets up regional storage inventory for your brand, you will see live cases on hand, weeks of supply against upcoming demos, and inbound replenishment tracking here."
      />
    );
  }

  return (
    <div className="space-y-6">
      {/* Fused Hairline KPI Band */}
      <section className="spark-card overflow-hidden">
        <div className="grid grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 lg:divide-x divide-[var(--spark-hairline,var(--spark-border))]">
          <div className="p-4">
            <p className="text-xs font-medium m-0" style={META}>
              Cases on hand
            </p>
            <p className="display text-2xl font-bold tab-num mt-1 m-0">
              {ws.totalCasesOnHand.toLocaleString("en-US")}
            </p>
            <p className="text-xs mt-1 m-0" style={META}>
              Across {markets.length} {markets.length === 1 ? "market" : "markets"}
            </p>
          </div>

          <div className="p-4">
            <p className="text-xs font-medium m-0" style={META}>
              Low-stock alerts
            </p>
            <p
              className="display text-2xl font-bold tab-num mt-1 m-0"
              style={{
                color:
                  ws.lowStockCount > 0 ? "var(--spark-flag-ink, #a8340f)" : "var(--spark-ok-ink)",
              }}
            >
              {ws.lowStockCount}
            </p>
            <p className="text-xs mt-1 m-0" style={META}>
              {ws.lowStockCount > 0 ? "Markets below threshold" : "All markets stocked"}
            </p>
          </div>

          <div className="p-4">
            <p className="text-xs font-medium m-0" style={META}>
              Upcoming demos (60d)
            </p>
            <p className="display text-2xl font-bold tab-num mt-1 m-0">
              {totalUpcomingDemos.toLocaleString("en-US")}
            </p>
            <p className="text-xs mt-1 m-0" style={META}>
              Used to project weeks of supply
            </p>
          </div>

          <div className="p-4">
            <p className="text-xs font-medium m-0" style={META}>
              Active field kits
            </p>
            <p className="display text-2xl font-bold tab-num mt-1 m-0">
              {ws.activeBaKits}
            </p>
            <p className="text-xs mt-1 m-0" style={META}>
              Deployed demo tables &amp; gear
            </p>
          </div>
        </div>
      </section>

      {/* Market Stock Runway Table */}
      <section className="spark-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Package size={16} style={META} />
            <h2 className="display text-base font-bold m-0">
              Market Sample Inventory &amp; Supply Runway
            </h2>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <div
              className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 min-w-[185px]"
              style={FIELD_STYLE}
            >
              <Search size={12.5} style={META} aria-hidden="true" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search market or SKU…"
                aria-label="Search sample stock by market or SKU"
                className="w-full bg-transparent text-xs outline-none"
                style={{ color: "var(--spark-text)" }}
              />
              {searchQuery ? (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  aria-label="Clear stock search"
                  className="cursor-pointer"
                  style={{ background: "transparent", border: 0, padding: 0, ...META }}
                >
                  <X size={12} />
                </button>
              ) : null}
            </div>
            <button
              type="button"
              onClick={() => setLowStockOnly((v) => !v)}
              aria-pressed={lowStockOnly}
              className="rounded-full px-3 py-1.5 text-xs font-semibold cursor-pointer transition inline-flex items-center gap-1"
              style={
                lowStockOnly
                  ? {
                      background: "var(--spark-orange)",
                      color: "#ffffff",
                      border: "1px solid var(--spark-orange)",
                    }
                  : FIELD_STYLE
              }
            >
              <AlertTriangle size={11.5} aria-hidden="true" />
              <span>Low stock only</span>
              {ws.lowStockCount > 0 ? (
                <span className="tab-num opacity-85">({ws.lowStockCount})</span>
              ) : null}
            </button>
            {markets.length > 1 ? (
              <select
                aria-label="Filter stock by market"
                value={marketFilter}
                onChange={(e) => setMarketFilter(e.target.value)}
                className="rounded-lg px-2.5 py-1.5 text-xs"
                style={FIELD_STYLE}
              >
                <option value="all">All markets ({markets.length})</option>
                {markets.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            ) : null}
            <button
              type="button"
              onClick={() => openShipmentDrawer()}
              className="rounded-lg px-3 py-1.5 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              style={PRIMARY_BTN}
            >
              <Truck size={12.5} aria-hidden="true" />
              <span>Log shipment</span>
            </button>
            <button
              type="button"
              data-testid="copy-3pl-restock-brief-btn"
              onClick={() => {
                const brief = format3plRestockBrief({
                  brandName: tenantSlug || "Brand",
                  items: sortedVisibleItems,
                });
                void navigator.clipboard
                  ?.writeText(brief)
                  .then(() => {
                    showAlert("3PL restock brief copied.", "success");
                  })
                  .catch(() => {
                    showAlert("Could not copy 3PL restock brief.", "warning");
                  });
              }}
              className="spark-btn-ghost !py-1.5 !px-2.5 !text-xs inline-flex items-center gap-1.5 cursor-pointer"
              title="Copy a 3PL replenishment brief for markets below 4 weeks of supply"
            >
              <Copy size={12.5} aria-hidden="true" />
              <span>Copy 3PL Restock Brief</span>
            </button>
            <button
              type="button"
              onClick={() =>
                downloadStockCsv(
                  `sample-stock-runway-${new Date().toISOString().slice(0, 10)}.csv`,
                  [
                    "Market",
                    "SKU",
                    "Qty On Hand",
                    "Unit Type",
                    "Low-Stock Threshold",
                    "Low Stock",
                    "Upcoming Demos (60d)",
                    "Est. Cases Needed",
                    "Est. Weeks of Supply",
                    "Projected Runout Date",
                  ],
                  sortedVisibleItems.map((item) => [
                    item.market,
                    item.skuLabel || item.productName,
                    item.quantityOnHand,
                    item.unitType,
                    item.lowStockThreshold,
                    item.isLowStock ? "Yes" : "No",
                    item.upcomingDemosInMarket,
                    item.estimatedCasesNeeded,
                    item.estimatedWeeksOfSupply,
                    item.projectedRunoutDate,
                  ]),
                )
              }
              className="spark-btn-ghost !py-1.5 !px-2.5 !text-xs inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Download size={12.5} aria-hidden="true" />
              <span>Export CSV</span>
            </button>
          </div>
        </div>

        {visibleItems.length === 0 ? (
          <div className="py-8 text-center text-xs space-y-2" style={META}>
            <p className="m-0">No sample stock rows match your current filters.</p>
            {filtersActive ? (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery("");
                  setMarketFilter("all");
                  setLowStockOnly(false);
                }}
                className="spark-btn-ghost !py-1.5 !px-3 !text-xs cursor-pointer"
              >
                Reset filters
              </button>
            ) : null}
          </div>
        ) : (
        <div className="overflow-x-auto max-h-[68vh] overflow-y-auto">
          <table className="w-full text-xs">
            <thead className="spark-sticky-thead">
              <tr
                className="text-xs"
                style={{ ...META, borderBottom: "1px solid var(--spark-border)" }}
              >
                <th
                  className="text-left py-2 pr-3"
                  aria-sort={
                    sortKey === "market" || sortKey === "sku"
                      ? sortDir === "asc"
                        ? "ascending"
                        : "descending"
                      : "none"
                  }
                >
                  <span className="inline-flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => toggleSort("market")}
                      className="font-semibold hover:underline cursor-pointer bg-transparent border-0 p-0 text-inherit"
                    >
                      Market{sortArrow("market")}
                    </button>
                    <span aria-hidden="true">/</span>
                    <button
                      type="button"
                      onClick={() => toggleSort("sku")}
                      className="font-semibold hover:underline cursor-pointer bg-transparent border-0 p-0 text-inherit"
                    >
                      SKU{sortArrow("sku")}
                    </button>
                  </span>
                </th>
                <th
                  className="text-right py-2 px-2 whitespace-nowrap"
                  aria-sort={ariaSortFor("on_hand")}
                >
                  <button
                    type="button"
                    onClick={() => toggleSort("on_hand")}
                    className="font-semibold hover:underline cursor-pointer bg-transparent border-0 p-0 text-inherit"
                  >
                    On hand{sortArrow("on_hand")}
                  </button>
                </th>
                <th
                  className="text-right py-2 px-2 whitespace-nowrap"
                  aria-sort={ariaSortFor("upcoming_demos")}
                >
                  <button
                    type="button"
                    onClick={() => toggleSort("upcoming_demos")}
                    className="font-semibold hover:underline cursor-pointer bg-transparent border-0 p-0 text-inherit"
                  >
                    Upcoming (60d){sortArrow("upcoming_demos")}
                  </button>
                </th>
                <th
                  className="text-right py-2 px-2 whitespace-nowrap"
                  aria-sort={ariaSortFor("est_needed")}
                >
                  <button
                    type="button"
                    onClick={() => toggleSort("est_needed")}
                    className="font-semibold hover:underline cursor-pointer bg-transparent border-0 p-0 text-inherit"
                  >
                    Est. needed{sortArrow("est_needed")}
                  </button>
                </th>
                <th
                  className="text-right py-2 px-2 whitespace-nowrap"
                  aria-sort={ariaSortFor("runway")}
                >
                  <button
                    type="button"
                    onClick={() => toggleSort("runway")}
                    className="font-semibold hover:underline cursor-pointer bg-transparent border-0 p-0 text-inherit"
                  >
                    Weeks of supply{sortArrow("runway")}
                  </button>
                </th>
                <th className="text-right py-2 px-2 whitespace-nowrap">Est. runout</th>
                <th className="text-right py-2 pl-2 whitespace-nowrap">Action</th>
              </tr>
            </thead>
            <tbody>
              {sortedVisibleItems.map((item, idx) => {
                const onHandBarPct = computeMicroBarPct(
                  item.quantityOnHand,
                  maxOnHand,
                );
                const upcomingBarPct = computeMicroBarPct(
                  item.upcomingDemosInMarket,
                  maxUpcomingDemos,
                );
                const upcomingHref = item.market
                  ? `/upcoming?days=30&q=${encodeURIComponent(item.market)}`
                  : "/upcoming?days=30";
                return (
                <tr
                  key={item.uuid}
                  style={idx > 0 ? { borderTop: "1px solid var(--spark-hairline)" } : undefined}
                >
                  <td className="py-2.5 pr-3">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-semibold">{item.market}</span>
                      <span style={META}>·</span>
                      <span>{item.skuLabel || item.productName || "Sample stock"}</span>
                      {item.isLowStock ? (
                        <span
                          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-xs font-semibold"
                          style={{
                            background: "rgba(239, 90, 42, 0.12)",
                            color: "var(--spark-flag-ink, #a8340f)",
                            border: "1px solid rgba(239, 90, 42, 0.34)",
                          }}
                        >
                          <AlertTriangle size={10} />
                          Low stock
                        </span>
                      ) : null}
                    </div>
                  </td>
                  <td className="py-2.5 px-2 text-right tab-num font-semibold whitespace-nowrap">
                    <div className="inline-flex flex-col items-end min-w-[76px]">
                      <span>
                        {item.quantityOnHand} {item.unitType}
                      </span>
                      <div
                        className="h-[2px] w-full rounded-full mt-1 overflow-hidden"
                        style={{ background: "rgba(var(--spark-ink-rgb), 0.08)" }}
                        aria-hidden="true"
                      >
                        {onHandBarPct > 0 ? (
                          <div
                            data-magnitude-bar="on-hand"
                            className="h-full rounded-full ml-auto"
                            style={{
                              width: `${onHandBarPct}%`,
                              background: item.isLowStock
                                ? "var(--spark-flag-ink, #a8340f)"
                                : "rgba(var(--spark-ink-rgb), 0.42)",
                            }}
                          />
                        ) : null}
                      </div>
                    </div>
                  </td>
                  <td className="py-2.5 px-2 text-right tab-num whitespace-nowrap">
                    <div className="inline-flex flex-col items-end min-w-[76px]">
                      <span>{item.upcomingDemosInMarket} demos</span>
                      <div
                        className="h-[2px] w-full rounded-full mt-1 overflow-hidden"
                        style={{ background: "rgba(var(--spark-ink-rgb), 0.08)" }}
                        aria-hidden="true"
                      >
                        {upcomingBarPct > 0 ? (
                          <div
                            data-magnitude-bar="upcoming-demos"
                            className="h-full rounded-full ml-auto"
                            style={{
                              width: `${upcomingBarPct}%`,
                              background: "rgba(var(--spark-ink-rgb), 0.42)",
                            }}
                          />
                        ) : null}
                      </div>
                    </div>
                  </td>
                  <td className="py-2.5 px-2 text-right tab-num whitespace-nowrap">
                    {item.estimatedCasesNeeded != null ? `${item.estimatedCasesNeeded} cs` : "—"}
                  </td>
                  <td className="py-2.5 px-2 text-right tab-num font-semibold whitespace-nowrap">
                    {(() => {
                      const runway = computeRunwayBarMeta(
                        item.estimatedWeeksOfSupply,
                        item.isLowStock,
                      );
                      return (
                        <div className="inline-flex flex-col items-end gap-1 min-w-[84px]">
                          <span style={{ color: runway.textCss }}>
                            {item.estimatedWeeksOfSupply != null
                              ? `${item.estimatedWeeksOfSupply} wks`
                              : "—"}
                          </span>
                          <div
                            data-testid="supply-runway-bar"
                            data-tone={runway.tone}
                            className="w-20 h-1.5 rounded-full overflow-hidden"
                            style={{
                              background:
                                "var(--spark-surface-2, rgba(var(--spark-ink-rgb),0.08))",
                            }}
                            aria-hidden="true"
                          >
                            <div
                              className="h-full rounded-full transition-[width,background-color]"
                              style={{
                                width: `${runway.pct}%`,
                                background: runway.fillCss,
                              }}
                            />
                          </div>
                        </div>
                      );
                    })()}
                  </td>
                  <td className="py-2.5 px-2 text-right tab-num whitespace-nowrap" style={META}>
                    {item.projectedRunoutDate || "—"}
                  </td>
                  <td className="py-2.5 pl-2 text-right whitespace-nowrap">
                    <div className="inline-flex items-center justify-end gap-1.5 flex-nowrap">
                      {item.isLowStock ? (
                        <>
                          <Link
                            to={upcomingHref}
                            className="inline-flex items-center gap-0.5 text-xs font-semibold underline underline-offset-2 whitespace-nowrap"
                            style={{ color: "var(--spark-flag-ink, #a8340f)" }}
                          >
                            <span>View upcoming shifts</span>
                            <ArrowUpRight size={11} aria-hidden="true" />
                          </Link>
                          <Link
                            to={`/requests/create?notes=${encodeURIComponent(
                              `Sample replenishment needed: ${item.skuLabel || item.productName} in ${item.market || "market"} (${item.quantityOnHand} ${item.unitType} on hand).`,
                            )}`}
                            className="inline-flex items-center gap-0.5 text-xs font-medium underline underline-offset-2 whitespace-nowrap"
                            style={{ color: "var(--spark-link)" }}
                          >
                            <span>Request replenishment</span>
                          </Link>
                        </>
                      ) : null}
                      <button
                        type="button"
                        onClick={() => setRestockItem(item)}
                        className="rounded-lg px-2 py-1 text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer transition hover:opacity-90"
                        style={
                          item.isLowStock ||
                          (item.estimatedWeeksOfSupply != null &&
                            item.estimatedWeeksOfSupply <= 2)
                            ? {
                                background: "rgba(239, 90, 42, 0.14)",
                                color: "var(--spark-flag-ink, #a8340f)",
                                border: "1px solid rgba(239, 90, 42, 0.38)",
                              }
                            : FIELD_STYLE
                        }
                      >
                        <Send size={10.5} aria-hidden="true" />
                        <span>Request Restock</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openShipmentDrawer(item.uuid)}
                        className="spark-btn-ghost !py-1 !px-2 !text-xs whitespace-nowrap cursor-pointer"
                      >
                        Log shipment
                      </button>
                    </div>
                  </td>
                </tr>
                );
              })}
            </tbody>
            <tfoot
              className="sticky bottom-0 z-[2]"
              style={{
                background: "var(--spark-surface-2)",
                borderTop: "2px solid var(--spark-border)",
              }}
            >
              <tr className="font-semibold">
                <td className="py-2.5 pr-3">
                  Filtered totals · {stockTotals.rowCount} SKU
                  {stockTotals.rowCount === 1 ? "" : "s"} ({stockTotals.marketCount}{" "}
                  {stockTotals.marketCount === 1 ? "market" : "markets"})
                </td>
                <td className="py-2.5 px-2 text-right tab-num whitespace-nowrap">
                  {stockTotals.totalOnHand.toLocaleString()}
                </td>
                <td className="py-2.5 px-2 text-right tab-num whitespace-nowrap">
                  {stockTotals.totalUpcomingDemos.toLocaleString()} demos
                </td>
                <td className="py-2.5 px-2 text-right tab-num whitespace-nowrap">
                  {stockTotals.totalEstimatedNeeded != null
                    ? `${stockTotals.totalEstimatedNeeded} cs`
                    : "—"}
                </td>
                <td className="py-2.5 px-2 text-right tab-num whitespace-nowrap">
                  {stockTotals.medianWeeksOfSupply != null
                    ? `${stockTotals.medianWeeksOfSupply}w med`
                    : "—"}
                </td>
                <td className="py-2.5 px-2 text-right text-xs font-normal whitespace-nowrap" style={META}>
                  {stockTotals.lowStockCount > 0
                    ? `${stockTotals.lowStockCount} low`
                    : "All healthy"}
                </td>
                <td className="py-2.5 pl-2" />
              </tr>
            </tfoot>
          </table>
        </div>
        )}
      </section>

      {/* Inbound Replenishment Shipment Drawer */}
      {shipmentSheetOpen && (
        <Suspense fallback={null}>
          <SparkSheet
            open={shipmentSheetOpen}
            onOpenChange={(open) => {
              if (!open && !loggingShipment) setShipmentSheetOpen(false);
            }}
            side="right"
            title={
              selectedItem
                ? `Log shipment · ${selectedItem.market}`
                : "Log Inbound Replenishment Shipment"
            }
            eyebrow={
              selectedItem
                ? selectedItem.skuLabel || selectedItem.productName || "Sample stock"
                : "Sample Stock"
            }
            dismissDisabled={loggingShipment}
            footer={
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              disabled={loggingShipment}
              onClick={() => setShipmentSheetOpen(false)}
              className="rounded-lg px-3.5 py-2 text-xs font-semibold cursor-pointer"
              style={FIELD_STYLE}
            >
              Cancel
            </button>
            <button
              type="submit"
              form="client-log-shipment-form"
              disabled={loggingShipment}
              className="rounded-lg px-4 py-2 text-xs font-bold cursor-pointer disabled:opacity-50"
              style={PRIMARY_BTN}
            >
              {loggingShipment ? "Logging…" : "Log Shipment"}
            </button>
          </div>
        }
      >
        <div className="space-y-4">
          <p className="text-xs m-0 leading-relaxed" style={META}>
            Shipping fresh sample cases to a regional market? Log your inbound
            shipment and carrier tracking number so inventory updates immediately.
          </p>
          <form
            id="client-log-shipment-form"
            onSubmit={handleLogShipment}
            className="space-y-3 text-xs"
          >
            <label className="block space-y-1">
              <span style={META}>Market &amp; SKU</span>
              <select
                value={activeUuid}
                onChange={(e) => setSelectedUuid(e.target.value)}
                className="w-full rounded-lg px-3 py-2"
                style={FIELD_STYLE}
              >
                {stockItems.map((item) => (
                  <option key={item.uuid} value={item.uuid}>
                    {item.market} · {item.skuLabel || item.productName} ({item.quantityOnHand} {item.unitType} on hand)
                  </option>
                ))}
              </select>
            </label>
            <label className="block space-y-1">
              <span style={META}>Cases / Qty shipped</span>
              <input
                type="number"
                min={1}
                required
                value={qtyDelta}
                onChange={(e) => setQtyDelta(e.target.value)}
                className="w-full rounded-lg px-3 py-2 tab-num"
                style={FIELD_STYLE}
              />
            </label>
            <label className="block space-y-1">
              <span style={META}>Tracking # (optional)</span>
              <input
                type="text"
                value={trackingNumber}
                onChange={(e) => setTrackingNumber(e.target.value)}
                placeholder="1Z999AA10123456784"
                className="w-full rounded-lg px-3 py-2 mono"
                style={FIELD_STYLE}
              />
            </label>
            <label className="block space-y-1">
              <span style={META}>Shipment note (optional)</span>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="e.g. Pallet ETA Thursday via UPS Ground — Q2 West Coast wave"
                className="w-full rounded-lg px-3 py-2"
                style={FIELD_STYLE}
              />
            </label>
          </form>
        </div>
          </SparkSheet>
        </Suspense>
      )}

      {restockItem !== null && (
        <Suspense fallback={null}>
          <LazyRequestRestockSheet
            item={restockItem}
            tenantId={tenantId}
            onClose={() => setRestockItem(null)}
            onSuccess={() => bump()}
          />
        </Suspense>
      )}

      {/* Recent Stock Movements */}
      {movements.length > 0 ? (
        <section className="spark-card p-5 space-y-3">
          <h2 className="display text-base font-bold m-0">Recent Inventory Movements</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="spark-sticky-thead">
                <tr
                  className="text-xs"
                  style={{ ...META, borderBottom: "1px solid var(--spark-border)" }}
                >
                  <th className="text-left py-2 pr-3">Date</th>
                  <th className="text-left py-2 pr-3">Market / SKU</th>
                  <th className="text-left py-2 pr-3">Type</th>
                  <th className="text-right py-2 px-2">Change</th>
                  <th className="text-right py-2 px-2">Balance</th>
                  <th className="text-left py-2 pl-3">Tracking / Note</th>
                </tr>
              </thead>
              <tbody>
                {movements.slice(0, 20).map((m, idx) => (
                  <tr
                    key={m.uuid}
                    style={idx > 0 ? { borderTop: "1px solid var(--spark-hairline)" } : undefined}
                  >
                    <td className="py-2 pr-3 tab-num" style={META}>
                      {m.createdAt.slice(0, 10)}
                    </td>
                    <td className="py-2 pr-3 font-medium">
                      {m.market} · {m.skuLabel}
                    </td>
                    <td className="py-2 pr-3 capitalize">{m.movementType.replace(/_/g, " ")}</td>
                    <td
                      className="py-2 px-2 text-right tab-num font-semibold"
                      style={{
                        color:
                          m.quantityDelta > 0
                            ? "var(--spark-ok-ink)"
                            : "var(--spark-text)",
                      }}
                    >
                      {m.quantityDelta > 0 ? "+" : ""}
                      {m.quantityDelta}
                    </td>
                    <td className="py-2 px-2 text-right tab-num">{m.quantityAfter}</td>
                    <td className="py-2 pl-3" style={META}>
                      {toSafeExternalHref(m.trackingUrl) ? (
                        <a
                          href={toSafeExternalHref(m.trackingUrl) ?? undefined}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="underline mr-2"
                        >
                          {m.trackingNumber || "Track"}
                        </a>
                      ) : m.trackingNumber ? (
                        <span className="mono mr-2">{m.trackingNumber}</span>
                      ) : null}
                      <span>{m.note || m.eventName || "—"}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}
    </div>
  );
};

export const ClientSampleStockPage: React.FC = () => {
  const tenantId = useAuthStore((s) => s.tenantId);
  const [fetchKey, setFetchKey] = useState(0);

  return (
    <Layout>
      <div className="space-y-5 w-full max-w-[1600px] spark-scale">
        <SparkPageHeader
          eyebrow="Workspace · Regional sample inventory"
          title="Sample Stock & Supply Runway"
          support="Live cases on hand by market, projected weeks of supply against upcoming scheduled demos, and self-serve replenishment shipment logging."
        />
        {tenantId ? (
          <ErrorBoundary key={String(tenantId)}>
            <Suspense fallback={<PanelSkeleton label="Loading sample stock" />}>
              <SampleStockBody
                tenantId={String(tenantId)}
                fetchKey={fetchKey}
                bump={() => setFetchKey((k) => k + 1)}
              />
            </Suspense>
          </ErrorBoundary>
        ) : (
          <SparkEmptyState
            illustration="inventory"
            title="Select a workspace"
            body="Choose a brand workspace to view regional sample stock and supply runway."
          />
        )}
      </div>
    </Layout>
  );
};

export default ClientSampleStockPage;
