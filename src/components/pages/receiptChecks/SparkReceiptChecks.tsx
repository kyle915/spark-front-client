import { Component, Suspense, useMemo, useState, type ReactNode } from "react";
import { Link } from "react-router";
import { fetchQuery, graphql } from "react-relay";
import { useLazyLoadQuery } from "react-relay/hooks";
import type {
  SparkReceiptChecksQuery as QueryType,
  SparkReceiptChecksQuery$data,
} from "./__generated__/SparkReceiptChecksQuery.graphql";
import type { SparkReceiptChecksCsvQuery as CsvQueryType } from "./__generated__/SparkReceiptChecksCsvQuery.graphql";
import environment from "@/api/relay/environment";
import SparkPageHeader from "@/shared/SparkPageHeader";
import SparkHubTabs from "@/shared/SparkHubTabs";
import { PAYROLL_HUB_TABS } from "@/shared/sparkHubNav";
import { FusedKpiHeaderBand } from "@/components/charts/FusedKpiHeaderBand";
import { PanelSkeleton } from "@/layout/PageSkeletons";
import { InkSwitch } from "@/motion/InkSwitch";
import { LeafTabs, type LeafTabOption } from "@/motion/LeafTabs";
import { useAuthStore } from "@/store/authStore";
import { useAlertStore } from "@/store/alertStore";
import { inputColorScheme } from "@/theme/inputColorScheme";
import { tenantDisplayName } from "@/utils/tenantDisplayName";
import { RecapFlagItem } from "@/recap/RecapFlagItem";
import {
  FLAG_KIND_OPTIONS,
  csvFileName,
  defaultRange,
  flagKindLabel,
  formatMoney,
  receiptDateLabel,
  sortFlags,
} from "@/recap/receiptChecks";

/**
 * Receipt checks (staff only): receipt spend for a brand over a date range
 * — each receipt counted once, split into brand product, other items, fees
 * and tax — the flagged recaps (duplicate receipts, receipts from another
 * store, very short clock-ins, late staff filings, duplicate photos,
 * receipts that don't add up) with resolve, and the CSV for billing.
 */
const Query = graphql`
  query SparkReceiptChecksQuery(
    $tenantId: ID
    $dateFrom: String
    $dateTo: String
    $kind: String
    $unresolvedOnly: Boolean!
  ) {
    receiptSpendSummary(tenantId: $tenantId, dateFrom: $dateFrom, dateTo: $dateTo) {
      receiptRows
      totals {
        product
        other
        unitemized
        fees
        tax
        total
        receipts
      }
      recaps {
        recapId
        recapUuid
        eventName
        eventDate
        openFlags
        totals {
          product
          other
          unitemized
          fees
          tax
          total
          receipts
        }
      }
    }
    recapStaffFlags(
      tenantId: $tenantId
      dateFrom: $dateFrom
      dateTo: $dateTo
      kind: $kind
      unresolvedOnly: $unresolvedOnly
      first: 200
    ) {
      id
      recapId
      recapUuid
      tenantName
      eventName
      eventDate
      kind
      kindLabel
      severity
      explanation
      otherRecapUuid
      createdAt
      resolvedAt
      resolvedByName
      resolutionNote
      autoCleared
    }
  }
`;

const CsvQuery = graphql`
  query SparkReceiptChecksCsvQuery($tenantId: ID, $dateFrom: String, $dateTo: String) {
    receiptSpendSummary(
      tenantId: $tenantId
      dateFrom: $dateFrom
      dateTo: $dateTo
      includeCsv: true
    ) {
      csv
      receiptRows
    }
  }
`;

type Filters = {
  tenantId: string | null;
  dateFrom: string;
  dateTo: string;
  kind: string;
  unresolvedOnly: boolean;
};

const meta = { color: "var(--spark-text-meta)" } as const;

type RangePresetKey = "7" | "30" | "90" | "custom";

const RANGE_PRESETS: readonly (7 | 30 | 90)[] = [7, 30, 90];

const RANGE_PRESET_TABS: readonly LeafTabOption<RangePresetKey>[] = [
  { key: "7", label: "7d" },
  { key: "30", label: "30d" },
  { key: "90", label: "90d" },
];

const SHORT_FLAG_LABELS: Record<string, string> = {
  "": "All kinds",
  duplicate_receipt: "Duplicate receipt",
  store_mismatch: "Wrong store",
  short_clock: "Short check-in",
  late_staff_filing: "Late filing",
  duplicate_photo: "Duplicate photo",
  receipt_math: "Math mismatch",
  multiple_receipts: "Multi-receipt",
};

const FLAG_KIND_TABS: readonly LeafTabOption<string>[] = FLAG_KIND_OPTIONS.map((o) => ({
  key: o.value || "all",
  label: SHORT_FLAG_LABELS[o.value] ?? o.label,
  title: o.label,
}));

function buildPresetRange(days: 7 | 30 | 90): { from: string; to: string } {
  const today = new Date();
  const start = new Date(
    today.getFullYear(),
    today.getMonth(),
    today.getDate() - (days - 1),
  );
  const pad = (n: number) => String(n).padStart(2, "0");
  const iso = (d: Date) =>
    `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  return { from: iso(start), to: iso(today) };
}

type Summary = NonNullable<SparkReceiptChecksQuery$data["receiptSpendSummary"]>;

const SpendTable: React.FC<{ summary: Summary }> = ({ summary }) => {
  if (summary.recaps.length === 0) {
    return (
      <p className="text-[14px]" style={meta}>
        No receipts read for this range yet.
      </p>
    );
  }
  const head = "text-left text-[13px] font-medium py-2 pr-3";
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-[14px]" style={{ minWidth: 640 }}>
        <thead style={meta}>
          <tr>
            <th className={head}>Event date</th>
            <th className={head}>Event</th>
            <th className={`${head} text-right`}>Receipts</th>
            <th className={`${head} text-right`}>Brand product</th>
            <th className={`${head} text-right`}>Other</th>
            <th className={`${head} text-right`}>Total</th>
            <th className={head}>Open flags</th>
          </tr>
        </thead>
        <tbody>
          {summary.recaps.map((r) => (
            <tr key={r.recapId} style={{ borderTop: "1px solid var(--spark-hairline)" }}>
              <td className="py-2 pr-3 whitespace-nowrap">{receiptDateLabel(r.eventDate)}</td>
              <td className="py-2 pr-3">
                <Link to={`/recap/view-custom/${r.recapUuid}`} className="underline">
                  {r.eventName || "Recap"}
                </Link>
              </td>
              <td className="py-2 pr-3 text-right tabular-nums">{r.totals.receipts}</td>
              <td className="py-2 pr-3 text-right tabular-nums">{formatMoney(r.totals.product)}</td>
              <td className="py-2 pr-3 text-right tabular-nums">{formatMoney(r.totals.other)}</td>
              <td className="py-2 pr-3 text-right tabular-nums font-semibold">
                {formatMoney(r.totals.total)}
              </td>
              <td className="py-2 text-[13px]" style={{ color: "var(--spark-flag-ink, #ffb59d)" }}>
                {r.openFlags.map(flagKindLabel).join(", ")}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

const Results: React.FC<{ filters: Filters }> = ({ filters }) => {
  const data = useLazyLoadQuery<QueryType>(
    Query,
    {
      tenantId: filters.tenantId,
      dateFrom: filters.dateFrom,
      dateTo: filters.dateTo,
      kind: filters.kind || null,
      unresolvedOnly: filters.unresolvedOnly,
    },
    { fetchPolicy: "store-and-network" },
  );
  const summary = data.receiptSpendSummary;
  const flags = sortFlags(data.recapStaffFlags);
  const t = summary?.totals;
  return (
    <>
      {t ? (
        <div className="spark-card overflow-hidden mb-6">
          <FusedKpiHeaderBand
            ariaLabel="Receipt spend summary"
            className="!border-b-0"
            items={[
              {
                key: "spend",
                label: "Receipt spend",
                figure: formatMoney(t.total),
                note: `${t.receipts} receipt${t.receipts === 1 ? "" : "s"}, each counted once`,
              },
              {
                key: "brand-product",
                label: "Brand product",
                figure: formatMoney(t.product),
              },
              {
                key: "other-items",
                label: "Other items",
                figure: formatMoney(t.other),
                note:
                  Number(t.unitemized) > 0
                    ? `Plus ${formatMoney(t.unitemized)} not itemized`
                    : "Ice, cups and supplies",
              },
              {
                key: "fees-tax",
                label: "Fees and tax",
                figure: formatMoney(String(Number(t.fees) + Number(t.tax))),
                note: `Fees ${formatMoney(t.fees)} · tax ${formatMoney(t.tax)}`,
              },
            ]}
          />
        </div>
      ) : null}

      <section className="mb-8" aria-label="Flagged recaps">
        <h2 className="text-[17px] font-semibold">Flagged recaps</h2>
        <p className="text-[13px] mb-1" style={meta}>
          Staff only. Brand users never see these.
        </p>
        {flags.length === 0 ? (
          <p className="text-[14px] py-3" style={meta}>
            Nothing flagged for these filters.
          </p>
        ) : (
          <ul className="list-none p-0 m-0">
            {flags.map((f) => (
              <RecapFlagItem
                key={f.id}
                flag={f}
                context={
                  <span style={meta}>
                    {[f.tenantName, f.eventName, receiptDateLabel(f.eventDate)].filter(Boolean).join(" · ")}
                    {" · "}
                    <Link to={`/recap/view-custom/${f.recapUuid}`} className="underline">
                      Open recap
                    </Link>
                  </span>
                }
              />
            ))}
          </ul>
        )}
      </section>

      {summary ? (
        <section aria-label="Spend by recap">
          <h2 className="text-[17px] font-semibold mb-2">Spend by recap</h2>
          <SpendTable summary={summary} />
        </section>
      ) : null}
    </>
  );
};

class Boundary extends Component<
  { children: ReactNode; onRetry?: () => void },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  handleRetry = () => {
    this.setState({ failed: false });
    this.props.onRetry?.();
  };
  render() {
    return this.state.failed ? (
      <div
        role="alert"
        className="spark-card p-5 flex flex-wrap items-center justify-between gap-3"
      >
        <p className="text-[14px] m-0" style={meta}>
          Couldn&apos;t load receipt checks right now.
        </p>
        <button
          type="button"
          onClick={this.handleRetry}
          className="spark-btn-ghost !px-3.5 !py-1.5 !text-xs font-semibold cursor-pointer"
        >
          Retry
        </button>
      </div>
    ) : (
      this.props.children
    );
  }
}

export default function SparkReceiptChecks() {
  const tenantId = useAuthStore((s) => s.tenantId);
  const tenantMeta = useAuthStore((s) => s.tenantMeta);
  const tenantSlug = useAuthStore((s) => s.tenantSlug);
  const showAlert = useAlertStore((s) => s.showAlert);
  const brandName = tenantDisplayName(tenantMeta?.requestUrlName, tenantSlug);
  const range = defaultRange();
  const [allBrands, setAllBrands] = useState(!tenantId);
  const [dateFrom, setDateFrom] = useState(range.from);
  const [dateTo, setDateTo] = useState(range.to);
  const [kind, setKind] = useState("");
  const [unresolvedOnly, setUnresolvedOnly] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [retryKey, setRetryKey] = useState(0);

  const filters: Filters = {
    tenantId: allBrands ? null : tenantId,
    dateFrom,
    dateTo,
    kind,
    unresolvedOnly,
  };

  const exportCsv = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      const res = await fetchQuery<CsvQueryType>(environment, CsvQuery, {
        tenantId: filters.tenantId,
        dateFrom,
        dateTo,
      }).toPromise();
      const csv = res?.receiptSpendSummary?.csv;
      if (!csv || !res?.receiptSpendSummary?.receiptRows) {
        showAlert("No receipts in that range.", "warning");
        return;
      }
      const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = csvFileName(allBrands ? "" : brandName || "brand", dateFrom, dateTo);
      a.click();
      URL.revokeObjectURL(a.href);
    } catch (err) {
      showAlert(err instanceof Error ? err.message : "Export failed.", "error");
    } finally {
      setExporting(false);
    }
  };

  const activeRangePreset = useMemo<RangePresetKey>(() => {
    for (const days of RANGE_PRESETS) {
      const p = buildPresetRange(days);
      if (dateFrom === p.from && dateTo === p.to) {
        return String(days) as "7" | "30" | "90";
      }
    }
    return "custom";
  }, [dateFrom, dateTo]);

  const colorSchemeStyle: React.CSSProperties = {
    colorScheme: inputColorScheme(),
  };

  return (
    <div className="space-y-5 w-full spark-scale">
      <SparkHubTabs tabs={PAYROLL_HUB_TABS} ariaLabel="Payroll sections" />
      <SparkPageHeader
        title="Receipt checks"
        support="What Spark read off recap receipts: spend for billing, and recaps that need a second look."
        action={
          <div className="flex flex-wrap items-center gap-2">
            <Link
              to="/billing?filter=unbilled"
              className="spark-btn-ghost inline-flex items-center"
            >
              Billing →
            </Link>
            <button
              type="button"
              onClick={exportCsv}
              disabled={exporting}
              className="spark-btn-primary"
            >
              {exporting ? "Exporting…" : "Export CSV"}
            </button>
          </div>
        }
      />

      <div className="space-y-3">
        <div className="flex flex-wrap items-end gap-3 text-[14px]">
          <div className="flex flex-col gap-1">
            <span className="text-xs font-medium" style={meta}>Range</span>
            <LeafTabs
              size="sm"
              ariaLabel="Quick date range presets"
              options={RANGE_PRESET_TABS}
              value={activeRangePreset}
              onChange={(next) => {
                if (next === "custom") return;
                const p = buildPresetRange(Number(next) as 7 | 30 | 90);
                setDateFrom(p.from);
                setDateTo(p.to);
              }}
            />
          </div>
          <label className="flex flex-col gap-1">
            <span className="text-xs font-medium" style={meta}>Brand</span>
            <select
              value={allBrands ? "all" : "current"}
              onChange={(e) => setAllBrands(e.target.value === "all")}
              className="spark-input rounded-lg px-2.5 py-1.5 text-sm"
              style={colorSchemeStyle}
            >
              {tenantId ? <option value="current">{brandName || "Selected brand"}</option> : null}
              <option value="all">All brands</option>
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-xs font-medium" style={meta}>Event from</span>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="spark-input rounded-lg px-2.5 py-1.5 text-sm"
              style={colorSchemeStyle}
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-xs font-medium" style={meta}>Event to</span>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="spark-input rounded-lg px-2.5 py-1.5 text-sm"
              style={colorSchemeStyle}
            />
          </label>
          <div className="pb-1.5">
            <InkSwitch
              checked={unresolvedOnly}
              onChange={setUnresolvedOnly}
              label="Unresolved only"
              className="text-sm font-medium"
            />
          </div>
        </div>

        <div className="flex flex-col gap-1 min-w-0">
          <span className="text-xs font-medium" style={meta}>Flag kind</span>
          <div className="flex flex-nowrap sm:flex-wrap overflow-x-auto max-w-full pb-1 spark-scroll-fade">
            <LeafTabs
              size="sm"
              ariaLabel="Filter by flag kind"
              options={FLAG_KIND_TABS}
              value={kind || "all"}
              onChange={(next) => setKind(next === "all" ? "" : next)}
            />
          </div>
        </div>
      </div>

      <Boundary
        key={`${JSON.stringify(filters)}:${retryKey}`}
        onRetry={() => setRetryKey((k) => k + 1)}
      >
        <Suspense fallback={<PanelSkeleton label="Loading receipt checks" />}>
          <Results filters={filters} />
        </Suspense>
      </Boundary>
    </div>
  );
}
