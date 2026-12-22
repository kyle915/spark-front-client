import { describe, expect, it } from "vitest";
import { photoTileStatus } from "./photoTileStatus";

describe("photo tile status", () => {
  it("says uploading only once the bytes are going out", () => {
    expect(photoTileStatus({ state: "uploading" }, false)).toBe("waiting");
    expect(photoTileStatus({ state: "uploading", sending: true }, false)).toBe("uploading");
    expect(photoTileStatus({ state: "done" }, false)).toBe("saved");
  });

  it("says waiting for a failed photo that will go again by itself", () => {
    expect(photoTileStatus({ state: "failed", autoRetry: true }, false)).toBe("waiting");
    expect(photoTileStatus({ state: "failed", failedOffline: true }, true)).toBe("waiting");
  });

  it("says failed when the photo needs a tap or cannot be sent", () => {
    expect(photoTileStatus({ state: "failed" }, false)).toBe("failed");
    // Retries used up on weak store Wi-Fi: nothing will resend it unprompted.
    expect(photoTileStatus({ state: "failed", failedOffline: true }, false)).toBe("failed");
    expect(photoTileStatus({ state: "failed", failedOffline: true, unrecoverable: true }, true)).toBe("failed");
  });
});
