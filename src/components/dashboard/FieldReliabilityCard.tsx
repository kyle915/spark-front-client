import { useLazyLoadQuery } from "react-relay/hooks";
import { Link } from "react-router";
import { FieldReliabilityQuery } from "@/api/queries/FieldReliabilityQuery";
import type { FieldReliabilityQuery as FieldReliabilityQueryType } from "@api/queries/__generated__/FieldReliabilityQuery.graphql";
import { useAuthStore } from "@/store/authStore";

type Reliability = NonNullable<
  FieldReliabilityQueryType["response"]["fieldReliability"]
>;

const WINDOW_DAYS = 30;
/** Below this many shifts a percentage swings too much to read. */
const MIN_FOR_PERCENT = 10;

// eslint-disable-next-line react-refresh/only-export-components
export function reliabilityFigure(part: number, whole: number): string {
  if (whole <= 0) return "—";
  if (whole < MIN_FOR_PERCENT) return `${part} of ${whole}`;
  return `${Math.round((part / whole) * 100)}%`;
}

const plural = (n: number, one: string, many = `${one}s`) =>
  `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

export const FieldReliabilityCardView: React.FC<{ data: Reliability }> = ({
  data,
}) => {
  if (data.scheduledShifts === 0 && data.demosDueRecap === 0) return null;
  const noCheckIn = data.scheduledShifts - data.checkedInShifts;
  const rows = [
    // Walk-up demos start when somebody checks in, so only booked shifts can be late.
    data.scheduledShifts > 0 && {
      key: "check-in",
      label: "Checked in on time",
      value: reliabilityFigure(data.onTimeCheckIns, data.checkedInShifts),
      detail: `${data.onTimeCheckIns.toLocaleString("en-US")} of ${plural(data.checkedInShifts, "check-in")}`,
      extra: noCheckIn > 0 ? `${noCheckIn.toLocaleString("en-US")} never checked in` : null,
      to: "/live-board",
    },
    data.demosDueRecap > 0 && {
      key: "recap",
      label: "Recap in within a day",
      value: reliabilityFigure(data.recapsWithinDay, data.demosDueRecap),
      detail: `${data.recapsWithinDay.toLocaleString("en-US")} of ${plural(data.demosDueRecap, "demo")}`,
      extra:
        data.recapsMissing > 0 ? `${plural(data.recapsMissing, "recap")} never filed` : null,
      to: "/recaps/missing",
    },
  ].filter((row) => row !== false);
  return (
    <section
      aria-label="Team reliability"
      data-rail-card=""
      className="spark-card spark-stat-band flex flex-col gap-3"
    >
      <p className="spark-kpi-label m-0">Reliability · last {data.days} days</p>
      <div className={rows.length > 1 ? "grid grid-cols-2 gap-6" : ""}>
        {rows.map((row) => (
          <Link
            key={row.key}
            to={row.to}
            className="block rounded-lg p-2 -m-2 no-underline transition hover:bg-[rgba(var(--spark-ink-rgb),0.04)]"
          >
            <p className="text-sm m-0" style={{ color: "var(--spark-text-secondary)" }}>
              {row.label}
            </p>
            <p
              className="tab-num text-2xl font-bold m-0"
              style={{ color: "var(--spark-text)" }}
            >
              {row.value}
            </p>
            <p className="text-xs m-0" style={{ color: "var(--spark-text-meta)" }}>
              {row.detail}
            </p>
            {row.extra ? (
              <p
                className="text-xs m-0 mt-0.5 font-medium"
                style={{ color: "var(--spark-flag-ink)" }}
              >
                {row.extra}
              </p>
            ) : null}
          </Link>
        ))}
      </div>
    </section>
  );
};

/** Did the team turn up on time, and did the recaps come in. Staff only. */
export const FieldReliabilityCard: React.FC = () => {
  const tenantId = useAuthStore((s) => s.tenantId);
  const data = useLazyLoadQuery<FieldReliabilityQueryType>(
    FieldReliabilityQuery,
    { tenantId: tenantId || null, days: WINDOW_DAYS },
    { fetchPolicy: "store-and-network" },
  );
  return data.fieldReliability ? (
    <FieldReliabilityCardView data={data.fieldReliability} />
  ) : null;
};
