import { expect, test } from "@playwright/test";
import { installMockGraphql, seedSparkSession } from "./fixtures/mockGraphql";

const lean = { dimension: "sku", label: "Mango 12oz", recapsCount: 5, topObjections: [], topCompetitors: [] };
const basics = {
  tenantId: "1",
  startDate: null,
  endDate: null,
  recapsAnalyzed: 12,
  purchaseIntent: { likely: 8, mixed: 1, unlikely: 1, unknown: 2 },
  topObjections: [
    { label: "Price too high", count: 4, topMarkets: ["TX"], topRetailers: ["Kroger"], topSkus: [], sampleQuotes: [] },
  ],
  topCompetitors: [],
  topThemes: [],
  bySku: [lean],
  byRetailer: [],
  byMarket: [],
  verbatimQuotes: [],
  quoteClusters: [],
};
const full = {
  ...basics,
  commentTone: { recapsRead: 10, praiseRecaps: 7, complaintRecaps: 2, requestRecaps: 1 },
  bySku: [{ ...lean, likelyRecaps: 3, intentRecaps: 4 }],
};

for (const older of [false, true]) {
  test(`shopper panel works on ${older ? "a server without the recap counts" : "the new server"}`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await seedSparkSession(page, { appearance: "light", authenticated: true, persona: "admin-multi" });
    await installMockGraphql(page, { persona: "admin-multi" });
    await page.route("**/graphql", async (route) => {
      const query = String((route.request().postDataJSON() as { query?: string } | null)?.query ?? "");
      if (!query.includes("tenantVoiceIntelligence(")) return route.fallback();
      const asksForCounts = query.includes("commentTone");
      if (older && asksForCounts) {
        return route.fulfill({
          json: { errors: [{ message: "Cannot query field 'commentTone' on type 'TenantVoiceIntelligence'." }] },
        });
      }
      return route.fulfill({
        json: { data: { tenantVoiceIntelligence: asksForCounts ? full : basics } },
      });
    });

    await page.goto("/shelf-voice?tab=voice", { waitUntil: "domcontentloaded" });
    await expect(
      page.getByRole("heading", { name: "Objections, buying signals and competitors" }),
    ).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText("Notes leaned toward buying in 8 of 10 recaps")).toBeVisible();
    await expect(page.getByText("4 of 12 recaps")).toBeVisible();
    const shown = older ? 0 : 1;
    await expect(page.getByText("Praise in 7 of 10 recaps with shopper comments read")).toHaveCount(shown);
    await expect(page.getByText("3 of 4 recaps")).toHaveCount(shown);
    await expect(page.getByRole("button", { name: "Leaned toward buying" })).toHaveCount(shown);
  });
}
