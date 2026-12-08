import React, { useMemo, useState } from "react";
import { useLazyLoadQuery, useMutation } from "react-relay/hooks";
import { CheckCircle2, Clock, Inbox, Send } from "lucide-react";
import SparkEmptyState from "@/shared/SparkEmptyState";
import { useAlertStore } from "@/store/alertStore";
import {
  SupportTicketsQueueQuery,
  TenantSupportTicketsQuery,
} from "@/api/queries/SupportTicketsQueries";
import type { SupportTicketsQueriesTenantQuery as TenantTicketsType } from "@api/queries/__generated__/SupportTicketsQueriesTenantQuery.graphql";
import type { SupportTicketsQueriesQueueQuery as QueueType } from "@api/queries/__generated__/SupportTicketsQueriesQueueQuery.graphql";
import { UpdateSupportTicketStatusMutation } from "@/api/mutations/SupportTicketsMutations";
import type { SupportTicketsMutationsUpdateStatusMutation as UpdateStatusType } from "@api/mutations/__generated__/SupportTicketsMutationsUpdateStatusMutation.graphql";

function ticketStatusBadge(status: string): { label: string; className: string } {
  switch (status) {
    case "resolved":
      return { label: "Resolved", className: "chip chip-sm chip-lime" };
    case "in_progress":
      return { label: "In progress", className: "chip chip-sm chip-sky" };
    case "closed":
      return { label: "Closed", className: "chip chip-sm chip-muted" };
    default:
      return { label: "Open", className: "chip chip-sm chip-orange" };
  }
}

export const RecentTenantTicketsPanel: React.FC<{
  tenantId: string;
  refreshKey: number;
}> = ({ tenantId, refreshKey }) => {
  const data = useLazyLoadQuery<TenantTicketsType>(
    TenantSupportTicketsQuery,
    { tenantId },
    {
      fetchPolicy: refreshKey === 0 ? "store-and-network" : "network-only",
      fetchKey: refreshKey,
    },
  );
  const tickets = data.tenantSupportTickets;
  if (tickets.length === 0) return null;

  return (
    <div className="spark-card p-5 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <p
          className="mono text-[10px] inline-flex items-center gap-1.5"
          style={{ letterSpacing: "0.16em", color: "var(--spark-text-meta)" }}
        >
          <Clock size={11} /> YOUR RECENT TICKETS · {tickets.length}
        </p>
      </div>
      <div className="divide-y" style={{ borderColor: "var(--spark-border)" }}>
        {tickets.slice(0, 10).map((t) => {
          const badge = ticketStatusBadge(t.status);
          return (
            <div key={t.id} className="py-3 first:pt-0 last:pb-0 space-y-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-sm">{t.subject}</span>
                <div className="flex items-center gap-2">
                  <span className="chip chip-sm chip-muted">{t.category}</span>
                  <span className={badge.className}>{badge.label}</span>
                </div>
              </div>
              <p
                className="text-xs m-0 line-clamp-2"
                style={{ color: "var(--spark-text-secondary)" }}
              >
                {t.body}
              </p>
              <p className="text-[11px] m-0" style={{ color: "var(--spark-text-meta)" }}>
                Submitted {new Date(String(t.createdAt)).toLocaleDateString()}
              </p>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export const AdminSupportQueuePanel: React.FC = () => {
  const showAlert = useAlertStore((s) => s.showAlert);
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [fetchKey, setFetchKey] = useState(0);
  const [replyOpenId, setReplyOpenId] = useState<string | null>(null);
  const [replyDraft, setReplyDraft] = useState("");
  const [nextStatusDraft, setNextStatusDraft] = useState<string>("resolved");

  const data = useLazyLoadQuery<QueueType>(
    SupportTicketsQueueQuery,
    {
      status: statusFilter === "all" ? null : statusFilter,
      category: categoryFilter === "all" ? null : categoryFilter,
      tenantId: null,
      limit: 100,
    },
    {
      fetchPolicy: fetchKey === 0 ? "store-and-network" : "network-only",
      fetchKey,
    },
  );
  const [commitUpdate, updating] = useMutation<UpdateStatusType>(
    UpdateSupportTicketStatusMutation,
  );

  const tickets = data.supportTicketsQueue;
  const openCount = useMemo(
    () =>
      tickets.filter((t) => t.status === "open" || t.status === "in_progress")
        .length,
    [tickets],
  );

  const submitUpdate = (ticketId: string, status: string, replyMessage?: string) => {
    commitUpdate({
      variables: {
        input: {
          ticketId,
          status,
          replyMessage: replyMessage?.trim() || null,
        },
      },
      onCompleted: (res) => {
        const out = res.updateSupportTicketStatus;
        if (!out?.success) {
          showAlert(out?.message || "Could not update ticket.", "error");
          return;
        }
        setReplyOpenId(null);
        setReplyDraft("");
        setFetchKey((k) => k + 1);
        showAlert(out.message || "Support ticket updated.", "success");
      },
      onError: (err) => showAlert(err.message, "error"),
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: "all", label: "All tickets" },
            { id: "open", label: "Open" },
            { id: "in_progress", label: "In progress" },
            { id: "resolved", label: "Resolved" },
            { id: "closed", label: "Closed" },
          ].map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setStatusFilter(f.id)}
              className={`chip chip-sm cursor-pointer ${
                statusFilter === f.id ? "chip-lime" : "chip-muted"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 text-xs">
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            aria-label="Filter support tickets by category"
            className="rounded-lg px-2.5 py-1.5 text-xs"
            style={{
              background: "var(--spark-bg)",
              border: "1px solid var(--spark-border)",
              color: "var(--spark-text)",
            }}
          >
            <option value="all">All categories</option>
            <option value="question">General question</option>
            <option value="bug">Bug</option>
            <option value="billing">Billing / payroll</option>
            <option value="other">Other</option>
          </select>
          <span className="chip chip-sm chip-muted tab-num">
            <Inbox size={11} /> {openCount} active
          </span>
        </div>
      </div>

      {tickets.length === 0 ? (
        <SparkEmptyState
          title="Support queue is clear"
          body="No support tickets match the selected status and category."
        />
      ) : (
        <div className="space-y-3">
          {tickets.map((t) => {
            const badge = ticketStatusBadge(t.status);
            const isReplying = replyOpenId === t.id;
            const submitterName =
              `${t.createdBy?.firstName ?? ""} ${t.createdBy?.lastName ?? ""}`.trim() ||
              t.createdBy?.email ||
              "User";
            return (
              <div
                key={t.id}
                className="spark-card p-4 space-y-3"
                style={{ border: "1px solid var(--spark-border)" }}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-bold text-sm">{t.subject}</span>
                      <span className={badge.className}>{badge.label}</span>
                      <span className="chip chip-sm chip-muted">{t.category}</span>
                      {t.tenant?.name ? (
                        <span className="chip chip-sm chip-sky">{t.tenant.name}</span>
                      ) : null}
                    </div>
                    <p className="text-xs m-0" style={{ color: "var(--spark-text-meta)" }}>
                      From {submitterName}
                      {t.createdBy?.email ? ` (${t.createdBy.email})` : ""} ·{" "}
                      {new Date(String(t.createdAt)).toLocaleString()}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <select
                      value={t.status}
                      disabled={updating}
                      onChange={(e) => submitUpdate(t.id, e.target.value)}
                      aria-label={`Change status for ${t.subject}`}
                      className="rounded-lg px-2 py-1 text-xs"
                      style={{
                        background: "var(--spark-bg)",
                        border: "1px solid var(--spark-border)",
                        color: "var(--spark-text)",
                      }}
                    >
                      <option value="open">Open</option>
                      <option value="in_progress">In progress</option>
                      <option value="resolved">Resolved</option>
                      <option value="closed">Closed</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => {
                        setReplyOpenId(isReplying ? null : t.id);
                        setReplyDraft("");
                        setNextStatusDraft(
                          t.status === "open" ? "in_progress" : "resolved",
                        );
                      }}
                      className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold cursor-pointer"
                      style={{
                        background: "var(--spark-surface-2)",
                        border: "1px solid var(--spark-border)",
                        color: "var(--spark-text)",
                      }}
                    >
                      <Send size={11} /> Reply &amp; Email
                    </button>
                  </div>
                </div>

                <p
                  className="text-sm m-0 whitespace-pre-wrap"
                  style={{ color: "var(--spark-text-secondary)" }}
                >
                  {t.body}
                </p>

                {isReplying ? (
                  <div
                    className="rounded-xl p-3 space-y-2.5"
                    style={{
                      background: "var(--spark-surface-2)",
                      border: "1px solid var(--spark-border)",
                    }}
                  >
                    <textarea
                      rows={3}
                      value={replyDraft}
                      onChange={(e) => setReplyDraft(e.target.value)}
                      placeholder="Write a reply to email directly to the ticket submitter…"
                      className="w-full rounded-lg px-3 py-2 text-xs resize-y"
                      style={{
                        background: "var(--spark-bg)",
                        border: "1px solid var(--spark-border)",
                        color: "var(--spark-text)",
                      }}
                    />
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <label className="inline-flex items-center gap-2">
                        <span style={{ color: "var(--spark-text-meta)" }}>
                          Set status:
                        </span>
                        <select
                          value={nextStatusDraft}
                          onChange={(e) => setNextStatusDraft(e.target.value)}
                          className="rounded-lg px-2 py-1 text-xs"
                          style={{
                            background: "var(--spark-bg)",
                            border: "1px solid var(--spark-border)",
                            color: "var(--spark-text)",
                          }}
                        >
                          <option value="in_progress">In progress</option>
                          <option value="resolved">Resolved</option>
                          <option value="closed">Closed</option>
                        </select>
                      </label>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setReplyOpenId(null)}
                          className="px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
                          style={{
                            border: "1px solid var(--spark-border)",
                            color: "var(--spark-text-secondary)",
                            background: "transparent",
                          }}
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={updating || !replyDraft.trim()}
                          onClick={() =>
                            submitUpdate(t.id, nextStatusDraft, replyDraft)
                          }
                          className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50"
                          style={{
                            background: "var(--spark-lime)",
                            color: "var(--spark-on-accent)",
                          }}
                        >
                          <CheckCircle2 size={12} />
                          {updating ? "Sending…" : "Send reply & update"}
                        </button>
                      </div>
                    </div>
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
