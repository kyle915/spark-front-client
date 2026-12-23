import { describe, expect, it } from "vitest";
import type { StorageLike } from "./offlineClock";
import {
  CHANGE_NOT_CONFIRMED_MESSAGE,
  clearPendingRecap,
  clearRecapRejection,
  discardPendingRecap,
  enqueueRecap,
  FILED_MAX_AGE_MS,
  filedRecapKey,
  flushPendingRecap,
  forgetFiledRecap,
  forgetOldFiledRecaps,
  memoryPhotoStore,
  pendingRecapBanner,
  pendingRecapKey,
  readFiledRecap,
  readPendingRecap,
  readPendingRecaps,
  settleSentRecap,
  type RecapPostResult,
} from "./offlineRecap";
import { openRecapDraft, writeDraft, type RecapDraft } from "./recapDraft";

// Every recap waiting on the phone has a row and a key of its own, and can
// only ever land on its own recap. Checked against both servers the page may
// meet: one that keeps a list of keys and one that does not.

class MemoryStorage implements StorageLike {
  private store = new Map<string, string>();
  get length() {
    return this.store.size;
  }
  key(i: number) {
    return [...this.store.keys()][i] ?? null;
  }
  getItem(key: string) {
    return this.store.get(key) ?? null;
  }
  setItem(key: string, value: string) {
    this.store.set(key, value);
  }
  removeItem(key: string) {
    this.store.delete(key);
  }
}

const CODE = "ZZ-ROWS1";
const TOKEN = "session-one-aaaaaaaaaaaaaaaaaaaaaaaaaaaa";
const NEXT = "session-two-bbbbbbbbbbbbbbbbbbbbbbbbbbbb";

type Body = {
  session: string;
  idempotencyKey: string;
  forceNew?: boolean;
  ownKey?: boolean;
  latePhotos?: boolean;
  latePhotoBlobs?: string[];
  shiftLabel?: string;
  fieldValues: { value: string }[];
  files: { blobName: string }[];
  productSales?: { quantity: number }[];
};
type Filed = { session: string; answer: string; sold: number[]; photos: string[] };

function recapServer(kind: "keeps keys" | "keeps no keys" | "says updated") {
  const recaps: Filed[] = [];
  const byKey = new Map<string, Filed>();
  const bodies: Body[] = [];
  const answer = (raw: Record<string, unknown>): RecapPostResult => {
    const body = raw as Body;
    bodies.push(body);
    const known = byKey.get(body.idempotencyKey);
    const seen: RecapPostResult = { ok: true, status: 200, already: true, replayed: true };
    if (kind === "keeps no keys" && known && body.forceNew) return seen;
    const own = recaps.filter((r) => r.session === body.session);
    let recap =
      (kind !== "keeps no keys" && known) || (body.forceNew ? undefined : own.at(-1));
    if (!recap) {
      recap = { session: body.session, answer: "", sold: [], photos: [] };
      recaps.push(recap);
    }
    recap.answer = body.fieldValues[0].value;
    recap.sold = (body.productSales ?? []).map((s) => s.quantity);
    recap.photos = [...new Set([...recap.photos, ...body.files.map((f) => f.blobName)])];
    byKey.set(body.idempotencyKey, recap);
    if (!known || !body.forceNew) return { ok: true, status: 200 };
    return kind === "says updated" ? { ...seen, updated: true } : seen;
  };
  return { recaps, bodies, answer };
}

const photo = (id: string, blobName: string | null = null) => ({
  id,
  blobName,
  category: null,
  filename: `${id}.jpg`,
  contentType: "image/jpeg",
});
const file = (name: string) => new File(["x"], `${name}.jpg`, { type: "image/jpeg" });

function phone() {
  const storage = new MemoryStorage();
  const photos = memoryPhotoStore();
  return {
    storage,
    photos,
    rows: () => readPendingRecaps(CODE, storage),
    queue: (key: string, answer: string, extra: Partial<Parameters<typeof enqueueRecap>[0]> = {}) =>
      enqueueRecap(
        {
          id: key,
          code: CODE,
          token: TOKEN,
          fieldValues: [{ customFieldId: "f1", value: answer }],
          files: [photo(`${key}-a`, `${key}-a`)],
          productSamples: [{ productId: "p1", quantity: 40 }],
          productSales: [{ productId: "p1", quantity: 12 }],
          totalEngagements: 55,
          ...extra,
        },
        storage,
        photos,
      ),
    flush: (
      postRecap: (body: Record<string, unknown>) => RecapPostResult | Promise<RecapPostResult>,
      putPhoto: (f: File) => Promise<{ blobName: string }> = async (f) => ({
        blobName: f.name.replace(".jpg", ""),
      }),
    ) =>
      flushPendingRecap(
        { code: CODE, postRecap: async (body) => postRecap(body), putPhoto },
        storage,
        photos,
      ),
  };
}

describe("a recap that waits", () => {
  it("is sent with every answer the form had", async () => {
    const { queue, flush, storage } = phone();
    await queue("k1", "Alex Sample", {
      templateId: "77",
      usedCorpoCard: false,
      storeName: "Corner Shop",
      storeNumber: "12",
      coBrands: [{ tenantId: "9", fieldValues: [], productSamples: [] }],
      submitCheck: { checkConfirmed: ["q1"], checkShown: ["q1"] },
    });
    // As it comes back after the tab was closed.
    expect(readPendingRecap(CODE, storage)?.productSales).toEqual([{ productId: "p1", quantity: 12 }]);
    const bodies: Record<string, unknown>[] = [];
    await flush((body) => {
      bodies.push(body);
      return { ok: true, status: 200 };
    });
    expect(bodies).toEqual([
      {
        session: TOKEN,
        idempotencyKey: "k1",
        fieldValues: [{ customFieldId: "f1", value: "Alex Sample" }],
        files: [{ blobName: "k1-a", category: null }],
        productSamples: [{ productId: "p1", quantity: 40 }],
        productSales: [{ productId: "p1", quantity: 12 }],
        totalEngagements: 55,
        templateId: "77",
        usedCorpoCard: false,
        storeName: "Corner Shop",
        storeNumber: "12",
        coBrands: [{ tenantId: "9", fieldValues: [], productSamples: [] }],
        checkConfirmed: ["q1"],
        checkShown: ["q1"],
        forceNew: undefined,
        ownKey: true,
      },
    ]);
  });

  it("says none sold when that was the answer, and nothing when it was not asked", async () => {
    const { queue, flush } = phone();
    const sales: unknown[] = [];
    const note = (body: Record<string, unknown>) => {
      sales.push("productSales" in body ? body.productSales : "left out");
      return { ok: true, status: 200 };
    };
    await queue("k1", "a", { productSales: [] });
    await flush(note);
    await queue("k2", "b", { productSales: undefined });
    await flush(note);
    expect(sales).toEqual([[], "left out"]);
  });

  it("does not take the place of another one, waiting or refused", async () => {
    const { queue, flush, rows, storage } = phone();
    await queue("k1", "first");
    await flush(() => ({ ok: false, status: 400, message: "Add the receipt photo." }));
    await queue("k2", "second", { token: NEXT });
    await queue("k3", "third", { token: NEXT, forceNew: true });
    expect(rows().map((r) => [r.id, r.fieldValues[0].value, Boolean(r.rejected)])).toEqual([
      ["k1", "first", true],
      ["k2", "second", false],
      ["k3", "third", false],
    ]);
    // Only the refused one is tried again when that is asked for.
    clearRecapRejection(CODE, storage, "k1");
    expect(rows().map((r) => Boolean(r.rejected))).toEqual([false, false, false]);
  });

  it("is read from the one place an older page saved it", () => {
    const { storage, rows } = phone();
    const old = { v: 1, id: "old", code: CODE, token: TOKEN, files: [], fieldValues: [], queuedAt: 1 };
    storage.setItem(pendingRecapKey(CODE), JSON.stringify(old));
    expect(rows().map((r) => r.id)).toEqual(["old"]);
  });

  it("keeps what was typed while the older copy was on its way", async () => {
    const { queue, flush, rows } = phone();
    const server = recapServer("keeps keys");
    await queue("k1", "older");
    const result = await flush(async (body) => {
      const res = server.answer(body);
      await queue("k1", "newer");
      return res;
    });
    expect(result).toBe("retry");
    expect(rows()[0]).toMatchObject({ filed: true, fieldValues: [{ value: "newer" }] });
    await flush(server.answer);
    expect(server.recaps.map((r) => r.answer)).toEqual(["newer"]);
    expect(rows()).toEqual([]);
  });
});

describe.each(["keeps keys", "keeps no keys", "says updated"] as const)(
  "with a server that %s",
  (kind) => {
    /** Recap 1 is filed with one photo while its second is still going up. */
    const fileFirst = async (server: ReturnType<typeof recapServer>, p: ReturnType<typeof phone>) => {
      const row = await p.queue("k1", "first", {
        files: [photo("k1-a", "k1-a"), photo("k1-late")],
        photoFiles: { "k1-late": file("k1-late") },
      });
      server.answer({
        session: TOKEN,
        idempotencyKey: "k1",
        fieldValues: row.fieldValues,
        files: [{ blobName: "k1-a" }],
        productSales: row.productSales,
      });
      await settleSentRecap(row, new Set(["k1-a"]), p.storage, p.photos);
    };

    it("adds a late photo to its own recap", async () => {
      const server = recapServer(kind);
      const p = phone();
      await fileFirst(server, p);
      expect(pendingRecapBanner(p.rows()[0])).toBe(
        "Recap sent. 1 photo still sending. It is saved on this phone and will go when you have signal.",
      );
      expect(await p.flush(server.answer)).toBe("flushed");
      expect(server.recaps).toEqual([
        { session: TOKEN, answer: "first", sold: [12], photos: ["k1-a", "k1-late"] },
      ]);
      expect(p.rows()).toEqual([]);
    });

    it("never puts a late photo's answers on the recap filed after it", async () => {
      const server = recapServer(kind);
      const p = phone();
      await fileFirst(server, p);
      await p.queue("k2", "second", {
        forceNew: true,
        productSales: [{ productId: "p1", quantity: 3 }],
      });
      // Once with the photo service down, so that recap 2 is filed first.
      await p.flush(server.answer, async () => {
        throw new Error("Too many photo uploads");
      });
      await p.flush(server.answer);
      await p.flush(server.answer);
      const second = { session: TOKEN, answer: "second", sold: [3], photos: ["k2-a"] };
      expect(server.recaps).toHaveLength(2);
      expect(server.recaps[1]).toEqual(second);
      expect(server.recaps[0]).toMatchObject({ answer: "first", sold: [12] });
      if (kind === "says updated") {
        expect(server.recaps[0].photos).toEqual(["k1-a", "k1-late"]);
        expect(p.rows()).toEqual([]);
      } else {
        // The answer does not say that the photo was added. Nor does the page.
        expect(p.rows()[0].rejected?.message).toBe("we could not confirm that it arrived");
        expect(await p.photos.get("k1-late")).not.toBeNull();
      }
    });

    it("files a recap once when the answer to its first send was lost", async () => {
      const server = recapServer(kind);
      const p = phone();
      await p.queue("k1", "first");
      await p.flush(server.answer);
      await p.queue("k2", "second", { forceNew: true });
      expect(
        await p.flush((body) => {
          server.answer(body);
          throw new TypeError("Failed to fetch");
        }),
      ).toBe("retry");
      expect(["flushed", "already"]).toContain(await p.flush(server.answer));
      expect(server.recaps.map((r) => r.answer)).toEqual(["first", "second"]);
      expect(p.rows()).toEqual([]);
    });

    it("does not put an edit of an earlier recap on the newest one", async () => {
      const server = recapServer(kind);
      const p = phone();
      await p.queue("k1", "first");
      await p.flush(server.answer);
      await p.queue("k2", "second", { forceNew: true });
      await p.flush(server.answer);
      await p.queue("k1", "first, edited", { filed: true });
      const result = await p.flush(server.answer);
      expect(server.recaps.map((r) => r.answer)).toEqual([
        kind === "keeps no keys" ? "first" : "first, edited",
        "second",
      ]);
      if (kind === "says updated") {
        expect(result).toBe("already");
        expect(p.rows()).toEqual([]);
        return;
      }
      // Not said to be changed unless the server says so.
      expect(result).toBe("rejected");
      expect(p.rows()[0]).toMatchObject({
        fieldValues: [{ value: "first, edited" }],
        rejected: { message: expect.stringContaining("Ignite has to make this change") as string },
      });
    });
  },
);

describe("what the server is told about a recap sent again", () => {
  it("is asked for by its own key, as the recap it was filed as", async () => {
    const server = recapServer("says updated");
    const p = phone();
    const another = { forceNew: true, shiftLabel: "Second shift", secondShift: true };
    await p.queue("k1", "first");
    await p.flush(server.answer);
    await p.queue("k2", "second", another);
    await p.flush(server.answer);
    await p.queue("k2", "second, edited", { ...another, filed: true });
    await p.flush(server.answer);
    expect(server.recaps.map((r) => r.answer)).toEqual(["first", "second, edited"]);
    // One request, and never one that could land on another recap.
    expect(server.bodies.map((b) => [b.idempotencyKey, b.forceNew, b.shiftLabel, b.ownKey])).toEqual([
      ["k1", undefined, undefined, true],
      ["k2", true, "Second shift", true],
      ["k2", true, "Second shift", true],
    ]);
  });

  it("says when only photos follow, and stops saying it once the answers change", async () => {
    const server = recapServer("says updated");
    const p = phone();
    const row = await p.queue("k1", "first", {
      files: [photo("k1-a", "k1-a"), photo("k1-late")],
      photoFiles: { "k1-late": file("k1-late") },
    });
    await settleSentRecap(row, new Set(["k1-a"]), p.storage, p.photos);
    await p.flush(server.answer);
    await p.queue("k1", "first, edited", { filed: true });
    await p.flush(server.answer);
    expect(server.bodies.map((b) => b.latePhotos)).toEqual([true, undefined]);
    expect(server.bodies.map((b) => b.latePhotoBlobs)).toEqual([["k1-late"], undefined]);
  });

  it("names only the photos that were missing, on the page and for another brand", async () => {
    const server = recapServer("says updated");
    const p = phone();
    const forBrand = { ...photo("k1-brand"), category: "cobrand:9" };
    const row = await p.queue("k1", "first", {
      files: [photo("k1-a", "k1-a"), photo("k1-late"), forBrand, photo("k1-bad")],
      photoFiles: { "k1-late": file("k1-late"), "k1-brand": file("k1-brand"), "k1-bad": file("k1-bad") },
      coBrands: [{ tenantId: "9", fieldValues: [], productSamples: [] }],
    });
    await settleSentRecap(row, new Set(["k1-a"]), p.storage, p.photos);
    const put = async (f: File) => {
      if (f.name === "k1-bad.jpg") throw Object.assign(new Error("Not a photo."), { status: 415 });
      return { blobName: f.name.replace(".jpg", "") };
    };
    for (let i = 0; i < 3; i++) await p.flush(server.answer, put);
    // The one that was turned down goes later, and is then the only one named.
    clearRecapRejection(CODE, p.storage, "k1");
    await p.flush(server.answer);
    expect(server.bodies.map((b) => b.latePhotoBlobs)).toEqual([["k1-late", "k1-brand"], ["k1-bad"]]);
    // Every file is still listed, for a server that does not read the names.
    expect(server.bodies.map((b) => b.files.map((f) => f.blobName))).toEqual([
      ["k1-a", "k1-late"],
      ["k1-a", "k1-late", "k1-bad"],
    ]);
  });

  it("does not vouch for a key that an older page gave out", async () => {
    const server = recapServer("says updated");
    const p = phone();
    const old = {
      v: 1, id: "old", code: CODE, token: TOKEN, queuedAt: 1, productSamples: [], forceNew: true,
      fieldValues: [{ customFieldId: "f1", value: "x" }], files: [photo("a", "a")],
    };
    p.storage.setItem(pendingRecapKey(CODE), JSON.stringify(old));
    await p.queue("old", "x, edited", { forceNew: true });
    await p.flush(server.answer);
    expect(server.bodies.map((b) => b.ownKey)).toEqual([undefined]);
  });
});

describe("photos of a recap that waits", () => {
  const twoPhotos = { files: [photo("up", "up"), photo("bad")], photoFiles: { bad: file("bad") } };
  const busy = (status: number) => Object.assign(new Error("Try again."), { status });

  it.each([429, 500, 502, 503])("wait for as long as the photo service answers %i", async (status) => {
    const { queue, flush, rows, photos } = phone();
    await queue("k1", "a", twoPhotos);
    let posted = 0;
    for (let i = 0; i < 8; i++) {
      const result = await flush(
        () => {
          posted++;
          return { ok: true, status: 200 };
        },
        () => Promise.reject(busy(status)),
      );
      expect(result).toBe("retry");
    }
    expect(posted).toBe(0);
    expect(rows()[0].files[1].attempts ?? 0).toBe(0);
    expect(await photos.get("bad")).not.toBeNull();
  });

  describe("sent by the queue and by the open form", () => {
    const waiting = { files: [photo("one")], photoFiles: { one: file("one") } };
    const form = (extra = {}) => ({ files: [photo("one", "one-from-form")], ...extra });
    const lost = () => ({ ok: false, status: 503 });

    it("are on the recap once when it was filed before the edit", async () => {
      const { queue, flush, rows } = phone();
      const server = recapServer("says updated");
      await queue("k1", "a", waiting);
      await flush(server.answer);
      expect(rows()).toEqual([]);
      await queue("k1", "b", form({ filed: true }));
      await flush(server.answer);
      expect(server.recaps).toMatchObject([{ answer: "b", photos: ["one"] }]);
    });

    it("are on the recap once when the answer to its first send was lost", async () => {
      const { queue, flush } = phone();
      const server = recapServer("says updated");
      await queue("k1", "a", waiting);
      await flush((body) => (server.answer(body), lost()));
      await queue("k1", "b", form());
      await flush(server.answer);
      expect(server.recaps).toMatchObject([{ answer: "b", photos: ["one"] }]);
    });

    it("are on the recap once when the edit is saved while the queue sends one", async () => {
      const { queue, flush } = phone();
      const server = recapServer("says updated");
      await queue("k1", "a", waiting);
      await flush(
        (body) => (server.answer(body), lost()),
        async () => {
          const row = await queue("k1", "b", form());
          // The form's own send gets there first.
          server.answer({
            session: TOKEN,
            idempotencyKey: "k1",
            fieldValues: row.fieldValues,
            files: [{ blobName: "one-from-form" }],
          });
          return { blobName: "one-from-queue" };
        },
      );
      await flush(server.answer);
      expect(server.recaps).toMatchObject([{ answer: "b", photos: ["one-from-form"] }]);
    });

    it("stay with the recap when it is edited before a late one is confirmed", async () => {
      const { queue, flush, rows, storage, photos } = phone();
      const server = recapServer("says updated");
      const first = await queue("k1", "a", {
        files: [photo("k1-a", "k1-a"), photo("late")],
        photoFiles: { late: file("late") },
      });
      server.answer({
        session: TOKEN,
        idempotencyKey: "k1",
        fieldValues: first.fieldValues,
        files: [{ blobName: "k1-a" }],
      });
      await settleSentRecap(first, new Set(["k1-a"]), storage, photos);
      // Uploaded, but the request that adds it to the recap got nowhere.
      await flush(lost);
      expect(rows()[0].files.map((f) => f.blobName)).toEqual(["k1-a", "late"]);
      await queue("k1", "b", { filed: true });
      await flush(server.answer);
      expect(server.recaps).toMatchObject([{ answer: "b", photos: ["k1-a", "late"] }]);
      expect(rows()).toEqual([]);
    });

    it("stay with the recap when it is edited twice before they are sent", async () => {
      const { queue, flush, rows, storage, photos } = phone();
      const server = recapServer("says updated");
      const first = await queue("k1", "a", {
        files: [photo("k1-a", "k1-a"), photo("late")],
        photoFiles: { late: file("late") },
      });
      server.answer({
        session: TOKEN,
        idempotencyKey: "k1",
        fieldValues: first.fieldValues,
        files: [{ blobName: "k1-a" }],
      });
      await settleSentRecap(first, new Set(["k1-a"]), storage, photos);
      await queue("k1", "b", { filed: true });
      await queue("k1", "c", { filed: true });
      await queue("k1", "d", { filed: true });
      expect(rows()[0].files.map((f) => f.id)).toEqual(["k1-a", "late"]);
      await flush(server.answer);
      expect(server.recaps).toMatchObject([{ answer: "d", photos: ["k1-a", "late"] }]);
      expect(rows()).toEqual([]);
      // From here on the form shows it, and it can be removed there.
      expect(readFiledRecap(CODE, TOKEN, storage)?.draft.photos).toHaveLength(2);
    });

    it.each(["keeps no keys", "says updated"] as const)(
      "are not called sent when only the first send, without them, was taken (%s)",
      async (kind) => {
        const { queue, flush, rows, photos } = phone();
        const server = recapServer(kind);
        await queue("k1", "first");
        await flush(server.answer);
        // "File another" while one photo is still uploading; the answer is lost.
        const second = await queue("k2", "second", {
          forceNew: true,
          tried: true,
          files: [photo("k2-a", "k2-a"), photo("slow")],
          photoFiles: { slow: file("slow") },
        });
        server.answer({
          session: TOKEN,
          idempotencyKey: "k2",
          forceNew: true,
          fieldValues: second.fieldValues,
          files: [{ blobName: "k2-a" }],
        });
        await flush(server.answer);
        if (kind === "says updated") {
          expect(server.recaps[1].photos).toEqual(["k2-a", "slow"]);
          expect(rows()).toEqual([]);
        } else {
          expect(server.recaps[1].photos).toEqual(["k2-a"]);
          expect(rows()[0].rejected?.message).toBe(CHANGE_NOT_CONFIRMED_MESSAGE);
          expect(await photos.get("slow")).toBeTruthy();
        }
        expect(server.recaps).toHaveLength(2);
      },
    );

    it("stay off the recap when a late one was removed on the form", async () => {
      const { queue, flush, storage, photos } = phone();
      const server = recapServer("says updated");
      const first = await queue("k1", "a", {
        files: [photo("k1-a", "k1-a"), photo("late", "late")],
      });
      server.answer({
        session: TOKEN,
        idempotencyKey: "k1",
        fieldValues: first.fieldValues,
        files: [{ blobName: "k1-a" }],
      });
      // It finished uploading just after the answers went, so the form has it.
      await settleSentRecap(first, new Set(["k1-a"]), storage, photos);
      expect(readFiledRecap(CODE, TOKEN, storage)?.draft.photos).toHaveLength(2);
      await queue("k1", "b", { filed: true });
      await flush(server.answer);
      expect(server.recaps).toMatchObject([{ answer: "b", photos: ["k1-a"] }]);
    });

    it("keep one name in another brand's part of the recap", async () => {
      const { queue, flush } = phone();
      const forBrand = (blobName: string | null) => ({
        ...photo("one", blobName),
        category: "cobrand:9",
      });
      const entry = { tenantId: "9", fieldValues: [], productSamples: [] };
      await queue("k1", "a", {
        files: [photo("k1-a", "k1-a"), forBrand(null)],
        photoFiles: { one: file("one") },
        coBrands: [entry],
      });
      await flush(lost);
      await queue("k1", "b", {
        files: [photo("k1-a", "k1-a"), forBrand("one-from-form")],
        coBrands: [{ ...entry, files: [{ blobName: "one-from-form" }] }],
      });
      const sent: unknown[] = [];
      await flush((body) => {
        sent.push((body.coBrands as { files: unknown }[])[0].files);
        return { ok: true, status: 200 };
      });
      expect(sent).toEqual([[{ blobName: "one" }]]);
    });
  });

  it("that never get through do not hold up the recap filed after them", async () => {
    const p = phone();
    const server = recapServer("says updated");
    const row = await p.queue("k1", "first", twoPhotos);
    await settleSentRecap(row, new Set(["up"]), p.storage, p.photos);
    await p.queue("k2", "second", { forceNew: true });
    const slow = () => Promise.reject(Object.assign(new Error("slow"), { name: "TimeoutError" }));
    await p.flush(server.answer, slow);
    expect(server.recaps.map((r) => r.answer)).toEqual(["second"]);
    // The photo still waits for its turn.
    expect(p.rows().map((r) => [r.id, r.late, Boolean(r.rejected)])).toEqual([["k1", ["bad"], false]]);
  });

  it("can be tried again after they were turned down, or discarded", async () => {
    const p = phone();
    const server = recapServer("says updated");
    await p.queue("k1", "a", twoPhotos);
    const refuse = () => Promise.reject(busy(415));
    for (let i = 0; i < 3; i++) await p.flush(server.answer, refuse);
    expect(server.recaps[0].photos).toEqual(["up"]);
    expect(pendingRecapBanner(p.rows()[0])).toBe(
      "Your recap was sent, but 1 photo could not be added to it. It is still on this phone. Tap to try again or contact Ignite.",
    );
    // Turned down again: the same line, and the recap is not sent again.
    clearRecapRejection(CODE, p.storage, "k1");
    for (let i = 0; i < 3; i++) await p.flush(server.answer, refuse);
    expect(p.rows()[0].rejected).toBeTruthy();
    expect(server.bodies).toHaveLength(1);
    clearRecapRejection(CODE, p.storage, "k1");
    await p.flush(server.answer);
    expect(server.recaps).toHaveLength(1);
    expect(server.recaps[0].photos).toEqual(["up", "bad"]);
    expect(p.rows()).toEqual([]);
    expect(await p.photos.get("bad")).toBeNull();

    await p.queue("k2", "b", twoPhotos);
    for (let i = 0; i < 3; i++) await p.flush(server.answer, refuse);
    await discardPendingRecap(CODE, p.storage, p.photos, "k2");
    expect(p.rows()).toEqual([]);
    expect(await p.photos.get("bad")).toBeNull();
  });

  it("stay on the phone when they are turned down and the recap goes without them", async () => {
    const { queue, flush, photos } = phone();
    await queue("k1", "a", {
      ...twoPhotos,
      photoFiles: { up: file("up"), bad: file("bad") },
    });
    const send = () => flush(() => ({ ok: true, status: 200 }), () => Promise.reject(busy(415)));
    expect([await send(), await send(), await send()]).toEqual(["retry", "retry", "flushed"]);
    expect(await photos.get("up")).toBeNull();
    expect(await photos.get("bad")).not.toBeNull();
  });
});

describe("the copy of a filed recap", () => {
  const draft: RecapDraft = {
    v: 1,
    savedAt: 1,
    values: { f1: "Alex Sample" },
    samples: { p1: "40" },
    productSales: { p1: "12" },
    engagements: "55",
  };
  const file1 = async (p: ReturnType<typeof phone>) => {
    await p.queue("k1", "Alex Sample", { draft });
    await p.flush(() => ({ ok: true, status: 200 }));
  };

  it("opens Edit recap with the answers and the key that were sent", async () => {
    const p = phone();
    await file1(p);
    const opened = openRecapDraft(CODE, TOKEN, "shift", null, p.storage);
    expect(opened).toMatchObject({ submitKey: "k1", filed: true, asSent: true });
    expect(opened.draft).toMatchObject({
      values: { f1: "Alex Sample" },
      samples: { p1: "40" },
      productSales: { p1: "12" },
      engagements: "55",
      photos: [{ id: "k1-a", blobName: "k1-a" }],
    });
  });

  it("is there for this shift only, and never fills in File another", async () => {
    const p = phone();
    await file1(p);
    const another = openRecapDraft(CODE, TOKEN, "additional", null, p.storage);
    expect(another).toMatchObject({ draft: null, filed: false });
    expect(another.submitKey).not.toBe("k1");
    const otherShift = openRecapDraft(CODE, NEXT, "shift", null, p.storage);
    expect(otherShift).toMatchObject({ draft: null, filed: false });
    expect(readFiledRecap(CODE, NEXT, p.storage)).toBeNull();
  });

  it("goes after 36 hours, or with the shift, and only its key outlives a photo that waits", async () => {
    const p = phone();
    await file1(p);
    const raw = () => p.storage.getItem(filedRecapKey(CODE, TOKEN));
    forgetOldFiledRecaps(p.storage, Date.now() + FILED_MAX_AGE_MS - 60_000);
    expect(readFiledRecap(CODE, TOKEN, p.storage)).not.toBeNull();
    forgetOldFiledRecaps(p.storage, Date.now() + FILED_MAX_AGE_MS + 60_000);
    expect(raw()).toBeNull();

    // Recap 2 is the newest, and a photo of recap 1 still waits.
    const server = recapServer("keeps no keys");
    const row = await p.queue("k1", "first", {
      files: [photo("up", "up"), photo("late")],
      photoFiles: { late: file("late") },
    });
    server.answer({ session: TOKEN, idempotencyKey: "k1", fieldValues: row.fieldValues, files: [{ blobName: "up" }] });
    await settleSentRecap(row, new Set(["up"]), p.storage, p.photos);
    await p.queue("k2", "second", { forceNew: true });
    await p.flush(server.answer, () => Promise.reject(Object.assign(new Error("Try again."), { status: 503 })));
    forgetFiledRecap(CODE, TOKEN, p.storage);
    expect(readFiledRecap(CODE, TOKEN, p.storage)).toBeNull();
    expect(raw()).not.toContain("second");
    await p.flush(server.answer);
    expect(server.recaps.map((r) => r.answer)).toEqual(["first", "second"]);
    clearPendingRecap(CODE, p.storage);
    forgetFiledRecap(CODE, TOKEN, p.storage);
    expect(raw()).toBeNull();
  });

  it("gives way to answers that were typed later", async () => {
    const p = phone();
    await file1(p);
    const { engagements, samples } = draft;
    const typed = { values: { f1: "Robin Sample" }, samples, engagements, submitKey: "k1" };
    writeDraft(CODE, TOKEN, typed, "shift", p.storage);
    const opened = openRecapDraft(CODE, TOKEN, "shift", null, p.storage);
    expect(opened).toMatchObject({ submitKey: "k1", filed: true, asSent: false });
    expect(opened.draft?.values).toEqual({ f1: "Robin Sample" });
  });

  it("a form that is opened again after a cut keeps its key", () => {
    const p = phone();
    writeDraft(CODE, TOKEN, { ...draft, submitKey: "k2" }, "additional", p.storage);
    expect(openRecapDraft(CODE, TOKEN, "additional", null, p.storage).submitKey).toBe("k2");
  });
});
