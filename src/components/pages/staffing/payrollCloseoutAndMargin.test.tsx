import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  PAYROLL_SUMMARY_CSV_HEADER,
  payrollSummaryCsv,
} from "./payrollSummaryCsv";
import { EventPnlView, type PnlRow } from "@/components/pages/pnl/SparkPnl";
import { rollupWindowDates } from "@/components/pages/billing/unbilledRollupWindow";

const ROOT = resolve(__dirname, "../../../..");
const readSrc = (rel: string) => readFileSync(resolve(ROOT, rel), "utf8");

describe("Payroll close-out CSV, Wingspan reconciliation & expanded query", () => {
  it("exports all 9 Wingspan extras/reimbursement/payout columns with accurate totals", () => {
    for (const col of [
      "mileage_miles",
      "mileage_reimbursement",
      "extension_minutes",
      "extension_pay",
      "expense_reimbursement",
      "qualified_referrals",
      "referral_bonus",
      "high_hours_warnings",
      "total_payout",
    ]) {
      expect(PAYROLL_SUMMARY_CSV_HEADER).toContain(col);
    }

    const csv = payrollSummaryCsv({
      startDate: "2026-11-01",
      endDate: "2026-11-14",
      totalHours: 12,
      totalEstimatedPay: 360,
      totalMileageReimbursement: 20.1,
      totalExtensionPay: 15,
      totalExpenseReimbursement: 42.5,
      totalReferralBonus: 50,
      totalPayout: 487.6,
      totalHighHoursCheckWarnings: 2,
      rows: [
        {
          name: "Jordan Lee",
          phone: "512-555-0101",
          email: "jordan@example.com",
          shifts: 3,
          hours: 12,
          estimatedShifts: 0,
          estimatedPay: 360,
          shiftsMissingRate: 0,
          mileageMiles: 30,
          mileageReimbursement: 20.1,
          extensionMinutes: 30,
          extensionPay: 15,
          expenseReimbursement: 42.5,
          qualifiedReferralsCount: 1,
          referralBonus: 50,
          highHoursCheckWarnings: 2,
          totalPayout: 487.6,
        },
      ],
    });

    const [headerLine, rowLine, totalLine] = csv.split("\n");
    expect(headerLine).toContain('"mileage_miles","mileage_reimbursement"');
    expect(headerLine).toContain('"high_hours_warnings","total_payout"');
    expect(rowLine).toContain(
      '"Jordan Lee","512-555-0101","jordan@example.com",3,12,0,360.00,0,30.00,20.10,30,15.00,42.50,1,50.00,2,487.60',
    );
    expect(totalLine).toContain(
      '"TOTAL",,,3,12,0,360.00,0,30.00,20.10,30,15.00,42.50,1,50.00,2,487.60',
    );
  });

  it("queries all 15 expanded payroll fields and wires dryRun preview + Apply Paid Stamps", () => {
    const q = readSrc("src/api/queries/PayrollTimesheetQuery.ts");
    for (const f of [
      "totalMileageReimbursement",
      "totalExtensionPay",
      "totalExpenseReimbursement",
      "totalReferralBonus",
      "totalPayout",
      "totalHighHoursCheckWarnings",
      "mileageMiles",
      "mileageReimbursement",
      "extensionMinutes",
      "extensionPay",
      "expenseReimbursement",
      "qualifiedReferralsCount",
      "referralBonus",
      "highHoursCheckWarnings",
    ]) {
      expect(q).toContain(f);
    }

    const mut = readSrc("src/api/mutations/ReconcileWingspanPayrollMutation.ts");
    expect(mut).toContain("reconcileWingspanPayrollApprovals");
    expect(mut).toContain("$dryRun: Boolean!");

    const page = readSrc("src/components/pages/staffing/SparkPayroll.tsx");
    expect(page).toContain("Reconcile Wingspan Payouts");
    expect(page).toContain("Apply Paid Stamps");
    expect(page).toContain("dryRun: true");
    expect(page).toContain("dryRun: false");
  });
});

describe("Live agency gross margin on /pnl and /campaign-cost", () => {
  const marginRows: PnlRow[] = [
    {
      uuid: "ev-invoiced",
      date: "2026-11-10",
      name: "Sprouts Austin",
      baCount: 2,
      hours: 8,
      laborCost: 240,
      spend: 60,
      totalCost: 300,
      estimated: false,
      missingRates: 0,
      billableRevenue: 600,
      invoicedRevenue: 600,
      grossMargin: 300,
      grossMarginPct: 50,
      isBilled: true,
    },
    {
      uuid: "ev-estimated",
      date: "2026-11-12",
      name: "H-E-B Mueller",
      baCount: 2,
      hours: 8,
      laborCost: 250,
      spend: 50,
      totalCost: 300,
      estimated: false,
      missingRates: 0,
      billableRevenue: 500,
      invoicedRevenue: null,
      grossMargin: 200,
      grossMarginPct: 40,
      isBilled: false,
    },
    {
      uuid: "ev-unbilled",
      date: "2026-11-14",
      name: "Whole Foods Domain",
      baCount: 1,
      hours: 4,
      laborCost: 120,
      spend: 0,
      totalCost: 120,
      estimated: false,
      missingRates: 0,
      billableRevenue: null,
      invoicedRevenue: null,
      grossMargin: null,
      grossMarginPct: null,
      isBilled: false,
    },
  ];

  it("renders Billable revenue, Gross margin ($ + %), Unbilled shifts KPI, and Invoiced/Estimated/Unbilled badges", () => {
    const html = renderToStaticMarkup(
      <EventPnlView rows={marginRows} start="2026-11-01" end="2026-11-30" />,
    );

    expect(html).toContain("Billable revenue");
    expect(html).toContain("$1,100");
    expect(html).toContain("Gross margin");
    expect(html).toContain("$380");
    expect(html).toContain("34.5%");
    expect(html).toContain("Unbilled shifts");
    expect(html).toContain("Invoiced");
    expect(html).toContain("Estimated");
    expect(html).toContain("Unbilled");
    expect(html).toContain("Unbilled only");

    const unbilledOnly = renderToStaticMarkup(
      <EventPnlView
        rows={marginRows}
        start="2026-11-01"
        end="2026-11-30"
        initialUnbilledOnly
      />,
    );
    expect(unbilledOnly).not.toContain("Sprouts Austin");
    expect(unbilledOnly).toContain("H-E-B Mueller");
    expect(unbilledOnly).toContain("Whole Foods Domain");
  });

  it("queries and displays live revenue, gross margin %, and unbilled exposure on /campaign-cost", () => {
    const q = readSrc("src/api/queries/CampaignCostQuery.ts");
    for (const f of [
      "billableRevenue",
      "invoicedRevenue",
      "grossMargin",
      "grossMarginPct",
      "unbilledEventsCount",
      "unbilledEstimatedRevenue",
    ]) {
      expect(q).toContain(f);
    }

    const page = readSrc("src/components/pages/staffing/SparkCampaignCost.tsx");
    expect(page).toContain("Billable revenue");
    expect(page).toContain("Gross margin");
    expect(page).toContain("Unbilled exposure");
    expect(page).toContain("unbilledEstimatedRevenue");
  });
});

describe("Unbilled revenue rollup on /billing & multi-brand Job Board admin UI", () => {
  it("computes deterministic rollup window date bounds", () => {
    const ref = new Date(2026, 10, 15); // Nov 15, 2026
    expect(rollupWindowDates("30d", ref)).toEqual({
      startDate: "2026-10-17",
      endDate: "2026-11-15",
    });
    expect(rollupWindowDates("90d", ref)).toEqual({
      startDate: "2026-08-18",
      endDate: "2026-11-15",
    });
    expect(rollupWindowDates("quarter", ref)).toEqual({
      startDate: "2026-10-01",
      endDate: "2026-11-15",
    });
    expect(rollupWindowDates("ytd", ref)).toEqual({
      startDate: "2026-01-01",
      endDate: "2026-11-15",
    });
  });

  it("isolates staff-only Unbilled Completed Shifts inside ErrorBoundary + Suspense with Generate Draft", () => {
    const q = readSrc("src/api/queries/UnbilledRevenueRollupQuery.ts");
    expect(q).toContain("unbilledRevenueRollup");
    expect(q).toContain("totalUnbilledEvents");
    expect(q).toContain("totalEstimatedRevenue");

    const billing = readSrc("src/components/pages/billing/SparkBilling.tsx");
    expect(billing).toContain("<ErrorBoundary fallback={null}>");
    expect(billing).toContain("<Suspense fallback={null}>");
    expect(billing).toContain("Unbilled Completed Shifts");
    expect(billing).toContain("Generate Draft");
  });

  it("wires enableJobBoard, jobBoardWaitlist, pay rates, and shiftKind in admin JobBoardPanel", () => {
    const panel = readSrc("src/field/JobBoardPanel.tsx");
    expect(panel).toContain("enableJobBoard");
    expect(panel).toContain("Turn on the job board");
    expect(panel).toContain("jobBoardWaitlist");
    expect(panel).toContain("hourlyRate");
    expect(panel).toContain("estimatedPayout");
    expect(panel).toContain("shiftKind");
    expect(panel).toContain("waitlistCount");
    expect(panel).toContain("Backup waitlist");

    const pub = readSrc("src/public/jobs/PublicJobBoard.tsx");
    expect(pub).toContain("Referred by");
    expect(pub).toContain("referralCode");
    expect(pub).toContain("/waitlist");
    expect(pub).toContain("Join Backup Waitlist");
  });
});
