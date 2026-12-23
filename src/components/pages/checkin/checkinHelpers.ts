import { apiOrigin } from "@/api/httpClient";
import { clearScopedDraft, readDraft, sameAnswers } from "./recapDraft";
import type { DraftPhoto } from "./photoDraft";
import { coerceHeicFile, isHeicUpload } from "./heicUpload";
import {
  FIELD_PHOTO_PREP,
  prepareImageForUpload,
  snapshotFileToMemory,
} from "@/utils/compressImageForUpload";
import { bufferResponse } from "./timedFetch";
import { createLimiter } from "./uploadLimiter";
import {
  CLOCK_FETCH_TIMEOUT_MS,
} from "./offlineClock";
import {
  RECAP_FETCH_TIMEOUT_MS,
  flushPendingRecap,
  putCheckinPhoto,
  readFiledRecap,
  type PendingRecap,
  type RecapPostResult,
} from "./offlineRecap";
import { recapSubmitErrorMessage } from "./recapSubmitError";
import { sentRecapReceipt, writeShiftReceiptSnapshot } from "./checkinReceiptAndSync";
import type { CheckinResource, Clock, Context, Photo } from "./checkinTypes";
import type { PayableMileageClaim, PayableMileageState } from "./payableMileage";

// Pure helpers + public check-in API calls extracted from SparkCheckin.tsx
// in the step split — same behaviour, no changes.

export const draftPhotoOf = (p: Photo): DraftPhoto => ({
  id: p.id,
  blobName: p.blobName,
  category: p.category,
  name: p.file.name,
  type: p.file.type,
  ...(p.sha256 ? { sha256: p.sha256 } : {}),
  ...(typeof p.multipleReceiptsCount === "number" && p.multipleReceiptsCount >= 2
    ? { multipleReceiptsCount: p.multipleReceiptsCount }
    : {}),
});

export const FALLBACK_ACCENT = "#C4D82E";

export function telHref(phone: string): string {
  const cleaned = phone.replace(/[^\d+]/g, "");
  return cleaned ? `tel:${cleaned}` : "";
}

// Enough to use the connection, few enough that one stalled PUT doesn't hold
// up the rest. Serial uploads were the other half of "photos won't upload".
// Shared by every pick, restore and retry on the page.
export const photoUploads = createLimiter(3);
// Decoding a 12MP shot to re-encode it is the memory spike; two at a time.
export const photoPrep = createLimiter(2);
// Quality/duplicate checks decode a photo at full resolution. Twenty picked
// at once used to decode all twenty together, which is enough to get the tab
// killed on an iPhone. One at a time keeps memory flat; the checks are
// advisory and uploads never wait on them.
export const photoAnalysis = createLimiter(1);

// Weak signal / rate limit / server hiccup: try again on our own before the
// BA has to notice. After these, the tile waits for Retry.
export const AUTO_RETRY_DELAYS_MS = [5_000, 20_000, 60_000];

export const UNREADABLE_PHOTO_MESSAGE =
  "This photo didn't stay saved on your phone — remove it and take or pick it again.";

export function retryableUploadFailure(failedOffline: boolean, reason: string): boolean {
  return (
    failedOffline ||
    /try again|too many|wait a minute|upload failed|couldn't prepare/i.test(reason)
  );
}

export async function fileIsReadable(file: File): Promise<boolean> {
  if (file.size === 0) return false;
  try {
    await file.slice(0, 64).arrayBuffer();
    return true;
  } catch {
    return false;
  }
}

/**
 * Parallel libheif-js WASM OOMs iPhone Safari when a BA picks a big Camera Roll
 * batch. JPEG/PNG downscale can still run concurrent with PUTs; HEIC decode
 * waits its turn.
 */
let heicPrepChain: Promise<void> = Promise.resolve();

/** HEIC decode can hang on iPhone Safari — don't leave the tile on "uploading". */
export const HEIC_PREP_TIMEOUT_MS = 20_000;

/** HEIC→JPEG + field downscale (see FIELD_PHOTO_PREP). Videos pass through. */
export async function compressImage(file: File): Promise<File> {
  if (file.type.startsWith("video/") && !isHeicUpload(file)) return file;
  const coerced = await coerceHeicFile(file);
  if (!isHeicUpload(coerced)) {
    const prepped = await prepareImageForUpload(coerced, FIELD_PHOTO_PREP);
    return prepped === coerced ? snapshotFileToMemory(prepped) : prepped;
  }
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const prev = heicPrepChain;
  heicPrepChain = prev.then(() => gate);
  await prev;
  try {
    const prepared = prepareImageForUpload(coerced, FIELD_PHOTO_PREP);
    const timed = new Promise<File>((_resolve, reject) => {
      window.setTimeout(
        () => reject(new Error("Photo took too long to convert — try JPEG, or tap Retry.")),
        HEIC_PREP_TIMEOUT_MS,
      );
    });
    const out = await Promise.race([prepared, timed]);
    return out === coerced ? snapshotFileToMemory(out) : out;
  } finally {
    release();
  }
}

/**
 * The resources to show, tolerating an API that only sends `trainingUrl`.
 *
 * The backend ships both keys during the deploy gap, but this page can also be
 * loaded against an older API, so the legacy field is folded into the same shape
 * rather than handled separately. Label and subtitle match what this component
 * hard-coded before the list existed, so a brand's card never silently rewords.
 */
export function checkinResources(ctx: Context): CheckinResource[] {
  if (ctx.resources?.length) return ctx.resources;
  const legacy = (ctx.trainingUrl || "").trim();
  if (!legacy) return [];
  return [
    {
      label: "BA reference & training",
      kind: "link",
      url: legacy,
      note: "Field guide, video, product sheets",
    },
  ];
}

export { apiOrigin };

export async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs = CLOCK_FETCH_TIMEOUT_MS,
): Promise<Response> {
  const ctrl = new AbortController();
  const timer = window.setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    return await bufferResponse(await fetch(url, { ...init, signal: ctrl.signal }));
  } finally {
    window.clearTimeout(timer);
  }
}

export const isPhotoType = (t: string) => t.includes("photo") || t.includes("image");
export const choiceKind = (t: string): "select" | "multiselect" | null => {
  if (t === "multiselect" || t.includes("multi")) return "multiselect";
  if (t === "select" || t.includes("dropdown")) return "select";
  return null;
};

// Local calendar date as YYYY-MM-DD for the date input. Uses the LOCAL parts,
// never toISOString() — that converts to UTC first, so a BA checking in after
// ~5pm Pacific would be handed tomorrow's date.
// Bounds for the "date you're working" picker, mirroring the server's window
// (CHECKIN_MAX_PAST_DAYS / CHECKIN_MAX_FUTURE_DAYS in events/checkin_views.py).
// Kept in the picker as well as on the server so a BA sees the limit in the
// calendar instead of typing a date and getting an error back.
export const CHECKIN_MAX_PAST_DAYS = 90;
export const CHECKIN_MAX_FUTURE_DAYS = 14;

export const shiftedISO = (days: number): string => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

export const todayISO = (): string => {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

/**
 * TS twin of the backend's `normalize_place` (ambassadors/checkin_web.py).
 * Must stay in step with it: the server keys find-or-create on this shape, so
 * this is how the page decides a GPS-derived address is "the same store" as
 * one already on the list rather than a new one.
 */
export const normalizePlace = (value: string): string =>
  (value || "")
    .trim()
    .toLowerCase()
    .replace(/[^\w\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/**
 * Who this phone said they were last time, per link.
 *
 * A standing link is worked by the same handful of BAs all season, so making
 * them retype their name and cell for every event is the difference between a
 * tool they use and one they avoid. Stored per code, on their own device.
 *
 * Name and cell only for PII — plus the last market/store they used on this
 * link so a lost session can re-identify and resume today's open punch without
 * retyping (Michelle / Feel Free: left for the release QR, came back blank).
 */
export type Identity = {
  firstName: string;
  lastName: string;
  phone: string;
  email: string;
  /** Last market or store address submitted on identify for this code. */
  lastPlace?: string;
  /** Last program id — needed when Product Seeding omitted a place. */
  lastEventTypeId?: string;
};
export const IDENTITY_KEY = (code: string) => `@spark.checkin.who/${code}`;
export const IDENTITY_TTL_MS = 14 * 24 * 60 * 60 * 1000;

/** "Kyle C." for the saved-person line. */
export const shortPersonName = (firstName: string, lastName: string): string => {
  const initial = lastName.trim().charAt(0).toUpperCase();
  return initial ? `${firstName.trim()} ${initial}.` : firstName.trim();
};

export const clearIdentity = (code: string): void => {
  try {
    window.localStorage.removeItem(IDENTITY_KEY(code));
  } catch {
    /* private mode */
  }
};

export const readIdentity = (
  code: string,
  nowMs: number = Date.now(),
): Identity => {
  const empty: Identity = { firstName: "", lastName: "", phone: "", email: "" };
  try {
    const raw = window.localStorage.getItem(IDENTITY_KEY(code));
    if (!raw) return empty;
    const p = JSON.parse(raw) as Partial<Identity> & { savedAt?: unknown };
    if (
      typeof p.savedAt === "number" &&
      Number.isFinite(p.savedAt) &&
      nowMs - p.savedAt > IDENTITY_TTL_MS
    ) {
      clearIdentity(code);
      return empty;
    }
    return {
      firstName: p.firstName || "",
      lastName: p.lastName || "",
      phone: p.phone || "",
      email: p.email || "",
      lastPlace: (p.lastPlace || "").trim() || undefined,
      lastEventTypeId: (p.lastEventTypeId || "").trim() || undefined,
    };
  } catch {
    return empty;
  }
};

export const writeIdentity = (
  code: string,
  who: Identity,
  nowMs: number = Date.now(),
): void => {
  try {
    window.localStorage.setItem(
      IDENTITY_KEY(code),
      JSON.stringify({ ...who, savedAt: nowMs }),
    );
  } catch {
    /* private mode / quota — prefill is a convenience, never required */
  }
};

// Answers autosave in recapDraft.ts (device) and recapServerDraft.ts
// (unfiled server copy). Photos stay in photoDraft.ts.

export async function postCheckinClock(
  code: string,
  body: Record<string, unknown>,
): Promise<{
  ok: boolean;
  status: number;
  alreadyIn?: boolean;
  alreadyOut?: boolean;
  code?: string;
  geofenceMismatchMiles?: number | null;
  message?: string;
  clock?: Clock;
}> {
  const res = await fetchWithTimeout(
    `${apiOrigin()}/api/public/checkin/${encodeURIComponent(code)}/clock`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    },
  );
  let alreadyIn = false;
  let alreadyOut = false;
  let respCode: string | undefined;
  let geofenceMismatchMiles: number | null | undefined;
  let message: string | undefined;
  let clock: Clock | undefined;
  try {
    const json = (await res.clone().json()) as {
      alreadyIn?: boolean;
      alreadyOut?: boolean;
      clock?: Clock;
      code?: string;
      error?: string;
      geofenceMismatchMiles?: number | null;
      message?: string;
    };
    clock = json.clock;
    alreadyIn = Boolean(json.alreadyIn || json.clock?.state === "clocked_in");
    alreadyOut = Boolean(json.alreadyOut || json.clock?.state === "clocked_out");
    respCode = (json.code || json.error || "").trim() || undefined;
    if (
      typeof json.geofenceMismatchMiles === "number" &&
      Number.isFinite(json.geofenceMismatchMiles)
    ) {
      geofenceMismatchMiles = json.geofenceMismatchMiles;
    }
    if (typeof json.message === "string" && json.message.trim()) {
      message = json.message.trim();
    }
  } catch {
    /* gateway / empty */
  }
  return {
    ok: res.ok,
    status: res.status,
    alreadyIn,
    alreadyOut,
    ...(respCode ? { code: respCode } : {}),
    ...(geofenceMismatchMiles !== undefined ? { geofenceMismatchMiles } : {}),
    ...(message ? { message } : {}),
    ...(clock ? { clock } : {}),
  };
}

export async function postCheckinPayableMileage(
  code: string,
  body: Record<string, unknown>,
): Promise<{
  ok: boolean;
  status: number;
  claim?: PayableMileageClaim | null;
  payableMileage?: PayableMileageState | null;
  message?: string;
}> {
  const res = await fetchWithTimeout(
    `${apiOrigin()}/api/public/checkin/${encodeURIComponent(code)}/payable-mileage`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    },
  );
  let claim: PayableMileageClaim | null | undefined;
  let payableMileage: PayableMileageState | null | undefined;
  let message: string | undefined;
  try {
    const json = (await res.clone().json()) as {
      claim?: PayableMileageClaim;
      payableMileage?: PayableMileageState;
      message?: string;
      error?: string;
    };
    claim = json.claim ?? json.payableMileage?.claim ?? null;
    payableMileage = json.payableMileage;
    message = json.message || json.error;
  } catch {
    /* gateway / empty */
  }
  return { ok: res.ok, status: res.status, claim, payableMileage, message };
}

export async function postCheckinRoaming(
  code: string,
  path: string,
  body: Record<string, unknown>,
): Promise<{ ok: boolean; status: number }> {
  const res = await fetchWithTimeout(
    `${apiOrigin()}/api/public/checkin/${encodeURIComponent(code)}/${path}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    },
    CLOCK_FETCH_TIMEOUT_MS,
  );
  return { ok: res.ok, status: res.status };
}

const NON_DUPLICATE_CONFLICT_CODES = new Set([
  "timesheet_only",
  "no_template",
  "program_changed",
  "store_change_blocked",
  "stale_template",
]);

export async function postCheckinRecap(
  code: string,
  body: Record<string, unknown>,
): Promise<RecapPostResult> {
  const res = await fetchWithTimeout(
    `${apiOrigin()}/api/public/checkin/${encodeURIComponent(code)}/recap`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    },
    RECAP_FETCH_TIMEOUT_MS,
  );
  let already = false;
  let replayed = false;
  let updated = false;
  let permanentConflict = false;
  let errorCode: string | undefined;
  let blockedBlobs: string[] | undefined;
  let success: boolean | undefined;
  let message: string | undefined;
  try {
    const json = (await res.clone().json()) as {
      already?: boolean;
      alreadySubmitted?: boolean;
      hasRecap?: boolean;
      replayed?: boolean;
      updated?: boolean;
      success?: boolean;
      message?: string;
      error?: string;
      code?: string;
      blockedBlobs?: unknown;
    };
    already = Boolean(json.already || json.alreadySubmitted || json.hasRecap);
    replayed = json.replayed === true;
    updated = json.updated === true;
    success = json.success;
    const errCode = (json.error || json.code || "").trim().toLowerCase();
    if (errCode) errorCode = errCode;
    if (Array.isArray(json.blockedBlobs)) {
      const blobs = json.blockedBlobs
        .map((b) => (typeof b === "string" ? b.trim() : ""))
        .filter(Boolean);
      if (blobs.length > 0) blockedBlobs = blobs;
    }
    if (res.status === 409 && !already && NON_DUPLICATE_CONFLICT_CODES.has(errCode)) {
      permanentConflict = true;
    }
    message = recapSubmitErrorMessage(json, res.status);
  } catch {
    message = recapSubmitErrorMessage(null, res.status);
  }
  if (res.status === 409 && !permanentConflict) already = true;
  return {
    ok: res.ok && success !== false,
    status: res.status,
    already,
    ...(replayed ? { replayed } : {}),
    ...(updated ? { updated } : {}),
    permanentConflict,
    ...(errorCode ? { errorCode } : {}),
    ...(blockedBlobs ? { blockedBlobs } : {}),
    message,
  };
}

/** Clear the saved form a sent recap came from, unless it was changed since. */
export function clearSentDraft(row: PendingRecap): void {
  if (row.late) return;
  for (const scope of ["shift", "additional"] as const) {
    const saved = readDraft(row.code, row.token, scope);
    if (saved) {
      const mine = saved.submitKey
        ? saved.submitKey === row.id
        : scope === (row.forceNew ? "additional" : "shift");
      if (!mine) continue;
      const edited =
        row.draft &&
        saved.savedAt > (row.editedAt ?? row.queuedAt) &&
        !sameAnswers(saved, row.draft);
      if (edited) continue;
    } else if (scope !== (row.forceNew ? "additional" : "shift")) {
      continue;
    }
    clearScopedDraft(row.code, row.token, scope);
  }
}

export async function flushQueuedRecap(code: string) {
  return flushPendingRecap({
    code,
    postRecap: (body) => postCheckinRecap(code, body),
    putPhoto: async (file, sessionToken) => {
      const compressed = await compressImage(file);
      return putCheckinPhoto({
        code,
        token: sessionToken,
        file: compressed,
        apiOrigin: apiOrigin(),
      });
    },
    onSent: (row) => {
      clearSentDraft(row);
      // Photos of an earlier recap do not change the receipt of the newest.
      if (!row.late || readFiledRecap(code, row.token)?.key === row.id) {
        writeShiftReceiptSnapshot(code, row.token, sentRecapReceipt(row));
      }
    },
  });
}

export const fmtTime = (iso: string | null): string => {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "";
  return d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }).replace(":00", "");
};

export const fmtDay = (iso: string | null | undefined): string => {
  if (!iso) return "";
  const raw = String(iso);
  const d = new Date(raw.includes("T") ? raw : `${raw.slice(0, 10)}T12:00:00`);
  if (isNaN(d.getTime())) return raw.slice(0, 10);
  return d.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
};

