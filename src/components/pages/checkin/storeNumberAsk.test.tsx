import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import RecapForm from "./RecapForm";
import type { Context, StoreNumberAsk } from "./checkinTypes";
import { FIELD_ES } from "./fieldLocale";
import type { StorageLike } from "./offlineClock";
import {
  enqueueRecap,
  flushPendingRecap,
  pendingRecapToDraftFields,
  type PendingRecap,
  type PhotoBlobStore,
} from "./offlineRecap";
import { sanitizePhotosOnlyContext } from "./photosOnlyCheckin";

const TEMPLATE = { id: "1", name: "Retail", productSamples: false, sections: [], products: [] };

const form = (props: Partial<Parameters<typeof RecapForm>[0]>) =>
  renderToStaticMarkup(
    <RecapForm
      code="LD-TEST01"
      token="tok-store-number"
      template={TEMPLATE}
      accent="#1c1917"
      brandName="Liquid Death"
      onCancel={() => {}}
      onSubmitted={async () => {}}
      onQueued={() => {}}
      {...props}
    />,
  );

describe("the optional store number box", () => {
  it("shows one short box, filled in when Spark knows the number", () => {
    const html = form({ storeNumberAsk: { number: "614" } });
    expect(html).toContain("Store number (optional)");
    expect(html).toContain("Spark already has this number.");
    expect(form({ storeNumberAsk: { number: "" } })).toContain("Skip it if you");
    expect(html).toMatch(/id="recap-store-number"[^>]*value="614"/);
    expect(html).not.toContain('id="recap-store-name"');
  });

  it("is not there when the server does not ask, or on a photos-only form", () => {
    expect(form({})).not.toContain("recap-store-number");
    const ask: StoreNumberAsk = { number: "" };
    expect(form({ storeNumberAsk: ask, photosOnly: true })).not.toContain("recap-store-number");
    const ctx = { mode: "tenant", photosOnly: true, brand: { name: "" }, storeNumberAsk: ask };
    expect(sanitizePhotosOnlyContext(ctx as unknown as Context).storeNumberAsk).toBeNull();
  });

  it("leaves Torch's required store boxes as they are", () => {
    const html = form({
      storeIdentity: { name: "Total Wine & More", number: "903" },
      storeNumberAsk: { number: "1" },
    });
    expect(html).toContain('id="recap-store-name"');
    expect(html).toContain("No store number (independent store)");
    expect(html).not.toContain("Store number (optional)");
    expect(html.match(/id="recap-store-number"/g)).toHaveLength(1);
  });

  it("has Spanish for every line it adds", () => {
    expect(FIELD_ES["Store number (optional)"]).toBeTruthy();
    expect(FIELD_ES["It's often on the receipt. Skip it if you're not sure."]).toBeTruthy();
    expect(FIELD_ES["Spark already has this number. Change it if it's wrong."]).toBeTruthy();
  });
});

function memoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => void map.set(k, v),
    removeItem: (k) => void map.delete(k),
  };
}

const noPhotos: PhotoBlobStore = {
  put: async () => {},
  get: async () => null,
  delete: async () => {},
};

async function sentAfterReconnect(typed: Partial<Parameters<typeof enqueueRecap>[0]>) {
  const storage = memoryStorage();
  await enqueueRecap(
    {
      code: "LD-TEST01",
      token: "tok",
      fieldValues: [],
      files: [
        { id: "p1", blobName: "b1", category: null, filename: "a.jpg", contentType: "image/jpeg" },
      ],
      productSamples: [],
      totalEngagements: null,
      ...typed,
    },
    storage,
    noPhotos,
  );
  const sent: Record<string, unknown>[] = [];
  await flushPendingRecap(
    {
      code: "LD-TEST01",
      postRecap: async (body) => {
        sent.push(body);
        return { ok: true, status: 200 };
      },
      putPhoto: async () => ({ blobName: "x" }),
    },
    storage,
    noPhotos,
  );
  expect(sent).toHaveLength(1);
  return sent[0];
}

describe("the store number on a recap filed offline", () => {
  it("is sent when the phone reconnects, with what the box was filled in with", async () => {
    const body = await sentAfterReconnect({ storeNumber: "615", storeNumberShown: "614" });
    expect(body).toMatchObject({ storeNumber: "615", storeNumberShown: "614" });
    expect(body).not.toHaveProperty("storeName");
  });

  it("still says so when the BA skipped it, and is absent when it was not asked", async () => {
    expect(await sentAfterReconnect({ storeNumber: "", storeNumberShown: "" })).toMatchObject({
      storeNumber: "",
      storeNumberShown: "",
    });
    const body = await sentAfterReconnect({});
    expect(body).not.toHaveProperty("storeNumber");
    expect(body).not.toHaveProperty("storeNumberShown");
  });

  it("comes back into the box when the BA reopens the queued recap", () => {
    const pending = {
      fieldValues: [],
      productSamples: [],
      files: [],
      storeNumber: "615",
      storeNumberShown: "614",
    } as unknown as PendingRecap;
    expect(pendingRecapToDraftFields(pending).store).toEqual({
      name: "",
      number: "615",
      noNumber: false,
    });
  });
});
