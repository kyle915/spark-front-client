/**
 * Smart-staffing panel for /request/view — sits alongside the per-
 * event Roster panel.
 *
 * Two parts:
 *   1. A fill-status header — "Confirmed M / Needed N" with a small
 *      progress bar. When the backend can't say how many BAs are
 *      needed (`needed` is null) we fall back to a plain
 *      "Assigned N · Confirmed M" line and hide the bar.
 *   2. A server-ranked suggestion list (nearest + best-rated +
 *      available first). Each row is selectable; rows that are
 *      already on the shift are disabled and labelled.
 *      "Assign selected (N)" books them right away, the same way the
 *      Assign window does, and asks before double-booking anybody.
 *
 * If the snapshot can't be read the panel says so: a shift nobody could
 * look up is not a shift with nobody on it.
 *
 * Loads lazily behind a Suspense boundary so the Request View paints
 * first — same pattern as EventRosterPanel.
 */

import React, { lazy, Suspense, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useLazyLoadQuery } from "react-relay/hooks";
import { EventStaffingQuery } from "@/api/queries/EventStaffingQuery";
import type { EventStaffingQuery as EventStaffingQueryType } from "@api/queries/__generated__/EventStaffingQuery.graphql";
import { ambassadorKey } from "@/components/staffing/ambassadorKey";
import ConflictBadge from "@/components/staffing/ConflictBadge";
import { resolveCandidateConflict } from "@/components/staffing/conflictHelpers";
import { useAssignToShift } from "@/components/staffing/useAssignToShift";
import { useOnAnyShiftThatDay } from "@/components/staffing/useShiftMarks";
import RetryOnFailure, { DidNotLoad } from "@/shared/RetryOnFailure";
import { useAuthStore } from "@/store/authStore";

const DoubleBookConfirm = lazy(() => import("@/components/staffing/DoubleBookConfirm"));

// Ask for a generous-but-bounded set of suggestions. The server
// ranks them; we just render the order it returns.
const SUGGESTION_LIMIT = 25;

type Suggestion = NonNullable<
  EventStaffingQueryType["response"]["eventStaffing"]
>["suggestions"][number];

const initials = (name: string): string =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase() || "BA";

type PanelProps = {
  eventId: string;
  eventLabel: string;
  /** For the "Other shift that day" mark. */
  eventDate: string | null;
  /** A change here reads the shift again. */
  refreshKey: number;
  /** Told once people are booked, so the roster beside it is read again too. */
  onAssigned: () => void;
};

const Inner: React.FC<PanelProps & { what: string; attempt: number }> = ({
  eventId,
  eventLabel,
  eventDate,
  refreshKey,
  onAssigned,
  what,
  attempt,
}) => {
  const tenantId = useAuthStore((s) => s.tenantId);
  // "Try again" after an answer without a shift. That empty answer is what
  // Relay has on file, so only this one read waits for the server; any other
  // refresh keeps the panel on screen while the new counts come in.
  const [again, setAgain] = useState({ count: 0, at: -1 });
  const data = useLazyLoadQuery<EventStaffingQueryType>(
    EventStaffingQuery,
    { eventId, limit: SUGGESTION_LIMIT },
    {
      fetchPolicy: again.at === refreshKey ? "network-only" : "store-and-network",
      fetchKey: `${refreshKey}|${attempt}|${again.count}`,
    },
  );
  const staffing = data.eventStaffing;

  const onThatDay = useOnAnyShiftThatDay(eventDate, tenantId);
  const { pending, assigned, busy, overlaps, assign, confirmOverlaps, cancelOverlaps } =
    useAssignToShift(eventId, onAssigned);
  const [ticked, setTicked] = useState<ReadonlySet<string>>(() => new Set());

  // Suggestions arrive pre-ranked from the server. We don't reorder —
  // we only mark which rows are still selectable. The server leaves out
  // whoever is on the shift, so people assigned here keep their place
  // instead of vanishing as the counts go up.
  const [kept, setKept] = useState<ReadonlyArray<{ row: Suggestion; at: number }>>([]);
  const suggestions: Suggestion[] = useMemo(() => {
    const list = (staffing?.suggestions ?? []).filter(Boolean);
    const listed = new Set(list.map((s) => ambassadorKey(s.id)));
    for (const { row, at } of [...kept].sort((a, b) => a.at - b.at)) {
      const key = ambassadorKey(row.id);
      if (listed.has(key) || !assigned.has(key)) continue;
      listed.add(key);
      list.splice(at, 0, row);
    }
    return list;
  }, [staffing, kept, assigned]);

  const isOnShift = (s: Suggestion) =>
    s.alreadyInvited || s.alreadyAssigned || assigned.has(ambassadorKey(s.id));
  const selected = suggestions.filter((s) => ticked.has(s.id) && !isOnShift(s));

  const toggleSelected = (id: string) => {
    setTicked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  // Anybody held back for the double-booking question stays ticked.
  const assignSelected = async () => {
    setKept((prev) => [
      ...prev,
      ...selected.map((row) => ({ row, at: suggestions.indexOf(row) })),
    ]);
    const { asking } = await assign(selected.map((s) => ({ baId: s.id, name: s.name })));
    if (!asking) setTicked(new Set());
  };

  if (!staffing) {
    return (
      <DidNotLoad
        what={what}
        onRetry={() => setAgain((prev) => ({ count: prev.count + 1, at: refreshKey }))}
        className="spark-card p-5"
      />
    );
  }

  // Header copy + progress. When `needed` is null the backend can't
  // tell us a target, so we drop the bar and show the plain
  // assigned/confirmed line.
  const { confirmed } = staffing;
  const needed = staffing.needed ?? null;
  // Prefer the server's fillRate when present; otherwise derive a
  // clamped 0–1 ratio from confirmed / needed for the bar width.
  const ratio = (() => {
    if (needed == null || needed <= 0) return null;
    const raw =
      staffing.fillRate != null ? staffing.fillRate : confirmed / needed;
    return Math.max(0, Math.min(1, raw));
  })();

  const selectedCount = selected.length;

  return (
    <div className="spark-card p-5">
      <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
        <p
          className="mono text-xs"
          style={{
            color: "var(--spark-lime)",
          }}
        >
          Smart staffing · {eventLabel}
        </p>
        {needed != null ? (
          <span
            className="mono text-xs"
            style={{
              color:
                ratio != null && ratio >= 1
                  ? "var(--spark-lime)"
                  : "rgba(var(--spark-ink-rgb),0.6)",
            }}
          >
            Confirmed {confirmed} / needed {needed}
          </span>
        ) : (
          <span
            className="mono text-xs"
            style={{
              color: "var(--spark-text-secondary)",
            }}
          >
            Assigned {staffing.assigned} · Confirmed {confirmed}
          </span>
        )}
      </div>

      {/* Progress bar — only when we know the target. */}
      {ratio != null && (
        <div
          className="spark-bar mb-4"
          aria-hidden
        >
          <div
            style={{ width: `${Math.round(ratio * 100)}%`, transition: "width 240ms ease" }}
          />
        </div>
      )}

      {suggestions.length === 0 ? (
        <p
          className="text-xs"
          style={{ color: "var(--spark-text-meta)" }}
        >
          No BA suggestions for this shift right now.
        </p>
      ) : (
        <div>
          {suggestions.map((s) => {
            const key = ambassadorKey(s.id);
            const onShift = isOnShift(s);
            const sending = pending.has(key);
            const locked = onShift || sending;
            const checked = ticked.has(s.id) && !onShift;
            const conflict = resolveCandidateConflict({
              otherShiftThatDay: onThatDay.has(key),
            });
            const onRowClick = () => {
              if (locked) return;
              toggleSelected(s.id);
            };
            return (
              <div
                key={s.id}
                onClick={onRowClick}
                className="flex items-center gap-3 py-2.5"
                style={{
                  borderBottom: "1px solid rgba(var(--spark-ink-rgb),0.04)",
                  cursor: locked ? "default" : "pointer",
                  background: checked ? "rgba(var(--spark-accent-rgb),0.06)" : "transparent",
                  opacity: onShift ? 0.55 : 1,
                }}
              >
                <input
                  type="checkbox"
                  aria-label={s.name}
                  checked={checked}
                  onChange={() => toggleSelected(s.id)}
                  onClick={(e) => e.stopPropagation()}
                  disabled={locked}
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
                  {initials(s.name)}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium break-words">{s.name}</p>
                  <div className="flex items-center gap-2 flex-wrap mt-0.5">
                    <span
                      className="mono text-xs"
                      style={{
                        color: "var(--spark-gold)",
                      }}
                      title={`${s.rating} / 5 rating`}
                    >
                      ★ {s.rating}
                    </span>
                    {s.distanceMiles != null && (
                      <span
                        className="mono text-xs"
                        style={{
                          color: "var(--spark-text-meta)",
                        }}
                      >
                        {s.distanceMiles.toFixed(1)} mi
                      </span>
                    )}
                    {s.isAvailable === true && (
                      <span
                        className="mono text-xs shrink-0"
                        style={{
                          color: "var(--spark-lime)",
                          background: "rgba(var(--spark-accent-rgb),0.10)",
                          border: "1px solid rgba(var(--spark-accent-rgb),0.30)",
                          padding: "1px 6px",
                          borderRadius: "var(--spark-radius-control)",
                        }}
                      >
                        Available
                      </span>
                    )}
                    {onShift ? null : <ConflictBadge conflict={conflict} />}
                  </div>
                </div>
                {locked && (
                  <span
                    className="mono text-xs shrink-0"
                    style={{
                      color: !onShift
                        ? "var(--spark-text-meta)"
                        : s.alreadyInvited && !s.alreadyAssigned
                          ? "var(--spark-gold)"
                          : "var(--spark-lime)",
                      paddingRight: 4,
                    }}
                  >
                    {!onShift
                      ? "Assigning…"
                      : s.alreadyInvited && !s.alreadyAssigned
                        ? "✓ Invited"
                        : "✓ Assigned"}
                  </span>
                )}
              </div>
            );
          })}

          <div className="flex items-center justify-between gap-3 mt-4">
            <span
              className="mono text-xs"
              style={{
                color:
                  selectedCount > 0
                    ? "var(--spark-lime)"
                    : "rgba(var(--spark-ink-rgb),0.35)",
              }}
            >
              {selectedCount === 0
                ? "Tap rows to select"
                : `${selectedCount} selected`}
            </span>
            <button
              onClick={() => void assignSelected()}
              disabled={busy || selectedCount === 0}
              className="px-4 py-2 rounded-xl text-sm font-semibold disabled:opacity-40"
              style={{
                background: "var(--spark-lime)",
                color: "var(--spark-on-accent)",
                boxShadow:
                  selectedCount > 0
                    ? "0 0 16px rgba(var(--spark-accent-rgb),0.35)"
                    : "none",
              }}
            >
              {busy
                ? "Assigning…"
                : `Assign selected (${selectedCount})`}
            </button>
          </div>
        </div>
      )}

      {/* On the page itself, so no card or fade around the panel traps it. */}
      {overlaps.length > 0
        ? createPortal(
            <Suspense fallback={null}>
              <DoubleBookConfirm
                targets={overlaps}
                busy={busy}
                onConfirm={confirmOverlaps}
                onCancel={cancelOverlaps}
              />
            </Suspense>,
            document.body,
          )
        : null}
    </div>
  );
};

const SmartStaffingPanel: React.FC<PanelProps> = (props) => {
  const what = `Smart staffing for ${props.eventLabel}`;
  return (
    <RetryOnFailure
      what={what}
      resetKey={`${props.eventId}|${props.refreshKey}`}
      className="spark-card p-5"
    >
      {(attempt) => (
        <Suspense
          fallback={
            <div
              className="spark-card p-5 text-xs"
              style={{ color: "var(--spark-text-meta)" }}
            >
              Loading smart staffing…
            </div>
          }
        >
          <Inner {...props} what={what} attempt={attempt} />
        </Suspense>
      )}
    </RetryOnFailure>
  );
};

export default SmartStaffingPanel;
