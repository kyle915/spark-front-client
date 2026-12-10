import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  computeRebateReturnMetrics,
  formatRebateTrialRoiBrief,
  rebateRowReturnMultiple,
} from "./clientRebatesHelpers";

describe("clientRebatesHelpers — ROAS, Cost per Verified Buyer & ROI Brief", () => {
  it("computes Verified Retail Return on paid and committed bases and effective Cost per Verified Buyer", () => {
    const paid = computeRebateReturnMetrics({
      sampledConsumers: 500,
      submitted: 100,
      validated: 84,
      paid: 63,
      rebatePaid: 315,
      rebateCommitted: 105,
      receiptPurchaseTotal: 1512,
      costPerVerifiedBuyer: 3.75,
    });
    expect(paid.verifiedRetailReturnMultiple).toBeCloseTo(4.8, 2);
    expect(paid.returnBasis).toBe("paid");
    expect(paid.effectiveCostPerVerifiedBuyer).toBeCloseTo(3.75, 2);
    expect(paid.netIncrementalRetailDollars).toBeCloseTo(1197, 2);

    // Falls back to rebateCommitted when payouts haven't settled yet, and computes cost/buyer
    const committed = computeRebateReturnMetrics({
      sampledConsumers: 200,
      submitted: 40,
      validated: 30,
      paid: 0,
      rebatePaid: 0,
      rebateCommitted: 150,
      receiptPurchaseTotal: 450,
      costPerVerifiedBuyer: null,
    });
    expect(committed.verifiedRetailReturnMultiple).toBeCloseTo(3.0, 2);
    expect(committed.returnBasis).toBe("committed");
    expect(committed.effectiveCostPerVerifiedBuyer).toBeCloseTo(5.0, 2);
    expect(committed.netIncrementalRetailDollars).toBeCloseTo(300, 2);

    // Zero spend / zero rebate returns null safely
    const empty = computeRebateReturnMetrics({
      sampledConsumers: 0,
      submitted: 0,
      validated: 0,
      paid: 0,
      rebatePaid: 0,
      rebateCommitted: 0,
      receiptPurchaseTotal: 0,
      costPerVerifiedBuyer: null,
    });
    expect(empty).toEqual({
      verifiedRetailReturnMultiple: null,
      returnBasis: null,
      effectiveCostPerVerifiedBuyer: null,
      netIncrementalRetailDollars: null,
    });
  });

  it("computes per-row return multiples safely", () => {
    expect(rebateRowReturnMultiple(420, 100)).toBeCloseTo(4.2, 2);
    expect(rebateRowReturnMultiple(420, 0)).toBeNull();
    expect(rebateRowReturnMultiple(0, 100)).toBeNull();
  });

  it("formats an executive Rebate & Trial ROI Brief with stores and SKUs", () => {
    const brief = formatRebateTrialRoiBrief({
      startDate: "2026-09-10",
      endDate: "2026-12-10",
      campaignName: "Fall BOGO Trial",
      sampledConsumers: 800,
      submitted: 120,
      validated: 96,
      paid: 80,
      rebatePaid: 400,
      rebateCommitted: 80,
      receiptPurchaseTotal: 1920,
      costPerVerifiedBuyer: 4.17,
      redemptionRatePct: 15,
      approvalRatePct: 80,
      medianDaysToRedeem: 2,
      topStores: [
        {
          storeName: "H-E-B Mueller",
          validated: 32,
          rebatePaid: 128,
          receiptPurchaseTotal: 640,
        },
      ],
      topProducts: [
        {
          productName: "Severed Lime 8pk",
          validated: 50,
          rebatePaid: 200,
          receiptPurchaseTotal: 1000,
        },
      ],
    });
    expect(brief).toContain(
      "Rebate & Trial ROI Brief (2026-09-10 to 2026-12-10) — Fall BOGO Trial",
    );
    expect(brief).toContain("Verified Retail Return: 4.8×");
    expect(brief).toContain("Cost per Verified Buyer: $4.17");
    expect(brief).toContain("800 sampled → 120 submitted (15% redemption)");
    expect(brief).toContain("H-E-B Mueller: 32 verified · $640.00 retail spend (5.0× return)");
    expect(brief).toContain("Severed Lime 8pk: 50 verified · $1,000.00 retail spend (5.0× return)");
  });

  it("wires Verified Retail Return KPI, Cost per Verified Buyer, Copy Brief, and row return multiples into ClientRebatesPage", () => {
    const src = readFileSync(
      resolve(__dirname, "./ClientRebatesPage.tsx"),
      "utf8",
    );
    expect(src).toContain("data-testid={card.testId}");
    expect(src).toContain('"rebates-verified-return-kpi"');
    expect(src).toContain('"rebates-cost-per-buyer-kpi"');
    expect(src).toContain('data-testid="rebates-copy-roi-brief-btn"');
    expect(src).toContain("Retail Basket per $1 Rebate");
    expect(src).toContain("rebateRowReturnMultiple");
  });
});
