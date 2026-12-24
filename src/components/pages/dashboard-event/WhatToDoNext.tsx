import React, { useEffect, useMemo, useState } from "react";
import { fetchQuery, useRelayEnvironment } from "react-relay/hooks";
import type { GraphQLTaggedNode, OperationType } from "relay-runtime";
import { Link } from "react-router";
import { MoreHorizontal } from "lucide-react";
import { TenantCalloutsQuery } from "@/api/queries/TenantCalloutsQuery";
import { TenantInsightsQuery } from "@/api/queries/TenantInsightsQuery";
import { TenantStoreInsightsQuery } from "@/api/queries/TenantStoreInsightsQuery";
import type { TenantCalloutsQuery as CalloutsQueryType } from "@api/queries/__generated__/TenantCalloutsQuery.graphql";
import type { TenantInsightsQuery as InsightsQueryType } from "@api/queries/__generated__/TenantInsightsQuery.graphql";
import type { TenantStoreInsightsQuery as StoreInsightsQueryType } from "@api/queries/__generated__/TenantStoreInsightsQuery.graphql";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { StoreActionTypeKind } from "@/pilot/pilotHelpers";
import { EmptySection } from "@/shared/EmptySection";
import { SparkInfoTip } from "@/shared/SparkInfoTip";
import { useFoldNumber } from "@/shared/foldOnPhone";
import { useBuyerPackStore } from "@/store/buyerPackStore";
import { useStoreSheetStore } from "@/store/storeSheetStore";
import { territoryFilterArgs, useActiveTerritoryScope } from "@/store/territoryStore";
import { goBackWave, nextSteps, type NextStep, type StepAction } from "./nextSteps";
import type { ProgramDashboardContext } from "./ProgramDashboard";
import { StoreDecisionForm } from "./StoreDecisionForm";

const SHOWN = 5;
/** How long a slow source may hold back the rows that have arrived. */
const PATIENCE_MS = 4000;
const TITLE = "What to do next";
const MENU_ITEM =
  "w-full block text-left px-2.5 py-2 max-sm:py-3 rounded-md text-sm font-medium cursor-pointer bg-transparent border-0 text-spark-text no-underline hover:bg-[rgba(var(--spark-ink-rgb),0.06)]";

interface Source<T> {
  data: T | null;
  state: "loading" | "ready" | "failed";
}

/** One source of rows. It keeps its last answer while new dates load, and fails on its own. */
function useSource<Q extends OperationType>(
  query: GraphQLTaggedNode,
  variables: Q["variables"],
  { ready, attempt }: { ready: boolean; attempt: number },
): Source<Q["response"]> {
  const environment = useRelayEnvironment();
  const key = JSON.stringify(variables);
  const [source, setSource] = useState<Source<Q["response"]>>({ data: null, state: "loading" });
  useEffect(() => {
    if (!ready) return;
    const request = fetchQuery<Q>(environment, query, JSON.parse(key) as Q["variables"], {
      fetchPolicy: attempt > 0 ? "network-only" : "store-or-network",
    }).subscribe({
      start: () => setSource((prev) => ({ ...prev, state: "loading" })),
      next: (data) => setSource({ data, state: "ready" }),
      error: () => setSource({ data: null, state: "failed" }),
    });
    return () => request.unsubscribe();
  }, [environment, query, key, ready, attempt]);
  return source;
}

/** True once the browser has a quiet moment, so this never competes with the first screen. */
function useQuietMoment(): boolean {
  const [quiet, setQuiet] = useState(false);
  useEffect(() => {
    const start = () => setQuiet(true);
    if (typeof window.requestIdleCallback === "function") {
      const id = window.requestIdleCallback(start, { timeout: 2500 });
      return () => window.cancelIdleCallback(id);
    }
    const id = window.setTimeout(start, 300);
    return () => window.clearTimeout(id);
  }, []);
  return quiet;
}

/** True when `waiting` has lasted too long. */
function useOutOfPatience(waiting: boolean): boolean {
  const [out, setOut] = useState(false);
  useEffect(() => {
    if (!waiting) return;
    const id = window.setTimeout(() => setOut(true), PATIENCE_MS);
    return () => {
      window.clearTimeout(id);
      setOut(false);
    };
  }, [waiting]);
  return out;
}

const ActionControl: React.FC<{
  action: StepAction;
  subject: string;
  className: string;
  expanded?: boolean;
  onDecide: (decision: StoreActionTypeKind) => void;
  onDone?: () => void;
}> = ({ action, subject, className, expanded, onDecide, onDone }) => {
  const openStoreSheet = useStoreSheetStore((s) => s.openStoreSheet);
  const name = `${action.label}, ${subject}`;
  if (action.kind === "link") {
    return (
      <Link to={action.to} aria-label={name} onClick={onDone} className={className}>
        {action.label}
      </Link>
    );
  }
  if (action.kind === "section") {
    return (
      <a href={action.hash} aria-label={name} onClick={onDone} className={className}>
        {action.label}
      </a>
    );
  }
  const run = () => {
    onDone?.();
    if (action.kind === "decide") onDecide(action.decision);
    else if (action.kind === "store")
      openStoreSheet({ storeName: action.store, fallbackTitle: action.store });
    else
      useBuyerPackStore.getState().openBuyerPack({
        retailer: action.retailer,
        startDate: action.startDate,
        endDate: action.endDate,
        autoGenerate: true,
      });
  };
  return (
    <button
      type="button"
      aria-label={name}
      aria-expanded={action.kind === "decide" ? Boolean(expanded) : undefined}
      onClick={run}
      className={className}
    >
      {action.label}
    </button>
  );
};

const StepMenu: React.FC<{
  step: NextStep;
  onDecide: (decision: StoreActionTypeKind) => void;
}> = ({ step, onDecide }) => {
  const [open, setOpen] = useState(false);
  if (step.more.length === 0 && step.evidence.length === 0) return null;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={`More for ${step.subject}`}
          className="spark-btn-ghost !p-0 h-8 w-9 max-sm:!h-11 max-sm:!w-11 shrink-0"
        >
          <MoreHorizontal size={15} strokeWidth={1.9} aria-hidden="true" />
        </button>
      </PopoverTrigger>
      <PopoverContent
        sideOffset={6}
        collisionPadding={{ top: 72, right: 12, bottom: 72, left: 12 }}
        className="w-72 max-h-[var(--radix-popover-content-available-height)] overflow-y-auto rounded-md p-1.5"
      >
        {step.evidence.map((e, i) => (
          <div key={i} className="px-2.5 pt-1.5 pb-2.5 mb-1 border-b border-spark-hairline">
            {e.text ? <p className="text-xs leading-relaxed m-0 mb-1.5">{e.text}</p> : null}
            {e.dates ? <p className="text-xs m-0 mb-1.5 text-spark-meta">{e.dates}</p> : null}
            <dl className="m-0 grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 text-xs">
              {e.numbers.map((n) => (
                <React.Fragment key={n.label}>
                  <dt className="text-spark-meta">{n.label}</dt>
                  <dd className="m-0 text-right tab-num">{n.value}</dd>
                </React.Fragment>
              ))}
            </dl>
          </div>
        ))}
        {step.more.map((action) => (
          <ActionControl
            key={`${action.kind}:${action.label}`}
            action={action}
            subject={step.subject}
            className={MENU_ITEM}
            onDecide={onDecide}
            onDone={() => setOpen(false)}
          />
        ))}
      </PopoverContent>
    </Popover>
  );
};

const StepRow: React.FC<{ step: NextStep; onSaved: () => void }> = ({ step, onSaved }) => {
  const [decision, setDecision] = useState<StoreActionTypeKind | null>(null);
  const openStoreSheet = useStoreSheetStore((s) => s.openStoreSheet);
  const { store, recommendation } = step;
  return (
    <li className="py-3.5 @3xl:py-2.5 border-t border-spark-hairline last:pb-0 @3xl:col-span-3 @3xl:grid @3xl:grid-cols-subgrid">
      {/* Text, dates, action: three columns, level down the list, once the card has room. */}
      <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_auto] @3xl:col-span-3 @3xl:grid-cols-subgrid gap-x-6 gap-y-2.5 @3xl:gap-y-0 items-start @3xl:items-center">
        <div className="min-w-0 leading-[19px] sm:row-span-2 @3xl:row-span-1">
          <h3 className="spark-section-subtitle !leading-[19px] inline break-words">
            {store ? (
              <button
                type="button"
                onClick={() => openStoreSheet({ storeName: store, fallbackTitle: store })}
                title="Open store"
                className="p-0 bg-transparent border-0 text-left font-semibold text-spark-text cursor-pointer hover:underline underline-offset-2"
              >
                {store}
              </button>
            ) : (
              step.subject
            )}
          </h3>{" "}
          {step.label !== step.subject ? (
            <span
              className={`ml-1 text-xs ${
                step.group === "stock_or_price"
                  ? "font-medium text-[color:var(--spark-flag-ink,#a8340f)]"
                  : "text-spark-meta"
              }`}
            >
              {step.label}
            </span>
          ) : null}
          <p className="text-sm leading-snug m-0 mt-0.5 @3xl:mt-0 max-w-3xl text-spark-text">{step.text}</p>
        </div>
        <p className="text-xs leading-snug m-0 text-spark-meta max-sm:-mt-1.5 sm:max-w-3xl sm:row-start-3 sm:col-start-1 @3xl:row-start-1 @3xl:col-start-2">
          <span className="tab-num">{step.dates}</span>
          {step.draft ? " · Draft" : null}
        </p>
        <div className="flex items-center @3xl:justify-end gap-2 shrink-0 sm:row-start-1 sm:col-start-2 @3xl:col-start-3">
          <ActionControl
            action={step.main}
            subject={step.subject}
            expanded={decision !== null}
            onDecide={(next) => setDecision((prev) => (prev === next ? null : next))}
            className="spark-btn-ghost !py-1.5 !px-3 !text-xs !text-spark-text no-underline whitespace-nowrap max-sm:min-h-11"
          />
          <StepMenu step={step} onDecide={setDecision} />
        </div>
      </div>
      {decision && recommendation ? (
        <div className="@3xl:col-span-3">
          <StoreDecisionForm
            key={decision}
            item={recommendation}
            initial={decision}
            onClose={() => setDecision(null)}
            onSaved={() => {
              setDecision(null);
              onSaved();
            }}
          />
        </div>
      ) : null}
    </li>
  );
};

export interface WhatToDoNextViewProps {
  steps: readonly NextStep[];
  wave: { count: number; href: string } | null;
  /** The sources that did not load, by name. */
  failed: readonly string[];
  /** Part of the list is still on its way. */
  loading?: boolean;
  onRetry: () => void;
  onSaved: () => void;
}

export const WhatToDoNextView: React.FC<WhatToDoNextViewProps> = ({
  steps,
  wave,
  failed,
  loading = false,
  onRetry,
  onSaved,
}) => {
  const [all, setAll] = useState(false);
  const missing = failed.length ? (
    <p role="status" className="text-xs m-0 mt-1 text-spark-secondary">
      {failed.join(" and ")} did not load.{" "}
      <button
        type="button"
        onClick={onRetry}
        className="p-0 bg-transparent border-0 text-xs font-medium underline underline-offset-2 cursor-pointer text-spark-text"
      >
        Try again
      </button>
    </p>
  ) : null;

  const none = steps.length === 0 && !failed.length && !loading;
  useFoldNumber(
    steps.length > 0
      ? `${steps.length} ${steps.length === 1 ? "finding" : "findings"}`
      : none
        ? "Nothing stands out"
        : null,
  );

  if (none) {
    return <EmptySection title={TITLE}>Nothing stands out for these dates.</EmptySection>;
  }
  const rows = all ? steps : steps.slice(0, SHOWN);
  const drafts = steps.some((s) => s.draft);
  return (
    <section aria-labelledby="what-next-title" className="@container spark-card p-5">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3 mb-2.5">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <h2 id="what-next-title" className="spark-section-title" data-fold-title>
              {TITLE}
            </h2>
            <SparkInfoTip note="Worked out from approved recaps. Out of stock and price come first, then stores to fix, stores to go back to, unusual results and insights, newest first in each. Visits with no product are left out of conversion." />
          </div>
          <p className="spark-section-note">Each line says which dates it covers.</p>
          {missing}
          {loading ? (
            <p role="status" className="text-xs m-0 mt-1 text-spark-secondary">
              Still loading the rest.
            </p>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {wave ? (
            <Link
              to={wave.href}
              data-testid="where-next-book-wave-btn"
              className="spark-btn-ghost !py-1.5 !px-3 !text-xs no-underline"
            >
              {wave.count === 1
                ? "Book the go-back store as a wave"
                : `Book all ${wave.count} go-back stores as a wave`}
            </Link>
          ) : null}
          <Link to="/buyer-report" className="spark-btn-ghost !py-1.5 !px-3 !text-xs no-underline">
            Weekly buyer table
          </Link>
        </div>
      </div>

      <ul className="m-0 p-0 list-none @3xl:grid @3xl:grid-cols-[minmax(0,1fr)_150px_auto] @3xl:gap-x-6">
        {rows.map((step) => (
          <StepRow key={step.id} step={step} onSaved={onSaved} />
        ))}
      </ul>

      {steps.length > SHOWN ? (
        <button
          type="button"
          aria-expanded={all}
          onClick={() => setAll((v) => !v)}
          className="spark-btn-ghost !py-1.5 !px-3 !text-xs mt-3"
        >
          {all ? "Show fewer" : `Show all ${steps.length}`}
        </button>
      ) : null}
      {drafts ? (
        <p className="text-xs m-0 mt-3 text-spark-meta">
          Includes drafts. The brand sees a finding only once it is published.{" "}
          <Link to="/weekly-summaries?view=insights" className="underline underline-offset-2">
            Review them
          </Link>
        </p>
      ) : null}
    </section>
  );
};

/** Holds the card's place while it loads, so the results below do not move much. */
const WhatToDoNextSkeleton: React.FC = () => (
  <div className="@container spark-card p-5" aria-busy="true" aria-label="Loading what to do next">
    <h2 className="spark-section-title mb-8">{TITLE}</h2>
    {Array.from({ length: SHOWN }, (_, i) => (
      <div
        key={i}
        className="py-3.5 @3xl:py-2.5 space-y-2 border-t border-spark-hairline"
        aria-hidden="true"
      >
        <div className="skeleton-block h-3.5 w-40 rounded" />
        <div className="skeleton-block h-4 w-full max-w-xl rounded" />
      </div>
    ))}
  </div>
);

/** Staff only: alerts, store findings, unusual results and insights in one list. */
const WhatToDoNext: React.FC<{ context: ProgramDashboardContext }> = ({
  context: {
    tenantId,
    window: { startDate, endDate },
  },
}) => {
  const [attempt, setAttempt] = useState(0);
  const [saves, setSaves] = useState(0);
  const ready = useQuietMoment();
  const options = { ready, attempt };
  const territory = territoryFilterArgs(useActiveTerritoryScope());

  const stores = useSource<StoreInsightsQueryType>(
    TenantStoreInsightsQuery,
    { tenantId },
    { ready, attempt: attempt + saves },
  );
  const callouts = useSource<CalloutsQueryType>(
    TenantCalloutsQuery,
    { tenantId, startDate, endDate, ...territory },
    options,
  );
  const tiles = useSource<InsightsQueryType>(
    TenantInsightsQuery,
    { tenantId, startDate, endDate },
    options,
  );

  const insights = stores.data?.tenantStoreInsights ?? null;
  const steps = useMemo(
    () =>
      nextSteps({
        insights,
        callouts: callouts.data?.tenantCallouts,
        tiles: tiles.data?.tenantInsights,
      }),
    [insights, callouts.data, tiles.data],
  );
  const wave = useMemo(() => goBackWave(insights?.recommendations ?? []), [insights]);

  const sources = [stores, callouts, tiles];
  const loading = sources.some((s) => s.state === "loading");
  const slow = useOutOfPatience(ready && loading);
  // The first list appears whole, unless one source keeps the others waiting.
  if (!slow && attempt === 0 && sources.some((s) => s.state === "loading" && !s.data)) {
    return <WhatToDoNextSkeleton />;
  }

  // A brand's findings come back empty when there are none; no answer at all is a failure.
  const storesFailed = stores.state === "failed" || (stores.state === "ready" && !insights);
  return (
    <div className={loading && !slow ? "spark-pending-dim" : undefined}>
      <WhatToDoNextView
        steps={steps}
        wave={wave}
        failed={[
          ...(storesFailed ? ["Store findings and alerts"] : []),
          ...(callouts.state === "failed" ? ["Unusual results"] : []),
          ...(tiles.state === "failed" ? ["Insights"] : []),
        ]}
        loading={slow}
        onRetry={() => setAttempt((n) => n + 1)}
        onSaved={() => setSaves((n) => n + 1)}
      />
    </div>
  );
};

export default WhatToDoNext;
