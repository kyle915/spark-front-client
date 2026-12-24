import { expect, test, type Page } from "@playwright/test";
import {
  installMockGraphql,
  seedSparkSession,
  TENANT_A,
  TENANT_B,
} from "./fixtures/mockGraphql";

/** "Needs you" does not name its brand in the question, so it is the one to watch. */
const QUEUE = "RoiPacingQueriesTodayAttentionQueueQuery";
const RESULTS = "ClientHomeOverviewQuery";
/** Each brand and each person has one row of their own. */
const work = (owner: string) => ({
  todayAttentionQueue: {
    totalCount: 1,
    buckets: [
      {
        key: "missing_recaps",
        label: "Missing recaps",
        count: 1,
        items: [
          {
            bucket: "missing_recaps",
            title: `Recap due · Store of ${owner}`,
            subtitle: "Dec 18",
            severity: "low",
            actionUrl: "/recaps/missing",
            actionLabel: "Open",
            refId: `m-${owner}`,
          },
        ],
      },
    ],
  },
});

const person = (firstName: string, n: number) => ({
  __typename: "CustomUserType",
  id: `VXNlcjoxMDA${n}`,
  uuid: `99999999-9999-4999-8999-99999999999${n}`,
  email: `${firstName.toLowerCase()}@example.com`,
  firstName,
  lastName: "Person",
  username: firstName.toLowerCase(),
  image: null,
  role: {
    __typename: "RoleType",
    id: "Um9sZTox",
    uuid: "88888888-8888-4888-8888-888888888881",
    name: "admin",
  },
});
const FIRST = person("First", 1);
const SECOND = person("Second", 2);

interface Asked {
  name: string;
  brand: string;
  person: "first" | "second";
}

/**
 * Staff open the dashboard, and every answer to the first person and brand is
 * slow. Who they are is answered at once, unless `whoTakes` says how long; the
 * page then opens on what it remembers about them.
 */
async function openSlowly(page: Page, owner: (asked: Asked) => string, whoTakes = 0) {
  const asked: Asked[] = [];
  await page.setViewportSize({ width: 1440, height: 900 });
  await seedSparkSession(page, { appearance: "light", authenticated: true });
  if (whoTakes) {
    await page.addInitScript((me) => localStorage.setItem("@userSnapshot", JSON.stringify(me)), FIRST);
  }
  await installMockGraphql(page);
  await page.route(/graphql$/, async (route) => {
    const body = route.request().postDataJSON() as { operationName?: string; query?: string };
    const name = body.operationName ?? /(?:query|mutation)\s+(\w+)/.exec(body.query ?? "")?.[1] ?? "";
    if (name === "TokenAuth") {
      const token = { token: "second-token", refreshToken: "second-refresh" };
      return route.fulfill({
        json: { data: { tokenAuth: { success: true, errors: null, token } } },
      });
    }
    const headers = route.request().headers();
    const one: Asked = {
      name,
      brand: headers["x-spark-tenant"] ?? "",
      person: /second/.test(headers.authorization ?? "") ? "second" : "first",
    };
    asked.push(one);
    const early = one.person === "first" && one.brand !== TENANT_B.uuid;
    if (name === "MeQuery" && whoTakes) {
      if (one.person === "first") await new Promise((done) => setTimeout(done, whoTakes));
      return route
        .fulfill({ json: { data: { me: one.person === "first" ? FIRST : SECOND } } })
        .catch(() => {});
    }
    if (early && !/^(MeQuery|TenantQuery|legalStatusQuery)$/.test(name)) {
      await new Promise((done) => setTimeout(done, 3_000));
    }
    if (name === QUEUE) {
      return route.fulfill({ json: { data: work(owner(one)) } }).catch(() => {});
    }
    return route.fallback().catch(() => {});
  });
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await expect.poll(() => asked.some((a) => a.name === QUEUE), { timeout: 20_000 }).toBe(true);
  return asked;
}

async function signOut(page: Page) {
  await page.getByRole("button", { name: /account/i }).first().click();
  await page.getByRole("menuitem", { name: "Log out" }).click();
}

async function signInAsSecond(page: Page) {
  await page.getByRole("button", { name: "Use a password instead" }).click();
  await page.getByLabel("Email").fill("second@example.com");
  await page.getByLabel("Password").fill("made-up");
  await page.locator("button.signin-primary").click();
}

/** The name the page holds for whoever is signed in. */
const signedInAs = (page: Page) =>
  page.evaluate(
    () => (JSON.parse(localStorage.getItem("@userSnapshot") ?? "null") as { firstName?: string } | null)?.firstName,
  );

/** Every owner whose rows were on the page at any moment of the next seconds. */
async function ownersSeen(page: Page, ms: number) {
  const seen = new Set<string>();
  for (const end = Date.now() + ms; Date.now() < end; ) {
    const text = await page.evaluate(() => document.body.innerText);
    for (const [, owner] of text.matchAll(/Store of (\w+)/g)) seen.add(owner);
    await page.waitForTimeout(100);
  }
  return [...seen];
}

test("changing brand while the page loads never shows the other brand's work", async ({ page }) => {
  const asked = await openSlowly(page, (a) => (a.brand === TENANT_A.uuid ? "A" : "B"));
  await page.getByTestId("workspace-switcher-trigger").click();
  const brands = page.getByRole("listbox", { name: "Available workspaces" });
  await brands.getByRole("option", { name: /Summit Cold Brew/i }).click();
  // The new brand's results do not stand behind the reads of the one before.
  await expect
    .poll(() => asked.some((a) => a.name === RESULTS && a.brand === TENANT_B.uuid), { timeout: 1_500 })
    .toBe(true);
  expect(await ownersSeen(page, 6_000)).toEqual(["B"]);
});

test("the next person to sign in gets their own answers, not the last person's", async ({ page }) => {
  const asked = await openSlowly(page, (a) => a.person);
  await signOut(page);
  await signInAsSecond(page);
  await expect(page.getByTestId("dashboard-control-row")).toBeVisible({ timeout: 20_000 });
  expect(await ownersSeen(page, 6_000)).toEqual(["second"]);
  const names = (person: Asked["person"]) =>
    new Set(asked.filter((a) => a.person === person).map((a) => a.name));
  expect([...names("first")].filter((name) => !names("second").has(name))).toEqual([]);
});

/**
 * Signing out before the page knows who is signed in leaves that question open.
 * The next sign-in must not wait for it, nor take its answer.
 */
for (const { when, whoTakes, waitFor } of [
  { when: "long after the last person's name came back", whoTakes: 2_500, waitFor: 4_000 },
  { when: "while the last person's name is still on its way", whoTakes: 12_000, waitFor: 0 },
]) {
  test(`signing in ${when} works at once`, async ({ page }) => {
    await openSlowly(page, (a) => a.person, whoTakes);
    await signOut(page);
    await page.waitForTimeout(waitFor);
    await signInAsSecond(page);
    await expect(page.getByTestId("dashboard-control-row")).toBeVisible({ timeout: 6_000 });
    expect(await signedInAs(page)).toBe("Second");
    // The late answer about the first person changes nothing for the second.
    await page.waitForTimeout(Math.max(0, whoTakes - waitFor));
    expect(await signedInAs(page)).toBe("Second");
    await expect(page.getByTestId("dashboard-control-row")).toBeVisible();
  });
}

test("a sign-in that had ended does not block the next one", async ({ page }) => {
  await seedSparkSession(page, { appearance: "light", authenticated: true });
  await page.addInitScript((me) => localStorage.setItem("@userSnapshot", JSON.stringify(me)), FIRST);
  await installMockGraphql(page);
  await page.route(/graphql$/, async (route) => {
    const body = route.request().postDataJSON() as { operationName?: string; query?: string };
    const about = `${body.operationName ?? ""} ${body.query ?? ""}`;
    if (/TokenAuth/.test(about)) {
      const token = { token: "second-token", refreshToken: "second-refresh" };
      return route.fulfill({ json: { data: { tokenAuth: { success: true, errors: null, token } } } });
    }
    if (/RefreshToken/.test(about)) {
      return route.fulfill({
        json: { data: { refreshToken: { success: false, errors: null, token: null } } },
      });
    }
    if (/second/.test(route.request().headers().authorization ?? "")) return route.fallback();
    await new Promise((done) => setTimeout(done, 300));
    return route
      .fulfill({ json: { data: null, errors: [{ message: "Signature has expired" }] } })
      .catch(() => {});
  });
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await signInAsSecond(page);
  await expect(page.getByTestId("dashboard-control-row")).toBeVisible({ timeout: 10_000 });
});
