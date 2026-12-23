import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  autoMapBulkHeaders,
  buildNormalizedBulkRows,
  headersMatchCanonicalTemplate,
} from "@/requests/bulkColumnMapper";
import { groupRecommendations, insightLabel } from "@/lib/storeInsights";
import { formatDistributorScopeLabel } from "@/layout/distributorScopeLabel";
import { routeAskSparkPrompts } from "@/components/ai/routeAskSparkPrompts";

const readSrc = (rel: string) =>
  readFileSync(resolve(__dirname, "../../../", rel), "utf8");

describe("Track C frontend intelligence & workflow upgrades", () => {
  it("auto-maps arbitrary broker/distributor headers and normalizes rows", () => {
    const brokerHeaders = [
      "Demo Date",
      "Start",
      "End",
      "Street Address",
      "Store #",
      "Banner",
      "Account Name",
      "City",
      "ST",
      "Broker",
      "Store Manager",
      "Phone",
    ];
    expect(headersMatchCanonicalTemplate(brokerHeaders)).toBe(false);

    const mapped = autoMapBulkHeaders(brokerHeaders);
    expect(mapped.date).toBe("Demo Date");
    expect(mapped.start_time).toBe("Start");
    expect(mapped.end_time).toBe("End");
    expect(mapped.address).toBe("Street Address");
    expect(mapped.store_number).toBe("Store #");
    expect(mapped.retailer_name).toBe("Banner");
    expect(mapped.name).toBe("Account Name");
    expect(mapped.city).toBe("City");
    expect(mapped.state).toBe("ST");
    expect(mapped.distributor_name).toBe("Broker");
    expect(mapped.store_manager_name).toBe("Store Manager");
    expect(mapped.store_manager_phone).toBe("Phone");

    const normalized = buildNormalizedBulkRows(
      [
        {
          "Demo Date": "12/15/2026",
          Start: "11:00",
          End: "15:00",
          "Street Address": "525 N Lamar Blvd",
          "Store #": "101",
          Banner: "Whole Foods",
          "Account Name": "Whole Foods Lamar",
          City: "Austin",
          ST: "TX",
          Broker: "UNFI",
          "Store Manager": "Alex Rivera",
          Phone: "512-555-0199",
        },
        {
          "Demo Date": "",
          Start: "",
          End: "",
          "Street Address": "",
          "Store #": "",
        },
      ],
      mapped,
      "needs_scheduling",
    );
    expect(normalized).toHaveLength(1);
    expect(normalized[0]).toMatchObject({
      date: "12/15/2026",
      start_time: "11:00",
      end_time: "15:00",
      address: "525 N Lamar Blvd",
      store_number: "101",
      retailer_name: "Whole Foods",
      distributor_name: "UNFI",
      scheduling_status: "needs_scheduling",
    });

    expect(
      headersMatchCanonicalTemplate([
        "date",
        "start_time",
        "end_time",
        "address",
        "store_number",
      ]),
    ).toBe(true);
  });

  it("maps and groups all 5 Track C weekly insight codes cleanly", () => {
    expect(insightLabel("msrp_price_drift")).toBe("Price drift");
    expect(insightLabel("market_stock_runway")).toBe("Stock runway");
    expect(insightLabel("store_fatigue_rebook")).toBe("Repeat visits");
    expect(insightLabel("sku_retailer_mismatch")).toBe("Strong product");
    expect(insightLabel("rebate_budget_cap")).toBe("Rebate cap");

    const { goBack, fix } = groupRecommendations([
      { id: "1", code: "sku_retailer_mismatch", isDraft: false },
      { id: "2", code: "store_fatigue_rebook", isDraft: false },
    ]);
    expect(goBack.map((i) => i.id)).toEqual(["1"]);
    expect(fix.map((i) => i.id)).toEqual(["2"]);
  });

  it("formats Distributor View topbar scope badges cleanly", () => {
    expect(formatDistributorScopeLabel([])).toBe("Distributor View");
    expect(formatDistributorScopeLabel(["UNFI"])).toBe("Distributor View · UNFI");
    expect(formatDistributorScopeLabel(["UNFI", "KeHE"])).toBe(
      "Distributor View · UNFI +1",
    );
  });

  it("surfaces Track C Ask Spark prompts for inventory, rebates, and Admin Ops", () => {
    expect(routeAskSparkPrompts("/inventory", true).join(" ")).toContain(
      "stock runway",
    );
    expect(routeAskSparkPrompts("/rebates", true).join(" ")).toContain("rebate");
    expect(routeAskSparkPrompts("/", false).join(" ")).toContain("SLA breaches");
  });

  it("wires Track C C1, C2, and C3 surfaces while preserving lazy-load & design guardrails", () => {
    const shelfVoice = readSrc("components/pages/reports/ShelfVoicePage.tsx");
    expect(shelfVoice).toContain("<VoiceIntelligencePanel");
    expect(shelfVoice).not.toContain("Sparkles");

    const reports = readSrc("components/pages/reports/SparkReports.tsx");
    expect(reports).toContain("<VoiceIntelligencePanel");

    const weekly = readSrc("components/ai/WeeklySummaryCard.tsx");
    // The staff-only narration never reaches a brand.
    expect(weekly).not.toContain("tenantWeeklyNarration");

    const host = readSrc("components/ai/AskSparkHost.tsx");
    expect(host).toContain("Boolean(activeTenantId) || !isClient");

    const askAi = readSrc("components/ai/AskAiModal.tsx");
    expect(askAi).toContain("streamBrandChat");
    expect(askAi).toContain("Ops · All Brands");
    expect(askAi).not.toContain("AskSparkHelpMutation");

    const calendar = readSrc("components/pages/calendar/SparkCalendar.tsx");
    expect(calendar).toContain("RescheduleEventMutation");
    expect(calendar).toContain("onDropShift");
    expect(calendar).not.toContain("#c5f546");

    const bulk = readSrc("requests/SparkBulkUpload.tsx");
    expect(bulk).toContain("SMART COLUMN MAPPER");
    expect(bulk).not.toMatch(/^import .* from ["']xlsx["']/m);

    const syncPanel = readSrc("components/pages/ai-connector/DataSyncPanel.tsx");
    expect(syncPanel).toContain("cfg.availableTabs.length");
    expect(syncPanel).toContain("cfg.datasets.length");
    expect(syncPanel).not.toContain("Sync (6 Tabs)");

    const demoCosts = readSrc("pilot/DemoCostsPage.tsx");
    expect(demoCosts).toContain("PilotMutationsLinkCostEvidenceMutation");
    expect(demoCosts).not.toContain('@/api/mutations/PilotMutations"');

    const buyerReport = readSrc("pilot/BuyerReportPage.tsx");
    expect(buyerReport).toContain("RebookTopStoresBar");
    expect(buyerReport).toContain("linkedRequestUuid");
    expect(buyerReport).not.toContain('@/api/mutations/PilotMutations"');
  });
});
