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
import { Copy, Download } from "lucide-react";
import Layout from "@/layout/Layout";
import SparkPageHeader from "@/shared/SparkPageHeader";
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

type PaymentSortKey = "contractorName" | "contractorEmail" | "payDate" | "status" | "amount";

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
  const [statusFilter, setStatusFilter] = useState("all");
  const [sort, setSort] = useState<{ key: PaymentSortKey; dir: "asc" | "desc" }>({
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
      (data.wingspanPayments ?? []).filter(
        (p): p is Payment => Boolean(p),
      ),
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

  const filtered = useMemo(() => {
    const q = search.toLowerCase().trim();
    const list = allPayments.filter((p) => {
      if (statusFilter !== "all" && (p.status ?? "").toLowerCase() !== statusFilter) {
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
        return dir * (a.contractorName ?? "").localeCompare(b.contractorName ?? "");
      }
      if (sort.key === "contractorEmail") {
        return dir * (a.contractorEmail ?? "").localeCompare(b.contractorEmail ?? "");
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
      sanitizeCsvFilename(periodId ? `payments-${periodId}` : "wingspan-payments", statusFilter),
      rows.map((r) => r.map(escapeCsvCell).join(",")).join("\r\n"),
    );
  };

  const copyBrief = async () => {
    const lines = [
      `${headline} (${filtered.length} payouts · Total ${fmtUsd(total)})`,
      ...filtered.slice(0, 12).map(
        (p) =>
          `- ${p.contractorName ?? "BA"} · ${fmtDate(p.payDate)} · ${(p.status ?? "").toUpperCase()} · ${fmtUsd(p.amount)}`,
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
    <div className="space-y-6 w-full max-w-[1600px]">
      <SparkPageHeader
        eyebrow="Payments · Wingspan"
        title={headline}
        support="Every disbursement synced from Wingspan. Run payouts directly in the Wingspan dashboard."
        action={
          <div className="flex flex-wrap items-center gap-2">
            {status?.connected ? (
              <>
                <button
                  type="button"
                  onClick={() => void copyBrief()}
                  className="spark-btn-ghost inline-flex items-center gap-1.5 text-xs"
                >
                  <Copy size={13} aria-hidden />
                  Copy Brief
                </button>
                <button
                  type="button"
                  disabled={filtered.length === 0}
                  onClick={exportCsv}
                  className="spark-btn-ghost inline-flex items-center gap-1.5 text-xs disabled:opacity-50"
                >
                  <Download size={13} aria-hidden />
                  Export CSV
                </button>
              </>
            ) : null}
            <a
              href="https://app.wingspan.app"
              target="_blank"
              rel="noopener noreferrer"
              className="spark-btn-ghost"
            >
              Open Wingspan ↗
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
          {/* KPI strip */}
          <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
            <Kpi label="ROWS" value={filtered.length} />
            <Kpi label="TOTAL" value={fmtUsd(total)} highlight />
            <Kpi
              label="FILTER"
              value={periodId ? `Period ${periodId}` : "All recent"}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="pill-group flex-wrap" role="group" aria-label="Filter payments by status">
              {(["all", "paid", "sent", "processing", "pending", "failed"] as const)
                .filter((st) => st === "all" || (statusCounts[st] ?? 0) > 0)
                .map((st) => (
                  <button
                    key={st}
                    type="button"
                    aria-pressed={statusFilter === st}
                    onClick={() => setStatusFilter(st)}
                    className={`pill-btn ${statusFilter === st ? "on" : ""}`}
                  >
                    {st === "all" ? "All" : st[0].toUpperCase() + st.slice(1)} ({statusCounts[st] ?? 0})
                  </button>
                ))}
            </div>
            <input
              ref={searchRef}
              type="search"
              aria-label="Search payments by name, email, or memo"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by name, email, or memo… (/)"
              className="rounded-xl text-sm w-full max-w-md"
              style={{
                background: "var(--spark-bg)",
                border: "1px solid var(--spark-border)",
                color: "var(--spark-text)",
                padding: "0.6rem 0.95rem",
              }}
            />
          </div>

          <div className="spark-card p-0 overflow-x-auto">
            <table className="w-full text-sm border-collapse min-w-[700px]">
              <thead>
                <tr
                  className="mono text-[10px] text-left"
                  style={{
                    letterSpacing: "0.16em",
                    color: "var(--spark-text-meta)",
                    borderBottom: "1px solid var(--spark-border)",
                  }}
                >
                  {(
                    [
                      ["contractorName", "BA", "left"],
                      ["contractorEmail", "EMAIL", "left"],
                      ["payDate", "PAY DATE", "left"],
                      ["status", "STATUS", "left"],
                      ["amount", "AMOUNT", "right"],
                    ] as const
                  ).map(([key, label, align]) => (
                    <th
                      key={key}
                      className={`px-4 py-3 font-semibold ${align === "right" ? "text-right" : "text-left"}`}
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
                        className="inline-flex items-center gap-1 cursor-pointer bg-transparent border-0 p-0 uppercase"
                        style={{ color: "inherit", letterSpacing: "inherit" }}
                      >
                        {label}
                        {sort.key === key ? (sort.dir === "asc" ? " ▲" : " ▼") : ""}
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
                        : "No matches."}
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
                          borderTop: "1px solid rgba(var(--spark-ink-rgb),0.06)",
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
                            {(p.status ?? "—").toUpperCase()}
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
                      Total ({filtered.length} disbursement{filtered.length === 1 ? "" : "s"})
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

const Kpi: React.FC<{
  label: string;
  value: React.ReactNode;
  highlight?: boolean;
}> = ({ label, value, highlight }) => (
  <div className="spark-card p-4">
    <p
      className="mono text-[10px]"
      style={{
        letterSpacing: "0.18em",
        color: "var(--spark-text-meta)",
      }}
    >
      {label}
    </p>
    <p
      className="tab-num text-2xl font-bold mt-1"
      style={{ color: highlight ? "var(--spark-ok-ink)" : undefined }}
    >
      {value}
    </p>
  </div>
);

export default function SparkPayments() {
  const [params] = useSearchParams();
  const periodId = params.get("periodId");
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
            Payments is a Spark Admin surface.
          </p>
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
