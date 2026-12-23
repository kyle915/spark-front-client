import { expect, test, type Page } from "@playwright/test";
import { installMockGraphql, seedSparkSession, type MockPersona } from "./fixtures/mockGraphql";

async function open(page: Page, persona: MockPersona, path: string, width = 1440) {
  await page.setViewportSize({ width, height: 900 });
  await seedSparkSession(page, { appearance: "light", authenticated: true, persona });
  await installMockGraphql(page, { persona });
  await page.goto(path, { waitUntil: "domcontentloaded" });
  const nav = page.getByRole("navigation", { name: "Report sections" });
  await expect(nav).toBeVisible({ timeout: 20_000 });
  return nav;
}

const lit = (page: Page) =>
  page.getByRole("navigation", { name: "Report sections" }).locator('[aria-current="location"]');

/** Follows a tab and waits for the page to stop moving. */
async function followTab(page: Page, label: string) {
  await page
    .getByRole("navigation", { name: "Report sections" })
    .getByRole("link", { name: label, exact: true })
    .click();
  await page.waitForTimeout(3_400);
}

for (const [width, tabs] of [
  [1440, ["Results", "Stores & products", "Map", "Best times", "Photos", "Staff only", "Results"]],
  [768, ["Results", "Staff only", "Results"]],
] as const) {
  test(`the tab that was followed is the one that is marked (${width})`, async ({ page }) => {
    test.setTimeout(60_000);
    await open(page, "admin-multi", "/", width);
    for (const label of tabs) {
      await followTab(page, label);
      await expect(lit(page), label).toHaveText(label);
    }
    // From here the reader scrolls, and the mark follows what is on screen.
    await page.mouse.move(width - 300, 500);
    await page.mouse.wheel(0, 40);
    await expect(lit(page)).toHaveText("Results");
    await page.locator("#report-velocity").evaluate((el) => el.scrollIntoView({ block: "start" }));
    await expect(lit(page)).toHaveText("Stores & products");
  });
}

test("Stores & products opens on the lists, and See products on the product list", async ({
  page,
}) => {
  await open(page, "client-single", "/client-dashboard#report-velocity");
  const bar = page.getByTestId("dashboard-control-row");
  const barBottom = async () => {
    const box = await bar.boundingBox();
    return box!.y + box!.height;
  };
  const lists = page.getByTestId("stage-ranked-lists");
  await expect
    .poll(async () => Math.abs((await lists.boundingBox())!.y - (await barBottom())), {
      timeout: 15_000,
    })
    .toBeLessThan(60);
  await expect(page.getByRole("heading", { name: "Top stores" })).toBeInViewport();
  await expect(lit(page)).toHaveText("Stores & products");

  await page.evaluate(() => {
    window.location.hash = "#report-products";
  });
  await expect(
    page.getByRole("heading", { name: "Samples handed out by product" }),
  ).toBeInViewport({ timeout: 10_000 });
});
