/**
 * Spark v2 — Payroll · Hours page.
 *
 * Surfaces Wingspan payroll periods (pay cycles) and a small KPI
 * strip. Read-only — Spark doesn't run payroll, just reflects what
 * Wingspan reports.
 */

import React, { Suspense, useMemo } from "react";
import { useLazyLoadQuery } from "react-relay/hooks";
import { Link, useNavigate } from "react-router";
import { ExternalLink } from "lucide-react";
import Layout from "@/layout/Layout";
import ErrorBoundary from "@/components/ErrorBoundary";
import { PanelSkeleton } from "@/layout/PageSkeletons";
import SparkPageHeader from "@/shared/SparkPageHeader";
import SparkHubTabs from "@/shared/SparkHubTabs";
import { PAYROLL_HUB_TABS } from "@/shared/sparkHubNav";
import useSparkRole from "@/hooks/useSparkRole";
import { WingspanPayrollPeriodsQuery } from "@/api/queries/WingspanPayrollPeriodsQuery";
import type { WingspanPayrollPeriodsQuery as WingspanPayrollPeriodsQueryType } from "@api/queries/__generated__/WingspanPayrollPeriodsQuery.graphql";
import { formatCalendarDate } from "@/utils/calendarDate";
import { formatUsd } from "@/utils/currencyFormat";
import { WingspanNotConnected } from "./NotConnected";

type Period = NonNullable<
  WingspanPayrollPeriodsQueryType["response"]["wingspanPayrollPeriods"][number]
>;

const fmtUsd = (n: number | null | undefined) =>
  formatUsd(n, { minimumFractionDigits: 0, maximumFractionDigits: 0 });

const fmtDate = (raw: string | null | undefined) => {
  if (!raw) return "—";
  return formatCalendarDate(raw) || raw;
};

const STATUS_CHIP: Record<string, string> = {
  open: "chip chip-sm chip-orange",
  processing: "chip chip-sm chip-sky",
  paid: "chip chip-sm chip-lime",
  failed: "chip chip-sm chip-muted",
};

const Inner: React.FC = () => {
  const navigate = useNavigate();
  const data = useLazyLoadQuery<WingspanPayrollPeriodsQueryType>(
    WingspanPayrollPeriodsQuery,
    { limit: 12 },
    { fetchPolicy: "store-and-network" },
  );
  const status = data.wingspanStatus;
  const periods = useMemo<Period[]>(
    () =>
      (data.wingspanPayrollPeriods ?? []).filter(
        (p): p is Period => Boolean(p),
      ),
    [data],
  );

  // KPIs from connected data
  const openPeriod = periods.find(
    (p) => (p.status ?? "").toLowerCase() === "open",
  );
  const totalLastPaid = periods
    .filter((p) => (p.status ?? "").toLowerCase() === "paid")
    .slice(0, 1)
    .reduce((s, p) => s + (p.totalAmount ?? 0), 0);

  return (
    <div className="space-y-6 w-full max-w-[1600px]">
      <SparkHubTabs tabs={PAYROLL_HUB_TABS} ariaLabel="Payroll sections" />
      <SparkPageHeader
        eyebrow="Payroll · Pay cycles"
        title="Ambassador payroll"
        support={
          <>
            Brand Ambassador payouts run through Wingspan. Spark reflects recent pay cycles — open{" "}
            <Link
              to="/payments"
              className="font-medium underline underline-offset-2"
              style={{ color: "var(--spark-sky, var(--spark-text))" }}
            >
              Payments
            </Link>{" "}
            for individual disbursements or{" "}
            <Link
              to="/timesheet"
              className="font-medium underline underline-offset-2"
              style={{ color: "var(--spark-sky, var(--spark-text))" }}
            >
              Timesheet
            </Link>{" "}
            for shift hours.
          </>
        }
        action={
          <div className="flex flex-wrap items-center gap-2">
            <Link
              to="/pnl"
              className="spark-btn-ghost inline-flex items-center gap-1.5"
            >
              <span>Review Event P&amp;L →</span>
            </Link>
            <a
              href="https://app.wingspan.app"
              target="_blank"
              rel="noopener noreferrer"
              className="spark-btn-ghost inline-flex items-center gap-1.5"
            >
              <span>Open Wingspan</span>
              <ExternalLink size={13} strokeWidth={1.9} aria-hidden="true" />
            </a>
          </div>
        }
      />

      {!status?.connected ? (
        <WingspanNotConnected
          message={
            status?.message ??
            "Wingspan API key is not set. Once configured, this page populates with real pay cycles."
          }
        />
      ) : (
        <>
          {/* Fused KPI band */}
          <div
            data-testid="wingspan-payroll-kpi-band"
            className="spark-kpi-band"
          >
            <div
              className="grid grid-cols-2 lg:grid-cols-4 gap-px"
              style={{ background: "var(--spark-hairline, var(--spark-border))" }}
            >
              <Kpi
                label="Open period"
                value={openPeriod?.label ?? "—"}
              />
              <Kpi
                label="Open total"
                value={fmtUsd(openPeriod?.totalAmount)}
              />
              <Kpi
                label="Contractors"
                value={openPeriod?.contractorCount ?? "—"}
              />
              <Kpi
                label="Last paid"
                value={fmtUsd(totalLastPaid)}
              />
            </div>
          </div>

          {/* Periods table */}
          <div className="spark-card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm border-collapse">
                <thead
                  style={{
                    background: "var(--spark-surface-2)",
                    borderBottom: "1px solid var(--spark-border)",
                  }}
                >
                  <tr className="text-left label-mini">
                    <th scope="col" className="px-4 py-2.5 font-medium">
                      Period
                    </th>
                    <th scope="col" className="px-4 py-2.5 font-medium">
                      Pay date
                    </th>
                    <th scope="col" className="px-4 py-2.5 font-medium">
                      Status
                    </th>
                    <th scope="col" className="px-4 py-2.5 text-right font-medium">
                      BAs
                    </th>
                    <th scope="col" className="px-4 py-2.5 text-right font-medium">
                      Total
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {periods.length === 0 ? (
                    <tr>
                      <td
                        colSpan={5}
                        className="p-8 text-center text-sm"
                        style={{ color: "var(--spark-text-meta)" }}
                      >
                        No pay cycles returned from Wingspan yet.
                      </td>
                    </tr>
                  ) : (
                    periods.map((p) => {
                      const cls =
                        STATUS_CHIP[(p.status ?? "").toLowerCase()] ??
                        "chip chip-sm chip-muted";
                      const href = `/payments?periodId=${encodeURIComponent(p.id)}`;
                      return (
                        <tr
                          key={p.id}
                          onClick={() => navigate(href)}
                          className="spark-row-hover cursor-pointer transition-colors"
                          style={{
                            borderBottom:
                              "1px solid var(--spark-hairline, var(--spark-border))",
                          }}
                        >
                          <td className="px-4 py-3 font-semibold">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                navigate(href);
                              }}
                              className="font-semibold text-left bg-transparent border-0 p-0 cursor-pointer hover:underline"
                              style={{ color: "var(--spark-text)" }}
                            >
                              {p.label}
                            </button>
                          </td>
                          <td
                            className="px-4 py-3 tab-num whitespace-nowrap"
                            style={{ color: "var(--spark-text-secondary)" }}
                          >
                            {fmtDate(p.payDate)}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            <span className={cls}>
                              {(p.status ?? "—").toUpperCase()}
                            </span>
                          </td>
                          <td
                            className="px-4 py-3 text-right tab-num whitespace-nowrap"
                            style={{ color: "var(--spark-text-secondary)" }}
                          >
                            {p.contractorCount ?? "—"}
                          </td>
                          <td
                            className="px-4 py-3 text-right tab-num font-semibold whitespace-nowrap"
                            style={{ color: "var(--spark-text)" }}
                          >
                            {fmtUsd(p.totalAmount)}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
};

const Kpi: React.FC<{
  label: string;
  value: React.ReactNode;
}> = ({ label, value }) => (
  <div
    className="px-4 py-3.5"
    style={{ background: "var(--spark-surface)" }}
  >
    <p className="label-mini">{label}</p>
    <p
      className="tab-num text-2xl font-bold mt-1"
      style={{ color: "var(--spark-text)" }}
    >
      {value}
    </p>
  </div>
);

export default function SparkPayroll() {
  const { isAdmin } = useSparkRole();
  if (!isAdmin) {
    return (
      <Layout>
        <div className="max-w-2xl">
          <h1 className="display text-3xl font-bold">Admin only.</h1>
          <p
            className="mt-2"
            style={{ color: "var(--spark-text-meta)" }}
          >
            Payroll is a Spark Admin surface.
          </p>
        </div>
      </Layout>
    );
  }
  return (
    <Layout>
      <ErrorBoundary>
        <Suspense fallback={<PanelSkeleton label="Loading payroll" />}>
          <Inner />
        </Suspense>
      </ErrorBoundary>
    </Layout>
  );
}
