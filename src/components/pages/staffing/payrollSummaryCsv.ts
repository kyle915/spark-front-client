import { displayEmail, displayPhone } from "@/utils/personDisplay";

export const PAYROLL_SUMMARY_CSV_HEADER = [
  "BA",
  "Phone",
  "Email",
  "Shifts",
  "Hours",
  "Estimated shifts",
  "Est. pay",
  "Shifts missing rate",
  "mileage_miles",
  "mileage_reimbursement",
  "extension_minutes",
  "extension_pay",
  "expense_reimbursement",
  "qualified_referrals",
  "referral_bonus",
  "high_hours_warnings",
  "total_payout",
] as const;

export type PayrollCsvRow = {
  readonly name: string;
  readonly phone?: string | null;
  readonly email?: string | null;
  readonly shifts: number;
  readonly hours: number;
  readonly estimatedShifts: number;
  readonly estimatedPay?: number | null;
  readonly shiftsMissingRate: number;
  readonly mileageMiles: number;
  readonly mileageReimbursement: number;
  readonly extensionMinutes: number;
  readonly extensionPay: number;
  readonly expenseReimbursement: number;
  readonly qualifiedReferralsCount: number;
  readonly referralBonus: number;
  readonly highHoursCheckWarnings: number;
  readonly totalPayout?: number | null;
};

export type PayrollCsvSheet = {
  readonly startDate: string;
  readonly endDate: string;
  readonly totalHours: number;
  readonly totalEstimatedPay?: number | null;
  readonly totalMileageReimbursement: number;
  readonly totalExtensionPay: number;
  readonly totalExpenseReimbursement: number;
  readonly totalReferralBonus: number;
  readonly totalPayout?: number | null;
  readonly totalHighHoursCheckWarnings: number;
  readonly rows: readonly PayrollCsvRow[];
};

const csvNum = (n: number | null | undefined, decimals = 2): string =>
  n == null ? "" : n.toFixed(decimals);

export function payrollSummaryCsv(sheet: PayrollCsvSheet): string {
  const esc = (v: string) => `"${String(v).replace(/"/g, '""')}"`;
  const lines = [PAYROLL_SUMMARY_CSV_HEADER.map(esc).join(",")];
  let totalShifts = 0;
  let totalEstimatedShifts = 0;
  let totalMissingRates = 0;
  let totalMiles = 0;
  let totalExtMinutes = 0;
  let totalReferrals = 0;

  for (const r of sheet.rows) {
    totalShifts += r.shifts;
    totalEstimatedShifts += r.estimatedShifts;
    totalMissingRates += r.shiftsMissingRate;
    totalMiles += r.mileageMiles;
    totalExtMinutes += r.extensionMinutes;
    totalReferrals += r.qualifiedReferralsCount;
    lines.push(
      [
        esc(r.name),
        esc(r.phone || displayPhone(null, r.email)),
        esc(displayEmail(r.email)),
        String(r.shifts),
        String(r.hours),
        String(r.estimatedShifts),
        csvNum(r.estimatedPay),
        String(r.shiftsMissingRate),
        csvNum(r.mileageMiles),
        csvNum(r.mileageReimbursement),
        String(r.extensionMinutes),
        csvNum(r.extensionPay),
        csvNum(r.expenseReimbursement),
        String(r.qualifiedReferralsCount),
        csvNum(r.referralBonus),
        String(r.highHoursCheckWarnings),
        csvNum(r.totalPayout),
      ].join(","),
    );
  }
  lines.push(
    [
      esc("TOTAL"),
      "",
      "",
      String(totalShifts),
      String(sheet.totalHours),
      String(totalEstimatedShifts),
      csvNum(sheet.totalEstimatedPay),
      String(totalMissingRates),
      csvNum(totalMiles),
      csvNum(sheet.totalMileageReimbursement),
      String(totalExtMinutes),
      csvNum(sheet.totalExtensionPay),
      csvNum(sheet.totalExpenseReimbursement),
      String(totalReferrals),
      csvNum(sheet.totalReferralBonus),
      String(sheet.totalHighHoursCheckWarnings),
      csvNum(sheet.totalPayout),
    ].join(","),
  );
  return lines.join("\n");
}
