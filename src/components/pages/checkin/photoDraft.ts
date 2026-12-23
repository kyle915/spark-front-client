/**
 * Recap photos that survive the walk-up page being reloaded.
 *
 * "Take photo" hands the phone to the camera app. iOS Safari and Android
 * Chrome routinely discard the backgrounded tab for memory while the camera
 * is up and reload it on return, so the shot just taken — and every photo
 * before it — vanished, while the typed answers came back from the text
 * draft. The library picker opens in-page, which is why picking from the
 * photo reel kept working.
 *
 * Bytes go to IndexedDB (the offline recap queue's store, under draft-scoped
 * keys); the per-photo list goes to localStorage. Keyed by code + session
 * token like the text draft, so the next shift starts clean.
 */
import type { StorageLike } from "./offlineClock";
import {
  liveStorage,
  livePhotoStore,
  notifyStorageQuotaExceeded,
  type PhotoBlobStore,
} from "./offlineRecap";

export type DraftPhoto = {
  id: string;
  /** Set once the GCS PUT landed; null means it still has to upload. */
  blobName: string | null;
  category: string | null;
  name: string;
  type: string;
  /** SHA-256 of the compressed upload copy, when the browser could hash it. */
  sha256?: string;
  /** Persisted count (>= 2) when flagged for showing multiple paper receipts. */
  multipleReceiptsCount?: number;
};

export type RestoredDraftPhoto = { photo: DraftPhoto; file: File | null };

const tokenTail = (token: string) => token.slice(-24);

export type DraftScope = "shift" | "additional";

/** "File another" keeps its own list, like its answers: photos of one recap
 *  must not show up on the other. */
export const draftPhotosKey = (code: string, token: string, scope: DraftScope = "shift") =>
  `@spark.checkin.draftPhotos/${code}/${tokenTail(token)}${
    scope === "additional" ? "/additional" : ""
  }`;

export const draftPhotoBlobId = (code: string, token: string, id: string) =>
  `draft/${code}/${tokenTail(token)}/${id}`;

function isDraftPhoto(raw: unknown): raw is DraftPhoto {
  if (!raw || typeof raw !== "object") return false;
  const p = raw as Record<string, unknown>;
  return (
    typeof p.id === "string" &&
    p.id !== "" &&
    (p.blobName === null || typeof p.blobName === "string") &&
    (p.category === null || typeof p.category === "string")
  );
}

export function readDraftPhotos(
  code: string,
  token: string,
  storage: StorageLike = liveStorage(),
  scope: DraftScope = "shift",
): DraftPhoto[] {
  if (!code || !token) return [];
  try {
    const raw = storage.getItem(draftPhotosKey(code, token, scope));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isDraftPhoto).map((p) => {
      const photo: DraftPhoto = {
        id: p.id,
        blobName: p.blobName || null,
        category: p.category ?? null,
        name: typeof p.name === "string" ? p.name : "",
        type: typeof p.type === "string" ? p.type : "",
      };
      const digest = (p as { sha256?: unknown }).sha256;
      if (typeof digest === "string" && /^[a-f0-9]{64}$/.test(digest)) photo.sha256 = digest;
      const multi = (p as { multipleReceiptsCount?: unknown }).multipleReceiptsCount;
      if (typeof multi === "number" && Number.isInteger(multi) && multi >= 2 && multi <= 20) {
        photo.multipleReceiptsCount = multi;
      }
      return photo;
    });
  } catch {
    return [];
  }
}

export function writeDraftPhotos(
  code: string,
  token: string,
  photos: DraftPhoto[],
  storage: StorageLike = liveStorage(),
  scope: DraftScope = "shift",
): void {
  if (!code || !token) return;
  const key = draftPhotosKey(code, token, scope);
  try {
    if (photos.length === 0) storage.removeItem(key);
    else storage.setItem(key, JSON.stringify(photos));
  } catch (error) {
    notifyStorageQuotaExceeded("photoDraft.writeDraftPhotos", error, key);
  }
}

export async function saveDraftPhotoFile(
  code: string,
  token: string,
  id: string,
  file: File,
  blobs: PhotoBlobStore = livePhotoStore(),
): Promise<void> {
  if (!code || !token) return;
  try {
    await blobs.put(draftPhotoBlobId(code, token, id), file);
  } catch (error) {
    notifyStorageQuotaExceeded(
      "photoDraft.saveDraftPhotoFile",
      error,
      draftPhotoBlobId(code, token, id),
    );
  }
}

export async function deleteDraftPhotoFiles(
  code: string,
  token: string,
  ids: string[],
  blobs: PhotoBlobStore = livePhotoStore(),
): Promise<void> {
  if (!code || !token || ids.length === 0) return;
  try {
    await blobs.delete(ids.map((id) => draftPhotoBlobId(code, token, id)));
  } catch {
    /* leftover blobs are harmless */
  }
}

/**
 * An in-memory copy of `file`, or null when its bytes can't be read.
 *
 * IndexedDB on iOS can hand back a Blob whose backing data never landed —
 * the tab was killed (the camera again) mid-write. Such a Blob previews as a
 * broken image and every upload of it fails, so a BA got a wall of FAILED
 * tiles that Retry could never fix. Reading it here settles it once.
 */
export async function readableCopy(file: File): Promise<File | null> {
  try {
    const bytes = await file.arrayBuffer();
    if (bytes.byteLength === 0) return null;
    return new File([bytes], file.name, { type: file.type });
  } catch {
    return null;
  }
}

/**
 * Photos to put back on the form. A photo whose bytes are gone is still kept
 * when it already uploaded (it files fine, it just has no preview); one that
 * never uploaded and has no readable bytes is unrecoverable — dropped here and
 * deleted, so dead entries can't pile up across reloads.
 */
export async function loadDraftPhotos(
  code: string,
  token: string,
  storage: StorageLike = liveStorage(),
  blobs: PhotoBlobStore = livePhotoStore(),
  scope: DraftScope = "shift",
): Promise<RestoredDraftPhoto[]> {
  const out: RestoredDraftPhoto[] = [];
  const dead: string[] = [];
  for (const photo of readDraftPhotos(code, token, storage, scope)) {
    let file: File | null = null;
    let unread = false;
    try {
      const stored = await blobs.get(draftPhotoBlobId(code, token, photo.id));
      file = stored ? await readableCopy(stored) : null;
    } catch {
      unread = true; // no answer from storage: the photo may still be there
    }
    if (!file && !photo.blobName && !unread) {
      dead.push(photo.id);
      continue;
    }
    out.push({ photo, file });
  }
  if (dead.length) {
    writeDraftPhotos(
      code,
      token,
      out.map((r) => r.photo),
      storage,
      scope,
    );
    await deleteDraftPhotoFiles(code, token, dead, blobs);
  }
  return out;
}

export async function clearDraftPhotos(
  code: string,
  token: string,
  storage: StorageLike = liveStorage(),
  blobs: PhotoBlobStore = livePhotoStore(),
  scope: DraftScope = "shift",
): Promise<void> {
  const ids = readDraftPhotos(code, token, storage, scope).map((p) => p.id);
  try {
    storage.removeItem(draftPhotosKey(code, token, scope));
  } catch {
    /* disposable */
  }
  await deleteDraftPhotoFiles(code, token, ids, blobs);
}

// Which recap the BA had open, so a reload drops them back into it instead
// of on the clock screen. sessionStorage: it outlives a tab discard, not a
// closed tab — a BA who comes back later gets "Continue your recap" instead.
export type OpenRecapKind = "existing" | "new";

const openRecapKey = (code: string, token: string) =>
  `@spark.checkin.recapOpen/${code}/${tokenTail(token)}`;

function sessionStore(): StorageLike | null {
  try {
    if (typeof window !== "undefined" && window.sessionStorage) return window.sessionStorage;
  } catch {
    /* Safari private mode */
  }
  return null;
}

export function readOpenRecap(
  code: string,
  token: string,
  storage: StorageLike | null = sessionStore(),
): OpenRecapKind | null {
  if (!storage || !code || !token) return null;
  try {
    const raw = storage.getItem(openRecapKey(code, token));
    return raw === "existing" || raw === "new" ? raw : null;
  } catch {
    return null;
  }
}

export function writeOpenRecap(
  code: string,
  token: string,
  kind: OpenRecapKind | null,
  storage: StorageLike | null = sessionStore(),
): void {
  if (!storage || !code || !token) return;
  try {
    if (kind) storage.setItem(openRecapKey(code, token), kind);
    else storage.removeItem(openRecapKey(code, token));
  } catch (error) {
    notifyStorageQuotaExceeded("photoDraft.writeOpenRecap", error, openRecapKey(code, token));
  }
}
