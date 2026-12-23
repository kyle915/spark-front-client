import { expect, test } from "@playwright/test";
import { installMockGraphql, seedSparkSession } from "./fixtures/mockGraphql";

const ymd = (daysAgo: number) => {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  return d.toLocaleDateString("en-CA");
};

test("the follow-up button makes a 30-day deck with the note and passcode", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await seedSparkSession(page, {
    appearance: "light",
    authenticated: true,
    persona: "client-single",
  });
  await installMockGraphql(page, { persona: "client-single" });
  let asked: Record<string, unknown> | null = null;
  await page.route(/graphql$/, async (route) => {
    const body = route.request().postDataJSON() as {
      query?: string;
      variables?: Record<string, unknown>;
    } | null;
    if (!/createBuyerPitchDeck/.test(body?.query ?? "")) return route.fallback();
    asked = body?.variables ?? {};
    const deck = {
      uuid: "deck-1",
      token: "follow-up-token",
      title: asked.title,
      buyerName: asked.buyerName,
      periodStart: asked.periodStart,
      periodEnd: asked.periodEnd,
      retailerFilter: null,
      marketFilter: null,
      hasPasscode: true,
      revokedAt: null,
      photoCount: 0,
      viewCount: 0,
      lastViewedAt: null,
      createdAt: new Date().toISOString(),
    };
    return route.fulfill({
      json: { data: { createBuyerPitchDeck: { ok: true, error: null, deck } } },
    });
  });

  await page.goto("/", { waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "Build SKU Buyer Pack" }).first().click();
  const sheet = page.getByRole("dialog");
  await sheet.locator("#bpp-note").fill("Thanks for the holiday end cap.");
  await sheet.locator("#bpp-passcode").fill("shelf24");
  await sheet.getByRole("button", { name: "1-Click Post-Wave Follow-Up" }).click();

  await expect(sheet.getByText("Post-Wave Results & Rebook Proposal").first()).toBeVisible();
  expect(asked).toMatchObject({
    deckType: "post_wave_followup",
    introNote: "Thanks for the holiday end cap.",
    passcode: "shelf24",
    periodStart: ymd(30),
    periodEnd: ymd(0),
  });
});
