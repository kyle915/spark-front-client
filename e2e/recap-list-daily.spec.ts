import { existsSync } from "node:fs";
import { expect, test, webkit, type Page } from "@playwright/test";
import {
  addressChanges,
  brandOf,
  openDaily,
  recapAnswers,
  recapRow,
  switchToSecondBrand,
  type RecapRow,
} from "./fixtures/dailyStaff";

const KROGER = "Kroger #12";
const SPROUTS = "Sprouts #218";
const TARGET = "Target #9";

/** Two brands with a few recaps each, some approved. */
const twoBrands = () => [
  recapRow(1, KROGER),
  recapRow(2, SPROUTS),
  recapRow(3, TARGET, { approved: true }),
  recapRow(4, KROGER, { approved: true }),
  recapRow(1, "Summit Store", { brand: "B" }),
  recapRow(2, "Summit Shop #1", { brand: "B", approved: true }),
];

const openList = (
  page: Page,
  url: string,
  rows: RecapRow[],
  opts: Parameters<typeof openDaily>[3] = {},
) => openDaily(page, url, recapAnswers(rows, brandOf(page)), opts);

const row = (page: Page, store: string) =>
  page.locator("main").getByRole("link", { name: new RegExp(`^${store}\\b`) });

/** The list, with a way to keep its next answers waiting. */
async function openWaitingList(page: Page, url: string, rows: RecapRow[]) {
  const answers = recapAnswers(rows, brandOf(page));
  let gate: Promise<void> = Promise.resolve();
  let release = () => {};
  for (const op of ["CustomRecapsListQuery", "RecapsListQuery"]) {
    const answer = answers[op];
    answers[op] = async (vars) => {
      await gate;
      return answer(vars);
    };
  }
  const calls = await openDaily(page, url, answers);
  return {
    calls,
    hold: () => {
      gate = new Promise((done) => {
        release = done;
      });
    },
    release: () => release(),
  };
}

/** The address must come to rest: a few changes to settle, then none. */
async function expectAddressSettles(page: Page, from: number) {
  await page.waitForTimeout(1500);
  const settled = await addressChanges(page);
  expect(settled - from).toBeLessThan(6);
  await page.waitForTimeout(1500);
  expect(await addressChanges(page)).toBe(settled);
}

test.describe("the address and the filters agree", () => {
  const starts: [string, string][] = [
    ["Approved", "/recaps/list?status=approved"],
    ["a store", "/recaps/list?status=needs_review&retailer=Kroger%20%2312"],
    ["a search", "/recaps/list?status=needs_review&q=Kroger"],
    ["all dates", "/recaps/list?status=needs_review&range=all"],
  ];
  for (const [name, url] of starts) {
    test(`Recaps in the sidebar starts over from ${name}`, async ({ page }) => {
      await openList(page, url, twoBrands(), { delayMs: 150 });
      await expect(row(page, KROGER)).toBeVisible();
      const before = await addressChanges(page);
      await page.locator("aside, nav").getByRole("link", { name: /^Recaps/ }).first().click();
      await expectAddressSettles(page, before);
      expect(new URL(page.url()).search).not.toMatch(/approved|retailer|q=|range/);
      await expect(row(page, KROGER)).toBeVisible();
      await expect(row(page, SPROUTS)).toBeVisible();
    });
  }

  test("the Recaps tab at the top starts over too", async ({ page }) => {
    await openList(page, starts[1][1], twoBrands(), { delayMs: 150 });
    await expect(row(page, KROGER)).toBeVisible();
    const before = await addressChanges(page);
    await page
      .getByRole("navigation", { name: "Recaps sections" })
      .or(page.getByRole("tablist", { name: "Recaps sections" }))
      .getByText("Recaps", { exact: true })
      .first()
      .click();
    await expectAddressSettles(page, before);
    await expect(row(page, SPROUTS)).toBeVisible();
  });

  test("a brand switch with a store picked shows the new brand's list", async ({ page }) => {
    await openList(page, starts[1][1], twoBrands(), { delayMs: 150 });
    await expect(row(page, KROGER)).toBeVisible();
    const before = await addressChanges(page);
    await switchToSecondBrand(page);
    await expect(row(page, "Summit Store")).toBeVisible();
    await expectAddressSettles(page, before);
    await expect(row(page, "Summit Store")).toBeVisible();
    expect(page.url()).not.toContain("retailer");
  });

  test("a client's list starts over after a search", async ({ page }) => {
    await openList(page, "/recaps/list?q=Kroger", twoBrands(), {
      persona: "client-single",
      delayMs: 150,
    });
    const link = (store: string) =>
      page.locator("main").getByRole("link", { name: new RegExp(store) }).first();
    await expect(link(KROGER)).toBeVisible();
    await expect(link(TARGET)).toHaveCount(0);
    const before = await addressChanges(page);
    await page.locator("aside, nav").getByRole("link", { name: /Recaps/ }).first().click();
    await expectAddressSettles(page, before);
    await expect(link(TARGET)).toBeVisible();
  });

  // Safari's engine refuses the address change after 100 of them.
  for (const persona of ["admin-multi", "client-single"] as const) {
    test(`Safari's engine, ${persona}`, async ({ baseURL }) => {
      const executablePath = process.env.PLAYWRIGHT_WEBKIT_PATH ?? webkit.executablePath();
      test.skip(!existsSync(executablePath), "WebKit is not installed here");
      const browser = await webkit.launch({ executablePath });
      try {
        const page = await browser.newPage({ baseURL });
        const thrown: string[] = [];
        page.on("pageerror", (error) => thrown.push(error.message));
        await openList(page, "/recaps/list?q=Kroger", twoBrands(), { persona, delayMs: 150 });
        const link = (store: string) =>
          page.locator("main").getByRole("link", { name: new RegExp(store) }).first();
        await expect(link(KROGER)).toBeVisible();
        const before = await addressChanges(page);
        await page.locator("aside, nav").getByRole("link", { name: /Recaps/ }).first().click();
        await expectAddressSettles(page, before);
        await expect(link(persona === "client-single" ? TARGET : SPROUTS)).toBeVisible();
        expect(thrown.filter((message) => /replaceState|SecurityError/.test(message))).toEqual([]);
      } finally {
        await browser.close();
      }
    });
  }

  test("typing a search still writes it to the address", async ({ page }) => {
    await openList(page, "/recaps/list?status=needs_review", twoBrands());
    await expect(row(page, SPROUTS)).toBeVisible();
    await page.getByRole("searchbox").or(page.getByPlaceholder(/search/i)).first().fill("Kroger");
    await expect(page).toHaveURL(/q=Kroger/);
    await expect(row(page, SPROUTS)).toHaveCount(0);
  });
});

test.describe("Approve Clean", () => {
  const button = (page: Page) => page.getByTestId("recaps-approve-clean-btn");
  const sent = (calls: { op: string; vars: Record<string, unknown> }[]) =>
    calls.filter((c) => /Approve/.test(c.op)).map((c) => c.vars.input);

  test("approves only the clean recaps in the list on screen", async ({ page }) => {
    const rows = [
      recapRow(1, KROGER),
      recapRow(2, SPROUTS),
      recapRow(3, TARGET, { label: "needs_eyes" }),
      recapRow(4, "HEB #7", { ago: 45 }),
    ];
    const calls = await openList(page, "/recaps/list?status=needs_review", rows);
    await expect(button(page)).toHaveText("Approve Clean (2)");
    await button(page).click();
    const dialog = page.getByRole("dialog").or(page.getByRole("alertdialog")).first();
    await expect(dialog).toContainText("Approve 2 clean recaps?");
    await dialog.getByRole("button", { name: "Approve 2 clean" }).click();
    await expect(page.getByText("Approved 2 clean recaps.")).toBeVisible();
    expect(sent(calls)).toEqual([
      {
        recapIds: [],
        customRecapIds: [rows[0].id, rows[1].id],
        approved: true,
        onlyClean: true,
      },
    ]);
    // The older clean recap was never on screen, so it stays in review.
    expect(rows.map((r) => r.approved)).toEqual([true, true, false, false]);
    await expect(row(page, KROGER)).toHaveCount(0);
    await expect(row(page, TARGET)).toBeVisible();
  });

  test("follows a store filter and is away while only Needs Eyes is listed", async ({ page }) => {
    const rows = [
      recapRow(1, KROGER),
      recapRow(2, SPROUTS),
      recapRow(3, TARGET, { label: "needs_eyes" }),
    ];
    const calls = await openList(
      page,
      "/recaps/list?status=needs_review&retailer=Kroger%20%2312",
      rows,
    );
    await expect(button(page)).toHaveText("Approve Clean (1)");
    await button(page).click();
    await page.getByRole("button", { name: "Approve 1 clean" }).click();
    await expect(page.getByText("Approved 1 clean recap.")).toBeVisible();
    expect(sent(calls)).toEqual([
      { recapIds: [], customRecapIds: [rows[0].id], approved: true, onlyClean: true },
    ]);

    await page.goto("/recaps/list?status=needs_review");
    await expect(button(page)).toHaveText("Approve Clean (1)");
    await page.getByRole("button", { name: "Needs Eyes (1)" }).click();
    await expect(row(page, SPROUTS)).toHaveCount(0);
    await expect(button(page)).toHaveCount(0);
  });

  test("says how many were held back and keeps them in review", async ({ page }) => {
    const rows = [recapRow(1, KROGER), recapRow(2, SPROUTS)];
    await openList(page, "/recaps/list?status=needs_review", rows);
    await expect(button(page)).toHaveText("Approve Clean (2)");
    // A flag lands on one of them after the list was read.
    rows[1].label = "needs_eyes";
    await button(page).click();
    await page.getByRole("button", { name: "Approve 2 clean" }).click();
    await expect(page.getByText("Approved 1 clean recap (1 not approved).")).toBeVisible();
    await expect(row(page, KROGER)).toHaveCount(0);
    await expect(row(page, SPROUTS)).toBeVisible();
  });

  test("works on a list of more than 50, and asks about each recap once", async ({ page }) => {
    const rows = Array.from({ length: 120 }, (_, i) =>
      recapRow(i + 1, `Store #${i + 1}`, i % 20 === 19 ? { label: "needs_eyes" } : {}),
    );
    const calls = await openList(page, "/recaps/list?status=needs_review&page=3", rows);
    await expect(button(page)).toHaveText("Approve Clean (114)");
    await expect(page.getByRole("button", { name: "Clean to approve (114)" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Needs Eyes (6)" })).toBeVisible();
    const asked = calls
      .filter((c) => c.op === "RecapReviewTriageQuery")
      .map((c) => c.vars.recapIds as string[]);
    expect(asked.map((ids) => ids.length)).toEqual([50, 50, 20]);
    expect(new Set(asked.flat()).size).toBe(120);

    await button(page).click();
    const dialog = page.getByRole("dialog").or(page.getByRole("alertdialog")).first();
    await expect(dialog).toContainText("Approve clean recaps");
    await expect(dialog).toContainText("Approve 114 clean recaps?");
    await dialog.getByRole("button", { name: "Approve 114 clean" }).click();
    await expect(page.getByText("Approved 114 clean recaps.")).toBeVisible();
    expect(rows.filter((r) => !r.approved).map((r) => r.label)).toEqual(
      Array(6).fill("needs_eyes"),
    );
  });

  // The rows from before stay in memory while the new ones load.
  const changes: [string, (page: Page) => Promise<unknown>][] = [
    ["a search", (page) => page.getByPlaceholder(/Search venue/).fill("Kroger")],
    [
      "a store",
      async (page) => {
        await page.getByRole("button", { name: /^\+ More/ }).click();
        await page.locator("select").filter({ hasText: KROGER }).first().selectOption(KROGER);
      },
    ],
    [
      "shorter dates",
      (page) => page.locator("aside, nav").getByRole("link", { name: /^Recaps/ }).first().click(),
    ],
  ];
  for (const [name, change] of changes) {
    for (const kinds of ["one kind of recap", "both kinds of recap"]) {
      test(`waits for the new list after ${name}, ${kinds}`, async ({ page }) => {
        const rows = [
          recapRow(1, KROGER),
          recapRow(2, SPROUTS, {
            ago: 45,
            kind: kinds.startsWith("both") ? "legacy" : "custom",
          }),
        ];
        const list = await openWaitingList(
          page,
          "/recaps/list?status=needs_review&range=all",
          rows,
        );
        await expect(button(page)).toHaveText("Approve Clean (2)");
        await expect(button(page)).toBeEnabled();
        list.hold();
        await change(page);
        await expect(button(page)).toBeDisabled();
        list.release();
        await expect(button(page)).toHaveText("Approve Clean (1)");
        await expect(button(page)).toBeEnabled();
        await button(page).click();
        await page.getByRole("button", { name: "Approve 1 clean" }).click();
        await expect(page.getByText("Approved 1 clean recap.")).toBeVisible();
        expect(rows.map((r) => r.approved)).toEqual([true, false]);
      });
    }
  }

  for (const kinds of ["one kind of recap", "both kinds of recap"]) {
    test(`cannot be pressed twice on the same list, ${kinds}`, async ({ page }) => {
      const rows = [
        recapRow(1, KROGER),
        recapRow(2, SPROUTS, { kind: kinds.startsWith("both") ? "legacy" : "custom" }),
      ];
      const list = await openWaitingList(page, "/recaps/list?status=needs_review", rows);
      await expect(button(page)).toHaveText("Approve Clean (2)");
      rows[1].label = "needs_eyes";
      await button(page).click();
      list.hold();
      await page.getByRole("button", { name: "Approve 2 clean" }).click();
      await expect(page.getByText("Approved 1 clean recap (1 not approved).")).toBeVisible();
      await expect(row(page, KROGER)).toBeVisible();
      await expect(button(page)).toBeDisabled();
      list.release();
      await expect(row(page, KROGER)).toHaveCount(0);
      expect(sent(list.calls)).toHaveLength(1);
    });
  }

  test("loads the list again when none of its recaps could be approved", async ({ page }) => {
    const rows = [recapRow(1, KROGER), recapRow(2, SPROUTS), recapRow(3, TARGET)];
    await openList(page, "/recaps/list?status=needs_review", rows);
    await expect(button(page)).toHaveText("Approve Clean (3)");
    // Meanwhile someone else approves two of them, and the third gets a flag.
    rows[0].approved = true;
    rows[1].approved = true;
    rows[2].label = "needs_eyes";
    await button(page).click();
    await page.getByRole("button", { name: "Approve 3 clean" }).click();
    await expect(page.getByText("Nothing was approved. These recaps changed")).toBeVisible();
    await expect(row(page, KROGER)).toHaveCount(0);
    await expect(row(page, SPROUTS)).toHaveCount(0);
    await expect(row(page, TARGET)).toBeVisible();
    await expect(page.getByRole("button", { name: "Needs Eyes (1)" })).toBeVisible();
    await expect(button(page)).toHaveCount(0);
  });

  test("asks again when a recap was approved in another tab meanwhile", async ({ page }) => {
    const rows = [recapRow(1, KROGER), recapRow(2, SPROUTS)];
    const calls = await openList(page, "/recaps/list?status=needs_review", rows);
    await expect(button(page)).toHaveText("Approve Clean (2)");
    await button(page).click();
    await expect(page.getByRole("button", { name: "Approve 2 clean" })).toBeVisible();
    rows[0].approved = true;
    await page.evaluate(
      ([id, uuid]) =>
        window.dispatchEvent(
          new StorageEvent("storage", {
            key: "spark.recaps.approvalChangedAt",
            newValue: JSON.stringify({ ids: [id], uuids: [uuid], approved: true, at: Date.now() }),
          }),
        ),
      [rows[0].id, rows[0].uuid],
    );
    await expect(page.getByRole("button", { name: "Approve 2 clean" })).toHaveCount(0);
    await expect(button(page)).toHaveText("Approve Clean (1)");
    await button(page).click();
    await page.getByRole("button", { name: "Approve 1 clean" }).click();
    await expect(page.getByText("Approved 1 clean recap.")).toBeVisible();
    expect(sent(calls)).toEqual([
      { recapIds: [], customRecapIds: [rows[1].id], approved: true, onlyClean: true },
    ]);
  });
});

test.describe("an empty review list", () => {
  test("names the older recaps waiting and shows them", async ({ page }) => {
    await openList(page, "/recaps/list", [
      recapRow(1, KROGER, { ago: 45 }),
      recapRow(2, SPROUTS, { ago: 60 }),
    ]);
    await expect(page.getByText("2 older recaps are waiting.")).toBeVisible();
    await expect(page.getByText(/caught up/)).toHaveCount(0);
    await page.getByRole("button", { name: "Show all dates" }).click();
    await expect(row(page, KROGER)).toBeVisible();
    await expect(row(page, SPROUTS)).toBeVisible();
    await expect(page).toHaveURL(/range=all/);
  });

  test("says caught up only when nothing is waiting", async ({ page }) => {
    await openList(page, "/recaps/list", [recapRow(1, KROGER, { approved: true })]);
    await expect(page.getByText("You’re caught up.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Show all dates" })).toHaveCount(0);
  });

  test("does not count the recap just approved as an older one", async ({ page }) => {
    const answers = recapAnswers([recapRow(1, KROGER)], brandOf(page));
    const counts = answers.SidebarCountsQuery;
    let slow = false;
    answers.SidebarCountsQuery = async (vars) => {
      if (slow) await new Promise((done) => setTimeout(done, 2500));
      return counts(vars);
    };
    await openDaily(page, "/recaps/list", answers);
    await expect(page.getByTestId("recaps-approve-clean-btn")).toHaveText("Approve Clean (1)");
    slow = true;
    await page.getByTestId("recaps-approve-clean-btn").click();
    await page.getByRole("button", { name: "Approve 1 clean" }).click();
    await expect(page.getByText("Nothing from the last 30 days needs review.")).toBeVisible();
    // Read once: a wrong number would be gone again by a second look.
    expect(await page.locator("main").innerText()).not.toMatch(/older recaps? (is|are) waiting/);
    await expect(page.getByText("You’re caught up.")).toBeVisible();
  });

  test("the last clean recap going does not read as caught up", async ({ page }) => {
    const rows = [recapRow(1, KROGER), recapRow(2, SPROUTS, { label: "needs_eyes" })];
    await openList(page, "/recaps/list", rows);
    await page.getByRole("button", { name: "Clean to approve (1)" }).click();
    await page.getByTestId("recaps-approve-clean-btn").click();
    await page.getByRole("button", { name: "Approve 1 clean" }).click();
    await expect(page.getByText("No recaps match these filters")).toBeVisible();
    await expect(page.getByText(/caught up/)).toHaveCount(0);
  });
});

test.describe("approving from the middle of the list", () => {
  for (const kinds of [
    "one kind of recap",
    "both kinds of recap",
    "both kinds of recap, opened before",
  ]) {
    test(`keeps its place with ${kinds}`, async ({ page }) => {
      const rows = Array.from({ length: 30 }, (_, i) =>
        recapRow(i + 1, `Store ${String(i + 1).padStart(2, "0")}`, {
          ago: 2 + Math.floor(i / 2),
          kind: kinds.startsWith("both") && i % 2 ? "legacy" : "custom",
        }),
      );
      await openList(page, "/recaps/list?status=needs_review", rows, { delayMs: 250 });
      const next = row(page, "Store 22");
      await expect(row(page, "Store 30")).toHaveCount(1);
      if (kinds.endsWith("opened before")) {
        await page.locator("aside, nav").getByRole("link", { name: /^Photos/ }).first().click();
        await expect(next).toHaveCount(0);
        await page.locator("aside, nav").getByRole("link", { name: /^Recaps/ }).first().click();
        await expect(row(page, "Store 30")).toHaveCount(1);
      }
      await next.scrollIntoViewIfNeeded();
      await page.mouse.move(700, 450);
      await page.mouse.wheel(0, 300);
      await page.waitForTimeout(300);
      await page.getByRole("checkbox", { name: /Store 21/ }).check();
      const top = async () => Math.round((await next.boundingBox())!.y);
      const before = await top();
      const showing: number[] = [];
      await page
        .getByRole("region", { name: "Selected recaps actions" })
        .getByRole("button", { name: "Approve selected" })
        .click();
      for (let i = 0; i < 60; i++) {
        await page.waitForTimeout(40);
        showing.push(await next.filter({ visible: true }).count());
      }
      await expect(row(page, "Store 21")).toHaveCount(0);
      // The rows were never swapped for a placeholder, and the next store is
      // within a row or so of where it was.
      expect(Math.min(...showing)).toBe(1);
      expect(Math.abs((await top()) - before)).toBeLessThan(130);
    });
  }
});

test.describe("keys on the recap list", () => {
  const rows = () => [
    recapRow(1, KROGER, { ago: 2 }),
    recapRow(2, SPROUTS, { ago: 3 }),
    recapRow(3, TARGET, { ago: 4, label: "needs_eyes" }),
  ];
  const eyes = (page: Page) => page.getByRole("button", { name: "Needs Eyes (1)" });

  for (const key of ["Enter", "Space"]) {
    test(`${key} presses the button in focus`, async ({ page }) => {
      await openList(page, "/recaps/list?status=needs_review", rows());
      await expect(eyes(page)).toBeVisible();
      await page.keyboard.press("j");
      await eyes(page).focus();
      await page.keyboard.press(key);
      await expect(eyes(page)).toHaveAttribute("aria-pressed", "true");
      await expect(page).toHaveURL(/\/recaps\/list/);
      await expect(page.getByRole("dialog")).toHaveCount(0);
    });
  }

  for (const key of ["j", "ArrowDown"]) {
    test(`after a click on a button, ${key} then Enter opens the row`, async ({ page }) => {
      await openList(page, "/recaps/list?status=needs_review", rows());
      await eyes(page).click();
      await expect(eyes(page)).toHaveAttribute("aria-pressed", "true");
      await expect(row(page, KROGER)).toHaveCount(0);
      await page.keyboard.press(key);
      await expect(row(page, TARGET)).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(/\/recap\/view/);
    });
  }

  test("J, K and Space move along the rows and open the quick look", async ({ page }) => {
    await openList(page, "/recaps/list?status=needs_review", rows());
    await expect(eyes(page)).toBeVisible();
    await page.keyboard.press("j");
    await expect(row(page, KROGER)).toBeFocused();
    await page.keyboard.press("j");
    await expect(row(page, SPROUTS)).toBeFocused();
    await page.keyboard.press("k");
    await expect(row(page, KROGER)).toBeFocused();
    // The same row again, from somewhere else on the page.
    await eyes(page).focus();
    await page.keyboard.press("k");
    await expect(row(page, KROGER)).toBeFocused();
    await page.keyboard.press("Space");
    await expect(page.getByRole("dialog").first()).toContainText(KROGER);
    await expect(page).toHaveURL(/\/recaps\/list/);
  });

  test("the arrows stay in an open menu", async ({ page }) => {
    await openList(page, "/recaps/list?status=needs_review", rows());
    await expect(eyes(page)).toBeVisible();
    await page.getByRole("button", { name: "Sort recaps" }).focus();
    await page.keyboard.press("Enter");
    await page.keyboard.press("ArrowDown");
    await expect(page.getByRole("button", { name: "Sort recaps" })).toBeFocused();
    await page.keyboard.press("Tab");
    await page.keyboard.press("ArrowDown");
    await expect(page.getByRole("menuitemradio", { name: "Newest first" })).toBeFocused();
  });

  test("a new search does not take the cursor out of the search box", async ({ page }) => {
    await openList(page, "/recaps/list?status=needs_review", rows());
    await expect(eyes(page)).toBeVisible();
    await page.keyboard.press("j");
    await page.keyboard.press("/");
    await page.keyboard.type("Sprouts");
    await expect(row(page, KROGER)).toHaveCount(0);
    await expect(page.locator("input:focus")).toHaveValue("Sprouts");
  });

  for (const view of ["Rows", "Cards"]) {
    test(`the list moves on from a ticked recap, ${view.toLowerCase()}`, async ({ page }) => {
      const list = rows();
      const calls = await openList(page, "/recaps/list?status=needs_review", list);
      await expect(eyes(page)).toBeVisible();
      if (view === "Cards") await page.getByRole("button", { name: "Cards view" }).click();
      const box = (store: string) =>
        page.getByRole("checkbox", { name: new RegExp(`^Select ${store}`) });
      const at = (store: string) =>
        expect(page.locator("main a:focus")).toHaveAttribute("aria-label", new RegExp(store));

      await box(SPROUTS).click();
      await expect(box(SPROUTS)).toBeChecked();
      await page.keyboard.press("j");
      await at(TARGET);
      await box(SPROUTS).focus();
      await page.keyboard.press("k");
      await at(KROGER);
      await box(KROGER).focus();
      await page.keyboard.press("ArrowDown");
      await at(SPROUTS);

      // Space ticks, and Enter does nothing.
      await box(TARGET).focus();
      await page.keyboard.press("Space");
      await expect(box(TARGET)).toBeChecked();
      await page.keyboard.press("Enter");
      await page.waitForTimeout(500);
      await expect(box(TARGET)).toBeChecked();
      await expect(page).toHaveURL(/\/recaps\/list/);
      await expect(page.getByRole("dialog")).toHaveCount(0);
      expect(calls.filter((c) => /Approve/.test(c.op))).toHaveLength(0);
      await page.keyboard.press("ArrowUp");
      await at(SPROUTS);
    });
  }

  for (const view of ["Rows", "Cards"]) {
    test(`a ticked recap is the starting point in Safari too, ${view.toLowerCase()}`, async ({
      page,
    }) => {
      // Like Safari on a Mac: a click does not put the focus on a checkbox.
      await page.addInitScript(() => {
        document.addEventListener(
          "mousedown",
          (e) => {
            if (e.target instanceof HTMLInputElement && e.target.type === "checkbox") {
              e.preventDefault();
            }
          },
          true,
        );
      });
      await openList(page, "/recaps/list?status=needs_review", rows());
      await expect(eyes(page)).toBeVisible();
      if (view === "Cards") await page.getByRole("button", { name: "Cards view" }).click();
      const box = page.getByRole("checkbox", { name: new RegExp(`^Select ${SPROUTS}`) });
      await box.click();
      await expect(box).toBeChecked();
      await page.keyboard.press("j");
      await expect(page.locator("main a:focus")).toHaveAttribute("aria-label", new RegExp(TARGET));
    });
  }

  test("cards take the same keys", async ({ page }) => {
    await openList(page, "/recaps/list?status=needs_review", rows());
    await page.getByRole("button", { name: "Cards view" }).click();
    await eyes(page).click();
    await page.keyboard.press("j");
    await expect(page.locator("main a:focus")).toHaveAttribute("aria-label", /^Open recap/);
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/recap\/view/);
  });
});
