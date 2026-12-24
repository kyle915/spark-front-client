import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  TENANT_A,
  TENANT_B,
  seedSparkSession,
  type MockPersona,
} from "./fixtures/mockGraphql";
import {
  R2_REQUEST_DETAIL,
  R2_WEEKLY_BUCKETS,
  installSprintR2Mocks,
  type SprintR2MockController,
  type SprintR2MockOptions,
} from "./fixtures/sprintR2Mocks";

const THIS_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = existsSync(path.resolve(process.cwd(), "firebase.json"))
  ? process.cwd()
  : path.resolve(THIS_DIR, "..");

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

async function openR2Route(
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
  const persona = opts.persona ?? "admin-multi";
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

async function readReelText(locator: Locator): Promise<string> {
  return locator.evaluate((el) => {
    const sr = el.shadowRoot;
    if (sr) {
      const parts = Array.from(
        sr.querySelectorAll<HTMLElement>(
          ".digit:not([inert]), .symbol:not([inert])",
        ),
      );
      if (parts.length > 0) {
        const text = parts
          .map((part) => {
            if (part.classList.contains("digit")) {
              const activeNum = part.querySelector<HTMLElement>(
                ".digit__num:not([inert])",
              );
              if (activeNum) return (activeNum.textContent ?? "").trim();
              return part.style.getPropertyValue("--current").trim();
            }
            const symVal = part.querySelector<HTMLElement>(
              ".symbol__value:not([inert])",
            );
            return (symVal?.textContent ?? part.textContent ?? "").trim();
          })
          .join("");
        if (text) return text;
      }
    }
    const aria = el.getAttribute("aria-label")?.trim();
    if (aria) return aria;
    return (el.textContent ?? "").trim();
  });
}

function parseDigits(text: string): number {
  const cleaned = text.replace(/[^0-9.-]/g, "");
  return Number.parseFloat(cleaned);
}

async function getActiveTrackerRowIndex(page: Page): Promise<number> {
  return page.evaluate(() => {
    const rows = Array.from(document.querySelectorAll("tbody tr")).filter(
      (tr) => !tr.classList.contains("spark-tracker-group-row"),
    );
    return rows.findIndex((tr) => {
      if (
        tr.getAttribute("aria-current") === "true" ||
        tr.getAttribute("aria-selected") === "true" ||
        tr.getAttribute("data-active") === "true" ||
        tr.getAttribute("data-focused") === "true" ||
        /active|focus|spark-row-focused|spark-row-active/i.test(tr.className)
      ) {
        return true;
      }
      const active = document.activeElement;
      return Boolean(active && (tr === active || tr.contains(active)));
    });
  });
}

function extractInlineScriptSha256s(html: string): string[] {
  const hashes: string[] = [];
  const scriptRegex = /<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi;
  let match: RegExpExecArray | null;
  while ((match = scriptRegex.exec(html)) !== null) {
    const body = match[1];
    if (!body.trim()) continue;
    const digest = createHash("sha256").update(body, "utf8").digest("base64");
    hashes.push(`'sha256-${digest}'`);
  }
  return hashes;
}

function parseCspDirectives(csp: string): Map<string, string[]> {
  const map = new Map<string, string[]>();
  for (const rawDirective of csp.split(";")) {
    const trimmed = rawDirective.trim();
    if (!trimmed) continue;
    const parts = trimmed.split(/\s+/);
    const name = parts[0].toLowerCase();
    map.set(name, parts.slice(1));
  }
  return map;
}

/* ───────────────────────── F1: R2-Charts ───────────────────────── */

test.describe("R2-Charts: Weekly consumer chart hover/scrub readout & prior-window comparison", () => {
  test("hovering across weekly buckets updates hover readout and clears on mouseleave", async ({
    page,
  }) => {
    const guards = attachCrashGuards(page);
    await openR2Route(page, {
      path: "/reports",
      readyText: "Consumers sampled per week",
      mocks: { chartMode: "multi" },
    });

    const weeklySection = page.locator("#report-kpis");
    await expect(weeklySection).toBeVisible({ timeout: 15_000 });
    await expect(weeklySection).toContainText("Consumers sampled per week");

    const canvas = weeklySection
      .locator('canvas[aria-label*="Consumers sampled per week"]')
      .first();
    await expect(canvas).toBeVisible({ timeout: 15_000 });
    await canvas.scrollIntoViewIfNeeded();

    const box = await canvas.boundingBox();
    expect(box).not.toBeNull();
    if (!box) throw new Error("Missing weekly chart canvas bounding box");

    // Headline Consumers sampled KPI inside #report-kpis displays the full window consumer total.
    const headlineConsumers = weeklySection
      .locator("dt", { hasText: /^Consumers sampled$/ })
      .locator("xpath=following-sibling::dd[1]")
      .first();
    await expect(headlineConsumers).toBeVisible();

    const expectedTotal = R2_WEEKLY_BUCKETS.reduce(
      (sum, b) => sum + b.consumers,
      0,
    );
    await expect
      .poll(async () => parseDigits(await readReelText(headlineConsumers)), {
        timeout: 4_000,
      })
      .toBe(expectedTotal);

    const hoverCard = weeklySection.locator('[data-chart-hover-card="true"]');
    const bucketValues = new Set<number>(
      R2_WEEKLY_BUCKETS.map((b) => b.consumers),
    );
    const observedHoveredValues = new Set<number>();

    // Scrub across multiple distinct x positions along the weekly trend plot.
    for (const frac of [0.18, 0.48, 0.78]) {
      const targetX = box.x + box.width * frac;
      const targetY = box.y + box.height * 0.45;
      await page.mouse.move(targetX, targetY);
      await expect
        .poll(
          async () => {
            if ((await hoverCard.count()) === 0) return false;
            const currentValText = await hoverCard
              .locator("div.font-bold")
              .first()
              .innerText();
            const hoveredVal = parseDigits(currentValText);
            if (bucketValues.has(hoveredVal) && hoveredVal !== expectedTotal) {
              observedHoveredValues.add(hoveredVal);
              return true;
            }
            return false;
          },
          { timeout: 1_500 },
        )
        .toBe(true);
    }

    expect(
      observedHoveredValues.size,
      "Expected hovering across multiple buckets to update ChartHoverCard to distinct bucket values",
    ).toBeGreaterThanOrEqual(2);

    // Move pointer off the chart and verify hover card dismisses cleanly while baseline total holds.
    await page.mouse.move(Math.max(0, box.x - 30), Math.max(0, box.y - 30));
    await canvas.dispatchEvent("mouseleave");
    await expect(hoverCard).toHaveCount(0, { timeout: 4_000 });
    await expect
      .poll(async () => parseDigits(await readReelText(headlineConsumers)), {
        timeout: 4_000,
      })
      .toBe(expectedTotal);

    assertNoCrashes(guards);
  });

  test("hovering weekly chart also shows prior-window comparison readout and clears on mouseleave", async ({
    page,
  }) => {
    const guards = attachCrashGuards(page);
    await openR2Route(page, {
      path: "/reports",
      readyText: "Consumers sampled per week",
      mocks: { chartMode: "multi" },
    });

    await page
      .getByRole("button", { name: /Date range and compare prior window/i })
      .click();
    await page
      .getByRole("switch", { name: /Compare prior window/i })
      .click();
    await page.keyboard.press("Escape");

    const deltaRegion = page.locator("#report-kpis");
    await expect(deltaRegion).toBeVisible({ timeout: 15_000 });
    await expect(deltaRegion).toContainText("vs prior 90d");

    const canvas = deltaRegion
      .locator('canvas[aria-label*="Consumers sampled per week"]')
      .first();
    await expect(canvas).toBeVisible({ timeout: 15_000 });
    await canvas.scrollIntoViewIfNeeded();
    const box = await canvas.boundingBox();
    expect(box).not.toBeNull();
    if (!box) throw new Error("Missing weekly chart canvas bounding box for delta test");

    const hoverCard = deltaRegion.locator('[data-chart-hover-card="true"]');
    await page.mouse.move(box.x + box.width * 0.76, box.y + box.height * 0.45);
    await expect(hoverCard).toBeVisible({ timeout: 2_000 });
    await expect(hoverCard).toContainText("Prior");
    await expect(hoverCard).not.toContainText("Variance");

    await page.mouse.move(Math.max(0, box.x - 24), Math.max(0, box.y - 24));
    await canvas.dispatchEvent("mouseleave");
    await expect(hoverCard).toHaveCount(0, { timeout: 4_000 });

    assertNoCrashes(guards);
  });

  test("Chart <-> Table toggle preserves weekly chart scrubbing", async ({
    page,
  }) => {
    const guards = attachCrashGuards(page);
    await openR2Route(page, {
      path: "/reports",
      readyText: "Consumers sampled per week",
      mocks: { chartMode: "multi" },
    });

    const weeklySection = page.locator("#report-kpis");
    await expect(weeklySection).toBeVisible({ timeout: 15_000 });

    const headlineConsumers = weeklySection
      .locator("dt", { hasText: /^Consumers sampled$/ })
      .locator("xpath=following-sibling::dd[1]")
      .first();
    await expect(headlineConsumers).toBeVisible();

    const expectedTotal = R2_WEEKLY_BUCKETS.reduce(
      (sum, b) => sum + b.consumers,
      0,
    );
    const bucketValues = new Set<number>(
      R2_WEEKLY_BUCKETS.map((b) => b.consumers),
    );
    await expect
      .poll(async () => parseDigits(await readReelText(headlineConsumers)), {
        timeout: 4_000,
      })
      .toBe(expectedTotal);

    const viewGroup = weeklySection.getByRole("group", {
      name: /Consumers sampled per week view/i,
    });
    await expect(viewGroup).toBeVisible();

    await viewGroup.getByRole("button", { name: "Table" }).click();
    // Copy rows lives in the chart's ⋯ menu.
    await weeklySection
      .getByRole("button", { name: /More actions for Consumers sampled per week/i })
      .click();
    await expect(
      weeklySection.getByRole("menuitem", { name: "Copy rows" }),
    ).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(
      weeklySection.locator('canvas[aria-label*="Consumers sampled per week"]'),
    ).toHaveCount(0);

    await viewGroup.getByRole("button", { name: "Chart" }).click();
    const canvas = weeklySection
      .locator('canvas[aria-label*="Consumers sampled per week"]')
      .first();
    await expect(canvas).toBeVisible();
    await canvas.scrollIntoViewIfNeeded();

    const box = await canvas.boundingBox();
    expect(box).not.toBeNull();
    if (!box) {
      throw new Error("Missing weekly canvas bounding box after Chart toggle");
    }

    const hoverCard = weeklySection.locator('[data-chart-hover-card="true"]');
    const observedHoveredValues = new Set<number>();
    for (const frac of [0.18, 0.48, 0.78]) {
      await page.mouse.move(
        box.x + box.width * frac,
        box.y + box.height * 0.45,
      );
      await expect
        .poll(
          async () => {
            if ((await hoverCard.count()) === 0) return false;
            const currentValText = await hoverCard
              .locator("div.font-bold")
              .first()
              .innerText();
            const val = parseDigits(currentValText);
            if (bucketValues.has(val) && val !== expectedTotal) {
              observedHoveredValues.add(val);
              return true;
            }
            return false;
          },
          { timeout: 1_500 },
        )
        .toBe(true);
    }

    expect(
      observedHoveredValues.size,
      "Expected post-toggle chart scrubbing to update ChartHoverCard across >=2 distinct buckets",
    ).toBeGreaterThanOrEqual(2);

    await page.mouse.move(Math.max(0, box.x - 24), Math.max(0, box.y - 24));
    await canvas.dispatchEvent("mouseleave");
    await expect(hoverCard).toHaveCount(0, { timeout: 4_000 });

    assertNoCrashes(guards);
  });

  test("boundary: empty weekly dataset renders quiet empty state without crashing", async ({
    page,
  }) => {
    const guards = attachCrashGuards(page);
    await openR2Route(page, {
      path: "/reports",
      readyText: "No approved recaps in these dates yet.",
      mocks: { chartMode: "empty" },
    });

    await expect(
      page.getByRole("figure", { name: "Consumers sampled per week" }).getByText("No approved recaps in these dates yet."),
    ).toBeVisible();
    await expect(
      page.locator('canvas[aria-label*="Consumers sampled per week"]'),
    ).toHaveCount(0);

    assertNoCrashes(guards);
  });

  test("boundary: single-week bucket renders and hovers without NaN or crashes", async ({
    page,
  }) => {
    const guards = attachCrashGuards(page);
    await openR2Route(page, {
      path: "/reports",
      readyText: "Consumers sampled per week",
      mocks: { chartMode: "single" },
    });

    const weeklySection = page.locator("#report-kpis");
    await expect(weeklySection).toBeVisible({ timeout: 15_000 });
    const canvas = weeklySection
      .locator('canvas[aria-label*="Consumers sampled per week"]')
      .first();
    await expect(canvas).toBeVisible();
    const box = await canvas.boundingBox();
    expect(box).not.toBeNull();
    if (!box) {
      throw new Error("Missing single-week chart canvas bounding box");
    }
    await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5);
    await page.waitForTimeout(150);
    await page.mouse.move(Math.max(0, box.x - 20), Math.max(0, box.y - 20));
    await canvas.dispatchEvent("mouseleave");

    const bodyText = await weeklySection.innerText();
    expect(bodyText).not.toMatch(/\bNaN\b|\bInfinity\b/);

    assertNoCrashes(guards);
  });
});

/* ───────────────────────── F2: R2-Maps ─────────────────────────── */

test.describe("R2-Maps: Google Maps migration, !VITE_GOOGLE_MAPS_API_KEY fallback & zero Leaflet", () => {
  test("/today renders map layout with graceful !apiKey fallback and zero Leaflet DOM", async ({
    page,
  }) => {
    const guards = attachCrashGuards(page);
    await openR2Route(page, {
      path: "/today",
      readyText: "Today, on the ground",
      mocks: { todayMode: "mapped" },
    });

    await expect(
      page.getByText("The map is off: no Google Maps key is set for this build."),
    ).toBeVisible();
    await expect(page.getByText("Whole Foods #104 Demo")).toBeVisible();
    await expect(page.locator(".leaflet-container")).toHaveCount(0);
    await expect(page.locator(".leaflet-pane")).toHaveCount(0);

    assertNoCrashes(guards);
  });

  test("/today handles empty and no-coordinates boundaries cleanly", async ({
    page,
  }) => {
    const guards = attachCrashGuards(page);
    await openR2Route(page, {
      path: "/today",
      readyText: "No events on the books today.",
      mocks: { todayMode: "empty" },
    });
    await expect(page.locator(".leaflet-container")).toHaveCount(0);

    await openR2Route(page, {
      path: "/today",
      readyText: "Map positions for today's events are still being looked up.",
      mocks: { todayMode: "no-coords" },
    });
    await expect(page.locator(".leaflet-container")).toHaveCount(0);

    assertNoCrashes(guards);
  });

  test("/request/view/:uuid renders LocationMap without Leaflet DOM and handles missing coordinates", async ({
    page,
  }) => {
    const guards = attachCrashGuards(page);
    await openR2Route(page, {
      path: `/request/view/${R2_REQUEST_DETAIL.uuid}`,
      readyText: "ACCOUNT & VENUE",
      mocks: { requestMapCoords: true },
    });

    await expect(
      page.getByText(/no Google Maps key is configured/i),
    ).toBeVisible();
    await expect(page.locator(".leaflet-container")).toHaveCount(0);
    await expect(page.locator(".leaflet-tile")).toHaveCount(0);

    await openR2Route(page, {
      path: `/request/view/${R2_REQUEST_DETAIL.uuid}-invalid`,
      readyText: "ACCOUNT & VENUE",
      mocks: { requestMapCoords: false },
    });
    await expect(page.locator(".leaflet-container")).toHaveCount(0);

    assertNoCrashes(guards);
  });

  test("TodayMapView & LocationMap carry attribution ID and Leaflet is excluded from package, vite config & dist", () => {
    const todayMapSrc = readFileSync(
      path.join(REPO_ROOT, "src/components/pages/today/TodayMapView.tsx"),
      "utf8",
    );
    const locationMapSrc = readFileSync(
      path.join(REPO_ROOT, "src/shared/LocationMap.tsx"),
      "utf8",
    );
    const providerPath = path.join(REPO_ROOT, "src/shared/map/SparkMapProvider.tsx");
    const providerSrc = existsSync(providerPath)
      ? readFileSync(providerPath, "utf8")
      : "";

    const hasInlineAttribution = (src: string) =>
      src.includes('internalUsageAttributionIds={["gmp_git_agentskills_v1"]}');
    const usesSharedAttribution = (src: string) =>
      src.includes("internalUsageAttributionIds={SPARK_GOOGLE_MAPS_ATTRIBUTION_IDS}") &&
      providerSrc.includes('"gmp_git_agentskills_v1"');

    expect(
      hasInlineAttribution(todayMapSrc) || usesSharedAttribution(todayMapSrc),
    ).toBe(true);
    expect(
      hasInlineAttribution(locationMapSrc) || usesSharedAttribution(locationMapSrc),
    ).toBe(true);
    expect(todayMapSrc).not.toMatch(/from\s+["'](?:react-)?leaflet/);
    expect(locationMapSrc).not.toMatch(/from\s+["'](?:react-)?leaflet/);

    const pkg = JSON.parse(
      readFileSync(path.join(REPO_ROOT, "package.json"), "utf8"),
    ) as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };
    for (const banned of [
      "leaflet",
      "react-leaflet",
      "leaflet.markercluster",
      "@types/leaflet",
      "@types/leaflet.markercluster",
    ]) {
      expect(pkg.dependencies?.[banned]).toBeUndefined();
      expect(pkg.devDependencies?.[banned]).toBeUndefined();
    }

    const viteConfigSrc = readFileSync(
      path.join(REPO_ROOT, "vite.config.ts"),
      "utf8",
    );
    expect(viteConfigSrc).not.toMatch(/["'](?:react-)?leaflet/);

    const distAssetsDir = path.join(REPO_ROOT, "dist/assets");
    if (process.env.PLAYWRIGHT_USE_DEV !== "1") {
      expect(
        existsSync(distAssetsDir),
        `Expected built bundle at ${distAssetsDir} (run npm run build:e2e or set PLAYWRIGHT_USE_DEV=1)`,
      ).toBe(true);
    }
    if (existsSync(distAssetsDir)) {
      const files = readdirSync(distAssetsDir);
      expect(files.length).toBeGreaterThan(0);
      expect(files.filter((f) => /leaflet/i.test(f))).toEqual([]);
      for (const file of files) {
        if (file.endsWith(".js") || file.endsWith(".css")) {
          const content = readFileSync(path.join(distAssetsDir, file), "utf8");
          expect(content).not.toContain("leaflet-container");
        }
      }
    }
  });
});

/* ───────────────────────── F3: R2-Tracker ──────────────────────── */

test.describe("R2-Tracker: MasterTracker keyboard navigation, guards & inline quick-edit", () => {
  test("renders <kbd> hints, supports j/k navigation with clamping, x selection, and Space/Enter Quick Peek", async ({
    page,
  }) => {
    const guards = attachCrashGuards(page);
    await openR2Route(page, {
      path: "/requests/list",
      readyText: "Master tracker",
      mocks: { trackerMode: "populated" },
    });

    const rows = page.locator("tbody tr:not(.spark-tracker-group-row)");
    await expect(rows).toHaveCount(4);

    // Open the quiet "?" keyboard shortcuts toggle and verify <kbd> navigation hints
    const kbdToggle = page.locator('button[aria-controls="tracker-kbd-shortcuts"]');
    await expect(kbdToggle).toBeVisible();
    await kbdToggle.click();
    const kbdBar = page.locator("#tracker-kbd-shortcuts");
    await expect(kbdBar).toBeVisible();
    const kbdHints = kbdBar.locator("kbd");
    expect(await kbdHints.count()).toBeGreaterThanOrEqual(2);
    const hintTexts = (await kbdHints.allTextContents()).join(" ").toLowerCase();
    expect(hintTexts).toMatch(/j/);
    expect(hintTexts).toMatch(/k/);

    // Ensure body/table focus (not inside an input)
    await page.locator("h1, h2").first().click();

    // Press j -> focus row 0 (or advance to row 1 if row 0 starts active)
    await page.keyboard.press("j");
    const afterFirstJ = await getActiveTrackerRowIndex(page);
    expect(afterFirstJ).toBeGreaterThanOrEqual(0);

    await page.keyboard.press("j");
    const afterSecondJ = await getActiveTrackerRowIndex(page);
    expect(afterSecondJ).toBeGreaterThanOrEqual(afterFirstJ);

    // Clamp at N - 1 (last row index = 3)
    for (let i = 0; i < 6; i += 1) {
      await page.keyboard.press("j");
    }
    expect(await getActiveTrackerRowIndex(page)).toBe(3);

    // Step back up to row 0 and clamp at 0
    for (let i = 0; i < 6; i += 1) {
      await page.keyboard.press("k");
    }
    expect(await getActiveTrackerRowIndex(page)).toBe(0);

    // Press x to toggle selection on focused row 0
    const row0Checkbox = rows.nth(0).locator('input[type="checkbox"]');
    await expect(row0Checkbox).not.toBeChecked();
    await page.keyboard.press("x");
    await expect(row0Checkbox).toBeChecked();

    // Press Space to open Quick Peek for row 0, then Escape to close
    await page.keyboard.press("Space");
    const quickPeek = page.getByRole("dialog");
    await expect(quickPeek).toBeVisible();
    await expect(quickPeek).toContainText("Whole Foods #104");
    await page.keyboard.press("Escape");
    await expect(quickPeek).toBeHidden();

    // Move to row 1 with j and open Quick Peek with Enter
    await page.keyboard.press("j");
    expect(await getActiveTrackerRowIndex(page)).toBe(1);
    await page.keyboard.press("Enter");
    await expect(quickPeek).toBeVisible();
    await expect(quickPeek).toContainText("Sprouts #218");

    // Modal-open guard: pressing x while Quick Peek is open must NOT toggle row 1 checkbox
    const row1Checkbox = rows.nth(1).locator('input[type="checkbox"]');
    await expect(row1Checkbox).not.toBeChecked();
    await page.keyboard.press("x");
    await expect(row1Checkbox).not.toBeChecked();
    await page.keyboard.press("Escape");
    await expect(quickPeek).toBeHidden();

    assertNoCrashes(guards);
  });

  test("input-focus guard prevents j/k/x/Space/Enter hotkeys while typing in tracker search", async ({
    page,
  }) => {
    const guards = attachCrashGuards(page);
    await openR2Route(page, {
      path: "/requests/list",
      readyText: "Master tracker",
      mocks: { trackerMode: "populated" },
    });

    const rows = page.locator("tbody tr:not(.spark-tracker-group-row)");
    await expect(rows).toHaveCount(4);

    const searchInput = page.getByPlaceholder(
      /Search venue, address, market/i,
    );
    await searchInput.click();
    await page.keyboard.type("jkx");

    await expect(searchInput).toHaveValue("jkx");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    // Clear search so the 4 mocked rows return, proving `x` never selected row 0
    await searchInput.fill("");
    await expect(rows).toHaveCount(4);
    await expect(rows.nth(0).locator('input[type="checkbox"]')).not.toBeChecked();

    assertNoCrashes(guards);
  });

  test("inline quick-edit popover edits row date/time/status, fires mutation & shows instant feedback", async ({
    page,
  }) => {
    const guards = attachCrashGuards(page);
    const controller = await openR2Route(page, {
      path: "/requests/list",
      readyText: "Master tracker",
      mocks: { trackerMode: "populated" },
    });

    const firstRow = page
      .locator("tbody tr:not(.spark-tracker-group-row)")
      .first();
    await expect(firstRow).toBeVisible();

    const rowMoreActions = firstRow
      .getByRole("button", { name: /More actions for/i })
      .first();
    await expect(rowMoreActions).toBeVisible();
    await rowMoreActions.click();

    const quickEditTrigger = page.getByRole("menuitem", { name: "Quick edit" });
    await expect(quickEditTrigger).toBeVisible();
    await quickEditTrigger.click();

    const popover = page
      .locator('[role="dialog"], [data-radix-popper-content-wrapper], form')
      .filter({ has: page.locator('input[type="date"], select, input[type="time"]') })
      .last();
    await expect(popover).toBeVisible();

    const dateInput = popover.locator('input[type="date"]').first();
    await expect(dateInput).toBeVisible();
    await dateInput.fill("2026-12-12");

    const timeInput = popover.locator('input[type="time"]').first();
    await expect(timeInput).toBeVisible();
    await timeInput.fill("13:00");

    const statusSelect = popover.locator("select").first();
    await expect(statusSelect).toBeVisible();
    const options = await statusSelect.locator("option").allTextContents();
    const approvedOpt = options.find((o) => /approved|scheduled/i.test(o));
    expect(
      approvedOpt,
      `Expected Approved or Scheduled option in quick-edit status select; got ${options.join(", ")}`,
    ).toBeTruthy();
    await statusSelect.selectOption({ label: approvedOpt! });

    const prevMutations = controller.mutations.length;
    const saveBtn = popover
      .getByRole("button", { name: /save|apply|update/i })
      .first();
    await expect(saveBtn).toBeVisible();
    await saveBtn.click();

    await expect(popover).toBeHidden({ timeout: 5_000 });
    await expect
      .poll(
        () =>
          controller.mutations
            .slice(prevMutations)
            .find(
              (m) =>
                /UpdateRequest|UpdateEvent|Reschedule|QuickEdit/i.test(
                  m.operationName,
                ) || /updateRequest|updateEvent|reschedule/i.test(m.query),
            ),
        { timeout: 5_000 },
      )
      .toBeDefined();

    const editMut = controller.mutations
      .slice(prevMutations)
      .find(
        (m) =>
          /UpdateRequest|UpdateEvent|Reschedule|QuickEdit/i.test(
            m.operationName,
          ) || /updateRequest|updateEvent|reschedule/i.test(m.query),
      );
    const serializedVars = JSON.stringify(editMut?.variables ?? {});
    expect(serializedVars).toContain("2026-12-12");
    expect(serializedVars).toContain("13:00");

    // Instant UI feedback rendered on firstRow (fmtDateLabel -> "Dec 12, 2026", time -> "1p...", status chip)
    await expect(firstRow).toContainText(/Dec 12,\s*2026/i);
    await expect(firstRow).toContainText(/1p|1:00/i);
    await expect(firstRow).toContainText(/Approved|Scheduled/i);

    assertNoCrashes(guards);
  });

  test("boundary: empty tracker table safely ignores j/k/x/Space/Enter", async ({
    page,
  }) => {
    const guards = attachCrashGuards(page);
    await openR2Route(page, {
      path: "/requests/list",
      readyText: "No requests yet",
      mocks: { trackerMode: "empty" },
    });

    await page.locator("h1, h2").first().click();
    for (const key of ["j", "k", "x", "Space", "Enter"]) {
      await page.keyboard.press(key);
    }
    await expect(page.getByRole("dialog")).toHaveCount(0);

    assertNoCrashes(guards);
  });
});

/* ───────────────────────── F4: R2-CmdK ─────────────────────────── */

test.describe("R2-CmdK: CommandPalette (⌘K) executable action verbs & boundaries", () => {
  test("executes CSV export, Ask Spark, copy public links, approve jump/action & brand switch", async ({
    page,
    context,
  }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    const guards = attachCrashGuards(page);
    const controller = await openR2Route(page, {
      path: "/requests/list",
      readyText: "Master tracker",
      mocks: { trackerMode: "populated" },
    });

    const paletteInput = page.getByPlaceholder(
      /Jump anywhere, ask Spark a question/i,
    );

    // 1. Open via Ctrl+K and verify empty/default state + Escape close
    await page.keyboard.press("Control+k");
    await expect(paletteInput).toBeVisible();
    await expect(paletteInput).toBeFocused();

    // Pairwise guard (F3 x F4): typing j/k/x inside CmdK must NOT select tracker rows
    await paletteInput.fill("jkx");
    const row0Checkbox = page
      .locator("tbody tr:not(.spark-tracker-group-row)")
      .first()
      .locator('input[type="checkbox"]');
    await expect(row0Checkbox).not.toBeChecked();

    // No-match boundary + Escape close
    await paletteInput.fill("zzzznonexistent999");
    await page.keyboard.press("Escape");
    await expect(paletteInput).toBeHidden();

    // 2a. Copy standing check-in link (verify clipboard + toast)
    await page.keyboard.press("Control+k");
    await expect(paletteInput).toBeVisible();
    await paletteInput.fill("copy standing");
    const copyCheckin = page
      .locator(".spark-overlay-panel button")
      .filter({ hasText: /Copy standing check-in link/i })
      .first();
    await expect(copyCheckin).toBeVisible();
    await copyCheckin.click();
    await expect(paletteInput).toBeHidden();
    await expect
      .poll(() => page.evaluate(() => navigator.clipboard.readText()), {
        timeout: 3_000,
      })
      .toContain(`/checkin/${TENANT_A.checkinCode}`);
    await expect(
      page.getByText(/Copied standing check-in link\./i),
    ).toBeVisible();

    // 2b. Copy public request link (verify clipboard + toast)
    await page.keyboard.press("Control+k");
    await expect(paletteInput).toBeVisible();
    await paletteInput.fill("copy public request");
    const copyPublicReq = page
      .locator(".spark-overlay-panel button")
      .filter({ hasText: /Copy public request link/i })
      .first();
    await expect(copyPublicReq).toBeVisible();
    await copyPublicReq.click();
    await expect(paletteInput).toBeHidden();
    await expect
      .poll(() => page.evaluate(() => navigator.clipboard.readText()), {
        timeout: 3_000,
      })
      .toContain(`/spark-form/${encodeURIComponent(TENANT_A.requestUrlName)}`);
    await expect(
      page.getByText(/Copied public request link\./i),
    ).toBeVisible();

    // 3. Export CSV verb (must trigger a real non-empty .csv download)
    await page.keyboard.press("Control+k");
    await paletteInput.fill("export csv");
    const exportAction = page
      .locator(".spark-overlay-panel button")
      .filter({ hasText: /Export.*CSV/i })
      .first();
    await expect(exportAction).toBeVisible();
    const downloadPromise = page.waitForEvent("download", { timeout: 5_000 });
    await exportAction.click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/\.csv$/i);
    const stream = await download.createReadStream();
    if (!stream) {
      throw new Error("Expected non-null CSV download stream");
    }
    const chunks: Buffer[] = [];
    for await (const chunk of stream) {
      chunks.push(
        Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array),
      );
    }
    const csvText = Buffer.concat(chunks).toString("utf8");
    expect(csvText).toContain("Whole Foods #104");
    await expect(paletteInput).toBeHidden();

    // 4. Approve pending verb (verifies actual /approvals jump or ApproveRequestMutation)
    const mutationsBeforeApprove = controller.mutations.length;
    await page.keyboard.press("Control+k");
    await paletteInput.fill("approve");
    const approveAction = page
      .locator(".spark-overlay-panel button")
      .filter({ hasText: /Approve/i })
      .first();
    await expect(approveAction).toBeVisible();
    await approveAction.click();
    await expect(paletteInput).toBeHidden();
    await expect
      .poll(
        () =>
          /\/(?:my-)?approvals\b/i.test(page.url()) ||
          controller.mutations
            .slice(mutationsBeforeApprove)
            .some(
              (m) =>
                /Approve/i.test(m.operationName) ||
                m.query.includes("approveRequest"),
            ),
        { timeout: 5_000 },
      )
      .toBe(true);

    // 5. Ask Spark with typed question -> verify dialog & mocked AI answer
    await page.keyboard.press("Control+k");
    await paletteInput.fill("which stores converted best");
    const askAction = page
      .locator(".spark-overlay-panel button")
      .filter({ hasText: /Ask Spark:.*which stores converted best/i })
      .first();
    await expect(askAction).toBeVisible();
    await askAction.click();
    await expect(paletteInput).toBeHidden();

    const askDialog = page.getByRole("dialog", { name: /Ask Spark/i });
    await expect(askDialog).toBeVisible({ timeout: 5_000 });
    await expect(
      askDialog.getByText(/which stores converted best/i).first(),
    ).toBeVisible();
    await expect(
      askDialog.getByText(/Whole Foods #104 led Austin conversions at 44%/i),
    ).toBeVisible({ timeout: 10_000 });

    await page.keyboard.press("Escape");
    await expect(askDialog).toBeHidden();

    // 6. Switch brand + jump in one command (e.g. Summit Cold Brew -> Reports)
    await page.keyboard.press("Control+k");
    await paletteInput.fill("Summit reports");
    const switchAndJumpBtn = page
      .locator(".spark-overlay-panel button")
      .filter({ hasText: /Summit Cold Brew/i })
      .filter({ hasText: /Reports/i })
      .first();
    await expect(switchAndJumpBtn).toBeVisible();
    await switchAndJumpBtn.click();
    await expect(paletteInput).toBeHidden();
    await expect
      .poll(() => page.evaluate(() => localStorage.getItem("@tenantUuid")))
      .toBe(TENANT_B.uuid);
    await expect(page).toHaveURL(/\/reports\b/);
    await expect(
      page.getByText("Consumers sampled per week"),
    ).toBeVisible({ timeout: 15_000 });

    assertNoCrashes(guards);
  });

  test("⌘K -> Today navigation lands on TodayMapView cleanly", async ({
    page,
  }) => {
    const guards = attachCrashGuards(page);
    await openR2Route(page, {
      path: "/requests/list",
      readyText: "Master tracker",
      mocks: { todayMode: "mapped" },
    });

    await page.keyboard.press("Control+k");
    const paletteInput = page.getByPlaceholder(
      /Jump anywhere, ask Spark a question/i,
    );
    await paletteInput.fill("Today");
    const todayItem = page
      .locator(".spark-overlay-panel button")
      .filter({ has: page.locator("p", { hasText: /^Today$/ }) })
      .first();
    await expect(todayItem).toBeVisible();
    await todayItem.click();

    await expect(page.getByText("Today, on the ground")).toBeVisible();
    await expect(
      page.getByText("The map is off: no Google Maps key is set for this build."),
    ).toBeVisible();

    assertNoCrashes(guards);
  });
});

/* ───────────────────────── F9 & F13: R3/R4 Firebase Contracts ──── */

test.describe("R3/R4: firebase.json security headers, CSP SHA-256 & split Cache-Control", () => {
  type HeaderRule = {
    source: string;
    headers: Array<{ key: string; value: string }>;
  };
  type RewriteRule = {
    source: string;
    destination?: string;
    run?: { serviceId: string; region: string };
  };
  type HostingTarget = {
    target: string;
    public: string;
    rewrites?: RewriteRule[];
    headers?: HeaderRule[];
    redirects?: Array<{ source: string; destination: string; type: number }>;
  };

  function loadFirebaseConfig(): { hosting: HostingTarget[] } {
    const raw = readFileSync(path.join(REPO_ROOT, "firebase.json"), "utf8");
    return JSON.parse(raw) as { hosting: HostingTarget[] };
  }

  test("admin & client targets enforce HSTS, nosniff, SAMEORIGIN, Referrer-Policy, Permissions-Policy, R6b rewrite & strict CSP matching index.html SHA-256", () => {
    const config = loadFirebaseConfig();
    const indexHtml = readFileSync(path.join(REPO_ROOT, "index.html"), "utf8");
    const inlineHashes = extractInlineScriptSha256s(indexHtml);
    expect(inlineHashes.length).toBeGreaterThanOrEqual(1);

    const sparkTarget = config.hosting.find((h) => h.target === "spark");
    expect(sparkTarget?.redirects?.length).toBeGreaterThanOrEqual(2);

    for (const targetName of ["admin", "client"] as const) {
      const target = config.hosting.find((h) => h.target === targetName);
      expect(target, `Missing hosting target ${targetName}`).toBeDefined();
      const globalRule = target?.headers?.find((r) => r.source === "**");
      expect(globalRule, `Missing ** header rule for ${targetName}`).toBeDefined();

      const headerMap = new Map(
        (globalRule?.headers ?? []).map((h) => [h.key.toLowerCase(), h.value]),
      );

      expect(headerMap.get("strict-transport-security")).toMatch(/max-age=\d+/i);
      expect(headerMap.get("x-content-type-options")).toBe("nosniff");
      expect(headerMap.get("x-frame-options")).toBe("SAMEORIGIN");
      expect(headerMap.get("referrer-policy")).toBe(
        "strict-origin-when-cross-origin",
      );
      expect(headerMap.get("permissions-policy")).toBe(
        "camera=(self), microphone=(self), geolocation=(self), payment=(), usb=()",
      );
      expect(headerMap.get("cross-origin-opener-policy")).toBe(
        "same-origin-allow-popups",
      );

      const csp = headerMap.get("content-security-policy") ?? "";
      expect(csp, `Missing Content-Security-Policy on ${targetName}`).toBeTruthy();
      const directives = parseCspDirectives(csp);

      const scriptSrc = directives.get("script-src") ?? [];
      expect(scriptSrc).toContain("'self'");
      expect(scriptSrc).toContain("'wasm-unsafe-eval'");
      expect(scriptSrc).not.toContain("'unsafe-inline'");
      expect(scriptSrc).not.toContain("*");
      expect(scriptSrc.join(" ")).toContain("https://accounts.google.com");
      expect(scriptSrc.join(" ")).toContain("https://maps.googleapis.com");
      expect(scriptSrc.join(" ")).toContain("https://maps.gstatic.com");
      for (const hash of inlineHashes) {
        expect(
          scriptSrc,
          `Missing inline script hash ${hash} in ${targetName} script-src`,
        ).toContain(hash);
      }

      const connectSrc = (directives.get("connect-src") ?? []).join(" ");
      expect(connectSrc).toContain("'self'");
      expect(connectSrc).toMatch(/run\.app/);
      expect(connectSrc).toContain("https://accounts.google.com");
      expect(connectSrc).toContain("https://maps.googleapis.com");
      expect(connectSrc).toContain("https://places.googleapis.com");
      expect(connectSrc).toContain("https://maps.gstatic.com");
      expect(connectSrc).toContain("https://storage.googleapis.com");
      expect(connectSrc).not.toContain("https://*.googleapis.com");
      expect(connectSrc).not.toContain("https://*.run.app");

      const imgSrc = directives.get("img-src") ?? [];
      expect(imgSrc).toContain("data:");
      expect(imgSrc).toContain("blob:");

      const frameSrc = (directives.get("frame-src") ?? []).join(" ");
      expect(frameSrc).toContain("https://accounts.google.com");

      const workerSrc = directives.get("worker-src") ?? [];
      expect(workerSrc).toContain("'self'");
      expect(workerSrc).toContain("blob:");

      const mediaSrc = (directives.get("media-src") ?? []).join(" ");
      expect(mediaSrc).toContain("blob:");
      expect(mediaSrc).toContain("https://storage.googleapis.com");
      expect(mediaSrc).not.toContain("https://*.googleapis.com");
      expect(mediaSrc).not.toContain("https://*.run.app");

      expect(directives.get("object-src")).toEqual(["'none'"]);

      // Rewrites stay strictly SPA-only (** -> /index.html) without Cloud Run run.services.get IAM dependency
      const rewrites = target?.rewrites ?? [];
      expect(rewrites).toEqual([
        {
          source: "**",
          destination: "/index.html",
        },
      ]);
      expect(
        rewrites.some((r) => r.source.includes("_thumbs")),
        `Unexpected /_thumbs rewrite on ${targetName}`,
      ).toBe(false);
    }
  });

  test("split Cache-Control scopes immutable to /assets/** and /fonts/*.woff2 and SWR to unhashed public assets", () => {
    const config = loadFirebaseConfig();

    for (const targetName of ["admin", "client"] as const) {
      const target = config.hosting.find((h) => h.target === targetName);
      const rules = target?.headers ?? [];

      const findCache = (source: string) =>
        rules
          .find((r) => r.source === source)
          ?.headers.find((h) => h.key.toLowerCase() === "cache-control")?.value;

      // Ensure broad wildcard immutable rule and stale /_thumbs/** & /api/public/img/thumb rules are absent
      const broadRule = rules.find(
        (r) => r.source === "**/*.@(js|css|woff|woff2|ttf|otf|png|jpg|jpeg|gif|webp|svg|ico)",
      );
      expect(broadRule).toBeUndefined();
      expect(rules.some((r) => r.source.includes("_thumbs"))).toBe(false);
      expect(rules.find((r) => r.source === "/api/public/img/thumb")).toBeUndefined();

      expect(findCache("/assets/**")).toBe(
        "public, max-age=31536000, immutable",
      );
      expect(findCache("/fonts/*.woff2")).toBe(
        "public, max-age=31536000, immutable",
      );

      for (const swrSource of [
        "/*.@(png|jpg|jpeg|gif|webp|svg|ico)",
        "/legal/**",
        "/fonts/fonts.css",
      ]) {
        expect(findCache(swrSource), `Expected SWR on ${swrSource}`).toBe(
          "public, max-age=86400, stale-while-revalidate=604800",
        );
      }

      expect(findCache("/checkin/sw.js")).toBe(
        "no-cache, no-store, must-revalidate",
      );
      expect(findCache("/checkin/manifest.webmanifest")).toBe(
        "no-cache, no-store, must-revalidate",
      );
      expect(
        findCache("/training/**/*.@(mp4|mov|m4v|webm|pdf|html|jpg|jpeg|png|webp)"),
      ).toBe("public, max-age=604800");
    }
  });
});

/* ───────────────────────── F16: R5 whatsNew.ts ─────────────────── */

test.describe("R5: whatsNew.ts announces R2-R16 cleanly without R1 leaks", () => {
  test("whatsNew.ts documents R2-R16 without R1 preview entries", () => {
    const whatsNewSrc = readFileSync(
      path.join(REPO_ROOT, "src/layout/whatsNew.ts"),
      "utf8",
    );

    expect(whatsNewSrc).not.toMatch(/double-bezel|SparkLoginCreative|fantajia|bijinesu|og\.svg/i);
    expect(whatsNewSrc).toMatch(/chart|hover|scrub|google maps|keyboard|command palette|⌘K|security/i);
  });

  for (const persona of ["admin-multi", "client-single"] as const) {
    test(`Account menu -> What's new renders cleanly for ${persona}`, async ({
      page,
    }) => {
      const guards = attachCrashGuards(page);
      await openR2Route(page, {
        path: persona === "client-single" ? "/client-dashboard" : "/requests/list",
        readyText: persona === "client-single" ? "Dashboard" : "Master tracker",
        persona,
      });

      const accountBtn = page
        .getByRole("button", { name: /Account menu/i })
        .first();
      await expect(accountBtn).toBeVisible();
      await accountBtn.click();

      const whatsNewItem = page.getByRole("menuitem", { name: /What's new/i });
      await expect(whatsNewItem).toBeVisible();
      await whatsNewItem.click();

      await expect(
        page.getByRole("heading", { name: "What's new in Spark" }),
      ).toBeVisible();

      assertNoCrashes(guards);
    });
  }
});

/* ───────────────────────── F26: R1-Ported-Polish & Dropped-Scope Guardrails ── */

test.describe("F26: R1-Ported-Polish (.spark-card/Space Grotesk/signed-out redirect) & dropped-scope guardrails", () => {
  for (const targetRoute of ["/", "/client-dashboard"] as const) {
    test(`signed-out visit to ${targetRoute} redirects cleanly to /login with zero errors`, async ({
      page,
    }) => {
      const guards = attachCrashGuards(page);
      await seedSparkSession(page, {
        appearance: "light",
        authenticated: false,
      });
      await installSprintR2Mocks(page);

      await page.goto(targetRoute, { waitUntil: "domcontentloaded" });
      await expect(page).toHaveURL(/\/login$/);
      await expect(
        page.getByRole("heading", { name: "Sign in" }),
      ).toBeVisible({ timeout: 15_000 });
      await expect(
        page.getByText("Enter your email and we will send you a link."),
      ).toBeVisible();
      await expect(page.getByText(/Authentication required/i)).toHaveCount(0);

      assertNoCrashes(guards);
    });

    test(`stale-token visit to ${targetRoute} clears tokens and redirects cleanly to /login without ErrorBoundary crash`, async ({
      page,
    }) => {
      const guards = attachCrashGuards(page);
      await page.addInitScript(
        ({ tenantUuid, tenantId }) => {
          localStorage.clear();
          localStorage.setItem("@spark.appearance", "light");
          localStorage.setItem("@theme", "spark-v2");
          localStorage.setItem("@token", "stale-expired-jwt-token");
          localStorage.setItem("@tenantUuid", tenantUuid);
          localStorage.setItem("@tenantId", tenantId);
          localStorage.setItem("@legalAcceptedVersion", "2026-10");
        },
        { tenantUuid: TENANT_A.uuid, tenantId: TENANT_A.id },
      );
      await installSprintR2Mocks(page, { authMode: "stale" });

      await page.goto(targetRoute, { waitUntil: "domcontentloaded" });
      await expect(page).toHaveURL(/\/login$/, { timeout: 15_000 });
      await expect(
        page.getByRole("heading", { name: "Sign in" }),
      ).toBeVisible();
      await expect(page.getByText(/Authentication required/i)).toHaveCount(0);

      const storedToken = await page.evaluate(() =>
        localStorage.getItem("@token"),
      );
      expect(storedToken).toBeNull();
      assertNoCrashes(guards);
    });
  }

  for (const mode of ["light", "dark"] as const) {
    test(`flat .spark-card & Geist / Newsreader font tokens apply in ${mode} mode`, async ({
      page,
    }) => {
      const guards = attachCrashGuards(page);
      await openR2Route(page, {
        path: "/client-dashboard",
        readyText: "Dashboard",
        mode,
        persona: "client-single",
      });

      const styles = await page.evaluate(() => {
        const card = document.querySelector(".spark-card");
        const rootStyle = getComputedStyle(document.documentElement);
        const cardStyle = card ? getComputedStyle(card) : null;
        return {
          fontBody: rootStyle.getPropertyValue("--font-body").trim(),
          fontDisplay: rootStyle.getPropertyValue("--font-display").trim(),
          fontEditorial: rootStyle.getPropertyValue("--font-editorial").trim(),
          boxShadow: cardStyle?.boxShadow ?? "",
          dataTheme: document.documentElement.getAttribute("data-theme") ?? "",
        };
      });

      expect(styles.fontBody).toContain("Geist");
      // One typeface on every signed-in page, and lines instead of raised cards.
      expect(styles.fontDisplay).toContain("Geist");
      expect(styles.fontEditorial).toContain("Newsreader");
      expect(styles.boxShadow).toBe("none");
      expect(styles.dataTheme).not.toMatch(/fantajia|bijinesu/i);

      assertNoCrashes(guards);
    });
  }

  test("dropped R1 items (SparkLoginCreative, fantajia/bijinesu themes, legacy og.svg) stay absent while production social & icon tags are wired", () => {
    const indexHtml = readFileSync(path.join(REPO_ROOT, "index.html"), "utf8");
    const indexCss = readFileSync(path.join(REPO_ROOT, "src/index.css"), "utf8");
    const loginSrc = readFileSync(path.join(REPO_ROOT, "src/auth/Login.tsx"), "utf8");
    const appRoutesSrc = readFileSync(
      path.join(REPO_ROOT, "src/routes/AppRoutes.tsx"),
      "utf8",
    );

    expect(indexHtml).not.toMatch(/og\.svg/i);
    expect(indexHtml).toMatch(/href=["']\/favicon\.svg["']/i);
    expect(indexHtml).toMatch(/rel=["']apple-touch-icon["']/i);
    expect(indexHtml).toContain("https://client.igniteproductions.co/og-spark.jpg");
    expect(indexCss).not.toMatch(/@plugin\s+"daisyui\/theme"\s*\{[^}]*name:\s*"(?:fantajia|bijinesu)"/i);
    expect(loginSrc).not.toContain("SparkLoginCreative");
    expect(appRoutesSrc).not.toContain("SparkLoginCreative");
  });
});
