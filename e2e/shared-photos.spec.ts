import { expect, test, type Page } from "@playwright/test";
import { serveFieldPhotos } from "./fixtures/fieldPhotos";

/** The pages behind a shared link, opened without a login. All of it is made up. */
const NAMES = ["upright-table", "dark-aisle", "wide-table", "does-not-load", "washed-out", "very-tall", "crooked-endcap", "blurred-shelf", "cold-case"];
const url = (name: string, i: number) =>
  `https://storage.googleapis.com/spark-e2e-assets/field-${i}/${name}.jpg`;

async function openShared(page: Page, path: "report" | "r", width: number, names = NAMES) {
  await page.setViewportSize({ width, height: 900 });
  await serveFieldPhotos(page);
  const answer = (json: object) => ({ headers: { "access-control-allow-origin": "*" }, json });
  await page.route(/api\/public\/report\//, (route) =>
    route.fulfill(
      answer({
        brand: null,
        report: {
          requestId: "1",
          brandName: "Spark Demo Beverage",
          title: "Holiday sampling",
          dateRange: "Dec 1 to Dec 20, 2026",
          generatedAt: "2026-12-22T12:00:00Z",
          kpis: { totalEvents: 4, totalRecaps: 4, consumersSampled: 320, unitsSold: 90, samplesDistributed: 410 },
          events: [],
          ambassadors: [],
          highlights: [],
          rebates: null,
          photos: names.map((name, i) => ({ url: url(name, i), caption: `Store ${1 + (i % 3)} · Photo ${i + 1}` })),
        },
      }),
    ),
  );
  await page.route(/api\/public\/recap\//, (route) =>
    route.fulfill(
      answer({
        recap: {
          kind: "custom",
          name: "Whole Foods #104",
          date: "2026-12-21",
          retailer: "Whole Foods #104",
          venue: null,
          address: "100 Example St, Austin, TX 78701",
          city: "Austin",
          state: "TX",
          approved: true,
          ambassadorName: null,
          templateName: null,
          brand: { name: "Spark Demo Beverage" },
          kpis: [{ label: "Consumers sampled", value: 64 }],
          samples: [],
          fields: [],
          comments: [],
          photos: names.map((name, i) => ({ url: url(name, i), name: `Photo ${i + 1}` })),
        },
      }),
    ),
  );
  await page.goto(`/${path}/made-up`, { waitUntil: "domcontentloaded" });
}

const sizes = (all: Element[]) => [
  ...new Set(
    all
      .map((el) => el.getBoundingClientRect())
      .filter((box) => box.width > 0)
      .map((box) => `${Math.round(box.width)}x${Math.round(box.height)}`),
  ),
];

for (const [width, across, widest] of [
  [1440, 6, 200],
  [390, 2, 190],
]) {
  test(`a shared report opens its photos with an even row, not one large picture (${width})`, async ({ page }) => {
    await openShared(page, "report", width);
    const frames = page.locator("#campaign-report-photos .spark-photo-frame:visible");
    await frames.first().scrollIntoViewIfNeeded();
    // Nine, less the one that does not load.
    await expect(frames).toHaveCount(width === 390 ? 6 : 8);
    expect(await frames.evaluateAll(sizes)).toHaveLength(1);
    const boxes = await frames.evaluateAll((all) => all.map((el) => el.getBoundingClientRect().toJSON() as DOMRect));
    expect(boxes.filter((box) => box.top === boxes[0].top)).toHaveLength(across);
    expect(boxes[0].width).toBeLessThan(widest);
    await expect(page.getByText("Photo unavailable")).toHaveCount(0);
  });

  test(`no photo leads on a shared recap, and one that does not load is left out (${width})`, async ({ page }) => {
    await openShared(page, "r", width);
    const photos = page.locator("main button:has(img[src*='field-'])");
    await expect(page.getByText("1 photo did not load.")).toBeVisible({ timeout: 20_000 });
    await expect(photos).toHaveCount(8);
    expect(await photos.evaluateAll(sizes)).toHaveLength(1);
    await expect(page.getByText("Photo unavailable")).toHaveCount(0);

    await page.route(/does-not-load/, (route) =>
      route.fulfill({ path: "e2e/fixtures/field-photos/cold-case.jpg", contentType: "image/jpeg" }),
    );
    await page.getByRole("button", { name: "Retry" }).click();
    await expect(photos).toHaveCount(9);
  });
}
