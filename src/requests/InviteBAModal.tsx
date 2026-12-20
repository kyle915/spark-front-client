import {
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
import { AmbassadorsListQuery } from "@/api/queries/AmbassadorsListQuery";
import type { AmbassadorsListQuery as AmbassadorsListQueryType } from "@api/queries/__generated__/AmbassadorsListQuery.graphql";
import {
  AMBASSADOR_ROSTER_PAGE_SIZE,
  ambassadorHasMore,
  ambassadorEndCursor,
} from "./inviteBaRoster";
import { AmbassadorsBookedOnDateQuery } from "@/api/queries/AmbassadorsBookedOnDateQuery";
import type { AmbassadorsBookedOnDateQuery as AmbassadorsBookedOnDateQueryType } from "@api/queries/__generated__/AmbassadorsBookedOnDateQuery.graphql";
import { StaffingSuggestionsQuery } from "@/api/queries/StaffingSuggestionsQuery";
import type { StaffingSuggestionsQuery as StaffingSuggestionsQueryType } from "@api/queries/__generated__/StaffingSuggestionsQuery.graphql";
import { SmartBaMatchesQuery } from "@/api/queries/SmartBaMatchesQuery";
import type { SmartBaMatchesQuery as SmartBaMatchesQueryType } from "@api/queries/__generated__/SmartBaMatchesQuery.graphql";
import SmartBaMatchList, {
  type SmartBaMatchRow,
} from "@/components/staffing/SmartBaMatchList";
import {
  isDoubleBookingConflictMessage,
  resolveCandidateConflict,
  stripForceOverlapHint,
  type CandidateConflictInput,
} from "@/components/staffing/conflictHelpers";
import { InviteAmbassadorToShiftMutation } from "@/api/mutations/InviteAmbassadorToShiftMutation";
import type { InviteAmbassadorToShiftMutation as InviteAmbassadorToShiftMutationType } from "@api/mutations/__generated__/InviteAmbassadorToShiftMutation.graphql";
import { useAuthStore } from "@/store/authStore";
import { useAlertStore } from "@/store/alertStore";
import SparkOverlay from "@/shared/SparkOverlay";
import SparkConfirm from "@/shared/SparkConfirm";

/**
 * Admin modal that lists active BAs and lets the admin invite one
 * to a specific Event. The mutation creates an AmbassadorEvent
 * (is_approved=False) which fires the existing post_save signal —
 * "New shift offered" push lands on the BA's phone in seconds.
 *
 * Filters out BAs already invited (parent passes the existing
 * AmbassadorEvent uuids), shows their email + market, and the
 * invite button toasts on success.
 */

type Props = {
  /** Event ID (Relay base64) the BA is being invited to. */
  eventId: string;
  /** Optional: ambassador ids (Relay base64) already invited so we
   *  can render them as "Invited" and disable the button. */
  alreadyInvitedAmbassadorIds?: string[];
  /** Event date in ISO format — drives the "already on another shift
   *  that day" conflict-detection chip. Optional; if absent the modal
   *  skips the conflict query. */
  eventDate?: string | null;
  /** Event address — used as a coarse string-match signal when
   *  ranking BAs ("BA whose address contains the event state goes
   *  higher"). Optional. */
  eventAddress?: string | null;
  onClose: () => void;
  /** Optional callback after a successful invite — parent can re-
   *  fetch its events/recaps prefetch chain to pick up the new row. */
  onInvited?: (ambassadorEventUuid: string) => void;
};

type Row = {
  id: string;
  uuid: string;
  name: string;
  email: string;
  address: string;
  alreadyInvited: boolean;
  // Computed signals for smart-ranking. The Inner component fills
  // these on each render so they react to favorites / conflict-query
  // changes without reshuffling the source list.
  isFavorited: boolean;
  hasConflict: boolean;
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
 * Clicking a row invites that BA immediately via the SAME single-BA
 * invite path the rest of the modal uses (matched by `baId` →
 * ambassadorId). Rows already on the shift (already-invited or just
 * invited this session) are disabled + labelled "✓ ON SHIFT" — the
 * `done` set is the union the parent already tracks, so a BA invited
 * from the list below also flips here and vice-versa.
 *
 * Loads behind its own Suspense boundary so the main BA list paints
 * first; when the server returns no suggestions this renders nothing
 * and the browse-all list stands alone.
 */
const SuggestionsInner: React.FC<{
  eventId: string;
  done: Set<string>;
  pendingIds: Set<string>;
  onInvite: (baId: string, name: string, row?: SmartBaMatchRow) => void;
  onConflictsLoaded?: (map: Map<string, CandidateConflictInput>) => void;
  verb: string;
}> = ({ eventId, done, pendingIds, onInvite, onConflictsLoaded, verb }) => {
  const smartData = useLazyLoadQuery<SmartBaMatchesQueryType>(
    SmartBaMatchesQuery,
    { eventId, limit: 20 },
    { fetchPolicy: "store-or-network" },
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
        map.set(String(m.baId), {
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
    { fetchPolicy: "store-or-network" },
  );

  const legacySuggestions: Suggestion[] = useMemo(
    () => (legacyData?.staffingSuggestions ?? []).filter(Boolean),
    [legacyData],
  );

  const displayRows: SmartBaMatchRow[] = useMemo(() => {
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

  if (displayRows.length === 0) return null;

  return (
    <div style={{ borderBottom: "1px solid var(--spark-border)" }}>
      <div className="flex items-center justify-between px-5 pt-4 pb-2">
        <p
          className="mono text-[11px]"
          style={{
            letterSpacing: "0.18em",
            color: "var(--spark-lime)",
          }}
        >
          ✦ {useLegacy ? "SUGGESTED FOR THIS GIG" : "SMART MATCHES"}
        </p>
        <span
          className="mono text-[11px]"
          style={{
            letterSpacing: "0.16em",
            color: "var(--spark-text-meta)",
          }}
        >
          TAP TO {verb.toUpperCase()}
        </span>
      </div>
      <SmartBaMatchList
        matches={displayRows}
        surface="ops"
        done={done}
        pendingIds={pendingIds}
        onSelect={onInvite}
        actionVerb={verb}
      />
    </div>
  );
};

const SuggestionsSection: React.FC<{
  eventId: string;
  done: Set<string>;
  pendingIds: Set<string>;
  onInvite: (baId: string, name: string, row?: SmartBaMatchRow) => void;
  onConflictsLoaded?: (map: Map<string, CandidateConflictInput>) => void;
  verb: string;
}> = (props) => (
  <Suspense
    fallback={
      <div
        className="px-5 py-4 mono text-[11px]"
        style={{
          letterSpacing: "0.18em",
          color: "var(--spark-text-meta)",
          borderBottom: "1px solid var(--spark-border)",
        }}
      >
        ✦ FINDING BEST MATCHES…
      </div>
    }
  >
    <SuggestionsInner {...props} />
  </Suspense>
);

const Inner: React.FC<{
  eventId: string;
  alreadyInvited: Set<string>;
  eventDate: string | null;
  eventAddress: string | null;
  onClose: () => void;
  onInvited?: (ambassadorEventUuid: string) => void;
}> = ({ eventId, alreadyInvited, eventDate, eventAddress, onClose, onInvited }) => {
  const { tenantId } = useAuthStore();
  const showAlert = useAlertStore((s) => s.showAlert);
  const [search, setSearch] = useState("");

  // Assign vs Invite. Assign (directAssign=true) books the BA on the
  // shift IMMEDIATELY (approved AmbassadorEvent → shows on their phone
  // + "You're booked" push). Invite (false) sends an offer they must
  // accept first. Default to Assign — the reliable path Kyle asked for:
  // no more shifts sitting un-accepted / invisible to the BA.
  const [directAssign, setDirectAssign] = useState(true);
  const verb = directAssign ? "Assign" : "Invite";
  const verbing = directAssign ? "Assigning" : "Inviting";
  const verbed = directAssign ? "Assigned" : "Invited";

  // Cross-reference: BAs already booked on the same date (any
  // AmbassadorEvent, approved or pending) → drives the "⚠ already on
  // another shift that day" chip. This is DECORATION, not a gate, so we
  // load it BEST-EFFORT with fetchQuery instead of useLazyLoadQuery: a
  // failure on this query (e.g. a transient backend blip) degrades to "no
  // chips" rather than throwing to the section error boundary and blocking
  // the entire assign list. No date → empty set, no request.
  const [conflictSet, setConflictSet] = useState<Set<string>>(new Set());
  useEffect(() => {
    if (!eventDate) {
      setConflictSet(new Set());
      return;
    }
    let cancelled = false;
    const sub = fetchQuery<AmbassadorsBookedOnDateQueryType>(
      environment,
      AmbassadorsBookedOnDateQuery,
      { onDate: eventDate, tenantId: tenantId ?? null },
      { fetchPolicy: "store-or-network" },
    ).subscribe({
      next: (resp) => {
        if (cancelled) return;
        setConflictSet(
          new Set<string>(
            (resp?.ambassadorsBookedOnDate ?? []).map(String),
          ),
        );
      },
      error: () => {
        // Best-effort: never block BA assignment on the warning chip.
        if (!cancelled) setConflictSet(new Set());
      },
    });
    return () => {
      cancelled = true;
      sub.unsubscribe();
    };
  }, [eventDate, tenantId]);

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
  // Track which BAs the admin has ticked. Click a row (or its
  // checkbox) to toggle. A sticky footer fires the invite mutation
  // for each selected BA in parallel — N invites = N round-trips
  // but each one is fast (one INSERT + one push enqueue) and the
  // typical batch is 2–5 BAs.
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  // Track which selected rows are still in-flight so the row label
  // can show "Sending…" while the global "Invite N" button is busy.
  const [pendingIds, setPendingIds] = useState<Set<string>>(new Set());
  const [optimisticDone, setOptimisticDone] = useState<Set<string>>(new Set());
  const [smartConflicts, setSmartConflicts] = useState<
    Map<string, CandidateConflictInput>
  >(() => new Map());
  const [overlapConfirm, setOverlapConfirm] = useState<{
    targets: Array<{ baId: string; name: string; summary: string | null }>;
  } | null>(null);
  const [confirmingOverlap, setConfirmingOverlap] = useState(false);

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

  const [commitInvite, isInviting] =
    useMutation<InviteAmbassadorToShiftMutationType>(
      InviteAmbassadorToShiftMutation,
    );

  const mapNodesToRows = useCallback(
    (
      edges:
        | AmbassadorsListQueryType["response"]["ambassadors"]["edges"]
        | null
        | undefined,
    ): Omit<Row, "alreadyInvited" | "hasConflict">[] => {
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
    Omit<Row, "alreadyInvited" | "hasConflict">[]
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
      alreadyInvited: alreadyInvited.has(r.id) || optimisticDone.has(r.id),
      hasConflict: conflictSet.has(r.id),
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
    alreadyInvited,
    optimisticDone,
    conflictSet,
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

  const toggleSelected = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  // Fires exactly one invite mutation for a single BA (by Relay
  // ambassador id) against this event. Shared by both the batch "Invite N"
  // footer flow AND the "Suggested for this gig" rows so there's a single
  // code path that touches the InviteAmbassadorToShift mutation.
  const inviteOne = (
    baId: string,
    name: string,
    opts?: { silent?: boolean; forceOverlap?: boolean },
  ): Promise<{ ok: boolean; conflictSummary?: string | null }> => {
    const silent = Boolean(opts?.silent);
    const forceOverlap = Boolean(opts?.forceOverlap);
    setPendingIds((prev) => {
      const next = new Set(prev);
      next.add(baId);
      return next;
    });
    return new Promise<{ ok: boolean; conflictSummary?: string | null }>((resolve) => {
      commitInvite({
        variables: {
          input: {
            ambassadorId: baId,
            eventId,
            approved: directAssign,
            forceOverlap,
          },
        },
        onCompleted: (resp) => {
          const r = resp.inviteAmbassadorToShift;
          let ok = false;
          let conflictSummary: string | null | undefined = undefined;
          if (r?.success) {
            ok = true;
            setOptimisticDone((prev) => {
              const next = new Set(prev);
              next.add(baId);
              return next;
            });
            if (r.ambassadorEventUuid) {
              onInvited?.(String(r.ambassadorEventUuid));
            }
          } else if (
            !forceOverlap &&
            isDoubleBookingConflictMessage(r?.message)
          ) {
            conflictSummary = stripForceOverlapHint(r?.message) || null;
          } else if (!silent) {
            showAlert(r?.message || `Couldn't invite ${name}.`, "error");
          }
          setPendingIds((prev) => {
            const next = new Set(prev);
            next.delete(baId);
            return next;
          });
          resolve({ ok, conflictSummary });
        },
        onError: (err) => {
          if (!silent) showAlert(`${name}: ${err.message}`, "error");
          setPendingIds((prev) => {
            const next = new Set(prev);
            next.delete(baId);
            return next;
          });
          resolve({ ok: false });
        },
      });
    });
  };

  // Fires one invite mutation per selected BA. Sequential rather than
  // Promise.all so we get well-ordered toasts + can show "X of N"
  // progress in the footer button. Any BA blocked by a cross-tenant time
  // conflict is held for a single double-booking confirmation prompt.
  const inviteSelected = async () => {
    if (selectedIds.size === 0) return;
    const targets = filtered.filter(
      (r) => selectedIds.has(r.id) && !r.alreadyInvited,
    );
    if (targets.length === 0) {
      showAlert("Nothing new to invite — already on the shift.", "info");
      return;
    }
    let okCount = 0;
    let failCount = 0;
    const conflictTargets: Array<{
      baId: string;
      name: string;
      summary: string | null;
    }> = [];
    const succeededIds = new Set<string>();

    for (const row of targets) {
      const smart = smartConflicts.get(row.id);
      if (smart?.hasTimeConflict) {
        conflictTargets.push({
          baId: row.id,
          name: row.name,
          summary: (smart.conflictSummary ?? "").trim() || null,
        });
        continue;
      }
      const res = await inviteOne(row.id, row.name, { silent: true });
      if (res.ok) {
        okCount += 1;
        succeededIds.add(row.id);
      } else if (res.conflictSummary !== undefined) {
        conflictTargets.push({
          baId: row.id,
          name: row.name,
          summary: res.conflictSummary || (smart?.conflictSummary ?? null),
        });
      } else {
        failCount += 1;
      }
    }

    if (okCount > 0) {
      showAlert(
        failCount > 0
          ? `${verbed} ${okCount} BA${okCount === 1 ? "" : "s"} (${failCount} failed).`
          : `${verbed} ${okCount} BA${okCount === 1 ? "" : "s"}.`,
        failCount > 0 ? "warning" : "success",
      );
    } else if (failCount > 0) {
      showAlert(
        `Couldn't ${verb.toLowerCase()} ${failCount} BA${failCount === 1 ? "" : "s"}.`,
        "error",
      );
    }

    if (conflictTargets.length > 0) {
      setSelectedIds((prev) => {
        const next = new Set(prev);
        for (const id of succeededIds) next.delete(id);
        return next;
      });
      setOverlapConfirm({ targets: conflictTargets });
    } else {
      setSelectedIds(new Set());
    }
  };

  // BAs already on the shift — the union the parent passed plus
  // anything invited this session (from either the suggestions strip
  // or the list below). Shared with the suggestions section so its
  // rows flip to "✓ ON SHIFT" in lockstep with the list.
  const doneIds = useMemo(
    () => new Set<string>([...alreadyInvited, ...optimisticDone]),
    [alreadyInvited, optimisticDone],
  );

  // Single-click invite from a suggestion row. Checks known cross-tenant
  // conflicts first and falls back to server conflict detection so ops
  // always gets a clear double-booking confirmation before forceOverlap.
  const inviteFromSuggestion = (
    baId: string,
    name: string,
    row?: SmartBaMatchRow,
  ) => {
    if (doneIds.has(baId) || pendingIds.has(baId)) return;
    if (row?.hasTimeConflict) {
      setOverlapConfirm({
        targets: [
          {
            baId,
            name,
            summary: (row.conflictSummary ?? "").trim() || null,
          },
        ],
      });
      return;
    }
    void inviteOne(baId, name).then((res) => {
      if (res.ok) {
        showAlert(`${verbed} ${name}.`, "success");
      } else if (res.conflictSummary !== undefined) {
        setOverlapConfirm({
          targets: [
            {
              baId,
              name,
              summary:
                res.conflictSummary || (row?.conflictSummary ?? "").trim() || null,
            },
          ],
        });
      }
    });
  };

  const confirmOverlapOverride = async () => {
    if (!overlapConfirm || confirmingOverlap) return;
    setConfirmingOverlap(true);
    let okCount = 0;
    let failCount = 0;
    const succeededIds = new Set<string>();
    const targets = overlapConfirm.targets;

    for (const target of targets) {
      const res = await inviteOne(target.baId, target.name, {
        silent: targets.length > 1,
        forceOverlap: true,
      });
      if (res.ok) {
        okCount += 1;
        succeededIds.add(target.baId);
      } else {
        failCount += 1;
      }
    }

    setConfirmingOverlap(false);
    setOverlapConfirm(null);
    if (succeededIds.size > 0) {
      setSelectedIds((prev) => {
        const next = new Set(prev);
        for (const id of succeededIds) next.delete(id);
        return next;
      });
    }
    if (okCount > 0) {
      const label =
        targets.length === 1
          ? `${verbed} ${targets[0].name} (double-booked).`
          : failCount > 0
            ? `${verbed} ${okCount} BA${okCount === 1 ? "" : "s"} (${failCount} failed).`
            : `${verbed} ${okCount} BA${okCount === 1 ? "" : "s"} (double-booked).`;
      showAlert(label, failCount > 0 ? "warning" : "success");
    } else if (targets.length > 1 && failCount > 0) {
      showAlert(
        `Couldn't ${verb.toLowerCase()} ${failCount} BA${failCount === 1 ? "" : "s"}.`,
        "error",
      );
    }
  };

  return (
    <SparkOverlay
      onClose={onClose}
      saving={pendingIds.size > 0 || isInviting}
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
          <p
            className="mono text-[11px] mb-1"
            style={{
              letterSpacing: "0.18em",
              color: "var(--spark-text-meta)",
            }}
          >
            ADD A BRAND AMBASSADOR
          </p>
          <h2 className="display text-xl font-bold">Who do you want on this shift?</h2>

          {/* Assign now (book instantly) vs Send invite (offer to accept).
              Default is Assign — the reliable path so shifts don't sit
              un-accepted and invisible to the BA. */}
          <div
            className="flex items-center gap-1 mt-3 p-1 rounded-xl"
            style={{
              background: "var(--spark-bg)",
              border: "1px solid var(--spark-border)",
            }}
          >
            {([
              { key: true, label: "Assign now", hint: "Books them instantly" },
              { key: false, label: "Send invite", hint: "They accept first" },
            ] as const).map((opt) => {
              const active = directAssign === opt.key;
              return (
                <button
                  key={String(opt.key)}
                  type="button"
                  onClick={() => setDirectAssign(opt.key)}
                  className="flex-1 rounded-lg text-center"
                  style={{
                    padding: "0.5rem 0.4rem",
                    background: active ? "var(--spark-selected-bg)" : "transparent",
                    color: active ? "var(--spark-selected-ink)" : "var(--spark-text)",
                  }}
                >
                  <span className="block text-sm font-semibold">{opt.label}</span>
                  <span
                    className="block mono text-[11px] mt-0.5"
                    style={{
                      letterSpacing: "0.1em",
                      color: active
                        ? "rgba(var(--spark-bg-rgb),0.7)"
                        : "rgba(var(--spark-ink-rgb),0.4)",
                    }}
                  >
                    {opt.hint.toUpperCase()}
                  </span>
                </button>
              );
            })}
          </div>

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
              Tapping a row invites that BA via the same invite path the
              list below uses. Renders nothing when the server has no
              suggestions, leaving the browse-all list as the whole modal. */}
          <SuggestionsSection
            eventId={eventId}
            done={doneIds}
            pendingIds={pendingIds}
            onInvite={inviteFromSuggestion}
            onConflictsLoaded={handleConflictsLoaded}
            verb={verb}
          />
          {filtered.length === 0 && (
            <p
              className="p-6 text-center text-sm"
              style={{ color: "var(--spark-text-meta)" }}
            >
              No active BAs match.
            </p>
          )}
          {filtered.map((row) => {
            const checked = selectedIds.has(row.id);
            const busy = pendingIds.has(row.id);
            const smartConflict = smartConflicts.get(row.id);
            const rowConflict = resolveCandidateConflict(
              smartConflict ?? { hasTimeConflict: row.hasConflict },
            );
            // Tap anywhere on the row toggles selection — easier on
            // mobile than aiming for the checkbox.
            const onRowClick = () => {
              if (row.alreadyInvited || busy) return;
              toggleSelected(row.id);
            };
            return (
              <div
                key={row.id}
                onClick={onRowClick}
                className="flex items-center gap-3 px-5 py-3"
                style={{
                  borderBottom: "1px solid var(--spark-border)",
                  cursor: row.alreadyInvited || busy ? "default" : "pointer",
                  background: checked
                    ? "rgba(var(--spark-accent-rgb),0.06)"
                    : "transparent",
                }}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => toggleSelected(row.id)}
                  onClick={(e) => e.stopPropagation()}
                  disabled={row.alreadyInvited || busy}
                  className="shrink-0 cursor-pointer"
                  style={{
                    accentColor: "var(--spark-lime)",
                    width: 16,
                    height: 16,
                  }}
                />
                <div
                  className="rounded-full grid place-items-center font-bold shrink-0"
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
                  <p className="text-sm font-medium truncate flex items-center gap-1.5">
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
                    <span className="truncate">{row.name}</span>
                  </p>
                  <div className="flex items-center gap-2 flex-wrap mt-0.5">
                    <span
                      className="mono text-[11px] truncate"
                      style={{
                        letterSpacing: "0.14em",
                        color: "var(--spark-text-meta)",
                        maxWidth: "100%",
                      }}
                    >
                      {row.email}
                    </span>
                    {rowConflict.kind === "double_booked" && !row.alreadyInvited && (
                      <span
                        className="mono text-[11px] font-semibold shrink-0"
                        style={{
                          letterSpacing: "0.06em",
                          color: "var(--spark-danger-ink)",
                          background: "var(--spark-danger-bg)",
                          border: "1px solid var(--spark-danger-border)",
                          padding: "1px 7px",
                          borderRadius: 999,
                        }}
                        title={
                          rowConflict.summary ||
                          "This BA is already booked on an overlapping shift."
                        }
                      >
                        {rowConflict.badgeLabel}
                      </span>
                    )}
                    {rowConflict.kind === "tight_travel" && !row.alreadyInvited && (
                      <span
                        className="mono text-[11px] font-semibold shrink-0 tab-num"
                        style={{
                          letterSpacing: "0.06em",
                          color: "var(--spark-warn-badge-ink)",
                          background: "var(--spark-warn-bg)",
                          border: "1px solid var(--spark-warn-border)",
                          padding: "1px 7px",
                          borderRadius: 999,
                        }}
                        title={
                          rowConflict.summary ||
                          "Tight travel window between shifts."
                        }
                      >
                        {rowConflict.badgeLabel}
                      </span>
                    )}
                    {row.localityScore === 2 &&
                      rowConflict.kind === "none" && (
                        <span
                          className="mono text-[11px] shrink-0"
                          style={{
                            letterSpacing: "0.16em",
                            color: "var(--spark-ok-ink)",
                            background: "var(--spark-ok-bg)",
                            border: "1px solid var(--spark-ok-border)",
                            padding: "1px 6px",
                            borderRadius: 999,
                          }}
                          title="State match — likely closer to the event"
                        >
                          LOCAL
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
                    className="mono text-[11px]"
                    style={{
                      letterSpacing: "0.18em",
                      color: "var(--spark-lime)",
                      paddingRight: 4,
                    }}
                  >
                    ✓ ON SHIFT
                  </span>
                )}
                {busy && !row.alreadyInvited && (
                  <span
                    className="mono text-[11px]"
                    style={{
                      letterSpacing: "0.18em",
                      color: "var(--spark-text-meta)",
                      paddingRight: 4,
                    }}
                  >
                    Sending…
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
            className="mono text-[11px]"
            style={{
              letterSpacing: "0.18em",
              color:
                selectedIds.size > 0
                  ? "var(--spark-lime)"
                  : "rgba(var(--spark-ink-rgb),0.35)",
            }}
          >
            {selectedIds.size === 0
              ? "TAP ROWS TO SELECT"
              : `${selectedIds.size} SELECTED`}
          </span>
          <div className="flex items-center gap-2">
            <button
              onClick={onClose}
              disabled={isInviting || pendingIds.size > 0}
              className="px-4 py-2 rounded-xl text-sm font-semibold disabled:opacity-50"
              style={{
                background: "transparent",
                color: "var(--spark-text)",
                border: "1px solid var(--spark-border)",
              }}
            >
              {isInviting ? "Wait…" : "Done"}
            </button>
            <button
              onClick={inviteSelected}
              disabled={isInviting || selectedIds.size === 0}
              className="px-4 py-2 rounded-xl text-sm font-semibold disabled:opacity-40"
              style={{
                background: "var(--spark-lime)",
                color: "var(--spark-on-accent)",
                boxShadow:
                  selectedIds.size > 0
                    ? "0 0 16px rgba(var(--spark-accent-rgb),0.35)"
                    : "none",
              }}
            >
              {isInviting
                ? `${verbing} ${pendingIds.size}…`
                : selectedIds.size === 1
                  ? `${verb} 1 BA`
                  : `${verb} ${selectedIds.size} BAs`}
            </button>
          </div>
        </div>
      </div>

      {overlapConfirm ? (
        <SparkConfirm
          kicker="Double-booking conflict"
          title={
            overlapConfirm.targets.length === 1
              ? `Double-book ${overlapConfirm.targets[0].name}?`
              : `Double-book ${overlapConfirm.targets.length} ambassadors?`
          }
          body={
            <div className="space-y-2.5">
              <p className="m-0">
                {overlapConfirm.targets.length === 1
                  ? `${overlapConfirm.targets[0].name} already has an overlapping shift scheduled.`
                  : "These ambassadors already have overlapping shifts scheduled."}
              </p>
              <div
                className="rounded-xl p-3 space-y-1.5"
                style={{
                  background: "var(--spark-danger-bg)",
                  border: "1px solid var(--spark-danger-border)",
                }}
              >
                {overlapConfirm.targets.map((t) => (
                  <div key={t.baId} className="text-xs">
                    <span
                      className="font-semibold"
                      style={{ color: "var(--spark-text)" }}
                    >
                      {t.name}
                    </span>
                    {t.summary ? (
                      <p
                        className="m-0 mt-0.5"
                        style={{ color: "var(--spark-danger-ink)" }}
                      >
                        {t.summary}
                      </p>
                    ) : null}
                  </div>
                ))}
              </div>
              <p
                className="m-0 text-xs"
                style={{ color: "var(--spark-text-meta)" }}
              >
                Confirm to override the conflict guard and double-book this shift.
              </p>
            </div>
          }
          confirmLabel={
            directAssign
              ? "Assign anyway (double-book)"
              : "Invite anyway (double-book)"
          }
          cancelLabel="Cancel"
          busy={confirmingOverlap}
          onConfirm={() => void confirmOverlapOverride()}
          onCancel={() => setOverlapConfirm(null)}
        />
      ) : null}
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
    () => new Set(alreadyInvitedAmbassadorIds.map(String)),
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
