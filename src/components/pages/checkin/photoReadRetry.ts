import { snapshotFileToMemory } from "@/utils/compressImageForUpload";

export const PHOTO_READ_RETRY_DELAY_MS = 450;

export type FileReadRetryResult =
  | { ok: true; file: File; recovered: boolean }
  | { ok: false; file: File };

/**
 * Snapshot a picked file into RAM so Android `content://` grants cannot be
 * revoked mid-upload. Safe: never rejects and falls back to the original file.
 */
export async function materializePickedFile(file: File): Promise<File> {
  try {
    return await snapshotFileToMemory(file);
  } catch {
    return file;
  }
}

/**
 * Verify a file is readable, retrying once after a short delay + RAM snapshot
 * before declaring it unrecoverable.
 */
export async function ensureFileReadableWithRetry(
  file: File,
  isReadable: (candidate: File) => Promise<boolean>,
  materialize: (candidate: File) => Promise<File> = materializePickedFile,
  delayMs: number = PHOTO_READ_RETRY_DELAY_MS,
): Promise<FileReadRetryResult> {
  if (await isReadable(file)) {
    return { ok: true, file, recovered: false };
  }
  if (delayMs > 0) {
    await new Promise<void>((resolve) => {
      globalThis.setTimeout(resolve, delayMs);
    });
  }
  let candidate = file;
  try {
    candidate = await materialize(file);
  } catch {
    candidate = file;
  }
  if (await isReadable(candidate)) {
    return { ok: true, file: candidate, recovered: true };
  }
  return { ok: false, file: candidate };
}
