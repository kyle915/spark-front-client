import { useCallback, useEffect, useMemo, useState } from "react";
import { fetchQuery, graphql } from "react-relay";
import { Check, Copy, Download, Search, X } from "lucide-react";
import Layout from "@/layout/Layout";
import { PanelSkeleton } from "@/layout/PageSkeletons";
import { LeafTabs, type LeafTabOption } from "@/motion/LeafTabs";
import SparkPageHeader from "@/shared/SparkPageHeader";
import { useAlertStore } from "@/store/alertStore";
import environment from "@/api/relay/environment";
import type { SparkLegalAcceptancesQuery } from "./__generated__/SparkLegalAcceptancesQuery.graphql";
import {
  ROLE_LABEL,
  STATUS_LABEL,
  acceptanceRowsToCsv,
  sortAcceptanceRows,
  type AcceptanceRow,
} from "./legalAcceptanceRows";

/**
 * Staff only: who has accepted the Terms of Service (and AUP / Privacy
 * Policy), which version, when and from where. Backed by
 * `legalAcceptanceReport` (spark-api legal/schema.py), which is staff-gated
 * server-side.
 */

const query = graphql`
  query SparkLegalAcceptancesQuery($pendingOnly: Boolean!) {
    legalAcceptanceReport(pendingOnly: $pendingOnly) {
      currentVersion
      totalUsers
      acceptedCount
      pendingCount
      rows {
        userUuid
        email
        name
        role
        status
        acceptedVersion
        acceptedAt
        ipAddress
        userAgent
      }
    }
  }
`;

type Report = NonNullable<SparkLegalAcceptancesQuery["response"]["legalAcceptanceReport"]>;
type StatusFilter = "all" | "pending";
type RoleFilter = "all" | "client" | "admin";

const fmt = (iso: string | null): string => {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? iso
    : d.toLocaleString(undefined, {
        year: "numeric",
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
      });
};

const isClientRole = (role: string): boolean => role.toLowerCase() === "client";

const Inner = () => {
  const showAlert = useAlertStore((s) => s.showAlert);
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [roleFilter, setRoleFilter] = useState<RoleFilter>("all");
  const [search, setSearch] = useState("");
  const [copiedPending, setCopiedPending] = useState(false);

  const pendingOnly = statusFilter === "pending";

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchQuery<SparkLegalAcceptancesQuery>(
        environment,
        query,
        { pendingOnly },
        { fetchPolicy: "network-only" },
      ).toPromise();
      setReport(data?.legalAcceptanceReport ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [pendingOnly]);

  useEffect(() => {
    void load();
  }, [load]);

  const sortedReportRows = useMemo(
    () => sortAcceptanceRows((report?.rows ?? []) as AcceptanceRow[]),
    [report],
  );

  const roleCounts = useMemo(() => {
    let clients = 0;
    let admins = 0;
    for (const r of sortedReportRows) {
      if (isClientRole(r.role)) clients += 1;
      else admins += 1;
    }
    return { all: sortedReportRows.length, clients, admins };
  }, [sortedReportRows]);

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sortedReportRows.filter((r) => {
      if (roleFilter === "client" && !isClientRole(r.role)) return false;
      if (roleFilter === "admin" && isClientRole(r.role)) return false;
      if (
        q &&
        !r.email.toLowerCase().includes(q) &&
        !r.name.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [sortedReportRows, roleFilter, search]);

  const pendingEmails = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    for (const r of rows) {
      if (r.status === "accepted") continue;
      const email = r.email.trim();
      if (!email) continue;
      const key = email.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      list.push(email);
    }
    return list;
  }, [rows]);

  const completionPct = useMemo(() => {
    if (!report || report.totalUsers <= 0) return null;
    return Math.round((report.acceptedCount / report.totalUsers) * 100);
  }, [report]);

  const statusTabOptions = useMemo<readonly LeafTabOption<StatusFilter>[]>(
    () => [
      { key: "all", label: "All users", count: report?.totalUsers ?? null },
      { key: "pending", label: "Pending only", count: report?.pendingCount ?? null },
    ],
    [report],
  );

  const roleTabOptions = useMemo<readonly LeafTabOption<RoleFilter>[]>(
    () => [
      { key: "all", label: "All roles", count: roleCounts.all },
      { key: "client", label: "Clients", count: roleCounts.clients },
      { key: "admin", label: "Admins", count: roleCounts.admins },
    ],
    [roleCounts],
  );

  const download = () => {
    const blob = new Blob([acceptanceRowsToCsv(rows)], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `legal-acceptances-${report?.currentVersion ?? "current"}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCopyPendingEmails = async () => {
    if (pendingEmails.length === 0) return;
    try {
      await navigator.clipboard.writeText(pendingEmails.join(", "));
      setCopiedPending(true);
      showAlert(
        `Copied ${pendingEmails.length} pending email${pendingEmails.length === 1 ? "" : "s"} to clipboard.`,
        "success",
      );
      window.setTimeout(() => setCopiedPending(false), 2000);
    } catch {
      showAlert("Couldn't copy pending emails to clipboard.", "error");
    }
  };

  return (
    <div className="space-y-6 max-w-7xl">
      <SparkPageHeader
        eyebrow="System · Compliance"
        title="Legal acceptances"
        support="Admin and brand users must accept the Terms of Service and Acceptable Use Policy, and acknowledge the Privacy Policy, before using Spark. Brand ambassadors are not included."
      />

      {loading ? (
        <PanelSkeleton label="Loading legal acceptances" />
      ) : error ? (
        <div className="spark-card p-6 text-sm" style={{ color: "var(--spark-flag-ink)" }}>
          Couldn't load acceptances: {error}
        </div>
      ) : !report ? null : (
        <>
          <div className="spark-kpi-band">
            <div
              className="grid grid-cols-2 md:grid-cols-4 gap-px"
              style={{ background: "var(--spark-hairline, var(--spark-border))" }}
            >
              <div className="px-4 py-3.5" style={{ background: "var(--spark-surface)" }}>
                <p
                  className="text-xs font-medium m-0"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  Current version
                </p>
                <p
                  className="display tab-num text-2xl font-bold mt-1 mb-0"
                  style={{ letterSpacing: "-0.025em", color: "var(--spark-text)" }}
                >
                  {report.currentVersion}
                </p>
                <p
                  className="text-xs mt-1 mb-0"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  Active policy release
                </p>
              </div>
              <div className="px-4 py-3.5" style={{ background: "var(--spark-surface)" }}>
                <p
                  className="text-xs font-medium m-0"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  Admin &amp; brand users
                </p>
                <p
                  className="display tab-num text-2xl font-bold mt-1 mb-0"
                  style={{ letterSpacing: "-0.025em", color: "var(--spark-text)" }}
                >
                  {report.totalUsers.toLocaleString("en-US")}
                </p>
                <p
                  className="text-xs mt-1 mb-0"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  Total in compliance scope
                </p>
              </div>
              <div className="px-4 py-3.5" style={{ background: "var(--spark-surface)" }}>
                <p
                  className="text-xs font-medium m-0"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  Accepted
                </p>
                <p
                  className="display tab-num text-2xl font-bold mt-1 mb-0"
                  style={{
                    letterSpacing: "-0.025em",
                    color:
                      completionPct === 100
                        ? "var(--spark-ok-ink)"
                        : "var(--spark-text)",
                  }}
                >
                  {report.acceptedCount.toLocaleString("en-US")}
                </p>
                <p
                  className="text-xs tab-num mt-1 mb-0"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  {completionPct != null ? `${completionPct}% completion` : "—"}
                </p>
              </div>
              <div className="px-4 py-3.5" style={{ background: "var(--spark-surface)" }}>
                <p
                  className="text-xs font-medium m-0"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  Pending acceptance
                </p>
                <p
                  className="display tab-num text-2xl font-bold mt-1 mb-0"
                  style={{
                    letterSpacing: "-0.025em",
                    color:
                      report.pendingCount > 0
                        ? "var(--spark-flag-ink)"
                        : "var(--spark-ok-ink)",
                  }}
                >
                  {report.pendingCount.toLocaleString("en-US")}
                </p>
                <p
                  className="text-xs tab-num mt-1 mb-0"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  {completionPct != null
                    ? `${completionPct}% complete`
                    : "No users in scope"}
                </p>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <LeafTabs<StatusFilter>
                size="sm"
                ariaLabel="Filter by acceptance status"
                value={statusFilter}
                onChange={setStatusFilter}
                options={statusTabOptions}
              />
              <LeafTabs<RoleFilter>
                size="sm"
                ariaLabel="Filter by user role"
                value={roleFilter}
                onChange={setRoleFilter}
                options={roleTabOptions}
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search
                  size={14}
                  strokeWidth={1.75}
                  aria-hidden="true"
                  className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2"
                  style={{ color: "var(--spark-text-meta)" }}
                />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search name or email…"
                  aria-label="Search name or email"
                  className="spark-input rounded-lg pl-8 pr-7 py-1.5 text-xs"
                  style={{ minWidth: 220 }}
                />
                {search ? (
                  <button
                    type="button"
                    onClick={() => setSearch("")}
                    aria-label="Clear search"
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 rounded cursor-pointer"
                    style={{ color: "var(--spark-text-meta)" }}
                  >
                    <X size={12} strokeWidth={1.75} aria-hidden="true" />
                  </button>
                ) : null}
              </div>

              <button
                type="button"
                data-testid="legal-copy-pending-emails"
                onClick={() => void handleCopyPendingEmails()}
                disabled={pendingEmails.length === 0}
                className="spark-btn-ghost !py-1.5 !px-3 !text-xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45"
              >
                {copiedPending ? (
                  <>
                    <Check size={13} strokeWidth={1.75} aria-hidden="true" />
                    <span>Copied pending emails</span>
                  </>
                ) : (
                  <>
                    <Copy size={13} strokeWidth={1.75} aria-hidden="true" />
                    <span>Copy pending emails</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={download}
                disabled={rows.length === 0}
                className="spark-btn-ghost !py-1.5 !px-3 !text-xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45"
              >
                <Download size={13} strokeWidth={1.75} aria-hidden="true" />
                <span>Download CSV</span>
              </button>
            </div>
          </div>

          <div className="spark-card overflow-hidden">
            {rows.length === 0 ? (
              <div className="p-6 text-sm" style={{ color: "var(--spark-text-meta)" }}>
                No one to show.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm" style={{ minWidth: 820 }}>
                  <thead style={{ background: "var(--spark-surface-2)", borderBottom: "1px solid var(--spark-border)" }}>
                    <tr className="text-left text-xs" style={{ color: "var(--spark-text-meta)" }}>
                      <th className="px-4 py-3 font-semibold">Person</th>
                      <th className="px-4 py-3 font-semibold">Role</th>
                      <th className="px-4 py-3 font-semibold">Status</th>
                      <th className="px-4 py-3 font-semibold">Version</th>
                      <th className="px-4 py-3 font-semibold">Accepted</th>
                      <th className="px-4 py-3 font-semibold">IP address</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => (
                      <tr key={r.userUuid} style={{ borderBottom: "1px solid var(--spark-border)" }}>
                        <td className="px-4 py-3">
                          <div className="font-semibold">{r.name || r.email}</div>
                          {r.name ? (
                            <div className="text-xs" style={{ color: "var(--spark-text-meta)" }}>{r.email}</div>
                          ) : null}
                        </td>
                        <td className="px-4 py-3">{ROLE_LABEL[r.role] ?? r.role}</td>
                        <td
                          className="px-4 py-3 font-semibold"
                          style={{ color: r.status === "accepted" ? "var(--spark-ok-ink)" : "var(--spark-flag-ink)" }}
                        >
                          {STATUS_LABEL[r.status] ?? r.status}
                        </td>
                        <td className="px-4 py-3 tab-num">{r.acceptedVersion ?? "—"}</td>
                        <td className="px-4 py-3 whitespace-nowrap tab-num">{fmt(r.acceptedAt)}</td>
                        <td className="px-4 py-3 tab-num" title={r.userAgent || undefined}>{r.ipAddress || "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
};

const SparkLegalAcceptances = () => (
  <Layout>
    <Inner />
  </Layout>
);

export default SparkLegalAcceptances;
