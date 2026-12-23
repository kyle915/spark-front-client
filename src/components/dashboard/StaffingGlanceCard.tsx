import { useMemo } from "react";
import { useLazyLoadQuery } from "react-relay/hooks";
import { Link } from "react-router";
import { StaffingBoardQuery } from "@/api/queries/StaffingBoardQuery";
import type { StaffingBoardQuery as StaffingBoardQueryType } from "@api/queries/__generated__/StaffingBoardQuery.graphql";
import { useAuthStore } from "@/store/authStore";
import { buildSevenDayStaffingSummary } from "./staffingGlanceHelpers";

const ymd = (d: Date): string => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
};

/**
 * The next seven days of staffing for the open brand: how many shifts have
 * somebody booked, then one tile a day so a short day stands out. It sits at
 * the foot of the "Starts today" card and draws nothing with no shifts ahead.
 */
export const StaffingGlanceCard: React.FC<{ refreshKey?: number; attempt?: number }> = ({
  refreshKey = 0,
  attempt = 0,
}) => {
  const { tenantId } = useAuthStore();
  // Read each time, so a dashboard left open overnight moves on to the new day.
  const start = new Date();
  const end = new Date(start);
  end.setDate(start.getDate() + 6);
  const startDate = ymd(start);
  const endDate = ymd(end);
  const data = useLazyLoadQuery<StaffingBoardQueryType>(
    StaffingBoardQuery,
    { startDate, endDate, tenantId: tenantId || null },
    {
      fetchPolicy: attempt > 0 ? "network-only" : "store-and-network",
      fetchKey: `${refreshKey}:${attempt}`,
    },
  );
  const shifts = useMemo(
    () => (data?.staffingBoard ?? []).filter(Boolean),
    [data],
  );
  const summary = useMemo(
    () => buildSevenDayStaffingSummary(startDate, shifts),
    [startDate, shifts],
  );

  if (shifts.length === 0) return null;

  const { unstaffedShifts: unstaffed, staffedShifts: staffed, totalShifts: total } = summary;

  return (
    <div
      role="group"
      aria-label="Staffing, next 7 days"
      className="px-5 py-3 space-y-2.5 border-t border-spark-hairline"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 text-sm">
        <span className="text-spark-secondary">Staffed, next 7 days</span>
        <span className="font-semibold tab-num text-spark-text">
          {staffed.toLocaleString("en-US")} of {total.toLocaleString("en-US")}
        </span>
      </div>
      <div
        aria-hidden="true"
        className="h-1.5 rounded-full overflow-hidden bg-[rgba(var(--spark-ink-rgb),0.08)]"
      >
        <div
          className="h-full rounded-full bg-[var(--spark-text-secondary)]"
          style={{ width: `${summary.fillPct}%` }}
        />
      </div>
      <div
        role="group"
        aria-label="7-day unstaffed breakdown"
        className="grid grid-cols-7 gap-1"
      >
        {summary.days.map((day) => {
          const gap = day.unstaffed > 0;
          const empty = day.total === 0;
          return (
            <Link
              key={day.ymd}
              to={day.to}
              title={
                empty
                  ? `${day.label} (${day.ymd}): no shifts`
                  : gap
                    ? `${day.label} (${day.ymd}): ${day.unstaffed} unstaffed of ${day.total}`
                    : `${day.label} (${day.ymd}): all ${day.total} staffed`
              }
              className="rounded-[8px] px-0.5 py-1 text-center no-underline transition border border-spark-border bg-spark-surface-2 hover:opacity-90"
            >
              <span className="block text-xs truncate text-spark-meta">{day.label}</span>
              <span
                className={`block text-xs tab-num ${
                  empty ? "text-spark-meta" : "font-semibold text-spark-text"
                }`}
                style={gap ? { color: "var(--spark-flag-ink)" } : undefined}
              >
                {empty ? "—" : `${day.staffed}/${day.total}`}
              </span>
            </Link>
          );
        })}
      </div>
      <Link
        to={unstaffed > 0 ? "/schedule?filter=unstaffed" : "/schedule"}
        className="inline-block text-xs font-medium underline underline-offset-2 text-spark-secondary"
      >
        {unstaffed > 0
          ? `Staff ${unstaffed.toLocaleString("en-US")} open ${unstaffed === 1 ? "shift" : "shifts"}`
          : "Open the staffing board"}
      </Link>
    </div>
  );
};

export default StaffingGlanceCard;
