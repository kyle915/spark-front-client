/**
 * Fast inline slide-over drawer to add a Retail Sampling, Event Activation,
 * Field Sampling, or Product Seeding / Case Drop stop directly onto a plan.
 */

import React, { useEffect, useMemo, useState } from "react";
import { useMutation } from "react-relay/hooks";
import SparkSheet from "@/shared/SparkSheet";
import SparkPrimaryButton from "@/shared/SparkPrimaryButton";
import SparkGhostButton from "@/shared/SparkGhostButton";
import TimeSlotSelect from "@/components/inputs/TimeSlotSelect";
import { useTenantProducts } from "@/hooks/useTenantProducts";
import { useAlertStore } from "@/store/alertStore";
import { AddPlanActivationMutation } from "@/api/mutations/AddPlanActivationMutation";
import type { AddPlanActivationMutation as AddPlanActivationMutationType } from "@api/mutations/__generated__/AddPlanActivationMutation.graphql";
import {
  PLAN_CHANNELS,
  PLAN_CHANNEL_ORDER,
  isPlanChannelKey,
  type PlanChannelKey,
} from "./planChannels";

export interface AddPlanActivationSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  planId: string;
  planName: string;
  tenantId: string | null;
  planChannels?: readonly string[];
  defaultDate?: string | null;
  defaultStateCode?: string | null;
  focusSkus?: readonly string[];
  onAdded: () => void;
}

const META = { color: "var(--spark-text-meta)" } as const;
const LABEL = "block text-xs font-semibold uppercase tracking-wider mb-1.5";

function todayIso(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export const AddPlanActivationSheet: React.FC<AddPlanActivationSheetProps> = ({
  open,
  onOpenChange,
  planId,
  planName,
  tenantId,
  planChannels = [],
  defaultDate,
  defaultStateCode,
  focusSkus = [],
  onAdded,
}) => {
  const { showAlert } = useAlertStore();
  const products = useTenantProducts(tenantId);
  const [commitAdd, inFlight] = useMutation<AddPlanActivationMutationType>(
    AddPlanActivationMutation,
  );

  const preferredChannel: PlanChannelKey = useMemo(() => {
    const firstValid = planChannels.find(isPlanChannelKey);
    return firstValid ?? "retail";
  }, [planChannels]);

  const [channel, setChannel] = useState<PlanChannelKey>(preferredChannel);
  const [venueName, setVenueName] = useState("");
  const [address, setAddress] = useState("");
  const [city, setCity] = useState("");
  const [stateCode, setStateCode] = useState(defaultStateCode ?? "");
  const [date, setDate] = useState(defaultDate || todayIso());
  const [startTime, setStartTime] = useState("12:00");
  const [endTime, setEndTime] = useState("16:00");
  const [dropOnly, setDropOnly] = useState(true);
  const [casesToDrop, setCasesToDrop] = useState("2");
  const [baCount, setBaCount] = useState("1");
  const [onsitePoc, setOnsitePoc] = useState("");
  const [selectedProductIds, setSelectedProductIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [notes, setNotes] = useState("");

  useEffect(() => {
    if (!open) return;
    setChannel(preferredChannel);
    setDate(defaultDate || todayIso());
    setStateCode(defaultStateCode ?? "");
    setDropOnly(preferredChannel === "product_seeding");
  }, [open, preferredChannel, defaultDate, defaultStateCode]);

  // Pre-select products that match plan focusSkus when the sheet opens and nothing is selected yet.
  useEffect(() => {
    if (!open || focusSkus.length === 0 || products.length === 0) return;
    const focusLower = new Set(focusSkus.map((s) => s.trim().toLowerCase()));
    const matched = products
      .filter((p) => focusLower.has(p.name.trim().toLowerCase()))
      .map((p) => p.id);
    if (matched.length > 0) {
      setSelectedProductIds(new Set(matched));
    }
  }, [open, focusSkus, products]);

  const meta = PLAN_CHANNELS[channel];
  const isSeeding = channel === "product_seeding";

  const toggleProduct = (id: string) => {
    setSelectedProductIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const resetForm = () => {
    setVenueName("");
    setAddress("");
    setCity("");
    setOnsitePoc("");
    setNotes("");
    setCasesToDrop(isSeeding ? "2" : "");
    setBaCount("1");
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!venueName.trim() || !address.trim() || !date) {
      showAlert("Venue/recipient, address, and date are required.", "warning");
      return;
    }
    const parsedCases = casesToDrop.trim() ? Number(casesToDrop.trim()) : null;
    const safeCases =
      parsedCases !== null && Number.isFinite(parsedCases) && parsedCases > 0
        ? Math.round(parsedCases)
        : null;
    const parsedBa =
      isSeeding && dropOnly
        ? 0
        : baCount.trim()
          ? Math.max(0, Math.round(Number(baCount.trim()) || 0))
          : null;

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
          startTime: isSeeding && dropOnly ? "10:00" : startTime,
          endTime: isSeeding && dropOnly ? "11:00" : endTime,
          casesToDrop: safeCases,
          baCount: parsedBa,
          onsitePoc: onsitePoc.trim() || null,
          productIds: Array.from(selectedProductIds),
          notes: notes.trim() || null,
        },
      },
      onCompleted: (resp) => {
        const res = resp.addPlanActivation;
        if (!res?.success) {
          showAlert(res?.message || "Could not add activation.", "error");
          return;
        }
        showAlert(res.message || "Added to plan.", "success");
        resetForm();
        onAdded();
        onOpenChange(false);
      },
      onError: (err) => {
        showAlert(err.message || "Could not add activation.", "error");
      },
    });
  };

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
      title="Add activation or case drop"
    >
      <form onSubmit={handleSubmit} className="space-y-5">
        {/* 1. Channel picker */}
        <div>
          <span className={LABEL} style={META}>
            Channel
          </span>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Activation channel">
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
                      setDropOnly(true);
                      if (!casesToDrop) setCasesToDrop("2");
                    } else {
                      setDropOnly(false);
                    }
                  }}
                  className={`plans-chip text-xs ${active ? "plans-chip-on" : ""}`}
                >
                  {info.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* 2. Venue / Account & Address */}
        <div className="space-y-3">
          <label className="block text-sm">
            <span className={LABEL} style={META}>
              {isSeeding
                ? "Recipient / Account / Office name"
                : "Venue / Store / Event name"}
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
              Street address
            </span>
            <input
              className="plans-input"
              placeholder="1600 Abbot Kinney Blvd"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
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
                onChange={(e) => setStateCode(e.target.value.toUpperCase())}
              />
            </label>
          </div>
        </div>

        {/* 3. Date & Shift / Drop mode */}
        <div
          className="rounded-xl p-3.5 space-y-3"
          style={{
            border: "1px solid var(--spark-border)",
            background: "rgba(var(--spark-ink-rgb), 0.02)",
          }}
        >
          {isSeeding ? (
            <label className="flex items-center gap-2.5 text-sm cursor-pointer">
              <input
                type="checkbox"
                checked={dropOnly}
                onChange={(e) => setDropOnly(e.target.checked)}
                className="plans-roster-check"
              />
              <span>
                Drop-off / shipping only (no ambassador shift window required)
              </span>
            </label>
          ) : null}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="block text-sm">
              <span className={LABEL} style={META}>
                {isSeeding ? "Drop / Ship date" : "Date"}
              </span>
              <input
                type="date"
                className="plans-input"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                required
              />
            </label>
            {!(isSeeding && dropOnly) ? (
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
        </div>

        {/* 4. Cases / Staffing / On-site POC */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <label className="block text-sm">
            <span className={LABEL} style={META}>
              {isSeeding ? "Cases to drop / ship" : "Cases allocated (opt.)"}
            </span>
            <input
              type="number"
              min={0}
              step={1}
              className="plans-input"
              placeholder={isSeeding ? "e.g. 5" : "e.g. 2"}
              value={casesToDrop}
              onChange={(e) => setCasesToDrop(e.target.value)}
            />
          </label>
          {!(isSeeding && dropOnly) ? (
            <label className="block text-sm">
              <span className={LABEL} style={META}>
                Ambassadors needed
              </span>
              <input
                type="number"
                min={0}
                step={1}
                className="plans-input"
                placeholder="1"
                value={baCount}
                onChange={(e) => setBaCount(e.target.value)}
              />
            </label>
          ) : null}
          <label
            className={`block text-sm ${
              isSeeding && dropOnly ? "sm:col-span-2" : ""
            }`}
          >
            <span className={LABEL} style={META}>
              {isSeeding ? "Recipient / Contact POC" : "On-site contact (opt.)"}
            </span>
            <input
              className="plans-input"
              placeholder="Name, title, or phone"
              value={onsitePoc}
              onChange={(e) => setOnsitePoc(e.target.value)}
            />
          </label>
        </div>

        {/* 5. Tenant SKUs */}
        {products.length > 0 ? (
          <div>
            <span className={LABEL} style={META}>
              SKUs for this {isSeeding ? "drop" : "activation"} ({selectedProductIds.size}{" "}
              selected)
            </span>
            <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto p-1">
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
                    {p.name}
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}

        {/* 6. Notes */}
        <label className="block text-sm">
          <span className={LABEL} style={META}>
            {isSeeding
              ? "Drop-off / shipping instructions"
              : "Setup & execution notes"}
          </span>
          <textarea
            className="plans-input min-h-[72px]"
            placeholder={
              isSeeding
                ? "Leave with front desk / ask for beverage buyer, snap proof photo of stacked cases."
                : "Booth placement, cooler needs, check-in contact, sampling talking points…"
            }
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </label>

        <div className="flex flex-wrap justify-end gap-2 pt-2">
          <SparkGhostButton
            disabled={inFlight}
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </SparkGhostButton>
          <SparkPrimaryButton type="submit" disabled={inFlight}>
            {inFlight
              ? "Adding…"
              : isSeeding
                ? "Add case drop to plan"
                : `Add ${meta.shortLabel.toLowerCase()} stop`}
          </SparkPrimaryButton>
        </div>
      </form>
    </SparkSheet>
  );
};

export default AddPlanActivationSheet;
