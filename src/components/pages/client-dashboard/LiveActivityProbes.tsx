import React, { useEffect, useMemo } from "react";
import { useLazyLoadQuery } from "react-relay/hooks";
import { ProgramPerformanceStageQuery } from "@/api/queries/ProgramPerformanceStageQuery";
import type { ProgramPerformanceStageQuery as ProgramPerformanceStageQueryType } from "@api/queries/__generated__/ProgramPerformanceStageQuery.graphql";
import { TenantWeeklySummaryQuery } from "@/api/queries/TenantWeeklySummaryQuery";
import type { TenantWeeklySummaryQuery as TenantWeeklySummaryQueryType } from "@api/queries/__generated__/TenantWeeklySummaryQuery.graphql";
import { computePriorDateWindow } from "@/components/pages/reports/programReportHelpers";
import { resolveDistinctEventCount } from "@/components/charts/ProgramPerformanceStage";
import {
  territoryFilterArgs,
  useActiveTerritoryScope,
} from "@/store/territoryStore";

export const StageLiveActivityProbe: React.FC<{
  tenantId: string;
  startDate: string;
  endDate: string;
  onObserved: (next: {
    tenantId: string;
    totalSampled: number;
    eventsRun: number;
  }) => void;
}> = ({ tenantId, startDate, endDate, onObserved }) => {
  const scope = useActiveTerritoryScope();
  const territoryArgs = useMemo(() => territoryFilterArgs(scope), [scope]);
  const priorWin = useMemo(
    () => computePriorDateWindow(startDate, endDate),
    [startDate, endDate],
  );
  const stageData = useLazyLoadQuery<ProgramPerformanceStageQueryType>(
    ProgramPerformanceStageQuery,
    {
      tenantId,
      startDate,
      endDate,
      priorStartDate: priorWin?.startDate ?? startDate,
      priorEndDate: priorWin?.endDate ?? endDate,
      hasPrior: Boolean(priorWin),
      ...territoryArgs,
    },
    { fetchPolicy: "store-or-network" },
  );
  const totalSampled = stageData.currentBreakdown?.total ?? 0;
  const eventsRun = resolveDistinctEventCount(stageData.currentBreakdown);

  useEffect(() => {
    onObserved({ tenantId, totalSampled, eventsRun });
  }, [tenantId, totalSampled, eventsRun, onObserved]);

  return null;
};

export const WeeklySummaryLiveProbe: React.FC<{
  tenantId: string;
  onObserved: (next: {
    tenantId: string;
    weeklySummary: string | null;
  }) => void;
}> = ({ tenantId, onObserved }) => {
  const summaryData = useLazyLoadQuery<TenantWeeklySummaryQueryType>(
    TenantWeeklySummaryQuery,
    { tenantId },
    { fetchPolicy: "store-or-network" },
  );
  const s = summaryData.tenantWeeklySummary;
  const weeklySummary =
    s && !s.isDraft && s.text?.trim() ? s.text.trim() : null;

  useEffect(() => {
    onObserved({ tenantId, weeklySummary });
  }, [tenantId, weeklySummary, onObserved]);

  return null;
};
