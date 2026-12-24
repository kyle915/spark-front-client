import { expect, test } from "@playwright/test";
import { installMockGraphql, seedSparkSession } from "./fixtures/mockGraphql";

const driver = (dimension: string, label: string, delta: number) => ({
  dimension,
  key: label,
  label,
  metric: "sampled",
  delta,
  priorValue: 100,
  currentValue: 100 + delta,
  direction: "up",
  shareOfChangePct: 40,
});

for (const width of [390, 768, 1024, 1440]) {
  test(`every What changed row shows its name, on screen and on paper (${width})`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await seedSparkSession(page, {
      appearance: "light",
      authenticated: true,
      persona: "client-single",
    });
    await installMockGraphql(page, { persona: "client-single" });
    await page.route("**/graphql", async (route) => {
      if (!(route.request().postData() ?? "").includes("TenantWhatChangedQuery")) {
        return route.fallback();
      }
      await route.fulfill({
        json: {
          data: {
            tenantWhatChanged: {
              text: "Sampling rose 31% vs the prior period.",
              source: "computed",
              previousStartDate: null,
              previousEndDate: null,
              conversionDeltaPts: null,
              drivers: [
                driver("chain", "Whole Foods Market", 90),
                driver("chain", "Sprouts Farmers Market", 60),
                driver("state", "TX", 90),
              ],
            },
          },
        },
      });
    });
    await page.goto("/client-dashboard#report-geo", { waitUntil: "domcontentloaded" });
    const rows = page.getByTestId("what-changed-driver-chip");
    await expect(rows).toHaveCount(3, { timeout: 20_000 });
    const title = page.getByRole("button", { name: /What changed/ });
    if (width <= 768) await title.click();
    for (const name of ["Whole Foods Market", "Sprouts Farmers Market", "TX"]) {
      const label = rows.getByText(name, { exact: true });
      await expect(label).toBeVisible();
      expect(await label.evaluate((el) => el.scrollWidth - el.clientWidth), name).toBe(0);
    }
    await page.emulateMedia({ media: "print" });
    await expect(rows.first()).toBeVisible();
  });
}
