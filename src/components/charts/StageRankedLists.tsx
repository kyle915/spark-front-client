import React, {
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import { Link, useNavigate } from "react-router";
import { ArrowRight } from "lucide-react";
import { useLazyLoadQuery } from "react-relay/hooks";
import ErrorBoundary from "@/components/ErrorBoundary";
import { PanelSkeleton } from "@/layout/PageSkeletons";
import { TenantSkuPulseQuery } from "@/api/queries/TenantSkuPulseQuery";
import type { TenantSkuPulseQuery as TenantSkuPulseQueryType } from "@api/queries/__generated__/TenantSkuPulseQuery.graphql";
import { TenantSkuScorecardQuery } from "@/api/queries/TenantSkuScorecardQuery";
import type { TenantSkuScorecardQuery as TenantSkuScorecardQueryType } from "@api/queries/__generated__/TenantSkuScorecardQuery.graphql";
import useSparkRole from "@/hooks/useSparkRole";
import { extractCleanSkuFocusName } from "@/components/pages/reports/cohortAndRepeatHelpers";
import { productSplit } from "@/lib/consumerBreakdown";
import { RetryOnFailure } from "@/shared/RetryOnFailure";
import { CanEdit } from "@/shared/ViewOnly";
import { useBuyerPackStore } from "@/store/buyerPackStore";
import type { ChannelLens } from "@/store/channelLensStore";
import { useStoreSheetStore } from "@/store/storeSheetStore";
import { territoryFilterArgs, useActiveTerritoryScope } from "@/store/territoryStore";
import { EmptyChart } from "./EmptyChart";
import {
  aggregateSkuSalesBreakdown,
  buildSalesRowDrilldownHref,
  sliceBreakdownRowsWithToggle,
  unattributedConversionNoteCopy,
  unattributedSoldNoteCopy,
  type SalesBreakdownRow,
} from "./programPerformanceHelpers";
import { RankedBarList, type RankedBarListProps } from "./RankedBarList";
import { RebookTopStoresBar } from "./RebookTopStoresBar";
import { pickTopStoresForWave, storeKeysByLabel } from "./rebookTopStores";
import {
  placeListNote,
  stagePlaceList,
  type StageExportList,
  type StageListRow,
  type StagePlaceRow,
} from "./stageLists";
import { StoreHrefLoader } from "./StoreHrefLoader";
import { formatStageValue, type StageMetric, type StageMode, type StageNoun } from "./weeklyStageSeries";

/** Rows shown before "Show all". */
const TOP_ROWS = 5;
/** The product list, for "See products" and the "View samples by product" jump. */
const PRODUCT_LIST_ID = "report-products";

const META = { color: "var(--spark-text-meta)" } as const;
const SECONDARY = { color: "var(--spark-text-secondary)" } as const;
const count = (n: number) => n.toLocaleString("en-US");

type RegisterList = (key: string, order: number, list: StageExportList | null) => void;

interface ListWindow {
  tenantId: string;
  startDate: string;
  endDate: string;
}

const RowButton: React.FC<{
  title: string;
  /** For a word that does not say which row it is about. */
  label?: string;
  onClick: () => void;
  children: ReactNode;
}> = ({ title, label, onClick, children }) => (
  <button
    type="button"
    onClick={onClick}
    className="spark-btn-ghost !py-1 !px-2 !text-xs whitespace-nowrap cursor-pointer"
    title={title}
    aria-label={label}
  >
    {children}
  </button>
);

/** One ranked list: a title, five rows, and "Show all" when there are more. */
const RankedListCard: React.FC<{
  title: string;
  categoryHeader: string;
  valueHeader: string;
  /** What the column says on screen, when that needs more words than the file's column name. */
  valueLabel?: string;
  secondaryHeader?: string;
  rows: ReadonlyArray<StageListRow>;
  /** "stores", for "Show all 23 stores". */
  plural: string;
  total?: number;
  nonAdditive?: boolean;
  formatValue?: (n: number) => string;
  empty: string;
  note?: ReactNode;
  listKey: string;
  order: number;
  register: RegisterList;
  onRowSelect?: RankedBarListProps["onRowSelect"];
  renderRowAction?: RankedBarListProps["renderRowAction"];
  rowButtons?: RankedBarListProps["rowButtons"];
  id?: string;
}> = ({
  title,
  categoryHeader,
  valueHeader,
  valueLabel = valueHeader,
  secondaryHeader,
  rows,
  plural,
  total,
  nonAdditive = false,
  formatValue = count,
  empty,
  note,
  listKey,
  order,
  register,
  onRowSelect,
  renderRowAction,
  rowButtons,
  id,
}) => {
  const [showAll, setShowAll] = useState(false);
  const { visibleRows, totalNamedCount } = sliceBreakdownRowsWithToggle(rows, showAll, TOP_ROWS);

  useEffect(() => {
    register(listKey, order, {
      heading: title,
      categoryHeader,
      valueHeader,
      ...(secondaryHeader ? { secondaryHeader } : {}),
      rows: rows.map((row) => ({
        label: row.label,
        value: row.value,
        secondary: row.secondaryText ?? null,
      })),
    });
    return () => register(listKey, order, null);
  }, [register, listKey, order, title, categoryHeader, valueHeader, secondaryHeader, rows]);

  if (rows.length === 0) {
    return (
      <section id={id} aria-label={title} className="min-w-0">
        <EmptyChart title={title}>{empty}</EmptyChart>
      </section>
    );
  }
  return (
    <section id={id} aria-label={title} className="min-w-0 flex flex-col items-stretch gap-2.5">
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="spark-section-subtitle">
          {title}
        </h3>
        <span className="text-xs whitespace-nowrap" style={META}>
          {valueLabel}
        </span>
      </div>
      <RankedBarList
        rows={visibleRows}
        total={total}
        mode="absolute"
        nonAdditive={nonAdditive}
        ariaLabel={title}
        formatValue={formatValue}
        onRowSelect={onRowSelect}
        renderRowAction={renderRowAction}
        rowButtons={rowButtons}
        nameOnOwnLine={categoryHeader === "Product"}
      />
      {totalNamedCount > TOP_ROWS ? (
        <button
          type="button"
          aria-expanded={showAll}
          onClick={() => setShowAll((v) => !v)}
          className="spark-btn-text self-start"
        >
          {showAll ? `Show top ${TOP_ROWS}` : `Show all ${count(totalNamedCount)} ${plural}`}
        </button>
      ) : null}
      {note ? (
        <div className="text-xs leading-relaxed" style={META}>
          {note}
        </div>
      ) : null}
    </section>
  );
};

/* ───────────────────────── places: sampled and events ───────────────────────── */

export interface StageListsBreakdown {
  readonly approvedEvents: number;
  readonly byStore?: ReadonlyArray<StagePlaceRow> | null;
  readonly byRetailer?: ReadonlyArray<StagePlaceRow> | null;
  readonly byState?: ReadonlyArray<StagePlaceRow> | null;
}

interface PlaceListsProps extends ListWindow {
  metric: "sampled" | "events";
  mode: StageMode;
  noun: StageNoun;
  fieldWork: boolean;
  breakdown: StageListsBreakdown | null;
  register: RegisterList;
}

const sameLinks = (a: Record<string, string>, b: Record<string, string>) =>
  Object.keys(a).length === Object.keys(b).length && Object.keys(b).every((k) => a[k] === b[k]);

const StoreList: React.FC<PlaceListsProps> = ({
  tenantId,
  metric,
  mode,
  noun,
  fieldWork,
  breakdown,
  register,
}) => {
  const [links, setLinks] = useState<Record<string, string>>({});
  const list = useMemo(
    () => stagePlaceList(breakdown?.byStore, { metric, mode, noun }),
    [breakdown?.byStore, metric, mode, noun],
  );
  const rows = useMemo(
    () =>
      list.rows.map((row) => ({
        ...row,
        href: row.venue ? null : row.storeKey ? `/store/${row.storeKey}` : (links[row.label] ?? null),
      })),
    [list.rows, links],
  );
  // A placed store carries its own page key; its name is only a fallback.
  const unkeyed = useMemo(
    () => list.rows.filter((row) => !row.venue && !row.storeKey).map((row) => row.label),
    [list.rows],
  );
  const onResolved = useCallback((next: Record<string, string>) => {
    setLinks((prev) => (sameLinks(prev, next) ? prev : next));
  }, []);
  const places = fieldWork ? "venues" : "stores";
  return (
    <>
      {tenantId && unkeyed.length > 0 ? (
        <ErrorBoundary key={tenantId} fallback={null}>
          <Suspense fallback={null}>
            <StoreHrefLoader tenantId={tenantId} labels={unkeyed} onResolved={onResolved} />
          </Suspense>
        </ErrorBoundary>
      ) : null}
      <RankedListCard
        listKey="stores"
        order={0}
        register={register}
        title={fieldWork ? "Venues and metros" : "Top stores"}
        categoryHeader={fieldWork ? "Venue or metro" : "Store"}
        valueHeader={metric === "events" ? "Events" : "Sampled"}
        secondaryHeader={mode === "perDemo" ? `Per ${noun}` : undefined}
        rows={rows}
        plural={places}
        total={list.total}
        nonAdditive={metric === "events"}
        empty={`No ${fieldWork ? "venue or metro" : "store"} recorded on approved recaps in these dates.`}
        note={placeListNote({
          list,
          metric,
          places,
          missingText: `with no ${fieldWork ? "venue" : "store"} on the event`,
          approvedEvents: breakdown?.approvedEvents ?? 0,
        })}
        onRowSelect={(_row, index) => {
          const row = rows[index];
          if (!row || row.venue) return;
          const storeKey = row.href?.startsWith("/store/")
            ? row.href.slice("/store/".length)
            : undefined;
          useStoreSheetStore.getState().openStoreSheet({
            ...(storeKey ? { storeKey } : {}),
            storeName: row.label,
            fallbackTitle: row.label,
          });
        }}
      />
    </>
  );
};

const BuyerPackButton: React.FC<ListWindow & { retailer: string }> = ({ retailer, ...window }) => (
  <CanEdit>
    <RowButton
      title={`Build a buyer pack for ${retailer}`}
      onClick={() =>
        useBuyerPackStore.getState().openBuyerPack({ retailer, ...window, autoGenerate: true })
      }
    >
      Build buyer pack
    </RowButton>
  </CanEdit>
);

const EditRetailerPanel = lazy(() => import("@/catalogs/storeNames/EditRetailerPanel"));

const RETAILERS_TITLE = "Top retailers";

const RetailerList: React.FC<PlaceListsProps> = ({
  tenantId,
  startDate,
  endDate,
  metric,
  mode,
  noun,
  breakdown,
  register,
}) => {
  const navigate = useNavigate();
  const list = useMemo(
    () => stagePlaceList(breakdown?.byRetailer, { metric, mode, noun }),
    [breakdown?.byRetailer, metric, mode, noun],
  );
  // Ignite staff only, and not while they look at the client's view. The role
  // reads as staff until the login is known, so that is asked for too.
  const { isAdmin, canToggleRole } = useSparkRole();
  const staff = isAdmin && canToggleRole;
  const [editing, setEditing] = useState<string | null>(null);

  // The edited row is gone once the list is read again, and focus with it:
  // carry on from the row it is counted in now.
  const moved = useRef<{ from: string; to: string } | null>(null);
  useEffect(() => {
    if (!moved.current || list.rows.some((row) => row.label === moved.current?.from)) return;
    const { to } = moved.current;
    moved.current = null;
    if (document.activeElement !== document.body) return;
    const rows = [
      ...document.querySelectorAll<HTMLElement>(
        `section[aria-label="${RETAILERS_TITLE}"] [data-ranked-bar-list] > li > [title]`,
      ),
    ];
    (rows.find((row) => row.title === to) ?? rows[0])?.focus({ preventScroll: true });
  }, [list.rows]);

  return (
    <>
      <RankedListCard
        listKey="retailers"
        order={1}
        register={register}
        title={RETAILERS_TITLE}
        categoryHeader="Retailer"
        valueHeader={metric === "events" ? "Events" : "Sampled"}
        secondaryHeader={mode === "perDemo" ? `Per ${noun}` : undefined}
        rows={list.rows}
        plural="retailers"
        total={list.total}
        nonAdditive={metric === "events"}
        empty="No retailer recorded on approved recaps in these dates."
        note={placeListNote({
          list,
          metric,
          places: "retailers",
          missingText: "with no retailer on the event",
          approvedEvents: breakdown?.approvedEvents ?? 0,
        })}
        onRowSelect={(row) => {
          const href = buildSalesRowDrilldownHref("retailers", row.label, startDate, endDate);
          if (href) navigate(href);
        }}
        rowButtons={staff ? "two" : "one"}
        renderRowAction={(row) =>
          row.venue ? null : (
            <>
              {staff ? (
                <RowButton
                  title={`Change what ${row.label} is counted under`}
                  label={`Edit ${row.label}`}
                  onClick={() => setEditing(row.label)}
                >
                  Edit
                </RowButton>
              ) : null}
              <BuyerPackButton
                tenantId={tenantId}
                startDate={startDate}
                endDate={endDate}
                retailer={row.label}
              />
            </>
          )
        }
      />
      {staff && editing ? (
        <ErrorBoundary key={editing} fallback={null}>
          <Suspense fallback={null}>
            <EditRetailerPanel
              tenantId={tenantId}
              retailer={editing}
              onClose={() => setEditing(null)}
              onSaved={(to) => {
                moved.current = { from: editing, to };
              }}
            />
          </Suspense>
        </ErrorBoundary>
      ) : null}
    </>
  );
};

const StateList: React.FC<PlaceListsProps> = ({ metric, mode, noun, breakdown, register }) => {
  const navigate = useNavigate();
  const list = useMemo(
    () => stagePlaceList(breakdown?.byState, { metric, mode, noun }),
    [breakdown?.byState, metric, mode, noun],
  );
  const openMap = (label: string) => navigate(`/account-map?state=${encodeURIComponent(label)}`);
  return (
    <RankedListCard
      listKey="states"
      order={2}
      register={register}
      title="States"
      categoryHeader="State"
      valueHeader={metric === "events" ? "Events" : "Sampled"}
      valueLabel={
        metric === "sampled" && mode !== "perDemo" ? "Sampled, share of all sampled" : undefined
      }
      secondaryHeader={mode === "perDemo" ? `Per ${noun}` : undefined}
      rows={list.rows}
      plural="states"
      total={list.total}
      nonAdditive={metric === "events"}
      empty="No state recorded on approved recaps in these dates."
      note={placeListNote({
        list,
        metric,
        places: "states",
        missingText: "with no state on the event",
        approvedEvents: breakdown?.approvedEvents ?? 0,
      })}
      onRowSelect={(row) => openMap(row.label)}
      renderRowAction={(row) => (
        <RowButton title={`Open ${row.label} on the account map`} onClick={() => openMap(row.label)}>
          Map
        </RowButton>
      )}
    />
  );
};

const SkuBuyerPackButton: React.FC<ListWindow & { product: string }> = ({ product, ...window }) => {
  const sku = extractCleanSkuFocusName(product);
  if (!sku) return null;
  return (
    <CanEdit>
      <RowButton
        title={`Build a buyer pack about ${sku}`}
        onClick={() => useBuyerPackStore.getState().openBuyerPack({ ...window, skuFocus: [sku] })}
      >
        Build SKU buyer pack
      </RowButton>
    </CanEdit>
  );
};

/** Samples by product. Samples are not split by channel, so only shown for all of them. */
const SampledProductList: React.FC<
  ListWindow & { register: RegisterList; jumpRef: RefObject<boolean>; attempt: number }
> = ({ tenantId, startDate, endDate, register, jumpRef, attempt }) => {
  const navigate = useNavigate();
  const scope = useActiveTerritoryScope();
  const territoryArgs = useMemo(() => territoryFilterArgs(scope), [scope]);
  const data = useLazyLoadQuery<TenantSkuPulseQueryType>(
    TenantSkuPulseQuery,
    { tenantId, startDate, endDate, ...territoryArgs },
    { fetchPolicy: attempt > 0 ? "network-only" : "store-or-network", fetchKey: attempt },
  );
  const pulse = data.tenantSkuPulse;
  const { rows, beyond, total } = useMemo(() => {
    const items = pulse?.items ?? [];
    const split = productSplit(items, pulse?.totalSamples ?? 0, items.length);
    const named = split.bars.filter((bar) => !bar.context);
    return {
      rows: named.map((bar) => ({ key: bar.label, label: bar.label, value: bar.value })),
      beyond: split.total - named.reduce((sum, bar) => sum + bar.value, 0),
      total: split.total,
    };
  }, [pulse]);
  // Mounted only once its rows are here, so a jump asked for earlier lands on them.
  useEffect(() => {
    if (!jumpRef.current) return;
    jumpRef.current = false;
    document.getElementById(PRODUCT_LIST_ID)?.scrollIntoView({ block: "center" });
  }, [jumpRef]);
  return (
    <>
      <RankedListCard
        id={PRODUCT_LIST_ID}
        listKey="products"
        order={3}
        register={register}
        title="Samples handed out by product"
        categoryHeader="Product"
        valueHeader="Samples"
        rows={rows}
        plural="products"
        total={total}
        empty="No recap in these dates logged samples by product."
        note={beyond > 0 ? `${count(beyond)} samples of other products.` : null}
        onRowSelect={(row) => {
          const href = buildSalesRowDrilldownHref(
            "products",
            extractCleanSkuFocusName(row.label) ?? "",
            startDate,
            endDate,
          );
          if (href) navigate(href);
        }}
        renderRowAction={(row) => (
          <SkuBuyerPackButton
            tenantId={tenantId}
            startDate={startDate}
            endDate={endDate}
            product={row.label}
          />
        )}
      />
    </>
  );
};

/* ───────────────────────── products and retailers: sales ───────────────────────── */

interface SalesListsProps extends ListWindow {
  metric: "sold" | "conversion";
  mode: StageMode;
  channel: ChannelLens;
  reportedSold: number;
  onShowSampledProducts: () => void;
  register: RegisterList;
  attempt: number;
}

/** The server's own units per demo, by name, for the second figure. */
function perDemoByName(
  rows: ReadonlyArray<{ name: string; unitsPerDemo?: number | null }>,
): Map<string, string> {
  const out = new Map<string, string>();
  for (const { name, unitsPerDemo } of rows) {
    if (typeof unitsPerDemo === "number" && unitsPerDemo > 0) {
      out.set(
        name.trim().toLowerCase(),
        `${formatStageValue(unitsPerDemo, "sold", "perDemo")} per demo`,
      );
    }
  }
  return out;
}

const SalesLists: React.FC<SalesListsProps> = ({
  tenantId,
  startDate,
  endDate,
  metric,
  mode,
  channel,
  reportedSold,
  onShowSampledProducts,
  register,
  attempt,
}) => {
  const navigate = useNavigate();
  const scope = useActiveTerritoryScope();
  const territoryArgs = useMemo(() => territoryFilterArgs(scope), [scope]);
  const data = useLazyLoadQuery<TenantSkuScorecardQueryType>(
    TenantSkuScorecardQuery,
    { tenantId, startDate, endDate, limit: 200, ...territoryArgs },
    { fetchPolicy: attempt > 0 ? "network-only" : "store-or-network", fetchKey: attempt },
  );
  const scorecard = data.tenantSkuScorecard;
  const allChannels = channel === "all";
  const aggregated = useMemo(
    () =>
      aggregateSkuSalesBreakdown(scorecard?.items ?? [], {
        unattributedUnitsSold: scorecard?.unattributedUnitsSold ?? 0,
        // The scorecard covers every channel, so only the all-channel total can be compared.
        totalReportedSold: allChannels ? reportedSold : undefined,
        retailers: scorecard?.retailers ?? undefined,
      }),
    [scorecard, reportedSold, allChannels],
  );
  const isConversion = metric === "conversion";
  const showPerDemo = !isConversion && mode === "perDemo";

  const { products, retailers } = useMemo(() => {
    const withPerDemo = (
      rows: ReadonlyArray<SalesBreakdownRow>,
      names: ReadonlyArray<{ name: string; unitsPerDemo?: number | null }>,
    ): StageListRow[] => {
      if (!showPerDemo) return [...rows];
      const each = perDemoByName(names);
      return rows.map((row) => ({
        ...row,
        secondaryText: row.quiet ? null : (each.get(row.label.toLowerCase()) ?? null),
      }));
    };
    return {
      products: withPerDemo(
        isConversion ? aggregated.byProductConversion : aggregated.byProductSold,
        (scorecard?.items ?? []).map((i) => ({ name: i.productName, unitsPerDemo: i.unitsPerDemo })),
      ),
      retailers: withPerDemo(
        isConversion ? aggregated.byRetailerConversion : aggregated.byRetailerSold,
        (scorecard?.retailers ?? []).map((r) => ({
          name: r.retailerName,
          unitsPerDemo: r.unitsPerDemo,
        })),
      ),
    };
  }, [aggregated, scorecard, isConversion, showPerDemo]);

  const noteArgs = {
    attributedSold: aggregated.attributedSold,
    unattributedSold: aggregated.unattributedSold,
    productSoldTotal: aggregated.productSoldTotal,
  };
  const soldNote = isConversion ? null : unattributedSoldNoteCopy(noteArgs);
  const conversionNote = isConversion ? unattributedConversionNoteCopy(noteArgs) : null;
  const showSampledCompanion =
    Boolean(soldNote) && aggregated.mostlyUnattributed && aggregated.byProductSampled.length > 0;
  const formatValue = isConversion ? (n: number) => `${n.toFixed(1)}%` : count;
  const openRow = (view: "products" | "retailers") => (row: { label: string }) => {
    const href = buildSalesRowDrilldownHref(view, row.label, startDate, endDate);
    if (href) navigate(href);
  };
  const shared = {
    register,
    valueHeader: isConversion ? "Conversion" : "Units sold",
    secondaryHeader: showPerDemo ? "Per demo" : undefined,
    nonAdditive: isConversion,
    formatValue,
  };

  return (
    <>
      <RankedListCard
        {...shared}
        id={PRODUCT_LIST_ID}
        listKey={`${metric}-products`}
        order={0}
        title="By product"
        categoryHeader="Product"
        rows={products}
        plural="products"
        total={isConversion ? undefined : aggregated.productSoldTotal}
        empty={
          isConversion
            ? "No recap in these dates counted sales and samples for one product."
            : "No recap in these dates logged units sold by product."
        }
        note={
          <>
            {conversionNote ? (
              <p className="m-0" data-unattributed-conversion-note="true">
                {conversionNote}
              </p>
            ) : null}
            {soldNote ? (
              <p className="m-0" data-unattributed-sold-note="true">
                {soldNote}
                {allChannels ? (
                  <>
                    {" "}
                    <button
                      type="button"
                      onClick={onShowSampledProducts}
                      className="bg-transparent border-0 p-0 text-xs font-medium underline underline-offset-4 cursor-pointer"
                      style={SECONDARY}
                    >
                      View samples by product
                    </button>
                  </>
                ) : null}
              </p>
            ) : null}
            <Link
              to="/reports/sku-scorecard"
              className="inline-flex items-center gap-1 font-medium no-underline hover:underline underline-offset-4 mt-1"
              style={SECONDARY}
            >
              <span>Open full SKU scorecard</span>
              <ArrowRight size={12.5} strokeWidth={1.75} aria-hidden="true" />
            </Link>
          </>
        }
        onRowSelect={openRow("products")}
      />
      <RankedListCard
        {...shared}
        listKey={`${metric}-retailers`}
        order={1}
        title="By retailer"
        categoryHeader="Retailer"
        rows={retailers}
        plural="retailers"
        total={isConversion ? undefined : aggregated.retailerSoldTotal}
        empty={
          isConversion
            ? "No recap in these dates counted sales and samples at a named retailer."
            : "No recap in these dates logged units sold at a named retailer."
        }
        note={
          allChannels ? null : "Both lists cover every channel. Sales by product and retailer are not split by channel."
        }
        onRowSelect={openRow("retailers")}
        renderRowAction={(row) => (
          <BuyerPackButton
            tenantId={tenantId}
            startDate={startDate}
            endDate={endDate}
            retailer={row.label}
          />
        )}
      />
      {showSampledCompanion ? (
        <div data-sampled-skus-companion="true" className="min-w-0">
          <RankedListCard
            listKey={`${metric}-sampled-products`}
            order={2}
            register={register}
            title="Samples by product"
            categoryHeader="Product"
            valueHeader="Samples"
            rows={aggregated.byProductSampled}
            plural="products"
            total={aggregated.productSampledTotal}
            empty=""
            onRowSelect={openRow("products")}
          />
        </div>
      ) : null}
      <SalesRebook rows={retailers} isConversion={isConversion} />
    </>
  );
};

const SalesRebook: React.FC<{ rows: ReadonlyArray<StageListRow>; isConversion: boolean }> = ({
  rows,
  isConversion,
}) => (
  <CanEdit>
    <div className="lg:col-span-2 empty:hidden">
      <RebookTopStoresBar
        storeNames={pickTopStoresForWave(
          rows
            .filter((row) => !row.quiet)
            .map((row) => ({
              label: row.label,
              sold: isConversion ? null : row.value,
              unitsPerHour: isConversion ? row.value : null,
            })),
        )}
        noun="top retailers"
        compact
      />
    </div>
  </CanEdit>
);

/* ───────────────────────── the lists together ───────────────────────── */

export interface StageRankedListsProps extends ListWindow {
  metric: StageMetric;
  mode: StageMode;
  noun: StageNoun;
  channel: ChannelLens;
  /** Festivals and field events: venues instead of stores and retailers. */
  fieldWork: boolean;
  breakdown: StageListsBreakdown | null;
  /** The units sold tile, to reconcile the product list with it. */
  reportedSold: number;
  /** Switches the page to consumers sampled, where the product list is. */
  onShowSampled: () => void;
  /** Hands each visible list to the caller's CSV and brief. */
  register: RegisterList;
}

/** The ranked lists under the main chart, following the selected number. */
export const StageRankedLists: React.FC<StageRankedListsProps> = ({
  metric,
  mode,
  noun,
  channel,
  fieldWork,
  breakdown,
  reportedSold,
  onShowSampled,
  register,
  ...window
}) => {
  const jumpRef = useRef(false);
  const territory = JSON.stringify(territoryFilterArgs(useActiveTerritoryScope()));
  const places = { ...window, mode, noun, fieldWork, breakdown, register };
  return (
    <div
      data-testid="stage-ranked-lists"
      data-stage-lists=""
      className="grid grid-cols-1 lg:grid-cols-2 gap-x-8 gap-y-7"
    >
      {metric === "sold" || metric === "conversion" ? (
        <RetryOnFailure
          key={`sales|${window.tenantId}|${window.startDate}|${window.endDate}`}
          what="Sales by product and retailer"
          resetKey={territory}
        >
          {(attempt) => (
            <Suspense fallback={<PanelSkeleton label="Loading sales by product and retailer" />}>
              <SalesLists
                {...window}
                metric={metric}
                mode={mode}
                channel={channel}
                reportedSold={reportedSold}
                onShowSampledProducts={() => {
                  jumpRef.current = true;
                  onShowSampled();
                }}
                register={register}
                attempt={attempt}
              />
            </Suspense>
          )}
        </RetryOnFailure>
      ) : (
        <>
          <StoreList {...places} metric={metric} />
          {fieldWork ? null : <RetailerList {...places} metric={metric} />}
          <StateList {...places} metric={metric} />
          {metric === "sampled" && channel === "all" ? (
            <RetryOnFailure
              key={`products|${window.tenantId}|${window.startDate}|${window.endDate}`}
              what="Samples handed out by product"
              resetKey={territory}
            >
              {(attempt) => (
                <Suspense fallback={<PanelSkeleton label="Loading samples by product" />}>
                  <SampledProductList
                    {...window}
                    register={register}
                    jumpRef={jumpRef}
                    attempt={attempt}
                  />
                </Suspense>
              )}
            </RetryOnFailure>
          ) : null}
          {fieldWork ? null : (
            <CanEdit>
              <div className="lg:col-span-2 empty:hidden">
                <RebookTopStoresBar
                  storeNames={pickTopStoresForWave(
                    (breakdown?.byStore ?? []).map((store) => ({
                      label: store.label,
                      sampled: store.consumers,
                      kind: store.kind,
                    })),
                  )}
                  storeKeys={storeKeysByLabel(breakdown?.byStore ?? [])}
                  noun="top stores"
                />
              </div>
            </CanEdit>
          )}
        </>
      )}
    </div>
  );
};
