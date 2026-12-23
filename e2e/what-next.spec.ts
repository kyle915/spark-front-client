import { expect, test, type Page } from "@playwright/test";
import { installMockGraphql, seedSparkSession } from "./fixtures/mockGraphql";

const DATES = { startDate: "2026-11-02", endDate: "2026-12-01" };

const finding = (id: string, code: string, subject: string, text: string) => ({
  id,
  kind: "recommendation",
  code,
  subject,
  text,
  periodStart: "2026-11-30",
  periodEnd: "2026-12-01",
  isDraft: false,
  scopeKey: `store:${id}`,
  visitCount: 4,
  comparisonPeriod: "",
  supportedCost: "920.00",
  adjustedPosUnits: null,
  eligibleStores: [{ storeKey: id, storeLabel: subject }],
  currentActionUuid: null,
  currentActionType: null,
  currentActionStatus: null,
  currentActionOwner: null,
  currentActionProvider: null,
});

const STORES = {
  tenantStoreInsights: {
    recommendations: [
      finding("s1", "top_store", "Kroger #12", "Kroger #12 converted 41% over 4 visits."),
      finding("s2", "low_sales", "Sprouts #218", "Sprouts #218 converted 4% against 21%."),
    ],
    alerts: [
      {
        id: "a1",
        kind: "alert",
        code: "no_product_week",
        subject: "",
        text: "Product not found at 2 stores last week: Target #9; Target #14.",
        periodStart: "2026-11-23",
        periodEnd: "2026-11-29",
        isDraft: false,
        scopeKey: "brand",
        visitCount: null,
        comparisonPeriod: "",
      },
    ],
  },
};

const CALLOUTS = {
  tenantCallouts: [
    {
      key: "store:sprouts #218:below",
      kind: "store_below_average",
      text: "Sprouts #218 converted at 5% across 3 approved recaps.",
      numbers: [{ label: "People sampled", value: "310" }],
      link: { store: "Sprouts #218", state: null, ...DATES },
    },
    {
      key: "state:TX",
      kind: "state_quiet",
      text: "Texas has had no approved recap for 4 weeks.",
      numbers: [],
      link: { store: null, state: "TX", ...DATES },
    },
  ],
};

const TILES = {
  tenantInsights: {
    generatedAt: "2026-12-01T10:00:00Z",
    scopeLabel: `${DATES.startDate} → ${DATES.endDate}`,
    items: [
      { title: "Units sold", detail: "701 products sold.", sentiment: "positive", metric: "701", key: "sales" },
    ],
  },
};

async function openDashboard(page: Page, answers: Record<string, () => object | null>) {
  await seedSparkSession(page, {
    appearance: "light",
    authenticated: true,
    persona: "admin-multi",
  });
  await installMockGraphql(page, { persona: "admin-multi" });
  await page.route(/graphql/, async (route) => {
    const body = route.request().postDataJSON() as { operationName?: string; query?: string } | null;
    const name =
      body?.operationName ?? /query\s+(\w+)/.exec(body?.query ?? "")?.[1] ?? "";
    const answer = answers[name];
    if (!answer) return route.fallback();
    const data = answer();
    return route.fulfill(
      data
        ? { json: { data } }
        : { status: 200, json: { data: null, errors: [{ message: "Not available" }] } },
    );
  });
  await page.goto("/", { waitUntil: "domcontentloaded" });
  const list = page.locator("#what-next");
  await list.scrollIntoViewIfNeeded();
  return list;
}

test("staff get one list of what to do next, with every action in reach", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const list = await openDashboard(page, {
    TenantStoreInsightsQuery: () => STORES,
    TenantCalloutsQuery: () => CALLOUTS,
    TenantInsightsQuery: () => TILES,
  });
  const rows = list.getByRole("listitem");
  await expect(rows).toHaveCount(5, { timeout: 20_000 });
  await expect(rows.nth(0)).toContainText("Product missing");
  await expect(rows.nth(0)).toContainText("Nov 23 – 29, 2026");
  await expect(rows.nth(1)).toContainText("Sprouts #218 converted 4%");
  await expect(rows.nth(2)).toContainText("Kroger #12 converted 41%");
  await expect(rows.nth(3)).toContainText("Texas has had no approved recap");
  await expect(rows.nth(4)).toContainText("Units sold: 701");

  // The same store from two sources is one row, with both sets of numbers behind it.
  await rows.nth(1).getByRole("button", { name: "More for Sprouts #218" }).click();
  const menu = page.locator('[data-slot="popover-content"]');
  await expect(menu).toContainText("Sprouts #218 converted at 5% across 3 approved recaps.");
  await expect(menu).toContainText("310");
  for (const label of ["Rebook", "Hold", "Schedule demo", "Open store", "See the recaps", "Plan wave on map"]) {
    await expect(menu.getByText(label, { exact: true })).toBeVisible();
  }
  await menu.getByText("Hold", { exact: true }).click();
  await expect(rows.nth(1).getByLabel("Reason")).toBeVisible();

  await expect(list.getByRole("link", { name: "Book the go-back store as a wave" })).toBeVisible();
  await expect(list.getByRole("link", { name: "Weekly buyer table" })).toBeVisible();

  // The four cards it replaces are gone from the staff section.
  await page.locator("#staff-only").scrollIntoViewIfNeeded();
  for (const title of ["Alerts", "Where to go next", "Worth a look", "Insights"]) {
    await expect(page.getByRole("heading", { name: title, exact: true })).toHaveCount(0);
  }
});

test("a source that fails says so, keeps the others and can be tried again", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  let broken = true;
  const list = await openDashboard(page, {
    TenantStoreInsightsQuery: () => STORES,
    TenantCalloutsQuery: () => (broken ? null : CALLOUTS),
    TenantInsightsQuery: () => TILES,
  });
  await expect(list).toContainText("Unusual results did not load.", { timeout: 20_000 });
  await expect(list).toContainText("Kroger #12 converted 41%");
  broken = false;
  await list.getByRole("button", { name: "Try again" }).click();
  await expect(list).toContainText("Texas has had no approved recap");
  await expect(list).not.toContainText("did not load");
});

test("it is one plain line when nothing stands out", async ({ page }) => {
  const list = await openDashboard(page, {
    TenantStoreInsightsQuery: () => ({ tenantStoreInsights: { recommendations: [], alerts: [] } }),
    TenantCalloutsQuery: () => ({ tenantCallouts: [] }),
    TenantInsightsQuery: () => ({
      tenantInsights: { generatedAt: null, scopeLabel: null, items: [] },
    }),
  });
  await expect(list).toContainText("Nothing stands out for these dates.", { timeout: 20_000 });
  await expect(list.locator(".spark-card")).toHaveCount(0);
});
