import { useLazyLoadQuery } from "react-relay/hooks";
import { Link } from "react-router";
import { DemoCompletionQuery } from "@/api/queries/DemoCompletionQuery";
import { useFoldNumber } from "@/shared/foldOnPhone";
import type { DemoCompletionQuery as DemoCompletionQueryType } from "@api/queries/__generated__/DemoCompletionQuery.graphql";
import { useAuthStore } from "@/store/authStore";
import { tenantDisplayName } from "@/utils/tenantDisplayName";
import {
  clientWaitLabel,
  completionSteps,
  reliabilityFigure,
  type Completion,
  type Reliability,
} from "./demoCompletion";

const WINDOW_DAYS = 30;

const num = (n: number) => n.toLocaleString("en-US");

const Fact: React.FC<{ label: string; value: string; base: string }> = ({
  label,
  value,
  base,
}) => (
  <div className="flex items-baseline justify-between gap-3 py-1.5 border-t border-spark-hairline">
    <dt className="flex flex-wrap items-baseline gap-x-2 min-w-0 text-sm text-spark-secondary">
      {label}
      <span className="text-xs tabular-nums text-spark-meta">{base}</span>
    </dt>
    <dd className="m-0 text-sm font-semibold tab-num whitespace-nowrap text-spark-text">
      {value}
    </dd>
  </div>
);

export const DemoCompletionCardView: React.FC<{
  completion: Completion | null;
  reliability: Reliability | null;
  brand: string;
}> = ({ completion, reliability, brand }) => {
  const booked = completion?.booked ?? 0;
  const shifts = reliability?.scheduledShifts ?? 0;
  const due = reliability?.demosDueRecap ?? 0;
  useFoldNumber(
    completion && booked > 0 ? `${num(completion.worked)} worked of ${num(booked)} booked` : null,
  );
  if (booked === 0 && shifts === 0 && due === 0) return null;

  const noCheckIn = shifts - (reliability?.checkedInShifts ?? 0);
  const wait = clientWaitLabel(completion?.clientWaitHours ?? null);
  const days = completion?.days ?? reliability?.days ?? WINDOW_DAYS;

  return (
    <section
      aria-label="Demo completion and reliability"
      data-rail-card=""
      data-testid="demo-completion-card"
      className="spark-card spark-panel flex flex-col"
    >
      <div className="spark-panel-head flex-wrap !gap-y-0">
        <h2 className="spark-section-title" data-fold-title>Demo completion and reliability</h2>
        <p className="spark-section-note">
          {brand || "All brands"} · last {days} days
        </p>
      </div>

      <div className="px-5 pb-4 flex flex-col flex-1">
        {completion && booked > 0 ? (
          <ul className="m-0 p-0 pb-3 list-none flex flex-col gap-2.5">
            {completionSteps(completion, reliability).map((step) => (
              <li key={step.key}>
                <div className="flex items-baseline justify-between gap-3 text-sm">
                  <span className="text-spark-secondary">{step.label}</span>
                  <span className="tab-num font-semibold text-spark-text">
                    {num(step.count)}
                  </span>
                </div>
                <div
                  aria-hidden="true"
                  className="h-1.5 mt-1 rounded-full overflow-hidden bg-[rgba(var(--spark-ink-rgb),0.08)]"
                >
                  <div
                    className="h-full rounded-full bg-[var(--spark-text-secondary)]"
                    style={{ width: `${(step.count / booked) * 100}%` }}
                  />
                </div>
                {step.lost ? (
                  <p
                    className="text-xs m-0 mt-1 tabular-nums"
                    style={{
                      color: step.late ? "var(--spark-flag-ink)" : "var(--spark-text-meta)",
                    }}
                  >
                    {step.lost}
                    {step.action ? (
                      <>
                        {" · "}
                        <Link
                          to={step.action.to}
                          className="underline underline-offset-2 text-spark-secondary"
                        >
                          {step.action.label}
                        </Link>
                      </>
                    ) : null}
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
        ) : null}

        <dl className="m-0 mt-auto">
          {/* Walk-up demos start when somebody checks in, so only booked shifts can be late. */}
          {reliability && shifts > 0 ? (
            <Fact
              label="Checked in on time"
              value={reliabilityFigure(reliability.onTimeCheckIns, reliability.checkedInShifts)}
              base={`${num(reliability.onTimeCheckIns)} of ${num(reliability.checkedInShifts)} ${
                reliability.checkedInShifts === 1 ? "check-in" : "check-ins"
              }${
                noCheckIn > 0
                  ? `. ${num(noCheckIn)} of ${num(shifts)} booked ${shifts === 1 ? "shift" : "shifts"} had no check-in`
                  : ""
              }`}
            />
          ) : null}
          {reliability && due > 0 ? (
            <Fact
              label="Recap in within 24 hours"
              value={reliabilityFigure(reliability.recapsWithinDay, due)}
              base={`${num(reliability.recapsWithinDay)} of ${num(due)} ${due === 1 ? "demo" : "demos"}`}
            />
          ) : null}
          {completion && wait ? (
            <Fact
              label="Clients see it after"
              value={wait}
              base={`median of ${num(completion.clientWaitDemos)} ${
                completion.clientWaitDemos === 1 ? "demo" : "demos"
              }`}
            />
          ) : null}
        </dl>

        <details className="text-xs text-spark-meta pt-2 border-t border-spark-hairline">
          <summary className="cursor-pointer w-fit">How these are counted</summary>
          <ul className="m-0 mt-1.5 pl-4 space-y-1 leading-snug">
            <li>Booked or walk-up: demos in the last {days} days, booked ahead or started by a walk-up.</li>
            <li>Worked: somebody checked in or a recap was filed.</li>
            <li>
              Shifts and demos are counted separately. A demo with two people booked is two shifts.
            </li>
            <li>Checked in on time: no more than 10 minutes after the shift started.</li>
            <li>Recap in within 24 hours: of demos due a recap, filed no later than a day after the demo ended.</li>
            <li>Clients see it after: from the end of the demo to recap approval, for approved demos.</li>
          </ul>
        </details>
      </div>
    </section>
  );
};

/** Where booked demos drop off, and whether the team was on time. Staff only. */
export const DemoCompletionCard: React.FC<{ refreshKey?: number; attempt?: number }> = ({
  refreshKey = 0,
  attempt = 0,
}) => {
  const tenantId = useAuthStore((s) => s.tenantId);
  const brand = useAuthStore((s) =>
    s.tenantId ? tenantDisplayName(s.tenantMeta?.requestUrlName, s.tenantSlug) : "",
  );
  const data = useLazyLoadQuery<DemoCompletionQueryType>(
    DemoCompletionQuery,
    { tenantId: tenantId || null, days: WINDOW_DAYS },
    {
      fetchPolicy: attempt > 0 ? "network-only" : "store-and-network",
      fetchKey: `${refreshKey}:${attempt}`,
    },
  );
  return (
    <DemoCompletionCardView
      completion={data.demoCompletion ?? null}
      reliability={data.fieldReliability ?? null}
      brand={brand}
    />
  );
};
