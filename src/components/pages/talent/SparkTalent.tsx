import { Suspense, useDeferredValue, useEffect, useMemo, useState } from "react";
import { fetchQuery } from "relay-runtime";
import environment from "@/api/relay/environment";
import { useLazyLoadQuery } from "react-relay/hooks";
import { useSearchParams } from "react-router";
import Layout from "@/layout/Layout";
import SparkPageHeader from "@/shared/SparkPageHeader";
import SparkPrimaryButton from "@/shared/SparkPrimaryButton";
import SparkGhostButton from "@/shared/SparkGhostButton";
import { TalentRosterQuery } from "@/api/queries/TalentRosterQuery";
import type { TalentRosterQuery as TalentRosterQueryType } from "@api/queries/__generated__/TalentRosterQuery.graphql";
import {
  displayEmail,
  talentName,
  talentPhone,
  talentPlace,
  type TalentSource,
} from "./talentDisplay";
import InviteNewBAModal from "./InviteNewBAModal";
import BAProfileModal from "./BAProfileModal";
import TalentPoolsSection from "./TalentPoolsSection";
import { useAuthStore } from "@/store/authStore";

/**
 * Spark v2 — Talent search.
 *
 * Wired to the live AmbassadorsListQuery. Fields we surface today:
 *   - name + initials (from user.firstName / lastName) + headshot
 *   - rating (live)
 *   - email + city (parsed from address when present)
 *   - college + in-college flag
 *   - active status
 *
 * Search by address + city, by college, and an "In college only" toggle
 * are pushed to the server (AmbassadorFiltersInput). Clicking a card
 * opens the BAProfileModal — full profile + gig history + DM. The
 * ambassador-events aggregation that powers jobs/brand history now ships
 * (ambassadorProfileDetail / ambassadorGigHistory).
 */

type Tier = "CAPTAIN" | "TOP" | "RISING" | "NEW";

/** The API's page size for the ambassadors list (its max). */
const PAGE_SIZE = 50;

type RosterEdge = NonNullable<
  TalentRosterQueryType["response"]["ambassadors"]
>["edges"][number];

type BA = {
  id: string;
  uuid: string;
  name: string;
  /** Contactable email only — "" for a walk-up placeholder. */
  email: string;
  phone: string;
  source: TalentSource;
  homeCity: string;
  initials: string;
  location: string;
  college: string;
  inCollege: boolean;
  headshotUrl: string | null;
  rating: number | null;
  jobs: number | null;
  tier: Tier;
  isActive: boolean;
};

const TIER_CHIP: Record<Tier, string> = {
  CAPTAIN: "chip chip-lime",
  TOP: "chip chip-lime",
  RISING: "chip chip-sky",
  NEW: "chip chip-muted",
};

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
): Tier => {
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
  const [activeTab, setActiveTab] = useState<"roster" | "pools">("roster");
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
    { fetchPolicy: "store-and-network" },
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
  const hasNextPage = extra ? extra.hasNextPage : Boolean(firstPage?.pageInfo?.hasNextPage);
  const endCursor = extra ? extra.endCursor : firstPage?.pageInfo?.endCursor ?? null;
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

  const all: BA[] = useMemo(() => {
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
        const homeCity = cityFromAddress(n.address ?? "");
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
          initials: /[A-Za-z]/.test(name) ? initialsOf(name) : "BA",
          location: talentPlace(source, homeCity),
          college: n.college ?? "",
          inCollege: Boolean(n.inCollege),
          headshotUrl: n.headshotUrl ?? null,
          rating,
          jobs: null,
          tier: tierFromRating(rating, isActive),
          isActive,
        };
      });
  }, [firstPage, extra]);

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

  const filtered = all;

  return (
    <div className="space-y-6 w-full max-w-[1600px]">
      <SparkPageHeader
        eyebrow={`Roster · ${filtered.length.toLocaleString("en-US")} of ${totalCount.toLocaleString("en-US")} BAs${searching ? " · searching…" : ""}`}
        title="Search talent"
        support="Filter Brand Ambassadors by city, college, or rating, then open any card for full gig history and direct messaging."
        action={
          <SparkPrimaryButton onClick={() => setInviteOpen(true)}>
            + Invite BA
          </SparkPrimaryButton>
        }
      />
      {inviteOpen && (
        <InviteNewBAModal onClose={() => setInviteOpen(false)} />
      )}
      {openBA && (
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
                  : "rgba(var(--spark-ink-rgb),0.68)",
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
              background: semanticSearch ? "var(--spark-lime)" : "var(--spark-surface-2)",
              color: semanticSearch ? "var(--spark-on-accent)" : "var(--spark-text-secondary)",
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
            onChange={(e) => setInCollegeOnly(e.target.checked)}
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
            onChange={(e) => setBrandCertifiedOnly(e.target.checked)}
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
          <option value="alcohol_cert">Alcohol Server Cert (TABC / TIPS)</option>
          <option value="food_handler">Food Handler Card</option>
          <option value="government_id">Government ID</option>
          <option value="drivers_license">Driver&apos;s License</option>
          <option value="certification">Other Certification</option>
        </select>
      </div>

      {/* Grid */}
      {filtered.length === 0 ? (
        <div
          className="spark-card p-10 text-center text-sm"
          style={{ color: "var(--spark-text-meta)" }}
        >
          No BAs match these filters.
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((b) => (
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
            >
              <div className="flex items-start gap-3">
                {b.headshotUrl ? (
                  <img
                    src={b.headshotUrl}
                    alt={b.name}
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
                    <h4 className="font-bold truncate">{b.name}</h4>
                    {!b.isActive && (
                      <span
                        className="mono text-[9px]"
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
                    <p
                      className="text-xs mt-0.5 truncate"
                      style={{ color: "var(--spark-text-meta)" }}
                    >
                      {b.location || b.email || b.phone}
                    </p>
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
                </div>
              </div>
              {b.college && (
                <p
                  className="text-[11px] mt-3 truncate"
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
          ))}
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
              : `Load more (${Math.max(totalCount - filtered.length, 0).toLocaleString("en-US")} more)`}
          </SparkGhostButton>
        </div>
      ) : null}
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
