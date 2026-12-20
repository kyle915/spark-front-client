import { graphql } from "react-relay";
import { parseLocaleNumber } from "@/utils";

/**
 * Set or update the hourly pay rate for a single shift assignment directly
 * from the expanded payroll timesheet row without leaving /payroll.
 */
export const SetShiftPayrollRateMutation = graphql`
  mutation SetShiftPayrollRateMutation(
    $eventUuid: String!
    $ambassadorUuid: String!
    $hourlyRate: Float!
  ) {
    setShiftPayrollRate(
      eventUuid: $eventUuid
      ambassadorUuid: $ambassadorUuid
      hourlyRate: $hourlyRate
    ) {
      ok
      eventUuid
      ambassadorUuid
      hourlyRate
      message
    }
  }
`;

export const PAYROLL_RATE_PRESETS = [25, 30, 35, 40] as const;
export const MIN_PAYROLL_HOURLY_RATE = 0.01;
export const MAX_PAYROLL_HOURLY_RATE = 500;

export function formatHourlyRateNumber(rate: number): string {
  const rounded = Math.round(rate * 100) / 100;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(2);
}

export function formatHourlyRateLabel(rate: number): string {
  return `$${formatHourlyRateNumber(rate)}/h`;
}

export function validatePayrollHourlyRate(
  raw: string | number,
): { valid: true; rate: number } | { valid: false; error: string } {
  const cleaned =
    typeof raw === "number"
      ? String(raw)
      : raw.trim().replace(/^\$/, "").replace(/\/h(?:r)?$/i, "").trim();
  if (!cleaned) {
    return { valid: false, error: "Enter an hourly rate." };
  }
  const parsed = typeof raw === "number" ? raw : parseLocaleNumber(cleaned);
  if (
    parsed === null ||
    !Number.isFinite(parsed) ||
    parsed < MIN_PAYROLL_HOURLY_RATE
  ) {
    return {
      valid: false,
      error: `Rate must be greater than $0 (min $${MIN_PAYROLL_HOURLY_RATE.toFixed(2)}/h).`,
    };
  }
  if (parsed > MAX_PAYROLL_HOURLY_RATE) {
    return {
      valid: false,
      error: `Rate cannot exceed $${MAX_PAYROLL_HOURLY_RATE}/h.`,
    };
  }
  return { valid: true, rate: Math.round(parsed * 100) / 100 };
}

export interface CommitShiftPayrollRateArgs {
  rawValue: string | number;
  eventUuid: string;
  ambassadorUuid: string;
  commit: (config: {
    variables: {
      eventUuid: string;
      ambassadorUuid: string;
      hourlyRate: number;
    };
    onCompleted?: (resp: {
      readonly setShiftPayrollRate?: {
        readonly ok: boolean;
        readonly hourlyRate: number;
        readonly message: string;
      } | null;
    }) => void;
    onError?: (err: Error) => void;
  }) => unknown;
  onSuccess: (appliedRate: number) => void;
  onError: (message: string) => void;
}

export function commitShiftPayrollRate({
  rawValue,
  eventUuid,
  ambassadorUuid,
  commit,
  onSuccess,
  onError,
}: CommitShiftPayrollRateArgs): boolean {
  const result = validatePayrollHourlyRate(rawValue);
  if (!result.valid) {
    onError(result.error);
    return false;
  }
  commit({
    variables: {
      eventUuid,
      ambassadorUuid,
      hourlyRate: result.rate,
    },
    onCompleted: (resp) => {
      const payload = resp?.setShiftPayrollRate;
      if (payload?.ok) {
        const appliedRate =
          typeof payload.hourlyRate === "number" && payload.hourlyRate > 0
            ? payload.hourlyRate
            : result.rate;
        onSuccess(appliedRate);
      } else {
        onError(payload?.message || "Couldn't save shift rate.");
      }
    },
    onError: (err) => {
      onError(err?.message || "Couldn't save shift rate.");
    },
  });
  return true;
}
