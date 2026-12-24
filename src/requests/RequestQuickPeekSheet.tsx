import React, { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import {
  ArrowUpRight,
  Check,
  Clock,
  FileText,
  Megaphone,
  MoreHorizontal,
  Pencil,
  Store,
  UserPlus,
  X,
} from "lucide-react";
import { executeAuthenticatedGraphQL } from "@/api/relay/environment";
import { LAYER_PRIORITY, useDismissableLayer } from "@/hooks/useEscapeClose";
import SparkSheet from "@/shared/SparkSheet";
import CopyMicroButton from "@/shared/CopyMicroButton";
import QuickPeekQueueStepper from "@/shared/QuickPeekQueueStepper";
import useSparkRole from "@/hooks/useSparkRole";
import { useViewOnly } from "@/hooks/useViewOnly";
import { useAuthStore } from "@/store/authStore";
import { rememberWorkspaceJumpRecent } from "@/layout/jumpRecents";
import { useStoreSheetStore } from "@/store/storeSheetStore";
import { clientSafeBaName } from "@/utils/clientSafeBaName";
import { pickHeroImage } from "@/utils/recapFileUrl";
import RecapPhotoImg from "@/recap/RecapPhotoImg";
import { handleThumbError } from "@/utils/thumb";
import {
  resolveQuickPeekKeyAction,
  type QuickPeekItem,
} from "./quickPeekNav";
import {
  registerRequestQuickPeekPrefetcher,
  type RequestQuickPeekPrefetchTarget,
} from "./requestQuickPeekPrefetch";
import { isEditableElement } from "./trackerKeyboardNav";

const STATUS_TONE: Record<string, string> = {
  done: "chip chip-lime",
  scheduled: "chip chip-sky",
  approved: "chip chip-purple",
  queue: "chip chip-gold",
  pending: "chip chip-orange",
};

const REQUEST_PEEK_DETAIL_QUERY = `
  query RequestQuickPeekDetail($uuid: ID!) {
    request(uuid: $uuid) {
      id
      uuid
      notes
      onsitePoc
      storeManagerName
      casesToBeShipped
      events {
        id
        uuid
        recaps {
          uuid
          name
          approved
          totalEngagements
          productsSold
          recapFiles {
            file
          }
        }
        customRecaps {
          uuid
          name
          approved
          totalEngagements
          consumersSampled
          soldUnits
          heroImageUrl
          customRecapFilesCount
        }
      }
    }
  }
`;

const REQUEST_PEEK_ROSTER_QUERY = `
  query RequestQuickPeekRoster($eventId: ID!) {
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
            address
            user {
              firstName
              lastName
              email
            }
          }
        }
      }
    }
  }
`;

interface PeekBaEntry {
  uuid: string;
  rawName: string;
  initials: string;
  headshotUrl: string | null;
  rating: number | null;
  state: "confirmed" | "accepted" | "invited";
}

interface PeekRecapEntry {
  uuid: string;
  viewPath: string;
  name: string;
  approved: boolean;
  sampled: number | null;
  sold: number | null;
  fileCount: number;
  heroUrl: string | null;
}

interface PeekEnrichment {
  notes: string | null;
  onsitePoc: string | null;
  casesToBeShipped: number | null;
  roster: PeekBaEntry[];
  recaps: PeekRecapEntry[];
}

const PEEK_DETAIL_CACHE = new Map<string, PeekEnrichment>();
const PEEK_IN_FLIGHT = new Map<string, Promise<PeekEnrichment | null>>();

function peekCacheKeyFor(uuid: string, eventId?: string | null): string {
  return `${uuid}|${eventId ?? ""}`;
}

async function fetchAndCachePeekDetail(item: {
  uuid: string;
  eventId?: string | null;
  venue?: string | null;
}): Promise<PeekEnrichment | null> {
  const key = peekCacheKeyFor(item.uuid, item.eventId);
  const hit = PEEK_DETAIL_CACHE.get(key);
  if (hit) return hit;
  const inflight = PEEK_IN_FLIGHT.get(key);
  if (inflight) return inflight;

  const task = (async (): Promise<PeekEnrichment | null> => {
    try {
      const preknownEventId = item.eventId || null;
      const [reqRes, preloadedRosterRes] = preknownEventId
        ? await Promise.all([
            executeAuthenticatedGraphQL<RawPeekDetailPayload>(
              REQUEST_PEEK_DETAIL_QUERY,
              { uuid: item.uuid },
            ),
            executeAuthenticatedGraphQL<RawPeekRosterPayload>(
              REQUEST_PEEK_ROSTER_QUERY,
              { eventId: preknownEventId },
            ).catch(() => null),
          ])
        : [
            await executeAuthenticatedGraphQL<RawPeekDetailPayload>(
              REQUEST_PEEK_DETAIL_QUERY,
              { uuid: item.uuid },
            ),
            null,
          ];
      const reqData = reqRes.data?.request;
      const resolvedEventId =
        preknownEventId ||
        reqData?.events?.find((ev) => ev?.id)?.id ||
        null;

      let roster: PeekBaEntry[] = [];
      if (resolvedEventId) {
        const rosterRes = preknownEventId
          ? preloadedRosterRes
          : await executeAuthenticatedGraphQL<RawPeekRosterPayload>(
              REQUEST_PEEK_ROSTER_QUERY,
              { eventId: resolvedEventId },
            ).catch(() => null);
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
            const state: PeekBaEntry["state"] = n.confirmedAt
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

      const recaps: PeekRecapEntry[] = [];
      for (const ev of reqData?.events ?? []) {
        if (!ev) continue;
        for (const cr of ev.customRecaps ?? []) {
          if (!cr?.uuid) continue;
          recaps.push({
            uuid: String(cr.uuid),
            viewPath: `/recap/view-custom/${cr.uuid}`,
            name: cr.name?.trim() || item.venue || "Field recap",
            approved: Boolean(cr.approved),
            sampled: cr.consumersSampled ?? cr.totalEngagements ?? null,
            sold: cr.soldUnits ?? null,
            fileCount: cr.customRecapFilesCount ?? 0,
            heroUrl: cr.heroImageUrl ?? null,
          });
        }
        for (const lr of ev.recaps ?? []) {
          if (!lr?.uuid) continue;
          const validFiles = (lr.recapFiles ?? []).filter(
            (f): f is { file: string } => Boolean(f?.file),
          );
          recaps.push({
            uuid: String(lr.uuid),
            viewPath: `/recap/view/${lr.uuid}`,
            name: lr.name?.trim() || item.venue || "Field recap",
            approved: Boolean(lr.approved),
            sampled: lr.totalEngagements ?? null,
            sold: lr.productsSold ?? null,
            fileCount: validFiles.length,
            heroUrl: pickHeroImage(validFiles),
          });
        }
      }

      const next: PeekEnrichment = {
        notes: reqData?.notes?.trim() || null,
        onsitePoc:
          reqData?.onsitePoc?.trim() ||
          reqData?.storeManagerName?.trim() ||
          null,
        casesToBeShipped: reqData?.casesToBeShipped ?? null,
        roster,
        recaps,
      };
      if (PEEK_DETAIL_CACHE.size >= 150) {
        const oldest = PEEK_DETAIL_CACHE.keys().next().value;
        if (oldest) PEEK_DETAIL_CACHE.delete(oldest);
      }
      PEEK_DETAIL_CACHE.set(key, next);
      return next;
    } catch {
      return null;
    } finally {
      PEEK_IN_FLIGHT.delete(key);
    }
  })();

  PEEK_IN_FLIGHT.set(key, task);
  return task;
}

function prefetchPeekDetail(
  item: RequestQuickPeekPrefetchTarget | null | undefined,
): void {
  if (!item?.uuid) return;
  const key = peekCacheKeyFor(item.uuid, item.eventId);
  if (PEEK_DETAIL_CACHE.has(key) || PEEK_IN_FLIGHT.has(key)) return;
  void fetchAndCachePeekDetail(item);
}

registerRequestQuickPeekPrefetcher(prefetchPeekDetail);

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

type RawPeekDetailPayload = {
  request?: {
    notes?: string | null;
    onsitePoc?: string | null;
    storeManagerName?: string | null;
    casesToBeShipped?: number | null;
    events?: Array<{
      id?: string | null;
      recaps?: Array<{
        uuid?: string | null;
        name?: string | null;
        approved?: boolean | null;
        totalEngagements?: number | null;
        productsSold?: number | null;
        recapFiles?: Array<{ file?: string | null } | null> | null;
      } | null> | null;
      customRecaps?: Array<{
        uuid?: string | null;
        name?: string | null;
        approved?: boolean | null;
        totalEngagements?: number | null;
        consumersSampled?: number | null;
        soldUnits?: number | null;
        heroImageUrl?: string | null;
        customRecapFilesCount?: number | null;
      } | null> | null;
    } | null> | null;
  } | null;
};

type RawPeekRosterPayload = {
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
            email?: string | null;
          } | null;
        } | null;
      } | null;
    } | null> | null;
  } | null;
};

export const RequestQuickPeekSheet: React.FC<{
  open: boolean;
  onOpenChange: (open: boolean) => void;
  item: QuickPeekItem | null;
  nextItem?: QuickPeekItem | null;
  index: number;
  total: number;
  onStep: (delta: 1 | -1) => void;
  onOpenFull: (item: QuickPeekItem) => void;
  onEdit?: (item: QuickPeekItem) => void;
  onApprove?: (item: QuickPeekItem) => void;
  onDecline?: (item: QuickPeekItem) => void;
  onInviteBa?: (item: QuickPeekItem) => void;
  onPostBoard?: (item: QuickPeekItem) => void;
  approving?: boolean;
  enableHotkeys?: boolean;
  extraContent?: React.ReactNode;
  /** Render inside the default slide-over `SparkSheet` or as a docked split-pane inspector. */
  mode?: "sheet" | "docked";
}> = ({
  open,
  onOpenChange,
  item,
  nextItem,
  index,
  total,
  onStep,
  onOpenFull,
  onEdit: edit,
  onApprove: approve,
  onDecline: decline,
  onInviteBa,
  onPostBoard,
  approving = false,
  enableHotkeys = true,
  extraContent,
  mode = "sheet",
}) => {
  const navigate = useNavigate();
  const { isClient } = useSparkRole();
  const viewOnly = useViewOnly();
  const onEdit = viewOnly ? undefined : edit;
  const onApprove = viewOnly ? undefined : approve;
  const onDecline = viewOnly ? undefined : decline;
  const tenantId = useAuthStore((s) => s.tenantId);
  const openStoreSheet = useStoreSheetStore((s) => s.openStoreSheet);

  useEffect(() => {
    if (!open || !item?.uuid || !tenantId || !item.fullHref) return;
    rememberWorkspaceJumpRecent(String(tenantId), {
      id: `req-${item.uuid}`,
      label: `${item.reqLabel} · ${item.venue || "Request"}`,
      hint: [item.dateLabel, item.statusLabel].filter(Boolean).join(" · "),
      to: item.fullHref,
    });
  }, [open, item?.uuid, item?.reqLabel, item?.venue, item?.dateLabel, item?.statusLabel, item?.fullHref, tenantId]);

  const cacheKey = item ? peekCacheKeyFor(item.uuid, item.eventId) : "";
  const [enrichment, setEnrichment] = useState<PeekEnrichment | null>(() =>
    cacheKey ? (PEEK_DETAIL_CACHE.get(cacheKey) ?? null) : null,
  );
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [brokenHeadshots, setBrokenHeadshots] = useState<Set<string>>(
    () => new Set(),
  );
  const menuRef = useRef<HTMLDivElement | null>(null);

  useDismissableLayer(menuOpen, () => setMenuOpen(false), menuRef, {
    priority: LAYER_PRIORITY.MENU,
  });

  useEffect(() => {
    setMenuOpen(false);
  }, [open, item?.uuid]);

  useEffect(() => {
    if (open && nextItem?.uuid) {
      prefetchPeekDetail(nextItem);
    }
  }, [open, nextItem]);

  useEffect(() => {
    if (!open || !item?.uuid) {
      setEnrichment(null);
      setLoadingDetail(false);
      return;
    }
    const cached = PEEK_DETAIL_CACHE.get(cacheKey);
    if (cached) {
      setEnrichment(cached);
      setLoadingDetail(false);
      return;
    }
    setEnrichment(null);
    let cancelled = false;
    setLoadingDetail(true);

    void fetchAndCachePeekDetail(item)
      .then((next) => {
        if (!cancelled && next) {
          setEnrichment(next);
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingDetail(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, item, cacheKey]);

  const canInviteBa = Boolean(!isClient && item?.eventId && onInviteBa);
  const canPostBoard = Boolean(!isClient && item?.eventId && onPostBoard);

  useEffect(() => {
    if (!open || !item || !enableHotkeys) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (isEditableElement(e.target)) return;
      const action = resolveQuickPeekKeyAction(e.key, {
        metaKey: e.metaKey,
        ctrlKey: e.ctrlKey,
        altKey: e.altKey,
      });
      if (!action) return;
      if (action === "next") {
        e.preventDefault();
        onStep(1);
      } else if (action === "prev") {
        e.preventDefault();
        onStep(-1);
      } else if (
        action === "approve" &&
        !approving &&
        item.canApprove &&
        !item.isApprovedOptimistic &&
        onApprove
      ) {
        e.preventDefault();
        onApprove(item);
      } else if (action === "decline" && onDecline) {
        e.preventDefault();
        onDecline(item);
      } else if (action === "invite_ba" && canInviteBa && onInviteBa) {
        e.preventDefault();
        onInviteBa(item);
      } else if (action === "post_board" && canPostBoard && onPostBoard) {
        e.preventDefault();
        onPostBoard(item);
      } else if (action === "open_full") {
        e.preventDefault();
        onOpenFull(item);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    open,
    item,
    enableHotkeys,
    approving,
    canInviteBa,
    canPostBoard,
    onStep,
    onApprove,
    onDecline,
    onInviteBa,
    onPostBoard,
    onOpenFull,
  ]);

  if (!item) return null;

  const chipClass =
    STATUS_TONE[item.statusSlug.toLowerCase()] ?? "chip chip-muted";
  const roster = enrichment?.roster ?? [];
  const recaps = enrichment?.recaps ?? [];

  const canApproveNow = Boolean(
    item.canApprove && !item.isApprovedOptimistic && onApprove,
  );
  const canDeclineNow = Boolean(onDecline && !item.isApprovedOptimistic);

  const stickyFooter = (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="flex flex-wrap items-center gap-2">
        {canApproveNow && onApprove ? (
          <button
            type="button"
            disabled={approving}
            onClick={() => onApprove(item)}
            className="spark-btn-primary !py-2 !px-3.5 !text-xs"
          >
            <Check size={14} strokeWidth={1.75} />
            {approving ? "Approving…" : "Approve (a)"}
          </button>
        ) : null}
        {canDeclineNow && onDecline ? (
          <button
            type="button"
            disabled={approving}
            onClick={() => onDecline(item)}
            className="spark-btn-ghost !py-2 !px-3.5 !text-xs"
            style={{
              color: "var(--spark-flag-ink)",
              borderColor: "rgba(210,72,27,0.4)",
            }}
          >
            <X size={14} strokeWidth={1.75} />
            Decline
          </button>
        ) : null}
        {!canApproveNow && !canDeclineNow ? (
          <span
            className="text-xs mono"
            style={{ color: "var(--spark-text-meta)" }}
          >
            j / k step · Enter full view · Esc close
          </span>
        ) : null}
      </div>
      <button
        type="button"
        onClick={() => onOpenFull(item)}
        className={
          canApproveNow || canDeclineNow
            ? "spark-btn-ghost !py-2 !px-3 !text-xs"
            : "spark-btn-primary !py-2 !px-3.5 !text-xs"
        }
      >
        Open full view
        <ArrowUpRight size={14} strokeWidth={1.75} />
      </button>
    </div>
  );

  const headerControls = (
    <div className="inline-flex items-center gap-1">
      <QuickPeekQueueStepper
        index={index}
        total={total}
        onPrev={() => onStep(-1)}
        onNext={() => onStep(1)}
        prevAriaLabel="Previous row (k)"
        nextAriaLabel="Next row (j)"
      />
      <button
        type="button"
        onClick={() => onOpenFull(item)}
        aria-label="Open full view"
        title="Open full view (Enter)"
        className="w-7 h-7 rounded-lg grid place-items-center transition hover:bg-[rgba(var(--spark-ink-rgb),0.06)] cursor-pointer"
        style={{
          color: "var(--spark-text-secondary)",
          border: "1px solid var(--spark-border)",
          background: "var(--spark-surface)",
        }}
      >
        <ArrowUpRight size={14} strokeWidth={1.75} aria-hidden="true" />
      </button>
      <div ref={menuRef} className="relative">
        <button
          type="button"
          onClick={() => setMenuOpen((v) => !v)}
          aria-label="More request actions"
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          title="More request actions"
          className="w-7 h-7 rounded-lg grid place-items-center transition hover:bg-[rgba(var(--spark-ink-rgb),0.06)] cursor-pointer"
          style={{
            color: "var(--spark-text-secondary)",
            border: "1px solid var(--spark-border)",
            background: menuOpen ? "var(--spark-surface-2)" : "var(--spark-surface)",
          }}
        >
          <MoreHorizontal size={14} strokeWidth={1.75} aria-hidden="true" />
        </button>
        {menuOpen ? (
          <div
            role="menu"
            aria-label="Request actions"
            className="absolute right-0 mt-1.5 z-50 w-52 rounded-xl p-1.5 flex flex-col gap-0.5"
            style={{
              background: "var(--spark-surface)",
              border: "1px solid var(--spark-border)",
              boxShadow: "var(--spark-elev-2, 0 12px 32px rgba(0,0,0,0.2))",
            }}
          >
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMenuOpen(false);
                onOpenFull(item);
              }}
              className="flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-left spark-row-hover cursor-pointer"
              style={{ color: "var(--spark-text)" }}
            >
              <ArrowUpRight size={13} strokeWidth={1.75} aria-hidden="true" />
              <span>Open full view</span>
            </button>
            {item.editHref && onEdit ? (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  onEdit(item);
                }}
                className="flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-left spark-row-hover cursor-pointer"
                style={{ color: "var(--spark-text)" }}
              >
                <Pencil size={13} strokeWidth={1.75} aria-hidden="true" />
                <span>Edit</span>
              </button>
            ) : null}
            {item.venue && item.venue !== "—" ? (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  if (mode === "sheet") onOpenChange(false);
                  openStoreSheet({
                    requestId: item.id,
                    storeName: item.venue,
                    address: item.address ?? undefined,
                    fallbackTitle: item.venue,
                  });
                }}
                className="flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-left spark-row-hover cursor-pointer"
                style={{ color: "var(--spark-text)" }}
              >
                <Store size={13} strokeWidth={1.75} aria-hidden="true" />
                <span>Store history</span>
              </button>
            ) : null}
            {!isClient && (canInviteBa || canPostBoard) ? (
              <div
                className="my-1"
                role="separator"
                style={{
                  borderTop: "1px solid var(--spark-hairline, var(--spark-border))",
                }}
              />
            ) : null}
            {!isClient && canInviteBa && onInviteBa ? (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  onInviteBa(item);
                }}
                className="flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-left spark-row-hover cursor-pointer"
                style={{ color: "var(--spark-text)" }}
              >
                <UserPlus size={13} strokeWidth={1.75} aria-hidden="true" />
                <span>Invite BA</span>
              </button>
            ) : null}
            {!isClient && canPostBoard && onPostBoard ? (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  onPostBoard(item);
                }}
                className="flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-left spark-row-hover cursor-pointer"
                style={{ color: "var(--spark-text)" }}
              >
                <Megaphone size={13} strokeWidth={1.75} aria-hidden="true" />
                <span>Post to board</span>
              </button>
            ) : null}
            {item.reportHref ? (
              <>
                <div
                  className="my-1"
                  role="separator"
                  style={{
                    borderTop: "1px solid var(--spark-hairline, var(--spark-border))",
                  }}
                />
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    onOpenChange(false);
                    navigate(item.reportHref!);
                  }}
                  className="flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-left spark-row-hover cursor-pointer"
                  style={{ color: "var(--spark-text)" }}
                >
                  <FileText size={13} strokeWidth={1.75} aria-hidden="true" />
                  <span>Campaign report</span>
                </button>
              </>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );

  const inspectorBody = (
      <div className="space-y-4 spark-scale">
        {/* Status & metadata pills */}
        <div className="flex flex-wrap items-center gap-1.5">
          <span className={`${chipClass} chip-sm`}>
            {item.isApprovedOptimistic ? "Approved" : item.statusLabel}
          </span>
          {item.reqLabel ? (
            <span className="inline-flex items-center gap-0.5 text-xs tab-num px-1.5 py-0.5 rounded-md" style={{ color: "var(--spark-text-meta)", border: "1px solid var(--spark-hairline, var(--spark-border))" }}>
              {item.reqLabel}
              <CopyMicroButton value={item.reqLabel} label="Copy request code" alwaysVisible />
            </span>
          ) : null}
          {item.type && item.type !== "—" ? (
            <span className="chip chip-muted chip-sm">{item.type}</span>
          ) : null}
          {item.schedulingStatusLabel ? (
            <span className="chip chip-muted chip-sm">
              {item.schedulingStatusLabel}
            </span>
          ) : null}
          {item.staffingSummary ? (
            <span
              className={`chip chip-sm ${
                item.staffingSummary.toLowerCase().includes("no ba")
                  ? "chip-gold"
                  : "chip-lime"
              }`}
            >
              {item.staffingSummary}
            </span>
          ) : null}
          {item.openShiftsOpen && item.openShiftsOpen > 0 ? (
            <span className="chip chip-gold chip-sm tab-num">
              {item.openShiftsOpen} open shift
              {item.openShiftsOpen === 1 ? "" : "s"}
            </span>
          ) : null}
          {item.recapSummary ? (
            <span
              className={`chip chip-sm ${
                item.recapSummary.toLowerCase().includes("due")
                  ? "chip-orange"
                  : "chip-lime"
              }`}
            >
              {item.recapSummary}
            </span>
          ) : null}
        </div>

        {/* Flat two-column hairline property list */}
        <dl
          className="text-sm m-0"
          style={{
            borderTop: "1px solid var(--spark-hairline, var(--spark-border))",
          }}
        >
          {/* When */}
          <div
            className="grid grid-cols-[96px_minmax(0,1fr)] gap-3 py-2.5 items-start"
            style={{
              borderBottom: "1px solid var(--spark-hairline, var(--spark-border))",
            }}
          >
            <dt className="text-xs font-medium pt-0.5" style={{ color: "var(--spark-text-meta)" }}>
              When
            </dt>
            <dd className="min-w-0 m-0">
              <p className="font-medium tab-num" style={{ color: "var(--spark-text)" }}>
                {item.dateLabel}
              </p>
              {item.timeLabel ? (
                <p
                  className="text-xs mt-0.5 inline-flex items-center gap-1 tab-num"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  <Clock size={12} strokeWidth={1.75} aria-hidden="true" />
                  {item.timeLabel}
                </p>
              ) : null}
            </dd>
          </div>

          {/* Store */}
          {(item.venue || item.market || item.address) ? (
            <div
              className="grid grid-cols-[96px_minmax(0,1fr)] gap-3 py-2.5 items-start"
              style={{
                borderBottom: "1px solid var(--spark-hairline, var(--spark-border))",
              }}
            >
              <dt className="text-xs font-medium pt-0.5" style={{ color: "var(--spark-text-meta)" }}>
                Store
              </dt>
              <dd className="min-w-0 m-0 space-y-1">
                {item.market && item.market !== "—" ? (
                  <p className="font-medium" style={{ color: "var(--spark-text)" }}>
                    {item.market}
                  </p>
                ) : null}
                {item.address ? (
                  <p
                    className="text-xs break-words inline-flex items-center gap-1 flex-wrap"
                    style={{ color: "var(--spark-text-secondary)" }}
                  >
                    <span>{item.address}</span>
                    <CopyMicroButton value={item.address} label="Copy address" alwaysVisible />
                  </p>
                ) : null}
                {item.venue && item.venue !== "—" ? (
                  <div className="pt-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        onOpenChange(false);
                        openStoreSheet({
                          requestId: item.id,
                          storeName: item.venue,
                          address: item.address ?? undefined,
                          fallbackTitle: item.venue,
                        });
                      }}
                      className="spark-btn-ghost !py-1 !px-2.5 !text-xs"
                      title="View store activation history, contacts, and recaps"
                    >
                      <Store size={12} strokeWidth={1.75} aria-hidden="true" />
                      Store history
                    </button>
                  </div>
                ) : null}
              </dd>
            </div>
          ) : null}

          {/* Owner */}
          {item.requester && item.requester !== "—" ? (
            <div
              className="grid grid-cols-[96px_minmax(0,1fr)] gap-3 py-2.5 items-start"
              style={{
                borderBottom: "1px solid var(--spark-hairline, var(--spark-border))",
              }}
            >
              <dt className="text-xs font-medium pt-0.5" style={{ color: "var(--spark-text-meta)" }}>
                Owner
              </dt>
              <dd className="min-w-0 m-0 text-xs font-medium" style={{ color: "var(--spark-text)" }}>
                {item.requester}
              </dd>
            </div>
          ) : null}

          {/* Contact */}
          {enrichment?.onsitePoc ? (
            <div
              className="grid grid-cols-[96px_minmax(0,1fr)] gap-3 py-2.5 items-start"
              style={{
                borderBottom: "1px solid var(--spark-hairline, var(--spark-border))",
              }}
            >
              <dt className="text-xs font-medium pt-0.5" style={{ color: "var(--spark-text-meta)" }}>
                Contact
              </dt>
              <dd className="min-w-0 m-0 text-xs font-medium" style={{ color: "var(--spark-text)" }}>
                {enrichment.onsitePoc}
              </dd>
            </div>
          ) : null}

          {/* Notes */}
          {enrichment?.notes ? (
            <div
              className="grid grid-cols-[96px_minmax(0,1fr)] gap-3 py-2.5 items-start"
              style={{
                borderBottom: "1px solid var(--spark-hairline, var(--spark-border))",
              }}
            >
              <dt className="text-xs font-medium pt-0.5" style={{ color: "var(--spark-text-meta)" }}>
                Notes
              </dt>
              <dd
                className="min-w-0 m-0 text-xs whitespace-pre-wrap line-clamp-3"
                style={{ color: "var(--spark-text-secondary)" }}
              >
                {enrichment.notes}
              </dd>
            </div>
          ) : null}

          {/* Staffing */}
          {(roster.length > 0 || canInviteBa || canPostBoard || loadingDetail) ? (
            <div
              className="grid grid-cols-[96px_minmax(0,1fr)] gap-3 py-2.5 items-start"
              style={{
                borderBottom: "1px solid var(--spark-hairline, var(--spark-border))",
              }}
            >
              <dt className="text-xs font-medium pt-0.5" style={{ color: "var(--spark-text-meta)" }}>
                Staffing
                {roster.length > 0 ? (
                  <span className="ml-1 tab-num opacity-75">({roster.length})</span>
                ) : null}
              </dt>
              <dd className="min-w-0 m-0 space-y-2">
                {roster.length > 0 ? (
                  <ul className="space-y-1.5 m-0 p-0 list-none">
                    {roster.map((ba) => {
                      const display = isClient
                        ? clientSafeBaName(ba.rawName)
                        : ba.rawName;
                      const stateChip =
                        ba.state === "confirmed"
                          ? "chip chip-lime chip-sm"
                          : ba.state === "accepted"
                            ? "chip chip-sky chip-sm"
                            : "chip chip-muted chip-sm";
                      const stateText =
                        ba.state === "confirmed"
                          ? "Confirmed"
                          : ba.state === "accepted"
                            ? "Accepted"
                            : "Invited";
                      const inner = (
                        <>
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
                                className="spark-avatar shrink-0"
                                style={{
                                  width: 24,
                                  height: 24,
                                  fontSize: "0.65rem",
                                  borderRadius: "var(--spark-radius-control)",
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
                                  ★ {ba.rating.toFixed(1)}
                                </span>
                              ) : null}
                            </span>
                          </span>
                          <span className={`${stateChip} shrink-0`}>{stateText}</span>
                        </>
                      );

                      if (!isClient && ba.uuid) {
                        return (
                          <li key={ba.uuid}>
                            <button
                              type="button"
                              onClick={() => {
                                onOpenChange(false);
                                navigate(`/talent?ba=${encodeURIComponent(ba.uuid)}`);
                              }}
                              className="w-full flex items-center justify-between gap-2 px-2 py-1 rounded-md text-left transition hover:bg-[rgba(var(--spark-ink-rgb),0.04)] cursor-pointer"
                              title={`Open ${display}'s ambassador profile`}
                            >
                              {inner}
                            </button>
                          </li>
                        );
                      }
                      return (
                        <li
                          key={ba.uuid || display}
                          className="flex items-center justify-between gap-2 py-0.5"
                        >
                          {inner}
                        </li>
                      );
                    })}
                  </ul>
                ) : loadingDetail ? (
                  <p className="text-xs" style={{ color: "var(--spark-text-meta)" }}>
                    Loading shift roster…
                  </p>
                ) : (
                  <p className="text-xs" style={{ color: "var(--spark-text-meta)" }}>
                    No Brand Ambassador assigned yet.
                  </p>
                )}
                {!isClient && (canInviteBa || canPostBoard) ? (
                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                    {canInviteBa && onInviteBa ? (
                      <button
                        type="button"
                        onClick={() => onInviteBa(item)}
                        className="spark-btn-ghost !py-1 !px-2.5 !text-xs"
                        title="Invite a Brand Ambassador to this shift (i)"
                      >
                        <UserPlus size={12} strokeWidth={1.75} aria-hidden="true" />
                        Invite BA
                      </button>
                    ) : null}
                    {canPostBoard && onPostBoard ? (
                      <button
                        type="button"
                        onClick={() => onPostBoard(item)}
                        className="spark-btn-ghost !py-1 !px-2.5 !text-xs"
                        title="Post shift to the BA job board (b)"
                      >
                        <Megaphone size={12} strokeWidth={1.75} aria-hidden="true" />
                        Post to board
                      </button>
                    ) : null}
                  </div>
                ) : null}
              </dd>
            </div>
          ) : null}

          {/* Recaps */}
          {recaps.length > 0 ? (
            <div
              className="grid grid-cols-[96px_minmax(0,1fr)] gap-3 py-2.5 items-start"
              style={{
                borderBottom: "1px solid var(--spark-hairline, var(--spark-border))",
              }}
            >
              <dt className="text-xs font-medium pt-0.5" style={{ color: "var(--spark-text-meta)" }}>
                Recaps
                {recaps.length > 1 ? (
                  <span className="ml-1 tab-num opacity-75">({recaps.length})</span>
                ) : null}
              </dt>
              <dd className="min-w-0 m-0 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span
                    className="text-xs font-medium inline-flex items-center gap-1"
                    style={{ color: "var(--spark-text-meta)" }}
                  >
                    <FileText size={12} strokeWidth={1.75} aria-hidden="true" />
                    Linked recap{recaps.length > 1 ? `s (${recaps.length})` : ""}
                  </span>
                  {item.reportHref ? (
                    <button
                      type="button"
                      onClick={() => {
                        onOpenChange(false);
                        navigate(item.reportHref!);
                      }}
                      className="text-xs font-medium hover:underline cursor-pointer"
                      style={{ color: "var(--spark-text-secondary)" }}
                    >
                      Campaign report →
                    </button>
                  ) : null}
                </div>
                <div
                  className="divide-y"
                  style={{
                    borderColor: "var(--spark-hairline, var(--spark-border))",
                  }}
                >
                  {recaps.slice(0, 3).map((rc) => (
                    <button
                      key={rc.uuid}
                      type="button"
                      onClick={() => {
                        onOpenChange(false);
                        navigate(rc.viewPath, { state: { from: "/requests/list" } });
                      }}
                      className="w-full flex items-center justify-between gap-2.5 py-2 px-1.5 rounded-md text-left transition hover:bg-[rgba(var(--spark-ink-rgb),0.04)] cursor-pointer"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        {rc.heroUrl ? (
                          <RecapPhotoImg
                            displayUrl={rc.heroUrl}
                            rawUrl={rc.heroUrl}
                            width={400}
                            preferDirectThumb
                            unavailableLabel=""
                            alt={rc.name || "Recap photo"}
                            className="w-9 h-9 rounded-md shrink-0 overflow-hidden"
                          />
                        ) : null}
                        <span className="min-w-0">
                          <span
                            className="block text-xs font-semibold truncate"
                            style={{ color: "var(--spark-text)" }}
                          >
                            {rc.name}
                          </span>
                          <span
                            className="block text-xs tab-num mt-0.5"
                            style={{ color: "var(--spark-text-meta)" }}
                          >
                            {[
                              rc.sampled != null
                                ? `${rc.sampled.toLocaleString("en-US")} sampled`
                                : null,
                              rc.sold != null
                                ? `${rc.sold.toLocaleString("en-US")} sold`
                                : null,
                              rc.fileCount > 0
                                ? `${rc.fileCount} photo${rc.fileCount === 1 ? "" : "s"}`
                                : null,
                            ]
                              .filter(Boolean)
                              .join(" · ") || "Open recap details"}
                          </span>
                        </span>
                      </span>
                      <span className="inline-flex items-center gap-1.5 shrink-0">
                        <span
                          className={`chip chip-sm ${
                            rc.approved ? "chip-lime" : "chip-gold"
                          }`}
                        >
                          {rc.approved ? "Approved" : "In review"}
                        </span>
                        <ArrowUpRight
                          size={13}
                          strokeWidth={1.75}
                          style={{ color: "var(--spark-text-meta)" }}
                        />
                      </span>
                    </button>
                  ))}
                </div>
              </dd>
            </div>
          ) : null}

          {/* SKUs */}
          {item.skus && item.skus.length > 0 ? (
            <div
              className="grid grid-cols-[96px_minmax(0,1fr)] gap-3 py-2.5 items-start"
              style={{
                borderBottom: "1px solid var(--spark-hairline, var(--spark-border))",
              }}
            >
              <dt className="text-xs font-medium pt-0.5 tab-num" style={{ color: "var(--spark-text-meta)" }}>
                SKUs ({item.skus.length})
              </dt>
              <dd className="min-w-0 m-0 flex flex-wrap gap-1.5">
                {item.skus.map((sku) => (
                  <span
                    key={sku}
                    className="text-xs px-2 py-0.5 rounded-md"
                    style={{
                      background: "var(--spark-surface-2, rgba(var(--spark-ink-rgb),0.03))",
                      border: "1px solid var(--spark-hairline, var(--spark-border))",
                      color: "var(--spark-text-secondary)",
                    }}
                  >
                    {sku}
                  </span>
                ))}
              </dd>
            </div>
          ) : null}
        </dl>

        {item.statusNote ? (
          <p
            className="text-xs rounded-md px-3 py-2"
            style={{
              background: "rgba(var(--spark-ink-rgb),0.03)",
              border: "1px solid var(--spark-border)",
              color: "var(--spark-text-secondary)",
            }}
          >
            {item.statusNote}
          </p>
        ) : null}

        {extraContent ? (
          <div
            className="pt-3"
            style={{ borderTop: "1px solid var(--spark-border)" }}
          >
            {extraContent}
          </div>
        ) : null}

        {canApproveNow || canDeclineNow ? (
          <div
            className="pt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs mono"
            style={{
              color: "var(--spark-text-meta)",
            }}
          >
            <span>j / k step rows</span>
            {canApproveNow ? <span>· a approve</span> : null}
            {canInviteBa ? <span>· i invite BA</span> : null}
            {canPostBoard ? <span>· b post board</span> : null}
            <span>· Enter full view</span>
            <span>· Esc close</span>
          </div>
        ) : null}
      </div>
  );

  if (mode === "docked") {
    if (!open) return null;
    return (
      <aside
        data-testid="request-docked-inspector"
        aria-label={`Inspecting ${item.venue || item.reqLabel}`}
        className="spark-card p-4 xl:sticky xl:top-4 max-h-[calc(100dvh-2rem)] overflow-y-auto space-y-4"
      >
        <div
          className="flex items-start justify-between gap-2 pb-3"
          style={{
            borderBottom: "1px solid var(--spark-hairline, var(--spark-border))",
          }}
        >
          <div className="min-w-0">
            <h2 className="display text-base font-bold truncate m-0">
              {item.venue || "Request preview"}
            </h2>
            <p
              className="label-mini m-0 mt-1"
              style={{ color: "var(--spark-text-meta)" }}
            >
              {item.reqLabel}
            </p>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {headerControls}
            <button
              type="button"
              onClick={() => onOpenChange(false)}
              aria-label="Close docked inspector"
              className="w-7 h-7 rounded-lg grid place-items-center transition hover:bg-[rgba(var(--spark-ink-rgb),0.06)] cursor-pointer"
              style={{
                color: "var(--spark-text-secondary)",
                border: "1px solid var(--spark-border)",
                background: "var(--spark-surface)",
              }}
            >
              <X size={13} strokeWidth={2} aria-hidden="true" />
            </button>
          </div>
        </div>
        {inspectorBody}
        <div
          className="pt-3"
          style={{
            borderTop: "1px solid var(--spark-hairline, var(--spark-border))",
          }}
        >
          {stickyFooter}
        </div>
      </aside>
    );
  }

  return (
    <SparkSheet
      open={open}
      onOpenChange={onOpenChange}
      dismissDisabled={approving}
      side="right"
      size="md"
      eyebrow={item.reqLabel}
      title={item.venue || "Request preview"}
      headerActions={headerControls}
      footer={stickyFooter}
    >
      {inspectorBody}
    </SparkSheet>
  );
};

export default RequestQuickPeekSheet;
