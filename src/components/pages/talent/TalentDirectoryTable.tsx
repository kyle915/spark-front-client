import React, { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, ArrowDown, ArrowUp, CheckCircle2 } from "lucide-react";
import type { AmbassadorReadiness } from "./talentReadinessClient";
import {
  describeComplianceBadges,
  inferUsTimezoneFromLocation,
  TIER_CHIP,
  type TalentDirectoryRow,
} from "./talentDirectoryUtils";

/**
 * High-contrast WCAG AA compliance readiness pill(s) shared between the dense
 * directory table and the cards view.
 */
export const ComplianceReadinessBadges: React.FC<{
  readiness?: AmbassadorReadiness | null;
  loading?: boolean;
  unavailable?: boolean;
  compact?: boolean;
}> = ({ readiness, loading = false, unavailable = false, compact = false }) => {
  if (!readiness) {
    if (loading) {
      return (
        <span
          aria-live="polite"
          className="inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-[11px] font-medium animate-pulse"
          style={{
            background: "var(--spark-surface-2)",
            border: "1px solid var(--spark-border)",
            color: "var(--spark-text-meta)",
          }}
        >
          Checking…
        </span>
      );
    }
    return (
      <span
        className="text-xs"
        style={{ color: "var(--spark-text-meta)" }}
        title={
          unavailable
            ? "Compliance readiness status unavailable"
            : "Compliance readiness not yet checked"
        }
      >
        —
      </span>
    );
  }

  const summary = describeComplianceBadges(readiness);
  const visibleBadges =
    compact && summary.badges.length > 2
      ? [
          ...summary.badges.slice(0, 2),
          {
            key: "compact-more",
            label: `+${summary.badges.length - 2}`,
            tone: "warn" as const,
          },
        ]
      : summary.badges;

  return (
    <div
      className="flex flex-wrap items-center gap-1"
      title={summary.tooltip}
      aria-label={summary.tooltip}
    >
      {visibleBadges.map((badge) => {
        const isReady = badge.tone === "ready";
        return (
          <span
            key={badge.key}
            className="inline-flex items-center gap-1 rounded-md font-semibold leading-none whitespace-nowrap"
            style={{
              padding: compact ? "0.18rem 0.42rem" : "0.24rem 0.5rem",
              fontSize: compact ? "0.65rem" : "0.6875rem",
              letterSpacing: isReady ? "0.06em" : "0.01em",
              background: isReady
                ? "var(--spark-ok-bg)"
                : "var(--spark-warn-badge-bg)",
              color: isReady
                ? "var(--spark-ok-ink)"
                : "var(--spark-warn-badge-ink)",
              border: `1px solid ${
                isReady ? "var(--spark-ok-border)" : "var(--spark-warn-border)"
              }`,
            }}
          >
            {isReady ? (
              <CheckCircle2 size={compact ? 10 : 11} strokeWidth={2.2} aria-hidden />
            ) : (
              <AlertTriangle size={compact ? 10 : 11} strokeWidth={2.1} aria-hidden />
            )}
            <span>{badge.label}</span>
          </span>
        );
      })}
    </div>
  );
};

export interface TalentDirectoryTableProps {
  rows: readonly TalentDirectoryRow[];
  selectedIds: ReadonlySet<string>;
  readinessById: ReadonlyMap<string, AmbassadorReadiness>;
  readinessLoading: boolean;
  readinessUnavailable?: boolean;
  onToggleSelect: (ambassadorId: string) => void;
  onToggleSelectAllVisible: () => void;
  onOpenBa: (ba: { uuid: string; name: string }) => void;
}

/**
 * Dense Contra + folk inspired Talent Directory table with multi-select,
 * live compliance readiness pills, inferred US timezone tags, and 1-click
 * profile access.
 */
export const TalentDirectoryTable: React.FC<TalentDirectoryTableProps> = ({
  rows,
  selectedIds,
  readinessById,
  readinessLoading,
  readinessUnavailable = false,
  onToggleSelect,
  onToggleSelectAllVisible,
  onOpenBa,
}) => {
  const headerCheckboxRef = useRef<HTMLInputElement | null>(null);
  const [failedAvatars, setFailedAvatars] = useState<Set<string>>(
    () => new Set(),
  );
  const [sort, setSort] = useState<{
    key: "name" | "location" | "rating" | "jobs";
    dir: "asc" | "desc";
  } | null>(null);

  const sortedRows = useMemo(() => {
    if (!sort) return rows;
    const dir = sort.dir === "asc" ? 1 : -1;
    return [...rows].sort((a, b) => {
      if (sort.key === "name") return dir * a.name.localeCompare(b.name);
      if (sort.key === "location") {
        return dir * (a.location || a.homeCity || "").localeCompare(b.location || b.homeCity || "");
      }
      if (sort.key === "rating") return dir * ((a.rating ?? -1) - (b.rating ?? -1));
      return dir * ((a.jobs ?? -1) - (b.jobs ?? -1));
    });
  }, [rows, sort]);

  const toggleSort = (key: "name" | "location" | "rating" | "jobs") => {
    setSort((prev) =>
      prev?.key === key
        ? { key, dir: prev.dir === "asc" ? "desc" : "asc" }
        : { key, dir: key === "name" || key === "location" ? "asc" : "desc" },
    );
  };

  const totalGigs = useMemo(
    () => sortedRows.reduce((sum, r) => sum + (r.jobs ?? 0), 0),
    [sortedRows],
  );
  const selectedVisibleCount = rows.reduce(
    (acc, r) => acc + (selectedIds.has(r.id) ? 1 : 0),
    0,
  );
  const allVisibleSelected =
    rows.length > 0 && selectedVisibleCount === rows.length;
  const someVisibleSelected =
    selectedVisibleCount > 0 && selectedVisibleCount < rows.length;

  useEffect(() => {
    if (headerCheckboxRef.current) {
      headerCheckboxRef.current.indeterminate = someVisibleSelected;
    }
  }, [someVisibleSelected]);

  return (
    <div
      className="spark-card overflow-hidden w-full"
      style={{ border: "1px solid var(--spark-border)" }}
    >
      <div className="overflow-x-auto w-full">
        <table className="w-full border-collapse text-left min-w-[820px]">
          <thead>
            <tr
              style={{
                background: "var(--spark-surface-2)",
                borderBottom: "1px solid var(--spark-border)",
              }}
            >
              <th scope="col" className="w-10 px-3 py-2.5 text-center">
                <input
                  ref={headerCheckboxRef}
                  type="checkbox"
                  checked={allVisibleSelected}
                  disabled={rows.length === 0}
                  onChange={onToggleSelectAllVisible}
                  aria-label="Select all visible ambassadors"
                  className="h-4 w-4 rounded cursor-pointer accent-[var(--spark-lime)] align-middle"
                />
              </th>
              <th
                scope="col"
                aria-sort={
                  sort?.key === "name"
                    ? sort.dir === "asc"
                      ? "ascending"
                      : "descending"
                    : "none"
                }
                className="px-3 py-2.5 text-[11px] font-semibold uppercase tracking-[0.1em]"
                style={{ color: "var(--spark-text-meta)" }}
              >
                <button
                  type="button"
                  onClick={() => toggleSort("name")}
                  className="inline-flex items-center gap-1 cursor-pointer bg-transparent border-0 p-0 uppercase tracking-[0.1em] font-semibold"
                  style={{ color: "inherit" }}
                >
                  Ambassador
                  {sort?.key === "name" ? (
                    sort.dir === "asc" ? (
                      <ArrowUp size={12} strokeWidth={2.2} aria-hidden="true" />
                    ) : (
                      <ArrowDown size={12} strokeWidth={2.2} aria-hidden="true" />
                    )
                  ) : null}
                </button>
              </th>
              <th
                scope="col"
                className="px-3 py-2.5 text-[11px] font-semibold uppercase tracking-[0.1em]"
                style={{ color: "var(--spark-text-meta)" }}
              >
                Compliance
              </th>
              <th
                scope="col"
                aria-sort={
                  sort?.key === "location"
                    ? sort.dir === "asc"
                      ? "ascending"
                      : "descending"
                    : "none"
                }
                className="px-3 py-2.5 text-[11px] font-semibold uppercase tracking-[0.1em]"
                style={{ color: "var(--spark-text-meta)" }}
              >
                <button
                  type="button"
                  onClick={() => toggleSort("location")}
                  className="inline-flex items-center gap-1 cursor-pointer bg-transparent border-0 p-0 uppercase tracking-[0.1em] font-semibold"
                  style={{ color: "inherit" }}
                >
                  Location &amp; TZ
                  {sort?.key === "location" ? (
                    sort.dir === "asc" ? (
                      <ArrowUp size={12} strokeWidth={2.2} aria-hidden="true" />
                    ) : (
                      <ArrowDown size={12} strokeWidth={2.2} aria-hidden="true" />
                    )
                  ) : null}
                </button>
              </th>
              <th
                scope="col"
                aria-sort={
                  sort?.key === "rating"
                    ? sort.dir === "asc"
                      ? "ascending"
                      : "descending"
                    : "none"
                }
                className="px-3 py-2.5 text-[11px] font-semibold uppercase tracking-[0.1em]"
                style={{ color: "var(--spark-text-meta)" }}
              >
                <button
                  type="button"
                  onClick={() => toggleSort("rating")}
                  className="inline-flex items-center gap-1 cursor-pointer bg-transparent border-0 p-0 uppercase tracking-[0.1em] font-semibold"
                  style={{ color: "inherit" }}
                >
                  Tier &amp; Rating
                  {sort?.key === "rating" ? (
                    sort.dir === "asc" ? (
                      <ArrowUp size={12} strokeWidth={2.2} aria-hidden="true" />
                    ) : (
                      <ArrowDown size={12} strokeWidth={2.2} aria-hidden="true" />
                    )
                  ) : null}
                </button>
              </th>
              <th
                scope="col"
                aria-sort={
                  sort?.key === "jobs"
                    ? sort.dir === "asc"
                      ? "ascending"
                      : "descending"
                    : "none"
                }
                className="px-3 py-2.5 text-[11px] font-semibold uppercase tracking-[0.1em]"
                style={{ color: "var(--spark-text-meta)" }}
              >
                <button
                  type="button"
                  onClick={() => toggleSort("jobs")}
                  className="inline-flex items-center gap-1 cursor-pointer bg-transparent border-0 p-0 uppercase tracking-[0.1em] font-semibold"
                  style={{ color: "inherit" }}
                >
                  Gigs
                  {sort?.key === "jobs" ? (
                    sort.dir === "asc" ? (
                      <ArrowUp size={12} strokeWidth={2.2} aria-hidden="true" />
                    ) : (
                      <ArrowDown size={12} strokeWidth={2.2} aria-hidden="true" />
                    )
                  ) : null}
                </button>
              </th>
              <th
                scope="col"
                className="px-3 py-2.5 text-right text-[11px] font-semibold uppercase tracking-[0.1em]"
                style={{ color: "var(--spark-text-meta)" }}
              >
                Action
              </th>
            </tr>
          </thead>
          <tbody>
            {sortedRows.map((b) => {
              const isSelected = selectedIds.has(b.id);
              const readiness = readinessById.get(b.id);
              const tz = inferUsTimezoneFromLocation(b.location, b.rawAddress);
              const contactSubtitle = [
                b.email,
                b.phone && b.phone !== b.name ? b.phone : "",
              ]
                .filter(Boolean)
                .join(" · ");

              return (
                <tr
                  key={b.uuid}
                  onClick={() => onOpenBa({ uuid: b.uuid, name: b.name })}
                  className="transition-colors cursor-pointer hover:bg-[rgba(var(--spark-ink-rgb),0.03)]"
                  style={{
                    borderBottom: "1px solid var(--spark-hairline)",
                    background: isSelected
                      ? "color-mix(in srgb, var(--spark-orange) 8%, var(--spark-surface))"
                      : undefined,
                  }}
                >
                  {/* Checkbox */}
                  <td
                    className="px-3 py-2.5 text-center align-middle"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onClick={(e) => e.stopPropagation()}
                      onChange={() => onToggleSelect(b.id)}
                      aria-label={`Select ${b.name}`}
                      className="h-4 w-4 rounded cursor-pointer accent-[var(--spark-lime)] align-middle"
                    />
                  </td>

                  {/* Ambassador */}
                  <td className="px-3 py-2.5 align-middle">
                    <div className="flex items-center gap-2.5 min-w-0">
                      {b.headshotUrl && !failedAvatars.has(b.id) ? (
                        <img
                          src={b.headshotUrl}
                          alt={b.name}
                          loading="lazy"
                          onError={() =>
                            setFailedAvatars((prev) => {
                              const next = new Set(prev);
                              next.add(b.id);
                              return next;
                            })
                          }
                          className="shrink-0 object-cover"
                          style={{
                            width: 34,
                            height: 34,
                            borderRadius: 9,
                            border: "1px solid var(--spark-border)",
                          }}
                        />
                      ) : (
                        <span
                          className="spark-avatar shrink-0"
                          style={{
                            width: 34,
                            height: 34,
                            fontSize: "0.75rem",
                            borderRadius: 9,
                          }}
                        >
                          {b.initials}
                        </span>
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onOpenBa({ uuid: b.uuid, name: b.name });
                            }}
                            className="font-semibold text-sm truncate hover:underline text-left cursor-pointer"
                            style={{
                              background: "none",
                              border: "none",
                              padding: 0,
                              color: "var(--spark-text)",
                            }}
                          >
                            {b.name}
                          </button>
                          {b.isWalkup ? (
                            <span
                              className="inline-flex items-center rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.06em] shrink-0"
                              style={{
                                background: "var(--spark-info-bg)",
                                color: "var(--spark-info-ink)",
                                border:
                                  "1px solid color-mix(in srgb, var(--spark-info-ink) 28%, transparent)",
                              }}
                            >
                              Walk-up
                            </span>
                          ) : null}
                          {!b.isActive ? (
                            <span
                              className="mono text-[9.5px] uppercase shrink-0"
                              style={{
                                letterSpacing: "0.12em",
                                color: "var(--spark-text-meta)",
                              }}
                            >
                              Inactive
                            </span>
                          ) : null}
                        </div>
                        {contactSubtitle ? (
                          <p
                            className="text-xs truncate m-0 max-w-[260px]"
                            style={{ color: "var(--spark-text-meta)" }}
                            title={contactSubtitle}
                          >
                            {contactSubtitle}
                          </p>
                        ) : b.isWalkup ? (
                          <p
                            className="text-xs truncate m-0"
                            style={{ color: "var(--spark-text-meta)" }}
                          >
                            Walk-up check-in
                          </p>
                        ) : null}
                      </div>
                    </div>
                  </td>

                  {/* Compliance */}
                  <td className="px-3 py-2.5 align-middle">
                    <ComplianceReadinessBadges
                      readiness={readiness}
                      loading={readinessLoading}
                      unavailable={readinessUnavailable}
                    />
                  </td>

                  {/* Location & TZ */}
                  <td className="px-3 py-2.5 align-middle">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        className="text-xs truncate max-w-[200px]"
                        style={{
                          color:
                            b.location || b.homeCity
                              ? "var(--spark-text-secondary)"
                              : "var(--spark-text-meta)",
                        }}
                        title={b.location || b.homeCity || undefined}
                      >
                        {b.location || b.homeCity || "—"}
                      </span>
                      {tz ? (
                        <span
                          className="mono-code inline-flex items-center rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase shrink-0"
                          style={{
                            background: "var(--spark-surface-2)",
                            color: "var(--spark-text-secondary)",
                            border: "1px solid var(--spark-border)",
                          }}
                          title={`Inferred US timezone: ${tz}`}
                        >
                          {tz}
                        </span>
                      ) : null}
                    </div>
                  </td>

                  {/* Tier & Rating */}
                  <td className="px-3 py-2.5 align-middle">
                    <div className="flex items-center gap-2 flex-nowrap">
                      <span className={`${TIER_CHIP[b.tier]} chip-sm shrink-0`}>
                        {b.tier}
                      </span>
                      <span
                        className="tab-num text-xs font-semibold whitespace-nowrap"
                        style={{
                          color:
                            b.rating != null && b.rating > 0
                              ? "var(--spark-text)"
                              : "var(--spark-text-meta)",
                        }}
                      >
                        {b.rating != null && b.rating > 0
                          ? `${b.rating.toFixed(1)}★`
                          : "—"}
                      </span>
                    </div>
                  </td>

                  {/* Gigs + College */}
                  <td className="px-3 py-2.5 align-middle">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span
                        className="tab-num text-xs font-semibold"
                        style={{
                          color:
                            b.jobs != null
                              ? "var(--spark-text)"
                              : "var(--spark-text-meta)",
                        }}
                      >
                        {b.jobs != null ? b.jobs.toLocaleString("en-US") : "—"}
                      </span>
                      {b.inCollege ? (
                        <span
                          className="chip chip-sm chip-sky"
                          title={b.college || "In college"}
                        >
                          In college
                        </span>
                      ) : null}
                    </div>
                    {b.college ? (
                      <p
                        className="text-[11px] truncate m-0 max-w-[160px] mt-0.5"
                        style={{ color: "var(--spark-text-meta)" }}
                        title={b.college}
                      >
                        {b.college}
                      </p>
                    ) : null}
                  </td>

                  {/* Quick Action */}
                  <td
                    className="px-3 py-2.5 text-right align-middle"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      onClick={() => onOpenBa({ uuid: b.uuid, name: b.name })}
                      className="inline-flex items-center justify-center rounded-lg px-2.5 py-1 text-xs font-semibold transition cursor-pointer hover:bg-[rgba(var(--spark-ink-rgb),0.06)]"
                      style={{
                        background: "var(--spark-surface-2)",
                        border: "1px solid var(--spark-border)",
                        color: "var(--spark-text)",
                      }}
                    >
                      View
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
          {sortedRows.length > 0 ? (
            <tfoot>
              <tr
                className="text-xs font-semibold"
                style={{
                  borderTop: "1.5px solid var(--spark-border)",
                  background: "var(--spark-surface-2)",
                }}
              >
                <td colSpan={5} className="px-3 py-2.5 tab-num">
                  Showing {sortedRows.length} ambassador{sortedRows.length === 1 ? "" : "s"}
                  {selectedVisibleCount > 0 ? ` · ${selectedVisibleCount} selected` : ""}
                </td>
                <td className="px-3 py-2.5 tab-num">
                  {totalGigs.toLocaleString("en-US")} gigs
                </td>
                <td className="px-3 py-2.5" />
              </tr>
            </tfoot>
          ) : null}
        </table>
      </div>
    </div>
  );
};

export default TalentDirectoryTable;
