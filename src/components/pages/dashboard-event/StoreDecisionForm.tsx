import React, { useId, useState } from "react";
import { Link } from "react-router";
import { useMutation } from "react-relay/hooks";
import { PilotMutationsCreateStoreActionMutation } from "@/api/mutations/PilotMutationsCreateStoreActionMutation";
import type { PilotMutationsCreateStoreActionMutation as CreateActionMutationType } from "@/api/mutations/__generated__/PilotMutationsCreateStoreActionMutation.graphql";
import { storeActionLabel, type StoreActionTypeKind } from "@/pilot/pilotHelpers";
import { parseLocaleNumber } from "@/utils";
import type { StoreRecommendation } from "./nextSteps";

const FIELD =
  "mt-1 w-full px-3 py-2 max-sm:min-h-11 rounded-[8px] text-sm border border-spark-border bg-spark-surface text-spark-text";

const Field: React.FC<
  { label: string } & React.InputHTMLAttributes<HTMLInputElement>
> = ({ label, ...input }) => (
  <label className="block text-xs text-spark-meta">
    {label}
    <input {...input} className={FIELD} />
  </label>
);

/** Records a rebook, hold or store check on a store finding. */
export const StoreDecisionForm: React.FC<{
  item: StoreRecommendation;
  initial: StoreActionTypeKind;
  onClose: () => void;
  onSaved: () => void;
}> = ({ item, initial, onClose, onSaved }) => {
  const [actionType, setActionType] = useState<StoreActionTypeKind>(initial);
  const [storeKey, setStoreKey] = useState(item.eligibleStores[0]?.storeKey ?? "");
  const [targetDate, setTargetDate] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [budget, setBudget] = useState("");
  const [holdReason, setHoldReason] = useState("");
  const [nextReviewDate, setNextReviewDate] = useState("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [idempotencyKey] = useState(() => `${item.id}:${initial}:${Date.now()}`);
  const groupId = useId();
  const [commit, saving] = useMutation<CreateActionMutationType>(
    PilotMutationsCreateStoreActionMutation,
  );

  const amount = budget.trim() ? parseLocaleNumber(budget) : null;
  const storeLabel =
    item.eligibleStores.find((s) => s.storeKey === storeKey)?.storeLabel || item.subject;
  const requestHref = () => {
    const params = new URLSearchParams();
    if (storeLabel.trim()) params.set("venue", storeLabel.trim());
    if (targetDate) params.set("date", targetDate);
    const details = [
      notes.trim() || item.text.trim(),
      targetDate ? `Target date: ${targetDate}` : "",
      budget.trim() ? `Approved budget: $${amount ?? budget.trim()}` : "",
    ].filter(Boolean);
    if (details.length > 0) params.set("notes", details.join(" · ").slice(0, 600));
    return `/requests/create?${params.toString()}`;
  };

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (budget.trim() && (amount === null || amount < 0)) {
      setError("Enter a valid demo budget.");
      return;
    }
    commit({
      variables: {
        findingId: String(item.id),
        actionType,
        selectedStoreKey: storeKey || null,
        idempotencyKey,
        providerUuid: null,
        ownerUserId: null,
        targetDate: targetDate || null,
        dueDate: dueDate || null,
        budgetAmount: amount !== null ? amount.toFixed(2) : null,
        holdReason: holdReason.trim(),
        nextReviewDate: nextReviewDate || null,
        notes: notes.trim(),
      },
      onCompleted: ({ createStoreInsightAction: result }) => {
        if (result.ok) onSaved();
        else setError(result.error ?? "This could not be saved.");
      },
      onError: (err) => setError(err.message),
    });
  };

  return (
    <form
      onSubmit={save}
      aria-label={`Decision for ${item.subject}`}
      className="mt-3 p-4 rounded-[8px] space-y-3 border border-spark-border bg-spark-surface-2"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div role="group" aria-label="Decision" className="flex flex-wrap gap-1.5">
          {(["rebook", "hold", "restock"] as const).map((type) => (
            <button
              key={type}
              type="button"
              aria-pressed={actionType === type}
              onClick={() => setActionType(type)}
              className={`px-3 py-1.5 max-sm:min-h-11 rounded-[8px] text-xs font-medium cursor-pointer border ${
                actionType === type
                  ? "border-spark-text bg-spark-surface text-spark-text"
                  : "border-spark-border bg-transparent text-spark-secondary"
              }`}
            >
              {storeActionLabel(type)}
            </button>
          ))}
        </div>
        <button type="button" onClick={onClose} className="spark-btn-ghost !py-1.5 !px-3 !text-xs">
          Cancel
        </button>
      </div>

      {error ? (
        <p role="alert" className="text-xs font-medium m-0 text-[color:var(--spark-flag-ink,#a8340f)]">
          {error}
        </p>
      ) : null}

      {item.eligibleStores.length > 1 ? (
        <label htmlFor={`${groupId}-store`} className="block text-xs text-spark-meta">
          Store
          <select
            id={`${groupId}-store`}
            required
            value={storeKey}
            onChange={(e) => setStoreKey(e.target.value)}
            className={FIELD}
          >
            <option value="">Pick a store</option>
            {item.eligibleStores.map((s) => (
              <option key={s.storeKey} value={s.storeKey}>
                {s.storeLabel}
              </option>
            ))}
          </select>
        </label>
      ) : null}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {actionType === "rebook" ? (
          <>
            <Field
              label="Return date"
              type="date"
              value={targetDate}
              onChange={(e) => setTargetDate(e.target.value)}
            />
            <Field
              label="Approved demo budget ($)"
              type="text"
              inputMode="decimal"
              value={budget}
              onChange={(e) => setBudget(e.target.value)}
            />
          </>
        ) : null}
        {actionType === "hold" ? (
          <>
            <Field
              label="Reason"
              required
              value={holdReason}
              onChange={(e) => setHoldReason(e.target.value)}
              placeholder="Out of stock"
            />
            <Field
              label="Next review date"
              type="date"
              value={nextReviewDate}
              onChange={(e) => setNextReviewDate(e.target.value)}
            />
          </>
        ) : null}
        {actionType === "restock" ? (
          <Field
            label="Check by"
            type="date"
            value={dueDate}
            onChange={(e) => setDueDate(e.target.value)}
          />
        ) : null}
      </div>
      <Field label="Notes" value={notes} onChange={(e) => setNotes(e.target.value)} />

      <div className="flex flex-wrap items-center gap-2">
        <button type="submit" disabled={saving} className="spark-btn-primary">
          {saving ? "Saving" : `Save: ${storeActionLabel(actionType).toLowerCase()}`}
        </button>
        {actionType === "rebook" ? (
          <Link
            to={requestHref()}
            data-testid="rebook-schedule-request-link"
            className="spark-btn-ghost no-underline"
          >
            Schedule demo request
          </Link>
        ) : null}
      </div>
    </form>
  );
};

export default StoreDecisionForm;
