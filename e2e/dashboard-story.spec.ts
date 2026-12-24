import { expect, test, type Locator, type Page } from "@playwright/test";
import { openStory, type Json } from "./fixtures/dashboardStory";

const bar = (page: Page) => page.getByTestId("dashboard-control-row");
const figures = (page: Page) => page.getByTestId("dashboard-key-figures");
const tiles = (page: Page) => page.getByRole("tablist", { name: "Program KPI chart switcher" });
const stage = (page: Page) => page.locator("[data-program-performance-stage]").first();
const chapters = (page: Page) => page.locator("[data-dash-chapter]:visible h2");
const lit = (page: Page) =>
  page.getByRole("navigation", { name: "Report sections" }).locator('[aria-current="location"]');
const box = async (el: Locator) => (await el.boundingBox())!;
const times = (asked: string[], op: string) => asked.filter((name) => name === op).length;

async function scrollBy(page: Page, down: number) {
  await page.mouse.move(700, 500);
  await page.mouse.wheel(0, down);
}
/** What does not fit the width it has. */
const cut = (els: Locator) =>
  els.evaluateAll((all) =>
    all.filter((el) => el.scrollWidth > el.clientWidth + 1).map((el) => el.textContent),
  );

test("the key figures stay in the bar, and never for dates that are still loading", async ({
  page,
}) => {
  test.setTimeout(60_000);
  let release = () => {};
  let wait: Promise<void> | null = null;
  const asked = await openStory(page, "client-single", {
    answer: async (op, data) => {
      if (op === "ClientHomeOverviewQuery" && wait) await wait;
      return data;
    },
  });
  await expect(tiles(page)).toContainText("2,962", { timeout: 20_000 });
  await expect(figures(page)).toHaveCount(0);
  await scrollBy(page, 200);
  await expect(figures(page)).toHaveCount(0);
  const height = (await box(bar(page))).height;

  await scrollBy(page, 1_100);
  await expect(figures(page)).toBeVisible();
  await expect(figures(page).locator("dt")).toHaveText([
    "Consumers sampled",
    "Units sold",
    "Events run",
    "States",
  ]);
  await expect(figures(page).locator("dd")).toHaveText(["2,962", "936", "41", "6"]);
  expect((await box(bar(page))).height).toBe(height);
  // The page keeps its title for people who listen to it.
  await expect(page.getByRole("heading", { level: 1, name: "Dashboard" })).toHaveCount(1);

  wait = new Promise((done) => (release = done));
  await page.getByRole("combobox", { name: "Overview date horizon" }).selectOption({ label: "90 days" });
  await expect(figures(page)).toHaveCount(0);
  await page.waitForTimeout(400);
  await expect(figures(page)).toHaveCount(0);
  release();
  wait = null;
  await expect(figures(page)).toBeVisible({ timeout: 20_000 });
  const shown = await figures(page).locator("dd").first().innerText();
  expect(shown).not.toBe("2,962");
  await expect(tiles(page).getByRole("tab").first()).toContainText(shown);
  expect(times(asked, "ClientHomeOverviewQuery")).toBe(2);

  // Paper has the tiles themselves.
  await page.emulateMedia({ media: "print" });
  await expect(figures(page)).toBeHidden();
});

test("the staff page has the figures in the bar from the start, until the results are on screen", async ({
  page,
}) => {
  await openStory(page, "admin-multi");
  await expect(figures(page).locator("dd")).toHaveText(["2,962", "936", "41", "6"], { timeout: 20_000 });
  await expect(page.getByRole("heading", { level: 1, name: "Dashboard" })).toBeInViewport();
  const [title, first] = [await box(page.getByRole("heading", { level: 1 })), await box(figures(page))];
  expect(first.x).toBeGreaterThan(title.x + title.width);
  const { height } = await box(bar(page));
  // What needs a person still comes first, and nothing in it moved down.
  const needs = await box(page.locator("#ops-triage"));
  expect(needs.y).toBeLessThan((await box(stage(page))).y);
  await tiles(page).evaluate((el) => el.scrollIntoView({ block: "center" }));
  await expect(figures(page)).toHaveCount(0);
  expect((await box(bar(page))).height).toBe(height);
});

for (const width of [1024, 1280, 1920, 2560]) {
  test(`a figure beside the title is whole or left out (${width})`, async ({ page }) => {
    await openStory(page, "admin-multi", {
      width,
      answer: (_op, data) =>
        JSON.parse(
          JSON.stringify(data).replace(
            /"(total|consumers|sold|events)":(\d+)/g,
            (_all, key, n) => `"${key}":${Number(n) * 4321}`,
          ),
        ) as Json,
    });
    await expect(tiles(page)).toContainText(/\d+,\d{3},\d{3}/, { timeout: 20_000 });
    const list = figures(page);
    if (!(await list.isVisible())) return;
    const frame = await box(list);
    for (const item of await list.locator("dd").all()) {
      const one = await box(item);
      const inside = one.y + one.height <= frame.y + frame.height + 1;
      const below = one.y >= frame.y + frame.height;
      expect(inside || below).toBe(true);
      if (inside) expect(one.x + one.width).toBeLessThanOrEqual(frame.x + frame.width + 1);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  });
}

for (const persona of ["admin-multi", "client-single"] as const) {
  test(`dates without an approved event put no row of zeros in the bar (${persona})`, async ({ page }) => {
    const empty = (value: unknown): unknown =>
      Array.isArray(value)
        ? []
        : value && typeof value === "object"
          ? Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, empty(inner)]))
          : typeof value === "number"
            ? 0
            : value;
    await openStory(page, persona, {
      answer: (_op, data) => ("currentBreakdown" in data ? (empty(data) as Json) : data),
    });
    await expect(page.getByText("No approved events in these dates yet.")).toBeVisible({ timeout: 20_000 });
    await page.waitForTimeout(1_000);
    await expect(figures(page)).toHaveCount(0);
  });
}

test("the key figures say which sales channel they are for", async ({ page }) => {
  await openStory(page, "client-single", { channels: true });
  await stage(page).getByRole("tab", { name: /^In-Store/ }).click({ timeout: 20_000 });
  await scrollBy(page, 1_300);
  await expect(figures(page).locator("dd").first()).toHaveText(/In-Store|Retail/);
  const sampled = await figures(page).locator("dd").nth(1).innerText();
  await expect(tiles(page).getByRole("tab").first()).toContainText(sampled);
});

test("a narrow window keeps the title in the bar", async ({ page }) => {
  await openStory(page, "client-single", { width: 768 });
  await expect(tiles(page)).toContainText("2,962", { timeout: 20_000 });
  await page.mouse.move(500, 500);
  await page.mouse.wheel(0, 1_600);
  await page.waitForTimeout(500);
  await expect(figures(page)).toBeHidden();
  await expect(page.getByRole("heading", { level: 1, name: "Dashboard" })).toBeInViewport();
});

for (const width of [390, 768, 1024, 1440]) {
  test(`one lead figure, its earlier value, and nothing cut (${width})`, async ({ page }) => {
    for (const five of [false, true]) {
      await openStory(page, "client-single", {
        width,
        answer: (_op, data) => {
          const kpis = data.tenantConversionKpis as Json | null | undefined;
          // Without a count of demos behind the sales, the fifth tile says what each event reached.
          return five && kpis ? { ...data, tenantConversionKpis: { ...kpis, recaps: 0, events: 0 } } : data;
        },
      });
      const each = tiles(page).getByRole("tab");
      await expect(each).toHaveCount(five ? 5 : 4, { timeout: 20_000 });
      await expect(each.first()).toContainText("2,962");
      await expect(each.first()).toContainText("from 2,536");
      expect(await cut(tiles(page).locator("[data-kpi-figure]"))).toEqual([]);
      // Also with a longer number in every place.
      await tiles(page).locator("[data-kpi-figure]").evaluateAll((all) =>
        all.forEach((el) => (el.textContent = "12,345")),
      );
      expect(await cut(tiles(page).locator("[data-kpi-figure]"))).toEqual([]);
      const lead = await tiles(page).locator("[data-kpi-figure='lead']").evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
      const rest = await tiles(page).locator("[data-kpi-figure='rest']").first().evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
      // At 1024 the tiles share one narrow row, so the figures step down to fit.
      expect([lead, rest]).toEqual([width === 1024 ? 44 : 64, width < 640 || (five && width === 1024) ? 24 : 28]);
    }
  });
}

test("purchase intent has its own line, and arriving late moves nothing", async ({ page }) => {
  let release = () => {};
  const wait = new Promise<void>((done) => (release = done));
  await openStory(page, "client-single", {
    answer: async (op, data) => {
      if (/^(ProgramReportOverviewQuery|ClientProgramSnapshotQuery)$/.test(op)) await wait;
      return data;
    },
  });
  const chart = stage(page).locator("canvas").first();
  await expect(chart).toBeVisible({ timeout: 20_000 });
  await page.waitForTimeout(500);
  const intent = page.getByTestId("stage-purchase-intent-badge");
  await expect(intent).toHaveCount(0);
  const before = (await box(chart)).y;
  release();
  await expect(intent).toContainText("74%", { timeout: 20_000 });
  await expect(intent).toContainText("of 1,248 people sampled where an answer was recorded");
  await expect(intent).toContainText("from 69.5%");
  expect((await box(chart)).y).toBe(before);
});

test("purchase intent names no earlier rate when the earlier dates are too thin to compare", async ({ page }) => {
  await openStory(page, "client-single", {
    answer: (_op, data) => {
      const thin = (data as { priorDashboard?: { metrics: object } }).priorDashboard;
      if (!thin) return data;
      return {
        ...data,
        priorDashboard: {
          metrics: { ...thin.metrics, totalEvents: 2, purchaseIntent: 100, purchaseIntentBase: 5 },
          performanceInsights: { willingToPurchase: 5, knewAboutBrand: 3 },
        },
      };
    },
  });
  const intent = page.getByTestId("stage-purchase-intent-badge");
  await expect(intent).toContainText("74%", { timeout: 20_000 });
  await expect(intent).not.toContainText("from");
});

for (const [persona, width] of [["client-single", 1440], ["admin-multi", 1440], ["client-single", 390]] as const) {
  test(`what changed stays when the results do not load (${persona}, ${width})`, async ({ page }) => {
    await openStory(page, persona, {
      width,
      fail: ["ProgramReportOverviewQuery", "ClientHomeOverviewQuery", "ProgramPerformanceStageQuery"],
    });
    await expect(page.locator("#performance")).toContainText("Results did not load.", { timeout: 20_000 });
    await expect(page.locator("main")).toContainText("What changed");
    if (width === 1440) {
      await expect(page.getByRole("region", { name: "What changed" })).toContainText("led by Whole Foods Market");
    }
  });
}

test("without an answer about buying there is no purchase intent line", async ({ page }) => {
  await openStory(page, "client-single", {
    answer: (_op, data) => {
      const dashboard = {
        metrics: {
          totalEvents: 48,
          consumersSampled: 3242,
          brandAwareness: null,
          purchaseIntent: null,
          brandAwarenessBase: 0,
          purchaseIntentBase: 0,
        },
        performanceInsights: null,
      };
      return Object.fromEntries(
        Object.entries(data).map(([key, value]) => [key, /Dashboard$/.test(key) ? dashboard : value]),
      );
    },
  });
  await expect(page.getByTestId("stage-ranked-lists")).toBeVisible({ timeout: 20_000 });
  await page.waitForTimeout(1_500);
  await expect(page.getByTestId("stage-purchase-intent-badge")).toHaveCount(0);
  await expect(stage(page)).not.toContainText("Purchase intent");
});

test("the reason stands beside the chart, once, and is asked for once", async ({ page }) => {
  const asked = await openStory(page, "client-single", { height: 9000 });
  const reason = page.getByRole("region", { name: "What changed" });
  await expect(reason).toContainText("led by Whole Foods Market", { timeout: 20_000 });
  await page.waitForTimeout(3_000);
  await expect(reason).toHaveCount(1);
  await expect(page.getByTestId("what-changed-driver-chip")).toHaveCount(5);
  const [chart, aside] = [await box(stage(page).locator("canvas").first()), await box(reason)];
  expect(aside.x).toBeGreaterThan(chart.x + chart.width);
  expect(Math.abs(aside.y - chart.y)).toBeLessThan(120);
  for (const op of ["TenantWhatChangedQuery", "ClientHomeOverviewQuery", "ProgramReportOverviewQuery"]) {
    expect(times(asked, op), op).toBe(1);
  }

  // Paper stacks the two, and the chart covers nothing.
  await page.setViewportSize({ width: 800, height: 9000 });
  await page.emulateMedia({ media: "print" });
  const paperChart = await box(stage(page).locator("canvas").first());
  expect((await box(reason)).y).toBeGreaterThanOrEqual(paperChart.y + paperChart.height);
});

test("a reason that does not load leaves the numbers and the chart", async ({ page }) => {
  await openStory(page, "client-single", { fail: ["TenantWhatChangedQuery"] });
  await expect(stage(page).locator("canvas").first()).toBeVisible({ timeout: 20_000 });
  await expect(tiles(page)).toContainText("2,962");
  await tiles(page).getByRole("tab", { name: /Units sold/ }).click();
  await expect(stage(page)).toContainText("Units sold per week");
  // The chart takes the whole width, with the message under it, and no empty column.
  const [plot, whole] = [await box(stage(page).locator("canvas").first()), await box(stage(page))];
  expect(plot.width).toBeGreaterThan(whole.width * 0.9);
  await expect(stage(page)).toContainText("What changed did not load.");
});

test("a phone folds the reason into one row under the chart", async ({ page }) => {
  await openStory(page, "client-single", { width: 390, height: 844 });
  const row = page.getByRole("button", { name: /^What changed/ });
  await expect(row).toBeVisible({ timeout: 20_000 });
  const chart = await box(stage(page).locator("canvas").first());
  expect((await box(row)).y).toBeGreaterThan(chart.y + chart.height);
  expect((await box(row)).y).toBeLessThan((await box(page.getByTestId("stage-ranked-lists"))).y);
});

for (const [persona, first, titles] of [
  [
    "admin-multi",
    "Needs you",
    ["Products and repeat visits", "Where and when", "Shoppers and shelf", "All numbers and photos"],
  ],
  [
    "client-single",
    "Results",
    ["Products and repeat visits", "Where and when", "Shoppers and shelf", "All numbers and photos"],
  ],
] as const) {
  test(`the page reads in chapters, and the links start with ${first}`, async ({ page }) => {
    test.setTimeout(60_000);
    await openStory(page, persona, { height: 9000 });
    await expect(chapters(page)).toHaveText([...titles], { timeout: 25_000 });
    await page.setViewportSize({ width: 1440, height: 900 });
    await expect(lit(page)).toHaveText(first);
    const links = page.getByRole("navigation", { name: "Report sections" }).getByRole("link");
    const names = await links.allInnerTexts();
    expect(names[0]).toBe(first);
    if (persona === "client-single") {
      expect(names).not.toContain("Next steps");
      await expect(page.locator("#main-content")).not.toContainText(/Needs you\b(?!r)|Next steps|Staff only/);
      return;
    }
    expect(names.slice(0, 3)).toEqual(["Needs you", "Next steps", "Results"]);
    await links.filter({ hasText: "Next steps" }).click();
    await page.waitForTimeout(3_400);
    await expect(lit(page)).toHaveText("Next steps");
    const under = await box(bar(page));
    const gap = (await box(page.locator("#what-next"))).y - (under.y + under.height);
    expect(Math.abs(gap)).toBeLessThan(60);
  });
}

test("the reports page keeps its own order, in the chapters of the dashboard", async ({ page }) => {
  const asked = await openStory(page, "client-single", { path: "/reports", height: 9000 });
  await expect(page.getByTestId("what-changed-card")).toBeVisible({ timeout: 25_000 });
  await page.waitForTimeout(2_000);
  await expect(page.getByTestId("what-changed-card")).toHaveCount(1);
  await expect(page.locator("[data-dash-chapter]")).toHaveText([
    "Products and repeat visits",
    "Where and when",
    "Shoppers and shelf",
    "All numbers and photos",
  ]);
  expect(times(asked, "TenantWhatChangedQuery")).toBe(1);
});

for (const width of [900, 1200, 1440]) {
  test(`every next step reads in full (${width})`, async ({ page }) => {
    await openStory(page, "admin-multi", { width });
    const steps = page.locator("#what-next");
    await steps.scrollIntoViewIfNeeded();
    await expect(steps).toContainText("Tennessee has had no approved recap for 4 weeks.", {
      timeout: 25_000,
    });
    expect(await cut(steps.locator("li p, li h3"))).toEqual([]);
  });
}

for (const [decisions, rows] of [
  [0, 0],
  [1, 1],
  [2, 2],
  [3, 2],
] as const) {
  test(`one line of decisions, each with its button (${decisions})`, async ({ page }) => {
    const asked = await openStory(page, "client-single", { decisions });
    await expect(tiles(page)).toContainText("2,962", { timeout: 20_000 });
    await page.waitForTimeout(1_500);
    const card = page.getByTestId("client-home-needs-decision");
    if (!decisions) return void (await expect(card).toHaveCount(0));
    const buttons = card.getByRole("button", { name: /(Review|Open)$/ });
    await expect(buttons).toHaveCount(rows);
    for (const row of await buttons.all()) expect((await box(row)).height).toBeGreaterThanOrEqual(44);
    const tops = await Promise.all((await buttons.all()).map(async (row) => (await box(row)).y));
    expect(new Set(tops).size).toBe(1);
    await expect(card.locator(".spark-btn-primary")).toHaveCount(1);
    if (decisions < 3) return;
    await expect(card).toContainText("Harris Teeter Neighborhood Food & Pharmacy #88");
    // Asks first, and sends nothing.
    await card.getByRole("button", { name: "Rebook", exact: true }).click();
    await expect(page.getByRole("alertdialog").or(page.getByRole("dialog"))).toBeVisible();
    await page.keyboard.press("Escape");
    expect(asked.filter((op) => /mutation|rebook|create/i.test(op))).toEqual([]);
  });
}

test("people who only look see what is open, and no action they cannot take", async ({ page }) => {
  await openStory(page, "client-single", { decisions: 3, viewOnly: true });
  const card = page.getByTestId("client-home-needs-decision");
  await expect(card.getByRole("heading", { name: "Open items" })).toBeVisible({ timeout: 20_000 });
  await expect(card.getByRole("button", { name: /View$/ })).toHaveCount(1);
  await expect(card.getByRole("button", { name: /Open$/ })).toHaveCount(1);
  await expect(card.getByRole("button", { name: /Review|Re-?book|Approve/ })).toHaveCount(0);
});
