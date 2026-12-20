import { useSparkRole } from "@/hooks/useSparkRole";
import {
  reviewFlagBadges,
  withoutStaffOnlyChecks,
  type ReviewFlagBadge,
  type ReviewFlagSummary,
} from "./reviewCheckDisplay";

/**
 * Compact orange advisory flag chips for Needs-review list rows.
 * GPS / Photos / Hours / Receipt / Dupes — never auto-approves.
 */
export function RecapReviewFlagBadges({
  flags,
  compact = false,
}: {
  flags: readonly ReviewFlagSummary[] | null | undefined;
  compact?: boolean;
}) {
  // BA confirmed / BA check badges are Ignite staff only.
  const { isAdmin, canToggleRole } = useSparkRole();
  const badges = reviewFlagBadges(
    withoutStaffOnlyChecks(flags, isAdmin && canToggleRole),
  );
  if (badges.length === 0) return null;
  return (
    <span
      className={`relative z-10 inline-flex items-center flex-wrap ${compact ? "gap-1" : "gap-1.5"}`}
      aria-label={`${badges.length} review flag${badges.length === 1 ? "" : "s"}`}
    >
      {badges.map((badge: ReviewFlagBadge) => (
        <span
          key={badge.code}
          className={`mono font-bold whitespace-nowrap ${
            compact
              ? "text-[11px] px-2 py-0.5 rounded-full"
              : "text-[11px] px-2.5 py-0.5 rounded-full"
          }`}
          style={{
            letterSpacing: "0.04em",
            color: "var(--spark-flag-ink, #ffb59d)",
            background: "color-mix(in srgb, var(--spark-surface, #141416) 86%, rgba(239, 90, 42, 0.22))",
            border: "1px solid color-mix(in srgb, var(--spark-flag-ink, #ef5a2a) 55%, transparent)",
          }}
          title={badge.label}
        >
          {badge.badge}
        </span>
      ))}
    </span>
  );
}

export default RecapReviewFlagBadges;
