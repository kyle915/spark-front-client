import { Suspense, useState } from "react";
import { useLazyLoadQuery, useMutation } from "react-relay/hooks";
import { IgniteRateCardQuery } from "@/api/queries/IgniteRateCardQuery";
import type { IgniteRateCardQuery as IgniteRateCardQueryType } from "@api/queries/__generated__/IgniteRateCardQuery.graphql";
import { SaveIgniteRateCardMutation } from "@/api/mutations/SaveIgniteRateCardMutation";
import type { SaveIgniteRateCardMutation as SaveIgniteRateCardMutationType } from "@api/mutations/__generated__/SaveIgniteRateCardMutation.graphql";
import ErrorBoundary from "@/components/ErrorBoundary";
import SparkSheet from "@/shared/SparkSheet";

type RateCard = IgniteRateCardQueryType["response"]["igniteRateCard"];

export interface RateCardDraft {
  demoFee: string;
  includedHours: string;
  extraHourRate: string;
  mileageRate: string;
  adminFeePercent: string;
  adminFeeBases: string[];
}

const ADMIN_FEE_BASES = [
  { key: "demo_fee", label: "Demo fee" },
  { key: "extra_hours", label: "Extra hours" },
  { key: "product", label: "Product purchases" },
  { key: "mileage", label: "Mileage" },
] as const;

const trimZeros = (raw: string) => (Number(raw) === 0 ? "" : String(Number(raw)));

/** What the form starts with. No saved card means every field is empty. */
// eslint-disable-next-line react-refresh/only-export-components
export function draftFromRateCard(card: RateCard): RateCardDraft {
  return {
    demoFee: card?.demoFee ?? "",
    includedHours: card ? trimZeros(card.includedHours) : "",
    extraHourRate: card?.extraHourRate ?? "",
    mileageRate: card?.mileageRate ?? "",
    adminFeePercent: card ? trimZeros(card.adminFeePercent) : "",
    adminFeeBases: [...(card?.adminFeeBases ?? [])],
  };
}

const RateCardForm: React.FC<{
  tenantId: string;
  brandName: string;
  onSaved: () => void;
}> = ({ tenantId, brandName, onSaved }) => {
  const data = useLazyLoadQuery<IgniteRateCardQueryType>(
    IgniteRateCardQuery,
    { tenantId },
    { fetchPolicy: "network-only" },
  );
  const [draft, setDraft] = useState(() => draftFromRateCard(data.igniteRateCard));
  const [error, setError] = useState<string | null>(null);
  const [commit, saving] = useMutation<SaveIgniteRateCardMutationType>(
    SaveIgniteRateCardMutation,
  );
  const set = (patch: Partial<RateCardDraft>) =>
    setDraft((prev) => ({ ...prev, ...patch }));

  const field = (
    key: Exclude<keyof RateCardDraft, "adminFeeBases">,
    label: string,
    hint?: string,
  ) => (
    <label className="block">
      <span className="block text-sm font-medium mb-1">{label}</span>
      <input
        type="text"
        inputMode="decimal"
        autoComplete="off"
        value={draft[key]}
        onChange={(e) => set({ [key]: e.target.value })}
        className="spark-input w-full px-3 py-2 rounded-lg text-sm tab-num"
      />
      {hint ? (
        <span
          className="block text-xs mt-1"
          style={{ color: "var(--spark-text-meta)" }}
        >
          {hint}
        </span>
      ) : null}
    </label>
  );

  return (
    <form
      className="space-y-4 pb-8"
      onSubmit={(e) => {
        e.preventDefault();
        setError(null);
        commit({
          variables: { tenantId, ...draft },
          onCompleted: (res) => {
            if (res.saveIgniteRateCard.ok) onSaved();
            else setError(res.saveIgniteRateCard.error ?? "Couldn't save the rate card.");
          },
          onError: (err) => setError(err.message || "Couldn't save the rate card."),
        });
      }}
    >
      <p className="text-sm m-0" style={{ color: "var(--spark-text-secondary)" }}>
        What Ignite bills {brandName}. It sets the unbilled estimate, the margin,
        and new draft invoices. Invoices you already made don&apos;t change.
      </p>
      {field("demoFee", "Demo fee ($)")}
      <div className="grid grid-cols-2 gap-3">
        {field("includedHours", "Hours included")}
        {field("extraHourRate", "Each extra hour ($)")}
      </div>
      {field("mileageRate", "Per mile ($)", "Leave blank to use the brand's mileage setting.")}
      {field("adminFeePercent", "Admin fee (%)")}
      {Number(draft.adminFeePercent) > 0 ? (
        <fieldset className="border-0 p-0 m-0">
          <legend className="text-sm font-medium mb-1.5">Admin fee applies to</legend>
          <div className="flex flex-wrap gap-x-4 gap-y-2 text-sm">
            {ADMIN_FEE_BASES.map((base) => (
              <label key={base.key} className="inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={draft.adminFeeBases.includes(base.key)}
                  onChange={(e) =>
                    set({
                      adminFeeBases: e.target.checked
                        ? [...draft.adminFeeBases, base.key]
                        : draft.adminFeeBases.filter((b) => b !== base.key),
                    })
                  }
                />
                {base.label}
              </label>
            ))}
          </div>
        </fieldset>
      ) : null}
      {error ? (
        <p role="alert" className="text-sm m-0" style={{ color: "var(--spark-flag-ink)" }}>
          {error}
        </p>
      ) : null}
      <button
        type="submit"
        disabled={saving || !draft.demoFee.trim()}
        className="spark-btn-primary !px-4 !py-2 !text-sm"
      >
        {saving ? "Saving…" : "Save rate card"}
      </button>
    </form>
  );
};

export const RateCardSheet: React.FC<{
  brand: { tenantId: string; tenantName: string } | null;
  onClose: () => void;
  onSaved: (brandName: string) => void;
}> = ({ brand, onClose, onSaved }) => (
  <SparkSheet
    open={brand != null}
    onOpenChange={(open) => {
      if (!open) onClose();
    }}
    title={brand ? `${brand.tenantName} rate card` : "Rate card"}
    side="right"
  >
    {brand ? (
      <ErrorBoundary
        key={brand.tenantId}
        fallback={<p className="text-sm">The rate card couldn&apos;t load. Close this and try again.</p>}
      >
        <Suspense fallback={<p className="text-sm">Loading rate card…</p>}>
          <RateCardForm
            tenantId={brand.tenantId}
            brandName={brand.tenantName}
            onSaved={() => onSaved(brand.tenantName)}
          />
        </Suspense>
      </ErrorBoundary>
    ) : null}
  </SparkSheet>
);
