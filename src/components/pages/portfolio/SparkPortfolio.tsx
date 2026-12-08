import React, { Suspense, useMemo, useState } from "react";
import { useNavigate } from "react-router";
import { useLazyLoadQuery } from "react-relay/hooks";
import { ArrowRight, Building2, Calendar, CheckCircle2, TrendingUp } from "lucide-react";
import Layout from "@/layout/Layout";
import SparkPageHeader from "@/shared/SparkPageHeader";
import SparkEmptyState from "@/shared/SparkEmptyState";
import { useAuthStore } from "@/store/authStore";
import { MultiBrandPortfolioQuery } from "@/api/queries/PortfolioQueries";
import type { PortfolioQueriesMultiBrandPortfolioQuery } from "@/api/queries/__generated__/PortfolioQueriesMultiBrandPortfolioQuery.graphql";

type RangePreset = "7d" | "30d" | "90d" | "ytd";

function rangeDates(preset: RangePreset): { startDate: string; endDate: string } {
  const now = new Date();
  const end = now.toISOString().slice(0, 10);
  if (preset === "ytd") {
    return { startDate: `${now.getFullYear()}-01-01`, endDate: end };
  }
  const days = preset === "7d" ? 6 : preset === "90d" ? 89 : 29;
  const start = new Date(now.getTime() - days * 86_400_000)
    .toISOString()
    .slice(0, 10);
  return { startDate: start, endDate: end };
}

function money(n: number): string {
  return n.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  });
}

const PortfolioBody: React.FC<{ preset: RangePreset }> = ({ preset }) => {
  const navigate = useNavigate();
  const setTenant = useAuthStore((s) => s.setTenant);
  const { startDate, endDate } = useMemo(() => rangeDates(preset), [preset]);

  const data = useLazyLoadQuery<PortfolioQueriesMultiBrandPortfolioQuery>(
    MultiBrandPortfolioQuery,
    { startDate, endDate },
    { fetchPolicy: "store-and-network" },
  );
  const p = data?.multiBrandPortfolio;

  if (!p || !p.canAccessPortfolio) {
    return (
      <SparkEmptyState
        title="Portfolio view requires multi-brand access"
        body="Once your account is connected to two or more brands (or a brand group), you can review combined pacing, sampling velocity, approvals, and upcoming activations here."
      />
    );
  }

  const openBrand = (tenantUuid: string, tenantId: string, path: string) => {
    setTenant(tenantUuid, tenantId);
    navigate(path);
  };

  return (
    <div className="space-y-6">
      {/* Fused 5-KPI Executive Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        {[
          {
            label: "Consumers sampled",
            value: p.totalConsumersSampled.toLocaleString(),
            sub: `${p.brandCount} active brand${p.brandCount === 1 ? "" : "s"}`,
          },
          {
            label: "Units sold",
            value: p.totalUnitsSold.toLocaleString(),
            sub:
              p.overallConversionPct != null
                ? `${p.overallConversionPct.toFixed(1)}% retail conversion`
                : "Retail & on-premise",
          },
          {
            label: "Spend vs budget",
            value: money(p.totalSpendAmount),
            sub:
              p.totalBudgetTarget > 0
                ? `${p.overallPacingPct?.toFixed(0) ?? "0"}% of ${money(p.totalBudgetTarget)} target`
                : "No monthly budget caps set",
          },
          {
            label: "Approved recaps",
            value: p.totalRecapsApproved.toLocaleString(),
            sub:
              p.totalPendingRecaps > 0
                ? `${p.totalPendingRecaps} awaiting review`
                : "All recaps cleared",
          },
          {
            label: "Upcoming 30d shifts",
            value: p.totalUpcomingShifts.toLocaleString(),
            sub: `${p.startDate} → ${p.endDate}`,
          },
        ].map((tile) => (
          <div key={tile.label} className="spark-card p-4">
            <p
              className="text-[11px] font-semibold uppercase tracking-wide"
              style={{ color: "var(--spark-text-meta)" }}
            >
              {tile.label}
            </p>
            <p className="display text-2xl font-bold tab-num mt-1">
              {tile.value}
            </p>
            <p
              className="text-xs mt-1"
              style={{ color: "var(--spark-text-secondary)" }}
            >
              {tile.sub}
            </p>
          </div>
        ))}
      </div>

      {p.brands.length === 0 ? (
        <SparkEmptyState
          title="No active brand activity in this window"
          body="Try widening the timeframe to 90d or YTD."
        />
      ) : (
        <section className="spark-card overflow-x-auto">
          <div
            className="flex flex-wrap items-center justify-between gap-2 px-5 py-3.5"
            style={{ borderBottom: "1px solid var(--spark-border)" }}
          >
            <div className="flex items-center gap-2">
              <Building2 size={15} />
              <h2 className="text-sm font-bold">
                Brand Performance & Pacing Matrix ({p.brands.length})
              </h2>
            </div>
            <p className="text-xs" style={{ color: "var(--spark-text-meta)" }}>
              Click any brand to jump straight into its workspace.
            </p>
          </div>
          <table className="w-full text-xs">
            <thead>
              <tr
                style={{
                  color: "var(--spark-text-meta)",
                  borderBottom: "1px solid var(--spark-border)",
                }}
              >
                <th className="text-left p-3 font-semibold">Brand</th>
                <th className="text-right p-3 font-semibold">Sampled</th>
                <th className="text-right p-3 font-semibold">Units Sold</th>
                <th className="text-right p-3 font-semibold">Conv %</th>
                <th className="text-right p-3 font-semibold">Spend / Cap</th>
                <th className="text-right p-3 font-semibold">Approved / Pending</th>
                <th className="text-right p-3 font-semibold">Next 30d</th>
                <th className="text-right p-3 font-semibold">POS Feeds</th>
                <th className="text-right p-3 font-semibold">Open</th>
              </tr>
            </thead>
            <tbody>
              {p.brands.map((b) => (
                <tr
                  key={b.tenantUuid}
                  style={{ borderBottom: "1px solid var(--spark-border)" }}
                >
                  <td className="p-3 font-semibold text-sm">{b.tenantName}</td>
                  <td className="p-3 text-right tab-num font-semibold">
                    {b.consumersSampled.toLocaleString()}
                  </td>
                  <td className="p-3 text-right tab-num">
                    {b.unitsSold.toLocaleString()}
                  </td>
                  <td className="p-3 text-right tab-num">
                    {b.conversionPct != null ? `${b.conversionPct.toFixed(1)}%` : "—"}
                  </td>
                  <td className="p-3 text-right tab-num">
                    <span>{money(b.spendAmount)}</span>
                    {b.budgetTarget > 0 ? (
                      <span
                        className="block text-[11px]"
                        style={{
                          color:
                            (b.pacingPct ?? 0) > 100
                              ? "var(--spark-warn-ink)"
                              : "var(--spark-text-meta)",
                        }}
                      >
                        {b.pacingPct?.toFixed(0)}% of {money(b.budgetTarget)}
                      </span>
                    ) : null}
                  </td>
                  <td className="p-3 text-right tab-num">
                    <span className="inline-flex items-center gap-1">
                      <CheckCircle2 size={11} /> {b.recapsApproved}
                    </span>
                    {b.pendingRecaps > 0 ? (
                      <span className="ml-1.5 chip chip-sm chip-orange">
                        {b.pendingRecaps} pending
                      </span>
                    ) : null}
                  </td>
                  <td className="p-3 text-right tab-num">
                    <span className="inline-flex items-center gap-1">
                      <Calendar size={11} /> {b.upcomingShifts}
                    </span>
                  </td>
                  <td className="p-3 text-right tab-num">
                    {b.posActiveImports > 0 ? (
                      <span className="chip chip-sm chip-lime">
                        <TrendingUp size={10} /> {b.posActiveImports}
                      </span>
                    ) : (
                      <span style={{ color: "var(--spark-text-meta)" }}>—</span>
                    )}
                  </td>
                  <td className="p-3 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => openBrand(b.tenantUuid, b.tenantId, "/")}
                        className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 font-semibold cursor-pointer"
                        style={{
                          background: "var(--spark-lime)",
                          color: "var(--spark-on-accent)",
                        }}
                      >
                        Workspace <ArrowRight size={11} />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          openBrand(b.tenantUuid, b.tenantId, "/roi-pacing")
                        }
                        className="rounded-lg px-2 py-1 font-semibold cursor-pointer"
                        style={{
                          background: "var(--spark-surface-2)",
                          border: "1px solid var(--spark-border)",
                          color: "var(--spark-text-secondary)",
                        }}
                      >
                        Pacing
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p
            className="px-5 py-3 text-[11px]"
            style={{ color: "var(--spark-text-meta)" }}
          >
            {p.caveat}
          </p>
        </section>
      )}
    </div>
  );
};

export const SparkPortfolio: React.FC = () => {
  const [preset, setPreset] = useState<RangePreset>("30d");

  return (
    <Layout>
      <div className="p-4 sm:p-6 space-y-6 w-full max-w-[1600px]">
        <SparkPageHeader
          eyebrow="Multi-Brand Executive Portfolio"
          title="Portfolio Overview"
          support="Aggregate sampling velocity, conversion, monthly budget burn, pending approvals, and upcoming schedule across every brand you manage."
          action={
            <div className="inline-flex items-center gap-1.5">
              {(["7d", "30d", "90d", "ytd"] as const).map((key) => {
                const active = preset === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setPreset(key)}
                    className="rounded-lg px-3 py-1.5 text-xs font-semibold uppercase cursor-pointer"
                    style={
                      active
                        ? {
                            background: "var(--spark-lime)",
                            color: "var(--spark-on-accent)",
                            border: "1px solid var(--spark-lime)",
                          }
                        : {
                            background: "var(--spark-surface-2)",
                            color: "var(--spark-text-secondary)",
                            border: "1px solid var(--spark-border)",
                          }
                    }
                  >
                    {key}
                  </button>
                );
              })}
            </div>
          }
        />

        <Suspense
          fallback={
            <div className="spark-card p-6 text-sm">
              Loading multi-brand portfolio…
            </div>
          }
        >
          <PortfolioBody preset={preset} />
        </Suspense>
      </div>
    </Layout>
  );
};

export default SparkPortfolio;
