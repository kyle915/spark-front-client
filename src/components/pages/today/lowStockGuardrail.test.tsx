import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { LowStockGuardrailBanner } from "./LowStockGuardrailBanner";
import {
  formatLowStockDoorLabel,
  formatShiftDayShort,
  formatShortAuditDate,
  summarizeLowStockSignal,
  type LowStockShiftItem,
} from "./lowStockGuardrail";

const SAMPLE_ALERTS: LowStockShiftItem[] = [
  {
    eventUuid: "ev-1",
    brandName: "Meadowlark",
    storeKey: "st-1",
    store: "Retail Sampling - Total Wine & More (Fort Myers)",
    city: "Fort Myers",
    state: "FL",
    localDate: "2026-12-10",
    hoursUntilStart: 1,
    riskSource: "oos_shelf",
    riskDetail:
      "Latest shelf photo (2026-11-08) flagged an out-of-stock gap · 7 facings remaining.",
    lastAuditDate: "2026-11-08",
    latestFacings: 7,
  },
  {
    eventUuid: "ev-2",
    brandName: "Meadowlark",
    storeKey: "st-2",
    store: "TOTAL WINE & MORE",
    city: "Atlanta",
    state: "GA",
    localDate: "2026-12-10",
    hoursUntilStart: 4,
    riskSource: "oos_shelf",
    riskDetail:
      "Latest shelf photo (2026-11-03) flagged an out-of-stock gap · 17 facings remaining.",
    lastAuditDate: "2026-11-03",
    latestFacings: 17,
  },
  {
    eventUuid: "ev-3",
    brandName: "Meadowlark",
    storeKey: "st-3",
    store: "HEB Mueller",
    city: "Austin",
    state: "TX",
    localDate: "2026-12-11",
    hoursUntilStart: 22,
    riskSource: "oos_shelf",
    riskDetail:
      "Latest shelf photo (2026-12-06) showed product off shelf (out of stock).",
    lastAuditDate: "2026-12-06",
    latestFacings: 0,
    distributorName: "KeHE",
  },
  {
    eventUuid: "ev-4",
    brandName: "Meadowlark",
    storeKey: "st-4",
    store: "Binny's",
    city: "North Riverside",
    state: "IL",
    localDate: "2026-12-10",
    hoursUntilStart: 5,
    riskSource: "oos_shelf",
    riskDetail:
      "Latest shelf photo (2026-10-23) flagged an out-of-stock gap · 4 facings remaining.",
    lastAuditDate: "2026-10-23",
    latestFacings: 4,
  },
  {
    eventUuid: "ev-5",
    brandName: "Meadowlark",
    storeKey: "st-5",
    store: "Total Wine & More (Orlando)",
    city: "Orlando",
    state: "FL",
    localDate: "2026-12-12",
    hoursUntilStart: 48,
    riskSource: "stockout_signal",
    riskDetail: "Low on Yuzu Ginger 4-packs as of 2026-12-02.",
    lastAuditDate: "2026-12-02",
  },
];

describe("LowStockGuardrailBanner studio hairline ledger", () => {
  it("normalizes door labels, human dates, and non-contradictory shelf signals", () => {
    expect(
      formatLowStockDoorLabel({
        store: "Retail Sampling - Total Wine & More (Fort Myers)",
        city: "Fort Myers",
      }),
    ).toBe("Total Wine & More");
    expect(
      formatLowStockDoorLabel({
        store: "TOTAL WINE & MORE",
        city: "Atlanta",
      }),
    ).toBe("Total Wine & More");
    expect(
      formatLowStockDoorLabel({
        store: "HEB Mueller",
        city: "Austin",
      }),
    ).toBe("HEB Mueller");

    expect(formatShortAuditDate("2026-11-08", 2026)).toBe("Nov 8");
    expect(formatShiftDayShort("2026-12-10")).toBe("Thu, Dec 10");

    expect(summarizeLowStockSignal(SAMPLE_ALERTS[1])).toEqual({
      statusLabel: "SKU gap",
      detailLabel: "17 facings stocked · missing slot",
      auditLabel: "Audited Nov 3",
      tone: "watch",
    });

    expect(summarizeLowStockSignal(SAMPLE_ALERTS[2])).toEqual({
      statusLabel: "Off shelf",
      detailLabel: "0 facings on prior check",
      auditLabel: "Audited Dec 6",
      tone: "urgent",
    });

    expect(summarizeLowStockSignal(SAMPLE_ALERTS[3])).toEqual({
      statusLabel: "Running low",
      detailLabel: "4 facings + shelf gap",
      auditLabel: "Audited Oct 23",
      tone: "urgent",
    });
  });

  it("renders a calm hairline spark-card ledger with human dates and progressive disclosure", () => {
    const html = renderToStaticMarkup(
      <LowStockGuardrailBanner alerts={SAMPLE_ALERTS} />,
    );
    expect(html).toContain("spark-card");
    expect(html).toContain("Confirm distributor drop before shift");
    expect(html).toContain("Copy broker note");
    expect(html).toContain("Thu, Dec 10");
    expect(html).toContain("Audited Nov 8");
    expect(html).toContain("SKU gap");
    expect(html).toContain("17 facings stocked · missing slot");
    expect(html).toContain("Show all 5 upcoming demos");
    // Raw ISO dates and noisy boilerplate should not appear in rendered copy
    expect(html).not.toContain("2026-12-10");
    expect(html).not.toContain("2026-11-08");
    expect(html).not.toContain("Retail Sampling -");
    expect(html).not.toContain("TOTAL WINE &amp; MORE");
    expect(html).not.toContain("flagged an out-of-stock gap");

    const bannerSrc = readFileSync(
      resolve(__dirname, "LowStockGuardrailBanner.tsx"),
      "utf8",
    );
    expect(bannerSrc).not.toContain("rgba(217, 119, 6");
    expect(bannerSrc).not.toContain("AlertTriangle");
  });
});
