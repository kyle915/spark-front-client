import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test, type Page } from "@playwright/test";
import {
  seedSparkSession,
  type MockPersona,
} from "./fixtures/mockGraphql";
import {
  installSprintR2Mocks,
  type SprintR2MockController,
  type SprintR2MockOptions,
} from "./fixtures/sprintR2Mocks";

const THIS_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = existsSync(path.resolve(process.cwd(), "firebase.json"))
  ? process.cwd()
  : path.resolve(THIS_DIR, "..");

// Valid 1x1 transparent PNG bytes (accepted by Chromium <img> decoder and canvas drawImage)
const SAMPLE_IMAGE_BYTES = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

function isIgnorableConsoleError(text: string): boolean {
  return (
    /net::ERR_/i.test(text) ||
    /Failed to load resource/i.test(text) ||
    /cdn\.|googleapis\.com|gstatic\.com|maps\.google/i.test(text) ||
    /ResizeObserver loop/i.test(text) ||
    /Download the React DevTools/i.test(text)
  );
}

function attachCrashGuards(page: Page): {
  pageErrors: string[];
  consoleErrors: string[];
} {
  const pageErrors: string[] = [];
  const consoleErrors: string[] = [];
  page.on("pageerror", (err) => {
    pageErrors.push(err.message);
  });
  page.on("console", (msg) => {
    if (msg.type() === "error") {
      const text = msg.text();
      if (!isIgnorableConsoleError(text)) {
        consoleErrors.push(text);
      }
    }
  });
  return { pageErrors, consoleErrors };
}

function assertNoCrashes(guards: {
  pageErrors: string[];
  consoleErrors: string[];
}): void {
  expect(guards.pageErrors, "Uncaught pageerrors").toEqual([]);
  expect(guards.consoleErrors, "Console errors").toEqual([]);
}

async function assertNoHorizontalOverflow(page: Page): Promise<void> {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(1);
}

async function openR6Route(
  page: Page,
  opts: {
    path: string;
    readyText: string | RegExp;
    mode?: "light" | "dark";
    persona?: MockPersona;
    width?: number;
    height?: number;
    mocks?: SprintR2MockOptions;
  },
): Promise<SprintR2MockController> {
  const persona = opts.persona ?? "client-single";
  const mode = opts.mode ?? "light";
  await page.setViewportSize({
    width: opts.width ?? 1440,
    height: opts.height ?? 900,
  });
  await seedSparkSession(page, {
    appearance: mode,
    authenticated: true,
    persona,
  });
  const controller = await installSprintR2Mocks(page, {
    persona,
    ...(opts.mocks ?? {}),
  });

  await page.goto(opts.path, { waitUntil: "domcontentloaded" });
  await expect(
    page.getByText(opts.readyText).filter({ visible: true }).first(),
  ).toBeVisible({
    timeout: 20_000,
  });
  return controller;
}

/* ───────────────────────── F17: R6a Relay APQ ──────────────────── */

test.describe("F17: R6a Relay Automatic Persisted Queries (APQ)", () => {
  test("hash-only APQ miss returns PersistedQueryNotFound, retries 1x with query, and replays from cache", async ({
    page,
  }) => {
    const guards = attachCrashGuards(page);
    const controller = await openR6Route(page, {
      path: "/brand-kit",
      readyText: "Live field talking points",
      persona: "client-single",
    });

    // Cold load must have registered BrandKitQuery via:
    // 1) hash-only probe -> missReturned: true
    // 2) automatic 1x retry -> hadQuery: true
    const missEntries = controller.apqLog.filter((e) => e.missReturned);
    const regEntries = controller.apqLog.filter(
      (e) => e.hadQuery && Boolean(e.hash),
    );
    expect(missEntries.length).toBeGreaterThanOrEqual(1);
    const brandKitReg = regEntries.find(
      (e) => e.operationName === "BrandKitQuery",
    );
    expect(brandKitReg).toBeDefined();

    const logIndexBeforeReload = controller.apqLog.length;

    // Reloading on the same mocked server (same persistedQueries cache) must
    // resolve BrandKitQuery hash-only requests from cache WITHOUT a PersistedQueryNotFound miss.
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(page.getByText("Live field talking points")).toBeVisible({
      timeout: 20_000,
    });

    const postReloadBrandKit = controller.apqLog
      .slice(logIndexBeforeReload)
      .filter((e) => e.hash === brandKitReg?.hash);
    expect(postReloadBrandKit.some((e) => e.hit)).toBe(true);
    expect(postReloadBrandKit.some((e) => e.missReturned)).toBe(false);

    assertNoCrashes(guards);
  });
});

/* ───────────────────────── F18: R6b WebP & /api/public/img/thumb ─ */

test.describe("F18: R6b WebP thumbnails & /api/public/img/thumb Edge CDN fallback", () => {
  test("renders direct WebP thumb and falls back cleanly to /api/public/img/thumb when GCS thumb 404s", async ({
    page,
  }) => {
    const guards = attachCrashGuards(page);
    const requestedUrls: string[] = [];

    await page.setViewportSize({ width: 1440, height: 900 });
    await seedSparkSession(page, {
      appearance: "light",
      authenticated: true,
      persona: "client-single",
    });
    await installSprintR2Mocks(page, {
      persona: "client-single",
      fieldProofMode: "populated",
    });

    // Register GCS & /api/public/img/thumb routes AFTER installSprintR2Mocks
    // so LIFO overrides mockGraphql's external 204 stub.
    await page.route("https://storage.googleapis.com/**", async (route) => {
      const url = route.request().url();
      requestedUrls.push(url);
      if (url.includes("wfm-104") && url.endsWith(".webp")) {
        await route.fulfill({
          status: 200,
          contentType: "image/webp",
          headers: { "access-control-allow-origin": "*" },
          body: SAMPLE_IMAGE_BYTES,
        });
        return;
      }
      if (url.includes("/thumbs/")) {
        await route.fulfill({ status: 404, body: "" });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: "image/png",
        headers: { "access-control-allow-origin": "*" },
        body: SAMPLE_IMAGE_BYTES,
      });
    });

    await page.route("**/api/public/img/thumb**", async (route) => {
      requestedUrls.push(route.request().url());
      await route.fulfill({
        status: 200,
        contentType: "image/webp",
        headers: {
          "cache-control":
            "public, max-age=31536000, s-maxage=31536000, immutable",
          "access-control-allow-origin": "*",
        },
        body: SAMPLE_IMAGE_BYTES,
      });
    });

    await page.goto("/client-dashboard", { waitUntil: "domcontentloaded" });
    await expect(page.getByText("Recent field proof")).toBeVisible({
      timeout: 20_000,
    });

    const strip = page.getByRole("region", { name: "Recent field proof" });
    await expect(strip).toBeVisible();
    const imgs = strip.locator("img");
    await expect(imgs).toHaveCount(2);

    await expect
      .poll(async () =>
        imgs.evaluateAll((els) =>
          els.every(
            (img) =>
              (img as HTMLImageElement).complete &&
              (img as HTMLImageElement).naturalWidth > 0,
          ),
        ),
      )
      .toBe(true);

    expect(
      requestedUrls.some((u) => u.includes("/thumbs/w800/") && u.endsWith(".webp")),
    ).toBe(true);
    expect(
      requestedUrls.some((u) => u.includes("/api/public/img/thumb?path=")),
    ).toBe(true);

    assertNoCrashes(guards);
  });
});

/* ───────────────────────── F19: R7 ClientNav & Consolidation ────── */

test.describe("F19: R7 Client sidebar declutter, + New Request CTA & tab consolidation", () => {
  test("client sidebar hides multi-agency links, supports rail collapse & mobile drawer, and redirects legacy hashes", async ({
    page,
  }) => {
    const guards = attachCrashGuards(page);
    await openR6Route(page, {
      path: "/client-dashboard#map",
      readyText: "Account Map",
      persona: "client-single",
    });
    await expect(page).toHaveURL(/\/account-map/);

    await page.goto("/client-dashboard#approvals", {
      waitUntil: "domcontentloaded",
    });
    await expect(page).toHaveURL(/\/my-approvals/);

    await page.goto("/client-dashboard", { waitUntil: "domcontentloaded" });
    await expect(page.getByText("Home").first()).toBeVisible({
      timeout: 20_000,
    });

    const sidebar = page.locator("aside[aria-label='Main navigation']");
    await expect(
      sidebar.getByRole("link", { name: "New Request" }),
    ).toBeVisible();
    await expect(
      sidebar.getByRole("link", { name: "Workspace & Agencies" }),
    ).toHaveCount(0);
    await expect(
      sidebar.getByRole("link", { name: "Provider Imports" }),
    ).toHaveCount(0);
    await expect(
      sidebar.getByRole("link", { name: "Finance Queue" }),
    ).toHaveCount(0);

    // Collapse desktop rail -> New Request keeps accessible label/title
    const collapseBtn = sidebar.getByRole("button", {
      name: /Collapse sidebar/i,
    });
    await collapseBtn.click();
    const requestDemosCta = sidebar.getByRole("link", {
      name: "New Request",
    });
    await expect(requestDemosCta).toHaveAttribute("title", "New Request");
    await sidebar.getByRole("button", { name: /Expand sidebar/i }).click();

    // Dashboard tabs only contain Overview (merged with Performance) & Program Report
    const tablist = page.getByRole("tablist", { name: "Dashboard views" });
    await expect(tablist.getByRole("tab", { name: "Overview" })).toBeVisible();
    await expect(
      tablist.getByRole("tab", { name: "Program Report" }),
    ).toBeVisible();
    await expect(
      tablist.getByRole("tab", { name: "Performance" }),
    ).toHaveCount(0);
    await expect(tablist.getByRole("tab", { name: /Approvals/i })).toHaveCount(
      0,
    );
    await expect(
      tablist.getByRole("tab", { name: /Account map/i }),
    ).toHaveCount(0);

    await assertNoHorizontalOverflow(page);

    // Mobile 390x844 drawer: tap + New Request navigates & closes drawer
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole("button", { name: "Open menu" }).click();
    const mobileRequestCta = sidebar.getByRole("link", {
      name: "New Request",
    });
    await expect(mobileRequestCta).toBeVisible();
    await mobileRequestCta.click();
    await expect(page).toHaveURL(/\/requests\/create/);
    await assertNoHorizontalOverflow(page);

    // Admin mode retains multi-agency links (inside Workspace sidebar section)
    await openR6Route(page, {
      path: "/requests/list",
      readyText: "Master tracker",
      persona: "admin-multi",
    });
    await sidebar.getByRole("button", { name: "Workspace", exact: true }).click();
    await expect(
      sidebar.getByRole("link", { name: "Workspace & Agencies" }),
    ).toBeVisible();
    await expect(
      sidebar.getByRole("link", { name: "Provider CSV Imports" }),
    ).toBeVisible();
    await expect(
      sidebar.getByRole("link", { name: "Finance Queue" }),
    ).toBeVisible();

    assertNoCrashes(guards);
  });
});

/* ───────────────────────── F20: R8 Program Pacing Bar ──────────── */

test.describe("F20: R8 Program commitment pacing bar & boundaries", () => {
  test("renders active pacing bar, 84% vs 85% milestone boundary, fully-committed & no-plan states", async ({
    page,
  }) => {
    const guards = attachCrashGuards(page);

    // 1. Active (>= 85%)
    await openR6Route(page, {
      path: "/client-dashboard",
      readyText: "Home",
      persona: "client-single",
      mocks: { pacingMode: "active" },
    });
    const activeSection = page.getByRole("region", {
      name: "Program commitment pacing",
    });
    await expect(activeSection).toBeVisible();
    await expect(activeSection).toContainText("85%+ committed");
    await expect(
      activeSection.getByRole("link", { name: /Book remaining 8/i }),
    ).toHaveAttribute("href", "/account-map?planWave=1&count=8");

    // 2. Boundary 84% -> hides 85%+ milestone badge, still shows Book remaining 16
    await openR6Route(page, {
      path: "/client-dashboard",
      readyText: "Home",
      persona: "client-single",
      mocks: { pacingMode: "boundary-84" },
    });
    await expect(activeSection).toBeVisible();
    await expect(activeSection).not.toContainText("85%+ committed");
    await expect(
      activeSection.getByRole("link", { name: /Book remaining 16/i }),
    ).toHaveAttribute("href", "/account-map?planWave=1&count=16");

    // 3. Fully committed (remaining === 0) -> hides Book remaining CTA, shows Fully committed
    await openR6Route(page, {
      path: "/client-dashboard",
      readyText: "Home",
      persona: "client-single",
      mocks: { pacingMode: "fully-committed" },
    });
    await expect(activeSection).toContainText("Fully committed");
    await expect(
      activeSection.getByRole("link", { name: /Book remaining/i }),
    ).toHaveCount(0);

    // 4. No active plan (target === 0) -> setup prompt without fake numbers & Dismiss works
    await openR6Route(page, {
      path: "/client-dashboard",
      readyText: "Home",
      persona: "client-single",
      mocks: { pacingMode: "no-plan" },
    });
    const promptSection = page.getByRole("region", {
      name: "Program pacing target",
    });
    await expect(promptSection).toBeVisible();
    await expect(promptSection).toContainText(
      "Set a wave or quarterly demo target to track pacing.",
    );
    await promptSection
      .getByRole("button", { name: "Dismiss target prompt" })
      .click();
    await expect(promptSection).toHaveCount(0);

    assertNoCrashes(guards);
  });
});

/* ───────────────────────── F21: R9 Happening Today ─────────────── */

test.describe("F21: R9 Happening Today live banner, map/feed & strict BA privacy", () => {
  test("renders live buckets + slide-over map/feed with zero BA PII and suppresses banner when totalToday === 0", async ({
    page,
  }) => {
    const guards = attachCrashGuards(page);

    // 1. All 3 status buckets + canary BA PII in backend response
    await openR6Route(page, {
      path: "/client-dashboard",
      readyText: "Home",
      persona: "client-single",
      mocks: { liveMode: "all-buckets" },
    });
    const banner = page.getByTestId("happening-today-banner");
    await expect(banner).toBeVisible();
    await expect(banner).toContainText("3 activations today across 3 states");
    await expect(banner).toContainText("1 live on floor");
    await expect(banner).toContainText("1 starting soon");
    await expect(banner).toContainText("1 wrapped");

    await banner.click();
    const sheet = page.getByRole("dialog");
    await expect(sheet).toBeVisible();
    await expect(sheet).toContainText("Store feed (3)");
    await expect(sheet).toContainText("On floor since 10:58 AM");
    await expect(sheet).toContainText("Starting at 2:00 PM");
    await expect(sheet).toContainText("Wrapped · Recap ready");
    await expect(sheet).toContainText("Today's live field map");
    await expect(page.locator(".leaflet-container")).toHaveCount(0);

    // Canary BA PII must NEVER reach the client DOM
    const domText = await page.locator("body").innerText();
    expect(domText).not.toContain("CANARY_BA_ALICIA_GOMEZ");
    expect(domText).not.toContain("555-019-9988");
    expect(domText).not.toContain("canary.ba@sparkdemo.example");
    expect(domText).not.toContain("$42.50/hr");

    await page.keyboard.press("Escape");
    await expect(sheet).toBeHidden();

    // 2. Quiet day (totalToday === 0): zero-noise suppression
    await openR6Route(page, {
      path: "/client-dashboard",
      readyText: "Home",
      persona: "client-single",
      mocks: { liveMode: "quiet" },
    });
    await expect(page.getByTestId("happening-today-banner")).toHaveCount(0);

    assertNoCrashes(guards);
  });
});

/* ───────────────────────── F22: R10 Territory Scoping ──────────── */

test.describe("F22: R10 Client My Territory pinning, persistence & cross-surface scoping", () => {
  test("pins FL & GA, scopes Home/Approvals/Upcoming/Photos/Account Map/Scorecard, persists reload & snaps back on All National", async ({
    page,
  }) => {
    const guards = attachCrashGuards(page);
    await openR6Route(page, {
      path: "/client-dashboard",
      readyText: "Home",
      persona: "client-single",
      mocks: { fieldProofMode: "populated", accountMapMode: "e42" },
    });

    // Pin FL, GA via SparkTopbar TerritoryControl
    const pinBtn = page.getByTestId("territory-pin-trigger");
    await expect(pinBtn).toBeVisible();
    await pinBtn.click();

    const stateGroup = page.getByRole("group", { name: "Select US states" });
    await stateGroup.getByRole("button", { name: "FL" }).click();
    await stateGroup.getByRole("button", { name: "GA" }).click();
    await page.getByRole("button", { name: "Save territory" }).click();

    await expect(page.getByTestId("territory-mode-territory")).toContainText(
      "My Territory · FL, GA",
    );
    await expect(page.getByTestId("territory-active-badge")).toContainText(
      "My Territory · FL, GA",
    );

    // Cross-surface checks while My Territory · FL, GA is active:
    // 1) /photos uses PhotoLibraryQuery and scopes to FL (excludes TX Whole Foods #104)
    await page.goto("/photos", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("territory-active-badge")).toContainText(
      "My Territory · FL, GA",
    );
    await expect(page.getByText("Publix #412")).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText("Whole Foods #104")).toHaveCount(0);

    // 2) /account-map scopes out TX pins and keeps FL pin
    await page.goto("/account-map", { waitUntil: "domcontentloaded" });
    await expect(
      page.locator("li p", { hasText: "Publix #412" }).first(),
    ).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.locator("li p", { hasText: "Whole Foods #104" })).toHaveCount(0);

    // 3) /upcoming renders scoped badge cleanly
    await page.goto("/upcoming", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("territory-active-badge")).toBeVisible({
      timeout: 15_000,
    });

    // 4) Reload preserves persisted territory, then All National snaps back
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("territory-mode-territory")).toBeVisible({
      timeout: 15_000,
    });
    await page.getByTestId("territory-mode-national").click();
    await expect(page.getByTestId("territory-active-badge")).toHaveCount(0);

    await page.goto("/photos", { waitUntil: "domcontentloaded" });
    await expect(page.getByText("Whole Foods #104").first()).toBeVisible({
      timeout: 15_000,
    });

    assertNoCrashes(guards);
  });
});

/* ───────────────────────── F23: R11 Brand Kit Hub & Review ─────── */

test.describe("F23: R11 Brand Kit proposal workflow & admin-only review queue", () => {
  test("client proposes Brand Kit update without overwriting live kit; admin can decline or approve & publish", async ({
    page,
  }) => {
    const guards = attachCrashGuards(page);

    // 1. Client proposes an update -> Pending Ignite review, no admin queue, live MSRP unchanged
    await openR6Route(page, {
      path: "/brand-kit",
      readyText: "Live field talking points",
      persona: "client-single",
    });

    await expect(page.getByText("$4.99")).toBeVisible();
    await expect(
      page.getByRole("region", { name: "Pending Brand Kit reviews" }),
    ).toHaveCount(0);

    await page.getByRole("button", { name: "Propose kit update" }).click();
    const sheet = page.getByRole("dialog", {
      name: /Propose Brand Kit update/i,
    });
    await expect(sheet).toBeVisible();
    await sheet.locator("#brand-kit-msrp").fill("5.49");
    await sheet
      .locator("#brand-kit-talking-points")
      .fill("Zero sugar citrus + electrolytes — highlight chilled endcap.");
    await sheet
      .locator("#brand-kit-summary-note")
      .fill("Updated Q4 MSRP & talking points");
    await sheet
      .getByRole("button", { name: "Submit for Ignite review" })
      .click();

    await expect(sheet).toBeHidden({ timeout: 10_000 });
    await expect(page.getByText("Pending Ignite review").first()).toBeVisible();
    await expect(
      page.getByText("Live ambassador materials remain unchanged until approved."),
    ).toBeVisible();
    await expect(page.getByText("$4.99")).toBeVisible();

    // 2. Admin flow: Decline keeps live MSRP $4.99; Approve & publish updates live MSRP to $5.99
    await openR6Route(page, {
      path: "/brand-kit",
      readyText: "Live field talking points",
      persona: "admin-multi",
    });

    // Submit proposal #1 -> Decline
    await page.getByRole("button", { name: "Propose kit update" }).click();
    await page.locator("#brand-kit-msrp").fill("5.49");
    await page.locator("#brand-kit-summary-note").fill("Proposal to decline");
    await page.getByRole("button", { name: "Submit for Ignite review" }).click();

    const reviewQueue = page.getByRole("region", {
      name: "Pending Brand Kit reviews",
    });
    await expect(reviewQueue).toBeVisible({ timeout: 10_000 });
    await reviewQueue
      .getByLabel("Review note")
      .fill("Hold MSRP change until Jan reset");
    await reviewQueue.getByRole("button", { name: "Decline" }).click();
    await expect(page.getByText("Declined").first()).toBeVisible();
    await expect(page.getByText("$4.99")).toBeVisible();

    // Submit proposal #2 -> Approve & publish to BAs
    await page.getByRole("button", { name: "Propose kit update" }).click();
    await page.locator("#brand-kit-msrp").fill("5.99");
    await page
      .locator("#brand-kit-talking-points")
      .fill("Approved winter seasonal talking points.");
    await page.locator("#brand-kit-summary-note").fill("Approve winter MSRP");
    await page.getByRole("button", { name: "Submit for Ignite review" }).click();

    await expect(reviewQueue).toBeVisible({ timeout: 10_000 });
    await reviewQueue
      .getByRole("button", { name: "Approve & publish to BAs" })
      .click();
    await expect(page.getByText("$5.99")).toBeVisible({ timeout: 10_000 });
    await expect(
      page.getByText("Approved winter seasonal talking points."),
    ).toBeVisible();

    assertNoCrashes(guards);
  });
});

/* ───────────────────────── F24: R12 Flavor / SKU Scorecard ─────── */

test.describe("F24: R12 Flavor / SKU Launch Scorecard, comparison deck, CSV & territory filter", () => {
  test("renders CountReel KPIs, side-by-side comparison, CSV export, territory scope & empty boundary", async ({
    page,
  }) => {
    const guards = attachCrashGuards(page);
    await openR6Route(page, {
      path: "/reports/sku-scorecard",
      readyText: "Flavor & SKU Scorecard",
      persona: "client-single",
      mocks: { scorecardMode: "populated" },
    });

    await expect(
      page.getByRole("heading", { name: "Side-by-side flavor comparison" }),
    ).toBeVisible();
    await expect(page.getByText("Leader").first()).toBeVisible();
    await expect(page.getByText("All SKUs (2)")).toBeVisible();

    // Switch date window -> 6 months
    await page
      .getByRole("group", { name: "Date window" })
      .getByRole("button", { name: "6 months" })
      .click();

    // CSV export triggers real .csv download
    const downloadPromise = page.waitForEvent("download", { timeout: 5_000 });
    await page.getByRole("button", { name: "Export CSV" }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/^sku-scorecard-.*\.csv$/);
    const stream = await download.createReadStream();
    if (!stream) throw new Error("Expected CSV stream");
    const chunks: Buffer[] = [];
    for await (const chunk of stream) {
      chunks.push(
        Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array),
      );
    }
    const csvText = Buffer.concat(chunks).toString("utf8");
    expect(csvText).toContain("Citrus Spark 12oz");
    expect(csvText).toContain("Berry Reserve 12oz");

    // Territory scoping to FL (which has 0 TX/CO recaps) shows clean empty state
    await page.getByTestId("territory-pin-trigger").click();
    await page
      .getByRole("group", { name: "Select US states" })
      .getByRole("button", { name: "FL" })
      .click();
    await page.getByRole("button", { name: "Save territory" }).click();

    await expect(
      page.getByText("No SKU-level counts in this window"),
    ).toBeVisible({ timeout: 10_000 });
    await expect(page.getByRole("button", { name: "Export CSV" })).toBeDisabled();

    // Empty scorecard mode also renders cleanly
    await openR6Route(page, {
      path: "/reports/sku-scorecard",
      readyText: "No SKU-level counts in this window",
      persona: "client-single",
      mocks: { scorecardMode: "empty" },
    });

    assertNoCrashes(guards);
  });
});

/* ───────────────────────── F25: R13 Co-Branded Card Sharing ────── */

test.describe("F25: R13 Co-branded 2x canvas card copy, CORS fallback & PNG download fallback", () => {
  test("copies valid PNG Blob synchronously via ClipboardItem and handles CORS-blocked images", async ({
    page,
  }) => {
    const guards = attachCrashGuards(page);
    await page.addInitScript(() => {
      const writes: Array<{ type: string; size: number }> = [];
      (window as unknown as Record<string, unknown>).__sparkClipboardWrites =
        writes;
      class MockClipboardItem {
        items: Record<string, Blob | Promise<Blob>>;
        constructor(items: Record<string, Blob | Promise<Blob>>) {
          this.items = items;
        }
      }
      Object.defineProperty(window, "ClipboardItem", {
        configurable: true,
        value: MockClipboardItem,
      });
      Object.defineProperty(navigator, "clipboard", {
        configurable: true,
        value: {
          write: async (entries: MockClipboardItem[]) => {
            for (const entry of entries) {
              for (const [type, val] of Object.entries(entry.items)) {
                const blob = await val;
                writes.push({ type, size: blob.size });
              }
            }
          },
          writeText: async () => {},
        },
      });
    });

    // Abort external GCS requests to prove CORS failure never throws SecurityError
    await page.route("https://storage.googleapis.com/**", (route) =>
      route.abort("failed"),
    );

    await openR6Route(page, {
      path: "/client-dashboard",
      readyText: "Home",
      persona: "client-single",
    });

    const copyBtn = page
      .getByRole("button", { name: /Copy card/i })
      .first();
    await expect(copyBtn).toBeVisible();
    await copyBtn.click();

    await expect(
      page.getByText("Co-branded card copied to clipboard."),
    ).toBeVisible({ timeout: 10_000 });
    const writes = await page.evaluate(
      () =>
        (window as unknown as { __sparkClipboardWrites: Array<{ type: string; size: number }> })
          .__sparkClipboardWrites,
    );
    expect(writes.length).toBe(1);
    expect(writes[0].type).toBe("image/png");
    expect(writes[0].size).toBeGreaterThan(500);

    assertNoCrashes(guards);
  });

  test("falls back cleanly to .png download when ClipboardItem/write is denied", async ({
    page,
  }) => {
    const guards = attachCrashGuards(page);
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "clipboard", {
        configurable: true,
        value: {
          write: async () => {
            throw new DOMException("Denied", "NotAllowedError");
          },
          writeText: async () => {},
        },
      });
    });

    await openR6Route(page, {
      path: "/store/e42",
      readyText: "Total Wine Event Store",
      persona: "client-single",
      mocks: { accountMapMode: "e42" },
    });

    const moreActionsBtn = page
      .getByRole("button", { name: "More actions" })
      .first();
    await expect(moreActionsBtn).toBeVisible();
    await moreActionsBtn.click();

    const copyBtn = page
      .getByRole("button", { name: /Copy share card/i })
      .first();
    await expect(copyBtn).toBeVisible();
    const downloadPromise = page.waitForEvent("download", { timeout: 10_000 });
    await copyBtn.click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/-spark-card\.png$/);
    await expect(page.getByText("Saved co-branded PNG card.")).toBeVisible();

    assertNoCrashes(guards);
  });
});

/* ───────────────────────── F27 + F28 + F29: R14–R16 + S17–S19 ──── */

test.describe("F27–F29: R14 LIFO Escape/!saving, R15 US-TZ Calendar Date & R16 e<pk> Account Map", () => {
  test("R14 !saving guard prevents Escape dismissal while quick-edit mutation is in flight, and LegalClickwrap blocks Escape", async ({
    page,
  }) => {
    const guards = attachCrashGuards(page);
    await openR6Route(page, {
      path: "/requests/list",
      readyText: "Master tracker",
      persona: "admin-multi",
      mocks: { trackerMode: "populated", mutationDelayMs: 800 },
    });

    const firstRow = page
      .locator("tbody tr:not(.spark-tracker-group-row)")
      .first();
    await firstRow
      .getByRole("button", { name: /More actions for/i })
      .first()
      .click();
    await page.getByRole("menuitem", { name: "Quick edit" }).click();
    const popover = page
      .locator('[role="dialog"]')
      .filter({ has: page.locator('input[type="date"]') })
      .last();
    await expect(popover).toBeVisible();
    await popover.locator('input[type="date"]').fill("2026-12-14");
    await popover.getByRole("button", { name: "Save" }).click();

    // Mid-save: Escape must NOT dismiss while saving === true
    await expect(
      popover.getByRole("button", { name: "Saving…" }),
    ).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(popover).toBeVisible();

    // Resolves cleanly once mutation finishes
    await expect(popover).toBeHidden({ timeout: 5_000 });

    // LegalClickwrap blocking gate cannot be dismissed by Escape or backdrop click
    await openR6Route(page, {
      path: "/recaps/list?status=approved&range=all",
      readyText: "Terms of Service",
      persona: "admin-multi",
      mocks: { recapMode: "long-store", legalNeedsAcceptance: true },
    });
    const legalGate = page.locator(".legal-gate[role='dialog']");
    await expect(legalGate).toBeVisible();
    await page.keyboard.press("Escape");
    await page.mouse.click(5, 5);
    await expect(legalGate).toBeVisible();

    assertNoCrashes(guards);
  });

  test("R15 calendar-safe Nov 28, 2026 date (America/Los_Angeles) without truncation on desktop, mobile, /my-approvals & Quick Peek", async ({
    browser,
  }) => {
    const context = await browser.newContext({
      timezoneId: "America/Los_Angeles",
    });
    try {
      const page = await context.newPage();
      const guards = attachCrashGuards(page);

      // Desktop 1440x900 /recaps/list
      await openR6Route(page, {
        path: "/recaps/list?status=approved&range=all",
        readyText: /^\+ More/,
        persona: "admin-multi",
        width: 1440,
        height: 900,
        mocks: { recapMode: "long-store" },
      });
      await page.getByRole("button", { name: "Cards view" }).click();

      const dateEl = page.getByTestId("recap-card-event-date").first();
      await expect(dateEl).toBeVisible({ timeout: 20_000 });
      await expect(dateEl).toContainText("Nov 28, 2026");
      await expect(dateEl).not.toContainText("Nov 27, 2026");
      const card = dateEl.locator(
        "xpath=ancestor::*[contains(@class,'spark-card')][1]",
      );
      await expect(card).toContainText(
        "Bottles Beverage Superstore Mount Pleasant",
      );
      await expect(card).toContainText("SC");
      const overflowCheck = await dateEl.evaluate((el) => ({
        scrollWidth: el.scrollWidth,
        clientWidth: el.clientWidth,
      }));
      expect(overflowCheck.scrollWidth).toBeLessThanOrEqual(
        overflowCheck.clientWidth + 1,
      );

      // Mobile 390x844 check
      await page.setViewportSize({ width: 390, height: 844 });
      await expect(dateEl).toContainText("Nov 28, 2026");
      await assertNoHorizontalOverflow(page);

      // RecapQuickPeekSheet shows Nov 28, 2026 cleanly
      await page
        .getByRole("link", {
          name: /Open recap Bottles Beverage Superstore Mount Pleasant Sampling/i,
        })
        .click();
      const peekSheet = page.getByRole("dialog");
      await expect(peekSheet).toBeVisible();
      await expect(peekSheet).toContainText("Nov 28, 2026");
      await page.keyboard.press("Escape");
      await expect(peekSheet).toBeHidden();

      // Client /my-approvals renders Nov 28, 2026 calendar-safely on Recaps tab
      const clientPage = await context.newPage();
      const clientGuards = attachCrashGuards(clientPage);
      await openR6Route(clientPage, {
        path: "/my-approvals",
        readyText: "Awaiting your approval",
        persona: "client-single",
        width: 1440,
        height: 900,
        mocks: { recapMode: "long-store" },
      });
      await clientPage
        .getByRole("main")
        .getByRole("button", { name: "Recaps", exact: true })
        .click();
      await expect(
        clientPage
          .getByText("Bottles Beverage Superstore Mount Pleasant")
          .first(),
      ).toBeVisible({ timeout: 15_000 });
      await expect(clientPage.getByText("Nov 28, 2026").first()).toBeVisible();
      await expect(clientPage.getByText("Nov 27, 2026")).toHaveCount(0);

      assertNoCrashes(clientGuards);
      assertNoCrashes(guards);
    } finally {
      await context.close();
    }
  });

  test("R16 'e42' recap-derived pin renders alongside 's104', refetches on repair, opens /store/e42 & rejects invalid key", async ({
    page,
  }) => {
    const guards = attachCrashGuards(page);
    const controller = await openR6Route(page, {
      path: "/account-map",
      readyText: "Total Wine Event Store",
      persona: "admin-multi",
      mocks: { accountMapMode: "e42", initialRepairCount: 2 },
    });

    await expect
      .poll(() => controller.getRepairCalls(), { timeout: 10_000 })
      .toBeGreaterThanOrEqual(1);
    await expect
      .poll(() => controller.getAccountMapCalls(), { timeout: 10_000 })
      .toBeGreaterThanOrEqual(2);

    await expect(
      page.locator("li p", { hasText: "Whole Foods #104" }).first(),
    ).toBeVisible();

    const storeBtn = page
      .getByRole("button", { name: "Store details" })
      .first();
    await storeBtn.click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText("Total Wine Event Store");
    await dialog.getByRole("link", { name: /Open full page/ }).click();

    await expect(page).toHaveURL(/\/store\/e42$/);
    await expect(
      page.getByRole("heading", { name: "Total Wine Event Store" }),
    ).toBeVisible();
    expect(controller.getStoreProfileKeys()).toContain("e42");

    // Invalid storeKey boundary (/store/x999) is rejected cleanly without crashing
    await page.goto("/store/x999", { waitUntil: "domcontentloaded" });
    await expect(
      page.getByRole("link", { name: /Back to the account map/i }),
    ).toBeVisible({ timeout: 15_000 });

    assertNoCrashes(guards);
  });
});

/* ───────────────────────── Cross-Feature Audit & Mobile Checks ─── */

test.describe("Cross-Feature Workflows & Mobile/Desktop Integrity (S9–S19)", () => {
  test("whatsNew.ts documents R6–R16 & mobile/desktop layouts stay overflow-free across new pages", async ({
    page,
  }) => {
    const whatsNewSrc = readFileSync(
      path.join(REPO_ROOT, "src/layout/whatsNew.ts"),
      "utf8",
    );
    expect(whatsNewSrc).toMatch(/Brand Kit|SKU Scorecard|My Territory|Happening Today|Esc/i);

    const guards = attachCrashGuards(page);
    for (const viewport of [
      { width: 390, height: 844 },
      { width: 1440, height: 900 },
    ]) {
      for (const route of [
        { path: "/client-dashboard", readyText: "Home" },
        { path: "/brand-kit", readyText: "Live field talking points" },
        { path: "/reports/sku-scorecard", readyText: "Flavor & SKU Scorecard" },
        { path: "/account-map", readyText: "Coverage pins" },
      ]) {
        await openR6Route(page, {
          path: route.path,
          readyText: route.readyText,
          persona: "client-single",
          width: viewport.width,
          height: viewport.height,
          mocks: { accountMapMode: "e42", scorecardMode: "populated" },
        });
        await assertNoHorizontalOverflow(page);
      }
    }

    assertNoCrashes(guards);
  });
});
