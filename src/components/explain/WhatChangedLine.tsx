import { Suspense, useMemo, type ReactNode } from "react";
import { useLazyLoadQuery } from "react-relay/hooks";
import ErrorBoundary from "@/components/ErrorBoundary";
import { TenantWhatChangedQuery } from "@/api/queries/TenantWhatChangedQuery";
import type { TenantWhatChangedQuery as TenantWhatChangedQueryType } from "@api/queries/__generated__/TenantWhatChangedQuery.graphql";
import {
  territoryFilterArgs,
  useActiveTerritoryScope,
} from "@/store/territoryStore";

type Window = { tenantId: string; startDate: string; endDate: string };

type WhatChangedLineProps = Window & {
  className?: string;
  /** Optional wrapper rendered only when `tenantWhatChanged.text` is non-empty. */
  renderContainer?: (paragraph: ReactNode) => ReactNode;
};

const Inner: React.FC<WhatChangedLineProps> = ({
  tenantId,
  startDate,
  endDate,
  className,
  renderContainer,
}) => {
  const scope = useActiveTerritoryScope();
  const territoryArgs = useMemo(() => territoryFilterArgs(scope), [scope]);
  const data = useLazyLoadQuery<TenantWhatChangedQueryType>(
    TenantWhatChangedQuery,
    { tenantId, startDate, endDate, ...territoryArgs },
    { fetchPolicy: "store-or-network" },
  );
  const text = data.tenantWhatChanged?.text?.trim();
  // Too few approved recaps to compare: say nothing.
  if (!text) return null;
  const paragraph = (
    <p
      className={`text-sm leading-relaxed max-w-3xl ${className ?? ""}`}
      style={{ color: "var(--spark-text)" }}
    >
      {text}
    </p>
  );
  if (renderContainer) {
    return <>{renderContainer(paragraph)}</>;
  }
  return paragraph;
};

/**
 * One or two plain sentences under the KPIs: what moved against the window
 * before, and what accounts for it. Renders nothing while loading, when it
 * fails, or when there is too little data, so it can never take the
 * numbers above it down.
 */
const WhatChangedLine: React.FC<WhatChangedLineProps> = (props) => (
  <ErrorBoundary
    key={`${props.tenantId}|${props.startDate}|${props.endDate}`}
    fallback={null}
  >
    <Suspense fallback={null}>
      <Inner {...props} />
    </Suspense>
  </ErrorBoundary>
);

export default WhatChangedLine;
