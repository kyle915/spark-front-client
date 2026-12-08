import React, { useEffect, useState } from "react";
import { Building2 } from "lucide-react";
import { executeAuthenticatedGraphQL } from "@/api/relay/environment";
import { useAuthStore } from "@/store/authStore";
import { formatDistributorScopeLabel } from "./distributorScopeLabel";

type ScopePayload = {
  isDistributorScoped: boolean;
  distributorIds: string[];
  distributorNames: string[];
};

const MY_DISTRIBUTOR_SCOPE_GQL = `
  query TopbarDistributorScope($tenantId: ID) {
    myDistributorScope(tenantId: $tenantId) {
      isDistributorScoped
      distributorIds
      distributorNames
    }
  }
`;

/**
 * Subtle topbar pill shown to broker / distributor-scoped client logins so
 * they immediately see their read-only distributor filter is active.
 */
export const DistributorScopeBadge: React.FC = () => {
  const tenantId = useAuthStore((s) => s.tenantId);
  const [scope, setScope] = useState<ScopePayload | null>(null);

  useEffect(() => {
    if (!tenantId || import.meta.env.VITEST) return;
    let active = true;
    executeAuthenticatedGraphQL<{ myDistributorScope?: ScopePayload | null }>(
      MY_DISTRIBUTOR_SCOPE_GQL,
      { tenantId },
      { operationKind: "query" },
    )
      .then((res) => {
        if (!active) return;
        const payload = res.data?.myDistributorScope;
        setScope(payload?.isDistributorScoped ? payload : null);
      })
      .catch(() => {
        if (active) setScope(null);
      });
    return () => {
      active = false;
    };
  }, [tenantId]);

  if (!scope?.isDistributorScoped) return null;

  const label = formatDistributorScopeLabel(scope.distributorNames);

  return (
    <span
      data-testid="distributor-scope-badge"
      className="hidden lg:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[7px] text-[11px] font-semibold truncate max-w-[260px]"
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
