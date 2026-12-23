/**
 * A made-up check-in server for the ambassador page, and the steps an
 * ambassador takes on it. Every name, store and number here is invented.
 *
 * It answers the way the real one does where that matters to the page: which
 * recap a request lands on, by its key and `forceNew`, and `updated` when it
 * saved a recap it already had. `knowsKeys: false` is
 * a server that keeps no list of keys: a known key with `forceNew` is
 * answered from memory and nothing is saved, and without it the newest recap
 * is updated.
 */
import crypto from "node:crypto";
import zlib from "node:zlib";
import { expect, type BrowserContext, type Page, type Route } from "@playwright/test";

/** Where a page built with `npm run build:e2e` looks for its server. */
const API = "http://127.0.0.1:4173";
export const CODE = "ZZ-SAMPLE1";

type Json = Record<string, unknown>;
type Quantity = { productId: string; quantity: number };
export type RecapBody = {
  session: string;
  idempotencyKey: string;
  forceNew?: boolean;
  fieldValues: { customFieldId: string; value: string }[];
  files: { blobName: string }[];
  productSamples?: Quantity[];
  productSales?: Quantity[];
  totalEngagements?: number | null;
};
export type FiledRecap = {
  /** 1 for the first shift on this phone, 2 for the next. */
  shift: number;
  manager: string;
  samples: number[];
  sold: number[];
  engagements: number | null;
  /** Names of the photos on it. */
  photos: string[];
};
type Clock = { state: string; clockInAt: string | null; clockOutAt: string | null };
/** Return true when the request was dealt with. */
type Hook = (step: string, route: Route, body: Json) => Promise<boolean> | boolean;

const HEADERS = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "content-type, x-checkin-session",
  "access-control-allow-methods": "GET,POST,PUT,OPTIONS",
};
const reply = async (route: Route, status: number, json: unknown): Promise<true> => {
  await route
    .fulfill({
      status,
      headers: { ...HEADERS, "content-type": "application/json" },
      body: JSON.stringify(json),
    })
    .catch(() => undefined); // the page may be gone by now
  return true;
};
export const refuse = (route: Route, status: number, message = "Try again."): Promise<true> =>
  reply(route, status, { error: "refused", message });
export const noSignal = async (route: Route): Promise<true> => {
  await route.abort("internetdisconnected").catch(() => undefined);
  return true;
};

export class CheckinServer {
  recaps: FiledRecap[] = [];
  punches: { kind: string; at: string }[] = [];
  requests: { step: string; body: Json }[] = [];
  clock: Clock = { state: "not_started", clockInAt: null, clockOutAt: null };
  hook: Hook | null = null;
  private shift = 1;
  private photos = 0;
  private filedBy = new Map<string, FiledRecap>();

  constructor(private readonly options: { standing?: boolean; knowsKeys?: boolean } = {}) {}

  private session(): string {
    return `session-${String(this.shift).repeat(48)}`;
  }

  private context(signedIn: boolean): Json {
    const now = new Date();
    const two = (n: number) => String(n).padStart(2, "0");
    return {
      brand: { name: "Sample Brand", primaryColor: "#1c1917" },
      ...(this.options.standing ? { mode: "tenant" } : {}),
      event: {
        uuid: "11111111-1111-4111-8111-111111111111",
        name: "Corner Shop",
        address: "10 Example Rd, Sampletown, TX",
        startTime: null,
        endTime: null,
        date: `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`,
        eventType: { id: "4", name: "Sampling" },
      },
      template: {
        id: "77",
        name: "Sampling recap",
        productSamples: true,
        productSales: true,
        sampleQtyLabel: null,
        sampleQtyTotalLabel: null,
        coBrandSections: [],
        sections: [
          {
            id: "9",
            name: "Your shift",
            fields: [
              { id: "301", name: "Manager on duty", required: true, type: "text", options: [] },
              { id: "302", name: "Shopper quote", required: false, type: "long_text", options: [] },
            ],
          },
        ],
        products: [
          { id: "801", name: "Grape can", imageUrl: null },
          { id: "802", name: "Peach can", imageUrl: null },
        ],
      },
      photoBuckets: [],
      resources: [],
      photosOnly: false,
      timesheetOnly: false,
      ...(signedIn
        ? {
            session: {
              ambassadorName: "Sam",
              clock: this.clock,
              hasRecap: this.recaps.some((recap) => recap.shift === this.shift),
              pendingReview: true,
              stops: [],
              mileage: { enabled: false },
            },
          }
        : {}),
    };
  }

  private punch(body: Json): Json {
    const at = String(body.clockedInAt ?? body.clockedOutAt);
    if (body.kind === "in") {
      if (this.clock.state === "clocked_in") return { clock: this.clock, alreadyIn: true };
      this.clock = { state: "clocked_in", clockInAt: at, clockOutAt: null };
    } else {
      if (this.clock.state === "clocked_out") return { clock: this.clock, alreadyOut: true };
      this.clock = { ...this.clock, state: "clocked_out", clockOutAt: at };
    }
    this.punches.push({ kind: String(body.kind), at });
    return { clock: this.clock };
  }

  /** File or update a recap, and what the page is told. */
  private file(body: RecapBody): { status: number; json: Json } {
    const shift = Number(body.session.at(-1));
    const knowsKeys = this.options.knowsKeys ?? true;
    const forceNew = Boolean(body.forceNew && this.options.standing);
    const known = this.filedBy.get(body.idempotencyKey);
    const said = { success: true, message: "Recap submitted. Thanks!", pendingReview: true };
    const seen = { ...said, already: true, replayed: true };
    if (known && forceNew && !knowsKeys) return { status: 200, json: seen };

    const newest = this.recaps.filter((r) => r.shift === shift).at(-1);
    let recap = (knowsKeys && known) || (forceNew ? undefined : newest);
    if (!recap) {
      if (body.files.length === 0) {
        return { status: 400, json: { error: "needs_photo", message: "Add at least one photo of your event." } };
      }
      recap = { shift, manager: "", samples: [], sold: [], engagements: null, photos: [] };
      this.recaps.push(recap);
    }
    recap.manager = body.fieldValues.find((f) => f.customFieldId === "301")?.value ?? "";
    recap.samples = (body.productSamples ?? []).map((s) => s.quantity);
    // Left out means "keep what is there".
    if (body.productSales || !knowsKeys) recap.sold = (body.productSales ?? []).map((s) => s.quantity);
    recap.engagements = body.totalEngagements ?? null;
    for (const { blobName } of body.files) {
      const name = blobName.replace(/^.*\d+_/, "").replace(/\.\w+$/, "");
      if (!recap.photos.includes(name)) recap.photos.push(name);
    }
    this.filedBy.set(body.idempotencyKey, recap);
    return { status: 200, json: known && forceNew ? { ...seen, updated: true } : said };
  }

  /** The ambassador's next shift: nothing recorded yet. */
  nextShift(): void {
    this.clock = { state: "not_started", clockInAt: null, clockOutAt: null };
    this.shift += 1;
  }

  /** Take the recap in, without saying anything back yet. */
  takeRecap(body: Json): void {
    this.file(body as unknown as RecapBody);
  }

  private async answer(step: string, route: Route, body: Json): Promise<void> {
    switch (step) {
      case "load":
        await reply(route, 200, this.context(Boolean(route.request().headers()["x-checkin-session"])));
        return;
      case "identify":
        await reply(route, 200, { ...this.context(true), sessionToken: this.session() });
        return;
      case "clock":
        await reply(route, 200, this.punch(body));
        return;
      case "upload-url": {
        const blobName = `recap_files/${++this.photos}_${String(body.filename)}`;
        await reply(route, 200, { uploadUrl: `${API}/bucket/${blobName}`, blobName });
        return;
      }
      case "recap": {
        const { status, json } = this.file(body as unknown as RecapBody);
        await reply(route, status, json);
        return;
      }
      case "recap-check":
        await reply(route, 200, { items: [] });
        return;
      default:
        await reply(route, 200, { ok: true });
    }
  }

  async attach(context: BrowserContext): Promise<void> {
    await context.route((url) => url.hostname !== "127.0.0.1", (route) => route.abort());
    // The page itself can be served from the same address, so catch only the server's own paths.
    const isServer = (url: URL) => url.origin === API && /^\/(api|bucket)\//.test(url.pathname);
    await context.route(isServer, async (route) => {
      const request = route.request();
      if (request.method() === "OPTIONS") {
        await route.fulfill({ status: 204, headers: HEADERS });
        return;
      }
      const { pathname } = new URL(request.url());
      let step = "put-photo";
      let body: Json = { name: pathname };
      if (!pathname.startsWith("/bucket/")) {
        step = pathname.match(/^\/api\/public\/checkin\/[^/]+\/(.+?)\/?$/)?.[1] ?? "load";
        try {
          body = (request.postDataJSON() as Json | null) ?? {};
        } catch {
          body = {}; // a photo sent as a form
        }
      }
      this.requests.push({ step, body });
      if (this.hook && (await this.hook(step, route, body))) return;
      await this.answer(step, route, body);
    });
  }

  /** The bodies the page sent for one step. */
  sent(step: string): Json[] {
    return this.requests.filter((r) => r.step === step).map((r) => r.body);
  }
}

// ── A phone, and an ambassador using it ─────────────────────────────────────

export const PHONE = {
  viewport: { width: 390, height: 844 },
  isMobile: true,
  hasTouch: true,
  serviceWorkers: "block" as const,
  permissions: ["geolocation"],
  geolocation: { latitude: 30.1, longitude: -97.2 },
};

/** A small picture of noise, different every time. */
function picture(width = 60, height = 48): Buffer {
  const part = (type: string, data: Buffer) => {
    const typed = Buffer.concat([Buffer.from(type), data]);
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const check = Buffer.alloc(4);
    check.writeUInt32BE(zlib.crc32(typed) >>> 0);
    return Buffer.concat([length, typed, check]);
  };
  const row = width * 3 + 1;
  const pixels = crypto.randomBytes(row * height);
  for (let y = 0; y < height; y++) pixels[y * row] = 0;
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from("89504e470d0a1a0a", "hex"),
    part("IHDR", header),
    part("IDAT", zlib.deflateSync(pixels)),
    part("IEND", Buffer.alloc(0)),
  ]);
}

/** What this phone keeps, by name. */
export const kept = (page: Page): Promise<Record<string, string>> =>
  page.evaluate(() => Object.fromEntries(Object.entries({ ...window.localStorage })));

/** The photos on the open form: file name, and whether it is uploaded. */
async function formPhotos(page: Page): Promise<{ name: string; up: boolean }[]> {
  const rows = Object.entries(await kept(page))
    .filter(([key]) => key.includes("draftPhotos/"))
    .flatMap(([, value]) => JSON.parse(value) as { name: string; blobName: string | null }[]);
  return rows.map((row) => ({ name: row.name, up: Boolean(row.blobName) }));
}

/** Pick photos, and wait until the form has them. */
export async function addPhotos(page: Page, ...names: string[]): Promise<void> {
  await page
    .locator('input[type="file"][multiple]')
    .first()
    .setInputFiles(names.map((name) => ({ name: `${name}.png`, mimeType: "image/png", buffer: picture() })));
  for (const name of names) {
    await expect.poll(async () => (await formPhotos(page)).map((p) => p.name)).toContain(`${name}.png`);
  }
}

/** Wait until every photo on the form is uploaded. */
export const photosUploaded = (page: Page, timeout = 15_000) =>
  expect.poll(async () => (await formPhotos(page)).every((p) => p.up), { timeout }).toBe(true);

export async function signIn(page: Page): Promise<void> {
  await page.goto(`/checkin/${CODE}`);
  await page.locator("#checkin-first-name").fill("Sam");
  await page.locator("#checkin-last-name").fill("Sample");
  await page.locator("#checkin-phone").fill("5555550199");
  await page.getByRole("button", { name: "Start check-in" }).click();
  await expect(page.getByRole("button", { name: "Check in", exact: true }).first()).toBeVisible();
}

/** Check in and Check out ask for a held press; the keyboard does it in one. */
export async function tapClock(page: Page, name: "Check in" | "Check out"): Promise<void> {
  await page.getByRole("button", { name, exact: true }).first().press("Enter");
}

export async function checkIn(page: Page, server: CheckinServer): Promise<void> {
  await signIn(page);
  await tapClock(page, "Check in");
  await expect.poll(() => server.punches.length).toBe(1);
}

export const managerBox = (page: Page) => page.locator("#recap-field-301");
export const amountBox = (page: Page, name: string) =>
  page.getByRole("textbox", { name, exact: true });

export async function openRecap(page: Page, name: string | RegExp = "File recap"): Promise<void> {
  await page.getByRole("button", { name, exact: typeof name === "string" }).first().click();
  await expect(managerBox(page)).toBeVisible();
}

/** 40 and 15 samples, 12 and 7 sold, 55 people. */
export async function fillRecap(page: Page, manager = "Alex Sample"): Promise<void> {
  await managerBox(page).fill(manager);
  await page.locator("#recap-field-302").fill("Great taste");
  await amountBox(page, "Grape can samples").fill("40");
  await amountBox(page, "Peach can samples").fill("15");
  await amountBox(page, "Grape can units sold").fill("12");
  await amountBox(page, "Peach can units sold").fill("7");
  await page.locator("#recap-total-engagements").fill("55");
  await page.getByRole("button", { name: "No", exact: true }).click();
}

export const submitButton = (page: Page) =>
  page.getByRole("button", { name: /^(submit|save & send)/i }).last();

/** Submit, once the photos on the form are up. */
export async function submitRecap(page: Page): Promise<void> {
  await photosUploaded(page);
  await expect(submitButton(page)).toHaveText(/^Submit recap/);
  await submitButton(page).click();
}

export const waitingRecap = (page: Page) => page.getByTestId("checkin-waiting-recap");
export const refusedRecap = (page: Page) => page.getByTestId("checkin-refused-recap");
