/**
 * Offline recap submit queue for walk-up `/checkin/:code`.
 *
 * Clock-in already queues when the stockroom has no bars. Recap Submit used
 * to die on a live fetch — photos + answers gone from the BA's point of
 * view. Same localStorage family as the clock-in queue and the recap draft:
 * keep the tap, retry signed-URL PUTs, POST once the phone is back, and do
 * not clear the draft until the server ACKs.
 *
 * `id` is the idempotency key. A double flush (online + visibility) must
 * not file two recaps.
 */

import type { RecapCheckAnswers } from "./recapCheck";
import type { RecapDraft } from "./recapDraft";
import { draftPhotoBlobId } from "./photoDraft";
import { bufferResponse } from "./timedFetch";
import {
  isOfflineClockFailure,
  newIdempotencyKey,
  formatSavedClockTime,
  type StorageLike,
} from "./offlineClock";
import { browserPlayableContentType } from "@/utils/recapFileUrl";
import { SNAPSHOT_MAX_BYTES, snapshotFileToMemory } from "@/utils/compressImageForUpload";

export const RECAP_FETCH_TIMEOUT_MS = 20_000;
export const PHOTO_PUT_ATTEMPTS = 3;
export const PHOTO_URL_TIMEOUT_MS = 20_000;
export const PHOTO_RELAY_MAX_BYTES = 12 * 1024 * 1024;
const PHOTO_PUT_MIN_TIMEOUT_MS = 45_000;
// Slowest link we'll wait out: one bar of LTE inside a big-box store.
const PHOTO_PUT_MIN_BYTES_PER_SEC = 32_000;
// A shrunk photo gets longer than that. At 32 KB a second a 470 KB photo was
// cut off after 45 s and started again from zero, on links that needed 60 s.
const PHOTO_PUT_SLOW_BYTES_PER_SEC = 6_000;
const PHOTO_PUT_SLOW_MAX_MS = 180_000;

export const NO_SIGNAL_PHOTO_MESSAGE =
  "No signal — photos are still on this screen. Tap Retry once you have bars.";

export const OFFLINE_QUEUED_PHOTO_MESSAGE =
  "Offline — photo saved on this device. Will upload automatically when signal returns.";

export const STORAGE_QUOTA_EVENT = "spark:storage-quota-exceeded";

export type StorageQuotaExceededDetail = {
  source: string;
  key?: string;
  errorName?: string;
};

/** Returns true for browser quota-exceeded storage errors across WebKit/Chromium/Gecko. */
export function isQuotaExceededError(error: unknown): boolean {
  if (!error) return false;
  if (typeof error === "object") {
    const rec = error as { name?: unknown; code?: unknown; message?: unknown };
    const name = typeof rec.name === "string" ? rec.name : "";
    if (name === "QuotaExceededError" || name === "NS_ERROR_DOM_QUOTA_REACHED") {
      return true;
    }
    if (rec.code === 22 || rec.code === 1014) return true;
    if (typeof rec.message === "string" && /QuotaExceeded|quota/i.test(rec.message)) {
      return true;
    }
  }
  if (typeof error === "string" && /QuotaExceeded|quota/i.test(error)) {
    return true;
  }
  return false;
}

/**
 * Emit a lightweight window event + warning log when device storage is full
 * so check-in UI can surface a friendly banner without crashing saves.
 */
export function notifyStorageQuotaExceeded(
  source: string,
  error: unknown,
  key?: string,
): boolean {
  if (!isQuotaExceededError(error)) return false;
  const errorName =
    error && typeof error === "object" && "name" in error
      ? String((error as { name?: unknown }).name ?? "") || undefined
      : undefined;
  console.warn("[spark-storage] Storage quota exceeded", { source, key, errorName });
  if (typeof window !== "undefined" && typeof window.dispatchEvent === "function" && typeof CustomEvent === "function") {
    try {
      window.dispatchEvent(
        new CustomEvent<StorageQuotaExceededDetail>(STORAGE_QUOTA_EVENT, {
          detail: { source, ...(key ? { key } : {}), ...(errorName ? { errorName } : {}) },
        }),
      );
    } catch {
      /* ignore event dispatch failures on restricted webviews */
    }
  }
  return true;
}

/**
 * Best-effort Background Sync registration guarded behind feature detection.
 * Safe no-op on browsers (e.g. iOS Safari) without SyncManager support.
 */
export async function registerOfflineBackgroundSync(
  tag = "spark-checkin-sync",
): Promise<boolean> {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) {
    return false;
  }
  try {
    const reg = await navigator.serviceWorker.ready;
    const syncMgr = (
      reg as ServiceWorkerRegistration & {
        sync?: { register: (syncTag: string) => Promise<void> };
      }
    ).sync;
    if (!syncMgr || typeof syncMgr.register !== "function") return false;
    await syncMgr.register(tag);
    return true;
  } catch {
    return false;
  }
}

export function isNavigatorOffline(): boolean {
  return typeof navigator !== "undefined" && navigator.onLine === false;
}

/** Stage a single photo blob directly into IndexedDB for offline recovery/flush. */
export async function stageOfflinePhotoFile(
  id: string,
  file: File,
  photos: PhotoBlobStore = livePhotoStore(),
): Promise<boolean> {
  try {
    await photos.put(id, file);
    return true;
  } catch (error) {
    notifyStorageQuotaExceeded("offlineRecap.stageOfflinePhotoFile", error, id);
    return false;
  }
}

// A stalled request on weak-but-present signal never errors on its own; the
// tile sat on "UPLOADING" forever and Submit stayed blocked. Named
// TimeoutError so isOfflineClockFailure treats it as connectivity.
export class PhotoUploadTimeoutError extends Error {
  uploadDiagnostic?: string;
  constructor(diagnostic = "gcs_put_timeout") {
    super(NO_SIGNAL_PHOTO_MESSAGE);
    this.name = "TimeoutError";
    this.uploadDiagnostic = diagnostic;
  }
}

function attachUploadDiagnostic(error: unknown, diagnostic: string, status?: number): Error {
  const err = error instanceof Error ? error : new Error(String(error || "upload failed"));
  try {
    const tagged = err as Error & { uploadDiagnostic?: string; status?: number };
    tagged.uploadDiagnostic = diagnostic;
    if (status !== undefined) tagged.status = status;
  } catch {
    /* frozen error object */
  }
  return err;
}

/** The photo service was busy or down (429, 5xx). That says nothing about the
 *  photo, so it never counts toward giving up on it. */
function isPhotoServiceBusy(error: unknown): boolean {
  const status =
    error && typeof error === "object" ? (error as { status?: unknown }).status : undefined;
  return typeof status === "number" && (status === 429 || status >= 500);
}

/** Concise diagnostic string for `reportFieldIssue("photo_upload_failed")`. */
export function getPhotoUploadDiagnostic(error: unknown, fallback: string): string {
  const tagged =
    error && typeof error === "object" && "uploadDiagnostic" in error
      ? String((error as { uploadDiagnostic?: unknown }).uploadDiagnostic ?? "").trim()
      : "";
  if (tagged) return tagged;
  if (error instanceof Error) {
    const tag = error.name && error.name !== "Error" ? `${error.name}: ` : "";
    const msg = error.message.trim();
    if (msg) return `${tag}${msg}`;
  }
  return fallback;
}

export function photoPutTimeoutMs(bytes: number): number {
  return Math.max(
    PHOTO_PUT_MIN_TIMEOUT_MS,
    Math.min(
      PHOTO_PUT_SLOW_MAX_MS,
      Math.ceil((bytes / PHOTO_PUT_SLOW_BYTES_PER_SEC) * 1000),
    ),
    Math.ceil((bytes / PHOTO_PUT_MIN_BYTES_PER_SEC) * 1000),
  );
}

async function fetchWithDeadline(
  fetchImpl: typeof fetch,
  url: string,
  init: RequestInit,
  timeoutMs: number,
): Promise<Response> {
  // Reject on our own clock. Aborting the fetch is not enough: iOS Safari
  // often never settles a PUT whose body is a photo, so the tile stayed on
  // "uploading" and Submit stayed disabled until the BA gave up.
  const ctrl = new AbortController();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      ctrl.abort();
      reject(new PhotoUploadTimeoutError());
    }, timeoutMs);
    fetchImpl(url, { ...init, signal: ctrl.signal }).then(bufferResponse).then(
      (response) => {
        clearTimeout(timer);
        resolve(response);
      },
      (error: unknown) => {
        clearTimeout(timer);
        if (ctrl.signal.aborted) reject(new PhotoUploadTimeoutError());
        else reject(error);
      },
    );
  });
}

export type PendingRecapFile = {
  id: string;
  blobName: string | null;
  category: string | null;
  filename: string;
  contentType: string;
  sha256?: string;
  /** Times this photo itself was turned down. No signal, a rate limit or a
   *  server fault does not count. */
  attempts?: number;
  /** A late photo of the filed recap that rides along with an edit of it. */
  notOnForm?: true;
};

/** After this many refusals a photo is given up on, so one permanently bad
 *  file cannot hold the whole recap hostage. */
export const PHOTO_FLUSH_MAX_ATTEMPTS = 3;

export type PendingRecap = {
  v: 1;
  id: string;
  code: string;
  token: string;
  submittedAt: string;
  queuedAt: number;
  fieldValues: { customFieldId: string; value: string }[];
  files: PendingRecapFile[];
  productSamples: { productId: string; quantity: number }[];
  productSales?: { productId: string; quantity: number }[];
  totalEngagements: number | null;
  /** The recap form these answers were typed into. A recap queued before the
   *  BA switched program is refused instead of filed against the new form. */
  templateId?: string;
  forceNew?: boolean;
  shiftLabel?: string;
  secondShift?: boolean;
  usedCorpoCard?: boolean | null;
  storeName?: string;
  storeNumber?: string;
  /** What the optional store number box was filled in with; absent when the
   *  form did not show it. */
  storeNumberShown?: string;
  /** Multi-brand walk-up: one entry per other brand sampled; [] = single brand. */
  coBrands?: {
    tenantId: string;
    fieldValues: { customFieldId: string; value: string }[];
    productSamples: { productId: string; quantity: number }[];
    files?: { blobName: string; category?: string | null; sha256?: string }[];
  }[];
  /** Set when the server refused this recap for good (see
   *  classifyRecapResponse). The answers and photos stay on the device, but
   *  nothing retries until the BA taps Try again or edits and resubmits. */
  rejected?: RecapRejection;
  /** What the ambassador did with the answer check (recapCheck.ts). */
  submitCheck?: RecapCheckAnswers;
  /** The form as it stood at Submit: opens "Edit & fix", and becomes the copy
   *  that "Edit recap" opens once the recap is filed. */
  draft?: RecapDraft;
  /** Moves on every Submit, so a send can tell that the row it read has been
   *  edited since. */
  editedAt?: number;
  /** A send started and its answer is not known. */
  tried?: boolean;
  /** Edited, or a photo of it uploaded, after such a send. */
  resent?: boolean;
  /** The recap with this key is on the server; this row changes it. */
  filed?: boolean;
  /** Photos the recap went out without. Its answers are already filed. */
  late?: string[];
  /** The link files a new recap every time ("recap only"). */
  recapOnly?: boolean;
  /** No other recap ever had this row's id. A page saved before this could
   *  give two recaps the same one. */
  ownKey?: boolean;
};

export type RecapRejection = { status: number; message: string; at: number };

export type PartialPhotoWarning = {
  droppedCount: number;
  filenames: string[];
  at: number;
};

export type RecapSendOutcome = "sent" | "transient" | "permanent";

/**
 * What a recap POST response means for the queue.
 *
 * - sent: filed, or the server already has it (duplicate 409 / `already`).
 * - transient: no answer, a timeout, a rate limit or a server fault. Worth
 *   trying again on the next tick, as before.
 * - permanent: the server read the recap and said no (4xx other than 408 /
 *   429, a non-duplicate 409 such as `timesheet_only`/`no_template`, or a 2xx
 *   carrying `success: false`). The same bytes will get the same answer, so
 *   retrying every tick only hides the problem from the BA.
 */
export function classifyRecapResponse(res: {
  ok: boolean;
  status: number;
  already?: boolean;
  permanentConflict?: boolean;
}): RecapSendOutcome {
  if (res.ok || res.already) return "sent";
  if (res.status === 409) return res.permanentConflict ? "permanent" : "sent";
  if (isOfflineClockFailure({ status: res.status })) return "transient";
  if (res.status >= 400 && res.status < 500) return "permanent";
  if (res.status >= 200 && res.status < 300) return "permanent";
  return "transient";
}

/**
 * A live Submit that got this status back should go to the on-phone queue
 * rather than show an error over the form. Same line the queue itself draws
 * (classifyRecapResponse "transient"): no answer, a timeout, a rate limit,
 * or any 5xx — including a Cloud Run 500/502/504 HTML page the phone can't
 * even read. The live path used to queue only 0/408/429/502/503/504, so a
 * plain 500 left the BA staring at "Couldn't submit" with no retry.
 */
export function shouldQueueRecapResponse(status: number): boolean {
  return classifyRecapResponse({ ok: false, status }) === "transient";
}

/** Background retry for a queued recap while the page is open. `online` and
 *  `visibilitychange` were the only triggers, and neither fires for a phone
 *  that keeps one weak bar with the page in front of the BA. */
export const QUEUE_RETRY_DELAYS_MS = [15_000, 30_000, 60_000, 120_000, 300_000];

export function queueRetryDelayMs(attempt: number): number {
  const i = Math.max(0, Math.min(attempt, QUEUE_RETRY_DELAYS_MS.length - 1));
  return QUEUE_RETRY_DELAYS_MS[i];
}

export const NO_PHOTOS_SENT_MESSAGE =
  "None of the photos for this recap could be uploaded from this phone";

/** Copy for a recap the server refused. Nothing here is lost: say so. */
export function rejectedRecapBanner(rejection: RecapRejection): string {
  const reason = rejection.message.trim().replace(/[.!\s]+$/, "");
  return (
    (reason
      ? `This recap could not be sent: ${reason}. `
      : "This recap could not be sent. ") +
    "Your answers are saved on this phone. Tap to try again or contact Ignite."
  );
}

const photoNoun = (n: number): string => (n === 1 ? "1 photo" : `${n} photos`);

/** The right line for a queued recap: still waiting to send, or refused. */
export function pendingRecapBanner(pending: PendingRecap): string {
  if (pending.late) {
    const photos = photoNoun(pending.late.length);
    const are = pending.late.length === 1 ? "is" : "are";
    if (!pending.rejected) {
      return (
        `Recap sent. ${photos} still sending. ` +
        `${pending.late.length === 1 ? "It is" : "They are"} saved on this phone and will go when you have signal.`
      );
    }
    const reason = pending.rejected.message.trim().replace(/[.!\s]+$/, "");
    return (
      `Your recap was sent, but ${photos} could not be added to it${reason ? `: ${reason}` : ""}. ` +
      `${pending.late.length === 1 ? "It" : "They"} ${are} still on this phone. ` +
      "Tap to try again or contact Ignite."
    );
  }
  return pending.rejected
    ? rejectedRecapBanner(pending.rejected)
    : offlineRecapBanner(pending.submittedAt);
}

/** The server answered that it already has this recap and did not say that it
 *  took the change, so the page must not say so either. */
export const CHANGE_NOT_CONFIRMED_MESSAGE =
  "Ignite has this recap, but we could not confirm that it took this change";
const LATE_PHOTO_NOT_CONFIRMED_MESSAGE = "we could not confirm that it arrived";
const NEWER_RECAP_FILED_MESSAGE =
  "You filed another recap after this one, so Ignite has to make this change";

export type PhotoBlobStore = {
  put(id: string, file: File): Promise<void>;
  get(id: string): Promise<File | null>;
  delete(ids: string[]): Promise<void>;
};

const memoryStore = new Map<string, string>();
const memoryStorage: StorageLike = {
  getItem: (key) => memoryStore.get(key) ?? null,
  setItem: (key, value) => {
    memoryStore.set(key, value);
  },
  removeItem: (key) => {
    memoryStore.delete(key);
  },
};

export function liveStorage(): StorageLike {
  try {
    if (typeof window !== "undefined" && window.localStorage) return window.localStorage;
  } catch {
    /* Safari private mode throws on even *reading* localStorage */
  }
  return memoryStorage;
}

export const pendingRecapKey = (code: string) => `@spark.checkin.pendingRecap/${code}`;
/** Recaps waiting behind the first one. The first stays under the key above,
 *  where a page saved before this looks for it. */
export const morePendingRecapsKey = (code: string) => `${pendingRecapKey(code)}/more`;

export function memoryPhotoStore(): PhotoBlobStore {
  const blobs = new Map<string, File>();
  return {
    async put(id, file) {
      blobs.set(id, file);
    },
    async get(id) {
      return blobs.get(id) ?? null;
    },
    async delete(ids) {
      for (const id of ids) blobs.delete(id);
    },
  };
}

const IDB_NAME = "spark-checkin";
const IDB_STORE = "recap-photos";

function openRecapPhotoDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("no indexedDB"));
      return;
    }
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) db.createObjectStore(IDB_STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("idb open failed"));
  });
}

async function readRecapPhoto(id: string): Promise<File | null> {
  const db = await openRecapPhotoDb();
  try {
    type Row = { blob: Blob | ArrayBuffer; name: string; type: string };
    const row = await new Promise<Row | File | null>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, "readonly");
      const req = tx.objectStore(IDB_STORE).get(id);
      req.onsuccess = () => resolve((req.result as Row | File | null) ?? null);
      req.onerror = () => reject(req.error ?? new Error("idb get failed"));
      tx.onabort = () => reject(tx.error ?? new Error("idb get aborted"));
    });
    if (!row) return null;
    if (row instanceof File) return row;
    return new File([row.blob], row.name || "photo.jpg", {
      type: row.type || "image/jpeg",
    });
  } finally {
    db.close();
  }
}

export function idbPhotoStore(): PhotoBlobStore {
  return {
    async put(id, file) {
      // As bytes, not as a file. Safari turns a stored file down in private
      // browsing, and writes it next to the database, where a page closed in
      // the middle of it leaves an entry without a photo. Only a long video
      // stays a file: it would not fit in memory.
      const blob =
        file.size > SNAPSHOT_MAX_BYTES ? file : await file.arrayBuffer().catch(() => file);
      const db = await openRecapPhotoDb();
      try {
        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction(IDB_STORE, "readwrite");
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error ?? new Error("idb put failed"));
          // A full device (QuotaExceededError) aborts the transaction without
          // an error event — without this the put never settles.
          tx.onabort = () => reject(tx.error ?? new Error("idb put aborted"));
          tx.objectStore(IDB_STORE).put(
            { blob, name: file.name, type: file.type },
            id,
          );
        });
      } finally {
        db.close();
      }
    },
    async get(id) {
      // The first read after the phone was locked can fail in Safari.
      for (const wait of [200, 1000]) {
        try {
          return await readRecapPhoto(id);
        } catch {
          await new Promise((resolve) => setTimeout(resolve, wait));
        }
      }
      return readRecapPhoto(id);
    },
    async delete(ids) {
      if (!ids.length) return;
      const db = await openRecapPhotoDb();
      try {
        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction(IDB_STORE, "readwrite");
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error ?? new Error("idb delete failed"));
          tx.onabort = () => reject(tx.error ?? new Error("idb delete aborted"));
          const store = tx.objectStore(IDB_STORE);
          for (const id of ids) store.delete(id);
        });
      } finally {
        db.close();
      }
    },
  };
}

const fallbackPhotoStore = memoryPhotoStore();

export function livePhotoStore(): PhotoBlobStore {
  try {
    if (typeof indexedDB !== "undefined") return idbPhotoStore();
  } catch {
    /* private mode */
  }
  return fallbackPhotoStore;
}

export function partialPhotoWarningKey(code: string): string {
  return `spark:checkin:partial-photo-warn:v1:${code}`;
}

export function readPartialPhotoWarning(
  code: string,
  storage: StorageLike = liveStorage(),
): PartialPhotoWarning | null {
  if (!code) return null;
  try {
    const raw = storage.getItem(partialPhotoWarningKey(code));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PartialPhotoWarning;
    if (!parsed || typeof parsed.droppedCount !== "number" || parsed.droppedCount <= 0) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function writePartialPhotoWarning(
  code: string,
  warning: PartialPhotoWarning,
  storage: StorageLike = liveStorage(),
): void {
  if (!code) return;
  try {
    storage.setItem(partialPhotoWarningKey(code), JSON.stringify(warning));
  } catch (error) {
    notifyStorageQuotaExceeded("offlineRecap.writePartialPhotoWarning", error, partialPhotoWarningKey(code));
  }
}

export function clearPartialPhotoWarning(
  code: string,
  storage: StorageLike = liveStorage(),
): void {
  if (!code) return;
  try {
    storage.removeItem(partialPhotoWarningKey(code));
  } catch {
    /* ignore */
  }
}

export function partialPhotoWarningBanner(warning: PartialPhotoWarning): string {
  const n = warning.droppedCount;
  const noun = n === 1 ? "1 photo" : `${n} photos`;
  const names = warning.filenames.filter(Boolean).slice(0, 3).join(", ");
  const suffix = names ? ` (${names})` : "";
  return `Your recap was sent, but ${noun}${suffix} couldn't upload after repeated retries. Please re-attach them or send them to Ignite ops so your report is complete.`;
}

export function offlineRecapBanner(iso: string): string {
  const when = formatSavedClockTime(iso);
  return when
    ? `Saved on your phone — we'll send your recap when you have signal. You don't need to fill it in again. Saved at ${when}.`
    : "Saved on your phone — we'll send your recap when you have signal. You don't need to fill it in again.";
}

function isPendingRecap(row: unknown, code: string): row is PendingRecap {
  const r = row as PendingRecap | null;
  return Boolean(
    r && r.v === 1 && r.code === code && r.id && r.token && Array.isArray(r.files),
  );
}

/** Every recap waiting on this phone for `code`, in the order they were filed. */
export function readPendingRecaps(
  code: string,
  storage: StorageLike = liveStorage(),
): PendingRecap[] {
  if (!code) return [];
  const read = (key: string): unknown => {
    try {
      return JSON.parse(storage.getItem(key) || "null") as unknown;
    } catch {
      return null;
    }
  };
  const more = read(morePendingRecapsKey(code));
  const rows: PendingRecap[] = [];
  for (const row of [read(pendingRecapKey(code)), ...(Array.isArray(more) ? more : [])]) {
    // Moving a row up writes it to the first slot before it leaves the list.
    if (isPendingRecap(row, code) && !rows.some((r) => r.id === row.id)) rows.push(row);
  }
  return rows;
}

/** One waiting recap: the one with `id`, or the first. */
export function readPendingRecap(
  code: string,
  storage: StorageLike = liveStorage(),
  id?: string,
): PendingRecap | null {
  const rows = readPendingRecaps(code, storage);
  return (id ? rows.find((r) => r.id === id) : rows[0]) ?? null;
}

function savePendingRecaps(code: string, rows: PendingRecap[], storage: StorageLike): boolean {
  const [first, ...more] = rows;
  try {
    if (first) storage.setItem(pendingRecapKey(code), JSON.stringify(first));
    if (more.length > 0) storage.setItem(morePendingRecapsKey(code), JSON.stringify(more));
    else storage.removeItem(morePendingRecapsKey(code));
    if (!first) storage.removeItem(pendingRecapKey(code));
    return true;
  } catch (error) {
    notifyStorageQuotaExceeded("offlineRecap.writePendingRecap", error, pendingRecapKey(code));
    return false;
  }
}

/** Save one row: over the row with its id, or behind the others. */
export function writePendingRecap(
  pending: PendingRecap,
  storage: StorageLike = liveStorage(),
): PendingRecap | null {
  const rows = readPendingRecaps(pending.code, storage);
  const at = rows.findIndex((r) => r.id === pending.id);
  if (at < 0) rows.push(pending);
  else rows[at] = pending;
  return savePendingRecaps(pending.code, rows, storage) ? pending : null;
}

/** Remove the row with `id`, or every row for the link. */
export function clearPendingRecap(
  code: string,
  storage: StorageLike = liveStorage(),
  id?: string,
): void {
  savePendingRecaps(
    code,
    id ? readPendingRecaps(code, storage).filter((r) => r.id !== id) : [],
    storage,
  );
}

/** Permanently discard a queued or rejected recap along with its IndexedDB photo blobs. */
export async function discardPendingRecap(
  code: string,
  storage: StorageLike = liveStorage(),
  photos: PhotoBlobStore = livePhotoStore(),
  id?: string,
): Promise<void> {
  const pending = readPendingRecap(code, storage, id);
  if (pending && pending.files.length > 0) {
    try {
      await photos.delete(pending.files.map((f) => f.id));
    } catch {
      /* leftover blobs must not block discarding a stuck recap */
    }
  }
  if (pending) clearPendingRecap(code, storage, pending.id);
}

/** The last recap this session filed, kept on this phone so "Edit recap" can
 *  open filled in. Same scope as the draft it was: link plus session. */
export type FiledRecap = { v: 1; key: string; at: number; draft: RecapDraft };

const FILED_PREFIX = "@spark.checkin.filed/";
export const FILED_MAX_AGE_MS = 36 * 60 * 60 * 1000;

export const filedRecapKey = (code: string, token: string) =>
  `${FILED_PREFIX}${code}/${token.slice(-24)}`;

function readFiledRow(
  code: string,
  token: string,
  storage: StorageLike,
): (Omit<FiledRecap, "draft"> & { draft?: RecapDraft }) | null {
  if (!code || !token) return null;
  try {
    const row = JSON.parse(storage.getItem(filedRecapKey(code, token)) || "null") as FiledRecap | null;
    return row && row.v === 1 && row.key ? row : null;
  } catch {
    return null;
  }
}

export function readFiledRecap(
  code: string,
  token: string,
  storage: StorageLike = liveStorage(),
): FiledRecap | null {
  const row = readFiledRow(code, token, storage);
  return row?.draft?.values ? (row as FiledRecap) : null;
}

export function clearFiledRecap(
  code: string,
  token: string,
  storage: StorageLike = liveStorage(),
): void {
  try {
    storage.removeItem(filedRecapKey(code, token));
  } catch {
    /* disposable */
  }
}

/** Drop the copy of this session's filed recap. Only its key stays, and only
 *  while a recap of the session still waits: it says which one is the newest. */
export function forgetFiledRecap(
  code: string,
  tokenOrTail: string,
  storage: StorageLike = liveStorage(),
): void {
  const tail = tokenOrTail.slice(-24);
  const row = readFiledRow(code, tail, storage);
  clearFiledRecap(code, tail, storage);
  if (!row || !readPendingRecaps(code, storage).some((r) => r.token.slice(-24) === tail)) return;
  try {
    storage.setItem(filedRecapKey(code, tail), JSON.stringify({ v: 1, key: row.key, at: row.at }));
  } catch {
    /* it was smaller than what it replaces */
  }
}

/** Drop the copies that earlier shifts left behind, on every link. */
export function forgetOldFiledRecaps(storage: StorageLike = liveStorage(), now = Date.now()): void {
  try {
    const all = storage as StorageLike & { length?: number; key?(i: number): string | null };
    for (let i = (all.length ?? 0) - 1; i >= 0; i--) {
      const key = all.key?.(i);
      if (!key?.startsWith(FILED_PREFIX)) continue;
      const [code, ...rest] = key.slice(FILED_PREFIX.length).split("/");
      const tail = rest.join("/");
      if (now - (readFiledRow(code, tail, storage)?.at ?? 0) > FILED_MAX_AGE_MS) {
        forgetFiledRecap(code, tail, storage);
      }
    }
  } catch {
    /* unreadable leftovers are harmless */
  }
}

/** Remember `row` as filed, and drop copies earlier shifts left behind. */
function keepFiledRecap(row: PendingRecap, storage: StorageLike): void {
  const now = Date.now();
  const mine = filedRecapKey(row.code, row.token);
  // Its photo came through after a newer recap was filed: that one stays.
  const kept = readFiledRow(row.code, row.token, storage);
  if (row.late && kept && kept.key !== row.id) return;
  const filed: FiledRecap = {
    v: 1,
    key: row.id,
    at: now,
    draft: {
      ...(row.draft ?? { v: 1, ...pendingRecapToDraftFields(row) }),
      savedAt: now,
      photos: row.files
        .filter((f) => f.blobName)
        .map((f) => ({
          id: f.id,
          blobName: f.blobName,
          category: f.category,
          name: f.filename,
          type: f.contentType,
          ...(f.sha256 ? { sha256: f.sha256 } : {}),
        })),
    },
  };
  forgetOldFiledRecaps(storage, now);
  try {
    storage.setItem(mine, JSON.stringify(filed));
  } catch (error) {
    // An older copy would open "Edit recap" with answers that were replaced.
    // Which recap is the newest still has to be known (postPendingRecap).
    clearFiledRecap(row.code, row.token, storage);
    try {
      storage.setItem(mine, JSON.stringify({ v: 1, key: row.id, at: now }));
    } catch {
      /* no room even for that */
    }
    notifyStorageQuotaExceeded("offlineRecap.keepFiledRecap", error, mine);
  }
}

/** Convert a queued/rejected PendingRecap back into form-draft fields for "Edit & fix". */
export function pendingRecapToDraftFields(pending: PendingRecap): {
  values: Record<string, string | string[]>;
  samples: Record<string, string>;
  productSales?: Record<string, string>;
  engagements: string;
  usedCorpoCard: boolean | null;
  store?: { name: string; number: string; noNumber: boolean };
} {
  const values: Record<string, string | string[]> = {};
  for (const fv of pending.fieldValues ?? []) {
    if (!fv.customFieldId) continue;
    const raw = String(fv.value ?? "");
    if (raw.startsWith("[")) {
      try {
        const parsed = JSON.parse(raw) as unknown;
        if (Array.isArray(parsed) && parsed.every((x) => typeof x === "string")) {
          values[fv.customFieldId] = parsed;
          continue;
        }
      } catch {
        /* keep plain string */
      }
    }
    values[fv.customFieldId] = raw;
  }
  const samples: Record<string, string> = {};
  for (const s of pending.productSamples ?? []) {
    if (s.productId) samples[s.productId] = String(s.quantity);
  }
  const productSales: Record<string, string> = {};
  for (const s of pending.productSales ?? []) {
    if (s.productId) productSales[s.productId] = String(s.quantity);
  }
  return {
    values,
    samples,
    ...(Object.keys(productSales).length > 0 ? { productSales } : {}),
    engagements:
      pending.totalEngagements != null && Number.isFinite(pending.totalEngagements)
        ? String(pending.totalEngagements)
        : "",
    usedCorpoCard:
      pending.usedCorpoCard === true || pending.usedCorpoCard === false
        ? pending.usedCorpoCard
        : null,
    ...(pending.storeName || pending.storeNumberShown !== undefined
      ? {
          store: {
            name: pending.storeName ?? "",
            number: pending.storeNumber ?? "",
            noNumber: Boolean(pending.storeName) && !(pending.storeNumber ?? "").trim(),
          },
        }
      : {}),
  };
}

/**
 * Keep a submitted recap on this phone until the server has it.
 *
 * A form that already has a row (same `id`, or without one the same session
 * and kind of recap) writes over it. Anything else gets a row of its own, so
 * no recap can take the place of another.
 */
export async function enqueueRecap(
  args: Omit<
    PendingRecap,
    "v" | "id" | "submittedAt" | "queuedAt" | "rejected" | "editedAt" | "resent" | "late" | "ownKey"
  > & {
    /** The key the live send uses, so a queued retry of a send whose answer
     *  was lost is recognised by the server instead of filed again. */
    id?: string;
    submittedAt?: string;
    nowMs?: number;
    photoFiles?: Record<string, File>;
  },
  storage: StorageLike = liveStorage(),
  photos: PhotoBlobStore = livePhotoStore(),
): Promise<PendingRecap & { unsaved?: true }> {
  // Spread, not listed: units sold were once left out of a list here.
  const { id, submittedAt, nowMs = Date.now(), photoFiles, ...recap } = args;
  const existing = readPendingRecaps(args.code, storage).find((r) =>
    id ? r.id === id : r.token === args.token && Boolean(r.forceNew) === Boolean(args.forceNew),
  );
  // The form and the queue may each have sent the same photo. The name the
  // queue has is the one the recap may already be filed with, so it stays.
  const filedCopy = readFiledRow(args.code, args.token, storage);
  const known = [
    ...(existing?.files ?? []),
    ...(filedCopy && filedCopy.key === id ? (filedCopy.draft?.photos ?? []) : []),
  ];
  const renamed = new Map<string, string>();
  const files = recap.files.map((f) => {
    const blobName = known.find((k) => k.id === f.id && k.blobName)?.blobName ?? f.blobName;
    if (f.blobName && blobName) renamed.set(f.blobName, blobName);
    return { ...f, blobName };
  });
  const coBrands = recap.coBrands?.map((entry) =>
    entry.files
      ? {
          ...entry,
          files: entry.files.map((f) => ({ ...f, blobName: renamed.get(f.blobName) ?? f.blobName })),
        }
      : entry,
  );
  // Late photos of the filed recap are not on the form that edits it, also not
  // one that is uploaded but not confirmed. One the form did have was removed.
  const onForm = new Set(files.map((f) => f.id));
  const formHad = (f: PendingRecapFile) =>
    Boolean(f.blobName) &&
    filedCopy?.key === existing?.id &&
    Boolean(filedCopy?.draft?.photos?.some((p) => p.id === f.id));
  const stillSending = (existing?.files ?? [])
    .filter((f) => !onForm.has(f.id))
    .filter((f) => f.notOnForm || (existing?.late?.includes(f.id) && !formHad(f)))
    .map((f): PendingRecapFile => ({ ...f, notOnForm: true }));
  const pending: PendingRecap = {
    ...recap,
    ...(coBrands ? { coBrands } : {}),
    v: 1,
    id: existing?.id ?? id ?? newIdempotencyKey(),
    submittedAt: existing?.submittedAt ?? submittedAt ?? new Date(nowMs).toISOString(),
    queuedAt: existing?.queuedAt ?? nowMs,
    editedAt: Math.max(nowMs, (existing?.editedAt ?? 0) + 1),
    files: [...files, ...stillSending],
    ...(existing?.filed ? { filed: true } : {}),
    ...(existing?.tried ? { tried: true } : {}),
    ...(existing?.tried || existing?.resent ? { resent: true } : {}),
    ...(!existing || existing.ownKey ? { ownKey: true } : {}),
  };
  let saved = writePendingRecap(pending, storage) !== null;
  for (const [photoId, file] of Object.entries(photoFiles ?? {})) {
    try {
      await photos.put(photoId, file);
    } catch (error) {
      saved = false;
      notifyStorageQuotaExceeded("offlineRecap.enqueueRecap", error, photoId);
    }
  }
  return saved ? pending : { ...pending, unsaved: true };
}

export type RecapFlushResult = "none" | "flushed" | "retry" | "already" | "rejected";

export function markRecapRejected(
  pending: PendingRecap,
  rejection: { status: number; message?: string },
  storage: StorageLike = liveStorage(),
): void {
  const rest: PendingRecap = { ...pending };
  delete rest.tried;
  writePendingRecap(
    {
      ...rest,
      rejected: {
        status: rejection.status,
        message: String(rejection.message ?? "").trim(),
        at: Date.now(),
      },
    },
    storage,
  );
}

/**
 * The BA tapped Try again on a refused recap: lift the hold so the next
 * flush posts it again, and give photos that were given up on a fresh run.
 * Returns the row as it now stands (null if there is nothing queued).
 */
export function clearRecapRejection(
  code: string,
  storage: StorageLike = liveStorage(),
  id?: string,
): PendingRecap | null {
  const pending = readPendingRecap(code, storage, id);
  if (!pending || !pending.rejected) return pending;
  const rest: PendingRecap = { ...pending };
  delete rest.rejected;
  return writePendingRecap(
    {
      ...rest,
      files: rest.files.map((f) => (f.blobName ? f : { ...f, attempts: 0 })),
    },
    storage,
  );
}

const UPLOAD_NAME_EXT = new Set([
  "jpg",
  "jpeg",
  "png",
  "heic",
  "heif",
  "webp",
  "gif",
  "avif",
  "mp4",
  "mov",
  "m4v",
  "webm",
  "3gp",
]);

function checkinUploadFilename(name: string, contentType: string): string {
  const clean = name.split("?")[0]?.split("#")[0] ?? "";
  const dot = clean.lastIndexOf(".");
  const ext = dot >= 0 ? clean.slice(dot + 1).toLowerCase() : "";
  if (UPLOAD_NAME_EXT.has(ext)) return clean || "photo.jpg";
  const suffix =
    contentType === "image/png"
      ? "png"
      : contentType === "image/heic"
        ? "heic"
        : contentType === "image/heif"
          ? "heif"
          : contentType === "image/webp"
            ? "webp"
            : contentType === "video/webm"
              ? "webm"
              : contentType.startsWith("video/")
                ? "mp4"
                : "jpg";
  const base = (clean.replace(/\.[^.]+$/, "") || "photo").replace(/\.+$/, "") || "photo";
  return `${base}.${suffix}`;
}

/**
 * Mint a signed URL and PUT the file. Fresh URL each attempt so an expired
 * signature is not a dead end. Network / gateway failures retry; 4xx other
 * than 408 do not loop forever.
 */
export async function putCheckinPhoto(args: {
  code: string;
  token: string;
  file: File;
  apiOrigin: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: { url?: number; put?: number };
}): Promise<{ blobName: string }> {
  // Short-circuit immediately when the browser already knows it is offline so
  // we never burn 3×20s fetch timeouts staging photos in a store dead zone.
  if (isNavigatorOffline()) {
    throw new PhotoUploadTimeoutError("navigator_offline");
  }
  const fetchImpl = args.fetchImpl ?? fetch;
  const contentType = browserPlayableContentType({
    type: args.file.type,
    name: args.file.name || "photo.jpg",
  });
  const filename = checkinUploadFilename(args.file.name || "photo.jpg", contentType);
  const materialized = await snapshotFileToMemory(args.file, PHOTO_RELAY_MAX_BYTES);
  // Stamp the blob type to the signed type. Chrome on Android will PUT the
  // File's own type and ignore a mismatched Content-Type header, which 403s
  // a v4 signature (the .mov → video/mp4 rewrite hit this).
  const body =
    materialized.type === contentType && materialized.name === filename
      ? materialized
      : new File([materialized], filename, { type: contentType });
  const urlTimeoutMs = args.timeoutMs?.url ?? PHOTO_URL_TIMEOUT_MS;
  const putTimeoutMs = args.timeoutMs?.put ?? photoPutTimeoutMs(body.size);
  let lastError: unknown = new Error("upload failed");
  let lastStage = "upload_url";
  let mintedOk = false;
  let cachedSigned: { uploadUrl: string; blobName: string } | null = null;

  const pauseBeforeRetry = async (attemptIdx: number, baseMs = 1200) => {
    if (attemptIdx + 1 >= PHOTO_PUT_ATTEMPTS) return;
    const jitter = Math.floor(Math.random() * 250);
    await new Promise((r) =>
      setTimeout(r, Math.min(4000, baseMs * (attemptIdx + 1) + jitter)),
    );
  };

  for (let attempt = 0; attempt < PHOTO_PUT_ATTEMPTS; attempt++) {
    let stageHere = "upload_url";
    try {
      let meta: { uploadUrl?: string; blobName?: string; message?: string };
      if (cachedSigned) {
        meta = cachedSigned;
      } else {
        const urlRes = await fetchWithDeadline(
          fetchImpl,
          `${args.apiOrigin}/api/public/checkin/${encodeURIComponent(args.code)}/upload-url`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              session: args.token,
              filename,
              contentType,
            }),
          },
          urlTimeoutMs,
        );
        meta = {};
        try {
          meta = (await urlRes.json()) as typeof meta;
        } catch {
          meta = {};
        }
        if (!urlRes.ok || !meta.uploadUrl || !meta.blobName) {
          lastStage = `upload_url_${urlRes.status}`;
          const detail =
            meta.message ||
            (urlRes.status === 429
              ? "Too many photo uploads — wait a minute, then tap Retry."
              : "Couldn't prepare that photo for upload.");
          if (isOfflineClockFailure({ status: urlRes.status })) {
            lastError = attachUploadDiagnostic(new Error(detail), lastStage, urlRes.status);
            // Rate limits need extra breathing room; transient 5xx also backs off.
            await pauseBeforeRetry(attempt, urlRes.status === 429 ? 2500 : 1200);
            continue;
          }
          throw attachUploadDiagnostic(new Error(detail), lastStage, urlRes.status);
        }
        cachedSigned = { uploadUrl: meta.uploadUrl, blobName: meta.blobName };
      }
      mintedOk = true;
      stageHere = "gcs_put";
      const put = await fetchWithDeadline(
        fetchImpl,
        meta.uploadUrl!,
        {
          method: "PUT",
          headers: { "Content-Type": contentType },
          body,
        },
        putTimeoutMs,
      );
      if (put.ok) return { blobName: meta.blobName! };
      lastStage = `gcs_put_${put.status}`;
      if (put.status === 401 || put.status === 403 || isOfflineClockFailure({ status: put.status })) {
        // Expired/rejected signature must remint; transient 5xx reuses the signed URL.
        if (put.status === 401 || put.status === 403) cachedSigned = null;
        lastError = attachUploadDiagnostic(new Error("upload failed"), lastStage, put.status);
        await pauseBeforeRetry(attempt, put.status === 429 ? 2500 : 1000);
        continue;
      }
      throw attachUploadDiagnostic(new Error("upload failed"), lastStage, put.status);
    } catch (error) {
      const errStage =
        error instanceof PhotoUploadTimeoutError
          ? `${stageHere}_timeout`
          : error instanceof TypeError
            ? `${stageHere}_typeerror`
            : lastStage;
      lastStage = errStage;
      lastError = attachUploadDiagnostic(error, errStage);
      // Re-trying a stalled link just triples the wait before Retry shows.
      if (error instanceof PhotoUploadTimeoutError) throw lastError;
      if (!isOfflineClockFailure({ error })) throw lastError;
      await pauseBeforeRetry(attempt, 1000);
    }
  }

  // API-relay fallback: if `/upload-url` succeeded (so api.igniteproductions.co
  // is reachable) but every direct GCS PUT failed (Android ERR_UPLOAD_FILE_CHANGED,
  // QUIC reset, or Wi-Fi blocking storage.googleapis.com), relay through the API.
  if (mintedOk && body.size > 0 && body.size <= PHOTO_RELAY_MAX_BYTES) {
    try {
      const form = new FormData();
      form.append("session", args.token);
      form.append("filename", filename);
      form.append("contentType", contentType);
      form.append("file", body, filename);
      const relayRes = await fetchWithDeadline(
        fetchImpl,
        `${args.apiOrigin}/api/public/checkin/${encodeURIComponent(args.code)}/upload-photo`,
        {
          method: "POST",
          body: form,
        },
        putTimeoutMs,
      );
      if (relayRes.ok) {
        const relayMeta = (await relayRes.json().catch(() => ({}))) as {
          blobName?: string;
        };
        if (relayMeta.blobName) {
          return { blobName: relayMeta.blobName };
        }
      }
      lastStage = `${lastStage}|relay_${relayRes.status}`;
    } catch (relayErr) {
      const relayKind =
        relayErr instanceof PhotoUploadTimeoutError
          ? "timeout"
          : relayErr instanceof TypeError
            ? "typeerror"
            : "err";
      lastStage = `${lastStage}|relay_${relayKind}`;
    }
  }

  throw attachUploadDiagnostic(lastError, `${lastStage} (${Math.round(body.size / 1024)}KB ${contentType})`);
}

export type RecapPostResult = {
  ok: boolean;
  status: number;
  already?: boolean;
  /** The server knew this key and answered from memory. */
  replayed?: boolean;
  /** ... and it says that it took the change that came with it. */
  updated?: boolean;
  permanentConflict?: boolean;
  /** Not turned down by the server: this page would not call it sent. */
  held?: boolean;
  message?: string;
  errorCode?: string;
  blockedBlobs?: string[];
};

type RecapPost = (body: Record<string, unknown>) => Promise<RecapPostResult>;

/**
 * One recap request per link at a time, from the form or from the queue. The
 * server puts a recap it cannot place on the newest one, so an earlier recap
 * still on the wire could land on the one filed after it.
 */
export function takeRecapTurn<T>(code: string, run: () => Promise<T>): Promise<T> {
  const turn = (recapTurns.get(code) ?? Promise.resolve()).then(run);
  recapTurns.set(
    code,
    turn.then(
      () => undefined,
      () => undefined,
    ),
  );
  return turn;
}
const recapTurns = new Map<string, Promise<void>>();

/** True once a recap filed after `row` may be the newest on the server. */
function newerRecapFiled(row: PendingRecap, storage: StorageLike): boolean {
  const filed = readFiledRow(row.code, row.token, storage);
  if (filed && filed.key !== row.id) return true;
  return readPendingRecaps(row.code, storage).some(
    (r) => r.id !== row.id && r.token === row.token && r.tried && !r.filed,
  );
}

/**
 * Post `row` so that it can only land on its own recap.
 *
 * A server that finds a recap by its key puts it there, and says `updated`.
 * One that does not puts it on the newest recap without `forceNew`, which is
 * right until another one is filed, and with `forceNew` adds a recap or, for a
 * key it knows, saves nothing. So a known key is asked for first.
 */
export async function postPendingRecap(
  row: PendingRecap,
  body: Record<string, unknown>,
  post: RecapPost,
  storage: StorageLike = liveStorage(),
): Promise<RecapPostResult> {
  const newer = newerRecapFiled(row, storage);
  const send = (forceNew: boolean | undefined) =>
    post({
      ...body,
      forceNew,
      ...(row.ownKey || row.filed ? { ownKey: true } : {}),
      // Its answers are filed, and Ignite may have corrected them since. Named,
      // so that a photo Ignite took off the recap is not put back.
      ...(row.late
        ? {
            latePhotos: true,
            latePhotoBlobs: row.files
              .filter((f) => f.blobName && row.late?.includes(f.id))
              .map((f) => f.blobName),
          }
        : {}),
      ...(forceNew && row.forceNew && row.shiftLabel
        ? { shiftLabel: row.shiftLabel, secondShift: row.secondShift ?? true }
        : {}),
    });
  const refused = (message: string): RecapPostResult => ({
    ok: false,
    status: 400,
    held: true,
    message,
  });

  if (row.recapOnly) {
    const res = await send(row.forceNew);
    return res.replayed && !res.updated && (row.filed || row.resent)
      ? refused(row.late ? LATE_PHOTO_NOT_CONFIRMED_MESSAGE : CHANGE_NOT_CONFIRMED_MESSAGE)
      : res;
  }
  const res = await send(newer ? true : row.forceNew);
  if (!res.replayed || res.updated) return res;
  // The recap is filed and this server saved nothing. It is the newest one, so
  // send it once more as a change to that.
  if (!newer) return send(false);
  if (row.late) return refused(LATE_PHOTO_NOT_CONFIRMED_MESSAGE);
  if (row.filed) return refused(NEWER_RECAP_FILED_MESSAGE);
  return row.resent ? refused(CHANGE_NOT_CONFIRMED_MESSAGE) : res;
}

/**
 * The form's own send went through. The row stays only for photos that did
 * not go along; `sentIds` are the ones that did. False when those photos
 * could not be kept on this phone.
 */
export async function settleSentRecap(
  row: PendingRecap,
  sentIds: ReadonlySet<string>,
  storage: StorageLike = liveStorage(),
  photos: PhotoBlobStore = livePhotoStore(),
): Promise<boolean> {
  keepFiledRecap(row, storage);
  const late = row.files.filter((f) => !sentIds.has(f.id));
  let kept = true;
  if (late.length > 0) {
    const rest: PendingRecap = { ...row };
    delete rest.tried;
    delete rest.resent;
    kept =
      writePendingRecap({ ...rest, filed: true, late: late.map((f) => f.id) }, storage) !== null;
  } else {
    clearPendingRecap(row.code, storage, row.id);
  }
  try {
    await photos.delete(row.files.filter((f) => sentIds.has(f.id)).map((f) => f.id));
  } catch {
    /* leftover blobs are harmless */
  }
  return kept;
}

type FlushArgs = {
  code: string;
  postRecap: RecapPost;
  putPhoto: (file: File, token: string) => Promise<{ blobName: string }>;
  /** Called with each row the server took: a recap, or photos sent after it. */
  onSent?: (row: PendingRecap) => void;
};

export async function flushPendingRecap(
  args: FlushArgs,
  storage: StorageLike = liveStorage(),
  photos: PhotoBlobStore = livePhotoStore(),
): Promise<RecapFlushResult> {
  const existing = inflightRecap.get(args.code);
  if (existing) return existing;
  const p = flushRecapsOnce(args, storage, photos).finally(() =>
    inflightRecap.delete(args.code),
  );
  inflightRecap.set(args.code, p);
  return p;
}

// One flush per link at a time — see the same guard in offlineClock.ts. Two
// concurrent flushes filed the same recap (and its photos) twice.
const inflightRecap = new Map<string, Promise<RecapFlushResult>>();

/** A send whose answer is missing goes first: whether it was filed decides
 *  where the rest may land. Then changes to filed recaps, then new ones. */
const sendOrder = (row: PendingRecap): number => (row.filed ? 1 : row.tried ? 0 : 2);

async function flushRecapsOnce(
  args: FlushArgs,
  storage: StorageLike,
  photos: PhotoBlobStore,
): Promise<RecapFlushResult> {
  // The form may be sending one of these right now. Let it finish.
  await recapTurns.get(args.code);
  const rows = readPendingRecaps(args.code, storage).sort((a, b) => sendOrder(a) - sendOrder(b));
  const waiting = new Set<string>();
  let sent: RecapFlushResult | null = null;
  let retry = false;
  let rejected = false;
  for (const row of rows) {
    // Refused for good: held on the device until the BA asks for another try.
    if (row.rejected) {
      rejected = true;
      continue;
    }
    // A recap may not overtake an earlier one of the same session.
    if (waiting.has(row.token)) {
      retry = true;
      continue;
    }
    const result = await flushRecapRow(args, row.id, storage, photos);
    if (result === "flushed" || result === "already") sent = result;
    else if (result === "rejected") rejected = true;
    else if (result !== "none") {
      retry = true;
      if (!row.late) waiting.add(row.token);
    }
  }
  return sent ?? (retry ? "retry" : rejected ? "rejected" : "none");
}

/** Change one photo of a row as the row stands now, not as it was read. One
 *  that the form sent in the meantime keeps its name. */
function updateRowPhoto(
  code: string,
  id: string,
  photoId: string,
  change: Partial<PendingRecapFile>,
  storage: StorageLike,
): void {
  const row = readPendingRecap(code, storage, id);
  if (!row) return;
  writePendingRecap(
    {
      ...row,
      // The send whose answer is missing went without this photo.
      ...(row.tried && change.blobName ? { resent: true } : {}),
      files: row.files.map((f) => (f.id === photoId && !f.blobName ? { ...f, ...change } : f)),
    },
    storage,
  );
}

const photoGivenUp = (file: PendingRecapFile) =>
  (file.attempts ?? 0) >= PHOTO_FLUSH_MAX_ATTEMPTS;

async function flushRecapRow(
  args: FlushArgs,
  id: string,
  storage: StorageLike,
  photos: PhotoBlobStore,
): Promise<RecapFlushResult> {
  const { code } = args;
  const queued = readPendingRecap(code, storage, id);
  if (!queued) return "none";
  const gone = new Set<string>(); // bytes no longer on this device
  for (const file of queued.files) {
    if (file.blobName) continue;
    // No answer from the phone's storage is not "no photo". Safari stops it
    // while the phone is locked, and this runs as soon as the page is back.
    let blob: File | null = null;
    let unread: unknown = null;
    try {
      // The page can go away after the recap was kept and before its photos
      // were. The draft still has them then.
      blob =
        (await photos.get(file.id)) ??
        (await photos.get(draftPhotoBlobId(code, queued.token, file.id)));
    } catch (error) {
      unread = error ?? new Error("photo store failed");
    }
    if (!blob && !unread) {
      gone.add(file.id);
      continue;
    }
    if (photoGivenUp(file)) continue;
    try {
      if (!blob) throw unread;
      const { blobName } = await args.putPhoto(blob, queued.token);
      updateRowPhoto(code, id, file.id, { blobName }, storage);
    } catch (error) {
      // No signal, a rate limit or a server blip is not a reason to file the recap
      // WITHOUT this photo. Hold it and try again next flush, for as long as
      // the service is down; only a photo that is turned down is given up on.
      if (isOfflineClockFailure({ error }) || isPhotoServiceBusy(error)) return "retry";
      const attempts = (file.attempts ?? 0) + 1;
      updateRowPhoto(code, id, file.id, { attempts }, storage);
      if (attempts < PHOTO_FLUSH_MAX_ATTEMPTS) return "retry";
    }
  }
  return takeRecapTurn(code, () => sendRow(args, id, gone, storage, photos));
}

async function sendRow(
  args: FlushArgs,
  id: string,
  gone: ReadonlySet<string>,
  storage: StorageLike,
  photos: PhotoBlobStore,
): Promise<RecapFlushResult> {
  const { code } = args;
  // Read again: it may have been edited, sent or discarded while photos went up.
  const pending = readPendingRecap(code, storage, id);
  if (!pending) return "none";
  if (pending.rejected) return "rejected";
  if (pending.files.some((f) => !f.blobName && !photoGivenUp(f) && !gone.has(f.id))) {
    return "retry";
  }

  const uploaded = pending.files.filter((f) => f.blobName);
  const dropped = pending.files.filter((f) => !f.blobName);
  const hostUploaded = uploaded.filter((f) => !f.category?.startsWith("cobrand:"));
  const coBrandUploaded = uploaded.filter((f) => f.category?.startsWith("cobrand:"));
  /** The recap is on the server. True when photos that were turned down stay
   *  in the line, until the BA tries again or discards them. */
  const finish = async (): Promise<boolean> => {
    const turnedDown = dropped.filter((f) => !gone.has(f.id));
    const rest: PendingRecap = {
      ...pending,
      filed: true,
      late: turnedDown.map((f) => f.id),
      rejected: { status: 0, message: "", at: Date.now() },
    };
    delete rest.tried;
    delete rest.resent;
    // Not when it was discarded meanwhile, and not when there is no room.
    const held =
      turnedDown.length > 0 &&
      readPendingRecap(code, storage, id) !== null &&
      writePendingRecap(rest, storage) !== null;
    if (!held) clearPendingRecap(code, storage, id);
    const lost = held ? dropped.filter((f) => gone.has(f.id)) : dropped;
    if (lost.length > 0) {
      writePartialPhotoWarning(
        code,
        {
          droppedCount: lost.length,
          filenames: lost.map((f) => f.filename),
          at: Date.now(),
        },
        storage,
      );
    } else {
      clearPartialPhotoWarning(code, storage);
    }
    try {
      // What arrived, and what nothing will send any more.
      await photos.delete([...uploaded, ...lost].map((f) => f.id));
    } catch {
      /* leftover blobs are cheaper than a stuck queue */
    }
    return held;
  };

  if (pending.late && !pending.late.some((photoId) => uploaded.some((f) => f.id === photoId))) {
    // The recap is filed and none of its late photos can follow.
    return (await finish()) ? "rejected" : "flushed";
  }
  if (hostUploaded.length === 0) {
    // Every host photo is either given up on or no longer on this device, so no
    // later tick can change the answer. This used to "retry" silently
    // forever without making a single request.
    markRecapRejected(pending, { status: 0, message: NO_PHOTOS_SENT_MESSAGE }, storage);
    return "rejected";
  }

  const coBrandsForPost = pending.coBrands?.map((entry) => {
    const seen = new Set<string>((entry.files ?? []).map((f) => f.blobName));
    const merged = [...(entry.files ?? [])];
    for (const f of coBrandUploaded) {
      if (!f.blobName || seen.has(f.blobName)) continue;
      const rest = (f.category ?? "").slice("cobrand:".length);
      const colon = rest.indexOf(":");
      const tenantId = colon > 0 ? rest.slice(0, colon) : rest;
      if (tenantId !== entry.tenantId) continue;
      seen.add(f.blobName);
      merged.push({
        blobName: f.blobName,
        ...(f.sha256 ? { sha256: f.sha256 } : {}),
      });
    }
    return merged.length > 0 ? { ...entry, files: merged } : entry;
  });

  writePendingRecap({ ...pending, tried: true }, storage);
  let res: RecapPostResult;
  try {
    res = await postPendingRecap(
      pending,
      {
        session: pending.token,
        idempotencyKey: pending.id,
        fieldValues: pending.fieldValues,
        files: hostUploaded.map((f) => ({
          blobName: f.blobName,
          category: f.category,
          ...(f.sha256 ? { sha256: f.sha256 } : {}),
        })),
        productSamples: pending.productSamples,
        // [] is an answer (none sold); left out means the form did not ask.
        ...(pending.productSales ? { productSales: pending.productSales } : {}),
        totalEngagements: pending.totalEngagements,
        ...(pending.templateId ? { templateId: pending.templateId } : {}),
        usedCorpoCard: pending.usedCorpoCard,
        ...(pending.storeName
          ? { storeName: pending.storeName, storeNumber: pending.storeNumber ?? "" }
          : pending.storeNumberShown !== undefined
            ? {
                storeNumber: pending.storeNumber ?? "",
                storeNumberShown: pending.storeNumberShown,
              }
            : {}),
        ...(coBrandsForPost ? { coBrands: coBrandsForPost } : {}),
        ...(pending.submitCheck ? pending.submitCheck : {}),
      },
      args.postRecap,
      storage,
    );
  } catch {
    // Thrown = the request never got an answer. Always worth another try.
    return "retry";
  }
  const outcome = classifyRecapResponse(res);
  if (outcome === "transient") return "retry";
  const now = readPendingRecap(code, storage, id);
  if (now && now.editedAt !== pending.editedAt) {
    // Edited while it was on the wire: the newer answers still have to go.
    const rest: PendingRecap = { ...now };
    delete rest.tried;
    if (outcome === "sent") keepFiledRecap(pending, storage);
    writePendingRecap(outcome === "sent" ? { ...rest, filed: true } : rest, storage);
    return "retry";
  }
  if (outcome === "permanent") {
    if (!now) return "none"; // discarded while it was on the wire
    // Keep everything (answers, photos, draft) and stop the loop. The page
    // shows why, with a way to try again.
    markRecapRejected(pending, res, storage);
    return "rejected";
  }
  keepFiledRecap(pending, storage);
  await finish();
  args.onSent?.(pending);
  return res.already ? "already" : "flushed";
}
