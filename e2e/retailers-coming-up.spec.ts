import { expect, test, type Request } from "@playwright/test";
import { installMockGraphql, seedSparkSession } from "./fixtures/mockGraphql";

type Filters = { chains?: string[]; statusSlugs?: string[] };
type Sent = { q: string | null; listFilters: Filters; countsFilters: Filters };

test("a retailer coming up opens the requests it counted", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await seedSparkSession(page, {
    appearance: "light",
    authenticated: true,
    persona: "client-single",
  });
  await installMockGraphql(page, { persona: "client-single" });
  const asked: Sent[] = [];
  page.on("request", (request: Request) => {
    const body = request.postData() ?? "";
    if (!body.includes("MasterTrackerOverviewQuery")) return;
    asked.push((JSON.parse(body) as { variables: Sent }).variables);
  });
  await page.goto("/client-dashboard", { waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: /^Whole Foods Market: 4 events/ }).click();

  await expect(page).toHaveURL(/\/requests\/list\?.*chain=Whole(%20|\+)Foods(%20|\+)Market/);
  await expect.poll(() => asked.length).toBeGreaterThan(0);
  // By chain, so a store named another way still counts, and active only, as the row does.
  for (const { q, listFilters, countsFilters } of asked) {
    expect(q).toBeNull();
    expect(listFilters.chains).toEqual(["Whole Foods Market"]);
    expect(listFilters.statusSlugs).toEqual(["pending", "queue", "approved", "scheduled"]);
    expect(countsFilters.chains).toEqual(["Whole Foods Market"]);
  }

  // The filter is named, and can be taken off.
  await page.getByRole("button", { name: /^Retailer/ }).click();
  await page.getByRole("option", { name: "All retailers" }).click();
  await expect(page).not.toHaveURL(/chain=/);
  await expect(page.getByRole("button", { name: /^Retailer/ })).toHaveCount(0);
  await expect.poll(() => asked.at(-1)?.listFilters.chains).toBeUndefined();
});
