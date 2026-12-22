import React, { useEffect, useState } from "react";
import { useViewOnly } from "@/hooks/useViewOnly";
import { Link } from "react-router";
import {
  ArrowUpRight,
  Calendar,
  Check,
  CheckCheck,
  Clock,
  EyeOff,
  Inbox,
  MapPin,
  Package,
  Store,
  User,
  Users,
  X,
} from "lucide-react";
import { executeAuthenticatedGraphQL } from "@/api/relay/environment";
import { ActionMorphButton } from "@/motion/ActionMorphButton";
import type { ActionPhase } from "@/motion/opsMotion";
import CopyMicroButton from "@/shared/CopyMicroButton";
import QuickPeekQueueStepper from "@/shared/QuickPeekQueueStepper";
import { clientSafeBaName } from "@/utils/clientSafeBaName";
import { handleThumbError } from "@/utils/thumb";
import {
  INBOX_KIND_META,
  isInboxItemActionable,
  type InboxKind,
} from "./inboxListFilters";

export interface InboxActionItem {
  id: string;
  uuid: string;
  reqId: string;
  venue: string;
  requestName?: string | null;
  market: string;
  stateCode?: string | null;
  address: string | null;
  dateLabel: string;
  timeLabel?: string | null;
  requestType?: string | null;
  schedulingStatus?: string | null;
  products?: readonly string[];
  statusSlug: string;
  statusLabel: string;
  requester: string;
  eventId?: string | null;
  eventUuid?: string | null;
  assignedBaCount?: number;
  confirmedBaCount?: number;
  openShiftsOpen?: number;
  recapsFiledCount?: number;
  createdAt?: string;
  updatedAt?: string;
  whenIso: string;
  kind: InboxKind;
  alertReadKey: string;
  unread: boolean;
}

export interface InboxDetailRosterEntry {
  uuid: string;
  rawName: string;
  initials: string;
  headshotUrl: string | null;
  rating: number | null;
  state: "confirmed" | "accepted" | "invited";
}

export interface InboxDetailTimelineEntry {
  uuid: string;
  kind: string;
  summary: string;
  actorName: string | null;
  createdAt: string;
}

export interface InboxDetailEnrichment {
  notes: string | null;
  declineReason: string | null;
  onsitePoc: string | null;
  storeManagerPhone: string | null;
  casesToBeShipped: string | null;
  baCount: number | null;
  requestorEmail: string | null;
  roster: InboxDetailRosterEntry[];
  timeline: InboxDetailTimelineEntry[];
}

const DECLINE_REASON_PRESETS = [
  "Store scheduling conflict",
  "Insufficient lead time",
  "Outside territory / budget",
] as const;

const INBOX_DETAIL_QUERY = `
  query InboxWorkbenchDetail($uuid: ID!) {
    request(uuid: $uuid) {
      id
      uuid
      notes
      declineReason
      onsitePoc
      storeManagerName
      storeManagerPhone
      casesToBeShipped
      baCount
      requestorEmail
      events {
        id
        uuid
      }
      activityLog {
        uuid
        kind
        summary
        actorName
        createdAt
      }
    }
  }
`;

const INBOX_ROSTER_QUERY = `
  query InboxWorkbenchRoster($eventId: ID!) {
    ambassadorEvents(first: 20, filters: { eventId: $eventId }) {
      edges {
        node {
          id
          isApproved
          confirmedAt
          ambassador {
            uuid
            rating
            headshotUrl
            user {
              firstName
              lastName
            }
          }
        }
      }
    }
  }
`;

type RawDetailPayload = {
  request?: {
    notes?: string | null;
    declineReason?: string | null;
    onsitePoc?: string | null;
    storeManagerName?: string | null;
    storeManagerPhone?: string | null;
    casesToBeShipped?: string | number | null;
    baCount?: number | null;
    requestorEmail?: string | null;
    events?: Array<{ id?: string | null; uuid?: string | null } | null> | null;
    activityLog?: Array<{
      uuid?: string | null;
      kind?: string | null;
      summary?: string | null;
      actorName?: string | null;
      createdAt?: string | null;
    } | null> | null;
  } | null;
};

type RawRosterPayload = {
  ambassadorEvents?: {
    edges?: Array<{
      node?: {
        isApproved?: boolean | null;
        confirmedAt?: string | null;
        ambassador?: {
          uuid?: string | null;
          rating?: number | null;
          headshotUrl?: string | null;
          user?: {
            firstName?: string | null;
            lastName?: string | null;
          } | null;
        } | null;
      } | null;
    } | null> | null;
  } | null;
};

const DETAIL_CACHE = new Map<string, InboxDetailEnrichment>();
const DETAIL_IN_FLIGHT = new Map<string, Promise<InboxDetailEnrichment | null>>();

function detailCacheKey(uuid: string, eventId?: string | null): string {
  return `${uuid}|${eventId ?? ""}`;
}

function initialsFromName(name: string): string {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .map((w) => w[0])
      .join("")
      .slice(0, 2)
      .toUpperCase() || "BA"
  );
}

function formatRelativeAgo(iso: string | null | undefined): string {
  if (!iso) return "";
  try {
    const normalized = iso.replace(/^(\d{4}-\d{2}-\d{2})\s+/, "$1T");
    const then = Date.parse(normalized);
    if (!Number.isFinite(then)) return iso;
    const diff = Date.now() - then;
    if (diff < 60_000) return "just now";
    if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}m ago`;
    if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)}h ago`;
    if (diff < 7 * 86_400_000) return `${Math.floor(diff / 86_400_000)}d ago`;
    return new Date(then).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
    });
  } catch {
    return iso;
  }
}

async function fetchInboxDetailEnrichment(item: {
  uuid: string;
  eventId?: string | null;
}): Promise<InboxDetailEnrichment | null> {
  const key = detailCacheKey(item.uuid, item.eventId);
  const hit = DETAIL_CACHE.get(key);
  if (hit) return hit;
  const inflight = DETAIL_IN_FLIGHT.get(key);
  if (inflight) return inflight;

  const task = (async (): Promise<InboxDetailEnrichment | null> => {
    try {
      const detailPromise = executeAuthenticatedGraphQL<RawDetailPayload>(
        INBOX_DETAIL_QUERY,
        { uuid: item.uuid },
      );
      const initialRosterPromise = item.eventId
        ? executeAuthenticatedGraphQL<RawRosterPayload>(INBOX_ROSTER_QUERY, {
            eventId: item.eventId,
          }).catch(() => null)
        : null;

      const [reqRes, initialRosterRes] = await Promise.all([
        detailPromise,
        initialRosterPromise,
      ]);
      const req = reqRes.data?.request;
      const resolvedEventId =
        item.eventId || req?.events?.find((ev) => ev?.id)?.id || null;

      let roster: InboxDetailRosterEntry[] = [];
      if (resolvedEventId) {
        const rosterRes =
          initialRosterRes ??
          (await executeAuthenticatedGraphQL<RawRosterPayload>(
            INBOX_ROSTER_QUERY,
            { eventId: resolvedEventId },
          ).catch(() => null));
        const edges = rosterRes?.data?.ambassadorEvents?.edges ?? [];
        roster = edges
          .map((e) => e?.node)
          .filter((n): n is NonNullable<typeof n> => Boolean(n?.ambassador))
          .map((n) => {
            const amb = n.ambassador!;
            const fullName = [amb.user?.firstName, amb.user?.lastName]
              .filter(Boolean)
              .join(" ")
              .trim();
            const rawName = fullName || "Ambassador";
            const state: InboxDetailRosterEntry["state"] = n.confirmedAt
              ? "confirmed"
              : n.isApproved
                ? "accepted"
                : "invited";
            return {
              uuid: String(amb.uuid ?? ""),
              rawName,
              initials: initialsFromName(rawName),
              headshotUrl: amb.headshotUrl ?? null,
              rating: amb.rating ?? null,
              state,
            };
          });
      }

      const timeline: InboxDetailTimelineEntry[] = (req?.activityLog ?? [])
        .filter((e): e is NonNullable<typeof e> => Boolean(e?.summary))
        .slice(0, 5)
        .map((e, idx) => ({
          uuid: String(e.uuid ?? `${item.uuid}-log-${idx}`),
          kind: String(e.kind ?? "update"),
          summary: String(e.summary ?? ""),
          actorName: e.actorName?.trim() || null,
          createdAt: String(e.createdAt ?? ""),
        }));

      const casesRaw = req?.casesToBeShipped;
      const casesToBeShipped =
        casesRaw != null && String(casesRaw).trim().length > 0
          ? String(casesRaw).trim()
          : null;

      const next: InboxDetailEnrichment = {
        notes: req?.notes?.trim() || null,
        declineReason: req?.declineReason?.trim() || null,
        onsitePoc:
          req?.onsitePoc?.trim() || req?.storeManagerName?.trim() || null,
        storeManagerPhone: req?.storeManagerPhone?.trim() || null,
        casesToBeShipped,
        baCount: req?.baCount ?? null,
        requestorEmail: req?.requestorEmail?.trim() || null,
        roster,
        timeline,
      };

      if (DETAIL_CACHE.size >= 150) {
        const oldest = DETAIL_CACHE.keys().next().value;
        if (oldest) DETAIL_CACHE.delete(oldest);
      }
      DETAIL_CACHE.set(key, next);
      return next;
    } catch {
      return null;
    } finally {
      DETAIL_IN_FLIGHT.delete(key);
    }
  })();

  DETAIL_IN_FLIGHT.set(key, task);
  return task;
}

export interface InboxDetailPaneProps {
  item: InboxActionItem | null;
  nextItem?: InboxActionItem | null;
  index: number;
  total: number;
  isClient?: boolean;
  actingDisabled?: boolean;
  declining?: boolean;
  approvePhase?: ActionPhase;
  declineOpen?: boolean;
  declineReason?: string;
  onDeclineOpenChange?: (open: boolean) => void;
  onDeclineReasonChange?: (reason: string) => void;
  onApprove?: (item: InboxActionItem) => void;
  onConfirmDecline?: (item: InboxActionItem, reason: string) => void;
  onDismiss?: (item: InboxActionItem) => void;
  onMarkRead?: (item: InboxActionItem) => void;
  onOpenStore?: (item: InboxActionItem) => void;
  onStep?: (delta: -1 | 1) => void;
  initialEnrichment?: InboxDetailEnrichment | null;
  skipNetworkFetch?: boolean;
}

const RULE = "1px solid var(--spark-hairline, var(--spark-border))";

export const InboxDetailPane: React.FC<InboxDetailPaneProps> = ({
  item,
  nextItem,
  index,
  total,
  isClient = false,
  actingDisabled = false,
  declining = false,
  approvePhase = "idle",
  declineOpen = false,
  declineReason = "",
  onDeclineOpenChange,
  onDeclineReasonChange,
  onApprove,
  onConfirmDecline,
  onDismiss,
  onMarkRead,
  onOpenStore,
  onStep,
  initialEnrichment,
  skipNetworkFetch = false,
}) => {
  const viewOnly = useViewOnly();
  const cacheKey = item ? detailCacheKey(item.uuid, item.eventId) : "";
  const [enrichmentState, setEnrichmentState] = useState<{
    key: string;
    data: InboxDetailEnrichment | null;
  }>(() => ({
    key: cacheKey,
    data:
      initialEnrichment !== undefined
        ? initialEnrichment
        : cacheKey
          ? (DETAIL_CACHE.get(cacheKey) ?? null)
          : null,
  }));
  const [loadingKey, setLoadingKey] = useState<string | null>(null);
  const [brokenHeadshots, setBrokenHeadshots] = useState<Set<string>>(
    () => new Set(),
  );

  const enrichment: InboxDetailEnrichment | null =
    initialEnrichment !== undefined
      ? initialEnrichment
      : !cacheKey
        ? null
        : enrichmentState.key === cacheKey
          ? enrichmentState.data
          : (DETAIL_CACHE.get(cacheKey) ?? null);
  const loadingDetail = Boolean(
    cacheKey && loadingKey === cacheKey && enrichment === null,
  );

  useEffect(() => {
    if (skipNetworkFetch || !nextItem?.uuid) return;
    const nextKey = detailCacheKey(nextItem.uuid, nextItem.eventId);
    if (!DETAIL_CACHE.has(nextKey) && !DETAIL_IN_FLIGHT.has(nextKey)) {
      void fetchInboxDetailEnrichment(nextItem);
    }
  }, [nextItem, skipNetworkFetch]);

  useEffect(() => {
    if (initialEnrichment !== undefined || !item?.uuid || skipNetworkFetch) {
      return;
    }
    const cached = DETAIL_CACHE.get(cacheKey);
    if (cached) {
      setEnrichmentState({ key: cacheKey, data: cached });
      return;
    }
    let cancelled = false;
    setLoadingKey(cacheKey);
    void fetchInboxDetailEnrichment(item)
      .then((res) => {
        if (!cancelled) {
          setEnrichmentState({ key: cacheKey, data: res });
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoadingKey((cur) => (cur === cacheKey ? null : cur));
        }
      });
    return () => {
      cancelled = true;
    };
  }, [item, cacheKey, initialEnrichment, skipNetworkFetch]);

  if (!item) {
    return (
      <section
        aria-label="Inbox detail workbench"
        className="spark-card p-10 text-center flex flex-col items-center justify-center min-h-[360px]"
      >
        <span
          className="w-10 h-10 rounded-xl grid place-items-center mb-3"
          style={{
            background: "var(--spark-surface-2)",
            border: "1px solid var(--spark-border)",
            color: "var(--spark-text-meta)",
          }}
          aria-hidden="true"
        >
          <Inbox size={18} strokeWidth={1.75} />
        </span>
        <p
          className="text-sm font-semibold m-0"
          style={{ color: "var(--spark-text)" }}
        >
          Select an item to triage
        </p>
        <p
          className="text-xs mt-1 max-w-xs m-0"
          style={{ color: "var(--spark-text-meta)" }}
        >
          Pick a request in the queue on the left or use j / k to move through
          items at keyboard speed.
        </p>
      </section>
    );
  }

  const meta = INBOX_KIND_META[item.kind];
  const actionable = !viewOnly && isInboxItemActionable(item);
  const fullHref = `/request/view/${item.uuid}`;
  const hasStore = Boolean(item.venue && item.venue !== "—");
  const marketDisplay = [
    item.market && item.market !== "—" ? item.market : null,
    item.stateCode && !item.market.includes(item.stateCode)
      ? item.stateCode
      : null,
  ]
    .filter(Boolean)
    .join(", ");
  const products = item.products ?? [];
  const roster = enrichment?.roster ?? [];
  const timeline = enrichment?.timeline ?? [];
  const assignedCount = item.assignedBaCount ?? 0;
  const confirmedCount = item.confirmedBaCount ?? 0;
  const openShifts = item.openShiftsOpen ?? 0;
  const unreadDotColor =
    item.kind === "sla"
      ? "var(--spark-orange)"
      : "var(--spark-ok-ink, var(--spark-lime))";

  return (
    <section
      aria-label={`Triage details for ${item.venue}`}
      className="spark-card overflow-hidden flex flex-col lg:max-h-[calc(100dvh-2rem)]"
    >
      {/* Detail header */}
      <div
        className="px-5 py-4 space-y-3 shrink-0"
        style={{ borderBottom: "1px solid var(--spark-border)" }}
      >
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2 flex-wrap min-w-0">
            <span
              className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold"
              style={{
                background: meta.badgeBg,
                color: meta.tone,
              }}
            >
              {meta.label}
            </span>
            <span
              className="inline-flex items-center gap-0.5 text-xs tab-num px-1.5 py-0.5 rounded-md"
              style={{
                color: "var(--spark-text-secondary)",
                border: "1px solid var(--spark-border)",
                background: "var(--spark-surface-2)",
              }}
            >
              {item.reqId}
              <CopyMicroButton
                value={item.reqId}
                label="Copy request code"
                alwaysVisible
              />
            </span>
            {item.unread ? (
              <span
                className="inline-flex items-center gap-1.5 text-xs font-medium"
                style={{ color: "var(--spark-text-secondary)" }}
              >
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ background: unreadDotColor }}
                  aria-hidden="true"
                />
                Unread
              </span>
            ) : null}
          </div>

          <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
            {onStep ? (
              <QuickPeekQueueStepper
                index={index}
                total={total}
                onPrev={() => onStep(-1)}
                onNext={() => onStep(1)}
                prevAriaLabel="Previous inbox item (k)"
                nextAriaLabel="Next inbox item (j)"
              />
            ) : null}
            {hasStore && onOpenStore ? (
              <button
                type="button"
                onClick={() => onOpenStore(item)}
                className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer spark-row-hover"
                style={{
                  background: "transparent",
                  color: "var(--spark-text-secondary)",
                  border: "none",
                }}
                title="Open store history, contacts, and past recaps"
              >
                <Store size={13} strokeWidth={1.85} aria-hidden="true" />
                Open store
              </button>
            ) : null}
            <Link
              to={fullHref}
              state={{ from: "/inbox" }}
              className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-medium no-underline transition spark-row-hover"
              style={{
                color: "var(--spark-text-secondary)",
                background: "transparent",
              }}
              title="Open full request (Enter)"
            >
              Open full request
              <ArrowUpRight size={13} strokeWidth={1.85} aria-hidden="true" />
            </Link>
          </div>
        </div>

        <div className="min-w-0">
          <h2
            className="text-lg font-bold tracking-tight m-0 truncate"
            style={{ color: "var(--spark-text)" }}
          >
            {item.venue}
          </h2>
          <p
            className="text-xs mt-1 m-0 flex items-center gap-1.5 flex-wrap tab-num"
            style={{ color: "var(--spark-text-meta)" }}
          >
            {item.requestName &&
            item.requestName.trim() !== item.venue.trim() ? (
              <>
                <span style={{ color: "var(--spark-text-secondary)" }}>
                  {item.requestName}
                </span>
                <span aria-hidden="true">·</span>
              </>
            ) : null}
            <span>
              {item.kind === "declined" ? "Declined" : "Submitted"}{" "}
              {formatRelativeAgo(item.whenIso) || "recently"}
            </span>
            {item.requester && item.requester !== "—" ? (
              <>
                <span aria-hidden="true">·</span>
                <span>by {item.requester}</span>
              </>
            ) : null}
          </p>
        </div>
      </div>

      {/* 3-tier triage action bar: primary Approve, secondary Decline, quiet ghost utilities */}
      <div
        className="px-5 py-2.5 flex items-center justify-between gap-2 flex-wrap shrink-0"
        style={{
          borderBottom: "1px solid var(--spark-border)",
          background: "var(--spark-surface-2)",
        }}
      >
        <div className="flex items-center gap-2 flex-wrap">
          {actionable && onApprove ? (
            <ActionMorphButton
              phase={approvePhase}
              pendingLabel="Approving…"
              successLabel="Approved"
              disabled={actingDisabled}
              onClick={() => onApprove(item)}
              className="btn-lime spark-btn-primary !px-3.5 !py-1.5 !text-xs inline-flex items-center gap-1.5 rounded-lg font-semibold transition cursor-pointer"
              style={{
                background: "var(--spark-lime)",
                color: "var(--spark-on-accent)",
              }}
              title="Approve this request (a)"
            >
              <Check size={13.5} strokeWidth={2.2} aria-hidden="true" />
              Approve
            </ActionMorphButton>
          ) : null}

          {actionable && onDeclineOpenChange ? (
            <button
              type="button"
              disabled={actingDisabled || declining}
              aria-expanded={declineOpen}
              onClick={() => {
                const next = !declineOpen;
                onDeclineOpenChange(next);
                if (!next) onDeclineReasonChange?.("");
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer"
              style={{
                background: declineOpen
                  ? "var(--spark-danger-bg)"
                  : "transparent",
                color: "var(--spark-flag-ink)",
                border: "1px solid var(--spark-border)",
                opacity: actingDisabled || declining ? 0.5 : 1,
              }}
              title="Decline this request with an optional reason (d)"
            >
              <X size={13.5} strokeWidth={2} aria-hidden="true" />
              {declining ? "Declining…" : "Decline"}
            </button>
          ) : null}
        </div>

        <div className="flex items-center gap-1 flex-wrap">
          {item.unread && onMarkRead ? (
            <button
              type="button"
              onClick={() => onMarkRead(item)}
              className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer spark-row-hover"
              style={{
                background: "transparent",
                color: "var(--spark-text-secondary)",
                border: "none",
              }}
              title="Clear unread indicator without dismissing"
            >
              <CheckCheck size={13} strokeWidth={1.85} aria-hidden="true" />
              Mark read
            </button>
          ) : null}

          {onDismiss ? (
            <button
              type="button"
              onClick={() => onDismiss(item)}
              className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer spark-row-hover"
              style={{
                background: "transparent",
                color: "var(--spark-text-secondary)",
                border: "none",
              }}
              title="Dismiss from inbox & mark read (e)"
            >
              <EyeOff size={13} strokeWidth={1.85} aria-hidden="true" />
              Dismiss
            </button>
          ) : null}
        </div>
      </div>

      {/* Inline expandable decline reason panel */}
      {actionable && declineOpen ? (
        <div
          className="px-5 py-3.5 space-y-2.5"
          style={{
            borderBottom: "1px solid var(--spark-border)",
            background: "var(--spark-danger-bg)",
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <p
              className="text-xs font-semibold m-0"
              style={{ color: "var(--spark-text)" }}
            >
              Decline reason (optional — shared with the requester)
            </p>
            <button
              type="button"
              onClick={() => {
                onDeclineOpenChange?.(false);
                onDeclineReasonChange?.("");
              }}
              className="text-xs underline cursor-pointer"
              style={{ color: "var(--spark-text-secondary)" }}
            >
              Cancel
            </button>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {DECLINE_REASON_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => onDeclineReasonChange?.(preset)}
                className="px-2.5 py-1 rounded-full text-xs font-medium transition cursor-pointer"
                style={{
                  background:
                    declineReason === preset
                      ? "var(--spark-selected-bg)"
                      : "var(--spark-surface)",
                  color:
                    declineReason === preset
                      ? "var(--spark-selected-ink)"
                      : "var(--spark-text-secondary)",
                  border: "1px solid var(--spark-border)",
                }}
              >
                {preset}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <input
              autoFocus={
                typeof window !== "undefined" &&
                Boolean(window.matchMedia?.("(pointer: fine)")?.matches)
              }
              type="text"
              value={declineReason}
              onChange={(e) => onDeclineReasonChange?.(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !declining) {
                  e.preventDefault();
                  onConfirmDecline?.(item, declineReason);
                } else if (e.key === "Escape") {
                  e.preventDefault();
                  onDeclineOpenChange?.(false);
                  onDeclineReasonChange?.("");
                }
              }}
              placeholder="e.g., Store requested next Saturday instead"
              aria-label="Decline reason"
              className="flex-1 min-w-[220px] rounded-lg px-3 py-1.5 text-xs"
              style={{
                background: "var(--spark-field-bg, var(--spark-surface))",
                border: "1px solid var(--spark-border)",
                color: "var(--spark-text)",
              }}
            />
            <button
              type="button"
              disabled={declining}
              onClick={() => onConfirmDecline?.(item, declineReason)}
              className="px-3.5 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer"
              style={{
                background: "var(--spark-badge-alert-bg)",
                color: "var(--spark-badge-alert-ink)",
                border: "none",
                opacity: declining ? 0.55 : 1,
              }}
            >
              {declining ? "Declining…" : "Confirm decline"}
            </button>
          </div>
        </div>
      ) : null}

      {/* Structured detail body */}
      <div className="px-5 py-4 space-y-4 overflow-y-auto flex-1 min-h-0">
        {enrichment?.declineReason ? (
          <div
            className="rounded-xl px-3.5 py-2.5 text-xs space-y-1"
            style={{
              background: "var(--spark-danger-bg)",
              border: "1px solid var(--spark-danger-border)",
            }}
          >
            <p
              className="font-semibold m-0"
              style={{ color: "var(--spark-flag-ink)" }}
            >
              Recorded decline reason
            </p>
            <p className="m-0" style={{ color: "var(--spark-text)" }}>
              {enrichment.declineReason}
            </p>
          </div>
        ) : null}

        <dl
          className="text-sm m-0"
          style={{ borderTop: RULE }}
        >
          {/* Date & Time */}
          <div
            className="grid grid-cols-[108px_minmax(0,1fr)] gap-3 py-2.5 items-start"
            style={{ borderBottom: RULE }}
          >
            <dt
              className="text-xs font-medium pt-0.5 inline-flex items-center gap-1.5"
              style={{ color: "var(--spark-text-meta)" }}
            >
              <Calendar size={12.5} strokeWidth={1.75} aria-hidden="true" />
              When
            </dt>
            <dd className="min-w-0 m-0 space-y-0.5">
              <p
                className="text-sm font-semibold tab-num m-0"
                style={{ color: "var(--spark-text)" }}
              >
                {item.dateLabel}
              </p>
              {item.timeLabel ? (
                <p
                  className="text-xs tab-num m-0 inline-flex items-center gap-1"
                  style={{ color: "var(--spark-text-secondary)" }}
                >
                  <Clock size={12} strokeWidth={1.75} aria-hidden="true" />
                  {item.timeLabel}
                </p>
              ) : null}
            </dd>
          </div>

          {/* Venue, Market & Address */}
          <div
            className="grid grid-cols-[108px_minmax(0,1fr)] gap-3 py-2.5 items-start"
            style={{ borderBottom: RULE }}
          >
            <dt
              className="text-xs font-medium pt-0.5 inline-flex items-center gap-1.5"
              style={{ color: "var(--spark-text-meta)" }}
            >
              <MapPin size={12.5} strokeWidth={1.75} aria-hidden="true" />
              Location
            </dt>
            <dd className="min-w-0 m-0 space-y-1">
              <p
                className="text-xs font-semibold m-0"
                style={{ color: "var(--spark-text)" }}
              >
                {marketDisplay || "Market TBD"}
              </p>
              {item.address ? (
                <p
                  className="text-xs m-0 break-words inline-flex items-center gap-1 flex-wrap"
                  style={{ color: "var(--spark-text-secondary)" }}
                >
                  <span>{item.address}</span>
                  <CopyMicroButton
                    value={item.address}
                    label="Copy store address"
                    alwaysVisible
                  />
                </p>
              ) : null}
            </dd>
          </div>

          {/* Status & Activation Type */}
          <div
            className="grid grid-cols-[108px_minmax(0,1fr)] gap-3 py-2.5 items-start"
            style={{ borderBottom: RULE }}
          >
            <dt
              className="text-xs font-medium pt-0.5"
              style={{ color: "var(--spark-text-meta)" }}
            >
              Status
            </dt>
            <dd className="min-w-0 m-0 flex items-center gap-1.5 flex-wrap">
              <span
                className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold"
                style={{
                  background: meta.badgeBg,
                  color: meta.tone,
                }}
              >
                {item.statusLabel}
              </span>
              {item.requestType ? (
                <span
                  className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium"
                  style={{
                    background: "var(--spark-surface-2)",
                    border: "1px solid var(--spark-border)",
                    color: "var(--spark-text-secondary)",
                  }}
                >
                  {item.requestType}
                </span>
              ) : null}
              {item.schedulingStatus ? (
                <span
                  className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium"
                  style={{
                    background: "var(--spark-surface-2)",
                    border: "1px solid var(--spark-border)",
                    color: "var(--spark-text-secondary)",
                  }}
                >
                  {item.schedulingStatus}
                </span>
              ) : null}
            </dd>
          </div>

          {/* Requester & On-site Contact */}
          <div
            className="grid grid-cols-[108px_minmax(0,1fr)] gap-3 py-2.5 items-start"
            style={{ borderBottom: RULE }}
          >
            <dt
              className="text-xs font-medium pt-0.5 inline-flex items-center gap-1.5"
              style={{ color: "var(--spark-text-meta)" }}
            >
              <User size={12.5} strokeWidth={1.75} aria-hidden="true" />
              Requester
            </dt>
            <dd className="min-w-0 m-0 space-y-0.5">
              <p
                className="text-xs font-semibold m-0"
                style={{ color: "var(--spark-text)" }}
              >
                {item.requester}
              </p>
              {enrichment?.requestorEmail ? (
                <p
                  className="text-xs m-0 truncate"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  {enrichment.requestorEmail}
                </p>
              ) : null}
              {enrichment?.onsitePoc ? (
                <p
                  className="text-xs m-0 pt-0.5"
                  style={{ color: "var(--spark-text-secondary)" }}
                >
                  Store contact: {enrichment.onsitePoc}
                  {enrichment.storeManagerPhone
                    ? ` · ${enrichment.storeManagerPhone}`
                    : ""}
                </p>
              ) : null}
            </dd>
          </div>

          {/* Products / SKUs */}
          {products.length > 0 || enrichment?.casesToBeShipped ? (
            <div
              className="grid grid-cols-[108px_minmax(0,1fr)] gap-3 py-2.5 items-start"
              style={{ borderBottom: RULE }}
            >
              <dt
                className="text-xs font-medium pt-0.5 inline-flex items-center gap-1.5"
                style={{ color: "var(--spark-text-meta)" }}
              >
                <Package size={12.5} strokeWidth={1.75} aria-hidden="true" />
                Products
              </dt>
              <dd className="min-w-0 m-0 space-y-1.5">
                {products.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {products.map((sku) => (
                      <span
                        key={sku}
                        className="text-xs px-2 py-0.5 rounded-md font-medium"
                        style={{
                          background: "var(--spark-surface-2)",
                          border: "1px solid var(--spark-border)",
                          color: "var(--spark-text)",
                        }}
                      >
                        {sku}
                      </span>
                    ))}
                  </div>
                ) : null}
                {enrichment?.casesToBeShipped ? (
                  <p
                    className="text-xs m-0 tab-num"
                    style={{ color: "var(--spark-text-secondary)" }}
                  >
                    Cases to ship: {enrichment.casesToBeShipped}
                  </p>
                ) : null}
              </dd>
            </div>
          ) : null}

          {/* Staffing state */}
          <div
            className="grid grid-cols-[108px_minmax(0,1fr)] gap-3 py-2.5 items-start"
            style={{ borderBottom: RULE }}
          >
            <dt
              className="text-xs font-medium pt-0.5 inline-flex items-center gap-1.5"
              style={{ color: "var(--spark-text-meta)" }}
            >
              <Users size={12.5} strokeWidth={1.75} aria-hidden="true" />
              Staffing
            </dt>
            <dd className="min-w-0 m-0 space-y-2">
              {roster.length > 0 ? (
                <ul className="space-y-1.5 m-0 p-0 list-none">
                  {roster.map((ba) => {
                    const display = isClient
                      ? clientSafeBaName(ba.rawName)
                      : ba.rawName;
                    const badgeStyle =
                      ba.state === "confirmed"
                        ? {
                            background: "var(--spark-ok-bg)",
                            color: "var(--spark-ok-ink)",
                          }
                        : ba.state === "accepted"
                          ? {
                              background: "var(--spark-info-bg)",
                              color: "var(--spark-info-ink)",
                            }
                          : {
                              background: "var(--spark-surface-2)",
                              color: "var(--spark-text-secondary)",
                            };
                    const stateLabel =
                      ba.state === "confirmed"
                        ? "Confirmed"
                        : ba.state === "accepted"
                          ? "Accepted"
                          : "Invited";
                    return (
                      <li
                        key={ba.uuid || display}
                        className="flex items-center justify-between gap-2"
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          {ba.headshotUrl &&
                          !isClient &&
                          !brokenHeadshots.has(ba.headshotUrl) ? (
                            <img
                              src={ba.headshotUrl}
                              alt={display}
                              onError={(e) => {
                                handleThumbError(
                                  e.currentTarget,
                                  ba.headshotUrl,
                                );
                                if (
                                  e.currentTarget.dataset.sparkThumbStep ===
                                    "done" &&
                                  ba.headshotUrl
                                ) {
                                  const failedUrl = ba.headshotUrl;
                                  setBrokenHeadshots((prev) => {
                                    if (prev.has(failedUrl)) return prev;
                                    const next = new Set(prev);
                                    next.add(failedUrl);
                                    return next;
                                  });
                                }
                              }}
                              className="w-6 h-6 rounded-md object-cover shrink-0"
                            />
                          ) : (
                            <span
                              className="spark-avatar text-xs shrink-0"
                              style={{
                                width: 26,
                                height: 26,
                                fontSize: "0.75rem",
                                borderRadius: 6,
                              }}
                            >
                              {ba.initials}
                            </span>
                          )}
                          <span className="min-w-0">
                            <span
                              className="block text-xs font-semibold truncate"
                              style={{ color: "var(--spark-text)" }}
                            >
                              {display}
                            </span>
                            {!isClient && ba.rating != null && ba.rating > 0 ? (
                              <span
                                className="block text-xs tab-num"
                                style={{ color: "var(--spark-text-meta)" }}
                              >
                                {ba.rating.toFixed(1)} rating
                              </span>
                            ) : null}
                          </span>
                        </span>
                        <span
                          className="text-xs font-semibold px-2 py-0.5 rounded-full shrink-0"
                          style={badgeStyle}
                        >
                          {stateLabel}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <div className="flex items-center gap-2 flex-wrap">
                  <span
                    className="text-xs font-medium tab-num"
                    style={{
                      color:
                        assignedCount > 0
                          ? "var(--spark-text)"
                          : "var(--spark-text-secondary)",
                    }}
                  >
                    {assignedCount > 0
                      ? `${confirmedCount} confirmed · ${assignedCount} assigned`
                      : loadingDetail
                        ? "Checking shift roster…"
                        : "Unassigned · ready to staff after approval"}
                  </span>
                  {openShifts > 0 ? (
                    <span
                      className="text-xs font-semibold px-2 py-0.5 rounded-full tab-num"
                      style={{
                        background: "var(--spark-warn-badge-bg)",
                        color: "var(--spark-warn-badge-ink)",
                      }}
                    >
                      {openShifts} open shift{openShifts === 1 ? "" : "s"}
                    </span>
                  ) : null}
                  {enrichment?.baCount && enrichment.baCount > 1 ? (
                    <span
                      className="text-xs tab-num"
                      style={{ color: "var(--spark-text-meta)" }}
                    >
                      ({enrichment.baCount} requested)
                    </span>
                  ) : null}
                </div>
              )}
            </dd>
          </div>

          {/* Notes */}
          {enrichment?.notes ? (
            <div
              className="grid grid-cols-[108px_minmax(0,1fr)] gap-3 py-2.5 items-start"
              style={{ borderBottom: RULE }}
            >
              <dt
                className="text-xs font-medium pt-0.5"
                style={{ color: "var(--spark-text-meta)" }}
              >
                Notes
              </dt>
              <dd
                className="min-w-0 m-0 text-xs leading-relaxed whitespace-pre-wrap"
                style={{ color: "var(--spark-text)" }}
              >
                {enrichment.notes}
              </dd>
            </div>
          ) : null}
        </dl>

        {/* Timeline / recent activity */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h3
              className="text-xs font-semibold m-0"
              style={{ color: "var(--spark-text-secondary)" }}
            >
              Timeline
            </h3>
            {loadingDetail ? (
              <span
                className="text-xs"
                style={{ color: "var(--spark-text-meta)" }}
              >
                Refreshing details…
              </span>
            ) : null}
          </div>
          {timeline.length > 0 ? (
            <ol className="space-y-1.5 m-0 p-0 list-none">
              {timeline.map((entry) => (
                <li
                  key={entry.uuid}
                  className="flex items-baseline justify-between gap-3 text-xs py-1 px-2.5 rounded-lg"
                  style={{
                    background: "var(--spark-surface-2)",
                    border: "1px solid var(--spark-hairline, var(--spark-border))",
                  }}
                >
                  <span
                    className="min-w-0 truncate"
                    style={{ color: "var(--spark-text)" }}
                  >
                    {entry.summary}
                    {entry.actorName ? (
                      <span style={{ color: "var(--spark-text-meta)" }}>
                        {" "}
                        · {entry.actorName}
                      </span>
                    ) : null}
                  </span>
                  <span
                    className="text-xs tab-num shrink-0"
                    style={{ color: "var(--spark-text-meta)" }}
                  >
                    {formatRelativeAgo(entry.createdAt)}
                  </span>
                </li>
              ))}
            </ol>
          ) : (
            <div
              className="flex items-baseline justify-between gap-3 text-xs py-1.5 px-2.5 rounded-lg"
              style={{
                background: "var(--spark-surface-2)",
                border: "1px solid var(--spark-hairline, var(--spark-border))",
              }}
            >
              <span style={{ color: "var(--spark-text-secondary)" }}>
                {item.kind === "declined"
                  ? "Request declined and queued for follow-up"
                  : `Request submitted by ${item.requester}`}
              </span>
              <span
                className="text-xs tab-num shrink-0"
                style={{ color: "var(--spark-text-meta)" }}
              >
                {formatRelativeAgo(item.whenIso) || "—"}
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Quiet keyboard triage footer */}
      <div
        className="px-5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs mono shrink-0"
        style={{
          borderTop: "1px solid var(--spark-border)",
          background: "var(--spark-surface-2)",
          color: "var(--spark-text-meta)",
        }}
      >
        <span>
          j / k step{actionable ? " · a approve · d decline" : ""} · e dismiss ·
          Enter full request
        </span>
        {total > 0 ? (
          <span className="tab-num">
            Item {Math.min(index + 1, total)} of {total}
          </span>
        ) : null}
      </div>
    </section>
  );
};

export default InboxDetailPane;
