import { expect, test } from "@playwright/test";
import { installMockGraphql, seedSparkSession } from "./fixtures/mockGraphql";

test("one date menu runs the whole Admin page", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await seedSparkSession(page, {
    appearance: "light",
    authenticated: true,
    persona: "admin-multi",
  });
  await installMockGraphql(page, { persona: "admin-multi" });

  // A link opens on its own dates, even the first time someone visits.
  await page.goto("/?preset=last_month", { waitUntil: "domcontentloaded" });
  const menu = page.getByRole("combobox", { name: "Overview date horizon" });
  await expect(menu).toHaveValue("last_month", { timeout: 20_000 });
  await expect(page).toHaveURL(/preset=last_month/);
  const stage = page.locator("[data-program-performance-stage]").first();
  await page.locator("#performance").scrollIntoViewIfNeeded();
  const today = new Date();
  const monthName = (back: number) =>
    new Date(today.getFullYear(), today.getMonth() - back, 1).toLocaleDateString("en-US", {
      month: "short",
      year: "numeric",
    });
  await expect(stage).toContainText(`vs ${monthName(2)}`);

  // Whole past periods sit beside the ones still running.
  const quarterStart = new Date(today.getFullYear(), Math.floor(today.getMonth() / 3) * 3 - 3, 1);
  await menu.selectOption({ label: "Last quarter" });
  await expect(page).toHaveURL(/preset=last_quarter/);
  await expect(stage).toContainText(
    `${quarterStart.toLocaleDateString("en-US", { month: "short" })} 1`,
  );
  await menu.selectOption({ label: "Last year" });
  await expect(page).toHaveURL(/preset=last_year/);
  await expect(stage).toContainText(`Dec 31, ${today.getFullYear() - 1}`);

  // A long range is drawn by month.
  await menu.selectOption({ label: "This year" });
  if (today.getMonth() >= 6) {
    await expect(stage).toContainText("Consumers sampled per month");
  }

  const staff = page.locator("#staff-only");
  await staff.scrollIntoViewIfNeeded();
  await expect(staff.getByRole("heading", { name: "What consumers mention" })).toBeVisible({
    timeout: 20_000,
  });
  await expect(staff).toContainText("Always the last six months");
  await expect(staff.getByText("Program KPIs")).toHaveCount(0);
  await expect(staff.getByText("Period comparison")).toHaveCount(0);
  await expect(staff.locator('input[type="date"]')).toHaveCount(0);
});
