import { useEffect, useMemo } from "react";
import type { ReactNode } from "react";
import type { Column } from "@/types/columnsTypes";
import {
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  RefreshCw,
} from "lucide-react";

interface RelayPageInfo {
  hasNextPage: boolean;
  hasPreviousPage: boolean;
  startCursor: string | null;
  endCursor: string | null;
}

interface RelayEdge<T> {
  cursor: string;
  node: T;
}

type MaybeRelayPageInfo = {
  hasNextPage?: boolean | null;
  hasPreviousPage?: boolean | null;
  startCursor?: string | null;
  endCursor?: string | null;
};

type RelayConnectionData<T> = {
  totalCount?: number | null;
  pageInfo?: MaybeRelayPageInfo | null | undefined;
  edges?:
    | ReadonlyArray<{
        cursor?: string | null;
        node?: T | null;
      } | null>
    | Array<{
        cursor?: string | null;
        node?: T | null;
      } | null>
    | null;
};

type CustomActionsConfig<T> = {
  headerLabel?: string;
  render: (row: T) => ReactNode;
};

type DataTableRelayProps<T> = {
  columns: Column<T>[];

  connection?: RelayConnectionData<T> | null;
  edges?: RelayEdge<T>[];
  totalCount?: number;
  pageInfo?: RelayPageInfo;

  currentPage: number;
  totalPages?: number;
  pageSize?: number;

  onNext: () => void;
  onPrevious: () => void;
  onNextChunk?: () => void;
  onPreviousChunk?: () => void;
  onGoToPage?: (page: number) => void;

  onPageLoaded?: (payload: {
    pageNumber: number;
    pageInfo: { startCursor: string | null; endCursor: string | null };
    totalCount: number;
  }) => void;

  isNavigating?: boolean;
  isRefreshing?: boolean;
  emptyState?: ReactNode;
  customActions?: CustomActionsConfig<T>;
  onRefresh?: () => void;

  isPageReachable?: (page: number) => boolean;
};

const PAGE_WINDOW = 3;

const buildPaginationItems = (currentPage: number, totalPages: number) => {
  const items: Array<
    { type: "page"; value: number } | { type: "ellipsis"; key: string }
  > = [];

  const safeTotal = Math.max(totalPages, 1);
  const safeCurrent = Math.min(Math.max(currentPage, 1), safeTotal);

  const pushPage = (value: number) => {
    if (
      value < 1 ||
      value > safeTotal ||
      items.some((i) => i.type === "page" && i.value === value)
    ) {
      return;
    }
    items.push({ type: "page", value });
  };

  const pushEllipsis = (key: string) => {
    if (items[items.length - 1]?.type === "ellipsis") return;
    items.push({ type: "ellipsis", key });
  };

  // Siempre mostrar primera página
  pushPage(1);

  const start = Math.max(2, safeCurrent - PAGE_WINDOW);
  const end = Math.min(safeTotal - 1, safeCurrent + PAGE_WINDOW);

  // Ellipsis izquierda
  if (start > 2) {
    pushEllipsis("left");
  }

  // Ventana central
  for (let i = start; i <= end; i += 1) {
    pushPage(i);
  }

  // Ellipsis derecha
  if (end < safeTotal - 1) {
    pushEllipsis("right");
  }

  // Siempre mostrar última página
  if (safeTotal > 1) {
    pushPage(safeTotal);
  }

  return items;
};

const normalizePageInfo = (
  info?: MaybeRelayPageInfo | null,
): RelayPageInfo => ({
  hasNextPage: info?.hasNextPage ?? false,
  hasPreviousPage: info?.hasPreviousPage ?? false,
  startCursor: info?.startCursor ?? null,
  endCursor: info?.endCursor ?? null,
});

export default function DataTableRelay<T>({
  columns,
  connection,
  edges,
  totalCount,
  pageInfo,
  currentPage,
  totalPages,
  pageSize = 10,

  onNext,
  onPrevious,
  onNextChunk,
  onPreviousChunk,
  onGoToPage,

  onPageLoaded,
  isNavigating = false,
  isRefreshing = false,
  emptyState,
  customActions,
  onRefresh,

  isPageReachable,
}: DataTableRelayProps<T>) {
  const connectionMeta = useMemo(() => {
    if (!connection) return null;

    const rawEdges = connection.edges ? Array.from(connection.edges) : [];
    const resolvedEdges: RelayEdge<T>[] = [];

    rawEdges.forEach((edge, index) => {
      if (!edge || !edge.node) return;
      resolvedEdges.push({
        cursor: edge.cursor ?? `edge-${index}`,
        node: edge.node as T,
      });
    });

    return {
      edges: resolvedEdges,
      totalCount: connection.totalCount ?? 0,
      pageInfo: normalizePageInfo(connection.pageInfo),
    };
  }, [connection]);

  const resolvedEdges: RelayEdge<T>[] = edges ?? connectionMeta?.edges ?? [];
  const resolvedTotalCount = totalCount ?? connectionMeta?.totalCount ?? 0;

  const resolvedPageInfo = useMemo(
    () => normalizePageInfo(pageInfo ?? connectionMeta?.pageInfo ?? null),
    [connectionMeta?.pageInfo, pageInfo],
  );

  const totalPagesSafe = useMemo(() => {
    if (typeof totalPages === "number") return Math.max(totalPages, 1);
    const derived = Math.ceil(
      pageSize > 0 ? resolvedTotalCount / pageSize : resolvedTotalCount,
    );
    return Math.max(derived || 1, 1);
  }, [pageSize, resolvedTotalCount, totalPages]);

  const safeCurrentPage = Math.min(Math.max(currentPage, 1), totalPagesSafe);

  const paginationItems = useMemo(
    () => buildPaginationItems(safeCurrentPage, totalPagesSafe),
    [safeCurrentPage, totalPagesSafe],
  );

  useEffect(() => {
    if (!onPageLoaded) return;
    onPageLoaded({
      pageNumber: safeCurrentPage,
      pageInfo: {
        startCursor: resolvedPageInfo.startCursor,
        endCursor: resolvedPageInfo.endCursor,
      },
      totalCount: resolvedTotalCount,
    });
  }, [
    onPageLoaded,
    resolvedPageInfo.endCursor,
    resolvedPageInfo.startCursor,
    resolvedTotalCount,
    safeCurrentPage,
  ]);

  if (!resolvedEdges.length && emptyState) return <>{emptyState}</>;

  return (
    <div className="spark-card overflow-hidden">
      <div
        className="flex items-center justify-between gap-3 px-4 py-3 border-b"
        style={{ borderColor: "var(--spark-hairline, var(--spark-border))" }}
      >
        <span
          className="text-xs font-semibold uppercase tracking-wider tab-num"
          style={{ color: "var(--spark-text-meta)" }}
        >
          Total:{" "}
          <span style={{ color: "var(--spark-text)" }}>
            {resolvedTotalCount}
          </span>
        </span>

        {onRefresh ? (
          <button
            type="button"
            className="spark-btn-ghost !py-1.5 !px-3 !text-xs inline-flex items-center gap-1.5"
            onClick={onRefresh}
            disabled={isRefreshing}
          >
            <RefreshCw
              className={isRefreshing ? "h-4 w-4 animate-spin" : "h-4 w-4"}
              strokeWidth={1.85}
              aria-hidden="true"
            />
            {isRefreshing ? "Reloading..." : "Reload"}
          </button>
        ) : null}
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-sm border-collapse">
          <thead>
            <tr
              style={{
                background: "var(--spark-surface-2)",
                borderBottom:
                  "1px solid var(--spark-hairline, var(--spark-border))",
              }}
            >
              {columns.map((col) => (
                <th
                  key={String(col.key)}
                  className="px-4 py-2.5 text-left text-xs font-semibold whitespace-nowrap"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  {col.label}
                </th>
              ))}
              {customActions ? (
                <th
                  className="px-4 py-2.5 text-left text-xs font-semibold whitespace-nowrap"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  {customActions.headerLabel ?? "Actions"}
                </th>
              ) : null}
            </tr>
          </thead>

          <tbody>
            {resolvedEdges.map(({ node }, index) => {
              const rowKey =
                (node as { id?: string | number } | undefined)?.id ?? index;

              return (
                <tr
                  key={rowKey}
                  className="spark-row-hover transition-colors"
                  style={{
                    borderBottom:
                      index < resolvedEdges.length - 1
                        ? "1px solid var(--spark-hairline, var(--spark-border))"
                        : undefined,
                    color: "var(--spark-text)",
                  }}
                >
                  {columns.map((col) => {
                    const key = col.key;
                    const value =
                      typeof key === "string"
                        ? ((node as Record<string, unknown>)[key] as
                            | T[keyof T]
                            | undefined)
                        : node[key];

                    return (
                      <td
                        key={String(col.key)}
                        className="px-4 py-3 align-middle"
                      >
                        {col.render
                          ? col.render(value, node)
                          : (value as unknown as ReactNode)}
                      </td>
                    );
                  })}

                  {customActions ? (
                    <td className="px-4 py-3 align-middle">
                      {customActions.render(node)}
                    </td>
                  ) : null}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div
        className="flex flex-wrap items-center justify-center gap-1.5 px-4 py-3 border-t"
        style={{ borderColor: "var(--spark-hairline, var(--spark-border))" }}
      >
        {onPreviousChunk ? (
          <button
            type="button"
            onClick={onPreviousChunk}
            disabled={isNavigating || safeCurrentPage <= 1}
            className="inline-flex items-center justify-center min-w-[32px] h-8 px-2.5 rounded-lg text-xs font-medium transition spark-row-hover disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
            style={{
              border: "1px solid var(--spark-border)",
              color: "var(--spark-text-secondary)",
              background: "transparent",
            }}
            title="Previous chunk"
            aria-label="Previous chunk"
          >
            <ChevronsLeft size={14} strokeWidth={1.75} aria-hidden="true" />
          </button>
        ) : null}

        <button
          type="button"
          onClick={onPrevious}
          disabled={!resolvedPageInfo.hasPreviousPage || isNavigating}
          className="inline-flex items-center justify-center min-w-[32px] h-8 px-2.5 rounded-lg text-xs font-medium transition spark-row-hover disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
          style={{
            border: "1px solid var(--spark-border)",
            color: "var(--spark-text-secondary)",
            background: "transparent",
          }}
          title="Previous"
          aria-label="Previous"
        >
          <ChevronLeft size={14} strokeWidth={1.75} aria-hidden="true" />
        </button>

        {paginationItems.map((item) =>
          item.type === "ellipsis" ? (
            <span
              key={item.key}
              className="px-1.5 text-xs"
              style={{ color: "var(--spark-text-meta)" }}
            >
              …
            </span>
          ) : (
            (() => {
              const isCurrent = item.value === safeCurrentPage;
              const reachable = isPageReachable?.(item.value) ?? true;

              return (
                <button
                  key={item.value}
                  type="button"
                  className={`inline-flex items-center justify-center min-w-[32px] h-8 px-2.5 rounded-lg text-xs transition tab-num ${
                    isCurrent
                      ? "font-semibold cursor-default"
                      : reachable
                        ? "font-medium spark-row-hover cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                        : "font-medium opacity-40 cursor-not-allowed"
                  }`}
                  style={
                    isCurrent
                      ? {
                          border: "1px solid var(--spark-lime)",
                          background: "var(--spark-lime)",
                          color: "var(--spark-on-accent)",
                        }
                      : {
                          border: "1px solid var(--spark-border)",
                          color: "var(--spark-text-secondary)",
                          background: "transparent",
                        }
                  }
                  disabled={
                    isCurrent || isNavigating || !onGoToPage || !reachable
                  }
                  title={
                    !onGoToPage
                      ? "Go to page is not enabled"
                      : !reachable
                        ? "Use the arrows to navigate to this page"
                        : "Go to page"
                  }
                  onClick={() => {
                    if (!isCurrent && reachable) onGoToPage?.(item.value);
                  }}
                >
                  {item.value}
                </button>
              );
            })()
          ),
        )}

        <button
          type="button"
          onClick={onNext}
          disabled={!resolvedPageInfo.hasNextPage || isNavigating}
          className="inline-flex items-center justify-center min-w-[32px] h-8 px-2.5 rounded-lg text-xs font-medium transition spark-row-hover disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
          style={{
            border: "1px solid var(--spark-border)",
            color: "var(--spark-text-secondary)",
            background: "transparent",
          }}
          title="Next"
          aria-label="Next"
        >
          <ChevronRight size={14} strokeWidth={1.75} aria-hidden="true" />
        </button>

        {onNextChunk ? (
          <button
            type="button"
            onClick={onNextChunk}
            disabled={isNavigating}
            className="inline-flex items-center justify-center min-w-[32px] h-8 px-2.5 rounded-lg text-xs font-medium transition spark-row-hover disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
            style={{
              border: "1px solid var(--spark-border)",
              color: "var(--spark-text-secondary)",
              background: "transparent",
            }}
            title="Next chunk"
            aria-label="Next chunk"
          >
            <ChevronsRight size={14} strokeWidth={1.75} aria-hidden="true" />
          </button>
        ) : null}
      </div>
    </div>
  );
}
