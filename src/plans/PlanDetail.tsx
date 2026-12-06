/**
 * Multi-Channel Activation Plan detail — central campaign hub:
 * goals & pacing, co-planning + 1-click pending approval, inline activation /
 * case-drop creator, Wave Builder deep-links, Roster | Calendar | Map views
 * with in-place Quick Peek, Buyer Readout, and dedicated Results & Proof tab.
 */

import { Suspense, lazy, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import {
  useLazyLoadQuery,
  useMutation,
  useRelayEnvironment,
} from "react-relay/hooks";
import { fetchQuery } from "relay-runtime";
import { AnimatePresence, motion } from "framer-motion";
import {
  BarChart3,
  CalendarDays,
  CheckCheck,
  ExternalLink,
  FileBarChart2,
  List,
  Map as MapIcon,
  Plus,
  Sparkles,
} from "lucide-react";
import Layout from "@/layout/Layout";
import SparkConfirm from "@/shared/SparkConfirm";
import { useAlertStore } from "@/store/alertStore";
import { useAuthStore } from "@/store/authStore";
import useSparkRole from "@/hooks/useSparkRole";
import { ActivationPlanQuery } from "@/api/queries/ActivationPlanQuery";
import type { ActivationPlanQuery as ActivationPlanQueryType } from "@api/queries/__generated__/ActivationPlanQuery.graphql";
import { PlanRequestsQuery } from "@/api/queries/PlanRequestsQuery";
import type { PlanRequestsQuery as PlanRequestsQueryType } from "@api/queries/__generated__/PlanRequestsQuery.graphql";
import { UsersQuery } from "@/api/queries/UsersQuery";
import type { UsersQuery as UsersQueryType } from "@api/queries/__generated__/UsersQuery.graphql";
import { UpdateActivationPlanMutation } from "@/api/mutations/UpdateActivationPlanMutation";
import type { UpdateActivationPlanMutation as UpdateActivationPlanMutationType } from "@api/mutations/__generated__/UpdateActivationPlanMutation.graphql";
import { DeleteActivationPlanMutation } from "@/api/mutations/DeleteActivationPlanMutation";
import type { DeleteActivationPlanMutation as DeleteActivationPlanMutationType } from "@api/mutations/__generated__/DeleteActivationPlanMutation.graphql";
import { AttachRequestsToPlanMutation } from "@/api/mutations/AttachRequestsToPlanMutation";
import type { AttachRequestsToPlanMutation as AttachRequestsToPlanMutationType } from "@api/mutations/__generated__/AttachRequestsToPlanMutation.graphql";
import { DetachRequestsFromPlanMutation } from "@/api/mutations/DetachRequestsFromPlanMutation";
import type { DetachRequestsFromPlanMutation as DetachRequestsFromPlanMutationType } from "@api/mutations/__generated__/DetachRequestsFromPlanMutation.graphql";
import { ApprovePlanPendingRequestsMutation } from "@/api/mutations/ApprovePlanPendingRequestsMutation";
import type { ApprovePlanPendingRequestsMutation as ApprovePlanPendingRequestsMutationType } from "@api/mutations/__generated__/ApprovePlanPendingRequestsMutation.graphql";
import { ApproveRequestMutation } from "@/api/mutations/ApproveRequestMutation";
import type { ApproveRequestMutation as ApproveRequestMutationType } from "@api/mutations/__generated__/ApproveRequestMutation.graphql";
import ActivationPlanPipelineStrip from "@/plans/ActivationPlanPipelineStrip";
import AddPlanActivationSheet from "@/plans/AddPlanActivationSheet";
import {
  PlanCalendarView,
  PlanCoverageMapView,
  type PlanScheduleRow,
} from "@/plans/PlanCalendarAndMap";
import PlanResultsTab from "@/plans/PlanResultsTab";
import {
  PLAN_CHANNELS,
  PLAN_CHANNEL_ORDER,
  PLAN_STAGES,
  classifyRequestChannelClient,
  computePlanRunRateCallout,
  isPlanChannelKey,
  normalizeStageKey,
  parseCasesCount,
  targetInputLabelForChannels,
  targetUnitLabelForChannels,
  type PlanChannelKey,
  type PlanStageKey,
} from "@/plans/planChannels";
import {
  formatPlanWindow,
  planHealth,
  planWindowKind,
} from "@/plans/planHealth";
import { requestDateKey } from "@/lib/requestDateKey";
import RequestQuickPeekSheet from "@/requests/RequestQuickPeekSheet";
import { stepQuickPeekIndex, type QuickPeekItem } from "@/requests/quickPeekNav";
import SparkPageHeader from "@/shared/SparkPageHeader";
import SparkPrimaryButton, { SparkPrimaryLink } from "@/shared/SparkPrimaryButton";
import { SparkGhostButton, SparkGhostLink } from "@/shared/SparkGhostButton";
import { LAYER_PRIORITY, useEscapeClose } from "@/hooks/useEscapeClose";
import "@/plans/plans.css";

const BuyerProofPackSheet = lazy(
  () => import("@/components/pages/reports/BuyerProofPackSheet"),
);

type PlanRequestNode = NonNullable<
  NonNullable<
    NonNullable<PlanRequestsQueryType["response"]["requests"]>["edges"]
  >[number]
>["node"];

type DetailTab = "schedule" | "results";
type ScheduleViewMode = "roster" | "calendar" | "map";
type ChannelFilter = "all" | PlanChannelKey;

const STATUS_MIX: Array<{
  slug: string;
  label: string;
  color: string;
}> = [
  { slug: "pending", label: "Pending", color: "var(--spark-orange, #c8501a)" },
  { slug: "queue", label: "Queue", color: "#eab308" },
  { slug: "approved", label: "Approved", color: "var(--spark-sky, #7dd3fc)" },
  { slug: "scheduled", label: "Scheduled", color: "rgba(var(--spark-accent-rgb),0.75)" },
  { slug: "done", label: "Done", color: "var(--spark-lime)" },
  { slug: "declined", label: "Declined", color: "#dc2626" },
];

const STATUS_COLOR: Record<string, string> = Object.fromEntries(
  STATUS_MIX.map((s) => [s.slug, s.color]),
);

const WINDOW_LABEL: Record<string, string> = {
  upcoming: "Upcoming",
  active: "Active",
  past: "Past",
  undated: "No dates",
};

function venueLabel(r: NonNullable<PlanRequestNode>): string {
  return (
    r.retailer?.name ||
    r.retailerName ||
    r.location?.name ||
    r.name ||
    r.address ||
    "—"
  );
}

function parsePositiveInt(raw: string): number | null {
  const clean = raw.trim();
  if (!clean) return null;
  const n = Number(clean);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : null;
}

function parsePositiveFloat(raw: string): number | null {
  const clean = raw.replace(/[$,\s]/g, "").trim();
  if (!clean) return null;
  const n = Number(clean);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : null;
}

function parseCsvTags(raw: string): string[] {
  return raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

function toQuickPeekItem(
  r: NonNullable<PlanRequestNode>,
  canApprove: boolean,
): QuickPeekItem {
  const slug = (r.status?.slug ?? "pending").toLowerCase();
  const market = [r.location?.name, r.state?.code].filter(Boolean).join(", ");
  const dateLabel = requestDateKey(r.event?.date ?? r.date) ?? "Unscheduled";
  const cases = parseCasesCount(r.casesToBeShipped);
  const statusNote = [
    cases > 0 ? `${cases} cases` : null,
    r.onsitePoc ? `POC: ${r.onsitePoc}` : null,
    r.notes,
  ]
    .filter(Boolean)
    .join(" · ");

  return {
    uuid: r.uuid,
    id: r.id,
    reqLabel: `REQ-${r.uuid.slice(0, 4).toUpperCase()}`,
    venue: venueLabel(r),
    market: market || null,
    address: r.address || null,
    dateLabel,
    timeLabel: null,
    statusLabel: r.status?.name ?? (slug || "Pending"),
    statusSlug: slug,
    type: r.requestType?.name ?? null,
    skus: r.productNames ?? [],
    statusNote: statusNote || null,
    schedulingStatusLabel: r.schedulingStatus ?? null,
    eventId: r.event?.id ?? null,
    recapEventUuid: r.recapEventUuid ?? null,
    recapCount: r.recapsFiledCount ?? 0,
    assignedBaCount: r.event?.assignedAmbassadorsCount ?? 0,
    confirmedBaCount: r.event?.confirmedAmbassadorsCount ?? 0,
    fullHref: `/request/view/${r.uuid}`,
    editHref: `/request/edit/${r.uuid}`,
    canApprove: canApprove && (slug === "pending" || slug === "queue"),
  };
}

const StatusMixBar: React.FC<{ rows: NonNullable<PlanRequestNode>[] }> = ({
  rows,
}) => {
  const counts = useMemo(() => {
    const map = new Map<string, number>();
    for (const r of rows) {
      const slug = (r.status?.slug ?? "pending").toLowerCase();
      map.set(slug, (map.get(slug) ?? 0) + 1);
    }
    return map;
  }, [rows]);

  const total = rows.length;
  if (total === 0) return null;

  const segments = STATUS_MIX.map((s) => ({
    ...s,
    count: counts.get(s.slug) ?? 0,
  })).filter((s) => s.count > 0);

  let known = 0;
  for (const s of segments) known += s.count;
  const other = total - known;
  if (other > 0) {
    segments.push({
      slug: "other",
      label: "Other",
      color: "var(--spark-text-meta)",
      count: other,
    });
  }

  return (
    <div className="mt-5">
      <div className="plans-status-mix" role="img" aria-label="Request status mix">
        {segments.map((s) => (
          <div
            key={s.slug}
            className="plans-status-mix-seg"
            style={{
              flexGrow: s.count,
              background: s.color,
            }}
            title={`${s.label}: ${s.count}`}
          />
        ))}
      </div>
      <div className="plans-status-mix-legend">
        {segments.map((s) => (
          <span key={s.slug}>
            <i
              className="plans-status-mix-dot"
              style={{ background: s.color }}
              aria-hidden
            />
            {s.label} · {s.count}
          </span>
        ))}
      </div>
    </div>
  );
};

const OwnerPicker: React.FC<{
  tenantId: string;
  value: string;
  onChange: (id: string) => void;
}> = ({ tenantId, value, onChange }) => {
  const data = useLazyLoadQuery<UsersQueryType>(
    UsersQuery,
    { filters: { tenantId, role: "SPARK" }, first: 200 },
    { fetchPolicy: "store-or-network" },
  );
  const options = useMemo(() => {
    return (data.users?.edges ?? [])
      .map((e) => e?.node)
      .filter((n): n is NonNullable<typeof n> => Boolean(n))
      .map((u) => ({
        id: u.id,
        label:
          [u.firstName, u.lastName].filter(Boolean).join(" ") ||
          u.email ||
          "User",
      }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [data]);

  return (
    <select
      className="plans-input"
      value={value}
      onChange={(e) => onChange(e.target.value)}
    >
      <option value="">No owner</option>
      {options.map((o) => (
        <option key={o.id} value={o.id}>
          {o.label}
        </option>
      ))}
    </select>
  );
};

const PlanScheduleSection: React.FC<{
  planId: string;
  planUuid: string;
  startDate?: string | null;
  endDate?: string | null;
  tenantId: string;
  refreshKey: number;
  canEdit: boolean;
  onOpenAdd: (defaultDate?: string) => void;
  onChanged: () => void;
  onStatusRows?: (rows: NonNullable<PlanRequestNode>[]) => void;
}> = ({
  planId,
  planUuid,
  startDate,
  endDate,
  tenantId,
  refreshKey,
  canEdit,
  onOpenAdd,
  onChanged,
  onStatusRows,
}) => {
  const navigate = useNavigate();
  const { showAlert } = useAlertStore();
  const [viewMode, setViewMode] = useState<ScheduleViewMode>("roster");
  const [channelFilter, setChannelFilter] = useState<ChannelFilter>("all");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [pendingDetach, setPendingDetach] = useState<{
    ids: string[];
    label?: string;
  } | null>(null);
  const [peekIndex, setPeekIndex] = useState<number>(-1);

  const [detachCommit, detaching] =
    useMutation<DetachRequestsFromPlanMutationType>(
      DetachRequestsFromPlanMutation,
    );
  const [approveOneCommit, approvingOne] =
    useMutation<ApproveRequestMutationType>(ApproveRequestMutation);

  const data = useLazyLoadQuery<PlanRequestsQueryType>(
    PlanRequestsQuery,
    {
      first: 200,
      filters: {
        tenantId,
        activationPlanId: planId,
        dateSort: "asc",
      },
    },
    {
      fetchPolicy: refreshKey > 0 ? "network-only" : "store-or-network",
      fetchKey: `plan-reqs|${planId}|${refreshKey}`,
    },
  );

  const rows = useMemo(
    () =>
      data.requests?.edges
        ?.map((e) => e?.node)
        .filter((n): n is NonNullable<typeof n> => Boolean(n)) ?? [],
    [data.requests?.edges],
  );

  const statusSig = rows
    .map((r) => `${r.id}:${(r.status?.slug ?? "").toLowerCase()}`)
    .join("|");
  const statusSigRef = useRef("");
  useEffect(() => {
    if (statusSig === statusSigRef.current) return;
    statusSigRef.current = statusSig;
    onStatusRows?.(rows);
  }, [statusSig, rows, onStatusRows]);

  const filteredRows = useMemo(() => {
    if (channelFilter === "all") return rows;
    return rows.filter(
      (r) =>
        classifyRequestChannelClient(r.requestType?.name, r.casesToBeShipped) ===
        channelFilter,
    );
  }, [rows, channelFilter]);

  const channelCounts = useMemo(() => {
    const counts: Record<PlanChannelKey, number> = {
      retail: 0,
      event_activation: 0,
      field_sampling: 0,
      product_seeding: 0,
    };
    for (const r of rows) {
      const ch = classifyRequestChannelClient(
        r.requestType?.name,
        r.casesToBeShipped,
      );
      counts[ch] += 1;
    }
    return counts;
  }, [rows]);

  const hasAnyCases = useMemo(
    () => filteredRows.some((r) => parseCasesCount(r.casesToBeShipped) > 0),
    [filteredRows],
  );

  const peekItems = useMemo(
    () => filteredRows.map((r) => toQuickPeekItem(r, canEdit)),
    [filteredRows, canEdit],
  );

  const activePeekItem =
    peekIndex >= 0 && peekIndex < peekItems.length ? peekItems[peekIndex] : null;
  const nextPeekItem =
    peekIndex >= 0 && peekIndex + 1 < peekItems.length
      ? peekItems[peekIndex + 1]
      : null;

  const openPeekForRow = (row: PlanScheduleRow) => {
    const idx = filteredRows.findIndex((r) => r.id === row.id);
    if (idx >= 0) setPeekIndex(idx);
  };

  const handleApprovePeekItem = (item: QuickPeekItem) => {
    approveOneCommit({
      variables: { input: { id: item.id } },
      onCompleted: (resp) => {
        if (!resp.approveRequest?.success) {
          showAlert(resp.approveRequest?.message || "Approval failed", "error");
          return;
        }
        showAlert(`Approved ${item.venue}`, "success");
        onChanged();
      },
      onError: (err) => showAlert(err.message || "Approval failed", "error"),
    });
  };

  const allSelected =
    filteredRows.length > 0 &&
    filteredRows.every((r) => selected.has(r.id));

  const toggle = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleAll = () => {
    if (allSelected) setSelected(new Set());
    else setSelected(new Set(filteredRows.map((r) => r.id)));
  };

  const detachIds = (ids: string[], label?: string) => {
    if (ids.length === 0) return;
    setPendingDetach({ ids, label });
  };

  const executeDetach = () => {
    if (!pendingDetach) return;
    const { ids } = pendingDetach;
    setPendingDetach(null);
    detachCommit({
      variables: { input: { requestIds: ids } },
      onCompleted: (resp) => {
        if (!resp.detachRequestsFromPlan?.success) {
          showAlert(
            resp.detachRequestsFromPlan?.message || "Detach failed",
            "error",
          );
          return;
        }
        showAlert(
          ids.length === 1 ? "Detached from plan" : `Detached ${ids.length}`,
          "success",
        );
        setSelected(new Set());
        onChanged();
      },
      onError: (err) => showAlert(err.message, "error"),
    });
  };

  return (
    <div className="space-y-4">
      {/* Sub-view switcher (Roster | Calendar | Map) + Channel filter chips */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setChannelFilter("all")}
            className={`plans-chip text-xs ${channelFilter === "all" ? "plans-chip-on" : ""}`}
          >
            All ({rows.length})
          </button>
          {PLAN_CHANNEL_ORDER.map((ch) => {
            const count = channelCounts[ch];
            if (count === 0 && channelFilter !== ch) return null;
            return (
              <button
                key={ch}
                type="button"
                onClick={() => setChannelFilter(ch)}
                className={`plans-chip text-xs ${channelFilter === ch ? "plans-chip-on" : ""}`}
              >
                {PLAN_CHANNELS[ch].shortLabel} ({count})
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1" role="tablist" aria-label="Schedule view">
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === "roster"}
            onClick={() => setViewMode("roster")}
            className={`plans-chip text-xs inline-flex items-center gap-1.5 ${
              viewMode === "roster" ? "plans-chip-on" : ""
            }`}
          >
            <List size={13} aria-hidden="true" />
            Roster
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === "calendar"}
            onClick={() => setViewMode("calendar")}
            className={`plans-chip text-xs inline-flex items-center gap-1.5 ${
              viewMode === "calendar" ? "plans-chip-on" : ""
            }`}
          >
            <CalendarDays size={13} aria-hidden="true" />
            Calendar
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === "map"}
            onClick={() => setViewMode("map")}
            className={`plans-chip text-xs inline-flex items-center gap-1.5 ${
              viewMode === "map" ? "plans-chip-on" : ""
            }`}
          >
            <MapIcon size={13} aria-hidden="true" />
            Map
          </button>
        </div>
      </div>

      {viewMode === "calendar" ? (
        <PlanCalendarView
          rows={filteredRows}
          startDate={startDate}
          endDate={endDate}
          canEdit={canEdit}
          onSelectRow={openPeekForRow}
          onAddForWeek={(weekMondayIso) => onOpenAdd(weekMondayIso)}
        />
      ) : viewMode === "map" ? (
        <PlanCoverageMapView
          rows={filteredRows}
          scopeKey={`${planUuid}|${channelFilter}`}
          onSelectRow={openPeekForRow}
        />
      ) : filteredRows.length === 0 ? (
        <div className="text-center py-8 px-4 space-y-3">
          <p className="spark-support mx-auto">
            {rows.length === 0
              ? "No activations or case drops on this plan yet."
              : "No stops match that channel filter."}
          </p>
          {canEdit && rows.length === 0 ? (
            <SparkPrimaryButton onClick={() => onOpenAdd()}>
              <Plus size={15} aria-hidden="true" />
              Add activation or drop
            </SparkPrimaryButton>
          ) : null}
        </div>
      ) : (
        <div className="space-y-3">
          {canEdit && selected.size > 0 ? (
            <div className="flex flex-wrap items-center gap-2">
              <SparkGhostButton
                disabled={detaching}
                onClick={() => detachIds([...selected])}
              >
                Detach {selected.size} selected
              </SparkGhostButton>
              <SparkGhostButton onClick={() => setSelected(new Set())}>
                Clear
              </SparkGhostButton>
            </div>
          ) : null}

          <div className="overflow-x-auto -mx-1">
            <table className="w-full text-left">
              <thead>
                <tr
                  className="text-xs"
                  style={{
                    color: "var(--plan-faint)",
                    borderBottom: "1px solid var(--spark-border)",
                  }}
                >
                  {canEdit ? (
                    <th className="px-2 py-2.5 w-10">
                      <input
                        type="checkbox"
                        className="plans-roster-check"
                        checked={allSelected}
                        onChange={toggleAll}
                        aria-label="Select all activations"
                      />
                    </th>
                  ) : null}
                  <th className="px-2 py-2.5 font-medium">Date</th>
                  <th className="px-2 py-2.5 font-medium">Venue / Account</th>
                  <th className="px-2 py-2.5 font-medium">Channel</th>
                  {hasAnyCases ? (
                    <th className="px-2 py-2.5 font-medium text-right">Cases</th>
                  ) : null}
                  <th className="px-2 py-2.5 font-medium">Status</th>
                  <th className="px-2 py-2.5 font-medium text-right">Recaps</th>
                  <th className="px-2 py-2.5 font-medium text-right" />
                </tr>
              </thead>
              <tbody>
                {filteredRows.map((r, rowIdx) => {
                  const slug = (r.status?.slug ?? "").toLowerCase();
                  const dateLabel = requestDateKey(r.event?.date ?? r.date) ?? "—";
                  const venue = venueLabel(r);
                  const ch = classifyRequestChannelClient(
                    r.requestType?.name,
                    r.casesToBeShipped,
                  );
                  const chMeta = PLAN_CHANNELS[ch];
                  const cases = parseCasesCount(r.casesToBeShipped);
                  const on = selected.has(r.id);
                  return (
                    <tr
                      key={r.id}
                      style={{
                        borderBottom: "1px solid var(--spark-border)",
                        background: on
                          ? "rgba(var(--spark-accent-rgb),0.05)"
                          : undefined,
                      }}
                    >
                      {canEdit ? (
                        <td className="px-2 py-2.5">
                          <input
                            type="checkbox"
                            className="plans-roster-check"
                            checked={on}
                            onChange={() => toggle(r.id)}
                            aria-label={`Select ${venue}`}
                          />
                        </td>
                      ) : null}
                      <td
                        className="px-2 py-2.5 text-sm whitespace-nowrap tab-num"
                        style={{ color: "var(--plan-muted)" }}
                      >
                        {dateLabel}
                      </td>
                      <td className="px-2 py-2.5 text-sm">
                        <button
                          type="button"
                          onClick={() => setPeekIndex(rowIdx)}
                          className="text-left hover:underline font-medium cursor-pointer"
                        >
                          {venue}
                        </button>
                        {r.location?.name || r.state?.code ? (
                          <span
                            className="block text-xs"
                            style={{ color: "var(--plan-faint)" }}
                          >
                            {[r.location?.name, r.state?.code]
                              .filter(Boolean)
                              .join(", ")}
                          </span>
                        ) : null}
                      </td>
                      <td className="px-2 py-2.5">
                        <span
                          className="inline-block text-[11px] font-semibold px-2 py-0.5 rounded-full whitespace-nowrap"
                          style={{
                            background: chMeta.badgeBg,
                            color: chMeta.badgeText,
                          }}
                        >
                          {chMeta.shortLabel}
                        </span>
                      </td>
                      {hasAnyCases ? (
                        <td className="px-2 py-2.5 text-right tab-num text-sm">
                          {cases > 0 ? `${cases} cs` : "—"}
                        </td>
                      ) : null}
                      <td className="px-2 py-2.5">
                        <span
                          className="text-xs font-medium"
                          style={{
                            color: STATUS_COLOR[slug] ?? "var(--plan-muted)",
                          }}
                        >
                          {r.status?.name ?? (slug || "—")}
                        </span>
                      </td>
                      <td className="px-2 py-2.5 text-right tab-num text-sm">
                        {r.recapsFiledCount ?? 0}
                      </td>
                      <td className="px-2 py-2.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2.5">
                          <Link
                            to={`/request/view/${r.uuid}`}
                            className="text-xs inline-flex items-center gap-0.5 hover:underline"
                            style={{ color: "var(--plan-muted)" }}
                            title="Open full request"
                          >
                            <ExternalLink size={12} aria-hidden="true" />
                          </Link>
                          {canEdit ? (
                            <button
                              type="button"
                              className="text-xs cursor-pointer hover:underline"
                              disabled={detaching}
                              onClick={() => detachIds([r.id], venue)}
                              style={{ color: "var(--plan-faint)" }}
                            >
                              Detach
                            </button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <RequestQuickPeekSheet
        open={activePeekItem !== null}
        onOpenChange={(open) => {
          if (!open) setPeekIndex(-1);
        }}
        item={activePeekItem}
        nextItem={nextPeekItem}
        index={peekIndex}
        total={peekItems.length}
        onStep={(delta) =>
          setPeekIndex((cur) => stepQuickPeekIndex(cur, peekItems.length, delta))
        }
        onOpenFull={(item) => {
          setPeekIndex(-1);
          navigate(item.fullHref);
        }}
        onApprove={canEdit ? handleApprovePeekItem : undefined}
        approving={approvingOne}
      />

      {pendingDetach ? (
        <SparkConfirm
          tone="danger"
          kicker="Activation plan"
          title={
            pendingDetach.ids.length === 1
              ? `Detach "${pendingDetach.label ?? "this request"}"?`
              : `Detach ${pendingDetach.ids.length} requests from this plan?`
          }
          body="The requests remain in the Master Tracker as unplanned."
          confirmLabel="Detach"
          busy={detaching}
          onConfirm={executeDetach}
          onCancel={() => setPendingDetach(null)}
        />
      ) : null}
    </div>
  );
};

const AttachUnplannedPanel: React.FC<{
  planId: string;
  tenantId: string;
  refreshKey: number;
  createHref: string;
  onAttached: () => void;
  onClose: () => void;
}> = ({ planId, tenantId, refreshKey, createHref, onAttached, onClose }) => {
  const { showAlert } = useAlertStore();
  const [q, setQ] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [commit, inFlight] =
    useMutation<AttachRequestsToPlanMutationType>(AttachRequestsToPlanMutation);

  useEscapeClose(true, onClose, {
    priority: LAYER_PRIORITY.FILTER,
    saving: inFlight,
  });

  const data = useLazyLoadQuery<PlanRequestsQueryType>(
    PlanRequestsQuery,
    {
      first: 50,
      q: q.trim() || null,
      filters: {
        tenantId,
        hasActivationPlan: false,
        dateSort: "asc",
        statusSlugs: ["pending", "queue", "approved", "scheduled"],
      },
    },
    {
      fetchPolicy: "store-or-network",
      fetchKey: `unplanned|${tenantId}|${q}|${refreshKey}`,
    },
  );
  const candidates =
    data.requests?.edges
      ?.map((e) => e?.node)
      .filter((n): n is NonNullable<typeof n> => Boolean(n)) ?? [];

  const allSelected =
    candidates.length > 0 && selected.size === candidates.length;

  const toggle = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleAll = () => {
    if (allSelected) setSelected(new Set());
    else setSelected(new Set(candidates.map((r) => r.id)));
  };

  const attach = () => {
    const ids = [...selected];
    if (ids.length === 0) return;
    commit({
      variables: {
        input: { activationPlanId: planId, requestIds: ids },
      },
      onCompleted: (resp) => {
        if (!resp.attachRequestsToPlan?.success) {
          showAlert(
            resp.attachRequestsToPlan?.message || "Attach failed",
            "error",
          );
          return;
        }
        showAlert(
          `Attached ${resp.attachRequestsToPlan.updatedCount} request(s)`,
          "success",
        );
        setSelected(new Set());
        onAttached();
      },
      onError: (err) => showAlert(err.message, "error"),
    });
  };

  return (
    <div className="space-y-3 plans-slide-down">
      <div className="flex flex-wrap gap-2 items-center">
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search unplanned requests…"
          className="plans-input"
          style={{ flex: 1, minWidth: 180 }}
        />
        {candidates.length > 0 ? (
          <SparkGhostButton onClick={toggleAll}>
            {allSelected ? "Clear all" : "Select all"}
          </SparkGhostButton>
        ) : null}
        <SparkPrimaryButton
          disabled={inFlight || selected.size === 0}
          onClick={attach}
        >
          {inFlight
            ? "Attaching…"
            : selected.size
              ? `Attach ${selected.size}`
              : "Attach"}
        </SparkPrimaryButton>
      </div>
      {candidates.length === 0 ? (
        <div className="text-center py-6 px-3">
          <p className="spark-support mx-auto">
            Nothing unplanned — create a request for this plan.
          </p>
          <SparkPrimaryLink to={createHref} className="mt-4 inline-flex">
            Add request
          </SparkPrimaryLink>
        </div>
      ) : (
        <ul className="space-y-1.5 max-h-64 overflow-y-auto">
          {candidates.map((r) => {
            const venue = venueLabel(r);
            const dateLabel = requestDateKey(r.date) ?? "";
            const on = selected.has(r.id);
            return (
              <li key={r.id}>
                <label
                  className="flex items-center gap-3 px-3 py-2.5 rounded-xl cursor-pointer"
                  style={{
                    background: on
                      ? "rgba(var(--spark-accent-rgb),0.08)"
                      : "transparent",
                    border: `1px solid ${
                      on
                        ? "rgba(var(--spark-accent-rgb),0.35)"
                        : "var(--spark-border)"
                    }`,
                  }}
                >
                  <input
                    type="checkbox"
                    checked={on}
                    onChange={() => toggle(r.id)}
                    className="plans-roster-check"
                  />
                  <span className="text-sm flex-1 truncate">{venue}</span>
                  <span
                    className="text-xs shrink-0"
                    style={{ color: "var(--plan-faint)" }}
                  >
                    {dateLabel}
                    {r.status?.slug
                      ? ` · ${r.status.name ?? r.status.slug}`
                      : ""}
                  </span>
                </label>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};

const PlanDetailInner: React.FC<{ uuid: string }> = ({ uuid }) => {
  const navigate = useNavigate();
  const { showAlert } = useAlertStore();
  const { tenantId } = useAuthStore();
  const { isAdmin, isClient } = useSparkRole();
  const canEditPlan = isAdmin || isClient;
  const environment = useRelayEnvironment();

  const [refreshKey, setRefreshKey] = useState(0);
  const [activeTab, setActiveTab] = useState<DetailTab>("schedule");
  const [rosterRows, setRosterRows] = useState<NonNullable<PlanRequestNode>[]>(
    [],
  );

  const data = useLazyLoadQuery<ActivationPlanQueryType>(
    ActivationPlanQuery,
    { uuid },
    {
      fetchPolicy: refreshKey > 0 ? "network-only" : "store-or-network",
      fetchKey: `plan|${uuid}|${refreshKey}`,
    },
  );
  const plan = data.activationPlan;

  const [editing, setEditing] = useState(false);
  const [editStep, setEditStep] = useState<1 | 2>(1);
  const [name, setName] = useState(plan?.name ?? "");
  const [brief, setBrief] = useState(plan?.conceptBrief ?? "");
  const [stage, setStage] = useState<PlanStageKey>(
    normalizeStageKey(plan?.stage),
  );
  const [channels, setChannels] = useState<PlanChannelKey[]>(() =>
    (plan?.activationTypes ?? []).filter(isPlanChannelKey),
  );
  const [startDate, setStartDate] = useState(plan?.startDate ?? "");
  const [endDate, setEndDate] = useState(plan?.endDate ?? "");
  const [targetCount, setTargetCount] = useState(
    plan?.targetCount != null ? String(plan.targetCount) : "",
  );
  const [targetSamples, setTargetSamples] = useState(
    plan?.targetSamples != null ? String(plan.targetSamples) : "",
  );
  const [targetUnitsSold, setTargetUnitsSold] = useState(
    plan?.targetUnitsSold != null ? String(plan.targetUnitsSold) : "",
  );
  const [targetCases, setTargetCases] = useState(
    plan?.targetCases != null ? String(plan.targetCases) : "",
  );
  const [budgetDollars, setBudgetDollars] = useState(
    plan?.budgetDollars != null ? String(plan.budgetDollars) : "",
  );
  const [markets, setMarkets] = useState((plan?.markets ?? []).join(", "));
  const [focusRetailers, setFocusRetailers] = useState(
    (plan?.focusRetailers ?? []).join(", "),
  );
  const [focusSkus, setFocusSkus] = useState(
    (plan?.focusSkus ?? []).join(", "),
  );
  const [ownerId, setOwnerId] = useState(plan?.ownerId ?? "");

  const [showAttach, setShowAttach] = useState(false);
  const [addSheetOpen, setAddSheetOpen] = useState(false);
  const [addSheetDate, setAddSheetDate] = useState<string | null>(null);
  const [buyerPackOpen, setBuyerPackOpen] = useState(false);
  const [confirmDeletePlan, setConfirmDeletePlan] = useState(false);
  const [confirmApproveAll, setConfirmApproveAll] = useState(false);

  const [commitUpdate, updating] =
    useMutation<UpdateActivationPlanMutationType>(UpdateActivationPlanMutation);
  const [commitDelete, deleting] =
    useMutation<DeleteActivationPlanMutationType>(DeleteActivationPlanMutation);
  const [commitApproveAll, approvingAll] =
    useMutation<ApprovePlanPendingRequestsMutationType>(
      ApprovePlanPendingRequestsMutation,
    );

  useEscapeClose(editing && canEditPlan, () => setEditing(false), {
    priority: LAYER_PRIORITY.FILTER,
    saving: updating,
  });

  const bump = () => {
    if (!plan) {
      setRefreshKey((k) => k + 1);
      return;
    }
    fetchQuery(environment, ActivationPlanQuery, { uuid }).subscribe({
      complete: () => setRefreshKey((k) => k + 1),
      error: () => setRefreshKey((k) => k + 1),
    });
  };

  if (!plan) {
    return (
      <div className="spark-card text-center py-10">
        Plan not found.{" "}
        <Link to="/plans" className="underline">
          Back to plans
        </Link>
      </div>
    );
  }

  const trackerHref = `/requests/list?plan=${encodeURIComponent(plan.id)}`;
  const createHref = `/requests/create?plan=${encodeURIComponent(plan.id)}`;
  const aiWaveHref = `/requests/create?plan=${encodeURIComponent(plan.id)}&mode=wave`;
  const remainingTarget =
    plan.targetCount && plan.targetCount > plan.pipeline.planned
      ? plan.targetCount - plan.pipeline.planned
      : 10;
  const waveCount = Math.max(1, Math.min(50, remainingTarget));
  const mapWaveHref = `/account-map?planWave=1&count=${waveCount}&planId=${encodeURIComponent(plan.id)}`;

  const health = planHealth(plan.pipeline);
  const windowKind = planWindowKind(plan.startDate, plan.endDate);
  const ownerLabel = plan.ownerName || plan.ownerEmail || null;
  const stageKey = normalizeStageKey(plan.stage);
  const stageMeta = PLAN_STAGES[stageKey];
  const planChannels = PLAN_CHANNEL_ORDER.filter(
    (ch) =>
      plan.activationTypes.includes(ch) ||
      (plan.outcomes?.channelCounts ?? []).some((c) => c.channel === ch),
  );
  const unitLabel = targetUnitLabelForChannels(planChannels);
  const pendingApprovalCount = plan.outcomes?.pendingApprovalCount ?? 0;

  const runRate = computePlanRunRateCallout({
    planned: plan.pipeline.planned,
    verified: plan.pipeline.verified,
    targetCount: plan.targetCount,
    startDate: plan.startDate,
    endDate: plan.endDate,
    unitLabel,
  });

  const openEdit = () => {
    setName(plan.name);
    setBrief(plan.conceptBrief);
    setStage(normalizeStageKey(plan.stage));
    setChannels(plan.activationTypes.filter(isPlanChannelKey));
    setStartDate(plan.startDate ?? "");
    setEndDate(plan.endDate ?? "");
    setTargetCount(plan.targetCount != null ? String(plan.targetCount) : "");
    setTargetSamples(
      plan.targetSamples != null ? String(plan.targetSamples) : "",
    );
    setTargetUnitsSold(
      plan.targetUnitsSold != null ? String(plan.targetUnitsSold) : "",
    );
    setTargetCases(plan.targetCases != null ? String(plan.targetCases) : "");
    setBudgetDollars(
      plan.budgetDollars != null ? String(plan.budgetDollars) : "",
    );
    setMarkets(plan.markets.join(", "));
    setFocusRetailers(plan.focusRetailers.join(", "));
    setFocusSkus(plan.focusSkus.join(", "));
    setOwnerId(plan.ownerId ?? "");
    setEditStep(1);
    setEditing(true);
  };

  const toggleEditChannel = (ch: PlanChannelKey) => {
    setChannels((prev) =>
      prev.includes(ch)
        ? prev.filter((item) => item !== ch)
        : PLAN_CHANNEL_ORDER.filter((k) => k === ch || prev.includes(k)),
    );
  };

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    const nextOwner = ownerId.trim();
    const prevOwner = plan.ownerId ?? "";
    const safeTarget = parsePositiveInt(targetCount);
    const safeSamples = parsePositiveInt(targetSamples);
    const safeUnits = parsePositiveInt(targetUnitsSold);
    const safeCases = parsePositiveInt(targetCases);
    const safeBudget = parsePositiveFloat(budgetDollars);

    commitUpdate({
      variables: {
        input: {
          id: plan.id,
          name: name.trim() || null,
          conceptBrief: brief,
          stage,
          activationTypes: channels,
          startDate: startDate || null,
          endDate: endDate || null,
          targetCount: safeTarget,
          clearTargetCount: safeTarget === null && plan.targetCount != null,
          targetSamples: safeSamples,
          clearTargetSamples:
            safeSamples === null && plan.targetSamples != null,
          targetUnitsSold: safeUnits,
          clearTargetUnitsSold:
            safeUnits === null && plan.targetUnitsSold != null,
          targetCases: safeCases,
          clearTargetCases: safeCases === null && plan.targetCases != null,
          budgetDollars: safeBudget,
          clearBudgetDollars:
            safeBudget === null && plan.budgetDollars != null,
          markets: parseCsvTags(markets),
          focusRetailers: parseCsvTags(focusRetailers),
          focusSkus: parseCsvTags(focusSkus),
          ...(isAdmin
            ? {
                ownerId: nextOwner || null,
                clearOwner: !nextOwner && Boolean(prevOwner),
              }
            : {}),
        },
      },
      onCompleted: (resp) => {
        if (!resp.updateActivationPlan?.success) {
          showAlert(
            resp.updateActivationPlan?.message || "Update failed",
            "error",
          );
          return;
        }
        showAlert("Plan updated", "success");
        setEditing(false);
        bump();
      },
      onError: (err) => showAlert(err.message, "error"),
    });
  };

  const executeApproveAll = () => {
    setConfirmApproveAll(false);
    commitApproveAll({
      variables: { input: { activationPlanId: plan.id } },
      onCompleted: (resp) => {
        const res = resp.approvePlanPendingRequests;
        if (!res?.success) {
          showAlert(res?.message || "Could not approve pending stops", "error");
          return;
        }
        showAlert(res.message || "Approved all pending activations", "success");
        bump();
      },
      onError: (err) =>
        showAlert(err.message || "Could not approve pending stops", "error"),
    });
  };

  const executeRemovePlan = () => {
    setConfirmDeletePlan(false);
    commitDelete({
      variables: { input: { id: plan.id } },
      onCompleted: (resp) => {
        if (!resp.deleteActivationPlan?.success) {
          showAlert(
            resp.deleteActivationPlan?.message || "Delete failed",
            "error",
          );
          return;
        }
        showAlert("Plan deleted", "success");
        navigate("/plans");
      },
      onError: (err) => showAlert(err.message, "error"),
    });
  };

  const openAddDrawer = (seededDate?: string) => {
    setAddSheetDate(seededDate ?? plan.startDate ?? null);
    setAddSheetOpen(true);
  };

  const defaultState =
    plan.markets.find((m) => /^[A-Za-z]{2}$/.test(m.trim()))?.toUpperCase() ??
    null;

  return (
    <div className="plans-shell spark-fade-in">
      {/* 1. Header & Multi-Channel Brief */}
      <div>
        <Link to="/plans" className="plans-back">
          ← All plans
        </Link>

        <div className="flex flex-wrap items-center gap-1.5 mt-3">
          <span
            className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full"
            style={{ background: stageMeta.bg, color: stageMeta.color }}
          >
            {stageMeta.label}
          </span>
          {planChannels.map((ch) => {
            const meta = PLAN_CHANNELS[ch];
            return (
              <span
                key={ch}
                className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full"
                style={{ background: meta.badgeBg, color: meta.badgeText }}
              >
                {meta.label}
              </span>
            );
          })}
        </div>

        <SparkPageHeader
          className="mt-2"
          title={plan.name}
          support={
            <>
              {WINDOW_LABEL[windowKind] ?? windowKind} ·{" "}
              {formatPlanWindow(plan.startDate, plan.endDate)}
              {plan.markets.length > 0 ? ` · ${plan.markets.join(", ")}` : ""}
              {ownerLabel ? ` · ${ownerLabel}` : ""}
            </>
          }
          action={
            <span
              className="plans-health shrink-0"
              style={{ color: health.color }}
            >
              {health.label}
            </span>
          }
        />

        {plan.conceptBrief ? (
          <p className="mt-3 max-w-3xl" style={{ color: "var(--plan-muted)" }}>
            {plan.conceptBrief}
          </p>
        ) : null}

        {plan.focusRetailers.length > 0 || plan.focusSkus.length > 0 ? (
          <div className="flex flex-wrap gap-2 mt-3 text-xs">
            {plan.focusRetailers.map((r) => (
              <span
                key={`ret-${r}`}
                className="px-2.5 py-1 rounded-full"
                style={{
                  border: "1px solid var(--spark-border)",
                  color: "var(--plan-muted)",
                }}
              >
                Account: <strong style={{ color: "var(--spark-text)" }}>{r}</strong>
              </span>
            ))}
            {plan.focusSkus.map((s) => (
              <span
                key={`sku-${s}`}
                className="px-2.5 py-1 rounded-full"
                style={{
                  border: "1px solid var(--spark-border)",
                  color: "var(--plan-muted)",
                }}
              >
                SKU: <strong style={{ color: "var(--spark-text)" }}>{s}</strong>
              </span>
            ))}
          </div>
        ) : null}
      </div>

      {/* 2. Co-Planning Action Bar */}
      <div className="flex flex-wrap gap-2 items-center">
        {canEditPlan ? (
          <SparkPrimaryButton onClick={() => openAddDrawer()}>
            <Plus size={15} aria-hidden="true" />
            Add activation / drop
          </SparkPrimaryButton>
        ) : null}

        {canEditPlan && pendingApprovalCount > 0 ? (
          <button
            type="button"
            disabled={approvingAll}
            onClick={() => setConfirmApproveAll(true)}
            className="plans-btn-primary"
            style={{
              background: "var(--spark-orange, #c8501a)",
              color: "#fff",
            }}
          >
            <CheckCheck size={15} aria-hidden="true" />
            {approvingAll
              ? "Approving…"
              : `Approve all pending (${pendingApprovalCount})`}
          </button>
        ) : null}

        {canEditPlan ? (
          <>
            <SparkGhostLink to={mapWaveHref}>Build wave on map</SparkGhostLink>
            <SparkGhostLink to={aiWaveHref}>
              <span className="inline-flex items-center gap-1.5">
                <Sparkles size={13} aria-hidden="true" />
                AI / Paste wave
              </span>
            </SparkGhostLink>
          </>
        ) : null}

        <SparkGhostButton onClick={() => setBuyerPackOpen(true)}>
          <span className="inline-flex items-center gap-1.5">
            <FileBarChart2 size={14} aria-hidden="true" />
            Buyer readout
          </span>
        </SparkGhostButton>

        {canEditPlan ? (
          <>
            <SparkGhostButton onClick={() => setShowAttach((v) => !v)}>
              {showAttach ? "Hide attach" : "Attach existing"}
            </SparkGhostButton>
            <SparkGhostButton
              onClick={() => {
                if (editing) setEditing(false);
                else openEdit();
              }}
            >
              {editing ? "Close edit" : "Edit"}
            </SparkGhostButton>
          </>
        ) : null}

        <SparkGhostLink to={trackerHref}>Open in Tracker</SparkGhostLink>

        {isAdmin ? (
          <SparkGhostButton
            disabled={deleting}
            onClick={() => setConfirmDeletePlan(true)}
            style={{ color: "var(--spark-orange)" }}
          >
            Delete
          </SparkGhostButton>
        ) : null}
      </div>

      {/* 3. Campaign Pacing, Targets & Outcomes Card */}
      <div className="spark-card space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm" style={{ color: "var(--plan-muted)" }}>
            <strong style={{ color: "var(--spark-text)" }}>
              {plan.requestCount}
            </strong>{" "}
            {plan.requestCount === 1 ? "activation" : "activations"} on this
            plan
            {plan.targetCount ? ` · Goal: ${plan.targetCount} ${unitLabel}` : ""}
          </p>
          {plan.budgetDollars != null ? (
            <span
              className="text-xs tab-num font-medium"
              style={{ color: "var(--plan-muted)" }}
            >
              Budget: ${plan.budgetDollars.toLocaleString("en-US")}
              {plan.outcomes?.actualSpend > 0
                ? ` · Logged spend: $${plan.outcomes.actualSpend.toLocaleString("en-US")}`
                : ""}
            </span>
          ) : null}
        </div>

        <ActivationPlanPipelineStrip pipeline={plan.pipeline} />

        {/* Target bar + plain-math run-rate callout */}
        {runRate ? (
          <div
            className="rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-2"
            style={{
              background:
                runRate.tone === "warn"
                  ? "rgba(200, 80, 26, 0.09)"
                  : runRate.tone === "ok"
                    ? "rgba(0, 121, 92, 0.09)"
                    : "rgba(var(--spark-ink-rgb), 0.03)",
              border:
                runRate.tone === "warn"
                  ? "1px solid rgba(200, 80, 26, 0.28)"
                  : runRate.tone === "ok"
                    ? "1px solid rgba(0, 121, 92, 0.28)"
                    : "1px solid var(--spark-border)",
            }}
          >
            <div>
              <p className="text-sm font-semibold">{runRate.headline}</p>
              <p
                className="text-xs mt-0.5"
                style={{ color: "var(--plan-muted)" }}
              >
                {runRate.detail}
              </p>
            </div>
            {plan.targetCount ? (
              <span className="text-sm font-semibold tab-num">
                {Math.min(
                  100,
                  Math.round((plan.pipeline.planned / plan.targetCount) * 100),
                )}
                % booked
              </span>
            ) : null}
          </div>
        ) : null}

        {/* Mini goal & live outcomes strip */}
        {(plan.targetSamples ||
          plan.targetUnitsSold ||
          plan.targetCases ||
          (plan.outcomes?.consumersSampled ?? 0) > 0 ||
          (plan.outcomes?.unitsSold ?? 0) > 0 ||
          (plan.outcomes?.casesCommitted ?? 0) > 0) ? (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
            <div
              className="rounded-xl px-3 py-2.5"
              style={{ border: "1px solid var(--spark-border)" }}
            >
              <span
                className="text-[11px] uppercase tracking-wider block"
                style={{ color: "var(--plan-faint)" }}
              >
                Sampled
              </span>
              <span className="text-base font-semibold tab-num">
                {(plan.outcomes?.consumersSampled ?? 0).toLocaleString("en-US")}
                {plan.targetSamples ? (
                  <span
                    className="text-xs font-normal ml-1"
                    style={{ color: "var(--plan-faint)" }}
                  >
                    / {plan.targetSamples.toLocaleString("en-US")}
                  </span>
                ) : null}
              </span>
            </div>

            <div
              className="rounded-xl px-3 py-2.5"
              style={{ border: "1px solid var(--spark-border)" }}
            >
              <span
                className="text-[11px] uppercase tracking-wider block"
                style={{ color: "var(--plan-faint)" }}
              >
                Units sold
              </span>
              <span className="text-base font-semibold tab-num">
                {(plan.outcomes?.unitsSold ?? 0).toLocaleString("en-US")}
                {plan.targetUnitsSold ? (
                  <span
                    className="text-xs font-normal ml-1"
                    style={{ color: "var(--plan-faint)" }}
                  >
                    / {plan.targetUnitsSold.toLocaleString("en-US")}
                  </span>
                ) : null}
              </span>
            </div>

            <div
              className="rounded-xl px-3 py-2.5"
              style={{ border: "1px solid var(--spark-border)" }}
            >
              <span
                className="text-[11px] uppercase tracking-wider block"
                style={{ color: "var(--plan-faint)" }}
              >
                Cases dropped
              </span>
              <span className="text-base font-semibold tab-num">
                {(plan.outcomes?.casesCommitted ?? 0).toLocaleString("en-US")}
                {plan.targetCases ? (
                  <span
                    className="text-xs font-normal ml-1"
                    style={{ color: "var(--plan-faint)" }}
                  >
                    / {plan.targetCases.toLocaleString("en-US")}
                  </span>
                ) : null}
              </span>
            </div>

            <div
              className="rounded-xl px-3 py-2.5"
              style={{ border: "1px solid var(--spark-border)" }}
            >
              <span
                className="text-[11px] uppercase tracking-wider block"
                style={{ color: "var(--plan-faint)" }}
              >
                Conversion
              </span>
              <span className="text-base font-semibold tab-num">
                {plan.outcomes?.conversionPct != null
                  ? `${plan.outcomes.conversionPct}%`
                  : "—"}
              </span>
            </div>
          </div>
        ) : null}

        <StatusMixBar rows={rosterRows} />
      </div>

      {/* 4. Inline Progressive Edit Form (Admins & Clients) */}
      <AnimatePresence>
        {editing && canEditPlan ? (
          <motion.form
            key="edit"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 4 }}
            transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
            onSubmit={save}
            className="spark-card space-y-4 max-w-2xl"
          >
            <div>
              <h2 className="spark-title text-xl font-semibold">Edit plan</h2>
              <p className="spark-support mt-1 text-sm">
                {editStep === 1
                  ? "Name, stage, activation channels, and brief."
                  : "Window, targets, budget, focus accounts/SKUs, and owner."}
              </p>
            </div>
            {editStep === 1 ? (
              <div className="space-y-3.5">
                <input
                  className="plans-input"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                  autoFocus
                />
                <div className="space-y-1.5">
                  <span
                    className="text-xs uppercase tracking-wider block"
                    style={{ color: "var(--plan-muted)" }}
                  >
                    Activation channels
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {PLAN_CHANNEL_ORDER.map((ch) => {
                      const on = channels.includes(ch);
                      return (
                        <button
                          key={ch}
                          type="button"
                          aria-pressed={on}
                          onClick={() => toggleEditChannel(ch)}
                          className={`plans-chip text-xs ${on ? "plans-chip-on" : ""}`}
                        >
                          {PLAN_CHANNELS[ch].label}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <label className="text-sm space-y-1.5 block">
                  <span style={{ color: "var(--plan-muted)" }}>Stage</span>
                  <select
                    className="plans-input"
                    value={stage}
                    onChange={(e) => setStage(normalizeStageKey(e.target.value))}
                  >
                    <option value="draft">Draft</option>
                    <option value="proposed">Proposed</option>
                    <option value="active">Active</option>
                    <option value="completed">Completed</option>
                  </select>
                </label>
                <textarea
                  className="plans-input min-h-[76px]"
                  placeholder="Concept brief"
                  value={brief}
                  onChange={(e) => setBrief(e.target.value)}
                />
              </div>
            ) : (
              <div className="space-y-3.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="text-sm space-y-1.5 block">
                    <span style={{ color: "var(--plan-muted)" }}>Start</span>
                    <input
                      type="date"
                      className="plans-input"
                      value={startDate}
                      onChange={(e) => setStartDate(e.target.value)}
                    />
                  </label>
                  <label className="text-sm space-y-1.5 block">
                    <span style={{ color: "var(--plan-muted)" }}>End</span>
                    <input
                      type="date"
                      className="plans-input"
                      value={endDate}
                      onChange={(e) => setEndDate(e.target.value)}
                    />
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="text-sm space-y-1.5 block">
                    <span style={{ color: "var(--plan-muted)" }}>
                      {targetInputLabelForChannels(channels)}
                    </span>
                    <input
                      type="number"
                      min={1}
                      step={1}
                      className="plans-input"
                      placeholder="e.g. 40"
                      value={targetCount}
                      onChange={(e) => setTargetCount(e.target.value)}
                    />
                  </label>
                  <label className="text-sm space-y-1.5 block">
                    <span style={{ color: "var(--plan-muted)" }}>
                      Budget (USD)
                    </span>
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      className="plans-input"
                      placeholder="e.g. 15000"
                      value={budgetDollars}
                      onChange={(e) => setBudgetDollars(e.target.value)}
                    />
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <label className="text-sm space-y-1.5 block">
                    <span style={{ color: "var(--plan-muted)" }}>
                      Target samples
                    </span>
                    <input
                      type="number"
                      min={1}
                      step={1}
                      className="plans-input"
                      value={targetSamples}
                      onChange={(e) => setTargetSamples(e.target.value)}
                    />
                  </label>
                  <label className="text-sm space-y-1.5 block">
                    <span style={{ color: "var(--plan-muted)" }}>
                      Target units sold
                    </span>
                    <input
                      type="number"
                      min={1}
                      step={1}
                      className="plans-input"
                      value={targetUnitsSold}
                      onChange={(e) => setTargetUnitsSold(e.target.value)}
                    />
                  </label>
                  <label className="text-sm space-y-1.5 block">
                    <span style={{ color: "var(--plan-muted)" }}>
                      Target cases dropped
                    </span>
                    <input
                      type="number"
                      min={1}
                      step={1}
                      className="plans-input"
                      value={targetCases}
                      onChange={(e) => setTargetCases(e.target.value)}
                    />
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <label className="text-sm space-y-1.5 block">
                    <span style={{ color: "var(--plan-muted)" }}>Markets</span>
                    <input
                      className="plans-input"
                      placeholder="CA, TX, NY"
                      value={markets}
                      onChange={(e) => setMarkets(e.target.value)}
                    />
                  </label>
                  <label className="text-sm space-y-1.5 block">
                    <span style={{ color: "var(--plan-muted)" }}>
                      Focus retailers / accounts
                    </span>
                    <input
                      className="plans-input"
                      placeholder="Whole Foods, Equinox"
                      value={focusRetailers}
                      onChange={(e) => setFocusRetailers(e.target.value)}
                    />
                  </label>
                  <label className="text-sm space-y-1.5 block">
                    <span style={{ color: "var(--plan-muted)" }}>
                      Focus SKUs
                    </span>
                    <input
                      className="plans-input"
                      placeholder="Yuzu Citrus, Ginger Lime"
                      value={focusSkus}
                      onChange={(e) => setFocusSkus(e.target.value)}
                    />
                  </label>
                </div>

                {isAdmin && tenantId ? (
                  <label className="text-sm space-y-1.5 block">
                    <span style={{ color: "var(--plan-muted)" }}>Owner</span>
                    <Suspense
                      fallback={
                        <select className="plans-input" disabled>
                          <option>Loading…</option>
                        </select>
                      }
                    >
                      <OwnerPicker
                        tenantId={tenantId}
                        value={ownerId}
                        onChange={setOwnerId}
                      />
                    </Suspense>
                  </label>
                ) : null}
              </div>
            )}
            <div className="flex flex-wrap gap-2 pt-1">
              {editStep === 1 ? (
                <>
                  <SparkPrimaryButton
                    disabled={!name.trim()}
                    onClick={() => setEditStep(2)}
                  >
                    Continue
                  </SparkPrimaryButton>
                  <SparkGhostButton onClick={() => setEditing(false)}>
                    Cancel
                  </SparkGhostButton>
                </>
              ) : (
                <>
                  <SparkPrimaryButton
                    type="submit"
                    disabled={updating || !name.trim()}
                  >
                    {updating ? "Saving…" : "Save changes"}
                  </SparkPrimaryButton>
                  <SparkGhostButton onClick={() => setEditStep(1)}>
                    Back
                  </SparkGhostButton>
                </>
              )}
            </div>
          </motion.form>
        ) : null}
      </AnimatePresence>

      {/* 5. Attach Unplanned Requests Panel */}
      {showAttach && canEditPlan && tenantId ? (
        <div className="spark-card space-y-3">
          <h2 className="spark-title text-lg font-semibold">
            Attach existing requests
          </h2>
          <p className="text-sm" style={{ color: "var(--plan-muted)" }}>
            Pull unplanned Tracker rows onto this campaign plan.
          </p>
          <Suspense
            fallback={
              <p className="text-sm" style={{ color: "var(--plan-muted)" }}>
                Loading…
              </p>
            }
          >
            <AttachUnplannedPanel
              planId={plan.id}
              tenantId={tenantId}
              refreshKey={refreshKey}
              createHref={createHref}
              onAttached={bump}
              onClose={() => setShowAttach(false)}
            />
          </Suspense>
        </div>
      ) : null}

      {/* 6. Primary Hub Tabs: Schedule & Slate | Results & Proof */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2" role="tablist" aria-label="Plan sections">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "schedule"}
            onClick={() => setActiveTab("schedule")}
            className={`plans-chip inline-flex items-center gap-1.5 ${
              activeTab === "schedule" ? "plans-chip-on" : ""
            }`}
          >
            <CalendarDays size={14} aria-hidden="true" />
            Schedule & Slate ({plan.requestCount})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "results"}
            onClick={() => setActiveTab("results")}
            className={`plans-chip inline-flex items-center gap-1.5 ${
              activeTab === "results" ? "plans-chip-on" : ""
            }`}
          >
            <BarChart3 size={14} aria-hidden="true" />
            Results & Proof
          </button>
        </div>
        <Link
          to={trackerHref}
          className="text-sm"
          style={{ color: "var(--spark-lime)" }}
        >
          Full Tracker →
        </Link>
      </div>

      {activeTab === "schedule" ? (
        <div className="spark-card">
          {tenantId ? (
            <Suspense
              fallback={
                <p className="text-sm" style={{ color: "var(--plan-muted)" }}>
                  Loading schedule…
                </p>
              }
            >
              <PlanScheduleSection
                planId={plan.id}
                planUuid={plan.uuid}
                startDate={plan.startDate}
                endDate={plan.endDate}
                tenantId={tenantId}
                refreshKey={refreshKey}
                canEdit={canEditPlan}
                onOpenAdd={openAddDrawer}
                onChanged={bump}
                onStatusRows={setRosterRows}
              />
            </Suspense>
          ) : null}
        </div>
      ) : (
        <Suspense
          fallback={
            <div
              className="spark-card text-center text-sm py-10"
              style={{ color: "var(--plan-muted)" }}
            >
              Aggregating campaign results…
            </div>
          }
        >
          <PlanResultsTab
            planUuid={plan.uuid}
            refreshKey={refreshKey}
            targets={{
              name: plan.name,
              targetCount: plan.targetCount,
              targetSamples: plan.targetSamples,
              targetUnitsSold: plan.targetUnitsSold,
              targetCases: plan.targetCases,
              budgetDollars: plan.budgetDollars,
            }}
          />
        </Suspense>
      )}

      {/* 7. Drawers & Confirm Dialogs */}
      <AddPlanActivationSheet
        open={addSheetOpen}
        onOpenChange={setAddSheetOpen}
        planId={plan.id}
        planName={plan.name}
        tenantId={tenantId}
        planChannels={planChannels}
        defaultDate={addSheetDate}
        defaultStateCode={defaultState}
        focusSkus={plan.focusSkus}
        onAdded={bump}
      />

      {buyerPackOpen ? (
        <Suspense fallback={null}>
          <BuyerProofPackSheet
            open={buyerPackOpen}
            onOpenChange={setBuyerPackOpen}
            tenantId={tenantId ? String(tenantId) : null}
            brandName={plan.name}
            initialStartDate={plan.startDate ?? undefined}
            initialEndDate={plan.endDate ?? undefined}
            initialRetailer={plan.focusRetailers[0] ?? ""}
            initialMarket={plan.markets[0] ?? ""}
            knownRetailers={plan.focusRetailers}
            knownMarkets={plan.markets}
          />
        </Suspense>
      ) : null}

      {confirmApproveAll ? (
        <SparkConfirm
          kicker="Co-approval"
          title={`Approve all ${pendingApprovalCount} pending activation${
            pendingApprovalCount === 1 ? "" : "s"
          }?`}
          body="This moves every pending stop on this plan to Approved, creates their staffing events, and activates the plan."
          confirmLabel={`Approve ${pendingApprovalCount}`}
          busy={approvingAll}
          onConfirm={executeApproveAll}
          onCancel={() => setConfirmApproveAll(false)}
        />
      ) : null}

      {confirmDeletePlan ? (
        <SparkConfirm
          tone="danger"
          kicker="Delete plan"
          title={`Delete plan "${plan.name}"?`}
          body="Requests stay in the tracker; they are only detached from this plan."
          confirmLabel="Delete plan"
          busy={deleting}
          onConfirm={executeRemovePlan}
          onCancel={() => setConfirmDeletePlan(false)}
        />
      ) : null}
    </div>
  );
};

export default function PlanDetail() {
  const { uuid } = useParams<{ uuid: string }>();

  return (
    <Layout>
      {!uuid ? (
        <p style={{ color: "var(--plan-muted)" }}>Missing plan id.</p>
      ) : (
        <Suspense
          fallback={
            <div className="plans-shell">
              <div
                className="spark-card text-center text-sm py-10"
                style={{ color: "var(--plan-muted)" }}
              >
                Loading plan…
              </div>
            </div>
          }
        >
          <PlanDetailInner uuid={uuid} />
        </Suspense>
      )}
    </Layout>
  );
}
