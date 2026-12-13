import { Suspense, useEffect } from "react";
import { useLazyLoadQuery } from "react-relay/hooks";
import { BrandCompareGateQuery } from "@/api/queries/BrandCompareGateQuery";
import type { BrandCompareGateQuery as BrandCompareGateQueryType } from "@api/queries/__generated__/BrandCompareGateQuery.graphql";
import { LeafTabs } from "@/motion/LeafTabs";
import type { BrandView } from "./useBrandView";

const BRAND_VIEW_OPTIONS = [
  { key: "brand" as const, label: "This brand" },
  { key: "compare" as const, label: "Portfolio Portal" },
] as const;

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
    <LeafTabs
      ariaLabel="Brand view"
      size="sm"
      value={view}
      onChange={onChange}
      options={BRAND_VIEW_OPTIONS}
      className="print:hidden"
    />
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
