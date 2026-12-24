import { formatRecapFieldLabel } from "@/recap/recapFieldLabel";
import { Suspense, useEffect, useMemo, useState } from "react";
import { useLazyLoadQuery, useMutation } from "react-relay/hooks";
import { TenantRecapFieldTotalsQuery } from "@/api/queries/TenantRecapFieldTotalsQuery";
import type { TenantRecapFieldTotalsQuery as QueryType } from "@api/queries/__generated__/TenantRecapFieldTotalsQuery.graphql";
import { SetBoothDayCountingMutation } from "@/api/mutations/SetBoothDayCountingMutation";
import type { SetBoothDayCountingMutation as MutationType } from "@api/mutations/__generated__/SetBoothDayCountingMutation.graphql";
import ErrorBoundary from "@/components/ErrorBoundary";
import useSparkRole from "@/hooks/useSparkRole";
import { useAlertStore } from "@/store/alertStore";
import {
  territoryFilterArgs,
  useActiveTerritoryScope,
} from "@/store/territoryStore";
import {
  countingBasisLine,
  fieldTotalNote,
  fieldTotalValue,
  partitionSampledQuestions,
  sampledPartsIntro,
} from "./recapFieldTotals";
import { useConsumerBreakdown } from "@/hooks/useConsumerBreakdown";
import ProgramTotals, { TotalsNotLoaded } from "./ProgramTotals";
import { NO_RECAPS_LINE } from "@/shared/emptyLine";

const SHOW_FIRST = 8;

type Props = {
  tenantId: string;
  startDate: string;
  endDate: string;
  states?: string[];
  chains?: string[];
};

/** Staff-only switch for how this brand's recaps are counted. It changes the
 *  totals the client sees, so turning it on or off takes a second click. */
const CountingSwitch: React.FC<{
  tenantId: string;
  enabled: boolean;
  onChanged: () => void;
}> = ({ tenantId, enabled, onChanged }) => {
  const showAlert = useAlertStore((s) => s.showAlert);
  const [commit, saving] = useMutation<MutationType>(SetBoothDayCountingMutation);
  const [confirming, setConfirming] = useState(false);
  useEffect(() => setConfirming(false), [enabled]);

  const set = (next: boolean) => {
    commit({
      variables: { input: { tenantId, enabled: next } },
      onCompleted: (res) => {
        const r = res.setBoothDayCounting;
        if (r?.success) {
          showAlert(r.message, "success");
          onChanged();
        } else {
          showAlert(r?.message || "Couldn't change how recaps are counted.", "error");
        }
        setConfirming(false);
      },
      onError: () => {
        showAlert("Couldn't change how recaps are counted.", "error");
        setConfirming(false);
      },
    });
  };

  const btn = {
    border: "1px solid var(--spark-border)",
    color: "var(--spark-text)",
  } as const;

  return (
    <div
      className="flex items-center justify-between gap-3 flex-wrap border-t border-spark-hairline py-3 mt-3 print:hidden"
    >
      <p className="text-xs min-w-0" style={{ color: "var(--spark-text-meta)" }}>
        <span className="font-semibold" style={{ color: "var(--spark-text)" }}>
          Staff setting:{" "}
        </span>
        {confirming
          ? enabled
            ? "Every recap will count again. The client's totals change right away."
            : "Recaps for the same store and day will count once. The client's totals change right away."
          : enabled
            ? "Counting one recap per store per day."
            : "Counting every recap. If several ambassadors file for the same booth on the same day, switch to one per store per day."}
      </p>
      <div className="flex items-center gap-2 shrink-0">
        {confirming ? (
          <>
            <button
              type="button"
              onClick={() => set(!enabled)}
              disabled={saving}
              className="dash-btn px-3 py-1.5 rounded-lg text-sm font-semibold disabled:opacity-50"
              style={btn}
            >
              {enabled ? "Yes, count every recap" : "Yes, count once per store per day"}
            </button>
            <button
              type="button"
              onClick={() => setConfirming(false)}
              className="dash-btn px-3 py-1.5 rounded-lg text-sm"
              style={btn}
            >
              Cancel
            </button>
          </>
        ) : (
          <button
            type="button"
            onClick={() => setConfirming(true)}
            className="dash-btn px-3 py-1.5 rounded-lg text-sm"
            style={btn}
          >
            {enabled ? "Count every recap" : "Count once per store per day"}
          </button>
        )}
      </div>
    </div>
  );
};

const Body: React.FC<Props> = ({ tenantId, startDate, endDate, states, chains }) => {
  const { isAdmin } = useSparkRole();
  const scope = useActiveTerritoryScope();
  const territoryArgs = useMemo(() => {
    const base = territoryFilterArgs(scope);
    return {
      ...(states ? { states } : base.states ? { states: base.states } : {}),
      ...(chains ? { chains } : base.chains ? { chains: base.chains } : {}),
    };
  }, [scope, states, chains]);
  const [fetchKey, setFetchKey] = useState(0);
  const data = useLazyLoadQuery<QueryType>(
    TenantRecapFieldTotalsQuery,
    { tenantId, startDate, endDate, ...territoryArgs },
    { fetchPolicy: "store-or-network", fetchKey },
  );
  const split = partitionSampledQuestions(data.tenantRecapFieldTotals);
  const sections = split.sections;
  const perStoreDay = Boolean(data.tenantBoothDayCounting);
  const [open, setOpen] = useState<Record<string, boolean>>({});

  return (
    <>
      <p className="spark-section-note mb-3" data-when-filled>
        {countingBasisLine(perStoreDay)}
      </p>
      {isAdmin ? (
        <CountingSwitch
          tenantId={tenantId}
          enabled={perStoreDay}
          onChanged={() => setFetchKey((k) => k + 1)}
        />
      ) : null}
      {sections.length === 0 ? (
        split.parts.length > 0 ? null : (
          <p className="spark-section-line" data-section-empty>
            {NO_RECAPS_LINE}
          </p>
        )
      ) : (
        <div className={sections.length > 1 ? "grid gap-x-14 gap-y-4 lg:grid-cols-2" : undefined}>
          {sections.map((sec) => {
            const all = open[sec.section];
            const shown = all ? sec.fields : sec.fields.slice(0, SHOW_FIRST);
            return (
              <section key={sec.section} className="spark-card p-5" aria-label={sec.section}>
                <h3 className="spark-section-subtitle mb-3">{sec.section}</h3>
                <dl
                  className={
                    sections.length > 1 ? "m-0" : "m-0 lg:grid lg:grid-cols-2 lg:gap-x-14"
                  }
                >
                  {shown.map((f) => (
                    <div
                      key={f.label}
                      className="flex items-baseline justify-between gap-4 py-2"
                      style={{ borderBottom: "1px solid var(--spark-hairline)" }}
                    >
                      <dt className="text-sm min-w-0">
                        {formatRecapFieldLabel(f.label)}
                        <span
                          className="block text-xs"
                          style={{ color: "var(--spark-text-meta)" }}
                        >
                          {fieldTotalNote(f, perStoreDay)}
                        </span>
                      </dt>
                      <dd className="m-0 text-base font-semibold tabular-nums shrink-0">
                        {fieldTotalValue(f)}
                      </dd>
                    </div>
                  ))}
                </dl>
                {sec.fields.length > SHOW_FIRST ? (
                  <button
                    type="button"
                    className="mt-3 text-sm underline"
                    style={{ color: "var(--spark-text-secondary)" }}
                    onClick={() => setOpen((o) => ({ ...o, [sec.section]: !all }))}
                  >
                    {all ? "Show fewer" : `Show all ${sec.fields.length}`}
                  </button>
                ) : null}
              </section>
            );
          })}
        </div>
      )}
    </>
  );
};

/**
 * Everything the brand's approved recaps collected, totalled field by field
 * under the recap form's own sections (spark-api #1359). Brands whose booths
 * are staffed by more than one ambassador can be counted once per store per
 * day instead of once per recap (spark-api #1366).
 */
/** The sampled questions, in the headline card, not as rival KPI tiles. */
export const SampledQuestionNote: React.FC<Props> = (props) => {
  const scope = useActiveTerritoryScope();
  const territoryArgs = useMemo(() => {
    const base = territoryFilterArgs(scope);
    return {
      ...(props.states
        ? { states: props.states }
        : base.states
          ? { states: base.states }
          : {}),
      ...(props.chains
        ? { chains: props.chains }
        : base.chains
          ? { chains: base.chains }
          : {}),
    };
  }, [scope, props.states, props.chains]);
  const breakdown = useConsumerBreakdown(props.tenantId, props.startDate, props.endDate);
  const data = useLazyLoadQuery<QueryType>(
    TenantRecapFieldTotalsQuery,
    {
      tenantId: props.tenantId,
      startDate: props.startDate,
      endDate: props.endDate,
      ...territoryArgs,
    },
    { fetchPolicy: "store-or-network" },
  );
  const { parts } = partitionSampledQuestions(data.tenantRecapFieldTotals);
  const perStoreDay = Boolean(data.tenantBoothDayCounting);
  if (parts.length === 0) return null;
  return (
    <div className="mt-5 pt-4" style={{ borderTop: "1px solid var(--spark-hairline)" }}>
      <p className="text-xs mb-2" style={{ color: "var(--spark-text-meta)" }}>
        {sampledPartsIntro(parts, breakdown?.total ?? null)}
      </p>
      <ul className="m-0 p-0 list-none flex flex-col gap-1">
        {parts.map((field) => (
          <li key={field.label} className="text-sm flex flex-wrap gap-x-2">
            <span>{formatRecapFieldLabel(field.label)}</span>
            <span className="tabular-nums font-medium">{fieldTotalValue(field)}</span>
            <span className="text-xs" style={{ color: "var(--spark-text-meta)" }}>
              {fieldTotalNote(field, perStoreDay)}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
};

/** The totals, or a line that says they did not load with a way to ask again. */
export const ProgramTotalsWithRetry: React.FC<Props> = (props) => {
  const [attempt, setAttempt] = useState(0);
  const retry = () => setAttempt((n) => n + 1);
  return (
    <ErrorBoundary
      key={`${props.tenantId}|${props.startDate}|${props.endDate}|${attempt}`}
      fallback={<TotalsNotLoaded onRetry={retry} />}
    >
      <Suspense
        fallback={
          attempt > 0 ? (
            <p role="status" className="text-sm m-0 mb-4 text-spark-secondary">
              Loading program totals…
            </p>
          ) : null
        }
      >
        <ProgramTotals {...props} attempt={attempt} onRetry={retry} />
      </Suspense>
    </ErrorBoundary>
  );
};

const RecapFieldTotalsSection: React.FC<Props> = (props) => (
  <div className="spark-fills">
    <h2 className="spark-section-title mb-3" data-fold-title>All recap metrics</h2>
    <ProgramTotalsWithRetry {...props} />
    <Suspense
      fallback={
        <p className="text-sm" style={{ color: "var(--spark-text-meta)" }}>
          Adding up recap answers…
        </p>
      }
    >
      <Body {...props} />
    </Suspense>
  </div>
);

export default RecapFieldTotalsSection;
