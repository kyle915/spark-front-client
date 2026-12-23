import { expect, test } from "@playwright/test";
import { installMockGraphql, seedSparkSession } from "./fixtures/mockGraphql";
import { REPORT_PANELS } from "./fixtures/reportPanels";

test("program totals that do not load say so and can be asked for again", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await seedSparkSession(page, {
    appearance: "light",
    authenticated: true,
    persona: "client-single",
  });
  await installMockGraphql(page, { persona: "client-single" });
  let failing = true;
  await page.route(/graphql$/, async (route) => {
    if (!/query ProgramTotalsQuery/.test(route.request().postData() ?? "")) {
      return route.fallback();
    }
    if (failing) return route.fulfill({ status: 500, body: "{}" });
    const totals = { ...REPORT_PANELS.ProgramTotalsQuery, tenantConversionKpis: { byMonth: [] } };
    return route.fulfill({ json: { data: totals } });
  });

  await page.goto("/", { waitUntil: "domcontentloaded" });
  const numbers = page.locator("#report-totals");
  await expect(numbers).toBeAttached({ timeout: 20_000 });
  await numbers.scrollIntoViewIfNeeded();
  await expect(numbers).toContainText("Program totals did not load.", { timeout: 20_000 });
  await expect(numbers.getByLabel("Program totals")).toHaveCount(0);

  failing = false;
  await numbers.getByRole("button", { name: "Try again" }).click();
  await expect(numbers.getByLabel("Program totals")).toContainText("Cans sold");
  await expect(numbers).not.toContainText("did not load");
});
