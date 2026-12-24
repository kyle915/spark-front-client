import {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useLazyLoadQuery } from "react-relay/hooks";
import { fetchQuery } from "relay-runtime";
import environment from "@/api/relay/environment";
import { AmbassadorsListQuery } from "@/api/queries/AmbassadorsListQuery";
import type { AmbassadorsListQuery as AmbassadorsListQueryType } from "@api/queries/__generated__/AmbassadorsListQuery.graphql";
import {
  AMBASSADOR_ROSTER_PAGE_SIZE,
  ambassadorHasMore,
  ambassadorEndCursor,
} from "./inviteBaRoster";
import { StaffingSuggestionsQuery } from "@/api/queries/StaffingSuggestionsQuery";
import type { StaffingSuggestionsQuery as StaffingSuggestionsQueryType } from "@api/queries/__generated__/StaffingSuggestionsQuery.graphql";
import { SmartBaMatchesQuery } from "@/api/queries/SmartBaMatchesQuery";
import type { SmartBaMatchesQuery as SmartBaMatchesQueryType } from "@api/queries/__generated__/SmartBaMatchesQuery.graphql";
import SmartBaMatchList, {
  type SmartBaMatchRow,
} from "@/components/staffing/SmartBaMatchList";
import {
  resolveCandidateConflict,
  type CandidateConflictInput,
} from "@/components/staffing/conflictHelpers";
import { ambassadorKey, ambassadorKeys } from "@/components/staffing/ambassadorKey";
import ConflictBadge from "@/components/staffing/ConflictBadge";
import DoubleBookConfirm from "@/components/staffing/DoubleBookConfirm";
import { useAssignToShift } from "@/components/staffing/useAssignToShift";
import { useOnOtherShiftsThatDay, useOnThisShift } from "@/components/staffing/useShiftMarks";
import { useAuthStore } from "@/store/authStore";
import SparkOverlay from "@/shared/SparkOverlay";
import RetryOnFailure from "@/shared/RetryOnFailure";

/**
 * Admin modal that lists active BAs and books them on a specific Event
 * right away (see useAssignToShift).
 *
 * BAs already on the shift are marked, not hidden. The window reads the
 * shift's own roster for that, so every page that opens it gets the marks.
 */

type Props = {
  /** Event ID (Relay base64) the BA is being assigned to. */
  eventId: string;
  /** Optional: ids of ambassadors the page already knows are on the shift,
   *  so they are marked before the window has read the roster. */
  alreadyInvitedAmbassadorIds?: string[];
  /** Event date in ISO format, for the "Other shift that day" mark.
   *  Optional; without it nobody gets that mark. */
  eventDate?: string | null;
  /** Event address — used as a coarse string-match signal when
   *  ranking BAs ("BA whose address contains the event state goes
   *  higher"). Optional. */
  eventAddress?: string | null;
  onClose: () => void;
  /** Told after `onClose` when people were booked, so the page can read its
   *  rows again. The window closes by itself once everybody ticked is on the
   *  shift, and stays while somebody still is not. */
  onInvited?: () => void;
};

type Row = {
  id: string;
  /** The id in the one form ids are compared in. */
  key: string;
  uuid: string;
  name: string;
  email: string;
  address: string;
  alreadyInvited: boolean;
  // Computed signals for smart-ranking. The Inner component fills
  // these on each render so they react to favorites / conflict-query
  // changes without reshuffling the source list.
  isFavorited: boolean;
  // Locality match score — higher is closer (cheap proxy until we
  // have lat/lng on both sides). 2 = state code match, 1 = city
  // substring match, 0 = neither.
  localityScore: number;
};

type Suggestion =
  StaffingSuggestionsQueryType["response"]["staffingSuggestions"][number];

/**
 * "Suggested for this gig" — the server-ranked shortlist that sits at
 * the TOP of the modal, above the browse-all list. The backend scores
 * + orders the BAs (best fit first); we render the order we get and
 * surface each suggestion's `reasons` as chips.
 *
 * Clicking a row ticks that BA, the same as in the list below, and the one
 * Assign button books everybody ticked in either list. Rows already on the
 * shift (before, or just now) are disabled + labelled "✓ On shift" — the
 * `done` set is the union the parent already tracks, so a BA assigned from
 * the list below also flips here and vice-versa.
 *
 * Loads behind its own Suspense boundary so the main BA list paints
 * first; when the server returns no suggestions this renders nothing
 * and the browse-all list stands alone. A failed lookup says so and can be
 * tried again; the browse-all list works meanwhile.
 *
 * Asked again each time the window opens, and nothing older is shown
 * meanwhile: the ranking leaves out whoever is on the shift by then, and
 * rows that move under a finger get the wrong person ticked.
 */
type SuggestionsProps = {
  eventId: string;
  done: ReadonlySet<string>;
  pendingIds: ReadonlySet<string>;
  onThatDay: ReadonlySet<string>;
  ticked: ReadonlySet<string>;
  onToggle: (baId: string, name: string) => void;
  onConflictsLoaded?: (map: Map<string, CandidateConflictInput>) => void;
  /** What is typed in the search box, lower case. */
  searching: string;
};

/** How many best matches show at first: the full list is below them. */
const FIRST_MATCHES = 5;

const SuggestionsInner: React.FC<SuggestionsProps & { attempt: number }> = ({
  eventId,
  done,
  pendingIds,
  onThatDay,
  ticked,
  onToggle,
  onConflictsLoaded,
  searching,
  attempt,
}) => {
  const [showAll, setShowAll] = useState(false);
  const smartData = useLazyLoadQuery<SmartBaMatchesQueryType>(
    SmartBaMatchesQuery,
    { eventId, limit: 20 },
    { fetchPolicy: "network-only", fetchKey: attempt },
  );

  const smartMatches = useMemo(
    () => (smartData?.smartBaMatches ?? []).filter(Boolean),
    [smartData],
  );

  useEffect(() => {
    if (!onConflictsLoaded) return;
    const map = new Map<string, CandidateConflictInput>();
    for (const m of smartMatches) {
      if (m.hasTimeConflict || m.hasTravelWarning || m.conflictSummary) {
        map.set(ambassadorKey(m.baId), {
          hasTimeConflict: m.hasTimeConflict,
          hasTravelWarning: m.hasTravelWarning,
          travelBufferMinutes: m.travelBufferMinutes ?? null,
          conflictSummary: m.conflictSummary ?? null,
        });
      }
    }
    onConflictsLoaded(map);
  }, [smartMatches, onConflictsLoaded]);

  const useLegacy = smartMatches.length === 0;
  const legacyData = useLazyLoadQuery<StaffingSuggestionsQueryType>(
    StaffingSuggestionsQuery,
    { eventId, limit: 20 },
    { fetchPolicy: "network-only", fetchKey: attempt },
  );

  const legacySuggestions: Suggestion[] = useMemo(
    () => (legacyData?.staffingSuggestions ?? []).filter(Boolean),
    [legacyData],
  );

  const suggested: SmartBaMatchRow[] = useMemo(() => {
    if (!useLegacy) {
      return smartMatches.map((m) => ({
        baId: m.baId,
        name: m.name,
        score: m.score,
        summaryReason: m.summaryReason ?? "",
        reasons: m.reasons ?? [],
        isFavorited: m.isFavorited,
        isAvailable: m.isAvailable,
        brandCertified: m.brandCertified,
        holdsBrandKit: m.holdsBrandKit,
        heldKitLabel: m.heldKitLabel,
        brandGigs: m.brandGigs,
        reliabilityRate: m.reliabilityRate,
        distanceMiles: m.distanceMiles,
        hasTimeConflict: m.hasTimeConflict,
        hasTravelWarning: m.hasTravelWarning,
        travelBufferMinutes: m.travelBufferMinutes ?? null,
        conflictSummary: m.conflictSummary ?? null,
        isComplianceReady: m.isComplianceReady,
        readinessMissing: m.readinessMissing ?? [],
      }));
    }
    return legacySuggestions.map((s) => ({
      baId: s.baId,
      name: s.name,
      score: s.score,
      summaryReason:
        s.reasons.length > 0 ? s.reasons.slice(0, 2).join(" · ") : "",
      reasons: s.reasons,
      isFavorited: s.isFavorited,
      isAvailable: s.isAvailable,
      brandGigs: s.gigsForBrand,
    }));
  }, [useLegacy, smartMatches, legacySuggestions]);
  // A search looks through all of them: the full list below loads in parts, so
  // somebody in here may not be in it yet.
  const found = useMemo(
    () => (searching ? suggested.filter((r) => r.name.toLowerCase().includes(searching)) : suggested),
    [suggested, searching],
  );
  const displayRows = useMemo(
    () =>
      (showAll || searching ? found : found.slice(0, FIRST_MATCHES)).map((row) => ({
        ...row,
        otherShiftThatDay: onThatDay.has(ambassadorKey(row.baId)),
      })),
    [found, showAll, searching, onThatDay],
  );
  const more = found.length - displayRows.length;

  if (displayRows.length === 0) return null;

  return (
    <div style={{ borderBottom: "1px solid var(--spark-border)" }}>
      <div className="flex items-center justify-between px-5 pt-4 pb-2">
        <p
          className="mono text-xs"
          style={{
            color: "var(--spark-lime)",
          }}
        >
          {useLegacy ? "Suggested for this gig" : "Smart matches"}
        </p>
        <span
          className="mono text-xs"
          style={{
            color: "var(--spark-text-meta)",
          }}
        >
          Tap to select
        </span>
      </div>
      <SmartBaMatchList
        matches={displayRows}
        surface="ops"
        done={done}
        pendingIds={pendingIds}
        selectedIds={ticked}
        onToggle={onToggle}
      />
      {more > 0 ? (
        <button
          type="button"
          onClick={() => setShowAll(true)}
          className="w-full px-5 py-3 bg-transparent border-0 text-left text-sm font-medium underline underline-offset-2 cursor-pointer text-spark-text"
        >
          Show {more} more {more === 1 ? "match" : "matches"}
        </button>
      ) : null}
    </div>
  );
};

const SuggestionsSection: React.FC<SuggestionsProps> = (props) => (
  <RetryOnFailure
    what="Smart matches"
    resetKey={props.eventId}
    className="px-5 py-4 border-b border-spark-border"
  >
    {(attempt) => (
      <Suspense
        fallback={
          <div
            className="px-5 py-4 mono text-xs"
            style={{
              color: "var(--spark-text-meta)",
              borderBottom: "1px solid var(--spark-border)",
            }}
          >
            Finding best matches…
          </div>
        }
      >
        <SuggestionsInner {...props} attempt={attempt} />
      </Suspense>
    )}
  </RetryOnFailure>
);

const Inner: React.FC<{
  eventId: string;
  alreadyInvited: ReadonlySet<string>;
  eventDate: string | null;
  eventAddress: string | null;
  onClose: () => void;
  onInvited?: () => void;
}> = ({
  eventId,
  alreadyInvited,
  eventDate,
  eventAddress,
  onClose,
  onInvited,
}) => {
  const { tenantId } = useAuthStore();
  const [search, setSearch] = useState("");

  // Assigning someone books them right away. There is no "send an offer" option:
  // an offer could only be accepted in the phone app, which is retired.
  const verb = "Assign";
  const verbing = "Assigning";

  // Marks, not gates: both are best-effort and nobody waits for them.
  const [looks, setLooks] = useState(0);
  const onThisShift = useOnThisShift(eventId, looks);
  const onThatDay = useOnOtherShiftsThatDay(eventId, eventDate, tenantId);

  // Pre-extract a state code / city token from the event address so
  // the per-BA locality score can run in O(N) without re-parsing on
  // every row.
  const localityTokens = useMemo(() => {
    const addr = (eventAddress ?? "").toLowerCase();
    if (!addr) return { stateCode: "", city: "" };
    // Crude US-state-code extractor: look for ", XX " or ", XX,"
    // anywhere in the address. Falls back to empty.
    const stateMatch = addr.match(/,\s*([a-z]{2})[\s,]/);
    const stateCode = stateMatch ? stateMatch[1] : "";
    // Crude city extractor: first chunk before the first comma.
    const city = addr.split(",")[0]?.trim() ?? "";
    return { stateCode, city };
  }, [eventAddress]);

  // Track which BAs the admin has ticked, in either list, by the id they are
  // compared in. Click a row (or its checkbox) to toggle; the sticky footer
  // assigns everybody ticked. Ticks stay after that: they stop counting once
  // somebody is on the shift, and whoever is not assigned is still ticked.
  const [ticked, setTicked] = useState<ReadonlyMap<string, { baId: string; name: string }>>(
    () => new Map(),
  );
  const tickedIds = useMemo(() => new Set(ticked.keys()), [ticked]);

  // A page that reads its rows again can take this window down with it, so
  // while somebody is still ticked it is told only when the window closes.
  const pageIsBehind = useRef(false);
  const close = () => {
    onClose();
    if (pageIsBehind.current) onInvited?.();
    pageIsBehind.current = false;
  };
  const onNews = (assignedNow: ReadonlySet<string>) => {
    pageIsBehind.current = true;
    const everybody = [...ticked.keys()].every(
      (key) => assignedNow.has(key) || onThisShift.has(key) || alreadyInvited.has(key),
    );
    if (everybody) close();
    // Whoever got no answer may be on the shift all the same.
    else setLooks((n) => n + 1);
  };
  // Books people and asks before anybody is double-booked.
  const { pending, assigned, busy, overlaps, assign, confirmOverlaps, cancelOverlaps } =
    useAssignToShift(eventId, onNews);

  // BAs already on the shift: what the page passed, the shift's own roster,
  // and anybody assigned since the window opened (from the suggestions strip
  // or the list below). Shared with the suggestions section so its rows flip
  // to "✓ On shift" in lockstep with the list.
  const doneIds = useMemo(
    () => new Set<string>([...alreadyInvited, ...onThisShift, ...assigned]),
    [alreadyInvited, onThisShift, assigned],
  );

  const [smartConflicts, setSmartConflicts] = useState<
    Map<string, CandidateConflictInput>
  >(() => new Map());

  const handleConflictsLoaded = useCallback(
    (map: Map<string, CandidateConflictInput>) => {
      setSmartConflicts(map);
    },
    [],
  );

  const baFilters = useMemo(
    () =>
      tenantId ? { tenantId, isActive: true } : { isActive: true },
    [tenantId],
  );
  const data = useLazyLoadQuery<AmbassadorsListQueryType>(
    AmbassadorsListQuery,
    {
      filters: baFilters,
      first: AMBASSADOR_ROSTER_PAGE_SIZE,
    },
    { fetchPolicy: "store-or-network" },
  );

  const mapNodesToRows = useCallback(
    (
      edges:
        | AmbassadorsListQueryType["response"]["ambassadors"]["edges"]
        | null
        | undefined,
    ): Omit<Row, "alreadyInvited">[] => {
      return (
        edges
          ?.map((e) => e?.node)
          ?.filter((n): n is NonNullable<typeof n> => Boolean(n))
          ?.map((n) => {
            const name =
              [n.user?.firstName, n.user?.lastName]
                .filter(Boolean)
                .join(" ") ||
              n.user?.email ||
              "(unnamed)";
            const id = String(n.id);
            const baAddress = (n.address ?? "").toLowerCase();
            let localityScore = 0;
            if (
              localityTokens.stateCode &&
              baAddress.includes(`, ${localityTokens.stateCode} `)
            ) {
              localityScore = 2;
            } else if (
              localityTokens.city &&
              baAddress.includes(localityTokens.city)
            ) {
              localityScore = 1;
            }
            return {
              id,
              key: ambassadorKey(id),
              uuid: String(n.uuid),
              name,
              email: n.user?.email ?? "",
              address: n.address ?? "",
              isFavorited: Boolean(n.isFavorited),
              localityScore,
            };
          }) ?? []
      );
    },
    [localityTokens],
  );

  const page1Rows = useMemo(
    () => mapNodesToRows(data?.ambassadors?.edges),
    [data, mapNodesToRows],
  );
  const [extraRows, setExtraRows] = useState<
    Omit<Row, "alreadyInvited">[]
  >([]);
  const [endCursor, setEndCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const loadingMoreRef = useRef(false);
  const rosterKey = [
    tenantId ?? "",
    ambassadorEndCursor(data?.ambassadors?.pageInfo),
    String(Boolean(data?.ambassadors?.pageInfo?.hasNextPage)),
  ].join("|");

  useEffect(() => {
    setExtraRows([]);
    setEndCursor(ambassadorEndCursor(data?.ambassadors?.pageInfo));
    setHasMore(ambassadorHasMore(data?.ambassadors?.pageInfo));
    loadingMoreRef.current = false;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- rosterKey
  }, [rosterKey]);

  const loadMore = useCallback(async () => {
    if (!endCursor || loadingMoreRef.current || !hasMore) return;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    try {
      const next = await fetchQuery<AmbassadorsListQueryType>(
        environment,
        AmbassadorsListQuery,
        {
          filters: baFilters,
          first: AMBASSADOR_ROSTER_PAGE_SIZE,
          after: endCursor,
        },
        { fetchPolicy: "network-only" },
      ).toPromise();
      const mapped = mapNodesToRows(next?.ambassadors?.edges);
      setExtraRows((prev) => {
        const seen = new Set(prev.map((r) => r.id));
        return [...prev, ...mapped.filter((r) => !seen.has(r.id))];
      });
      setEndCursor(ambassadorEndCursor(next?.ambassadors?.pageInfo));
      setHasMore(ambassadorHasMore(next?.ambassadors?.pageInfo));
    } finally {
      loadingMoreRef.current = false;
      setLoadingMore(false);
    }
  }, [endCursor, hasMore, baFilters, mapNodesToRows]);

  const rows: Row[] = useMemo(() => {
    const list: Row[] = [...page1Rows, ...extraRows].map((r) => ({
      ...r,
      alreadyInvited: doneIds.has(r.key),
    }));
    // Smart-rank order (highest priority first):
    //   1. Favorites (lime-tier — kyle's go-to BAs)
    //   2. Locality match (state > city > none)
    //   3. Alphabetical (stable fallback)
    // Already-invited BAs sink to the bottom so they don't clutter
    // the top of the list. Conflicts DO NOT sink — we want them
    // visible so the admin can decide; the red chip flags them.
    return [...list].sort((a, b) => {
      if (a.alreadyInvited !== b.alreadyInvited) {
        return a.alreadyInvited ? 1 : -1;
      }
      if (a.isFavorited !== b.isFavorited) {
        return a.isFavorited ? -1 : 1;
      }
      if (a.localityScore !== b.localityScore) {
        return b.localityScore - a.localityScore;
      }
      return a.name.localeCompare(b.name);
    });
  }, [
    page1Rows,
    extraRows,
    doneIds,
  ]);

  const totalAmbassadors =
    data?.ambassadors?.totalCount ?? rows.length;

  const filtered = useMemo(() => {
    const q = search.toLowerCase().trim();
    if (!q) return rows;
    return rows.filter(
      (r) =>
        r.name.toLowerCase().includes(q) ||
        r.email.toLowerCase().includes(q) ||
        r.address.toLowerCase().includes(q),
    );
  }, [rows, search]);

  const selected = [...ticked].filter(([key]) => !doneIds.has(key));

  const toggleSelected = (baId: string, name: string) => {
    const key = ambassadorKey(baId);
    setTicked((prev) => {
      const next = new Map(prev);
      if (!next.delete(key)) next.set(key, { baId, name });
      return next;
    });
  };

  const assignSelected = () =>
    assign(selected.map(([key, who]) => ({ ...who, conflict: smartConflicts.get(key) })));

  return (
    <SparkOverlay
      onClose={close}
      saving={busy}
      size="lg"
      label="Add a Brand Ambassador"
    >
      <div
        className="overflow-hidden"
        style={{ maxHeight: "80vh", display: "flex", flexDirection: "column" }}
      >
        <div
          className="p-5"
          style={{ borderBottom: "1px solid var(--spark-border)" }}
        >
          <h2 className="display text-xl font-bold">Who do you want on this shift?</h2>
          <p
            className="mono text-xs mt-1"
            style={{
              color: "var(--spark-text-meta)",
            }}
          >
            Add a brand ambassador
          </p>

          <p className="text-sm mt-1" style={{ color: "var(--spark-text-meta)" }}>
            They are booked as soon as you assign them.
          </p>

          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, email, or market…"
            autoFocus
            className="w-full mt-3 rounded-xl text-sm"
            style={{
              padding: "0.6rem 0.85rem",
              background: "var(--spark-bg)",
              border: "1px solid var(--spark-border)",
              color: "var(--spark-text)",
              outline: "none",
            }}
          />
        </div>

        <div className="overflow-y-auto" style={{ flex: 1 }}>
          {/* Server-ranked shortlist for THIS event, pinned at the top.
              Tapping a row ticks that BA the same way the
              list below does. Renders nothing when the server has no
              suggestions, leaving the browse-all list as the whole modal. */}
          <SuggestionsSection
            eventId={eventId}
            done={doneIds}
            pendingIds={pending}
            onThatDay={onThatDay}
            ticked={tickedIds}
            onToggle={toggleSelected}
            onConflictsLoaded={handleConflictsLoaded}
            searching={search.toLowerCase().trim()}
          />
          {filtered.length === 0 && (
            <p
              className="p-6 text-center text-sm"
              style={{ color: "var(--spark-text-meta)" }}
            >
              {hasMore
                ? `No match among the ${rows.length} loaded so far. Load more to look further.`
                : "No active BAs match."}
            </p>
          )}
          {filtered.map((row) => {
            const checked = ticked.has(row.key) && !row.alreadyInvited;
            const sending = pending.has(row.key);
            const rowConflict = resolveCandidateConflict({
              ...smartConflicts.get(row.key),
              otherShiftThatDay: onThatDay.has(row.key),
            });
            // Tap anywhere on the row toggles selection — easier on
            // mobile than aiming for the checkbox.
            const onRowClick = () => {
              if (row.alreadyInvited || sending) return;
              toggleSelected(row.id, row.name);
            };
            return (
              <div
                key={row.id}
                onClick={onRowClick}
                className="flex items-center gap-3 px-5 py-3"
                style={{
                  borderBottom: "1px solid var(--spark-border)",
                  cursor: row.alreadyInvited || sending ? "default" : "pointer",
                  background: checked
                    ? "rgba(var(--spark-accent-rgb),0.06)"
                    : "transparent",
                }}
              >
                <input
                  type="checkbox"
                  aria-label={row.name}
                  checked={checked}
                  onChange={() => toggleSelected(row.id, row.name)}
                  onClick={(e) => e.stopPropagation()}
                  disabled={row.alreadyInvited || sending}
                  className="shrink-0 cursor-pointer"
                  style={{
                    accentColor: "var(--spark-lime)",
                    width: 16,
                    height: 16,
                  }}
                />
                <div
                  className="rounded-md grid place-items-center font-bold shrink-0"
                  style={{
                    width: 32,
                    height: 32,
                    background: "rgba(var(--spark-accent-rgb),0.10)",
                    color: "var(--spark-lime)",
                    fontSize: 12,
                  }}
                >
                  {row.name
                    .split(/\s+/)
                    .filter(Boolean)
                    .map((w) => w[0])
                    .join("")
                    .slice(0, 2)
                    .toUpperCase()}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium flex items-center gap-1.5">
                    {row.isFavorited && (
                      <span
                        style={{
                          color: "var(--spark-lime)",
                          fontSize: 12,
                        }}
                        title="Favorited BA"
                        aria-label="Favorited"
                      >
                        ★
                      </span>
                    )}
                    <span className="min-w-0 break-words">{row.name}</span>
                  </p>
                  <div className="flex items-center gap-2 flex-wrap mt-0.5">
                    <span
                      className="mono text-xs truncate"
                      style={{
                        color: "var(--spark-text-meta)",
                        maxWidth: "100%",
                      }}
                    >
                      {row.email}
                    </span>
                    {row.alreadyInvited ? null : <ConflictBadge conflict={rowConflict} />}
                    {row.localityScore === 2 &&
                      rowConflict.kind === "none" && (
                        <span
                          className="mono text-xs shrink-0"
                          style={{
                            color: "var(--spark-ok-ink)",
                            background: "var(--spark-ok-bg)",
                            border: "1px solid var(--spark-ok-border)",
                            padding: "1px 6px",
                            borderRadius: "var(--spark-radius-control)",
                          }}
                          title="State match — likely closer to the event"
                        >
                          Local
                        </span>
                      )}
                  </div>
                  {rowConflict.kind !== "none" &&
                  rowConflict.summary &&
                  !row.alreadyInvited ? (
                    <p
                      className="text-xs mt-0.5 font-medium"
                      style={{
                        color:
                          rowConflict.kind === "double_booked"
                            ? "var(--spark-danger-ink)"
                            : "var(--spark-warn-badge-ink)",
                      }}
                    >
                      {rowConflict.summary}
                    </p>
                  ) : null}
                </div>
                {row.alreadyInvited && (
                  <span
                    className="mono text-xs"
                    style={{
                      color: "var(--spark-lime)",
                      paddingRight: 4,
                    }}
                  >
                    ✓ On shift
                  </span>
                )}
                {sending && !row.alreadyInvited && (
                  <span
                    className="mono text-xs"
                    style={{
                      color: "var(--spark-text-meta)",
                      paddingRight: 4,
                    }}
                  >
                    Assigning…
                  </span>
                )}
              </div>
            );
          })}
          {hasMore && (
            <div className="p-4 flex justify-center">
              <button
                type="button"
                onClick={() => void loadMore()}
                disabled={loadingMore}
                className="px-4 py-2 rounded-xl text-sm font-semibold disabled:opacity-50"
                style={{
                  background: "rgba(var(--spark-accent-rgb),0.08)",
                  color: "var(--spark-text)",
                  border: "1px solid var(--spark-border)",
                }}
              >
                {loadingMore
                  ? "Loading…"
                  : `Load more · ${rows.length} of ${totalAmbassadors}`}
              </button>
            </div>
          )}
        </div>

        <div
          className="p-4 flex items-center justify-between gap-3"
          style={{ borderTop: "1px solid var(--spark-border)" }}
        >
          {/* Left side: live count of what'll get sent. Hidden when
              nothing's ticked so the empty modal doesn't shout at you. */}
          <span
            className="mono text-xs"
            style={{
              color:
                selected.length > 0
                  ? "var(--spark-lime)"
                  : "rgba(var(--spark-ink-rgb),0.35)",
            }}
          >
            {selected.length === 0
              ? "Tap rows to select"
              : `${selected.length} selected`}
          </span>
          <div className="flex items-center gap-2">
            <button
              onClick={close}
              disabled={busy}
              className="px-4 py-2 rounded-xl text-sm font-semibold disabled:opacity-50"
              style={{
                background: "transparent",
                color: "var(--spark-text)",
                border: "1px solid var(--spark-border)",
              }}
            >
              {busy ? "Wait…" : "Done"}
            </button>
            <button
              onClick={assignSelected}
              disabled={busy || selected.length === 0}
              className="px-4 py-2 rounded-xl text-sm font-semibold disabled:opacity-40"
              style={{
                background: "var(--spark-lime)",
                color: "var(--spark-on-accent)",
                boxShadow:
                  selected.length > 0
                    ? "0 0 16px rgba(var(--spark-accent-rgb),0.35)"
                    : "none",
              }}
            >
              {busy
                ? `${verbing}…`
                : selected.length === 1
                  ? `${verb} 1 BA`
                  : `${verb} ${selected.length} BAs`}
            </button>
          </div>
        </div>
      </div>

      <DoubleBookConfirm
        targets={overlaps}
        busy={busy}
        onConfirm={confirmOverlaps}
        onCancel={cancelOverlaps}
      />
    </SparkOverlay>
  );
};

export default function InviteBAModal({
  eventId,
  alreadyInvitedAmbassadorIds = [],
  eventDate = null,
  eventAddress = null,
  onClose,
  onInvited,
}: Props) {
  const alreadyInvited = useMemo(
    () => ambassadorKeys(alreadyInvitedAmbassadorIds),
    [alreadyInvitedAmbassadorIds],
  );
  return (
    <Suspense
      fallback={
        <SparkOverlay onClose={onClose} size="md" label="Loading">
          <p style={{ color: "var(--spark-text-meta)" }}>Loading BAs…</p>
        </SparkOverlay>
      }
    >
      <Inner
        eventId={eventId}
        alreadyInvited={alreadyInvited}
        eventDate={eventDate}
        eventAddress={eventAddress}
        onClose={onClose}
        onInvited={onInvited}
      />
    </Suspense>
  );
}
