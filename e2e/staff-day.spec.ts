import { expect, test, type Page } from "@playwright/test";
import {
  brandOf,
  openDaily,
  recapAnswers,
  recapRow,
  switchToSecondBrand,
  TENANT_A,
  TENANT_B,
  type Answers,
} from "./fixtures/dailyStaff";

interface Notice {
  bucket: string;
  title: string;
  subtitle: string;
  severity: string;
  actionUrl: string;
  actionLabel: string;
  refId: string;
}

const notice = (bucket: string, title: string, refId: string): Notice => ({
  bucket,
  title,
  subtitle: "Dec 18",
  severity: "low",
  actionUrl: bucket === "rebooks" ? "/buyer-report" : "/recaps/missing",
  actionLabel: "Open",
  refId,
});

/** Work waiting on two brands. */
const notices = () => ({
  A: [
    notice("missing_recaps", "Recap due · Kroger #12", "m1"),
    notice("rebooks", "Rebook · Whole Foods #104", "r1"),
    notice("rebooks", "Rebook · Central Market #2", "r2"),
    notice("rebooks", "Rebook · Randalls #3", "r3"),
  ],
  B: [notice("missing_recaps", "Recap due · Summit Store", "z1")],
});

function homeAnswers(
  work: ReturnType<typeof notices>,
  brand: ReturnType<typeof brandOf>,
): Answers {
  return {
    ...recapAnswers([recapRow(1, "HEB #7", { ago: 45 })], brand),
    LiveShiftBoardQuery: () => ({ liveShiftBoard: [] }),
    RoiPacingQueriesTodayAttentionQueueQuery: (vars) => {
      const items = work[brand(vars)];
      const keys = [...new Set(items.map((n) => n.bucket))];
      return {
        todayAttentionQueue: {
          totalCount: items.length,
          buckets: keys.map((key) => {
            const mine = items.filter((n) => n.bucket === key);
            return { key, label: key, count: mine.length, items: mine };
          }),
        },
      };
    },
    RoiPacingMutationsDiscardTodayAttentionItemsMutation: (vars) => {
      const gone = new Set((vars.items as { refId: string }[]).map((i) => i.refId));
      const b = brand(vars);
      const before = work[b].length;
      work[b] = work[b].filter((n) => !gone.has(n.refId));
      return {
        discardTodayAttentionItems: {
          ok: true,
          reason: null,
          discardedCount: before - work[b].length,
          fingerprints: [],
        },
      };
    },
  };
}

/** Brand totals behind the approvals and recaps stages. */
async function routeTotals(page: Page) {
  await page.route(/\/api\/admin\/ops-triage/, (route) => {
    const brand = (t: typeof TENANT_A | typeof TENANT_B, recaps: number) => ({
      id: t.id,
      uuid: t.uuid,
      name: t.name,
      requestUrlName: t.requestUrlName,
      tenantSlug: t.tenantSlug,
      checkinCode: null,
      logo: null,
      pendingApprovals: 0,
      overdueApprovals72h: 0,
      recapsNeedsReview: recaps,
      overdueRecaps24h: 0,
      pendingWalkups: 0,
      pendingReceipts: 0,
      awaitingPayoutReceipts: 0,
      totalActionable: recaps,
      urgencyScore: 1,
      oldestPendingAt: null,
      oldestPendingHours: 0,
      oldestPendingAgeLabel: "",
      oldestPendingKind: "recap",
      oldestPendingTargetPath: "/recaps/list",
    });
    return route.fulfill({
      headers: {
        "access-control-allow-origin": "*",
        "access-control-allow-headers": "*",
      },
      json: {
        ok: true,
        brands: [brand(TENANT_A, 1), brand(TENANT_B, 0)],
        totals: {
          pendingApprovals: 0,
          overdueApprovals72h: 0,
          recapsNeedsReview: 1,
          overdueRecaps24h: 0,
          pendingWalkups: 0,
          pendingReceipts: 0,
          awaitingPayoutReceipts: 0,
          totalActionable: 1,
          brandsWithWork: 1,
        },
      },
    });
  });
}

async function openHome(page: Page, url = "/") {
  const work = notices();
  await routeTotals(page);
  const calls = await openDaily(page, url, homeAnswers(work, brandOf(page)));
  await expect(page.getByTestId("admin-work-queue")).toBeVisible({ timeout: 20_000 });
  return calls;
}

const stage = (page: Page, name: RegExp) =>
  page.getByTestId("admin-work-queue").getByRole("button", { name });
const queueRows = (page: Page) => page.locator("[data-work-queue-row]");

test.describe("Needs you", () => {
  for (const [name, url] of [
    ["the dashboard", "/"],
    ["the inbox", "/inbox"],
  ]) {
    test(`asks again for the new brand after a switch on ${name}`, async ({ page }) => {
      await openHome(page, url);
      await expect(stage(page, /^Rebooks/)).toContainText("3");
      await switchToSecondBrand(page);
      await expect(stage(page, /^Missing recaps/)).toContainText("1");
      // The dashboard lists queues with nothing in them on one line.
      if (url === "/") {
        await expect(page.getByTestId("work-queue-clear-stages")).toContainText(/rebooks/i);
      } else {
        await expect(stage(page, /^Rebooks/)).toContainText("0");
      }
      await stage(page, /^Missing recaps/).click();
      await expect(queueRows(page).filter({ hasText: "Summit Store" })).toBeVisible();
      await expect(queueRows(page).filter({ hasText: "Kroger #12" })).toHaveCount(0);
    });
  }

  test("each stage says what waits in it, and the list how it is sorted", async ({ page }) => {
    await openHome(page);
    await expect(stage(page, /^Rebooks 3 to book again$/)).toBeVisible();
    await expect(stage(page, /^Recap review \d+ to approve$/)).toBeVisible();
    await expect(page.getByTestId("admin-work-queue").getByText("Most urgent first")).toBeVisible();
  });

  test("a discard moves on to the row now in that place", async ({ page }) => {
    await openHome(page);
    await stage(page, /^Rebooks/).click();
    // One group of three. Enter opens it.
    await expect(queueRows(page)).toHaveCount(1);
    await queueRows(page).first().focus();
    await page.keyboard.press("Enter");
    await expect(queueRows(page)).toHaveCount(4);
    const second = await queueRows(page).nth(3).innerText();
    await queueRows(page).nth(2).focus();
    await page.keyboard.press("d");
    await expect(queueRows(page)).toHaveCount(3);
    await expect(queueRows(page).nth(2)).toBeFocused();
    expect(await queueRows(page).nth(2).innerText()).toBe(second);
    // With one left the group is gone, and that one row has the focus.
    await page.keyboard.press("d");
    await expect(queueRows(page)).toHaveCount(1);
    await expect(queueRows(page).first()).toBeFocused();
  });

  test("Review opens recaps of every date", async ({ page }) => {
    await openHome(page);
    await stage(page, /^Recap review/).click();
    await queueRows(page).first().getByRole("button", { name: "Review" }).click();
    await expect(page).toHaveURL(/\/recaps\/list\?.*range=all/);
    await expect(page.locator("main").getByRole("link", { name: /^HEB #7/ })).toBeVisible();
  });
});

test.describe("Export", () => {
  for (const persona of ["admin-multi", "client-single"] as const) {
    test(`waits for newly picked dates, ${persona}`, async ({ page }) => {
      let release = () => {};
      let held: Promise<void> | null = null;
      const answers: Answers = {
        ClientHomeOverviewQuery: async () => {
          if (held) await held;
          return undefined;
        },
      };
      await openDaily(page, "/", answers, { persona });
      const menu = page.getByRole("combobox", { name: "Overview date horizon" });
      const button = page.getByRole("button", { name: "Export" });
      const item = (name: string) => page.getByRole("menuitem", { name, exact: true });
      await expect(menu).toBeVisible({ timeout: 20_000 });
      await button.click();
      await expect(item("Copy brief")).toBeEnabled({ timeout: 20_000 });
      await page.keyboard.press("Escape");

      held = new Promise((done) => {
        release = done;
      });
      await menu.selectOption({ label: "Last month" });
      await button.click();
      await expect(page.getByText("Loading results", { exact: true })).toBeVisible();
      await expect(item("Copy brief")).toBeDisabled();
      await expect(item("CSV")).toBeDisabled();
      release();
      await expect(item("Copy brief")).toBeEnabled();
      await expect(item("CSV")).toBeEnabled();
    });
  }

  test("Escape closes the menu and stays on the button", async ({ page }) => {
    await openDaily(page, "/", {});
    const button = page.getByRole("button", { name: "Export" });
    await expect(button).toBeVisible({ timeout: 20_000 });
    await button.focus();
    await page.keyboard.press("Enter");
    await page.keyboard.press("Tab");
    await expect(button).not.toBeFocused();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("menu", { name: "Export options" })).toHaveCount(0);
    await expect(button).toBeFocused();
  });
});

test.describe("Missing recaps", () => {
  const events = () =>
    ["Kroger #12", "Sprouts #218"].map((store, i) => ({
      eventUuid: `ev-${i}`,
      eventName: `${store} Demo`,
      venue: store,
      address: `${i + 1} Test St, Austin, TX`,
      stateCode: "TX",
      date: new Date(Date.now() - (i + 1) * 30 * 3600e3).toISOString(),
      startTime: null,
      endTime: null,
      hoursOverdue: (i + 1) * 30,
      requestUuid: `r-${i}`,
      suggestedWalkupAttach: null,
      assignedAmbassadors: [
        {
          ambassadorEventUuid: `ae-${i}`,
          ambassadorUuid: `ba-${i}`,
          name: `Test Person ${i + 1}`,
          email: `test${i + 1}@example.test`,
          isApproved: true,
          lastNudgedAt: i ? null : new Date(Date.now() - 3 * 3600e3).toISOString(),
          lastNudgeChannel: i ? null : "push",
        },
      ],
    }));

  test("offers the chase list and the ambassador's profile", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    const calls = await openDaily(page, "/recaps/missing", {
      ...recapAnswers([], brandOf(page)),
      MissingRecapEventsQuery: () => ({ missingRecapEvents: events() }),
      AmbassadorProfileDetailQuery: () => ({
        ambassadorProfileDetail: {
          ambassador: null,
          fullName: "Test Person 1",
          email: "test1@example.test",
          phone: "(555) 555-0100",
          bio: null,
          college: null,
          inCollege: false,
          headshotUrl: null,
          resumeUrl: null,
          ratingAverage: null,
          ratingCount: 0,
          jobsCount: 0,
          onTimeRate: null,
          reliabilityScore: null,
          reliabilityLabel: null,
          completedShifts: 0,
          droppedShifts: 0,
          claimedShifts: 0,
          brandCertifications: [],
          photos: [],
          gigHistory: [],
        },
      }),
    });
    await expect(page.getByText("Kroger #12").first()).toBeVisible();
    await expect(page.getByRole("button", { name: /nudge/i })).toHaveCount(0);
    await expect(page.locator("main")).not.toContainText(/push/i);

    const copy = page.getByTestId("missing-recaps-copy-all-chase-btn");
    await expect(copy).toHaveClass(/spark-btn-primary/);
    await copy.click();
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    expect(copied).toContain("Kroger #12");
    expect(copied).toContain("Sprouts #218");

    // Picking an event still offers Dismiss and Clear.
    await page.getByRole("checkbox").nth(1).check();
    await expect(page.getByRole("button", { name: /^Dismiss selected/ })).toBeEnabled();
    await expect(page.getByRole("button", { name: "Clear", exact: true })).toBeEnabled();

    await page.getByRole("button", { name: "Test Person 1", exact: true }).click();
    const profile = page.getByRole("dialog", { name: "Test Person 1" });
    await expect(profile.getByRole("link", { name: /555-0100/ })).toHaveAttribute(
      "href",
      "tel:5555550100",
    );
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    expect(calls.map((c) => c.op).filter((op) => /Nudge/i.test(op))).toEqual([]);
  });
});
