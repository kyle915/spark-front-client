import React from "react";
import type { ShiftReceiptMetrics } from "./checkinReceiptAndSync";

export const ShiftReceiptCard: React.FC<{
  metrics: ShiftReceiptMetrics;
  dateAndPlace?: string;
  punchLine?: string;
}> = ({ metrics, dateAndPlace, punchLine }) => {
  const cells = !metrics.showSamplesAndPhotos
    ? [{ label: "Hours logged", value: metrics.hoursLabel }]
    : metrics.showSamples === false
      ? [
          { label: "Hours", value: metrics.hoursLabel },
          { label: "Photos", value: metrics.photosLabel },
        ]
      : [
          { label: "Hours", value: metrics.hoursLabel },
          { label: "Samples", value: metrics.samplesLabel },
          { label: "Photos filed", value: metrics.photosLabel },
        ];

  return (
    <div
      role="region"
      aria-label="Shift receipt summary"
      style={{
        marginTop: 14,
        padding: "14px 16px",
        borderRadius: 14,
        background: "#fafaf9",
        border: "1px solid #e7e5e4",
        textAlign: "left",
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
          paddingBottom: 10,
          borderBottom: "1px dashed #d6d3d1",
        }}
      >
        <span
          className="mono"
          style={{
            fontSize: 10.5,
            fontWeight: 700,
            letterSpacing: "0.14em",
            textTransform: "uppercase",
            color: "#57534e",
          }}
        >
          Shift Receipt
        </span>
        <span
          style={{
            fontSize: 11,
            fontWeight: 600,
            padding: "2px 8px",
            borderRadius: 999,
            background: metrics.statusBadge.includes("Offline")
              ? "#fef3c7"
              : "#ecfdf5",
            color: metrics.statusBadge.includes("Offline")
              ? "#92400e"
              : "#065f46",
          }}
        >
          {metrics.statusBadge}
        </span>
      </div>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: `repeat(${cells.length}, minmax(0, 1fr))`,
          gap: 10,
          padding: "12px 0",
        }}
      >
        {cells.map((c) => (
          <div key={c.label} style={{ minWidth: 0 }}>
            <div
              style={{
                fontSize: 11.5,
                color: "#78716c",
                fontWeight: 500,
              }}
            >
              {c.label}
            </div>
            <div
              className="tab-num"
              style={{
                fontSize: 19,
                fontWeight: 800,
                color: c.value === "No punch" ? "#b45309" : "#1c1917",
                letterSpacing: "-0.02em",
                marginTop: 2,
              }}
            >
              {c.value}
            </div>
          </div>
        ))}
      </div>

      {dateAndPlace || punchLine ? (
        <div
          style={{
            paddingTop: 10,
            borderTop: "1px dashed #d6d3d1",
            fontSize: 12.5,
            color: "#57534e",
            lineHeight: 1.45,
          }}
        >
          {dateAndPlace ? <div>{dateAndPlace}</div> : null}
          {punchLine ? (
            <div className="tab-num" style={{ color: "#78716c", marginTop: 2 }}>
              {punchLine}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
};

export default ShiftReceiptCard;
