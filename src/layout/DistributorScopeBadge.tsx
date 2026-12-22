import React from "react";
import { Building2 } from "lucide-react";
import { useDistributorScope } from "@/hooks/useViewOnly";
import { formatDistributorScopeLabel } from "./distributorScopeLabel";

/**
 * Subtle topbar pill shown to broker / distributor-scoped client logins so
 * they immediately see their read-only distributor filter is active.
 */
export const DistributorScopeBadge: React.FC = () => {
  const scope = useDistributorScope();
  if (!scope?.isDistributorScoped) return null;

  const label = formatDistributorScopeLabel(scope.distributorNames);

  return (
    <span
      data-testid="distributor-scope-badge"
      className="hidden lg:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[7px] text-xs font-semibold truncate max-w-[260px]"
      style={{
        background: "var(--spark-surface-2)",
        color: "var(--spark-text-secondary)",
        border: "1px solid var(--spark-border)",
      }}
      title={`Read-only Distributor View scoped to ${scope.distributorNames.join(", ")}`}
    >
      <Building2 size={12.5} aria-hidden="true" />
      <span className="truncate">{label}</span>
    </span>
  );
};

export default DistributorScopeBadge;
