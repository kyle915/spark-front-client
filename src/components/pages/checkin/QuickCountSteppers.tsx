import { useState, type CSSProperties } from "react";
import { OdometerReadout } from "@/motion/OdometerStepper";
import { stepNumericInput } from "./oneHandedCheckin";

const STEPS = [1, 5, 10] as const;

const pillStyle: CSSProperties = {
  minHeight: 44,
  minWidth: 44,
  padding: "6px 12px",
  borderRadius: "var(--spark-radius-control)",
  border: "1px solid #d5d9da",
  background: "#f2f4f4",
  color: "#171a1c",
  fontSize: 13.5,
  fontWeight: 700,
  cursor: "pointer",
  touchAction: "manipulation",
  userSelect: "none",
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
};

export function QuickCountSteppers({
  value,
  onChange,
  ariaPrefix,
  compact = false,
  showReadout = true,
}: {
  value: string | undefined;
  onChange: (next: string) => void;
  ariaPrefix: string;
  compact?: boolean;
  /** Set false when a numeric <input> already sits directly beside these steppers. */
  showReadout?: boolean;
}) {
  const [pulse, setPulse] = useState<{ delta: number; seq: number } | null>(
    null,
  );
  const parsed = Number(value ?? 0);
  const numericVal =
    Number.isFinite(parsed) && parsed > 0 ? Math.round(parsed) : 0;

  const triggerStep = (delta: number) => {
    setPulse((prev) => ({ delta, seq: (prev?.seq ?? 0) + 1 }));
    onChange(stepNumericInput(value, delta));
  };

  const sizedStyle: CSSProperties = compact
    ? { ...pillStyle, minHeight: 44, minWidth: 44, padding: "6px 10px", fontSize: 13 }
    : pillStyle;

  return (
    <div
      role="group"
      aria-label={`Quick count buttons for ${ariaPrefix}`}
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 6,
        flexWrap: "wrap",
      }}
    >
      {showReadout ? <OdometerReadout value={numericVal} compact={compact} /> : null}
      {numericVal > 0 ? (
        <button
          key={pulse?.delta === -1 ? `minus-${pulse.seq}` : "minus"}
          type="button"
          onClick={() => triggerStep(-1)}
          aria-label={`Subtract 1 from ${ariaPrefix}`}
          className={pulse?.delta === -1 ? "spark-stepper-pop" : undefined}
          style={sizedStyle}
        >
          −1
        </button>
      ) : null}
      {STEPS.map((delta) => (
        <button
          key={pulse?.delta === delta ? `plus-${delta}-${pulse.seq}` : delta}
          type="button"
          onClick={() => triggerStep(delta)}
          aria-label={`Add ${delta} to ${ariaPrefix}`}
          className={pulse?.delta === delta ? "spark-stepper-pop" : undefined}
          style={sizedStyle}
        >
          +{delta}
        </button>
      ))}
    </div>
  );
}

export default QuickCountSteppers;
