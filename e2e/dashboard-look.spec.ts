import { expect, test, type Locator, type Page } from "@playwright/test";
import { noResults, openStory } from "./fixtures/dashboardStory";
import { fieldPhotos } from "./fixtures/fieldPhotos";

const stage = (page: Page) => page.locator("[data-program-performance-stage]").first();
const box = async (at: Locator) => (await at.boundingBox())!;

/** Down the page the way a reader goes, so every part of it loads. */
async function readDown(page: Page) {
  for (let y = 400; y < 14_000; y += 600) {
    const height = await page.evaluate((to) => {
      const page = document.scrollingElement!;
      const main = document.querySelector("main")!;
      page.scrollTo(0, to);
      main.scrollTo(0, to);
      return Math.max(page.scrollHeight, main.scrollHeight);
    }, y);
    await page.waitForTimeout(150);
    if (y > height) break;
  }
}

for (const width of [1024, 1440]) {
  test(`figures, changes and notes stand on one line across the tiles (${width})`, async ({ page }) => {
    await openStory(page, "client-single", { width });
    const tiles = stage(page).locator("[data-fused-kpi-band]");
    await expect(tiles).toContainText("2,962", { timeout: 20_000 });
    for (const part of ["[data-kpi-figure='rest']", "[data-kpi-change]"]) {
      const rows = await tiles.locator(part).evaluateAll((all) =>
        all.map((el) => {
          const { left, top, bottom } = el.getBoundingClientRect();
          return { left, top: Math.round(top), bottom: Math.round(bottom) };
        }),
      );
      // The headline tile has the row to itself on a wide screen; the others share one.
      const shared = rows.slice(part.includes("rest") ? 0 : 1);
      expect(shared.length).toBeGreaterThanOrEqual(3);
      expect(new Set(shared.map((row) => (part.includes("rest") ? row.bottom : row.top))).size).toBe(1);
    }
  });
}

for (const [width, height] of [[1440, 900], [1024, 800], [390, 844]] as const) {
  test(`every state with a figure has its label on the map (${width})`, async ({ page }) => {
    await openStory(page, "client-single", { width, height, path: "/client-dashboard#report-markets" });
    const map = page.locator("#report-markets svg[role='img']").first();
    await expect(map).toBeVisible({ timeout: 20_000 });
    const labels = map.locator("[data-state-label]");
    await expect(labels).toHaveCount(6);
    const names = await labels.evaluateAll((all) => all.map((el) => el.getAttribute("data-state-label")).sort());
    expect(names).toEqual(["AZ", "CO", "FL", "NC", "TN", "TX"]);
    // No label lies on another one.
    const boxes = await labels.evaluateAll((all) =>
      all.map((el) => {
        const { left, top, right, bottom } = el.getBoundingClientRect();
        return { left, top, right, bottom };
      }),
    );
    for (const [i, a] of boxes.entries())
      for (const b of boxes.slice(i + 1))
        expect(a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1).toBe(false);
  });
}

test("the pictures beside the products are asked for near their table, not on opening", async ({ page }) => {
  const asked = await openStory(page, "client-single");
  await expect(stage(page)).toContainText("2,962", { timeout: 20_000 });
  await page.waitForTimeout(1_500);
  expect(asked).not.toContain("TenantSkuScorecardQuery");
  await readDown(page);
  await expect.poll(() => asked.filter((op) => op === "TenantSkuScorecardQuery").length).toBe(1);
});

test("dates without results: what is booked first, then one line for each empty section", async ({ page }) => {
  await openStory(page, "client-single", { answer: noResults });
  const sentence = page.getByText("No approved events in these dates yet.");
  const comingUp = page.getByTestId("client-home-upcoming-and-pacing");
  await expect(sentence).toBeVisible({ timeout: 20_000 });
  await expect(comingUp).toBeVisible();
  await expect.poll(async () => (await box(comingUp)).y < (await box(sentence)).y).toBe(true);

  await readDown(page);
  const line = "No approved recaps in these dates yet.";
  for (const title of ["Cohort comparison & repeat-visit lift", "What works best", "All recap metrics"]) {
    const heading = page.getByRole("heading", { name: title, exact: true });
    const section = page.locator(".spark-fills").filter({ has: heading });
    await expect(section.locator("[data-section-empty]")).toHaveText(line);
    const [name, says] = [await box(heading), await box(section.locator("[data-section-empty]"))];
    // Beside its name, not under it.
    expect(Math.abs(name.y + name.height / 2 - (says.y + says.height / 2))).toBeLessThan(6);
    // Nothing to pick and no method to explain while there are no results.
    await expect(section.getByRole("button").filter({ visible: true })).toHaveCount(0);
  }
});

test("dates with results keep what is booked under them", async ({ page }) => {
  await openStory(page, "client-single");
  const comingUp = page.getByTestId("client-home-upcoming-and-pacing");
  await expect(stage(page)).toContainText("2,962", { timeout: 20_000 });
  await expect(comingUp).toBeVisible();
  expect((await box(comingUp)).y).toBeGreaterThan((await box(stage(page))).y);
  await readDown(page);
  const cohorts = page.getByRole("region", { name: "Cohort matrix and repeat-visit curve" });
  await expect(cohorts.getByRole("button", { name: "Repeat-visit curve" })).toBeVisible();
});

test("on a phone an empty section says so on its row", async ({ page }) => {
  await openStory(page, "client-single", { width: 390, height: 844, answer: noResults });
  await expect(page.getByText("No approved events in these dates yet.")).toBeVisible({ timeout: 20_000 });
  await readDown(page);
  const row = page.locator(".phone-fold-bar button").filter({ hasText: "What works best" });
  await expect(row).toContainText("No approved recaps in these dates yet.");
});

test("on a phone every bar in the lists starts and ends at the same place", async ({ page }) => {
  await openStory(page, "client-single", { width: 390, height: 844 });
  await expect(stage(page)).toContainText("2,962", { timeout: 20_000 });
  const tracks = page.locator("[data-stage-lists] [data-ranked-bar-list] .spark-bar");
  await expect(tracks.first()).toBeAttached();
  const ends = await tracks.evaluateAll((all) =>
    all.map((el) => {
      const { left, right } = el.getBoundingClientRect();
      return `${Math.round(left)} to ${Math.round(right)}`;
    }),
  );
  expect(ends.length).toBeGreaterThanOrEqual(20);
  expect([...new Set(ends)]).toHaveLength(1);
});

for (const [width, tall] of [[390, 44], [844, 32], [1440, 32]] as const) {
  test(`${width} wide: the dates menu has a height of its own, which Safari needs`, async ({ page }) => {
    await openStory(page, "client-single", { width });
    const menu = page.getByRole("combobox", { name: "Overview date horizon" });
    await expect(menu).toBeVisible({ timeout: 20_000 });
    // Safari does not follow min-height here, so the size may not rest on it.
    expect(
      await menu.evaluate((el) => {
        el.style.setProperty("min-height", "0", "important");
        return Math.round(el.getBoundingClientRect().height);
      }),
    ).toBe(tall);
  });
}

test("a box with a border keeps room around its words", async ({ page }) => {
  await openStory(page, "client-single", { path: "/reports", channels: true });
  const box = page.getByTestId("channel-comparison-strip").first();
  await expect(box).toBeVisible({ timeout: 20_000 });
  const room = await box.evaluate((el) => {
    const style = getComputedStyle(el);
    return { line: parseFloat(style.borderLeftWidth), left: parseFloat(style.paddingLeft), right: parseFloat(style.paddingRight) };
  });
  expect(room.line).toBe(1);
  expect(Math.min(room.left, room.right)).toBeGreaterThanOrEqual(16);
});

test("the results never slide sideways when the keyboard reaches the photo arrows", async ({ page }) => {
  await openStory(page, "client-single", { width: 700, photos: fieldPhotos(6) });
  const stage = page.locator("[data-program-performance-stage]");
  await expect(stage.getByRole("button", { name: "Next photos" })).toBeVisible({ timeout: 20_000 });
  // The arrows stand a little outside the section's edge. A browser must not be able to scroll to them.
  const moved = await stage.evaluate((el) => {
    el.scrollLeft = 50;
    return el.scrollLeft;
  });
  expect(moved).toBe(0);
});

for (const picture of ["does-not-load", "wide-table"]) {
  test(`on a phone the month's highlight keeps room for its photo (${picture})`, async ({ page }) => {
    await openStory(page, "client-single", { path: "/", width: 390, height: 844, photos: fieldPhotos(1) });
    await page.route(/graphql$/, async (route) => {
      const body = route.request().postData() ?? "";
      if (!body.includes("MonthHighlightQuery")) return route.fallback();
      return route.fulfill({
        json: {
          data: {
            monthHighlight: {
              month: "2026-12",
              label: "December 2026",
              caption: "Shoppers liked the citrus.",
              captionSource: "recap",
              recaps: 41,
              store: null,
              quote: { text: "I would buy this today.", recapUuid: "rc-1", recapKind: "custom" },
              photo: {
                url: `https://storage.googleapis.com/spark-e2e-assets/field-0/${picture}.jpg`,
                category: "Sampling",
                recapUuid: "rc-1",
              },
            },
          },
        },
      });
    });
    await page.goto("/reports");
    const section = page.getByRole("region", { name: "Highlight, December 2026" });
    await expect(section).toBeAttached({ timeout: 20_000 });
    await section.scrollIntoViewIfNeeded();
    if (picture === "does-not-load") {
      await expect(section.getByText("Retry", { exact: true })).toBeAttached({ timeout: 10_000 });
    } else {
      await expect
        .poll(() => section.locator("img").first().evaluate((img: HTMLImageElement) => img.naturalWidth))
        .toBeGreaterThan(0);
    }
    const wide = await section.evaluate((el) => {
      const photo = el.querySelector("a:has(> div)")!.getBoundingClientRect();
      const text = el.querySelector("p + div")!.getBoundingClientRect();
      return Math.round((100 * photo.width) / text.width);
    });
    expect(wide).toBeGreaterThan(95);
  });
}
