import { expect, test, type Locator, type Page } from "@playwright/test";
import { installMockGraphql, seedSparkSession } from "./fixtures/mockGraphql";

type Asked = { name: string; variables: Record<string, unknown> };
type Answer = unknown | ((variables: Record<string, unknown>) => unknown);

const PHONE = { width: 390, height: 844 };
const LAPTOP = { width: 1440, height: 900 };

/** Signs a client in. `answers` stand in for the shared made-up data, by request name. */
async function signIn(
  page: Page,
  answers: Record<string, Answer> = {},
  size = LAPTOP,
  persona: "client-single" | "admin-multi" = "client-single",
): Promise<Asked[]> {
  const asked: Asked[] = [];
  await page.setViewportSize(size);
  await seedSparkSession(page, {
    appearance: "light",
    authenticated: true,
    persona,
  });
  await installMockGraphql(page, { persona });
  await page.route(/graphql$/, async (route) => {
    const body = route.request().postDataJSON() as {
      operationName?: string;
      query?: string;
      variables?: Record<string, unknown>;
    } | null;
    const name = body?.operationName || (/(?:query|mutation)\s+(\w+)/.exec(body?.query ?? "")?.[1] ?? "");
    const variables = body?.variables ?? {};
    asked.push({ name, variables });
    const answer = answers[name];
    if (answer === undefined) return route.fallback();
    return route.fulfill({
      json: { data: typeof answer === "function" ? answer(variables) : answer },
    });
  });
  return asked;
}

const open = (page: Page, path: string) => page.goto(path, { waitUntil: "domcontentloaded" });

async function expectOnScreen(page: Page, target: Locator, what: string) {
  const box = await target.boundingBox();
  const width = page.viewportSize()!.width;
  expect(box, what).not.toBeNull();
  expect(box!.x, `${what} starts on screen`).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width, `${what} ends on screen`).toBeLessThanOrEqual(width);
}

const noRecaps = {
  totalCount: 0,
  pageInfo: { hasNextPage: false, hasPreviousPage: false, startCursor: null, endCursor: null },
  edges: [],
};
const recapRow = (n: number) => ({
  cursor: `recap-${n}`,
  node: {
    id: `UmVjYXA6${n}`,
    uuid: `recap-row-${n}`,
    name: `Greenway Market #${n}`,
    approved: true,
    approvedAt: "2026-12-20T18:00:00Z",
    approvedBy: null,
    shareToken: null,
    sharedAt: null,
    archivedAt: null,
    createdAt: "2026-12-19T18:00:00Z",
    submittedAt: "2026-12-19T18:00:00Z",
    totalEngagements: 40,
    productsSold: 12,
    totalCansSold: null,
    totalPacksSold: null,
    accountSpendAmount: null,
    externalBaName: null,
    recapFilesCount: 0,
    recapPhotosCount: 0,
    heroFile: null,
    eventId: `RXZlbnQ6${n}`,
    eventDate: "2026-12-19",
    eventRetailer: "Greenway Market",
    eventState: "TX",
    requestUuid: null,
    requestTypeName: "Retail Sampling",
    recapType: null,
    ambassador: null,
  },
});
const waitingRecaps = (count: number) => ({
  recapListKinds: { hasLegacy: true, hasCustom: false },
  recaps: {
    ...noRecaps,
    totalCount: count,
    edges: Array.from({ length: count }, (_, i) => recapRow(i + 1)),
  },
  customRecaps: noRecaps,
});

const PHOTOS = [1, 2, 3].map((n) => ({
  id: `photo-${n}`,
  url: `/favicon.ico?photo=${n}`,
  category: "Display",
  recapUuid: `recap-${n}`,
  store: `Greenway Market #${n}`,
  state: "TX",
  eventDate: "2026-11-2" + n,
  isPick: true,
  caption: `Display ${n}`,
  leadLast: null,
}));
const GALLERY = {
  tenantPhotoGallery: { total: 3, categories: ["Display"], states: ["TX"], photos: PHOTOS },
};

/* The request form */

const requestTypes = (...names: string[]) => ({
  requestTypes: {
    totalCount: names.length,
    edges: names.map((name, i) => ({
      cursor: String(i),
      node: { id: `UlQ6${i}`, uuid: `rt-${i}`, name },
    })),
    pageInfo: noRecaps.pageInfo,
  },
});

test("the request form fills in a type it lists, and its boxes answer to their labels", async ({
  page,
}) => {
  await signIn(page, {
    RequestTypesQuery: requestTypes("Mystery Shop", "Event Activation", "Retail Sampling"),
  });
  await open(page, "/requests/create");
  const type = page.getByLabel("Activation type *");
  await expect(type).toBeVisible({ timeout: 20_000 });
  await expect(type.locator("option:checked")).not.toHaveText(/Mystery Shop/);
  await expect(type.locator("option:checked")).toHaveText(/Event Activation|Retail Sampling/);
  await expect(type.locator("option", { hasText: "Mystery Shop" })).toHaveCount(0);

  for (const label of ["Venue *", "Address *", "Visit date *", "Start time *", "End time *", "Notes (optional)"]) {
    await expect(page.getByLabel(label), label).toHaveCount(1);
  }
  await expect(page.getByRole("button", { name: "Fewer ambassadors" })).toBeVisible();
  await expect(page.getByRole("button", { name: "More ambassadors" })).toBeVisible();
});

test("a brand with none of those types picks from its own, and the request goes in", async ({
  page,
}) => {
  const asked = await signIn(page, {
    RequestTypesQuery: requestTypes("Bar Night", "Brand Training"),
    TimezonesQuery: {
      timezones: {
        totalCount: 1,
        edges: [
          {
            cursor: "0",
            node: {
              id: "VFo6MQ==",
              uuid: "tz-1",
              name: "Central Standard Time",
              code: "CST",
              utcOffset: "-06:00",
              offset: -6,
            },
          },
        ],
        pageInfo: noRecaps.pageInfo,
      },
    },
  });
  await open(
    page,
    "/requests/create?venue=Greenway%20Market&address=12%20Main%20St%2C%20Austin%2C%20TX%2078701&date=2027-02-10&state=TX&lat=30.2&lng=-97.7&timezoneId=VFo6MQ%3D%3D",
  );
  const type = page.getByLabel("Activation type *");
  await expect(type).toBeVisible({ timeout: 20_000 });
  await expect(type.locator("option")).toHaveText(["Select type", "Bar Night", "Brand Training"]);
  await type.selectOption({ label: "Brand Training" });
  await page.getByLabel("Scheduling *").selectOption({ index: 1 });
  await page.getByRole("button", { name: /submit request/i }).first().click();
  await expect
    .poll(() => JSON.stringify(asked.findLast((a) => a.name === "RequestMutation")?.variables ?? {}))
    .toContain("UlQ61");
});

/* Photos */

for (const width of [390, 768, 1024, 1280, 1440]) {
  test(`every button for chosen photos is on screen at ${width}px`, async ({ page }) => {
    await signIn(page, { TenantPhotoGalleryQuery: GALLERY }, { width, height: 844 });
    await open(page, "/photos");
    await page.getByRole("button", { name: "Select this page" }).click({ timeout: 20_000 });
    const dock = page.getByRole("region", { name: "Actions for selected photos" });
    await expect(dock).toBeVisible();
    const buttons = dock.getByRole("button");
    const names = await buttons.evaluateAll((all) =>
      all.map((b) => b.getAttribute("aria-label") || b.textContent || ""),
    );
    expect(names.length).toBeGreaterThan(5);
    const dockBox = (await dock.boundingBox())!;
    for (const name of ["Deck options", "Build photo deck", "Share album", "Clear"]) {
      const button = dock.getByRole("button", { name });
      await expectOnScreen(page, button, name);
      const box = (await button.boundingBox())!;
      expect(box.x + box.width, `${name} is inside the bar`).toBeLessThanOrEqual(
        dockBox.x + dockBox.width,
      );
    }
    await dock.getByTestId("photo-dock-deck-options-btn").click();
    await expectOnScreen(page, page.getByTestId("photo-dock-deck-options-popover"), "Deck options");
    await dock.getByTestId("photo-dock-export-more-btn").click();
    await expectOnScreen(
      page,
      page.getByRole("menu", { name: "Export and more photo actions" }),
      "Export and more",
    );
  });
}

for (const width of [1280, 1440]) {
  test(`nothing in the bar for two chosen photos covers anything else at ${width}px`, async ({
    page,
  }) => {
    const two = { ...GALLERY.tenantPhotoGallery, total: 2, photos: PHOTOS.slice(0, 2) };
    await signIn(page, { TenantPhotoGalleryQuery: { tenantPhotoGallery: two } }, { width, height: 844 });
    await open(page, "/photos");
    await page.getByRole("button", { name: "Select this page" }).click({ timeout: 20_000 });
    const dock = page.getByRole("region", { name: "Actions for selected photos" });
    const count = (await dock.getByText("2 selected").boundingBox())!;
    for (const name of ["Deck options", "Build photo deck", "Share album", "Clear"]) {
      const box = (await dock.getByRole("button", { name }).boundingBox())!;
      const apart =
        box.x >= count.x + count.width || box.y >= count.y + count.height || box.y + box.height <= count.y;
      expect(apart, `${name} is clear of the count`).toBe(true);
      await expectOnScreen(page, dock.getByRole("button", { name }), name);
    }
    await dock.getByTestId("photo-dock-deck-options-btn").click();
    await expectOnScreen(page, page.getByTestId("photo-dock-deck-options-popover"), "Deck options");
    await dock.getByTestId("photo-dock-export-more-btn").click();
    await expectOnScreen(
      page,
      page.getByRole("menu", { name: "Export and more photo actions" }),
      "Export and more",
    );
  });
}

/* Approvals */

test("approving the last request keeps its tab and its Undo", async ({ page }) => {
  const asked = await signIn(page, { ClientApprovalsOverviewQuery: waitingRecaps(2) });
  await open(page, "/my-approvals");
  const main = page.locator("#main-content");
  const approve = main.getByRole("button", { name: "Approve", exact: true });
  await expect(approve).toHaveCount(2, { timeout: 20_000 });
  await approve.first().click();
  await expect(approve).toHaveCount(1);
  await approve.first().click();
  await expect(page.getByRole("button", { name: /Undo/ }).first()).toBeVisible();
  await page.waitForTimeout(1200);
  await expect(main.getByRole("tab", { name: /Requests/ })).toHaveAttribute("aria-selected", "true");
  expect(asked.filter((a) => a.name === "ApproveRequestMutation")).toEqual([]);
  await page.getByRole("button", { name: /Undo/ }).first().click();
  await expect(approve.first()).toBeVisible();
});

for (const size of [LAPTOP, PHONE]) {
  test(`Undo works inside the approvals panel on Home at ${size.width}px`, async ({ page }) => {
    const asked = await signIn(page, { ClientApprovalsOverviewQuery: waitingRecaps(2) }, size);
    await open(page, "/client-dashboard");
    if (size === PHONE) await page.getByText("Needs your decision").first().click({ timeout: 20_000 });
    await page
      .getByTestId("client-home-needs-decision")
      .getByRole("button", { name: /approvals? waiting/ })
      .last()
      .click({ timeout: 20_000 });
    const panel = page.getByRole("dialog", { name: "Approvals" });
    const approve = panel.getByRole("button", { name: "Approve", exact: true });
    await expect(approve).toHaveCount(2, { timeout: 20_000 });
    await approve.first().click();
    await expect(approve).toHaveCount(1);
    await approve.first().click();
    // By its role, so a screen reader finds it with the panel open.
    await page.getByRole("button", { name: "Undo", exact: true }).first().click();
    await expect(approve).toHaveCount(1);
    await page.waitForTimeout(1200);
    await expect(panel).toBeVisible();
    // The other one still has its own Undo, so it has not gone out.
    expect(asked.filter((a) => a.name === "ApproveRequestMutation")).toEqual([]);
    await page.getByRole("button", { name: "Undo", exact: true }).first().click();
    await expect(approve).toHaveCount(2);
  });
}

test("the approvals panel on Home is one column, and its error sits under the note", async ({
  page,
}) => {
  await signIn(page, {
    DeclineRequestMutation: { declineRequest: { success: false, message: "Try once more.", request: null } },
  });
  await open(page, "/client-dashboard");
  await page
    .getByTestId("client-home-needs-decision")
    .getByRole("button", { name: /approvals? waiting/ })
    .click({ timeout: 20_000 });
  const panel = page.getByRole("dialog", { name: "Approvals" });
  const decline = panel.getByRole("button", { name: "Decline", exact: true }).first();
  await expect(decline).toBeVisible({ timeout: 20_000 });
  const columns = await decline.evaluate((el) => {
    const grid = el.closest(".grid.gap-6");
    return grid ? getComputedStyle(grid).gridTemplateColumns.split(" ").length : 0;
  });
  expect(columns).toBe(1);

  await decline.click();
  const note = panel.getByPlaceholder("Reason (optional — emailed to the requestor)");
  await panel.getByRole("button", { name: "Confirm decline" }).click();
  const error = panel.getByRole("alert").filter({ hasText: "Try once more." });
  await expect(error).toBeVisible();
  const [noteBox, errorBox] = [(await note.boundingBox())!, (await error.boundingBox())!];
  expect(errorBox.y).toBeGreaterThanOrEqual(noteBox.y + noteBox.height);
  expect(errorBox.y - (noteBox.y + noteBox.height)).toBeLessThan(24);
});

test("Home names the recaps to review apart from the approvals", async ({ page }) => {
  await signIn(page, { ClientApprovalsOverviewQuery: waitingRecaps(2) });
  await open(page, "/client-dashboard");
  const decisions = page.getByTestId("client-home-needs-decision");
  await expect(decisions).toContainText(/3\s*approvals waiting/, { timeout: 20_000 });
  const recaps = decisions.getByRole("button", { name: /2 recaps to review/ });
  await recaps.click();
  await expect(page).toHaveURL(/\/my-approvals\?tab=recaps/);
});

test("Home says nothing about recaps when none are waiting", async ({ page }) => {
  await signIn(page);
  await open(page, "/client-dashboard");
  const decisions = page.getByTestId("client-home-needs-decision");
  await expect(decisions).toContainText(/3\s*approvals waiting/, { timeout: 20_000 });
  await expect(decisions).not.toContainText("to review");
});

/* The dashboard */

test("the copied link says who can open it", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await signIn(page);
  await open(page, "/client-dashboard");
  await page.getByRole("button", { name: "Export" }).click({ timeout: 20_000 });
  await page.getByRole("menuitem", { name: "Copy link to this view" }).click();
  await expect(page.getByText("Link copied. It opens for people with a Spark login.")).toBeVisible();
});

test("Tab never lands on the part that is only for presenting", async ({ page }) => {
  await signIn(page);
  await open(page, "/client-dashboard");
  await expect(page.getByTestId("client-home-plain-summary")).toBeVisible({ timeout: 20_000 });
  const reachable = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>(".sr-only")]
      .filter((el) => !el.closest("[inert]"))
      .flatMap((el) => [...el.querySelectorAll<HTMLElement>("button, a[href], select, input, textarea")])
      .map((el) => el.getAttribute("aria-label") || el.textContent || el.tagName),
  );
  expect(reachable).toEqual([]);
});

test("last quarter on the dashboard is last quarter on Reports and Photos", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-23T17:00:00Z"));
  const asked = await signIn(page, { TenantPhotoGalleryQuery: GALLERY });
  await open(page, "/client-dashboard?horizon=90d&preset=last_quarter");
  await expect(page.getByTestId("client-home-plain-summary")).toBeVisible({ timeout: 20_000 });

  await open(page, "/reports");
  await expect(page).toHaveURL(/range=custom&from=2026-07-01&to=2026-09-30/, { timeout: 20_000 });
  const reportsAddress = page.url();

  await open(page, "/photos");
  await expect(page).toHaveURL(/from=2026-07-01&to=2026-09-30/, { timeout: 20_000 });
  const photosAddress = page.url();
  const range = page.getByLabel("Date range");
  await expect(range.locator("option:checked")).toHaveText("Jul 1, 2026 to Sep 30, 2026");
  // The gallery itself, best photos first, not a search.
  await expect(page.getByRole("tab", { name: /Best photos/ })).toBeVisible();
  await expect
    .poll(() => asked.findLast((a) => a.name === "TenantPhotoGalleryQuery")?.variables)
    .toMatchObject({ startDate: "2026-07-01", endDate: "2026-09-30" });
  await range.selectOption("30");
  await expect(page).not.toHaveURL(/from=/);
  await expect(range.locator("option:checked")).toHaveText("30 days");

  // Opened later, by someone who picked nothing, each address still says the same dates.
  await page.evaluate(() => {
    window.sessionStorage.clear();
  });
  await open(page, reportsAddress);
  await expect(page).toHaveURL(/range=custom&from=2026-07-01&to=2026-09-30/);
  await open(page, photosAddress);
  await expect(page.getByLabel("Date range").locator("option:checked")).toHaveText(
    "Jul 1, 2026 to Sep 30, 2026",
  );
});

test("a period picked after last quarter is what Reports opens on", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-23T17:00:00Z"));
  await signIn(page);
  await open(page, "/client-dashboard?horizon=90d&preset=last_quarter");
  const menu = page.getByRole("combobox", { name: "Overview date horizon" });
  await expect(menu).toBeVisible({ timeout: 20_000 });
  await menu.selectOption("30d");
  await open(page, "/reports");
  await expect(page).toHaveURL(/\/reports\?.*range=30/, { timeout: 20_000 });
  await expect(page).not.toHaveURL(/from=/);
});

async function reportsOnLastQuarter(page: Page) {
  await page.clock.setFixedTime(new Date("2026-12-23T17:00:00Z"));
  await signIn(page, {
    SavedViewsWebhooksQueriesSavedReportViewsQuery: {
      savedReportViews: [
        {
          uuid: "view-1",
          name: "Spring view",
          surface: "program_report",
          filtersJson: JSON.stringify({
            range: "custom",
            customStart: "2026-03-02",
            customEnd: "2026-04-10",
          }),
          filterSummary: "Mar 2 to Apr 10",
          scheduleEnabled: false,
          scheduleCadence: "weekly",
          scheduleDayOfWeek: 4,
          scheduleDayLabel: "Friday",
          exportFormat: "csv",
          recipientEmails: [],
          lastSentAt: null,
          lastSendStatus: null,
          lastSendError: null,
          createdAt: "2026-12-01T00:00:00Z",
        },
      ],
    },
  });
  await open(page, "/client-dashboard?horizon=90d&preset=last_quarter");
  await expect(page.getByTestId("client-home-plain-summary")).toBeVisible({ timeout: 20_000 });
  await open(page, "/reports");
  await expect(page).toHaveURL(/from=2026-07-01&to=2026-09-30/, { timeout: 20_000 });
}

test("a day picked on Reports changes only that end of the dashboard's dates", async ({ page }) => {
  await reportsOnLastQuarter(page);
  await page.getByRole("button", { name: "Date range and compare prior window" }).click();
  await page.getByRole("button", { name: "Go to the Previous Month" }).click();
  await page.getByRole("button", { name: /June 10th, 2026/ }).click();
  await expect(page).toHaveURL(/from=2026-06-10&to=2026-09-30/);
  await page.getByRole("button", { name: "Clear", exact: true }).click();
  await expect(page).not.toHaveURL(/from=|to=/);
});

test("a saved view on Reports opens on its own dates after the dashboard's", async ({ page }) => {
  await reportsOnLastQuarter(page);
  await page.getByRole("button", { name: "Saved views" }).click();
  await page.getByText("Spring view").first().click();
  await expect(page).toHaveURL(/from=2026-03-02&to=2026-04-10/);
});

test("Photos stays on the dashboard's dates when it is opened again from the menu", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date("2026-12-23T17:00:00Z"));
  const asked = await signIn(page, { TenantPhotoGalleryQuery: GALLERY });
  await open(page, "/client-dashboard?horizon=90d&preset=last_quarter");
  await expect(page.getByTestId("client-home-plain-summary")).toBeVisible({ timeout: 20_000 });
  const menu = page.locator('a[href="/photos"]').first();
  await menu.click();
  const chosen = page.getByLabel("Date range").locator("option:checked");
  await expect(chosen).toHaveText("Jul 1, 2026 to Sep 30, 2026", { timeout: 20_000 });
  const before = asked.filter((a) => a.name === "TenantPhotoGalleryQuery").length;
  await menu.click();
  await page.waitForTimeout(1500);
  await expect(chosen).toHaveText("Jul 1, 2026 to Sep 30, 2026");
  await expect(page).toHaveURL(/from=2026-07-01&to=2026-09-30/);
  expect(asked.filter((a) => a.name === "TenantPhotoGalleryQuery").length - before).toBeLessThan(4);
});

test("30 days and This year on the dashboard open the same way on Photos", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-23T17:00:00Z"));
  const asked = await signIn(page, { TenantPhotoGalleryQuery: GALLERY });
  await open(page, "/client-dashboard");
  const period = page.getByRole("combobox", { name: "Overview date horizon" });
  await expect(period).toBeVisible({ timeout: 20_000 });
  await period.selectOption("ytd");
  await open(page, "/photos");
  const range = page.getByLabel("Date range");
  const chosen = range.locator("option:checked");
  await expect(chosen).toHaveText("Jan 1, 2026 to Dec 23, 2026", { timeout: 20_000 });

  await open(page, "/client-dashboard");
  await expect(period).toBeVisible({ timeout: 20_000 });
  await period.selectOption("30d");
  await open(page, "/photos");
  await expect(chosen).toHaveText("30 days", { timeout: 20_000 });
  const days = () =>
    asked.filter((a) => a.name === "TenantPhotoGalleryQuery").at(-1)?.variables;
  expect(days()).toMatchObject({ startDate: "2026-11-24", endDate: "2026-12-23" });

  // Picked here, 90 days is in the address, so it is still 90 days when it is opened again.
  await range.selectOption("90");
  await expect(page).toHaveURL(/range=90/);
  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(chosen).toHaveText("90 days", { timeout: 20_000 });
});

test("seven days on the staff dashboard is seven days on Reports", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-23T17:00:00Z"));
  await signIn(page, {}, LAPTOP, "admin-multi");
  await open(page, "/");
  const period = page.getByRole("combobox", { name: "Overview date horizon" });
  await expect(period).toBeVisible({ timeout: 20_000 });
  await period.selectOption("last_quarter");
  await period.selectOption("7d");
  await open(page, "/reports");
  await expect(page).toHaveURL(/from=2026-12-17&to=2026-12-23/, { timeout: 20_000 });
});

/* My Requests and Reports */

for (const size of [LAPTOP, PHONE]) {
  test(`the filters on My Requests are 12px or more at ${size.width}px`, async ({
    page,
  }) => {
    await signIn(page, {}, size);
    await open(page, "/requests/list");
    await expect(page.getByRole("button", { name: /^Pending/ })).toBeVisible({ timeout: 20_000 });
    const small = await page.evaluate(() =>
      [
        ...document.querySelectorAll<HTMLElement>(
          ".spark-filter-bar .chip, .spark-filter-bar .pill-btn, .spark-filter-bar select, .spark-filter-bar input, .spark-tracker-group",
        ),
      ]
        .filter((el) => el.offsetParent !== null)
        .map((el) => ({ text: el.textContent?.trim(), size: parseFloat(getComputedStyle(el).fontSize) }))
        .filter((el) => el.size < 12),
    );
    expect(small).toEqual([]);
  });
}

test("conversion on Reports keeps its decimal", async ({ page }) => {
  await signIn(page);
  await open(page, "/reports");
  const kpis = page.locator("#report-kpis");
  await expect(kpis).toContainText("38.5%", { timeout: 20_000 });
});

test("a buyer pack is titled with the brand, comes into view and says how long its link works", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-23T17:00:00Z"));
  const asked = await signIn(
    page,
    {
      CreateBuyerProofPack: (v: Record<string, unknown>) => ({
        createBuyerPitchDeck: {
          ok: true,
          error: null,
          deck: {
            uuid: "deck-1",
            token: "made-up-token",
            title: v.title,
            buyerName: v.buyerName ?? null,
            periodStart: v.periodStart,
            periodEnd: v.periodEnd,
            retailerFilter: null,
            marketFilter: null,
            hasPasscode: false,
            expiresAt: "2027-02-21T17:00:00Z",
            revokedAt: null,
            photoCount: 0,
            viewCount: 0,
            lastViewedAt: null,
            createdAt: "2026-12-23T17:00:00Z",
          },
        },
      }),
    },
    PHONE,
  );
  await open(page, "/reports?range=custom&from=2026-07-01&to=2026-09-30");
  await page.getByRole("button", { name: /^More report actions/ }).click({ timeout: 20_000 });
  await page.getByRole("menuitem", { name: "Buyer pack: share a frozen copy" }).click();
  const sheet = page.getByRole("dialog", { name: "Build buyer pack" });
  await expect(sheet).toContainText("the link works for 60 days.");
  await sheet.getByRole("button", { name: "Build buyer pack" }).click();
  const ready = sheet.getByRole("group", { name: "Buyer pack ready" });
  await expect(ready).toBeInViewport({ ratio: 0.5 });
  await expect(ready).toBeFocused();
  await expect(ready).toContainText("Works until Feb 21, 2027");
  expect(asked.findLast((a) => a.name === "CreateBuyerProofPack")?.variables).toMatchObject({
    title: "Spark Demo Beverage · Buyer pack",
    periodStart: "2026-07-01",
    periodEnd: "2026-09-30",
  });
});

test("the packs on the Buyer report page say how long their links work", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-23T17:00:00Z"));
  const pack = (n: number, title: string, more: Record<string, unknown>) => ({
    uuid: `pack-${n}`,
    token: `made-up-${n}`,
    title,
    subtitle: "",
    buyerName: null,
    periodStart: "2026-10-24",
    periodEnd: "2026-11-22",
    retailerFilter: null,
    marketFilter: null,
    includeCosts: false,
    hasPasscode: false,
    expiresAt: null,
    revokedAt: null,
    photoCount: 0,
    viewCount: 0,
    lastViewedAt: null,
    inquiryCount: 0,
    lastInquiryAt: null,
    createdAt: "2026-11-23T17:00:00Z",
    createdByEmail: null,
    ...more,
  });
  await signIn(page, {
    PitchDeckQueriesBuyerPitchDecksQuery: () => ({
      buyerPitchDecks: [
        pack(1, "Pack in use", { expiresAt: "2027-02-21T17:00:00Z" }),
        pack(2, "Pack past its date", { expiresAt: "2026-12-20T17:00:00Z" }),
        pack(3, "Pack switched off", {
          expiresAt: "2027-02-21T17:00:00Z",
          revokedAt: "2026-12-01T17:00:00Z",
        }),
      ],
      buyerInquiries: [],
    }),
  });
  await open(page, "/buyer-report");
  const line = (title: string) =>
    page.locator("main p", { hasText: title }).locator("xpath=following-sibling::p");
  await expect(line("Pack in use")).toContainText("Works until Feb 21, 2027", { timeout: 20_000 });
  await expect(line("Pack past its date")).toContainText("Stopped working Dec 20, 2026");
  await expect(line("Pack switched off")).toContainText("revoked");
  await expect(line("Pack switched off")).not.toContainText("Works until");
});
