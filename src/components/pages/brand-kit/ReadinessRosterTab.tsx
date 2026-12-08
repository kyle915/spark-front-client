import React, { useState } from "react";
import { useLazyLoadQuery, useMutation } from "react-relay/hooks";
import { CheckCircle2, Mail, ShieldAlert, AlertTriangle, RotateCcw } from "lucide-react";
import SparkGhostButton from "@/shared/SparkGhostButton";
import SparkEmptyState from "@/shared/SparkEmptyState";
import SparkConfirm from "@/shared/SparkConfirm";
import useSparkRole from "@/hooks/useSparkRole";
import { useAlertStore } from "@/store/alertStore";
import { BrandReadinessRosterQuery } from "@/api/queries/BrandTrainingStudioQueries";
import type { BrandTrainingStudioQueriesRosterQuery as RosterQueryType } from "@api/queries/__generated__/BrandTrainingStudioQueriesRosterQuery.graphql";
import { NudgeUncertifiedBaMutation } from "@/api/mutations/BrandTrainingStudioMutations";
import type { BrandTrainingStudioMutationsNudgeBaMutation as NudgeType } from "@api/mutations/__generated__/BrandTrainingStudioMutationsNudgeBaMutation.graphql";
import { RevokeBrandCertificationMutation } from "@/api/mutations/ComplianceDocumentsMutations";
import type { ComplianceDocumentsMutationsRevokeCertMutation as RevokeCertType } from "@api/mutations/__generated__/ComplianceDocumentsMutationsRevokeCertMutation.graphql";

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

export const ReadinessRosterTab: React.FC<{ tenantId: string }> = ({ tenantId }) => {
  const { isAdmin } = useSparkRole();
  const showAlert = useAlertStore((s) => s.showAlert);
  const [daysAhead, setDaysAhead] = useState(30);
  const [filter, setFilter] = useState<"all" | "action">("all");
  const [nudgingId, setNudgingId] = useState<string | null>(null);
  const [fetchKey, setFetchKey] = useState(0);
  const [revokingRow, setRevokingRow] = useState<{
    certificationId: string;
    name: string;
  } | null>(null);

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

  const visibleRows =
    filter === "action"
      ? roster.rows.filter(
          (r) => !r.certified || r.missingCredentials.length > 0,
        )
      : roster.rows;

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

  return (
    <div className="space-y-5">
      {/* KPI summary strip */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        {[
          { label: "Upcoming BAs", value: roster.totalUpcomingBas },
          { label: "Certified", value: roster.certifiedBas },
          { label: "Re-cert needed", value: roster.needsRecertBas },
          { label: "Uncertified", value: roster.uncertifiedBas },
          { label: "Missing creds", value: roster.missingCredBas },
        ].map((kpi) => (
          <div key={kpi.label} className="spark-card p-4">
            <div className="text-[11px] uppercase tracking-wide" style={{ color: "var(--spark-text-meta)" }}>
              {kpi.label}
            </div>
            <div className="text-2xl font-bold mt-1 tab-num">{kpi.value}</div>
          </div>
        ))}
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setFilter("all")}
            className={`chip chip-sm cursor-pointer ${filter === "all" ? "chip-lime" : "chip-muted"}`}
          >
            All upcoming ({roster.rows.length})
          </button>
          <button
            type="button"
            onClick={() => setFilter("action")}
            className={`chip chip-sm cursor-pointer ${filter === "action" ? "chip-orange" : "chip-muted"}`}
          >
            Needs action ({roster.rows.filter((r) => !r.certified || r.missingCredentials.length > 0).length})
          </button>
        </div>
        <div className="flex items-center gap-2 text-xs">
          <span style={{ color: "var(--spark-text-meta)" }}>Window:</span>
          {[14, 30, 60].map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => setDaysAhead(d)}
              className={`chip chip-sm cursor-pointer ${daysAhead === d ? "chip-lime" : "chip-muted"}`}
            >
              Next {d}d
            </button>
          ))}
        </div>
      </div>

      {visibleRows.length === 0 ? (
        <SparkEmptyState
          title={
            roster.rows.length === 0
              ? `No booked ambassadors in the next ${daysAhead} days`
              : "Every upcoming ambassador is certified and ready!"
          }
          body={
            roster.rows.length === 0
              ? "As soon as BAs are booked onto shifts for this brand, their certification & credential readiness appears here."
              : "Switch to All upcoming to view every certified BA."
          }
        />
      ) : (
        <div className="spark-card divide-y" style={{ borderColor: "var(--spark-border)" }}>
          {visibleRows.map((row) => {
            const pill = statusPill(row.status);
            return (
              <div
                key={row.ambassadorId}
                className="p-4 flex flex-wrap items-center justify-between gap-4"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-semibold">{row.name}</span>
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
                  <p className="text-xs" style={{ color: "var(--spark-text-meta)" }}>
                    Next shift: {row.nextShiftDate || "TBD"} · {row.nextShiftVenue || "Shift"}
                    {row.upcomingShiftCount > 1
                      ? ` (+${row.upcomingShiftCount - 1} more)`
                      : ""}
                    {isAdmin && (row.email || row.phone)
                      ? ` · ${[row.email, row.phone].filter(Boolean).join(" · ")}`
                      : ""}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {isAdmin && (!row.certified || row.missingCredentials.length > 0) ? (
                    <SparkGhostButton
                      disabled={
                        nudgingId === row.ambassadorId ||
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
                  {isAdmin && row.certificationId ? (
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
              </div>
            );
          })}
        </div>
      )}
      {revokingRow ? (
        <SparkConfirm
          title={`Revoke ${revokingRow.name}'s certification?`}
          body="They will need to retake this brand's training quiz before working upcoming shifts."
          confirmLabel="Revoke certification"
          tone="danger"
          busy={revoking}
          onConfirm={confirmRevoke}
          onCancel={() => setRevokingRow(null)}
        />
      ) : null}
    </div>
  );
};

export default ReadinessRosterTab;
