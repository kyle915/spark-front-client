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
        borderRadius: "var(--spark-radius-control)",
        background: "#f8f9f9",
        border: "1px solid #e1e5e6",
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
          borderBottom: "1px dashed #d5d9da",
        }}
      >
        <span
          className="mono"
          style={{
            fontSize: 12.5,
            fontWeight: 700,
            color: "#5b6469",
          }}
        >
          Shift Receipt
        </span>
        <span
          style={{
            fontSize: 12,
            fontWeight: 600,
            padding: "2px 8px",
            borderRadius: "var(--spark-radius-control)",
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
                fontSize: 12.5,
                color: "#5b6469",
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
                color: c.value === "No punch" ? "#b45309" : "#171a1c",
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
            borderTop: "1px dashed #d5d9da",
            fontSize: 12.5,
            color: "#5b6469",
            lineHeight: 1.45,
          }}
        >
          {dateAndPlace ? <div>{dateAndPlace}</div> : null}
          {punchLine ? (
            <div className="tab-num" style={{ color: "#5b6469", marginTop: 2 }}>
              {punchLine}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
};

export default ShiftReceiptCard;
