import React, { useMemo, useState } from "react";
import { useLazyLoadQuery, useMutation } from "react-relay/hooks";
import {
  Briefcase,
  Check,
  Copy,
  Link2,
  Mail,
  Unlink,
} from "lucide-react";
import SparkConfirm from "@/shared/SparkConfirm";
import SparkEmptyState from "@/shared/SparkEmptyState";
import { useAlertStore } from "@/store/alertStore";
import { SalesAssistWorkspaceQuery } from "@/api/queries/SalesAssistQueries";
import type { SalesAssistQueriesWorkspaceQuery as SalesAssistQueryType } from "@api/queries/__generated__/SalesAssistQueriesWorkspaceQuery.graphql";
import {
  LinkTenantToCloseMutation,
  UnlinkTenantFromCloseMutation,
} from "@/api/mutations/SalesAssistMutations";
import type { SalesAssistMutationsLinkTenantMutation as LinkMutationType } from "@api/mutations/__generated__/SalesAssistMutationsLinkTenantMutation.graphql";
import type { SalesAssistMutationsUnlinkTenantMutation as UnlinkMutationType } from "@api/mutations/__generated__/SalesAssistMutationsUnlinkTenantMutation.graphql";

const FIELD_STYLE: React.CSSProperties = {
  background: "var(--spark-bg)",
  border: "1px solid var(--spark-border)",
  color: "var(--spark-text)",
};

function draftStatusChip(status: string): string {
  if (status === "pushed" || status === "sent") return "chip chip-sm chip-lime";
  if (status === "drafted" || status === "ready") return "chip chip-sm chip-sky";
  if (status === "failed") return "chip chip-sm chip-orange";
  return "chip chip-sm chip-muted";
}

export const CloseSalesAssistCard: React.FC<{
  tenantId: string;
  brandName?: string;
}> = ({ tenantId, brandName }) => {
  const showAlert = useAlertStore((s) => s.showAlert);
  const [fetchKey, setFetchKey] = useState(0);
  const [editing, setEditing] = useState(false);
  const [closeLeadId, setCloseLeadId] = useState("");
  const [closeOpportunityId, setCloseOpportunityId] = useState("");
  const [renewalDate, setRenewalDate] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [confirmUnlink, setConfirmUnlink] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const data = useLazyLoadQuery<SalesAssistQueryType>(
    SalesAssistWorkspaceQuery,
    { kind: null, first: 50 },
    {
      fetchPolicy: fetchKey === 0 ? "store-and-network" : "network-only",
      fetchKey,
    },
  );

  const [commitLink, linking] = useMutation<LinkMutationType>(
    LinkTenantToCloseMutation,
  );
  const [commitUnlink, unlinking] = useMutation<UnlinkMutationType>(
    UnlinkTenantFromCloseMutation,
  );

  const link = useMemo(
    () =>
      data.salesAssistLinks.find(
        (l) => String(l.tenantId) === String(tenantId),
      ) ?? null,
    [data.salesAssistLinks, tenantId],
  );

  const brandDrafts = useMemo(() => {
    const normBrand = (brandName ?? link?.tenantName ?? "").trim().toLowerCase();
    const leadId = link?.closeLeadId ?? "";
    return data.salesAssistDrafts.filter((d) => {
      if (leadId && d.closeLeadId === leadId) return true;
      if (normBrand && (d.tenantName ?? "").trim().toLowerCase() === normBrand) {
        return true;
      }
      return false;
    });
  }, [data.salesAssistDrafts, brandName, link]);

  const openEditor = () => {
    setCloseLeadId(link?.closeLeadId ?? "");
    setCloseOpportunityId(link?.closeOpportunityId ?? "");
    setRenewalDate(link?.renewalDate ?? "");
    setContactEmail(link?.contactEmail ?? "");
    setEditing(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!closeLeadId.trim()) return;
    commitLink({
      variables: {
        tenantId,
        closeLeadId: closeLeadId.trim(),
        closeOpportunityId: closeOpportunityId.trim() || null,
        renewalDate: renewalDate.trim() || null,
        contactEmail: contactEmail.trim() || null,
      },
      onCompleted: (res) => {
        if (!res.linkTenantToClose.ok) {
          showAlert(
            res.linkTenantToClose.reason || "Could not link Close CRM lead.",
            "error",
          );
          return;
        }
        setEditing(false);
        setFetchKey((k) => k + 1);
        showAlert("Saved Close CRM link.", "success");
      },
      onError: (err) => showAlert(err.message, "error"),
    });
  };

  const handleUnlink = () => {
    commitUnlink({
      variables: { tenantId },
      onCompleted: (res) => {
        setConfirmUnlink(false);
        if (!res.unlinkTenantFromClose.ok) {
          showAlert(
            res.unlinkTenantFromClose.reason || "Could not unlink Close CRM.",
            "error",
          );
          return;
        }
        setFetchKey((k) => k + 1);
        showAlert("Unlinked from Close CRM.", "success");
      },
      onError: (err) => {
        setConfirmUnlink(false);
        showAlert(err.message, "error");
      },
    });
  };

  const copyText = async (id: string, text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      showAlert(`${label} copied.`, "success");
      window.setTimeout(() => setCopiedId(null), 1600);
    } catch {
      showAlert(`Could not copy ${label.toLowerCase()}.`, "warning");
    }
  };

  return (
    <section
      className="spark-card p-5 space-y-4"
      aria-label="Close CRM Sales Assist"
    >
      <div className="flex items-start justify-between flex-wrap gap-3">
        <div>
          <p
            className="mono text-[10px] inline-flex items-center gap-1.5"
            style={{ letterSpacing: "0.16em", color: "var(--spark-text-meta)" }}
          >
            <Briefcase size={11} /> CLOSE CRM &amp; RENEWAL ASSIST
          </p>
          <h2
            className="display text-xl font-bold mt-1"
            style={{ letterSpacing: "-0.02em" }}
          >
            Sales Assist
          </h2>
          <p className="text-xs mt-0.5" style={{ color: "var(--spark-text-meta)" }}>
            Link this brand to its Close CRM Lead ID and renewal date to power automated QBR notes and renewal email drafts.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={openEditor}
            className="px-3.5 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            style={{
              background: "var(--spark-lime)",
              color: "var(--spark-on-accent)",
            }}
          >
            <Link2 size={13} />
            {link ? "Edit Close link" : "Link Close CRM"}
          </button>
          {link ? (
            <button
              type="button"
              disabled={unlinking}
              onClick={() => setConfirmUnlink(true)}
              className="px-3 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
              style={{
                background: "transparent",
                border: "1px solid var(--spark-border)",
                color: "var(--spark-orange)",
              }}
            >
              <Unlink size={12} /> Unlink
            </button>
          ) : null}
        </div>
      </div>

      {editing ? (
        <form
          onSubmit={handleSave}
          className="rounded-xl p-4 space-y-3 text-xs"
          style={{
            background: "var(--spark-surface-2)",
            border: "1px solid var(--spark-border)",
          }}
        >
          <div className="grid sm:grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span style={{ color: "var(--spark-text-meta)" }}>
                Close Lead ID *
              </span>
              <input
                type="text"
                required
                value={closeLeadId}
                onChange={(e) => setCloseLeadId(e.target.value)}
                placeholder="lead_xxxxxxxxxxxxxxxxxxxx"
                className="w-full rounded-lg px-3 py-2 mono text-xs"
                style={FIELD_STYLE}
              />
            </label>
            <label className="block space-y-1">
              <span style={{ color: "var(--spark-text-meta)" }}>
                Close Opportunity ID (optional)
              </span>
              <input
                type="text"
                value={closeOpportunityId}
                onChange={(e) => setCloseOpportunityId(e.target.value)}
                placeholder="oppo_xxxxxxxxxxxxxxxxxxxx"
                className="w-full rounded-lg px-3 py-2 mono text-xs"
                style={FIELD_STYLE}
              />
            </label>
            <label className="block space-y-1">
              <span style={{ color: "var(--spark-text-meta)" }}>
                Contract Renewal Date
              </span>
              <input
                type="date"
                value={renewalDate}
                onChange={(e) => setRenewalDate(e.target.value)}
                className="w-full rounded-lg px-3 py-2 text-xs"
                style={FIELD_STYLE}
              />
            </label>
            <label className="block space-y-1">
              <span style={{ color: "var(--spark-text-meta)" }}>
                Primary Buyer / Contact Email
              </span>
              <input
                type="email"
                value={contactEmail}
                onChange={(e) => setContactEmail(e.target.value)}
                placeholder="buyer@brand.com"
                className="w-full rounded-lg px-3 py-2 text-xs"
                style={FIELD_STYLE}
              />
            </label>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditing(false)}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
              style={FIELD_STYLE}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={linking || !closeLeadId.trim()}
              className="px-4 py-1.5 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50"
              style={{
                background: "var(--spark-lime)",
                color: "var(--spark-on-accent)",
              }}
            >
              {linking ? "Saving…" : "Save Close link"}
            </button>
          </div>
        </form>
      ) : link ? (
        <div
          className="rounded-xl p-3.5 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs"
          style={{
            background: "var(--spark-surface-2)",
            border: "1px solid var(--spark-border)",
          }}
        >
          <span className="chip chip-sm chip-lime">Connected to Close</span>
          <span>
            Lead: <code className="mono font-semibold">{link.closeLeadId}</code>
          </span>
          {link.closeOpportunityId ? (
            <span>
              Opp: <code className="mono">{link.closeOpportunityId}</code>
            </span>
          ) : null}
          {link.renewalDate ? (
            <span>
              Renewal: <strong className="tab-num">{link.renewalDate}</strong>
            </span>
          ) : null}
          {link.contactEmail ? <span>Contact: {link.contactEmail}</span> : null}
        </div>
      ) : (
        <p className="text-xs m-0" style={{ color: "var(--spark-text-meta)" }}>
          Not linked to Close CRM yet. Click &quot;Link Close CRM&quot; to connect renewal tracking and AI follow-up drafts.
        </p>
      )}

      {brandDrafts.length > 0 ? (
        <div className="space-y-2.5">
          <p
            className="mono text-[10px] inline-flex items-center gap-1.5"
            style={{ letterSpacing: "0.14em", color: "var(--spark-text-meta)" }}
          >
            <Briefcase size={11} strokeWidth={1.65} /> RECENT AI RENEWAL &amp; QBR DRAFTS ({brandDrafts.length})
          </p>
          <div className="space-y-2">
            {brandDrafts.slice(0, 5).map((d) => (
              <div
                key={d.id}
                className="rounded-xl p-3.5 space-y-2 text-xs"
                style={{
                  background: "var(--spark-bg)",
                  border: "1px solid var(--spark-border)",
                }}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-bold">{d.emailSubject || d.kind}</span>
                    <span className={draftStatusChip(d.status)}>{d.status}</span>
                    {d.periodStart && d.periodEnd ? (
                      <span className="tab-num" style={{ color: "var(--spark-text-meta)" }}>
                        {d.periodStart} → {d.periodEnd}
                      </span>
                    ) : null}
                  </div>
                  <div className="flex items-center gap-1.5">
                    {d.emailBody ? (
                      <button
                        type="button"
                        onClick={() =>
                          void copyText(
                            `${d.id}:email`,
                            `Subject: ${d.emailSubject}\n\n${d.emailBody}`,
                            "Email draft",
                          )
                        }
                        className="spark-btn-ghost !py-1 !px-2 !text-[11px] inline-flex items-center gap-1 cursor-pointer"
                      >
                        {copiedId === `${d.id}:email` ? (
                          <Check size={11} />
                        ) : (
                          <Mail size={11} />
                        )}
                        Copy email
                      </button>
                    ) : null}
                    {d.noteText ? (
                      <button
                        type="button"
                        onClick={() =>
                          void copyText(`${d.id}:note`, d.noteText, "CRM note")
                        }
                        className="spark-btn-ghost !py-1 !px-2 !text-[11px] inline-flex items-center gap-1 cursor-pointer"
                      >
                        {copiedId === `${d.id}:note` ? (
                          <Check size={11} />
                        ) : (
                          <Copy size={11} />
                        )}
                        Copy note
                      </button>
                    ) : null}
                  </div>
                </div>
                {d.emailBody ? (
                  <p
                    className="m-0 whitespace-pre-wrap line-clamp-3"
                    style={{ color: "var(--spark-text-secondary)" }}
                  >
                    {d.emailBody}
                  </p>
                ) : d.noteText ? (
                  <p
                    className="m-0 whitespace-pre-wrap line-clamp-3"
                    style={{ color: "var(--spark-text-secondary)" }}
                  >
                    {d.noteText}
                  </p>
                ) : null}
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {confirmUnlink ? (
        <SparkConfirm
          title="Unlink Close CRM from this brand?"
          body="This stops automated Close CRM draft syncing for this brand. Existing notes in Close are untouched."
          confirmLabel="Unlink Close CRM"
          tone="danger"
          busy={unlinking}
          onConfirm={handleUnlink}
          onCancel={() => setConfirmUnlink(false)}
        />
      ) : null}
    </section>
  );
};

export const SalesAssistOverviewPanel: React.FC<{
  onOpenBrand: (tenantId: string, brandName: string) => void;
}> = ({ onOpenBrand }) => {
  const showAlert = useAlertStore((s) => s.showAlert);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const data = useLazyLoadQuery<SalesAssistQueryType>(
    SalesAssistWorkspaceQuery,
    { kind: null, first: 50 },
    { fetchPolicy: "store-and-network" },
  );

  const copyDraft = async (id: string, text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      showAlert(`${label} copied.`, "success");
      window.setTimeout(() => setCopiedId(null), 1600);
    } catch {
      showAlert("Could not copy draft.", "warning");
    }
  };

  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-bold">
            Connected Close CRM Brands ({data.salesAssistLinks.length})
          </h2>
          <p className="text-xs" style={{ color: "var(--spark-text-meta)" }}>
            Open any brand card to link or edit its Close Lead ID &amp; renewal date.
          </p>
        </div>

        {data.salesAssistLinks.length === 0 ? (
          <SparkEmptyState
            title="No brands linked to Close CRM yet"
            body="Open any brand from the Brands tab and click Link Close CRM to enable renewal tracking and AI follow-up drafts."
          />
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {data.salesAssistLinks.map((link) => (
              <button
                key={link.id}
                type="button"
                onClick={() => onOpenBrand(String(link.tenantId), link.tenantName)}
                className="spark-card hov p-4 text-left space-y-2 cursor-pointer"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-sm truncate">{link.tenantName}</span>
                  <span className="chip chip-sm chip-lime">Linked</span>
                </div>
                <p className="mono text-[11px] m-0 truncate" style={{ color: "var(--spark-text-meta)" }}>
                  {link.closeLeadId}
                </p>
                <div className="flex items-center justify-between text-xs pt-1" style={{ color: "var(--spark-text-secondary)" }}>
                  <span>
                    {link.renewalDate ? `Renewal ${link.renewalDate}` : "No renewal date"}
                  </span>
                  <span style={{ color: "var(--spark-lime)" }}>Open →</span>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="space-y-3">
        <h2 className="text-base font-bold">
          AI Renewal &amp; QBR Drafts ({data.salesAssistDrafts.length})
        </h2>
        {data.salesAssistDrafts.length === 0 ? (
          <SparkEmptyState
            title="No Sales Assist drafts yet"
            body="Once brands are linked to Close CRM, weekly recap notes and renewal drafts generated by Sales Assist appear here."
          />
        ) : (
          <div className="space-y-2.5">
            {data.salesAssistDrafts.map((d) => (
              <div
                key={d.id}
                className="spark-card p-4 space-y-2 text-xs"
                style={{ border: "1px solid var(--spark-border)" }}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-bold text-sm">
                      {d.tenantName || d.leadName || "Brand"}
                    </span>
                    <span className={draftStatusChip(d.status)}>{d.status}</span>
                    <span className="chip chip-sm chip-muted">{d.kind}</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {d.emailBody ? (
                      <button
                        type="button"
                        onClick={() =>
                          void copyDraft(
                            `${d.id}:email`,
                            `Subject: ${d.emailSubject}\n\n${d.emailBody}`,
                            "Email draft",
                          )
                        }
                        className="spark-btn-ghost !py-1 !px-2.5 !text-[11px] inline-flex items-center gap-1 cursor-pointer"
                      >
                        {copiedId === `${d.id}:email` ? <Check size={11} /> : <Mail size={11} />}
                        Copy email
                      </button>
                    ) : null}
                    {d.noteText ? (
                      <button
                        type="button"
                        onClick={() => void copyDraft(`${d.id}:note`, d.noteText, "CRM note")}
                        className="spark-btn-ghost !py-1 !px-2.5 !text-[11px] inline-flex items-center gap-1 cursor-pointer"
                      >
                        {copiedId === `${d.id}:note` ? <Check size={11} /> : <Copy size={11} />}
                        Copy note
                      </button>
                    ) : null}
                  </div>
                </div>
                {d.emailSubject ? (
                  <p className="font-semibold m-0">{d.emailSubject}</p>
                ) : null}
                {d.emailBody || d.noteText ? (
                  <p
                    className="m-0 whitespace-pre-wrap line-clamp-3"
                    style={{ color: "var(--spark-text-secondary)" }}
                  >
                    {d.emailBody || d.noteText}
                  </p>
                ) : null}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default CloseSalesAssistCard;
