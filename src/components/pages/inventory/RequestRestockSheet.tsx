import React, { useEffect, useRef, useState } from "react";
import { useMutation } from "react-relay/hooks";
import { MapPin, Send } from "lucide-react";
import SparkSheet from "@/shared/SparkSheet";
import SparkPrimaryButton from "@/shared/SparkPrimaryButton";
import SparkGhostButton from "@/shared/SparkGhostButton";
import { useAlertStore } from "@/store/alertStore";
import { RequestRestockShipmentMutation } from "@/api/mutations/RequestRestockShipmentMutation";
import type { RequestRestockShipmentMutation as RequestRestockShipmentMutationType } from "@/api/mutations/__generated__/RequestRestockShipmentMutation.graphql";

export interface RestockTargetStockItem {
  id: string;
  uuid: string;
  market: string;
  storageAddress?: string | null;
  skuLabel?: string | null;
  productName?: string | null;
  unitType: string;
  quantityOnHand: number;
  lowStockThreshold: number;
  estimatedCasesNeeded?: number | null;
  estimatedWeeksOfSupply?: number | null;
  projectedRunoutDate?: string | null;
}

const FIELD_STYLE: React.CSSProperties = {
  border: "1px solid var(--spark-border)",
  background: "var(--spark-field-bg, var(--spark-surface))",
  color: "var(--spark-text)",
};

function defaultCasesRequested(item: RestockTargetStockItem | null): string {
  if (!item) return "10";
  const est = Number(item.estimatedCasesNeeded ?? 0);
  if (Number.isFinite(est) && est > 0) {
    return String(Math.max(1, Math.ceil(est)));
  }
  const deficit = Math.max(item.lowStockThreshold, 10) - item.quantityOnHand;
  return String(Math.max(1, deficit > 0 ? deficit : 10));
}

export const RequestRestockSheet: React.FC<{
  item: RestockTargetStockItem | null;
  tenantId: string;
  onClose: () => void;
  onSuccess?: (message: string) => void;
}> = ({ item, tenantId, onClose, onSuccess }) => {
  const showAlert = useAlertStore((s) => s.showAlert);
  const [commitRestock, requesting] =
    useMutation<RequestRestockShipmentMutationType>(
      RequestRestockShipmentMutation,
    );

  const open = Boolean(item);
  const [recipientEmail, setRecipientEmail] = useState("");
  const [casesRequested, setCasesRequested] = useState("10");
  const [notes, setNotes] = useState("");
  const [formError, setFormError] = useState<string | null>(null);

  const wasOpenIdRef = useRef<string | null>(null);
  useEffect(() => {
    const nextId = item?.id ?? null;
    if (nextId && nextId !== wasOpenIdRef.current) {
      setCasesRequested(defaultCasesRequested(item));
      setNotes("");
      setFormError(null);
    }
    wasOpenIdRef.current = nextId;
  }, [item]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!item) return;
    const cleanEmail = recipientEmail.trim();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(cleanEmail)) {
      setFormError("Enter a valid warehouse, 3PL, or distributor email.");
      return;
    }
    const qty = Number.parseInt(casesRequested, 10);
    if (!Number.isFinite(qty) || qty < 1) {
      setFormError("Enter at least 1 case to request.");
      return;
    }

    setFormError(null);
    commitRestock({
      variables: {
        stockItemId: item.id,
        recipientEmail: cleanEmail,
        casesRequested: qty,
        notes: notes.trim(),
        tenantId,
      },
      onCompleted: (res, errors) => {
        const out = res?.requestRestockShipment;
        if (errors?.length || !out?.ok) {
          const msg =
            out?.message ||
            errors?.[0]?.message ||
            "Could not send restock shipment request.";
          setFormError(msg);
          showAlert(msg, "error");
          return;
        }
        const msg =
          out.message ||
          `Restock request for ${qty} ${qty === 1 ? "case" : "cases"} sent to ${cleanEmail}.`;
        showAlert(msg, "success");
        onSuccess?.(msg);
        onClose();
      },
      onError: (err) => {
        const msg = err.message || "Could not send restock shipment request.";
        setFormError(msg);
        showAlert(msg, "error");
      },
    });
  };

  const skuDisplay = item?.skuLabel || item?.productName || "Sample stock";

  return (
    <SparkSheet
      open={open}
      onOpenChange={(next) => {
        if (!next && !requesting) onClose();
      }}
      side="right"
      size="md"
      eyebrow={item ? `${item.market} · Sample Restock` : "Sample Restock"}
      title={item ? `Request Restock · ${skuDisplay}` : "Request Restock Shipment"}
      dismissDisabled={requesting}
      footer={
        <div className="flex items-center justify-end gap-2">
          <SparkGhostButton
            disabled={requesting}
            onClick={() => onClose()}
          >
            Cancel
          </SparkGhostButton>
          <SparkPrimaryButton
            type="submit"
            form="spark-request-restock-form"
            disabled={requesting || !item}
          >
            <Send size={13.5} strokeWidth={1.9} />
            {requesting ? "Sending request…" : "Send Restock Request"}
          </SparkPrimaryButton>
        </div>
      }
    >
      {item ? (
        <div className="space-y-4 spark-scale">
          <div
            className="rounded-xl p-3.5 space-y-2 text-xs"
            style={{
              background: "var(--spark-surface-2)",
              border: "1px solid var(--spark-border)",
            }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-sm">{skuDisplay}</span>
              <span className="mono tab-num text-[11px]" style={{ color: "var(--spark-text-meta)" }}>
                {item.quantityOnHand} {item.unitType} on hand
                {item.estimatedWeeksOfSupply != null
                  ? ` · ${Number(item.estimatedWeeksOfSupply).toFixed(1)}w runway`
                  : ""}
              </span>
            </div>
            <div className="flex items-start gap-2 pt-1">
              <MapPin
                size={14}
                className="shrink-0 mt-0.5"
                style={{ color: "var(--spark-text-meta)" }}
                aria-hidden="true"
              />
              <div>
                <p
                  className="mono text-[10px] uppercase m-0"
                  style={{
                    letterSpacing: "0.1em",
                    color: "var(--spark-text-meta)",
                  }}
                >
                  Ship-to storage unit ({item.market})
                </p>
                <p className="text-xs font-medium m-0 mt-0.5">
                  {item.storageAddress?.trim()
                    ? item.storageAddress
                    : "No storage address saved on this market unit yet — include ship-to details in Notes below."}
                </p>
              </div>
            </div>
            {item.projectedRunoutDate ? (
              <p
                className="text-[11px] m-0 tab-num"
                style={{ color: "var(--spark-orange)" }}
              >
                Projected runout: {item.projectedRunoutDate}
              </p>
            ) : null}
          </div>

          <form
            id="spark-request-restock-form"
            onSubmit={handleSubmit}
            className="space-y-3.5 text-xs"
            noValidate
          >
            <label className="block space-y-1">
              <span className="label-mini block">
                Warehouse / 3PL / Distributor email *
              </span>
              <input
                type="email"
                required
                value={recipientEmail}
                onChange={(e) => setRecipientEmail(e.target.value)}
                placeholder="fulfillment@brand-3pl.com"
                className="w-full rounded-lg px-3 py-2 text-xs"
                style={FIELD_STYLE}
              />
            </label>

            <label className="block space-y-1">
              <span className="label-mini block">Cases requested *</span>
              <input
                type="number"
                min={1}
                max={10000}
                required
                value={casesRequested}
                onChange={(e) => setCasesRequested(e.target.value)}
                className="w-full rounded-lg px-3 py-2 text-xs mono tab-num"
                style={FIELD_STYLE}
              />
              {item.estimatedCasesNeeded != null &&
              item.estimatedCasesNeeded > 0 ? (
                <span
                  className="block text-[11px] tab-num"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  Pre-filled from estimated 60-day demand (
                  {Number(item.estimatedCasesNeeded).toFixed(1)} cases needed).
                </span>
              ) : null}
            </label>

            <label className="block space-y-1">
              <span className="label-mini block">Delivery notes (optional)</span>
              <textarea
                rows={3}
                maxLength={1000}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Target arrival date, gate code, PO reference, or carrier preference…"
                className="w-full rounded-lg px-3 py-2 text-xs resize-y"
                style={FIELD_STYLE}
              />
            </label>

            {formError ? (
              <p
                role="alert"
                className="text-xs font-semibold m-0"
                style={{ color: "var(--spark-orange)" }}
              >
                {formError}
              </p>
            ) : null}
          </form>
        </div>
      ) : null}
    </SparkSheet>
  );
};

export default RequestRestockSheet;
