import React from "react";
import { useLazyLoadQuery } from "react-relay/hooks";
import { Link } from "react-router";
import { EventDashboardTimelineQuery } from "@/api/queries/EventDashboardTimelineQuery";
import type { EventDashboardTimelineQuery as EventDashboardTimelineQueryType } from "@api/queries/__generated__/EventDashboardTimelineQuery.graphql";
import { EmptySection } from "@/shared/EmptySection";
import { useFoldNumber } from "@/shared/foldOnPhone";
import { cleanEventName, formatTimelineDay, timelineKind } from "@/utils/eventLabel";
import type { ProgramWindow } from "./programPeriod";

const ROWS = 10;

/** The latest events in these dates, each with where it stands. */
export const ProgramTimeline: React.FC<{ tenantId: string; window: ProgramWindow }> = ({
  tenantId,
  window: { heading, startDate, endDate },
}) => {
  const data = useLazyLoadQuery<EventDashboardTimelineQueryType>(
    EventDashboardTimelineQuery,
    {
      filters: {
        tenantId,
        distributorIds: [],
        rmmAsignedId: null,
        quarter: null,
        startDate,
        endDate,
        sections: ["recentEvents"],
      },
    },
    { fetchPolicy: "store-or-network" },
  );
  const rows = (data.eventDashboard?.recentEvents ?? []).slice(0, ROWS);
  const latest = formatTimelineDay(rows[0]?.date);
  useFoldNumber(latest ? `Latest: ${latest}` : rows.length === 0 ? "No events in these dates" : null);

  if (rows.length === 0) {
    return (
      <EmptySection title="Timeline">
        No events in these dates. Pick a longer range to see more.
      </EmptySection>
    );
  }

  return (
    <section aria-label="Timeline" className="spark-card p-5 sm:p-6">
      <div className="flex items-baseline justify-between gap-3 flex-wrap mb-2">
        <div>
          <h2 className="spark-section-title" data-fold-title>Timeline</h2>
          <p className="spark-section-note tab-num">{heading}</p>
        </div>
        <Link
          to="/requests/list"
          className="text-xs font-medium underline underline-offset-4 decoration-spark-border hover:decoration-spark-text text-spark-text"
        >
          All events
        </Link>
      </div>
        <ul className="m-0 p-0 list-none">
          {rows.map((e, i) => {
            // The server places each event on its ops-calendar day. A date read
            // here as UTC midnight would land on the day before across the US.
            const kind = timelineKind(e.status);
            return (
              <li key={i} className="border-b border-spark-hairline last:border-b-0">
                <Link
                  to={kind === "past" ? "/recaps/list" : "/requests/list"}
                  className="flex items-center gap-4 py-3 no-underline transition-colors hover:bg-spark-surface-2"
                >
                  <span className="flex-1 min-w-0">
                    <span className="block font-semibold text-sm break-words text-spark-text">
                      {cleanEventName(e.name) || "Untitled"}
                    </span>
                    <span className="block text-xs mt-0.5 break-words text-spark-meta">
                      {e.location ?? ""}
                    </span>
                  </span>
                  <span className="text-right shrink-0">
                    <span className="block text-sm tab-num text-spark-text">
                      {formatTimelineDay(e.date) || "—"}
                    </span>
                    <span className="block text-xs text-spark-meta">
                      {e.status ||
                        (kind === "today" ? "Today" : kind === "past" ? "Done" : "Upcoming")}
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
    </section>
  );
};

export default ProgramTimeline;
