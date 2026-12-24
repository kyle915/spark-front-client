import { useMemo } from "react";
import { ambassadorKey, ambassadorKeys } from "./ambassadorKey";
import ConflictBadge from "./ConflictBadge";
import { resolveCandidateConflict } from "./conflictHelpers";

export type SmartBaMatchRow = {
  baId: string;
  name: string;
  score: number;
  summaryReason: string;
  reasons: ReadonlyArray<string>;
  isFavorited?: boolean;
  isAvailable?: boolean | null;
  brandCertified?: boolean;
  holdsBrandKit?: boolean;
  heldKitLabel?: string | null;
  brandGigs?: number;
  reliabilityRate?: number | null;
  distanceMiles?: number | null;
  hasTimeConflict?: boolean;
  hasTravelWarning?: boolean;
  travelBufferMinutes?: number | null;
  conflictSummary?: string | null;
  otherShiftThatDay?: boolean;
  isComplianceReady?: boolean;
  readinessMissing?: ReadonlyArray<string>;
};

const initials = (name: string): string =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase() || "BA";

export type SmartBaMatchListProps = {
  matches: ReadonlyArray<SmartBaMatchRow>;
  /** Dark ops chrome (modal) vs lighter surfaces */
  surface?: "ops" | "light";
  rankOffset?: number;
  /** Ambassador ids, in either form the server uses. */
  done?: ReadonlySet<string>;
  pendingIds?: ReadonlySet<string>;
  selectedIds?: ReadonlySet<string>;
  /** Ticks or unticks somebody. Without it the list only shows people. */
  onToggle?: (baId: string, name: string) => void;
};

const FOREST = "#14532d";
const FOREST_MUTED = "#166534";

/**
 * Ranked smart-match list with transparent summary + reason chips.
 * Lime accent is reserved for dark ops surfaces; light surfaces use deep forest tones.
 */
export const SmartBaMatchList: React.FC<SmartBaMatchListProps> = ({
  matches,
  surface = "ops",
  rankOffset = 0,
  done,
  pendingIds,
  selectedIds,
  onToggle,
}) => {
  const onShift = useMemo(() => ambassadorKeys(done ?? []), [done]);
  const pending = useMemo(() => ambassadorKeys(pendingIds ?? []), [pendingIds]);
  const selected = useMemo(() => ambassadorKeys(selectedIds ?? []), [selectedIds]);

  if (matches.length === 0) return null;

  const onOps = surface === "ops";
  const accent = onOps ? "var(--spark-lime)" : FOREST;
  const accentMuted = onOps ? "rgba(var(--spark-accent-rgb),0.10)" : "rgba(20, 83, 45, 0.08)";
  const rankMuted = onOps ? "rgba(var(--spark-ink-rgb),0.4)" : "rgba(20, 83, 45, 0.55)";
  const summaryColor = onOps ? "var(--spark-text-secondary)" : FOREST_MUTED;

  return (
    <div className="flex flex-col">
      {matches.map((m, i) => {
        const rank = rankOffset + i + 1;
        const key = ambassadorKey(m.baId);
        const invited = onShift.has(key);
        const busy = pending.has(key);
        const clickable = Boolean(onToggle) && !invited && !busy;
        const checked = selected.has(key) && !invited;
        const conflict = resolveCandidateConflict(m);

        return (
          <div
            key={m.baId}
            onClick={() => {
              if (clickable) onToggle?.(m.baId, m.name);
            }}
            className="flex items-center gap-3 px-5 py-3"
            style={{
              borderTop: "1px solid rgba(var(--spark-ink-rgb),0.04)",
              cursor: clickable ? "pointer" : "default",
              background: invited
                ? accentMuted
                : checked
                  ? "rgba(var(--spark-accent-rgb),0.06)"
                  : "transparent",
              opacity: invited ? 0.85 : 1,
            }}
          >
            {onToggle ? (
              <input
                type="checkbox"
                aria-label={`${m.name}, best match`}
                checked={checked}
                onChange={() => onToggle(m.baId, m.name)}
                onClick={(e) => e.stopPropagation()}
                disabled={!clickable}
                className="shrink-0 cursor-pointer"
                style={{ accentColor: accent, width: 16, height: 16 }}
              />
            ) : (
              <span
                className="mono text-xs shrink-0 text-right"
                style={{
                  width: 18,
                  color: rank === 1 ? accent : rankMuted,
                  fontWeight: rank === 1 ? 700 : 400,
                }}
              >
                {rank}
              </span>
            )}
            <div
              className="rounded-full grid place-items-center font-bold shrink-0"
              style={{
                width: 32,
                height: 32,
                background: accentMuted,
                color: accent,
                fontSize: 12,
              }}
            >
              {initials(m.name)}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium flex flex-wrap items-center gap-x-1.5 gap-y-1">
                {m.isFavorited ? (
                  <span style={{ color: accent, fontSize: 12 }} title="Favorited">
                    ★
                  </span>
                ) : null}
                <span className="min-w-0 break-words">{m.name}</span>
                {m.brandCertified ? (
                  <span
                    className="mono text-xs shrink-0"
                    style={{
                      color: summaryColor,
                      border: `1px solid ${onOps ? "var(--spark-border)" : "rgba(20,83,45,0.25)"}`,
                      borderRadius: "var(--spark-radius-control)",
                      padding: "1px 6px",
                    }}
                  >
                    Brand cert
                  </span>
                ) : null}
                {m.holdsBrandKit ? (
                  <span
                    className="mono text-xs shrink-0"
                    title={m.heldKitLabel || "Holds reusable demo kit for this brand"}
                    style={{
                      color: onOps ? "var(--spark-ok-ink)" : FOREST,
                      background: onOps ? "var(--spark-ok-bg)" : "rgba(20,83,45,0.08)",
                      border: `1px solid ${onOps ? "var(--spark-ok-border)" : "rgba(20,83,45,0.28)"}`,
                      borderRadius: "var(--spark-radius-control)",
                      padding: "1px 6px",
                    }}
                  >
                    Holds kit
                  </span>
                ) : null}
                {m.isComplianceReady === false && (m.readinessMissing?.length ?? 0) > 0 ? (
                  <span
                    className="mono text-xs font-semibold shrink-0"
                    title={`Pre-shift readiness missing: ${m.readinessMissing!.join(", ")}`}
                    style={{
                      color: "var(--spark-warn-badge-ink)",
                      background: "var(--spark-warn-bg)",
                      border: "1px solid var(--spark-warn-border)",
                      borderRadius: "var(--spark-radius-control)",
                      padding: "1px 7px",
                    }}
                  >
                    {m.readinessMissing![0]}
                    {m.readinessMissing!.length > 1
                      ? ` +${m.readinessMissing!.length - 1}`
                      : ""}
                  </span>
                ) : null}
                {invited ? null : <ConflictBadge conflict={conflict} />}
              </p>
              {conflict.kind !== "none" && conflict.summary && !invited ? (
                <p
                  className="text-xs mt-0.5 font-medium"
                  style={{
                    color:
                      conflict.kind === "double_booked"
                        ? "var(--spark-danger-ink)"
                        : "var(--spark-warn-badge-ink)",
                  }}
                >
                  {conflict.summary}
                </p>
              ) : null}
              {m.summaryReason ? (
                <p
                  className="text-xs mt-0.5 line-clamp-2"
                  style={{ color: summaryColor, fontWeight: 500 }}
                >
                  {m.summaryReason}
                </p>
              ) : null}
              <div className="flex items-center gap-1.5 flex-wrap mt-1">
                {m.reasons.map((reason, ri) => (
                  <span
                    key={ri}
                    className="mono text-xs shrink-0"
                    style={{
                      color: onOps ? "var(--spark-text-secondary)" : FOREST_MUTED,
                      background: onOps
                        ? "rgba(var(--spark-ink-rgb),0.05)"
                        : "rgba(20, 83, 45, 0.06)",
                      border: `1px solid ${onOps ? "var(--spark-border)" : "rgba(20,83,45,0.2)"}`,
                      padding: "1px 6px",
                      borderRadius: "var(--spark-radius-control)",
                    }}
                  >
                    {reason}
                  </span>
                ))}
              </div>
            </div>
            <div className="shrink-0 flex flex-col items-end gap-1" style={{ minWidth: 56 }}>
              {invited ? (
                <span
                  className="mono text-xs whitespace-nowrap"
                  style={{
                    color: accent,
                  }}
                >
                  ✓ On shift
                </span>
              ) : busy ? (
                <span
                  className="mono text-xs"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  Assigning…
                </span>
              ) : (
                <>
                  <span
                    className="mono text-[12px] font-bold leading-none"
                    style={{ color: accent }}
                    title={`Match score ${m.score} / 100`}
                  >
                    {m.score}
                  </span>
                  <div
                    className="spark-bar"
                    aria-hidden
                  >
                    <div
                      style={{ width: `${Math.max(0, Math.min(100, m.score))}%`, background: accent }}
                    />
                  </div>
                </>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
};

export default SmartBaMatchList;