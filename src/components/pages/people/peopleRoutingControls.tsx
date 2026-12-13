import React, { useMemo, useState } from "react";
import { Award } from "lucide-react";
import {
  filterRmmCandidates,
  type PeopleTab,
  type PersonRow,
} from "./peopleRoutingHelpers";

export type { PeopleTab, PersonRow } from "./peopleRoutingHelpers";

export interface PeopleTabsSwitcherProps {
  activeTab: PeopleTab;
  onChangeTab: (tab: PeopleTab) => void;
  peopleCount?: number;
  summaryText?: string;
  showCompliance?: boolean;
  complianceCount?: number;
  onOpenCompliance?: () => void;
  showLeaderboard?: boolean;
  leaderboardActive?: boolean;
  onSelectLeaderboard?: () => void;
  renderLeaderboardTab?: (props: {
    active: boolean;
    onClick: () => void;
    className: string;
    style: React.CSSProperties;
  }) => React.ReactNode;
}

const hairlineTabClass =
  "px-3.5 py-2.5 text-sm inline-flex items-center gap-2 transition-colors cursor-pointer bg-transparent border-0 border-b-2 rounded-none whitespace-nowrap";

const hairlineTabStyle = (isActive: boolean): React.CSSProperties => ({
  borderBottomColor: isActive ? "var(--spark-text)" : "transparent",
  color: isActive ? "var(--spark-text)" : "var(--spark-text-meta)",
  fontWeight: isActive ? 600 : 500,
});

export const PeopleTabsSwitcher: React.FC<PeopleTabsSwitcherProps> = ({
  activeTab,
  onChangeTab,
  peopleCount,
  summaryText,
  showCompliance = true,
  complianceCount,
  onOpenCompliance,
  showLeaderboard = false,
  leaderboardActive = false,
  onSelectLeaderboard,
  renderLeaderboardTab,
}) => {
  const tabs: Array<{
    id: PeopleTab;
    label: string;
    badge: string | null;
    onSelect: () => void;
  }> = [
    {
      id: "people",
      label: "People",
      badge:
        typeof peopleCount === "number" && peopleCount > 0
          ? String(peopleCount)
          : null,
      onSelect: () => onChangeTab("people"),
    },
    {
      id: "routing",
      label: "Notifications & Routing",
      badge: null,
      onSelect: () => onChangeTab("routing"),
    },
  ];

  if (showCompliance) {
    tabs.push({
      id: "compliance",
      label: "Compliance",
      badge:
        typeof complianceCount === "number" && complianceCount > 0
          ? String(complianceCount)
          : null,
      onSelect: () => {
        if (onOpenCompliance) onOpenCompliance();
        else onChangeTab("compliance");
      },
    });
  }

  return (
    <div
      className="flex flex-wrap items-end justify-between gap-3 border-b"
      style={{ borderColor: "var(--spark-border)" }}
    >
      <div
        role="tablist"
        aria-label="People workspace sections"
        className="inline-flex flex-wrap items-center gap-1 -mb-px"
      >
        {tabs.map((t) => {
          const isActive = !leaderboardActive && activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={t.onSelect}
              className={hairlineTabClass}
              style={hairlineTabStyle(isActive)}
            >
              <span>{t.label}</span>
              {t.badge ? (
                <span
                  className="tab-num text-[11px] font-medium px-1.5 py-0.5 rounded-md"
                  style={{
                    background: "var(--spark-surface-2)",
                    color: isActive
                      ? "var(--spark-text)"
                      : "var(--spark-text-meta)",
                  }}
                >
                  {t.badge}
                </span>
              ) : null}
            </button>
          );
        })}

        {showLeaderboard ? (
          renderLeaderboardTab ? (
            renderLeaderboardTab({
              active: Boolean(leaderboardActive),
              onClick: () => onSelectLeaderboard?.(),
              className: hairlineTabClass,
              style: hairlineTabStyle(Boolean(leaderboardActive)),
            })
          ) : (
            <button
              type="button"
              role="tab"
              aria-selected={Boolean(leaderboardActive)}
              data-testid="people-ba-leaderboard-tab"
              onClick={() => onSelectLeaderboard?.()}
              className={hairlineTabClass}
              style={hairlineTabStyle(Boolean(leaderboardActive))}
            >
              <Award size={14} strokeWidth={1.9} aria-hidden="true" />
              <span>BA Leaderboard</span>
            </button>
          )
        ) : null}
      </div>

      {!leaderboardActive && activeTab === "people" && summaryText && (
        <button
          type="button"
          onClick={() => onChangeTab("routing")}
          className="mb-1.5 px-2.5 py-1 rounded-lg text-xs inline-flex items-center gap-2 transition-colors spark-row-hover cursor-pointer bg-transparent border"
          style={{
            borderColor: "var(--spark-border)",
            color: "var(--spark-text-secondary)",
          }}
          title="Open Notifications & Routing settings"
        >
          <span>{summaryText}</span>
          <span
            className="text-xs font-semibold whitespace-nowrap"
            style={{ color: "var(--spark-text)" }}
          >
            Notifications &amp; Routing →
          </span>
        </button>
      )}
    </div>
  );
};

export const DefaultRmmSelector: React.FC<{
  rows: PersonRow[];
  selectedId: string;
  disabled?: boolean;
  onSelect: (nextId: string) => void;
}> = ({ rows, selectedId, disabled = false, onSelect }) => {
  const [query, setQuery] = useState("");
  const selectedPerson = useMemo(
    () => rows.find((r) => r.id === selectedId) ?? null,
    [rows, selectedId],
  );
  const filteredRows = useMemo(
    () => filterRmmCandidates(rows, query),
    [rows, query],
  );

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className="mono text-[10px] uppercase px-2 py-1 rounded-md shrink-0"
            style={{
              letterSpacing: "0.14em",
              background: selectedPerson
                ? "rgba(var(--spark-accent-rgb),0.14)"
                : "rgba(var(--spark-ink-rgb),0.06)",
              color: selectedPerson
                ? "var(--spark-lime)"
                : "rgba(var(--spark-ink-rgb),0.6)",
            }}
          >
            {selectedPerson ? "OVERRIDE ACTIVE" : "TERRITORY ROUTING"}
          </span>
          <span className="text-sm font-medium truncate">
            {selectedPerson
              ? `${selectedPerson.name}${selectedPerson.email ? ` · ${selectedPerson.email}` : ""}`
              : "— None (territory routing) —"}
          </span>
        </div>

        {selectedId && (
          <button
            type="button"
            disabled={disabled}
            onClick={() => onSelect("")}
            className="px-3 py-1.5 rounded-xl text-xs font-semibold transition"
            style={{
              background: "transparent",
              border: "1px solid var(--spark-border)",
              color: "var(--spark-orange)",
              opacity: disabled ? 0.5 : 1,
              cursor: disabled ? "default" : "pointer",
            }}
          >
            Clear default RMM
          </button>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <input
          type="search"
          value={query}
          disabled={disabled}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search RMM by name or email…"
          aria-label="Search default RMM by name or email"
          className="spark-input rounded-lg text-sm px-3 py-1.5 flex-1 min-w-[240px] disabled:opacity-60"
        />
        {disabled && (
          <span
            className="text-xs font-medium"
            style={{ color: "var(--spark-text-meta)" }}
          >
            Saving…
          </span>
        )}
      </div>

      <div
        role="listbox"
        aria-label="Default RMM candidates"
        className="rounded-xl overflow-y-auto divide-y"
        style={{
          maxHeight: 220,
          background: "var(--spark-bg)",
          border: "1px solid var(--spark-border)",
          borderColor: "var(--spark-border)",
        }}
      >
        {!query.trim() && (
          <button
            type="button"
            role="option"
            aria-selected={selectedId === ""}
            disabled={disabled}
            onClick={() => onSelect("")}
            className="w-full px-3.5 py-2.5 text-left text-xs flex items-center justify-between gap-2 transition-colors spark-row-hover cursor-pointer"
            style={{
              background:
                selectedId === "" ? "var(--spark-surface-2)" : "transparent",
              color:
                selectedId === ""
                  ? "var(--spark-text)"
                  : "var(--spark-text-secondary)",
              borderBottom: "1px solid var(--spark-border)",
            }}
          >
            <span className={selectedId === "" ? "font-semibold" : ""}>
              — None (territory routing) —
            </span>
            {selectedId === "" && (
              <span
                className="label-mini"
                style={{ color: "var(--spark-ok-ink)" }}
              >
                Active
              </span>
            )}
          </button>
        )}

        {filteredRows.length === 0 ? (
          <p
            className="px-3.5 py-4 text-xs text-center"
            style={{ color: "var(--spark-text-meta)" }}
          >
            No matching people found.
          </p>
        ) : (
          filteredRows.map((p) => {
            const isSelected = p.id === selectedId;
            return (
              <button
                key={p.id}
                type="button"
                role="option"
                aria-selected={isSelected}
                disabled={disabled}
                onClick={() => onSelect(p.id)}
                className="w-full px-3.5 py-2.5 text-left text-xs flex items-center justify-between gap-3 transition-colors spark-row-hover cursor-pointer"
                style={{
                  background: isSelected
                    ? "var(--spark-surface-2)"
                    : "transparent",
                  color: "var(--spark-text)",
                  borderBottom: "1px solid var(--spark-border)",
                }}
              >
                <div className="min-w-0 flex-1">
                  <span className="font-semibold">{p.name}</span>
                  {p.email && (
                    <span
                      className="mono ml-2"
                      style={{ color: "var(--spark-text-meta)" }}
                    >
                      {p.email}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span
                    className="label-mini"
                    style={{
                      color: isSelected
                        ? "var(--spark-ok-ink)"
                        : "var(--spark-text-meta)",
                    }}
                  >
                    {isSelected ? "Selected" : p.role}
                  </span>
                </div>
              </button>
            );
          })
        )}
      </div>
    </div>
  );
};
