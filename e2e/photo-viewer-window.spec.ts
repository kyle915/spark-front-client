import { expect, test, type Locator, type Page } from "@playwright/test";
import { seedSparkSession } from "./fixtures/mockGraphql";
import { installSprintR2Mocks } from "./fixtures/sprintR2Mocks";

/**
 * The photo viewer, and the other layers a page opens over itself, sit in the
 * window wherever the page is scrolled to. The rest of the suite runs with
 * motion turned off, which also turns off the fade every page arrives with, so
 * these run with motion on, the way most people see it.
 */
test.use({ reducedMotion: "no-preference" });

const SIZES = [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
] as const;
const COUNT = 8;

type Box = { left: number; top: number; right: number; bottom: number };

const picture = (n: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="900"><rect width="1200" height="900" fill="#7aa36b"/><text x="600" y="520" font-size="220" text-anchor="middle" font-family="sans-serif">${n}</text></svg>`;

const photoNumber = (url: string) => /viewer-(\d+)/.exec(url)?.[1] ?? "?";

/** Every photo address the site can ask for, answered here. */
async function servePhotos(page: Page, answer?: (n: string) => Promise<boolean>) {
  for (const address of ["https://storage.googleapis.com/**", "**/api/public/img/thumb**"]) {
    await page.route(address, async (route) => {
      const n = photoNumber(decodeURIComponent(route.request().url()));
      if (answer && !(await answer(n))) {
        await route.fulfill({ status: 404, body: "" });
        return;
      }
      await route.fulfill({
        contentType: "image/svg+xml",
        headers: { "access-control-allow-origin": "*" },
        body: picture(n),
      });
    });
  }
}

const recapWithAVideo = {
  id: "viewer-recap",
  uuid: "11111111-2222-4333-8444-555555555777",
  name: "Corner Market tasting",
  submittedAt: "2026-12-01T17:00:00+00:00",
  createdAt: "2026-12-01T17:00:00+00:00",
  eventDate: "2026-12-01",
  eventRetailer: "Corner Market",
  approved: true,
  metricEdits: [],
  storeSuggestions: [],
  customRecapTemplate: { id: "viewer-form", name: "Tasting", layout: null, tenant: null },
  customRecapProductSample: [],
  customRecapSalePerformance: [],
  customField: [],
  customRecapFiles: ["viewer-clip.mp4", "viewer-1.jpg", "viewer-2.jpg"].map((name) => ({
    id: name,
    name,
    url: `https://storage.googleapis.com/spark-e2e-assets/field/${name}`,
    displayUrl: `https://storage.googleapis.com/spark-e2e-assets/field/${name}`,
    approved: true,
    fileRecapCategory: { name: "Setup" },
    fileType: { name: "image" },
  })),
};

async function signIn(page: Page, size: { width: number; height: number }) {
  await page.setViewportSize(size);
  await seedSparkSession(page, {
    appearance: "light",
    authenticated: true,
    persona: "admin-multi",
  });
  await installSprintR2Mocks(page, { persona: "admin-multi" });
}

/** The Program report, opened and scrolled down to its photos. */
async function openReportPhotos(
  page: Page,
  size: { width: number; height: number },
  answer?: (n: string) => Promise<boolean>,
) {
  await page.addInitScript(() => {
    const seen = window as unknown as { fadesDone: Element[] };
    seen.fadesDone = [];
    document.addEventListener(
      "animationend",
      (event) => {
        if (event.animationName === "spark-fade-in") seen.fadesDone.push(event.target as Element);
      },
      true,
    );
  });
  await signIn(page, size);
  await servePhotos(page, answer);
  await page.route("**/graphql", async (route) => {
    if (!(route.request().postData() ?? "").includes("tenantPhotoGallery(")) {
      await route.fallback();
      return;
    }
    await route.fulfill({
      json: {
        data: {
          tenantPhotoGallery: {
            total: COUNT,
            categories: ["Setup"],
            states: ["TX"],
            photos: Array.from({ length: COUNT }, (_, i) => ({
              id: `viewer-${i + 1}`,
              url: `https://storage.googleapis.com/spark-e2e-assets/field/viewer-${i + 1}.jpg`,
              category: "Setup",
              recapUuid: `viewer-recap-${i + 1}`,
              store: `Corner Market ${i + 1}`,
              state: "TX",
              eventDate: `2026-12-0${i + 1}`,
              isPick: true,
              caption: `Tasting table ${i + 1}`,
            })),
          },
        },
      },
    });
  });
  await page.goto("/reports", { waitUntil: "domcontentloaded" });

  const photo = page.getByRole("button", { name: /^Enlarge (featured )?photo:/ }).first();
  // Sections load as they come near the window, so go down the way a reader does.
  await expect(async () => {
    await page.mouse.move(size.width / 2, size.height / 2);
    await page.mouse.wheel(0, 700);
    await expect(photo).toBeVisible({ timeout: 250 });
  }).toPass({ timeout: 20_000 });
  await photo.scrollIntoViewIfNeeded();
  await expect(photo.locator("img").first()).toBeVisible();

  const wrapper = await photo.evaluate((button) => {
    const fade = button.closest(".spark-fade-in");
    const box = fade?.getBoundingClientRect();
    return {
      faded: Boolean(
        fade && (window as unknown as { fadesDone: Element[] }).fadesDone.includes(fade),
      ),
      windowsTall: box ? box.height / window.innerHeight : 0,
      windowsAbove: box ? -box.top / window.innerHeight : 0,
    };
  });
  expect(wrapper.faded, "the page's fade ran and finished").toBe(true);
  expect(wrapper.windowsTall, "the report is long").toBeGreaterThan(3);
  expect(wrapper.windowsAbove, "the page is scrolled well down").toBeGreaterThan(1.5);
  return photo;
}

const boxOf = (target: Locator): Promise<Box> =>
  target.evaluate((el) => {
    const { left, top, right, bottom } = el.getBoundingClientRect();
    return { left, top, right, bottom };
  });

async function expectInWindow(page: Page, target: Locator, what: string) {
  const size = page.viewportSize()!;
  const box = await boxOf(target);
  expect(box.right - box.left, `${what} has a width`).toBeGreaterThan(20);
  expect(box.bottom - box.top, `${what} has a height`).toBeGreaterThan(20);
  expect(box.left, `${what}, left edge`).toBeGreaterThanOrEqual(0);
  expect(box.top, `${what}, top edge`).toBeGreaterThanOrEqual(0);
  expect(box.right, `${what}, right edge`).toBeLessThanOrEqual(size.width);
  expect(box.bottom, `${what}, bottom edge`).toBeLessThanOrEqual(size.height);
  // In the window and not under anything else.
  expect(
    await target.evaluate((el) => {
      const r = el.getBoundingClientRect();
      const hit = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2);
      return Boolean(hit && (el.contains(hit) || hit.contains(el)));
    }),
    `${what} is on top`,
  ).toBe(true);
}

const viewerOf = (page: Page) =>
  page.getByRole("dialog").filter({ has: page.getByText(/^\d+ \/ \d+/) });
const largePhoto = (viewer: Locator) => viewer.locator("figure img");

/**
 * The whole window. Only where the window itself scrolls, less its scrollbar:
 * some computers keep room for one, also where the test browser hides it.
 */
async function windowBox(page: Page) {
  const { width, height } = page.viewportSize()!;
  const right = await page.evaluate(() => {
    const root = document.documentElement;
    const scrolls = !document.fullscreenElement && root.scrollHeight > window.innerHeight;
    return scrolls ? root.getBoundingClientRect().right : window.innerWidth;
  });
  expect(width - right, "only a scrollbar is left out").toBeLessThanOrEqual(17);
  return { left: 0, top: 0, right, bottom: height };
}

async function expectViewerFillsWindow(page: Page, viewer: Locator) {
  expect(await boxOf(viewer), "the viewer covers the window").toEqual(await windowBox(page));
  // The bar across the top, the side menu and the bar along the foot are behind it.
  const uncovered = await viewer.evaluate((el) =>
    [
      [8, 8],
      [window.innerWidth / 2, 6],
      [8, window.innerHeight / 2],
      [window.innerWidth / 2, window.innerHeight - 4],
    ].filter(([x, y]) => !el.contains(document.elementFromPoint(x, y))),
  );
  expect(uncovered, "nothing of the page shows over the viewer").toEqual([]);
}

for (const size of SIZES) {
  test(`a photo opened far down the Program report fills the window at ${size.width}`, async ({
    page,
  }) => {
    test.setTimeout(60_000);
    const photo = await openReportPhotos(page, size);
    const scrolled = await boxOf(photo);
    await photo.click();

    const viewer = viewerOf(page);
    const large = largePhoto(viewer);
    await expect(large).toBeVisible();
    await expect
      .poll(() => large.evaluate((img: HTMLImageElement) => img.naturalWidth))
      .toBeGreaterThan(0);
    await expectInWindow(page, large, "the large photo");
    await expectViewerFillsWindow(page, viewer);
    await expectInWindow(page, viewer.getByRole("button", { name: "Close" }), "Close");
    await expectInWindow(page, viewer.getByRole("button", { name: "Next photo" }), "Next photo");
    await expectInWindow(page, viewer.getByRole("button", { name: "Photo 1", exact: true }), "Photo 1");

    await viewer.getByRole("button", { name: "Next photo" }).click();
    await expect(viewer.getByText(`2 / ${COUNT}`)).toBeVisible();
    await page.keyboard.press("ArrowRight");
    await expect(viewer.getByText(`3 / ${COUNT}`)).toBeVisible();
    await viewer.getByRole("button", { name: "Previous photo" }).click();
    await expect(viewer.getByText(`2 / ${COUNT}`)).toBeVisible();
    await viewer.getByRole("button", { name: "Photo 4", exact: true }).click();
    await expect(viewer.getByText(`4 / ${COUNT}`)).toBeVisible();
    await expect(large).toHaveAttribute("src", /viewer-4/);
    await expectInWindow(page, large, "the fourth photo");

    await page.keyboard.press("Escape");
    await expect(viewer).toHaveCount(0);
    expect(await boxOf(photo), "the page is where it was").toEqual(scrolled);
    await photo.click();
    await viewer.getByRole("button", { name: "Close" }).click();
    await expect(viewer).toHaveCount(0);
  });

  test(`a slow photo and a failed one say so inside the window at ${size.width}`, async ({
    page,
  }) => {
    test.setTimeout(60_000);
    let arrive = () => {};
    const arrived = new Promise<void>((done) => (arrive = done));
    let broken = true;
    // Six and seven are past the ones the report shows, so nothing has them yet.
    const photo = await openReportPhotos(page, size, async (n) => {
      if (n === "6") await arrived;
      return !(n === "7" && broken);
    });
    await photo.click();
    const viewer = viewerOf(page);
    await expect(largePhoto(viewer)).toBeVisible();

    await viewer.getByRole("button", { name: "Photo 6", exact: true }).click();
    const loading = viewer.getByRole("status").filter({ hasText: "Loading photo" });
    await expect(loading).toBeVisible();
    await expectInWindow(page, loading, "Loading photo");
    await expectInWindow(page, viewer.getByRole("button", { name: "Close" }), "Close");
    arrive();
    await expect(loading).toHaveCount(0);
    await expectInWindow(page, largePhoto(viewer), "the photo that was slow");

    await viewer.getByRole("button", { name: "Photo 7", exact: true }).click();
    const failed = viewer.locator("figure").getByText("Photo couldn't load");
    await expect(failed).toBeVisible({ timeout: 20_000 });
    expect((await boxOf(failed)).top).toBeGreaterThanOrEqual(0);
    expect((await boxOf(failed)).bottom).toBeLessThanOrEqual(size.height);
    const retry = viewer.locator("figure").getByRole("button", { name: "Retry" });
    await expectInWindow(page, retry, "Retry");
    broken = false;
    await retry.click();
    await expect(failed).toHaveCount(0);
    await expectInWindow(page, largePhoto(viewer), "the photo after Retry");
  });

  test(`every photo of the report, and one opened from there, at ${size.width}`, async ({
    page,
  }) => {
    test.setTimeout(60_000);
    const photo = await openReportPhotos(page, size);
    const showAll = page.getByRole("button", { name: `Show all ${COUNT} photos` }).first();
    await showAll.scrollIntoViewIfNeeded();
    const scrolled = await boxOf(photo);
    await showAll.click();

    const gallery = page.getByRole("dialog", { name: /gallery$/ });
    await expect(gallery).toBeVisible();
    await expectViewerFillsWindow(page, gallery);
    const closeGallery = gallery.getByRole("button", { name: "Close photo gallery" });
    await expectInWindow(page, closeGallery, "Close photo gallery");

    await gallery.getByRole("button", { name: /^Open photo 2:/ }).click();
    const viewer = viewerOf(page);
    await expect(viewer.getByText(`2 / ${COUNT}`)).toBeVisible();
    await expect(largePhoto(viewer)).toBeVisible();
    await expectViewerFillsWindow(page, viewer);
    await page.keyboard.press("Escape");
    await expect(viewer).toHaveCount(0);
    await expect(gallery, "Escape closes the photo, not the gallery").toBeVisible();

    await gallery.getByRole("button", { name: /^Open photo 2:/ }).click();
    await viewer.getByRole("button", { name: "Close" }).click();
    await expect(viewer).toHaveCount(0);
    await expect(gallery, "Close closes the photo, not the gallery").toBeVisible();
    await closeGallery.click();
    await expect(gallery).toHaveCount(0);
    expect(await boxOf(photo), "the page is where it was").toEqual(scrolled);
  });

  test(`the tracker's selection bar and decline box sit in the window at ${size.width}`, async ({
    page,
  }) => {
    await signIn(page, size);
    await page.goto("/requests/list", { waitUntil: "domcontentloaded" });
    const row = page.getByRole("checkbox", { name: /^Select (?!all)/ }).first();
    await expect(row).toBeVisible();
    await expect
      .poll(() =>
        row.evaluate((el) => {
          const fade = el.closest(".spark-fade-in");
          return fade ? fade.getAnimations().every((a) => a.playState === "finished") : false;
        }),
      )
      .toBe(true);
    // The sample has four rows; a real tracker runs to hundreds.
    await row.evaluate((el) => {
      const rest = document.createElement("div");
      rest.style.height = "3000px";
      el.closest(".spark-fade-in")!.append(rest);
    });
    await row.check();

    const bar = page.locator(".spark-floating-bulk-bar");
    await expect(bar).toBeVisible();
    await expect
      .poll(() => bar.evaluate((el) => el.getAnimations().every((a) => a.playState === "finished")))
      .toBe(true);
    await expectInWindow(page, bar.locator(".spark-floating-bulk-pill"), "the selection bar");
    for (const button of await bar.getByRole("button").all()) {
      await expectInWindow(page, button, (await button.innerText()) || "Clear selection");
    }
    await bar.getByRole("button", { name: "Clear selection" }).click();
    await expect(bar).toHaveCount(0);

    await page.getByRole("button", { name: /^Decline/ }).filter({ visible: true }).first().click();
    const decline = page.getByRole("button", { name: "Decline request" });
    await expect(decline).toBeVisible();
    await expectInWindow(page, decline, "Decline request");
    await expectInWindow(page, page.getByRole("button", { name: "Keep pending" }), "Keep pending");
  });

  test(`a recap's video can be closed at ${size.width}`, async ({ page }) => {
    await signIn(page, size);
    await servePhotos(page);
    await page.route("**/graphql", async (route) => {
      if (!(route.request().postData() ?? "").includes("CustomRecapsQueryDetailsQuery")) {
        await route.fallback();
        return;
      }
      await route.fulfill({ json: { data: { customRecap: recapWithAVideo } } });
    });
    await page.goto(`/recap/view-custom/${recapWithAVideo.uuid}`, {
      waitUntil: "domcontentloaded",
    });
    await page.getByRole("tab", { name: /^Photos/ }).click();
    await page.getByTitle("viewer-clip.mp4").first().click();

    const player = page.getByRole("dialog", { name: "viewer-clip.mp4" });
    await expect(player).toBeVisible();
    await expectViewerFillsWindow(page, player);
    const close = player.getByRole("button", { name: "Close" });
    await expectInWindow(page, close, "Close");
    if (size.width >= 768) await expectShortcutsToWait(page, player);
    await close.click();
    await expect(player).toHaveCount(0);
  });
}

test("the keyboard stays in the viewer and goes back to the photo it came from", async ({
  page,
}) => {
  test.setTimeout(60_000);
  const photo = await openReportPhotos(page, SIZES[0]);
  await photo.focus();
  await page.keyboard.press("Enter");
  const viewer = viewerOf(page);
  await expect(largePhoto(viewer)).toBeVisible();
  const inside = () => viewer.evaluate((el) => el.contains(document.activeElement));
  expect(await inside(), "opening moves the keyboard in").toBe(true);
  for (let i = 0; i < COUNT + 6; i++) {
    await page.keyboard.press("Tab");
    expect(await inside(), `Tab ${i + 1}`).toBe(true);
  }
  await page.keyboard.press("Shift+Tab");
  expect(await inside(), "Shift and Tab").toBe(true);
  await page.keyboard.press("Escape");
  await expect(viewer).toHaveCount(0);
  await expect(photo).toBeFocused();
});

/** Shortcuts that act on the page, or open something of their own. */
const PAGE_SHORTCUTS = ["Meta+k", "Control+k", "Meta+j", "/", "["] as const;

/** Presses every page shortcut and expects nothing but the open layers to be there. */
async function expectShortcutsToWait(page: Page, top: Locator) {
  const before = await page.getByRole("dialog").count();
  for (const key of PAGE_SHORTCUTS) {
    await page.keyboard.press(key);
    // Long enough for the search box, which loads when it is first asked for.
    await page.waitForTimeout(400);
    expect(await page.getByRole("dialog").count(), `${key} opens nothing behind`).toBe(before);
    expect(
      await page.evaluate(() => document.activeElement?.matches("main input, main textarea")),
      `${key} leaves the page's own fields alone`,
    ).toBe(false);
  }
  await expect(page.locator(".spark-sidebar")).not.toHaveClass(/is-collapsed/);
  await expect(top).toBeVisible();
}

test("the page's shortcuts wait until the photo and the gallery are closed", async ({ page }) => {
  test.setTimeout(60_000);
  const photo = await openReportPhotos(page, SIZES[0]);
  await photo.click();
  const viewer = viewerOf(page);
  await expect(largePhoto(viewer)).toBeVisible();
  await expectShortcutsToWait(page, viewer);
  await page.keyboard.press("Escape");
  await expect(viewer).toHaveCount(0);

  await page.getByRole("button", { name: `Show all ${COUNT} photos` }).first().click();
  const gallery = page.getByRole("dialog", { name: /gallery$/ });
  await expect(gallery).toBeVisible();
  await expectShortcutsToWait(page, gallery);
  await page.keyboard.press("Escape");
  await expect(gallery).toHaveCount(0);

  await page.keyboard.press("Meta+k");
  await expect(
    page.getByRole("dialog", { name: "Command palette" }),
    "and work again afterwards",
  ).toBeVisible();
});

test("keys that scroll leave the page behind the photo where it was", async ({ page }) => {
  test.setTimeout(60_000);
  const photo = await openReportPhotos(page, SIZES[1]);
  const scrolled = await boxOf(photo);
  await photo.click();
  const viewer = viewerOf(page);
  await expect(largePhoto(viewer)).toBeVisible();
  for (const key of ["Space", "PageDown", "PageUp", "ArrowDown", "End", "Home"]) {
    await page.keyboard.press(key);
    await page.waitForTimeout(250);
    expect(await boxOf(photo), key).toEqual(scrolled);
  }
  await expect(viewer).toBeVisible();
});

test("a photo opened from a deck shown full screen is on the screen", async ({ page }) => {
  await page.setViewportSize(SIZES[0]);
  await servePhotos(page);
  await page.route("**/api/public/pitch/**", (route) =>
    route.fulfill({
      json: {
        ok: true,
        title: "Holiday tastings",
        brandName: "Corner Beverage",
        brand: { name: "Corner Beverage" },
        createdAt: "2026-12-10T00:00:00Z",
        periodStart: "2026-11-01",
        periodEnd: "2026-12-01",
        kpis: { activations: 12, consumersSampled: 900, unitsSold: 200 },
        topStoreWins: [],
        retailerBreakdown: [],
        photos: Array.from({ length: COUNT }, (_, i) => ({
          url: `https://storage.googleapis.com/spark-e2e-assets/field/viewer-${i + 1}.jpg`,
          caption: `Tasting table ${i + 1}`,
          store: `Corner Market ${i + 1}`,
          market: "Austin",
          category: "Setup",
          eventDate: `2026-12-0${i + 1}`,
        })),
      },
    }),
  );
  await page.goto("/pitch/viewer-deck", { waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "Present", exact: true }).click();
  await expect
    .poll(() => page.evaluate(() => Boolean(document.fullscreenElement)))
    .toBe(true);

  const photo = page.locator(":fullscreen button:has(img)").filter({ visible: true }).first();
  await expect(async () => {
    if (!(await photo.isVisible())) await page.keyboard.press("ArrowRight");
    await expect(photo).toBeVisible({ timeout: 500 });
  }).toPass({ timeout: 15_000 });
  await photo.click();

  // The deck is a dialog with a count of its own.
  const viewer = page.getByRole("dialog", { name: /^Tasting table/ });
  await expect(largePhoto(viewer)).toBeVisible();
  await expectViewerFillsWindow(page, viewer);
  await expectInWindow(page, largePhoto(viewer), "the large photo");
  await expectInWindow(page, viewer.getByRole("button", { name: "Close" }), "Close");
  await viewer.getByRole("button", { name: "Next photo" }).click();
  await expect(viewer.getByText(`2 / ${COUNT}`)).toBeVisible();

  // Leaving full screen with the photo open keeps it open, and it still works.
  await page.evaluate(() => document.exitFullscreen());
  await expect.poll(() => page.evaluate(() => document.fullscreenElement)).toBe(null);
  // The deck gives its spacing back a moment later; the photo must not move with it.
  await expect(page.getByRole("button", { name: "Present", exact: true })).toBeAttached();
  await expectViewerFillsWindow(page, viewer);
  await page.keyboard.press("ArrowRight");
  await expect(viewer.getByText(`3 / ${COUNT}`)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(viewer).toHaveCount(0);
});

test("the selection bar stays centred on the page when the side menu is folded", async ({
  page,
}) => {
  await signIn(page, SIZES[0]);
  await page.goto("/requests/list", { waitUntil: "domcontentloaded" });
  await page.getByRole("checkbox", { name: /^Select (?!all)/ }).first().check();
  const bar = page.locator(".spark-floating-bulk-bar");
  await expect(bar).toBeVisible();
  const offCentre = () =>
    page.evaluate(() => {
      const middle = (selector: string) => {
        const r = document.querySelector(selector)!.getBoundingClientRect();
        return (r.left + r.right) / 2;
      };
      return Math.abs(middle(".spark-floating-bulk-pill") - middle(".spark-main-scroll"));
    });
  await expect.poll(offCentre).toBeLessThan(12);
  await page.locator(".spark-sidebar").getByRole("button", { name: /^Collapse/ }).click();
  await expect(page.locator(".spark-sidebar")).toHaveClass(/is-collapsed/);
  // The menu slides, so wait until the page beside it has its full width.
  await expect
    .poll(() => page.locator(".spark-main-scroll").evaluate((el) => el.getBoundingClientRect().left))
    .toBeLessThan(90);
  expect(await offCentre()).toBeLessThan(12);
});

test("the box that asks before declining an event dims the whole window", async ({ page }) => {
  await signIn(page, SIZES[0]);
  await page.goto("/events/list", { waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "Decline event" }).first().click();
  const scrim = page.locator(".spark-overlay-scrim");
  await expect(scrim).toBeVisible();
  expect(await boxOf(scrim)).toEqual(await windowBox(page));
});
