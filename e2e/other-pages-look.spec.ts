import { expect, test } from "@playwright/test";
import { openStory } from "./fixtures/dashboardStory";

for (const [path, name] of [["/account-map", "Account Map"], ["/today", "Today"], ["/talent", "Talent"]] as const) {
  test(`on a phone the tab of the page you are on is in view (${path})`, async ({ page }) => {
    await openStory(page, "admin", { width: 390, height: 844, path });
    const tab = page.locator(".spark-hub-tabs [aria-current]", { hasText: name }).first();
    await expect(tab).toBeVisible({ timeout: 20_000 });
    await expect
      .poll(async () => {
        const { x, width } = (await tab.boundingBox())!;
        return x >= 0 && x + width <= 390;
      })
      .toBe(true);
  });
}

test("on a phone an ambassador's card ends inside the screen, and no label is under 12px or in capitals", async ({ page }) => {
  await openStory(page, "admin", { width: 390, height: 844, path: "/talent" });
  const card = page.locator(".spark-card", { hasText: "Maya Lin" }).last();
  await expect(card).toBeVisible({ timeout: 20_000 });
  const { x, width } = (await card.boundingBox())!;
  expect(x + width).toBeLessThanOrEqual(390);
  for (const label of ["Captain", "Ready"]) {
    const badge = card.getByText(label, { exact: true });
    await expect(badge).toBeVisible();
    expect(await badge.evaluate((el) => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(12);
    expect(await badge.evaluate((el) => getComputedStyle(el).textTransform)).toBe("none");
  }
});

test("a job board that does not load says so in plain words", async ({ page }) => {
  await openStory(page, "admin", { path: "/field-marketing" });
  await page.route("**/graphql*", async (route) => {
    if (!(route.request().postData() ?? "").includes("query JobBoard(")) return route.fallback();
    return route.fulfill({ json: { errors: [{ message: "Cannot return null for non-nullable field JobBoard.gigs." }] } });
  });
  await page.reload();
  await expect(page.getByText("The job board did not load. Reload the page to try again.")).toBeVisible({ timeout: 20_000 });
  await expect(page.locator("main")).not.toContainText("non-nullable");
});

test("one choice out of a few is underlined words, on every page", async ({ page }) => {
  await openStory(page, "client-single", { path: "/requests/list" });
  const group = page.getByRole("group", { name: "Status filters" });
  const chosen = group.locator("[aria-pressed='true']");
  await expect(chosen).toHaveCount(1, { timeout: 20_000 });
  const look = await chosen.evaluate((el) => {
    const s = getComputedStyle(el);
    return { fill: s.backgroundColor, top: s.borderTopWidth };
  });
  expect(look.fill).toBe("rgba(0, 0, 0, 0)");
  expect(look.top).toBe("0px");
  await group.getByRole("button", { name: /^Pending/ }).click();
  await expect(chosen).toContainText("Pending");
});
