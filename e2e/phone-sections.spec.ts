import { expect, test, type Page } from "@playwright/test";
import { installMockGraphql, seedSparkSession, type MockPersona } from "./fixtures/mockGraphql";

const PAGES = [
  { persona: "admin-multi", path: "/", staff: true },
  { persona: "client-single", path: "/client-dashboard", staff: false },
] as const satisfies ReadonlyArray<{ persona: MockPersona; path: string; staff: boolean }>;

/** Queries that belong to a folded section, so none of them may run before its row is reached. */
const SECTION_QUERIES = [
  "CohortAnalyticsQueriesCohortMatrixQuery",
  "TenantMarketPerformanceQuery",
  "FieldEfficiencySectionQuery",
  "TenantFeedbackThemesQuery",
  "TenantCompetitorMentionsQuery",
  "TenantProductRegionsQuery",
  "ShelfSummaryQuery",
  "TenantRecapFieldTotalsQuery",
];
const STAFF_QUERIES = ["TenantStoreInsightsQuery", "TenantCalloutsQuery", "TenantInsightsQuery"];

async function openPage(page: Page, { persona, path }: { persona: MockPersona; path: string }, width = 390) {
  const asked: string[] = [];
  page.on("request", (request) => {
    const name = /(?:query|mutation)\s+(\w+)/.exec(request.postData() ?? "")?.[1];
    if (name) asked.push(name);
  });
  await page.setViewportSize({ width, height: 844 });
  await seedSparkSession(page, { appearance: "light", authenticated: true, persona });
  await installMockGraphql(page, { persona });
  await page.goto(path, { waitUntil: "domcontentloaded" });
  await expect(page.locator("[data-program-performance-stage]").first()).toBeVisible({
    timeout: 20_000,
  });
  return asked;
}

const row = (page: Page, title: string) =>
  page.locator(".phone-fold-bar button").filter({ hasText: new RegExp(`^${title}(?![a-z])`) });

/** Down the page the way a reader goes, so every row is on screen for a moment. */
async function readDown(page: Page) {
  for (let y = 300; y < 12_000; y += 420) {
    const height = await page.evaluate((to) => {
      window.scrollTo(0, to);
      return document.documentElement.scrollHeight;
    }, y);
    await page.waitForTimeout(320);
    if (y > height) break;
  }
}

for (const who of PAGES) {
  test(`on a phone every section but results and photos is one row (${who.persona})`, async ({
    page,
  }) => {
    test.setTimeout(60_000);
    const asked = await openPage(page, who);
    await page.waitForTimeout(1500);
    const early = [...SECTION_QUERIES, ...STAFF_QUERIES].filter((name) => asked.includes(name));
    expect(early, "nothing in a folded section loads with the first screen").toEqual([]);

    await readDown(page);
    const rows = page.locator(".phone-fold-bar button:visible");
    const seen = await rows.evaluateAll((all) =>
      all.map((button) => ({
        text: button.textContent ?? "",
        open: button.getAttribute("aria-expanded"),
        height: button.getBoundingClientRect().height,
        line: button.querySelector(".phone-fold-number")?.textContent ?? "",
      })),
    );
    expect(seen.length).toBeGreaterThan(8);
    expect(seen.filter((s) => s.open !== "false" || s.height < 44)).toEqual([]);
    expect(seen.filter((s) => !s.line.trim()), "every row has its figure or a short line").toEqual([]);
    await expect(row(page, "What consumers said")).toHaveCount(1);
    await expect(row(page, "Needs you")).toHaveCount(who.staff ? 1 : 0);
    await expect(row(page, "What to do next")).toHaveCount(who.staff ? 1 : 0);
    await expect(row(page, "Weekly summary")).toHaveCount(who.staff ? 1 : 0);
    await expect(page.getByRole("heading", { name: "Photos", exact: true })).toBeVisible();

    const twice = SECTION_QUERIES.filter((name) => asked.filter((a) => a === name).length > 1);
    expect(twice, "a section loads once").toEqual([]);
    if (!who.staff) expect(asked.filter((name) => STAFF_QUERIES.includes(name))).toEqual([]);

    // Opening shows what was already loaded, under a row that does not move.
    const before = asked.length;
    for (const title of ["Coming up", "Geographic performance", "What consumers said"]) {
      const bar = row(page, title);
      await bar.scrollIntoViewIfNeeded();
      const top = async () => (await bar.boundingBox())?.y ?? -1;
      const was = await top();
      await bar.click();
      await expect(bar).toHaveAttribute("aria-expanded", "true");
      expect(Math.abs((await top()) - was)).toBeLessThanOrEqual(1);
    }
    await page.waitForTimeout(500);
    expect(asked.slice(before)).toEqual([]);
  });

  test(`tabs, links and Back open the section they point to (${who.persona})`, async ({ page }) => {
    test.setTimeout(60_000);
    await openPage(page, { ...who, path: `${who.path}#report-markets` });
    const map = row(page, "Geographic performance");
    await expect(map).toHaveAttribute("aria-expanded", "true", { timeout: 20_000 });
    await expect(map).toBeInViewport();

    // Folded again, the same tab still opens it.
    await map.click();
    await expect(map).toHaveAttribute("aria-expanded", "false");
    await page.locator('.spark-dash-links a[href="#report-markets"]').click();
    await expect(map).toHaveAttribute("aria-expanded", "true");

    const visits = row(page, "Cohort comparison");
    await expect(visits).toHaveAttribute("aria-expanded", "false");
    await page.locator('.spark-dash-links a[href="#report-cohorts"]').click();
    await expect(visits).toHaveAttribute("aria-expanded", "true");
    await map.click();
    await page.goBack();
    await expect(map).toHaveAttribute("aria-expanded", "true");
    await expect(map).toBeInViewport();

    // The browser's own "find on page" opens the section it finds the words in.
    const themes = row(page, "What consumers said");
    await expect(themes).toHaveAttribute("aria-expanded", "false");
    await page.evaluate(() =>
      document.querySelector("#report-themes .phone-fold-body")?.dispatchEvent(new Event("beforematch")),
    );
    await expect(themes).toHaveAttribute("aria-expanded", "true");

    // Other dates leave open what was open.
    await page.getByLabel("Overview date horizon").selectOption({ label: "90 days" });
    await expect(page.locator("[data-program-performance-stage]").first()).toBeVisible();
    await expect(map).toHaveAttribute("aria-expanded", "true");
    await expect(visits).toHaveAttribute("aria-expanded", "true");
  });

  test(`paper shows every section, and a wide screen has no rows (${who.persona})`, async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await openPage(page, who);
    await readDown(page);
    const map = page.locator("#report-markets .phone-fold-body > *").first();
    await expect(map).toBeHidden();
    await page.emulateMedia({ media: "print" });
    await expect(map).toBeVisible();
    await expect(page.locator("#report-themes .phone-fold-body > *").first()).toBeVisible();
    await expect(page.locator(".phone-fold-bar:visible")).toHaveCount(0);
    await page.emulateMedia({ media: "screen" });
    await expect(map).toBeHidden();

    await page.setViewportSize({ width: 768, height: 900 });
    await expect(page.locator(".phone-fold-bar")).toHaveCount(0);
    await expect(map).toBeVisible();
  });
}
