import { expect, test, type Page } from "@playwright/test";
import { installMockGraphql, seedSparkSession } from "./fixtures/mockGraphql";

type Persona = "admin-multi" | "client-single";

const intent = (rate: number, yes: number, asked: number) => ({
  metrics: { totalEvents: 18, consumersSampled: 810, purchaseIntent: rate, purchaseIntentBase: asked },
  performanceInsights: { willingToPurchase: yes },
});
// The report asks for this same figure, so it has to match the shared mock's answer.
const PURCHASE_INTENT = {
  currentDashboard: intent(74.2, 475, 640),
  priorDashboard: intent(69.5, 375, 540),
};

const HOURS = {
  payrollTimesheet: {
    totalHours: 12,
    rows: [{ ambassadorUuid: "ba-1", name: "Jordan Lee", shifts: 2, hours: 12 }],
  },
};
const GOAL = {
  tenantGoals: {
    year: 2026,
    items: [{ metric: "consumers_reached", label: "Consumers reached", target: 5000, current: 3210 }],
  },
};
const WHAT_CHANGED = {
  tenantWhatChanged: { text: "Consumers sampled rose from 690 to 810.", drivers: [] },
};

/** Opens Home with some requests failing. `failing` can change while the page is open. */
async function openHome(page: Page, persona: Persona, ...names: string[]) {
  const failing = new Set(names);
  const answers: Record<string, unknown> = {
    ClientProgramSnapshotQuery: PURCHASE_INTENT,
    PayrollTimesheetQuery: HOURS,
    TenantGoalsQuery: GOAL,
    TenantWhatChangedQuery: WHAT_CHANGED,
  };
  const sent: string[] = [];
  await page.setViewportSize({ width: 1440, height: 900 });
  await seedSparkSession(page, { appearance: "light", authenticated: true, persona });
  await installMockGraphql(page, { persona });
  await page.route(/graphql$/, async (route) => {
    const asked = route.request().postDataJSON() as {
      operationName?: string;
      query?: string;
    } | null;
    const name = asked?.operationName ?? "";
    // Asked by id first, then in full if the server does not know the id. That is one request.
    if (!asked?.query) sent.push(name);
    if (failing.has(name)) return route.fulfill({ status: 500, body: "{}" });
    if (answers[name]) return route.fulfill({ json: { data: answers[name] } });
    return route.fallback();
  });
  await page.goto("/", { waitUntil: "domcontentloaded" });
  const results = page.locator("#performance");
  await expect(results).toBeAttached({ timeout: 20_000 });
  await results.scrollIntoViewIfNeeded();
  const count = (name: string) => sent.filter((n) => n === name).length;
  return {
    failing,
    count,
    results,
    stage: page.locator("[data-program-performance-stage]").first(),
    sentence: page.getByTestId("client-home-plain-summary"),
    body: page.locator("#client-program-report"),
    menu: page.getByRole("combobox", { name: "Overview date horizon" }),
  };
}

test("a client's page is drawn once after the main address sends them on", async ({ page }) => {
  await page.addInitScript(() => {
    const drawn = new Set<Element>();
    new MutationObserver(() => {
      const results = document.getElementById("performance");
      if (results) drawn.add(results);
      document.documentElement.dataset.timesDrawn = String(drawn.size);
    }).observe(document, { childList: true, subtree: true });
  });
  // Slow enough to see a page that is built, dropped and built again.
  const browser = await page.context().newCDPSession(page);
  await browser.send("Emulation.setCPUThrottlingRate", { rate: 6 });
  const { sentence } = await openHome(page, "client-single");
  await expect(sentence).toBeVisible({ timeout: 20_000 });
  await expect(page).toHaveURL(/\/client-dashboard$/);
  await expect(page.locator("html")).toHaveAttribute("data-times-drawn", "1");
});

test("the Admin page stays up without the menu counts, the checklist and the brand switch", async ({ page }) => {
  const { results, sentence, count } = await openHome(
    page,
    "admin-multi",
    "SidebarCountsQuery",
    "SetupChecklistQuery",
    "BrandCompareGateQuery",
  );
  await expect(page.locator("#ops-triage")).toContainText("Needs you");
  await expect(sentence).toBeVisible({ timeout: 20_000 });
  // The next steps stay above the results.
  const steps = await page.locator("#what-next").boundingBox();
  const below = await results.boundingBox();
  expect(steps!.y).toBeLessThan(below!.y);
  await expect(page.getByText("This section couldn't load.")).toHaveCount(0);
  expect(count("SetupChecklistQuery")).toBeGreaterThan(0);
  expect(count("BrandCompareGateQuery")).toBeGreaterThan(0);
});

test("the client page says its approvals did not load, and asks again", async ({ page }) => {
  const { failing, sentence } = await openHome(page, "client-single", "SidebarCountsQuery");
  const decisions = page.getByTestId("client-home-needs-decision");
  await expect(decisions).toContainText("Approvals and messages did not load.");
  await expect(sentence).toBeVisible({ timeout: 20_000 });

  failing.clear();
  await decisions.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByText("Approvals and messages did not load.")).toHaveCount(0);
  await expect(sentence).toBeVisible();
});

for (const persona of ["admin-multi", "client-single"] as const) {
  test(`results that do not load say so and can be asked for again (${persona})`, async ({
    page,
  }) => {
    const { failing, results, stage, sentence } = await openHome(
      page,
      persona,
      "ClientHomeOverviewQuery",
      "ProgramPerformanceStageQuery",
    );
    await expect(results).toContainText("Results did not load.", { timeout: 20_000 });
    await expect(results.locator(".skeleton-block")).toHaveCount(0);
    await expect(sentence).toHaveCount(0);
    await expect(page.getByTestId("client-home-upcoming-and-pacing")).toContainText("Coming up");
    await page.getByRole("button", { name: "Export" }).click();
    await expect(page.getByRole("menu")).toContainText("Results did not load");
    await page.keyboard.press("Escape");

    failing.clear();
    await results.getByRole("button", { name: "Try again" }).click();
    await expect(stage).toBeVisible({ timeout: 20_000 });
    await expect(sentence).toBeVisible();
    await expect(results).not.toContainText("did not load");
  });
}

/** Each part of the page that has a request of its own: what it says when that fails, and shows once it is back. */
const PARTS: ReadonlyArray<{
  persona: Persona;
  query: string;
  /** The report's own request, when it carries the same answer: either one is enough to show the part. */
  also?: string;
  says: string;
  /** Left out where the test data has nothing for the part to show. */
  shows?: string;
  /** Loads as it nears the screen. */
  near?: string;
}> = [
  { persona: "admin-multi", query: "PayrollTimesheetQuery", says: "Hours", shows: "12h total" },
  { persona: "admin-multi", query: "StaffingBoardQuery", says: "Staffing for the next 7 days" },
  { persona: "admin-multi", query: "DemoCompletionQuery", says: "Demo completion and reliability" },
  { persona: "admin-multi", query: "SheetShiftsQuery", says: "Shifts on the sheets" },
  { persona: "admin-multi", query: "UpcomingLowStockShiftsQuery", says: "Low stock warnings" },
  { persona: "admin-multi", query: "SetupChecklistQuery", says: "Workspace setup" },
  { persona: "admin-multi", query: "TenantGoalsQuery", says: "Pace to goal", shows: "3,210" },
  {
    persona: "admin-multi",
    query: "TenantWeeklySummaryQuery",
    says: "Weekly summary",
    shows: "18 retail demos ran",
    near: "#staff-only",
  },
  {
    persona: "admin-multi",
    query: "TenantWhatChangedQuery",
    says: "What changed",
    shows: "rose from 690 to 810",
    near: "#client-program-report",
  },
  {
    persona: "client-single",
    query: "TenantWhatChangedQuery",
    says: "What changed",
    shows: "rose from 690 to 810",
    near: "#client-program-report",
  },
  { persona: "client-single", query: "TenantGoalsQuery", says: "Pace to goal", shows: "3,210" },
  {
    persona: "client-single",
    query: "CohortAnalyticsQueriesRepeatVisitCurveQuery",
    says: "Repeat visits",
  },
  { persona: "client-single", query: "TenantPhotoGalleryQuery", says: "Recent photos" },
  {
    persona: "client-single",
    query: "TenantSkuPulseQuery",
    also: "ProgramReportOverviewQuery",
    says: "Samples handed out by product",
  },
];

for (const { persona, query, also = query, says, shows, near } of PARTS) {
  test(`${says} says it did not load, and asks again (${persona})`, async ({ page }) => {
    const { failing, count, sentence } = await openHome(page, persona, query, also);
    await expect(sentence).toBeVisible({ timeout: 20_000 });
    if (near) await page.locator(near).scrollIntoViewIfNeeded();
    const line = page.getByRole("status").filter({ hasText: `${says} did not load.` });
    await expect(line).toBeVisible({ timeout: 20_000 });
    if (shows) await expect(page.getByText(shows)).toHaveCount(0);

    // A second failure says so again: the button reached the server.
    const asked = count(query);
    await line.getByRole("button", { name: "Try again" }).click();
    await expect.poll(() => count(query)).toBeGreaterThan(asked);
    await expect(line).toBeVisible();

    failing.clear();
    await line.getByRole("button", { name: "Try again" }).click();
    await expect(line).toHaveCount(0);
    if (shows) await expect(page.getByText(shows).first()).toBeVisible();
  });
}

test("Hours keeps its tabs when check-ins do not load, and asks again each minute", async ({ page }) => {
  await page.clock.install();
  const { failing, count } = await openHome(page, "admin-multi", "LiveShiftBoardQuery");
  const card = page.locator("#live-clock").getByRole("region", { name: /^(Hours this pay week|Check-ins today)$/ });
  await expect(card).toContainText("12h total", { timeout: 20_000 });
  await card.getByRole("tab", { name: "Today" }).click();
  await expect(card).toContainText("Check-ins did not load.");
  await expect(card).not.toContainText("12h total");
  await expect(card).not.toContainText("Updated");
  await card.getByRole("tab", { name: "Pay week" }).click();
  await expect(card).toContainText("12h total");

  const asked = () => count("PayrollTimesheetQuery");
  const atFirst = asked();
  failing.add("PayrollTimesheetQuery");
  await page.clock.runFor(61_000);
  await expect.poll(asked).toBeGreaterThan(atFirst);
  await page.clock.runFor(31_000);
  await expect(card).toContainText("Hours did not load.");
  await expect(card).not.toContainText("12h total");
  const whileFailing = asked();
  failing.clear();
  await page.clock.runFor(61_000);
  await expect(card).toContainText("12h total");
  expect(asked()).toBeGreaterThan(whileFailing);
});

test("the staff cards ask again on each quiet refresh, and one that came back stays", async ({ page }) => {
  await page.clock.install();
  const { failing, count } = await openHome(page, "admin-multi", "StaffingBoardQuery", "DemoCompletionQuery");
  const today = page.locator("#live-clock");
  const staffing = today.getByRole("status").filter({ hasText: "Staffing for the next 7 days did not load." });
  const demos = today.getByRole("status").filter({ hasText: "Demo completion and reliability did not load." });
  await expect(staffing).toBeVisible({ timeout: 20_000 });
  await expect(demos).toBeVisible();

  failing.delete("StaffingBoardQuery");
  await staffing.getByRole("button", { name: "Try again" }).click();
  await expect(staffing).toHaveCount(0);
  const asked = () => [count("StaffingBoardQuery"), count("DemoCompletionQuery")];
  const [staffingAsked, demosAsked] = asked();

  failing.clear();
  await page.clock.runFor(121_000);
  await expect.poll(() => count("DemoCompletionQuery")).toBeGreaterThan(demosAsked);
  await expect.poll(() => count("StaffingBoardQuery")).toBeGreaterThan(staffingAsked);
  await expect(demos).toHaveCount(0);
  await expect(staffing).toHaveCount(0);
});

test("a section that came back is still there after leaving the page", async ({ page }) => {
  const { failing } = await openHome(page, "admin-multi", "TenantGoalsQuery", "SetupChecklistQuery");
  const failed = page.getByRole("status").filter({ hasText: /^(Pace to goal|Workspace setup) did not load\./ });
  await expect(failed).toHaveCount(2, { timeout: 20_000 });

  failing.clear();
  await failed.filter({ hasText: "Pace to goal" }).getByRole("button", { name: "Try again" }).click();
  await expect(page.getByText("3,210").first()).toBeVisible();
  await expect(failed).toHaveCount(1);

  // The other section was never asked again, so coming back asks for it too.
  await page.getByRole("navigation").getByRole("link", { name: "Recaps" }).first().click();
  await expect(page.locator("#performance")).toHaveCount(0);
  await page.goBack();
  await expect(page.locator("#performance")).toBeAttached({ timeout: 20_000 });
  await expect(page.getByText("3,210").first()).toBeVisible({ timeout: 20_000 });
  await expect(failed).toHaveCount(0);
});

test("sales by product and retailer say they did not load, and ask again", async ({ page }) => {
  const { failing, stage } = await openHome(page, "client-single", "TenantSkuScorecardQuery");
  await expect(stage).toBeVisible({ timeout: 20_000 });
  await stage.getByRole("tab", { name: /Units sold/ }).click();
  const line = stage.getByRole("status").filter({ hasText: "Sales by product and retailer did not load." });
  await expect(line).toBeVisible();
  failing.clear();
  await line.getByRole("button", { name: "Try again" }).click();
  await expect(line).toHaveCount(0);
  await expect(stage.getByTestId("stage-ranked-lists").getByRole("heading").first()).toBeVisible();
});

test("upcoming events and purchase intent fail without the results", async ({ page }) => {
  const { failing, results, stage, sentence } = await openHome(
    page,
    "client-single",
    "TenantRequestsRollupQuery",
    "ClientProgramSnapshotQuery",
  );
  await expect(stage).toBeVisible({ timeout: 20_000 });
  await expect(sentence).toBeVisible();
  const ahead = page.getByTestId("client-home-upcoming-and-pacing");
  await expect(ahead).toContainText("Upcoming events did not load.");
  await expect(stage).not.toContainText("Purchase intent");
  const intentLine = results.getByRole("status").filter({ hasText: "Purchase intent did not load." });
  await expect(intentLine).toBeVisible();

  failing.clear();
  await ahead.getByRole("button", { name: "Try again" }).click();
  await expect(ahead).toContainText("Coming up");
  await intentLine.getByRole("button", { name: "Try again" }).click();
  await expect(stage).toContainText("Purchase intent 74%");
  await expect(results).not.toContainText("did not load");
});

test("other dates bring back what failed", async ({ page }) => {
  const { failing, body, menu, stage } = await openHome(
    page,
    "client-single",
    "TenantRequestsRollupQuery",
    "ClientProgramSnapshotQuery",
    "ProgramReportOverviewQuery",
    "ProgramReportHeaderQuery",
  );
  await expect(stage).toBeVisible({ timeout: 20_000 });
  await body.scrollIntoViewIfNeeded();
  await expect(body).toContainText("This part of the report could not load.", { timeout: 20_000 });
  const ahead = page.getByTestId("client-home-upcoming-and-pacing");
  await expect(ahead).toContainText("Upcoming events did not load.");

  failing.clear();
  await menu.selectOption({ label: "90 days" });
  await expect(ahead).toContainText("Coming up", { timeout: 20_000 });
  await expect(stage).toContainText("Purchase intent");
  await expect(body.getByRole("heading").first()).toBeVisible({ timeout: 20_000 });
  await expect(body).not.toContainText("This part of the report could not load.");
});

test("the results and the report each arrive in one request", async ({ page }) => {
  const { body, count, sentence } = await openHome(page, "client-single");
  await expect(sentence).toBeVisible({ timeout: 20_000 });
  await body.scrollIntoViewIfNeeded();
  await expect(body.getByRole("heading").first()).toBeVisible({ timeout: 20_000 });
  expect(count("ClientHomeOverviewQuery")).toBe(1);
  expect(count("ProgramPerformanceStageQuery")).toBe(0);
  expect(count("ProgramReportOverviewQuery")).toBe(1);
  expect(count("ProgramReportHeaderQuery")).toBe(0);
});

test("a folded section on a phone says it did not load", async ({ page }) => {
  const { results } = await openHome(
    page,
    "client-single",
    "SidebarCountsQuery",
    "ClientHomeOverviewQuery",
    "ProgramPerformanceStageQuery",
    "TenantRequestsRollupQuery",
    "TenantGoalsQuery",
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole("button", { name: /^Needs your decision/ })).toContainText(
    "Approvals did not load",
  );
  const comingUp = page.getByRole("button", { name: /^Coming up/ });
  await expect(comingUp).toContainText("Did not load");
  const goal = page.getByRole("button", { name: /^Pace to goal/ });
  await expect(goal).toContainText("Did not load");

  // The lines are separate cards, with the page's usual gap between them.
  const line = await results.getByText("Results did not load.").boundingBox();
  const next = await goal.boundingBox();
  expect(next!.y - (line!.y + line!.height)).toBeGreaterThanOrEqual(16);
});

test("another territory never keeps the last one's figure, and starts over", async ({ page }) => {
  const { failing, results, stage } = await openHome(page, "client-single");
  await expect(stage).toContainText("Purchase intent 74%", { timeout: 20_000 });

  failing.add("ClientProgramSnapshotQuery").add("ClientHomeOverviewQuery");
  failing.add("ProgramPerformanceStageQuery").add("TenantRequestsRollupQuery");
  failing.add("TenantGoalsQuery").add("TenantPhotoGalleryQuery");
  failing.add("CohortAnalyticsQueriesRepeatVisitCurveQuery");
  await page.getByTestId("territory-pin-trigger").click();
  await page.getByRole("group", { name: "Select US states" }).getByRole("button", { name: "FL" }).click();
  await page.getByRole("button", { name: "Save territory" }).click();
  await expect(results).toContainText("Results did not load.");
  await expect(results).toContainText("Upcoming events did not load.");
  for (const part of ["Pace to goal", "Recent photos", "Repeat visits", "Purchase intent"]) {
    await expect(results).toContainText(`${part} did not load.`);
  }

  // Everything answers again, and each part comes back without a click. (How much
  // of the first view is still kept depends on what loaded since, so it may be asked for.)
  failing.clear();
  await page.getByTestId("territory-mode-national").click();
  await expect(stage).toContainText("Purchase intent 74%");
  await expect(results).not.toContainText("did not load");
});

test("a purchase intent that did not load leaves with its territory", async ({ page }) => {
  const { failing, stage } = await openHome(page, "client-single");
  await expect(stage).toContainText("Purchase intent 74%", { timeout: 20_000 });
  await expect(stage).toContainText("Citrus Spark 12oz");

  // The report's own request carries the list of products too.
  failing.add("ClientProgramSnapshotQuery");
  failing.add("TenantSkuPulseQuery").add("ProgramReportOverviewQuery");
  await page.getByTestId("territory-pin-trigger").click();
  await page.getByRole("group", { name: "Select US states" }).getByRole("button", { name: "FL" }).click();
  await page.getByRole("button", { name: "Save territory" }).click();
  await expect(page.getByTestId("territory-mode-national")).toBeVisible();
  await expect(stage).toContainText("Consumers sampled");
  await expect(stage).not.toContainText("Purchase intent");
  await expect(stage).toContainText("Samples handed out by product did not load.");

  // The list comes back with its own territory, without a click.
  failing.delete("TenantSkuPulseQuery");
  failing.delete("ProgramReportOverviewQuery");
  await page.getByTestId("territory-mode-national").click();
  await expect(stage).toContainText("Citrus Spark 12oz");
  await expect(stage).not.toContainText("did not load");
});
