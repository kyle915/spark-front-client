import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router";
import { useLazyLoadQuery, useMutation } from "react-relay/hooks";
import { CheckCircle2, Clock, Download, Mail, MessageSquare, RotateCcw, XCircle } from "lucide-react";
import { useAllConnectionPages } from "@/hooks/useAllConnectionPages";
import { RequestsQuery } from "@/api/queries/RequestsQuery";
import type { RequestsQuery as RequestsQueryType } from "@api/queries/__generated__/RequestsQuery.graphql";
import { InboxClientFeedbackQuery } from "@/api/queries/InboxClientFeedbackQuery";
import type { InboxClientFeedbackQuery as InboxClientFeedbackQueryType } from "@api/queries/__generated__/InboxClientFeedbackQuery.graphql";
import { ResolveRecapClientFeedbackMutation } from "@/api/mutations/ResolveRecapClientFeedbackMutation";
import type { ResolveRecapClientFeedbackMutation as ResolveRecapClientFeedbackMutationType } from "@api/mutations/__generated__/ResolveRecapClientFeedbackMutation.graphql";
import { useAuthStore } from "@/store/authStore";
import { useAlertStore } from "@/store/alertStore";
import { useStoreSheetStore } from "@/store/storeSheetStore";
import {
  matchesTerritoryScope,
  territoryFilterArgs,
  type ActiveTerritoryScope,
} from "@/store/territoryStore";
import useSparkRole from "@/hooks/useSparkRole";
import SparkEmptyState from "@/shared/SparkEmptyState";
import RecapPhotoImg from "@/recap/RecapPhotoImg";
import { escapeCsvCell } from "@/lib/sparkChart";
import { downloadCsvFile } from "@/public/pitch/pitchCsvExport";
import { formatEventDate } from "@/utils/eventLabel";
import { recapFileUrl } from "@/utils/recapFileUrl";
import { thumbUrl } from "@/utils/thumb";
import {
  buildAlertReadKey,
  isAlertUnread,
  loadAlertReadState,
  markAlertKeysRead,
  markAllAlertsReadForTenant,
  parseAlertUtcMs,
  subscribeAlertsReadChanged,
  type AlertNotifKind,
} from "@/components/pages/alerts/alertsReadSync";
import {
  filterClientFeedbackItems,
  type ClientFeedbackFilter,
} from "./inboxListFilters";

type ActivityRequestNode = NonNullable<
  NonNullable<RequestsQueryType["response"]["requests"]["edges"][number]>["node"]
>;

export type ActivityFeedRow = {
  key: string;
  id: string;
  uuid: string;
  kind: AlertNotifKind;
  title: string;
  venue: string;
  body: string;
  whenIso: string;
  unread: boolean;
};

const FEEDBACK_RESOLVE_PRESETS = [
  "Coached BA & updated store kit",
  "Updated recap numbers",
  "Added store photos",
] as const;

function formatRelativeTime(iso: string | null | undefined): string {
  const t = parseAlertUtcMs(iso);
  if (!Number.isFinite(t)) return "";
  const diffMs = Date.now() - t;
  if (diffMs < 60_000) return "just now";
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days === 1) return "Yesterday";
  if (days < 7) return `${days}d ago`;
  return new Date(t).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
}

function reqCodeOf(globalId: string): string {
  try {
    const decoded = atob(globalId);
    const m = decoded.match(/:(\d+)$/);
    if (m) return `REQ-${m[1]}`;
  } catch {
    /* ignore */
  }
  return `REQ-${String(globalId).slice(-4).toUpperCase()}`;
}

export const RecentActivityStream: React.FC<{
  searchQuery?: string;
  scope?: ActiveTerritoryScope;
  onSummaryChange?: (summary: { total: number; unread: number; markAll: () => void }) => void;
}> = ({ searchQuery = "", scope, onSummaryChange }) => {
  const navigate = useNavigate();
  const { tenantId } = useAuthStore();
  const { isClient } = useSparkRole();
  const [readEpoch, setReadEpoch] = useState(0);
  const [filterMode, setFilterMode] = useState<"all" | "unread">("all");
  const territoryArgs = useMemo(
    () => (scope ? territoryFilterArgs(scope) : {}),
    [scope],
  );

  useEffect(
    () => subscribeAlertsReadChanged(() => setReadEpoch((e) => e + 1)),
    [],
  );

  const { nodes: requestNodes } = useAllConnectionPages<
    RequestsQueryType,
    ActivityRequestNode
  >(
    RequestsQuery,
    { first: 300, filters: tenantId ? { tenantId, ...territoryArgs } : null },
    (response) => response.requests,
  );

  const rows: ActivityFeedRow[] = useMemo(() => {
    void readEpoch;
    const { readKeys, clearedAtMs } = loadAlertReadState(tenantId);
    const cutoffMs = Date.now() - 48 * 60 * 60 * 1000;
    const out: ActivityFeedRow[] = [];

    for (const n of requestNodes) {
      const slug = (n.status?.slug ?? n.status?.name ?? "").toLowerCase();
      const requester = n.client?.name ?? n.distributor?.name ?? "Team member";
      const venue = n.retailer?.name ?? n.name ?? "Account";
      const locTag = n.market ?? "";
      const created = parseAlertUtcMs(n.createdAt);
      const updated = parseAlertUtcMs(n.updatedAt);
      const id = String(n.id);
      const reqLabel = reqCodeOf(id);

      if (slug === "pending" && Number.isFinite(created) && created >= cutoffMs) {
        const key = buildAlertReadKey("request", id, n.createdAt);
        out.push({
          key,
          id,
          uuid: String(n.uuid),
          kind: "request",
          title: `${requester} submitted ${reqLabel}`,
          venue,
          body: `${venue}${locTag ? ` · ${locTag}` : ""}`,
          whenIso: n.createdAt ?? "",
          unread: isAlertUnread({
            kind: "request",
            id,
            timestamp: n.createdAt,
            readKeys,
            clearedAtMs,
          }),
        });
      }

      if (
        (slug === "approved" || slug === "declined") &&
        Number.isFinite(updated) &&
        updated >= cutoffMs &&
        Number.isFinite(created) &&
        updated - created > 5_000
      ) {
        const kind: AlertNotifKind = slug === "approved" ? "approval" : "decline";
        const key = buildAlertReadKey(kind, id, n.updatedAt);
        out.push({
          key,
          id,
          uuid: String(n.uuid),
          kind,
          title:
            kind === "approval"
              ? `${reqLabel} approved`
              : `${reqLabel} declined — requester notified`,
          venue,
          body: `${venue}${locTag ? ` · ${locTag}` : ""}`,
          whenIso: n.updatedAt ?? "",
          unread: isAlertUnread({
            kind,
            id,
            timestamp: n.updatedAt,
            readKeys,
            clearedAtMs,
          }),
        });
      }
    }

    out.sort((a, b) => parseAlertUtcMs(b.whenIso) - parseAlertUtcMs(a.whenIso));
    return out.slice(0, 80);
  }, [requestNodes, tenantId, readEpoch]);

  const unreadCount = useMemo(
    () => rows.filter((r) => r.unread).length,
    [rows],
  );

  const markAllRead = useCallback(() => {
    const maxRowMs = rows.reduce((best, r) => {
      const ms = parseAlertUtcMs(r.whenIso);
      return Number.isFinite(ms) && ms > best ? ms : best;
    }, Date.now());
    markAllAlertsReadForTenant(
      tenantId,
      rows.map((r) => r.key),
      maxRowMs,
    );
  }, [rows, tenantId]);

  useEffect(() => {
    onSummaryChange?.({
      total: rows.length,
      unread: unreadCount,
      markAll: markAllRead,
    });
  }, [rows.length, unreadCount, markAllRead, onSummaryChange]);

  const visibleRows = useMemo(() => {
    const base = filterMode === "unread" ? rows.filter((r) => r.unread) : rows;
    const q = searchQuery.trim().toLowerCase();
    if (!q) return base;
    return base.filter((r) =>
      `${r.title} ${r.venue} ${r.body}`.toLowerCase().includes(q),
    );
  }, [rows, filterMode, searchQuery]);

  const openRow = (r: ActivityFeedRow) => {
    markAlertKeysRead([r.key]);
    if (r.kind === "request") {
      navigate(isClient ? "/my-approvals" : "/approvals");
    } else {
      navigate(`/request/view/${r.uuid}`, { state: { from: "/inbox?tab=activity" } });
    }
  };

  return (
    <div className="space-y-3">
      <div className="spark-card px-3 py-2 flex items-center justify-between gap-2.5 flex-wrap">
        <div className="pill-group" role="group" aria-label="Filter recent activity">
          <button
            type="button"
            onClick={() => setFilterMode("all")}
            className={`pill-btn !text-xs ${filterMode === "all" ? "on" : ""}`}
          >
            All activity ({rows.length})
          </button>
          <button
            type="button"
            onClick={() => setFilterMode("unread")}
            className={`pill-btn !text-xs ${filterMode === "unread" ? "on" : ""}`}
          >
            Unread ({unreadCount})
          </button>
        </div>
        {unreadCount > 0 ? (
          <button
            type="button"
            onClick={markAllRead}
            className="text-xs font-medium underline underline-offset-4 cursor-pointer"
            style={{ color: "var(--spark-text-secondary)" }}
          >
            Mark {unreadCount} unread as read
          </button>
        ) : (
          <span className="text-xs" style={{ color: "var(--spark-text-meta)" }}>
            Last 48 hours · synced with sidebar badge
          </span>
        )}
      </div>

      {visibleRows.length === 0 ? (
        <SparkEmptyState
          done
          illustration="inbox-zero"
          title={
            filterMode === "unread"
              ? "All caught up on activity."
              : "Quiet over the last 48 hours."
          }
          body={
            filterMode === "unread"
              ? "Every recent submission, approval, and decline has been read."
              : "New activation requests, approvals, and status changes will stream here automatically."
          }
          action={
            filterMode === "unread" && rows.length > 0 ? (
              <button
                type="button"
                onClick={() => setFilterMode("all")}
                className="spark-btn-ghost text-xs px-3 py-1.5 rounded-lg"
              >
                Show all {rows.length} updates
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="spark-card overflow-hidden">
          <ul>
            {visibleRows.map((r, i) => {
              const Icon =
                r.kind === "request"
                  ? Mail
                  : r.kind === "approval"
                    ? CheckCircle2
                    : XCircle;
              const tone =
                r.kind === "request"
                  ? "var(--spark-sky)"
                  : r.kind === "approval"
                    ? "var(--spark-ok-ink, var(--spark-lime))"
                    : "var(--spark-orange)";
              return (
                <li
                  key={r.key}
                  onClick={() => openRow(r)}
                  className="px-5 py-4 transition cursor-pointer spark-row-hover"
                  style={{
                    borderBottom:
                      i < visibleRows.length - 1
                        ? "1px solid var(--spark-border)"
                        : "none",
                    background: r.unread
                      ? "rgba(var(--spark-ink-rgb), 0.025)"
                      : "transparent",
                  }}
                >
                  <div className="flex items-start gap-3.5">
                    <span
                      className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 mt-0.5"
                      style={{
                        background: "rgba(var(--spark-ink-rgb), 0.05)",
                        color: tone,
                        border: "1px solid var(--spark-border)",
                      }}
                      aria-hidden="true"
                    >
                      <Icon size={16} strokeWidth={1.9} />
                    </span>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p
                          className="text-sm font-semibold"
                          style={{
                            color: r.unread
                              ? "var(--spark-text)"
                              : "var(--spark-text-secondary)",
                          }}
                        >
                          {r.title}
                        </p>
                        <span
                          className="text-xs tab-num"
                          style={{ color: "var(--spark-text-meta)" }}
                        >
                          · {formatRelativeTime(r.whenIso)}
                        </span>
                      </div>
                      <div
                        className="text-xs mt-1 flex items-center gap-1.5 flex-wrap"
                        style={{ color: "var(--spark-text-meta)" }}
                      >
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            useStoreSheetStore.getState().openStoreSheet({
                              requestId: r.id,
                              storeName: r.venue,
                              fallbackTitle: r.venue,
                            });
                          }}
                          className="hover:underline underline-offset-2 cursor-pointer"
                          style={{
                            color: "var(--spark-text-secondary)",
                            background: "none",
                            border: 0,
                            padding: 0,
                          }}
                        >
                          {r.venue}
                        </button>
                        {r.body.startsWith(`${r.venue} · `) ? (
                          <span>{r.body.slice(r.venue.length)}</span>
                        ) : null}
                      </div>
                    </div>
                    <div className="flex items-center gap-2.5 shrink-0">
                      {r.unread ? (
                        <>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              markAlertKeysRead([r.key]);
                            }}
                            className="text-xs font-medium hover:underline cursor-pointer"
                            style={{ color: "var(--spark-text-meta)" }}
                          >
                            Mark read
                          </button>
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ background: tone }}
                            aria-label="Unread"
                          />
                        </>
                      ) : null}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
};

type ClientFeedbackRow = {
  kind: "custom" | "legacy";
  id: string;
  uuid: string;
  name: string;
  venue: string;
  state: string | null;
  date: string | null;
  heroImage: string | null;
  sampled: number | null;
  sold: number | null;
  status: string;
  comment: string;
  signoffAt: string | null;
  resolutionNote: string;
  resolvedAt: string | null;
  resolvedBy: string;
};

export const ClientFeedbackStream: React.FC<{
  searchQuery?: string;
  scope?: ActiveTerritoryScope;
  onCountChange?: (counts: { total: number; open: number }) => void;
}> = ({ searchQuery = "", scope, onCountChange }) => {
  const { tenantId } = useAuthStore();
  const { isAdmin, isClient } = useSparkRole();
  const showAlert = useAlertStore((s) => s.showAlert);
  const [filter, setFilter] = useState<ClientFeedbackFilter>("all");
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState("");
  const [localResolutions, setLocalResolutions] = useState<
    Record<string, { note: string; at: string | null; by: string }>
  >({});

  const data = useLazyLoadQuery<InboxClientFeedbackQueryType>(
    InboxClientFeedbackQuery,
    { tenantId: tenantId || null, first: 50 },
    { fetchPolicy: "store-and-network" },
  );

  const [commitResolve, resolving] =
    useMutation<ResolveRecapClientFeedbackMutationType>(
      ResolveRecapClientFeedbackMutation,
    );

  const rows: ClientFeedbackRow[] = useMemo(() => {
    const out: ClientFeedbackRow[] = [];

    for (const edge of data.customRecaps?.edges ?? []) {
      const n = edge?.node;
      if (!n || !n.clientSignoffStatus) continue;
      const key = `custom:${n.id}`;
      const local = localResolutions[key];
      out.push({
        kind: "custom",
        id: String(n.id),
        uuid: String(n.uuid),
        name: n.name ?? "Custom recap",
        venue: n.eventRetailer ?? n.name ?? "Store",
        state: n.eventState ?? null,
        date: n.eventDate ?? null,
        heroImage: n.heroImageUrl ? thumbUrl(n.heroImageUrl, 400) : null,
        sampled: n.consumersSampled ?? null,
        sold: n.soldUnits ?? null,
        status: n.clientSignoffStatus,
        comment: n.clientSignoffComment ?? "",
        signoffAt: n.clientSignoffAt ?? null,
        resolutionNote: local ? local.note : (n.clientSignoffResolutionNote ?? ""),
        resolvedAt: local ? local.at : (n.clientSignoffResolvedAt ?? null),
        resolvedBy: local ? local.by : (n.clientSignoffResolvedBy ?? ""),
      });
    }

    for (const edge of data.recaps?.edges ?? []) {
      const n = edge?.node;
      if (!n || !n.clientSignoffStatus) continue;
      const key = `legacy:${n.id}`;
      const local = localResolutions[key];
      out.push({
        kind: "legacy",
        id: String(n.id),
        uuid: String(n.uuid),
        name: n.name ?? "Recap",
        venue: n.eventRetailer ?? n.name ?? "Store",
        state: n.eventState ?? null,
        date: n.eventDate ?? null,
        heroImage: n.heroFile?.file ? thumbUrl(recapFileUrl(n.heroFile.file), 400) : null,
        sampled: n.totalEngagements ?? null,
        sold: n.productsSold ?? null,
        status: n.clientSignoffStatus,
        comment: n.clientSignoffComment ?? "",
        signoffAt: n.clientSignoffAt ?? null,
        resolutionNote: local ? local.note : (n.clientSignoffResolutionNote ?? ""),
        resolvedAt: local ? local.at : (n.clientSignoffResolvedAt ?? null),
        resolvedBy: local ? local.by : (n.clientSignoffResolvedBy ?? ""),
      });
    }

    out.sort(
      (a, b) =>
        parseAlertUtcMs(b.signoffAt ?? b.date) -
        parseAlertUtcMs(a.signoffAt ?? a.date),
    );
    if (scope?.active) {
      return out.filter((r) =>
        matchesTerritoryScope(scope, {
          stateCode: r.state,
          retailer: r.venue,
          storeLabel: r.name,
        }),
      );
    }
    return out;
  }, [data, localResolutions, scope]);

  const openCount = useMemo(
    () => filterClientFeedbackItems(rows, "open").length,
    [rows],
  );
  const resolvedCount = useMemo(
    () => filterClientFeedbackItems(rows, "resolved").length,
    [rows],
  );
  // Clients are no longer asked for this; only older records carry it.
  const looksGoodCount = useMemo(
    () => filterClientFeedbackItems(rows, "looks_good").length,
    [rows],
  );
  const activeFilter = filter === "looks_good" && looksGoodCount === 0 ? "all" : filter;

  useEffect(() => {
    onCountChange?.({ total: rows.length, open: openCount });
  }, [rows.length, openCount, onCountChange]);

  const visible = useMemo(() => {
    const base = filterClientFeedbackItems(rows, activeFilter);
    const q = searchQuery.trim().toLowerCase();
    if (!q) return base;
    return base.filter((r) =>
      `${r.name} ${r.venue} ${r.state ?? ""} ${r.comment} ${r.resolutionNote}`
        .toLowerCase()
        .includes(q),
    );
  }, [rows, activeFilter, searchQuery]);

  const exportFeedbackCsv = () => {
    const headers = [
      "Recap",
      "Venue",
      "State",
      "Event Date",
      "Feedback Status",
      "Client Comment",
      "Feedback At",
      "Resolution Note",
      "Resolved By",
      "Sampled",
      "Sold",
    ];
    const lines = [headers.map(escapeCsvCell).join(",")];
    for (const r of visible) {
      lines.push(
        [
          r.name,
          r.venue,
          r.state ?? "",
          r.date ?? "",
          r.status,
          r.comment,
          r.signoffAt ?? "",
          r.resolutionNote,
          r.resolvedBy,
          r.sampled ?? "",
          r.sold ?? "",
        ]
          .map(escapeCsvCell)
          .join(","),
      );
    }
    downloadCsvFile(
      "spark-client-feedback.csv",
      `\uFEFF${lines.join("\n")}\n`,
    );
  };

  const canResolve = isAdmin && !isClient;

  const submitResolve = (row: ClientFeedbackRow, note: string, reopen = false) => {
    const key = `${row.kind}:${row.id}`;
    commitResolve({
      variables: {
        input:
          row.kind === "custom"
            ? {
                customRecapId: row.id,
                resolutionNote: reopen ? null : note.trim(),
                reopen,
              }
            : {
                recapId: row.id,
                resolutionNote: reopen ? null : note.trim(),
                reopen,
              },
      },
      onCompleted: (res) => {
        const payload = res.resolveRecapClientFeedback;
        if (payload?.success) {
          const updated =
            row.kind === "custom" ? payload.customRecap : payload.recap;
          setLocalResolutions((prev) => ({
            ...prev,
            [key]: {
              note: updated?.clientSignoffResolutionNote ?? (reopen ? "" : note.trim()),
              at: updated?.clientSignoffResolvedAt ?? (reopen ? null : new Date().toISOString()),
              by: updated?.clientSignoffResolvedBy ?? (reopen ? "" : "Ignite Ops"),
            },
          }));
          setEditingKey(null);
          setNoteDraft("");
          showAlert(
            reopen ? "Feedback reopened." : "Feedback marked resolved.",
            "success",
          );
        } else {
          showAlert(payload?.message || "Could not update feedback.", "error");
        }
      },
      onError: () => {
        showAlert("Could not update feedback resolution.", "error");
      },
    });
  };

  return (
    <div className="space-y-3">
      <div className="spark-card px-3 py-2 flex items-center justify-between gap-2.5 flex-wrap">
        <div className="pill-group" role="group" aria-label="Filter client feedback">
          {(
            [
              ["all", `All (${rows.length})`],
              ["open", `Open feedback (${openCount})`],
              ["resolved", `Resolved (${resolvedCount})`],
              ...(looksGoodCount > 0
                ? [["looks_good", `This is great (${looksGoodCount})`] as const]
                : []),
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setFilter(id)}
              className={`pill-btn !text-xs ${activeFilter === id ? "on" : ""}`}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2.5 flex-wrap">
          <span className="text-xs hidden sm:inline" style={{ color: "var(--spark-text-meta)" }}>
            Client feedback on recaps and replies from Ignite Ops
          </span>
          {visible.length > 0 ? (
            <button
              type="button"
              onClick={exportFeedbackCsv}
              className="spark-btn-ghost !text-xs !px-2.5 !py-1 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Download size={12} />
              Export Feedback CSV
            </button>
          ) : null}
        </div>
      </div>

      {visible.length === 0 ? (
        <SparkEmptyState
          done={activeFilter === "open"}
          illustration="inbox-zero"
          title={
            activeFilter === "open"
              ? "No open client feedback."
              : "No recap feedback recorded yet."
          }
          body={
            activeFilter === "open"
              ? "Every recap comment from clients has been addressed."
              : "When a client leaves feedback on a recap or a shared link, it appears here."
          }
          action={
            activeFilter !== "all" && rows.length > 0 ? (
              <button
                type="button"
                onClick={() => setFilter("all")}
                className="spark-btn-ghost text-xs px-3 py-1.5 rounded-lg"
              >
                Show all feedback ({rows.length})
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="spark-card overflow-hidden">
          <ul>
            {visible.map((row, idx) => {
              const key = `${row.kind}:${row.id}`;
              const isResolved = row.resolutionNote.trim().length > 0;
              const isFeedback =
                row.status === "has_feedback" || row.status === "need_more_photos";
              const recapHref =
                row.kind === "custom"
                  ? `/recap/view-custom/${row.uuid}`
                  : `/recap/view/${row.uuid}`;
              const editing = editingKey === key;

              return (
                <li
                  key={key}
                  className="px-5 py-4"
                  style={{
                    borderBottom:
                      idx < visible.length - 1
                        ? "1px solid var(--spark-border)"
                        : "none",
                  }}
                >
                  <div className="flex items-start gap-4 flex-wrap sm:flex-nowrap">
                    {row.heroImage ? (
                      <Link
                        to={recapHref}
                        className="shrink-0 rounded-lg overflow-hidden block"
                      >
                        <RecapPhotoImg
                          displayUrl={row.heroImage}
                          alt=""
                          className="w-14 h-14 object-cover block"
                        />
                      </Link>
                    ) : (
                      <div
                        className="w-14 h-14 rounded-lg shrink-0 flex items-center justify-center"
                        style={{
                          background: "rgba(var(--spark-ink-rgb), 0.04)",
                          border: "1px solid var(--spark-border)",
                          color: "var(--spark-text-meta)",
                        }}
                        aria-hidden="true"
                      >
                        <MessageSquare size={18} />
                      </div>
                    )}

                    <div className="flex-1 min-w-0 space-y-1.5">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span
                          className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-xs font-semibold"
                          style={
                            isResolved
                              ? {
                                  background: "var(--spark-ok-bg, rgba(var(--spark-accent-rgb), 0.14))",
                                  color: "var(--spark-ok-ink, var(--spark-lime))",
                                }
                              : isFeedback
                                ? {
                                    background: "rgba(234, 88, 12, 0.12)",
                                    color: "var(--spark-orange)",
                                  }
                                : {
                                    background: "var(--spark-ok-bg, rgba(var(--spark-accent-rgb), 0.12))",
                                    color: "var(--spark-ok-ink, var(--spark-lime))",
                                  }
                          }
                        >
                          {isResolved ? (
                            <>
                              <CheckCircle2 size={12} />
                              Resolved
                            </>
                          ) : isFeedback ? (
                            <>
                              <Clock size={12} />
                              {row.status === "need_more_photos"
                                ? "More photos requested"
                                : "Client feedback"}
                            </>
                          ) : (
                            <>
                              <CheckCircle2 size={12} />
                              This is great
                            </>
                          )}
                        </span>
                        {row.signoffAt ? (
                          <span
                            className="text-xs tab-num"
                            style={{ color: "var(--spark-text-meta)" }}
                          >
                            {formatRelativeTime(row.signoffAt)}
                          </span>
                        ) : null}
                      </div>

                      <div className="flex items-baseline gap-2 flex-wrap">
                        <Link
                          to={recapHref}
                          className="text-sm font-semibold hover:underline"
                          style={{ color: "var(--spark-text)" }}
                        >
                          {row.name}
                        </Link>
                        <span
                          className="text-xs"
                          style={{ color: "var(--spark-text-meta)" }}
                        >
                          {[row.venue, row.state, row.date ? formatEventDate(row.date) : null]
                            .filter(Boolean)
                            .join(" · ")}
                        </span>
                      </div>

                      {row.comment ? (
                        <p
                          className="text-sm leading-relaxed m-0"
                          style={{ color: "var(--spark-text)" }}
                        >
                          &ldquo;{row.comment}&rdquo;
                        </p>
                      ) : null}

                      {isResolved ? (
                        <div
                          className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium"
                          style={{
                            background: "var(--spark-ok-bg, rgba(var(--spark-accent-rgb), 0.12))",
                            color: "var(--spark-ok-ink, var(--spark-lime))",
                          }}
                        >
                          <CheckCircle2 size={12.5} />
                          <span>
                            Resolved · {row.resolutionNote}
                            {row.resolvedBy ? ` (${row.resolvedBy})` : ""}
                          </span>
                        </div>
                      ) : null}

                      {editing && canResolve ? (
                        <div className="pt-2 space-y-2 max-w-2xl">
                          <div className="flex flex-wrap gap-1.5">
                            {FEEDBACK_RESOLVE_PRESETS.map((preset) => (
                              <button
                                key={preset}
                                type="button"
                                onClick={() => setNoteDraft(preset)}
                                className="px-2.5 py-1 rounded-md text-xs cursor-pointer"
                                style={{
                                  background: "rgba(var(--spark-ink-rgb), 0.05)",
                                  border: "1px solid var(--spark-border)",
                                  color: "var(--spark-text-secondary)",
                                }}
                              >
                                {preset}
                              </button>
                            ))}
                          </div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <input
                              type="text"
                              value={noteDraft}
                              onChange={(e) => setNoteDraft(e.target.value)}
                              placeholder="What Ops did (visible on the recap)"
                              className="flex-1 min-w-[220px] rounded-lg px-3 py-1.5 text-xs"
                              style={{
                                background: "var(--spark-bg)",
                                border: "1px solid var(--spark-border)",
                                color: "var(--spark-text)",
                              }}
                            />
                            <button
                              type="button"
                              disabled={resolving}
                              onClick={() => submitResolve(row, noteDraft)}
                              className="px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50"
                              style={{
                                background: "var(--spark-lime)",
                                color: "var(--spark-on-accent)",
                              }}
                            >
                              {resolving ? "Saving…" : "Mark resolved"}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingKey(null);
                                setNoteDraft("");
                              }}
                              className="text-xs px-2 py-1 cursor-pointer"
                              style={{ color: "var(--spark-text-meta)" }}
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      ) : null}
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {canResolve && isFeedback && !editing ? (
                        isResolved ? (
                          <button
                            type="button"
                            disabled={resolving}
                            onClick={() => submitResolve(row, "", true)}
                            className="spark-btn-ghost text-xs px-2.5 py-1.5 rounded-lg inline-flex items-center gap-1 cursor-pointer"
                          >
                            <RotateCcw size={12} />
                            Reopen
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingKey(key);
                              setNoteDraft(FEEDBACK_RESOLVE_PRESETS[0]);
                            }}
                            className="px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
                            style={{
                              background: "var(--spark-lime)",
                              color: "var(--spark-on-accent)",
                            }}
                          >
                            Resolve
                          </button>
                        )
                      ) : null}
                      <Link
                        to={recapHref}
                        className="spark-btn-ghost text-xs px-3 py-1.5 rounded-lg no-underline"
                      >
                        Open recap
                      </Link>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
};
