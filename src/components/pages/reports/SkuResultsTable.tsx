import { Suspense, useEffect, useMemo, useState, type ReactNode } from "react";
import { Link } from "react-router";
import { useLazyLoadQuery } from "react-relay/hooks";
import { ArrowDown, ArrowUp, ArrowUpDown, ArrowUpRight } from "lucide-react";
import { TenantSkuScorecardQuery } from "@/api/queries/TenantSkuScorecardQuery";
import type { TenantSkuScorecardQuery as TenantSkuScorecardQueryType } from "@api/queries/__generated__/TenantSkuScorecardQuery.graphql";
import ErrorBoundary from "@/components/ErrorBoundary";
import BelowFold from "@/components/insights/BelowFold";
import { FROM_SHARED_TOTALS, SOLD_NOT_BY_PRODUCT_TIP, soldNotByProduct } from "@/lib/resultLabels";
import { SparkThumb } from "@/shared/SparkThumb";
import { CanEdit } from "@/shared/ViewOnly";
import { useBuyerPackStore } from "@/store/buyerPackStore";
import { territoryFilterArgs, useActiveTerritoryScope } from "@/store/territoryStore";
import { listedProducts, MOST_PRODUCTS_SENT } from "./sectionFindings";
import { thumbSources } from "@/utils/thumb";
import {
  defaultSkuSort,
  nextSkuSort,
  skuTableTotals,
  skuTotalNote,
  skuValue,
  sortSkuRows,
  type SkuSort,
  type SkuSortKey,
  type SkuTableRow,
} from "./skuTableRows";

/** Rows shown before "Show all". */
const FIRST_ROWS = 8;

const fmt = (n: number) => Math.round(n).toLocaleString("en-US");
const nameKey = (name: string) => name.trim().toLowerCase();

interface Dates {
  startDate?: string;
  endDate?: string;
}

type Pictures = ReadonlyMap<string, string>;
const NO_PICTURES: Pictures = new Map();

/** A column of pictures is only drawn when every product has one of its own. */
const eachHasItsOwn = (rows: ReadonlyArray<SkuTableRow>, pictures: Pictures): boolean => {
  const found = rows.flatMap((r) => pictures.get(nameKey(r.productName)) ?? []);
  return found.length > 0 && new Set(found).size === rows.length;
};

/** Hands over each product's picture. The table is complete without them. */
const SkuPictures: React.FC<Dates & { tenantId: string; onLoaded: (pictures: Pictures) => void }> = ({
  tenantId,
  startDate,
  endDate,
  onLoaded,
}) => {
  const scope = useActiveTerritoryScope();
  const territoryArgs = useMemo(() => territoryFilterArgs(scope), [scope]);
  // What the lists of units sold ask for too, so the two share one answer.
  const data = useLazyLoadQuery<TenantSkuScorecardQueryType>(TenantSkuScorecardQuery, {
    tenantId,
    startDate,
    endDate,
    limit: 200,
    ...territoryArgs,
  });
  const items = data.tenantSkuScorecard?.items;
  useEffect(() => {
    onLoaded(
      new Map(
        (items ?? []).flatMap((i) => (i.imageUrl ? [[nameKey(i.productName), i.imageUrl]] : [])),
      ),
    );
  }, [items, onLoaded]);
  return null;
};

const SortHeader: React.FC<{
  column: SkuSortKey;
  sort: SkuSort;
  onSort: (key: SkuSortKey) => void;
  children: string;
}> = ({ column, sort, onSort, children }) => {
  const active = sort.key === column;
  const Glyph = !active ? ArrowUpDown : sort.direction === "asc" ? ArrowUp : ArrowDown;
  return (
    <th
      role="columnheader"
      scope="col"
      aria-sort={active ? (sort.direction === "asc" ? "ascending" : "descending") : "none"}
      className={column === "name" ? "is-name" : "is-number"}
    >
      <button
        data-print-keep
        type="button"
        onClick={() => onSort(column)}
        className={active ? "is-active" : undefined}
      >
        {children}
        <Glyph size={12} strokeWidth={2} aria-hidden />
      </button>
    </th>
  );
};

/** A figure at the right edge, with a bar under it in the column the table is ranked by. */
const NumberCell: React.FC<{ share: number | null; note?: string; title?: string; children: ReactNode }> = ({
  share,
  note,
  title,
  children,
}) => (
  <td role="cell" className="is-number" title={title}>
    <span className="spark-sku-figure">{children}</span>
    {share != null ? (
      <span className="spark-bar" aria-hidden="true">
        <span style={{ width: `${Math.max(2, Math.round(share * 100))}%` }} />
      </span>
    ) : null}
    {note ? <span className="spark-sku-small">{note}</span> : null}
  </td>
);

export interface SkuGroup {
  one: string;
  color: string;
  bg: string;
}

/** Every product in one ranked table: its figures in columns, and what adds up under them. */
export const SkuResultsTable: React.FC<
  Dates & {
    rows: ReadonlyArray<SkuTableRow>;
    group: (quadrant: string) => SkuGroup;
    tenantId?: string;
    /** The samples and units printed above the table, when it lists every product. */
    above?: { samples: number; sold: number };
    /** How many products these rows were picked from. */
    outOf?: number;
  }
> = ({ rows, group, tenantId, startDate, endDate, above, outOf = rows.length }) => {
  const [chosenSort, setSort] = useState<SkuSort | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [pictures, setPictures] = useState<Pictures>(NO_PICTURES);

  const sort = chosenSort ?? defaultSkuSort(rows);
  const sorted = sortSkuRows(rows, sort);
  const visible = showAll ? sorted : sorted.slice(0, FIRST_ROWS);
  const totals = skuTableTotals(rows);
  const listed =
    rows.length < outOf && outOf >= MOST_PRODUCTS_SENT
      ? `${fmt(rows.length)} of ${listedProducts(outOf)}`
      : listedProducts(rows.length);
  const totalNote = skuTotalNote(rows, totals, above);
  const withNew = rows.some((r) => r.firstTimePct != null);
  const withPictures = eachHasItsOwn(rows, pictures);
  const top = Math.max(
    0,
    ...rows.map((r) => {
      const v = skuValue(r, sort.key);
      return typeof v === "number" ? v : 0;
    }),
  );
  const share = (row: SkuTableRow, key: SkuSortKey) => {
    const v = skuValue(row, key);
    return key === sort.key && typeof v === "number" && top > 0 ? v / top : null;
  };
  const onSort = (key: SkuSortKey) => setSort(nextSkuSort(sort, key));

  return (
    <div className="spark-sku-table-frame">
      {tenantId ? (
        // Pictures only, so they are asked for once the table comes near the screen.
        <BelowFold>
          <ErrorBoundary key={`${tenantId}|${startDate}|${endDate}`} fallback={null}>
            <Suspense fallback={null}>
              <SkuPictures
                tenantId={tenantId}
                startDate={startDate}
                endDate={endDate}
                onLoaded={setPictures}
              />
            </Suspense>
          </ErrorBoundary>
        </BelowFold>
      ) : null}
      <table role="table" className="spark-sku-table tab-num" data-with-new={withNew || undefined}>
        <caption className="sr-only">Products ranked, with samples, units sold and conversion</caption>
        <thead role="rowgroup">
          <tr role="row">
            <SortHeader column="name" sort={sort} onSort={onSort}>Product</SortHeader>
            <SortHeader column="samples" sort={sort} onSort={onSort}>Samples</SortHeader>
            <SortHeader column="sold" sort={sort} onSort={onSort}>Units sold</SortHeader>
            <SortHeader column="conversion" sort={sort} onSort={onSort}>Conversion</SortHeader>
            {withNew ? (
              <SortHeader column="new" sort={sort} onSort={onSort}>New to brand</SortHeader>
            ) : null}
            <th role="columnheader" scope="col" className="is-group">Group</th>
            <th role="columnheader" scope="col" className="is-actions print:hidden">
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody role="rowgroup">
          {visible.map((sku) => {
            const info = group(sku.quadrant);
            const picture = pictures.get(nameKey(sku.productName));
            const href = `/reports/sku-scorecard?sku=${encodeURIComponent(sku.productName)}`;
            const shared = soldNotByProduct(sku);
            return (
              <tr role="row" key={sku.productId}>
                <th role="rowheader" scope="row" className="is-name">
                  <div className="flex items-center gap-3 min-w-0">
                    {withPictures ? (
                      <span className="spark-sku-picture" aria-hidden="true">
                        <SparkThumb
                          sources={thumbSources(picture, 400)}
                          alt=""
                          className="object-contain"
                          onUnavailable={() => setPictures(NO_PICTURES)}
                        />
                      </span>
                    ) : null}
                    <Link
                      to={href}
                      className="min-w-0 break-words no-underline hover:underline underline-offset-2"
                      title={`Inspect ${sku.productName} in Flavor & SKU Scorecard`}
                    >
                      {sku.productName}
                    </Link>
                  </div>
                </th>
                <NumberCell share={share(sku, "samples")}>{fmt(sku.samplesCount)}</NumberCell>
                <NumberCell
                  share={share(sku, "sold")}
                  note={shared || sku.unitsSold > 0 ? undefined : "none recorded"}
                  title={shared ? SOLD_NOT_BY_PRODUCT_TIP : undefined}
                >
                  {shared ? (
                    <>
                      <span aria-hidden="true">—</span>
                      <span className="sr-only">Not recorded by product</span>
                    </>
                  ) : sku.unitsSold > 0 ? (
                    fmt(sku.unitsSold)
                  ) : (
                    <span aria-hidden="true">—</span>
                  )}
                </NumberCell>
                <NumberCell
                  share={share(sku, "conversion")}
                  note={shared ? FROM_SHARED_TOTALS : undefined}
                >
                  {sku.conversionPct != null ? `${sku.conversionPct.toFixed(1)}%` : "—"}
                </NumberCell>
                {withNew ? (
                  <NumberCell share={share(sku, "new")}>
                    {sku.firstTimePct != null ? `${sku.firstTimePct.toFixed(0)}%` : "—"}
                  </NumberCell>
                ) : null}
                <td role="cell" className="is-group">
                  <span
                    className="inline-block text-xs font-semibold px-2 py-0.5 rounded-md whitespace-nowrap"
                    style={{ background: info.bg, color: info.color }}
                  >
                    {info.one}
                  </span>
                </td>
                <td role="cell" className="is-actions print:hidden">
                  <div className="flex items-center justify-end gap-4">
                    <CanEdit>
                      <button
                        type="button"
                        onClick={() =>
                          useBuyerPackStore.getState().openBuyerPack({
                            tenantId: tenantId ?? undefined,
                            startDate,
                            endDate,
                            skuFocus: [sku.productName],
                          })
                        }
                        className="spark-btn-text whitespace-nowrap"
                        aria-label={`Build SKU buyer pack for ${sku.productName}`}
                        title={`Build a SKU-focused buyer pack for ${sku.productName}`}
                      >
                        Buyer pack
                      </button>
                    </CanEdit>
                    <Link to={href} className="spark-btn-text" aria-label={`Scorecard for ${sku.productName}`}>
                      Scorecard
                      <ArrowUpRight size={12} aria-hidden />
                    </Link>
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
        {rows.length > 1 ? (
          <tfoot role="rowgroup">
            <tr role="row">
              <th role="rowheader" scope="row" className="is-name">
                {`Total, ${listed}`}
              </th>
              <td role="cell" className="is-number">{fmt(totals.samples)}</td>
              <td role="cell" className="is-number">{totals.sold > 0 ? fmt(totals.sold) : "—"}</td>
              <td role="cell" colSpan={withNew ? 4 : 3} className="is-rest" />
            </tr>
          </tfoot>
        ) : null}
      </table>
      {rows.length > 1 && totalNote ? (
        <p className="spark-section-note mt-3" data-testid="sku-total-note">
          {totalNote}
        </p>
      ) : null}
      {rows.length > FIRST_ROWS ? (
        <button
          type="button"
          aria-expanded={showAll}
          onClick={() => setShowAll((v) => !v)}
          className="spark-btn-text mt-3"
        >
          {showAll ? `Show top ${FIRST_ROWS}` : rows.length >= MOST_PRODUCTS_SENT ? `Show ${listed}` : `Show all ${listed}`}
        </button>
      ) : null}
    </div>
  );
};
