import React, { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useLazyLoadQuery, useMutation } from "react-relay/hooks";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Download,
  Mail,
  RotateCcw,
  Send,
  ShieldAlert,
} from "lucide-react";
import SparkGhostButton from "@/shared/SparkGhostButton";
import SparkEmptyState from "@/shared/SparkEmptyState";
import { FusedKpiHeaderBand } from "@/components/charts/FusedKpiHeaderBand";
import useSparkRole from "@/hooks/useSparkRole";
import { useAlertStore } from "@/store/alertStore";
import { BrandReadinessRosterQuery } from "@/api/queries/BrandTrainingStudioQueries";
import type { BrandTrainingStudioQueriesRosterQuery as RosterQueryType } from "@api/queries/__generated__/BrandTrainingStudioQueriesRosterQuery.graphql";
import { NudgeUncertifiedBaMutation } from "@/api/mutations/BrandTrainingStudioMutations";
import type { BrandTrainingStudioMutationsNudgeBaMutation as NudgeType } from "@api/mutations/__generated__/BrandTrainingStudioMutationsNudgeBaMutation.graphql";
import { RevokeBrandCertificationMutation } from "@/api/mutations/ComplianceDocumentsMutations";
import type { ComplianceDocumentsMutationsRevokeCertMutation as RevokeCertType } from "@api/mutations/__generated__/ComplianceDocumentsMutationsRevokeCertMutation.graphql";
import {
  downloadCsvFile,
  escapeCsvCell,
  sanitizeCsvFilename,
} from "@/public/pitch/pitchCsvExport";

const LazySparkConfirm = lazy(() => import("@/shared/SparkConfirm"));

function statusPill(status: string) {
  switch (status) {
    case "certified":
      return { label: "Certified", className: "chip chip-sm chip-lime" };
    case "needs_recert":
      return { label: "Re-cert needed", className: "chip chip-sm chip-gold" };
    case "uncertified":
      return { label: "Not certified", className: "chip chip-sm chip-orange" };
    default:
      return { label: "No quiz active", className: "chip chip-sm chip-muted" };
  }
}

type RosterSortKey = "name" | "status" | "nextShiftDate" | "upcomingShiftCount";

const STATUS_RANK: Record<string, number> = {
  uncertified: 0,
  needs_recert: 1,
  certified: 2,
};

export const ReadinessRosterTab: React.FC<{ tenantId: string }> = ({ tenantId }) => {
  const { isAdmin } = useSparkRole();
  const showAlert = useAlertStore((s) => s.showAlert);
  const [daysAhead, setDaysAhead] = useState(30);
  const [filter, setFilter] = useState<"all" | "action">("all");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<{ key: RosterSortKey; dir: "asc" | "desc" }>({
    key: "status",
    dir: "asc",
  });
  const [nudgingId, setNudgingId] = useState<string | null>(null);
  const [bulkNudging, setBulkNudging] = useState(false);
  const [confirmBulkNudge, setConfirmBulkNudge] = useState(false);
  const [fetchKey, setFetchKey] = useState(0);
  const [revokingRow, setRevokingRow] = useState<{
    certificationId: string;
    name: string;
  } | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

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
      if (searchInputRef.current) {
        e.preventDefault();
        searchInputRef.current.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const data = useLazyLoadQuery<RosterQueryType>(
    BrandReadinessRosterQuery,
    { tenantId, daysAhead },
    { fetchPolicy: fetchKey === 0 ? "store-and-network" : "network-only", fetchKey },
  );
  const roster = data.brandReadinessRoster;
  const [commitNudge] = useMutation<NudgeType>(NudgeUncertifiedBaMutation);
  const [commitRevoke, revoking] = useMutation<RevokeCertType>(
    RevokeBrandCertificationMutation,
  );

  const confirmRevoke = () => {
    if (!revokingRow) return;
    commitRevoke({
      variables: { certificationId: revokingRow.certificationId },
      onCompleted: (res) => {
        const out = res.revokeBrandCertification;
        setRevokingRow(null);
        if (!out.success) {
          showAlert(out.message || "Could not revoke certification.", "error");
          return;
        }
        setFetchKey((k) => k + 1);
        showAlert(out.message || `${revokingRow.name}'s certification revoked.`, "success");
      },
      onError: (err) => {
        setRevokingRow(null);
        showAlert(err.message, "error");
      },
    });
  };

  const visibleRows = useMemo(() => {
    const base =
      filter === "action"
        ? roster.rows.filter((r) => !r.certified || r.missingCredentials.length > 0)
        : roster.rows;
    const q = search.trim().toLowerCase();
    const filtered = q
      ? base.filter((r) =>
          [r.name, r.nextShiftVenue, r.email, r.phone, ...r.missingCredentialLabels]
            .filter(Boolean)
            .join(" ")
            .toLowerCase()
            .includes(q),
        )
      : base;
    const dir = sort.dir === "asc" ? 1 : -1;
    return [...filtered].sort((a, b) => {
      if (sort.key === "name") return dir * a.name.localeCompare(b.name);
      if (sort.key === "nextShiftDate") {
        return dir * (a.nextShiftDate ?? "9999-99-99").localeCompare(b.nextShiftDate ?? "9999-99-99");
      }
      if (sort.key === "upcomingShiftCount") {
        return dir * (a.upcomingShiftCount - b.upcomingShiftCount);
      }
      const rankA = STATUS_RANK[a.status] ?? 3;
      const rankB = STATUS_RANK[b.status] ?? 3;
      return rankA !== rankB ? dir * (rankA - rankB) : a.name.localeCompare(b.name);
    });
  }, [roster.rows, filter, search, sort]);

  const nudgeableUncertified = useMemo(
    () =>
      visibleRows.filter(
        (r) =>
          (!r.certified || r.missingCredentials.length > 0) &&
          (r.canNudgeEmail || r.canNudgeSms),
      ),
    [visibleRows],
  );

  const toggleSort = (key: RosterSortKey) => {
    setSort((prev) =>
      prev.key === key
        ? { key, dir: prev.dir === "asc" ? "desc" : "asc" }
        : { key, dir: key === "upcomingShiftCount" ? "desc" : "asc" },
    );
  };

  const handleNudge = (ambassadorId: string, baName: string) => {
    setNudgingId(ambassadorId);
    commitNudge({
      variables: {
        input: { tenantId, ambassadorId, channel: "auto" },
      },
      onCompleted: (res) => {
        setNudgingId(null);
        const out = res.nudgeUncertifiedBa;
        showAlert(
          out.success
            ? `${baName}: ${out.message}`
            : out.message || "Could not send training link.",
          out.success ? "success" : "error",
        );
      },
      onError: (err) => {
        setNudgingId(null);
        showAlert(err.message, "error");
      },
    });
  };

  const runBulkReadinessNudge = async () => {
    setConfirmBulkNudge(false);
    if (bulkNudging || nudgeableUncertified.length === 0) return;
    setBulkNudging(true);
    let sent = 0;
    let failed = 0;
    for (const row of nudgeableUncertified) {
      const ok = await new Promise<boolean>((resolve) => {
        commitNudge({
          variables: {
            input: { tenantId, ambassadorId: row.ambassadorId, channel: "auto" },
          },
          onCompleted: (res) => resolve(Boolean(res.nudgeUncertifiedBa?.success)),
          onError: () => resolve(false),
        });
      });
      if (ok) sent += 1;
      else failed += 1;
    }
    setBulkNudging(false);
    showAlert(
      failed === 0
        ? `Sent training links to ${sent} ambassador${sent === 1 ? "" : "s"}.`
        : `Sent ${sent} training link${sent === 1 ? "" : "s"}; ${failed} failed.`,
      failed === 0 ? "success" : "warning",
    );
  };

  const handleExportCsv = () => {
    const rows: unknown[][] = [
      [
        "Ambassador",
        "Status",
        "Certified",
        "Missing Credentials",
        "Next Shift Date",
        "Next Shift Venue",
        "Upcoming Shifts",
        ...(isAdmin ? ["Email", "Phone"] : []),
      ],
      ...visibleRows.map((r) => [
        r.name,
        statusPill(r.status).label,
        r.certified ? "Yes" : "No",
        r.missingCredentialLabels.join("; "),
        r.nextShiftDate ?? "",
        r.nextShiftVenue ?? "",
        r.upcomingShiftCount,
        ...(isAdmin ? [r.email ?? "", r.phone ?? ""] : []),
      ]),
    ];
    const csv = rows.map((row) => row.map(escapeCsvCell).join(",")).join("\r\n");
    downloadCsvFile(
      sanitizeCsvFilename(`brand-readiness-next-${daysAhead}d`, "roster"),
      csv,
    );
  };

  const totalShiftsShown = visibleRows.reduce((s, r) => s + r.upcomingShiftCount, 0);
  const actionCount = useMemo(
    () =>
      roster.rows.filter(
        (r) => !r.certified || r.missingCredentials.length > 0,
      ).length,
    [roster.rows],
  );

  return (
    <div className="space-y-5">
      {/* Consolidated KPI header band */}
      <div className="spark-card overflow-hidden">
        <FusedKpiHeaderBand
          ariaLabel="Ambassador readiness summary"
          className="!border-b-0"
          items={[
            {
              key: "upcoming",
              label: "Upcoming BAs",
              figure: roster.totalUpcomingBas,
            },
            {
              key: "certified",
              label: "Certified",
              figure: roster.certifiedBas,
            },
            {
              key: "recert",
              label: "Re-cert needed",
              figure: roster.needsRecertBas,
            },
            {
              key: "uncertified",
              label: "Uncertified",
              figure: roster.uncertifiedBas,
            },
            {
              key: "missing-creds",
              label: "Missing creds",
              figure: roster.missingCredBas,
            },
          ]}
        />
      </div>

      {/* Filters & actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div
            role="group"
            aria-label="Filter readiness status"
            className="pill-group"
          >
            <button
              type="button"
              aria-pressed={filter === "all"}
              onClick={() => setFilter("all")}
              className={`pill-btn tab-num ${filter === "all" ? "on" : ""}`}
            >
              All upcoming ({roster.rows.length})
            </button>
            <button
              type="button"
              aria-pressed={filter === "action"}
              onClick={() => setFilter("action")}
              className={`pill-btn tab-num ${filter === "action" ? "on" : ""}`}
            >
              Needs action ({actionCount})
            </button>
          </div>
          <input
            ref={searchInputRef}
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search ambassador or venue… (/)"
            aria-label="Search readiness roster"
            className="spark-input text-xs px-3 py-1.5 rounded-lg w-56"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <div
            role="group"
            aria-label="Upcoming window"
            className="pill-group"
          >
            {[14, 30, 60].map((d) => (
              <button
                key={d}
                type="button"
                aria-pressed={daysAhead === d}
                onClick={() => setDaysAhead(d)}
                className={`pill-btn tab-num ${daysAhead === d ? "on" : ""}`}
              >
                Next {d}d
              </button>
            ))}
          </div>
          {isAdmin && nudgeableUncertified.length > 0 ? (
            <SparkGhostButton
              disabled={bulkNudging}
              onClick={() => setConfirmBulkNudge(true)}
            >
              <Send size={12.5} />
              {bulkNudging
                ? "Sending…"
                : `Nudge all uncertified (${nudgeableUncertified.length})`}
            </SparkGhostButton>
          ) : null}
          <SparkGhostButton
            disabled={visibleRows.length === 0}
            onClick={handleExportCsv}
          >
            <Download size={12.5} />
            Export Readiness CSV
          </SparkGhostButton>
        </div>
      </div>

      {visibleRows.length === 0 ? (
        <SparkEmptyState
          illustration="talent"
          title={
            roster.rows.length === 0
              ? `No booked ambassadors in the next ${daysAhead} days`
              : search.trim()
                ? "No ambassadors match that search"
                : "Every upcoming ambassador is certified and ready!"
          }
          body={
            roster.rows.length === 0
              ? "As soon as BAs are booked onto shifts for this brand, their certification & credential readiness appears here."
              : "Clear your search or switch to All upcoming to view every certified BA."
          }
        />
      ) : (
        <div className="spark-card overflow-x-auto">
          <table className="w-full text-xs sm:text-sm border-collapse min-w-[680px]">
            <thead>
              <tr
                className="text-[11px] uppercase tracking-wider"
                style={{
                  color: "var(--spark-text-meta)",
                  borderBottom: "1px solid var(--spark-border)",
                }}
              >
                <th
                  className="text-left px-4 py-3 font-semibold"
                  aria-sort={
                    sort.key === "name"
                      ? sort.dir === "asc"
                        ? "ascending"
                        : "descending"
                      : "none"
                  }
                >
                  <button
                    type="button"
                    onClick={() => toggleSort("name")}
                    className="inline-flex items-center gap-1 cursor-pointer bg-transparent border-0 p-0 uppercase tracking-wider font-semibold"
                    style={{ color: "inherit" }}
                  >
                    Ambassador
                    {sort.key === "name" ? (
                      sort.dir === "asc" ? (
                        <ArrowUp size={12} strokeWidth={2.2} aria-hidden="true" />
                      ) : (
                        <ArrowDown size={12} strokeWidth={2.2} aria-hidden="true" />
                      )
                    ) : null}
                  </button>
                </th>
                <th
                  className="text-left px-3 py-3 font-semibold"
                  aria-sort={
                    sort.key === "status"
                      ? sort.dir === "asc"
                        ? "ascending"
                        : "descending"
                      : "none"
                  }
                >
                  <button
                    type="button"
                    onClick={() => toggleSort("status")}
                    className="inline-flex items-center gap-1 cursor-pointer bg-transparent border-0 p-0 uppercase tracking-wider font-semibold"
                    style={{ color: "inherit" }}
                  >
                    Readiness
                    {sort.key === "status" ? (
                      sort.dir === "asc" ? (
                        <ArrowUp size={12} strokeWidth={2.2} aria-hidden="true" />
                      ) : (
                        <ArrowDown size={12} strokeWidth={2.2} aria-hidden="true" />
                      )
                    ) : null}
                  </button>
                </th>
                <th
                  className="text-left px-3 py-3 font-semibold"
                  aria-sort={
                    sort.key === "nextShiftDate"
                      ? sort.dir === "asc"
                        ? "ascending"
                        : "descending"
                      : "none"
                  }
                >
                  <button
                    type="button"
                    onClick={() => toggleSort("nextShiftDate")}
                    className="inline-flex items-center gap-1 cursor-pointer bg-transparent border-0 p-0 uppercase tracking-wider font-semibold"
                    style={{ color: "inherit" }}
                  >
                    Next shift
                    {sort.key === "nextShiftDate" ? (
                      sort.dir === "asc" ? (
                        <ArrowUp size={12} strokeWidth={2.2} aria-hidden="true" />
                      ) : (
                        <ArrowDown size={12} strokeWidth={2.2} aria-hidden="true" />
                      )
                    ) : null}
                  </button>
                </th>
                <th
                  className="text-right px-3 py-3 font-semibold"
                  aria-sort={
                    sort.key === "upcomingShiftCount"
                      ? sort.dir === "asc"
                        ? "ascending"
                        : "descending"
                      : "none"
                  }
                >
                  <button
                    type="button"
                    onClick={() => toggleSort("upcomingShiftCount")}
                    className="inline-flex items-center gap-1 cursor-pointer bg-transparent border-0 p-0 uppercase tracking-wider font-semibold"
                    style={{ color: "inherit" }}
                  >
                    Shifts
                    {sort.key === "upcomingShiftCount" ? (
                      sort.dir === "asc" ? (
                        <ArrowUp size={12} strokeWidth={2.2} aria-hidden="true" />
                      ) : (
                        <ArrowDown size={12} strokeWidth={2.2} aria-hidden="true" />
                      )
                    ) : null}
                  </button>
                </th>
                {isAdmin ? (
                  <th className="text-right px-4 py-3 font-semibold">Actions</th>
                ) : null}
              </tr>
            </thead>
            <tbody>
              {visibleRows.map((row, idx) => {
                const pill = statusPill(row.status);
                return (
                  <tr
                    key={row.ambassadorId}
                    style={idx > 0 ? { borderTop: "1px solid var(--spark-border)" } : undefined}
                  >
                    <td className="px-4 py-3 align-top">
                      <p className="text-sm font-semibold m-0">{row.name}</p>
                      {isAdmin && (row.email || row.phone) ? (
                        <p className="text-xs m-0 mt-0.5" style={{ color: "var(--spark-text-meta)" }}>
                          {[row.email, row.phone].filter(Boolean).join(" · ")}
                        </p>
                      ) : null}
                    </td>
                    <td className="px-3 py-3 align-top">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className={pill.className}>
                          {row.certified ? (
                            <CheckCircle2 size={11} />
                          ) : (
                            <AlertTriangle size={11} />
                          )}
                          {pill.label}
                        </span>
                        {row.missingCredentialLabels.map((lbl) => (
                          <span key={lbl} className="chip chip-sm chip-orange">
                            <ShieldAlert size={11} /> Missing: {lbl}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="px-3 py-3 align-top">
                      <p className="text-xs font-medium tab-num m-0">
                        {row.nextShiftDate || "TBD"}
                      </p>
                      <p className="text-xs m-0 mt-0.5" style={{ color: "var(--spark-text-meta)" }}>
                        {row.nextShiftVenue || "Shift"}
                      </p>
                    </td>
                    <td className="px-3 py-3 text-right tab-num font-semibold align-top">
                      {row.upcomingShiftCount}
                    </td>
                    {isAdmin ? (
                      <td className="px-4 py-3 text-right align-top">
                        <div className="inline-flex items-center justify-end gap-2">
                          {!row.certified || row.missingCredentials.length > 0 ? (
                            <SparkGhostButton
                              disabled={
                                nudgingId === row.ambassadorId ||
                                bulkNudging ||
                                (!row.canNudgeEmail && !row.canNudgeSms)
                              }
                              onClick={() => handleNudge(row.ambassadorId, row.name)}
                            >
                              <Mail size={13} />
                              {nudgingId === row.ambassadorId
                                ? "Sending…"
                                : "Send training link"}
                            </SparkGhostButton>
                          ) : null}
                          {row.certificationId ? (
                            <SparkGhostButton
                              disabled={revoking}
                              onClick={() =>
                                setRevokingRow({
                                  certificationId: row.certificationId as string,
                                  name: row.name,
                                })
                              }
                            >
                              <RotateCcw size={12} />
                              Revoke cert
                            </SparkGhostButton>
                          ) : null}
                        </div>
                      </td>
                    ) : null}
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr
                className="font-semibold text-xs"
                style={{
                  borderTop: "1.5px solid var(--spark-border)",
                  background: "var(--spark-surface-2)",
                }}
              >
                <td colSpan={3} className="px-4 py-2.5">
                  Showing {visibleRows.length} ambassador{visibleRows.length === 1 ? "" : "s"} ·{" "}
                  {visibleRows.filter((r) => r.certified).length} certified
                </td>
                <td className="px-3 py-2.5 text-right tab-num">{totalShiftsShown}</td>
                {isAdmin ? <td className="px-4 py-2.5" /> : null}
              </tr>
            </tfoot>
          </table>
        </div>
      )}
      {revokingRow ? (
        <Suspense fallback={null}>
          <LazySparkConfirm
            title={`Revoke ${revokingRow.name}'s certification?`}
            body="They will need to retake this brand's training quiz before working upcoming shifts."
            confirmLabel="Revoke certification"
            tone="danger"
            busy={revoking}
            onConfirm={confirmRevoke}
            onCancel={() => setRevokingRow(null)}
          />
        </Suspense>
      ) : null}
      {confirmBulkNudge ? (
        <Suspense fallback={null}>
          <LazySparkConfirm
            kicker="Batch readiness nudge"
            title={`Send training links to ${nudgeableUncertified.length} ambassador${nudgeableUncertified.length === 1 ? "" : "s"}?`}
            body="Sends the Brand Hub training link via email or SMS to each uncertified or missing-credential ambassador in the current filtered view."
            confirmLabel={`Nudge ${nudgeableUncertified.length} BA${nudgeableUncertified.length === 1 ? "" : "s"}`}
            busy={bulkNudging}
            onConfirm={() => void runBulkReadinessNudge()}
            onCancel={() => setConfirmBulkNudge(false)}
          />
        </Suspense>
      ) : null}
    </div>
  );
};

export default ReadinessRosterTab;
