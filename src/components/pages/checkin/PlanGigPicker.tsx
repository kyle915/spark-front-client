import type { CSSProperties, RefObject } from "react";
import {
  PLAN_GIG_MISSING_ERROR,
  PLAN_GIG_NONE,
  planGigQuestion,
  planGigTimes,
  type PlanGig,
} from "./planGigs";
import {
  formatMilesForConfirm,
  haversineMiles,
  isFiniteLatLng,
  type LatLng,
} from "./storeProximity";

const option = (selected: boolean, accent: string): CSSProperties => ({
  display: "block",
  width: "100%",
  textAlign: "left",
  padding: "12px 14px",
  borderRadius: "var(--spark-radius-control)",
  border: selected ? `2px solid ${accent}` : "1px solid #e1e5e6",
  background: selected ? "rgba(255,255,255,0.95)" : "#fff",
  cursor: "pointer",
});

function gigDistanceMiles(gig: PlanGig, gps: LatLng | null | undefined): number | null {
  if (!isFiniteLatLng(gps)) return null;
  if (gig.lat == null || gig.lng == null) return null;
  const point = { lat: Number(gig.lat), lng: Number(gig.lng) };
  if (!isFiniteLatLng(point)) return null;
  return haversineMiles(gps, point);
}

/** "Is this one of today's scheduled events?" — required once listed. */
export default function PlanGigPicker({
  gigs,
  value,
  onChange,
  accent,
  missing,
  eventDate,
  today,
  pickerRef,
  gps = null,
}: {
  gigs: PlanGig[];
  value: string;
  onChange: (value: string) => void;
  accent: string;
  missing: boolean;
  eventDate: string;
  today: string;
  pickerRef: RefObject<HTMLDivElement | null>;
  gps?: LatLng | null;
}) {
  if (!gigs.length) return null;
  const selectedGig = value && value !== PLAN_GIG_NONE
    ? gigs.find((g) => g.id === value) ?? null
    : null;
  const selectedDist = selectedGig ? gigDistanceMiles(selectedGig, gps) : null;
  return (
    <div
      ref={pickerRef}
      tabIndex={-1}
      role="radiogroup"
      aria-labelledby="spark-checkin-plan-gig-title"
      style={{
        margin: "22px -12px 0",
        padding: 10,
        borderRadius: "var(--spark-radius-control)",
        border: `2px solid ${missing ? "#ab3a0c" : "transparent"}`,
        background: missing ? "rgba(239,90,42,0.06)" : "transparent",
        outline: "none",
      }}
    >
      <h2
        id="spark-checkin-plan-gig-title"
        style={{ fontSize: 16, fontWeight: 700, margin: 0 }}
      >
        {planGigQuestion(eventDate, today)}
      </h2>
      <p style={{ fontSize: 13, margin: "2px 0 14px", color: "#5b6469" }}>
        Pick it so your hours and recap count toward that event.
      </p>
      {missing ? (
        <p role="alert" style={{ color: "#ab3a0c", fontSize: 13, fontWeight: 700, margin: "-6px 0 12px" }}>
          {PLAN_GIG_MISSING_ERROR}
        </p>
      ) : null}
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        {gigs.map((gig) => {
          const selected = value === gig.id;
          const dist = gigDistanceMiles(gig, gps);
          const distLabel =
            dist !== null ? `${dist < 0.1 ? "<0.1" : formatMilesForConfirm(dist)} mi` : null;
          const detail = [planGigTimes(gig), gig.area, gig.typeLabel].filter(Boolean).join(" · ");
          return (
            <button
              key={gig.id}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => onChange(gig.id)}
              style={option(selected, accent)}
            >
              <div style={{ fontSize: 15, fontWeight: 700, color: "#171a1c" }}>{gig.name}</div>
              {detail || distLabel ? (
                <div
                  style={{
                    fontSize: 13,
                    color: "#5b6469",
                    marginTop: 2,
                    display: "flex",
                    alignItems: "center",
                    flexWrap: "wrap",
                    gap: 6,
                  }}
                >
                  {detail ? <span>{detail}</span> : null}
                  {distLabel ? (
                    <span
                      data-testid={`plan-gig-distance-${gig.id}`}
                      style={{
                        fontSize: 12,
                        fontWeight: 700,
                        padding: "1px 7px",
                        borderRadius: "var(--spark-radius-control)",
                        background:
                          dist !== null && dist <= 2
                            ? "rgba(23, 104, 62, 0.11)"
                            : "rgba(180, 83, 9, 0.12)",
                        color: dist !== null && dist <= 2 ? "#17683e" : "#92400e",
                        fontVariantNumeric: "tabular-nums",
                      }}
                    >
                      {distLabel}
                    </span>
                  ) : null}
                </div>
              ) : null}
            </button>
          );
        })}
        <button
          type="button"
          role="radio"
          aria-checked={value === PLAN_GIG_NONE}
          onClick={() => onChange(PLAN_GIG_NONE)}
          style={option(value === PLAN_GIG_NONE, accent)}
        >
          <div style={{ fontSize: 15, fontWeight: 700, color: "#171a1c" }}>
            No, a different event
          </div>
        </button>
      </div>
      {selectedDist !== null && selectedDist > 2 ? (
        <div
          role="status"
          data-testid="plan-gig-distance-warning"
          style={{
            marginTop: 10,
            padding: "10px 12px",
            borderRadius: "var(--spark-radius-control)",
            background: "#fffbeb",
            border: "1px solid rgba(180, 83, 9, 0.35)",
            color: "#92400e",
            fontSize: 13,
            lineHeight: 1.45,
          }}
        >
          {`This scheduled stop looks ~${formatMilesForConfirm(selectedDist)} mi from your current GPS — double-check it's the right store.`}
        </div>
      ) : null}
    </div>
  );
}
