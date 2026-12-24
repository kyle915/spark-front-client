import { expect, test, type Page } from "@playwright/test";
import { openStory } from "./fixtures/dashboardStory";

/** Between a phone and a laptop the sidebar and the page share little room. */
const sidebar = (page: Page) => page.getByRole("complementary", { name: "Main navigation" });
const width = async (page: Page) => (await sidebar(page).boundingBox())!.width;

test("below 1100px the sidebar starts closed, opens when asked, and keeps that choice", async ({ page }) => {
  // Every width it has from the first moment, so the page never steps sideways.
  await page.addInitScript(() => {
    const seen = new Set<number>();
    Object.assign(window, { sidebarWidths: seen });
    const look = () => {
      document.querySelectorAll(".spark-sidebar").forEach((el) => seen.add(Math.round(el.getBoundingClientRect().width)));
      if (performance.now() < 4000) requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
  await openStory(page, "client-single", { width: 1024, path: "/upcoming" });
  await expect.poll(() => width(page)).toBe(72);
  expect(await page.evaluate(() => [...(window as unknown as { sidebarWidths: Set<number> }).sidebarWidths].filter(Boolean))).toEqual([72]);
  await page.getByRole("button", { name: /Expand sidebar/ }).first().click();
  await expect.poll(() => width(page)).toBe(256);

  // The wide screen has its own choice, and starts open.
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect.poll(() => width(page)).toBe(256);
  await page.keyboard.press("[");
  await expect.poll(() => width(page)).toBe(72);
  await page.setViewportSize({ width: 1024, height: 900 });
  await expect.poll(() => width(page)).toBe(256);
});

for (const wide of [390, 768, 1024, 1440]) {
  test(`${wide} wide: every store on the schedule can be read`, async ({ page }) => {
    await openStory(page, "admin-multi", { width: wide, path: "/upcoming" });
    const names = page.locator(".spark-upcoming-name");
    await expect(names.first()).toBeVisible({ timeout: 20_000 });
    const cut = await names.evaluateAll((all) =>
      all.filter((el) => el.scrollWidth > el.clientWidth + 1 || el.clientWidth < 100).map((el) => el.textContent),
    );
    expect(cut).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  });
}

for (const wide of [768, 1024, 1440]) {
  test(`${wide} wide: the bar under a new request leaves the sidebar alone`, async ({ page }) => {
    await openStory(page, "admin-multi", { width: wide, path: "/requests/create" });
    const bar = page.getByRole("region", { name: "Booking summary and submit" });
    await expect(bar).toBeVisible({ timeout: 20_000 });
    const box = (await bar.boundingBox())!;
    expect(box.x).toBeCloseTo(await width(page), 0);
    expect(box.x + box.width).toBeCloseTo(wide, 0);
    const look = await bar.evaluate((el) => {
      const style = getComputedStyle(el);
      return { blur: style.backdropFilter, page: style.backgroundColor };
    });
    expect(look).toEqual({ blur: "none", page: "rgb(255, 255, 255)" });
    // Its button ends where the form ends.
    const right = async (part: ReturnType<Page["locator"]>) => {
      const at = (await part.boundingBox())!;
      return at.x + at.width;
    };
    expect(Math.abs((await right(bar.getByRole("button", { name: /^Create request/ }))) - (await right(page.locator("form:has([aria-label='Booking summary and submit'])"))))).toBeLessThanOrEqual(1);
  });
}
