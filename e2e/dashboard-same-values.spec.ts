import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { openStory } from "./fixtures/dashboardStory";

/**
 * What the dashboard printed for one made-up brand before its sections were
 * rearranged. A new layout may move a figure. It may not change one, or drop one.
 */
const FILE = "e2e/fixtures/dashboardValues.json";

/** Every figure in the results, under the name it stands by. */
async function valuesOn(page: Page) {
  const values = await page.evaluate(() => {
    // A fall is written with a real minus sign now. The figure after it is the same.
    const minus = (text: string) => text.replace(/\u2212/g, "-");
    const words = (el: Element | null) => minus(el?.textContent ?? "").replace(/\s+/g, " ").trim();
    const lines = (el: Element) =>
      minus((el as HTMLElement).innerText).split("\n").map((line) => line.trim()).filter(Boolean);
    const main = document.querySelector("#main-content")!;
    const each = <T>(selector: string, read: (el: Element) => T) =>
      [...main.querySelectorAll(selector)].map(read);
    const map = main.querySelector("[data-testid='geo-metric-pills']")?.closest("section, .spark-card");
    const figures = (text = "") => text.match(/\d[\d,.]*\d%?|\d%?/g) ?? [];
    // The sentence the map opens with says some of its figures again.
    const mapSentence = (map?.querySelector(".spark-section-finding") as HTMLElement | null)?.innerText ?? "";
    return {
      // Name, figure and change. The rest of a tile is wording.
      tiles: each("[aria-label='Program KPI chart switcher'] [role='tab']", (el) => lines(el).slice(0, 3)),
      purchaseIntent: words(main.querySelector("[data-testid='stage-purchase-intent-badge']")),
      whatChanged: each("[data-testid='what-changed-driver-chip']", (el) => {
        const text = lines(el);
        return [
          text.map((line) => line.split(" · ")[0]).find((line) => /^(Retailer|State|Product)$/.test(line)),
          text.find((line) => !/^(Retailer|State|Product)\b|^[+-]/.test(line)),
          text.find((line) => /^[+-]/.test(line)),
        ];
      }),
      lists: each("[data-testid='stage-ranked-lists'] li", words),
      states: (
        (map as HTMLElement | null)?.innerText.replace(mapSentence, "").match(/\d[\d,.]*%?/g) ?? []
      ).sort(),
      mapSentence: figures(mapSentence),
      tables: each("table", (table) =>
        [...table.querySelectorAll("tr")].map((row) => [...row.children].map(words)),
      ).filter(([head]) => /^(Day|Shift start|Store)$/.test(head[0])),
    };
  });
  await page.getByRole("button", { name: "Export", exact: true }).click();
  const file = page.waitForEvent("download");
  await page.getByRole("menuitem", { name: /CSV/ }).click();
  return { ...values, file: readFileSync(await (await file).path(), "utf8").split(/\r?\n/) };
}

for (const persona of ["admin-multi", "client-single"] as const) {
  test(`every tile, list, table and file reads as it did before (${persona})`, async ({ page }) => {
    test.setTimeout(60_000);
    // One very tall window, so the parts that load on scroll all load.
    await openStory(page, persona, { height: 9000 });
    await expect(page.getByTestId("stage-ranked-lists").locator("li")).toHaveCount(20, { timeout: 25_000 });
    await page.getByRole("button", { name: "Show the full tables by day, time and store" }).click({ timeout: 25_000 });
    await expect(page.getByText("These 3 stores")).toBeVisible();
    await expect(page.getByTestId("geo-metric-pills")).toBeVisible();
    await expect(page.getByTestId("what-changed-driver-chip")).toHaveCount(5);
    await expect(page.getByTestId("stage-purchase-intent-badge")).toContainText("74%");
    await page.waitForTimeout(1_000);
    const { mapSentence, ...now } = await valuesOn(page);
    const before = JSON.parse(readFileSync(FILE, "utf8"));
    // Since then staff, and only staff, got an Edit button on each retailer. It adds no figure.
    if (persona === "admin-multi") {
      before.lists = before.lists.map((row: string) => row.replace(/(?=Build buyer pack$)/, "Edit"));
    }
    // Every state now has its label on the map. Tennessee's stood only in the list and the key before.
    before.states = [...before.states, "148"].sort();
    // The earlier rate now stands after the same words.
    expect(now.purchaseIntent.startsWith(before.purchaseIntent), now.purchaseIntent).toBe(true);
    // A sentence may repeat a figure. It may not bring in one of its own.
    expect(mapSentence.length).toBeGreaterThan(0);
    for (const figure of mapSentence) expect(before.states).toContain(figure);
    expect({ ...now, purchaseIntent: "" }).toEqual({ ...before, purchaseIntent: "" });
  });
}
