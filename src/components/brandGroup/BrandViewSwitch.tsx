import { Suspense, useEffect } from "react";
import { useLazyLoadQuery } from "react-relay/hooks";
import { BrandCompareGateQuery } from "@/api/queries/BrandCompareGateQuery";
import type { BrandCompareGateQuery as BrandCompareGateQueryType } from "@api/queries/__generated__/BrandCompareGateQuery.graphql";
import ErrorBoundary from "@/components/ErrorBoundary";
import { LeafTabs } from "@/motion/LeafTabs";
import type { BrandView } from "./useBrandView";

const BRAND_VIEW_OPTIONS = [
  { key: "brand" as const, label: "This brand" },
  { key: "compare" as const, label: "Portfolio Portal" },
] as const;

interface SwitchProps {
  view: BrandView;
  onChange: (next: BrandView) => void;
}

/** Shows nothing, and leaves a comparison this viewer was not cleared for. */
function NoSwitch({ view, onChange }: SwitchProps) {
  useEffect(() => {
    if (view === "compare") onChange("brand");
  }, [view, onChange]);
  return null;
}

function SwitchInner({ tenantId, view, onChange }: SwitchProps & { tenantId: string }) {
  const data = useLazyLoadQuery<BrandCompareGateQueryType>(
    BrandCompareGateQuery,
    { tenantId },
    { fetchPolicy: "store-or-network" },
  );
  if (!data.canCompareBrands) return <NoSwitch view={view} onChange={onChange} />;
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
export function BrandViewSwitch({
  tenantId,
  ...props
}: SwitchProps & { tenantId: string | null }) {
  if (!tenantId) return null;
  return (
    <ErrorBoundary key={tenantId} fallback={<NoSwitch {...props} />}>
      <Suspense fallback={null}>
        <SwitchInner tenantId={tenantId} {...props} />
      </Suspense>
    </ErrorBoundary>
  );
}

export default BrandViewSwitch;
