import React from "react";
import { MapPin } from "lucide-react";
import type { ActiveTerritoryScope } from "@/store/territoryStore";

export const TerritoryScopeBadge: React.FC<{
  scope: ActiveTerritoryScope;
  onResetToNational: () => void;
  className?: string;
}> = ({ scope, onResetToNational, className = "" }) => {
  if (!scope.active) return null;
  return (
    <div
      data-testid="territory-active-badge"
      className={`inline-flex flex-wrap items-center gap-2 px-3 py-1.5 rounded-xl text-xs ${className}`.trim()}
      style={{
        background: "var(--spark-ok-bg)",
        border: "1px solid var(--spark-ok-border)",
        color: "var(--spark-ok-ink)",
      }}
    >
      <MapPin size={13} strokeWidth={2} className="shrink-0" />
      <span className="font-semibold">
        My Territory{scope.summaryLabel ? ` · ${scope.summaryLabel}` : ""}
      </span>
      <button
        type="button"
        onClick={onResetToNational}
        className="underline font-semibold cursor-pointer"
        style={{ color: "inherit" }}
      >
        Switch to All National
      </button>
    </div>
  );
};

export default TerritoryScopeBadge;
