import { expect, test, type Page, type Route } from "@playwright/test";
import {
  addPhotos,
  amountBox,
  checkIn,
  CheckinServer,
  CODE,
  fillRecap,
  kept,
  managerBox,
  noSignal,
  openRecap,
  PHONE,
  photosUploaded,
  refuse,
  refusedRecap,
  signIn,
  submitButton,
  submitRecap,
  tapClock,
  waitingRecap,
  type RecapBody,
} from "./helpers/checkinServer";

// The check-in page in a store with weak signal: what an ambassador typed,
// tapped or photographed stays, and "sent" is said only when it was.

test.use(PHONE);

const recapBodies = (server: CheckinServer) => server.sent("recap") as unknown as RecapBody[];
const photoNamed = (body: Record<string, unknown>, name: string) =>
  String(body.name ?? body.filename).includes(name);

const clockWaits = (page: Page) => page.getByText(/^No service — we'll clock you/);

/** Submit with a photo still on its way. The page asks for a second tap. */
const submitWithoutWaiting = (page: Page) =>
  expect(async () => {
    if (await managerBox(page).isVisible()) await submitButton(page).click({ timeout: 1000 });
    await expect(managerBox(page)).toHaveCount(0, { timeout: 2000 });
  }).toPass({ timeout: 15_000 });

/** A gate for requests: they wait until it is opened. */
function gate() {
  let open: () => void = () => undefined;
  const opened = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { open, opened };
}

test("a recap that waits is sent with the same answers, units sold included", async ({ page, context }) => {
  const server = new CheckinServer();
  await server.attach(context);
  await checkIn(page, server);
  await openRecap(page);
  await fillRecap(page);
  await addPhotos(page, "one");
  server.hook = (step, route) => (step === "recap" ? refuse(route, 503) : false);
  await submitRecap(page);

  await expect(waitingRecap(page)).toContainText("Saved on your phone");
  await expect(page.getByText("Recap submitted")).toHaveCount(0);
  server.hook = null;
  await page.getByRole("button", { name: "Send now" }).click();
  await expect(waitingRecap(page)).toHaveCount(0);

  expect(server.recaps).toHaveLength(1);
  expect(server.recaps[0]).toMatchObject({
    manager: "Alex Sample",
    samples: [40, 15],
    sold: [12, 7],
    engagements: 55,
    photos: ["one"],
  });
  const [first, second] = recapBodies(server);
  expect(second).toEqual(first);
});

for (const knowsKeys of [true, false]) {
  const kind = knowsKeys ? "" : " (server without a list of keys)";

  test(`a late photo of the first recap leaves "File another" alone${kind}`, async ({ page, context }) => {
    test.setTimeout(60_000);
    const server = new CheckinServer({ standing: true, knowsKeys });
    await server.attach(context);
    await checkIn(page, server);
    await openRecap(page);
    await fillRecap(page);
    const held = gate();
    server.hook = async (step, _route, body) => {
      if (step === "put-photo" && photoNamed(body, "two")) await held.opened;
      return false;
    };
    await addPhotos(page, "one", "two");
    await expect(submitButton(page)).toHaveText("Submit without 1 photo");
    await submitWithoutWaiting(page);
    await expect.poll(() => server.recaps.length).toBe(1);
    await expect(waitingRecap(page)).toContainText("Recap sent. 1 photo still sending");

    await openRecap(page, /^file another/i);
    await expect(managerBox(page)).toHaveValue("");
    await fillRecap(page, "Second Person");
    await amountBox(page, "Grape can units sold").fill("3");
    await addPhotos(page, "three");
    await submitRecap(page);
    await expect.poll(() => server.recaps.length).toBe(2);
    held.open();
    await expect.poll(() => recapBodies(server).length, { timeout: 20_000 }).toBeGreaterThan(2);
    await expect(page.getByText(/still sending/)).toHaveCount(0);

    const [one, two] = server.recaps;
    expect(one).toMatchObject({ manager: "Alex Sample", sold: [12, 7] });
    expect(two).toMatchObject({ manager: "Second Person", sold: [3, 7], photos: ["three"] });
    expect(server.recaps).toHaveLength(2);
    if (knowsKeys) expect(one.photos).toEqual(["one", "two"]);
    // Not added, so not said to be sent. The photo stays on the phone.
    else await expect(refusedRecap(page)).toContainText("could not confirm that it arrived");
  });
}

test("a recap can be opened, filled in and kept when the signal goes before the check-in", async ({ page, context }) => {
  const server = new CheckinServer();
  await server.attach(context);
  await signIn(page);
  // The page fetches the form ahead of time.
  await expect
    .poll(() =>
      page.evaluate(() =>
        ["RecapForm-", "CoBrandRecapCards-", "VoiceRecapCard-", "SignaturePad-", "DropOffLocationsField-"].filter(
          (part) => !performance.getEntriesByType("resource").some((r) => r.name.includes(part)),
        ),
      ),
    )
    .toEqual([]);
  await context.setOffline(true);
  server.hook = (_step, route) => noSignal(route);
  await tapClock(page, "Check in");
  await openRecap(page);
  await fillRecap(page);
  await addPhotos(page, "one");
  await submitWithoutWaiting(page);
  await expect(waitingRecap(page)).toContainText("Saved on your phone");
  await tapClock(page, "Check out");

  await context.setOffline(false);
  server.hook = null;
  await expect.poll(() => server.recaps.map((r) => r.photos), { timeout: 30_000 }).toEqual([["one"]]);
  await expect.poll(() => server.punches.map((p) => p.kind)).toEqual(["in", "out"]);
  await expect(waitingRecap(page)).toHaveCount(0);
});

test("a photo that is turned down stays on the phone, and can be tried again", async ({ page, context }) => {
  test.setTimeout(90_000);
  const server = new CheckinServer({ standing: true });
  await server.attach(context);
  await checkIn(page, server);
  await openRecap(page);
  await fillRecap(page);
  server.hook = (step, route, body) =>
    step.startsWith("upload-photo") || (step === "put-photo" && photoNamed(body, "bad"))
      ? refuse(route, 415)
      : false;
  await addPhotos(page, "one", "bad");
  await submitWithoutWaiting(page);
  await expect.poll(() => server.recaps.map((r) => r.photos)).toEqual([["one"]]);
  const sendNow = page.getByRole("button", { name: "Send now" });
  await expect(async () => {
    if (await sendNow.isVisible()) await sendNow.click({ timeout: 1000 });
    await expect(refusedRecap(page)).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: 60_000 });
  await expect(refusedRecap(page)).toContainText("1 photo could not be added to it. It is still on this phone.");
  await page.screenshot({ path: test.info().outputPath("turned-down.png"), fullPage: true });

  server.hook = null;
  await page.getByRole("button", { name: "Try again" }).click();
  await expect.poll(() => server.recaps.map((r) => r.photos), { timeout: 20_000 }).toEqual([["one", "bad"]]);
  await expect(refusedRecap(page)).toHaveCount(0);
});

test("the answers of a sent recap leave the phone with the shift, or after a day and a half", async ({ page, context }) => {
  const server = new CheckinServer();
  await server.attach(context);
  const old = (hours: number) =>
    JSON.stringify({ v: 1, key: "k", at: Date.now() - hours * 3_600_000, draft: { v: 1, values: { "301": "Old Answer" } } });
  await context.addInitScript(
    ([late, recent]) => {
      if (window.localStorage.getItem("seeded")) return;
      window.localStorage.setItem("seeded", "1");
      window.localStorage.setItem("@spark.checkin.filed/OTHER-1/tail", late);
      window.localStorage.setItem("@spark.checkin.filed/OTHER-2/tail", recent);
    },
    [old(40), old(2)],
  );
  const copies = async () => Object.keys(await kept(page)).filter((key) => key.startsWith("@spark.checkin.filed/"));
  await checkIn(page, server);
  expect(await copies()).toEqual(["@spark.checkin.filed/OTHER-2/tail"]);
  await openRecap(page);
  await fillRecap(page);
  await addPhotos(page, "one");
  await submitRecap(page);
  await expect.poll(async () => (await copies()).length).toBe(2);

  // This link was switched off.
  server.hook = (step, route) => (step === "load" ? refuse(route, 404) : false);
  await page.reload();
  await expect(page.getByText("Alex Sample")).toHaveCount(0);
  await expect.poll(copies).toEqual(["@spark.checkin.filed/OTHER-2/tail"]);
});

test("a check-out made while the check-in still waits is kept, and both go in order", async ({ page, context }) => {
  const server = new CheckinServer();
  await server.attach(context);
  await signIn(page);
  await context.setOffline(true);
  server.hook = (_step, route) => noSignal(route);
  await tapClock(page, "Check in");
  await expect(clockWaits(page)).toBeVisible();
  await tapClock(page, "Check out");
  await expect(page.getByText(/ · Out .* saved on this device/)).toBeVisible();
  const saved = Object.entries(await kept(page));
  const timeOf = (part: string, field: string) =>
    String((JSON.parse(saved.find(([key]) => key.includes(part))?.[1] ?? "{}") as Record<string, string>)[field]);
  const tapped = {
    in: timeOf("pendingClock/", "clockedInAt"),
    out: timeOf("pendingClockOut/", "clockedOutAt"),
  };
  await page.screenshot({ path: test.info().outputPath("both-waiting.png"), fullPage: true });

  server.hook = null;
  await context.setOffline(false);
  await expect.poll(() => server.punches, { timeout: 20_000 }).toEqual([
    { kind: "in", at: tapped.in },
    { kind: "out", at: tapped.out },
  ]);
  await expect(clockWaits(page)).toHaveCount(0);
});

test("Try again opens the page once the signal is back, after parts of it could not load", async ({ page, context }) => {
  const server = new CheckinServer();
  await server.attach(context);
  let signal = false;
  await page.route(/\/assets\/LiveShiftCounterCard-.*\.js$/, (route) =>
    signal ? route.fallback() : route.abort("internetdisconnected"),
  );
  await signIn(page);
  await tapClock(page, "Check in");
  await expect(page.getByText("This page hit a snag")).toBeVisible();
  signal = true;
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("button", { name: "Check out", exact: true }).first()).toBeVisible();
  expect(server.punches.map((punch) => punch.kind)).toEqual(["in"]);
});

// Safari asks for the location again and again, and waits for the answer.
for (const leave of ["closed", "put away"] as const) {
  test(`a tap is kept when the page is ${leave} while the phone still asks for the location`, async ({ page, context }) => {
    const server = new CheckinServer();
    await server.attach(context);
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "geolocation", {
        value: { getCurrentPosition: () => undefined, watchPosition: () => 0, clearWatch: () => undefined },
      });
    });
    await signIn(page);
    for (const kind of ["in", "out"] as const) {
      await tapClock(page, kind === "in" ? "Check in" : "Check out");
      await expect(page.getByText(kind === "in" ? "Checking in…" : "Checking out…").first()).toBeVisible();
      const left = Date.now();
      if (leave === "closed") await page.reload();
      else {
        await page.evaluate(() => {
          Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
          document.dispatchEvent(new Event("visibilitychange"));
          Reflect.deleteProperty(document, "visibilityState");
        });
      }
      await expect.poll(() => server.punches.at(-1)?.kind, { timeout: 20_000 }).toBe(kind);
      expect(Date.parse(server.punches.at(-1)?.at ?? "")).toBeLessThanOrEqual(left);
      await expect(clockWaits(page)).toHaveCount(0);
    }
    expect(server.punches.map((punch) => punch.kind)).toEqual(["in", "out"]);
  });
}

test("a check-in the server could not record is kept with the time it was tapped", async ({ page, context }) => {
  const server = new CheckinServer();
  await server.attach(context);
  await signIn(page);
  server.hook = (step, route) =>
    step === "clock" ? refuse(route, 500, "Couldn't record that. Try again.") : false;
  await tapClock(page, "Check in");
  await expect(clockWaits(page)).toBeVisible();
  const tapped = server.sent("clock")[0].clockedInAt;
  server.hook = null;
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect.poll(() => server.punches).toEqual([{ kind: "in", at: tapped }]);
  // Once it is in, nothing on the page still says that it waits.
  await expect(clockWaits(page)).toHaveCount(0);
});

test("a check-in that waited shows as checked in once it is sent, also when the page cannot refresh", async ({ page, context }) => {
  const server = new CheckinServer();
  await server.attach(context);
  await signIn(page);
  const checkOut = page.getByRole("button", { name: "Check out", exact: true }).first();
  server.hook = (step, route) => (step === "clock" ? refuse(route, 503) : false);
  await tapClock(page, "Check in");
  await expect(clockWaits(page)).toBeVisible();
  // The check-in gets through, and nothing after it does.
  server.hook = (step, route) => (step === "load" ? refuse(route, 503) : false);
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect.poll(() => server.punches.length).toBe(1);
  await expect(clockWaits(page)).toHaveCount(0);
  await expect(checkOut).toBeVisible();
  await expect(page.getByText("You are not checked in yet")).toHaveCount(0);

  // The same when it is sent as the page opens again.
  server.nextShift();
  server.hook = null;
  await page.evaluate(() => window.localStorage.clear());
  await signIn(page);
  server.hook = (step, route) => (step === "clock" ? refuse(route, 503) : false);
  await tapClock(page, "Check in");
  await expect(clockWaits(page)).toBeVisible();
  server.hook = async (step, route) => {
    if (step !== "load") return false;
    await expect.poll(() => server.punches.length).toBe(2);
    return refuse(route, 503);
  };
  await page.reload();
  await expect(checkOut).toBeVisible();
  await expect(page.getByText("You are not checked in yet")).toHaveCount(0);
});

test("the check-out slide reads in full next to Edit recap and File another", async ({ page, context }) => {
  const server = new CheckinServer({ standing: true });
  await server.attach(context);
  await checkIn(page, server);
  await openRecap(page);
  await fillRecap(page);
  await addPhotos(page, "one");
  await submitRecap(page);
  const slide = page.getByRole("button", { name: "Check out", exact: true }).first();
  await expect(slide).toBeVisible();
  const label = (await slide.getByText("Slide to check out").boundingBox())!;
  const handle = (await slide.locator(".spark-swipe-thumb").boundingBox())!;
  // One line of text, and clear of the handle (24px of it is padding).
  expect(label.height).toBeLessThan(30);
  expect(label.x + 24).toBeGreaterThan(handle.x + handle.width);
  const edit = (await page.getByRole("button", { name: "Edit recap" }).first().boundingBox())!;
  const another = (await page.getByRole("button", { name: "File another" }).first().boundingBox())!;
  expect(edit.y).toBe(another.y);
  const digit = page.locator(".spark-checkin-step-bar").getByText("4", { exact: true }).first();
  await expect(digit).toHaveCSS("font-size", "12px");
  await page.screenshot({ path: test.info().outputPath("recap-in.png") });
});

test("Edit recap opens with the answers that were sent", async ({ page, context }) => {
  const server = new CheckinServer();
  await server.attach(context);
  await checkIn(page, server);
  await openRecap(page);
  await fillRecap(page);
  await addPhotos(page, "one");
  await submitRecap(page);
  await expect.poll(() => server.recaps.length).toBe(1);

  await openRecap(page, "Edit recap");
  await expect(page.getByText("This is the recap you already sent.")).toBeVisible();
  await expect(managerBox(page)).toHaveValue("Alex Sample");
  await expect(amountBox(page, "Peach can samples")).toHaveValue("15");
  await expect(amountBox(page, "Grape can units sold")).toHaveValue("12");
  await page.screenshot({ path: test.info().outputPath("edit-recap.png"), fullPage: true });
  await managerBox(page).fill("Robin Sample");
  await submitRecap(page);
  await expect.poll(() => server.recaps[0].manager).toBe("Robin Sample");
  expect(server.recaps).toHaveLength(1);
  expect(server.recaps[0]).toMatchObject({ samples: [40, 15], sold: [12, 7], engagements: 55, photos: ["one"] });

  // Nothing of it leaves this phone other than the recap itself.
  const copy = Object.keys(await kept(page)).filter((key) => key.includes("filed/"));
  expect(copy).toHaveLength(1);
});

test("Edit recap on another phone says first that sending replaces the recap", async ({ page, context }) => {
  const server = new CheckinServer();
  await server.attach(context);
  await checkIn(page, server);
  await openRecap(page);
  await fillRecap(page);
  await addPhotos(page, "one");
  await submitRecap(page);
  await expect.poll(() => server.recaps.length).toBe(1);
  // The other phone: same shift, no copy.
  await page.evaluate(() => {
    for (const key of Object.keys(window.localStorage)) {
      if (key.includes("filed/")) window.localStorage.removeItem(key);
    }
  });
  await page.reload();

  await page.getByRole("button", { name: "Edit recap", exact: true }).first().click();
  await expect(page.getByRole("heading", { name: "This replaces the recap you already sent" })).toBeVisible();
  await expect(managerBox(page)).toHaveCount(0);
  await page.screenshot({ path: test.info().outputPath("replaces.png"), fullPage: true });
  await page.getByRole("button", { name: "Keep the recap I sent" }).click();
  await page.getByRole("button", { name: "Edit recap", exact: true }).first().click();
  await page.getByRole("button", { name: "Open a blank recap" }).click();
  await expect(managerBox(page)).toHaveValue("");
  expect(server.recaps[0].manager).toBe("Alex Sample");
});

test("a photo still uploading is kept when the recap has to wait", async ({ page, context }) => {
  const server = new CheckinServer();
  await server.attach(context);
  await checkIn(page, server);
  await openRecap(page);
  await fillRecap(page);
  const held = gate();
  let down = true;
  server.hook = async (step, route, body) => {
    if (step === "put-photo" && photoNamed(body, "two")) await held.opened;
    return step === "recap" && down ? refuse(route, 500) : false;
  };
  await addPhotos(page, "one", "two");
  await expect(submitButton(page)).toHaveText("Submit without 1 photo");
  await submitWithoutWaiting(page);
  await expect(waitingRecap(page)).toContainText("Saved on your phone");
  await expect(waitingRecap(page)).toContainText("2");
  down = false;
  held.open();
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect.poll(() => server.recaps[0]?.photos.slice().sort(), { timeout: 20_000 }).toEqual(["one", "two"]);
  await expect(waitingRecap(page)).toHaveCount(0);
});

for (const status of [429, 503]) {
  test(`photos wait as long as the photo service answers ${status}`, async ({ page, context }) => {
    test.setTimeout(120_000);
    const server = new CheckinServer();
    await server.attach(context);
    await checkIn(page, server);
    await openRecap(page);
    await fillRecap(page);
    await context.setOffline(true);
    server.hook = (_step, route) => noSignal(route);
    await addPhotos(page, "one");
    await expect(submitButton(page)).toHaveText("Save & send when back online");
    await submitButton(page).click();
    await expect(waitingRecap(page)).toBeVisible();

    let asked = 0;
    server.hook = (step, route) => {
      if (step !== "upload-url") return false;
      asked++;
      return refuse(route, status, "Too many attempts. Wait a few minutes and try again.");
    };
    await context.setOffline(false);
    // More rounds than a photo that is turned down gets.
    for (let round = 1; round <= 4; round++) {
      await expect.poll(() => asked, { timeout: 25_000 }).toBeGreaterThanOrEqual(round * 3);
      const button = page.getByRole("button", { name: "Send now" });
      await expect(button).toBeEnabled({ timeout: 15_000 });
      await button.click();
    }
    expect(server.recaps).toHaveLength(0);
    await expect(waitingRecap(page)).toBeVisible();
    server.hook = null;
    await expect.poll(() => server.recaps[0]?.photos, { timeout: 45_000 }).toEqual(["one"]);
    await expect(page.getByText(/couldn't upload/i)).toHaveCount(0);
  });
}

test("after one photo runs out of time the rest go up one at a time", async ({ page, context }) => {
  const server = new CheckinServer();
  await server.attach(context);
  await page.clock.install();
  await checkIn(page, server);
  await openRecap(page);
  let slow = true;
  let open = 0;
  let most = 0;
  server.hook = async (step) => {
    if (step !== "put-photo") return false;
    // Too slow to finish: the page has to stop waiting by itself.
    if (slow) return new Promise<boolean>(() => undefined);
    most = Math.max(most, ++open);
    await new Promise((resolve) => setTimeout(resolve, 300));
    open--;
    return false;
  };
  await addPhotos(page, "one", "two", "three", "four", "five");
  await expect.poll(() => server.sent("put-photo").length).toBe(3);
  slow = false;
  await page.clock.fastForward("01:00");
  await expect.poll(() => server.sent("put-photo").length).toBeGreaterThan(3);
  await expect(async () => {
    // On to the next automatic try, but never in the middle of an upload.
    if (open === 0) await page.clock.fastForward("00:10");
    await photosUploaded(page, 1500);
  }).toPass({ timeout: 25_000 });
  expect(most).toBe(1);
});

test("with the photo service down the recap can still be saved to send later", async ({ page, context }) => {
  test.setTimeout(60_000);
  const server = new CheckinServer();
  await server.attach(context);
  await checkIn(page, server);
  await openRecap(page);
  await fillRecap(page);
  server.hook = (step, route) => (step.startsWith("upload") ? refuse(route, 500, "Couldn't upload that photo. Try again.") : false);
  await addPhotos(page, "one");
  await expect(submitButton(page)).toHaveText("Save & send later", { timeout: 20_000 });
  await expect(page.getByText(/submit with photos missing/i)).toHaveCount(0);
  await page.screenshot({ path: test.info().outputPath("service-down.png"), fullPage: true });
  await submitButton(page).click();
  await expect(waitingRecap(page)).toContainText("Saved on your phone");
  server.hook = null;
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect.poll(() => server.recaps[0]?.photos, { timeout: 30_000 }).toEqual(["one"]);
});

test("hours sent with no signal are not called sent, and stay in the boxes", async ({ page, context }) => {
  const server = new CheckinServer();
  await server.attach(context);
  await signIn(page);
  await openRecap(page, /file recap/i);
  await fillRecap(page);
  await addPhotos(page, "one");
  await submitRecap(page);
  await expect(page.getByTestId("checkin-report-hours-card")).toBeVisible();

  const card = page.getByTestId("checkin-report-hours-card");
  await card.locator('input[type="time"]').nth(0).fill("09:00");
  await card.locator('input[type="time"]').nth(1).fill("13:00");
  server.hook = (_step, route) => noSignal(route);
  await card.getByRole("button", { name: /hours/i }).click();
  await expect(card.getByText("Not sent. Check your signal and try again.")).toBeVisible();
  await expect(card.locator('input[type="time"]').nth(0)).toHaveValue("09:00");
  await page.screenshot({ path: test.info().outputPath("hours-not-sent.png"), fullPage: true });
  await page.getByTestId("checkin-flag-wrong-store").click();
  await page.locator('input[type="text"]').last().fill("22 Example St");
  await page.getByRole("button", { name: "Flag for lead", exact: true }).click();
  await expect(page.getByText("Not sent. Check your signal and try again.")).toHaveCount(2);

  server.hook = null;
  await page.getByRole("button", { name: "Flag for lead", exact: true }).click();
  await expect(page.getByText(/Flagged for your lead/)).toBeVisible();
  await card.getByRole("button", { name: /hours/i }).click();
  await expect(page.getByText(/hours sent/i).first()).toBeVisible();
  expect(server.sent("report-hours").at(-1)).toMatchObject({ startTime: "09:00", endTime: "13:00" });
});

/** From now on the answer to `step` starts and never ends. */
const stall = (step: string) => {
  const real = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const response = await real(input, init);
    if (!String(input instanceof Request ? input.url : input).endsWith(`/${step}`)) return response;
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('{"clo'));
        init?.signal?.addEventListener("abort", () => controller.error(new DOMException("Stopped", "AbortError")));
      },
    });
    return new Response(body, { status: response.status, headers: response.headers });
  };
};

test("an answer that stops half way does not hold up the check-in or the recap", async ({ page, context }) => {
  test.setTimeout(120_000);
  const server = new CheckinServer();
  await server.attach(context);
  await signIn(page);
  await page.evaluate(stall, "clock");
  await tapClock(page, "Check in");
  await expect(clockWaits(page)).toBeVisible({ timeout: 35_000 });
  await page.reload();
  await expect(page.getByRole("button", { name: "Check out", exact: true }).first()).toBeVisible();
  expect(server.punches).toHaveLength(1);

  await openRecap(page);
  await fillRecap(page);
  await addPhotos(page, "one");
  await photosUploaded(page);
  await page.evaluate(stall, "recap");
  await submitButton(page).click();
  await expect(waitingRecap(page)).toContainText("Saved on your phone", { timeout: 45_000 });
  await page.reload();
  // The page cannot know that it arrived, so it sends it again: same recap.
  await expect.poll(() => server.sent("recap").length, { timeout: 20_000 }).toBeGreaterThan(1);
  await expect(page.getByRole("button", { name: "Edit recap", exact: true }).first()).toBeVisible();
  await expect(waitingRecap(page)).toHaveCount(0);
  expect(server.recaps).toHaveLength(1);
  expect(server.recaps[0]).toMatchObject({ manager: "Alex Sample", sold: [12, 7], photos: ["one"] });
});

for (const knowsKeys of [true, false]) {
  const kind = knowsKeys ? "" : " (server without a list of keys)";
  test(`"File another" cut off on its way is not filed twice${kind}`, async ({ page, context }) => {
    test.setTimeout(60_000);
    const server = new CheckinServer({ standing: true, knowsKeys });
    await server.attach(context);
    await checkIn(page, server);
    await openRecap(page);
    await fillRecap(page);
    await addPhotos(page, "one");
    await submitRecap(page);
    await expect.poll(() => server.recaps.length).toBe(1);
    await openRecap(page, /^file another/i);
    await fillRecap(page, "Second Person");
    await addPhotos(page, "two");
    let cut: Promise<unknown> | null = null;
    server.hook = (step, route: Route, body) => {
      if (step !== "recap" || cut) return false;
      server.takeRecap(body);
      cut = page.close().then(() => noSignal(route));
      return cut.then(() => true);
    };
    await submitRecap(page).catch(() => undefined);
    await expect.poll(() => server.recaps.length).toBe(2);
    await cut;

    const again = await context.newPage();
    await again.goto(`/checkin/${CODE}`);
    await expect.poll(() => recapBodies(server).length, { timeout: 25_000 }).toBeGreaterThan(2);
    await expect(waitingRecap(again)).toHaveCount(0);
    const keys = new Set(recapBodies(server).map((b) => b.idempotencyKey));
    expect(keys.size).toBe(2);
    expect(server.recaps.map((r) => r.manager)).toEqual(["Alex Sample", "Second Person"]);
    expect(server.recaps[1].photos).toEqual(["two"]);
  });
}

test("a refused recap opens with everything in it, and can be fixed", async ({ page, context }) => {
  test.setTimeout(60_000);
  const server = new CheckinServer({ standing: true });
  await server.attach(context);
  await checkIn(page, server);
  await openRecap(page);
  await fillRecap(page);
  await addPhotos(page, "one");
  server.hook = (step, route) => (step === "recap" ? refuse(route, 503) : false);
  await submitRecap(page);
  await expect(waitingRecap(page)).toBeVisible();
  server.hook = (step, route) => (step === "recap" ? refuse(route, 400, "Add the receipt photo.") : false);
  await page.getByRole("button", { name: "Send now" }).click();
  await expect(refusedRecap(page)).toContainText("Add the receipt photo");
  await page.screenshot({ path: test.info().outputPath("refused.png"), fullPage: true });

  server.hook = null;
  await refusedRecap(page).getByRole("button", { name: "Edit & fix" }).click();
  await expect(managerBox(page)).toHaveValue("Alex Sample");
  await expect(amountBox(page, "Grape can units sold")).toHaveValue("12");
  await addPhotos(page, "receipt");
  await submitRecap(page);
  await expect.poll(() => server.recaps.map((r) => [r.manager, r.photos.slice().sort()])).toEqual([
    ["Alex Sample", ["one", "receipt"]],
  ]);
  await expect(refusedRecap(page)).toHaveCount(0);
});

test("a refused recap stays when the next shift's recap has to wait", async ({ page, context }) => {
  test.setTimeout(60_000);
  const server = new CheckinServer({ standing: true });
  await server.attach(context);
  await checkIn(page, server);
  await openRecap(page);
  await fillRecap(page);
  await addPhotos(page, "one");
  server.hook = (step, route) => (step === "recap" ? refuse(route, 503) : false);
  await submitRecap(page);
  await expect(waitingRecap(page)).toBeVisible();
  server.hook = (step, route) => (step === "recap" ? refuse(route, 400, "Add the receipt photo.") : false);
  await page.getByRole("button", { name: "Send now" }).click();
  await expect(refusedRecap(page)).toBeVisible();

  // The next shift, on the same link.
  server.hook = (step, route) => (step === "recap" ? refuse(route, 503) : false);
  server.nextShift();
  await page.getByRole("button", { name: /new shift|another gig/i }).first().click();
  await page.getByRole("button", { name: "Start check-in" }).click();
  await tapClock(page, "Check in");
  await expect.poll(() => server.punches.length).toBe(2);
  await openRecap(page);
  await expect(managerBox(page)).toHaveValue("");
  await fillRecap(page, "Second Person");
  await addPhotos(page, "two");
  await submitRecap(page);

  await expect(waitingRecap(page)).toHaveCount(1);
  await expect(refusedRecap(page)).toContainText("Add the receipt photo");
  await page.screenshot({ path: test.info().outputPath("refused-and-waiting.png"), fullPage: true });
  server.hook = null;
  await waitingRecap(page).getByRole("button", { name: "Send now" }).click();
  await expect.poll(() => server.recaps.map((r) => r.manager)).toEqual(["Second Person"]);

  // Fixed later, it is filed for its own shift.
  await refusedRecap(page).getByRole("button", { name: "Edit & fix" }).click();
  await expect(managerBox(page)).toHaveValue("Alex Sample");
  await expect(amountBox(page, "Grape can units sold")).toHaveValue("12");
  await addPhotos(page, "receipt");
  await submitRecap(page);
  await expect(refusedRecap(page)).toHaveCount(0);
  await expect.poll(() => server.recaps).toMatchObject([
    { shift: 2, manager: "Second Person", photos: ["two"] },
    { shift: 1, manager: "Alex Sample", sold: [12, 7], photos: ["one", "receipt"] },
  ]);
  // And the shift on screen still has its own recap to edit.
  await openRecap(page, "Edit recap");
  await expect(managerBox(page)).toHaveValue("Second Person");
});

test("an edit made while the older copy waits is the one that counts", async ({ page, context }) => {
  test.setTimeout(60_000);
  const server = new CheckinServer();
  await server.attach(context);
  await checkIn(page, server);
  await openRecap(page);
  await fillRecap(page);
  await addPhotos(page, "one");
  server.hook = (step, route) => (step === "recap" ? refuse(route, 503) : false);
  await submitRecap(page);
  await expect(waitingRecap(page)).toBeVisible();
  await openRecap(page, "Edit saved recap");
  await expect(managerBox(page)).toHaveValue("Alex Sample");
  await expect(amountBox(page, "Grape can units sold")).toHaveValue("12");
  await managerBox(page).fill("Robin Sample");
  await amountBox(page, "Grape can units sold").fill("30");
  // The signal is back while the form is open, and the older copy leaves.
  server.hook = null;
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect.poll(() => server.recaps.map((r) => r.manager)).toEqual(["Alex Sample"]);
  await submitRecap(page);
  await expect(page.getByRole("button", { name: "Edit recap", exact: true }).first()).toBeVisible();
  await expect(waitingRecap(page)).toHaveCount(0);
  expect(server.recaps).toHaveLength(1);
  expect(server.recaps[0]).toMatchObject({ manager: "Robin Sample", sold: [30, 7], photos: ["one"] });
});

test("the receipt counts the photos that are in, and says one is on its way", async ({ page, context }) => {
  test.setTimeout(60_000);
  const server = new CheckinServer();
  await server.attach(context);
  await checkIn(page, server);
  await openRecap(page);
  await fillRecap(page);
  server.hook = (step, route, body) =>
    step.startsWith("upload") && photoNamed(body, "two") ? refuse(route, 503) : false;
  await addPhotos(page, "one");
  await photosUploaded(page);
  await addPhotos(page, "two");
  await expect(submitButton(page)).toHaveText("Submit without 1 photo", { timeout: 20_000 });
  await submitWithoutWaiting(page);
  await expect.poll(() => server.recaps[0]?.photos).toEqual(["one"]);
  await expect(waitingRecap(page)).toContainText("Recap sent. 1 photo still sending");
  await tapClock(page, "Check out");
  await expect.poll(() => server.punches.length).toBe(2);
  await expect(page.getByText("Photos filed").locator("..")).toContainText("1");
  await expect(waitingRecap(page)).toContainText("1 photo still sending");
  await expect(page.getByText(/Synced$/)).toHaveCount(0);
  await page.screenshot({ path: test.info().outputPath("photo-on-its-way.png"), fullPage: true });

  server.hook = null;
  await waitingRecap(page).getByRole("button", { name: "Send now" }).click();
  await expect.poll(() => server.recaps[0].photos, { timeout: 20_000 }).toEqual(["one", "two"]);
  expect(server.recaps[0]).toMatchObject({ sold: [12, 7], samples: [40, 15] });
  await expect(waitingRecap(page)).toHaveCount(0);
});

test("the shift stays on screen when a refresh fails, and a failed first load can be tried again", async ({ page, context }) => {
  const server = new CheckinServer();
  await server.attach(context);
  server.hook = (step, route) => (step === "load" ? refuse(route, 500, "Couldn't load this check-in. Try again.") : false);
  await page.goto(`/checkin/${CODE}`);
  await expect(page.getByRole("heading", { name: "Couldn't load this check-in" })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText(/isn't active/)).toHaveCount(0);
  await page.screenshot({ path: test.info().outputPath("load-failed.png") });
  server.hook = null;
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.locator("#checkin-first-name")).toBeVisible();

  await signIn(page);
  server.hook = (step, route) => (step === "load" ? refuse(route, 500) : false);
  await tapClock(page, "Check in");
  await expect.poll(() => server.punches.length).toBe(1);
  await expect(page.getByRole("button", { name: "Check out", exact: true }).first()).toBeVisible();
  await expect(page.getByText(/isn't active|couldn't load/i)).toHaveCount(0);
});
