import { expect, test } from "@playwright/test";
import { addressChanges, openDaily } from "./fixtures/dailyStaff";

for (const persona of ["admin-multi", "client-single"] as const) {
  test(`the account map opens from the menu with its filters clear (${persona})`, async ({
    page,
  }) => {
    await openDaily(page, "/account-map?state=TX&q=greenway", {}, { persona });
    const search = page.getByRole("searchbox", { name: /Search stores by name/ });
    await expect(search).toHaveValue("greenway", { timeout: 20_000 });
    const before = await addressChanges(page);

    await page.locator('a[href="/account-map"]').first().click();
    await expect(search).toHaveValue("");
    await page.waitForTimeout(1500);
    await expect(page).toHaveURL(/\/account-map$/);
    expect((await addressChanges(page)) - before).toBeLessThan(4);

    await page.goBack();
    await expect(search).toHaveValue("greenway");
    await expect(page).toHaveURL(/state=TX/);
    expect((await addressChanges(page)) - before).toBeLessThan(4);
  });
}

test("typing quickly in the account map's search keeps every letter", async ({ page }) => {
  await openDaily(page, "/account-map", {}, { persona: "client-single" });
  const search = page.getByRole("searchbox", { name: /Search stores by name/ });
  await expect(search).toBeVisible({ timeout: 20_000 });
  await search.click();
  await page.keyboard.type("greenway market 12");
  await expect(page).toHaveURL(/q=greenway\+market\+12/);
  await expect(search).toHaveValue("greenway market 12");
});
