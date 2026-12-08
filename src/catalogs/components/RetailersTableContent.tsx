import { usePreloadedQuery } from "react-relay/hooks";
import type { PreloadedQuery } from "react-relay";
import DataTableRelay from "@/shared/DataTableRelay";
import { RetailersQuery } from "@/api/queries/RetailersQuery";
import type { RetailersQuery as RetailersQueryType } from "@/api/queries/__generated__/RetailersQuery.graphql";
import type { RetailerRow } from "@/types/columnsTypes"; // o donde lo pongas
import { retailerColumns } from "@utils/columns";
import { Pencil } from "lucide-react";
import { useNavigate } from "react-router";

type RetailersTableContentProps = {
  queryRef: PreloadedQuery<RetailersQueryType>;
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

export function RetailersTableContent({
  queryRef,
  currentPage,
  pageSize,
  onNext,
  onPrevious,
  onGoToPage,
  onPageLoaded,
  isNavigating,
}: RetailersTableContentProps) {
  const navigate = useNavigate();
  const data = usePreloadedQuery<RetailersQueryType>(RetailersQuery, queryRef);

  const connection = data.retailers;

  if (!connection) {
    return (
      <div className="spark-studio-banner is-warn">
        <span>Retailer data is not available.</span>
      </div>
    );
  }

  return (
    <DataTableRelay<RetailerRow>
      connection={connection}
      columns={retailerColumns}
      currentPage={currentPage}
      pageSize={pageSize}
      onNext={onNext}
      onPrevious={onPrevious}
      onGoToPage={onGoToPage}
      onPageLoaded={onPageLoaded}
      isNavigating={isNavigating}
      emptyState={
        <div className="text-center text-sm py-6" style={{ color: "var(--spark-text-meta)" }}>
          No retailers found.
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
            onClick={() => navigate(`/catalogs/retailers/edit/${row.uuid}`)}
          >
            <Pencil className="w-3.5 h-3.5" />
            Edit
          </button>
        ),
      }}
    />
  );
}
