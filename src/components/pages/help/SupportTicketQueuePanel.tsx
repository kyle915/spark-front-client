import React, { useMemo, useState } from "react";
import { useLazyLoadQuery, useMutation } from "react-relay/hooks";
import { CheckCircle2, Clock, Inbox, Search, Send } from "lucide-react";
import { LeafTabs, type LeafTabOption } from "@/motion/LeafTabs";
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

type QueueStatusTab = "all" | "open" | "in_progress" | "resolved";

const QUEUE_STATUS_TABS: readonly LeafTabOption<QueueStatusTab>[] = [
  { key: "all", label: "All" },
  { key: "open", label: "Open" },
  { key: "in_progress", label: "In progress" },
  { key: "resolved", label: "Resolved" },
];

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
  const [searchQuery, setSearchQuery] = useState("");
  const data = useLazyLoadQuery<TenantTicketsType>(
    TenantSupportTicketsQuery,
    { tenantId },
    {
      fetchPolicy: refreshKey === 0 ? "store-and-network" : "network-only",
      fetchKey: refreshKey,
    },
  );
  const tickets = data.tenantSupportTickets;
  const filteredTickets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return tickets;
    return tickets.filter((t) =>
      [t.subject, t.body, t.category, t.status]
        .join(" ")
        .toLowerCase()
        .includes(q),
    );
  }, [searchQuery, tickets]);

  if (tickets.length === 0) return null;

  return (
    <div className="spark-card p-5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <h3
          className="text-xs font-semibold inline-flex items-center gap-1.5 m-0"
          style={{ color: "var(--spark-text-secondary)" }}
        >
          <Clock size={13} strokeWidth={1.75} style={{ color: "var(--spark-text-meta)" }} />
          <span>Your recent tickets</span>
          <span className="tab-num" style={{ color: "var(--spark-text-meta)" }}>
            ({tickets.length})
          </span>
        </h3>

        {tickets.length > 3 ? (
          <label className="relative flex items-center">
            <Search
              size={13}
              strokeWidth={1.75}
              className="absolute left-2.5 pointer-events-none"
              style={{ color: "var(--spark-text-meta)" }}
            />
            <input
              type="search"
              data-testid="recent-tickets-search-input"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search your tickets…"
              aria-label="Search your recent tickets"
              className="spark-input rounded-lg pl-8 pr-3 py-1 text-xs w-52"
            />
          </label>
        ) : null}
      </div>

      {filteredTickets.length === 0 ? (
        <div className="py-4 text-center space-y-2">
          <p className="text-xs m-0" style={{ color: "var(--spark-text-meta)" }}>
            No tickets match &ldquo;{searchQuery.trim()}&rdquo;.
          </p>
          <button
            type="button"
            onClick={() => setSearchQuery("")}
            className="spark-btn-ghost !px-3 !py-1 !text-xs"
          >
            Clear search
          </button>
        </div>
      ) : (
        <div className="divide-y" style={{ borderColor: "var(--spark-border)" }}>
          {filteredTickets.slice(0, 10).map((t) => {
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
                <p className="text-xs m-0" style={{ color: "var(--spark-text-meta)" }}>
                  Submitted {new Date(String(t.createdAt)).toLocaleDateString()}
                </p>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export const AdminSupportQueuePanel: React.FC = () => {
  const showAlert = useAlertStore((s) => s.showAlert);
  const [statusFilter, setStatusFilter] = useState<QueueStatusTab>("all");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState("");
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

  const filteredTickets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return tickets;
    return tickets.filter((t) => {
      const submitter = [
        t.createdBy?.firstName ?? "",
        t.createdBy?.lastName ?? "",
        t.createdBy?.email ?? "",
      ].join(" ");
      return [
        t.subject,
        t.body,
        t.tenant?.name ?? "",
        submitter,
        t.category,
      ]
        .join(" ")
        .toLowerCase()
        .includes(q);
    });
  }, [searchQuery, tickets]);

  const openCount = useMemo(
    () =>
      filteredTickets.filter(
        (t) => t.status === "open" || t.status === "in_progress",
      ).length,
    [filteredTickets],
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
        <LeafTabs
          size="sm"
          ariaLabel="Filter support queue by status"
          options={QUEUE_STATUS_TABS}
          value={statusFilter}
          onChange={setStatusFilter}
        />

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <label className="relative flex items-center">
            <Search
              size={13}
              strokeWidth={1.75}
              className="absolute left-2.5 pointer-events-none"
              style={{ color: "var(--spark-text-meta)" }}
            />
            <input
              type="search"
              data-testid="support-queue-search-input"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search subject, brand, submitter…"
              aria-label="Search support queue"
              className="spark-input rounded-lg pl-8 pr-3 py-1.5 text-xs w-56"
            />
          </label>
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            aria-label="Filter support tickets by category"
            className="spark-input rounded-lg px-2.5 py-1.5 text-xs"
          >
            <option value="all">All categories</option>
            <option value="question">Question</option>
            <option value="bug">Bug</option>
            <option value="billing">Billing</option>
            <option value="other">Other</option>
          </select>
          <span className="chip chip-sm chip-muted tab-num">
            <Inbox size={11} strokeWidth={1.75} /> {openCount} active
          </span>
        </div>
      </div>

      {filteredTickets.length === 0 ? (
        <div className="space-y-2">
          <SparkEmptyState
            title={
              searchQuery.trim()
                ? "No matching support tickets"
                : "Support queue is clear"
            }
            body={
              searchQuery.trim()
                ? `No support tickets matched "${searchQuery.trim()}".`
                : "No support tickets match the selected status and category."
            }
          />
          {searchQuery.trim() ? (
            <div className="flex justify-center">
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className="spark-btn-ghost !px-3 !py-1.5 !text-xs"
              >
                Clear search
              </button>
            </div>
          ) : null}
        </div>
      ) : (
        <div className="space-y-3">
          {filteredTickets.map((t) => {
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
                      className="spark-input rounded-lg px-2 py-1 text-xs"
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
                      className="spark-btn-ghost !px-2.5 !py-1 !text-xs font-semibold"
                    >
                      <Send size={12} strokeWidth={1.75} /> Reply &amp; Email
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
                      className="spark-input w-full rounded-lg px-3 py-2 text-xs resize-y"
                    />
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <label className="inline-flex items-center gap-2">
                        <span style={{ color: "var(--spark-text-meta)" }}>
                          Set status:
                        </span>
                        <select
                          value={nextStatusDraft}
                          onChange={(e) => setNextStatusDraft(e.target.value)}
                          className="spark-input rounded-lg px-2 py-1 text-xs"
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
                          className="spark-btn-ghost !px-3 !py-1.5 !text-xs font-semibold"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={updating || !replyDraft.trim()}
                          onClick={() =>
                            submitUpdate(t.id, nextStatusDraft, replyDraft)
                          }
                          className="spark-btn-primary !px-3.5 !py-1.5 !text-xs"
                        >
                          <CheckCircle2 size={12} strokeWidth={1.75} />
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
