import { lazy, Suspense } from "react";
import { Link } from "react-router";
import type { StageUnit } from "./weeklyStageSeries";

const SparkSheet = lazy(() => import("@/shared/SparkSheet"));

const META = { color: "var(--spark-text-meta)" } as const;
const SECONDARY = { color: "var(--spark-text-secondary)" } as const;

export interface WeekFact {
  label: string;
  /** A figure, or the words that replace one when nothing was recorded. */
  value: string;
  detail?: string | null;
}

export interface WeekSheetData {
  title: string;
  unit: StageUnit;
  inProgress: boolean;
  facts: readonly WeekFact[];
  /** Days covered, holidays and notes. */
  context: readonly string[];
  recapsHref: string;
}

/** One week or month in full: every figure with how it was made, and its recaps. */
export const WeekSheet: React.FC<{ week: WeekSheetData; onClose: () => void }> = ({
  week,
  onClose,
}) => (
  <Suspense fallback={null}>
    <SparkSheet
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={week.title}
      side="right"
      size="md"
    >
      <div data-testid="weekly-plot-drilldown-sheet" className="space-y-4 tab-num">
        {week.inProgress || week.context.length > 0 ? (
          <ul className="m-0 p-0 list-none space-y-1 text-xs" style={SECONDARY}>
            {week.inProgress ? <li>This {week.unit} is still in progress.</li> : null}
            {week.context.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        ) : null}
        <div className="grid grid-cols-2 gap-3">
          {week.facts.map((fact) => (
            <div
              key={fact.label}
              className="rounded-[14px] p-3.5"
              style={{ border: "1px solid var(--spark-border)" }}
            >
              <div className="text-xs font-medium" style={META}>
                {fact.label}
              </div>
              <div
                className={`display mt-1 ${/\d/.test(fact.value) ? "text-xl font-bold" : "text-sm font-semibold"}`}
                style={{ color: "var(--spark-text)" }}
              >
                {fact.value}
              </div>
              {fact.detail ? (
                <div className="text-xs mt-0.5" style={META}>
                  {fact.detail}
                </div>
              ) : null}
            </div>
          ))}
        </div>
        <Link
          to={week.recapsHref}
          onClick={onClose}
          data-testid="weekly-plot-drilldown-recaps-link"
          className="inline-flex w-full items-center justify-center rounded-lg px-4 py-2.5 text-xs font-bold no-underline transition hover:opacity-90"
          style={{ background: "var(--spark-lime)", color: "var(--spark-on-accent)" }}
        >
          View approved recaps for this {week.unit}
        </Link>
      </div>
    </SparkSheet>
  </Suspense>
);
