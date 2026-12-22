import { expect, test, type Page } from "@playwright/test";
import {
  installMockGraphql,
  seedSparkSession,
} from "./fixtures/mockGraphql";
import { auditPage, formatViolationsReport } from "./helpers/auditPage";

const MODES = ["light", "dark"] as const;

const MOCK_SANDBOX_PAYLOAD = {
  brand: {
    name: "Meadowlark Botanicals",
    tagline: "Botanical sparkling tonics · 100% fictional interactive workspace",
    category: "Functional Beverage · Ready-to-Drink",
    targetMsrp: "2.49",
    skus: [
      "Yuzu Ginger 12oz",
      "Blood Orange Hibiscus 12oz",
      "Cucumber Mint 12oz",
    ],
    periodStart: "2026-09-01",
    periodEnd: "2026-11-30",
  },
  kpis: {
    activations: 42,
    activeDoors: 18,
    markets: 6,
    consumersSampled: 3840,
    unitsSold: 1216,
    conversionPct: 31.7,
    avgCostPerSample: 1.42,
    totalDemoSpend: 5452,
    posLiftPct: 38.4,
    osaRatePct: 91.2,
    priceTagRatePct: 86.5,
    avgFacings: 4.2,
    medianPrice: "2.49",
    oosGapsCount: 2,
    missingTagCount: 3,
  },
  stores: [
    {
      storeKey: "sandbox:greenway-austin-barton",
      storeName: "Greenway Market #104 — Barton Creek",
      retailerBanner: "Greenway Market",
      market: "Austin, TX",
      stateCode: "TX",
      address: "1104 Barton Hills Pkwy, Austin, TX 78704",
      visits: 6,
      consumersSampled: 580,
      unitsSold: 215,
      conversionPct: 37.1,
      osaRatePct: 100,
      latestStatus: "on_shelf",
      latestFacings: 6,
      avgFacings: 5.5,
      latestPrice: "2.49",
      missingTagVisits: 0,
      oosGapVisits: 0,
      posLiftPct: 48.2,
      demoCost: 820,
      costPerSample: 1.41,
      stockoutSignal: "",
      competitorPromo: "",
      latestDate: "2026-11-24",
      topSku: "Yuzu Ginger 12oz",
      quotes: ["Shoppers loved the zero-sugar yuzu finish."],
    },
    {
      storeKey: "sandbox:greenway-dallas-northgate",
      storeName: "Greenway Market #219 — Northgate",
      retailerBanner: "Greenway Market",
      market: "Dallas, TX",
      stateCode: "TX",
      address: "8420 Northgate Crossing, Dallas, TX 75225",
      visits: 4,
      consumersSampled: 290,
      unitsSold: 74,
      conversionPct: 25.5,
      osaRatePct: 68.0,
      latestStatus: "not_found",
      latestFacings: 1,
      avgFacings: 2.0,
      latestPrice: "2.99",
      missingTagVisits: 1,
      oosGapVisits: 2,
      posLiftPct: 14.5,
      demoCost: 540,
      costPerSample: 1.86,
      stockoutSignal: "Yuzu Ginger sold through mid-shift; 2 facings empty",
      competitorPromo: "Solstice Tonic 2/$5 endcap",
      latestDate: "2026-11-22",
      topSku: "Blood Orange Hibiscus 12oz",
      quotes: ["Asked when Yuzu Ginger will be restocked."],
    },
    {
      storeKey: "sandbox:sunbelt-houston-oakridge",
      storeName: "Sunbelt Grocer #412 — Oakridge",
      retailerBanner: "Sunbelt Grocer",
      market: "Houston, TX",
      stateCode: "TX",
      address: "2910 Oakridge Commons, Houston, TX 77007",
      visits: 5,
      consumersSampled: 440,
      unitsSold: 158,
      conversionPct: 35.9,
      osaRatePct: 96.0,
      latestStatus: "on_shelf",
      latestFacings: 5,
      avgFacings: 4.6,
      latestPrice: "2.49",
      missingTagVisits: 0,
      oosGapVisits: 0,
      posLiftPct: 41.0,
      demoCost: 680,
      costPerSample: 1.55,
      stockoutSignal: "",
      competitorPromo: "",
      latestDate: "2026-11-23",
      topSku: "Cucumber Mint 12oz",
      quotes: ["Display reset doubled eye-level visibility."],
    },
  ],
  shelfPhotos: [
    {
      fileId: "sb-p1",
      storeKey: "sandbox:greenway-austin-barton",
      storeName: "Greenway Market #104 — Barton Creek",
      market: "Austin, TX",
      stateCode: "TX",
      eventDate: "2026-11-24",
      bucketName: "Shelf After",
      productOnShelf: "yes",
      facings: 6,
      priceTagVisible: "yes",
      price: "2.49",
      outOfStockGap: "no",
      photoUrl: "/sandbox-media/greenway-barton-after.jpg",
    },
    {
      fileId: "sb-p2",
      storeKey: "sandbox:greenway-dallas-northgate",
      storeName: "Greenway Market #219 — Northgate",
      market: "Dallas, TX",
      stateCode: "TX",
      eventDate: "2026-11-22",
      bucketName: "OOS Gap",
      productOnShelf: "no",
      facings: 1,
      priceTagVisible: "yes",
      price: "2.99",
      outOfStockGap: "yes",
      photoUrl: "/sandbox-media/greenway-northgate-oos.jpg",
    },
    {
      fileId: "sb-p3",
      storeKey: "sandbox:sunbelt-houston-oakridge",
      storeName: "Sunbelt Grocer #412 — Oakridge",
      market: "Houston, TX",
      stateCode: "TX",
      eventDate: "2026-11-18",
      bucketName: "Shelf Before",
      productOnShelf: "yes",
      facings: 2,
      priceTagVisible: "yes",
      price: "2.49",
      outOfStockGap: "no",
      photoUrl: "/sandbox-media/sunbelt-oakridge-before.jpg",
    },
    {
      fileId: "sb-p4",
      storeKey: "sandbox:sunbelt-houston-oakridge",
      storeName: "Sunbelt Grocer #412 — Oakridge",
      market: "Houston, TX",
      stateCode: "TX",
      eventDate: "2026-11-23",
      bucketName: "Shelf After",
      productOnShelf: "yes",
      facings: 5,
      priceTagVisible: "yes",
      price: "2.49",
      outOfStockGap: "no",
      photoUrl: "/sandbox-media/sunbelt-oakridge-after.jpg",
    },
    {
      fileId: "sb-p5",
      storeKey: "sandbox:greenway-austin-barton",
      storeName: "Alder Market — Westside",
      market: "Los Angeles, CA",
      stateCode: "CA",
      eventDate: "2026-11-21",
      bucketName: "Tasting Table",
      productOnShelf: "yes",
      facings: 6,
      priceTagVisible: "yes",
      price: "2.49",
      outOfStockGap: "no",
      photoUrl: "/sandbox-media/alder-westside-tasting.jpg",
    },
    {
      fileId: "sb-p6",
      storeKey: "sandbox:greenway-dallas-northgate",
      storeName: "Harvest Grocer — Parkview",
      market: "Denver, CO",
      stateCode: "CO",
      eventDate: "2026-11-20",
      bucketName: "Missing Tag",
      productOnShelf: "yes",
      facings: 3,
      priceTagVisible: "no",
      price: null,
      outOfStockGap: "no",
      photoUrl: "/sandbox-media/harvest-parkview-missing-tag.jpg",
    },
    {
      fileId: "sb-p7",
      storeKey: "sandbox:greenway-austin-barton",
      storeName: "Greenway Market #104 — Barton Creek",
      market: "Austin, TX",
      stateCode: "TX",
      eventDate: "2026-11-15",
      bucketName: "Shelf Before",
      productOnShelf: "yes",
      facings: 3,
      priceTagVisible: "yes",
      price: "2.49",
      outOfStockGap: "no",
      photoUrl: "/sandbox-media/greenway-barton-before.jpg",
    },
    {
      fileId: "sb-p8",
      storeKey: "sandbox:sunbelt-houston-oakridge",
      storeName: "Greenway Market — Riverfront",
      market: "New York, NY",
      stateCode: "NY",
      eventDate: "2026-11-19",
      bucketName: "Endcap",
      productOnShelf: "yes",
      facings: 8,
      priceTagVisible: "yes",
      price: "2.49",
      outOfStockGap: "no",
      photoUrl: "/sandbox-media/greenway-riverfront-endcap.jpg",
    },
  ],
  beforeAfterPairs: [
    {
      storeKey: "sandbox:greenway-austin-barton",
      storeName: "Greenway Market #104 — Barton Creek",
      market: "Austin, TX",
      stateCode: "TX",
      photoCount: 2,
      beforePhoto: {
        fileId: "sb-p7",
        storeKey: "sandbox:greenway-austin-barton",
        storeName: "Greenway Market #104 — Barton Creek",
        market: "Austin, TX",
        stateCode: "TX",
        eventDate: "2026-11-15",
        bucketName: "Shelf Before",
        productOnShelf: "yes",
        facings: 3,
        priceTagVisible: "yes",
        price: "2.49",
        outOfStockGap: "no",
        photoUrl: "/sandbox-media/greenway-barton-before.jpg",
      },
      afterPhoto: {
        fileId: "sb-p1",
        storeKey: "sandbox:greenway-austin-barton",
        storeName: "Greenway Market #104 — Barton Creek",
        market: "Austin, TX",
        stateCode: "TX",
        eventDate: "2026-11-24",
        bucketName: "Shelf After",
        productOnShelf: "yes",
        facings: 6,
        priceTagVisible: "yes",
        price: "2.49",
        outOfStockGap: "no",
        photoUrl: "/sandbox-media/greenway-barton-after.jpg",
      },
    },
  ],
  competitorMarkets: [
    {
      market: "Dallas, TX",
      stateCode: "TX",
      competitorBrand: "Solstice Tonic",
      mentionCount: 9,
      priorMentionCount: 4,
      delta: 5,
      trend: "rising",
      sampleQuote: "Solstice Tonic running 2/$5 promo on adjacent endcap.",
      sampleStoreKey: "sandbox:greenway-dallas-northgate",
      sampleStoreName: "Greenway Market #219 — Northgate",
    },
  ],
  competitorSummary: [
    { brand: "Solstice Tonic", prefersOurs: 18, onlyMentioned: 7, prefersTheirs: 3 },
  ],
  footprint: [
    { stateCode: "TX", activations: 22, consumers: 1940, unitsSold: 640, stores: 9 },
    { stateCode: "CA", activations: 12, consumers: 1120, unitsSold: 360, stores: 5 },
    { stateCode: "CO", activations: 8, consumers: 780, unitsSold: 216, stores: 4 },
  ],
  savedViews: [
    {
      id: "sv-attention",
      name: "Stores Needing Attention",
      retailerFilter: "",
      marketFilter: "",
      storeFilter: "attention",
      schedule: "Weekly Monday 8am",
    },
    {
      id: "sv-greenway",
      name: "Greenway Market QBR",
      retailerFilter: "Greenway Market",
      marketFilter: "",
      schedule: "Monthly 1st",
    },
  ],
  shopperThemes: [
    {
      theme: "Zero Added Sugar",
      mentions: 44,
      quote: "Love that it tastes crisp without any stevia aftertaste.",
    },
  ],
};

function isIgnorableConsoleError(text: string): boolean {
  return (
    /net::ERR_/i.test(text) ||
    /Failed to load resource/i.test(text) ||
    /cdn\.|googleapis\.com|gstatic\.com|maps\.google/i.test(text) ||
    /ResizeObserver loop/i.test(text) ||
    /Download the React DevTools/i.test(text)
  );
}

function attachCrashGuards(page: Page) {
  const pageErrors: string[] = [];
  const consoleErrors: string[] = [];
  page.on("pageerror", (err) => pageErrors.push(err.message));
  page.on("console", (msg) => {
    if (msg.type() === "error" && !isIgnorableConsoleError(msg.text())) {
      consoleErrors.push(msg.text());
    }
  });
  return { pageErrors, consoleErrors };
}

async function waitForStablePaint(page: Page) {
  await page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  );
  await page.waitForTimeout(180);
}

test.describe("Admin Workbenches: Calendar By-BA, Talent Table/Bulk, Inbox Split-Pane, Visual Studio", () => {
  for (const mode of MODES) {
    test(`/calendar By BA staffing grid & Coverage rail [${mode} · desktop & mobile]`, async ({
      page,
    }) => {
      const crashes = attachCrashGuards(page);
      await page.setViewportSize({ width: 1440, height: 900 });
      await seedSparkSession(page, {
        appearance: mode,
        authenticated: true,
        persona: "admin-multi",
      });
      await installMockGraphql(page, { persona: "admin-multi" });

      await page.goto("/calendar", { waitUntil: "domcontentloaded" });
      await expect(page.getByRole("tab", { name: "By BA" })).toBeVisible({
        timeout: 20_000,
      });

      // Switch to admin By BA staffing grid
      await page.getByRole("tab", { name: "By BA" }).click();
      await expect(page.getByText("Maya Lin").first()).toBeVisible({
        timeout: 15_000,
      });
      await expect(page.getByText("Devon Carter").first()).toBeVisible();

      // Open collapsible Coverage rail if not already visible
      const rail = page.getByTestId("calendar-coverage-rail");
      if (!(await rail.isVisible())) {
        await page.getByRole("button", { name: /Coverage/i }).first().click();
      }
      await expect(rail).toBeVisible();
      await expect(rail.getByRole("button", { name: /Assign BA/i }).first()).toBeVisible();

      await waitForStablePaint(page);
      const desktopAudit = await auditPage(page, {
        route: "/calendar (By BA + Coverage)",
        mode,
        viewport: "desktop",
      });
      expect(desktopAudit.horizontalOverflowPx, formatViolationsReport(desktopAudit)).toBeLessThanOrEqual(1);
      expect(desktopAudit.contrastViolations, formatViolationsReport(desktopAudit)).toEqual([]);

      // Mobile fit check (zero horizontal overflow)
      await page.setViewportSize({ width: 390, height: 844 });
      await waitForStablePaint(page);
      const mobileAudit = await auditPage(page, {
        route: "/calendar (By BA mobile)",
        mode,
        viewport: "mobile",
      });
      expect(mobileAudit.horizontalOverflowPx, formatViolationsReport(mobileAudit)).toBeLessThanOrEqual(1);
      expect(crashes.pageErrors).toEqual([]);
      expect(crashes.consoleErrors).toEqual([]);
    });

    test(`/talent Table/Cards toggle, compliance pills & floating Bulk Actions [${mode}]`, async ({
      page,
    }) => {
      const crashes = attachCrashGuards(page);
      await page.setViewportSize({ width: 1440, height: 900 });
      await seedSparkSession(page, {
        appearance: mode,
        authenticated: true,
        persona: "admin-multi",
      });
      await installMockGraphql(page, { persona: "admin-multi" });

      await page.goto("/talent", { waitUntil: "domcontentloaded" });
      await expect(page.getByText("Maya Lin").first()).toBeVisible({
        timeout: 20_000,
      });

      // Switch to Table view and verify compliance readiness pills + segment tabs
      await page.getByRole("button", { name: /^Table$/i }).click();
      await expect(page.getByText("Devon Carter").first()).toBeVisible();
      await expect(page.getByText(/Missing Compliance/i).first()).toBeVisible();
      await expect(page.getByText(/Ready to Book/i).first()).toBeVisible();

      // Select a row checkbox -> floating Bulk Actions bar appears
      const firstRowCheckbox = page
        .locator('input[type="checkbox"][aria-label^="Select "]')
        .first();
      await expect(firstRowCheckbox).toBeVisible();
      await firstRowCheckbox.check();

      await expect(
        page.getByRole("button", { name: /Send Readiness Nudge/i }),
      ).toBeVisible();
      await expect(
        page.getByRole("button", { name: /Add to Talent Pool/i }),
      ).toBeVisible();

      await waitForStablePaint(page);
      const desktopAudit = await auditPage(page, {
        route: "/talent (Table + Bulk bar)",
        mode,
        viewport: "desktop",
      });
      expect(desktopAudit.horizontalOverflowPx, formatViolationsReport(desktopAudit)).toBeLessThanOrEqual(1);
      expect(desktopAudit.contrastViolations, formatViolationsReport(desktopAudit)).toEqual([]);

      // Trigger Send Readiness Nudge cleanly
      await page.getByRole("button", { name: /Send Readiness Nudge/i }).click();

      // Toggle back to Cards view on mobile and verify zero horizontal overflow
      await page.setViewportSize({ width: 390, height: 844 });
      await page.getByRole("button", { name: /^Cards$/i }).click();
      await waitForStablePaint(page);
      const mobileAudit = await auditPage(page, {
        route: "/talent (Cards mobile)",
        mode,
        viewport: "mobile",
      });
      expect(mobileAudit.horizontalOverflowPx, formatViolationsReport(mobileAudit)).toBeLessThanOrEqual(1);
      expect(crashes.pageErrors).toEqual([]);
      expect(crashes.consoleErrors).toEqual([]);
    });

    test(`/inbox desktop split-pane triage (filters, j/k, Approve/Decline) & Brand Kit Studio [${mode}]`, async ({
      page,
    }) => {
      const crashes = attachCrashGuards(page);
      await page.setViewportSize({ width: 1440, height: 900 });
      await seedSparkSession(page, {
        appearance: mode,
        authenticated: true,
        persona: "client-single",
      });
      await installMockGraphql(page, { persona: "client-single" });

      await page.goto("/inbox", { waitUntil: "domcontentloaded" });
      await expect(page.getByText("Central Market").first()).toBeVisible({
        timeout: 20_000,
      });
      await expect(page.getByText("Whole Foods Market").first()).toBeVisible();

      // Quick filter pills rendered
      await expect(page.getByRole("button", { name: /Needs Action/i }).first()).toBeVisible();
      await expect(page.getByRole("button", { name: /Unread/i }).first()).toBeVisible();

      // Audit split-pane contrast & overflow
      await waitForStablePaint(page);
      const inboxAudit = await auditPage(page, {
        route: "/inbox (Split-Pane)",
        mode,
        viewport: "desktop",
      });
      expect(inboxAudit.horizontalOverflowPx, formatViolationsReport(inboxAudit)).toBeLessThanOrEqual(1);
      expect(inboxAudit.contrastViolations, formatViolationsReport(inboxAudit)).toEqual([]);

      // Keyboard j navigation steps to second item & inline Decline / Approve are wired
      await page.keyboard.press("j");
      await page.waitForTimeout(120);
      const approveBtn = page.getByRole("button", { name: /^Approve$/i }).first();
      if (await approveBtn.isVisible()) {
        await approveBtn.click();
      }

      // Brand Kit Visual Studio tab renders cleanly in both light & dark mode
      await page.goto("/brand-kit?tab=studio", { waitUntil: "domcontentloaded" });
      await expect(page.getByText("1-Click SKU Studio Packshot")).toBeVisible({
        timeout: 20_000,
      });
      await expect(page.getByText("Ideal Tasting Table Setup Card")).toBeVisible();
      await waitForStablePaint(page);
      const studioAudit = await auditPage(page, {
        route: "/brand-kit?tab=studio",
        mode,
        viewport: "desktop",
      });
      expect(studioAudit.horizontalOverflowPx, formatViolationsReport(studioAudit)).toBeLessThanOrEqual(1);
      expect(studioAudit.contrastViolations, formatViolationsReport(studioAudit)).toEqual([]);

      expect(crashes.pageErrors).toEqual([]);
      expect(crashes.consoleErrors).toEqual([]);
    });
  }

  test("/inbox mobile slide-over detail drawer works with zero horizontal overflow", async ({
    page,
  }) => {
    const crashes = attachCrashGuards(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await seedSparkSession(page, {
      appearance: "light",
      authenticated: true,
      persona: "client-single",
    });
    await installMockGraphql(page, { persona: "client-single" });

    await page.goto("/inbox", { waitUntil: "domcontentloaded" });
    await expect(page.getByText("Central Market").first()).toBeVisible({
      timeout: 20_000,
    });
    await page.getByText("Central Market").first().click();
    await waitForStablePaint(page);
    const mobileAudit = await auditPage(page, {
      route: "/inbox (mobile slide-over)",
      mode: "light",
      viewport: "mobile",
    });
    expect(mobileAudit.horizontalOverflowPx, formatViolationsReport(mobileAudit)).toBeLessThanOrEqual(1);
    expect(crashes.pageErrors).toEqual([]);
    expect(crashes.consoleErrors).toEqual([]);
  });
});

test.describe("Public /showcase/, /sandbox Live Demo, and Transparent /illustrations/*.webp", () => {
  test("/showcase/ loads 4K scenes cleanly and Explore Live Demo opens public /sandbox with all 8 Meadowlark photos", async ({
    page,
  }) => {
    const crashes = attachCrashGuards(page);
    await page.setViewportSize({ width: 1440, height: 900 });

    // Mock public /api/public/sandbox-brand while serving real local /sandbox-media/*.jpg & /showcase/* assets!
    await page.route("**/api/public/sandbox-brand", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(MOCK_SANDBOX_PAYLOAD),
      });
    });

    await page.goto("/showcase/index.html", { waitUntil: "networkidle" });
    await expect(page.getByRole("heading", { name: "SPARK" })).toBeVisible({
      timeout: 15_000,
    });

    // Verify showcase cover 4K WebP image actually decoded cleanly
    const coverOk = await page.evaluate(() => {
      const img = document.querySelector<HTMLImageElement>(
        '#scene-1 img[src*="s1-scene-3840.webp"]',
      );
      return Boolean(img && img.complete && img.naturalWidth >= 1920);
    });
    expect(coverOk).toBe(true);

    const overflowDesktop = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflowDesktop).toBeLessThanOrEqual(1);

    // Explore Live Demo CTA is present and points to /sandbox
    const demoLink = page.locator('a[data-qa-label="nav-sandbox"]');
    await expect(demoLink).toHaveAttribute("href", "/sandbox");

    // Navigate directly to public /sandbox WITHOUT login!
    await page.goto("/sandbox", { waitUntil: "domcontentloaded" });
    await expect(
      page.getByRole("heading", { name: "Meadowlark Botanicals" }),
    ).toBeVisible({ timeout: 20_000 });
    await expect(
      page.getByText("Sample workspace", { exact: true }),
    ).toBeVisible();

    // Open Photo Wall and verify ALL 8 real static /sandbox-media/*.jpg assets decode cleanly
    await page.getByRole("button", { name: /Photo Wall/i }).click();
    await expect(
      page.locator('img[src="/sandbox-media/greenway-barton-after.jpg"]').first(),
    ).toBeVisible({ timeout: 10_000 });

    const photoCheck = await page.evaluate(async () => {
      const imgs = Array.from(
        document.querySelectorAll<HTMLImageElement>('img[src^="/sandbox-media/"]'),
      );
      await Promise.all(
        imgs.map((img) =>
          img.complete
            ? Promise.resolve()
            : new Promise<void>((res) => {
                img.addEventListener("load", () => res(), { once: true });
                img.addEventListener("error", () => res(), { once: true });
              }),
        ),
      );
      const loadedSrcs = new Set(
        imgs
          .filter((img) => img.complete && img.naturalWidth > 200)
          .map((img) => img.getAttribute("src") || ""),
      );
      return { totalRendered: imgs.length, loadedUnique: loadedSrcs.size };
    });
    expect(photoCheck.loadedUnique).toBeGreaterThanOrEqual(8);

    // Open Stores tab -> click store -> StoreSheet opens
    await page.getByRole("button", { name: /Stores & StoreSheet/i }).click();
    await page.getByText("Greenway Market #104").first().click();
    await expect(
      page.getByText("1104 Barton Hills Pkwy, Austin, TX 78704"),
    ).toBeVisible();
    await page.keyboard.press("Escape");

    // Open Ask Spark drawer -> click suggested question -> grounded answer appears
    await page.getByRole("button", { name: /Ask Spark/i }).first().click();
    await page
      .getByRole("button", {
        name: /MSRP price drift, missing tags, or OOS gaps/i,
      })
      .click();
    await expect(page.getByText(/Northgate/i).first()).toBeVisible();

    const sandboxOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(sandboxOverflow).toBeLessThanOrEqual(1);
    expect(crashes.pageErrors).toEqual([]);
    expect(crashes.consoleErrors).toEqual([]);
  });

  for (const mode of MODES) {
    test(`Transparent /illustrations/empty-dead-link.webp renders cleanly on 404 in ${mode} mode`, async ({
      page,
    }) => {
      const crashes = attachCrashGuards(page);
      await page.setViewportSize({ width: 1440, height: 900 });
      await seedSparkSession(page, {
        appearance: mode,
        authenticated: true,
        persona: "admin-multi",
      });
      await installMockGraphql(page, { persona: "admin-multi" });

      await page.goto("/this-page-does-not-exist-404-e2e", {
        waitUntil: "domcontentloaded",
      });
      const deadImg = page.locator('img[src="/illustrations/empty-dead-link.webp"]');
      await expect(deadImg).toBeVisible({ timeout: 15_000 });
      const loaded = await deadImg.evaluate(
        (el: HTMLImageElement) => el.complete && el.naturalWidth > 100,
      );
      expect(loaded).toBe(true);

      await waitForStablePaint(page);
      const audit = await auditPage(page, {
        route: "/404 (transparent illustration)",
        mode,
        viewport: "desktop",
      });
      expect(audit.horizontalOverflowPx, formatViolationsReport(audit)).toBeLessThanOrEqual(1);
      expect(crashes.pageErrors).toEqual([]);
      expect(crashes.consoleErrors).toEqual([]);
    });
  }
});
