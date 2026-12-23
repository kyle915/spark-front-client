import { expect, test, type Page } from "@playwright/test";
import { installMockGraphql, seedSparkSession } from "./fixtures/mockGraphql";

const today = new Date().toISOString().slice(0, 10);

/** One shift for a brand other than the one on screen. */
const OTHER_BRAND_SHIFT = {
  liveShiftBoard: [
    {
      eventUuid: "ev-other",
      eventName: "H-E-B #12 Demo",
      brandName: "Another Brand Co",
      date: today,
      localDate: today,
      startTime: `${today}T00:05:00`,
      endTime: `${today}T00:30:00`,
      startLocal: "00:05",
      endLocal: "00:30",
      lastClockInTapAt: null,
      address: "",
      lat: null,
      lng: null,
      locationSource: null,
      store: "H-E-B #12",
      requestUuid: "req-other",
      onClock: 0,
      noShows: 1,
      pendingApproval: 0,
      assigned: [],
    },
  ],
};

async function openStaff(page: Page) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await seedSparkSession(page, {
    appearance: "light",
    authenticated: true,
    persona: "admin-multi",
  });
  await installMockGraphql(page, { persona: "admin-multi" });
  await page.route(/graphql/, async (route) =>
    /query LiveShiftBoardQuery/.test(route.request().postData() ?? "")
      ? route.fulfill({ json: { data: OTHER_BRAND_SHIFT } })
      : route.fallback(),
  );
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await expect(page.getByTestId("dashboard-control-row")).toBeVisible({ timeout: 20_000 });
}

test("no other brand's work is on a shared screen or on paper", async ({ page }) => {
  await openStaff(page);
  const others = page.getByText("Another Brand Co").filter({ visible: true });
  await expect(others.first()).toBeVisible({ timeout: 20_000 });

  await page.emulateMedia({ media: "print" });
  await expect(others).toHaveCount(0);
  await page.emulateMedia({ media: "screen" });
  await expect(others.first()).toBeVisible();

  await page.getByRole("button", { name: "Export" }).click();
  await page.getByRole("menuitem", { name: "Present" }).click();
  await expect(others).toHaveCount(0);
  await expect(page.locator("#ops-triage")).toBeHidden();
  await expect(page.locator("#live-clock")).toBeHidden();
  await expect(page.locator("#performance")).toBeVisible();
});

test("Export waits for the figures, then copies them", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await openStaff(page);
  // Nothing has been scrolled, so the results have not loaded. Hold them back.
  let release = () => {};
  const held = new Promise<void>((done) => {
    release = done;
  });
  await page.route(/graphql/, async (route) => {
    if (/ProgramPerformanceStageQuery|ClientHomeOverviewQuery/.test(route.request().postData() ?? "")) {
      await held;
    }
    return route.fallback();
  });
  await page.getByRole("button", { name: "Export" }).click();
  const item = (name: string) => page.getByRole("menuitem", { name, exact: true });
  await expect(page.getByText("Loading results", { exact: true })).toBeVisible();
  for (const name of ["Copy brief", "CSV", "Copy card"]) await expect(item(name)).toBeDisabled();
  await expect(item("Present")).toBeEnabled();

  release();
  for (const name of ["Copy brief", "CSV", "Copy card"]) await expect(item(name)).toBeEnabled();
  await expect(page.getByText("Loading results", { exact: true })).toHaveCount(0);
  await item("Copy brief").click();
  await expect
    .poll(() => page.evaluate(() => navigator.clipboard.readText()))
    .toMatch(/\d+ consumers sampled|Consumers sampled: [1-9]/i);
});
