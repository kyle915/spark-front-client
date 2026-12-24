import { expect, test, type Page } from "@playwright/test";
import { openStory } from "./fixtures/dashboardStory";
import { FAILED_PHOTO, fieldPhotos, PHONE_PHOTOS, type FieldPhoto } from "./fixtures/fieldPhotos";

/** Sixteen demos with three photos each: more than the row holds. */
const MANY = fieldPhotos(16);
const failing = (photo: FieldPhoto): FieldPhoto => ({
  ...photo,
  url: photo.url.replace(/[\w-]+\.jpg$/, `${PHONE_PHOTOS[FAILED_PHOTO]}.jpg`),
});

const row = (page: Page) => page.getByRole("region", { name: "Recent photos" });
const cards = (page: Page) => row(page).getByRole("button", { name: /^Enlarge photo:/ });
const seeAll = (page: Page) => row(page).getByRole("link", { name: /^See all/ });
const back = (page: Page) => row(page).getByRole("button", { name: "Previous photos" });
const on = (page: Page) => row(page).getByRole("button", { name: "Next photos" });
const section = (page: Page) => page.locator("#report-photos");
/** The viewer says which photo it shows, out of how many. */
const viewer = (page: Page) => page.getByRole("dialog");

const chartTop = (page: Page) =>
  page
    .getByRole("heading", { name: "Consumers sampled per week" })
    .evaluate((el) => el.getBoundingClientRect().top);

for (const persona of ["client-single", "admin-multi"] as const) {
  test(`${persona}: one card per demo, newest first, and "See all" agrees with the Photos section`, async ({
    page,
  }) => {
    const asked = await openStory(page, persona, { photos: MANY });
    await expect(cards(page)).toHaveCount(11);
    await expect(page.getByText("Recent photos")).toHaveCount(1);
    await expect(cards(page).nth(0)).toHaveAccessibleName(
      "Enlarge photo: Whole Foods #104, Austin, TX · Dec 21, 2026",
    );
    await expect(cards(page).nth(1)).toHaveAccessibleName(/^Enlarge photo: Harris Teeter .*Dec 20, 2026$/);
    await expect(cards(page).nth(10)).toHaveAccessibleName(/Dec 11, 2026$/);

    // The number is every photo in these dates, and the section it leads to says the same.
    await expect(seeAll(page)).toHaveText("See all 48 photos");
    await expect(section(page).getByRole("tab", { name: /^All photos\s*48$/ })).toBeVisible();
    await expect(section(page).getByRole("tab", { name: /^Best photos\s*16$/ })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await seeAll(page).click();
    await expect(section(page).getByRole("tab", { name: /^All photos\s*48$/ })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(section(page).getByRole("button", { name: "Show all 48 photos" })).toBeVisible();
    // It lands with its heading just under the bar that stays on screen.
    await expect
      .poll(async () => {
        const bar = await page.getByTestId("dashboard-control-row").boundingBox();
        const top = (await section(page).boundingBox())!.y;
        return top - (bar!.y + bar!.height);
      })
      .toBeLessThan(60);
    await expect(section(page).getByRole("heading", { name: "Photos" })).toBeInViewport();
    // The row and the section share one answer.
    expect(asked.filter((op) => op === "TenantPhotoGalleryQuery")).toHaveLength(1);
  });
}

test("a card opens the viewer at its own photo, and closing it goes back to the card", async ({
  page,
}) => {
  await openStory(page, "client-single", { photos: MANY });
  await cards(page).nth(2).click();
  await expect(viewer(page).getByRole("img", { name: /Publix #412/ }).first()).toBeVisible();
  await expect(viewer(page).getByText(/3\s*(?:\/|of)\s*11/)).toBeVisible();
  await page.keyboard.press("ArrowRight");
  await expect(viewer(page).getByText(/4\s*(?:\/|of)\s*11/)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(viewer(page)).toHaveCount(0);
  await expect(cards(page).nth(2)).toBeFocused();
});

test("the keyboard reaches every card and opens one", async ({ page }) => {
  await openStory(page, "client-single", { photos: MANY });
  await cards(page).first().focus();
  await page.keyboard.press("ArrowRight");
  await expect(cards(page).nth(1)).toBeFocused();
  await page.keyboard.press("ArrowLeft");
  await expect(cards(page).nth(0)).toBeFocused();
  await page.keyboard.press("End");
  await expect(seeAll(page)).toBeFocused();
  await expect(seeAll(page)).toBeInViewport({ ratio: 0.95 });
  await page.keyboard.press("Home");
  await expect(cards(page).nth(0)).toBeFocused();
  await expect(cards(page).nth(0)).toBeInViewport({ ratio: 0.95 });

  // Tab goes from the photo to its own menu, and on to the next photo.
  await page.keyboard.press("Tab");
  await expect(row(page).getByRole("button", { name: "Photo actions for Whole Foods #104" }).first()).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(cards(page).nth(1)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(viewer(page).getByText(/2\s*(?:\/|of)\s*11/)).toBeVisible();
});

test("the buttons move the row and stop at both ends", async ({ page }) => {
  await openStory(page, "client-single", { photos: MANY });
  await expect(back(page)).toBeDisabled();
  await expect(on(page)).toBeEnabled();
  for (const button of [back(page), on(page)]) {
    const box = await button.boundingBox();
    expect(Math.min(box!.width, box!.height)).toBeGreaterThanOrEqual(44);
  }
  await on(page).click();
  await expect(back(page)).toBeEnabled();
  await expect(cards(page).nth(0)).not.toBeInViewport();
  for (let i = 0; i < 8 && (await on(page).isEnabled()); i += 1) {
    await on(page).click();
    await page.waitForTimeout(100);
  }
  await expect(on(page)).toBeDisabled();
  await expect(on(page)).toBeFocused();
  await expect(seeAll(page)).toBeInViewport({ ratio: 0.95 });
});

for (const [count, width] of [
  [1, 390],
  [2, 390],
  [1, 1440],
  [2, 1440],
  [3, 1440],
]) {
  test(`${count} of ${count} photos: all in view, no buttons and no See all (${width})`, async ({
    page,
  }) => {
    await openStory(page, "client-single", { photos: fieldPhotos(count, 1), width });
    await expect(cards(page)).toHaveCount(count);
    await cards(page).last().scrollIntoViewIfNeeded();
    for (const card of await cards(page).all()) await expect(card).toBeInViewport({ ratio: 0.99 });
    await expect(seeAll(page)).toHaveCount(0);
    await expect(back(page)).toHaveCount(0);
    await expect(on(page)).toHaveCount(0);
  });
}

test("a card says the city, or the state where the recap has no address", async ({ page }) => {
  await openStory(page, "client-single", { photos: MANY });
  await expect(cards(page).nth(0)).toContainText("Austin, TX");
  await expect(cards(page).nth(3)).toHaveAccessibleName("Enlarge photo: Sprouts #218, CO · Dec 18, 2026");
  // The last card has its city as well as the first.
  await expect(cards(page).nth(10)).toHaveAccessibleName(/, Austin, TX · Dec 11, 2026$/);
});

test("in place of a photo that does not load stands the demo's next one, or the next demo", async ({
  page,
}) => {
  await openStory(page, "client-single", { photos: MANY });
  const fourth = cards(page).nth(FAILED_PHOTO);
  await fourth.scrollIntoViewIfNeeded();
  await expect(fourth).toHaveAccessibleName(/^Enlarge photo: Sprouts #218/);
  await expect.poll(() => fourth.locator("img").evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  await expect(page.getByText("Photo unavailable")).toHaveCount(0);

  // With one photo per demo there is nothing to stand in, so the demos after it move up.
  await openStory(page, "client-single", { photos: fieldPhotos(6, 1) });
  await expect(cards(page)).toHaveCount(5);
  await expect(cards(page).nth(FAILED_PHOTO)).toHaveAccessibleName(/^Enlarge photo: Kroger #31/);
  await section(page).scrollIntoViewIfNeeded();
  await expect(section(page).getByRole("button", { name: /^Enlarge photo:/ })).toHaveCount(5);
  await expect(page.getByText("Photo unavailable")).toHaveCount(0);
});

test("when no photo loads there is one plain line and no empty boxes", async ({ page }) => {
  await openStory(page, "client-single", { photos: fieldPhotos(4, 2).map(failing) });
  await expect(row(page)).toHaveText("The demo photos from these dates did not load.");
  await section(page).scrollIntoViewIfNeeded();
  await expect(section(page)).toContainText("The photos from these dates did not load.");
  await expect(page.locator(".spark-photo-frame")).toHaveCount(0);
  await expect(page.getByText("Photo unavailable")).toHaveCount(0);
});

test("a receipt, a screenshot or a blurry photo is not the first a client sees", async ({ page }) => {
  // The newest demo has nothing but a marked photo.
  const marked = MANY.filter((photo) => photo.recapUuid !== "rc-0" || photo.isPick).map((photo) =>
    photo.recapUuid === "rc-0" ? { ...photo, leadLast: true } : photo,
  );
  await openStory(page, "client-single", { photos: marked });
  await expect(cards(page)).toHaveCount(11);
  await expect(cards(page).first()).toHaveAccessibleName(/^Enlarge photo: Harris Teeter/);
  // There are enough others, so it is left out.
  await expect(row(page).getByRole("button", { name: /Dec 21, 2026$/ })).toHaveCount(0);

  // With few others it is there, and last.
  await openStory(page, "client-single", {
    photos: fieldPhotos(3, 1).map((photo, i) => ({ ...photo, leadLast: i === 0 })),
  });
  await expect(cards(page)).toHaveCount(3);
  await expect(cards(page).last()).toHaveAccessibleName(/^Enlarge photo: Whole Foods #104/);
});

for (const [width, across, first] of [
  [390, 2, 6],
  [768, 3, 6],
  [1024, 4, 12],
  [1440, 6, 12],
]) {
  test(`${width} wide: the Photos section has ${across} in a row and shows ${first} first`, async ({ page }) => {
    await openStory(page, "client-single", { photos: MANY, width });
    await seeAll(page).click();
    const shown = section(page).locator(".spark-photo-frame:visible");
    await expect(shown).toHaveCount(first);
    const tops = await shown.evaluateAll((all) => all.map((el) => Math.round(el.getBoundingClientRect().top)));
    expect(tops.filter((top) => top === tops[0])).toHaveLength(across);
  });
}

test("dates with no photos get one quiet line", async ({ page }) => {
  await openStory(page, "client-single", { photos: [] });
  await expect(row(page)).toHaveText("No photos from approved recaps in these dates yet.");
  await expect(section(page)).toContainText("No photos from approved recaps in these dates yet.");
  await expect(page.getByRole("heading", { name: "Recent photos" })).toHaveCount(0);
});

test("a card's menu holds the other actions, and a view-only login cannot pin or share", async ({
  page,
}) => {
  await openStory(page, "client-single", { photos: MANY });
  const items = page.getByRole("menuitem");
  const open = async () => {
    await cards(page).first().hover();
    await row(page).getByRole("button", { name: /^Photo actions/ }).first().click();
  };
  await open();
  await expect(items).toHaveText(["Quick look", "Open recap", "Copy card", "Pin", "Share"]);
  await expect(items.first()).toBeFocused();
  await expect(page.getByRole("menuitem", { name: "Open recap" })).toHaveAttribute(
    "href",
    "/recap/view-custom/rc-0",
  );
  await page.keyboard.press("Escape");
  await expect(items).toHaveCount(0);
  await expect(row(page).getByRole("button", { name: /^Photo actions/ }).first()).toBeFocused();
  await open();
  await page.getByRole("menuitem", { name: "Quick look" }).click();
  await expect(page.getByRole("dialog")).toContainText("Whole Foods #104");

  await openStory(page, "client-single", { photos: MANY, viewOnly: true });
  await expect(cards(page)).toHaveCount(11);
  await open();
  await expect(items).toHaveText(["Quick look", "Open recap", "Copy card"]);
});

// Beside the figures there is room for a slightly larger card than in a full-width row.
for (const [width, least, most] of [
  [390, 140, 190],
  [768, 140, 190],
  [1440, 195, 210],
]) {
  test(`${width} wide: equal upright cards, the next one half in view, and no sideways page`, async ({
    page,
  }) => {
    await openStory(page, "client-single", { photos: MANY, width });
    await expect(cards(page)).toHaveCount(11);
    const seen = await row(page)
      .locator("ul")
      .evaluate((list) => {
        const edge = list.getBoundingClientRect().right;
        const boxes = [...list.querySelectorAll(".spark-photo-frame")].map((el) =>
          el.getBoundingClientRect(),
        );
        return {
          widths: new Set(boxes.map((box) => Math.round(box.width))).size,
          heights: new Set(boxes.map((box) => Math.round(box.height))).size,
          width: boxes[0].width,
          shape: boxes[0].width / boxes[0].height,
          cut: boxes.some((box) => box.left < edge - 8 && box.right > edge + 8),
        };
      });
    expect(seen.widths).toBe(1);
    expect(seen.heights).toBe(1);
    expect(seen.width).toBeGreaterThan(least);
    expect(seen.width).toBeLessThan(most);
    expect(seen.shape).toBeCloseTo(3 / 4, 1);
    expect(seen.cut).toBe(true);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
    ).toBeLessThanOrEqual(0);

    // Every picture in the Photos section is the same size too: none leads.
    // On a phone the section is not on the page until it is asked for.
    await seeAll(page).click();
    await expect(section(page).getByRole("button", { name: /^Show all/ })).toBeVisible();
    await expect(section(page)).toBeInViewport();
    const sizes = await section(page)
      .locator(".spark-photo-frame")
      .evaluateAll((els) => [
        ...new Set(
          els
            .map((el) => el.getBoundingClientRect())
            .filter((box) => box.width > 0)
            .map((box) => `${Math.round(box.width)}x${Math.round(box.height)}`),
        ),
      ]);
    expect(sizes).toHaveLength(1);
  });
}

test("on a wide screen the photos stand beside the headline figure, on others under the figures", async ({
  page,
}) => {
  await openStory(page, "client-single", { photos: MANY });
  await expect(cards(page)).toHaveCount(11);
  const place = async () => {
    const figures = (await page.locator(".spark-stage-tiles").boundingBox())!;
    const photos = (await row(page).boundingBox())!;
    return {
      beside: photos.x >= figures.x + figures.width && photos.y < figures.y + figures.height / 2,
      under: photos.y >= figures.y + figures.height,
    };
  };
  expect(await place()).toEqual({ beside: true, under: false });
  const level = async (selector: string) => (await page.locator(selector).first().boundingBox())!.y;
  const apart = async () =>
    Math.abs((await level(".spark-photo-frame")) - (await level(".spark-stage-tiles")));
  expect(await apart()).toBeLessThanOrEqual(3);
  // Also where the dates above the figures take a second line.
  await page.setViewportSize({ width: 1200, height: 900 });
  await expect.poll(place).toEqual({ beside: true, under: false });
  await expect.poll(apart).toBeLessThanOrEqual(3);
  await page.setViewportSize({ width: 1024, height: 900 });
  await expect.poll(place).toEqual({ beside: false, under: true });
});

for (const width of [390, 768, 1024, 1200, 1440]) {
  test(`${width} wide: a long store name keeps its store number`, async ({ page }) => {
    await openStory(page, "client-single", { photos: MANY, width });
    const number = await cards(page)
      .nth(1)
      .locator(".spark-photo-store")
      .evaluate((el) => {
        const text = el.querySelector("span")!.lastChild as Text;
        const range = document.createRange();
        range.setStart(text, text.data.indexOf("#88"));
        range.setEnd(text, text.data.indexOf("#88") + 3);
        return range.getBoundingClientRect().bottom <= el.getBoundingClientRect().bottom + 1;
      });
    expect(number).toBe(true);
  });
}

test("a photo that turns out not to load says so in the open viewer, and the row drops it after", async ({
  page,
}) => {
  const late = "https://storage.googleapis.com/spark-e2e-late/first.jpg";
  let give = () => {};
  const wait = new Promise<void>((done) => (give = done));
  await page.route(/spark-e2e-late/, async (route) => {
    await wait;
    await route.fulfill({ status: 403 });
  });
  const photos = fieldPhotos(3, 1).map((photo, i) => (i === 0 ? { ...photo, url: late } : photo));
  await openStory(page, "client-single", { photos });
  await expect(cards(page)).toHaveCount(3);
  await cards(page).first().click();
  await expect(viewer(page)).toContainText("Loading photo");
  give();
  await expect(viewer(page)).toContainText("Photo couldn't load", { timeout: 15_000 });
  await expect(viewer(page).getByRole("button", { name: "Retry" })).toBeVisible();
  await expect(viewer(page)).toContainText("1 / 3");
  await viewer(page).getByRole("button", { name: "Next photo" }).click();
  await expect(viewer(page)).toContainText("2 / 3");
  await page.keyboard.press("Escape");
  await expect(viewer(page)).toHaveCount(0);
  await expect(cards(page)).toHaveCount(2);
});

test("on a short phone screen the line under the photo stands clear of the small pictures", async ({ page }) => {
  // A very tall photo from a store with a very long name.
  const tall = { ...fieldPhotos(6, 1)[5], store: "Harris Teeter Neighborhood Food & Pharmacy #88 — SouthPark, Charlotte Mecklenburg Commons North" };
  await openStory(page, "client-single", { photos: [tall, ...fieldPhotos(3, 1)], width: 390, height: 664 });
  await row(page).getByRole("button", { name: /^Enlarge photo:.*Mecklenburg/ }).click();
  const picture = viewer(page).locator("figure img");
  await expect.poll(() => picture.evaluate((img: HTMLImageElement) => img.naturalHeight)).toBeGreaterThan(0);
  const line = (await viewer(page).getByText(/^\d \/ \d/).boundingBox())!;
  const strip = (await viewer(page).getByRole("button", { name: "Photo 1", exact: true }).boundingBox())!;
  expect(line.y + line.height).toBeLessThanOrEqual(strip.y);
  expect((await picture.boundingBox())!.y).toBeGreaterThanOrEqual(56);
  expect(strip.y + strip.height).toBeLessThanOrEqual(664);
});

for (const width of [390, 1440]) {
  test(`${width} wide: the viewer is plain and dark, and every button is on the page`, async ({ page }) => {
    await openStory(page, "client-single", { photos: MANY, width });
    await cards(page).nth(1).click();
    const picture = viewer(page).locator("figure img");
    await expect.poll(() => picture.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
    const look = await viewer(page).evaluate((el) => {
      const style = getComputedStyle(el);
      return { blur: style.backdropFilter, page: style.backgroundColor };
    });
    expect(look).toEqual({ blur: "none", page: "rgb(11, 13, 14)" });
    for (const name of ["Close", "Previous photo", "Next photo"]) {
      const button = viewer(page).getByRole("button", { name, exact: true });
      expect(await button.evaluate((el) => getComputedStyle(el).borderRadius)).toBe("4px");
      const box = (await button.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(width);
    }
    if (width === 390) expect((await picture.boundingBox())!.width).toBeGreaterThan(380);
  });
}

for (const width of [390, 1440]) {
  test(`${width} wide: nothing below moves when the photos arrive`, async ({ page }) => {
    let release = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    await openStory(page, "client-single", {
      photos: MANY,
      width,
      answer: async (op, data) => {
        if (op === "TenantPhotoGalleryQuery") await held;
        return data;
      },
    });
    await expect(row(page).locator("[data-still-loading]")).toBeVisible();
    await page.waitForTimeout(1500);
    const before = await chartTop(page);
    release();
    await expect(cards(page)).toHaveCount(11);
    expect(Math.abs((await chartTop(page)) - before)).toBeLessThanOrEqual(1);
  });
}

test("with more photos than one answer holds, the section says how many it shows", async ({
  page,
}) => {
  await openStory(page, "client-single", { photos: fieldPhotos(40), photoTotal: 340 });
  await expect(seeAll(page)).toHaveText("See all 340 photos");
  await seeAll(page).click();
  await expect(section(page).getByRole("tab", { name: /^All photos\s*340$/ })).toBeVisible();
  await expect(section(page).getByRole("button", { name: "Show 120 photos" })).toBeVisible();
  await expect(section(page)).toContainText("340 photos in these dates.");
  await expect(section(page).getByRole("link", { name: /Photos page/ })).toHaveAttribute(
    "href",
    "/photos",
  );
});
