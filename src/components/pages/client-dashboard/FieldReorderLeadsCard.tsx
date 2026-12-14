import { useMemo, useState } from "react";
import { useLazyLoadQuery } from "react-relay/hooks";
import { Link } from "react-router";
import { AlertTriangle, CalendarPlus, ExternalLink, Mail, MapPin, PackageCheck, Tag } from "lucide-react";
import { buildRepeatDemoHref } from "@/recap/repeatDemoUrl";
import { AccountMapStoreSignalsQuery } from "@/api/queries/AccountMapStoreSignalsQuery";
import type { AccountMapStoreSignalsQuery as AccountMapStoreSignalsQueryType } from "@api/queries/__generated__/AccountMapStoreSignalsQuery.graphql";
import { CopyMorphButton } from "@/motion/CopyMorphButton";
import { LeafTabs, type LeafTabOption } from "@/motion/LeafTabs";
import SparkThumb from "@/shared/SparkThumb";
import { useStoreSheetStore } from "@/store/storeSheetStore";
import {
  territoryFilterArgs,
  useActiveTerritoryScope,
} from "@/store/territoryStore";
import { formatEventDate } from "@/utils/eventLabel";
import { thumbSources } from "@/utils/thumb";
import {
  filterFieldSignalLeads,
  formatBrokerReorderLeadNote,
  type FieldLeadFilterKey,
  type FieldSignalLeadRow,
} from "./fieldReorderLeadsHelpers";

export interface FieldReorderLeadsCardProps {
  tenantId: string;
  brandName?: string | null;
  startDate?: string | null;
  endDate?: string | null;
  embedded?: boolean;
  /** Suppress duplicate inner <h2> and nested <LeafTabs> when embedded inside ClientRecommendedActionsWorkbench. */
  compactEmbedded?: boolean;
}

/**
 * Filters field signal lead rows to an inclusive YYYY-MM-DD reporting window
 * when `startDate` and/or `endDate` are provided. Rows without a valid ISO
 * date are retained so undated signals are never silently dropped.
 */
// eslint-disable-next-line react-refresh/only-export-components
export function filterLeadsByDateWindow(
  rows: ReadonlyArray<FieldSignalLeadRow>,
  startDate?: string | null,
  endDate?: string | null,
): FieldSignalLeadRow[] {
  const start = (startDate ?? "").trim().slice(0, 10);
  const end = (endDate ?? "").trim().slice(0, 10);
  if (!start && !end) return [...rows];
  return rows.filter((row) => {
    const ymd = (row.eventDate ?? "").trim().slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return true;
    if (start && ymd < start) return false;
    if (end && ymd > end) return false;
    return true;
  });
}

export const FieldReorderLeadsCard: React.FC<FieldReorderLeadsCardProps> = ({
  tenantId,
  brandName,
  startDate,
  endDate,
  embedded = false,
  compactEmbedded = false,
}) => {
  const [filter, setFilter] = useState<FieldLeadFilterKey>("all");
  const [expanded, setExpanded] = useState(false);
  const scope = useActiveTerritoryScope();
  const territoryArgs = useMemo(() => territoryFilterArgs(scope), [scope]);
  const openStoreSheet = useStoreSheetStore((s) => s.openStoreSheet);

  const data = useLazyLoadQuery<AccountMapStoreSignalsQueryType>(
    AccountMapStoreSignalsQuery,
    {
      tenantId,
      startDate: startDate || null,
      endDate: endDate || null,
      ...territoryArgs,
    },
    { fetchPolicy: "store-or-network" },
  );

  const allRows: FieldSignalLeadRow[] = useMemo(
    () =>
      (data.accountMapStoreSignals ?? []).map((r) => ({
        recapUuid: r.recapUuid,
        storeKey: r.storeKey,
        storeName: r.storeName,
        chain: r.chain ?? "",
        address: r.address,
        city: r.city,
        stateCode: r.stateCode,
        eventDate: r.eventDate,
        stockoutRisk: r.stockoutRisk,
        reorderOpportunity: r.reorderOpportunity,
        managerContact: r.managerContact,
        managerNote: r.managerNote,
        competitorBrand: r.competitorBrand,
        competitorPromo: r.competitorPromo,
        rmmEmail: r.rmmEmail,
        distributorName: r.distributorName,
        photoUrl: r.photoUrl ?? "",
      })),
    [data.accountMapStoreSignals],
  );

  const windowedRows = useMemo(
    () => filterLeadsByDateWindow(allRows, startDate, endDate),
    [allRows, startDate, endDate],
  );

  const scopedAll = useMemo(
    () => filterFieldSignalLeads(windowedRows, "all", scope),
    [windowedRows, scope],
  );
  const reorderCount = useMemo(
    () => filterFieldSignalLeads(windowedRows, "reorder", scope).length,
    [windowedRows, scope],
  );
  const stockoutCount = useMemo(
    () => filterFieldSignalLeads(windowedRows, "stockout", scope).length,
    [windowedRows, scope],
  );
  const competitorCount = useMemo(
    () => filterFieldSignalLeads(windowedRows, "competitor", scope).length,
    [windowedRows, scope],
  );
  const filteredRows = useMemo(
    () => filterFieldSignalLeads(windowedRows, filter, scope),
    [windowedRows, filter, scope],
  );

  if (scopedAll.length === 0) {
    if (!embedded) return null;
    const hasWindow = Boolean((startDate ?? "").trim() || (endDate ?? "").trim());
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 py-1 text-xs" style={{ color: "var(--spark-text-meta)" }}>
        <span>
          {hasWindow
            ? "No reorder leads or competitor shelf promos in this date window."
            : "No reorder leads or competitor shelf promos captured yet."}
        </span>
        <Link
          to="/account-map"
          className="font-medium underline underline-offset-2"
          style={{ color: "var(--spark-text-secondary)" }}
        >
          Open Account Map
        </Link>
      </div>
    );
  }

  const visibleRows = expanded ? filteredRows : filteredRows.slice(0, 5);
  const allPills: Array<LeafTabOption<FieldLeadFilterKey> & { count: number }> = [
    { key: "all", label: "All leads", count: scopedAll.length },
    { key: "reorder", label: "Reorder leads", count: reorderCount },
    { key: "stockout", label: "Stockout risks", count: stockoutCount },
    { key: "competitor", label: "Competitor promos", count: competitorCount },
  ];
  const pills = allPills.filter((p) => p.key === "all" || p.count > 0);

  return (
    <section
      className={embedded ? "space-y-3.5" : "spark-card p-4 sm:p-5 space-y-3.5"}
      aria-label="Reorder and competitor promo leads"
    >
      {compactEmbedded ? (
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span
            className="tab-num"
            style={{ color: "var(--spark-text-meta)" }}
          >
            {scopedAll.length} {scopedAll.length === 1 ? "store" : "stores"} with recent field signals
          </span>
          <Link
            to="/account-map"
            className="text-xs font-medium inline-flex items-center gap-1 no-underline hover:underline"
            style={{ color: "var(--spark-text-secondary)" }}
          >
            <MapPin size={12.5} strokeWidth={1.9} aria-hidden />
            <span>Account map</span>
          </Link>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2
                className="text-base font-semibold m-0"
                style={{ color: "var(--spark-text)", letterSpacing: "-0.015em" }}
              >
                Reorder &amp; promo leads
              </h2>
              <span
                className="px-2 py-0.5 rounded-full text-xs font-semibold tab-num"
                style={{
                  background: "var(--spark-surface-2)",
                  border: "1px solid var(--spark-border)",
                  color: "var(--spark-text-secondary)",
                }}
              >
                {scopedAll.length} {scopedAll.length === 1 ? "store" : "stores"}
              </span>
            </div>
            <p
              className="text-xs mt-0.5 mb-0"
              style={{ color: "var(--spark-text-meta)" }}
            >
              Actionable restock requests, buyer contacts, and competitor shelf promos captured during recent activations.
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap max-w-full">
            <div className="max-w-full overflow-x-auto spark-scroll-fade">
              <LeafTabs
                ariaLabel="Filter store signals"
                size="sm"
                value={filter}
                onChange={setFilter}
                options={pills}
              />
            </div>
            <Link
              to="/account-map"
              className="text-xs font-medium inline-flex items-center gap-1 no-underline hover:underline px-2 py-1"
              style={{ color: "var(--spark-text-secondary)" }}
            >
              <MapPin size={12.5} strokeWidth={1.9} aria-hidden />
              <span>Account map</span>
            </Link>
          </div>
        </div>
      )}

      <ul
        className="divide-y m-0 p-0 list-none border-t"
        style={{
          borderColor: "var(--spark-hairline, var(--spark-border))",
        }}
      >
        {visibleRows.map((row) => {
          const loc = [row.city, row.stateCode].filter(Boolean).join(", ");
          const dateLabel = formatEventDate(row.eventDate) || row.eventDate;
          const noteText = formatBrokerReorderLeadNote(row, brandName);
          return (
            <li
              key={`${row.recapUuid}-${row.storeKey || row.storeName}`}
              className="py-3 flex flex-col sm:flex-row sm:items-start justify-between gap-3"
              style={{
                borderColor: "var(--spark-hairline, var(--spark-border))",
              }}
            >
              <div className="flex items-start gap-3 min-w-0 flex-1">
                {row.photoUrl ? (
                  <div
                    className="w-12 h-12 rounded-[8px] overflow-hidden shrink-0"
                    style={{
                      background: "var(--spark-surface-2)",
                      boxShadow:
                        "inset 0 0 0 1px var(--spark-hairline, var(--spark-border))",
                    }}
                  >
                    <SparkThumb
                      sources={thumbSources(row.photoUrl, 400)}
                      alt={row.storeName}
                    />
                  </div>
                ) : null}

                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <button
                      type="button"
                      onClick={() =>
                        openStoreSheet({
                          storeKey: row.storeKey || null,
                          storeName: row.storeName,
                          address: row.address || null,
                          state: row.stateCode || null,
                          fallbackTitle: row.storeName,
                        })
                      }
                      className="text-sm font-semibold text-left bg-transparent border-0 p-0 cursor-pointer hover:underline"
                      style={{
                        color: "var(--spark-text)",
                        textUnderlineOffset: "3px",
                      }}
                    >
                      {row.storeName}
                    </button>
                    {loc ? (
                      <span
                        className="text-xs"
                        style={{ color: "var(--spark-text-meta)" }}
                      >
                        {loc}
                      </span>
                    ) : null}
                    {dateLabel ? (
                      <span
                        className="text-xs tab-num"
                        style={{ color: "var(--spark-text-meta)" }}
                      >
                        · {dateLabel}
                      </span>
                    ) : null}
                    {row.distributorName ? (
                      <span
                        className="px-2 py-0.5 rounded text-xs font-medium"
                        style={{
                          background: "var(--spark-surface-2)",
                          color: "var(--spark-text-secondary)",
                        }}
                      >
                        Dist: {row.distributorName}
                      </span>
                    ) : null}
                  </div>

                  <div className="space-y-1">
                    {row.reorderOpportunity ? (
                      <p
                        className="text-xs m-0 flex items-start gap-1.5 leading-snug"
                        style={{ color: "var(--spark-text)" }}
                      >
                        <span
                          className="inline-flex items-center justify-center w-4 h-4 rounded shrink-0 mt-0.5"
                          style={{
                            background: "var(--spark-ok-bg)",
                            color: "var(--spark-ok-ink)",
                          }}
                          aria-hidden
                        >
                          <PackageCheck size={11.5} strokeWidth={2} />
                        </span>
                        <span>
                          <strong className="font-semibold">Reorder lead:</strong>{" "}
                          {row.reorderOpportunity}
                        </span>
                      </p>
                    ) : null}

                    {row.stockoutRisk ? (
                      <p
                        className="text-xs m-0 flex items-start gap-1.5 leading-snug"
                        style={{ color: "var(--spark-text)" }}
                      >
                        <span
                          className="inline-flex items-center justify-center w-4 h-4 rounded shrink-0 mt-0.5"
                          style={{
                            background: "var(--spark-warn-bg)",
                            color: "var(--spark-warn-ink)",
                          }}
                          aria-hidden
                        >
                          <AlertTriangle size={11.5} strokeWidth={2} />
                        </span>
                        <span>
                          <strong className="font-semibold">Stockout risk:</strong>{" "}
                          {row.stockoutRisk}
                        </span>
                      </p>
                    ) : null}

                    {row.competitorBrand || row.competitorPromo ? (
                      <p
                        className="text-xs m-0 flex items-start gap-1.5 leading-snug"
                        style={{ color: "var(--spark-text-secondary)" }}
                      >
                        <Tag
                          size={13}
                          strokeWidth={1.9}
                          className="shrink-0 mt-0.5"
                          aria-hidden
                        />
                        <span>
                          <strong className="font-semibold">
                            Competitor promo
                            {row.competitorBrand ? ` (${row.competitorBrand})` : ""}:
                          </strong>{" "}
                          {row.competitorPromo || row.competitorBrand}
                        </span>
                      </p>
                    ) : null}

                    {row.managerContact || row.managerNote ? (
                      <p
                        className="text-xs m-0 leading-snug"
                        style={{ color: "var(--spark-text-meta)" }}
                      >
                        Contact:{" "}
                        {[row.managerContact, row.managerNote]
                          .filter(Boolean)
                          .join(" — ")}
                      </p>
                    ) : null}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1.5 flex-wrap justify-end shrink-0 self-end sm:self-center">
                {row.rmmEmail ? (
                  <a
                    href={`mailto:${encodeURIComponent(row.rmmEmail)}?subject=${encodeURIComponent(
                      `Reorder lead: ${row.storeName}`,
                    )}&body=${encodeURIComponent(noteText)}`}
                    title={`Email ${row.rmmEmail} with pre-filled reorder note`}
                    className="px-2.5 py-1.5 rounded-md text-xs font-semibold no-underline inline-flex items-center gap-1 transition hover:opacity-85"
                    style={{
                      background: "var(--spark-surface-2)",
                      border: "1px solid var(--spark-border)",
                      color: "var(--spark-text)",
                    }}
                  >
                    <Mail size={12} strokeWidth={2} aria-hidden />
                    <span>Email rep</span>
                  </a>
                ) : null}
                {(() => {
                  const bookHref = buildRepeatDemoHref({
                    isAuthenticated: true,
                    storeName: row.storeName,
                    address: row.address,
                    state: row.stateCode,
                    sourceLabel: "reorder lead",
                  });
                  return bookHref ? (
                    <Link
                      to={bookHref}
                      title={`Book a repeat demo at ${row.storeName}`}
                      className="px-2.5 py-1.5 rounded-md text-xs font-semibold no-underline inline-flex items-center gap-1 transition hover:opacity-85"
                      style={{
                        background: "var(--spark-surface-2)",
                        border: "1px solid var(--spark-border)",
                        color: "var(--spark-text)",
                      }}
                    >
                      <CalendarPlus size={12} strokeWidth={2} aria-hidden />
                      <span>Book demo</span>
                    </Link>
                  ) : null;
                })()}
                <CopyMorphButton
                  text={noteText}
                  label="Copy buyer note"
                  copiedLabel="Copied note"
                  title="Copy formatted broker/distributor follow-up note with store, signal, and shelf photo"
                  className="px-2.5 py-1.5 rounded-md text-xs font-semibold"
                  style={{
                    background: "var(--spark-surface-2)",
                    border: "1px solid var(--spark-border)",
                    color: "var(--spark-text)",
                  }}
                />
                <Link
                  to={`/recap/view-custom/${row.recapUuid}`}
                  title="Open source recap"
                  aria-label={`Open recap for ${row.storeName}`}
                  className="p-1.5 rounded-md no-underline inline-flex items-center justify-center transition hover:opacity-80"
                  style={{
                    background: "var(--spark-surface-2)",
                    border: "1px solid var(--spark-border)",
                    color: "var(--spark-text-secondary)",
                  }}
                >
                  <ExternalLink size={12.5} strokeWidth={1.9} aria-hidden />
                </Link>
              </div>
            </li>
          );
        })}
      </ul>

      {filteredRows.length > 5 ? (
        <div className="pt-1">
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="text-xs font-medium bg-transparent border-0 p-0 cursor-pointer hover:underline"
            style={{ color: "var(--spark-text-secondary)" }}
          >
            {expanded
              ? "Show fewer leads"
              : `Show all ${filteredRows.length} store leads`}
          </button>
        </div>
      ) : null}
    </section>
  );
};

export default FieldReorderLeadsCard;
