/**
 * 3-mode slide-over drawer to add Retail Sampling, Event Activation,
 * Field Sampling, or Product Seeding / Case Drop stops directly onto a plan:
 *  1. Single stop — searchable Account Map autocomplete (auto-fills lat/lng) or manual entry
 *  2. Pick stores (bulk) — multi-select Account Map stores with weekly spread
 *  3. Paste list — CSV / Excel / Sheets paste with live preview
 */

import React, {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useMutation } from "react-relay/hooks";
import {
  CalendarRange,
  Check,
  ClipboardList,
  MapPin,
  Package,
  Search,
  Store,
  Users,
  X,
} from "lucide-react";
import SparkSheet from "@/shared/SparkSheet";
import SparkPrimaryButton from "@/shared/SparkPrimaryButton";
import SparkGhostButton from "@/shared/SparkGhostButton";
import ErrorBoundary from "@/components/ErrorBoundary";
import TimeSlotSelect from "@/components/inputs/TimeSlotSelect";
import { LeafTabs, type LeafTabOption } from "@/motion/LeafTabs";
import {
  useTenantProducts,
  type TenantProduct,
} from "@/hooks/useTenantProducts";
import { useAlertStore } from "@/store/alertStore";
import { AddPlanActivationMutation } from "@/api/mutations/AddPlanActivationMutation";
import { BulkAddPlanActivationsMutation } from "@/api/mutations/BulkAddPlanActivationsMutation";
import type { AddPlanActivationMutation as AddPlanActivationMutationType } from "@api/mutations/__generated__/AddPlanActivationMutation.graphql";
import type { BulkAddPlanActivationsMutation as BulkAddPlanActivationsMutationType } from "@api/mutations/__generated__/BulkAddPlanActivationsMutation.graphql";
import {
  PLAN_CHANNELS,
  PLAN_CHANNEL_ORDER,
  isPlanChannelKey,
  parseBulkStopsInput,
  type PlanChannelKey,
} from "./planChannels";
import {
  buildAdditionalTeamDetailsFromStaffing,
  type PlanStaffingSpec,
} from "./planFormTypes";
import {
  usePlanAccountStores,
  type PlanAccountStore,
} from "./usePlanAccountStores";

export interface AddPlanActivationSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  planId: string;
  planName: string;
  tenantId: string | null;
  planChannels?: readonly string[];
  planMarkets?: readonly string[];
  planStartDate?: string | null;
  planEndDate?: string | null;
  defaultDate?: string | null;
  defaultStateCode?: string | null;
  defaultStaffing?: PlanStaffingSpec | null;
  focusSkus?: readonly string[];
  onAdded: () => void;
}

type AddMode = "single" | "bulk_stores" | "paste";
type BulkDateMode = "same_date" | "spread_weekly";

const META = { color: "var(--spark-text-meta)" } as const;
const LABEL =
  "block text-[11px] font-semibold uppercase tracking-[0.06em] mb-1.5";

const CHANNEL_ICON: Record<PlanChannelKey, React.ReactNode> = {
  retail: <Store size={13} strokeWidth={2} />,
  event_activation: <CalendarRange size={13} strokeWidth={1.65} />,
  field_sampling: <Users size={13} strokeWidth={2} />,
  product_seeding: <Package size={13} strokeWidth={2} />,
};

function todayIso(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function addDaysIso(iso: string, days: number): string {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  if (!y || !m || !d) return iso;
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

function computeSpreadDates(
  count: number,
  startIso: string,
  endIso?: string | null,
): string[] {
  if (count <= 0) return [];
  const start = startIso.slice(0, 10) || todayIso();
  const startMs = Date.parse(`${start}T12:00:00Z`);
  const endMs = endIso ? Date.parse(`${endIso.slice(0, 10)}T12:00:00Z`) : NaN;
  const spanDays =
    Number.isFinite(startMs) && Number.isFinite(endMs) && endMs > startMs
      ? Math.max(7, Math.round((endMs - startMs) / 86_400_000))
      : 28;
  const numWeeks = Math.max(1, Math.min(12, Math.ceil(spanDays / 7)));
  return Array.from({ length: count }, (_, idx) => {
    const weekOffset = idx % numWeeks;
    return addDaysIso(start, weekOffset * 7);
  });
}

function samplePasteForChannel(channel: PlanChannelKey, fallbackDate: string): string {
  if (channel === "product_seeding") {
    return [
      "Recipient, Address, City, State, Date, Cases, POC",
      `Equinox South Lamar, 1100 S Lamar Blvd, Austin, TX, ${fallbackDate}, 4, Jordan (GM)`,
      `Whole Foods Regional Office, 550 Bowie St, Austin, TX, ${fallbackDate}, 6, Beverage Buyer`,
      `CorePower Yoga Domain, 11600 Century Oaks Ter, Austin, TX, ${fallbackDate}, 3, Front Desk`,
    ].join("\n");
  }
  return [
    "Venue, Address, City, State, Date, Cases, POC",
    `Whole Foods Market — Lamar, 525 N Lamar Blvd, Austin, TX, ${fallbackDate}, 2, Store Mgr`,
    `Central Market North, 4001 N Lamar Blvd, Austin, TX, ${fallbackDate}, 2, Beverage Lead`,
  ].join("\n");
}

function openNativeDatePicker(e: React.MouseEvent<HTMLInputElement>) {
  const input = e.currentTarget as HTMLInputElement & {
    showPicker?: () => void;
  };
  try {
    input.showPicker?.();
  } catch {
    // Ignore browsers that block or don't support showPicker()
  }
}

const StopCatalogProductsLoader: React.FC<{
  tenantId: string | null;
  onLoaded: (products: readonly TenantProduct[]) => void;
}> = ({ tenantId, onLoaded }) => {
  const products = useTenantProducts(tenantId);
  useEffect(() => {
    onLoaded(products);
  }, [products, onLoaded]);
  return null;
};

export const AddPlanActivationSheet: React.FC<AddPlanActivationSheetProps> = ({
  open,
  onOpenChange,
  planId,
  planName,
  tenantId,
  planChannels = [],
  planMarkets = [],
  planStartDate,
  planEndDate,
  defaultDate,
  defaultStateCode,
  defaultStaffing = null,
  focusSkus = [],
  onAdded,
}) => {
  const { showAlert } = useAlertStore();
  const [products, setProducts] = useState<readonly TenantProduct[]>([]);
  const { stores, loading: loadingStores } = usePlanAccountStores(
    tenantId,
    open,
  );

  const [commitAdd, addingSingle] = useMutation<AddPlanActivationMutationType>(
    AddPlanActivationMutation,
  );
  const [commitBulk, addingBulk] =
    useMutation<BulkAddPlanActivationsMutationType>(
      BulkAddPlanActivationsMutation,
    );
  const inFlight = addingSingle || addingBulk;

  const preferredChannel: PlanChannelKey = useMemo(() => {
    const firstValid = planChannels.find(isPlanChannelKey);
    return firstValid ?? "retail";
  }, [planChannels]);

  const [mode, setMode] = useState<AddMode>("single");
  const [channel, setChannel] = useState<PlanChannelKey>(preferredChannel);
  const [needsBas, setNeedsBas] = useState(
    preferredChannel !== "product_seeding",
  );

  // Single-stop fields
  const [storeSearch, setStoreSearch] = useState("");
  const [showStorePicker, setShowStorePicker] = useState(false);
  const [venueName, setVenueName] = useState("");
  const [address, setAddress] = useState("");
  const [city, setCity] = useState("");
  const [stateCode, setStateCode] = useState(defaultStateCode ?? "");
  const [pickedCoords, setPickedCoords] = useState<{
    lat: number;
    lng: number;
  } | null>(null);
  const [date, setDate] = useState(defaultDate || todayIso());
  const [startTime, setStartTime] = useState("12:00");
  const [endTime, setEndTime] = useState("16:00");
  const [casesToDrop, setCasesToDrop] = useState("2");
  const [baCount, setBaCount] = useState("1");
  const [loadInTime, setLoadInTime] = useState("");
  const [eventAssetsNeeded, setEventAssetsNeeded] = useState("");
  const [additionalTeamDetails, setAdditionalTeamDetails] = useState("");
  const [onsitePoc, setOnsitePoc] = useState("");
  const [selectedProductIds, setSelectedProductIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [notes, setNotes] = useState("");
  const [trackingNote, setTrackingNote] = useState("");

  // Bulk Account Map picker fields
  const [bulkSearch, setBulkSearch] = useState("");
  const [bulkStateFilter, setBulkStateFilter] = useState<string>("all");
  const [bulkSelectedKeys, setBulkSelectedKeys] = useState<Set<string>>(
    () => new Set(),
  );
  const [bulkDateMode, setBulkDateMode] =
    useState<BulkDateMode>("spread_weekly");
  const [bulkDate, setBulkDate] = useState(
    defaultDate || planStartDate?.slice(0, 10) || todayIso(),
  );

  // Paste list fields
  const [pasteText, setPasteText] = useState("");

  const wasOpenRef = useRef(false);
  const staffingTouchedRef = useRef(false);
  const seededFocusSkusRef = useRef(false);
  const focusSkusRef = useRef(focusSkus);
  focusSkusRef.current = focusSkus;

  // Hydrate sheet defaults ONLY on open transition (false -> true), never
  // wiping active user edits if parent props re-render while open.
  useEffect(() => {
    if (!open) {
      wasOpenRef.current = false;
      staffingTouchedRef.current = false;
      seededFocusSkusRef.current = false;
      setSelectedProductIds(new Set());
      return;
    }
    if (wasOpenRef.current) return;
    wasOpenRef.current = true;
    staffingTouchedRef.current = false;

    const baseDate =
      defaultDate || planStartDate?.slice(0, 10) || todayIso();
    const isFieldOrEvent =
      preferredChannel === "field_sampling" ||
      preferredChannel === "event_activation";
    const initialNeedsBas =
      defaultStaffing != null
        ? defaultStaffing.needsBas
        : preferredChannel !== "product_seeding";
    const initialBaNum =
      defaultStaffing?.basPerActivation ?? (isFieldOrEvent ? 2 : 1);

    setChannel(preferredChannel);
    setNeedsBas(initialNeedsBas);
    setBaCount(initialNeedsBas ? String(Math.max(1, initialBaNum)) : "0");
    setStartTime(
      defaultStaffing?.defaultStartTime || (isFieldOrEvent ? "11:00" : "12:00"),
    );
    setEndTime(
      defaultStaffing?.defaultEndTime || (isFieldOrEvent ? "15:00" : "16:00"),
    );
    setLoadInTime(defaultStaffing?.loadInTime || "");
    setEventAssetsNeeded(defaultStaffing?.assetsAndGear || "");
    setAdditionalTeamDetails(
      buildAdditionalTeamDetailsFromStaffing(defaultStaffing),
    );
    setDate(baseDate);
    setBulkDate(baseDate);
    setStateCode(defaultStateCode ?? "");
    setPickedCoords(null);
    setStoreSearch("");
    setShowStorePicker(false);
    setBulkSelectedKeys(new Set());
    setBulkSearch("");
    setBulkStateFilter("all");
    if (preferredChannel === "product_seeding" && !casesToDrop) {
      setCasesToDrop("2");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    open,
    preferredChannel,
    defaultDate,
    defaultStateCode,
    defaultStaffing,
    planStartDate,
  ]);

  const handleCatalogProductsLoaded = useCallback(
    (loaded: readonly TenantProduct[]) => {
      setProducts((prev) =>
        prev.length === loaded.length &&
        prev.every(
          (p, idx) => p.id === loaded[idx]?.id && p.name === loaded[idx]?.name,
        )
          ? prev
          : loaded,
      );
      if (seededFocusSkusRef.current || loaded.length === 0) return;
      seededFocusSkusRef.current = true;

      const skus = focusSkusRef.current;
      if (skus.length === 0) return;
      const focusLower = new Set(skus.map((s) => s.trim().toLowerCase()));
      const matched = loaded
        .filter((p) => focusLower.has(p.name.trim().toLowerCase()))
        .map((p) => p.id);
      if (matched.length > 0) {
        setSelectedProductIds(new Set(matched));
      }
    },
    [],
  );

  const meta = PLAN_CHANNELS[channel];
  const isSeeding = channel === "product_seeding";
  const isDropOnlyEffective = isSeeding && !needsBas;

  const modeOptions = useMemo<LeafTabOption<AddMode>[]>(
    () => [
      { key: "single", label: "Single stop" },
      {
        key: "bulk_stores",
        label:
          stores.length > 0
            ? `Pick stores (${stores.length})`
            : "Pick stores",
      },
      { key: "paste", label: "Paste list" },
    ],
    [stores.length],
  );

  const singleMatches = useMemo(() => {
    const q = storeSearch.trim().toLowerCase();
    if (!q) return stores.slice(0, 8);
    return stores
      .filter((s) =>
        `${s.name} ${s.retailerName} ${s.address} ${s.city} ${s.stateCode}`
          .toLowerCase()
          .includes(q),
      )
      .slice(0, 10);
  }, [storeSearch, stores]);

  const availableStates = useMemo(() => {
    const set = new Set<string>();
    for (const s of stores) {
      if (s.stateCode) set.add(s.stateCode);
    }
    const planMarketSet = new Set(
      planMarkets.map((m) => m.trim().toUpperCase()),
    );
    return Array.from(set).sort((a, b) => {
      const aIn = planMarketSet.has(a) ? 0 : 1;
      const bIn = planMarketSet.has(b) ? 0 : 1;
      return aIn - bIn || a.localeCompare(b);
    });
  }, [stores, planMarkets]);

  const filteredBulkStores = useMemo(() => {
    const q = bulkSearch.trim().toLowerCase();
    return stores.filter((s) => {
      if (bulkStateFilter !== "all" && s.stateCode !== bulkStateFilter) {
        return false;
      }
      if (!q) return true;
      return `${s.name} ${s.retailerName} ${s.address} ${s.city} ${s.stateCode}`
        .toLowerCase()
        .includes(q);
    });
  }, [stores, bulkSearch, bulkStateFilter]);

  const selectedBulkStores = useMemo(() => {
    const byKey = new Map(stores.map((s) => [s.key, s]));
    const list: PlanAccountStore[] = [];
    for (const key of bulkSelectedKeys) {
      const s = byKey.get(key);
      if (s) list.push(s);
    }
    return list;
  }, [stores, bulkSelectedKeys]);

  const bulkDatePlan = useMemo(() => {
    if (bulkDateMode === "same_date") {
      return selectedBulkStores.map(() => bulkDate || todayIso());
    }
    return computeSpreadDates(
      selectedBulkStores.length,
      planStartDate?.slice(0, 10) || bulkDate || todayIso(),
      planEndDate?.slice(0, 10) || null,
    );
  }, [bulkDateMode, bulkDate, selectedBulkStores, planStartDate, planEndDate]);

  const parsedPaste = useMemo(() => {
    const parsedCases = casesToDrop.trim() ? Number(casesToDrop.trim()) : null;
    const defaultCases =
      parsedCases !== null && Number.isFinite(parsedCases) && parsedCases > 0
        ? Math.round(parsedCases)
        : isSeeding
          ? 2
          : null;
    const defaultBa = !needsBas
      ? 0
      : Math.max(1, Math.round(Number(baCount.trim()) || 1));
    return parseBulkStopsInput(pasteText, {
      fallbackDate: bulkDate || todayIso(),
      defaultChannel: channel,
      defaultCases,
      defaultBaCount: defaultBa,
    });
  }, [
    pasteText,
    bulkDate,
    channel,
    casesToDrop,
    baCount,
    isSeeding,
    needsBas,
  ]);

  const toggleProduct = (id: string) => {
    setSelectedProductIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const applyAccountStore = (store: PlanAccountStore) => {
    setVenueName(store.name);
    setAddress(store.address);
    setCity(store.city);
    setStateCode(store.stateCode);
    setPickedCoords(
      store.lat !== null && store.lng !== null
        ? { lat: store.lat, lng: store.lng }
        : null,
    );
    setStoreSearch(store.name);
    setShowStorePicker(false);
  };

  const toggleBulkStore = (key: string) => {
    setBulkSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) {
        next.delete(key);
      } else {
        if (next.size >= 100) {
          showAlert("You can add up to 100 stops per batch.", "warning");
          return prev;
        }
        next.add(key);
      }
      return next;
    });
  };

  const resetSingle = () => {
    setVenueName("");
    setAddress("");
    setCity("");
    setOnsitePoc("");
    setNotes("");
    setTrackingNote("");
    setPickedCoords(null);
    setStoreSearch("");
  };

  const safeBatchCases = () => {
    const n = casesToDrop.trim() ? Number(casesToDrop.trim()) : null;
    return n !== null && Number.isFinite(n) && n > 0 ? Math.round(n) : null;
  };

  const safeBatchBa = () => {
    if (!needsBas) return 0;
    const n = baCount.trim() ? Math.round(Number(baCount.trim()) || 0) : 1;
    return Math.max(1, n);
  };

  const staffingPayloadFields = () => ({
    loadInTime: needsBas ? loadInTime.trim() || null : null,
    eventAssetsNeeded: needsBas ? eventAssetsNeeded.trim() || null : null,
    additionalTeamDetails: needsBas
      ? additionalTeamDetails.trim() || null
      : null,
  });

  const handleSubmitSingle = (e: React.FormEvent) => {
    e.preventDefault();
    if (!venueName.trim() || !address.trim() || !date) {
      showAlert("Venue/recipient, address, and date are required.", "warning");
      return;
    }
    const staffingFields = staffingPayloadFields();
    commitAdd({
      variables: {
        input: {
          activationPlanId: planId,
          channel,
          venueName: venueName.trim(),
          address: address.trim(),
          city: city.trim() || null,
          stateCode: stateCode.trim().toUpperCase().slice(0, 2) || null,
          date,
          startTime: isDropOnlyEffective ? "10:00" : startTime,
          endTime: isDropOnlyEffective ? "11:00" : endTime,
          casesToDrop: safeBatchCases(),
          baCount: safeBatchBa(),
          loadInTime: staffingFields.loadInTime,
          eventAssetsNeeded: staffingFields.eventAssetsNeeded,
          additionalTeamDetails: staffingFields.additionalTeamDetails,
          onsitePoc: onsitePoc.trim() || null,
          productIds: Array.from(selectedProductIds),
          notes: notes.trim() || null,
          trackingNote: isSeeding ? trackingNote.trim() || null : null,
          lat: pickedCoords?.lat ?? null,
          lng: pickedCoords?.lng ?? null,
        },
      },
      onCompleted: (resp) => {
        const res = resp.addPlanActivation;
        if (!res?.success) {
          showAlert(res?.message || "Could not add stop.", "error");
          return;
        }
        showAlert(res.message || "Added to plan.", "success");
        resetSingle();
        onAdded();
        onOpenChange(false);
      },
      onError: (err) => {
        showAlert(err.message || "Could not add stop.", "error");
      },
    });
  };

  const handleSubmitBulkStores = (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedBulkStores.length === 0) {
      showAlert("Select at least one store to add.", "warning");
      return;
    }
    const casesVal = safeBatchCases();
    const baVal = safeBatchBa();
    const staffingFields = staffingPayloadFields();
    const productIds = Array.from(selectedProductIds);

    commitBulk({
      variables: {
        input: {
          activationPlanId: planId,
          stops: selectedBulkStores.map((store, idx) => ({
            channel,
            venueName: store.name,
            address: store.address || store.name,
            city: store.city || null,
            stateCode: store.stateCode || null,
            date: bulkDatePlan[idx] || bulkDate || todayIso(),
            startTime: isDropOnlyEffective ? "10:00" : startTime,
            endTime: isDropOnlyEffective ? "11:00" : endTime,
            casesToDrop: casesVal,
            baCount: baVal,
            loadInTime: staffingFields.loadInTime,
            eventAssetsNeeded: staffingFields.eventAssetsNeeded,
            additionalTeamDetails: staffingFields.additionalTeamDetails,
            onsitePoc: onsitePoc.trim() || null,
            productIds,
            notes: notes.trim() || null,
            lat: store.lat,
            lng: store.lng,
          })),
        },
      },
      onCompleted: (resp) => {
        const res = resp.bulkAddPlanActivations;
        if (!res?.success) {
          showAlert(res?.message || "Could not add selected stores.", "error");
          return;
        }
        showAlert(
          res.message || `Added ${res.createdCount} stops to plan.`,
          "success",
        );
        setBulkSelectedKeys(new Set());
        onAdded();
        onOpenChange(false);
      },
      onError: (err) => {
        showAlert(err.message || "Could not add selected stores.", "error");
      },
    });
  };

  const handleSubmitPaste = (e: React.FormEvent) => {
    e.preventDefault();
    if (parsedPaste.rows.length === 0) {
      showAlert(
        "Paste at least one line with Venue and Address separated by commas or tabs.",
        "warning",
      );
      return;
    }
    if (parsedPaste.rows.length > 100) {
      showAlert("Paste up to 100 rows at a time.", "warning");
      return;
    }
    const productIds = Array.from(selectedProductIds);
    const staffingFields = staffingPayloadFields();
    commitBulk({
      variables: {
        input: {
          activationPlanId: planId,
          stops: parsedPaste.rows.map((row) => ({
            channel: row.channel,
            venueName: row.venueName,
            address: row.address,
            city: row.city || null,
            stateCode: row.stateCode || null,
            date: row.date,
            startTime: isDropOnlyEffective ? "10:00" : startTime,
            endTime: isDropOnlyEffective ? "11:00" : endTime,
            casesToDrop: row.casesToDrop,
            baCount: row.baCount,
            loadInTime: staffingFields.loadInTime,
            eventAssetsNeeded: staffingFields.eventAssetsNeeded,
            additionalTeamDetails: staffingFields.additionalTeamDetails,
            onsitePoc: row.onsitePoc || null,
            productIds,
            notes: notes.trim() || null,
            lat: null,
            lng: null,
          })),
        },
      },
      onCompleted: (resp) => {
        const res = resp.bulkAddPlanActivations;
        if (!res?.success) {
          showAlert(res?.message || "Could not import pasted stops.", "error");
          return;
        }
        showAlert(
          res.message || `Added ${res.createdCount} stops to plan.`,
          "success",
        );
        setPasteText("");
        onAdded();
        onOpenChange(false);
      },
      onError: (err) => {
        showAlert(err.message || "Could not import pasted stops.", "error");
      },
    });
  };

  const formId =
    mode === "single"
      ? "plan-add-single-form"
      : mode === "bulk_stores"
        ? "plan-add-bulk-form"
        : "plan-add-paste-form";

  const submitLabel = (() => {
    if (inFlight) return "Adding…";
    if (mode === "single") {
      return isSeeding
        ? "Add case drop"
        : `Add ${meta.shortLabel.toLowerCase()} stop`;
    }
    if (mode === "bulk_stores") {
      const n = selectedBulkStores.length;
      return n > 0
        ? `Add ${n} ${isSeeding ? "case drop" : "stop"}${n === 1 ? "" : "s"}`
        : "Select stores above";
    }
    const n = parsedPaste.rows.length;
    return n > 0
      ? `Import ${n} ${isSeeding ? "drop" : "stop"}${n === 1 ? "" : "s"}`
      : "Paste rows to import";
  })();

  const submitDisabled =
    inFlight ||
    (mode === "bulk_stores" && selectedBulkStores.length === 0) ||
    (mode === "paste" && parsedPaste.rows.length === 0);

  return (
    <SparkSheet
      open={open}
      onOpenChange={(next) => {
        if (!inFlight) onOpenChange(next);
      }}
      dismissDisabled={inFlight}
      side="right"
      size="lg"
      eyebrow={`Campaign plan · ${planName}`}
      title="Add stops & case drops"
      footer={
        <div className="flex items-center justify-between gap-3">
          <span className="text-xs" style={META}>
            {isDropOnlyEffective
              ? "Drop-only · tracks Approved → Shipped → Delivered"
              : !needsBas
                ? `${meta.label} · client / RMM-run (no Ignite BAs)`
                : `${meta.label} · requests ${safeBatchBa()} Ignite BA${safeBatchBa() === 1 ? "" : "s"}`}
          </span>
          <div className="flex items-center gap-2">
            <SparkGhostButton
              disabled={inFlight}
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </SparkGhostButton>
            <SparkPrimaryButton
              type="submit"
              form={formId}
              disabled={submitDisabled}
            >
              {submitLabel}
            </SparkPrimaryButton>
          </div>
        </div>
      }
    >
      <div className="space-y-5 pb-2">
        {open ? (
          <ErrorBoundary fallback={null}>
            <Suspense fallback={null}>
              <StopCatalogProductsLoader
                tenantId={tenantId}
                onLoaded={handleCatalogProductsLoaded}
              />
            </Suspense>
          </ErrorBoundary>
        ) : null}
        {/* Top bar: Mode selector + Channel selector */}
        <div className="space-y-3">
          <LeafTabs
            ariaLabel="Add stops mode"
            value={mode}
            onChange={setMode}
            options={modeOptions}
          />

          <div>
            <span className={LABEL} style={META}>
              Channel
            </span>
            <div
              className="grid grid-cols-2 gap-2"
              role="radiogroup"
              aria-label="Activation channel"
            >
              {PLAN_CHANNEL_ORDER.map((ch) => {
                const info = PLAN_CHANNELS[ch];
                const active = channel === ch;
                return (
                  <button
                    key={ch}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => {
                      setChannel(ch);
                      if (ch === "product_seeding") {
                        setNeedsBas(false);
                        if (!casesToDrop) setCasesToDrop("2");
                      } else if (!staffingTouchedRef.current) {
                        const shouldStaff =
                          defaultStaffing != null
                            ? defaultStaffing.needsBas
                            : true;
                        setNeedsBas(shouldStaff);
                        if (
                          shouldStaff &&
                          (!baCount.trim() || baCount.trim() === "0")
                        ) {
                          const defCount =
                            defaultStaffing?.basPerActivation ??
                            (ch === "field_sampling" ||
                            ch === "event_activation"
                              ? 2
                              : 1);
                          setBaCount(String(defCount));
                        }
                      }
                    }}
                    className="flex items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-semibold transition cursor-pointer"
                    style={{
                      background: active
                        ? info.badgeBg
                        : "var(--spark-surface)",
                      border: active
                        ? `1.5px solid ${info.pinColor}`
                        : "1px solid var(--spark-border)",
                      color: active ? info.badgeText : "var(--spark-text)",
                    }}
                  >
                    <span className="shrink-0">{CHANNEL_ICON[ch]}</span>
                    <span className="truncate">{info.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Universal Brand Ambassador (BA) staffing toggle */}
          <div
            className="rounded-xl px-3.5 py-3 space-y-2"
            style={{
              background: needsBas
                ? "rgba(0, 121, 92, 0.06)"
                : isSeeding
                  ? "rgba(200, 80, 26, 0.06)"
                  : "var(--spark-surface-2)",
              border: needsBas
                ? "1px solid rgba(0, 121, 92, 0.22)"
                : isSeeding
                  ? "1px solid rgba(200, 80, 26, 0.22)"
                  : "1px solid var(--spark-border)",
            }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span
                className="text-[11px] font-semibold uppercase tracking-[0.06em] inline-flex items-center gap-1.5"
                style={{
                  color: needsBas
                    ? "var(--spark-ok-ink, #00795c)"
                    : "var(--spark-text-meta)",
                }}
              >
                <Users size={12} strokeWidth={2} aria-hidden="true" />
                Brand Ambassador (BA) staffing
              </span>
              <div
                className="inline-flex items-center gap-1.5"
                role="radiogroup"
                aria-label="Stop requires Ignite Brand Ambassadors"
              >
                <button
                  type="button"
                  role="radio"
                  aria-checked={needsBas}
                  onClick={() => {
                    staffingTouchedRef.current = true;
                    setNeedsBas(true);
                    if (!baCount.trim() || baCount.trim() === "0") {
                      setBaCount(
                        String(
                          defaultStaffing?.basPerActivation ??
                            (channel === "field_sampling" ||
                            channel === "event_activation"
                              ? 2
                              : 1),
                        ),
                      );
                    }
                  }}
                  className={`plans-chip text-[11px] ${needsBas ? "plans-chip-on" : ""}`}
                  style={{ padding: "0.22rem 0.65rem" }}
                >
                  {isSeeding ? "Staffed with Ignite BAs" : "Requires Ignite BAs"}
                </button>
                <button
                  type="button"
                  role="radio"
                  aria-checked={!needsBas}
                  onClick={() => {
                    staffingTouchedRef.current = true;
                    setNeedsBas(false);
                  }}
                  className={`plans-chip text-[11px] ${!needsBas ? "plans-chip-on" : ""}`}
                  style={{ padding: "0.22rem 0.65rem" }}
                >
                  {isSeeding
                    ? "Drop-off / shipping only"
                    : "No Ignite BAs (client-run)"}
                </button>
              </div>
            </div>
            <p className="text-xs leading-snug m-0" style={META}>
              {isDropOnlyEffective
                ? "Skips ambassador staffing — track directly as Approved → Shipped → Delivered with optional tracking numbers."
                : !needsBas
                  ? "Recorded as client / RMM-run (0 Ignite BAs) — won't request ambassador shifts on the schedule."
                  : "Creates a staffed stop with BA headcount, load-in time, event assets, and team instructions."}
            </p>
          </div>
        </div>

        {/* MODE 1: SINGLE STOP */}
        {mode === "single" ? (
          <form
            id="plan-add-single-form"
            onSubmit={handleSubmitSingle}
            className="space-y-4"
          >
            {/* Account Map autocomplete */}
            {stores.length > 0 ? (
              <div
                className="rounded-xl p-3 space-y-2"
                style={{
                  background: "var(--spark-surface-2)",
                  border: "1px solid var(--spark-border)",
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className="text-[11px] font-semibold uppercase tracking-[0.06em] flex items-center gap-1.5"
                    style={META}
                  >
                    <Search size={12} />
                    Quick-fill from Account Map
                  </span>
                  {pickedCoords ? (
                    <span
                      className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full"
                      style={{
                        background: "rgba(0, 121, 92, 0.12)",
                        color: "var(--spark-ok-ink, #00795c)",
                      }}
                    >
                      <MapPin size={11} />
                      Pinned on map
                      <button
                        type="button"
                        onClick={() => setPickedCoords(null)}
                        aria-label="Clear map pin"
                        className="ml-0.5 opacity-75 hover:opacity-100 cursor-pointer"
                        style={{ background: "transparent", border: "none" }}
                      >
                        <X size={11} />
                      </button>
                    </span>
                  ) : null}
                </div>
                <input
                  className="plans-input"
                  placeholder="Search saved stores by name, chain, city, or state…"
                  value={storeSearch}
                  onFocus={() => setShowStorePicker(true)}
                  onChange={(e) => {
                    setStoreSearch(e.target.value);
                    setShowStorePicker(true);
                  }}
                />
                {showStorePicker && singleMatches.length > 0 ? (
                  <div
                    className="rounded-lg max-h-44 overflow-y-auto divide-y"
                    style={{
                      background: "var(--spark-surface)",
                      border: "1px solid var(--spark-border)",
                    }}
                  >
                    {singleMatches.map((s) => (
                      <button
                        key={s.key}
                        type="button"
                        onClick={() => applyAccountStore(s)}
                        className="w-full text-left px-3 py-2 text-xs spark-row-hover transition flex items-center justify-between gap-2 cursor-pointer"
                      >
                        <span className="min-w-0">
                          <span
                            className="block font-semibold truncate"
                            style={{ color: "var(--spark-text)" }}
                          >
                            {s.name}
                          </span>
                          <span className="block truncate" style={META}>
                            {s.address}
                            {s.city || s.stateCode
                              ? ` · ${[s.city, s.stateCode].filter(Boolean).join(", ")}`
                              : ""}
                          </span>
                        </span>
                        {s.lat !== null ? (
                          <MapPin
                            size={12}
                            className="shrink-0"
                            style={{ color: "var(--spark-ok-ink, #00795c)" }}
                          />
                        ) : null}
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
            ) : null}

            <div className="space-y-3">
              <label className="block text-sm">
                <span className={LABEL} style={META}>
                  {isSeeding
                    ? "Recipient / Account / Office name *"
                    : "Venue / Store / Event name *"}
                </span>
                <input
                  className="plans-input"
                  placeholder={meta.venuePlaceholder}
                  value={venueName}
                  onChange={(e) => setVenueName(e.target.value)}
                  required
                />
              </label>

              <label className="block text-sm">
                <span className={LABEL} style={META}>
                  Street address *
                </span>
                <input
                  className="plans-input"
                  placeholder="1600 Abbot Kinney Blvd"
                  value={address}
                  onChange={(e) => {
                    setAddress(e.target.value);
                    if (pickedCoords) setPickedCoords(null);
                  }}
                  required
                />
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="block text-sm sm:col-span-2">
                  <span className={LABEL} style={META}>
                    City
                  </span>
                  <input
                    className="plans-input"
                    placeholder="Austin"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                  />
                </label>
                <label className="block text-sm">
                  <span className={LABEL} style={META}>
                    State
                  </span>
                  <input
                    className="plans-input uppercase"
                    placeholder="TX"
                    maxLength={2}
                    value={stateCode}
                    onChange={(e) =>
                      setStateCode(e.target.value.toUpperCase())
                    }
                  />
                </label>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <label className="block text-sm">
                <span className={LABEL} style={META}>
                  {isSeeding ? "Drop / Ship date *" : "Date *"}
                </span>
                <input
                  type="date"
                  className="plans-input cursor-pointer"
                  value={date}
                  onClick={openNativeDatePicker}
                  onChange={(e) => setDate(e.target.value)}
                  required
                />
              </label>
              {!isDropOnlyEffective ? (
                <>
                  <label className="block text-sm">
                    <span className={LABEL} style={META}>
                      Start time
                    </span>
                    <TimeSlotSelect
                      value={startTime}
                      onChange={setStartTime}
                      className="plans-input"
                      aria-label="Start time"
                    />
                  </label>
                  <label className="block text-sm">
                    <span className={LABEL} style={META}>
                      End time
                    </span>
                    <TimeSlotSelect
                      value={endTime}
                      onChange={setEndTime}
                      className="plans-input"
                      aria-label="End time"
                    />
                  </label>
                </>
              ) : null}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <label className="block text-sm">
                <span className={LABEL} style={META}>
                  {isSeeding ? "Cases to drop / ship" : "Cases (opt.)"}
                </span>
                <input
                  type="number"
                  min={0}
                  step={1}
                  className="plans-input tab-num"
                  placeholder={isSeeding ? "e.g. 4" : "e.g. 2"}
                  value={casesToDrop}
                  onChange={(e) => setCasesToDrop(e.target.value)}
                />
              </label>
              {needsBas ? (
                <>
                  <label className="block text-sm">
                    <span className={LABEL} style={META}>
                      Brand Ambassadors
                    </span>
                    <input
                      type="number"
                      min={1}
                      max={50}
                      step={1}
                      className="plans-input tab-num"
                      placeholder="1"
                      value={baCount}
                      onChange={(e) => {
                        staffingTouchedRef.current = true;
                        setBaCount(e.target.value);
                      }}
                    />
                  </label>
                  <label className="block text-sm">
                    <span className={LABEL} style={META}>
                      Load-in / arrival
                    </span>
                    <input
                      className="plans-input"
                      placeholder="e.g. 30 min prior or 10:30 AM"
                      value={loadInTime}
                      onChange={(e) => setLoadInTime(e.target.value)}
                    />
                  </label>
                </>
              ) : null}
            </div>

            <label className="block text-sm">
              <span className={LABEL} style={META}>
                {isSeeding ? "Recipient / POC" : "On-site POC (opt.)"}
              </span>
              <input
                className="plans-input"
                placeholder="Name, title, or phone"
                value={onsitePoc}
                onChange={(e) => setOnsitePoc(e.target.value)}
              />
            </label>

            {needsBas ? (
              <div
                className="rounded-xl p-3.5 space-y-3"
                style={{
                  background: "var(--spark-surface-2)",
                  border: "1px solid var(--spark-border)",
                }}
              >
                <span
                  className="text-[11px] font-semibold uppercase tracking-[0.06em] inline-flex items-center gap-1.5"
                  style={META}
                >
                  <Users size={12} strokeWidth={2} aria-hidden="true" />
                  BA logistics, gear &amp; team details
                </span>
                <label className="block text-sm">
                  <span
                    className="block text-xs font-medium mb-1"
                    style={META}
                  >
                    Gear &amp; event assets needed
                  </span>
                  <input
                    className="plans-input"
                    placeholder="e.g. 10x10 tent, 6ft folding table, cooler + ice, cups"
                    value={eventAssetsNeeded}
                    onChange={(e) => setEventAssetsNeeded(e.target.value)}
                  />
                </label>
                <label className="block text-sm">
                  <span
                    className="block text-xs font-medium mb-1"
                    style={META}
                  >
                    BA role, dress code &amp; team details
                  </span>
                  <textarea
                    className="plans-input min-h-[60px] resize-y"
                    placeholder="Dress code, certifications (TIPS / food-handler), talking points, check-in protocol…"
                    value={additionalTeamDetails}
                    onChange={(e) => setAdditionalTeamDetails(e.target.value)}
                  />
                </label>
              </div>
            ) : null}

            {products.length > 0 ? (
              <div>
                <span className={LABEL} style={META}>
                  SKUs ({selectedProductIds.size} selected)
                </span>
                <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto p-0.5">
                  {products.map((p) => {
                    const on = selectedProductIds.has(p.id);
                    return (
                      <button
                        key={p.id}
                        type="button"
                        aria-pressed={on}
                        onClick={() => toggleProduct(p.id)}
                        className={`plans-chip text-xs ${on ? "plans-chip-on" : ""}`}
                      >
                        {on ? "✓ " : ""}
                        {p.name}
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : null}

            {isSeeding ? (
              <label className="block text-sm">
                <span className={LABEL} style={META}>
                  Carrier &amp; tracking # (optional)
                </span>
                <input
                  className="plans-input"
                  placeholder="e.g. UPS 1Z999AA10123456784 or FedEx / USPS tracking #"
                  value={trackingNote}
                  onChange={(e) => setTrackingNote(e.target.value)}
                />
              </label>
            ) : null}

            <label className="block text-sm">
              <span className={LABEL} style={META}>
                {isSeeding ? "Drop / shipping instructions" : "Setup notes"}
              </span>
              <textarea
                className="plans-input min-h-[68px]"
                placeholder={
                  isSeeding
                    ? "Leave at receiving / ask for buyer, snap proof photo…"
                    : "Booth location, cooler needs, check-in contact…"
                }
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </label>
          </form>
        ) : null}

        {/* MODE 2: PICK STORES (BULK) */}
        {mode === "bulk_stores" ? (
          <form
            id="plan-add-bulk-form"
            onSubmit={handleSubmitBulkStores}
            className="space-y-4"
          >
            {/* Schedule & defaults bar */}
            <div
              className="rounded-xl p-3.5 space-y-3"
              style={{
                background: "var(--spark-surface-2)",
                border: "1px solid var(--spark-border)",
              }}
            >
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setBulkDateMode("spread_weekly")}
                  className={`plans-chip text-xs ${
                    bulkDateMode === "spread_weekly" ? "plans-chip-on" : ""
                  }`}
                >
                  Spread weekly across plan window
                </button>
                <button
                  type="button"
                  onClick={() => setBulkDateMode("same_date")}
                  className={`plans-chip text-xs ${
                    bulkDateMode === "same_date" ? "plans-chip-on" : ""
                  }`}
                >
                  Same date for all
                </button>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <label className="block">
                  <span className={LABEL} style={META}>
                    {bulkDateMode === "spread_weekly"
                      ? "First week start"
                      : "Stop date"}
                  </span>
                  <input
                    type="date"
                    className="plans-input cursor-pointer"
                    value={bulkDate}
                    onClick={openNativeDatePicker}
                    onChange={(e) => setBulkDate(e.target.value)}
                  />
                </label>
                <label className="block">
                  <span className={LABEL} style={META}>
                    Cases / stop
                  </span>
                  <input
                    type="number"
                    min={0}
                    className="plans-input"
                    placeholder={isSeeding ? "2" : "opt."}
                    value={casesToDrop}
                    onChange={(e) => setCasesToDrop(e.target.value)}
                  />
                </label>
                {needsBas ? (
                  <label className="block">
                    <span className={LABEL} style={META}>
                      BAs / stop
                    </span>
                    <input
                      type="number"
                      min={1}
                      max={50}
                      className="plans-input tab-num"
                      value={baCount}
                      onChange={(e) => {
                        staffingTouchedRef.current = true;
                        setBaCount(e.target.value);
                      }}
                    />
                  </label>
                ) : null}
              </div>
              {needsBas ? (
                <div className="space-y-2.5 pt-1">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <label className="block">
                      <span className={LABEL} style={META}>
                        Shift start
                      </span>
                      <TimeSlotSelect
                        value={startTime}
                        onChange={setStartTime}
                        className="plans-input"
                        aria-label="Bulk shift start"
                      />
                    </label>
                    <label className="block">
                      <span className={LABEL} style={META}>
                        Shift end
                      </span>
                      <TimeSlotSelect
                        value={endTime}
                        onChange={setEndTime}
                        className="plans-input"
                        aria-label="Bulk shift end"
                      />
                    </label>
                    <label className="block">
                      <span className={LABEL} style={META}>
                        Load-in / arrival
                      </span>
                      <input
                        className="plans-input"
                        placeholder="e.g. 30 min prior"
                        value={loadInTime}
                        onChange={(e) => setLoadInTime(e.target.value)}
                      />
                    </label>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="block">
                      <span className={LABEL} style={META}>
                        Gear &amp; assets (all stops)
                      </span>
                      <input
                        className="plans-input"
                        placeholder="e.g. 10x10 tent, table, cooler + ice"
                        value={eventAssetsNeeded}
                        onChange={(e) => setEventAssetsNeeded(e.target.value)}
                      />
                    </label>
                    <label className="block">
                      <span className={LABEL} style={META}>
                        BA attire &amp; role details
                      </span>
                      <input
                        className="plans-input"
                        placeholder="e.g. Brand tee + black jeans; cold sampling"
                        value={additionalTeamDetails}
                        onChange={(e) =>
                          setAdditionalTeamDetails(e.target.value)
                        }
                      />
                    </label>
                  </div>
                </div>
              ) : null}
            </div>

            {/* Filter & multi-select store list */}
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  className="plans-input flex-1 min-w-[180px]"
                  placeholder="Filter stores by name, chain, city, or address…"
                  value={bulkSearch}
                  onChange={(e) => setBulkSearch(e.target.value)}
                />
                {availableStates.length > 0 ? (
                  <select
                    aria-label="Filter stores by state"
                    className="plans-input w-auto"
                    value={bulkStateFilter}
                    onChange={(e) => setBulkStateFilter(e.target.value)}
                  >
                    <option value="all">All states</option>
                    {availableStates.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                ) : null}
              </div>

              <div className="flex items-center justify-between text-xs px-0.5">
                <span style={META}>
                  {loadingStores
                    ? "Loading Account Map stores…"
                    : `${filteredBulkStores.length} stores shown · ${selectedBulkStores.length} selected`}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const next = new Set(bulkSelectedKeys);
                      for (const s of filteredBulkStores.slice(0, 100)) {
                        if (next.size >= 100) break;
                        next.add(s.key);
                      }
                      setBulkSelectedKeys(next);
                    }}
                    className="underline cursor-pointer"
                    style={{
                      background: "transparent",
                      border: "none",
                      color: "var(--spark-text)",
                    }}
                  >
                    Select visible
                  </button>
                  {bulkSelectedKeys.size > 0 ? (
                    <button
                      type="button"
                      onClick={() => setBulkSelectedKeys(new Set())}
                      className="underline cursor-pointer"
                      style={{
                        background: "transparent",
                        border: "none",
                        color: "var(--spark-text-meta)",
                      }}
                    >
                      Clear
                    </button>
                  ) : null}
                </div>
              </div>

              {filteredBulkStores.length === 0 ? (
                <div
                  className="rounded-xl p-6 text-center text-sm"
                  style={{
                    border: "1px dashed var(--spark-border)",
                    color: "var(--spark-text-secondary)",
                  }}
                >
                  {loadingStores
                    ? "Loading your Account Map stores…"
                    : "No saved stores match that filter. Try Single stop or Paste list."}
                </div>
              ) : (
                <div
                  className="rounded-xl max-h-72 overflow-y-auto divide-y"
                  style={{
                    border: "1px solid var(--spark-border)",
                    background: "var(--spark-surface)",
                  }}
                >
                  {filteredBulkStores.slice(0, 150).map((s) => {
                    const checked = bulkSelectedKeys.has(s.key);
                    const selIdx = checked
                      ? selectedBulkStores.findIndex((x) => x.key === s.key)
                      : -1;
                    const assignedDate =
                      selIdx >= 0 ? bulkDatePlan[selIdx] : null;
                    return (
                      <label
                        key={s.key}
                        className="flex items-center gap-3 px-3.5 py-2.5 text-xs cursor-pointer spark-row-hover transition"
                        style={{
                          background: checked
                            ? "rgba(var(--spark-accent-rgb), 0.08)"
                            : undefined,
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleBulkStore(s.key)}
                          className="plans-roster-check shrink-0"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span
                              className="font-semibold truncate"
                              style={{ color: "var(--spark-text)" }}
                            >
                              {s.name}
                            </span>
                            {s.lat !== null ? (
                              <MapPin
                                size={11}
                                className="shrink-0"
                                style={{
                                  color: "var(--spark-ok-ink, #00795c)",
                                }}
                              />
                            ) : null}
                          </div>
                          <p className="truncate mt-0.5" style={META}>
                            {s.address}
                            {s.city || s.stateCode
                              ? ` · ${[s.city, s.stateCode].filter(Boolean).join(", ")}`
                              : ""}
                          </p>
                        </div>
                        {assignedDate ? (
                          <span
                            className="mono text-[11px] shrink-0 px-2 py-0.5 rounded-md"
                            style={{
                              background: "var(--spark-surface-2)",
                              color: "var(--spark-text)",
                            }}
                          >
                            {assignedDate}
                          </span>
                        ) : null}
                      </label>
                    );
                  })}
                </div>
              )}
            </div>
          </form>
        ) : null}

        {/* MODE 3: PASTE LIST */}
        {mode === "paste" ? (
          <form
            id="plan-add-paste-form"
            onSubmit={handleSubmitPaste}
            className="space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span
                className="text-xs flex items-center gap-1.5"
                style={{ color: "var(--spark-text-secondary)" }}
              >
                <ClipboardList size={14} />
                Paste from Sheets, Excel, or CSV:{" "}
                <code className="mono text-[11px]">
                  Venue, Address, City, State, Date, Cases, POC
                </code>
              </span>
              <button
                type="button"
                onClick={() =>
                  setPasteText(
                    samplePasteForChannel(channel, bulkDate || todayIso()),
                  )
                }
                className="plans-chip text-[11px]"
                style={{ padding: "0.25rem 0.65rem" }}
              >
                Load sample
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <label className="block">
                <span className={LABEL} style={META}>
                  Default date (if blank)
                </span>
                <input
                  type="date"
                  className="plans-input cursor-pointer"
                  value={bulkDate}
                  onClick={openNativeDatePicker}
                  onChange={(e) => setBulkDate(e.target.value)}
                />
              </label>
              <label className="block">
                <span className={LABEL} style={META}>
                  Default cases (if blank)
                </span>
                <input
                  type="number"
                  min={0}
                  className="plans-input tab-num"
                  placeholder={isSeeding ? "2" : "opt."}
                  value={casesToDrop}
                  onChange={(e) => setCasesToDrop(e.target.value)}
                />
              </label>
              {needsBas ? (
                <label className="block">
                  <span className={LABEL} style={META}>
                    BAs / stop
                  </span>
                  <input
                    type="number"
                    min={1}
                    max={50}
                    className="plans-input tab-num"
                    value={baCount}
                    onChange={(e) => {
                      staffingTouchedRef.current = true;
                      setBaCount(e.target.value);
                    }}
                  />
                </label>
              ) : null}
            </div>

            {needsBas ? (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="block">
                  <span className={LABEL} style={META}>
                    Load-in / arrival
                  </span>
                  <input
                    className="plans-input"
                    placeholder="e.g. 30 min prior"
                    value={loadInTime}
                    onChange={(e) => setLoadInTime(e.target.value)}
                  />
                </label>
                <label className="block">
                  <span className={LABEL} style={META}>
                    Gear &amp; assets
                  </span>
                  <input
                    className="plans-input"
                    placeholder="e.g. Table, cooler + ice"
                    value={eventAssetsNeeded}
                    onChange={(e) => setEventAssetsNeeded(e.target.value)}
                  />
                </label>
                <label className="block">
                  <span className={LABEL} style={META}>
                    BA attire &amp; role details
                  </span>
                  <input
                    className="plans-input"
                    placeholder="e.g. Brand tee + black jeans"
                    value={additionalTeamDetails}
                    onChange={(e) => setAdditionalTeamDetails(e.target.value)}
                  />
                </label>
              </div>
            ) : null}

            <textarea
              className="plans-input mono text-xs min-h-[140px]"
              placeholder={samplePasteForChannel(
                channel,
                bulkDate || todayIso(),
              )}
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
            />

            {parsedPaste.rows.length > 0 || parsedPaste.skippedLines > 0 ? (
              <div
                className="rounded-xl overflow-hidden"
                style={{
                  border: "1px solid var(--spark-border)",
                  background: "var(--spark-surface)",
                }}
              >
                <div
                  className="px-3.5 py-2 flex items-center justify-between text-xs"
                  style={{
                    background: "var(--spark-surface-2)",
                    borderBottom: "1px solid var(--spark-border)",
                  }}
                >
                  <span
                    className="font-semibold flex items-center gap-1.5"
                    style={{ color: "var(--spark-ok-ink, #00795c)" }}
                  >
                    <Check size={13} />
                    {parsedPaste.rows.length} ready to import
                  </span>
                  {parsedPaste.skippedLines > 0 ? (
                    <span
                      style={{ color: "var(--spark-orange, #c8501a)" }}
                    >
                      {parsedPaste.skippedLines} line
                      {parsedPaste.skippedLines === 1 ? "" : "s"} skipped
                      (need venue + address)
                    </span>
                  ) : null}
                </div>
                <div className="max-h-48 overflow-y-auto divide-y text-xs">
                  {parsedPaste.rows.slice(0, 50).map((r, i) => (
                    <div
                      key={`${r.venueName}-${i}`}
                      className="px-3.5 py-2 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p
                          className="font-medium truncate"
                          style={{ color: "var(--spark-text)" }}
                        >
                          {r.venueName}
                        </p>
                        <p className="truncate" style={META}>
                          {r.address}
                          {r.city || r.stateCode
                            ? ` · ${[r.city, r.stateCode].filter(Boolean).join(", ")}`
                            : ""}
                          {r.onsitePoc ? ` · ${r.onsitePoc}` : ""}
                        </p>
                      </div>
                      <div className="shrink-0 text-right mono text-[11px]">
                        <div>{r.date}</div>
                        {r.casesToDrop ? (
                          <div style={META}>{r.casesToDrop} cs</div>
                        ) : null}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
          </form>
        ) : null}
      </div>
    </SparkSheet>
  );
};

export default AddPlanActivationSheet;
