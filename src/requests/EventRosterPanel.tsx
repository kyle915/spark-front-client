/**
 * Per-event "Roster" panel for /request/view. Lists invited BAs +
 * their accept state and clock-in / recap progress for the shift.
 *
 * What it surfaces:
 *   - ACCEPTED — invite is_approved=True. BA is committed. Once the
 *     day-before confirmation push has gone out, the chip upgrades to
 *     ✓ CONFIRMED (BA tapped confirm / arrived) or ⏳ NO RESPONSE
 *     (asked, silent — grab a backup before doors open).
 *   - PENDING — invite is_approved=False. Push has been sent; no
 *     response yet.
 *
 * Declined invites delete the AmbassadorEvent row, so they don't
 * appear here. Cancelled invites work the same way.
 *
 * Loads lazily — the parent gates rendering behind a Suspense
 * boundary so the Request View paints first.
 */

import React, { Suspense } from "react";
import { useLazyLoadQuery } from "react-relay/hooks";
import { AmbassadorEventsForEventQuery } from "@/api/queries/AmbassadorEventsForEventQuery";
import type { AmbassadorEventsForEventQuery as AmbassadorEventsForEventQueryType } from "@api/queries/__generated__/AmbassadorEventsForEventQuery.graphql";
import RateBaControl from "@/components/RateBaControl";
import RetryOnFailure from "@/shared/RetryOnFailure";

type AmbassadorEventNode = NonNullable<
  NonNullable<
    NonNullable<
      AmbassadorEventsForEventQueryType["response"]["ambassadorEvents"]
    >["edges"][number]
  >["node"]
>;

const displayName = (
  ambassador: AmbassadorEventNode["ambassador"],
): string => {
  const user = ambassador?.user;
  const full = [user?.firstName, user?.lastName].filter(Boolean).join(" ");
  if (full) return full;
  if (user?.email) return user.email;
  return "(unnamed BA)";
};

type PanelProps = {
  eventId: string;
  eventLabel: string;
  /** A change here reads the roster again, while it stays on screen. */
  refreshKey: number;
};

const Inner: React.FC<PanelProps & { attempt: number }> = ({
  eventId,
  eventLabel,
  refreshKey,
  attempt,
}) => {
  const data = useLazyLoadQuery<AmbassadorEventsForEventQueryType>(
    AmbassadorEventsForEventQuery,
    { eventId },
    { fetchPolicy: "store-and-network", fetchKey: `${refreshKey}|${attempt}` },
  );

  const rows = (data.ambassadorEvents?.edges ?? [])
    .map((e) => e?.node)
    .filter((n): n is AmbassadorEventNode => Boolean(n));

  const accepted = rows.filter((r) => r.isApproved);
  const pending = rows.filter((r) => !r.isApproved);
  const confirmedCount = accepted.filter((r) => Boolean(r.confirmedAt)).length;

  if (rows.length === 0) {
    return (
      <div
        className="spark-card p-5"
        style={{ borderColor: "var(--spark-border)" }}
      >
        <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
          <p
            className="mono text-xs"
            style={{
              color: "var(--spark-text-meta)",
            }}
          >
            Roster · {eventLabel}
          </p>
        </div>
        <p
          className="text-xs"
          style={{ color: "var(--spark-text-meta)" }}
        >
          No BAs on this shift yet. Use the Invite BA button above to
          add one.
        </p>
      </div>
    );
  }

  const Row: React.FC<{
    row: AmbassadorEventNode;
    tone: "lime" | "gold";
  }> = ({ row, tone }) => {
    // Accepted rows escalate by confirmation state; pending stays gold.
    const confirmed = Boolean(row.confirmedAt);
    const asked = Boolean(row.confirmationRequestedAt);
    const chipText =
      tone !== "lime"
        ? "PENDING"
        : confirmed
          ? "✓ CONFIRMED"
          : asked
            ? "No response"
            : "ACCEPTED";
    const color =
      tone !== "lime"
        ? "var(--spark-gold)"
        : asked && !confirmed
          ? "var(--spark-gold)"
          : "var(--spark-lime)";
    const baId = row.ambassador?.id ?? "";
    return (
      <div
        key={row.uuid}
        className="py-2"
        style={{ borderBottom: "1px solid rgba(var(--spark-ink-rgb),0.04)" }}
      >
        <div className="flex items-center justify-between">
          <div className="flex-1 min-w-0">
            <p className="text-sm font-semibold truncate">
              {displayName(row.ambassador)}
            </p>
            {row.ambassador?.address ? (
              <p
                className="text-xs truncate"
                style={{ color: "var(--spark-text-meta)" }}
              >
                {row.ambassador.address}
              </p>
            ) : null}
          </div>
          <span
            className="mono text-xs ml-2"
            style={{
              color,
              border: `1px solid ${color}55`,
              padding: "2px 8px",
              borderRadius: "var(--spark-radius-control)",
            }}
          >
            {chipText}
          </span>
        </div>
        {/* Rate accepted BAs inline — click a star to save. The dense
            roster keeps it comment-free; the recap view + BA page offer
            the full control with an optional note. */}
        {tone === "lime" && baId && (
          <div className="mt-2 flex items-center gap-2">
            <span
              className="mono text-xs"
              style={{
                color: "var(--spark-text-meta)",
              }}
            >
              Rate
            </span>
            <RateBaControl
              ambassadorId={baId}
              eventId={eventId}
              ambassadorName={displayName(row.ambassador)}
              compact
            />
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="spark-card p-5">
      <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
        <p
          className="mono text-xs"
          style={{
            color: "var(--spark-text-meta)",
          }}
        >
          Roster · {eventLabel}
        </p>
        <div className="flex items-center gap-2">
          <span
            className="mono text-xs"
            style={{
              color: "var(--spark-lime)",
            }}
          >
            {accepted.length} accepted
          </span>
          {confirmedCount > 0 && (
            <span
              className="mono text-xs"
              style={{
                color: "var(--spark-lime)",
              }}
            >
              ✓ {confirmedCount} confirmed
            </span>
          )}
          {pending.length > 0 && (
            <span
              className="mono text-xs"
              style={{
                color: "var(--spark-gold)",
              }}
            >
              {pending.length} pending
            </span>
          )}
        </div>
      </div>
      {accepted.length > 0 && (
        <div className="mb-3">
          {accepted.map((r) => (
            <Row key={r.uuid} row={r} tone="lime" />
          ))}
        </div>
      )}
      {pending.length > 0 && (
        <div>
          {pending.map((r) => (
            <Row key={r.uuid} row={r} tone="gold" />
          ))}
        </div>
      )}
    </div>
  );
};

const EventRosterPanel: React.FC<PanelProps> = (props) => (
  <RetryOnFailure
    what={`Roster for ${props.eventLabel}`}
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
            Loading roster…
          </div>
        }
      >
        <Inner {...props} attempt={attempt} />
      </Suspense>
    )}
  </RetryOnFailure>
);

export default EventRosterPanel;
