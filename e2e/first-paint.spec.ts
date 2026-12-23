import { expect, test, type Page } from "@playwright/test";
import { installMockGraphql, seedSparkSession } from "./fixtures/mockGraphql";

/**
 * The first frames of a visit: the page opens in the look it keeps, with no
 * dark flash and nothing fading. Sampled on every animation frame from the
 * moment the document starts, on a computer set to dark so a light result is
 * Spark's own choice. The other specs run with motion reduced, which hides
 * fades.
 */
test.use({ reducedMotion: "no-preference", colorScheme: "dark" });

type Frame = { light: boolean; background: string; fading: string[] };

declare global {
  interface Window {
    __frames: Frame[];
  }
}

async function recordFrames(page: Page): Promise<void> {
  await page.addInitScript(() => {
    window.__frames = [];
    const behind = (x: number, y: number): string => {
      let el = document.elementFromPoint(x, y);
      for (; el; el = el.parentElement) {
        const color = getComputedStyle(el).backgroundColor;
        if (color.startsWith("rgb(")) return color;
      }
      return "rgb(255, 255, 255)";
    };
    const sample = () => {
      if (document.body) {
        // Right of the sidebar, which is dark in both looks.
        const background = behind(700, 12);
        const [r, g, b] = (background.match(/\d+/g) ?? []).map(Number);
        window.__frames.push({
          light: (r + g + b) / 3 > 128,
          background,
          fading: document
            .getAnimations()
            .filter((a): a is CSSTransition => a instanceof CSSTransition)
            .filter((a) => /color|background|border|shadow/.test(a.transitionProperty))
            .map((a) => {
              const el = (a.effect as KeyframeEffect).target as HTMLElement;
              return `${a.transitionProperty} on ${el.tagName} ${el.className}`;
            }),
        });
      }
      requestAnimationFrame(sample);
    };
    requestAnimationFrame(sample);
  });
}

const frames = (page: Page) => page.evaluate(() => window.__frames);
const mode = (page: Page) =>
  page.evaluate(() => document.documentElement.getAttribute("data-spark-mode"));

async function openDashboard(page: Page): Promise<Frame[]> {
  await recordFrames(page);
  await installMockGraphql(page, { persona: "admin-multi" });
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
  await page.waitForTimeout(400);
  const seen = await frames(page);
  expect(seen.length).toBeGreaterThan(10);
  return seen;
}

test("the app opens light when nothing was chosen, and nothing fades", async ({ page }) => {
  await seedSparkSession(page, { appearance: "light", authenticated: true });
  await page.addInitScript(() => localStorage.removeItem("@spark.appearance"));
  const seen = await openDashboard(page);
  expect(await mode(page)).toBe("light");
  expect(seen.filter((f) => !f.light)).toEqual([]);
  expect(seen.flatMap((f) => f.fading)).toEqual([]);
});

test("the app opens dark for a person who chose dark, and nothing fades", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await seedSparkSession(page, { appearance: "dark", authenticated: true });
  const seen = await openDashboard(page);
  expect(await mode(page)).toBeNull();
  expect(seen.filter((f) => f.light)).toEqual([]);
  expect(seen.flatMap((f) => f.fading)).toEqual([]);
});

test("coming back from Google Calendar does not blink dark", async ({ page }) => {
  await seedSparkSession(page, { appearance: "light", authenticated: true });
  await page.addInitScript(() => localStorage.removeItem("@spark.appearance"));
  await recordFrames(page);
  await installMockGraphql(page, { persona: "admin-multi" });
  await page.goto("/auth/google-calendar/callback");
  await expect(page).toHaveURL(/\/settings\/calendar/);
  await page.waitForTimeout(600);
  expect(await mode(page)).toBe("light");
  expect((await frames(page)).filter((f) => !f.light)).toEqual([]);
});

test("with storage blocked the page opens light, up to the sign-in page", async ({ page }) => {
  await page.addInitScript(() => {
    Storage.prototype.getItem = () => {
      throw new DOMException("Storage is blocked", "SecurityError");
    };
  });
  await recordFrames(page);
  await installMockGraphql(page, { persona: "admin-multi" });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  expect((await frames(page)).filter((f) => !f.light)).toEqual([]);
});

test("pages outside the app keep their own look once they arrive", async ({ page }) => {
  await recordFrames(page);
  await installMockGraphql(page, { persona: "admin-multi" });
  await page.route("**/api/public/**", (route) =>
    route.fulfill({ status: 404, contentType: "application/json", body: "{}" }),
  );

  // Paper pages: light from the first frame, then off the app's light mode.
  for (const path of ["/login", "/forgot-password", "/checkin/ZZ-TEST01"]) {
    await page.goto(path);
    await expect.poll(() => mode(page), { message: path }).toBeNull();
    await page.waitForTimeout(300);
    expect((await frames(page)).filter((f) => !f.light), path).toEqual([]);
  }

  // These two are dark pages and stay dark from the first frame.
  for (const path of ["/onboarding", "/provider-submit/zz-test"]) {
    await page.goto(path);
    await page.waitForTimeout(300);
    expect(await mode(page), path).toBeNull();
    expect((await frames(page))[0].light, path).toBe(false);
  }
});
