import type { CheckinStep } from "./checkinSteps";
import { inkOnAccent, safeButtonAccent } from "./checkinStyles";
import { StepTrack } from "@/motion/ProgressMoments";

/** Compact progress row for the check-in page. Purely informational. */
export const CheckinStepBar: React.FC<{ steps: CheckinStep[]; accent: string }> = ({
  steps,
  accent,
}) => {
  const safeAccent = safeButtonAccent(accent);
  const checkInk = inkOnAccent(safeAccent);
  return (
    <div className="spark-checkin-step-bar" style={{ marginBottom: 14 }}>
      <StepTrack
        steps={steps}
        accent={safeAccent}
        checkInk={checkInk}
        ariaLabel="Check-in progress"
      />
    </div>
  );
};

export default CheckinStepBar;
