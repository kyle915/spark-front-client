import {
  lazy,
  Suspense,
  useDeferredValue,
  useEffect,
  useMemo,
  useState,
} from "react";
import { fetchQuery } from "relay-runtime";
import environment from "@/api/relay/environment";
import { useLazyLoadQuery } from "react-relay/hooks";
import { useSearchParams } from "react-router";
import { LayoutGrid, Table2 } from "lucide-react";
import Layout from "@/layout/Layout";
import SparkPageHeader from "@/shared/SparkPageHeader";
import SparkHubTabs from "@/shared/SparkHubTabs";
import { AMBASSADOR_SIGN_IN_ENABLED } from "@/shared/ambassadorAppTools";
import { PEOPLE_HUB_TABS } from "@/shared/sparkHubNav";
import SparkPrimaryButton from "@/shared/SparkPrimaryButton";
import SparkGhostButton from "@/shared/SparkGhostButton";
import { SparkIllustration } from "@/shared/SparkIllustration";
import { TalentRosterQuery } from "@/api/queries/TalentRosterQuery";
import type { TalentRosterQuery as TalentRosterQueryType } from "@api/queries/__generated__/TalentRosterQuery.graphql";
import { isWalkupPlaceholderEmail } from "@/utils/clientSafeBaName";
import { displayEmail } from "@/utils/personDisplay";
import {
  talentName,
  talentPhone,
  talentPlace,
  type TalentSource,
} from "./talentDisplay";
import TalentDirectoryTable, {
  ComplianceReadinessBadges,
} from "./TalentDirectoryTable";
import TalentBulkActionsBar from "./TalentBulkActionsBar";

const InviteNewBAModal = lazy(() => import("./InviteNewBAModal"));
const BAProfileModal = lazy(() => import("./BAProfileModal"));
const TalentPoolsSection = lazy(() => import("./TalentPoolsSection"));
import {
  fetchAmbassadorsReadiness,
  type AmbassadorReadiness,
} from "./talentReadinessClient";
import {
  computeTalentSegmentCounts,
  filterTalentBySegment,
  getInitialTalentView,
  inferUsTimezoneFromLocation,
  persistTalentView,
  TIER_CHIP,
  type TalentDirectoryRow,
  type TalentDirectoryView,
  type TalentSegment,
  type TalentTier,
} from "./talentDirectoryUtils";
import { useAuthStore } from "@/store/authStore";

/**
 * Spark v2 — Talent Directory.
 *
 * Wired to the live TalentRosterQuery + batched `ambassadorsReadiness` query +
 * `sendBulkReadinessNudge` / `AddAmbassadorsToGroupMutation` bulk actions.
 *
 * Surfaces:
 *   - Contra-inspired segment tabs (All, Ready to Book, Missing Compliance,
 *     Brand Certified, In College) with live `tab-num` counts
 *   - Persisted Table / Cards view toggle (`@spark.talent.view`)
 *   - Dense selectable directory table with live compliance pills & US TZ tags
 *   - Shared multi-select across Table & Cards + floating bulk action bar
 *   - Search by address/city, college, AI Match, credentials, and rating
 *   - Full BAProfileModal + Named Talent Pools tab + pagination ("Load more")
 */

/** The API's page size for the ambassadors list (its max). */
const PAGE_SIZE = 50;

const EMPTY_READINESS_MAP: ReadonlyMap<string, AmbassadorReadiness> = new Map();

type RosterEdge = NonNullable<
  TalentRosterQueryType["response"]["ambassadors"]
>["edges"][number];

const inputStyle: React.CSSProperties = {
  background: "var(--spark-field-bg, var(--spark-bg))",
  border: "1px solid var(--spark-border)",
  borderRadius: "var(--spark-radius-control, 8px)",
  padding: "0.6rem 0.85rem",
  color: "var(--spark-text)",
  fontSize: "0.875rem",
  outline: "none",
  width: "100%",
};

const initialsOf = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase() || "?";

const tierFromRating = (
  rating: number | null,
  isActive: boolean,
): TalentTier => {
  if (!isActive) return "NEW";
  if (rating == null) return "NEW";
  if (rating >= 4.85) return "CAPTAIN";
  if (rating >= 4.6) return "TOP";
  if (rating >= 4.0) return "RISING";
  return "NEW";
};

// Pull a friendly city out of a free-text address. Cheap heuristic:
// last comma-separated segment that isn't a ZIP/country.
const cityFromAddress = (raw: string): string => {
  if (!raw) return "";
  const parts = raw
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean);
  // Drop trailing "USA" / state-codes / zips
  for (let i = parts.length - 1; i >= 0; i--) {
    const seg = parts[i];
    if (/^(usa|united states|us)$/i.test(seg)) continue;
    if (/^\d{5}(-\d{4})?$/.test(seg)) continue;
    if (/^[A-Z]{2}( \d{5})?$/.test(seg)) continue;
    return seg;
  }
  return parts[0] ?? "";
};

const TalentInner: React.FC = () => {
  const { tenantId } = useAuthStore();
  const [searchParams, setSearchParams] = useSearchParams();
  const baParam = (searchParams.get("ba") ?? "").trim();

  const [query, setQuery] = useState("");
  const [city, setCity] = useState("");
  const [college, setCollege] = useState("");
  const [minRating, setMinRating] = useState("any");
  const [activeOnly, setActiveOnly] = useState(true);
  const [inCollegeOnly, setInCollegeOnly] = useState(false);
  const [brandCertifiedOnly, setBrandCertifiedOnly] = useState(false);
  const [credentialFilter, setCredentialFilter] = useState("");
  const [inviteOpen, setInviteOpen] = useState(false);
  // Bumped after someone is added, so they show up without a reload.
  const [rosterVersion, setRosterVersion] = useState(0);
  const [activeTab, setActiveTab] = useState<"roster" | "pools">("roster");
  const [segment, setSegment] = useState<TalentSegment>("all");
  const [view, setView] = useState<TalentDirectoryView>(() =>
    getInitialTalentView(),
  );
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [failedAvatars, setFailedAvatars] = useState<Set<string>>(
    () => new Set(),
  );
  // Selected BA whose profile pop-up is open.
  const [openBA, setOpenBA] = useState<{ uuid: string; name: string } | null>(
    null,
  );

  // Every filter, the search box included, runs on the server: the API
  // pages 50 BAs at a time, so filtering only the loaded page missed
  // everyone past the first 50. The box is debounced, and the deferred
  // value keeps the current roster (and the box's focus) on screen while
  // the next result loads instead of dropping to the page fallback.
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [semanticSearch, setSemanticSearch] = useState(false);
  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedQuery(query.trim()), 300);
    return () => window.clearTimeout(t);
  }, [query]);

  const liveFilters = useMemo(() => {
    const f: Record<string, unknown> = {};
    if (tenantId) f.tenantId = tenantId;
    if (debouncedQuery) {
      f.talentSearch = debouncedQuery;
      if (semanticSearch) f.semanticSearch = true;
    }
    if (city.trim()) f.city = city.trim();
    if (college.trim()) f.college = college.trim();
    if (inCollegeOnly) f.inCollege = true;
    if (activeOnly) f.isActive = true;
    if (brandCertifiedOnly && tenantId) f.certifiedForTenantId = tenantId;
    if (credentialFilter) f.hasCredentialType = credentialFilter;
    const minR = minRating === "any" ? null : parseInt(minRating, 10);
    if (minR != null && !Number.isNaN(minR)) f.ratingMin = minR;
    return f;
  }, [
    tenantId,
    debouncedQuery,
    semanticSearch,
    city,
    college,
    inCollegeOnly,
    activeOnly,
    brandCertifiedOnly,
    credentialFilter,
    minRating,
  ]);
  const filters = useDeferredValue(liveFilters);
  const searching = filters !== liveFilters;

  const data = useLazyLoadQuery<TalentRosterQueryType>(
    TalentRosterQuery,
    { first: PAGE_SIZE, after: null, filters },
    { fetchPolicy: "store-and-network", fetchKey: rosterVersion },
  );
  const firstPage = data?.ambassadors;

  // Pages fetched with "Load more", for these filters only.
  const [more, setMore] = useState<{
    filters: typeof filters;
    edges: RosterEdge[];
    endCursor: string | null;
    hasNextPage: boolean;
  } | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const extra = more && more.filters === filters ? more : null;
  const hasNextPage = extra
    ? extra.hasNextPage
    : Boolean(firstPage?.pageInfo?.hasNextPage);
  const endCursor = extra
    ? extra.endCursor
    : firstPage?.pageInfo?.endCursor ?? null;
  const totalCount = firstPage?.totalCount ?? 0;

  const loadMore = async () => {
    if (loadingMore || !hasNextPage || !endCursor) return;
    setLoadingMore(true);
    try {
      const res = await fetchQuery<TalentRosterQueryType>(
        environment,
        TalentRosterQuery,
        { first: PAGE_SIZE, after: endCursor, filters },
        { fetchPolicy: "network-only" },
      ).toPromise();
      const page = res?.ambassadors;
      if (page) {
        setMore({
          filters,
          edges: [...(extra?.edges ?? []), ...(page.edges ?? [])],
          endCursor: page.pageInfo?.endCursor ?? null,
          hasNextPage: Boolean(page.pageInfo?.hasNextPage),
        });
      }
    } finally {
      setLoadingMore(false);
    }
  };

  const all: TalentDirectoryRow[] = useMemo(() => {
    const seen = new Set<string>();
    return [...(firstPage?.edges ?? []), ...(extra?.edges ?? [])]
      .map((e) => e?.node)
      .filter((n): n is NonNullable<typeof n> => {
        if (!n || seen.has(String(n.uuid))) return false;
        seen.add(String(n.uuid));
        return true;
      })
      .map((n) => {
        // Walk-up identities carry a synthetic checkin-<phone>@walkup.spark
        // email; name them by phone and place them by their last shift.
        const source: TalentSource = {
          firstName: n.user?.firstName,
          lastName: n.user?.lastName,
          email: n.user?.email,
          phone: n.phone,
          lastWorkedMarket: n.lastWorkedMarket,
          lastWorkedTenant: n.lastWorkedTenant,
        };
        const name = talentName(source);
        const rawAddress = n.address ?? "";
        const homeCity = cityFromAddress(rawAddress);
        const rating = typeof n.rating === "number" ? n.rating : null;
        const isActive = Boolean(n.isActive);
        return {
          id: String(n.id),
          uuid: String(n.uuid),
          name,
          email: displayEmail(n.user?.email),
          phone: talentPhone(source),
          source,
          homeCity,
          rawAddress,
          initials: /[A-Za-z]/.test(name) ? initialsOf(name) : "BA",
          location: talentPlace(source, homeCity),
          college: n.college ?? "",
          inCollege: Boolean(n.inCollege),
          headshotUrl: n.headshotUrl ?? null,
          rating,
          jobs: null,
          tier: tierFromRating(rating, isActive),
          isActive,
          isWalkup: isWalkupPlaceholderEmail(n.user?.email),
        };
      });
  }, [firstPage, extra]);

  // Batched compliance readiness lookup scoped to the active tenant.
  // Only unfetched ambassador IDs are queried (including newly paginated rows),
  // and any fetch error degrades gracefully without blocking the directory.
  const readinessScopeKey = tenantId ?? "__global__";
  const [readinessState, setReadinessState] = useState<{
    scopeKey: string;
    byId: Map<string, AmbassadorReadiness>;
    checkedIds: Set<string>;
    failed: boolean;
  }>(() => ({
    scopeKey: readinessScopeKey,
    byId: new Map(),
    checkedIds: new Set(),
    failed: false,
  }));

  const readinessById = useMemo(
    () =>
      readinessState.scopeKey === readinessScopeKey
        ? readinessState.byId
        : EMPTY_READINESS_MAP,
    [readinessState, readinessScopeKey],
  );

  const uncheckedIds = useMemo(() => {
    const checked =
      readinessState.scopeKey === readinessScopeKey
        ? readinessState.checkedIds
        : null;
    return all
      .map((b) => b.id)
      .filter((id) => !checked || !checked.has(id));
  }, [all, readinessState, readinessScopeKey]);

  const readinessLoading = uncheckedIds.length > 0;
  const readinessUnavailable =
    readinessState.scopeKey === readinessScopeKey &&
    readinessState.failed &&
    readinessById.size === 0;

  useEffect(() => {
    if (uncheckedIds.length === 0) return;
    const controller = new AbortController();
    const idsToFetch = uncheckedIds;

    void fetchAmbassadorsReadiness(idsToFetch, tenantId || null, {
      signal: controller.signal,
    })
      .then((res) => {
        if (controller.signal.aborted) return;
        setReadinessState((prev) => {
          const sameScope = prev.scopeKey === readinessScopeKey;
          const nextById = new Map(sameScope ? prev.byId : []);
          for (const [id, item] of res.byId) {
            nextById.set(id, item);
          }
          const nextChecked = new Set(sameScope ? prev.checkedIds : []);
          for (const id of idsToFetch) {
            nextChecked.add(id);
          }
          return {
            scopeKey: readinessScopeKey,
            byId: nextById,
            checkedIds: nextChecked,
            failed: res.failed,
          };
        });
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setReadinessState((prev) => {
          const sameScope = prev.scopeKey === readinessScopeKey;
          const nextChecked = new Set(sameScope ? prev.checkedIds : []);
          for (const id of idsToFetch) {
            nextChecked.add(id);
          }
          return {
            scopeKey: readinessScopeKey,
            byId: sameScope ? prev.byId : new Map(),
            checkedIds: nextChecked,
            failed: true,
          };
        });
      });

    return () => controller.abort();
  }, [uncheckedIds, tenantId, readinessScopeKey]);

  useEffect(() => {
    if (!baParam) return;
    const matched = all.find((b) => b.uuid === baParam);
    setOpenBA((prev) => {
      if (prev?.uuid === baParam) {
        if (matched && prev.name === "Ambassador") {
          return { uuid: baParam, name: matched.name };
        }
        return prev;
      }
      return { uuid: baParam, name: matched?.name ?? "Ambassador" };
    });
  }, [baParam, all]);

  const segmentCounts = useMemo(
    () =>
      computeTalentSegmentCounts(all, readinessById, {
        readinessLoaded: !readinessLoading,
        brandCertifiedOnly,
        hasTenant: Boolean(tenantId),
      }),
    [all, readinessById, readinessLoading, brandCertifiedOnly, tenantId],
  );

  const visibleRows = useMemo(
    () => filterTalentBySegment(all, segment, readinessById),
    [all, segment, readinessById],
  );

  // Intersect selection with loaded roster so ghost selections never persist
  // across server filter changes, while keeping selections across view/segment switches.
  const loadedIdSet = useMemo(() => new Set(all.map((b) => b.id)), [all]);
  const effectiveSelectedIds = useMemo(() => {
    if (selectedIds.size === 0) return selectedIds;
    const next = new Set<string>();
    for (const id of selectedIds) {
      if (loadedIdSet.has(id)) next.add(id);
    }
    return next;
  }, [selectedIds, loadedIdSet]);

  const selectedRows = useMemo(
    () => all.filter((b) => effectiveSelectedIds.has(b.id)),
    [all, effectiveSelectedIds],
  );

  const handleToggleView = (nextView: TalentDirectoryView) => {
    setView(nextView);
    persistTalentView(nextView);
  };

  const handleSelectSegment = (next: TalentSegment) => {
    if (next === "brand_certified" && !tenantId) return;
    const prev = segment;
    setSegment(next);
    if (next === "brand_certified") {
      setBrandCertifiedOnly(true);
      if (prev === "in_college") setInCollegeOnly(false);
    } else if (next === "in_college") {
      setInCollegeOnly(true);
      if (prev === "brand_certified") setBrandCertifiedOnly(false);
    } else {
      if (prev === "brand_certified" || next === "all") {
        setBrandCertifiedOnly(false);
      }
      if (prev === "in_college" || next === "all") {
        setInCollegeOnly(false);
      }
    }
  };

  const handleToggleSelect = (ambassadorId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(ambassadorId)) next.delete(ambassadorId);
      else next.add(ambassadorId);
      return next;
    });
  };

  const handleToggleSelectAllVisible = () => {
    setSelectedIds((prev) => {
      const allVisSelected =
        visibleRows.length > 0 && visibleRows.every((r) => prev.has(r.id));
      const next = new Set(prev);
      if (allVisSelected) {
        for (const r of visibleRows) next.delete(r.id);
      } else {
        for (const r of visibleRows) next.add(r.id);
      }
      return next;
    });
  };

  const handleClearSelection = () => {
    setSelectedIds(new Set());
  };

  const allVisibleSelected =
    visibleRows.length > 0 &&
    visibleRows.every((r) => effectiveSelectedIds.has(r.id));

  const segmentTabDefs: ReadonlyArray<{
    id: TalentSegment;
    label: string;
    count: number | null;
    dotColor?: string;
    disabled?: boolean;
    disabledReason?: string;
  }> = [
    { id: "all", label: "All", count: segmentCounts.all },
    {
      id: "ready",
      label: "Ready to Book",
      count: segmentCounts.ready,
      dotColor: "var(--spark-ok-ink)",
    },
    {
      id: "missing_compliance",
      label: "Missing Compliance",
      count: segmentCounts.missing_compliance,
      dotColor: "var(--spark-warn-badge-ink)",
    },
    {
      id: "brand_certified",
      label: "Brand Certified",
      count: segmentCounts.brand_certified,
      disabled: !tenantId,
      disabledReason: "Select a brand workspace to filter by brand certification",
    },
    {
      id: "in_college",
      label: "In College",
      count: segmentCounts.in_college,
    },
  ];

  return (
    <div
      className={`space-y-5 w-full max-w-[1600px] ${
        activeTab === "roster" && effectiveSelectedIds.size > 0 ? "pb-24" : ""
      }`}
    >
      <SparkHubTabs tabs={PEOPLE_HUB_TABS} ariaLabel="People sections" />
      <SparkPageHeader
        eyebrow={`Roster · ${visibleRows.length.toLocaleString("en-US")} of ${totalCount.toLocaleString("en-US")} BAs${searching ? " · searching…" : ""}`}
        title="Search talent"
        support="Filter Brand Ambassadors by readiness, city, college, or rating, select rows for bulk actions, or open any profile for gig history and direct messaging."
        action={
          <SparkPrimaryButton onClick={() => setInviteOpen(true)}>
            {AMBASSADOR_SIGN_IN_ENABLED ? "+ Invite BA" : "+ Add ambassador"}
          </SparkPrimaryButton>
        }
      />
      {inviteOpen && (
        <Suspense fallback={null}>
          <InviteNewBAModal
            onClose={() => setInviteOpen(false)}
            onInvited={() => setRosterVersion((v) => v + 1)}
          />
        </Suspense>
      )}
      {openBA && (
        <Suspense fallback={null}>
          <BAProfileModal
            ambassadorUuid={openBA.uuid}
            fallbackName={openBA.name}
            onClose={() => {
              setOpenBA(null);
              if (baParam) {
                const next = new URLSearchParams(searchParams);
                next.delete("ba");
                setSearchParams(next, { replace: true });
              }
            }}
          />
        </Suspense>
      )}

      {/* View switcher: All Talent vs Named Talent Pools */}
      <div
        role="tablist"
        aria-label="Talent sections"
        className="inline-flex items-center gap-1 p-1 rounded-2xl"
        style={{
          background: "var(--spark-surface)",
          border: "1px solid var(--spark-border)",
        }}
      >
        {(
          [
            { id: "roster" as const, label: "All Talent" },
            { id: "pools" as const, label: "Talent Pools" },
          ]
        ).map((t) => {
          const isActive = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setActiveTab(t.id)}
              className="px-4 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer"
              style={{
                background: isActive ? "var(--spark-selected-bg)" : "transparent",
                color: isActive
                  ? "var(--spark-selected-ink)"
                  : "var(--spark-text-secondary)",
              }}
            >
              {t.label}
            </button>
          );
        })}
      </div>

      {activeTab === "pools" ? (
        <Suspense
          fallback={
            <div
              className="spark-card p-8 text-center text-sm"
              style={{ color: "var(--spark-text-meta)" }}
            >
              Loading talent pools…
            </div>
          }
        >
          <TalentPoolsSection
            rosterOptions={all.map((b) => ({
              id: b.id,
              uuid: b.uuid,
              name: b.name,
              location: b.location,
            }))}
            onOpenBa={setOpenBA}
          />
        </Suspense>
      ) : (
        <>
          {/* Segment tabs + Table / Cards view toggle */}
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div
              role="tablist"
              aria-label="Talent readiness segments"
              className="flex flex-wrap items-center gap-1 p-1 rounded-2xl max-w-full"
              style={{
                background: "var(--spark-surface)",
                border: "1px solid var(--spark-border)",
              }}
            >
              {segmentTabDefs.map((tab) => {
                const isActive = segment === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    disabled={tab.disabled}
                    title={tab.disabled ? tab.disabledReason : undefined}
                    onClick={() => handleSelectSegment(tab.id)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                    style={{
                      background: isActive
                        ? "var(--spark-selected-bg)"
                        : "transparent",
                      color: isActive
                        ? "var(--spark-selected-ink)"
                        : "var(--spark-text-secondary)",
                    }}
                  >
                    {tab.dotColor ? (
                      <span
                        aria-hidden="true"
                        className="h-1.5 w-1.5 rounded-full shrink-0"
                        style={{ background: tab.dotColor }}
                      />
                    ) : null}
                    <span>{tab.label}</span>
                    {tab.count !== null ? (
                      <span
                        className="tab-num inline-flex items-center justify-center rounded-md px-1.5 py-0.5 text-xs font-semibold leading-none"
                        style={{
                          background: isActive
                            ? "rgba(var(--spark-ink-rgb), 0.12)"
                            : "var(--spark-surface-2)",
                          color: isActive
                            ? "var(--spark-selected-ink)"
                            : "var(--spark-text-meta)",
                        }}
                      >
                        {tab.count.toLocaleString("en-US")}
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>

            <div
              role="group"
              aria-label="Directory layout view"
              className="inline-flex items-center gap-1 p-1 rounded-2xl shrink-0"
              style={{
                background: "var(--spark-surface)",
                border: "1px solid var(--spark-border)",
              }}
            >
              <button
                type="button"
                aria-pressed={view === "table"}
                onClick={() => handleToggleView("table")}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer"
                style={{
                  background:
                    view === "table" ? "var(--spark-selected-bg)" : "transparent",
                  color:
                    view === "table"
                      ? "var(--spark-selected-ink)"
                      : "var(--spark-text-secondary)",
                }}
              >
                <Table2 size={13} strokeWidth={1.9} aria-hidden />
                <span>Table</span>
              </button>
              <button
                type="button"
                aria-pressed={view === "cards"}
                onClick={() => handleToggleView("cards")}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer"
                style={{
                  background:
                    view === "cards" ? "var(--spark-selected-bg)" : "transparent",
                  color:
                    view === "cards"
                      ? "var(--spark-selected-ink)"
                      : "var(--spark-text-secondary)",
                }}
              >
                <LayoutGrid size={13} strokeWidth={1.9} aria-hidden />
                <span>Cards</span>
              </button>
            </div>
          </div>

          {/* Filter row */}
          <div className="spark-card p-4 grid lg:grid-cols-3 gap-3">
            <div className="flex items-center gap-2">
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={
                  semanticSearch
                    ? "AI match: e.g. bilingual energetic Austin fitness…"
                    : "Name, phone, email…"
                }
                style={{ ...inputStyle, flex: 1 }}
              />
              <button
                type="button"
                onClick={() => setSemanticSearch((v) => !v)}
                aria-pressed={semanticSearch}
                title="Match BAs semantically across bios, skills, college, and experience"
                className="px-2.5 py-2 rounded-xl text-xs font-semibold shrink-0 cursor-pointer transition"
                style={{
                  background: semanticSearch
                    ? "var(--spark-lime)"
                    : "var(--spark-surface-2)",
                  color: semanticSearch
                    ? "var(--spark-on-accent)"
                    : "var(--spark-text-secondary)",
                  border: `1px solid ${semanticSearch ? "var(--spark-lime)" : "var(--spark-border)"}`,
                }}
              >
                AI Match
              </button>
            </div>
            <input
              value={city}
              onChange={(e) => setCity(e.target.value)}
              placeholder="City / address…"
              style={inputStyle}
            />
            <input
              value={college}
              onChange={(e) => setCollege(e.target.value)}
              placeholder="College…"
              style={inputStyle}
            />
            <select
              value={minRating}
              onChange={(e) => setMinRating(e.target.value)}
              style={inputStyle}
            >
              <option value="any">Any rating</option>
              <option value="3">★ 3+</option>
              <option value="4">★ 4+</option>
              <option value="5">★ 5</option>
            </select>
            <label
              className="flex items-center gap-2 px-3 py-2 rounded-[8px] text-sm cursor-pointer"
              style={{
                background: "var(--spark-field-bg, var(--spark-bg))",
                border: "1px solid var(--spark-border)",
                color: "var(--spark-text)",
              }}
            >
              <input
                type="checkbox"
                checked={inCollegeOnly}
                onChange={(e) => {
                  const checked = e.target.checked;
                  setInCollegeOnly(checked);
                  if (!checked && segment === "in_college") {
                    setSegment("all");
                  }
                }}
                className="accent-[var(--spark-lime)]"
              />
              In college only
            </label>
            <label
              className="flex items-center gap-2 px-3 py-2 rounded-[8px] text-sm cursor-pointer"
              style={{
                background: "var(--spark-field-bg, var(--spark-bg))",
                border: "1px solid var(--spark-border)",
                color: "var(--spark-text)",
              }}
            >
              <input
                type="checkbox"
                checked={activeOnly}
                onChange={(e) => setActiveOnly(e.target.checked)}
                className="accent-[var(--spark-lime)]"
              />
              Active only
            </label>
            <label
              className="flex items-center gap-2 px-3 py-2 rounded-[8px] text-sm cursor-pointer"
              style={{
                background: "var(--spark-field-bg, var(--spark-bg))",
                border: "1px solid var(--spark-border)",
                color: "var(--spark-text)",
              }}
            >
              <input
                type="checkbox"
                checked={brandCertifiedOnly}
                disabled={!tenantId}
                onChange={(e) => {
                  const checked = e.target.checked;
                  setBrandCertifiedOnly(checked);
                  if (!checked && segment === "brand_certified") {
                    setSegment("all");
                  }
                }}
                className="accent-[var(--spark-lime)]"
              />
              Brand certified only
            </label>
            <select
              value={credentialFilter}
              onChange={(e) => setCredentialFilter(e.target.value)}
              aria-label="Filter by compliance credential"
              style={inputStyle}
            >
              <option value="">Any credential</option>
              <option value="alcohol_cert">
                Alcohol Server Cert (TABC / TIPS)
              </option>
              <option value="food_handler">Food Handler Card</option>
              <option value="certification">Other Certification</option>
            </select>
          </div>

          {/* Directory Results (Table or Cards) */}
          {visibleRows.length === 0 ? (
            <div
              className="spark-card p-10 text-center text-sm space-y-3"
              style={{ color: "var(--spark-text-meta)" }}
            >
              {!readinessLoading ? (
                <SparkIllustration kind="talent" size="sm" className="mx-auto" />
              ) : null}
              <p className="m-0">
                {all.length === 0
                  ? "No BAs match these filters."
                  : (segment === "ready" || segment === "missing_compliance") &&
                      readinessLoading
                    ? "Checking compliance readiness for loaded ambassadors…"
                    : (segment === "ready" || segment === "missing_compliance") &&
                        readinessUnavailable
                      ? "Compliance readiness status could not be loaded right now."
                      : "No loaded ambassadors match this segment."}
              </p>
              {all.length > 0 && segment !== "all" ? (
                <SparkGhostButton onClick={() => handleSelectSegment("all")}>
                  Show all loaded ({all.length})
                </SparkGhostButton>
              ) : null}
            </div>
          ) : view === "table" ? (
            <TalentDirectoryTable
              rows={visibleRows}
              selectedIds={effectiveSelectedIds}
              readinessById={readinessById}
              readinessLoading={readinessLoading}
              readinessUnavailable={readinessUnavailable}
              onToggleSelect={handleToggleSelect}
              onToggleSelectAllVisible={handleToggleSelectAllVisible}
              onOpenBa={setOpenBA}
            />
          ) : (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2 px-1">
                <label
                  className="inline-flex items-center gap-2 text-xs font-medium cursor-pointer select-none"
                  style={{ color: "var(--spark-text-secondary)" }}
                >
                  <input
                    type="checkbox"
                    checked={allVisibleSelected}
                    onChange={handleToggleSelectAllVisible}
                    className="h-4 w-4 rounded cursor-pointer accent-[var(--spark-lime)]"
                  />
                  <span>
                    {allVisibleSelected
                      ? `Unselect all (${visibleRows.length})`
                      : `Select all visible (${visibleRows.length})`}
                  </span>
                </label>
                {effectiveSelectedIds.size > 0 ? (
                  <span
                    className="tab-num text-xs font-semibold"
                    style={{ color: "var(--spark-text-meta)" }}
                  >
                    {effectiveSelectedIds.size} selected
                  </span>
                ) : null}
              </div>

              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {visibleRows.map((b) => {
                  const isSelected = effectiveSelectedIds.has(b.id);
                  const readiness = readinessById.get(b.id);
                  const tz = inferUsTimezoneFromLocation(
                    b.location,
                    b.rawAddress,
                  );

                  return (
                    <div
                      key={b.uuid}
                      role="button"
                      tabIndex={0}
                      onClick={() => setOpenBA({ uuid: b.uuid, name: b.name })}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          setOpenBA({ uuid: b.uuid, name: b.name });
                        }
                      }}
                      className="spark-card hov p-5 text-left cursor-pointer"
                      style={{
                        borderColor: isSelected
                          ? "var(--spark-orange)"
                          : undefined,
                        background: isSelected
                          ? "color-mix(in srgb, var(--spark-orange) 6%, var(--spark-surface))"
                          : undefined,
                      }}
                    >
                      <div className="flex items-start gap-3">
                        <div
                          className="pt-0.5 shrink-0"
                          onClick={(e) => e.stopPropagation()}
                          onKeyDown={(e) => e.stopPropagation()}
                        >
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => handleToggleSelect(b.id)}
                            aria-label={`Select ${b.name}`}
                            className="h-4 w-4 rounded cursor-pointer accent-[var(--spark-lime)]"
                          />
                        </div>
                        {b.headshotUrl && !failedAvatars.has(b.id) ? (
                          <img
                            src={b.headshotUrl}
                            alt={b.name}
                            loading="lazy"
                            onError={() =>
                              setFailedAvatars((prev) => {
                                const next = new Set(prev);
                                next.add(b.id);
                                return next;
                              })
                            }
                            style={{
                              width: 52,
                              height: 52,
                              borderRadius: 12,
                              objectFit: "cover",
                            }}
                          />
                        ) : (
                          <span
                            className="spark-avatar"
                            style={{
                              width: 52,
                              height: 52,
                              fontSize: "1rem",
                              borderRadius: 12,
                            }}
                          >
                            {b.initials}
                          </span>
                        )}
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <h4 className="font-bold truncate">{b.name}</h4>
                              {b.isWalkup ? (
                                <span
                                  className="inline-flex items-center rounded px-1.5 py-0.5 text-xs font-semibold uppercase tracking-[0.06em] shrink-0"
                                  style={{
                                    background: "var(--spark-info-bg)",
                                    color: "var(--spark-info-ink)",
                                    border:
                                      "1px solid color-mix(in srgb, var(--spark-info-ink) 28%, transparent)",
                                  }}
                                >
                                  Walk-up
                                </span>
                              ) : null}
                            </div>
                            {!b.isActive && (
                              <span
                                className="mono text-xs shrink-0"
                                style={{
                                  letterSpacing: "0.16em",
                                  color: "var(--spark-text-meta)",
                                }}
                              >
                                INACTIVE
                              </span>
                            )}
                          </div>
                          {(b.location || b.email || b.phone) && (
                            <div className="flex items-center gap-1.5 mt-0.5 min-w-0">
                              <p
                                className="text-xs truncate m-0"
                                style={{ color: "var(--spark-text-meta)" }}
                              >
                                {b.location || b.email || b.phone}
                              </p>
                              {tz ? (
                                <span
                                  className="mono-code inline-flex items-center rounded px-1 py-0.5 text-xs font-semibold uppercase shrink-0"
                                  style={{
                                    background: "var(--spark-surface-2)",
                                    color: "var(--spark-text-secondary)",
                                    border: "1px solid var(--spark-border)",
                                  }}
                                  title={`Inferred US timezone: ${tz}`}
                                >
                                  {tz}
                                </span>
                              ) : null}
                            </div>
                          )}
                          <div className="flex items-center gap-1.5 mt-2 flex-wrap">
                            <span className={`${TIER_CHIP[b.tier]} inline-flex`}>
                              {b.tier}
                            </span>
                            {b.inCollege && (
                              <span className="chip chip-sky inline-flex">
                                IN COLLEGE
                              </span>
                            )}
                          </div>
                          <div className="mt-2">
                            <ComplianceReadinessBadges
                              readiness={readiness}
                              loading={readinessLoading}
                              unavailable={readinessUnavailable}
                              compact
                            />
                          </div>
                        </div>
                      </div>
                      {b.college && (
                        <p
                          className="text-xs mt-3 truncate"
                          style={{ color: "var(--spark-text-meta)" }}
                        >
                          {b.college}
                        </p>
                      )}
                      <div
                        className="mt-4 pt-3 grid grid-cols-3 gap-2 text-center"
                        style={{ borderTop: "1px solid var(--spark-border)" }}
                      >
                        <div>
                          <p
                            className="tab-num text-lg font-bold"
                            style={{ color: "var(--spark-lime)" }}
                          >
                            {b.rating != null && b.rating > 0
                              ? `★ ${b.rating.toFixed(1)}`
                              : "—"}
                          </p>
                          <p className="label-mini">RATING</p>
                        </div>
                        <div>
                          <p className="tab-num text-lg font-bold">
                            {b.isActive ? "Active" : "—"}
                          </p>
                          <p className="label-mini">STATUS</p>
                        </div>
                        <div>
                          <p
                            className="tab-num text-sm font-bold"
                            style={{ color: "var(--spark-sky)" }}
                          >
                            View →
                          </p>
                          <p className="label-mini">PROFILE</p>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {hasNextPage ? (
            <div className="flex justify-center">
              <SparkGhostButton
                onClick={() => void loadMore()}
                disabled={loadingMore}
              >
                {loadingMore
                  ? "Loading…"
                  : `Load more (${Math.max(totalCount - all.length, 0).toLocaleString("en-US")} more)`}
              </SparkGhostButton>
            </div>
          ) : null}

          <TalentBulkActionsBar
            selectedIds={effectiveSelectedIds}
            selectedRows={selectedRows}
            readinessById={readinessById}
            onClearSelection={handleClearSelection}
            onOpenPoolsTab={() => setActiveTab("pools")}
          />
        </>
      )}
    </div>
  );
};

export default function SparkTalent() {
  return (
    <Layout>
      <Suspense
        fallback={
          <div
            className="spark-card p-8 text-center text-sm w-full max-w-[1600px]"
            style={{ color: "var(--spark-text-meta)" }}
          >
            Loading roster…
          </div>
        }
      >
        <TalentInner />
      </Suspense>
    </Layout>
  );
}
