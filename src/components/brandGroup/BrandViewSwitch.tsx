import { Suspense, useEffect } from "react";
import { useLazyLoadQuery } from "react-relay/hooks";
import { BrandCompareGateQuery } from "@/api/queries/BrandCompareGateQuery";
import type { BrandCompareGateQuery as BrandCompareGateQueryType } from "@api/queries/__generated__/BrandCompareGateQuery.graphql";
import type { BrandView } from "./useBrandView";

function SwitchInner({
  tenantId,
  view,
  onChange,
}: {
  tenantId: string;
  view: BrandView;
  onChange: (next: BrandView) => void;
}) {
  const data = useLazyLoadQuery<BrandCompareGateQueryType>(
    BrandCompareGateQuery,
    { tenantId },
    { fetchPolicy: "store-or-network" },
  );
  const allowed = data.canCompareBrands;
  useEffect(() => {
    if (!allowed && view === "compare") onChange("brand");
  }, [allowed, view, onChange]);
  if (!allowed) return null;
  return (
    <div
      role="tablist"
      aria-label="Brand view"
      className="inline-flex p-1 rounded-xl print:hidden"
      style={{ border: "1px solid var(--spark-border)" }}
    >
      {(
        [
          { key: "brand", label: "This brand" },
          { key: "compare", label: "Portfolio Portal" },
        ] as { key: BrandView; label: string }[]
      ).map((t) => {
        const active = view === t.key;
        return (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(t.key)}
            className="px-3 py-1.5 rounded-lg text-sm font-semibold transition cursor-pointer"
            style={{
              background: active ? "var(--spark-selected-bg)" : "transparent",
              color: active ? "var(--spark-selected-ink)" : "var(--spark-text-secondary)",
            }}
          >
            {t.label}
          </button>
        );
      })}
    </div>
  );
}

/** Renders nothing unless this brand is in a group the viewer may compare. */
export function BrandViewSwitch(props: {
  tenantId: string | null;
  view: BrandView;
  onChange: (next: BrandView) => void;
}) {
  if (!props.tenantId) return null;
  return (
    <Suspense fallback={null}>
      <SwitchInner tenantId={props.tenantId} view={props.view} onChange={props.onChange} />
    </Suspense>
  );
}

export default BrandViewSwitch;
