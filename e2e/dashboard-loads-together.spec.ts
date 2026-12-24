import { expect, test, type Page, type Route } from "@playwright/test";
import { installMockGraphql, seedSparkSession, type MockPersona } from "./fixtures/mockGraphql";

/** The results, and one section from the top, the middle and the foot of the report. */
const RESULTS = "ClientHomeOverviewQuery";
const REPORT = [
  "ProgramReportOverviewQuery",
  "CohortAnalyticsQueriesCohortMatrixQuery",
  "TenantFeedbackThemesQuery",
  "TenantRecapFieldTotalsQuery",
];
/** Read only to warm the pages a person may open next. */
const OTHER_PAGES = ["TrackerListQuery", "RecapListKindsQuery"];

interface Asked {
  name: string;
  variables: Record<string, unknown>;
}

const STAFF = { persona: "admin-multi", path: "/" } as const;
const CLIENT = { persona: "client-single", path: "/client-dashboard" } as const;

/** Opens the page with the named reads held back, so what does not wait for them shows. */
async function openHolding(
  page: Page,
  { persona, path }: { persona: MockPersona; path: string },
  held: readonly string[],
  width = 1440,
) {
  const asked: Asked[] = [];
  const waiting: Route[] = [];
  let holding = true;
  await page.setViewportSize({ width, height: 900 });
  await seedSparkSession(page, { appearance: "light", authenticated: true, persona });
  await installMockGraphql(page, { persona });
  await page.route(/graphql$/, async (route) => {
    const body = route.request().postDataJSON() as {
      query?: string;
      variables?: Record<string, unknown>;
    } | null;
    const name = /(?:query|mutation)\s+(\w+)/.exec(body?.query ?? "")?.[1];
    if (!name) return route.fallback();
    asked.push({ name, variables: body?.variables ?? {} });
    if (holding && held.includes(name)) {
      waiting.push(route);
      return;
    }
    return route.fallback();
  });
  await page.goto(path, { waitUntil: "domcontentloaded" });
  await expect(page.getByTestId("dashboard-control-row")).toBeVisible({ timeout: 20_000 });
  return {
    asked,
    names: () => asked.map((a) => a.name),
    release: async () => {
      holding = false;
      await Promise.all(waiting.splice(0).map((route) => route.fallback()));
    },
  };
}

test("the results and the whole report are asked for with the work queue, not after it", async ({ page }) => {
  const { names, release } = await openHolding(page, STAFF, [
    "RoiPacingQueriesTodayAttentionQueueQuery",
  ]);
  await expect
    .poll(() => [RESULTS, ...REPORT].filter((name) => !names().includes(name)), { timeout: 4_000 })
    .toEqual([]);
  await expect(page.getByTestId("admin-work-queue-skeleton")).toBeVisible();
  // The work queue keeps its place above the results while both load.
  const above = await page.evaluate(() => {
    const queue = document.querySelector("[data-testid='admin-work-queue-skeleton']")!;
    const results = document.querySelector("#performance")!;
    return Boolean(queue.compareDocumentPosition(results) & Node.DOCUMENT_POSITION_FOLLOWING);
  });
  expect(above).toBe(true);
  await release();
});

test("a client's report is asked for with the results, not after them", async ({ page }) => {
  const { names, release } = await openHolding(page, CLIENT, [RESULTS]);
  await expect
    .poll(() => REPORT.filter((name) => !names().includes(name)), { timeout: 4_000 })
    .toEqual([]);
  await release();
});

test("a quick look back at the dashboard does not load the whole report again", async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { __later?: number; __farDown?: boolean };
    const now = Date.now.bind(Date);
    Date.now = () => now() + (w.__later ?? 0);
    // While the page still loads it is short, and what is far down looks near.
    const Watcher = window.IntersectionObserver;
    window.IntersectionObserver = class extends Watcher {
      constructor(tell: IntersectionObserverCallback, options?: IntersectionObserverInit) {
        super((entries, watcher) => {
          if (!w.__farDown) tell(entries, watcher);
        }, options);
      }
    };
  });
  await openHolding(page, CLIENT, []);
  // The last section of the report. It asks its questions once it is on the page.
  const foot = page.locator("#report-totals");
  await expect(foot).toBeAttached({ timeout: 15_000 });
  /** Leaves for a while, comes back, and says whether the foot loaded with the results. */
  const comeBackAfter = async (ms: number) => {
    await page.evaluate(() => {
      window.history.pushState({}, "", "/reports");
      window.dispatchEvent(new PopStateEvent("popstate", { state: {} }));
    });
    await expect(page.getByTestId("dashboard-control-row")).toHaveCount(0);
    return page.evaluate(async (later) => {
      const w = window as unknown as { __later?: number; __farDown?: boolean };
      w.__later = (w.__later ?? 0) + later;
      w.__farDown = true;
      window.history.pushState({}, "", "/client-dashboard");
      window.dispatchEvent(new PopStateEvent("popstate", { state: {} }));
      const wait = (time: number) => new Promise((done) => window.setTimeout(done, time));
      while (!document.querySelector("[data-program-performance-stage]")) await wait(20);
      // Sooner than a page that has gone quiet loads the rest of itself.
      await wait(300);
      return Boolean(document.querySelector("#report-totals"));
    }, ms);
  };

  // Within a minute, the foot of the report waits for someone who stays.
  expect(await comeBackAfter(35_000)).toBe(false);
  await expect(foot).toBeAttached({ timeout: 15_000 });
  // After more than a minute it is a first look again.
  expect(await comeBackAfter(90_000)).toBe(true);
});

test("a reload within a minute does not load the whole report again either", async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { __footWithResults?: boolean };
    if (!sessionStorage.getItem("opened")) return sessionStorage.setItem("opened", "1");
    // While the page still loads it is short, and what is far down looks near.
    window.IntersectionObserver = class extends window.IntersectionObserver {
      constructor(_tell: IntersectionObserverCallback, options?: IntersectionObserverInit) {
        super(() => undefined, options);
      }
    };
    const look = () => {
      if (!document.querySelector("[data-program-performance-stage]")) return window.setTimeout(look, 20);
      window.setTimeout(() => {
        w.__footWithResults = Boolean(document.querySelector("#report-totals"));
      }, 300);
    };
    look();
  });
  await openHolding(page, CLIENT, []);
  await expect(page.locator("#report-totals")).toBeAttached({ timeout: 15_000 });
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => "__footWithResults" in window, null, { timeout: 20_000 });
  expect(await page.evaluate(() => (window as unknown as { __footWithResults?: boolean }).__footWithResults)).toBe(false);
  await expect(page.locator("#report-totals")).toBeAttached({ timeout: 15_000 });
});

test("on a phone the report still waits until its row is reached", async ({ page }) => {
  const { names } = await openHolding(page, STAFF, [], 390);
  await expect(page.locator("[data-program-performance-stage]").first()).toBeVisible({ timeout: 20_000 });
  await page.waitForTimeout(1_500);
  expect(REPORT.slice(1).filter((name) => names().includes(name))).toEqual([]);
});

test("other pages are warmed only once the dashboard has all its answers", async ({ page }) => {
  const { names, release } = await openHolding(page, STAFF, ["TenantRecapFieldTotalsQuery"]);
  await expect.poll(names, { timeout: 8_000 }).toContain("TenantRecapFieldTotalsQuery");
  await page.waitForTimeout(6_500);
  expect(OTHER_PAGES.filter((name) => names().includes(name))).toEqual([]);
  await release();
  await expect
    .poll(() => OTHER_PAGES.filter((name) => !names().includes(name)), { timeout: 12_000 })
    .toEqual([]);
});

test("the work queue reads both halves of its counts at once, and shows no count from one half", async ({
  page,
}) => {
  const { asked, release } = await openHolding(page, STAFF, ["LiveShiftBoardQuery", "HomeAttentionQuery"]);
  const halves = (name: string) =>
    new Set(asked.filter((a) => a.name === name).map((a) => JSON.stringify(a.variables))).size;
  await expect
    .poll(() => [halves("LiveShiftBoardQuery"), halves("HomeAttentionQuery")], { timeout: 4_000 })
    .toEqual([2, 2]);
  await expect(page.getByTestId("admin-work-queue-skeleton")).toBeVisible();
  await release();
  await expect(page.getByTestId("admin-work-queue-skeleton")).toHaveCount(0);
});

test("the staffing strip is asked for with the card it sits in", async ({ page }) => {
  const { names, release } = await openHolding(page, STAFF, ["LiveShiftBoardQuery"]);
  await expect.poll(names, { timeout: 4_000 }).toContain("StaffingBoardQuery");
  await release();
  await expect(page.locator("#live-clock")).toBeVisible();
  expect(names().filter((name) => name === "StaffingBoardQuery")).toHaveLength(1);
});
