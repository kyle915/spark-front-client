import React, { lazy, Suspense, useMemo, useState } from "react";
import { useLazyLoadQuery, useMutation } from "react-relay/hooks";
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  BellRing,
  Box,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  History,
  Package,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Send,
  Trash2,
  Truck,
  X,
} from "lucide-react";
import Layout from "@/layout/Layout";
import { PanelSkeleton } from "@/layout/PageSkeletons";
import SparkPageHeader from "@/shared/SparkPageHeader";
import SparkPrimaryButton from "@/shared/SparkPrimaryButton";
import SparkEmptyState from "@/shared/SparkEmptyState";
import SparkSheet from "@/shared/SparkSheet";
import { FusedKpiHeaderBand } from "@/components/charts/FusedKpiHeaderBand";
import { LeafTabs } from "@/motion/LeafTabs";
import { computeMicroBarPct } from "@/components/pages/reports/tableMagnitudeMath";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { useAuthStore } from "@/store/authStore";
import { downloadCsvFile, sanitizeCsvFilename } from "@/public/pitch/pitchCsvExport";
import { InventoryWorkspaceQuery } from "@/api/queries/InventoryQueries";
import type { InventoryQueriesWorkspaceQuery as InventoryWorkspaceQueryType } from "@/api/queries/__generated__/InventoryQueriesWorkspaceQuery.graphql";
import {
  DeleteDemoKitMutation,
  DeleteStorageStockItemMutation,
  NudgeOverdueDemoKitMutation,
  RecordInventoryMovementMutation,
  UpdateDemoKitCustodyMutation,
  UpsertDemoKitMutation,
  UpsertStorageStockItemMutation,
} from "@/api/mutations/InventoryMutations";
import type { InventoryMutationsUpsertStorageStockItemMutation } from "@/api/mutations/__generated__/InventoryMutationsUpsertStorageStockItemMutation.graphql";
import type { InventoryMutationsRecordInventoryMovementMutation } from "@/api/mutations/__generated__/InventoryMutationsRecordInventoryMovementMutation.graphql";
import type { InventoryMutationsDeleteStorageStockItemMutation } from "@/api/mutations/__generated__/InventoryMutationsDeleteStorageStockItemMutation.graphql";
import type { InventoryMutationsUpsertDemoKitMutation } from "@/api/mutations/__generated__/InventoryMutationsUpsertDemoKitMutation.graphql";
import type { InventoryMutationsUpdateDemoKitCustodyMutation } from "@/api/mutations/__generated__/InventoryMutationsUpdateDemoKitCustodyMutation.graphql";
import type { InventoryMutationsDeleteDemoKitMutation } from "@/api/mutations/__generated__/InventoryMutationsDeleteDemoKitMutation.graphql";
import type { InventoryMutationsNudgeOverdueDemoKitMutation } from "@/api/mutations/__generated__/InventoryMutationsNudgeOverdueDemoKitMutation.graphql";
import { AmbassadorsListQuery } from "@/api/queries/AmbassadorsListQuery";
import type { AmbassadorsListQuery as AmbassadorsListQueryType } from "@/api/queries/__generated__/AmbassadorsListQuery.graphql";
import {
  computeRunwayBarMeta,
  format3plRestockBrief,
  sortSampleStockItems,
  summarizeSampleStockTotals,
  type SampleStockSortDir,
  type SampleStockSortKey,
} from "./sampleStockRunwayHelpers";
import {
  buildAdminStockCsv,
  buildDemoKitsCsv,
  buildInventoryMovementsCsv,
  countDemoKitFilters,
  filterDemoKits,
  formatOverdueKitChaseBrief,
  type DemoKitQuickFilter,
} from "./inventoryOpsHelpers";

const LazySparkConfirm = lazy(() => import("@/shared/SparkConfirm"));
const LazyRequestRestockSheet = lazy(() => import("./RequestRestockSheet"));

type InventoryTab = "stock" | "kits" | "movements";
type StockKpiFilter = "all" | "on_hand" | "low_stock" | "est_needed";
type StockItemRow = NonNullable<
  InventoryWorkspaceQueryType["response"]["inventoryWorkspace"]
>["stockItems"][number];
type DemoKitRow = NonNullable<
  InventoryWorkspaceQueryType["response"]["inventoryWorkspace"]
>["kits"][number];
type DeletePrompt =
  | { kind: "stock"; uuid: string; label: string }
  | { kind: "kit"; uuid: string; label: string };

const FIELD_STYLE: React.CSSProperties = {
  border: "1px solid var(--spark-border)",
  background: "var(--spark-field-bg, var(--spark-surface))",
  color: "var(--spark-text)",
};

function kitStatusMeta(status: string): { label: string; className: string } {
  switch (status) {
    case "with_ba":
      return { label: "Held by BA", className: "chip chip-sm chip-lime" };
    case "shipped":
      return { label: "Shipped to BA", className: "chip chip-sm chip-sky" };
    case "return_requested":
      return { label: "Return requested", className: "chip chip-sm chip-orange" };
    case "retired":
      return { label: "Retired", className: "chip chip-sm chip-muted" };
    default:
      return { label: "In storage", className: "chip chip-sm chip-muted" };
  }
}

function movementLabel(kind: string): string {
  switch (kind) {
    case "inbound_shipment":
      return "Inbound shipment";
    case "recap_decrement":
      return "Recap auto-decrement";
    case "case_drop":
      return "Case drop";
    case "transfer_in":
      return "Transfer in";
    case "transfer_out":
      return "Transfer out";
    default:
      return "Manual adjustment";
  }
}

const AmbassadorSelectInner: React.FC<{
  value: string;
  onChange: (val: string) => void;
  search: string;
  selectedFallbackLabel?: string | null;
}> = ({ value, onChange, search, selectedFallbackLabel }) => {
  const data = useLazyLoadQuery<AmbassadorsListQueryType>(
    AmbassadorsListQuery,
    {
      first: 150,
      filters: { isActive: true, name: search || null },
    },
    { fetchPolicy: "store-or-network" },
  );
  const { options, totalCount } = useMemo(() => {
    const edges = data?.ambassadors?.edges ?? [];
    const mapped = edges
      .map((e) => e?.node)
      .filter((n): n is NonNullable<typeof n> => Boolean(n))
      .map((n) => {
        const name =
          `${n.user?.firstName ?? ""} ${n.user?.lastName ?? ""}`.trim() ||
          n.user?.email ||
          `Ambassador ${n.id}`;
        return { id: n.id, label: name };
      })
      .sort((a, b) => a.label.localeCompare(b.label));
    if (value && !mapped.some((o) => o.id === value) && selectedFallbackLabel) {
      mapped.unshift({ id: value, label: `${selectedFallbackLabel} (current)` });
    }
    return {
      options: mapped,
      totalCount: data?.ambassadors?.totalCount ?? mapped.length,
    };
  }, [data, value, selectedFallbackLabel]);

  return (
    <div className="space-y-1">
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-label="Assigned Ambassador"
        className="w-full rounded-lg px-3 py-2 text-xs"
        style={FIELD_STYLE}
      >
        <option value="">Unassigned (In Storage)</option>
        {options.map((opt) => (
          <option key={opt.id} value={opt.id}>
            {opt.label}
          </option>
        ))}
      </select>
      {totalCount > options.length ? (
        <p className="text-[11px] m-0" style={{ color: "var(--spark-text-meta)" }}>
          Showing {options.length} of {totalCount} active BAs — type a name above to narrow.
        </p>
      ) : null}
    </div>
  );
};

const AmbassadorOptions: React.FC<{
  value: string;
  onChange: (val: string) => void;
  selectedFallbackLabel?: string | null;
}> = ({ value, onChange, selectedFallbackLabel }) => {
  const [query, setQuery] = useState("");
  const debounced = useDebouncedValue(query.trim(), 250);

  return (
    <div className="space-y-1.5">
      <input
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Filter ambassadors by name…"
        aria-label="Filter ambassadors by name"
        className="w-full rounded-lg px-2.5 py-1.5 text-xs"
        style={FIELD_STYLE}
      />
      <Suspense fallback={<div className="py-2 text-xs" style={{ color: "var(--spark-text-meta)" }}>Searching BAs…</div>}>
        <AmbassadorSelectInner
          value={value}
          onChange={onChange}
          search={debounced}
          selectedFallbackLabel={selectedFallbackLabel}
        />
      </Suspense>
    </div>
  );
};

const InventoryBody: React.FC<{ tenantId: string }> = ({ tenantId }) => {
  const [fetchKey, setFetchKey] = useState(0);
  const [tab, setTab] = useState<InventoryTab>("stock");
  const [searchQuery, setSearchQuery] = useState("");
  const [marketFilter, setMarketFilter] = useState("all");
  const [lowOnly, setLowOnly] = useState(false);
  const [lowRunwayOnly, setLowRunwayOnly] = useState(false);
  const [kpiFilter, setKpiFilter] = useState<StockKpiFilter>("all");
  const [kitFilter, setKitFilter] = useState<DemoKitQuickFilter>("all");
  const [nudgingKitUuid, setNudgingKitUuid] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ ok: boolean; text: string } | null>(null);
  const [deletePrompt, setDeletePrompt] = useState<DeletePrompt | null>(null);
  const [restockItem, setRestockItem] = useState<StockItemRow | null>(null);

  // Edit stock drawer
  const [editingStock, setEditingStock] = useState<StockItemRow | null>(null);
  const [editStockMarket, setEditStockMarket] = useState("");
  const [editStockAddr, setEditStockAddr] = useState("");
  const [editStockSku, setEditStockSku] = useState("");
  const [editStockUnitType, setEditStockUnitType] = useState("cases");
  const [editStockQty, setEditStockQty] = useState("0");
  const [editStockUpc, setEditStockUpc] = useState("12");
  const [editStockThreshold, setEditStockThreshold] = useState("5");
  const [editStockNotes, setEditStockNotes] = useState("");

  // Edit kit drawer
  const [editingKit, setEditingKit] = useState<DemoKitRow | null>(null);
  const [editKitName, setEditKitName] = useState("");
  const [editKitCode, setEditKitCode] = useState("");
  const [editKitMarket, setEditKitMarket] = useState("");
  const [editKitContents, setEditKitContents] = useState("");
  const [editKitStatus, setEditKitStatus] = useState("in_storage");
  const [editKitBaId, setEditKitBaId] = useState("");
  const [editKitTracking, setEditKitTracking] = useState("");
  const [editKitReturnDue, setEditKitReturnDue] = useState("");
  const [editKitNotes, setEditKitNotes] = useState("");

  // Stock create form
  const [showAddStock, setShowAddStock] = useState(false);
  const [stockMarket, setStockMarket] = useState("");
  const [stockAddr, setStockAddr] = useState("");
  const [stockSku, setStockSku] = useState("");
  const [stockUnitType, setStockUnitType] = useState("cases");
  const [stockQty, setStockQty] = useState("10");
  const [stockUpc, setStockUpc] = useState("12");
  const [stockThreshold, setStockThreshold] = useState("5");
  const [stockNotes, setStockNotes] = useState("");

  // Quick movement form
  const [movingItemUuid, setMovingItemUuid] = useState<string | null>(null);
  const [moveType, setMoveType] = useState("inbound_shipment");
  const [moveDelta, setMoveDelta] = useState("5");
  const [moveTracking, setMoveTracking] = useState("");
  const [moveNote, setMoveNote] = useState("");

  // Kit create form
  const [showAddKit, setShowAddKit] = useState(false);
  const [kitName, setKitName] = useState("");
  const [kitCode, setKitCode] = useState("");
  const [kitMarket, setKitMarket] = useState("");
  const [kitContents, setKitContents] = useState("");
  const [kitStatus, setKitStatus] = useState("in_storage");
  const [kitBaId, setKitBaId] = useState("");
  const [kitTracking, setKitTracking] = useState("");
  const [kitReturnDue, setKitReturnDue] = useState("");
  const [kitNotes, setKitNotes] = useState("");

  const data = useLazyLoadQuery<InventoryWorkspaceQueryType>(
    InventoryWorkspaceQuery,
    { tenantId },
    { fetchPolicy: "store-and-network", fetchKey },
  );

  const [commitUpsertStock, savingStock] =
    useMutation<InventoryMutationsUpsertStorageStockItemMutation>(
      UpsertStorageStockItemMutation,
    );
  const [commitMove, savingMove] =
    useMutation<InventoryMutationsRecordInventoryMovementMutation>(
      RecordInventoryMovementMutation,
    );
  const [commitDeleteStock, deletingStock] =
    useMutation<InventoryMutationsDeleteStorageStockItemMutation>(
      DeleteStorageStockItemMutation,
    );
  const [commitUpsertKit, savingKit] =
    useMutation<InventoryMutationsUpsertDemoKitMutation>(UpsertDemoKitMutation);
  const [commitCustody, savingCustody] =
    useMutation<InventoryMutationsUpdateDemoKitCustodyMutation>(
      UpdateDemoKitCustodyMutation,
    );
  const [commitDeleteKit, deletingKit] =
    useMutation<InventoryMutationsDeleteDemoKitMutation>(DeleteDemoKitMutation);
  const [commitNudgeKit, nudgingKit] =
    useMutation<InventoryMutationsNudgeOverdueDemoKitMutation>(
      NudgeOverdueDemoKitMutation,
    );

  const ws = data?.inventoryWorkspace;

  const markets = useMemo(() => {
    const set = new Set<string>();
    for (const s of ws?.stockItems ?? []) {
      if (s.market) set.add(s.market);
    }
    for (const u of ws?.storageUnits ?? []) {
      if (u.market) set.add(u.market);
    }
    return Array.from(set).sort();
  }, [ws]);

  const normalizedSearch = searchQuery.trim().toLowerCase();

  const [stockSortKey, setStockSortKey] = useState<SampleStockSortKey | null>(
    null,
  );
  const [stockSortDir, setStockSortDir] = useState<SampleStockSortDir>("asc");

  const filteredStock = useMemo(() => {
    return (ws?.stockItems ?? []).filter((item) => {
      if (marketFilter !== "all" && item.market !== marketFilter) return false;
      if (lowOnly && !item.isLowStock) return false;
      if (kpiFilter === "on_hand" && item.quantityOnHand <= 0) return false;
      if (kpiFilter === "low_stock" && !item.isLowStock && item.quantityOnHand > 0) {
        return false;
      }
      if (
        kpiFilter === "est_needed" &&
        (item.estimatedCasesNeeded ?? 0) <= 0 &&
        (item.upcomingDemosInMarket ?? 0) <= 0
      ) {
        return false;
      }
      if (
        lowRunwayOnly &&
        !(
          item.estimatedWeeksOfSupply != null &&
          item.estimatedWeeksOfSupply <= 2
        )
      ) {
        return false;
      }
      if (normalizedSearch) {
        const hay = `${item.market} ${item.skuLabel} ${item.productName ?? ""} ${item.storageAddress ?? ""} ${item.notes ?? ""}`.toLowerCase();
        if (!hay.includes(normalizedSearch)) return false;
      }
      return true;
    });
  }, [ws, marketFilter, lowOnly, lowRunwayOnly, kpiFilter, normalizedSearch]);

  const sortedStock = useMemo(
    () =>
      stockSortKey
        ? sortSampleStockItems(filteredStock, stockSortKey, stockSortDir)
        : filteredStock,
    [filteredStock, stockSortKey, stockSortDir],
  );

  const stockTotals = useMemo(
    () => summarizeSampleStockTotals(sortedStock),
    [sortedStock],
  );

  const kpiSummary = useMemo(() => {
    const items = ws?.stockItems ?? [];
    let estNeeded = 0;
    let upcomingDemos = 0;
    let lowOrOut = 0;
    for (const item of items) {
      if (item.estimatedCasesNeeded != null && item.estimatedCasesNeeded > 0) {
        estNeeded += item.estimatedCasesNeeded;
      }
      upcomingDemos += item.upcomingDemosInMarket ?? 0;
      if (item.isLowStock || item.quantityOnHand <= 0) lowOrOut += 1;
    }
    return {
      estNeeded: Number(estNeeded.toFixed(1)),
      upcomingDemos,
      lowOrOut: Math.max(ws?.lowStockCount ?? 0, lowOrOut),
    };
  }, [ws]);

  const { maxOnHand, maxEstNeeded } = useMemo(() => {
    let onHand = 0;
    let needed = 0;
    for (const item of sortedStock) {
      if (item.quantityOnHand > onHand) onHand = item.quantityOnHand;
      if (item.estimatedCasesNeeded != null && item.estimatedCasesNeeded > needed) {
        needed = item.estimatedCasesNeeded;
      }
    }
    return { maxOnHand: onHand, maxEstNeeded: needed };
  }, [sortedStock]);

  const handleSelectKpiFilter = (key: string) => {
    const next = key as StockKpiFilter;
    setTab("stock");
    if (next === "all" || next === kpiFilter) {
      setKpiFilter("all");
      setLowOnly(false);
      setLowRunwayOnly(false);
      return;
    }
    setKpiFilter(next);
    setLowRunwayOnly(false);
    if (next === "low_stock") {
      setLowOnly(true);
    } else {
      setLowOnly(false);
    }
    if (next === "on_hand") {
      setStockSortKey("on_hand");
      setStockSortDir("desc");
    } else if (next === "est_needed") {
      setStockSortKey("est_needed");
      setStockSortDir("desc");
    }
  };

  const toggleStockSort = (key: SampleStockSortKey) => {
    if (stockSortKey === key) {
      setStockSortDir((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setStockSortKey(key);
      setStockSortDir(
        key === "runway" || key === "market" || key === "sku" ? "asc" : "desc",
      );
    }
  };
  const stockSortArrow = (key: SampleStockSortKey) =>
    stockSortKey === key ? (stockSortDir === "asc" ? " ↑" : " ↓") : "";
  const stockAriaSort = (
    key: SampleStockSortKey,
  ): "ascending" | "descending" | "none" =>
    stockSortKey === key
      ? stockSortDir === "asc"
        ? "ascending"
        : "descending"
      : "none";

  const kitsWithOverdue = useMemo(() => {
    const todayMs = new Date().setHours(0, 0, 0, 0);
    return (ws?.kits ?? [])
      .map((kit) => {
        let overdueDays = 0;
        if (
          kit.returnDueAt &&
          kit.status !== "in_storage" &&
          kit.status !== "retired"
        ) {
          const dueMs = new Date(`${kit.returnDueAt}T00:00:00`).getTime();
          if (!Number.isNaN(dueMs) && dueMs < todayMs) {
            overdueDays = Math.max(1, Math.round((todayMs - dueMs) / 86_400_000));
          }
        }
        return { kit, overdueDays };
      })
      .sort((a, b) => b.overdueDays - a.overdueDays);
  }, [ws?.kits]);

  const kitFilterCounts = useMemo(
    () => countDemoKitFilters(kitsWithOverdue),
    [kitsWithOverdue],
  );
  const overdueKitCount = kitFilterCounts.overdue;
  const visibleKits = useMemo(
    () =>
      filterDemoKits(kitsWithOverdue, {
        filter: kitFilter,
        normalizedSearch,
      }),
    [kitsWithOverdue, kitFilter, normalizedSearch],
  );

  const visibleMovements = useMemo(() => {
    const all = ws?.recentMovements ?? [];
    if (!normalizedSearch) return all;
    return all.filter((m) => {
      const hay = `${m.market} ${m.skuLabel} ${movementLabel(m.movementType)} ${m.trackingNumber} ${m.note} ${m.eventName ?? ""} ${m.actorName ?? ""}`.toLowerCase();
      return hay.includes(normalizedSearch);
    });
  }, [ws?.recentMovements, normalizedSearch]);

  if (!ws) {
    return (
      <SparkEmptyState
        illustration="inventory"
        title="Inventory unavailable"
        body="Select a brand workspace to manage market storage stock and reusable demo kits."
      />
    );
  }

  const refresh = () => setFetchKey((k) => k + 1);

  const handleCreateStock = (e: React.FormEvent) => {
    e.preventDefault();
    if (!stockMarket.trim() || !stockSku.trim()) return;
    setBanner(null);
    commitUpsertStock({
      variables: {
        tenantId,
        market: stockMarket.trim(),
        skuLabel: stockSku.trim(),
        stockItemUuid: null,
        productId: null,
        storageAddress: stockAddr.trim() || null,
        unitType: stockUnitType,
        quantityOnHand: Number.parseInt(stockQty || "0", 10) || 0,
        unitsPerCase: Math.max(1, Number.parseInt(stockUpc || "12", 10) || 12),
        lowStockThreshold: Math.max(
          0,
          Number.parseInt(stockThreshold || "5", 10) || 0,
        ),
        notes: stockNotes.trim(),
      },
      onCompleted: (res) => {
        if (res.upsertStorageStockItem.ok) {
          setBanner({ ok: true, text: res.upsertStorageStockItem.message });
          setShowAddStock(false);
          setStockSku("");
          setStockNotes("");
          refresh();
        } else {
          setBanner({ ok: false, text: res.upsertStorageStockItem.message });
        }
      },
      onError: () =>
        setBanner({ ok: false, text: "Could not save stock item." }),
    });
  };

  const handleRecordMovement = (stockItemUuid: string) => {
    const delta = Number.parseInt(moveDelta, 10);
    if (!delta) return;
    setBanner(null);
    commitMove({
      variables: {
        tenantId,
        stockItemUuid,
        movementType: moveType,
        quantityDelta: delta,
        trackingNumber: moveTracking.trim(),
        note: moveNote.trim(),
      },
      onCompleted: (res) => {
        if (res.recordInventoryMovement.ok) {
          setBanner({ ok: true, text: res.recordInventoryMovement.message });
          setMovingItemUuid(null);
          setMoveTracking("");
          setMoveNote("");
          refresh();
        } else {
          setBanner({ ok: false, text: res.recordInventoryMovement.message });
        }
      },
      onError: () =>
        setBanner({ ok: false, text: "Could not log stock movement." }),
    });
  };

  const handleCreateKit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!kitName.trim()) return;
    setBanner(null);
    commitUpsertKit({
      variables: {
        tenantId,
        kitName: kitName.trim(),
        kitUuid: null,
        kitCode: kitCode.trim(),
        contents: kitContents.trim(),
        market: kitMarket.trim(),
        status: kitStatus,
        ambassadorId: kitBaId || null,
        trackingNumber: kitTracking.trim(),
        returnDueAt: kitReturnDue || null,
        notes: kitNotes.trim(),
      },
      onCompleted: (res) => {
        if (res.upsertDemoKit.ok) {
          setBanner({ ok: true, text: res.upsertDemoKit.message });
          setShowAddKit(false);
          setKitName("");
          setKitCode("");
          setKitContents("");
          setKitTracking("");
          setKitNotes("");
          refresh();
        } else {
          setBanner({ ok: false, text: res.upsertDemoKit.message });
        }
      },
      onError: () => setBanner({ ok: false, text: "Could not save demo kit." }),
    });
  };

  const updateKitStatus = (kitUuid: string, nextStatus: string) => {
    setBanner(null);
    commitCustody({
      variables: {
        tenantId,
        kitUuid,
        status: nextStatus,
        ambassadorId: null,
        trackingNumber: null,
        returnDueAt: null,
        notes: null,
      },
      onCompleted: (res) => {
        setBanner({
          ok: res.updateDemoKitCustody.ok,
          text: res.updateDemoKitCustody.message,
        });
        if (res.updateDemoKitCustody.ok) refresh();
      },
      onError: () =>
        setBanner({ ok: false, text: "Could not update kit custody." }),
    });
  };

  const handleNudgeOverdueKit = (kitUuid: string) => {
    setBanner(null);
    setNudgingKitUuid(kitUuid);
    commitNudgeKit({
      variables: { tenantId, kitUuid },
      onCompleted: (res) => {
        setNudgingKitUuid(null);
        setBanner({
          ok: res.nudgeOverdueDemoKit.ok,
          text: res.nudgeOverdueDemoKit.message,
        });
      },
      onError: () => {
        setNudgingKitUuid(null);
        setBanner({ ok: false, text: "Could not send overdue kit reminder." });
      },
    });
  };

  const openEditStock = (item: StockItemRow) => {
    setEditingStock(item);
    setEditStockMarket(item.market);
    setEditStockAddr(item.storageAddress ?? "");
    setEditStockSku(item.skuLabel);
    setEditStockUnitType(item.unitType || "cases");
    setEditStockQty(String(item.quantityOnHand));
    setEditStockUpc(String(item.unitsPerCase || 12));
    setEditStockThreshold(String(item.lowStockThreshold));
    setEditStockNotes(item.notes ?? "");
  };

  const handleSaveEditStock = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingStock || !editStockMarket.trim() || !editStockSku.trim()) return;
    setBanner(null);
    commitUpsertStock({
      variables: {
        tenantId,
        market: editStockMarket.trim(),
        skuLabel: editStockSku.trim(),
        stockItemUuid: editingStock.uuid,
        productId: editingStock.productId ?? null,
        storageAddress: editStockAddr.trim() || null,
        unitType: editStockUnitType,
        quantityOnHand: Number.parseInt(editStockQty || "0", 10) || 0,
        unitsPerCase: Math.max(1, Number.parseInt(editStockUpc || "12", 10) || 12),
        lowStockThreshold: Math.max(
          0,
          Number.parseInt(editStockThreshold || "5", 10) || 0,
        ),
        notes: editStockNotes.trim(),
      },
      onCompleted: (res) => {
        if (res.upsertStorageStockItem.ok) {
          setBanner({ ok: true, text: res.upsertStorageStockItem.message });
          setEditingStock(null);
          refresh();
        } else {
          setBanner({ ok: false, text: res.upsertStorageStockItem.message });
        }
      },
      onError: () =>
        setBanner({ ok: false, text: "Could not update stock item." }),
    });
  };

  const openEditKit = (kit: DemoKitRow) => {
    setEditingKit(kit);
    setEditKitName(kit.kitName);
    setEditKitCode(kit.kitCode);
    setEditKitMarket(kit.market);
    setEditKitContents(kit.contents);
    setEditKitStatus(kit.status || "in_storage");
    setEditKitBaId(kit.ambassadorId ?? "");
    setEditKitTracking(kit.trackingNumber);
    setEditKitReturnDue(kit.returnDueAt ?? "");
    setEditKitNotes(kit.notes);
  };

  const handleSaveEditKit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingKit || !editKitName.trim()) return;
    setBanner(null);
    commitUpsertKit({
      variables: {
        tenantId,
        kitName: editKitName.trim(),
        kitUuid: editingKit.uuid,
        kitCode: editKitCode.trim(),
        contents: editKitContents.trim(),
        market: editKitMarket.trim(),
        status: editKitStatus,
        ambassadorId: editKitBaId || null,
        trackingNumber: editKitTracking.trim(),
        returnDueAt: editKitReturnDue || null,
        notes: editKitNotes.trim(),
      },
      onCompleted: (res) => {
        if (res.upsertDemoKit.ok) {
          setBanner({ ok: true, text: res.upsertDemoKit.message });
          setEditingKit(null);
          refresh();
        } else {
          setBanner({ ok: false, text: res.upsertDemoKit.message });
        }
      },
      onError: () => setBanner({ ok: false, text: "Could not update demo kit." }),
    });
  };

  const confirmDelete = () => {
    if (!deletePrompt || deletingStock || deletingKit) return;
    setBanner(null);
    if (deletePrompt.kind === "stock") {
      commitDeleteStock({
        variables: {
          tenantId,
          stockItemUuid: deletePrompt.uuid,
        },
        onCompleted: (res) => {
          setDeletePrompt(null);
          if (res.deleteStorageStockItem?.ok === false) {
            setBanner({
              ok: false,
              text: res.deleteStorageStockItem.message || "Could not delete stock item.",
            });
            return;
          }
          setBanner({
            ok: true,
            text: res.deleteStorageStockItem?.message || "Stock item deleted.",
          });
          refresh();
        },
        onError: () => {
          setDeletePrompt(null);
          setBanner({ ok: false, text: "Could not delete stock item." });
        },
      });
      return;
    }
    commitDeleteKit({
      variables: { tenantId, kitUuid: deletePrompt.uuid },
      onCompleted: (res) => {
        setDeletePrompt(null);
        if (res.deleteDemoKit?.ok === false) {
          setBanner({
            ok: false,
            text: res.deleteDemoKit.message || "Could not delete demo kit.",
          });
          return;
        }
        setBanner({
          ok: true,
          text: res.deleteDemoKit?.message || "Demo kit deleted.",
        });
        refresh();
      },
      onError: () => {
        setDeletePrompt(null);
        setBanner({ ok: false, text: "Could not delete demo kit." });
      },
    });
  };

  const tabs: Array<{ id: InventoryTab; label: string; icon: React.ReactNode; count?: number }> = [
    {
      id: "stock",
      label: "Stock & Forecast",
      icon: <Package size={14} aria-hidden="true" />,
      count: ws.stockItems.length,
    },
    {
      id: "kits",
      label: "Ambassador Kits",
      icon: <Box size={14} aria-hidden="true" />,
      count: ws.kits.length,
    },
    {
      id: "movements",
      label: "Ledger",
      icon: <History size={14} aria-hidden="true" />,
      count: ws.recentMovements.length,
    },
  ];

  return (
    <div className="space-y-6 w-full max-w-[1600px]">
      <SparkPageHeader
        eyebrow={`Field Logistics · ${ws.tenantName}`}
        title="Sample Inventory & Demo Kit Custody"
        support="Track sample cases by market storage unit with automatic recap burn-down and low-stock alerts, plus reusable demo kit custody across Brand Ambassadors."
        action={
          ws.canManage ? (
            <div className="flex flex-wrap gap-2">
              <SparkPrimaryButton
                onClick={() => {
                  setTab("stock");
                  setShowAddStock((v) => !v);
                }}
              >
                <Plus size={14} /> Add Stock Item
              </SparkPrimaryButton>
              <button
                type="button"
                onClick={() => {
                  setTab("kits");
                  setShowAddKit((v) => !v);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold cursor-pointer"
                style={FIELD_STYLE}
              >
                <Box size={14} /> Register Demo Kit
              </button>
            </div>
          ) : undefined
        }
      />

      {/* Fused 4-KPI Summary Strip (clickable stock filters) */}
      <section className="spark-card overflow-hidden">
        <FusedKpiHeaderBand
          ariaLabel="Inventory summary filters"
          className="!border-b-0"
          activeKey={tab === "stock" ? kpiFilter : null}
          onSelect={handleSelectKpiFilter}
          items={[
            {
              key: "all",
              label: "All SKUs",
              figure: ws.stockItems.length.toLocaleString(),
              note: `${markets.length} ${markets.length === 1 ? "market" : "markets"} · ${ws.activeBaKits} kits with BAs`,
              title: "Show all tracked SKU-market rows",
            },
            {
              key: "on_hand",
              label: "Units On Hand",
              figure: ws.totalCasesOnHand.toLocaleString(),
              note: `Cases across ${ws.stockItems.length} tracked rows`,
              title: "Filter to in-stock rows sorted by quantity on hand",
            },
            {
              key: "low_stock",
              label: "Low / Out of Stock",
              figure: (
                <span
                  style={{
                    color:
                      kpiSummary.lowOrOut > 0
                        ? "var(--spark-warn-ink)"
                        : "var(--spark-ok-ink)",
                  }}
                >
                  {kpiSummary.lowOrOut}
                </span>
              ),
              note:
                kpiSummary.lowOrOut > 0
                  ? "At or below threshold — click to filter"
                  : "All markets above threshold",
              title: "Filter to low-stock and out-of-stock SKUs",
            },
            {
              key: "est_needed",
              label: "60d Est. Needed",
              figure: `${kpiSummary.estNeeded.toFixed(1).replace(/\.0$/, "")} cs`,
              note:
                kpiSummary.upcomingDemos > 0
                  ? `${kpiSummary.upcomingDemos.toLocaleString()} upcoming demos · ${ws.returnPendingKits} kit returns`
                  : `${ws.returnPendingKits} kit returns awaiting check-in`,
              title: "Filter to SKUs with projected 60-day demo demand",
            },
          ]}
        />
      </section>

      {banner ? (
        <div
          className="rounded-xl px-4 py-2.5 text-xs font-semibold"
          style={
            banner.ok
              ? {
                  background: "var(--spark-ok-bg)",
                  color: "var(--spark-ok-ink)",
                  border: "1px solid var(--spark-ok-border)",
                }
              : {
                  background: "rgba(210, 72, 27, 0.12)",
                  color: "var(--spark-warn-ink)",
                  border: "1px solid rgba(210, 72, 27, 0.3)",
                }
          }
        >
          {banner.text}
        </div>
      ) : null}

      {/* Tabs + unified cross-tab search */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <LeafTabs
          ariaLabel="Inventory sections"
          className="overflow-x-auto max-w-full spark-scroll-fade"
          value={tab}
          onChange={setTab}
          options={tabs.map((t) => ({
            key: t.id,
            label: (
              <span className="inline-flex items-center gap-1.5">
                {t.icon}
                <span>{t.label}</span>
                {t.count != null ? (
                  <span className="mono text-[11px] opacity-80 tab-num">
                    ({t.count})
                  </span>
                ) : null}
              </span>
            ),
          }))}
        />
        <div
          className="flex items-center gap-2 rounded-xl px-3 py-1.5 min-w-[230px] flex-1 sm:flex-initial"
          style={FIELD_STYLE}
        >
          <Search size={13} style={{ color: "var(--spark-text-meta)" }} aria-hidden />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search SKU, market, kit, BA, or tracking…"
            aria-label="Search inventory across tabs"
            className="w-full bg-transparent text-xs outline-none"
            style={{ color: "var(--spark-text)" }}
          />
          {searchQuery ? (
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              aria-label="Clear inventory search"
              className="cursor-pointer"
              style={{
                background: "transparent",
                border: 0,
                padding: 0,
                color: "var(--spark-text-meta)",
              }}
            >
              <X size={13} />
            </button>
          ) : null}
        </div>
      </div>

      {/* TAB 1: SAMPLE STOCK */}
      {tab === "stock" ? (
        <div className="space-y-4">
          {showAddStock && ws.canManage ? (
            <form
              onSubmit={handleCreateStock}
              className="spark-card p-5 space-y-4"
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-bold">Add Market Storage Stock</h2>
                {ws.storageUnits.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {ws.storageUnits.map((u) => (
                      <button
                        key={u.market}
                        type="button"
                        onClick={() => {
                          setStockMarket(u.market);
                          setStockAddr(u.address);
                        }}
                        className="chip chip-sm chip-muted cursor-pointer"
                      >
                        {u.market}
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                <label className="space-y-1">
                  <span style={{ color: "var(--spark-text-meta)" }}>Market *</span>
                  <input
                    required
                    value={stockMarket}
                    onChange={(e) => setStockMarket(e.target.value)}
                    placeholder="Austin, TX"
                    className="w-full rounded-lg px-3 py-2"
                    style={FIELD_STYLE}
                  />
                </label>
                <label className="space-y-1">
                  <span style={{ color: "var(--spark-text-meta)" }}>SKU / Item Label *</span>
                  <input
                    required
                    value={stockSku}
                    onChange={(e) => setStockSku(e.target.value)}
                    placeholder="Severed Lime 12oz (12-pk Case)"
                    className="w-full rounded-lg px-3 py-2"
                    style={FIELD_STYLE}
                  />
                </label>
                <label className="space-y-1">
                  <span style={{ color: "var(--spark-text-meta)" }}>Storage Unit Address</span>
                  <input
                    value={stockAddr}
                    onChange={(e) => setStockAddr(e.target.value)}
                    placeholder="Auto-fills from market storage unit"
                    className="w-full rounded-lg px-3 py-2"
                    style={FIELD_STYLE}
                  />
                </label>
                <label className="space-y-1">
                  <span style={{ color: "var(--spark-text-meta)" }}>Unit Type</span>
                  <select
                    value={stockUnitType}
                    onChange={(e) => setStockUnitType(e.target.value)}
                    className="w-full rounded-lg px-3 py-2"
                    style={FIELD_STYLE}
                  >
                    <option value="cases">Cases</option>
                    <option value="units">Units / Cans</option>
                    <option value="bottles">Bottles</option>
                    <option value="kits">Sample Kits</option>
                  </select>
                </label>
                <div className="grid grid-cols-3 gap-2">
                  <label className="space-y-1">
                    <span style={{ color: "var(--spark-text-meta)" }}>On Hand</span>
                    <input
                      type="number"
                      value={stockQty}
                      onChange={(e) => setStockQty(e.target.value)}
                      className="w-full rounded-lg px-2.5 py-2 tab-num"
                      style={FIELD_STYLE}
                    />
                  </label>
                  <label className="space-y-1">
                    <span style={{ color: "var(--spark-text-meta)" }}>Units/Case</span>
                    <input
                      type="number"
                      min={1}
                      value={stockUpc}
                      onChange={(e) => setStockUpc(e.target.value)}
                      className="w-full rounded-lg px-2.5 py-2 tab-num"
                      style={FIELD_STYLE}
                    />
                  </label>
                  <label className="space-y-1">
                    <span style={{ color: "var(--spark-text-meta)" }}>Low Alert</span>
                    <input
                      type="number"
                      min={0}
                      value={stockThreshold}
                      onChange={(e) => setStockThreshold(e.target.value)}
                      className="w-full rounded-lg px-2.5 py-2 tab-num"
                      style={FIELD_STYLE}
                    />
                  </label>
                </div>
                <label className="space-y-1">
                  <span style={{ color: "var(--spark-text-meta)" }}>Notes</span>
                  <input
                    value={stockNotes}
                    onChange={(e) => setStockNotes(e.target.value)}
                    placeholder="Unit # / access gate notes"
                    className="w-full rounded-lg px-3 py-2"
                    style={FIELD_STYLE}
                  />
                </label>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddStock(false)}
                  className="rounded-lg px-3 py-2 text-xs font-semibold cursor-pointer"
                  style={FIELD_STYLE}
                >
                  Cancel
                </button>
                <SparkPrimaryButton type="submit" disabled={savingStock}>
                  {savingStock ? "Saving…" : "Save Stock Item"}
                </SparkPrimaryButton>
              </div>
            </form>
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={marketFilter}
                onChange={(e) => setMarketFilter(e.target.value)}
                className="rounded-lg px-3 py-1.5"
                style={FIELD_STYLE}
              >
                <option value="all">All markets ({markets.length})</option>
                {markets.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
              <label className="inline-flex items-center gap-1.5 cursor-pointer px-2 py-1">
                <input
                  type="checkbox"
                  checked={lowOnly}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setLowOnly(checked);
                    if (!checked && kpiFilter === "low_stock") {
                      setKpiFilter("all");
                    }
                  }}
                />
                <span>Low stock only</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer px-2 py-1">
                <input
                  type="checkbox"
                  checked={lowRunwayOnly}
                  onChange={(e) => setLowRunwayOnly(e.target.checked)}
                />
                <span>Low runway (≤2w)</span>
              </label>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                data-testid="admin-inventory-copy-3pl-btn"
                disabled={ws.stockItems.length === 0}
                onClick={async () => {
                  const brief = format3plRestockBrief({
                    brandName: ws.tenantName,
                    items: filteredStock.map((item) => ({
                      market: item.market,
                      skuLabel: item.skuLabel,
                      productName: item.productName,
                      quantityOnHand: item.quantityOnHand,
                      unitType: item.unitType,
                      lowStockThreshold: item.lowStockThreshold,
                      isLowStock: item.isLowStock,
                      upcomingDemosInMarket: item.upcomingDemosInMarket ?? 0,
                      estimatedCasesNeeded: item.estimatedCasesNeeded,
                      estimatedWeeksOfSupply: item.estimatedWeeksOfSupply,
                      projectedRunoutDate: item.projectedRunoutDate,
                    })),
                  });
                  try {
                    await navigator.clipboard.writeText(brief);
                    setBanner({ ok: true, text: "3PL restock brief copied." });
                  } catch {
                    setBanner({
                      ok: false,
                      text: "Couldn't copy 3PL restock brief to clipboard.",
                    });
                  }
                }}
                className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-semibold cursor-pointer disabled:opacity-45"
                style={FIELD_STYLE}
                title="Copy priority low-stock & <4w runway restock quantities for your 3PL or brand ops team"
              >
                <Copy size={12} aria-hidden="true" />
                Copy 3PL Restock Brief
              </button>
              <button
                type="button"
                data-testid="admin-inventory-export-stock-csv"
                disabled={filteredStock.length === 0}
                onClick={() => {
                  const csv = buildAdminStockCsv(sortedStock);
                  downloadCsvFile(
                    sanitizeCsvFilename(ws.tenantName, "sample-stock"),
                    csv,
                  );
                }}
                className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-semibold cursor-pointer disabled:opacity-45"
                style={FIELD_STYLE}
              >
                <Download size={12} aria-hidden="true" />
                Export Stock CSV
              </button>
            </div>
          </div>

          {filteredStock.length === 0 ? (
            ws.stockItems.length > 0 ? (
              <SparkEmptyState
                illustration="inventory"
                title="No stock items match these filters"
                body="Clear your search, market, or low-stock filter to see all tracked market inventory."
                action={
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery("");
                      setMarketFilter("all");
                      setLowOnly(false);
                      setLowRunwayOnly(false);
                      setKpiFilter("all");
                    }}
                    className="rounded-xl px-4 py-2 text-xs font-semibold cursor-pointer"
                    style={FIELD_STYLE}
                  >
                    Reset filters
                  </button>
                }
              />
            ) : (
              <SparkEmptyState
                illustration="inventory"
                title="No sample stock tracked yet"
                body="Add your first market storage unit SKU above so Spark can track inbound replenishments, auto-decrement approved recaps, and warn ops before a market runs dry."
              />
            )
          ) : (
            <div className="spark-card overflow-x-auto max-h-[68vh] overflow-y-auto">
              <table className="w-full text-xs">
                <thead className="spark-sticky-thead">
                  <tr
                    className="text-[11px]"
                    style={{
                      color: "var(--spark-text-meta)",
                      borderBottom: "1px solid var(--spark-border)",
                    }}
                  >
                    <th
                      className="text-left p-3 font-semibold"
                      aria-sort={stockAriaSort("market")}
                    >
                      <button
                        type="button"
                        onClick={() => toggleStockSort("market")}
                        className="font-semibold hover:underline cursor-pointer bg-transparent border-0 p-0 text-inherit"
                      >
                        Market &amp; Storage{stockSortArrow("market")}
                      </button>
                    </th>
                    <th
                      className="text-left p-3 font-semibold"
                      aria-sort={stockAriaSort("sku")}
                    >
                      <button
                        type="button"
                        onClick={() => toggleStockSort("sku")}
                        className="font-semibold hover:underline cursor-pointer bg-transparent border-0 p-0 text-inherit"
                      >
                        SKU / Item{stockSortArrow("sku")}
                      </button>
                    </th>
                    <th
                      className="text-right p-3 font-semibold"
                      aria-sort={stockAriaSort("on_hand")}
                    >
                      <button
                        type="button"
                        onClick={() => toggleStockSort("on_hand")}
                        className="font-semibold hover:underline cursor-pointer bg-transparent border-0 p-0 text-inherit"
                      >
                        On Hand{stockSortArrow("on_hand")}
                      </button>
                    </th>
                    <th
                      className="text-right p-3 font-semibold"
                      aria-sort={stockAriaSort("upcoming_demos")}
                    >
                      <button
                        type="button"
                        onClick={() => toggleStockSort("upcoming_demos")}
                        className="font-semibold hover:underline cursor-pointer bg-transparent border-0 p-0 text-inherit"
                      >
                        Upcoming 60d{stockSortArrow("upcoming_demos")}
                      </button>
                    </th>
                    <th
                      className="text-right p-3 font-semibold"
                      aria-sort={stockAriaSort("est_needed")}
                    >
                      <button
                        type="button"
                        onClick={() => toggleStockSort("est_needed")}
                        className="font-semibold hover:underline cursor-pointer bg-transparent border-0 p-0 text-inherit"
                      >
                        Est. Needed{stockSortArrow("est_needed")}
                      </button>
                    </th>
                    <th
                      className="text-left p-3 font-semibold"
                      aria-sort={stockAriaSort("runway")}
                    >
                      <button
                        type="button"
                        onClick={() => toggleStockSort("runway")}
                        className="font-semibold hover:underline cursor-pointer bg-transparent border-0 p-0 text-inherit"
                      >
                        Runway{stockSortArrow("runway")}
                      </button>
                    </th>
                    <th className="text-left p-3 font-semibold">Status</th>
                    {ws.canManage ? (
                      <th className="text-right p-3 font-semibold">Actions</th>
                    ) : null}
                  </tr>
                </thead>
                <tbody>
                  {sortedStock.map((item) => {
                    const isMoving = movingItemUuid === item.uuid;
                    const onHandBarPct = computeMicroBarPct(
                      item.quantityOnHand,
                      maxOnHand,
                    );
                    const estNeededBarPct = computeMicroBarPct(
                      item.estimatedCasesNeeded,
                      maxEstNeeded,
                    );
                    return (
                      <React.Fragment key={item.uuid}>
                        <tr style={{ borderBottom: "1px solid var(--spark-border)" }}>
                          <td className="p-3">
                            <p className="font-semibold">{item.market}</p>
                            {item.storageAddress ? (
                              <p
                                className="text-[11px]"
                                style={{ color: "var(--spark-text-meta)" }}
                              >
                                {item.storageAddress}
                              </p>
                            ) : null}
                          </td>
                          <td className="p-3">
                            <p className="font-semibold">{item.skuLabel}</p>
                            <p
                              className="text-[11px]"
                              style={{ color: "var(--spark-text-meta)" }}
                            >
                              {item.unitType === "cases"
                                ? `${item.unitsPerCase} units / case`
                                : item.unitType}
                              {item.notes ? ` · ${item.notes}` : ""}
                            </p>
                          </td>
                          <td className="p-3 text-right font-bold tab-num text-sm">
                            <div className="relative py-1 px-1.5">
                              {onHandBarPct > 0 ? (
                                <span
                                  aria-hidden="true"
                                  data-magnitude-bar="on-hand"
                                  className="pointer-events-none absolute inset-y-1 left-0 rounded-sm"
                                  style={{
                                    width: `${onHandBarPct}%`,
                                    background: item.isLowStock
                                      ? "rgba(239, 90, 42, 0.12)"
                                      : "rgba(var(--spark-ink-rgb), 0.06)",
                                  }}
                                />
                              ) : null}
                              <div className="relative z-[1]">
                                {item.quantityOnHand.toLocaleString()} {item.unitType}
                                <span
                                  className="block text-[11px] font-normal"
                                  style={{ color: "var(--spark-text-meta)" }}
                                >
                                  Min {item.lowStockThreshold}
                                </span>
                              </div>
                            </div>
                          </td>
                          <td className="p-3 text-right tab-num">
                            {item.upcomingDemosInMarket ?? 0} demos
                          </td>
                          <td className="p-3 text-right tab-num">
                            <div className="relative py-1 px-1.5">
                              {estNeededBarPct > 0 ? (
                                <span
                                  aria-hidden="true"
                                  data-magnitude-bar="est-needed"
                                  className="pointer-events-none absolute inset-y-1 left-0 rounded-sm"
                                  style={{
                                    width: `${estNeededBarPct}%`,
                                    background: "rgba(var(--spark-ink-rgb), 0.06)",
                                  }}
                                />
                              ) : null}
                              <span className="relative z-[1]">
                                {item.estimatedCasesNeeded != null
                                  ? `${item.estimatedCasesNeeded.toFixed(1)} cases`
                                  : "—"}
                              </span>
                            </div>
                          </td>
                          <td className="p-3 min-w-[132px]">
                            {(() => {
                              const meta = computeRunwayBarMeta(
                                item.estimatedWeeksOfSupply,
                                item.isLowStock,
                              );
                              return (
                                <div className="space-y-1">
                                  <div className="flex items-baseline justify-between gap-2">
                                    <span
                                      className="font-semibold text-xs tab-num"
                                      style={{ color: meta.textCss }}
                                    >
                                      {meta.label}
                                    </span>
                                    {item.projectedRunoutDate ? (
                                      <span
                                        className="text-[11px] tab-num"
                                        style={{ color: "var(--spark-text-meta)" }}
                                      >
                                        Out ~{item.projectedRunoutDate}
                                      </span>
                                    ) : null}
                                  </div>
                                  <div
                                    className="h-1.5 rounded-full overflow-hidden"
                                    style={{ background: "var(--spark-surface-2)" }}
                                    aria-hidden
                                  >
                                    <div
                                      className="h-full rounded-full transition-all"
                                      style={{
                                        width: `${meta.pct}%`,
                                        background: meta.fillCss,
                                      }}
                                    />
                                  </div>
                                </div>
                              );
                            })()}
                          </td>
                          <td className="p-3">
                            {item.isLowStock ? (
                              <span className="chip chip-sm chip-orange inline-flex items-center gap-1">
                                <AlertTriangle size={11} /> Low stock
                              </span>
                            ) : (
                              <span className="chip chip-sm chip-lime inline-flex items-center gap-1">
                                <CheckCircle2 size={11} /> Healthy
                              </span>
                            )}
                          </td>
                          {ws.canManage ? (
                            <td className="p-3 text-right">
                              <div className="inline-flex items-center justify-end gap-1.5 flex-wrap">
                                <button
                                  type="button"
                                  onClick={() => setRestockItem(item)}
                                  className="rounded-lg px-2.5 py-1 font-semibold inline-flex items-center gap-1 cursor-pointer transition hover:opacity-90"
                                  style={
                                    item.isLowStock ||
                                    (item.estimatedWeeksOfSupply != null &&
                                      item.estimatedWeeksOfSupply <= 2)
                                      ? {
                                          background: "rgba(239, 90, 42, 0.16)",
                                          color: "var(--spark-orange)",
                                          border: "1px solid rgba(239, 90, 42, 0.42)",
                                        }
                                      : FIELD_STYLE
                                  }
                                >
                                  <Send size={11} aria-hidden="true" />
                                  Request Restock
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setMovingItemUuid(isMoving ? null : item.uuid);
                                    setMoveType("inbound_shipment");
                                    setMoveDelta("10");
                                  }}
                                  className="rounded-lg px-2.5 py-1 font-semibold cursor-pointer"
                                  style={{
                                    background: "var(--spark-lime)",
                                    color: "var(--spark-on-accent)",
                                  }}
                                >
                                  Log shipment / adjust
                                </button>
                                <button
                                  type="button"
                                  title="Edit stock item"
                                  aria-label={`Edit ${item.skuLabel} (${item.market})`}
                                  onClick={() => openEditStock(item)}
                                  className="rounded-lg p-1.5 cursor-pointer"
                                  style={FIELD_STYLE}
                                >
                                  <Pencil size={12} />
                                </button>
                                <button
                                  type="button"
                                  title="Delete stock item"
                                  aria-label={`Delete ${item.skuLabel} (${item.market})`}
                                  onClick={() =>
                                    setDeletePrompt({
                                      kind: "stock",
                                      uuid: item.uuid,
                                      label: `${item.skuLabel} (${item.market})`,
                                    })
                                  }
                                  className="rounded-lg p-1.5 cursor-pointer"
                                  style={FIELD_STYLE}
                                >
                                  <Trash2 size={12} />
                                </button>
                              </div>
                            </td>
                          ) : null}
                        </tr>
                        {isMoving ? (
                          <tr
                            style={{
                              background: "var(--spark-surface-2)",
                              borderBottom: "1px solid var(--spark-border)",
                            }}
                          >
                            <td colSpan={ws.canManage ? 8 : 7} className="p-3">
                              <div className="flex flex-wrap items-end gap-2.5">
                                <label className="space-y-1">
                                  <span style={{ color: "var(--spark-text-meta)" }}>
                                    Movement
                                  </span>
                                  <select
                                    value={moveType}
                                    onChange={(e) => setMoveType(e.target.value)}
                                    className="block rounded-lg px-2.5 py-1.5"
                                    style={FIELD_STYLE}
                                  >
                                    <option value="inbound_shipment">
                                      + Inbound shipment
                                    </option>
                                    <option value="transfer_in">
                                      + Transfer in
                                    </option>
                                    <option value="case_drop">
                                      - Case drop fulfillment
                                    </option>
                                    <option value="transfer_out">
                                      - Transfer out
                                    </option>
                                    <option value="manual_adjust">
                                      +/- Manual adjustment
                                    </option>
                                  </select>
                                </label>
                                <label className="space-y-1">
                                  <span style={{ color: "var(--spark-text-meta)" }}>
                                    Qty ({item.unitType})
                                  </span>
                                  <input
                                    type="number"
                                    value={moveDelta}
                                    onChange={(e) => setMoveDelta(e.target.value)}
                                    className="block w-24 rounded-lg px-2.5 py-1.5 tab-num"
                                    style={FIELD_STYLE}
                                  />
                                </label>
                                <label className="space-y-1">
                                  <span style={{ color: "var(--spark-text-meta)" }}>
                                    Tracking # (optional)
                                  </span>
                                  <input
                                    value={moveTracking}
                                    onChange={(e) => setMoveTracking(e.target.value)}
                                    placeholder="UPS / FedEx tracking"
                                    className="block w-44 rounded-lg px-2.5 py-1.5 mono"
                                    style={FIELD_STYLE}
                                  />
                                </label>
                                <label className="space-y-1 flex-1 min-w-[160px]">
                                  <span style={{ color: "var(--spark-text-meta)" }}>
                                    Note
                                  </span>
                                  <input
                                    value={moveNote}
                                    onChange={(e) => setMoveNote(e.target.value)}
                                    placeholder="e.g. Pallet #4 delivered to unit 218"
                                    className="block w-full rounded-lg px-2.5 py-1.5"
                                    style={FIELD_STYLE}
                                  />
                                </label>
                                <button
                                  type="button"
                                  disabled={savingMove}
                                  onClick={() => handleRecordMovement(item.uuid)}
                                  className="rounded-lg px-3.5 py-1.5 font-semibold cursor-pointer"
                                  style={{
                                    background: "var(--spark-lime)",
                                    color: "var(--spark-on-accent)",
                                  }}
                                >
                                  {savingMove ? "Logging…" : "Record"}
                                </button>
                              </div>
                            </td>
                          </tr>
                        ) : null}
                      </React.Fragment>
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
                    <td className="p-3 whitespace-nowrap">
                      Filtered totals ({stockTotals.marketCount}{" "}
                      {stockTotals.marketCount === 1 ? "market" : "markets"})
                    </td>
                    <td
                      className="p-3 tab-num font-normal"
                      style={{ color: "var(--spark-text-meta)" }}
                    >
                      {stockTotals.rowCount} SKU
                      {stockTotals.rowCount === 1 ? "" : "s"}
                    </td>
                    <td className="p-3 text-right tab-num">
                      {stockTotals.totalOnHand.toLocaleString()}
                    </td>
                    <td className="p-3 text-right tab-num">
                      {stockTotals.totalUpcomingDemos.toLocaleString()} demos
                    </td>
                    <td className="p-3 text-right tab-num">
                      {stockTotals.totalEstimatedNeeded != null
                        ? `${stockTotals.totalEstimatedNeeded.toFixed(1)} cases`
                        : "—"}
                    </td>
                    <td className="p-3 tab-num">
                      {stockTotals.medianWeeksOfSupply != null
                        ? `${stockTotals.medianWeeksOfSupply}w med`
                        : "—"}
                    </td>
                    <td
                      className="p-3 text-[11px] font-normal"
                      style={{ color: "var(--spark-text-meta)" }}
                    >
                      {stockTotals.lowStockCount > 0
                        ? `${stockTotals.lowStockCount} low`
                        : "All healthy"}
                    </td>
                    {ws.canManage ? <td className="p-3" /> : null}
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </div>
      ) : null}

      {/* TAB 2: DEMO KIT CUSTODY */}
      {tab === "kits" ? (
        <div className="space-y-4">
          {showAddKit && ws.canManage ? (
            <form onSubmit={handleCreateKit} className="spark-card p-5 space-y-4">
              <h2 className="text-sm font-bold">Register Reusable Demo Kit</h2>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                <label className="space-y-1">
                  <span style={{ color: "var(--spark-text-meta)" }}>Kit Name *</span>
                  <input
                    required
                    value={kitName}
                    onChange={(e) => setKitName(e.target.value)}
                    placeholder="Folding Table + Cooler + Branded Canopy"
                    className="w-full rounded-lg px-3 py-2"
                    style={FIELD_STYLE}
                  />
                </label>
                <label className="space-y-1">
                  <span style={{ color: "var(--spark-text-meta)" }}>
                    Kit Code (auto if blank)
                  </span>
                  <input
                    value={kitCode}
                    onChange={(e) => setKitCode(e.target.value)}
                    placeholder="LD-ATX-01"
                    className="w-full rounded-lg px-3 py-2 mono"
                    style={FIELD_STYLE}
                  />
                </label>
                <label className="space-y-1">
                  <span style={{ color: "var(--spark-text-meta)" }}>Market</span>
                  <input
                    value={kitMarket}
                    onChange={(e) => setKitMarket(e.target.value)}
                    placeholder="Austin, TX"
                    className="w-full rounded-lg px-3 py-2"
                    style={FIELD_STYLE}
                  />
                </label>
                <label className="space-y-1">
                  <span style={{ color: "var(--spark-text-meta)" }}>Custody Status</span>
                  <select
                    value={kitStatus}
                    onChange={(e) => setKitStatus(e.target.value)}
                    className="w-full rounded-lg px-3 py-2"
                    style={FIELD_STYLE}
                  >
                    <option value="in_storage">In Storage</option>
                    <option value="shipped">Shipped to BA</option>
                    <option value="with_ba">Held by BA</option>
                    <option value="return_requested">Return Requested</option>
                  </select>
                </label>
                <div className="space-y-1">
                  <span style={{ color: "var(--spark-text-meta)" }}>
                    Assigned Ambassador
                  </span>
                  <AmbassadorOptions value={kitBaId} onChange={setKitBaId} />
                </div>
                <label className="space-y-1">
                  <span style={{ color: "var(--spark-text-meta)" }}>
                    Carrier Tracking #
                  </span>
                  <input
                    value={kitTracking}
                    onChange={(e) => setKitTracking(e.target.value)}
                    placeholder="1Z... or FedEx #"
                    className="w-full rounded-lg px-3 py-2 mono"
                    style={FIELD_STYLE}
                  />
                </label>
                <label className="space-y-1 md:col-span-2">
                  <span style={{ color: "var(--spark-text-meta)" }}>Kit Contents</span>
                  <input
                    value={kitContents}
                    onChange={(e) => setKitContents(e.target.value)}
                    placeholder="1x 4ft table, 1x branded tablecloth, 1x rolling cooler, 2x shirts, easel signage"
                    className="w-full rounded-lg px-3 py-2"
                    style={FIELD_STYLE}
                  />
                </label>
                <label className="space-y-1">
                  <span style={{ color: "var(--spark-text-meta)" }}>Return Due Date</span>
                  <input
                    type="date"
                    value={kitReturnDue}
                    onChange={(e) => setKitReturnDue(e.target.value)}
                    className="w-full rounded-lg px-3 py-2"
                    style={FIELD_STYLE}
                  />
                </label>
              </div>
              <label className="block space-y-1 text-xs">
                <span style={{ color: "var(--spark-text-meta)" }}>Notes</span>
                <input
                  value={kitNotes}
                  onChange={(e) => setKitNotes(e.target.value)}
                  placeholder="Condition notes, handoff instructions"
                  className="w-full rounded-lg px-3 py-2"
                  style={FIELD_STYLE}
                />
              </label>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddKit(false)}
                  className="rounded-lg px-3 py-2 text-xs font-semibold cursor-pointer"
                  style={FIELD_STYLE}
                >
                  Cancel
                </button>
                <SparkPrimaryButton type="submit" disabled={savingKit}>
                  {savingKit ? "Saving…" : "Save Demo Kit"}
                </SparkPrimaryButton>
              </div>
            </form>
          ) : null}

          {ws.kits.length === 0 ? (
            <SparkEmptyState
              illustration="inventory"
              title="No demo kits registered yet"
              body="Track tables, coolers, canopies, shirts, and POSM signage held by Brand Ambassadors — Smart BA Match automatically prioritizes BAs who already hold this brand's kit."
            />
          ) : (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter demo kits by custody status">
                  {(
                    [
                      { id: "all", label: "All kits", count: kitFilterCounts.all, activeClass: "chip-lime" },
                      { id: "with_ba", label: "Held by BA", count: kitFilterCounts.with_ba, activeClass: "chip-lime" },
                      { id: "overdue", label: "Overdue return", count: kitFilterCounts.overdue, activeClass: "chip-orange" },
                      { id: "return_requested", label: "Return requested", count: kitFilterCounts.return_requested, activeClass: "chip-orange" },
                      { id: "in_storage", label: "In storage", count: kitFilterCounts.in_storage, activeClass: "chip-lime" },
                    ] as ReadonlyArray<{
                      id: DemoKitQuickFilter;
                      label: string;
                      count: number;
                      activeClass: string;
                    }>
                  ).map((pill) => {
                    const active = kitFilter === pill.id;
                    const highlightOverdue =
                      pill.id === "overdue" && overdueKitCount > 0;
                    return (
                      <button
                        key={pill.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setKitFilter(pill.id)}
                        className={`chip chip-sm tab-num cursor-pointer ${
                          active
                            ? pill.activeClass
                            : highlightOverdue
                              ? "chip-orange"
                              : "chip-muted"
                        }`}
                      >
                        {pill.label} ({pill.count})
                      </button>
                    );
                  })}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    data-testid="admin-inventory-copy-kit-chase-btn"
                    onClick={async () => {
                      const brief = formatOverdueKitChaseBrief({
                        brandName: ws.tenantName,
                        kits: kitsWithOverdue,
                      });
                      try {
                        await navigator.clipboard.writeText(brief);
                        setBanner({
                          ok: true,
                          text:
                            overdueKitCount > 0
                              ? `Overdue kit chase list copied (${overdueKitCount}).`
                              : "Kit status summary copied (zero overdue).",
                        });
                      } catch {
                        setBanner({
                          ok: false,
                          text: "Couldn't copy overdue kit chase list.",
                        });
                      }
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-semibold cursor-pointer"
                    style={FIELD_STYLE}
                    title="Copy a plain-text list of overdue demo kits with custodian phone and due dates"
                  >
                    <Copy size={12} aria-hidden="true" />
                    Copy Overdue Chase List
                  </button>
                  <button
                    type="button"
                    data-testid="admin-inventory-export-kits-csv"
                    disabled={visibleKits.length === 0}
                    onClick={() => {
                      const csv = buildDemoKitsCsv(visibleKits);
                      downloadCsvFile(
                        sanitizeCsvFilename(ws.tenantName, "demo-kits"),
                        csv,
                      );
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-semibold cursor-pointer disabled:opacity-45"
                    style={FIELD_STYLE}
                  >
                    <Download size={12} aria-hidden="true" />
                    Export Kits CSV
                  </button>
                </div>
              </div>
              {visibleKits.length === 0 ? (
                <SparkEmptyState
                  illustration="inventory"
                  title="No demo kits match these filters"
                  body="Reset your search or status filter to view all registered demo kits."
                  action={
                    <button
                      type="button"
                      onClick={() => {
                        setSearchQuery("");
                        setKitFilter("all");
                      }}
                      className="rounded-xl px-4 py-2 text-xs font-semibold cursor-pointer"
                      style={FIELD_STYLE}
                    >
                      Reset filters
                    </button>
                  }
                />
              ) : (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {visibleKits.map(({ kit, overdueDays }) => {
                const badge = kitStatusMeta(kit.status);
                const isNudgingThis = nudgingKit && nudgingKitUuid === kit.uuid;
                return (
                  <div
                    key={kit.uuid}
                    className="spark-card p-5 space-y-3 flex flex-col justify-between"
                    style={
                      overdueDays > 0
                        ? { border: "1px solid rgba(239, 90, 42, 0.45)" }
                        : undefined
                    }
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="mono text-xs font-bold px-2 py-0.5 rounded bg-[var(--spark-surface-2)]">
                              {kit.kitCode}
                            </span>
                            <span className={badge.className}>{badge.label}</span>
                            {overdueDays > 0 ? (
                              <span className="chip chip-sm chip-orange tab-num">
                                <AlertTriangle size={11} /> Overdue {overdueDays}d
                              </span>
                            ) : null}
                          </div>
                          <h3 className="text-sm font-bold mt-1.5">
                            {kit.kitName}
                          </h3>
                        </div>
                        {ws.canManage ? (
                          <div className="inline-flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              title="Edit demo kit"
                              aria-label={`Edit ${kit.kitCode} ${kit.kitName}`}
                              onClick={() => openEditKit(kit)}
                              className="rounded-lg p-1.5 cursor-pointer"
                              style={FIELD_STYLE}
                            >
                              <Pencil size={12} />
                            </button>
                            <button
                              type="button"
                              title="Delete kit"
                              aria-label={`Delete ${kit.kitCode} ${kit.kitName}`}
                              onClick={() =>
                                setDeletePrompt({
                                  kind: "kit",
                                  uuid: kit.uuid,
                                  label: `${kit.kitCode} · ${kit.kitName}`,
                                })
                              }
                              className="rounded-lg p-1.5 cursor-pointer"
                              style={FIELD_STYLE}
                            >
                              <Trash2 size={12} />
                            </button>
                          </div>
                        ) : null}
                      </div>

                      {kit.contents ? (
                        <p
                          className="text-xs"
                          style={{ color: "var(--spark-text-secondary)" }}
                        >
                          {kit.contents}
                        </p>
                      ) : null}

                      <div
                        className="flex flex-wrap gap-x-4 gap-y-1 text-xs"
                        style={{ color: "var(--spark-text-meta)" }}
                      >
                        {kit.market ? <span>Market: {kit.market}</span> : null}
                        {kit.ambassadorName ? (
                          <span style={{ color: "var(--spark-text)" }}>
                            Custodian: <strong>{kit.ambassadorName}</strong>
                            {kit.ambassadorPhone ? ` (${kit.ambassadorPhone})` : ""}
                          </span>
                        ) : (
                          <span>Custodian: Storage Hub</span>
                        )}
                        {kit.returnDueAt ? (
                          <span style={{ color: "var(--spark-warn-badge-ink)" }}>
                            Return due: {kit.returnDueAt}
                          </span>
                        ) : null}
                      </div>

                      {kit.trackingNumber ? (
                        <div className="flex items-center gap-2 text-xs">
                          <Truck size={13} />
                          <span className="mono">{kit.trackingNumber}</span>
                          {kit.trackingUrl ? (
                            <a
                              href={kit.trackingUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 underline font-semibold"
                            >
                              Track {kit.carrier || "shipment"}{" "}
                              <ExternalLink size={11} />
                            </a>
                          ) : null}
                        </div>
                      ) : null}
                    </div>

                    {ws.canManage ? (
                      <div
                        className="flex flex-wrap gap-2 pt-3"
                        style={{ borderTop: "1px solid var(--spark-border)" }}
                      >
                        {kit.status === "shipped" ? (
                          <button
                            type="button"
                            disabled={savingCustody}
                            onClick={() => updateKitStatus(kit.uuid, "with_ba")}
                            className="rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer"
                            style={{
                              background: "var(--spark-lime)",
                              color: "var(--spark-on-accent)",
                            }}
                          >
                            Confirm BA received
                          </button>
                        ) : null}
                        {kit.status === "with_ba" ? (
                          <button
                            type="button"
                            disabled={savingCustody}
                            onClick={() =>
                              updateKitStatus(kit.uuid, "return_requested")
                            }
                            className="inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer"
                            style={FIELD_STYLE}
                          >
                            <RotateCcw size={12} /> Request return (emails/texts BA)
                          </button>
                        ) : null}
                        {overdueDays > 0 && kit.ambassadorName ? (
                          <button
                            type="button"
                            disabled={isNudgingThis}
                            onClick={() => handleNudgeOverdueKit(kit.uuid)}
                            className="inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer disabled:opacity-50"
                            style={{
                              background: "var(--spark-orange)",
                              color: "#ffffff",
                            }}
                          >
                            <BellRing size={12} />
                            {isNudgingThis ? "Nudging…" : "Nudge BA"}
                          </button>
                        ) : null}
                        {kit.status !== "in_storage" ? (
                          <button
                            type="button"
                            disabled={savingCustody}
                            onClick={() => updateKitStatus(kit.uuid, "in_storage")}
                            className="rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer"
                            style={FIELD_STYLE}
                          >
                            Check back into storage
                          </button>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                );
              })}
              </div>
              )}
            </div>
          )}
        </div>
      ) : null}

      {/* TAB 3: MOVEMENT LEDGER */}
      {tab === "movements" ? (
        ws.recentMovements.length === 0 ? (
          <SparkEmptyState
            illustration="inventory"
            title="No movements logged yet"
            body="Inbound shipments, recap auto-decrements, and manual balance adjustments appear here automatically."
          />
        ) : visibleMovements.length === 0 ? (
          <SparkEmptyState
            illustration="inventory"
            title="No movements match your search"
            body="Clear your search to inspect the full inventory movement ledger."
            action={
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className="rounded-xl px-4 py-2 text-xs font-semibold cursor-pointer"
                style={FIELD_STYLE}
              >
                Clear search
              </button>
            }
          />
        ) : (
          <div className="space-y-3">
            <div className="flex items-center justify-end">
              <button
                type="button"
                data-testid="admin-inventory-export-movements-csv"
                onClick={() => {
                  const csv = buildInventoryMovementsCsv(visibleMovements);
                  downloadCsvFile(
                    sanitizeCsvFilename(ws.tenantName, "inventory-movements"),
                    csv,
                  );
                }}
                className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer"
                style={FIELD_STYLE}
              >
                <Download size={12} aria-hidden="true" />
                Export Movements CSV
              </button>
            </div>
            <div className="spark-card overflow-x-auto max-h-[68vh] overflow-y-auto">
            <table className="w-full text-xs">
              <thead className="spark-sticky-thead">
                <tr
                  className="text-[11px]"
                  style={{
                    color: "var(--spark-text-meta)",
                    borderBottom: "1px solid var(--spark-border)",
                  }}
                >
                  <th className="text-left p-3 font-semibold">When</th>
                  <th className="text-left p-3 font-semibold">Market & SKU</th>
                  <th className="text-left p-3 font-semibold">Type</th>
                  <th className="text-right p-3 font-semibold">Change</th>
                  <th className="text-right p-3 font-semibold">Balance</th>
                  <th className="text-left p-3 font-semibold">Details</th>
                </tr>
              </thead>
              <tbody>
                {visibleMovements.map((m) => (
                  <tr
                    key={m.uuid}
                    style={{ borderBottom: "1px solid var(--spark-border)" }}
                  >
                    <td className="p-3 tab-num whitespace-nowrap">
                      {m.createdAt.slice(0, 16).replace("T", " ")}
                    </td>
                    <td className="p-3">
                      <span className="font-semibold">{m.skuLabel}</span>
                      <span
                        className="block text-[11px]"
                        style={{ color: "var(--spark-text-meta)" }}
                      >
                        {m.market}
                      </span>
                    </td>
                    <td className="p-3">{movementLabel(m.movementType)}</td>
                    <td className="p-3 text-right font-bold tab-num">
                      <span
                        className="inline-flex items-center gap-0.5"
                        style={{
                          color:
                            m.quantityDelta > 0
                              ? "var(--spark-ok-ink)"
                              : "var(--spark-warn-ink)",
                        }}
                      >
                        {m.quantityDelta > 0 ? (
                          <ArrowDownLeft size={12} />
                        ) : (
                          <ArrowUpRight size={12} />
                        )}
                        {m.quantityDelta > 0 ? `+${m.quantityDelta}` : m.quantityDelta}
                      </span>
                    </td>
                    <td className="p-3 text-right tab-num">{m.quantityAfter}</td>
                    <td className="p-3">
                      <span>{m.note || m.eventName || "—"}</span>
                      {m.trackingNumber ? (
                        <span className="ml-2 mono text-[11px]">
                          {m.trackingUrl ? (
                            <a
                              href={m.trackingUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="underline"
                            >
                              {m.trackingNumber}
                            </a>
                          ) : (
                            m.trackingNumber
                          )}
                        </span>
                      ) : null}
                      {m.actorName ? (
                        <span
                          className="block text-[11px]"
                          style={{ color: "var(--spark-text-meta)" }}
                        >
                          By {m.actorName}
                        </span>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </div>
        )
      ) : null}

      {/* Edit Stock Item Drawer */}
      <SparkSheet
        open={editingStock !== null}
        onOpenChange={(open) => {
          if (!open && !savingStock) setEditingStock(null);
        }}
        side="right"
        title={editingStock ? `Edit ${editingStock.skuLabel}` : "Edit Stock Item"}
        eyebrow="Sample Stock"
        dismissDisabled={savingStock}
        footer={
          <div className="flex justify-end gap-2">
            <button
              type="button"
              disabled={savingStock}
              onClick={() => setEditingStock(null)}
              className="rounded-lg px-3.5 py-2 text-xs font-semibold cursor-pointer"
              style={FIELD_STYLE}
            >
              Cancel
            </button>
            <SparkPrimaryButton
              type="submit"
              form="edit-stock-form"
              disabled={savingStock}
            >
              {savingStock ? "Saving…" : "Save Changes"}
            </SparkPrimaryButton>
          </div>
        }
      >
        <form
          id="edit-stock-form"
          onSubmit={handleSaveEditStock}
          className="space-y-3 text-xs"
        >
          <label className="block space-y-1">
            <span style={{ color: "var(--spark-text-meta)" }}>Market *</span>
            <input
              required
              value={editStockMarket}
              onChange={(e) => setEditStockMarket(e.target.value)}
              className="w-full rounded-lg px-3 py-2"
              style={FIELD_STYLE}
            />
          </label>
          <label className="block space-y-1">
            <span style={{ color: "var(--spark-text-meta)" }}>SKU / Item Label *</span>
            <input
              required
              value={editStockSku}
              onChange={(e) => setEditStockSku(e.target.value)}
              className="w-full rounded-lg px-3 py-2"
              style={FIELD_STYLE}
            />
          </label>
          <label className="block space-y-1">
            <span style={{ color: "var(--spark-text-meta)" }}>Storage Unit Address</span>
            <input
              value={editStockAddr}
              onChange={(e) => setEditStockAddr(e.target.value)}
              className="w-full rounded-lg px-3 py-2"
              style={FIELD_STYLE}
            />
          </label>
          <label className="block space-y-1">
            <span style={{ color: "var(--spark-text-meta)" }}>Unit Type</span>
            <select
              value={editStockUnitType}
              onChange={(e) => setEditStockUnitType(e.target.value)}
              className="w-full rounded-lg px-3 py-2"
              style={FIELD_STYLE}
            >
              <option value="cases">Cases</option>
              <option value="units">Units / Cans</option>
              <option value="bottles">Bottles</option>
              <option value="kits">Sample Kits</option>
            </select>
          </label>
          <div className="grid grid-cols-3 gap-2">
            <label className="space-y-1">
              <span style={{ color: "var(--spark-text-meta)" }}>On Hand</span>
              <input
                type="number"
                value={editStockQty}
                onChange={(e) => setEditStockQty(e.target.value)}
                className="w-full rounded-lg px-2.5 py-2 tab-num"
                style={FIELD_STYLE}
              />
            </label>
            <label className="space-y-1">
              <span style={{ color: "var(--spark-text-meta)" }}>Units/Case</span>
              <input
                type="number"
                min={1}
                value={editStockUpc}
                onChange={(e) => setEditStockUpc(e.target.value)}
                className="w-full rounded-lg px-2.5 py-2 tab-num"
                style={FIELD_STYLE}
              />
            </label>
            <label className="space-y-1">
              <span style={{ color: "var(--spark-text-meta)" }}>Low Alert</span>
              <input
                type="number"
                min={0}
                value={editStockThreshold}
                onChange={(e) => setEditStockThreshold(e.target.value)}
                className="w-full rounded-lg px-2.5 py-2 tab-num"
                style={FIELD_STYLE}
              />
            </label>
          </div>
          <label className="block space-y-1">
            <span style={{ color: "var(--spark-text-meta)" }}>Notes</span>
            <input
              value={editStockNotes}
              onChange={(e) => setEditStockNotes(e.target.value)}
              placeholder="Unit # / access gate notes"
              className="w-full rounded-lg px-3 py-2"
              style={FIELD_STYLE}
            />
          </label>
        </form>
      </SparkSheet>

      {/* Edit Demo Kit Drawer */}
      <SparkSheet
        open={editingKit !== null}
        onOpenChange={(open) => {
          if (!open && !savingKit) setEditingKit(null);
        }}
        side="right"
        title={editingKit ? `Edit ${editingKit.kitCode}` : "Edit Demo Kit"}
        eyebrow="Demo Kit Custody"
        dismissDisabled={savingKit}
        footer={
          <div className="flex justify-end gap-2">
            <button
              type="button"
              disabled={savingKit}
              onClick={() => setEditingKit(null)}
              className="rounded-lg px-3.5 py-2 text-xs font-semibold cursor-pointer"
              style={FIELD_STYLE}
            >
              Cancel
            </button>
            <SparkPrimaryButton
              type="submit"
              form="edit-kit-form"
              disabled={savingKit}
            >
              {savingKit ? "Saving…" : "Save Changes"}
            </SparkPrimaryButton>
          </div>
        }
      >
        <form
          id="edit-kit-form"
          onSubmit={handleSaveEditKit}
          className="space-y-3 text-xs"
        >
          <label className="block space-y-1">
            <span style={{ color: "var(--spark-text-meta)" }}>Kit Name *</span>
            <input
              required
              value={editKitName}
              onChange={(e) => setEditKitName(e.target.value)}
              className="w-full rounded-lg px-3 py-2"
              style={FIELD_STYLE}
            />
          </label>
          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-1">
              <span style={{ color: "var(--spark-text-meta)" }}>Kit Code</span>
              <input
                value={editKitCode}
                onChange={(e) => setEditKitCode(e.target.value)}
                className="w-full rounded-lg px-3 py-2 mono"
                style={FIELD_STYLE}
              />
            </label>
            <label className="space-y-1">
              <span style={{ color: "var(--spark-text-meta)" }}>Market</span>
              <input
                value={editKitMarket}
                onChange={(e) => setEditKitMarket(e.target.value)}
                className="w-full rounded-lg px-3 py-2"
                style={FIELD_STYLE}
              />
            </label>
          </div>
          <label className="block space-y-1">
            <span style={{ color: "var(--spark-text-meta)" }}>Custody Status</span>
            <select
              value={editKitStatus}
              onChange={(e) => setEditKitStatus(e.target.value)}
              className="w-full rounded-lg px-3 py-2"
              style={FIELD_STYLE}
            >
              <option value="in_storage">In Storage</option>
              <option value="shipped">Shipped to BA</option>
              <option value="with_ba">Held by BA</option>
              <option value="return_requested">Return Requested</option>
              <option value="retired">Retired</option>
            </select>
          </label>
          <div className="space-y-1">
            <span style={{ color: "var(--spark-text-meta)" }}>Assigned Ambassador</span>
            {editingKit ? (
              <AmbassadorOptions
                value={editKitBaId}
                onChange={setEditKitBaId}
                selectedFallbackLabel={editingKit.ambassadorName}
              />
            ) : null}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-1">
              <span style={{ color: "var(--spark-text-meta)" }}>Carrier Tracking #</span>
              <input
                value={editKitTracking}
                onChange={(e) => setEditKitTracking(e.target.value)}
                className="w-full rounded-lg px-3 py-2 mono"
                style={FIELD_STYLE}
              />
            </label>
            <label className="space-y-1">
              <span style={{ color: "var(--spark-text-meta)" }}>Return Due Date</span>
              <input
                type="date"
                value={editKitReturnDue}
                onChange={(e) => setEditKitReturnDue(e.target.value)}
                onClick={(e) => {
                  try {
                    e.currentTarget.showPicker?.();
                  } catch {
                    /* ignore */
                  }
                }}
                className="w-full rounded-lg px-3 py-2"
                style={FIELD_STYLE}
              />
            </label>
          </div>
          <label className="block space-y-1">
            <span style={{ color: "var(--spark-text-meta)" }}>Kit Contents</span>
            <input
              value={editKitContents}
              onChange={(e) => setEditKitContents(e.target.value)}
              className="w-full rounded-lg px-3 py-2"
              style={FIELD_STYLE}
            />
          </label>
          <label className="block space-y-1">
            <span style={{ color: "var(--spark-text-meta)" }}>Notes</span>
            <input
              value={editKitNotes}
              onChange={(e) => setEditKitNotes(e.target.value)}
              className="w-full rounded-lg px-3 py-2"
              style={FIELD_STYLE}
            />
          </label>
        </form>
      </SparkSheet>

      {restockItem ? (
        <Suspense fallback={null}>
          <LazyRequestRestockSheet
            item={restockItem}
            tenantId={tenantId}
            onClose={() => setRestockItem(null)}
            onSuccess={(msg) => {
              setBanner({ ok: true, text: msg });
              refresh();
            }}
          />
        </Suspense>
      ) : null}

      {/* Delete confirmation guardrail */}
      {deletePrompt ? (
        <Suspense fallback={null}>
          <LazySparkConfirm
            tone="danger"
            kicker="Delete"
            title={
              deletePrompt.kind === "stock"
                ? "Delete stock item?"
                : "Delete demo kit?"
            }
            body={
              deletePrompt.kind === "stock"
                ? `This permanently removes ${deletePrompt.label} from market storage tracking.`
                : `This permanently removes demo kit ${deletePrompt.label} from custody tracking.`
            }
            confirmLabel={
              deletePrompt.kind === "stock" ? "Delete stock item" : "Delete demo kit"
            }
            busy={deletingStock || deletingKit}
            onConfirm={confirmDelete}
            onCancel={() => {
              if (!deletingStock && !deletingKit) setDeletePrompt(null);
            }}
          />
        </Suspense>
      ) : null}
    </div>
  );
};

export const SparkInventory: React.FC = () => {
  const tenantId = useAuthStore((s) => s.tenantId);

  return (
    <Layout>
      <div className="w-full max-w-[1600px] spark-scale">
        {!tenantId ? (
          <SparkEmptyState
            illustration="inventory"
            title="Select a brand workspace"
            body="Choose a brand in the workspace picker to view its market storage sample stock and demo kit custody."
          />
        ) : (
          <Suspense
            fallback={<PanelSkeleton label="Loading inventory workspace" />}
          >
            <InventoryBody key={tenantId} tenantId={String(tenantId)} />
          </Suspense>
        )}
      </div>
    </Layout>
  );
};

export default SparkInventory;
