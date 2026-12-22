import type { ReactNode } from "react";
import { SparkGhostButton } from "@/shared/SparkGhostButton";
import { formatShiftWindowLabel, type PlanStaffingSpec } from "./planFormTypes";

/** What the plan is for and what every stop should look like. */
export function PlanBriefTab({
  brief,
  channels,
  markets,
  accounts,
  products,
  owner,
  staffing,
  onEdit,
}: {
  brief: string;
  channels: readonly string[];
  markets: readonly string[];
  accounts: readonly string[];
  products: readonly string[];
  owner: string | null;
  staffing: PlanStaffingSpec | null;
  onEdit?: () => void;
}) {
  const ambassadors = !staffing
    ? null
    : !staffing.needsBas
      ? "None. The brand runs these stops."
      : staffing.basPerActivation
        ? `${staffing.basPerActivation} at each stop`
        : "Needed at each stop";
  const shift =
    staffing?.needsBas && (staffing.defaultStartTime || staffing.defaultEndTime)
      ? formatShiftWindowLabel(staffing.defaultStartTime, staffing.defaultEndTime)
      : null;
  const rows: Array<[string, ReactNode]> = [
    ["Channels", channels.join(", ")],
    ["Markets", markets.join(", ")],
    ["Accounts", accounts.join(", ")],
    ["Products", products.join(", ")],
    ["Owner", owner],
    ["Ambassadors", ambassadors],
    ["Usual shift", shift],
    ["Load-in", staffing?.loadInTime],
    ["Dress code", staffing?.attireAndRequirements],
    ["Gear", staffing?.assetsAndGear],
    ["On site", staffing?.staffingScope],
  ];
  const filled = rows.filter(([, value]) => Boolean(value));

  return (
    <div className="spark-card p-5 sm:p-6">
      <div className="flex items-start justify-between gap-4">
        <p className="m-0 max-w-[65ch] text-sm leading-relaxed whitespace-pre-line text-spark-text">
          {brief || "No brief written yet."}
        </p>
        {onEdit ? <SparkGhostButton onClick={onEdit}>Edit brief</SparkGhostButton> : null}
      </div>
      {filled.length > 0 ? (
        <dl className="m-0 mt-5 divide-y divide-spark-hairline border-t border-spark-hairline">
          {filled.map(([label, value]) => (
            <div key={label} className="grid gap-1 py-3 text-sm sm:grid-cols-[160px_minmax(0,1fr)]">
              <dt className="text-spark-meta">{label}</dt>
              <dd className="m-0 text-spark-text">{value}</dd>
            </div>
          ))}
        </dl>
      ) : null}
    </div>
  );
}

export default PlanBriefTab;
