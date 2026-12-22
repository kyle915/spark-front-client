import { useLazyLoadQuery } from "react-relay/hooks";
import { Link } from "react-router";
import { DemoCompletionQuery } from "@/api/queries/DemoCompletionQuery";
import type { DemoCompletionQuery as DemoCompletionQueryType } from "@api/queries/__generated__/DemoCompletionQuery.graphql";
import { useAuthStore } from "@/store/authStore";
import { clientWaitLabel, completionSteps, type Completion } from "./demoCompletion";

const WINDOW_DAYS = 30;

export const DemoCompletionCardView: React.FC<{ data: Completion }> = ({ data }) => {
  if (data.booked === 0) return null;
  const wait = clientWaitLabel(data.clientWaitHours ?? null);
  return (
    <section
      aria-label="Demo completion"
      data-rail-card=""
      className="spark-card spark-stat-band flex flex-col gap-3"
    >
      <p className="spark-kpi-label m-0">Demo completion · last {data.days} days</p>
      <ul className="m-0 p-0 list-none flex flex-col gap-3">
        {completionSteps(data).map((step) => (
          <li key={step.key}>
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span style={{ color: "var(--spark-text-secondary)" }}>{step.label}</span>
              <span className="tab-num font-semibold" style={{ color: "var(--spark-text)" }}>
                {step.count.toLocaleString("en-US")}
              </span>
            </div>
            <div
              aria-hidden="true"
              className="h-1.5 mt-1 rounded-full overflow-hidden"
              style={{ background: "rgba(var(--spark-ink-rgb),0.08)" }}
            >
              <div
                className="h-full rounded-full"
                style={{
                  width: `${(step.count / data.booked) * 100}%`,
                  background: "var(--spark-text-secondary)",
                }}
              />
            </div>
            {step.lost ? (
              <p className="text-xs m-0 mt-1" style={{ color: "var(--spark-text-meta)" }}>
                {step.to ? (
                  <Link to={step.to} className="underline underline-offset-2">
                    {step.lost}
                  </Link>
                ) : (
                  step.lost
                )}
              </p>
            ) : null}
          </li>
        ))}
      </ul>
      {wait ? (
        <p
          className="text-sm m-0 pt-3 border-t border-spark-hairline"
          style={{ color: "var(--spark-text)" }}
        >
          Clients usually see a recap <strong className="tab-num">{wait}</strong> after the demo
          ends.{" "}
          <span style={{ color: "var(--spark-text-meta)" }}>
            Median of {data.clientWaitDemos.toLocaleString("en-US")} approved{" "}
            {data.clientWaitDemos === 1 ? "demo" : "demos"}.
          </span>
        </p>
      ) : null}
    </section>
  );
};

/** Where booked demos drop off before a client sees a recap. Staff only. */
export const DemoCompletionCard: React.FC = () => {
  const tenantId = useAuthStore((s) => s.tenantId);
  const data = useLazyLoadQuery<DemoCompletionQueryType>(
    DemoCompletionQuery,
    { tenantId: tenantId || null, days: WINDOW_DAYS },
    { fetchPolicy: "store-and-network" },
  );
  return data.demoCompletion ? <DemoCompletionCardView data={data.demoCompletion} /> : null;
};
