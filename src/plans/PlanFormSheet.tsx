import React, { useEffect, useMemo, useState } from "react";
import { useMutation } from "react-relay/hooks";
import {
  Check,
  MapPin,
  Package,
  Sparkles,
  Store,
  Users,
} from "lucide-react";
import SparkSheet from "@/shared/SparkSheet";
import SparkPrimaryButton from "@/shared/SparkPrimaryButton";
import SparkGhostButton from "@/shared/SparkGhostButton";
import { ChipInput } from "@/motion/ChipInput";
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
  normalizeFormChannels,
  normalizeFormStage,
  parseCsvValues,
  type PlanFormInitialValues,
} from "./planFormTypes";
import { usePlanAccountStores } from "./usePlanAccountStores";

const STAGE_ORDER: readonly PlanStageKey[] = [
  "draft",
  "proposed",
  "active",
  "completed",
];

const CHANNEL_ICONS: Record<PlanChannelKey, React.ReactNode> = {
  retail: <Store size={15} strokeWidth={2} />,
  event_activation: <Sparkles size={15} strokeWidth={2} />,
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

export const PlanFormSheet: React.FC<PlanFormSheetProps> = ({
  open,
  onOpenChange,
  mode,
  tenantId,
  planId,
  isAdmin = false,
  initialValues,
  ownerOptions = [],
  onSaved,
}) => {
  const { showAlert } = useAlertStore();
  const products = useTenantProducts(tenantId);
  const { retailerSuggestions } = usePlanAccountStores(tenantId, open);

  const [commitCreate, creating] = useMutation<CreatePlanType>(
    CreateActivationPlanMutation,
  );
  const [commitUpdate, updating] = useMutation<UpdatePlanType>(
    UpdateActivationPlanMutation,
  );
  const saving = creating || updating;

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
  const [ownerId, setOwnerId] = useState("");

  const catalogNameLookup = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of products) {
      map.set(p.name.trim().toLowerCase(), p.name.trim());
    }
    return map;
  }, [products]);

  useEffect(() => {
    if (!open) return;
    const init = initialValues ?? {};
    setName(init.name ?? "");
    setBrief(init.conceptBrief ?? "");
    setChannels(normalizeFormChannels(init.activationTypes));
    setStage(normalizeFormStage(init.stage));
    setStartDate(init.startDate ? init.startDate.slice(0, 10) : "");
    setEndDate(init.endDate ? init.endDate.slice(0, 10) : "");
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

    const matchedCatalog = new Set<string>();
    const unmatchedSkus: string[] = [];
    for (const sku of init.focusSkus ?? []) {
      const clean = sku.trim();
      if (!clean) continue;
      const canonical = catalogNameLookup.get(clean.toLowerCase());
      if (canonical) {
        matchedCatalog.add(canonical);
      } else {
        unmatchedSkus.push(clean);
      }
    }
    setSelectedProductNames(matchedCatalog);
    setCustomSkusCsv(unmatchedSkus.join(", "));
  }, [open, initialValues, catalogNameLookup]);

  const toggleChannel = (key: PlanChannelKey) => {
    setChannels((prev) => {
      if (prev.includes(key)) {
        if (prev.length === 1) return prev;
        return prev.filter((c) => c !== key);
      }
      return PLAN_CHANNEL_ORDER.filter(
        (c) => prev.includes(c) || c === key,
      );
    });
  };

  const toggleProductSku = (productName: string) => {
    setSelectedProductNames((prev) => {
      const next = new Set(prev);
      if (next.has(productName)) next.delete(productName);
      else next.add(productName);
      return next;
    });
  };

  const selectedRetailersLower = useMemo(
    () => new Set(parseCsvValues(retailersCsv).map((r) => r.toLowerCase())),
    [retailersCsv],
  );

  const toggleRetailerSuggestion = (retailer: string) => {
    const current = parseCsvValues(retailersCsv);
    const key = retailer.toLowerCase();
    const exists = current.some((r) => r.toLowerCase() === key);
    const next = exists
      ? current.filter((r) => r.toLowerCase() !== key)
      : [...current, retailer];
    setRetailersCsv(next.join(", "));
  };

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

    const markets = parseCsvValues(marketsCsv).map((m) => m.toUpperCase());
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

    if (mode === "create") {
      commitCreate({
        variables: {
          input: {
            tenantId: tenantId || undefined,
            name: cleanName,
            conceptBrief: brief.trim(),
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
          conceptBrief: brief.trim(),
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

  const formId = mode === "create" ? "create-plan-sheet-form" : "edit-plan-sheet-form";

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
      title={mode === "create" ? "Create activation plan" : "Edit activation plan"}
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
                    {on ? <Check size={14} strokeWidth={2.5} /> : CHANNEL_ICONS[key]}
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
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Plan stage">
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

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block">
              <span className={LABEL_CLS} style={META_STYLE}>
                Start date
              </span>
              <input
                type="date"
                className="plans-input"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
              />
            </label>
            <label className="block">
              <span className={LABEL_CLS} style={META_STYLE}>
                End date
              </span>
              <input
                type="date"
                className="plans-input"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
              />
            </label>
          </div>
        </section>

        {/* 4. Goals & Budget */}
        <section className="space-y-3">
          <span className={LABEL_CLS.replace("mb-1.5", "")} style={META_STYLE}>
            Targets &amp; budget
          </span>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <label className="block">
              <span className="block text-xs font-medium mb-1" style={META_STYLE}>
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
              <span className="block text-xs font-medium mb-1" style={META_STYLE}>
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
                <span className="block text-xs font-medium mb-1" style={META_STYLE}>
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
                  <span className="block text-xs font-medium mb-1" style={META_STYLE}>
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
                  <span className="block text-xs font-medium mb-1" style={META_STYLE}>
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
              placeholder="Type state codes like TX, CA, FL and press Enter…"
              ariaLabel="Target markets"
            />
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
                <p className="text-[11px] mb-1.5 flex items-center gap-1" style={META_STYLE}>
                  <MapPin size={11} />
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
            {products.length > 0 ? (
              <div className="flex flex-wrap gap-1.5 mb-2 max-h-32 overflow-y-auto p-0.5">
                {products.map((p) => {
                  const cleanName = p.name.trim();
                  const on = selectedProductNames.has(cleanName);
                  return (
                    <button
                      key={p.id}
                      type="button"
                      aria-pressed={on}
                      onClick={() => toggleProductSku(cleanName)}
                      className={`plans-chip text-xs ${on ? "plans-chip-on" : ""}`}
                    >
                      {on ? "✓ " : ""}
                      {cleanName}
                    </button>
                  );
                })}
              </div>
            ) : null}
            <ChipInput
              value={customSkusCsv}
              onChange={setCustomSkusCsv}
              mode="text"
              placeholder={
                products.length > 0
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
