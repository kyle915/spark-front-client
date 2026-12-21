/**
 * Spark v2 — Payments · Wingspan page.
 *
 * List of individual disbursements (BA payouts) pulled from
 * Wingspan. Optional ?periodId=... query string filters to a single
 * payroll period (the Payroll page passes this when you click a
 * period row).
 */

import React, { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useLazyLoadQuery } from "react-relay/hooks";
import { useSearchParams } from "react-router";
import { ArrowUpRight, Clock, Copy, Download, ExternalLink } from "lucide-react";
import Layout from "@/layout/Layout";
import SparkPageHeader from "@/shared/SparkPageHeader";
import SparkHubTabs from "@/shared/SparkHubTabs";
import { PAYROLL_HUB_TABS } from "@/shared/sparkHubNav";
import { SparkGhostLink } from "@/shared/SparkGhostButton";
import LeafTabs from "@/motion/LeafTabs";
import { PanelSkeleton } from "@/layout/PageSkeletons";
import useSparkRole from "@/hooks/useSparkRole";
import { useAlertStore } from "@/store/alertStore";
import { WingspanPaymentsQuery } from "@/api/queries/WingspanPaymentsQuery";
import type { WingspanPaymentsQuery as WingspanPaymentsQueryType } from "@api/queries/__generated__/WingspanPaymentsQuery.graphql";
import {
  downloadCsvFile,
  escapeCsvCell,
  sanitizeCsvFilename,
} from "@/public/pitch/pitchCsvExport";
import { WingspanNotConnected } from "./NotConnected";

type Payment = NonNullable<
  WingspanPaymentsQueryType["response"]["wingspanPayments"][number]
>;

type PaymentSortKey =
  | "contractorName"
  | "contractorEmail"
  | "payDate"
  | "status"
  | "amount";

type PaymentStatusTab =
  | "all"
  | "paid"
  | "sent"
  | "processing"
  | "pending"
  | "failed";

const fmtUsd = (n: number | null | undefined) =>
  typeof n === "number"
    ? `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
    : "—";

const fmtDate = (raw: string | null | undefined) => {
  if (!raw) return "—";
  try {
    return new Date(raw).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  } catch {
    return raw;
  }
};

const formatStatusLabel = (raw: string | null | undefined): string => {
  const s = (raw ?? "").trim().toLowerCase();
  if (!s) return "—";
  return s[0].toUpperCase() + s.slice(1);
};

const STATUS_CHIP: Record<string, string> = {
  pending: "chip chip-orange",
  processing: "chip chip-sky",
  sent: "chip chip-lime",
  paid: "chip chip-lime",
  failed: "chip chip-muted",
};

const Inner: React.FC<{ periodId: string | null }> = ({ periodId }) => {
  const showAlert = useAlertStore((s) => s.showAlert);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<PaymentStatusTab>("all");
  const [sort, setSort] = useState<{
    key: PaymentSortKey;
    dir: "asc" | "desc";
  }>({
    key: "payDate",
    dir: "desc",
  });
  const searchRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (
        t &&
        (t.tagName === "INPUT" ||
          t.tagName === "TEXTAREA" ||
          t.tagName === "SELECT" ||
          t.isContentEditable)
      ) {
        return;
      }
      if (searchRef.current) {
        e.preventDefault();
        searchRef.current.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const data = useLazyLoadQuery<WingspanPaymentsQueryType>(
    WingspanPaymentsQuery,
    { limit: 100, periodId: periodId ?? undefined },
    { fetchPolicy: "store-and-network" },
  );
  const status = data.wingspanStatus;
  const allPayments = useMemo<Payment[]>(
    () =>
      (data.wingspanPayments ?? []).filter((p): p is Payment => Boolean(p)),
    [data],
  );

  const statusCounts = useMemo(() => {
    const map: Record<string, number> = { all: allPayments.length };
    for (const p of allPayments) {
      const k = (p.status ?? "unknown").toLowerCase();
      map[k] = (map[k] ?? 0) + 1;
    }
    return map;
  }, [allPayments]);

  const statusTabOptions = useMemo(
    () =>
      (["all", "paid", "sent", "processing", "pending", "failed"] as const)
        .filter((st) => st === "all" || (statusCounts[st] ?? 0) > 0)
        .map((st) => ({
          key: st,
          label: st === "all" ? "All" : formatStatusLabel(st),
          count: statusCounts[st] ?? 0,
        })),
    [statusCounts],
  );

  const filtered = useMemo(() => {
    const q = search.toLowerCase().trim();
    const list = allPayments.filter((p) => {
      if (
        statusFilter !== "all" &&
        (p.status ?? "").toLowerCase() !== statusFilter
      ) {
        return false;
      }
      if (!q) return true;
      return (
        (p.contractorName ?? "").toLowerCase().includes(q) ||
        (p.contractorEmail ?? "").toLowerCase().includes(q) ||
        (p.memo ?? "").toLowerCase().includes(q)
      );
    });
    const dir = sort.dir === "asc" ? 1 : -1;
    return [...list].sort((a, b) => {
      if (sort.key === "amount") return dir * ((a.amount ?? 0) - (b.amount ?? 0));
      if (sort.key === "contractorName") {
        return (
          dir * (a.contractorName ?? "").localeCompare(b.contractorName ?? "")
        );
      }
      if (sort.key === "contractorEmail") {
        return (
          dir * (a.contractorEmail ?? "").localeCompare(b.contractorEmail ?? "")
        );
      }
      if (sort.key === "status") {
        return dir * (a.status ?? "").localeCompare(b.status ?? "");
      }
      return dir * (a.payDate ?? "").localeCompare(b.payDate ?? "");
    });
  }, [allPayments, search, statusFilter, sort]);

  const total = useMemo(
    () => filtered.reduce((s, p) => s + (p.amount ?? 0), 0),
    [filtered],
  );

  const toggleSort = (key: PaymentSortKey) => {
    setSort((prev) =>
      prev.key === key
        ? { key, dir: prev.dir === "asc" ? "desc" : "asc" }
        : { key, dir: key === "amount" || key === "payDate" ? "desc" : "asc" },
    );
  };

  const headline = periodId
    ? `Payments in period ${periodId}`
    : "Recent payments";

  const exportCsv = () => {
    const rows: unknown[][] = [
      ["BA", "Email", "Pay Date", "Status", "Amount", "Memo"],
      ...filtered.map((p) => [
        p.contractorName ?? "",
        p.contractorEmail ?? "",
        p.payDate ?? "",
        p.status ?? "",
        p.amount ?? "",
        p.memo ?? "",
      ]),
    ];
    downloadCsvFile(
      sanitizeCsvFilename(
        periodId ? `payments-${periodId}` : "wingspan-payments",
        statusFilter,
      ),
      rows.map((r) => r.map(escapeCsvCell).join(",")).join("\r\n"),
    );
  };

  const copyBrief = async () => {
    const lines = [
      `${headline} (${filtered.length} payouts · Total ${fmtUsd(total)})`,
      ...filtered
        .slice(0, 12)
        .map(
          (p) =>
            `- ${p.contractorName ?? "BA"} · ${fmtDate(p.payDate)} · ${formatStatusLabel(p.status)} · ${fmtUsd(p.amount)}`,
        ),
    ];
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      showAlert("Payments brief copied.", "success");
    } catch {
      showAlert("Could not copy payments brief.", "error");
    }
  };

  return (
    <div className="spark-scale space-y-5 w-full max-w-[1600px]">
      <SparkHubTabs tabs={PAYROLL_HUB_TABS} ariaLabel="Payroll sections" />
      <SparkPageHeader
        eyebrow="Payments · Wingspan"
        title={headline}
        support="Every disbursement synced from Wingspan. Reconcile shifts in Payroll timesheet or run payouts directly in Wingspan."
        action={
          <div className="flex flex-wrap items-center gap-2">
            <SparkGhostLink
              to="/timesheet"
              className="!py-1.5 !px-3 !text-xs inline-flex items-center gap-1.5"
            >
              <Clock size={13} strokeWidth={1.85} aria-hidden="true" />
              <span>Payroll timesheet</span>
              <ArrowUpRight size={12.5} strokeWidth={1.85} aria-hidden="true" />
            </SparkGhostLink>
            {status?.connected ? (
              <>
                <button
                  type="button"
                  onClick={() => void copyBrief()}
                  className="spark-btn-ghost inline-flex items-center gap-1.5 text-xs"
                >
                  <Copy size={13} strokeWidth={1.85} aria-hidden="true" />
                  <span>Copy brief</span>
                </button>
                <button
                  type="button"
                  disabled={filtered.length === 0}
                  onClick={exportCsv}
                  className="spark-btn-ghost inline-flex items-center gap-1.5 text-xs disabled:opacity-50"
                >
                  <Download size={13} strokeWidth={1.85} aria-hidden="true" />
                  <span>Export CSV</span>
                </button>
              </>
            ) : null}
            <a
              href="https://app.wingspan.app"
              target="_blank"
              rel="noopener noreferrer"
              className="spark-btn-ghost inline-flex items-center gap-1.5 text-xs"
            >
              <span>Open Wingspan</span>
              <ExternalLink size={12.5} strokeWidth={1.85} aria-hidden="true" />
            </a>
          </div>
        }
      />

      {!status?.connected ? (
        <WingspanNotConnected
          message={
            status?.message ??
            "Wingspan API key is not set. Once configured, this page populates with real payouts."
          }
        />
      ) : (
        <>
          {/* Fused KPI band */}
          <div className="spark-kpi-band">
            <div
              className="grid grid-cols-2 lg:grid-cols-3 gap-px"
              style={{
                background: "var(--spark-hairline, var(--spark-border))",
              }}
            >
              <div
                className="px-4 py-3.5"
                style={{ background: "var(--spark-surface)" }}
              >
                <p
                  className="text-xs font-medium m-0"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  Disbursements
                </p>
                <p className="tab-num text-xl font-bold mt-1 mb-0">
                  {filtered.length}
                </p>
                <p
                  className="text-xs mt-1 mb-0 tab-num"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  of {allPayments.length} synced
                </p>
              </div>
              <div
                className="px-4 py-3.5"
                style={{ background: "var(--spark-surface)" }}
              >
                <p
                  className="text-xs font-medium m-0"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  Total disbursed
                </p>
                <p
                  className="tab-num text-xl font-bold mt-1 mb-0"
                  style={{ color: "var(--spark-ok-ink)" }}
                >
                  {fmtUsd(total)}
                </p>
                <p
                  className="text-xs mt-1 mb-0"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  Across visible rows
                </p>
              </div>
              <div
                className="col-span-2 lg:col-span-1 px-4 py-3.5"
                style={{ background: "var(--spark-surface)" }}
              >
                <p
                  className="text-xs font-medium m-0"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  Pay period filter
                </p>
                <p className="tab-num text-xl font-bold mt-1 mb-0 truncate">
                  {periodId ? `Period ${periodId}` : "All recent"}
                </p>
                <p
                  className="text-xs mt-1 mb-0"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  Synced from Wingspan
                </p>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <LeafTabs
              size="sm"
              ariaLabel="Filter payments by status"
              value={statusFilter}
              onChange={setStatusFilter}
              options={statusTabOptions}
            />
            <input
              ref={searchRef}
              type="search"
              aria-label="Search payments by name, email, or memo"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by name, email, or memo… (/)"
              className="spark-input rounded-xl text-sm w-full max-w-md px-3.5 py-2"
            />
          </div>

          <div className="spark-card p-0 overflow-x-auto">
            <table className="w-full text-sm border-collapse min-w-[700px]">
              <thead>
                <tr
                  className="text-xs text-left"
                  style={{
                    color: "var(--spark-text-meta)",
                    borderBottom: "1px solid var(--spark-border)",
                  }}
                >
                  {(
                    [
                      ["contractorName", "Ambassador", "left"],
                      ["contractorEmail", "Email", "left"],
                      ["payDate", "Pay date", "left"],
                      ["status", "Status", "left"],
                      ["amount", "Amount", "right"],
                    ] as const
                  ).map(([key, label, align]) => (
                    <th
                      key={key}
                      className={`px-4 py-3 font-medium ${align === "right" ? "text-right" : "text-left"}`}
                      aria-sort={
                        sort.key === key
                          ? sort.dir === "asc"
                            ? "ascending"
                            : "descending"
                          : "none"
                      }
                    >
                      <button
                        type="button"
                        onClick={() => toggleSort(key)}
                        className="inline-flex items-center gap-1 cursor-pointer bg-transparent border-0 p-0 font-medium"
                        style={{ color: "inherit" }}
                      >
                        {label}
                        {sort.key === key
                          ? sort.dir === "asc"
                            ? " ↑"
                            : " ↓"
                          : ""}
                      </button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filtered.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="p-8 text-center text-sm"
                      style={{ color: "var(--spark-text-meta)" }}
                    >
                      {allPayments.length === 0
                        ? "No payments returned from Wingspan yet."
                        : "No matching payments."}
                    </td>
                  </tr>
                ) : (
                  filtered.map((p) => {
                    const cls =
                      STATUS_CHIP[(p.status ?? "").toLowerCase()] ??
                      "chip chip-muted";
                    return (
                      <tr
                        key={p.id}
                        style={{
                          borderTop:
                            "1px solid rgba(var(--spark-ink-rgb),0.06)",
                        }}
                        title={p.memo ?? undefined}
                      >
                        <td className="px-4 py-3 font-semibold">
                          {p.contractorName ?? "—"}
                        </td>
                        <td
                          className="px-4 py-3 text-xs"
                          style={{ color: "var(--spark-text-meta)" }}
                        >
                          {p.contractorEmail ?? "—"}
                        </td>
                        <td
                          className="px-4 py-3 tab-num whitespace-nowrap"
                          style={{ color: "var(--spark-text-secondary)" }}
                        >
                          {fmtDate(p.payDate)}
                        </td>
                        <td className="px-4 py-3">
                          <span className={cls}>
                            {formatStatusLabel(p.status)}
                          </span>
                        </td>
                        <td
                          className="px-4 py-3 tab-num text-right font-semibold"
                          style={{ color: "var(--spark-ok-ink)" }}
                        >
                          {fmtUsd(p.amount)}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
              {filtered.length > 0 ? (
                <tfoot>
                  <tr
                    className="font-semibold text-xs"
                    style={{
                      borderTop: "1.5px solid var(--spark-border)",
                      background: "var(--spark-surface-2)",
                    }}
                  >
                    <td colSpan={4} className="px-4 py-3">
                      Total ({filtered.length} disbursement
                      {filtered.length === 1 ? "" : "s"})
                    </td>
                    <td
                      className="px-4 py-3 tab-num text-right"
                      style={{ color: "var(--spark-ok-ink)" }}
                    >
                      {fmtUsd(total)}
                    </td>
                  </tr>
                </tfoot>
              ) : null}
            </table>
          </div>
        </>
      )}
    </div>
  );
};

export default function SparkPayments() {
  const [params] = useSearchParams();
  const periodId = params.get("periodId");
  const { isAdmin } = useSparkRole();
  if (!isAdmin) {
    return (
      <Layout>
        <div className="max-w-2xl">
          <SparkPageHeader
            title="Admin access required"
            support="Payments is a Spark Admin surface."
          />
        </div>
      </Layout>
    );
  }
  return (
    <Layout>
      <Suspense fallback={<PanelSkeleton label="Loading payments" />}>
        <Inner periodId={periodId} />
      </Suspense>
    </Layout>
  );
}
