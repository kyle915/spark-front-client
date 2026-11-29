import {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { Link, useNavigate } from "react-router";
import { Calendar } from "lucide-react";
import { LAYER_PRIORITY, useEscapeClose } from "@/hooks/useEscapeClose";
import { formatEventDate } from "@/utils/eventLabel";
import { useLazyLoadQuery, useMutation } from "react-relay/hooks";
import { commitLocalUpdate, commitMutation } from "relay-runtime";
import environment from "@/api/relay/environment";
import { refreshSidebarCounts } from "@/hooks/useSidebarCounts";
import {
  applyRecapApprovalToStore,
  notifyRecapApprovalChanged,
  subscribeRecapApprovalChanged,
} from "@/recap/recapApprovalSync";
import {
  applyRequestDecisionToStore,
  notifyRequestApprovalChanged,
  subscribeRequestApprovalChanged,
  type RequestDecision,
} from "@/requests/requestApprovalSync";
import Layout from "@/layout/Layout";
import { PanelSkeleton } from "@/layout/PageSkeletons";
import SparkEmptyState from "@/shared/SparkEmptyState";
import {
  RecapQuickPeekSheet,
  type RecapQuickPeekItem,
} from "@/recap/RecapQuickPeekSheet";
import { stepQuickPeekIndex } from "@/requests/quickPeekNav";
import { useAuthStore } from "@/store/authStore";
import { useStoreSheetStore } from "@/store/storeSheetStore";
import TerritoryScopeBadge from "@/shared/TerritoryScopeBadge";
import {
  territoryFilterArgs,
  useActiveTerritoryScope,
  useTerritoryStore,
  type ActiveTerritoryScope,
} from "@/store/territoryStore";
import { RecapsListQuery } from "@/api/queries/RecapsListQuery";
import type { RecapsListQuery as RecapsListQueryType } from "@api/queries/__generated__/RecapsListQuery.graphql";
import { CustomRecapsListQuery } from "@/api/queries/CustomRecapsListQuery";
import type { CustomRecapsListQuery as CustomRecapsListQueryType } from "@api/queries/__generated__/CustomRecapsListQuery.graphql";
import { RecapListKindsQuery } from "@/api/queries/RecapListKindsQuery";
import type { RecapListKindsQuery as RecapListKindsQueryType } from "@api/queries/__generated__/RecapListKindsQuery.graphql";
import { RECAPS_PAGE_SIZE } from "@/recap/unifiedRecapsFetch";

const APPROVALS_FIRST = Math.max(200, RECAPS_PAGE_SIZE);

const EMPTY_LEGACY_PAGE: RecapsListQueryType["response"] = {
  recaps: {
    totalCount: 0,
    pageInfo: {
      hasNextPage: false,
      hasPreviousPage: false,
      startCursor: null,
      endCursor: null,
    },
    edges: [],
  },
};

const EMPTY_CUSTOM_PAGE: CustomRecapsListQueryType["response"] = {
  customRecaps: {
    totalCount: 0,
    pageInfo: {
      hasNextPage: false,
      hasPreviousPage: false,
      startCursor: null,
      endCursor: null,
    },
    edges: [],
  },
};
import { ApproveRecapMutation } from "@/api/mutations/ApproveRecapMutation";
import type { ApproveRecapMutation as ApproveRecapMutationType } from "@api/mutations/__generated__/ApproveRecapMutation.graphql";
import { ApproveCustomRecapMutation } from "@/api/mutations/ApproveCustomRecapMutation";
import type { ApproveCustomRecapMutation as ApproveCustomRecapMutationType } from "@api/mutations/__generated__/ApproveCustomRecapMutation.graphql";
import { RequestsQuery } from "@/api/queries/RequestsQuery";
import { approvalNumberParts, type ApprovalNumbers } from "./approvalNumbers";
import type { RequestsQuery as RequestsQueryType } from "@api/queries/__generated__/RequestsQuery.graphql";
import { useAllConnectionPages } from "@/hooks/useAllConnectionPages";

import { ApproveRequestMutation } from "@/api/mutations/ApproveRequestMutation";
import type { ApproveRequestMutation as ApproveRequestMutationType } from "@api/mutations/__generated__/ApproveRequestMutation.graphql";
import { DeclineRequestMutation } from "@/api/mutations/DeclineRequestMutation";
import type { DeclineRequestMutation as DeclineRequestMutationType } from "@api/mutations/__generated__/DeclineRequestMutation.graphql";
import { recapFileUrl } from "@/utils/recapFileUrl";
import { thumbUrl } from "@/utils/thumb";

type PendingRequestNode = NonNullable<
  NonNullable<RequestsQueryType["response"]["requests"]["edges"][number]>["node"]
>;

/**
 * Spark v2 — Client Approvals (/my-approvals).
 *
 * The clean, brand-stakeholder counterpart to the admin `/approvals`
 * ops queue. Where the admin page is the RMM request-approval workload
 * (bulk approve/decline, decline-reason emails to requestors, SLA
 * tracking, "copy queue for Slack"), this page answers one question for
 * a client: "what recaps are still waiting on me?"
 *
 * It lists the client's own recaps that haven't been signed off yet
 * (approved == false), each with the event/recap summary and a
 * "Review" link to the recap detail. No admin ops controls.
 *
 * DATA SCOPE — safe. Both `recaps` and `customRecaps` are tenant-scoped
 * server-side (recaps/queries.py filters `event__tenant_id=tenant_id`),
 * and we pass `useAuthStore().tenantId` — the same id every per-tenant
 * surface resolves — so a client only ever sees their own tenant's
 * recaps. We additionally pass `approved: false` to fetch only the
 * pending pile.
 *
 * ONE-CLICK SIGN-OFF (safe as of the recap-IDOR sweep). approveRecap /
 * approveCustomRecap are now tenant-scoped on the backend: they authorize
 * the caller against the recap's owning tenant (#708) and a cross-tenant
 * id is denied with a non-existence-leaking "not found" (#247). So a
 * client can sign off their OWN recap straight from this list, and a
 * guessed cross-tenant id can neither be approved nor probed. Each row
 * keeps its "Review" link to the detail view; the inline "Approve" adds a
 * two-step confirm so a sign-off (which emails the requestor + mapped RMM
 * the PDF) is never a single stray click. On success the row drops off
 * immediately (the approved=false query also prunes it on its next fetch).
 */

type PendingRecap = {
  kind: "legacy" | "custom";
  id: string;
  uuid: string;
  name: string;
  /** YYYY-MM-DD or ISO; "" when neither event date nor createdAt exist. */
  date: string;
  venue: string | null;
  /** "Venue · City, ST" — best-effort, "—" when unknown. */
  where: string;
  /** "Event Activation" / template name / null. */
  typeLabel: string | null;
  /** Sort key — event date (ms), falling back to createdAt, then 0. */
  sortMs: number;
  heroImage: string | null;
  fileCount: number;
  /** Headline numbers the recap reported; absent on legacy recaps. */
  numbers: ApprovalNumbers;
};

const fmtDate = (raw: string | null | undefined): string =>
  formatEventDate(raw) || "—";

const toMs = (raw: string | null | undefined): number => {
  if (!raw) return 0;
  const t = new Date(raw).getTime();
  return Number.isFinite(t) ? t : 0;
};

const joinWhere = (venue: string | null, city: string | null, st: string | null): string => {
  const place = [city, st].filter(Boolean).join(", ");
  const parts = [venue, place].filter(Boolean);
  return parts.length ? parts.join(" · ") : "—";
};

/* ─────────────────── row ─────────────────── */

const ApprovalRow: React.FC<{
  row: PendingRecap;
  onApproved: (key: string) => void;
  selected: boolean;
  onToggleSelected: (key: string) => void;
  onQuickPeek: () => void;
}> = ({ row, onApproved, selected, onToggleSelected, onQuickPeek }) => {
  const reviewTo =
    row.kind === "custom"
      ? `/recap/view-custom/${row.uuid}`
      : `/recap/view/${row.uuid}`;

  // Both hooks are created unconditionally (rules of hooks); we fire the one
  // matching this row's kind. Approval is tenant-scoped server-side (#708)
  // and cross-tenant ids read as "not found" (#247), so this is safe.
  const [commitLegacy, legacyInFlight] =
    useMutation<ApproveRecapMutationType>(ApproveRecapMutation);
  const [commitCustom, customInFlight] =
    useMutation<ApproveCustomRecapMutationType>(ApproveCustomRecapMutation);

  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inFlight = legacyInFlight || customInFlight;
  useEscapeClose(confirming, () => setConfirming(false), {
    priority: LAYER_PRIORITY.MENU,
    saving: inFlight,
  });
  const hasPhotos = Boolean(row.heroImage) || row.fileCount > 0;
  const numberParts = approvalNumberParts(row.numbers);

  const approve = useCallback(() => {
    setError(null);
    const key = `${row.kind}:${row.id}`;
    const fail = (msg?: string | null) =>
      setError(msg ?? "Couldn't sign off this recap. Please try again.");
    if (row.kind === "custom") {
      commitCustom({
        variables: { input: { id: row.id, approved: true } },
        onCompleted: (res) =>
          res.approveCustomRecap?.success
            ? onApproved(key)
            : fail(res.approveCustomRecap?.message),
        onError: () => fail(),
      });
    } else {
      commitLegacy({
        variables: { input: { id: row.id, approved: true } },
        onCompleted: (res) =>
          res.approveRecap?.success
            ? onApproved(key)
            : fail(res.approveRecap?.message),
        onError: () => fail(),
      });
    }
  }, [row.kind, row.id, commitCustom, commitLegacy, onApproved]);

  return (
    <li
      className="spark-card p-4 flex items-center justify-between gap-4 flex-wrap"
      style={{
        background: "var(--spark-card-bg, rgba(var(--spark-ink-rgb),0.02))",
        borderRadius: 14,
      }}
    >
      <input
        type="checkbox"
        checked={selected}
        onChange={() => onToggleSelected(`${row.kind}:${row.id}`)}
        aria-label={`Select ${row.name} for sign-off`}
        className="w-4 h-4 shrink-0"
        style={{ accentColor: "var(--spark-lime)" }}
      />
      {row.heroImage ? (
        <button
          type="button"
          onClick={onQuickPeek}
          className="shrink-0 rounded-lg overflow-hidden cursor-pointer"
          aria-label={`Quick peek ${row.name}`}
          title="Quick peek (j / k to step)"
        >
          <img
            src={row.heroImage}
            alt=""
            className="w-16 h-16 rounded-lg object-cover block"
          />
        </button>
      ) : (
        <div
          className="w-16 h-16 rounded-lg shrink-0 flex items-center justify-center mono text-[10px] text-center px-1"
          style={{
            letterSpacing: "0.08em",
            background: "rgba(var(--spark-ink-rgb),0.04)",
            border: "1px dashed rgba(var(--spark-ink-rgb),0.18)",
            color: "var(--spark-text-meta)",
          }}
        >
          {row.fileCount > 0 ? `${row.fileCount} PHOTOS` : "NO PHOTOS"}
        </div>
      )}
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-sm font-semibold truncate">{row.name}</span>
          <span className="chip chip-orange">AWAITING SIGN-OFF</span>
          {row.typeLabel && (
            <span
              className="mono text-[10px] px-2 py-0.5 rounded-full"
              style={{
                letterSpacing: "0.12em",
                color: "var(--spark-text-secondary)",
                background: "rgba(var(--spark-ink-rgb),0.05)",
                border: "1px solid rgba(var(--spark-ink-rgb),0.12)",
              }}
            >
              {row.typeLabel.toUpperCase()}
            </span>
          )}
        </div>
        {row.date ? (
          <div
            className="mt-1 flex items-center gap-1.5 text-[12px] font-medium shrink-0 whitespace-nowrap tab-num"
            style={{ color: "var(--spark-text-secondary)" }}
          >
            <Calendar
              size={12}
              strokeWidth={1.85}
              className="shrink-0 opacity-75"
              aria-hidden
            />
            <span className="mono text-[10px] uppercase tracking-[0.1em] opacity-75">
              Event
            </span>
            <span aria-hidden className="opacity-50">
              ·
            </span>
            <span className="shrink-0 whitespace-nowrap">{fmtDate(row.date)}</span>
          </div>
        ) : null}
        <p className="text-[13px] mt-1 truncate" style={{ color: "var(--spark-text-meta)" }}>
          {row.venue ? (
            <>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  useStoreSheetStore.getState().openStoreSheet({
                    recapId: row.uuid,
                    storeName: row.venue,
                    fallbackTitle: row.venue,
                  });
                }}
                title={`Open store profile for ${row.venue}`}
                className="underline underline-offset-2 cursor-pointer"
                style={{
                  color: "var(--spark-text-secondary)",
                  background: "none",
                  border: 0,
                  padding: 0,
                }}
              >
                {row.venue}
              </button>
              {row.where.startsWith(`${row.venue} · `)
                ? row.where.slice(row.venue.length)
                : ""}
            </>
          ) : (
            row.where
          )}
        </p>
        {numberParts.length > 0 && (
          <p className="text-sm mt-1.5 flex items-center gap-4 flex-wrap">
            {numberParts.map((part) => (
              <span key={part.label}>
                <span className="font-semibold tabular-nums">{part.value}</span>{" "}
                <span style={{ color: "var(--spark-text-meta)" }}>{part.label}</span>
              </span>
            ))}
          </p>
        )}
        {error && (
          <p
            className="text-[12px] mt-1.5"
            style={{ color: "var(--spark-danger, #ff7a7a)" }}
            role="alert"
          >
            {error}
          </p>
        )}
      </div>

      <div className="flex items-center gap-2 shrink-0 flex-wrap">
        <button
          type="button"
          onClick={onQuickPeek}
          className="px-3.5 py-2 rounded-lg text-sm font-semibold transition cursor-pointer"
          style={{
            background: "transparent",
            color: "var(--spark-text-secondary)",
            border: "1px solid var(--spark-border)",
          }}
          title="Quick peek in side drawer (j / k to step, a to approve)"
        >
          Quick peek
        </button>
        <Link
          to={reviewTo}
          className="px-3.5 py-2 rounded-lg text-sm font-semibold transition"
          style={{
            background: "rgba(var(--spark-ink-rgb),0.06)",
            color: "var(--spark-text)",
            textDecoration: "none",
            border: "1px solid rgba(var(--spark-ink-rgb),0.14)",
          }}
          title="Open this recap to review the details"
        >
          Review →
        </Link>

        {confirming ? (
          <>
            <button
              type="button"
              onClick={approve}
              disabled={inFlight}
              className="px-4 py-2 rounded-xl text-sm font-semibold transition"
              style={{
                background: "var(--spark-lime)",
                color: "var(--spark-on-accent)",
                border: "none",
                opacity: inFlight ? 0.6 : 1,
                cursor: inFlight ? "default" : "pointer",
              }}
              title="Confirm — this signs off the recap and emails the requestor + RMM"
            >
              {inFlight ? "Signing off…" : "Confirm sign-off"}
            </button>
            <button
              type="button"
              onClick={() => setConfirming(false)}
              disabled={inFlight}
              className="px-3 py-2 rounded-xl text-sm font-semibold transition"
              style={{
                background: "transparent",
                color: "var(--spark-text-secondary)",
                border: "1px solid rgba(var(--spark-ink-rgb),0.14)",
                cursor: inFlight ? "default" : "pointer",
              }}
            >
              Cancel
            </button>
          </>
        ) : hasPhotos ? (
          <button
            type="button"
            onClick={() => setConfirming(true)}
            className="px-4 py-2 rounded-xl text-sm font-semibold transition"
            style={{
              background: "transparent",
              color: "var(--spark-lime)",
              border: "1px solid var(--spark-lime)",
              cursor: "pointer",
            }}
            title="Review the photos on this row, then confirm"
          >
            Approve
          </button>
        ) : (
          <Link
            to={reviewTo}
            className="px-4 py-2 rounded-xl text-sm font-semibold transition"
            style={{
              background: "transparent",
              color: "var(--spark-lime)",
              textDecoration: "none",
              border: "1px solid var(--spark-lime)",
            }}
            title="Open the recap — there are no photos on this row"
          >
            Review first
          </Link>
        )}
      </div>
    </li>
  );
};

/* ─────────────────── kind-gated dual fetch ─────────────────── */

const ApprovalsLegacyLive: React.FC<{
  variables: RecapsListQueryType["variables"];
  fetchKey: number;
  children: (data: RecapsListQueryType["response"]) => ReactNode;
}> = ({ variables, fetchKey, children }) => {
  const data = useLazyLoadQuery<RecapsListQueryType>(
    RecapsListQuery,
    variables,
    { fetchPolicy: fetchKey === 0 ? "store-and-network" : "network-only", fetchKey },
  );
  return <>{children(data)}</>;
};

const ApprovalsLegacyGate: React.FC<{
  enabled: boolean;
  variables: RecapsListQueryType["variables"];
  fetchKey: number;
  children: (data: RecapsListQueryType["response"]) => ReactNode;
}> = ({ enabled, variables, fetchKey, children }) => {
  if (!enabled) return <>{children(EMPTY_LEGACY_PAGE)}</>;
  return (
    <ApprovalsLegacyLive variables={variables} fetchKey={fetchKey}>
      {children}
    </ApprovalsLegacyLive>
  );
};

const ApprovalsCustomLive: React.FC<{
  variables: CustomRecapsListQueryType["variables"];
  fetchKey: number;
  children: (data: CustomRecapsListQueryType["response"]) => ReactNode;
}> = ({ variables, fetchKey, children }) => {
  const data = useLazyLoadQuery<CustomRecapsListQueryType>(
    CustomRecapsListQuery,
    variables,
    { fetchPolicy: fetchKey === 0 ? "store-and-network" : "network-only", fetchKey },
  );
  return <>{children(data)}</>;
};

const ApprovalsCustomGate: React.FC<{
  enabled: boolean;
  variables: CustomRecapsListQueryType["variables"];
  fetchKey: number;
  children: (data: CustomRecapsListQueryType["response"]) => ReactNode;
}> = ({ enabled, variables, fetchKey, children }) => {
  if (!enabled) return <>{children(EMPTY_CUSTOM_PAGE)}</>;
  return (
    <ApprovalsCustomLive variables={variables} fetchKey={fetchKey}>
      {children}
    </ApprovalsCustomLive>
  );
};

/* ─────────────────── inner ─────────────────── */

const ClientApprovalsInner: React.FC<{
  scope: ActiveTerritoryScope;
  onResetToNational: () => void;
}> = ({ scope, onResetToNational }) => {
  const { tenantId } = useAuthStore();
  const [refreshKey, setRefreshKey] = useState(0);

  // Rows the client just signed off — hidden immediately for snappy feedback.
  // The approved=false queries also prune them on their next network refresh
  // (store-and-network), so this is belt-and-suspenders, not the only path.
  const [approvedKeys, setApprovedKeys] = useState<Set<string>>(
    () => new Set(),
  );
  useEffect(
    () =>
      subscribeRecapApprovalChanged(() => setRefreshKey((k) => k + 1), {
        ignoreSource: "client-approvals",
      }),
    [],
  );
  const handleApproved = useCallback(
    (key: string) => {
      setApprovedKeys((prev) => {
        const next = new Set(prev);
        next.add(key);
        return next;
      });
      const sep = key.indexOf(":");
      const id = sep >= 0 ? key.slice(sep + 1) : key;
      if (id) {
        commitLocalUpdate(environment, (store) => {
          applyRecapApprovalToStore(store, [id], true);
        });
      }
      notifyRecapApprovalChanged({
        ids: id ? [id] : [],
        approved: true,
        source: "client-approvals",
      });
      void refreshSidebarCounts(environment, tenantId);
    },
    [tenantId],
  );

  // Kind gate (same as SparkRecapsList) — skip the unused GraphQL
  // pipeline when the tenant only has legacy or only custom rows.
  const kindsData = useLazyLoadQuery<RecapListKindsQueryType>(
    RecapListKindsQuery,
    { tenantId: tenantId ?? null },
    { fetchPolicy: "store-or-network" },
  );
  const hasLegacy = Boolean(kindsData.recapListKinds?.hasLegacy);
  const hasCustom = Boolean(kindsData.recapListKinds?.hasCustom);
  // Empty probe → still hit both so a brand mid-migration is not blank.
  const enableLegacy = hasLegacy || (!hasLegacy && !hasCustom);
  const enableCustom = hasCustom || (!hasLegacy && !hasCustom);
  const territoryArgs = useMemo(() => territoryFilterArgs(scope), [scope]);
  const listFilters = useMemo(
    () =>
      tenantId ? { tenantId, approved: false, ...territoryArgs } : null,
    [tenantId, territoryArgs],
  );

  return (
    <ApprovalsLegacyGate
      enabled={enableLegacy}
      variables={{ first: APPROVALS_FIRST, filters: listFilters }}
      fetchKey={refreshKey}
    >
      {(data) => (
        <ApprovalsCustomGate
          enabled={enableCustom}
          variables={{ first: APPROVALS_FIRST, filters: listFilters }}
          fetchKey={refreshKey}
        >
          {(customData) => (
            <ClientApprovalsMerged
              data={data}
              customData={customData}
              approvedKeys={approvedKeys}
              onApproved={handleApproved}
              scope={scope}
              onResetToNational={onResetToNational}
            />
          )}
        </ApprovalsCustomGate>
      )}
    </ApprovalsLegacyGate>
  );
};

const ClientApprovalsMerged: React.FC<{
  data: RecapsListQueryType["response"];
  customData: CustomRecapsListQueryType["response"];
  approvedKeys: Set<string>;
  onApproved: (key: string) => void;
  scope: ActiveTerritoryScope;
  onResetToNational: () => void;
}> = ({ data, customData, approvedKeys, onApproved, scope, onResetToNational }) => {
  const navigate = useNavigate();
  const [peekIndex, setPeekIndex] = useState<number | null>(null);
  const [peekApproving, setPeekApproving] = useState(false);
  const rows: PendingRecap[] = useMemo(() => {
    const legacy: PendingRecap[] =
      data?.recaps?.edges
        ?.map((e) => e?.node)
        ?.filter((n): n is NonNullable<typeof n> => Boolean(n))
        ?.map((n) => {
          const venue = n.eventRetailer || null;
          const st = n.eventState || null;
          const date = n.eventDate ?? n.createdAt ?? "";
          return {
            kind: "legacy" as const,
            id: String(n.id),
            uuid: String(n.uuid),
            name: n.name ?? "Untitled recap",
            date,
            venue,
            where: joinWhere(venue, null, st),
            typeLabel: n.requestTypeName ?? null,
            sortMs: toMs(n.eventDate) || toMs(n.createdAt),
            heroImage: n.heroFile?.file
              ? thumbUrl(recapFileUrl(n.heroFile.file), 400)
              : null,
            fileCount: n.recapFilesCount ?? 0,
            numbers: {},
          };
        }) ?? [];

    const custom: PendingRecap[] =
      customData?.customRecaps?.edges
        ?.map((e) => e?.node)
        ?.filter((n): n is NonNullable<typeof n> => Boolean(n))
        ?.map((n) => {
          const date = n.eventDate ?? n.createdAt ?? "";
          return {
            kind: "custom" as const,
            id: String(n.id),
            uuid: String(n.uuid),
            name:
              n.name ??
              n.customRecapTemplate?.name ??
              "Custom recap",
            date,
            venue: n.eventRetailer || null,
            where: joinWhere(
              n.eventRetailer || null,
              n.eventRetailer ? null : (n.eventAddress ?? null),
              n.eventState || null,
            ),
            typeLabel: n.customRecapTemplate?.name ?? null,
            sortMs: toMs(n.eventDate) || toMs(n.createdAt),
            heroImage: n.heroImageUrl ? thumbUrl(n.heroImageUrl, 400) : null,
            fileCount: n.customRecapFilesCount ?? 0,
            numbers: {
              sampled: n.consumersSampled,
              sold: n.soldUnits,
              engaged: n.peopleEngaged ?? n.totalEngagements,
            },
          };
        }) ?? [];

    return [...legacy, ...custom].sort((a, b) => b.sortMs - a.sortMs);
  }, [data, customData]);

  const [photoFilter, setPhotoFilter] = useState<"all" | "with_photos" | "missing_photos">("all");
  const [searchQuery, setSearchQuery] = useState("");

  const visibleRows = useMemo(
    () => rows.filter((r) => !approvedKeys.has(`${r.kind}:${r.id}`)),
    [rows, approvedKeys],
  );

  const photoCounts = useMemo(() => {
    let withPhotos = 0;
    let missingPhotos = 0;
    for (const r of visibleRows) {
      if (Boolean(r.heroImage) || r.fileCount > 0) withPhotos += 1;
      else missingPhotos += 1;
    }
    return { withPhotos, missingPhotos };
  }, [visibleRows]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return visibleRows.filter((r) => {
      const hasPhotos = Boolean(r.heroImage) || r.fileCount > 0;
      if (photoFilter === "with_photos" && !hasPhotos) return false;
      if (photoFilter === "missing_photos" && hasPhotos) return false;
      if (!q) return true;
      return (
        r.name.toLowerCase().includes(q) ||
        r.where.toLowerCase().includes(q) ||
        (r.typeLabel ?? "").toLowerCase().includes(q)
      );
    });
  }, [visibleRows, photoFilter, searchQuery]);

  // Bulk sign-off: tick rows, then confirm once. Each recap is signed off
  // with the same mutation the per-row button uses, one after another, so
  // a failure on one leaves the rest untouched and still selected.
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkConfirming, setBulkConfirming] = useState(false);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkNote, setBulkNote] = useState<string | null>(null);
  useEscapeClose(bulkConfirming, () => setBulkConfirming(false), {
    priority: LAYER_PRIORITY.MENU,
    saving: bulkBusy,
  });
  const toggleSelected = useCallback((key: string) => {
    setBulkNote(null);
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }, []);
  const selectedRows = useMemo(
    () => filteredRows.filter((r) => selected.has(`${r.kind}:${r.id}`)),
    [filteredRows, selected],
  );
  const allSelected =
    filteredRows.length > 0 && selectedRows.length === filteredRows.length;

  const signOffOne = (row: PendingRecap) =>
    new Promise<boolean>((resolve) => {
      if (row.kind === "custom") {
        commitMutation<ApproveCustomRecapMutationType>(environment, {
          mutation: ApproveCustomRecapMutation,
          variables: { input: { id: row.id, approved: true } },
          onCompleted: (res) => resolve(Boolean(res.approveCustomRecap?.success)),
          onError: () => resolve(false),
        });
      } else {
        commitMutation<ApproveRecapMutationType>(environment, {
          mutation: ApproveRecapMutation,
          variables: { input: { id: row.id, approved: true } },
          onCompleted: (res) => resolve(Boolean(res.approveRecap?.success)),
          onError: () => resolve(false),
        });
      }
    });

  const runBulk = async () => {
    setBulkBusy(true);
    setBulkConfirming(false);
    let failed = 0;
    for (const row of selectedRows) {
      const key = `${row.kind}:${row.id}`;
      const ok = await signOffOne(row);
      if (ok) {
        onApproved(key);
        setSelected((prev) => {
          const next = new Set(prev);
          next.delete(key);
          return next;
        });
      } else {
        failed += 1;
      }
    }
    setBulkBusy(false);
    setBulkNote(
      failed > 0
        ? `${failed} recap${failed === 1 ? "" : "s"} couldn't be signed off and ${failed === 1 ? "is" : "are"} still selected. Please try again.`
        : null,
    );
  };

  if (visibleRows.length === 0) {
    return (
      <SparkEmptyState
        done={!scope.active}
        title={
          scope.active && scope.summaryLabel
            ? `No pending recaps in ${scope.summaryLabel}`
            : "You're all caught up."
        }
        body={
          scope.active
            ? "Switch to All National to review recaps outside your pinned territory."
            : "Nothing awaiting your approval."
        }
        action={
          scope.active ? (
            <button
              type="button"
              onClick={onResetToNational}
              className="spark-btn-ghost"
            >
              Switch to All National
            </button>
          ) : undefined
        }
      />
    );
  }

  return (
    <>
      {visibleRows.length > 1 && (
        <div className="flex items-center justify-between gap-3 flex-wrap mb-3">
          <div className="pill-group">
            {(
              [
                { id: "all", label: `All (${visibleRows.length})` },
                { id: "with_photos", label: `With photos (${photoCounts.withPhotos})` },
                { id: "missing_photos", label: `No photos (${photoCounts.missingPhotos})` },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setPhotoFilter(opt.id)}
                className={`pill-btn ${photoFilter === opt.id ? "on" : ""}`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter by store, market, or program…"
            aria-label="Filter pending recaps"
            className="rounded-xl px-3 py-1.5 text-sm"
            style={{
              background: "var(--spark-bg)",
              border: "1px solid var(--spark-border)",
              color: "var(--spark-text)",
              minWidth: 220,
            }}
          />
        </div>
      )}
      <div className="flex items-center gap-3 flex-wrap mb-3 text-sm">
        <label className="inline-flex items-center gap-2 cursor-pointer">
          <input
            type="checkbox"
            checked={allSelected}
            onChange={() =>
              setSelected(
                allSelected
                  ? new Set()
                  : new Set(filteredRows.map((r) => `${r.kind}:${r.id}`)),
              )
            }
            className="w-4 h-4"
            style={{ accentColor: "var(--spark-lime)" }}
          />
          Select all ({filteredRows.length})
        </label>
        {selectedRows.length > 0 &&
          (bulkConfirming ? (
            <>
              <span>
                Sign off {selectedRows.length} recap
                {selectedRows.length === 1 ? "" : "s"}? Each one is emailed
                to your team.
              </span>
              <button
                type="button"
                onClick={runBulk}
                className="px-3 py-1.5 rounded-xl text-sm font-semibold"
                style={{ background: "var(--spark-lime)", color: "var(--spark-on-accent)" }}
              >
                Yes, sign off
              </button>
              <button
                type="button"
                onClick={() => setBulkConfirming(false)}
                className="underline"
                style={{ color: "var(--spark-text-secondary)" }}
              >
                Cancel
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => setBulkConfirming(true)}
              disabled={bulkBusy}
              className="px-3 py-1.5 rounded-xl text-sm font-semibold disabled:opacity-50"
              style={{
                color: "var(--spark-text)",
                border: "1px solid var(--spark-border)",
              }}
            >
              {bulkBusy
                ? "Signing off…"
                : `Sign off selected (${selectedRows.length})`}
            </button>
          ))}
        {bulkNote && (
          <span role="alert" style={{ color: "var(--spark-orange)" }}>
            {bulkNote}
          </span>
        )}
      </div>
      {filteredRows.length === 0 ? (
        <div
          className="spark-card p-6 text-center text-sm"
          style={{ color: "var(--spark-text-meta)" }}
        >
          No pending recaps match your filter.{" "}
          <button
            type="button"
            onClick={() => {
              setPhotoFilter("all");
              setSearchQuery("");
            }}
            className="underline font-semibold"
            style={{ color: "var(--spark-text)" }}
          >
            Reset filters
          </button>
        </div>
      ) : (
        <ul className="space-y-2">
          {filteredRows.map((r, idx) => (
            <ApprovalRow
              key={`${r.kind}:${r.id}`}
              row={r}
              onApproved={onApproved}
              selected={selected.has(`${r.kind}:${r.id}`)}
              onToggleSelected={toggleSelected}
              onQuickPeek={() => setPeekIndex(idx)}
            />
          ))}
        </ul>
      )}
      {(() => {
        const clampedIdx =
          peekIndex != null && filteredRows.length > 0
            ? Math.min(peekIndex, filteredRows.length - 1)
            : null;
        const activeRow = clampedIdx != null ? filteredRows[clampedIdx] : null;
        const peekRecap: RecapQuickPeekItem | null = activeRow
          ? {
              kind: activeRow.kind,
              id: activeRow.id,
              uuid: activeRow.uuid,
              name: activeRow.name,
              date: activeRow.date,
              retailerName: activeRow.venue || activeRow.where || activeRow.name,
              stateCode: null,
              approved: false,
              approvalMeta: null,
              heroImage: activeRow.heroImage,
              fileCount: activeRow.fileCount,
              engagements: activeRow.numbers.engaged ?? null,
              consumersSampled: activeRow.numbers.sampled ?? null,
              productsSold: activeRow.numbers.sold ?? null,
              isDryDemo: false,
              peopleEngaged: activeRow.numbers.engaged ?? null,
              cansSold: null,
              packsSold: null,
              accountSpendAmount: null,
              baName: "",
              isExternalBa: false,
              isThirdParty: false,
              excludeFromAggregates: false,
              sourceLabel: activeRow.typeLabel || "Recap",
              recapType: "retail",
              requestUuid: null,
              requestShortId: null,
              shareToken: null,
              sharedAt: null,
              archivedAt: null,
            }
          : null;

        const approveFromPeek = (item: RecapQuickPeekItem) => {
          if (peekApproving) return;
          setPeekApproving(true);
          const key = `${item.kind}:${item.id}`;
          const done = (ok: boolean) => {
            setPeekApproving(false);
            if (ok) {
              onApproved(key);
              if (filteredRows.length <= 1) setPeekIndex(null);
            }
          };
          if (item.kind === "custom") {
            commitMutation<ApproveCustomRecapMutationType>(environment, {
              mutation: ApproveCustomRecapMutation,
              variables: { input: { id: item.id, approved: true } },
              onCompleted: (res) => done(Boolean(res.approveCustomRecap?.success)),
              onError: () => done(false),
            });
          } else {
            commitMutation<ApproveRecapMutationType>(environment, {
              mutation: ApproveRecapMutation,
              variables: { input: { id: item.id, approved: true } },
              onCompleted: (res) => done(Boolean(res.approveRecap?.success)),
              onError: () => done(false),
            });
          }
        };

        return (
          <RecapQuickPeekSheet
            recap={peekRecap}
            open={peekRecap !== null}
            onOpenChange={(next) => {
              if (!next && !peekApproving) setPeekIndex(null);
            }}
            index={clampedIdx ?? 0}
            total={filteredRows.length}
            onPrev={() =>
              setPeekIndex((cur) =>
                cur == null
                  ? null
                  : stepQuickPeekIndex(cur, filteredRows.length, -1),
              )
            }
            onNext={() =>
              setPeekIndex((cur) =>
                cur == null
                  ? null
                  : stepQuickPeekIndex(cur, filteredRows.length, 1),
              )
            }
            isClient
            allowClientApprove
            approving={peekApproving}
            onApprove={approveFromPeek}
            onApproveAndNext={approveFromPeek}
            onOpenFull={(item) => {
              setPeekIndex(null);
              navigate(
                item.kind === "custom"
                  ? `/recap/view-custom/${item.uuid}`
                  : `/recap/view/${item.uuid}`,
              );
            }}
          />
        );
      })()}
    </>
  );
};

/* ═══════════════ requests: pending-approval queue ═══════════════ */
/*
 * The request twin of the recap queue above. This is the surface that was
 * missing: a client RMM had NO in-app list of incoming requests awaiting
 * their approve/decline — the Master Tracker sorts by event date and buries
 * a fresh submission, so the confirmation email was the only reliable path
 * (the REQ-1481 / Liquid Death report). These rows are the same pending
 * requests the sidebar "Approvals" badge already counts, sorted NEWEST-
 * SUBMISSION-FIRST so a just-arrived request is always at the top.
 *
 * SAFE: `requests` is tenant-scoped server-side (resolve_tenant_id forces a
 * client to their own tenant), and approveRequest/declineRequest authorize
 * the caller against the request's tenant (a member may decide, an
 * ambassador may not) — so a client can only ever see + act on their own
 * tenant's requests.
 */

type PendingRequest = {
  id: string;
  uuid: string;
  reqLabel: string; // "REQ-1481"
  venue: string;
  where: string; // "Market, ST"
  date: string; // formatted event date, or ""
  requester: string;
  typeLabel: string;
  createdMs: number; // submission time — the sort key
  pendingHours: number | null;
};

// Relay global ids are base64("TypeName:pk"); decode to the human REQ number
// so the row reads "REQ-1481" (matching the confirmation email). Falls back
// to a short slice when the id isn't a decodable global id.
const reqLabelFromGlobalId = (globalId: string): string => {
  try {
    const decoded = atob(globalId);
    const m = decoded.match(/:(\d+)$/);
    if (m) return `REQ-${m[1]}`;
  } catch {
    /* not base64 — fall through */
  }
  return `REQ-${String(globalId).slice(-4).toUpperCase()}`;
};

const ageLabel = (h: number | null): string | null => {
  if (h === null) return null;
  if (h < 1) return "JUST IN";
  if (h < 24) return `${h}h OLD`;
  const d = Math.floor(h / 24);
  return h >= 72 ? `${d}d OLD · SLA` : `${d}d OLD`;
};

const RequestApprovalRow: React.FC<{
  row: PendingRequest;
  onDecided: (
    row: PendingRequest,
    decision: RequestDecision,
    declineReason?: string | null,
  ) => void;
}> = ({ row, onDecided }) => {
  const [commitApprove, approving] =
    useMutation<ApproveRequestMutationType>(ApproveRequestMutation);
  const [commitDecline, declining] =
    useMutation<DeclineRequestMutationType>(DeclineRequestMutation);
  const inFlight = approving || declining;

  const [mode, setMode] = useState<null | "approve" | "decline">(null);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  useEscapeClose(
    mode !== null,
    () => {
      setMode(null);
      setReason("");
      setError(null);
    },
    { priority: LAYER_PRIORITY.MENU, saving: inFlight },
  );

  const fail = (msg?: string | null) =>
    setError(msg ?? "Something went wrong. Please try again.");

  const approve = useCallback(() => {
    setError(null);
    commitApprove({
      variables: { input: { id: row.id } },
      onCompleted: (res) =>
        res.approveRequest?.success
          ? onDecided(row, "approved")
          : fail(res.approveRequest?.message),
      onError: () => fail(),
    });
  }, [commitApprove, row, onDecided]);

  const decline = useCallback(() => {
    setError(null);
    const trimmed = reason.trim() || null;
    commitDecline({
      variables: {
        input: { id: row.id, declineReason: trimmed },
      },
      onCompleted: (res) =>
        res.declineRequest?.success
          ? onDecided(row, "declined", trimmed)
          : fail(res.declineRequest?.message),
      onError: () => fail(),
    });
  }, [commitDecline, row, reason, onDecided]);

  const age = ageLabel(row.pendingHours);
  const breached = (row.pendingHours ?? 0) >= 72;

  return (
    <li
      className="spark-card p-4"
      style={{
        background: "var(--spark-card-bg, rgba(var(--spark-ink-rgb),0.02))",
        borderRadius: 14,
      }}
    >
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span
              className="mono text-[10px]"
              style={{ letterSpacing: "0.16em", color: "var(--spark-text-meta)" }}
            >
              {row.reqLabel}
            </span>
            <span className="chip chip-sky">NEEDS YOUR APPROVAL</span>
            {age && (
              <span
                className="mono text-[10px] px-2 py-0.5 rounded-md"
                style={{
                  letterSpacing: "0.14em",
                  background: breached
                    ? "rgba(239,90,42,0.16)"
                    : "rgba(var(--spark-ink-rgb),0.05)",
                  border: `1px solid ${
                    breached ? "rgba(239,90,42,0.45)" : "rgba(var(--spark-ink-rgb),0.12)"
                  }`,
                  color: breached ? "var(--spark-orange)" : "rgba(var(--spark-ink-rgb),0.6)",
                }}
              >
                {age}
              </span>
            )}
          </div>
          <p className="text-sm font-semibold mt-1 truncate">
            {row.venue && row.venue !== "—" ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  useStoreSheetStore.getState().openStoreSheet({
                    requestId: row.id,
                    storeName: row.venue,
                    fallbackTitle: row.venue,
                  });
                }}
                title={`Open store profile for ${row.venue}`}
                className="font-semibold text-sm text-left truncate max-w-full hover:underline underline-offset-2 cursor-pointer"
                style={{ color: "inherit", background: "none", border: 0, padding: 0 }}
              >
                {row.venue}
              </button>
            ) : (
              row.venue
            )}
          </p>
          <div
            className="text-[13px] flex items-center gap-1.5 min-w-0"
            style={{ color: "var(--spark-text-meta)" }}
          >
            {row.where ? (
              <span className="truncate min-w-0">{row.where}</span>
            ) : !row.date ? (
              <span>—</span>
            ) : null}
            {row.where && row.date ? (
              <span aria-hidden className="shrink-0 opacity-50">
                ·
              </span>
            ) : null}
            {row.date ? (
              <span className="shrink-0 whitespace-nowrap font-medium tab-num">
                {row.date}
              </span>
            ) : null}
          </div>
          <p
            className="text-[12px] mt-0.5"
            style={{ color: "var(--spark-text-meta)" }}
          >
            {[row.typeLabel, row.requester].filter(Boolean).join(" · ")}
          </p>
          {error && (
            <p
              className="text-[12px] mt-1.5"
              style={{ color: "var(--spark-danger, #ff7a7a)" }}
              role="alert"
            >
              {error}
            </p>
          )}
        </div>

        <div className="flex flex-col gap-2 shrink-0" style={{ minWidth: 150 }}>
          {mode === null && (
            <>
              <button
                type="button"
                onClick={() => setMode("approve")}
                className="px-4 py-2 rounded-xl text-sm font-semibold"
                style={{
                  background: "transparent",
                  color: "var(--spark-text)",
                  border: "1px solid rgba(var(--spark-accent-rgb),0.45)",
                }}
              >
                ✓ Approve
              </button>
              <button
                type="button"
                onClick={() => setMode("decline")}
                className="px-4 py-2 rounded-xl text-sm"
                style={{
                  background: "transparent",
                  color: "var(--spark-orange)",
                  border: "1px solid rgba(239,90,42,0.4)",
                }}
              >
                ✗ Decline
              </button>
              <Link
                to={`/request/view/${row.uuid}`}
                className="px-4 py-2 rounded-xl text-sm text-center"
                style={{
                  background: "rgba(var(--spark-ink-rgb),0.06)",
                  color: "var(--spark-text)",
                  textDecoration: "none",
                  border: "1px solid rgba(var(--spark-ink-rgb),0.14)",
                }}
              >
                View →
              </Link>
            </>
          )}
          {mode === "approve" && (
            <>
              <button
                type="button"
                onClick={approve}
                disabled={inFlight}
                className="px-4 py-2 rounded-xl text-sm font-semibold"
                style={{
                  background: "var(--spark-lime)",
                  color: "var(--spark-on-accent)",
                  border: "none",
                  opacity: inFlight ? 0.6 : 1,
                }}
                title="Confirm — approving moves this into scheduling and notifies the team"
              >
                {inFlight ? "Approving…" : "Confirm approve"}
              </button>
              <button
                type="button"
                onClick={() => setMode(null)}
                disabled={inFlight}
                className="px-3 py-2 rounded-xl text-sm"
                style={{
                  background: "transparent",
                  color: "var(--spark-text-secondary)",
                  border: "1px solid rgba(var(--spark-ink-rgb),0.14)",
                }}
              >
                Cancel
              </button>
            </>
          )}
          {mode === "decline" && (
            <>
              <textarea
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Reason (optional — emailed to the requestor)"
                rows={2}
                className="text-sm rounded-lg p-2"
                style={{
                  background: "rgba(var(--spark-ink-rgb),0.04)",
                  color: "var(--spark-text)",
                  border: "1px solid rgba(var(--spark-ink-rgb),0.14)",
                  width: 220,
                }}
              />
              <button
                type="button"
                onClick={decline}
                disabled={inFlight}
                className="px-4 py-2 rounded-xl text-sm font-semibold"
                style={{
                  background: "var(--spark-orange)",
                  color: "var(--spark-on-accent)",
                  border: "none",
                  opacity: inFlight ? 0.6 : 1,
                }}
              >
                {inFlight ? "Declining…" : "Confirm decline"}
              </button>
              <button
                type="button"
                onClick={() => setMode(null)}
                disabled={inFlight}
                className="px-3 py-2 rounded-xl text-sm"
                style={{
                  background: "transparent",
                  color: "var(--spark-text-secondary)",
                  border: "1px solid rgba(var(--spark-ink-rgb),0.14)",
                }}
              >
                Cancel
              </button>
            </>
          )}
        </div>
      </div>
    </li>
  );
};

const ClientRequestApprovalsInner: React.FC<{
  scope: ActiveTerritoryScope;
  onResetToNational: () => void;
}> = ({ scope, onResetToNational }) => {
  const { tenantId } = useAuthStore();
  const [refreshKey, setRefreshKey] = useState(0);
  const [decidedIds, setDecidedIds] = useState<Set<string>>(() => new Set());
  useEffect(() => {
    return subscribeRequestApprovalChanged(
      () => {
        setDecidedIds(new Set());
        setRefreshKey((k) => k + 1);
      },
      { ignoreSource: "client-request-approvals" },
    );
  }, []);
  const handleDecided = useCallback(
    (
      row: PendingRequest,
      decision: RequestDecision,
      declineReason?: string | null,
    ) => {
      setDecidedIds((prev) => {
        const next = new Set(prev);
        next.add(row.id);
        return next;
      });
      commitLocalUpdate(environment, (store) =>
        applyRequestDecisionToStore(store, [row.id], decision, {
          declineReason,
        }),
      );
      notifyRequestApprovalChanged({
        ids: [row.id],
        uuids: row.uuid ? [row.uuid] : [],
        decision,
        source: "client-request-approvals",
      });
      void refreshSidebarCounts(environment, tenantId);
    },
    [tenantId],
  );

  // Only pending requests are listed, so ask the server for just those
  // (statusSlug) rather than the newest-dated 300 of everything. Brand users
  // get 200 rows a request; the hook walks the rest by cursor.
  const territoryArgs = useMemo(() => territoryFilterArgs(scope), [scope]);
  const { nodes: pendingNodes } = useAllConnectionPages<
    RequestsQueryType,
    PendingRequestNode
  >(
    RequestsQuery,
    {
      first: 300,
      filters: {
        ...(tenantId ? { tenantId } : {}),
        statusSlug: "pending",
        ...territoryArgs,
      },
    },
    (response) => response.requests,
    {
      fetchPolicy: refreshKey > 0 ? "network-only" : "store-and-network",
      fetchKey: refreshKey,
    },
  );

  const rows: PendingRequest[] = useMemo(() => {
    return pendingNodes
      .filter(
        (n) =>
          (n.status?.slug ?? n.status?.name ?? "").toLowerCase() === "pending",
      )
      .map((n) => {
        const market = n.market ?? "";
        const createdMs = n.createdAt ? new Date(n.createdAt).getTime() : 0;
        const pendingHours = createdMs
          ? Math.max(0, Math.round((Date.now() - createdMs) / 3_600_000))
          : null;
        return {
          id: String(n.id),
          uuid: String(n.uuid),
          reqLabel: reqLabelFromGlobalId(String(n.id)),
          venue: n.retailer?.name ?? n.name ?? "—",
          where: market,
          date: n.date ? fmtDate(n.date) : "",
          requester: n.client?.name ?? n.distributor?.name ?? "",
          typeLabel: n.requestType?.name ?? "Activation",
          createdMs,
          pendingHours,
        };
      })
      .sort((a, b) => b.createdMs - a.createdMs); // newest submission first
  }, [pendingNodes]);

  const visible = useMemo(
    () => rows.filter((r) => !decidedIds.has(r.id)),
    [rows, decidedIds],
  );

  if (visible.length === 0) {
    return (
      <SparkEmptyState
        done={!scope.active}
        title={
          scope.active && scope.summaryLabel
            ? `No pending requests in ${scope.summaryLabel}`
            : "You're all caught up."
        }
        body={
          scope.active
            ? "Switch to All National to review requests outside your pinned territory."
            : "No requests awaiting your approval."
        }
        action={
          scope.active ? (
            <button
              type="button"
              onClick={onResetToNational}
              className="spark-btn-ghost"
            >
              Switch to All National
            </button>
          ) : undefined
        }
      />
    );
  }

  return (
    <ul className="space-y-2">
      {visible.map((r) => (
        <RequestApprovalRow key={r.id} row={r} onDecided={handleDecided} />
      ))}
    </ul>
  );
};

/* ─────────────────── page ─────────────────── */

/**
 * Layout-less body. Mirrors the AccountMapBody / ApprovalsBody pattern
 * so this view can be embedded elsewhere (e.g. a dashboard tab) without
 * nesting `<Layout>` twice. The default export wraps it in `<Layout>`
 * for the standalone `/my-approvals` route.
 */
export const ClientApprovalsBody: React.FC = () => {
  // Two approval stages for a brand stakeholder:
  //  • Requests — incoming activation requests awaiting approve/decline.
  //    This is the front of the funnel and the surface that was missing
  //    (the REQ-1481 report) — so it's the DEFAULT tab.
  //  • Recaps — post-event reports awaiting sign-off (the original page).
  const [tab, setTab] = useState<"requests" | "recaps">("requests");
  const scope = useActiveTerritoryScope();
  const setMode = useTerritoryStore((s) => s.setMode);
  const resetToNational = useCallback(() => setMode("national"), [setMode]);

  return (
    <div className="space-y-6 max-w-4xl">
      {/* Header — brand-voice, not SEO keyword stuffing. */}
      <div>
        <p
          className="mono text-[10px]"
          style={{ letterSpacing: "0.18em", color: "var(--spark-text-meta)" }}
        >
          YOUR APPROVALS
        </p>
        <h1
          className="display text-4xl font-bold mt-2"
          style={{ letterSpacing: "-0.04em" }}
        >
          Awaiting your approval.
        </h1>
        <p className="mt-2" style={{ color: "var(--spark-text-meta)" }}>
          {tab === "requests"
            ? "New activation requests submitted for your brand. Approve to move one into scheduling, or decline with a note."
            : "Recaps from your events that are waiting on your sign-off. Open one to review the details and approve it."}
        </p>
      </div>

      <TerritoryScopeBadge
        scope={scope}
        onResetToNational={resetToNational}
      />

      {/* Stage toggle. */}
      <div className="flex gap-2">
        {(
          [
            ["requests", "Requests"],
            ["recaps", "Recaps"],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className="px-4 py-2 rounded-xl text-sm font-semibold transition"
            style={{
              background: tab === key ? "var(--spark-selected-bg)" : "transparent",
              color: tab === key ? "var(--spark-selected-ink)" : "var(--spark-text)",
              border:
                tab === key
                  ? "none"
                  : "1px solid var(--spark-border, rgba(var(--spark-ink-rgb),0.14))",
            }}
          >
            {label}
          </button>
        ))}
      </div>

      <Suspense fallback={<PanelSkeleton label="Loading your approvals" />}>
        {tab === "requests" ? (
          <ClientRequestApprovalsInner
            scope={scope}
            onResetToNational={resetToNational}
          />
        ) : (
          <ClientApprovalsInner
            scope={scope}
            onResetToNational={resetToNational}
          />
        )}
      </Suspense>
    </div>
  );
};

export default function SparkClientApprovals() {
  return (
    <Layout>
      <ClientApprovalsBody />
    </Layout>
  );
}
