import { expect, test, type Page } from "@playwright/test";
import {
  BUSY,
  firstOfMany,
  openStaffing,
  PEOPLE,
  REQUEST_PAGE,
  SHIFT,
  shiftToday,
} from "./fixtures/staffing";

const panelOf = (page: Page) =>
  page.locator(".spark-card").filter({ hasText: /^Smart staffing · / });
const rosterOf = (page: Page) => page.locator(".spark-card").filter({ hasText: /^Roster · / });
const rowOf = (list: ReturnType<Page["locator"]>, name: string) =>
  list.locator("div").filter({ has: list.page().getByRole("checkbox", { name, exact: true }) }).last();
const question = (page: Page) => page.getByRole("dialog", { name: `Double-book ${BUSY.name}?` });

const bestMatch = (window: ReturnType<Page["locator"]>, name: string) =>
  window.getByRole("checkbox", { name: `${name}, best match` });
const windowOf = (page: Page) => page.getByRole("dialog", { name: "Add a Brand Ambassador" });

async function openWindow(page: Page) {
  await page.getByRole("button", { name: "Invite BA" }).first().click();
  const window = windowOf(page);
  await expect(window.getByRole("checkbox").first()).toBeVisible();
  return window;
}

test("the panel shows who is booked and who fits", async ({ page }) => {
  await openStaffing(page, REQUEST_PAGE);
  const panel = panelOf(page);
  await expect(panel.getByText("Assigned 1 · Confirmed 1")).toBeVisible({ timeout: 20_000 });
  for (const { pk, name } of PEOPLE) {
    await expect(panel.getByText(name, { exact: true })).toHaveCount(pk === "203" ? 0 : 1);
  }
  await expect(panel.getByRole("button", { name: "Assign selected (0)" })).toBeDisabled();
  // Other work that day is marked, and only a real overlap is called double-booked.
  await expect(rowOf(panel, "Theo Marchetti")).toContainText("Other shift that day");
  await expect(rowOf(panel, "Maya Lin")).not.toContainText("Other shift that day");
});

for (const ids of ["plain", "global"] as const) {
  test(`assigning from the panel books people right away (${ids} ids)`, async ({ page }) => {
    const { sent, asked } = await openStaffing(page, REQUEST_PAGE, { ids });
    const panel = panelOf(page);
    await panel.getByText("Maya Lin").click({ timeout: 20_000 });
    await panel.getByText("Theo Marchetti").click();
    const pageReads = asked("RequestUuidQuery").length;
    await panel.getByRole("button", { name: "Assign selected (2)" }).click();

    // The counts, the marks and the roster beside it, without a reload.
    await expect(panel.getByText("Assigned 3 · Confirmed 3")).toBeVisible();
    await expect(rowOf(panel, "Maya Lin")).toContainText("✓ Assigned");
    await expect(rowOf(panel, "Theo Marchetti")).toContainText("✓ Assigned");
    await expect(panel.getByRole("checkbox", { name: "Maya Lin" })).toBeDisabled();
    await expect(panel.getByRole("checkbox").first()).toHaveAccessibleName("Maya Lin");
    await expect(panel.getByRole("button", { name: "Assign selected (0)" })).toBeVisible();
    await expect(rosterOf(page).getByText("3 accepted")).toBeVisible();
    await expect(rosterOf(page).getByText("Theo Marchetti")).toBeVisible();
    await expect(page.getByText("Assigned 2 BAs.")).toBeVisible();
    expect(asked("RequestUuidQuery")).toHaveLength(pageReads);
    expect(sent()).toEqual([
      { ambassadorId: "201", eventId: SHIFT, approved: true, forceOverlap: false },
      { ambassadorId: "204", eventId: SHIFT, approved: true, forceOverlap: false },
    ]);
  });
}

test("the panel asks before it double-books somebody", async ({ page }) => {
  const { sent, booked } = await openStaffing(page, REQUEST_PAGE);
  const panel = panelOf(page);
  await panel.getByText(BUSY.name).click({ timeout: 20_000 });
  await panel.getByText("Maya Lin").click();
  await panel.getByRole("button", { name: "Assign selected (2)" }).click();

  await expect(question(page)).toContainText(BUSY.with);
  await expect(question(page).getByRole("button", { name: "Assign anyway (double-book)" })).toBeInViewport();
  expect([...booked]).toEqual(["203", "201"]);
  await question(page).getByRole("button", { name: "Cancel" }).click();
  await expect(question(page)).toHaveCount(0);
  await expect(panel.getByText("Assigned 2 · Confirmed 2")).toBeVisible();
  await expect(rowOf(panel, BUSY.name)).not.toContainText("Assigned");

  // Still ticked, so a change of mind is one press.
  await panel.getByRole("button", { name: "Assign selected (1)" }).click();
  await question(page).getByRole("button", { name: "Assign anyway (double-book)" }).click();
  await expect(question(page)).toHaveCount(0);
  await expect(rowOf(panel, BUSY.name)).toContainText("✓ Assigned");
  await expect(panel.getByText("Assigned 3 · Confirmed 3")).toBeVisible();
  expect(sent().at(-1)).toEqual({ ambassadorId: BUSY.pk, eventId: SHIFT, approved: true, forceOverlap: true });
});

test("a failed lookup is not nobody booked, and can be tried again", async ({ page }) => {
  const { failing, lost, asked } = await openStaffing(page, REQUEST_PAGE, {
    failing: ["EventStaffingQuery"],
  });
  const missed = page.getByRole("status").filter({ hasText: /^Smart staffing for .+ did not load\./ });
  await expect(missed).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText(/Assigned \d/)).toHaveCount(0);
  await expect(rosterOf(page).getByText("Sofia Patel")).toBeVisible();

  // The server answers, but knows no such shift.
  failing.clear();
  lost.shift = true;
  let before = asked("EventStaffingQuery").length;
  await missed.getByRole("button", { name: "Try again" }).click();
  await expect.poll(() => asked("EventStaffingQuery").length).toBeGreaterThan(before);
  await expect(missed).toBeVisible();
  await expect(page.getByText(/Assigned \d/)).toHaveCount(0);

  before = asked("EventStaffingQuery").length;
  lost.shift = false;
  await missed.getByRole("button", { name: "Try again" }).click();
  await expect(panelOf(page).getByText("Assigned 1 · Confirmed 1")).toBeVisible();
  await expect(missed).toHaveCount(0);
  expect(asked("EventStaffingQuery").length).toBeGreaterThan(before);
});

for (const ids of ["plain", "global"] as const) {
  test(`the Assign window marks who is on the shift (${ids} ids)`, async ({ page }) => {
    const { sent, booked } = await openStaffing(page, REQUEST_PAGE, { ids });
    let window = await openWindow(page);
    await expect(rowOf(window, "Sofia Patel")).toContainText("✓ On shift");
    await expect(rowOf(window, "Sofia Patel")).not.toContainText(/Double-booked|Other shift/);
    await expect(window.getByRole("checkbox", { name: "Sofia Patel" })).toBeDisabled();
    await expect(rowOf(window, BUSY.name)).toContainText("Double-booked");
    await expect(rowOf(window, "Theo Marchetti")).toContainText("Other shift that day");

    // A best match is ticked like everybody else, and the page behind it follows.
    await bestMatch(window, "Maya Lin").click();
    await expect(window.getByRole("checkbox", { name: "Maya Lin", exact: true })).toBeChecked();
    expect(sent()).toEqual([]);
    await window.getByRole("button", { name: "Assign 1 BA" }).click();
    await expect(window).toHaveCount(0);
    expect([...booked]).toEqual(["203", "201"]);
    expect(sent()).toEqual([
      { ambassadorId: "201", eventId: SHIFT, approved: true, forceOverlap: false },
    ]);
    await expect(panelOf(page).getByText("Assigned 2 · Confirmed 2")).toBeVisible();
    await expect(rosterOf(page).getByText("Maya Lin")).toBeVisible();

    window = await openWindow(page);
    await expect(rowOf(window, "Maya Lin")).toContainText("✓ On shift");
    await expect(bestMatch(window, "Theo Marchetti")).toBeVisible();
    await expect(bestMatch(window, "Maya Lin")).toHaveCount(0);
  });
}

test("the window stays for the double-booking question when others are assigned", async ({ page }) => {
  const { booked } = await openStaffing(page, REQUEST_PAGE);
  const window = await openWindow(page);
  for (const name of ["Maya Lin", BUSY.name, "Priya Anand"]) {
    await window.getByRole("checkbox", { name, exact: true }).click();
  }
  await window.getByRole("button", { name: "Assign 3 BAs" }).click();
  await expect(question(page)).toBeVisible();
  await expect(rowOf(window, "Priya Anand")).toContainText("✓ On shift");
  await question(page).getByRole("button", { name: "Assign anyway (double-book)" }).click();
  await expect(window).toHaveCount(0);
  expect([...booked].sort()).toEqual(["201", "202", "203", "205"]);
  await expect(panelOf(page).getByText("Assigned 4 · Confirmed 4")).toBeVisible();
});

test("the full list still works when the best matches cannot load", async ({ page }) => {
  const { failing, booked } = await openStaffing(page, REQUEST_PAGE, { failing: ["SmartBaMatchesQuery"] });
  const window = await openWindow(page);
  const missed = window.getByText("Smart matches did not load.");
  await expect(missed).toBeVisible();
  failing.clear();
  await missed.getByRole("button", { name: "Try again" }).click();
  await expect(bestMatch(window, "Maya Lin")).toBeVisible();
  await window.getByRole("checkbox", { name: "Priya Anand", exact: true }).click();
  await window.getByRole("button", { name: "Assign 1 BA" }).click();
  await expect(window).toHaveCount(0);
  expect(booked.has("205")).toBe(true);
});

test("somebody with an unanswered offer can still be assigned", async ({ page }) => {
  const { booked } = await openStaffing(page, REQUEST_PAGE, { offered: ["205"] });
  await expect(panelOf(page).getByText("Assigned 2 · Confirmed 1")).toBeVisible({ timeout: 20_000 });
  const window = await openWindow(page);
  await expect(rowOf(window, "Sofia Patel")).toContainText("✓ On shift");
  await expect(rowOf(window, "Theo Marchetti")).toContainText("Other shift that day");
  await expect(rowOf(window, "Priya Anand")).not.toContainText(/On shift|Other shift that day/);
  await window.getByRole("checkbox", { name: "Priya Anand", exact: true }).click();
  await window.getByRole("button", { name: "Assign 1 BA" }).click();
  await expect(window).toHaveCount(0);
  expect([...booked]).toEqual(["203", "205"]);
  await expect(panelOf(page).getByText("Assigned 2 · Confirmed 2")).toBeVisible();
});

test("nobody who waits for their turn can be unticked, and a new tick stays", async ({ page }) => {
  const { sent, pause } = await openStaffing(page, REQUEST_PAGE);
  const panel = panelOf(page);
  await panel.getByText("Maya Lin").click({ timeout: 20_000 });
  await panel.getByText("Priya Anand").click();
  const letGo = pause("InviteAmbassadorToShiftMutation");
  await panel.getByRole("button", { name: "Assign selected (2)" }).click();
  for (const name of ["Maya Lin", "Priya Anand"]) {
    await expect(rowOf(panel, name)).toContainText("Assigning…");
    await expect(panel.getByRole("checkbox", { name })).toBeDisabled();
  }
  await panel.getByText("Theo Marchetti").click();
  letGo();
  await expect(rowOf(panel, "Priya Anand")).toContainText("✓ Assigned");
  await expect(panel.getByRole("checkbox", { name: "Theo Marchetti" })).toBeChecked();
  await expect(panel.getByRole("button", { name: "Assign selected (1)" })).toBeEnabled();
  expect(sent().map((s) => s.ambassadorId)).toEqual(["201", "205"]);
});

test("ticks in the best matches and in the list go together, each person once", async ({ page }) => {
  const { sent, pause } = await openStaffing(page, REQUEST_PAGE);
  const window = await openWindow(page);
  await window.getByRole("checkbox", { name: "Priya Anand", exact: true }).click();
  await bestMatch(window, "Maya Lin").click();
  await expect(bestMatch(window, "Priya Anand")).toBeChecked();
  const letGo = pause("InviteAmbassadorToShiftMutation");
  await window.getByRole("button", { name: "Assign 2 BAs" }).click();
  await expect(bestMatch(window, "Priya Anand")).toBeDisabled();
  await expect(bestMatch(window, "Maya Lin")).toBeDisabled();
  letGo();
  await expect(window).toHaveCount(0);
  expect(sent().map((s) => s.ambassadorId)).toEqual(["205", "201"]);
});

test("it says who was not assigned and why, and keeps them ticked", async ({ page }) => {
  await openStaffing(page, REQUEST_PAGE, { refused: { "205": "This ambassador is not active." } });
  const panel = panelOf(page);
  await panel.getByText("Priya Anand").click({ timeout: 20_000 });
  await panel.getByText("Maya Lin").click();
  await panel.getByRole("button", { name: "Assign selected (2)" }).click();
  await expect(
    page.getByText("Assigned Maya Lin. Couldn't assign Priya Anand: This ambassador is not active."),
  ).toBeVisible();
  await expect(panel.getByRole("checkbox", { name: "Priya Anand" })).toBeChecked();
  await expect(panel.getByRole("button", { name: "Assign selected (1)" })).toBeEnabled();
});

for (const place of ["request page", "staffing board"] as const) {
  test(`the window stays while somebody is still ticked (${place})`, async ({ page }) => {
    const board = place === "staffing board";
    const { asked } = await openStaffing(page, board ? "/schedule" : REQUEST_PAGE, {
      refused: { "205": "This ambassador is not active." },
      ...(board ? { onShift: [], also: shiftToday() } : {}),
    });
    if (board) await page.getByRole("button", { name: "Assign", exact: true }).click({ timeout: 20_000 });
    const window = board ? windowOf(page) : await openWindow(page);
    await window.getByRole("checkbox", { name: "Maya Lin", exact: true }).click();
    await window.getByRole("checkbox", { name: "Priya Anand", exact: true }).click();
    await window.getByRole("button", { name: "Assign 2 BAs" }).click();
    await expect(page.getByText("Couldn't assign Priya Anand: This ambassador is not active.")).toBeVisible();
    await expect(rowOf(window, "Maya Lin")).toContainText("✓ On shift");
    await expect(window.getByRole("checkbox", { name: "Priya Anand", exact: true })).toBeChecked();
    await expect(window.getByRole("button", { name: "Assign 1 BA" })).toBeEnabled();

    // The page behind it is read again when the window closes.
    const read = board ? "StaffingBoardQuery" : "EventStaffingQuery";
    const before = asked(read).length;
    await window.getByRole("button", { name: "Done" }).click();
    await expect(window).toHaveCount(0);
    await expect.poll(() => asked(read).length).toBeGreaterThan(before);
    if (board) await expect(page.getByText("Maya L.").last()).toBeVisible();
    else await expect(panelOf(page).getByText("Assigned 2 · Confirmed 2")).toBeVisible();
  });
}

test("the window keeps a tick that was added meanwhile, and one whose question was cancelled", async ({ page }) => {
  const { pause, booked } = await openStaffing(page, REQUEST_PAGE);
  const window = await openWindow(page);
  await window.getByRole("checkbox", { name: "Maya Lin", exact: true }).click();
  await window.getByRole("checkbox", { name: BUSY.name, exact: true }).click();
  const letGo = pause("InviteAmbassadorToShiftMutation");
  await window.getByRole("button", { name: "Assign 2 BAs" }).click();
  await window.getByRole("checkbox", { name: "Theo Marchetti", exact: true }).click();
  letGo();
  await question(page).getByRole("button", { name: "Cancel" }).click();
  await expect(question(page)).toHaveCount(0);
  // A window that closes does so a moment after the answer.
  await page.waitForTimeout(500);
  await expect(rowOf(window, "Maya Lin")).toContainText("✓ On shift");
  await expect(window.getByRole("button", { name: "Assign 2 BAs" })).toBeEnabled();
  expect([...booked]).toEqual(["203", "201"]);

  // With nobody left ticked, it closes by itself.
  await window.getByRole("checkbox", { name: BUSY.name, exact: true }).click();
  await window.getByRole("button", { name: "Assign 1 BA" }).click();
  await expect(window).toHaveCount(0);
  expect([...booked]).toEqual(["203", "201", "204"]);
});

test("the search is not hidden under the best matches, and only a few show at first", async ({ page }) => {
  await openStaffing(page, REQUEST_PAGE, { moreMatches: 12 });
  const window = await openWindow(page);
  await expect(bestMatch(window, "Maya Lin")).toBeVisible();
  await expect(window.getByRole("checkbox", { name: /, best match$/ })).toHaveCount(5);
  await bestMatch(window, "Maya Lin").click();

  const search = window.getByPlaceholder("Search name, email, or market…");
  await search.fill("priya");
  await expect(window.getByRole("checkbox", { name: "Priya Anand", exact: true })).toBeInViewport();
  await expect(window.getByRole("checkbox", { name: /, best match$/ })).toHaveCount(1);
  await expect(bestMatch(window, "Priya Anand")).toBeInViewport();
  await search.fill("nobody like this");
  await expect(window.getByRole("checkbox", { name: /, best match$/ })).toHaveCount(0);
  await expect(window.getByText("No active BAs match.")).toBeInViewport();
  await search.fill("");
  await expect(bestMatch(window, "Maya Lin")).toBeChecked();
  await window.getByRole("button", { name: "Show 12 more matches" }).click();
  await expect(window.getByRole("checkbox", { name: /, best match$/ })).toHaveCount(17);
});

test("a best match who is not in the loaded part of the list can be found", async ({ page }) => {
  await openStaffing(page, REQUEST_PAGE, { also: { AmbassadorsListQuery: () => firstOfMany(100, 240) } });
  const window = await openWindow(page);
  await expect(bestMatch(window, "Maya Lin")).toBeVisible();
  await window.getByPlaceholder("Search name, email, or market…").fill("maya");
  await expect(bestMatch(window, "Maya Lin")).toBeInViewport();
  await expect(window.getByRole("checkbox")).toHaveCount(1);
  await expect(window.getByText("No match among the 100 loaded so far. Load more to look further.")).toBeVisible();
});

test("a roster that cannot be read again says so, and does not take the page with it", async ({ page }) => {
  const { asked, failing, pause } = await openStaffing(page, REQUEST_PAGE);
  const panel = panelOf(page);
  await expect(rosterOf(page).getByText("Sofia Patel")).toBeVisible({ timeout: 20_000 });
  failing.add("AmbassadorEventsForEventQuery");
  // The answer about the roster comes last, as on a slow server.
  const letGo = pause("AmbassadorEventsForEventQuery");
  await panel.getByText("Maya Lin").click();
  await panel.getByRole("button", { name: "Assign selected (1)" }).click();
  await expect(panel.getByText("Assigned 2 · Confirmed 2")).toBeVisible();
  await expect(rosterOf(page).getByText("Sofia Patel")).toBeVisible();
  letGo();
  const missed = page.getByRole("status").filter({ hasText: /^Roster for .+ did not load\./ });
  await expect(missed).toBeVisible();

  // Still away: the old roster must not come back as if it were the new one.
  const before = asked("AmbassadorEventsForEventQuery").length;
  await missed.getByRole("button", { name: "Try again" }).click();
  await expect.poll(() => asked("AmbassadorEventsForEventQuery").length).toBeGreaterThan(before);
  await page.waitForTimeout(500);
  await expect(missed).toBeVisible();
  await expect(rosterOf(page)).toHaveCount(0);
  await expect(panel.getByText("Assigned 2 · Confirmed 2")).toBeVisible();

  failing.clear();
  await missed.getByRole("button", { name: "Try again" }).click();
  await expect(rosterOf(page).getByText("Maya Lin")).toBeVisible();
});

test("the panel says so too when its counts cannot be read again, and keeps the ticks", async ({ page }) => {
  const { failing, pause } = await openStaffing(page, REQUEST_PAGE);
  const panel = panelOf(page);
  await panel.getByText("Maya Lin").click({ timeout: 20_000 });
  failing.add("EventStaffingQuery");
  const letGo = pause("EventStaffingQuery");
  await panel.getByRole("button", { name: "Assign selected (1)" }).click();
  await expect(rosterOf(page).getByText("Maya Lin")).toBeVisible();
  await panel.getByText("Theo Marchetti").click();
  letGo();
  const missed = page.getByRole("status").filter({ hasText: /^Smart staffing for .+ did not load\./ });
  await expect(missed).toBeVisible();
  await expect(page.getByText(/^Assigned \d · /)).toHaveCount(0);
  failing.clear();
  await missed.getByRole("button", { name: "Try again" }).click();
  await expect(panel.getByText("Assigned 2 · Confirmed 2")).toBeVisible();
  await expect(panel.getByRole("checkbox", { name: "Theo Marchetti" })).toBeChecked();
});

test("a lost answer is said in plain words, and the shift is looked at again", async ({ page }) => {
  const { failing, asked } = await openStaffing(page, REQUEST_PAGE);
  const panel = panelOf(page);
  await panel.getByText("Maya Lin").click({ timeout: 20_000 });
  failing.add("InviteAmbassadorToShiftMutation");
  const before = asked("EventStaffingQuery").length;
  await panel.getByRole("button", { name: "Assign selected (1)" }).click();
  await expect(
    page.getByText("Something went wrong for Maya Lin. Check who is on the shift, then try again.", { exact: true }),
  ).toBeVisible();
  await expect.poll(() => asked("EventStaffingQuery").length).toBeGreaterThan(before);
  await expect(panel.getByRole("checkbox", { name: "Maya Lin" })).toBeChecked();
});

test("after a lost answer, the window looks who is on the shift", async ({ page }) => {
  const { booked, failing } = await openStaffing(page, REQUEST_PAGE);
  const window = await openWindow(page);
  await window.getByRole("checkbox", { name: "Maya Lin", exact: true }).click();
  await window.getByRole("checkbox", { name: "Priya Anand", exact: true }).click();
  failing.add("InviteAmbassadorToShiftMutation");
  // The server booked one of them all the same.
  booked.add("201");
  await window.getByRole("button", { name: "Assign 2 BAs" }).click();
  await expect(page.getByText(/^Something went wrong for Maya Lin and Priya Anand\./)).toBeVisible();
  await expect(rowOf(window, "Maya Lin")).toContainText("✓ On shift");
  await expect(window.getByRole("button", { name: "Assign 1 BA" })).toBeEnabled();
});

test("whoever was being assigned when the sign-in ended can be assigned after signing in", async ({ page }) => {
  const { booked } = await openStaffing(page, REQUEST_PAGE);
  let ended = false;
  await page.route(/graphql/, async (route) => {
    const body = (route.request().postDataJSON() ?? {}) as { operationName?: string; query?: string };
    const about = `${body.operationName ?? ""} ${body.query ?? ""}`;
    if (/TokenAuth/.test(about)) {
      ended = false;
      const token = { token: "second-token", refreshToken: "second-refresh" };
      return route.fulfill({ json: { data: { tokenAuth: { success: true, errors: null, token } } } });
    }
    if (ended && /RefreshToken/.test(about)) {
      return route.fulfill({ json: { data: { refreshToken: { success: false, errors: null, token: null } } } });
    }
    if (ended && /InviteAmbassadorToShift/.test(about)) {
      return route.fulfill({ json: { data: null, errors: [{ message: "Signature has expired" }] } });
    }
    return route.fallback();
  });
  const panel = panelOf(page);
  const assignTwo = async () => {
    await panel.getByText("Maya Lin").click({ timeout: 20_000 });
    await panel.getByText("Theo Marchetti").click();
    await panel.getByRole("button", { name: "Assign selected (2)" }).click();
  };
  ended = true;
  await assignTwo();
  await expect(page).toHaveURL(/\/login$/, { timeout: 15_000 });
  await page.getByRole("button", { name: "Use a password instead" }).click();
  await page.getByLabel("Email").fill("second@example.com");
  await page.getByLabel("Password").fill("made-up");
  await page.locator("button.signin-primary").click();
  await expect(page).not.toHaveURL(/\/login$/, { timeout: 15_000 });
  // Without loading the site again.
  await page.evaluate((to) => {
    history.pushState({}, "", to);
    dispatchEvent(new PopStateEvent("popstate"));
  }, REQUEST_PAGE);
  await assignTwo();
  await expect.poll(() => [...booked]).toEqual(["203", "201", "204"]);
});

test("whoever is held back is named when the page was left meanwhile", async ({ page }) => {
  const { pause, booked } = await openStaffing(page, REQUEST_PAGE);
  const panel = panelOf(page);
  for (const name of ["Maya Lin", BUSY.name, "Priya Anand"]) {
    await panel.getByText(name).click({ timeout: 20_000 });
  }
  const letGo = pause("InviteAmbassadorToShiftMutation");
  await panel.getByRole("button", { name: "Assign selected (3)" }).click();
  await page.getByRole("link", { name: "Schedule" }).first().click();
  await expect(panel).toHaveCount(0);
  letGo();
  await expect(
    page.getByText(`Assigned 2 BAs. ${BUSY.name} was not assigned: already on another shift at that time.`),
  ).toBeVisible();
  expect([...booked]).toEqual(["203", "201", "205"]);
});

test("the panel and the window never send the same person at the same time", async ({ page }) => {
  const { sent, pause } = await openStaffing(page, REQUEST_PAGE);
  const panel = panelOf(page);
  await panel.getByText("Maya Lin").click({ timeout: 20_000 });
  const window = await openWindow(page);
  await window.getByRole("checkbox", { name: "Maya Lin", exact: true }).click();
  const letGo = pause("InviteAmbassadorToShiftMutation");
  await window.getByRole("button", { name: "Assign 1 BA" }).click();
  // Behind the window, but still on the page.
  await panel.getByRole("button", { name: "Assign selected (1)" }).dispatchEvent("click");
  await expect(page.getByText("Maya Lin is already being assigned.")).toBeVisible();
  letGo();
  await expect(window).toHaveCount(0);
  await expect(panel.getByText("Assigned 2 · Confirmed 2")).toBeVisible();
  expect(sent()).toHaveLength(1);
});

test("a window that is opened again waits for the new best matches", async ({ page }) => {
  const { booked, pause } = await openStaffing(page, REQUEST_PAGE);
  let window = await openWindow(page);
  await expect(bestMatch(window, "Maya Lin")).toBeVisible();
  await window.getByRole("button", { name: "Done" }).click();
  await expect(window).toHaveCount(0);
  booked.add("201");
  const letGo = pause("SmartBaMatchesQuery");
  window = await openWindow(page);
  await expect(window.getByText("Finding best matches…")).toBeVisible();
  await expect(bestMatch(window, "Maya Lin")).toHaveCount(0);
  letGo();
  await expect(bestMatch(window, BUSY.name)).toBeVisible();
  await expect(bestMatch(window, "Maya Lin")).toHaveCount(0);
});

test("on the staffing board, the question comes before the board is read again", async ({ page }) => {
  const { booked } = await openStaffing(page, "/schedule", { onShift: [], also: shiftToday() });
  await page.getByRole("button", { name: "Assign", exact: true }).click({ timeout: 20_000 });
  const window = windowOf(page);
  await window.getByRole("checkbox", { name: "Maya Lin", exact: true }).click();
  await window.getByRole("checkbox", { name: BUSY.name, exact: true }).click();
  await window.getByRole("button", { name: "Assign 2 BAs" }).click();
  await question(page).getByRole("button", { name: "Assign anyway (double-book)" }).click();
  await expect(page.getByText("All shifts staffed")).toBeVisible();
  await expect(page.getByText("Maya L.").last()).toBeVisible();
  await expect(page.getByText("Devon C.").last()).toBeVisible();
  expect([...booked]).toEqual(["201", "202"]);

  // Both are marked when the shift is opened again.
  await page.getByText("Agenda", { exact: true }).click();
  await page.getByRole("button", { name: "Add BA" }).click();
  for (const name of ["Maya Lin", BUSY.name]) {
    await expect(rowOf(window, name)).toContainText("✓ On shift");
  }
});

test("on the dashboard, today's shifts are read again when the window closes", async ({ page }) => {
  const { asked } = await openStaffing(page, "/", {
    onShift: [],
    also: shiftToday(),
    refused: { "205": "This ambassador is not active." },
  });
  const assign = page.getByTitle("Assign an ambassador right from the dashboard");
  await expect(assign).toBeAttached({ timeout: 20_000 });
  await assign.locator("xpath=../../..").hover();
  await assign.click();
  const window = windowOf(page);
  await bestMatch(window, "Maya Lin").click();
  await bestMatch(window, "Priya Anand").click();
  const before = asked("LiveShiftBoardQuery").length;
  await window.getByRole("button", { name: "Assign 2 BAs" }).click();
  await expect(rowOf(window, "Maya Lin")).toContainText("✓ On shift");
  await expect(bestMatch(window, "Priya Anand")).toBeChecked();
  // A failed read there would take the open window with it.
  await page.waitForTimeout(500);
  expect(asked("LiveShiftBoardQuery")).toHaveLength(before);
  await window.getByRole("button", { name: "Done" }).click();
  await expect(window).toHaveCount(0);
  await expect.poll(() => asked("LiveShiftBoardQuery").length).toBeGreaterThan(before);
});
