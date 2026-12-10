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
  Calendar,
  CalendarRange,
  Check,
  MapPin,
  Package,
  RotateCcw,
  Store,
  Users,
} from "lucide-react";
import SparkSheet from "@/shared/SparkSheet";
import SparkPrimaryButton from "@/shared/SparkPrimaryButton";
import SparkGhostButton from "@/shared/SparkGhostButton";
import ErrorBoundary from "@/components/ErrorBoundary";
import TimeSlotSelect from "@/components/inputs/TimeSlotSelect";
import { ChipInput } from "@/motion/ChipInput";
import {
  normalizeChipToken,
  validateChipToken,
} from "@/motion/chipInputHelpers";
import { useTenantProducts } from "@/hooks/useTenantProducts";
import { useAlertStore } from "@/store/alertStore";
import { CreateActivationPlanMutation } from "@/api/mutations/CreateActivationPlanMutation";
import { UpdateActivationPlanMutation } from "@/api/mutations/UpdateActivationPlanMutation";
import type { CreateActivationPlanMutation as CreatePlanType } from "@api/mutations/__generated__/CreateActivationPlanMutation.graphql";
import type { UpdateActivationPlanMutation as UpdatePlanType } from "@api/mutations/__generated__/UpdateActivationPlanMutation.graphql";
import {
  PLAN_CHANNELS,
  PLAN_CHANNEL_ORDER,
  PLAN_STAGES,
  targetInputLabelForChannels,
  type PlanChannelKey,
  type PlanStageKey,
} from "./planChannels";
import {
  EMPTY_PLAN_STAFFING,
  PLAN_DATE_PRESETS,
  PLAN_TEMPLATE_PRESETS,
  composePlanStaffingBrief,
  computePlanDatePreset,
  defaultStaffingForChannels,
  normalizeFormChannels,
  normalizeFormStage,
  parseCsvValues,
  parsePlanStaffingBrief,
  type PlanFormInitialValues,
  type PlanStaffingSpec,
  type PlanTemplatePreset,
} from "./planFormTypes";
import { usePlanAccountStores } from "./usePlanAccountStores";

const STAGE_ORDER: readonly PlanStageKey[] = [
  "draft",
  "proposed",
  "active",
  "completed",
];

const PRESET_LABEL_SET = new Set(PLAN_TEMPLATE_PRESETS.map((p) => p.label));

const CHANNEL_ICONS: Record<PlanChannelKey, React.ReactNode> = {
  retail: <Store size={15} strokeWidth={2} />,
  event_activation: <CalendarRange size={15} strokeWidth={1.65} />,
  field_sampling: <Users size={15} strokeWidth={2} />,
  product_seeding: <Package size={15} strokeWidth={2} />,
};

const LABEL_CLS =
  "block text-[11px] font-semibold uppercase tracking-[0.06em] mb-1.5";
const META_STYLE = { color: "var(--spark-text-meta)" } as const;

export interface PlanFormSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode: "create" | "edit";
  tenantId: string | null;
  planId?: string;
  isAdmin?: boolean;
  isClient?: boolean;
  initialValues?: PlanFormInitialValues;
  ownerOptions?: ReadonlyArray<{ id: string; label: string }>;
  onSaved: (saved?: { uuid?: string | null }) => void;
}

function parseOptionalInt(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const n = Number(trimmed);
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : null;
}

function parseOptionalFloat(raw: string): number | null {
  const trimmed = raw.replace(/[$,\s]/g, "").trim();
  if (!trimmed) return null;
  const n = Number(trimmed);
  return Number.isFinite(n) && n >= 0 ? n : null;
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

const CatalogSkuChips: React.FC<{
  tenantId: string | null;
  selectedProductNames: ReadonlySet<string>;
  onToggleProductSku: (productName: string) => void;
  onCatalogLoaded: (productNames: readonly string[]) => void;
}> = ({
  tenantId,
  selectedProductNames,
  onToggleProductSku,
  onCatalogLoaded,
}) => {
  const products = useTenantProducts(tenantId);
  const productNames = useMemo(
    () => products.map((p) => p.name.trim()).filter(Boolean),
    [products],
  );

  useEffect(() => {
    if (productNames.length > 0) {
      onCatalogLoaded(productNames);
    }
  }, [productNames, onCatalogLoaded]);

  if (products.length === 0) return null;

  return (
    <div className="flex flex-wrap gap-1.5 mb-2 max-h-32 overflow-y-auto p-0.5">
      {products.map((p) => {
        const cleanName = p.name.trim();
        if (!cleanName) return null;
        const on = selectedProductNames.has(cleanName);
        return (
          <button
            key={p.id}
            type="button"
            aria-pressed={on}
            onClick={() => onToggleProductSku(cleanName)}
            className={`plans-chip text-xs ${on ? "plans-chip-on" : ""}`}
          >
            {on ? "✓ " : ""}
            {cleanName}
          </button>
        );
      })}
    </div>
  );
};

export const PlanFormSheet: React.FC<PlanFormSheetProps> = ({
  open,
  onOpenChange,
  mode,
  tenantId,
  planId,
  isAdmin = false,
  isClient = false,
  initialValues,
  ownerOptions = [],
  onSaved,
}) => {
  const { showAlert } = useAlertStore();
  const { stores, retailerSuggestions, stateSuggestions } =
    usePlanAccountStores(tenantId, open);

  const [commitCreate, creating] = useMutation<CreatePlanType>(
    CreateActivationPlanMutation,
  );
  const [commitUpdate, updating] = useMutation<UpdatePlanType>(
    UpdateActivationPlanMutation,
  );
  const saving = creating || updating;

  const [activeTemplateKey, setActiveTemplateKey] = useState<string | null>(
    null,
  );
  const [name, setName] = useState("");
  const [brief, setBrief] = useState("");
  const [channels, setChannels] = useState<PlanChannelKey[]>(["retail"]);
  const [stage, setStage] = useState<PlanStageKey>("active");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [targetCount, setTargetCount] = useState("");
  const [targetSamples, setTargetSamples] = useState("");
  const [targetUnitsSold, setTargetUnitsSold] = useState("");
  const [targetCases, setTargetCases] = useState("");
  const [budgetDollars, setBudgetDollars] = useState("");
  const [marketsCsv, setMarketsCsv] = useState("");
  const [retailersCsv, setRetailersCsv] = useState("");
  const [customSkusCsv, setCustomSkusCsv] = useState("");
  const [selectedProductNames, setSelectedProductNames] = useState<Set<string>>(
    () => new Set(),
  );
  const [hasCatalogProducts, setHasCatalogProducts] = useState(false);
  const [ownerId, setOwnerId] = useState("");

  // Brand Ambassador (BA) & field staffing defaults
  const [needsBas, setNeedsBas] = useState(true);
  const [basPerActivation, setBasPerActivation] = useState("1");
  const [defaultStartTime, setDefaultStartTime] = useState("12:00");
  const [defaultEndTime, setDefaultEndTime] = useState("16:00");
  const [loadInTime, setLoadInTime] = useState("");
  const [attireAndRequirements, setAttireAndRequirements] = useState("");
  const [assetsAndGear, setAssetsAndGear] = useState("");
  const [staffingScope, setStaffingScope] = useState("");

  const wasOpenRef = useRef(false);
  const staffingTouchedRef = useRef(false);
  const catalogReconciledRef = useRef(false);
  const catalogNamesRef = useRef<readonly string[]>([]);
  const channelsRef = useRef(channels);
  channelsRef.current = channels;
  const customSkusRef = useRef(customSkusCsv);
  customSkusRef.current = customSkusCsv;

  const reconcileSkusWithCatalog = useCallback(
    (rawSkus: readonly string[], catalogNames: readonly string[]) => {
      const byLower = new Map<string, string>();
      for (const productName of catalogNames) {
        byLower.set(productName.toLowerCase(), productName);
      }
      const matched: string[] = [];
      const remaining: string[] = [];
      for (const sku of rawSkus) {
        const clean = sku.trim();
        if (!clean) continue;
        const canonical = byLower.get(clean.toLowerCase());
        if (canonical) {
          matched.push(canonical);
        } else {
          remaining.push(clean);
        }
      }
      return { matched, remaining };
    },
    [],
  );

  const hydrateStaffing = useCallback((spec: PlanStaffingSpec) => {
    setNeedsBas(spec.needsBas);
    setBasPerActivation(
      spec.basPerActivation != null && spec.basPerActivation > 0
        ? String(spec.basPerActivation)
        : spec.needsBas
          ? "1"
          : "",
    );
    setDefaultStartTime(spec.defaultStartTime || "12:00");
    setDefaultEndTime(spec.defaultEndTime || "16:00");
    setLoadInTime(spec.loadInTime || "");
    setAttireAndRequirements(spec.attireAndRequirements || "");
    setAssetsAndGear(spec.assetsAndGear || "");
    setStaffingScope(spec.staffingScope || "");
  }, []);

  // Hydrate form state ONLY when opening (false -> true), never wiping active edits
  // when parent objects or catalog arrays re-render while the sheet stays open.
  useEffect(() => {
    if (!open) {
      wasOpenRef.current = false;
      staffingTouchedRef.current = false;
      catalogReconciledRef.current = false;
      return;
    }
    if (wasOpenRef.current) return;
    wasOpenRef.current = true;
    staffingTouchedRef.current = false;

    const init = initialValues ?? {};
    const isTemplateInit = Boolean(init.templateKey);
    const defaultDates =
      mode === "create" && isTemplateInit && !init.startDate && !init.endDate
        ? computePlanDatePreset("next_30d")
        : null;
    const normalizedChannels = normalizeFormChannels(init.activationTypes);
    const parsedBrief = parsePlanStaffingBrief(init.conceptBrief);
    const initialStaffing: PlanStaffingSpec = parsedBrief.staffing
      ? parsedBrief.staffing
      : init.staffing
        ? {
            ...defaultStaffingForChannels(normalizedChannels),
            ...init.staffing,
            needsBas:
              init.staffing.needsBas ??
              defaultStaffingForChannels(normalizedChannels).needsBas,
          }
        : defaultStaffingForChannels(normalizedChannels);

    setActiveTemplateKey(init.templateKey ?? null);
    setName(init.name ?? "");
    setBrief(parsedBrief.brief);
    setChannels(normalizedChannels);
    hydrateStaffing(initialStaffing);
    setStage(normalizeFormStage(init.stage));
    setStartDate(
      init.startDate
        ? init.startDate.slice(0, 10)
        : (defaultDates?.startDate ?? ""),
    );
    setEndDate(
      init.endDate ? init.endDate.slice(0, 10) : (defaultDates?.endDate ?? ""),
    );
    setTargetCount(init.targetCount != null ? String(init.targetCount) : "");
    setTargetSamples(
      init.targetSamples != null ? String(init.targetSamples) : "",
    );
    setTargetUnitsSold(
      init.targetUnitsSold != null ? String(init.targetUnitsSold) : "",
    );
    setTargetCases(init.targetCases != null ? String(init.targetCases) : "");
    setBudgetDollars(
      init.budgetDollars != null ? String(init.budgetDollars) : "",
    );
    setMarketsCsv((init.markets ?? []).join(", "));
    setRetailersCsv((init.focusRetailers ?? []).join(", "));
    setOwnerId(init.ownerId ?? "");

    const initialSkus = (init.focusSkus ?? [])
      .map((s) => s.trim())
      .filter(Boolean);
    if (catalogNamesRef.current.length > 0) {
      const { matched, remaining } = reconcileSkusWithCatalog(
        initialSkus,
        catalogNamesRef.current,
      );
      setSelectedProductNames(new Set(matched));
      const nextCsv = remaining.join(", ");
      customSkusRef.current = nextCsv;
      setCustomSkusCsv(nextCsv);
      catalogReconciledRef.current = true;
    } else {
      setSelectedProductNames(new Set());
      const nextCsv = initialSkus.join(", ");
      customSkusRef.current = nextCsv;
      setCustomSkusCsv(nextCsv);
      catalogReconciledRef.current = false;
    }
  }, [open, mode, initialValues, reconcileSkusWithCatalog, hydrateStaffing]);

  // Promote matching initial focusSkus into catalog chips at most once per open session.
  const handleCatalogLoaded = useCallback(
    (productNames: readonly string[]) => {
      catalogNamesRef.current = productNames;
      setHasCatalogProducts(true);
      if (!wasOpenRef.current || catalogReconciledRef.current) return;
      catalogReconciledRef.current = true;

      const currentCustom = parseCsvValues(customSkusRef.current);
      if (currentCustom.length === 0) return;

      const { matched, remaining } = reconcileSkusWithCatalog(
        currentCustom,
        productNames,
      );
      if (matched.length > 0) {
        setSelectedProductNames((prev) => {
          const next = new Set(prev);
          for (const m of matched) next.add(m);
          return next;
        });
        const nextCsv = remaining.join(", ");
        customSkusRef.current = nextCsv;
        setCustomSkusCsv(nextCsv);
      }
    },
    [reconcileSkusWithCatalog],
  );

  const applyTemplatePreset = (preset: PlanTemplatePreset) => {
    setActiveTemplateKey(preset.key);
    const trimmedName = name.trim();
    if (!trimmedName || PRESET_LABEL_SET.has(trimmedName)) {
      setName(preset.label);
    }
    setBrief(preset.values.conceptBrief ?? "");
    const presetChannels = normalizeFormChannels(preset.values.activationTypes);
    setChannels(presetChannels);
    staffingTouchedRef.current = false;
    const presetStaffing: PlanStaffingSpec = preset.values.staffing
      ? {
          ...EMPTY_PLAN_STAFFING,
          ...defaultStaffingForChannels(presetChannels),
          ...preset.values.staffing,
          needsBas:
            preset.values.staffing.needsBas ??
            defaultStaffingForChannels(presetChannels).needsBas,
        }
      : defaultStaffingForChannels(presetChannels);
    hydrateStaffing(presetStaffing);
    setStage(
      isClient && !isAdmin
        ? "proposed"
        : normalizeFormStage(preset.values.stage),
    );
    setTargetCount(
      preset.values.targetCount != null
        ? String(preset.values.targetCount)
        : "",
    );
    setTargetSamples(
      preset.values.targetSamples != null
        ? String(preset.values.targetSamples)
        : "",
    );
    setTargetUnitsSold(
      preset.values.targetUnitsSold != null
        ? String(preset.values.targetUnitsSold)
        : "",
    );
    setTargetCases(
      preset.values.targetCases != null
        ? String(preset.values.targetCases)
        : "",
    );
    if (!startDate && !endDate) {
      const window30 = computePlanDatePreset("next_30d");
      setStartDate(window30.startDate);
      setEndDate(window30.endDate);
    }
  };

  const resetTemplatePreset = () => {
    setActiveTemplateKey(null);
    if (PRESET_LABEL_SET.has(name.trim())) {
      setName("");
    }
    setBrief("");
    setChannels(["retail"]);
    staffingTouchedRef.current = false;
    hydrateStaffing(defaultStaffingForChannels(["retail"]));
    setStage(isClient && !isAdmin ? "proposed" : "active");
    setStartDate("");
    setEndDate("");
    setTargetCount("");
    setTargetSamples("");
    setTargetUnitsSold("");
    setTargetCases("");
    setBudgetDollars("");
  };

  const datePresetWindows = useMemo(
    () =>
      open
        ? PLAN_DATE_PRESETS.map((preset) => ({
            ...preset,
            ...computePlanDatePreset(preset.key),
          }))
        : [],
    [open],
  );

  const toggleChannel = (key: PlanChannelKey) => {
    const prev = channelsRef.current;
    let next: PlanChannelKey[];
    if (prev.includes(key)) {
      if (prev.length === 1) return;
      next = prev.filter((c) => c !== key);
    } else {
      next = PLAN_CHANNEL_ORDER.filter((c) => prev.includes(c) || c === key);
    }
    channelsRef.current = next;
    setChannels(next);
    if (!staffingTouchedRef.current) {
      const nextDefaults = defaultStaffingForChannels(next);
      setNeedsBas(nextDefaults.needsBas);
      if (nextDefaults.needsBas) {
        setBasPerActivation((cur) =>
          cur.trim() ? cur : String(nextDefaults.basPerActivation ?? 1),
        );
        setDefaultStartTime((cur) => cur || nextDefaults.defaultStartTime);
        setDefaultEndTime((cur) => cur || nextDefaults.defaultEndTime);
      }
    }
  };

  const toggleProductSku = useCallback((productName: string) => {
    setSelectedProductNames((prev) => {
      const next = new Set(prev);
      if (next.has(productName)) next.delete(productName);
      else next.add(productName);
      return next;
    });
  }, []);

  const selectedStatesUpper = useMemo(
    () =>
      new Set(
        parseCsvValues(marketsCsv).map((m) => normalizeChipToken(m, "state")),
      ),
    [marketsCsv],
  );

  const toggleStateSuggestion = (stateCode: string) => {
    setMarketsCsv((prev) => {
      const current = parseCsvValues(prev).map((m) =>
        normalizeChipToken(m, "state"),
      );
      const target = stateCode.toUpperCase();
      const exists = current.some((s) => s.toUpperCase() === target);
      const next = exists
        ? current.filter((s) => s.toUpperCase() !== target)
        : [...current, target];
      return next.join(", ");
    });
  };

  const selectedRetailersLower = useMemo(
    () => new Set(parseCsvValues(retailersCsv).map((r) => r.toLowerCase())),
    [retailersCsv],
  );

  const toggleRetailerSuggestion = (retailer: string) => {
    setRetailersCsv((prev) => {
      const current = parseCsvValues(prev);
      const key = retailer.toLowerCase();
      const exists = current.some((r) => r.toLowerCase() === key);
      const next = exists
        ? current.filter((r) => r.toLowerCase() !== key)
        : [...current, retailer];
      return next.join(", ");
    });
  };

  const hasAccountStates = useMemo(
    () => stores.some((s) => /^[A-Z]{2}$/.test(s.stateCode)),
    [stores],
  );

  const includesSeeding = channels.includes("product_seeding");
  const includesStaffed = channels.some((c) => c !== "product_seeding");
  const targetLabel = targetInputLabelForChannels(channels);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    if (!cleanName) {
      showAlert("Give this plan a name before saving.", "warning");
      return;
    }

    const rawMarkets = parseCsvValues(marketsCsv);
    const invalidMarket = rawMarkets.find(
      (m) => validateChipToken(m, "state") !== null,
    );
    if (invalidMarket) {
      showAlert(
        validateChipToken(invalidMarket, "state") ||
          `"${invalidMarket}" is not a valid US state.`,
        "warning",
      );
      return;
    }
    const markets = Array.from(
      new Set(rawMarkets.map((m) => normalizeChipToken(m, "state"))),
    );
    const focusRetailers = parseCsvValues(retailersCsv);
    const focusSkus = Array.from(
      new Set([
        ...Array.from(selectedProductNames),
        ...parseCsvValues(customSkusCsv),
      ]),
    );

    const parsedTargetCount = parseOptionalInt(targetCount);
    const parsedTargetSamples = parseOptionalInt(targetSamples);
    const parsedTargetUnits = parseOptionalInt(targetUnitsSold);
    const parsedTargetCases = parseOptionalInt(targetCases);
    const parsedBudget = parseOptionalFloat(budgetDollars);
    const parsedBasPerStop = parseOptionalInt(basPerActivation);
    const staffingSpec: PlanStaffingSpec = needsBas
      ? {
          needsBas: true,
          basPerActivation:
            parsedBasPerStop && parsedBasPerStop > 0 ? parsedBasPerStop : 1,
          defaultStartTime,
          defaultEndTime,
          loadInTime: loadInTime.trim(),
          attireAndRequirements: attireAndRequirements.trim(),
          assetsAndGear: assetsAndGear.trim(),
          staffingScope: staffingScope.trim(),
        }
      : { ...EMPTY_PLAN_STAFFING, needsBas: false };
    const composedBrief = composePlanStaffingBrief(brief, staffingSpec, {
      includeUnstaffedMarker: includesStaffed,
    });

    if (mode === "create") {
      commitCreate({
        variables: {
          input: {
            tenantId: tenantId || undefined,
            name: cleanName,
            conceptBrief: composedBrief,
            startDate: startDate || null,
            endDate: endDate || null,
            markets,
            activationTypes: channels,
            stage,
            targetCount: parsedTargetCount,
            targetSamples: parsedTargetSamples,
            targetUnitsSold: parsedTargetUnits,
            targetCases: parsedTargetCases,
            budgetDollars: parsedBudget,
            focusRetailers,
            focusSkus,
          },
        },
        onCompleted: (resp) => {
          const res = resp.createActivationPlan;
          if (!res?.success) {
            showAlert(res?.message || "Could not create plan.", "error");
            return;
          }
          showAlert("Plan created.", "success");
          onOpenChange(false);
          onSaved({ uuid: res.activationPlan?.uuid ?? null });
        },
        onError: (err) => {
          showAlert(err.message || "Could not create plan.", "error");
        },
      });
      return;
    }

    if (!planId) return;
    commitUpdate({
      variables: {
        input: {
          id: planId,
          name: cleanName,
          conceptBrief: composedBrief,
          startDate: startDate || "",
          endDate: endDate || "",
          markets,
          activationTypes: channels,
          stage,
          targetCount: parsedTargetCount ?? undefined,
          clearTargetCount: parsedTargetCount === null,
          targetSamples: parsedTargetSamples ?? undefined,
          clearTargetSamples: parsedTargetSamples === null,
          targetUnitsSold: parsedTargetUnits ?? undefined,
          clearTargetUnitsSold: parsedTargetUnits === null,
          targetCases: parsedTargetCases ?? undefined,
          clearTargetCases: parsedTargetCases === null,
          budgetDollars: parsedBudget ?? undefined,
          clearBudgetDollars: parsedBudget === null,
          focusRetailers,
          focusSkus,
          ...(isAdmin && ownerOptions.length > 0
            ? ownerId
              ? { ownerId }
              : { clearOwner: true }
            : {}),
        },
      },
      onCompleted: (resp) => {
        const res = resp.updateActivationPlan;
        if (!res?.success) {
          showAlert(res?.message || "Could not update plan.", "error");
          return;
        }
        showAlert("Plan updated.", "success");
        onOpenChange(false);
        onSaved({ uuid: res.activationPlan?.uuid ?? null });
      },
      onError: (err) => {
        showAlert(err.message || "Could not update plan.", "error");
      },
    });
  };

  const formId =
    mode === "create" ? "create-plan-sheet-form" : "edit-plan-sheet-form";

  return (
    <SparkSheet
      open={open}
      onOpenChange={(next) => {
        if (!saving) onOpenChange(next);
      }}
      dismissDisabled={saving}
      side="right"
      size="lg"
      eyebrow="Campaign Plan"
      title={
        mode === "create" ? "Create activation plan" : "Edit activation plan"
      }
      footer={
        <div className="flex items-center justify-end gap-2">
          <SparkGhostButton
            disabled={saving}
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </SparkGhostButton>
          <SparkPrimaryButton type="submit" form={formId} disabled={saving}>
            {saving
              ? mode === "create"
                ? "Creating…"
                : "Saving…"
              : mode === "create"
                ? "Create plan"
                : "Save changes"}
          </SparkPrimaryButton>
        </div>
      }
    >
      <form id={formId} onSubmit={handleSubmit} className="space-y-6 pb-2">
        {/* 0. In-drawer Template Preset Strip (create mode) */}
        {mode === "create" ? (
          <section
            className="rounded-xl p-3.5 space-y-2.5"
            style={{
              background: "var(--spark-surface-2)",
              border: "1px solid var(--spark-border)",
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <span
                className="text-[11px] font-semibold uppercase tracking-[0.06em] inline-flex items-center gap-1.5"
                style={META_STYLE}
              >
                <CalendarRange size={12} strokeWidth={1.65} aria-hidden="true" />
                Start from template
              </span>
              {activeTemplateKey ? (
                <button
                  type="button"
                  onClick={resetTemplatePreset}
                  className="inline-flex items-center gap-1 text-[11px] font-medium hover:underline cursor-pointer"
                  style={{
                    background: "transparent",
                    border: "none",
                    padding: 0,
                    color: "var(--spark-text-secondary)",
                  }}
                >
                  <RotateCcw size={11} aria-hidden="true" />
                  Reset
                </button>
              ) : null}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {PLAN_TEMPLATE_PRESETS.map((preset) => {
                const active = activeTemplateKey === preset.key;
                return (
                  <button
                    key={preset.key}
                    type="button"
                    aria-pressed={active}
                    onClick={() => applyTemplatePreset(preset)}
                    className={`plans-chip text-xs ${active ? "plans-chip-on" : ""}`}
                    title={preset.description}
                  >
                    {active ? "✓ " : ""}
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </section>
        ) : null}

        {/* 1. Basics */}
        <section className="space-y-3">
          <label className="block">
            <span className={LABEL_CLS} style={META_STYLE}>
              Plan name *
            </span>
            <input
              className="plans-input"
              placeholder="e.g. Q3 Texas Retail + Case Drop Blitz"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              autoFocus={mode === "create"}
            />
          </label>
          <label className="block">
            <span className={LABEL_CLS} style={META_STYLE}>
              Objective &amp; brief
            </span>
            <textarea
              className="plans-input min-h-[76px] resize-y"
              placeholder="Launch goals, key retail banners, target velocity, or buyer story…"
              value={brief}
              onChange={(e) => setBrief(e.target.value)}
            />
          </label>
        </section>

        {/* 2. Channels (2x2 visual cards) */}
        <section>
          <div className="flex items-center justify-between gap-2 mb-2">
            <span className={LABEL_CLS.replace("mb-1.5", "")} style={META_STYLE}>
              Activation channels
            </span>
            <span className="text-[11px]" style={META_STYLE}>
              Select one or combine multiple
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {PLAN_CHANNEL_ORDER.map((key) => {
              const info = PLAN_CHANNELS[key];
              const on = channels.includes(key);
              return (
                <button
                  key={key}
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggleChannel(key)}
                  className="text-left rounded-xl p-3 transition cursor-pointer flex items-start gap-2.5"
                  style={{
                    background: on ? info.badgeBg : "var(--spark-surface)",
                    border: on
                      ? `1.5px solid ${info.pinColor}`
                      : "1px solid var(--spark-border)",
                  }}
                >
                  <span
                    className="mt-0.5 inline-flex items-center justify-center rounded-lg shrink-0"
                    style={{
                      width: 28,
                      height: 28,
                      background: on
                        ? info.pinColor
                        : "rgba(var(--spark-ink-rgb), 0.06)",
                      color: on ? "#ffffff" : "var(--spark-text-secondary)",
                    }}
                  >
                    {on ? (
                      <Check size={14} strokeWidth={2.5} />
                    ) : (
                      CHANNEL_ICONS[key]
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span
                      className="block text-sm font-semibold leading-tight"
                      style={{ color: "var(--spark-text)" }}
                    >
                      {info.label}
                    </span>
                    <span
                      className="block text-xs mt-0.5 leading-snug"
                      style={{ color: "var(--spark-text-secondary)" }}
                    >
                      {info.description}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {/* 2b. Brand Ambassador (BA) & Field Staffing */}
        <section
          className="rounded-xl p-4 space-y-3.5"
          style={{
            background: "var(--spark-surface-2)",
            border: "1px solid var(--spark-border)",
          }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span
                className="text-[11px] font-semibold uppercase tracking-[0.06em] inline-flex items-center gap-1.5"
                style={META_STYLE}
              >
                <Users size={12} strokeWidth={2} aria-hidden="true" />
                Brand Ambassador (BA) &amp; field staffing
              </span>
              <p
                className="text-xs mt-0.5 leading-snug"
                style={{ color: "var(--spark-text-secondary)" }}
              >
                {needsBas
                  ? "Set default BA headcount, shift hours, dress code, and gear — auto-fills stops added to this plan."
                  : "Stops on this plan default to unstaffed / client-run (you can still enable BAs on individual stops)."}
              </p>
            </div>
            <div
              className="inline-flex items-center gap-1.5"
              role="radiogroup"
              aria-label="Brand Ambassador staffing required"
            >
              <button
                type="button"
                role="radio"
                aria-checked={needsBas}
                onClick={() => {
                  staffingTouchedRef.current = true;
                  setNeedsBas(true);
                  if (!basPerActivation.trim()) {
                    const fallback = defaultStaffingForChannels(channels);
                    setBasPerActivation(
                      String(fallback.basPerActivation ?? 1),
                    );
                  }
                }}
                className={`plans-chip text-xs ${needsBas ? "plans-chip-on" : ""}`}
              >
                Ignite BAs required
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={!needsBas}
                onClick={() => {
                  staffingTouchedRef.current = true;
                  setNeedsBas(false);
                }}
                className={`plans-chip text-xs ${!needsBas ? "plans-chip-on" : ""}`}
              >
                No Ignite BAs
              </button>
            </div>
          </div>

          {needsBas ? (
            <div className="space-y-3 pt-1">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <label className="block">
                  <span
                    className="block text-xs font-medium mb-1"
                    style={META_STYLE}
                  >
                    BAs per stop
                  </span>
                  <input
                    type="number"
                    min={1}
                    max={50}
                    step={1}
                    className="plans-input tab-num"
                    placeholder="e.g. 2"
                    value={basPerActivation}
                    onChange={(e) => {
                      staffingTouchedRef.current = true;
                      setBasPerActivation(e.target.value);
                    }}
                  />
                </label>
                <label className="block">
                  <span
                    className="block text-xs font-medium mb-1"
                    style={META_STYLE}
                  >
                    Typical shift start
                  </span>
                  <TimeSlotSelect
                    value={defaultStartTime}
                    onChange={(v) => {
                      staffingTouchedRef.current = true;
                      setDefaultStartTime(v);
                    }}
                    className="plans-input"
                    aria-label="Typical shift start"
                  />
                </label>
                <label className="block">
                  <span
                    className="block text-xs font-medium mb-1"
                    style={META_STYLE}
                  >
                    Typical shift end
                  </span>
                  <TimeSlotSelect
                    value={defaultEndTime}
                    onChange={(v) => {
                      staffingTouchedRef.current = true;
                      setDefaultEndTime(v);
                    }}
                    className="plans-input"
                    aria-label="Typical shift end"
                  />
                </label>
                <label className="block">
                  <span
                    className="block text-xs font-medium mb-1"
                    style={META_STYLE}
                  >
                    Load-in / arrival
                  </span>
                  <input
                    className="plans-input"
                    placeholder="e.g. 30 min prior"
                    value={loadInTime}
                    onChange={(e) => {
                      staffingTouchedRef.current = true;
                      setLoadInTime(e.target.value);
                    }}
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block">
                  <span
                    className="block text-xs font-medium mb-1"
                    style={META_STYLE}
                  >
                    Dress code &amp; BA requirements
                  </span>
                  <input
                    className="plans-input"
                    placeholder="e.g. Brand tee + black bottoms, TIPS / food-handler"
                    value={attireAndRequirements}
                    onChange={(e) => {
                      staffingTouchedRef.current = true;
                      setAttireAndRequirements(e.target.value);
                    }}
                  />
                </label>
                <label className="block">
                  <span
                    className="block text-xs font-medium mb-1"
                    style={META_STYLE}
                  >
                    Gear &amp; event assets needed
                  </span>
                  <input
                    className="plans-input"
                    placeholder="e.g. 10x10 tent, 6ft table, cooler + ice, cups"
                    value={assetsAndGear}
                    onChange={(e) => {
                      staffingTouchedRef.current = true;
                      setAssetsAndGear(e.target.value);
                    }}
                  />
                </label>
              </div>

              <label className="block">
                <span
                  className="block text-xs font-medium mb-1"
                  style={META_STYLE}
                >
                  BA role &amp; on-site scope
                </span>
                <textarea
                  className="plans-input min-h-[60px] resize-y"
                  placeholder="e.g. Pour chilled 4oz samples, hit talking points, track units moved, and snap display + crowd photos…"
                  value={staffingScope}
                  onChange={(e) => {
                    staffingTouchedRef.current = true;
                    setStaffingScope(e.target.value);
                  }}
                />
              </label>
            </div>
          ) : null}
        </section>

        {/* 3. Stage & Dates */}
        <section
          className="rounded-xl p-4 space-y-4"
          style={{
            background: "var(--spark-surface-2)",
            border: "1px solid var(--spark-border)",
          }}
        >
          <div>
            <span className={LABEL_CLS} style={META_STYLE}>
              Lifecycle stage
            </span>
            <div
              className="flex flex-wrap gap-2"
              role="radiogroup"
              aria-label="Plan stage"
            >
              {STAGE_ORDER.map((s) => {
                const active = stage === s;
                return (
                  <button
                    key={s}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => setStage(s)}
                    className={`plans-chip ${active ? "plans-chip-on" : ""}`}
                  >
                    {PLAN_STAGES[s].label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <span
                className="text-[11px] font-medium inline-flex items-center gap-1 mr-1"
                style={META_STYLE}
              >
                <Calendar size={11} aria-hidden="true" />
                Quick window:
              </span>
              {datePresetWindows.map((preset) => {
                const active =
                  startDate === preset.startDate && endDate === preset.endDate;
                return (
                  <button
                    key={preset.key}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      setStartDate(preset.startDate);
                      setEndDate(preset.endDate);
                    }}
                    className={`plans-chip text-[11px] ${active ? "plans-chip-on" : ""}`}
                    style={{ padding: "0.22rem 0.6rem" }}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block">
                <span className={LABEL_CLS} style={META_STYLE}>
                  Start date
                </span>
                <input
                  type="date"
                  className="plans-input cursor-pointer"
                  value={startDate}
                  onClick={openNativeDatePicker}
                  onChange={(e) => setStartDate(e.target.value)}
                />
              </label>
              <label className="block">
                <span className={LABEL_CLS} style={META_STYLE}>
                  End date
                </span>
                <input
                  type="date"
                  className="plans-input cursor-pointer"
                  value={endDate}
                  onClick={openNativeDatePicker}
                  onChange={(e) => setEndDate(e.target.value)}
                />
              </label>
            </div>
          </div>
        </section>

        {/* 4. Goals & Budget */}
        <section className="space-y-3">
          <span className={LABEL_CLS.replace("mb-1.5", "")} style={META_STYLE}>
            Targets &amp; budget
          </span>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <label className="block">
              <span
                className="block text-xs font-medium mb-1"
                style={META_STYLE}
              >
                {targetLabel}
              </span>
              <input
                type="number"
                min={0}
                className="plans-input"
                placeholder="e.g. 24"
                value={targetCount}
                onChange={(e) => setTargetCount(e.target.value)}
              />
            </label>
            <label className="block">
              <span
                className="block text-xs font-medium mb-1"
                style={META_STYLE}
              >
                Budget ($)
              </span>
              <input
                type="number"
                min={0}
                step="any"
                className="plans-input"
                placeholder="e.g. 15000"
                value={budgetDollars}
                onChange={(e) => setBudgetDollars(e.target.value)}
              />
            </label>
            {includesSeeding ? (
              <label className="block">
                <span
                  className="block text-xs font-medium mb-1"
                  style={META_STYLE}
                >
                  Target cases
                </span>
                <input
                  type="number"
                  min={0}
                  className="plans-input"
                  placeholder="e.g. 60"
                  value={targetCases}
                  onChange={(e) => setTargetCases(e.target.value)}
                />
              </label>
            ) : null}
            {includesStaffed ? (
              <>
                <label className="block">
                  <span
                    className="block text-xs font-medium mb-1"
                    style={META_STYLE}
                  >
                    Sample goal
                  </span>
                  <input
                    type="number"
                    min={0}
                    className="plans-input"
                    placeholder="e.g. 5000"
                    value={targetSamples}
                    onChange={(e) => setTargetSamples(e.target.value)}
                  />
                </label>
                <label className="block">
                  <span
                    className="block text-xs font-medium mb-1"
                    style={META_STYLE}
                  >
                    Units sold goal
                  </span>
                  <input
                    type="number"
                    min={0}
                    className="plans-input"
                    placeholder="e.g. 800"
                    value={targetUnitsSold}
                    onChange={(e) => setTargetUnitsSold(e.target.value)}
                  />
                </label>
              </>
            ) : null}
          </div>
        </section>

        {/* 5. Markets, Retailers & Focus SKUs */}
        <section className="space-y-4">
          <div>
            <span className={LABEL_CLS} style={META_STYLE}>
              Target markets (US states)
            </span>
            <ChipInput
              value={marketsCsv}
              onChange={setMarketsCsv}
              mode="state"
              placeholder="Type state names or codes like Texas, CA, FL and press Enter…"
              ariaLabel="Target markets"
            />
            {stateSuggestions.length > 0 ? (
              <div className="mt-2">
                <p
                  className="text-[11px] mb-1.5 flex items-center gap-1"
                  style={META_STYLE}
                >
                  <MapPin size={11} aria-hidden="true" />
                  {hasAccountStates
                    ? "Quick-add from your Account Map:"
                    : "Common markets:"}
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {stateSuggestions.slice(0, 10).map((st) => {
                    const active = selectedStatesUpper.has(st);
                    return (
                      <button
                        key={st}
                        type="button"
                        aria-pressed={active}
                        onClick={() => toggleStateSuggestion(st)}
                        className={`plans-chip text-[11px] ${active ? "plans-chip-on" : ""}`}
                        style={{ padding: "0.24rem 0.65rem" }}
                      >
                        {active ? "✓ " : "+ "}
                        {st}
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : null}
          </div>

          <div>
            <span className={LABEL_CLS} style={META_STYLE}>
              Focus retailers &amp; accounts
            </span>
            <ChipInput
              value={retailersCsv}
              onChange={setRetailersCsv}
              mode="text"
              placeholder="Add chains or recipient groups (e.g. Whole Foods, H-E-B, Equinox)…"
              ariaLabel="Focus retailers"
            />
            {retailerSuggestions.length > 0 ? (
              <div className="mt-2">
                <p
                  className="text-[11px] mb-1.5 flex items-center gap-1"
                  style={META_STYLE}
                >
                  <MapPin size={11} aria-hidden="true" />
                  Quick-add from your Account Map:
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {retailerSuggestions.slice(0, 8).map((retailer) => {
                    const active = selectedRetailersLower.has(
                      retailer.toLowerCase(),
                    );
                    return (
                      <button
                        key={retailer}
                        type="button"
                        aria-pressed={active}
                        onClick={() => toggleRetailerSuggestion(retailer)}
                        className={`plans-chip text-[11px] ${active ? "plans-chip-on" : ""}`}
                        style={{ padding: "0.24rem 0.65rem" }}
                      >
                        {active ? "✓ " : "+ "}
                        {retailer}
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : null}
          </div>

          <div>
            <span className={LABEL_CLS} style={META_STYLE}>
              Focus SKUs
            </span>
            {open ? (
              <ErrorBoundary fallback={null}>
                <Suspense fallback={null}>
                  <CatalogSkuChips
                    tenantId={tenantId}
                    selectedProductNames={selectedProductNames}
                    onToggleProductSku={toggleProductSku}
                    onCatalogLoaded={handleCatalogLoaded}
                  />
                </Suspense>
              </ErrorBoundary>
            ) : null}
            <ChipInput
              value={customSkusCsv}
              onChange={setCustomSkusCsv}
              mode="text"
              placeholder={
                hasCatalogProducts
                  ? "Add any extra/upcoming SKU not in catalog…"
                  : "Type SKU names and press Enter…"
              }
              ariaLabel="Additional focus SKUs"
            />
          </div>
        </section>

        {/* 6. Admin Owner Picker (edit mode only) */}
        {mode === "edit" && isAdmin && ownerOptions.length > 0 ? (
          <section>
            <label className="block">
              <span className={LABEL_CLS} style={META_STYLE}>
                Plan owner
              </span>
              <select
                className="plans-input"
                value={ownerId}
                onChange={(e) => setOwnerId(e.target.value)}
              >
                <option value="">Unassigned</option>
                {ownerOptions.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>
          </section>
        ) : null}
      </form>
    </SparkSheet>
  );
};

export default PlanFormSheet;
