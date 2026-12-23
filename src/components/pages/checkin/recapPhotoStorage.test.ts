import { afterEach, describe, expect, it, vi } from "vitest";
import {
  enqueueRecap,
  flushPendingRecap,
  idbPhotoStore,
  memoryPhotoStore,
  readPendingRecap,
  type PhotoBlobStore,
} from "./offlineRecap";
import { loadDraftPhotos, saveDraftPhotoFile, writeDraftPhotos } from "./photoDraft";
import type { StorageLike } from "./offlineClock";

// The phone's photo storage as Safari has it: no files in private browsing,
// and no answer for a moment after the phone was locked.

class MemoryStorage implements StorageLike {
  private store = new Map<string, string>();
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

const CODE = "ZZ-STORE1";
const TOKEN = "session-one-aaaaaaaaaaaaaaaaaaaaaaaaaaaa";
const photo = () => new File([new Uint8Array([1, 2, 3, 4])], "shelf.jpg", { type: "image/jpeg" });
const lost = () => new DOMException("Connection to Indexed Database server lost", "UnknownError");

/** Just enough of IndexedDB for the photo store. */
function safariStorage({ failReads = 0 } = {}) {
  const rows = new Map<string, unknown>();
  let left = failReads;
  const later = (run: () => void) => void setTimeout(run, 0);
  const db = {
    objectStoreNames: { contains: () => true },
    close() {},
    transaction() {
      const tx: Record<string, unknown> = { error: null };
      const call = (name: string) => (tx[name] as (() => void) | undefined)?.();
      tx.objectStore = () => ({
        put(value: { blob: unknown }, id: string) {
          later(() => {
            if (value.blob instanceof Blob) {
              tx.error = new DOMException("Error preparing Blob/File data", "UnknownError");
              return call("onabort");
            }
            rows.set(id, value);
            call("oncomplete");
          });
        },
        get(id: string) {
          const req: Record<string, unknown> = {};
          later(() => {
            if (left > 0) {
              left -= 1;
              req.error = lost();
              return (req.onerror as () => void)();
            }
            req.result = rows.get(id);
            (req.onsuccess as () => void)();
          });
          return req;
        },
      });
      return tx;
    },
  };
  return {
    open() {
      const req: Record<string, unknown> = { result: db };
      later(() => (req.onsuccess as () => void)());
      return req;
    },
  };
}

afterEach(() => vi.unstubAllGlobals());

describe("photos on an iPhone", () => {
  it("keeps a photo where files can't be stored", async () => {
    vi.stubGlobal("indexedDB", safariStorage());
    await idbPhotoStore().put("a", photo());
    const back = await idbPhotoStore().get("a");
    expect([back?.name, back?.type, back?.size]).toEqual(["shelf.jpg", "image/jpeg", 4]);
  });

  it("reads a photo again when storage gives no answer at first", async () => {
    vi.stubGlobal("indexedDB", safariStorage({ failReads: 2 }));
    await idbPhotoStore().put("a", photo());
    expect((await idbPhotoStore().get("a"))?.size).toBe(4);
  });

  it("never sends a recap without a photo it could not read", async () => {
    const storage = new MemoryStorage();
    const kept = memoryPhotoStore();
    let down = true;
    const photos: PhotoBlobStore = {
      ...kept,
      get: async (id) => {
        if (down) throw lost();
        return kept.get(id);
      },
    };
    await enqueueRecap(
      {
        code: CODE,
        token: TOKEN,
        fieldValues: [{ customFieldId: "1", value: "Alex Sample" }],
        productSamples: [],
        totalEngagements: 0,
        files: [{ id: "a", blobName: null, category: null, filename: "shelf.jpg", contentType: "image/jpeg" }],
        photoFiles: { a: photo() },
      },
      storage,
      photos,
    );
    const sent: number[] = [];
    const flush = () =>
      flushPendingRecap(
        {
          code: CODE,
          putPhoto: async () => ({ blobName: "recap_files/a.jpg" }),
          postRecap: async (body) => {
            sent.push((body as { files: unknown[] }).files.length);
            return { ok: true, status: 200 };
          },
        },
        storage,
        photos,
      );
    expect(await flush()).toBe("retry");
    expect(sent).toEqual([]);
    expect(await kept.get("a")).not.toBeNull();
    down = false;
    await flush();
    expect(sent).toEqual([1]);
    expect(readPendingRecap(CODE, storage)).toBeNull();
  });

  it("does not delete a photo of an open recap it could not read", async () => {
    const storage = new MemoryStorage();
    const kept = memoryPhotoStore();
    await saveDraftPhotoFile(CODE, TOKEN, "a", photo(), kept);
    writeDraftPhotos(
      CODE,
      TOKEN,
      [{ id: "a", blobName: null, category: null, name: "shelf.jpg", type: "image/jpeg" }],
      storage,
    );
    const blocked: PhotoBlobStore = { ...kept, get: () => Promise.reject(lost()) };
    await loadDraftPhotos(CODE, TOKEN, storage, blocked);
    const back = await loadDraftPhotos(CODE, TOKEN, storage, kept);
    expect(back[0]?.file?.size).toBe(4);
  });

  it("sends a photo the page had no time to keep with the recap", async () => {
    const storage = new MemoryStorage();
    const kept = memoryPhotoStore();
    await saveDraftPhotoFile(CODE, TOKEN, "b", photo(), kept);
    // The page is closed while the photo is still being written.
    const closing: PhotoBlobStore = { ...kept, put: () => new Promise(() => {}) };
    void enqueueRecap(
      {
        code: CODE,
        token: TOKEN,
        fieldValues: [{ customFieldId: "1", value: "x" }],
        productSamples: [],
        totalEngagements: 0,
        files: [
          { id: "a", blobName: "recap_files/a.jpg", category: null, filename: "a.jpg", contentType: "image/jpeg" },
          { id: "b", blobName: null, category: null, filename: "b.jpg", contentType: "image/jpeg" },
        ],
        photoFiles: { b: photo() },
      },
      storage,
      closing,
    );
    const sent: number[] = [];
    await flushPendingRecap(
      {
        code: CODE,
        putPhoto: async () => ({ blobName: "recap_files/b.jpg" }),
        postRecap: async (body) => {
          sent.push((body as { files: unknown[] }).files.length);
          return { ok: true, status: 200 };
        },
      },
      storage,
      kept,
    );
    expect(sent).toEqual([2]);
  });
});
