import { Suspense, useMemo, useState } from "react";
import { useLazyLoadQuery, useRelayEnvironment } from "react-relay/hooks";
import { fetchQuery } from "relay-runtime";
import Layout from "@/layout/Layout";
import SparkPageHeader from "@/shared/SparkPageHeader";
import SparkHubTabs from "@/shared/SparkHubTabs";
import { BUDGET_PNL_SUBTABS, REPORTS_HUB_TABS } from "@/shared/sparkHubNav";
import { CampaignCostQuery } from "@/api/queries/CampaignCostQuery";
import type { CampaignCostQuery as CampaignCostQueryType } from "@api/queries/__generated__/CampaignCostQuery.graphql";
import { ClientLiveTokenQuery } from "@/api/queries/ClientLiveTokenQuery";
import type { ClientLiveTokenQuery as ClientLiveTokenQueryType } from "@api/queries/__generated__/ClientLiveTokenQuery.graphql";
import { clientLivePublicUrl } from "@/utils/publicHosts";

/**
 * Campaign cost & live agency gross margin — per-brand labor, receipt spend,
 * live billable/invoiced revenue from invoices + rate cards, real gross margin
 * (% and $), and unbilled completed shift exposure.
 */
type Report = CampaignCostQueryType["response"]["campaignCost"];
type Row = Report["rows"][number];

const money = (n: number | null | undefined): string =>
  n == null
    ? "—"
    : `$${n.toLocaleString("en-US", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })}`;

const fmtPct = (n: number | null | undefined): string =>
  n == null ? "" : `${n.toFixed(1)}%`;

const ymd = (d: Date): string => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
};

const Inner: React.FC<{ startDate: string; endDate: string }> = ({
  startDate,
  endDate,
}) => {
  const data = useLazyLoadQuery<CampaignCostQueryType>(
    CampaignCostQuery,
    { startDate, endDate },
    { fetchPolicy: "store-and-network" },
  );
  const report = data?.campaignCost;
  const rows: Row[] = useMemo(
    () => (report?.rows ?? []) as Row[],
    [report?.rows],
  );
  // Optional manual revenue override — only populated when a user explicitly
  // types a revenue estimate for a brand row without an active rate card.
  const [revenueOverrides, setRevenueOverrides] = useState<Record<string, string>>(
    {},
  );
  const env = useRelayEnvironment();
  const [copied, setCopied] = useState<string | null>(null);

  const shareLive = (tenantId: string) => {
    fetchQuery<ClientLiveTokenQueryType>(env, ClientLiveTokenQuery, { tenantId })
      .toPromise()
      .then((res) => {
        const token = res?.clientLiveToken;
        if (!token) return;
        const url = clientLivePublicUrl(token);
        navigator.clipboard?.writeText(url).catch(() => {});
        setCopied(tenantId);
        window.setTimeout(() => setCopied((c) => (c === tenantId ? null : c)), 2500);
      })
      .catch(() => {});
  };

  const hasManualOverrides = useMemo(
    () => Object.values(revenueOverrides).some((v) => v.trim() !== ""),
    [revenueOverrides],
  );

  const rowFinance = useMemo(() => {
    const map = new Map<
      string,
      {
        revenue: number | null;
        margin: number | null;
        marginPct: number | null;
        isManual: boolean;
      }
    >();
    for (const r of rows) {
      const rawOverride = revenueOverrides[r.tenantId];
      const parsedOverride =
        rawOverride !== undefined && rawOverride.trim() !== ""
          ? parseFloat(rawOverride)
          : NaN;
      if (r.billableRevenue == null && !Number.isNaN(parsedOverride)) {
        const margin = parsedOverride - r.totalCost;
        const marginPct = parsedOverride > 0 ? (margin / parsedOverride) * 100 : null;
        map.set(r.tenantId, {
          revenue: parsedOverride,
          margin,
          marginPct,
          isManual: true,
        });
      } else if (r.billableRevenue != null) {
        const margin = r.grossMargin ?? r.billableRevenue - r.totalCost;
        const marginPct =
          r.grossMarginPct ??
          (r.billableRevenue > 0 ? (margin / r.billableRevenue) * 100 : null);
        map.set(r.tenantId, {
          revenue: r.billableRevenue,
          margin,
          marginPct,
          isManual: false,
        });
      } else {
        map.set(r.tenantId, {
          revenue: null,
          margin: null,
          marginPct: null,
          isManual: false,
        });
      }
    }
    return map;
  }, [rows, revenueOverrides]);

  const summary = useMemo(() => {
    if (!report) {
      return {
        revenue: null as number | null,
        margin: null as number | null,
        marginPct: null as number | null,
      };
    }
    if (!hasManualOverrides) {
      return {
        revenue: report.billableRevenue ?? null,
        margin: report.grossMargin ?? null,
        marginPct: report.grossMarginPct ?? null,
      };
    }
    let revSum = 0;
    let anyRev = false;
    for (const r of rows) {
      const fin = rowFinance.get(r.tenantId);
      if (fin?.revenue != null) {
        revSum += fin.revenue;
        anyRev = true;
      }
    }
    if (!anyRev) {
      return { revenue: null, margin: null, marginPct: null };
    }
    const margin = revSum - report.totalCost;
    const marginPct = revSum > 0 ? (margin / revSum) * 100 : null;
    return { revenue: revSum, margin, marginPct };
  }, [report, rows, rowFinance, hasManualOverrides]);

  if (!report || rows.length === 0) {
    return (
      <p className="p-10 text-center text-sm" style={{ color: "var(--spark-text-meta)" }}>
        No campaign activity in this range.
      </p>
    );
  }

  const totalMarginColor =
    summary.margin == null
      ? "rgba(var(--spark-ink-rgb),0.35)"
      : summary.margin >= 0
        ? "var(--spark-ok-ink, var(--spark-lime))"
        : "var(--spark-orange)";

  return (
    <>
      {/* Live agency financial KPI strip */}
      <div className="spark-card overflow-hidden mb-5">
        <div
          className="grid grid-cols-2 lg:grid-cols-4 gap-px"
          style={{ background: "var(--spark-hairline, var(--spark-border))" }}
        >
          <div className="px-4 py-3.5" style={{ background: "var(--spark-surface)" }}>
            <p className="text-xs font-medium m-0" style={{ color: "var(--spark-text-meta)" }}>
              Billable revenue
            </p>
            <p className="tab-num text-xl font-bold mt-1 mb-0">
              {money(summary.revenue)}
            </p>
            <p className="mono text-[11px] mt-1 mb-0" style={{ color: "var(--spark-text-meta)" }}>
              {report.invoicedRevenue != null && report.invoicedRevenue > 0
                ? `${money(report.invoicedRevenue)} invoiced`
                : `${rows.length} campaign${rows.length === 1 ? "" : "s"}`}
            </p>
          </div>

          <div className="px-4 py-3.5" style={{ background: "var(--spark-surface)" }}>
            <p className="text-xs font-medium m-0" style={{ color: "var(--spark-text-meta)" }}>
              Total cost
            </p>
            <p className="tab-num text-xl font-bold mt-1 mb-0">
              {money(report.totalCost)}
            </p>
            <p className="mono text-[11px] mt-1 mb-0" style={{ color: "var(--spark-text-meta)" }}>
              {money(report.totalLabor)} labor · {money(report.totalSpend)} spend
            </p>
          </div>

          <div className="px-4 py-3.5" style={{ background: "var(--spark-surface)" }}>
            <p className="text-xs font-medium m-0" style={{ color: "var(--spark-text-meta)" }}>
              Gross margin
            </p>
            <p
              className="tab-num text-xl font-bold mt-1 mb-0"
              style={{
                color:
                  summary.margin == null
                    ? "var(--spark-text)"
                    : totalMarginColor,
              }}
            >
              {summary.margin != null ? (
                <>
                  <span>{money(summary.margin)}</span>
                  {summary.marginPct != null ? (
                    <span className="mono text-sm font-semibold ml-1.5">
                      ({fmtPct(summary.marginPct)})
                    </span>
                  ) : null}
                </>
              ) : (
                "—"
              )}
            </p>
            <p className="mono text-[11px] mt-1 mb-0" style={{ color: "var(--spark-text-meta)" }}>
              {hasManualOverrides
                ? "Live revenue + manual overrides"
                : "Live from invoices & rate cards"}
            </p>
          </div>

          <div className="px-4 py-3.5" style={{ background: "var(--spark-surface)" }}>
            <p className="text-xs font-medium m-0" style={{ color: "var(--spark-text-meta)" }}>
              Unbilled exposure
            </p>
            <p
              className="tab-num text-xl font-bold mt-1 mb-0"
              style={{
                color:
                  report.unbilledEventsCount > 0
                    ? "var(--spark-orange)"
                    : "var(--spark-text)",
              }}
            >
              {money(report.unbilledEstimatedRevenue)}
            </p>
            <p className="mono text-[11px] mt-1 mb-0" style={{ color: "var(--spark-text-meta)" }}>
              {report.unbilledEventsCount} unbilled shift
              {report.unbilledEventsCount === 1 ? "" : "s"}
            </p>
          </div>
        </div>
      </div>

      <div className="spark-table-scroll max-h-[72vh] overflow-y-auto">
        <table className="w-full text-sm" style={{ borderCollapse: "collapse", minWidth: 1080 }}>
          <thead className="spark-sticky-thead">
            <tr style={{ borderBottom: "1px solid var(--spark-border)" }}>
              {[
                "Campaign",
                "Events",
                "Hours",
                "Labor",
                "Spend",
                "Cost",
                "Per sample",
                "Per sale",
                "Revenue",
                "Gross margin",
                "Unbilled",
              ].map((h, i) => (
                <th
                  key={h}
                  className="mono text-[10px] px-3 py-2 whitespace-nowrap"
                  style={{
                    letterSpacing: "0.12em",
                    color: "var(--spark-text-meta)",
                    textAlign: i === 0 ? "left" : "right",
                  }}
                >
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const fin = rowFinance.get(r.tenantId);
              const m = fin?.margin ?? null;
              const mPct = fin?.marginPct ?? null;
              return (
                <tr key={r.tenantId} style={{ borderBottom: "1px solid var(--spark-border)" }}>
                  <td className="px-3 py-2.5">
                    <p className="font-medium m-0">{r.tenantName}</p>
                    <p className="text-[11px] m-0 mt-0.5" style={{ color: "var(--spark-text-meta)" }}>
                      {r.shifts} BA-shift{r.shifts === 1 ? "" : "s"}
                      {r.eventsMissingRates > 0 ? (
                        <span
                          title="Some events have BAs with no booked rate — labor is understated"
                          style={{ color: "var(--spark-gold)" }}
                        >
                          {"  "}· {r.eventsMissingRates} missing rate
                        </span>
                      ) : null}
                    </p>
                    <button
                      type="button"
                      onClick={() => shareLive(r.tenantId)}
                      className="mono text-[9px] mt-1 cursor-pointer"
                      style={{
                        letterSpacing: "0.06em",
                        color:
                          copied === r.tenantId
                            ? "var(--spark-lime)"
                            : "rgba(var(--spark-ink-rgb),0.5)",
                        background: "transparent",
                        border: "1px solid var(--spark-border)",
                        borderRadius: 999,
                        padding: "2px 8px",
                      }}
                      title="Copy a no-login live link to share with this client"
                    >
                      {copied === r.tenantId ? "COPIED" : "SHARE LIVE LINK"}
                    </button>
                  </td>
                  <td className="px-3 py-2.5 text-right" style={{ fontVariantNumeric: "tabular-nums" }}>
                    {r.events}
                  </td>
                  <td className="px-3 py-2.5 text-right" style={{ fontVariantNumeric: "tabular-nums" }}>
                    {r.hours}
                  </td>
                  <td className="px-3 py-2.5 text-right" style={{ fontVariantNumeric: "tabular-nums" }}>
                    {money(r.laborCost)}
                  </td>
                  <td className="px-3 py-2.5 text-right" style={{ fontVariantNumeric: "tabular-nums" }}>
                    {money(r.spend)}
                  </td>
                  <td className="px-3 py-2.5 text-right font-semibold" style={{ fontVariantNumeric: "tabular-nums" }}>
                    {money(r.totalCost)}
                  </td>
                  <td
                    className="px-3 py-2.5 text-right"
                    style={{ fontVariantNumeric: "tabular-nums" }}
                    title={
                      r.costPerSample != null
                        ? `${money(r.totalCost)} ÷ ${r.samples.toLocaleString("en-US")} samples` +
                          (r.costPerEngagement != null
                            ? ` · ${money(r.costPerEngagement)} per engagement`
                            : "")
                        : "No samples recorded on approved recaps in this range"
                    }
                  >
                    {r.costPerSample != null ? money(r.costPerSample) : "—"}
                  </td>
                  <td
                    className="px-3 py-2.5 text-right"
                    style={{ fontVariantNumeric: "tabular-nums" }}
                    title={
                      r.costPerUnitSold != null
                        ? `${money(r.totalCost)} ÷ ${r.unitsSold.toLocaleString("en-US")} units sold`
                        : "No units sold recorded on approved recaps in this range"
                    }
                  >
                    {r.costPerUnitSold != null ? money(r.costPerUnitSold) : "—"}
                  </td>
                  <td className="px-3 py-2.5 text-right whitespace-nowrap" style={{ fontVariantNumeric: "tabular-nums" }}>
                    {r.billableRevenue != null ? (
                      <div>
                        <span className="font-semibold">{money(r.billableRevenue)}</span>
                        <div
                          className="mono text-[10px]"
                          style={{ color: "var(--spark-text-meta)" }}
                        >
                          {r.invoicedRevenue != null && r.invoicedRevenue > 0
                            ? r.unbilledEventsCount === 0
                              ? "Invoiced"
                              : `${money(r.invoicedRevenue)} inv.`
                            : "Rate card est."}
                        </div>
                      </div>
                    ) : (
                      <input
                        type="number"
                        inputMode="decimal"
                        placeholder="No rate card"
                        aria-label={`Manual revenue override for ${r.tenantName}`}
                        value={revenueOverrides[r.tenantId] ?? ""}
                        onChange={(e) =>
                          setRevenueOverrides((prev) => ({
                            ...prev,
                            [r.tenantId]: e.target.value,
                          }))
                        }
                        className="w-28 text-right rounded px-2 py-1 text-xs"
                        style={{
                          background: "var(--spark-bg, #0d0f10)",
                          border: "1px solid var(--spark-border)",
                          color: "var(--spark-text)",
                          fontVariantNumeric: "tabular-nums",
                        }}
                      />
                    )}
                  </td>
                  <td
                    className="px-3 py-2.5 text-right font-semibold whitespace-nowrap"
                    style={{
                      fontVariantNumeric: "tabular-nums",
                      color:
                        m == null
                          ? "rgba(var(--spark-ink-rgb),0.35)"
                          : m >= 0
                            ? "var(--spark-ok-ink, var(--spark-lime))"
                            : "var(--spark-orange)",
                    }}
                  >
                    {m == null ? (
                      "—"
                    ) : (
                      <div>
                        <span>{money(m)}</span>
                        {mPct != null ? (
                          <div className="mono text-[10.5px] font-medium">
                            {fmtPct(mPct)}
                          </div>
                        ) : null}
                      </div>
                    )}
                  </td>
                  <td className="px-3 py-2.5 text-right whitespace-nowrap" style={{ fontVariantNumeric: "tabular-nums" }}>
                    {r.unbilledEventsCount > 0 ? (
                      <div>
                        <span
                          className="font-semibold"
                          style={{ color: "var(--spark-orange)" }}
                        >
                          {r.unbilledEventsCount} shift
                          {r.unbilledEventsCount === 1 ? "" : "s"}
                        </span>
                        <div
                          className="mono text-[10px]"
                          style={{ color: "var(--spark-text-meta)" }}
                        >
                          {r.unbilledEstimatedRevenue > 0
                            ? `${money(r.unbilledEstimatedRevenue)} est.`
                            : "No rate card"}
                        </div>
                      </div>
                    ) : (
                      <span
                        className="mono text-[10.5px]"
                        style={{ color: "var(--spark-text-meta)" }}
                      >
                        All billed
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
            <tr>
              <td className="px-3 py-2.5 font-bold">Total</td>
              <td />
              <td />
              <td className="px-3 py-2.5 text-right font-bold" style={{ fontVariantNumeric: "tabular-nums" }}>
                {money(report.totalLabor)}
              </td>
              <td className="px-3 py-2.5 text-right font-bold" style={{ fontVariantNumeric: "tabular-nums" }}>
                {money(report.totalSpend)}
              </td>
              <td className="px-3 py-2.5 text-right font-bold" style={{ fontVariantNumeric: "tabular-nums" }}>
                {money(report.totalCost)}
              </td>
              <td />
              <td />
              <td className="px-3 py-2.5 text-right font-bold" style={{ fontVariantNumeric: "tabular-nums" }}>
                {summary.revenue != null ? money(summary.revenue) : "—"}
              </td>
              <td
                className="px-3 py-2.5 text-right font-bold whitespace-nowrap"
                style={{
                  fontVariantNumeric: "tabular-nums",
                  color: totalMarginColor,
                }}
              >
                {summary.margin != null ? (
                  <div>
                    <span>{money(summary.margin)}</span>
                    {summary.marginPct != null ? (
                      <div className="mono text-[10.5px] font-semibold">
                        {fmtPct(summary.marginPct)}
                      </div>
                    ) : null}
                  </div>
                ) : (
                  "—"
                )}
              </td>
              <td
                className="px-3 py-2.5 text-right font-bold whitespace-nowrap"
                style={{
                  fontVariantNumeric: "tabular-nums",
                  color:
                    report.unbilledEventsCount > 0
                      ? "var(--spark-orange)"
                      : "var(--spark-text-meta)",
                }}
              >
                {report.unbilledEventsCount > 0 ? (
                  <div>
                    <span>{report.unbilledEventsCount} shifts</span>
                    <div className="mono text-[10px] font-medium">
                      {money(report.unbilledEstimatedRevenue)}
                    </div>
                  </div>
                ) : (
                  "All billed"
                )}
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <p className="text-[11px] mt-4" style={{ color: "var(--spark-text-meta)" }}>
        Labor = clocked hours × booked rate; spend = expense receipts. Revenue and gross margin
        default to live invoiced totals plus active rate-card estimates for unbilled shifts. Brands
        without a rate card allow a temporary manual revenue entry in your browser.
      </p>
    </>
  );
};

export default function SparkCampaignCost() {
  const [start, setStart] = useState<string>(() => {
    const d = new Date();
    d.setDate(1); // month-to-date default
    return ymd(d);
  });
  const [end, setEnd] = useState<string>(() => ymd(new Date()));
  const [applied, setApplied] = useState<{ s: string; e: string }>({ s: start, e: end });

  const inputStyle = {
    background: "var(--spark-bg, #0d0f10)",
    border: "1px solid var(--spark-border)",
    color: "var(--spark-text)",
    borderRadius: 10,
    padding: "8px 10px",
  } as const;

  return (
    <Layout>
      <div className="space-y-6 w-full max-w-[1600px]">
        <div className="space-y-2">
          <SparkHubTabs tabs={REPORTS_HUB_TABS} ariaLabel="Reports views" />
          <SparkHubTabs tabs={BUDGET_PNL_SUBTABS} ariaLabel="Budget and P&L views" />
        </div>

        <SparkPageHeader
          eyebrow="Budget & P&L"
          title="Campaign cost & margin"
          support="Live program cost, invoiced and rate-card billable revenue, agency gross margin, and unbilled shift exposure across brands."
        />

        <div className="flex items-end gap-3 flex-wrap">
          <label className="flex flex-col gap-1 text-[11px]" style={{ color: "var(--spark-text-meta)" }}>
            FROM
            <input type="date" value={start} max={end} onChange={(e) => setStart(e.target.value)} style={inputStyle} />
          </label>
          <label className="flex flex-col gap-1 text-[11px]" style={{ color: "var(--spark-text-meta)" }}>
            TO
            <input type="date" value={end} min={start} onChange={(e) => setEnd(e.target.value)} style={inputStyle} />
          </label>
          <button
            type="button"
            onClick={() => setApplied({ s: start, e: end })}
            className="px-4 py-2 rounded-xl text-sm font-semibold cursor-pointer"
            style={{ background: "transparent", color: "var(--spark-text)", border: "1px solid var(--spark-border)" }}
          >
            Run
          </button>
        </div>

        <div className="spark-card p-5">
          <Suspense
            fallback={
              <p className="p-10 text-center text-sm" style={{ color: "var(--spark-text-meta)" }}>
                Computing costs…
              </p>
            }
          >
            <Inner key={`${applied.s}:${applied.e}`} startDate={applied.s} endDate={applied.e} />
          </Suspense>
        </div>
      </div>
    </Layout>
  );
}
