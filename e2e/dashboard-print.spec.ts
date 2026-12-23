import { expect, test, type Page } from "@playwright/test";
import { installMockGraphql, seedSparkSession, type MockPersona } from "./fixtures/mockGraphql";
import { pdfPages } from "./fixtures/pdfText";

const scrolledTo = (page: Page) =>
  page.evaluate(() => document.querySelector(".spark-main-scroll")!.scrollTop);

/** Presses Cmd+P, then prints for real once the page says it is ready. */
async function printPage(page: Page, persona: MockPersona, path: string) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await seedSparkSession(page, { appearance: "light", authenticated: true, persona });
  await installMockGraphql(page, { persona });
  await page.addInitScript(() => {
    window.print = () => document.documentElement.setAttribute("data-asked-to-print", "");
  });
  await page.goto(path, { waitUntil: "domcontentloaded" });
  await expect(page.getByTestId("dashboard-control-row")).toBeVisible({ timeout: 20_000 });
  if (path.includes("#")) await expect.poll(() => scrolledTo(page)).toBeGreaterThan(1_000);
  // Let the page settle where the link leads.
  await page.waitForTimeout(3_200);
  const readerWasAt = await scrolledTo(page);
  await page.keyboard.press("ControlOrMeta+p");
  await expect(page.locator("html[data-asked-to-print]")).toBeAttached({ timeout: 20_000 });
  const pages = pdfPages(await page.pdf());
  await expect.poll(() => scrolledTo(page)).toBe(readerWasAt);
  return pages;
}

for (const [who, persona, path] of [
  ["client who never scrolled", "client-single", "/client-dashboard"],
  ["staff member far down the page", "admin-multi", "/#report-themes"],
] as const) {
  test(`a ${who} prints the whole report`, async ({ page }) => {
    test.setTimeout(60_000);
    const pages = await printPage(page, persona, path);
    expect(pages.filter((text) => text.length < 40), "blank pages").toEqual([]);
    const paper = pages.join("");
    for (const words of [
      "Consumerssampled810",
      "Unitssold312",
      "Conversion%38.5%",
      "Eventsrun18",
      "WholeFoods#104—Austin,TX420",
      "SproutsFarmersMarket390",
      "CO390",
      "BerryReserve12oz380",
      /6[A-Z][a-z]{2}\d+/,
      "WholeFoodsMarket4SproutsFarmersMarket2",
      "Productonshelf83%",
      "Allrecapmetrics",
      "Nophotosfromapprovedrecaps",
    ]) {
      expect(paper).toMatch(words);
    }
    // Links and actions stay on screen.
    expect(paper).not.toMatch(/Export|Bookagain|BuildSKUBuyerPack|Repeatvisits/);
  });
}
