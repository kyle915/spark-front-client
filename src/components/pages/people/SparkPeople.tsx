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
import { fetchQuery } from "relay-runtime";
import environment from "@/api/relay/environment";
import { Link, useNavigate, useSearchParams } from "react-router";
import Layout from "@/layout/Layout";
import SparkPageHeader from "@/shared/SparkPageHeader";
import SparkPrimaryButton from "@/shared/SparkPrimaryButton";
import SparkGhostButton from "@/shared/SparkGhostButton";
import { FusedKpiHeaderBand } from "@/components/charts/FusedKpiHeaderBand";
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
import { Award } from "lucide-react";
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

type PeopleViewTab = PeopleTab | "leaderboard";

const resolvePeopleViewTab = (
  params: URLSearchParams,
  isStaff: boolean,
): PeopleViewTab => {
  const raw = (params.get("tab") ?? "").trim().toLowerCase();
  if (isStaff && (raw === "leaderboard" || raw === "ba-leaderboard")) {
    return "leaderboard";
  }
  return resolvePeopleTab(params);
};

const LeaderboardTabButton: React.FC<{
  active: boolean;
  onClick: () => void;
}> = ({ active, onClick }) => (
  <div
    role="tablist"
    aria-label="Operations performance views"
    className="inline-flex items-center p-1 rounded-2xl"
    style={{
      background: "var(--spark-surface)",
      border: "1px solid var(--spark-border)",
    }}
  >
    <button
      type="button"
      role="tab"
      aria-selected={active}
      data-testid="people-ba-leaderboard-tab"
      onClick={onClick}
      className="px-4 py-2 rounded-xl text-sm font-semibold inline-flex items-center gap-2 transition cursor-pointer"
      style={{
        background: active ? "var(--spark-selected-bg)" : "transparent",
        color: active
          ? "var(--spark-selected-ink)"
          : "rgba(var(--spark-ink-rgb),0.68)",
        boxShadow: active
          ? "0 0 16px rgba(var(--spark-accent-rgb),0.28)"
          : "none",
      }}
    >
      <Award size={14} strokeWidth={1.9} aria-hidden="true" />
      <span>Leaderboard</span>
    </button>
  </div>
);

const Inner: React.FC<{
  activeTab: PeopleViewTab;
  isStaff: boolean;
  onChangeTab: (tab: PeopleViewTab) => void;
  onOpenInvite: (role: "admin" | "client" | "ambassador") => void;
}> = ({ activeTab, isStaff, onChangeTab, onOpenInvite }) => {
  const navigate = useNavigate();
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

  void navigate;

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

  const confirmRemove = async () => {
    if (!removing) return;
    setRemoveBusy(true);
    try {
      const res = await fetch(import.meta.env.VITE_GRAPHQL_ENDPOINT, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `JWT ${useAuthStore.getState().token ?? localStorage.getItem("@token") ?? ""}`,
        },
        body: JSON.stringify({
          query: `
            mutation DeleteUser($input: DeleteUserInput!) {
              deleteUser(input: $input) {
                success
                message
              }
            }
          `,
          variables: { input: { userId: removing.id } },
        }),
      });
      const json = await res.json();
      const r = json?.data?.deleteUser;
      if (json.errors?.length || !r?.success) {
        showAlert(
          `Couldn't remove ${removing.name}: ${
            r?.message ?? json.errors?.[0]?.message ?? "unknown error"
          }`,
          "error",
        );
        return;
      }
      setRemovedIds((prev) => {
        const next = new Set(prev);
        next.add(removing.id);
        return next;
      });
      showAlert(`${removing.name} removed.`, "success");
      setRemoving(null);
    } catch (e) {
      showAlert(`Remove failed: ${(e as Error).message}`, "error");
    } finally {
      setRemoveBusy(false);
    }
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

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2">
        <PeopleTabsSwitcher
          activeTab={
            activeTab === "leaderboard"
              ? ("leaderboard" as unknown as PeopleTab)
              : activeTab
          }
          onChangeTab={onChangeTab}
          peopleCount={counts.all}
          summaryText={routingSummaryText}
        />
        {isStaff ? (
          <LeaderboardTabButton
            active={activeTab === "leaderboard"}
            onClick={() => onChangeTab("leaderboard")}
          />
        ) : null}
      </div>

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
                  figure: counts.client || "—",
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

          <div className="spark-card p-4 flex flex-wrap items-center gap-2">
            <span className="label-mini mr-2">ROLE</span>
            {[
              { key: "all", label: "Everyone", chip: "chip chip-muted" },
              { key: "spark-admin", label: "Admins", chip: "chip chip-lime" },
              { key: "client", label: "Clients", chip: "chip chip-sky" },
              {
                key: "ambassador",
                label: "Ambassadors",
                chip: "chip chip-purple",
              },
            ].map((f) => (
              <button
                key={f.key}
                onClick={() => setRoleFilter(f.key)}
                className={f.chip}
                style={
                  roleFilter === f.key
                    ? { outline: "1.5px solid currentColor" }
                    : undefined
                }
              >
                {f.label} · {counts[f.key] ?? counts.all ?? 0}
              </button>
            ))}
            <span className="flex-1" />
            <input
              ref={searchInputRef}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name or email (/)"
              aria-label="Search people by name or email"
              className="rounded-xl text-xs"
              style={{
                padding: "0.45rem 0.9rem",
                background: "var(--spark-bg)",
                border: "1px solid var(--spark-border)",
                color: "var(--spark-text)",
                maxWidth: 220,
                outline: "none",
              }}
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
              className="spark-btn-ghost !py-1.5 !px-3 !text-xs cursor-pointer disabled:opacity-50"
            >
              Export People CSV
            </button>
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
            <div className="overflow-x-auto">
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
                    className="text-left mono"
                    style={{
                      fontSize: 10,
                      letterSpacing: "0.14em",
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
                        PERSON
                        {peopleSort.key === "name" ? (peopleSort.dir === "asc" ? " ▲" : " ▼") : ""}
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
                        EMAIL
                        {peopleSort.key === "email" ? (peopleSort.dir === "asc" ? " ▲" : " ▼") : ""}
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
                        ROLE
                        {peopleSort.key === "role" ? (peopleSort.dir === "asc" ? " ▲" : " ▼") : ""}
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
                        No people match.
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
                        <div className="spark-row-actions justify-end">
                          {isWalkupPlaceholderEmail(p.email) ? (
                            walkupPhoneFromEmail(p.email) ? (
                              <button
                                type="button"
                                onClick={() => {
                                  const phone = walkupPhoneFromEmail(p.email) ?? "";
                                  if (!phone) return;
                                  void navigator.clipboard.writeText(phone);
                                  showAlert(`Copied ${phone}.`, "info");
                                }}
                                className="mono text-[10px]"
                                style={{
                                  letterSpacing: "0.14em",
                                  color: "var(--spark-muted, rgba(var(--spark-ink-rgb),0.5))",
                                }}
                              >
                                COPY PHONE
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
                                className="mono text-[10px]"
                                style={{
                                  letterSpacing: "0.14em",
                                  color: "var(--spark-muted, rgba(var(--spark-ink-rgb),0.5))",
                                }}
                              >
                                COPY EMAIL
                              </button>
                              <button
                                type="button"
                                onClick={async () => {
                                  try {
                                    const res = await fetch(
                                      import.meta.env.VITE_GRAPHQL_ENDPOINT,
                                      {
                                        method: "POST",
                                        headers: {
                                          "Content-Type": "application/json",
                                          Authorization: `JWT ${useAuthStore.getState().token ?? localStorage.getItem("@token") ?? ""}`,
                                        },
                                        body: JSON.stringify({
                                          query: `
                                            mutation RequestMagicLink($input: RequestMagicLinkInput!) {
                                              requestMagicLink(input: $input) { success message }
                                            }
                                          `,
                                          variables: {
                                            input: {
                                              email: p.email,
                                              // Admin-frontend magic-link entry.
                                              redirect: "/",
                                            },
                                          },
                                        }),
                                      },
                                    );
                                    const json = await res.json();
                                    const r = json?.data?.requestMagicLink;
                                    if (json.errors?.length || !r?.success) {
                                      showAlert(
                                        `Couldn't resend: ${
                                          r?.message ??
                                          json.errors?.[0]?.message ??
                                          "unknown error"
                                        }`,
                                        "error",
                                      );
                                      return;
                                    }
                                    showAlert(
                                      `Sign-in link sent to ${p.email}.`,
                                      "success",
                                    );
                                  } catch (e) {
                                    showAlert(
                                      `Resend failed: ${(e as Error).message}`,
                                      "error",
                                    );
                                  }
                                }}
                                className="mono text-[10px]"
                                style={{
                                  letterSpacing: "0.14em",
                                  color: "var(--spark-sky)",
                                }}
                                title="Re-send a magic-link sign-in email to this user"
                              >
                                RESEND LINK
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            onClick={() => setRemoving(p)}
                            className="mono text-[10px]"
                            style={{
                              letterSpacing: "0.14em",
                              color: "var(--spark-orange)",
                            }}
                          >
                            REMOVE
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
                    className="px-4 py-2.5 rounded-xl text-sm font-semibold"
                    style={{
                      background: "transparent",
                      color: "var(--spark-orange)",
                      border: "1px solid rgba(239,90,42,0.45)",
                    }}
                  >
                    Try again
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => void loadMore()}
                  disabled={loadingMore || !hasMore}
                  className="px-4 py-2.5 rounded-xl text-sm font-semibold"
                  style={{
                    background: "transparent",
                    color: "var(--spark-orange)",
                    border: "1px solid rgba(239,90,42,0.45)",
                    opacity: loadingMore ? 0.6 : 1,
                    cursor: loadingMore ? "default" : "pointer",
                  }}
                >
                  {loadingMore
                    ? "Loading more…"
                    : `Load more · ${rows.length} of ${totalPeople}`}
                </button>
              )}
            </div>
          )}

          <div className="flex flex-wrap gap-3">
            <Link
              to="/people/pending"
              className="px-4 py-3 rounded-2xl text-sm font-semibold inline-flex items-center gap-2 no-underline"
              style={{
                background: "transparent",
                color: "var(--spark-orange)",
                border: "1px solid rgba(239,90,42,0.45)",
              }}
              title="Approve or reject brand ambassadors waiting on you"
            >
              Pending approvals
            </Link>
            <button
              onClick={() => onOpenInvite("admin")}
              className="px-4 py-3 rounded-2xl text-sm font-semibold"
              style={{
                background: "var(--spark-lime)",
                color: "var(--spark-on-accent)",
              }}
            >
              + Invite admin
            </button>
            <button
              onClick={() => onOpenInvite("client")}
              className="px-4 py-3 rounded-2xl text-sm font-semibold transition"
              style={{
                background: "transparent",
                color: "var(--spark-sky)",
                border: "1px solid rgba(95,184,239,0.4)",
              }}
            >
              + Invite client
            </button>
            <button
              onClick={() => onOpenInvite("ambassador")}
              className="px-4 py-3 rounded-2xl text-sm font-semibold transition"
              style={{
                background: "transparent",
                color: "var(--spark-purple)",
                border: "1px solid rgba(160,139,217,0.4)",
              }}
            >
              + Invite ambassador
            </button>
          </div>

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
                      className="rounded-xl px-3 py-1.5 text-xs font-medium"
                      style={{
                        background: "var(--spark-bg)",
                        border: "1px solid var(--spark-border)",
                        color: "var(--spark-text)",
                      }}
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
                    className="rounded-xl px-3.5 py-2 text-sm font-medium min-w-[240px]"
                    style={{
                      background: "var(--spark-bg)",
                      border: "1px solid var(--spark-border)",
                      color: "var(--spark-text)",
                    }}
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
              className="rounded-xl text-sm w-full"
              style={{
                padding: "0.55rem 0.9rem",
                background: "var(--spark-bg)",
                border: "1px solid var(--spark-border)",
                color: "var(--spark-text)",
                outline: "none",
                resize: "vertical",
                minHeight: 96,
                opacity: recapEmailsInFlight ? 0.6 : 1,
              }}
            />
            <div className="flex flex-wrap items-center gap-3 mt-3">
              <button
                onClick={handleSaveRecapEmails}
                disabled={recapEmailsInFlight || !recapDirty}
                className="px-4 py-2.5 rounded-xl text-sm font-semibold"
                style={{
                  background: "var(--spark-lime)",
                  color: "var(--spark-on-accent)",
                  opacity: recapEmailsInFlight || !recapDirty ? 0.5 : 1,
                }}
              >
                Save recipients
              </button>
              {recapEmailsInFlight && (
                <span
                  className="mono text-[10px]"
                  style={{
                    letterSpacing: "0.14em",
                    color: "var(--spark-muted, rgba(var(--spark-ink-rgb),0.5))",
                  }}
                >
                  SAVING…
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
              {/* On/off switch — spark-themed, lime when enabled. */}
              <button
                type="button"
                role="switch"
                aria-checked={reportEnabled}
                aria-label="Toggle monthly client report"
                disabled={reportEnabledInFlight}
                onClick={() => handleToggleReport(!reportEnabled)}
                className="rounded-full shrink-0"
                style={{
                  position: "relative",
                  width: 46,
                  height: 26,
                  padding: 0,
                  border: "1px solid var(--spark-border)",
                  background: reportEnabled
                    ? "var(--spark-lime)"
                    : "var(--spark-surface-2)",
                  boxShadow: reportEnabled
                    ? "0 0 14px rgba(var(--spark-accent-rgb),0.35)"
                    : "none",
                  cursor: reportEnabledInFlight ? "default" : "pointer",
                  opacity: reportEnabledInFlight ? 0.6 : 1,
                  transition: "background 0.15s ease, box-shadow 0.15s ease",
                }}
              >
                <span
                  style={{
                    position: "absolute",
                    top: 2,
                    left: reportEnabled ? 22 : 2,
                    width: 20,
                    height: 20,
                    borderRadius: "9999px",
                    background: reportEnabled
                      ? "var(--spark-on-accent, #ffffff)"
                      : "var(--spark-text)",
                    transition: "left 0.15s ease",
                  }}
                />
              </button>
            </div>

            {/* No-recipients hint — the report has nowhere to go until at least
                one recap recipient is set above. */}
            {!hasRecapRecipients && (
              <p
                className="text-xs mt-3"
                style={{ color: "var(--spark-faint, rgba(var(--spark-ink-rgb),0.38))", lineHeight: 1.5 }}
              >
                Add at least one recap recipient above first — the report has
                nowhere to send otherwise.
              </p>
            )}

            <div className="flex flex-wrap items-center gap-3 mt-3">
              <button
                onClick={handleSendTestReport}
                disabled={testReportInFlight}
                className="px-4 py-2.5 rounded-xl text-sm font-semibold"
                style={{
                  background: "transparent",
                  color: "var(--spark-text)",
                  border: "1px solid var(--spark-border)",
                  cursor: testReportInFlight ? "default" : "pointer",
                  opacity: testReportInFlight ? 0.5 : 1,
                }}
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
                  className="mono text-[10px]"
                  style={{
                    letterSpacing: "0.14em",
                    color: "var(--spark-muted, rgba(var(--spark-ink-rgb),0.5))",
                  }}
                >
                  SENDING…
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
                  When on, this client gets a Monday email rollup — this week at
                  a glance, what's coming up, and anything awaiting their
                  approval — sent to the recap recipients above. Quiet weeks are
                  skipped automatically.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={digestEnabled}
                aria-label="Toggle weekly client digest"
                disabled={digestEnabledInFlight}
                onClick={() => handleToggleDigest(!digestEnabled)}
                className="rounded-full shrink-0"
                style={{
                  position: "relative",
                  width: 46,
                  height: 26,
                  padding: 0,
                  border: "1px solid var(--spark-border)",
                  background: digestEnabled
                    ? "var(--spark-lime)"
                    : "var(--spark-surface-2)",
                  boxShadow: digestEnabled
                    ? "0 0 14px rgba(var(--spark-accent-rgb),0.35)"
                    : "none",
                  cursor: digestEnabledInFlight ? "default" : "pointer",
                  opacity: digestEnabledInFlight ? 0.6 : 1,
                  transition: "background 0.15s ease, box-shadow 0.15s ease",
                }}
              >
                <span
                  style={{
                    position: "absolute",
                    top: 2,
                    left: digestEnabled ? 22 : 2,
                    width: 20,
                    height: 20,
                    borderRadius: "9999px",
                    background: digestEnabled
                      ? "var(--spark-on-accent, #ffffff)"
                      : "var(--spark-text)",
                    transition: "left 0.15s ease",
                  }}
                />
              </button>
            </div>
            {!hasRecapRecipients && (
              <p
                className="text-xs mt-3"
                style={{ color: "var(--spark-faint, rgba(var(--spark-ink-rgb),0.38))", lineHeight: 1.5 }}
              >
                Add at least one recap recipient above first — the digest has
                nowhere to send otherwise.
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
              className="mono text-[10px] mb-1"
              style={{
                letterSpacing: "0.18em",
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
                className="mono text-[10px] mb-1"
                style={{
                  letterSpacing: "0.16em",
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
              3. You can re-invite them later with the same email — they'll
              keep their history.
            </div>
            <div className="flex justify-end gap-2 mt-5">
              <button
                onClick={() => {
                  if (removeBusy) return;
                  setRemoving(null);
                }}
                className="mono text-[11px] px-3"
                style={{
                  letterSpacing: "0.14em",
                  color: "var(--spark-muted, rgba(var(--spark-ink-rgb),0.5))",
                }}
              >
                CANCEL
              </button>
              <button
                onClick={confirmRemove}
                disabled={removeBusy}
                className="px-5 py-2.5 rounded-xl text-sm font-semibold"
                style={{
                  background: "var(--spark-orange)",
                  color: "var(--spark-on-accent)",
                  opacity: removeBusy ? 0.5 : 1,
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
  const [inviteRole, setInviteRole] =
    useState<"admin" | "client" | "ambassador" | null>(null);

  useEffect(() => {
    setActiveTab(resolvePeopleViewTab(searchParams, isStaff));
  }, [searchParams, isStaff]);

  const handleChangeTab = (next: PeopleViewTab) => {
    const resolved: PeopleViewTab =
      next === "leaderboard" && !isStaff ? "people" : next;
    setActiveTab(resolved);
    const updated = new URLSearchParams(searchParams);
    if (
      resolved === "routing" ||
      resolved === "compliance" ||
      resolved === "leaderboard"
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
        <SparkPageHeader
          eyebrow="People · Workspace"
          title="Team"
          action={
            <div className="flex items-center gap-2 flex-wrap">
              <SparkGhostButton onClick={() => handleChangeTab("compliance")}>
                Compliance queue
              </SparkGhostButton>
              <SparkPrimaryButton onClick={() => setInviteRole("admin")}>
                + Invite teammate
              </SparkPrimaryButton>
            </div>
          }
        />
        <Suspense
          fallback={
            <div className="space-y-6">
              <div className="flex flex-wrap items-center gap-2">
                <PeopleTabsSwitcher
                  activeTab={
                    activeTab === "leaderboard"
                      ? ("leaderboard" as unknown as PeopleTab)
                      : activeTab
                  }
                  onChangeTab={handleChangeTab}
                />
                {isStaff ? (
                  <LeaderboardTabButton
                    active={activeTab === "leaderboard"}
                    onClick={() => handleChangeTab("leaderboard")}
                  />
                ) : null}
              </div>
              <div
                className="spark-card p-8 text-center text-sm"
                style={{ color: "var(--spark-muted, rgba(var(--spark-ink-rgb),0.5))" }}
              >
                Loading roster…
              </div>
            </div>
          }
        >
          <Inner
            activeTab={activeTab}
            isStaff={isStaff}
            onChangeTab={handleChangeTab}
            onOpenInvite={setInviteRole}
          />
        </Suspense>
      </div>
      {inviteRole && (
        <Suspense fallback={null}>
          <InviteUserModal role={inviteRole} onClose={() => setInviteRole(null)} />
        </Suspense>
      )}
    </Layout>
  );
}
