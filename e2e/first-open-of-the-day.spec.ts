import { expect, test, type Page } from "@playwright/test";
import { installMockGraphql, seedSparkSession, type MockPersona } from "./fixtures/mockGraphql";

/** What the server says to nobody in particular for these, instead of "Authentication required." */
const REFUSED_LIKE_A_STRANGER = new Set([
  "LiveShiftBoardQuery",
  "UpcomingLowStockShiftsQuery",
  "DemoCompletionQuery",
  "PayrollTimesheetQuery",
  "SheetShiftsQuery",
  "StaffingBoardQuery",
  "TenantRequestsRollupQuery",
  "ComplianceDocumentsQueriesSummaryQuery",
]);

const stamp = (time: number) => {
  const [day, clock] = new Date(time).toISOString().split("T");
  return `${day}-${clock.slice(0, 8).replace(/:/g, "-")}-+0000`;
};
const tokenEnding = (inHours: number) => {
  const end = Date.now() + inHours * 3_600_000;
  const payload = JSON.stringify({ username: "someone", exp: stamp(end), origIat: stamp(end - 86_400_000) });
  return `head.${Buffer.from(JSON.stringify({ payload })).toString("base64url")}.sign`;
};

/** Opens the page with yesterday's sign-in, on a server that no longer knows it. */
async function openWithYesterdaysSignIn(page: Page, persona: MockPersona, path: string) {
  const old = tokenEnding(-1);
  const fresh = tokenEnding(24);
  const withOldSignIn: string[] = [];
  let renewals = 0;
  await page.setViewportSize({ width: 1440, height: 900 });
  await seedSparkSession(page, { appearance: "light", authenticated: true, persona });
  await page.addInitScript((token) => {
    if (sessionStorage.getItem("seeded")) return;
    sessionStorage.setItem("seeded", "1");
    localStorage.setItem("@token", token);
  }, old);
  await installMockGraphql(page, { persona });
  await page.route(/graphql$/, async (route) => {
    const body = route.request().postDataJSON() as { query?: string; operationName?: string } | null;
    const name = /(?:query|mutation)\s+(\w+)/.exec(body?.query ?? "")?.[1] ?? body?.operationName ?? "";
    if (name === "RefreshToken") {
      renewals += 1;
      await new Promise((done) => setTimeout(done, 300));
      return route.fulfill({
        json: { data: { refreshToken: { success: true, errors: null, token: { token: fresh } } } },
      });
    }
    if (route.request().headers().authorization === `JWT ${fresh}`) return route.fallback();
    withOldSignIn.push(name);
    await new Promise((done) => setTimeout(done, 120));
    const message = REFUSED_LIKE_A_STRANGER.has(name)
      ? "You do not have permission to perform this action. Client or Spark Admin access required."
      : "Authentication required.";
    return route.fulfill({ json: { data: null, errors: [{ message }] } });
  });
  await page.goto(path, { waitUntil: "domcontentloaded" });
  await expect(page.locator("[data-program-performance-stage]").first()).toBeVisible({ timeout: 20_000 });
  return { withOldSignIn, renewals: () => renewals };
}

for (const [who, persona, path] of [
  ["staff", "admin-multi", "/"],
  ["a client", "client-single", "/client-dashboard"],
] as const) {
  test(`${who} opening the dashboard with yesterday's sign-in gets every part of it`, async ({ page }) => {
    const { withOldSignIn, renewals } = await openWithYesterdaysSignIn(page, persona, path);
    await expect(page.locator("#report-totals")).toBeAttached({ timeout: 15_000 });
    await page.waitForTimeout(1_500);
    expect(withOldSignIn).toEqual([]);
    expect(renewals()).toBe(1);
    await expect(page).toHaveURL(new RegExp(`${path}$`));
    if (persona === "admin-multi") {
      await expect(page.locator("#live-clock")).toBeVisible();
      await expect(page.getByText("Today's shifts did not load.")).toHaveCount(0);
      await expect(page.getByText("Staffing for the next 7 days did not load.")).toHaveCount(0);
      await expect(page.getByText("Hours did not load.")).toHaveCount(0);
    }
  });
}
