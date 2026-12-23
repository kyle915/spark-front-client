import { expect, test, type Page } from "@playwright/test";
import { seedSparkSession } from "./fixtures/mockGraphql";
import { withCountFields } from "./fixtures/countFields";
import { R2_WEEKLY_BUCKETS, installSprintR2Mocks } from "./fixtures/sprintR2Mocks";

const monday = (weeksAgo: number) => {
  const d = new Date();
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7) - weeksAgo * 7);
  return d.toLocaleDateString("en-CA");
};
const sum = (key: "consumers" | "recaps") =>
  R2_WEEKLY_BUCKETS.reduce((total, w) => total + w[key], 0);

/** The shared fixture's weeks, with units recorded in every week but one. */
async function openResults(page: Page, width: number) {
  await page.setViewportSize({ width, height: width < 600 ? 812 : 900 });
  await seedSparkSession(page, {
    appearance: "light",
    authenticated: true,
    persona: "client-single",
  });
  await installSprintR2Mocks(page, { persona: "client-single", chartMode: "multi" });
  await page.route(/graphql$/, async (route) => {
    const asked = route.request().postData() ?? "";
    if (!/query (ClientHomeOverviewQuery|ProgramPerformanceStageQuery)\b/.test(asked)) {
      return route.fallback();
    }
    const byWeek = R2_WEEKLY_BUCKETS.map((w) => ({ ...w, weekStart: monday(w.weeksAgo) }));
    const sales = byWeek.map(({ weekStart, recaps }, i) =>
      i === 2
        ? { weekStart, sold: 0, base: 0, recaps: 0, events: 0, pct: null }
        : { weekStart, sold: 82, base: 215, recaps, events: recaps, pct: 38.1 },
    );
    const data = withCountFields({
      currentBreakdown: { total: sum("consumers"), recaps: sum("recaps"), byWeek, byStore: [] },
      priorBreakdown: { total: 960, recaps: 15, byWeek: [], byStore: [] },
      tenantConversionKpis: {
        sold: 410,
        engagements: 1075,
        pct: 38.1,
        previousSold: 380,
        previousEngagements: 1090,
        previousPct: 34.9,
        recaps: 14,
        previousRecaps: 14,
        byWeek: sales,
        previousByWeek: [],
      },
      tenantChannelSplit: null,
    });
    return route.fulfill({ json: { data } });
  });
  await page.goto("/client-dashboard", { waitUntil: "domcontentloaded" });
  const stage = page.locator("[data-program-performance-stage]").first();
  await expect(stage.locator("canvas").first()).toBeVisible({ timeout: 20_000 });
  return stage;
}

for (const width of [1440, 375]) {
  test(`the numbers pick the chart, and the chart adds up to the number (${width})`, async ({
    page,
  }) => {
    const stage = await openResults(page, width);
    await expect(stage.getByRole("tab", { name: "Total", exact: true })).toHaveAttribute(
      "aria-selected",
      "true",
    );

    await stage.getByRole("tab", { name: /Events run/ }).click();
    const weeks = stage.getByTestId("week-focus-layer").getByRole("button");
    await expect(weeks.first()).toHaveAttribute("aria-label", /Events run \d+/);
    const labels = await weeks.evaluateAll((all) => all.map((b) => b.getAttribute("aria-label")));
    const inChart = labels.reduce(
      (total, label) => total + Number(label?.match(/Events run (\d+)/)?.[1] ?? 0),
      0,
    );
    expect(inChart).toBe(sum("recaps"));
    await expect(stage.getByRole("tab", { name: /Events run/ })).toContainText(
      String(sum("recaps")),
    );
  });
}

test("weeks can be read and opened by keyboard, and focus comes back", async ({ page }) => {
  const stage = await openResults(page, 1440);
  const weeks = stage.getByTestId("week-focus-layer").getByRole("button");
  await weeks.last().focus();
  await page.keyboard.press("ArrowLeft");
  await expect(weeks.nth(R2_WEEKLY_BUCKETS.length - 2)).toBeFocused();
  await expect(stage.locator('[data-chart-hover-card="true"]')).toBeVisible();
  await page.keyboard.press("Home");
  await expect(weeks.first()).toBeFocused();

  await page.keyboard.press("Enter");
  const sheet = page.getByTestId("weekly-plot-drilldown-sheet");
  await expect(sheet).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(sheet).toHaveCount(0);
  await expect(weeks.first()).toBeFocused();
});

test("a week with no units is a gap that says so", async ({ page }) => {
  const stage = await openResults(page, 1440);
  await stage.getByRole("tab", { name: /Units sold/ }).click();
  const gap = stage.getByTestId("week-focus-layer").getByRole("button").nth(2);
  await expect(gap).toHaveAttribute("aria-label", /No units recorded/);
  await gap.focus();
  const card = stage.locator('[data-chart-hover-card="true"]');
  await expect(card).toContainText("No units recorded");
  await expect(card).not.toContainText(/\b0 sold\b/);
});

test("the store and retailer lists appear once on Home, and stay on the full report", async ({
  page,
}) => {
  const stage = await openResults(page, 1440);
  await expect(stage.getByTestId("stage-ranked-lists")).toBeVisible();
  const reportLists = page.getByRole("tablist", { name: "Account and geography breakdown" });
  const report = page.getByRole("region", { name: "Full report" });
  await report.scrollIntoViewIfNeeded();
  await expect(report.getByRole("heading", { name: "Geographic performance" })).toBeVisible({
    timeout: 20_000,
  });
  await expect(reportLists).toHaveCount(0);
  // Nothing recorded for the funnel here, so there is no blank card either.
  // A section still loading has no words yet, so give it time to finish.
  const blankCards = () =>
    report
      .locator(".spark-card")
      .evaluateAll((cards) =>
        cards.filter((c) => c.getClientRects().length > 0 && !c.textContent?.trim()).length,
      );
  await expect.poll(blankCards).toBe(0);

  await page.goto("/reports", { waitUntil: "domcontentloaded" });
  await expect(reportLists).toBeVisible({ timeout: 20_000 });
  await expect(page.locator("#report-velocity")).toBeVisible();
});
