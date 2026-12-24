import { expect, test, type Page } from "@playwright/test";
import { seedSparkSession, TENANT_A, TENANT_B } from "./fixtures/mockGraphql";
import { REPORT_PANELS } from "./fixtures/reportPanels";
import {
  installSprintR2Mocks,
  type SprintR2MockController,
} from "./fixtures/sprintR2Mocks";

/**
 * Distributor logins read their own events and change nothing. These walk the
 * pages such a login can open and check that nothing offers to change
 * anything, that nothing reads as an error, and that a full brand login on
 * the same data still has every button.
 */

const RECAP = "11111111-2222-4333-8444-555555555101";

/** Pages from the router and the sidebar that a distributor login can open. */
const OPEN_PAGES = [
  "/client-dashboard",
  "/requests/list",
  "/my-approvals",
  "/my-approvals?tab=recaps",
  "/inbox",
  "/reports",
  "/reports/sku-scorecard",
  "/reports/rebates",
  "/shelf-voice",
  "/field-sampling-report",
  "/photos",
  "/recap/list",
  `/recap/view-custom/${RECAP}`,
  "/account-map",
  "/calendar",
  "/upcoming",
  "/today",
  "/recent",
  "/events/list",
  "/plans",
  "/field-marketing",
  "/goals/list",
  "/brand-kit",
  "/ai-connector",
  "/email-preferences",
  "/help",
];

/** Pages that only act, or that add up the whole brand. */
const CLOSED_PAGES = [
  "/requests/create",
  "/requests/create-detailed",
  "/event/create",
  "/recap/create",
  "/goals/create",
  "/setup-guide",
  "/reports/client-recap",
  "/buyer-report",
  "/photo-wall",
  "/sample-stock",
  "/billing",
  "/workspace",
];

const WRITE_CONTROL =
  /^(approve$|approve (all|&|this|pending)|\+ (?!more|pin view)|decline$|send back|request changes|send feedback|schedule (a |visit|demo|event)|new (request|event|goal|recap)|create|edit |edit$|duplicate|upload|bulk upload|import|share|email share|rebook|re-book|book |add (to plan|request|comment|note|event|goal)|launch|build |pin (insight|for|on|photo)|propose|invite|delete|suspend$|cancel (event|request|demo)|copy (public|share) link|select .* (for (multi-store )?wave|for approval|for sign-off))/i;

/** The shared sample data has no answers for these, so they cannot load here. */
const NO_SAMPLE_DATA = new Set([
  "/reports/rebates",
  "/field-sampling-report",
  "/ai-connector",
  "/email-preferences",
]);

const ERROR_TEXT =
  /(couldn.t load|could not load|something went wrong|try again|not allowed|permission|view only for)/i;

/** What the server answers when a page asks for the whole brand. */
const WHOLE_BRAND_READS =
  /\b(workspaceOverview|providerImportWorkspace|canonicalVisits|brandCostDashboard|financeExceptionQueue|retailerPosDashboard|storeRecommendationActions|posAutomationWorkspace|weeklyBuyerStoreReport|onboardingState|plansAndBillingOverview|savedReportViews|workspaceWebhooks|executiveSnapshot|regionalAlertSubscriptions|inventoryWorkspace)\b/;

async function signIn(
  page: Page,
  distributorTenantIds: readonly string[],
): Promise<SprintR2MockController> {
  await seedSparkSession(page, {
    appearance: "light",
    authenticated: true,
    persona: "client-single",
  });
  const mocks = await installSprintR2Mocks(page, {
    persona: "client-single",
    recapMode: "long-store",
    fieldProofMode: "populated",
    distributorTenantIds,
  });
  // The shared sample data answers this one in part, and the page says it did not load.
  await page.route("**/graphql", (route) =>
    /query ProgramTotalsQuery/.test(route.request().postData() ?? "")
      ? route.fulfill({
          json: {
            data: { ...REPORT_PANELS.ProgramTotalsQuery, tenantConversionKpis: { byMonth: [] } },
          },
        })
      : route.fallback(),
  );
  if (distributorTenantIds.length > 0) {
    await page.route("**/graphql", async (route) => {
      const body = route.request().postDataJSON() as { query?: string } | null;
      const field = body?.query?.match(WHOLE_BRAND_READS)?.[1];
      if (!field) return route.fallback();
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          data: { [field]: null },
          errors: [{ message: "Not available for this login.", path: [field] }],
        }),
      });
    });
  }
  return mocks;
}

/** Names of every visible control, sidebar and top bar included. */
async function controls(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    [
      ...document.querySelectorAll<HTMLElement>(
        "button, a[href], input, textarea, select, [role=button], [role=menuitem]",
      ),
    ]
      .filter((el) => {
        const style = getComputedStyle(el);
        return (
          el.getClientRects().length > 0 &&
          style.visibility !== "hidden" &&
          style.display !== "none"
        );
      })
      .map((el) =>
        (el.getAttribute("aria-label") || el.innerText || el.title || "")
          .trim()
          .replace(/\s+/g, " "),
      )
      .filter(Boolean),
  );
}

async function open(page: Page, path: string): Promise<void> {
  await page.goto(path, { waitUntil: "domcontentloaded" });
  await expect(page.locator("#main-content")).toBeVisible({ timeout: 20_000 });
  await page.waitForLoadState("networkidle").catch(() => undefined);
}

/** Names of every control met on a walk down the results page, on the chart's
 *  lists and in the export menu. Sections load as they are reached. */
async function walkResults(page: Page): Promise<string[]> {
  await open(page, "/client-dashboard");
  const main = page.locator("#main-content");
  const seen = new Set<string>();
  const look = async () => (await controls(page)).forEach((name) => seen.add(name));
  const settle = () => page.waitForLoadState("networkidle").catch(() => undefined);

  for (let step = 0; step < 24; step += 1) {
    await page.mouse.wheel(0, 800);
    await page.waitForTimeout(120);
    for (const fold of await main
      .locator('.phone-fold-bar button[aria-expanded="false"]')
      .all()) {
      if (await fold.isVisible()) await fold.click();
    }
    await look();
  }
  await settle();
  await look();

  await page.evaluate(() => window.scrollTo(0, 0));
  for (const tile of [/^Units sold/, /^Conversion/, /^Consumers sampled/]) {
    const button = main.getByRole("button", { name: tile }).first();
    if ((await button.count()) === 0) continue;
    await button.click();
    await settle();
    await look();
  }

  await page.getByRole("button", { name: "Export", exact: true }).first().click();
  await expect(page.getByRole("menuitem", { name: "CSV" })).toBeVisible();
  await look();
  return [...seen];
}

test.describe("View-only distributor logins", () => {
  for (const path of OPEN_PAGES) {
    test(`${path} shows no way to change anything`, async ({ page }) => {
      const crashes: string[] = [];
      page.on("pageerror", (err) => crashes.push(err.message));
      const { mutations } = await signIn(page, [TENANT_A.id]);
      await open(page, path);
      await expect(page.getByTestId("distributor-scope-badge")).toBeVisible();
      await expect(page.getByTestId("view-only-page")).toHaveCount(0);

      const offered = (await controls(page)).filter((name) =>
        WRITE_CONTROL.test(name),
      );
      expect(offered, `${path} offers a change`).toEqual([]);
      if (!NO_SAMPLE_DATA.has(path)) {
        await expect(page.locator("#main-content")).not.toContainText(ERROR_TEXT);
      }
      expect(mutations.map((m) => m.operationName)).toEqual([]);
      expect(crashes).toEqual([]);
    });
  }

  test("pages that only act, or cover the whole brand, say so calmly", async ({
    page,
  }) => {
    await signIn(page, [TENANT_A.id]);
    for (const path of CLOSED_PAGES) {
      await open(page, path);
      const calm = page.getByTestId("view-only-page");
      await expect(calm, path).toBeVisible();
      await expect(calm).toContainText("Your login is view only.");
      await expect(calm.getByRole("link", { name: "Back to Home" })).toBeVisible();
    }
  });

  test("My approvals keeps the list, says view only, and ignores the approve key", async ({
    page,
  }) => {
    const { mutations } = await signIn(page, [TENANT_A.id]);
    await open(page, "/my-approvals?tab=recaps");
    const main = page.locator("#main-content");
    await expect(main).toContainText("Bottles Beverage Superstore Mount Pleasant");
    await expect(page.getByTestId("view-only-note")).toHaveText(
      "Your login is view only.",
    );
    await page.keyboard.press("j");
    await page.keyboard.press("a");
    await page.keyboard.press("Shift+A");
    await page.keyboard.press("d");
    expect(mutations.map((m) => m.operationName)).toEqual([]);
  });

  for (const width of [1280, 390]) {
    test(`the whole results page, chart lists and export menu at ${width}px offer no change`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 900 });
      const { mutations } = await signIn(page, [TENANT_A.id]);
      const names = await walkResults(page);
      const main = page.locator("#main-content");
      await expect(main).not.toContainText("Needs your decision");
      await expect(main).not.toContainText("Recap decks");
      await expect(main).not.toContainText("Program brief");
      expect(names.filter((name) => WRITE_CONTROL.test(name))).toEqual([]);
      expect(mutations.map((m) => m.operationName)).toEqual([]);
    });
  }

  test("an old wave link opens the map without the wave builder", async ({ page }) => {
    await signIn(page, [TENANT_A.id]);
    await open(page, "/account-map?planWave=1&count=2");
    await expect(page.getByTestId("distributor-scope-badge")).toBeVisible();
    await expect(
      page.getByRole("region", { name: "Selected stores wave builder" }),
    ).toHaveCount(0);
    await expect(page.getByRole("checkbox")).toHaveCount(0);
  });
});

test.describe("Full brand logins keep every button", () => {
  for (const [who, scopedOn] of [
    ["a brand login", []],
    ["a full member who is a distributor on another brand", [TENANT_B.id]],
  ] as const) {
    test(who, async ({ page }) => {
      await signIn(page, scopedOn);

      await open(page, "/my-approvals?tab=recaps");
      await expect(page.getByTestId("view-only-note")).toHaveCount(0);
      await expect(
        page.locator("#main-content").getByRole("button", { name: /^Approve/ }).first(),
      ).toBeVisible();
      await expect(page.getByTestId("distributor-scope-badge")).toHaveCount(0);

      await open(page, "/account-map");
      await expect(page.getByRole("checkbox").first()).toBeVisible();

      await open(page, "/requests/create");
      await expect(page.getByTestId("view-only-page")).toHaveCount(0);

      const names = await walkResults(page);
      expect(names).toContain("Copy link to this view");
      expect(names.some((name) => /^Build .*buyer pack/.test(name))).toBe(true);
    });
  }
});
