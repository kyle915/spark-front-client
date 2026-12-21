import { isWalkupPlaceholderEmail, walkupPhoneFromEmail } from "@/utils/clientSafeBaName";
import {
  downloadCsvFile,
  escapeCsvCell,
  sanitizeCsvFilename,
} from "@/public/pitch/pitchCsvExport";
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useLazyLoadQuery, useMutation } from "react-relay/hooks";
import { fetchQuery, graphql } from "relay-runtime";
import type { SparkPeopleDeleteUserMutation as DeleteUserMutationType } from "./__generated__/SparkPeopleDeleteUserMutation.graphql";
import type { SparkPeopleRequestMagicLinkMutation as RequestMagicLinkMutationType } from "./__generated__/SparkPeopleRequestMagicLinkMutation.graphql";
import environment from "@/api/relay/environment";
import { Link, useSearchParams } from "react-router";
import Layout from "@/layout/Layout";
import SparkPageHeader from "@/shared/SparkPageHeader";
import SparkHubTabs from "@/shared/SparkHubTabs";
import { PEOPLE_HUB_TABS } from "@/shared/sparkHubNav";
import SparkPrimaryButton from "@/shared/SparkPrimaryButton";
import { FusedKpiHeaderBand } from "@/components/charts/FusedKpiHeaderBand";
import { InkSwitch } from "@/motion/InkSwitch";
import { LeafTabs } from "@/motion/LeafTabs";
import { PendingAmbassadorsQuery } from "@/api/queries/PendingAmbassadorsQuery";
import type { PendingAmbassadorsQuery as PendingAmbassadorsQueryType } from "@api/queries/__generated__/PendingAmbassadorsQuery.graphql";
import { UsersQuery } from "@/api/queries/UsersQuery";
import type { UsersQuery as UsersQueryType } from "@api/queries/__generated__/UsersQuery.graphql";
import { TenantsQuery } from "@/api/queries/TenantsQuery";
import type { TenantsQuery as TenantsQueryType } from "@api/queries/__generated__/TenantsQuery.graphql";
import { SetDefaultExternalRmmMutation } from "@/api/mutations/SetDefaultExternalRmmMutation";
import type { SetDefaultExternalRmmMutation as SetDefaultExternalRmmMutationType } from "@api/mutations/__generated__/SetDefaultExternalRmmMutation.graphql";
import { SetTenantRecapRecipientEmailsMutation } from "@/api/mutations/SetTenantRecapRecipientEmailsMutation";
import type { SetTenantRecapRecipientEmailsMutation as SetTenantRecapRecipientEmailsMutationType } from "@api/mutations/__generated__/SetTenantRecapRecipientEmailsMutation.graphql";
import { SetScheduledReportEnabledMutation } from "@/api/mutations/SetScheduledReportEnabledMutation";
import type { SetScheduledReportEnabledMutation as SetScheduledReportEnabledMutationType } from "@api/mutations/__generated__/SetScheduledReportEnabledMutation.graphql";
import { SetClientWeeklyDigestEnabledMutation } from "@/api/mutations/SetClientWeeklyDigestEnabledMutation";
import type { SetClientWeeklyDigestEnabledMutation as SetClientWeeklyDigestEnabledMutationType } from "@api/mutations/__generated__/SetClientWeeklyDigestEnabledMutation.graphql";
import { SendTestClientReportMutation } from "@/api/mutations/SendTestClientReportMutation";
import type { SendTestClientReportMutation as SendTestClientReportMutationType } from "@api/mutations/__generated__/SendTestClientReportMutation.graphql";
import { ArrowDown, ArrowUp, Award, Copy, Download, Send, ShieldCheck, Trash2 } from "lucide-react";
import { apiOrigin, parseGuardrailError, requestStream } from "@/api/httpClient";
import { useAuthStore } from "@/store/authStore";
import { useAlertStore } from "@/store/alertStore";
import useSparkRole from "@/hooks/useSparkRole";
import ErrorBoundary from "@/components/ErrorBoundary";
import { PanelSkeleton } from "@/layout/PageSkeletons";
import BaActivationPanel from "./BaActivationPanel";
import {
  DefaultRmmSelector,
  PeopleTabsSwitcher,
} from "./peopleRoutingControls";

const SparkPeopleDeleteUserMutation = graphql`
  mutation SparkPeopleDeleteUserMutation($input: DeleteUserInput!) {
    deleteUser(input: $input) {
      success
      message
    }
  }
`;

const SparkPeopleRequestMagicLinkMutation = graphql`
  mutation SparkPeopleRequestMagicLinkMutation($input: RequestMagicLinkInput!) {
    requestMagicLink(input: $input) {
      success
      message
    }
  }
`;

const SparkOverlay = lazy(() => import("@/shared/SparkOverlay"));
const ComplianceQueuePanel = lazy(() =>
  import("./SparkComplianceQueue").then((m) => ({
    default: m.ComplianceQueuePanel,
  })),
);
const InviteUserModal = lazy(() => import("./InviteUserModal"));
const TenantBaLeaderboard = lazy(
  () => import("@/components/ai/TenantBaLeaderboard"),
);
import {
  parseRecapRecipientsList,
  resolvePeopleTab,
  type PeopleTab,
  type PersonRow,
} from "./peopleRoutingHelpers";
import {
  PEOPLE_PAGE_SIZE,
  mergePeopleById,
  peopleEndCursor,
  peopleHasMore,
  peopleSearchIsActive,
  peopleServerFilters,
} from "./peopleListFilters";

/**
 * Spark v2 — People (user management).
 *
 * Lists everyone currently in the tenant (admins, clients, ambassadors)
 * with role chips + an "Invite" button for adding new people. Email
 * templates pending Kyle's copy — for now the invite UI captures the
 * inputs and shows a "Email queued" toast.
 */

const ROLE_CHIP: Record<string, string> = {
  admin: "chip chip-lime",
  "spark-admin": "chip chip-lime",
  client: "chip chip-sky",
  ambassador: "chip chip-purple",
};

const initialsOf = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase() || "?";

function toPeopleRows(
  payload: UsersQueryType["response"] | null | undefined,
): PersonRow[] {
  return (
    payload?.users?.edges
      ?.map((e) => e?.node)
      ?.filter((n): n is NonNullable<typeof n> => Boolean(n))
      ?.map((n) => {
        const name = [n.firstName, n.lastName].filter(Boolean).join(" ");
        const role = n.role?.name ?? "Member";
        const slug = role.toString().toLowerCase().replace(/\s+/g, "-");
        return {
          id: String(n.id),
          uuid: String(n.uuid),
          name: name || (n.email ?? "Unknown"),
          email: n.email ?? "",
          role,
          roleSlug: slug,
          initials: initialsOf(name || (n.email ?? "")),
        };
      }) ?? []
  );
}

type PeopleViewTab = PeopleTab | "leaderboard" | "reliability";

const resolvePeopleViewTab = (
  params: URLSearchParams,
  isStaff: boolean,
): PeopleViewTab => {
  const raw = (params.get("tab") ?? "").trim().toLowerCase();
  if (isStaff && (raw === "leaderboard" || raw === "ba-leaderboard")) {
    return "leaderboard";
  }
  if (isStaff && (raw === "reliability" || raw === "ba-reliability")) {
    return "reliability";
  }
  return resolvePeopleTab(params);
};

interface BaReliabilityRow {
  key: string;
  name: string;
  email: string;
  shifts: number | null;
  showUpPct: number | null;
  onTimePct: number | null;
  recapOnTimePct: number | null;
  drops: number;
  checkinFlags: number;
  avgRating: number | null;
}

const toFiniteNumber = (raw: unknown): number | null => {
  if (typeof raw === "number" && Number.isFinite(raw)) return raw;
  if (typeof raw === "string" && raw.trim() !== "") {
    const parsed = Number(raw.trim());
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
};

function normalizeBaReliabilityRows(payload: unknown): BaReliabilityRow[] {
  const list = Array.isArray(payload)
    ? payload
    : payload && typeof payload === "object"
      ? ((payload as { rows?: unknown; items?: unknown; ambassadors?: unknown }).rows ??
          (payload as { rows?: unknown; items?: unknown; ambassadors?: unknown }).items ??
          (payload as { rows?: unknown; items?: unknown; ambassadors?: unknown }).ambassadors ??
          [])
      : [];
  if (!Array.isArray(list)) return [];
  return list
    .filter((entry): entry is Record<string, unknown> => Boolean(entry && typeof entry === "object"))
    .map((item, idx) => ({
      key: String(
        item.ambassadorUuid ??
          item.ambassador_uuid ??
          item.ambassadorId ??
          item.ambassador_id ??
          item.id ??
          item.email ??
          idx,
      ),
      name: String(item.ambassadorName ?? item.ambassador_name ?? item.name ?? "Ambassador"),
      email: String(item.email ?? ""),
      shifts: toFiniteNumber(
        item.completedShifts ??
          item.completed_shifts ??
          item.shifts ??
          item.totalShifts ??
          item.total_shifts,
      ),
      showUpPct: toFiniteNumber(item.showUpPct ?? item.show_up_pct),
      onTimePct: toFiniteNumber(item.onTimePct ?? item.on_time_pct),
      recapOnTimePct: toFiniteNumber(item.recapOnTimePct ?? item.recap_on_time_pct),
      drops: toFiniteNumber(item.drops ?? item.dropCount ?? item.drop_count) ?? 0,
      checkinFlags:
        toFiniteNumber(
          item.flags ??
            item.checkinFlags ??
            item.checkin_flags ??
            item.flagCount ??
            item.flag_count,
        ) ?? 0,
      avgRating: toFiniteNumber(item.avgRating ?? item.avg_rating),
    }));
}

const fmtPctCell = (v: number | null): string =>
  v == null ? "—" : `${v.toFixed(1).replace(/\.0$/, "")}%`;

const avgMetric = (values: Array<number | null>): number | null => {
  const valid = values.filter((v): v is number => v != null && Number.isFinite(v));
  if (valid.length === 0) return null;
  return valid.reduce((sum, n) => sum + n, 0) / valid.length;
};

const BaReliabilityScorecardPanel: React.FC<{ tenantId: string | null }> = ({
  tenantId,
}) => {
  const [rows, setRows] = useState<BaReliabilityRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [unavailable, setUnavailable] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [reloadTick, setReloadTick] = useState(0);

  useEffect(() => {
    const ctrl = new AbortController();
    setLoading(true);
    setUnavailable(false);
    setErrorMsg(null);
    const qs = tenantId ? `?tenantId=${encodeURIComponent(tenantId)}` : "";
    void (async () => {
      try {
        const res = await requestStream(`${apiOrigin()}/api/admin/ba-reliability${qs}`, {
          method: "GET",
          headers: { Accept: "application/json" },
          signal: ctrl.signal,
        });
        if (ctrl.signal.aborted) return;
        if (res.status === 404 || res.status === 501) {
          setRows([]);
          setUnavailable(true);
          return;
        }
        if (!res.ok) {
          setRows([]);
          setErrorMsg(
            await parseGuardrailError(res, "Couldn't load BA reliability scorecard"),
          );
          return;
        }
        const json = await res.json().catch(() => null);
        if (ctrl.signal.aborted) return;
        setRows(normalizeBaReliabilityRows(json));
      } catch (err) {
        if (ctrl.signal.aborted) return;
        setRows([]);
        setErrorMsg(
          err instanceof Error ? err.message : "Couldn't reach reliability service.",
        );
      } finally {
        if (!ctrl.signal.aborted) setLoading(false);
      }
    })();
    return () => {
      ctrl.abort();
    };
  }, [tenantId, reloadTick]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (r) => r.name.toLowerCase().includes(q) || r.email.toLowerCase().includes(q),
    );
  }, [rows, query]);

  const summary = useMemo(
    () => ({
      showUp: avgMetric(rows.map((r) => r.showUpPct)),
      onTime: avgMetric(rows.map((r) => r.onTimePct)),
      recapOnTime: avgMetric(rows.map((r) => r.recapOnTimePct)),
      avgRating: avgMetric(rows.map((r) => r.avgRating)),
    }),
    [rows],
  );

  if (loading) {
    return <PanelSkeleton label="Loading BA reliability scorecard" />;
  }

  if (unavailable) {
    return (
      <div
        data-testid="ba-reliability-unavailable"
        className="spark-card p-6 sm:p-8 text-center space-y-2"
      >
        <p className="text-sm font-semibold m-0" style={{ color: "var(--spark-text)" }}>
          BA Reliability scorecard isn&apos;t available yet
        </p>
        <p className="text-xs m-0" style={{ color: "var(--spark-text-meta)" }}>
          Once reliability rollups are enabled on the server, show-up, on-time, recap timing, drops, flags, and ratings will appear here.
        </p>
      </div>
    );
  }

  if (errorMsg) {
    return (
      <div
        data-testid="ba-reliability-error"
        className="spark-card p-6 text-center space-y-3"
      >
        <p className="text-sm font-semibold m-0" style={{ color: "var(--spark-text)" }}>
          Couldn&apos;t load BA reliability scorecard
        </p>
        <p className="text-xs m-0" style={{ color: "var(--spark-text-meta)" }}>
          {errorMsg}
        </p>
        <button
          type="button"
          onClick={() => setReloadTick((k) => k + 1)}
          className="spark-btn-ghost !px-3 !py-1.5 !text-xs font-semibold cursor-pointer"
        >
          Try again
        </button>
      </div>
    );
  }

  if (rows.length === 0) {
    return (
      <div
        data-testid="ba-reliability-empty"
        className="spark-card p-6 sm:p-8 text-center space-y-1.5"
      >
        <p className="text-sm font-semibold m-0" style={{ color: "var(--spark-text)" }}>
          No reliability scores yet
        </p>
        <p className="text-xs m-0" style={{ color: "var(--spark-text-meta)" }}>
          Completed shifts with check-ins, recaps, and ratings will populate ambassador reliability metrics here.
        </p>
      </div>
    );
  }

  return (
    <section
      data-testid="ba-reliability-scorecard"
      aria-label="Unified BA reliability scorecard"
      className="space-y-4"
    >
      <div className="spark-card overflow-hidden">
        <FusedKpiHeaderBand
          ariaLabel="Reliability summary metrics"
          items={[
            {
              key: "show-up",
              label: "Avg Show-up",
              figure: fmtPctCell(summary.showUp),
              note: `${rows.length} ambassadors`,
            },
            {
              key: "on-time",
              label: "Avg On-time",
              figure: fmtPctCell(summary.onTime),
              note: "verified clock-ins",
            },
            {
              key: "recap-on-time",
              label: "Recap On-time",
              figure: fmtPctCell(summary.recapOnTime),
              note: "submitted on schedule",
            },
            {
              key: "avg-rating",
              label: "Avg Rating",
              figure: summary.avgRating == null ? "—" : summary.avgRating.toFixed(2),
              note: "out of 5.0",
            },
          ]}
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search ambassador…"
          aria-label="Search BA reliability scorecard"
          className="spark-input rounded-lg px-3 py-1.5 text-xs w-60"
        />
        <span className="mono text-xs tab-num" style={{ color: "var(--spark-text-meta)" }}>
          Showing {filtered.length} of {rows.length}
        </span>
      </div>

      <div className="spark-card overflow-hidden">
        <div className="md:hidden divide-y divide-spark-border">
          {filtered.map((r) => (
            <div key={r.key} className="p-4 space-y-2 text-xs">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm font-semibold m-0 truncate">{r.name}</p>
                  {r.email ? (
                    <p className="mono m-0 truncate" style={{ color: "var(--spark-text-meta)" }}>
                      {r.email}
                    </p>
                  ) : null}
                </div>
                <span className="mono font-semibold tab-num shrink-0">
                  {r.avgRating == null ? "—" : `${r.avgRating.toFixed(2)}★`}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2 tab-num">
                <div>
                  <span style={{ color: "var(--spark-text-meta)" }}>Show-up</span>
                  <div className="font-semibold">{fmtPctCell(r.showUpPct)}</div>
                </div>
                <div>
                  <span style={{ color: "var(--spark-text-meta)" }}>On-time</span>
                  <div className="font-semibold">{fmtPctCell(r.onTimePct)}</div>
                </div>
                <div>
                  <span style={{ color: "var(--spark-text-meta)" }}>Recap</span>
                  <div className="font-semibold">{fmtPctCell(r.recapOnTimePct)}</div>
                </div>
              </div>
              <div className="flex items-center gap-4 tab-num" style={{ color: "var(--spark-text-secondary)" }}>
                <span>Drops: {r.drops}</span>
                <span>Flags: {r.checkinFlags}</span>
              </div>
            </div>
          ))}
        </div>
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-sm">
            <thead
              style={{
                background: "var(--spark-surface-2)",
                borderBottom: "1px solid var(--spark-border)",
              }}
            >
              <tr
                className="text-left label-mini"
                style={{ color: "var(--spark-text-meta)" }}
              >
                <th className="px-4 py-2.5">Ambassador</th>
                <th className="px-3 py-2.5 text-right">Show-up %</th>
                <th className="px-3 py-2.5 text-right">On-time %</th>
                <th className="px-3 py-2.5 text-right">Recap on-time %</th>
                <th className="px-3 py-2.5 text-right">Drops</th>
                <th className="px-3 py-2.5 text-right">Check-in flags</th>
                <th className="px-4 py-2.5 text-right">Avg rating</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((r, idx) => (
                <tr
                  key={r.key}
                  className={idx % 2 === 1 ? "spark-zebra spark-row-hover" : "spark-row-hover"}
                  style={{ borderBottom: "1px solid var(--spark-border)" }}
                >
                  <td className="px-4 py-2.5">
                    <div className="font-medium">{r.name}</div>
                    {r.email ? (
                      <div className="mono text-xs" style={{ color: "var(--spark-text-meta)" }}>
                        {r.email}
                      </div>
                    ) : null}
                  </td>
                  <td className="px-3 py-2.5 text-right mono tab-num">
                    {fmtPctCell(r.showUpPct)}
                  </td>
                  <td className="px-3 py-2.5 text-right mono tab-num">
                    {fmtPctCell(r.onTimePct)}
                  </td>
                  <td className="px-3 py-2.5 text-right mono tab-num">
                    {fmtPctCell(r.recapOnTimePct)}
                  </td>
                  <td
                    className="px-3 py-2.5 text-right mono tab-num"
                    style={{ color: r.drops > 0 ? "var(--spark-orange)" : undefined }}
                  >
                    {r.drops}
                  </td>
                  <td
                    className="px-3 py-2.5 text-right mono tab-num"
                    style={{ color: r.checkinFlags > 0 ? "var(--spark-orange)" : undefined }}
                  >
                    {r.checkinFlags}
                  </td>
                  <td className="px-4 py-2.5 text-right mono font-semibold tab-num">
                    {r.avgRating == null ? "—" : r.avgRating.toFixed(2)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
};

const renderUnifiedStaffTabs =
  (
    activeTab: PeopleViewTab,
    onSelectTab: (tab: PeopleViewTab) => void,
  ) =>
  ({
    className,
    style,
  }: {
    active: boolean;
    onClick: () => void;
    className: string;
    style: React.CSSProperties;
  }) => {
    const lbActive = activeTab === "leaderboard";
    const relActive = activeTab === "reliability";
    return (
      <>
        <button
          type="button"
          role="tab"
          aria-selected={lbActive}
          data-testid="people-ba-leaderboard-tab"
          onClick={() => onSelectTab("leaderboard")}
          className={className}
          style={{
            ...style,
            borderBottomColor: lbActive ? "var(--spark-text)" : "transparent",
            color: lbActive ? "var(--spark-text)" : "var(--spark-text-meta)",
            fontWeight: lbActive ? 600 : 500,
          }}
        >
          <Award size={14} strokeWidth={1.9} aria-hidden="true" />
          <span>BA Leaderboard</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={relActive}
          data-testid="people-ba-reliability-tab"
          onClick={() => onSelectTab("reliability")}
          className={className}
          style={{
            ...style,
            borderBottomColor: relActive ? "var(--spark-text)" : "transparent",
            color: relActive ? "var(--spark-text)" : "var(--spark-text-meta)",
            fontWeight: relActive ? 600 : 500,
          }}
        >
          <ShieldCheck size={14} strokeWidth={1.9} aria-hidden="true" />
          <span>Reliability</span>
        </button>
      </>
    );
  };

const Inner: React.FC<{
  activeTab: PeopleViewTab;
  isStaff: boolean;
  onChangeTab: (tab: PeopleViewTab) => void;
}> = ({ activeTab, isStaff, onChangeTab }) => {
  const { tenantId } = useAuthStore();
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState<string>("all");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [searchHits, setSearchHits] = useState<UsersQueryType["response"] | null>(
    null,
  );
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    const id = window.setTimeout(() => setDebouncedSearch(search.trim()), 250);
    return () => window.clearTimeout(id);
  }, [search]);

  const data = useLazyLoadQuery<UsersQueryType>(
    UsersQuery,
    {
      filters: tenantId ? { tenantId } : null,
      first: PEOPLE_PAGE_SIZE,
    },
    { fetchPolicy: "store-or-network" },
  );

  const serverSearch = peopleSearchIsActive(debouncedSearch, roleFilter);
  const listFilters = useMemo(
    () =>
      serverSearch
        ? peopleServerFilters({
            tenantId,
            search: debouncedSearch,
            role: roleFilter,
          })
        : tenantId
          ? { tenantId }
          : null,
    [serverSearch, tenantId, debouncedSearch, roleFilter],
  );

  useEffect(() => {
    if (!serverSearch) {
      setSearchHits(null);
      setSearching(false);
      return;
    }
    let live = true;
    setSearching(true);
    const subscription = fetchQuery<UsersQueryType>(environment, UsersQuery, {
      filters: listFilters,
      first: PEOPLE_PAGE_SIZE,
    }).subscribe({
      next: (payload) => {
        if (!live) return;
        setSearchHits(payload);
        setSearching(false);
      },
      error: () => {
        if (!live) return;
        setSearchHits(null);
        setSearching(false);
      },
    });
    return () => {
      live = false;
      subscription.unsubscribe();
    };
  }, [serverSearch, listFilters]);

  // One roster path for browse + server search: first page from the
  // active source, later pages appended via cursor Load more.
  const roster = serverSearch && searchHits ? searchHits : data;
  const page1Rows = useMemo(() => toPeopleRows(roster), [roster]);
  const [extraRows, setExtraRows] = useState<PersonRow[]>([]);
  const [endCursor, setEndCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadMoreError, setLoadMoreError] = useState<string | null>(null);
  const loadingMoreRef = useRef(false);

  const rosterKey = [
    tenantId ?? "",
    serverSearch ? "search" : "browse",
    debouncedSearch,
    roleFilter,
    peopleEndCursor(roster?.users?.pageInfo),
    String(Boolean(roster?.users?.pageInfo?.hasNextPage)),
  ].join("|");

  useEffect(() => {
    setExtraRows([]);
    setEndCursor(peopleEndCursor(roster?.users?.pageInfo));
    setHasMore(peopleHasMore(roster?.users?.pageInfo));
    setLoadMoreError(null);
    loadingMoreRef.current = false;
    // rosterKey already encodes first-page cursor + hasNext; do not depend on
    // the pageInfo object identity or Load more extras get wiped on re-render.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intentional
  }, [rosterKey]);

  const rows: PersonRow[] = useMemo(
    () => mergePeopleById(page1Rows, extraRows),
    [page1Rows, extraRows],
  );
  const countRows = useMemo(() => toPeopleRows(data), [data]);

  const filtered = useMemo(() => {
    // Server search already applied name/email/role — do not re-filter the
    // first page (or later pages) in memory and hide matches past page 1.
    if (serverSearch && searchHits) return rows;
    const q = search.toLowerCase().trim();
    return rows.filter((r) => {
      if (roleFilter !== "all" && r.roleSlug !== roleFilter) return false;
      if (
        q &&
        !r.name.toLowerCase().includes(q) &&
        !r.email.toLowerCase().includes(q)
      )
        return false;
      return true;
    });
  }, [rows, search, roleFilter, serverSearch, searchHits]);

  const counts = useMemo(() => {
    const c: Record<string, number> = { all: countRows.length };
    for (const r of countRows) c[r.roleSlug] = (c[r.roleSlug] ?? 0) + 1;
    return c;
  }, [countRows]);
  // totalCount is the full connection (or search match set). Chip counts
  // stay on the unfiltered first page until more pages are loaded.
  const totalPeople = roster?.users?.totalCount ?? rows.length;

  const loadMore = useCallback(async () => {
    if (!endCursor || loadingMoreRef.current || !hasMore) return;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    setLoadMoreError(null);
    try {
      const next = await fetchQuery<UsersQueryType>(
        environment,
        UsersQuery,
        {
          filters: listFilters,
          first: PEOPLE_PAGE_SIZE,
          after: endCursor,
        },
        { fetchPolicy: "network-only" },
      ).toPromise();
      const mapped = toPeopleRows(next);
      setExtraRows((prev) => mergePeopleById(prev, mapped));
      setEndCursor(peopleEndCursor(next?.users?.pageInfo));
      setHasMore(peopleHasMore(next?.users?.pageInfo));
    } catch (e) {
      setLoadMoreError(
        e instanceof Error ? e.message : "Could not load more people.",
      );
    } finally {
      loadingMoreRef.current = false;
      setLoadingMore(false);
    }
  }, [endCursor, hasMore, listFilters]);

  // Remove flow — Spark-chrome modal + optimistic local removal so the
  // table doesn't have to full-reload after each delete.
  const showAlert = useAlertStore((s) => s.showAlert);
  const [removing, setRemoving] = useState<PersonRow | null>(null);
  const [removedIds, setRemovedIds] = useState<Set<string>>(new Set());
  const [removeBusy, setRemoveBusy] = useState(false);
  const [peopleSort, setPeopleSort] = useState<{
    key: "name" | "email" | "role";
    dir: "asc" | "desc";
  }>({ key: "name", dir: "asc" });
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

  const visibleFiltered = useMemo(() => {
    const base = filtered.filter((r) => !removedIds.has(r.id));
    const dir = peopleSort.dir === "asc" ? 1 : -1;
    return [...base].sort((a, b) => {
      if (peopleSort.key === "email") return dir * a.email.localeCompare(b.email);
      if (peopleSort.key === "role") return dir * a.role.localeCompare(b.role);
      return dir * a.name.localeCompare(b.name);
    });
  }, [filtered, removedIds, peopleSort]);

  const togglePeopleSort = (key: "name" | "email" | "role") => {
    setPeopleSort((prev) =>
      prev.key === key
        ? { key, dir: prev.dir === "asc" ? "desc" : "asc" }
        : { key, dir: "asc" },
    );
  };

  // Default-external-RMM routing — pick one person who catches ALL
  // public-form requests for this tenant, instead of falling through
  // to the territory rules. Reads the active tenant out of the same
  // tenant list the InviteModal already pulls so we don't add a second
  // round-trip, then matches on the active tenantId from authStore.
  // Bumped after a tenant-scalar mutation (e.g. the weekly-digest toggle) so
  // activeTenant re-syncs from the server instead of serving the stale cached
  // tenant — keeps the toggle correct across a remount, no manual reload.
  const [tenantsFetchKey, setTenantsFetchKey] = useState(0);
  const tenantsData = useLazyLoadQuery<TenantsQueryType>(
    TenantsQuery,
    // Explicit page size: the resolver's connection defaults to 10, so an
    // empty variables object silently returned 10 of 15 clients.
    { first: 100 },
    {
      fetchPolicy: tenantsFetchKey > 0 ? "network-only" : "store-or-network",
      fetchKey: tenantsFetchKey,
    },
  );
  const tenantNodes = useMemo(
    () =>
      (tenantsData?.tenants?.edges ?? [])
        .map((e) => e?.node)
        .filter((n): n is NonNullable<typeof n> => !!n),
    [tenantsData],
  );
  const sortedTenantOptions = useMemo(
    () =>
      [...tenantNodes].sort((a, b) =>
        (a.name ?? "").localeCompare(b.name ?? "", undefined, {
          sensitivity: "base",
        }),
      ),
    [tenantNodes],
  );
  const [pickedLeaderboardTenantId, setPickedLeaderboardTenantId] = useState("");
  const selectedTenantId = tenantId || pickedLeaderboardTenantId;
  const activeTenant = useMemo(() => {
    return (
      tenantNodes.find((t) => String(t.id) === String(tenantId)) ??
      tenantNodes[0] ??
      null
    );
  }, [tenantNodes, tenantId]);

  // The <option> values are the users' CustomUserType global ids (from
  // UsersQuery). The tenant's defaultExternalRmm, though, comes back as a
  // SparkUserType — a DIFFERENT GraphQL type whose Relay global id is a
  // different string for the same person — so the saved id never matches an
  // option and the select snaps back to "None" (looks like it didn't save,
  // even though the DB did). Match on uuid (stable across both types) and
  // resolve to the option's own id so the select can actually display it.
  const currentDefaultRmmUuid = activeTenant?.defaultExternalRmm?.uuid ?? "";
  const currentDefaultRmmId = useMemo(
    () => rows.find((r) => r.uuid === currentDefaultRmmUuid)?.id ?? "",
    [rows, currentDefaultRmmUuid],
  );
  const [defaultRmmId, setDefaultRmmId] = useState<string>(currentDefaultRmmId);
  // Keep the select in sync once the tenant payload resolves (or the
  // active tenant changes) — server is the source of truth.
  useEffect(() => {
    setDefaultRmmId(currentDefaultRmmId);
  }, [currentDefaultRmmId]);

  const [commitDefaultRmm, defaultRmmInFlight] =
    useMutation<SetDefaultExternalRmmMutationType>(SetDefaultExternalRmmMutation);

  const handleDefaultRmmChange = (nextId: string) => {
    if (defaultRmmInFlight) return;
    const prevId = defaultRmmId;
    setDefaultRmmId(nextId); // optimistic
    commitDefaultRmm({
      // Pass the active tenant explicitly — without it the backend falls back
      // to user.get_tenant(), which throws for Ignite admins who belong to many
      // tenants. (Every other settings mutation here already sends tenantId.)
      variables: { input: { tenantId, userId: nextId || null } },
      onCompleted: (res) => {
        const r = res.setDefaultExternalRmm;
        if (r?.success) {
          // Resolve the server's SparkUserType back to the matching option by
          // uuid (see note above) and bind the option's own id, so the select
          // keeps showing the saved person instead of snapping to "None".
          const resolvedUuid = r.tenant?.defaultExternalRmm?.uuid ?? "";
          const person = rows.find((p) => p.uuid === resolvedUuid);
          setDefaultRmmId(person?.id ?? "");
          showAlert(
            resolvedUuid
              ? `External requests now route to ${person?.name ?? "the selected person"}.`
              : "External requests now use territory routing.",
            "success",
          );
        } else {
          setDefaultRmmId(prevId); // roll back
          showAlert(r?.message || "Could not update default recipient.", "error");
        }
      },
      onError: (err) => {
        setDefaultRmmId(prevId); // roll back
        showAlert(`Update failed: ${err.message}`, "error");
      },
    });
  };

  // Recap-approval email recipients — extra addresses that get the
  // recap-approval email for this brand on top of the RMM, client
  // users, and requestor. Free-form text (comma/newline separated),
  // so unlike the RMM select we save on an explicit button press
  // rather than on every keystroke. Same tenant payload as above is
  // the source of truth.
  const currentRecapEmails = activeTenant?.recapRecipientEmails ?? "";
  const [recapEmails, setRecapEmails] = useState<string>(currentRecapEmails);
  const [recapDirty, setRecapDirty] = useState(false);
  useEffect(() => {
    setRecapEmails(currentRecapEmails);
    setRecapDirty(false);
  }, [currentRecapEmails]);

  const [commitRecapEmails, recapEmailsInFlight] =
    useMutation<SetTenantRecapRecipientEmailsMutationType>(
      SetTenantRecapRecipientEmailsMutation,
    );

  const handleSaveRecapEmails = () => {
    if (recapEmailsInFlight) return;
    if (!tenantId) {
      showAlert("No tenant in scope.", "error");
      return;
    }
    commitRecapEmails({
      variables: { tenantId, emails: recapEmails },
      onCompleted: (res) => {
        const t = res.setTenantRecapRecipientEmails;
        if (t) {
          setRecapEmails(t.recapRecipientEmails);
          setRecapDirty(false);
          showAlert("Recap email recipients saved.", "success");
        } else {
          showAlert("Could not update recap email recipients.", "error");
        }
      },
      onError: (err) => {
        showAlert(`Update failed: ${err.message}`, "error");
      },
    });
  };

  // Monthly client report — automated monthly performance PDF emailed to
  // the recap recipients above on the 1st, for the prior month. The
  // toggle is bound to the tenant's `scheduledReportEnabled` flag (server
  // is source of truth). Shares its recipients with the recap card above,
  // so we key the "set recipients first" hint off the same `recapEmails`
  // state rather than a second field. Same active-tenant payload feeds it.
  const currentReportEnabled = activeTenant?.scheduledReportEnabled ?? false;
  const [reportEnabled, setReportEnabled] = useState<boolean>(
    currentReportEnabled,
  );
  useEffect(() => {
    setReportEnabled(currentReportEnabled);
  }, [currentReportEnabled]);

  // Recipients come from the (already-trimmed) recap email field above.
  // An empty list means the report has nowhere to go, so we warn before
  // enabling and surface a muted hint under the toggle.
  const hasRecapRecipients = recapEmails.trim().length > 0;

  const [commitReportEnabled, reportEnabledInFlight] =
    useMutation<SetScheduledReportEnabledMutationType>(
      SetScheduledReportEnabledMutation,
    );

  const handleToggleReport = (next: boolean) => {
    if (reportEnabledInFlight) return;
    if (!tenantId) {
      showAlert("No tenant in scope.", "error");
      return;
    }
    // Turning it ON with no recipients would email a report into the void.
    if (next && !hasRecapRecipients) {
      showAlert(
        "Add at least one recap recipient above before enabling the monthly report.",
        "error",
      );
      return;
    }
    const prev = reportEnabled;
    setReportEnabled(next); // optimistic
    commitReportEnabled({
      variables: { input: { tenantId, enabled: next } },
      onCompleted: (res) => {
        const r = res.setScheduledReportEnabled;
        if (r?.success) {
          setReportEnabled(r.enabled); // reflect server's resolved state
          showAlert(
            r.enabled
              ? "Monthly client report turned on."
              : "Monthly client report turned off.",
            "success",
          );
        } else {
          setReportEnabled(prev); // roll back
          showAlert(r?.message || "Could not update the monthly report.", "error");
        }
      },
      onError: (err) => {
        setReportEnabled(prev); // roll back
        showAlert(`Update failed: ${err.message}`, "error");
      },
    });
  };

  // Weekly client digest — Monday email rollup (this week at a glance /
  // coming up / needs your approval) to the same recap recipients. Its
  // OWN flag (clientWeeklyDigestEnabled), independent from the monthly
  // report toggle above, so each rolls out per tenant separately.
  const currentDigestEnabled = activeTenant?.clientWeeklyDigestEnabled ?? false;
  const [digestEnabled, setDigestEnabled] = useState<boolean>(
    currentDigestEnabled,
  );
  useEffect(() => {
    setDigestEnabled(currentDigestEnabled);
  }, [currentDigestEnabled]);

  const [commitDigestEnabled, digestEnabledInFlight] =
    useMutation<SetClientWeeklyDigestEnabledMutationType>(
      SetClientWeeklyDigestEnabledMutation,
    );

  const handleToggleDigest = (next: boolean) => {
    if (digestEnabledInFlight) return;
    if (!tenantId) {
      showAlert("No tenant in scope.", "error");
      return;
    }
    // Turning it ON with no recipients would email a digest into the void.
    if (next && !hasRecapRecipients) {
      showAlert(
        "Add at least one recap recipient above before enabling the weekly digest.",
        "error",
      );
      return;
    }
    const prev = digestEnabled;
    setDigestEnabled(next); // optimistic
    commitDigestEnabled({
      variables: { input: { tenantId, enabled: next } },
      onCompleted: (res) => {
        const r = res.setClientWeeklyDigestEnabled;
        if (r?.success) {
          setDigestEnabled(r.enabled); // reflect server's resolved state
          setTenantsFetchKey((k) => k + 1); // re-sync the cached tenant
          showAlert(
            r.enabled
              ? "Weekly client digest turned on."
              : "Weekly client digest turned off.",
            "success",
          );
        } else {
          setDigestEnabled(prev); // roll back
          showAlert(r?.message || "Could not update the weekly digest.", "error");
        }
      },
      onError: (err) => {
        setDigestEnabled(prev); // roll back
        showAlert(`Update failed: ${err.message}`, "error");
      },
    });
  };

  // "Send me a test" — emails a one-off preview report to the SIGNED-IN
  // user only (never the client / recap recipients). Defaults to the
  // prior complete month server-side.
  const [commitTestReport, testReportInFlight] =
    useMutation<SendTestClientReportMutationType>(SendTestClientReportMutation);

  const handleSendTestReport = () => {
    if (testReportInFlight) return;
    if (!tenantId) {
      showAlert("No tenant in scope.", "error");
      return;
    }
    commitTestReport({
      variables: { input: { tenantId } },
      onCompleted: (res) => {
        const r = res.sendTestClientReport;
        if (r?.success) {
          showAlert("Test report emailed to you.", "success");
        } else {
          showAlert(r?.message || "Could not send the test report.", "error");
        }
      },
      onError: (err) => {
        showAlert(`Test report failed: ${err.message}`, "error");
      },
    });
  };

  const [commitDeleteUser] = useMutation<DeleteUserMutationType>(
    SparkPeopleDeleteUserMutation,
  );
  const [commitRequestMagicLink] = useMutation<RequestMagicLinkMutationType>(
    SparkPeopleRequestMagicLinkMutation,
  );

  const confirmRemove = () => {
    if (!removing) return;
    const target = removing;
    setRemoveBusy(true);
    commitDeleteUser({
      variables: { input: { userId: target.id } },
      onCompleted: (res, errors) => {
        setRemoveBusy(false);
        const r = res?.deleteUser;
        if (errors?.length || !r?.success) {
          showAlert(
            `Couldn't remove ${target.name}: ${
              r?.message ?? errors?.[0]?.message ?? "unknown error"
            }`,
            "error",
          );
          return;
        }
        setRemovedIds((prev) => {
          const next = new Set(prev);
          next.add(target.id);
          return next;
        });
        showAlert(`${target.name} removed.`, "success");
        setRemoving(null);
      },
      onError: (err) => {
        setRemoveBusy(false);
        showAlert(`Remove failed: ${err.message}`, "error");
      },
    });
  };

  const selectedDefaultRmm = useMemo(
    () => rows.find((r) => r.id === defaultRmmId) ?? null,
    [rows, defaultRmmId],
  );
  const recapRecipientCount = useMemo(
    () => parseRecapRecipientsList(recapEmails).length,
    [recapEmails],
  );
  const activeDigestCount =
    Number(Boolean(reportEnabled)) + Number(Boolean(digestEnabled));
  const routingSummaryText = `Default RMM: ${
    selectedDefaultRmm?.name ?? "Territory routing"
  } · ${recapRecipientCount} recipient${
    recapRecipientCount === 1 ? "" : "s"
  } · ${activeDigestCount} digest${activeDigestCount === 1 ? "" : "s"} active`;

  const handleResendMagicLink = (email: string) => {
    commitRequestMagicLink({
      variables: {
        input: {
          email,
          // Admin-frontend magic-link entry.
          redirect: "/",
        },
      },
      onCompleted: (res, errors) => {
        const r = res?.requestMagicLink;
        if (errors?.length || !r?.success) {
          showAlert(
            `Couldn't resend: ${
              r?.message ?? errors?.[0]?.message ?? "unknown error"
            }`,
            "error",
          );
          return;
        }
        showAlert(`Sign-in link sent to ${email}.`, "success");
      },
      onError: (err) => {
        showAlert(`Resend failed: ${err.message}`, "error");
      },
    });
  };

  return (
    <div className="space-y-6">
      <PeopleTabsSwitcher
        activeTab={
          activeTab === "leaderboard" || activeTab === "reliability"
            ? "people"
            : activeTab
        }
        onChangeTab={onChangeTab}
        peopleCount={counts.all}
        summaryText={routingSummaryText}
        showCompliance
        onOpenCompliance={() => onChangeTab("compliance")}
        showLeaderboard={isStaff}
        leaderboardActive={
          activeTab === "leaderboard" || activeTab === "reliability"
        }
        onSelectLeaderboard={() => onChangeTab("leaderboard")}
        renderLeaderboardTab={renderUnifiedStaffTabs(activeTab, onChangeTab)}
      />

      {activeTab === "people" ? (
        <>
          <div className="spark-card overflow-hidden">
            <FusedKpiHeaderBand
              ariaLabel="Team directory summary"
              items={[
                {
                  key: "all",
                  label: "Total directory",
                  figure: counts.all || "—",
                  note: "workspace members",
                },
                {
                  key: "admins",
                  label: "Staff & Admins",
                  figure:
                    (counts["spark-admin"] ?? 0) + (counts.admin ?? 0) || "—",
                  note: "ops & RMM access",
                },
                {
                  key: "clients",
                  label: "Clients",
                  figure: counts.client ?? 0,
                  note: "brand stakeholders",
                },
                {
                  key: "ambassadors",
                  label: "Ambassadors",
                  figure: counts.ambassador || "—",
                  note: "field roster",
                },
              ]}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <LeafTabs
              size="sm"
              ariaLabel="Filter people by role"
              value={roleFilter}
              onChange={setRoleFilter}
              options={[
                { key: "all", label: "Everyone", count: counts.all ?? 0 },
                {
                  key: "spark-admin",
                  label: "Admins",
                  count: (counts["spark-admin"] ?? 0) + (counts.admin ?? 0),
                },
                { key: "client", label: "Clients", count: counts.client ?? 0 },
                {
                  key: "ambassador",
                  label: "Ambassadors",
                  count: counts.ambassador ?? 0,
                },
              ]}
            />
            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={searchInputRef}
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name or email… (/)"
                aria-label="Search people by name or email"
                className="spark-input rounded-lg px-3 py-1.5 text-xs w-56"
              />
              <button
                type="button"
                disabled={visibleFiltered.length === 0}
                onClick={() => {
                  const csvRows: unknown[][] = [
                    ["Name", "Contact", "Role"],
                    ...visibleFiltered.map((p) => [
                      p.name,
                      isWalkupPlaceholderEmail(p.email)
                        ? walkupPhoneFromEmail(p.email) || "Walk-up (no phone)"
                        : p.email,
                      p.role,
                    ]),
                  ];
                  downloadCsvFile(
                    sanitizeCsvFilename("workspace-people", roleFilter),
                    csvRows.map((r) => r.map(escapeCsvCell).join(",")).join("\r\n"),
                  );
                }}
                className="spark-btn-ghost !py-1.5 !px-3 !text-xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Download size={12.5} aria-hidden="true" />
                <span>Export People CSV</span>
              </button>
            </div>
          </div>

          {searching && (
            <p
              className="text-xs px-1"
              style={{ color: "var(--spark-text-meta)" }}
              role="status"
            >
              Searching the full roster…
            </p>
          )}

          {(hasMore || rows.length < totalPeople) && (
            <p
              className="text-xs px-1"
              style={{ color: "var(--spark-text-meta)" }}
              role="status"
            >
              Showing {rows.length} of {totalPeople}{" "}
              {serverSearch ? "matches" : "people"}.
            </p>
          )}

          <div className="spark-card overflow-hidden">
            {/* Mobile stacked directory cards (<md) */}
            <div
              data-testid="people-mobile-cards"
              className="md:hidden divide-y divide-spark-border"
            >
              {visibleFiltered.length === 0 ? (
                <div className="px-4 py-10 text-center space-y-2.5">
                  <p
                    className="text-sm m-0"
                    style={{ color: "var(--spark-muted, rgba(var(--spark-ink-rgb),0.5))" }}
                  >
                    No people match.
                  </p>
                  {(search.trim() || roleFilter !== "all") && (
                    <button
                      type="button"
                      onClick={() => {
                        setSearch("");
                        setRoleFilter("all");
                      }}
                      className="spark-btn-ghost !px-3 !py-1.5 !text-xs font-semibold cursor-pointer"
                    >
                      Reset filters
                    </button>
                  )}
                </div>
              ) : (
                visibleFiltered.map((p) => {
                  const isWalkup = isWalkupPlaceholderEmail(p.email);
                  const walkupPhone = isWalkup ? walkupPhoneFromEmail(p.email) : null;
                  return (
                    <div key={p.uuid} className="p-4 space-y-2.5 min-w-0">
                      <div className="flex items-start justify-between gap-2 min-w-0">
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          <span className="spark-avatar shrink-0">{p.initials}</span>
                          <div className="min-w-0">
                            <p className="font-medium text-sm truncate m-0">{p.name}</p>
                            <p
                              className="mono text-xs break-all m-0 mt-0.5"
                              style={{ color: "var(--spark-text-secondary)" }}
                            >
                              {isWalkup
                                ? `Walk-up · ${walkupPhone || "no phone on file"}`
                                : p.email}
                            </p>
                          </div>
                        </div>
                        <span
                          className={`${ROLE_CHIP[p.roleSlug] ?? "chip chip-muted"} shrink-0`}
                        >
                          {p.role.toUpperCase()}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                        {isWalkup ? (
                          walkupPhone ? (
                            <button
                              type="button"
                              onClick={() => {
                                void navigator.clipboard.writeText(walkupPhone);
                                showAlert(`Copied ${walkupPhone}.`, "info");
                              }}
                              className="spark-btn-ghost !py-1.5 !px-2.5 !text-xs font-medium inline-flex items-center gap-1 cursor-pointer shrink-0"
                            >
                              <Copy size={12} aria-hidden="true" />
                              <span>Copy phone</span>
                            </button>
                          ) : null
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                void navigator.clipboard.writeText(p.email);
                                showAlert(`Copied ${p.email}.`, "info");
                              }}
                              className="spark-btn-ghost !py-1.5 !px-2.5 !text-xs font-medium inline-flex items-center gap-1 cursor-pointer shrink-0"
                            >
                              <Copy size={12} aria-hidden="true" />
                              <span>Copy email</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleResendMagicLink(p.email)}
                              className="spark-btn-ghost !py-1.5 !px-2.5 !text-xs font-medium inline-flex items-center gap-1 cursor-pointer shrink-0"
                              title="Re-send a magic-link sign-in email to this user"
                            >
                              <Send size={12} aria-hidden="true" />
                              <span>Resend link</span>
                            </button>
                          </>
                        )}
                        </div>
                        <button
                          type="button"
                          onClick={() => setRemoving(p)}
                          className="spark-btn-ghost !py-1.5 !px-2.5 !text-xs font-medium inline-flex items-center gap-1 cursor-pointer shrink-0"
                          style={{
                            color: "var(--spark-danger-ink, var(--spark-orange))",
                          }}
                        >
                          <Trash2 size={12} aria-hidden="true" />
                          <span>Remove</span>
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
              {visibleFiltered.length > 0 ? (
                <div
                  className="px-4 py-2.5 text-xs font-semibold tab-num"
                  style={{
                    background: "var(--spark-surface-2)",
                  }}
                >
                  Showing {visibleFiltered.length} of {totalPeople} workspace{" "}
                  {totalPeople === 1 ? "member" : "members"}
                </div>
              ) : null}
            </div>

            <div className="hidden md:block overflow-x-auto">
              <table
                className="w-full text-sm"
                style={{ minWidth: 800 }}
              >
                <thead
                  style={{
                    background: "var(--spark-surface-2)",
                    borderBottom: "1px solid var(--spark-border)",
                  }}
                >
                  <tr
                    className="text-left label-mini"
                    style={{
                      color: "var(--spark-muted, rgba(var(--spark-ink-rgb),0.5))",
                    }}
                  >
                    <th
                      className="px-4 py-2"
                      aria-sort={
                        peopleSort.key === "name"
                          ? peopleSort.dir === "asc"
                            ? "ascending"
                            : "descending"
                          : "none"
                      }
                    >
                      <button
                        type="button"
                        onClick={() => togglePeopleSort("name")}
                        className="inline-flex items-center gap-1 cursor-pointer bg-transparent border-0 p-0 uppercase"
                        style={{ color: "inherit", letterSpacing: "inherit" }}
                      >
                        <span>PERSON</span>
                        {peopleSort.key === "name" ? (
                          peopleSort.dir === "asc" ? (
                            <ArrowUp size={12} strokeWidth={1.75} aria-hidden="true" />
                          ) : (
                            <ArrowDown size={12} strokeWidth={1.75} aria-hidden="true" />
                          )
                        ) : null}
                      </button>
                    </th>
                    <th
                      className="px-4 py-2"
                      aria-sort={
                        peopleSort.key === "email"
                          ? peopleSort.dir === "asc"
                            ? "ascending"
                            : "descending"
                          : "none"
                      }
                    >
                      <button
                        type="button"
                        onClick={() => togglePeopleSort("email")}
                        className="inline-flex items-center gap-1 cursor-pointer bg-transparent border-0 p-0 uppercase"
                        style={{ color: "inherit", letterSpacing: "inherit" }}
                      >
                        <span>EMAIL</span>
                        {peopleSort.key === "email" ? (
                          peopleSort.dir === "asc" ? (
                            <ArrowUp size={12} strokeWidth={1.75} aria-hidden="true" />
                          ) : (
                            <ArrowDown size={12} strokeWidth={1.75} aria-hidden="true" />
                          )
                        ) : null}
                      </button>
                    </th>
                    <th
                      className="px-4 py-2"
                      aria-sort={
                        peopleSort.key === "role"
                          ? peopleSort.dir === "asc"
                            ? "ascending"
                            : "descending"
                          : "none"
                      }
                    >
                      <button
                        type="button"
                        onClick={() => togglePeopleSort("role")}
                        className="inline-flex items-center gap-1 cursor-pointer bg-transparent border-0 p-0 uppercase"
                        style={{ color: "inherit", letterSpacing: "inherit" }}
                      >
                        <span>ROLE</span>
                        {peopleSort.key === "role" ? (
                          peopleSort.dir === "asc" ? (
                            <ArrowUp size={12} strokeWidth={1.75} aria-hidden="true" />
                          ) : (
                            <ArrowDown size={12} strokeWidth={1.75} aria-hidden="true" />
                          )
                        ) : null}
                      </button>
                    </th>
                    <th className="px-4 py-2 text-right">ACTIONS</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleFiltered.length === 0 && (
                    <tr>
                      <td
                        colSpan={4}
                        className="px-4 py-10 text-center text-sm"
                        style={{ color: "var(--spark-muted, rgba(var(--spark-ink-rgb),0.5))" }}
                      >
                        <div className="space-y-2.5">
                          <p className="m-0">No people match.</p>
                          {(search.trim() || roleFilter !== "all") && (
                            <button
                              type="button"
                              onClick={() => {
                                setSearch("");
                                setRoleFilter("all");
                              }}
                              className="spark-btn-ghost !px-3 !py-1.5 !text-xs font-semibold cursor-pointer"
                            >
                              Reset filters
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  )}
                  {visibleFiltered.map((p, idx) => (
                    <tr
                      key={p.uuid}
                      className={
                        idx % 2 === 1
                          ? "transition-colors spark-zebra spark-row-hover"
                          : "transition-colors spark-row-hover"
                      }
                      style={{ borderBottom: "1px solid var(--spark-border)" }}
                    >
                      <td className="px-4 py-2">
                        <div className="flex items-center gap-3">
                          <span className="spark-avatar">{p.initials}</span>
                          <span className="font-medium">{p.name}</span>
                        </div>
                      </td>
                      <td
                        className="px-4 py-2 mono text-xs"
                        style={{ color: "var(--spark-text-secondary)" }}
                      >
                        {isWalkupPlaceholderEmail(p.email)
                          ? `Walk-up · ${walkupPhoneFromEmail(p.email) || "no phone on file"}`
                          : p.email}
                      </td>
                      <td className="px-4 py-2">
                        <span
                          className={ROLE_CHIP[p.roleSlug] ?? "chip chip-muted"}
                        >
                          {p.role.toUpperCase()}
                        </span>
                      </td>
                      <td className="px-4 py-2 text-right">
                        <div className="spark-row-actions justify-end gap-1.5">
                          {isWalkupPlaceholderEmail(p.email) ? (
                            walkupPhoneFromEmail(p.email) ? (
                              /* Action: COPY PHONE — copies walk-up ambassador phone */
                              <button
                                type="button"
                                onClick={() => {
                                  const phone = walkupPhoneFromEmail(p.email) ?? "";
                                  if (!phone) return;
                                  void navigator.clipboard.writeText(phone);
                                  showAlert(`Copied ${phone}.`, "info");
                                }}
                                className="spark-btn-ghost !py-1 !px-2.5 !text-xs font-medium inline-flex items-center gap-1"
                              >
                                <Copy size={12} aria-hidden="true" />
                                <span>Copy phone</span>
                              </button>
                            ) : null
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  void navigator.clipboard.writeText(p.email);
                                  showAlert(`Copied ${p.email}.`, "info");
                                }}
                                className="spark-btn-ghost !py-1 !px-2.5 !text-xs font-medium inline-flex items-center gap-1"
                              >
                                <Copy size={12} aria-hidden="true" />
                                <span>Copy email</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleResendMagicLink(p.email)}
                                className="spark-btn-ghost !py-1 !px-2.5 !text-xs font-medium inline-flex items-center gap-1"
                                title="Re-send a magic-link sign-in email to this user"
                              >
                                <Send size={12} aria-hidden="true" />
                                <span>Resend link</span>
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            onClick={() => setRemoving(p)}
                            className="spark-btn-ghost !py-1 !px-2.5 !text-xs font-medium inline-flex items-center gap-1"
                            style={{
                              color: "var(--spark-danger-ink, var(--spark-orange))",
                            }}
                          >
                            <Trash2 size={12} aria-hidden="true" />
                            <span>Remove</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
                {visibleFiltered.length > 0 ? (
                  <tfoot>
                    <tr
                      className="text-xs font-semibold"
                      style={{
                        borderTop: "1.5px solid var(--spark-border)",
                        background: "var(--spark-surface-2)",
                      }}
                    >
                      <td colSpan={4} className="px-4 py-2.5 tab-num">
                        Showing {visibleFiltered.length} of {totalPeople} workspace{" "}
                        {totalPeople === 1 ? "member" : "members"}
                      </td>
                    </tr>
                  </tfoot>
                ) : null}
              </table>
            </div>
          </div>

          {(hasMore || loadingMore || loadMoreError) && (
            <div className="flex flex-col items-center gap-2 py-2">
              {loadMoreError ? (
                <div className="flex flex-wrap items-center justify-center gap-3">
                  <p
                    className="text-xs"
                    style={{ color: "var(--spark-text-secondary)" }}
                    role="alert"
                  >
                    Couldn’t load more. The {rows.length} already on screen are
                    still here.
                  </p>
                  <button
                    type="button"
                    onClick={() => void loadMore()}
                    className="spark-btn-ghost !text-xs font-semibold"
                  >
                    Try again
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => void loadMore()}
                  disabled={loadingMore || !hasMore}
                  className="spark-btn-ghost !text-xs font-semibold tab-num disabled:opacity-50"
                >
                  {loadingMore
                    ? "Loading more…"
                    : `Load more · ${rows.length} of ${totalPeople}`}
                </button>
              )}
            </div>
          )}

          {/* Booked-BA activation status + resend-welcome. Renders nothing when
              the workspace has no booked BAs (or for non-admins — the server
              answers them with an empty list). */}
          <BaActivationPanel />
        </>
      ) : activeTab === "compliance" ? (
        <Suspense
          fallback={
            <div
              className="spark-card p-8 text-center text-sm"
              style={{ color: "var(--spark-muted, rgba(var(--spark-ink-rgb),0.5))" }}
            >
              Loading compliance queue…
            </div>
          }
        >
          <ComplianceQueuePanel embedded />
        </Suspense>
      ) : activeTab === "reliability" && isStaff ? (
        <BaReliabilityScorecardPanel tenantId={tenantId ? String(tenantId) : null} />
      ) : activeTab === "leaderboard" && isStaff ? (
        <section
          aria-label="Brand ambassador performance leaderboard"
          className="space-y-4"
        >
          {selectedTenantId ? (
            <>
              {!tenantId && sortedTenantOptions.length > 0 ? (
                <div className="spark-card p-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="label-mini m-0">BRAND WORKSPACE</p>
                    <p
                      className="text-xs m-0 mt-0.5"
                      style={{ color: "var(--spark-text-meta)" }}
                    >
                      Viewing banner-normalized conversion lift &amp; reliability for this brand.
                    </p>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <select
                      aria-label="Select brand workspace for BA Leaderboard"
                      value={pickedLeaderboardTenantId}
                      onChange={(e) => setPickedLeaderboardTenantId(e.target.value)}
                      className="spark-input rounded-lg px-3 py-1.5 text-xs font-medium"
                    >
                      <option value="">All brands (choose workspace…)</option>
                      {sortedTenantOptions.map((t) => (
                        <option key={t.id} value={String(t.id)}>
                          {t.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              ) : null}
              <ErrorBoundary
                key={`ba-leaderboard|${selectedTenantId}`}
                fallback={
                  <div
                    className="spark-card p-6 text-center text-sm"
                    style={{ color: "var(--spark-text-meta)" }}
                  >
                    Could not load ambassador leaderboard for this brand workspace.
                  </div>
                }
              >
                <Suspense
                  fallback={<PanelSkeleton label="Loading ambassador leaderboard" />}
                >
                  <TenantBaLeaderboard tenantId={selectedTenantId} />
                </Suspense>
              </ErrorBoundary>
            </>
          ) : (
            <div
              data-testid="people-leaderboard-workspace-prompt"
              className="spark-card p-6 sm:p-8 flex flex-col items-start gap-4"
            >
              <div className="space-y-1.5 max-w-xl">
                <p className="label-mini m-0">OPS STAFFING INTELLIGENCE</p>
                <h2
                  className="display text-lg font-bold m-0"
                  style={{ letterSpacing: "-0.02em" }}
                >
                  Select a brand workspace to view BA Leaderboard
                </h2>
                <p
                  className="text-xs sm:text-sm m-0"
                  style={{ color: "var(--spark-text-secondary)", lineHeight: 1.55 }}
                >
                  Banner-normalized conversion lift, samples per hour, and shift
                  reliability are calculated per brand. Switch workspaces in the
                  top bar or pick a brand below to staff shifts with top performers.
                </p>
              </div>
              {sortedTenantOptions.length > 0 ? (
                <div className="flex flex-wrap items-center gap-2.5">
                  <select
                    aria-label="Choose a brand workspace for BA Leaderboard"
                    value={pickedLeaderboardTenantId}
                    onChange={(e) => setPickedLeaderboardTenantId(e.target.value)}
                    className="spark-input rounded-lg px-3.5 py-2 text-sm font-medium min-w-[240px]"
                  >
                    <option value="">Choose a brand workspace…</option>
                    {sortedTenantOptions.map((t) => (
                      <option key={t.id} value={String(t.id)}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </div>
              ) : null}
            </div>
          )}
        </section>
      ) : (
        <div className="space-y-6">
          {/* Default recipient for external (public-form) requests. Picking
              a person overrides territory routing — every public request
              for this tenant lands on them. "None" restores territory rules. */}
          <div className="spark-card p-4">
            <p className="label-mini">DEFAULT RECIPIENT FOR EXTERNAL REQUESTS</p>
            <p
              className="text-xs mt-1 mb-3"
              style={{ color: "var(--spark-muted, rgba(var(--spark-ink-rgb),0.5))", lineHeight: 1.5 }}
            >
              Who should all external (public-form) requests route to? Search by
              name or email to override territory routing, or clear to use it.
            </p>
            <DefaultRmmSelector
              rows={rows}
              selectedId={defaultRmmId}
              disabled={defaultRmmInFlight}
              onSelect={handleDefaultRmmChange}
            />
          </div>

          {/* Recap-approval email recipients — extra addresses CC'd on the
              recap-approval email for this brand, in addition to the RMM,
              client users, and requestor. Free-form text, saved on the
              button press. */}
          <div className="spark-card p-4">
            <p className="label-mini">RECAP EMAIL RECIPIENTS</p>
            <p
              className="text-xs mt-1 mb-3"
              style={{ color: "var(--spark-muted, rgba(var(--spark-ink-rgb),0.5))", lineHeight: 1.5 }}
            >
              Comma- or newline-separated email addresses that receive the
              recap-approval email for this brand, in addition to the RMM, client
              users, and requestor.
            </p>
            <textarea
              value={recapEmails}
              disabled={recapEmailsInFlight}
              onChange={(e) => {
                setRecapEmails(e.target.value);
                setRecapDirty(true);
              }}
              rows={4}
              placeholder="ross@liquid-death.com, ops@liquid-death.com"
              className="spark-input rounded-lg px-3 py-2 text-sm w-full min-h-[96px] resize-y disabled:opacity-60"
            />
            <div className="flex flex-wrap items-center gap-3 mt-3">
              <button
                type="button"
                onClick={handleSaveRecapEmails}
                disabled={recapEmailsInFlight || !recapDirty}
                className="spark-btn-primary"
              >
                Save recipients
              </button>
              {recapEmailsInFlight && (
                <span
                  className="text-xs font-medium"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  Saving…
                </span>
              )}
            </div>
          </div>

          {/* Monthly client report — automated monthly performance PDF mailed
              to the recap recipients above on the 1st (for the prior month).
              Toggle is bound to the tenant's scheduledReportEnabled flag; the
              "Send me a test" button previews it to the signed-in user only. */}
          <div className="spark-card p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div style={{ flex: "1 1 320px", minWidth: 0 }}>
                <p className="label-mini">MONTHLY CLIENT REPORT</p>
                <p
                  className="text-xs mt-1"
                  style={{ color: "var(--spark-muted, rgba(var(--spark-ink-rgb),0.5))", lineHeight: 1.5 }}
                >
                  When on, this client gets an automated monthly performance
                  report (PDF) emailed to the recap recipients above, on the 1st
                  for the prior month.
                </p>
              </div>
              <InkSwitch
                size="md"
                checked={reportEnabled}
                disabled={reportEnabledInFlight}
                onChange={handleToggleReport}
                ariaLabel="Toggle monthly client report"
              />
            </div>

            {/* No-recipients hint — the report has nowhere to go until at least
                one recap recipient is set above. */}
            {!hasRecapRecipients && (
              <p
                className="text-xs mt-3"
                style={{ color: "var(--spark-faint, rgba(var(--spark-ink-rgb),0.38))", lineHeight: 1.5 }}
              >
                Add at least one recap recipient above before turning on the
                monthly report.
              </p>
            )}

            <div className="flex flex-wrap items-center gap-3 mt-3">
              <button
                type="button"
                onClick={handleSendTestReport}
                disabled={testReportInFlight}
                className="spark-btn-ghost"
              >
                Send me a test
              </button>
              <span
                className="text-xs"
                style={{ color: "var(--spark-faint, rgba(var(--spark-ink-rgb),0.38))" }}
              >
                The test goes to you, not the client.
              </span>
              {testReportInFlight && (
                <span
                  className="text-xs font-medium"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  Sending…
                </span>
              )}
            </div>
          </div>

          {/* Weekly client digest — Monday rollup email to the same recap
              recipients. Independent toggle (clientWeeklyDigestEnabled) so the
              digest and the monthly report roll out per tenant separately. */}
          <div className="spark-card p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div style={{ flex: "1 1 320px", minWidth: 0 }}>
                <p className="label-mini">WEEKLY CLIENT DIGEST</p>
                <p
                  className="text-xs mt-1"
                  style={{ color: "var(--spark-muted, rgba(var(--spark-ink-rgb),0.5))", lineHeight: 1.5 }}
                >
                  When on, this client gets a Monday email rollup with this
                  week&apos;s recap, upcoming shifts, and pending approvals.
                  Quiet weeks are skipped.
                </p>
              </div>
              <InkSwitch
                size="md"
                checked={digestEnabled}
                disabled={digestEnabledInFlight}
                onChange={handleToggleDigest}
                ariaLabel="Toggle weekly client digest"
              />
            </div>
            {!hasRecapRecipients && (
              <p
                className="text-xs mt-3"
                style={{ color: "var(--spark-faint, rgba(var(--spark-ink-rgb),0.38))", lineHeight: 1.5 }}
              >
                Add at least one recap recipient above before turning on the
                weekly digest.
              </p>
            )}
          </div>
        </div>
      )}

      {/* Remove confirmation — in Spark chrome, not browser-native confirm().
          Spells out exactly what removing them does (and doesn't do) so kyle
          knows what happens to historical recaps/requests/events. */}
      {removing && (
        <Suspense fallback={null}>
          <SparkOverlay
            onClose={() => {
              if (!removeBusy) setRemoving(null);
            }}
            size="md"
            label={`Remove ${removing.name}`}
          >
          <div>
            <p
              className="label-mini mb-1"
              style={{
                color: "var(--spark-orange)",
              }}
            >
              REMOVE FROM WORKSPACE
            </p>
            <h2
              className="display text-2xl font-bold"
              style={{ letterSpacing: "-0.03em" }}
            >
              Remove {removing.name}?
            </h2>
            <p
              className="text-sm mt-2"
              style={{ color: "var(--spark-text-secondary)", lineHeight: 1.55 }}
            >
              {removing.email}{" "}
              <span
                className={ROLE_CHIP[removing.roleSlug] ?? "chip chip-muted"}
                style={{ marginLeft: 6 }}
              >
                {removing.role.toUpperCase()}
              </span>
            </p>
            <div
              className="mt-4 p-4 rounded-xl text-xs"
              style={{
                background: "rgba(239,90,42,0.06)",
                border: "1px solid rgba(239,90,42,0.18)",
                color: "var(--spark-text-secondary)",
                lineHeight: 1.6,
              }}
            >
              <p
                className="label-mini mb-1"
                style={{
                  color: "var(--spark-orange)",
                }}
              >
                WHAT HAPPENS
              </p>
              1. They lose access to the workspace immediately.
              <br />
              2. Their historical recaps, requests, and events stay attached
              for audit.
              <br />
              3. You can re-invite them later with the same email, and they&apos;ll
              keep their history.
            </div>
            <div className="flex justify-end gap-2 mt-5">
              <button
                type="button"
                onClick={() => {
                  if (removeBusy) return;
                  setRemoving(null);
                }}
                className="spark-btn-ghost"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmRemove}
                disabled={removeBusy}
                className="px-5 py-2.5 rounded-xl text-sm font-semibold cursor-pointer disabled:opacity-50"
                style={{
                  background: "var(--spark-orange)",
                  color: "var(--spark-on-accent)",
                }}
              >
                {removeBusy ? "Removing…" : "Remove from workspace"}
              </button>
            </div>
          </div>
        </SparkOverlay>
        </Suspense>
      )}
    </div>
  );
};

export default function SparkPeople() {
  const { isClient } = useSparkRole();
  const isStaff = !isClient;
  const [searchParams, setSearchParams] = useSearchParams();
  const [activeTab, setActiveTab] = useState<PeopleViewTab>(() =>
    resolvePeopleViewTab(searchParams, isStaff),
  );
  const [inviteOpen, setInviteOpen] = useState(false);
  const [pendingApprovalsCount, setPendingApprovalsCount] = useState<number | null>(
    null,
  );

  useEffect(() => {
    setActiveTab(resolvePeopleViewTab(searchParams, isStaff));
  }, [searchParams, isStaff]);

  useEffect(() => {
    if (!isStaff) {
      setPendingApprovalsCount(null);
      return;
    }
    let live = true;
    fetchQuery<PendingAmbassadorsQueryType>(
      environment,
      PendingAmbassadorsQuery,
      { first: 1 },
    )
      .toPromise()
      .then((res) => {
        if (!live) return;
        const total = res?.pendingAmbassadors?.totalCount;
        setPendingApprovalsCount(typeof total === "number" ? total : null);
      })
      .catch(() => {
        // Non-blocking badge count; link remains available regardless.
      });
    return () => {
      live = false;
    };
  }, [isStaff]);

  const handleChangeTab = (next: PeopleViewTab) => {
    const resolved: PeopleViewTab =
      (next === "leaderboard" || next === "reliability") && !isStaff
        ? "people"
        : next;
    setActiveTab(resolved);
    const updated = new URLSearchParams(searchParams);
    if (
      resolved === "routing" ||
      resolved === "compliance" ||
      resolved === "leaderboard" ||
      resolved === "reliability"
    ) {
      updated.set("tab", resolved);
    } else {
      updated.delete("tab");
    }
    setSearchParams(updated, { replace: true });
  };

  return (
    <Layout>
      <div className="space-y-6 w-full max-w-[1600px] spark-fade-in">
        <SparkHubTabs tabs={PEOPLE_HUB_TABS} ariaLabel="People sections" />
        <SparkPageHeader
          eyebrow="People · Workspace"
          title="Team"
          action={
            <div className="flex items-center gap-2 flex-wrap">
              {isStaff ? (
                <Link
                  to="/people/pending"
                  className="spark-btn-ghost inline-flex items-center gap-2 no-underline"
                  title="Approve or reject brand ambassadors waiting on you"
                >
                  <span>Pending approvals</span>
                  {typeof pendingApprovalsCount === "number" &&
                  pendingApprovalsCount > 0 ? (
                    <span
                      className="tab-num text-[11px] font-semibold px-1.5 py-0.5 rounded-full"
                      style={{
                        background: "var(--spark-badge-alert-bg, #c2410c)",
                        color: "var(--spark-badge-alert-ink, #ffffff)",
                      }}
                    >
                      {pendingApprovalsCount}
                    </span>
                  ) : null}
                </Link>
              ) : null}
              <SparkPrimaryButton onClick={() => setInviteOpen(true)}>
                + Invite
              </SparkPrimaryButton>
            </div>
          }
        />
        <ErrorBoundary key={`people-${activeTab}`}>
          <Suspense
            fallback={
              <div className="space-y-6">
                <PeopleTabsSwitcher
                  activeTab={
                    activeTab === "leaderboard" || activeTab === "reliability"
                      ? "people"
                      : activeTab
                  }
                  onChangeTab={handleChangeTab}
                  showCompliance
                  onOpenCompliance={() => handleChangeTab("compliance")}
                  showLeaderboard={isStaff}
                  leaderboardActive={
                    activeTab === "leaderboard" || activeTab === "reliability"
                  }
                  onSelectLeaderboard={() => handleChangeTab("leaderboard")}
                  renderLeaderboardTab={renderUnifiedStaffTabs(
                    activeTab,
                    handleChangeTab,
                  )}
                />
                <PanelSkeleton label="Loading roster" />
              </div>
            }
          >
            <Inner
              activeTab={activeTab}
              isStaff={isStaff}
              onChangeTab={handleChangeTab}
            />
          </Suspense>
        </ErrorBoundary>
      </div>
      {inviteOpen && (
        <Suspense fallback={null}>
          <InviteUserModal
            role="client"
            allowRoleSwitch
            allowedRoles={["admin", "client", "ambassador"]}
            onClose={() => setInviteOpen(false)}
          />
        </Suspense>
      )}
    </Layout>
  );
}
