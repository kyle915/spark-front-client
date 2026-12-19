import { expect, test } from "@playwright/test";
import {
  TENANT_A,
  installMockGraphql,
  seedSparkSession,
} from "./fixtures/mockGraphql";
import { auditPage, formatViolationsReport } from "./helpers/auditPage";

test.describe("M3c Client Experience (R7–R11)", () => {
  test("client sidebar hides multi-agency links, pins + New Request, shows Brand Kit, redirects #approvals, and renders Pacing Bar & Happening Today", async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));

    await page.setViewportSize({ width: 1440, height: 900 });
    await seedSparkSession(page, {
      appearance: "light",
      authenticated: true,
      persona: "client-single",
    });
    await installMockGraphql(page, { persona: "client-single" });

    // R7: Legacy #approvals hash deep-link redirects to /my-approvals
    await page.goto("/client-dashboard#approvals", {
      waitUntil: "domcontentloaded",
    });
    await expect(page).toHaveURL(/\/my-approvals/);

    // Navigate to Client Home
    await page.goto("/client-dashboard", { waitUntil: "domcontentloaded" });
    await expect(page.getByText("Home").first()).toBeVisible({
      timeout: 20_000,
    });

    // R7 + R11 Sidebar assertions
    const sidebar = page.locator("aside[aria-label='Main navigation']");
    await expect(sidebar.getByRole("link", { name: "Create Request" })).toBeVisible();
    await expect(sidebar.getByRole("link", { name: "Brand Kit" })).toBeVisible();
    await expect(
      sidebar.getByRole("link", { name: "Workspace & Agencies" }),
    ).toHaveCount(0);
    await expect(
      sidebar.getByRole("link", { name: "Provider Imports" }),
    ).toHaveCount(0);
    await expect(
      sidebar.getByRole("link", { name: "Finance Queue" }),
    ).toHaveCount(0);

    // Tab consolidation: Overview (merged with Performance) & Program Report only
    const tablist = page.getByRole("tablist", { name: "Dashboard views" });
    await expect(tablist.getByRole("tab", { name: "Overview" })).toBeVisible();
    await expect(tablist.getByRole("tab", { name: "Program Report" })).toBeVisible();
    await expect(tablist.getByRole("tab", { name: "Performance" })).toHaveCount(0);
    await expect(tablist.getByRole("tab", { name: /Approvals/i })).toHaveCount(0);
    await expect(tablist.getByRole("tab", { name: /Account map/i })).toHaveCount(0);

    // R8 Program Pacing Bar
    const pacingSection = page.getByRole("region", {
      name: "Program commitment pacing",
    });
    await expect(pacingSection).toBeVisible();
    await expect(pacingSection.getByText(/85%\+ committed/i)).toBeVisible();
    await expect(
      pacingSection.getByRole("link", { name: /Book remaining 8/i }),
    ).toHaveAttribute("href", "/account-map?planWave=1&count=8");

    // R9 Happening Today banner + privacy-safe slide-over
    const liveBanner = page.getByTestId("happening-today-banner");
    await expect(liveBanner).toBeVisible();
    await expect(liveBanner).toContainText("2 activations today across 2 states");
    await expect(liveBanner).toContainText("1 live on floor");
    await expect(liveBanner).toContainText("1 starting soon");

    const homeReport = await auditPage(page, {
      route: "/client-dashboard",
      mode: "light",
      viewport: "desktop",
    });
    expect(homeReport.contrastViolations, formatViolationsReport(homeReport)).toEqual([]);
    expect(homeReport.horizontalOverflowPx).toBeLessThanOrEqual(1);

    // Open slide-over sheet
    await liveBanner.click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByText("Store feed (2)")).toBeVisible();
    await expect(dialog.getByText("Whole Foods #104")).toBeVisible();
    await expect(dialog.getByText("On floor since 10:58 AM")).toBeVisible();
    await expect(dialog.getByText("Today's live field map")).toBeVisible();

    expect(pageErrors).toEqual([]);
  });

  test("R8 Book remaining Z waits for delayed AccountList + StoreSignals and prefills specifically OOS + onList doors", async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));

    await page.setViewportSize({ width: 1440, height: 900 });
    await seedSparkSession(page, {
      appearance: "dark",
      authenticated: true,
      persona: "client-single",
    });
    await installMockGraphql(page, {
      persona: "client-single",
      operationDelayMs: {
        AccountListQuery: 180,
        AccountMapStoreSignalsQuery: 260,
        MyPreferencesQuery: 120,
      },
    });

    await page.goto("/account-map?planWave=1&count=2", {
      waitUntil: "domcontentloaded",
    });
    const banner = page.getByTestId("plan-wave-banner");
    await expect(banner).toBeVisible({ timeout: 20_000 });
    await expect(banner).toContainText("Pre-loaded 2 recommended doors toward your 2 remaining demos");

    const island = page.getByRole("region", {
      name: "Selected stores wave builder",
    });
    await expect(island).toBeVisible();
    await expect(island).toContainText("2 stores");

    // Must pick specifically the sampled OOS door (last pin) + AccountList onList door,
    // NOT arbitrary never_visited off-list pins (Publix #412 / H-E-B Mueller).
    await expect(
      page.getByRole("checkbox", { name: "Select Whole Foods OOS FL" }),
    ).toBeChecked();
    await expect(
      page.getByRole("checkbox", { name: "Select Whole Foods OnList FL" }),
    ).toBeChecked();
    await expect(
      page.getByRole("checkbox", { name: "Select Publix #412" }),
    ).not.toBeChecked();
    await expect(
      page.getByRole("checkbox", { name: "Select H-E-B Mueller" }),
    ).not.toBeChecked();

    // URL params stripped cleanly only after async selection completes
    await expect(page).toHaveURL(/\/account-map$/);

    const mapReport = await auditPage(page, {
      route: "/account-map?planWave=1&count=2",
      mode: "dark",
      viewport: "desktop",
    });
    expect(mapReport.contrastViolations, formatViolationsReport(mapReport)).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test("R8 + R10 Book remaining Z waits for cold server My Territory hydration and scopes wave doors to pinned territory", async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));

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
          [TENANT_A.uuid]: {
            states: ["TX"],
            chains: [],
            mode: "territory",
          },
        },
      },
      operationDelayMs: {
        MyPreferencesQuery: 240,
        AccountListQuery: 120,
        AccountMapStoreSignalsQuery: 160,
      },
    });

    await page.goto("/account-map?planWave=1&count=2", {
      waitUntil: "domcontentloaded",
    });
    const banner = page.getByTestId("plan-wave-banner");
    await expect(banner).toBeVisible({ timeout: 20_000 });
    await expect(banner).toContainText(
      "Pre-loaded 2 recommended doors toward your 2 remaining demos",
    );

    await expect(page.getByTestId("territory-active-badge")).toContainText(
      "My Territory · TX",
    );

    // Only TX doors should be visible and selected; FL OOS / OnList doors must be scoped out
    await expect(
      page.getByRole("checkbox", { name: "Select H-E-B Mueller" }),
    ).toBeChecked();
    await expect(
      page.getByRole("checkbox", { name: "Select Whole Foods #104" }),
    ).toBeChecked();
    await expect(
      page.getByRole("checkbox", { name: "Select Whole Foods OOS FL" }),
    ).toHaveCount(0);
    await expect(
      page.getByRole("checkbox", { name: "Select Whole Foods OnList FL" }),
    ).toHaveCount(0);

    await expect(page).toHaveURL(/\/account-map$/);
    expect(pageErrors).toEqual([]);
  });
});
