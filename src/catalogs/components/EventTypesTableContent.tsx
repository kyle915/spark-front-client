import { useNavigate } from "react-router";
import { usePreloadedQuery } from "react-relay/hooks";
import type { PreloadedQuery } from "react-relay";
import DataTableRelay from "@/shared/DataTableRelay";
import { EventTypeQuery } from "@api/queries/EventTypeQuery";
import type { EventTypeQuery as EventTypeQueryType } from "@api/queries/__generated__/EventTypeQuery.graphql";
import { eventTypeColumns } from "@/utils/columns";
import type { EventTypeRow } from "@/types/columnsTypes";
import { Pencil } from "lucide-react";

type Props = {
  queryRef: PreloadedQuery<EventTypeQueryType>;
  currentPage: number;
  pageSize: number;
  onNext: () => void;
  onPrevious: () => void;
  onGoToPage: (page: number) => void;
  onPageLoaded: (payload: {
    pageNumber: number;
    pageInfo: { startCursor: string | null; endCursor: string | null };
    totalCount: number;
  }) => void;
  isNavigating: boolean;
};

export function EventTypesTableContent({
  queryRef,
  currentPage,
  pageSize,
  onNext,
  onPrevious,
  onGoToPage,
  onPageLoaded,
  isNavigating,
}: Props) {
  const navigate = useNavigate();
  const data = usePreloadedQuery<EventTypeQueryType>(EventTypeQuery, queryRef);

  return (
    <DataTableRelay<EventTypeRow>
      connection={data.eventTypes}
      columns={eventTypeColumns}
      currentPage={currentPage}
      pageSize={pageSize}
      onNext={onNext}
      onPrevious={onPrevious}
      onGoToPage={onGoToPage}
      onPageLoaded={onPageLoaded}
      isNavigating={isNavigating}
      emptyState={
        <div className="text-center text-sm py-6" style={{ color: "var(--spark-text-meta)" }}>
          No event types found.
        </div>
      }
      customActions={{
        headerLabel: "Actions",
        render: (row) => (
          <button
            type="button"
            className="spark-press px-2.5 py-1.5 rounded-[8px] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            style={{
              background: "var(--spark-surface)",
              border: "1px solid var(--spark-border)",
              color: "var(--spark-text)",
            }}
            onClick={() => navigate(`/catalogs/event-types/edit/${row.uuid}`)}
          >
            <Pencil className="w-3.5 h-3.5" />
            Edit
          </button>
        ),
      }}
    />
  );
}
