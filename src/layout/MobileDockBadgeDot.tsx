import React from "react";
import { useSidebarCounts } from "@/hooks/useSidebarCounts";
import type { MobileDockKey } from "./mobileDockItems";

export const MobileDockBadgeDot: React.FC<{
  dockKey: MobileDockKey;
  isClient: boolean;
}> = ({ dockKey, isClient }) => {
  const counts = useSidebarCounts();
  let count = 0;
  if (dockKey === "home") {
    count = isClient
      ? counts.approvals + counts.alertsUnread
      : counts.approvals + counts.pendingWalkups + counts.alertsUnread;
  } else if (dockKey === "recaps") {
    count = isClient
      ? counts.recapsDue
      : counts.recapsNeedsReview + counts.recapsDue;
  }
  if (count <= 0) return null;
  if (dockKey === "recaps") {
    const label = count > 99 ? "99+" : String(count);
    const needsReview = isClient ? 0 : counts.recapsNeedsReview;
    const due = counts.recapsDue;
    const ariaLabel =
      needsReview > 0 && due > 0
        ? `${count} pending recaps: ${needsReview} to review, ${due} missing`
        : needsReview > 0
          ? `${needsReview} to review`
          : `${due} missing`;
    return (
      <span
        data-testid="mobile-dock-recaps-count"
        aria-label={ariaLabel}
        className="absolute top-0.5 left-[calc(50%+3px)] min-w-[18px] h-[18px] px-1 rounded-full text-[11px] font-bold leading-[18px] text-center tabular-nums"
        style={{
          background: "#b93815",
          color: "#ffffff",
          boxShadow: "0 0 0 1.5px var(--spark-surface)",
        }}
      >
        {label}
      </span>
    );
  }
  return (
    <span
      aria-label={`${count} pending`}
      className="absolute top-1.5 right-[calc(50%-14px)] w-2 h-2 rounded-full"
      style={{
        background: "var(--spark-orange)",
        boxShadow: "0 0 0 2px var(--spark-surface)",
      }}
    />
  );
};

export default MobileDockBadgeDot;
