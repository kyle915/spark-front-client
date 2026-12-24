import { expect, test, type Page } from "@playwright/test";
import { openStory } from "./fixtures/dashboardStory";
import { fieldPhotos } from "./fixtures/fieldPhotos";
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

test("on paper a heading stays with its section", async ({ page }) => {
  test.setTimeout(60_000);
  await openStory(page, "client-single", { decisions: 3 });
  await expect(page.locator("[data-program-performance-stage] canvas")).toBeVisible({ timeout: 20_000 });
  await page.evaluate(() => {
    window.print = () => document.documentElement.setAttribute("data-asked-to-print", "");
  });
  await page.keyboard.press("ControlOrMeta+p");
  await expect(page.locator("html[data-asked-to-print]")).toBeAttached({ timeout: 20_000 });
  const pages = pdfPages(await page.pdf({ format: "Letter" }));
  const pageWith = (words: string) => pages.findIndex((text) => text.includes(words));
  expect(pageWith("Consumerssampledperweek")).toBeGreaterThanOrEqual(0);
  expect(pageWith("Consumerssampledperweek")).toBe(pageWith("ThisperiodPrior30d"));
  expect(pageWith("Whereandwhen")).toBe(pageWith("Geographicperformance"));
  // The map and its list of states share the page too.
  expect(pageWith("Geographicperformance")).toBe(pageWith("Bystate"));
  // So do a small table with its title, and a figure with its name.
  expect(pageWith("Topstoresbyunitssold")).toBe(pageWith("These3stores"));
  expect(pages.find((text) => text.includes("Samplesperstaffedhour"))).toMatch(/Samplesperstaffedhour(18\.1)?Unitssoldperstaffedhour(18\.1)?5\.7|Samplesperstaffedhour18\.1/);
  // The products stay a table: every figure of one on its line, under one row of headings.
  const paper = pages.join("");
  expect(paper).toMatch(/ProductSamplesUnitssoldConversionNewtobrandGroup/);
  expect(paper).toMatch(/CitrusSpark12oz1,12038634\.5%64%Topperformer/);
  // Sections share a page, so the whole report is no longer a pile of loose ones.
  expect(pages.length).toBeLessThanOrEqual(13);
  // Nothing to type into on paper.
  expect(paper).not.toContain("Filterretailers");
});

test("the last section is on paper wherever the page before it ends", async ({ page }) => {
  test.setTimeout(90_000);
  await page.addInitScript(() => {
    window.print = () => document.documentElement.setAttribute("data-asked-to-print", "");
  });
  await openStory(page, "admin-multi", {
    path: "/?horizon=30d",
    width: 700,
    height: 900,
    channels: true,
    decisions: 3,
    photos: fieldPhotos(12),
  });
  await expect(page.getByTestId("stage-ranked-lists").first()).toBeVisible({ timeout: 40_000 });
  await page.keyboard.press("ControlOrMeta+p");
  await expect(page.locator("html[data-asked-to-print]")).toBeAttached({ timeout: 40_000 });
  const lost: number[] = [];
  // More or less data above moves the end of the page, so try a whole page of places.
  for (let lower = 0; lower < 744; lower += 24) {
    await page.evaluate((px) => {
      const style = document.getElementById("lower") ?? document.head.appendChild(document.createElement("style"));
      style.id = "lower";
      style.textContent = `@media print { #performance { padding-bottom: ${px}px !important; } }`;
    }, lower);
    const paper = pdfPages(await page.pdf({ format: "Letter" })).join("");
    // Only the photos of the last demo carry this date.
    if (!paper.includes("Dec10,2026")) lost.push(lower);
  }
  expect(lost).toEqual([]);
});
