import { mkdirSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { installMockGraphql, seedSparkSession, TENANT_A, TENANT_B } from "./fixtures/mockGraphql";
import { BRAND, installRetailerNames } from "./fixtures/retailerNames";
import { installSprintR2Mocks } from "./fixtures/sprintR2Mocks";

type Persona = "admin-multi" | "client-single";
type NamesOptions = Parameters<typeof installRetailerNames>[1];

/** Set NAMES_SHOTS to a folder to keep pictures of each step. */
const SHOTS = process.env.NAMES_SHOTS;
async function shot(page: Page, name: string) {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: `${SHOTS}/${name}.png`, animations: "disabled" });
}

const list = (page: Page) =>
  page.getByTestId("stage-ranked-lists").getByRole("region", { name: "Top retailers" });
const rowOf = (page: Page, name: string) =>
  list(page).getByRole("listitem").filter({ has: page.getByTitle(name, { exact: true }) });
const panel = (page: Page) => page.getByRole("dialog", { name: "Edit retailer" });
const save = (page: Page) => panel(page).getByRole("button", { name: "Save", exact: true });

async function signIn(
  page: Page,
  persona: Persona,
  options: {
    width?: number;
    distributorTenantIds?: string[];
    names?: NamesOptions;
  } = {},
) {
  const width = options.width ?? 1440;
  await page.setViewportSize({ width, height: width < 600 ? 844 : 900 });
  await seedSparkSession(page, { appearance: "light", authenticated: true, persona });
  await installSprintR2Mocks(page, {
    persona,
    chartMode: "multi",
    distributorTenantIds: options.distributorTenantIds,
  });
  return installRetailerNames(page, options.names);
}

async function openList(page: Page, persona: Persona) {
  await page.goto(persona === "client-single" ? "/client-dashboard" : "/", {
    waitUntil: "domcontentloaded",
  });
  await page
    .locator("#report-velocity")
    .evaluate((el) => el.scrollIntoView({ block: "start" }), undefined, { timeout: 20_000 });
  await expect(rowOf(page, "Total Wine & More")).toBeVisible({ timeout: 20_000 });
  await list(page).evaluate((el) => el.scrollIntoView({ block: "center" }));
}

async function openEdit(page: Page, name: string) {
  const row = rowOf(page, name);
  await row.hover();
  await row.getByRole("button", { name: `Edit ${name}` }).click();
  await expect(panel(page)).toBeVisible();
  await expect(panel(page).getByRole("searchbox", { name: "Count it under" })).toBeVisible();
}

for (const width of [1440, 390]) {
  test(`Total Vine is counted under Total Wine & More, and Undo puts it back (${width})`, async ({
    page,
  }) => {
    const server = await signIn(page, "admin-multi", { width });
    await openList(page, "admin-multi");
    await expect(rowOf(page, "Total Vine")).toContainText("76");
    await expect(rowOf(page, "Total Wine & More")).toContainText("648");

    const row = rowOf(page, "Total Vine");
    if (width === 390) {
      await row.getByRole("button", { name: "More actions for Total Vine" }).click();
    } else {
      await row.hover();
    }
    await expect(row.getByRole("button", { name: "Build Buyer Pack" })).toBeVisible();
    await expect(row.getByRole("button", { name: "Edit Total Vine" })).toBeVisible();
    await shot(page, `1-list-${width}`);
    await row.getByRole("button", { name: "Edit Total Vine" }).click();

    // Over the whole window, although the list is far down a long page.
    const dialog = panel(page);
    await expect(dialog.getByText("2 events, 2 approved recaps for this brand, all dates")).toBeVisible();
    const scrolled = await page.evaluate(() =>
      Math.max(window.scrollY, ...[...document.querySelectorAll("main")].map((m) => m.scrollTop)),
    );
    expect(scrolled).toBeGreaterThan(300);
    const box = (await dialog.boundingBox())!;
    const view = page.viewportSize()!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(view.width);
    expect(box.y + box.height).toBeLessThanOrEqual(view.height);
    await expect(save(page)).toBeInViewport({ ratio: 1 });

    await expect(dialog.getByText("Typed as “Total Vine”")).toBeVisible();
    await expect(
      dialog.getByText(
        "This changes the name in reports for everyone who sees this brand. The recaps keep what was typed, and you can undo it.",
      ),
    ).toBeVisible();
    // The closest spelling is first. Nothing is chosen for the person.
    const choices = dialog.getByRole("radiogroup", { name: "Count it under" }).getByRole("radio");
    await expect(choices.first()).toHaveAccessibleName(/^Total Wine & More/);
    await expect(save(page)).toBeDisabled();
    await choices.first().check();
    await shot(page, `2-panel-${width}`);

    // The list is read again in place: the page keeps its scroll and never goes blank.
    await list(page).evaluate((el) => el.setAttribute("data-same-list", ""));
    await save(page).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByText("Total Vine now counts under Total Wine & More.")).toBeVisible();
    await expect(rowOf(page, "Total Vine")).toHaveCount(0);
    await expect(rowOf(page, "Total Wine & More")).toContainText("724");
    await expect(page.locator("[data-same-list]")).toHaveCount(1);
    expect(server.saves).toEqual([
      {
        tenantId: TENANT_A.id,
        retailer: "Total Vine",
        canonicalName: "Total Wine & More",
        names: null,
        confirm: false,
      },
    ]);
    await shot(page, `4-result-${width}`);

    await page.getByRole("button", { name: "Undo" }).click();
    await expect(
      page.getByText("Undone. Reports show the names as they were before."),
    ).toBeVisible();
    await expect(rowOf(page, "Total Vine")).toContainText("76");
    await expect(rowOf(page, "Total Wine & More")).toContainText("648");
    expect(server.undone).toHaveLength(1);
  });

  test(`a bigger retailer is asked about once more (${width})`, async ({ page }) => {
    const server = await signIn(page, "admin-multi", { width });
    await openList(page, "admin-multi");
    const row = rowOf(page, "Total Wine & More");
    if (width === 390) {
      await row.getByRole("button", { name: /^More actions/ }).click();
    } else {
      await row.hover();
    }
    await row.getByRole("button", { name: "Edit Total Wine & More" }).click();
    await panel(page).getByRole("radio", { name: /^Total Vine/ }).check();
    await save(page).click();

    const question =
      "Total Wine & More is a well-known chain. It covers 9 events and Total Vine covers 2 events. Count Total Wine & More under Total Vine anyway?";
    await expect(panel(page).getByText(question)).toBeVisible();
    await shot(page, `3-second-question-${width}`);
    // Going back keeps the choice and saves nothing.
    await panel(page).getByRole("button", { name: "Go back" }).click();
    await expect(panel(page).getByRole("radio", { name: /^Total Vine/ })).toBeChecked();
    await expect(rowOf(page, "Total Vine")).toHaveCount(1);

    await save(page).click();
    await panel(page).getByRole("button", { name: "Yes, save it" }).click();
    await expect(page.getByText("Total Wine & More now counts under Total Vine.")).toBeVisible();
    await expect(rowOf(page, "Total Vine")).toContainText("724");
    expect(server.saves.map((s) => s.confirm)).toEqual([false, false, true]);
  });
}

test("only Ignite staff see Edit, and not while they look at the client's view", async ({
  page,
}) => {
  await signIn(page, "admin-multi");
  await openList(page, "admin-multi");
  // A venue is not a retailer: no actions at all.
  await rowOf(page, "Riverside Pavilion").hover();
  await expect(rowOf(page, "Riverside Pavilion").getByRole("button")).toHaveCount(0);
  await expect(list(page).getByRole("button", { name: /^Edit / })).toHaveCount(BRAND.length - 2);

  await page.getByRole("tab", { name: "Client", exact: true }).click();
  await expect(page.getByRole("button", { name: /^Edit /, includeHidden: true })).toHaveCount(0);
  await expect(rowOf(page, "Total Vine")).toHaveCount(1, { timeout: 20_000 });
  await rowOf(page, "Total Vine").hover();
  await expect(rowOf(page, "Total Vine").getByRole("button", { name: "Build Buyer Pack" })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Edit /, includeHidden: true })).toHaveCount(0);
});

for (const width of [1280, 1360, 1440, 1920]) {
  test(`the two buttons never cover a retailer's name (${width})`, async ({ page }) => {
    const long = {
      chain: "Hill Country Farmers Market",
      sampledPerEvent: 50,
      typed: [{ name: "Hill Country Farmers Market", events: 4 }],
    };
    await signIn(page, "admin-multi", { width, names: { stores: [...BRAND.slice(0, 2), long] } });
    await openList(page, "admin-multi");
    const row = rowOf(page, long.chain);
    await row.hover();
    const more = row.getByRole("button", { name: /^More actions/ });
    if (await more.isVisible()) await more.click();
    const edit = (await row.getByRole("button", { name: `Edit ${long.chain}` }).boundingBox())!;
    const name = (await row.getByText(long.chain, { exact: true }).boundingBox())!;
    const beside = edit.x >= name.x + name.width || edit.y >= name.y + name.height;
    expect(beside).toBe(true);
  });
}

for (const [who, distributorTenantIds] of [
  ["a client", []],
  ["a view-only login", [TENANT_A.id, TENANT_B.id]],
] as const) {
  for (const width of [1440, 390]) {
    test(`${who} has no Edit on a retailer (${width})`, async ({ page }) => {
      const server = await signIn(page, "client-single", {
        width,
        distributorTenantIds: [...distributorTenantIds],
      });
      await openList(page, "client-single");
      const row = rowOf(page, "Total Vine");
      await row.hover();
      const more = row.getByRole("button", { name: /^More actions/ });
      if (await more.isVisible()) await more.click();
      await expect(page.getByRole("button", { name: /^Edit /, includeHidden: true })).toHaveCount(0);
      await expect(
        row.getByRole("button", { name: "Build Buyer Pack", includeHidden: true }),
      ).toHaveCount(distributorTenantIds.length > 0 ? 0 : 1);
      expect(server.saves).toHaveLength(0);
      // The address of the Store names page does not open it either.
      await page.goto("/catalogs/store-names", { waitUntil: "domcontentloaded" });
      await expect(page.getByRole("navigation").first()).toBeVisible();
      await expect(page.getByRole("button", { name: "Combine names" })).toHaveCount(0);
    });
  }
}

test("with the keyboard only", async ({ page }) => {
  const server = await signIn(page, "admin-multi");
  await openList(page, "admin-multi");
  await rowOf(page, "Total Vine").getByTitle("Total Vine", { exact: true }).focus();
  await page.keyboard.press("Tab");
  const edit = rowOf(page, "Total Vine").getByRole("button", { name: "Edit Total Vine" });
  await expect(edit).toBeFocused();
  await expect(edit.locator("..")).toHaveCSS("opacity", "1");
  await page.keyboard.press("Enter");
  await expect(panel(page).getByRole("searchbox")).toBeVisible();

  // Escape closes it and focus goes back to where it was.
  await page.keyboard.press("Escape");
  await expect(panel(page)).toHaveCount(0);
  await expect(edit).toBeFocused();
  await page.keyboard.press("Enter");
  const search = panel(page).getByRole("searchbox");
  await expect(search).toBeVisible();

  for (let i = 0; i < 6 && !(await search.evaluate((el) => el === document.activeElement)); i += 1) {
    await page.keyboard.press("Tab");
  }
  await expect(search).toBeFocused();
  await page.keyboard.type("total wine");
  // Enter takes the first match; it does not save yet.
  await page.keyboard.press("Enter");
  await expect(panel(page).getByRole("radio", { name: /^Total Wine & More/ })).toBeChecked();
  expect(server.saves).toHaveLength(0);
  for (let i = 0; i < 8 && !(await save(page).evaluate((el) => el === document.activeElement)); i += 1) {
    await page.keyboard.press("Tab");
  }
  await expect(save(page)).toBeFocused();
  await page.keyboard.press("Enter");

  await expect(rowOf(page, "Total Vine")).toHaveCount(0);
  // The row is gone; the keyboard carries on from the one it is counted in.
  await expect(
    rowOf(page, "Total Wine & More").getByTitle("Total Wine & More", { exact: true }),
  ).toBeFocused();
  const undo = page.getByRole("button", { name: "Undo" });
  await undo.focus();
  await page.keyboard.press("Enter");
  await expect(rowOf(page, "Total Vine")).toHaveCount(1);
});

test("a slow save pressed twice is sent once", async ({ page }) => {
  const server = await signIn(page, "admin-multi", { names: { saveMs: 1_200 } });
  await openList(page, "admin-multi");
  await openEdit(page, "Total Vine");
  await panel(page).getByRole("radio", { name: /^Total Wine & More/ }).check();
  // Two presses in one go, before the page can draw "Saving".
  await save(page).evaluate((el) => {
    (el as HTMLButtonElement).click();
    (el as HTMLButtonElement).click();
  });
  const saving = panel(page).getByRole("button", { name: "Saving…" });
  await expect(saving).toBeDisabled();
  // It cannot be closed half way either.
  await page.keyboard.press("Escape");
  await expect(panel(page)).toBeVisible();
  await expect(panel(page)).toHaveCount(0);
  await expect(rowOf(page, "Total Vine")).toHaveCount(0);
  expect(server.saves).toHaveLength(1);
});

test("the names shown are right even when another copy of the server is late", async ({ page }) => {
  await signIn(page, "admin-multi", { names: { lateMs: 4_000 } });
  await openList(page, "admin-multi");
  await openEdit(page, "Total Vine");
  await panel(page).getByRole("radio", { name: /^Total Wine & More/ }).check();
  await save(page).click();
  await expect(page.getByText("Total Vine now counts under Total Wine & More.")).toBeVisible();
  await expect(rowOf(page, "Total Vine")).toHaveCount(1);
  await expect(rowOf(page, "Total Vine")).toHaveCount(0, { timeout: 12_000 });
  await expect(rowOf(page, "Total Wine & More")).toContainText("724");
});

test("one typed name moves, and a combined name can be separated", async ({ page }) => {
  const server = await signIn(page, "admin-multi");
  await openList(page, "admin-multi");
  await openEdit(page, "Hill Country Market");
  const dialog = panel(page);
  await expect(dialog.getByText("Typed as. Tick the names to move.")).toBeVisible();
  await expect(dialog.getByText(/also typed “HILL COUNTRY MARKET”/)).toBeVisible();
  const main = dialog.getByRole("checkbox", { name: /^Hill Country Market/ });
  const other = dialog.getByRole("checkbox", { name: /^Hill Country Mkt/ });
  await dialog.getByRole("radio", { name: /^H-E-B/ }).check();
  await main.uncheck();
  await other.uncheck();
  await expect(dialog.getByText("Tick at least one name to move.")).toBeVisible();
  await expect(save(page)).toBeDisabled();
  await other.check();
  await save(page).click();
  await expect(
    page.getByText("What you chose from Hill Country Market now counts under H-E-B."),
  ).toBeVisible();
  expect(server.saves[0].names).toEqual(["Hill Country Mkt"]);
  await expect(rowOf(page, "H-E-B")).toContainText("410");
  await expect(rowOf(page, "Hill Country Market")).toContainText("176");

  await openEdit(page, "H-E-B");
  const combined = panel(page).getByRole("region", { name: "Combined into H-E-B" });
  await expect(combined.getByText("Hill Country Mkt")).toBeVisible();
  await combined.getByRole("button", { name: "Separate Hill Country Mkt" }).click();
  await expect(panel(page).getByText("Hill Country Mkt is separate again.")).toBeVisible();
  await expect(panel(page).getByRole("region", { name: /^Combined into/ })).toHaveCount(0);
  expect(server.separated).toHaveLength(1);
  await expect(rowOf(page, "Hill Country Market")).toContainText("220");
});

test("a new name, a name nobody uses, and a refusal", async ({ page }) => {
  await signIn(page, "admin-multi");
  await openList(page, "admin-multi");
  await openEdit(page, "Total Vine");
  const dialog = panel(page);
  await dialog.getByRole("searchbox").fill("corner shop");
  await expect(dialog.getByText("No retailer matches “corner shop”.")).toBeVisible();
  await dialog.getByRole("button", { name: "Use “corner shop” as a new name" }).click();
  const name = dialog.getByRole("textbox", { name: "New name" });
  await expect(name).toHaveValue("corner shop");

  // The server's reason is shown as it is, and the panel stays open.
  await name.fill("Store");
  await save(page).click();
  await expect(dialog.getByRole("alert")).toHaveText(
    "“Store” is not a store name. Enter the retailer's name.",
  );
  await name.fill("Total Vine");
  await expect(save(page)).toBeDisabled();
  await name.fill("  Total   Vine Market ");
  await save(page).click();
  await expect(page.getByText("Total Vine now shows as Total Vine Market.")).toBeVisible();
  await expect(rowOf(page, "Total Vine Market")).toContainText("76");
});

test("names that do not load, a save that fails, and results that do not come back", async ({
  page,
}) => {
  const server = await signIn(page, "admin-multi");
  await openList(page, "admin-multi");
  server.failNames = true;
  await rowOf(page, "Total Vine").hover();
  await rowOf(page, "Total Vine").getByRole("button", { name: "Edit Total Vine" }).click();
  await expect(panel(page).getByText("The names could not be loaded.")).toBeVisible();
  server.failNames = false;
  await panel(page).getByRole("button", { name: "Try again" }).click();
  await panel(page).getByRole("radio", { name: /^Total Wine & More/ }).check();

  server.failSave = true;
  await save(page).click();
  await expect(panel(page).getByRole("alert")).toContainText("That could not be saved");
  await expect(panel(page).getByRole("radio", { name: /^Total Wine & More/ })).toBeChecked();

  server.failSave = false;
  server.failResults = true;
  await save(page).click();
  // Saved, so the page says so and keeps what it had instead of breaking.
  await expect(page.getByText("Total Vine now counts under Total Wine & More.")).toBeVisible();
  await expect(rowOf(page, "Total Vine")).toHaveCount(1);
  await expect(page.getByText(/^The names are saved, but part of this page/)).toBeVisible({
    timeout: 12_000,
  });
});

test("a retailer typed many ways scrolls inside the panel on a phone", async ({ page }) => {
  const stores = [
    ...BRAND.filter((s) => s.chain !== "Total Vine"),
    {
      chain: "Total Vine",
      sampledPerEvent: 9,
      typed: [
        { name: "Total Vine", events: 3 },
        { name: "Total Vine #12", events: 1, movesWith: "Total Vine" },
        ...Array.from({ length: 9 }, (_, i) => ({
          name: `Total Vine, the one on the corner of Made Up Street ${i + 1}`,
          events: 1,
        })),
      ],
    },
    ...Array.from({ length: 70 }, (_, i) => ({
      chain: `Made Up Market ${String.fromCharCode(65 + (i % 26))}${i}`,
      sampledPerEvent: 1,
      typed: [{ name: `Made Up Market ${i}`, events: 1 }],
    })),
  ];
  await signIn(page, "admin-multi", { width: 390, names: { stores } });
  await page.setViewportSize({ width: 390, height: 667 });
  await openList(page, "admin-multi");
  const row = rowOf(page, "Total Vine");
  await row.getByRole("button", { name: /^More actions/ }).click();
  await row.getByRole("button", { name: "Edit Total Vine" }).click();
  const dialog = panel(page);
  await expect(dialog.getByRole("checkbox")).toHaveCount(11);
  // Its numbered store goes along with the name.
  const numbered = dialog.getByRole("checkbox", { name: /^Total Vine #12/ });
  await expect(numbered).toBeDisabled();
  await expect(numbered).toBeChecked();
  await dialog.getByRole("checkbox", { name: /^Total Vine 3 events/ }).uncheck();
  await expect(numbered).not.toBeChecked();
  await expect(numbered).toBeEnabled();

  const box = (await dialog.boundingBox())!;
  expect(box.y + box.height).toBeLessThanOrEqual(667);
  await expect(save(page)).toBeInViewport({ ratio: 1 });
  expect(await dialog.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
  await shot(page, "5-many-names-390");
  await expect(dialog.getByText("Showing 60 of 74. Search to see the rest.")).toBeAttached();
  await dialog.getByText(/^This changes the name in reports/).scrollIntoViewIfNeeded();
  await expect(dialog.getByText(/^This changes the name in reports/)).toBeInViewport();
});

test("a retailer someone else just moved says so", async ({ page }) => {
  const server = await signIn(page, "admin-multi");
  await openList(page, "admin-multi");
  server.aliases = [{ uuid: "theirs", name: "Total Vine", to: "Spec's", batch: "theirs" }];
  await rowOf(page, "Total Vine").hover();
  await rowOf(page, "Total Vine").getByRole("button", { name: "Edit Total Vine" }).click();
  await expect(
    panel(page).getByText("Total Vine is not a retailer of its own any more."),
  ).toBeVisible();
  await expect(save(page)).toHaveCount(0);
  await panel(page).getByRole("button", { name: "Close" }).click();
  await expect(panel(page)).toHaveCount(0);
});

for (const width of [1440, 390]) {
  test(`Combine names on the Store names page joins any two (${width})`, async ({ page }) => {
    const server = await signIn(page, "admin-multi", { width });
    await page.goto("/catalogs/store-names", { waitUntil: "domcontentloaded" });
    await page.getByRole("button", { name: "Combine names" }).click();
    const dialog = page.getByRole("dialog", { name: "Combine names" });
    await expect(dialog.getByRole("button", { name: "Next" })).toBeDisabled();
    await expect(dialog.getByRole("radio").first()).toBeVisible();
    await shot(page, `6-combine-names-${width}`);
    await dialog.getByRole("searchbox", { name: "Name to change" }).fill("vine");
    await dialog.getByRole("radio", { name: /^Total Vine/ }).check();
    await dialog.getByRole("button", { name: "Next" }).click();
    await expect(dialog.getByText("2 events, 2 approved recaps for this brand, all dates")).toBeVisible();
    // The wrong one can still be changed.
    await dialog.getByRole("button", { name: "Change" }).click();
    await dialog.getByRole("radio", { name: /^Spec's/ }).check();
    await dialog.getByRole("button", { name: "Next" }).click();
    await dialog.getByRole("radio", { name: /^Hill Country Market/ }).check();
    await dialog.getByRole("button", { name: "Save", exact: true }).click();
    await dialog.getByRole("button", { name: "Yes, save it" }).click();
    await expect(page.getByText("Spec's now counts under Hill Country Market.")).toBeVisible();
    expect(server.saves.at(-1)).toMatchObject({
      retailer: "Spec's",
      canonicalName: "Hill Country Market",
      confirm: true,
    });

    // It is in the Combined list, which keeps its own undo.
    await expect(page.getByRole("button", { name: /Show separately/ })).toBeVisible();
    await shot(page, `7-store-names-${width}`);
    await page.getByRole("button", { name: /Show separately/ }).click();
    await expect(page.getByRole("button", { name: /Show separately/ })).toHaveCount(0);
    expect(server.separated).toHaveLength(1);
  });
}

for (const width of [390, 768]) {
  test(`the last Undo never lies over the next panel's buttons (${width})`, async ({ page }) => {
    await signIn(page, "admin-multi", { width });
    await openList(page, "admin-multi");
    // On a phone the row has a More button. At 768 the sidebar starts as icons, so the
    // list has room for the row's own buttons, which show when the pointer is on it.
    const more = (name: string) =>
      width === 390
        ? rowOf(page, name).getByRole("button", { name: `More actions for ${name}` }).click()
        : rowOf(page, name).hover();
    await more("Total Vine");
    await openEdit(page, "Total Vine");
    await panel(page).getByRole("radio", { name: /^Total Wine & More/ }).check();
    await save(page).click();
    const undo = page.getByRole("status").filter({ hasText: "Total Vine now counts under" });
    await expect(undo).toBeVisible();

    await more("Total Wine & More");
    await openEdit(page, "Total Wine & More");
    await expect(undo).toBeVisible();
    // What it does, and the way back out of a combined name, need no scrolling.
    await expect(
      panel(page).getByRole("button", { name: "Separate Total Vine" }),
    ).toBeInViewport({ ratio: 1 });
    await expect(panel(page).getByText("This changes the name in reports")).toBeInViewport({ ratio: 1 });
    const over = (await undo.boundingBox())!;
    const view = page.viewportSize()!;
    expect(over.x).toBeGreaterThanOrEqual(16);
    expect(over.x + over.width).toBeLessThanOrEqual(view.width - 16);
    for (const name of ["Save", "Cancel"]) {
      const box = (await panel(page).getByRole("button", { name, exact: true }).boundingBox())!;
      expect(over.y + over.height <= box.y || over.y >= box.y + box.height, name).toBe(true);
    }
    // It goes back to its usual place, clear of the list, once the panel is closed.
    await panel(page).getByRole("button", { name: "Cancel" }).click();
    await expect.poll(async () => (await undo.boundingBox())!.y).toBeGreaterThan(view.height / 2);
  });
}

test("a client's saved retailer filter keeps up with names staff combined", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await seedSparkSession(page, {
    appearance: "light",
    authenticated: true,
    persona: "client-single",
  });
  await installMockGraphql(page, {
    persona: "client-single",
    initialPrefs: {
      territoriesByTenant: {
        [TENANT_A.uuid]: { states: [], chains: ["Whole Foods"], mode: "territory" },
      },
    },
  });
  let combined: { name: string; retailer: string; wholeChain: boolean }[] = [];
  await page.route(/graphql$/, async (route) => {
    if (!/query RetailerRenamesQuery/.test(route.request().postData() ?? "")) {
      return route.fallback();
    }
    return route.fulfill({ json: { data: { retailerRenames: combined } } });
  });
  const store = (name: string) => page.getByRole("checkbox", { name: `Select ${name}` });

  await page.goto("/account-map", { waitUntil: "domcontentloaded" });
  await expect(store("Whole Foods #104")).toBeVisible({ timeout: 20_000 });
  await expect(store("H-E-B Mueller")).toHaveCount(0);

  // The map's rows still carry the names as typed.
  combined = [
    { name: "Whole Foods Market", retailer: "Mueller Grocers", wholeChain: true },
    { name: "h-e-b mueller", retailer: "Mueller Grocers", wholeChain: false },
  ];
  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(store("H-E-B Mueller")).toBeVisible({ timeout: 20_000 });
  await expect(store("Whole Foods #104")).toBeVisible();
  await expect(page.getByTestId("territory-active-badge")).toContainText(
    "My Territory · Mueller Grocers",
  );

  // The picker offers the name reports show, once.
  await page.getByRole("button", { name: /Edit territory/i }).click();
  const picker = page.getByRole("dialog", { name: /territory/i });
  await expect(picker.getByRole("button", { name: "Mueller Grocers" })).toHaveCount(1);
  await expect(picker.getByRole("button", { name: /^Whole Foods/ })).toHaveCount(0);
});
