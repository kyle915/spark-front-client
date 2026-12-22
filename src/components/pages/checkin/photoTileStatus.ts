import type { Photo } from "./checkinTypes";

export type PhotoTileStatus = "waiting" | "uploading" | "saved" | "failed";

export const PHOTO_STATUS_LABEL: Record<PhotoTileStatus, string> = {
  waiting: "Waiting",
  uploading: "Uploading",
  saved: "Saved",
  failed: "Failed",
};

/**
 * What one photo tile says. "Waiting" means it will still go by itself: in
 * line behind other uploads, about to retry, or held until signal is back.
 * "Failed" means it needs a tap.
 */
export function photoTileStatus(
  photo: Pick<Photo, "state" | "sending" | "failedOffline" | "autoRetry" | "unrecoverable">,
  offline: boolean,
): PhotoTileStatus {
  if (photo.state === "done") return "saved";
  if (photo.state === "uploading") return photo.sending ? "uploading" : "waiting";
  if (photo.unrecoverable) return "failed";
  if (photo.autoRetry || (offline && photo.failedOffline)) return "waiting";
  return "failed";
}
