import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  purgeInactiveCheckinCache,
  readCachedContext,
  writeCachedContext,
  type StorageLike,
} from "../checkin/offlineClock";

function makeMemoryStorage(): StorageLike & { store: Map<string, string> } {
  const store = new Map<string, string>();
  return {
    store,
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value);
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
  };
}

describe("standing walk-up link takedown & inactive link cleanup", () => {
  it("purges cached context and session token on 404 when no unsent shift work is queued", () => {
    const storage = makeMemoryStorage();
    const code = "KA-FE8ZXR";
    const storeKey = `spark.checkin.${code}`;
    writeCachedContext(code, { mode: "tenant", photosOnly: true }, storage);
    storage.setItem(storeKey, "stale-session-token");

    expect(readCachedContext(code, storage)).toEqual({
      mode: "tenant",
      photosOnly: true,
    });

    const result = purgeInactiveCheckinCache(
      { code, storeKey, hasUnsentWork: false },
      storage,
    );

    expect(result).toEqual({ clearedContext: true, clearedToken: true });
    expect(readCachedContext(code, storage)).toBeNull();
    expect(storage.getItem(storeKey)).toBeNull();
  });

  it("purges cached context while preserving the session token if unsent shift work is still queued", () => {
    const storage = makeMemoryStorage();
    const code = "KA-FE8ZXR";
    const storeKey = `spark.checkin.${code}`;
    writeCachedContext(code, { mode: "tenant", photosOnly: true }, storage);
    storage.setItem(storeKey, "queued-work-token");

    const result = purgeInactiveCheckinCache(
      { code, storeKey, hasUnsentWork: true },
      storage,
    );

    expect(result).toEqual({ clearedContext: true, clearedToken: false });
    expect(readCachedContext(code, storage)).toBeNull();
    expect(storage.getItem(storeKey)).toBe("queued-work-token");
  });

  it("wires 404 dead-link purge in SparkCheckin and confirm-gated Take down controls in StandingCheckinStudio", () => {
    const checkinSrc = readFileSync(
      resolve(__dirname, "../checkin/SparkCheckin.tsx"),
      "utf8",
    );
    expect(checkinSrc).toContain('res.status === 404 || json.error === "not_found"');
    expect(checkinSrc).toContain("purgeInactiveCheckinCache");

    const studioSrc = readFileSync(
      resolve(__dirname, "./StandingCheckinStudio.tsx"),
      "utf8",
    );
    expect(studioSrc).toContain("StandingCheckinStudioTakedownMutation");
    expect(studioSrc).toContain("takedownStandingCheckinLink(input: $input)");
    expect(studioSrc).toContain("LazySparkConfirm");
    expect(studioSrc).toContain('confirmLabel="Take down link"');
    expect(studioSrc).toContain("Existing events, hours, photos, and recaps stay intact.");
  });
});
