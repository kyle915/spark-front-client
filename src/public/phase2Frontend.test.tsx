import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PhotoBucketZone } from "@/components/pages/checkin/RecapPhotoStep";
import {
  classifyRecapResponse,
  clearPartialPhotoWarning,
  enqueueRecap,
  flushPendingRecap,
  memoryPhotoStore,
  partialPhotoWarningBanner,
  readPartialPhotoWarning,
  readPendingRecap,
} from "@/components/pages/checkin/offlineRecap";
import type { StorageLike } from "@/components/pages/checkin/offlineClock";

const ROOT = resolve(__dirname, "../..");
const read = (rel: string) => readFileSync(resolve(ROOT, rel), "utf8");

class MemoryStorage implements StorageLike {
  private map = new Map<string, string>();
  getItem(key: string) {
    return this.map.get(key) ?? null;
  }
  setItem(key: string, value: string) {
    this.map.set(key, value);
  }
  removeItem(key: string) {
    this.map.delete(key);
  }
}

describe("Phase 2 Frontend — Client Loop, Billing, and Field PWA Hardening", () => {
  it("asks clients to decide on requests only, never on recaps", () => {
    const src = read("src/components/pages/approvals/SparkClientApprovals.tsx");
    expect(src).toContain("ApproveRequestMutation");
    expect(src).toContain("DeclineRequestMutation");
    expect(src).not.toContain("RecapClientSignoffMutation");
    expect(src).not.toContain("hasClientFeedback");
    expect(src).not.toContain("looks_good");
    expect(src).not.toContain("ApproveRecapMutation");
    expect(src).not.toContain("ApproveCustomRecapMutation");

    const peek = read("src/recap/RecapQuickPeekSheet.tsx");
    expect(peek).not.toContain("onRequestFeedback");
    expect(peek).not.toContain("Request changes");

    // Clients can only send feedback; nothing in the app records a sign-off.
    for (const rel of [
      "src/recap/SparkRecapView.tsx",
      "src/recap/RecapCustomView.tsx",
      "src/public/recaps/PublicRecap.tsx",
    ]) {
      const page = read(rel);
      expect(page, rel).toContain("<RecapClientSignoff");
      expect(page, rel).not.toMatch(/looks_good|status: "approved"|Reviewing recap|save (your )?sign-off/);
    }
  });

  it("removes Billing & Invoices from client sidebar while keeping the /billing route intact for admins", () => {
    const routes = read("src/routes/AppRoutes.tsx");
    expect(routes).toMatch(/path:\s*"\/billing",\s*component:\s*<SparkBilling \/>/);

    const sidebar = read("src/layout/SparkSidebar.tsx");
    const brandAccountStart = sidebar.indexOf('title: "Brand & Account"');
    const brandAccountEnd = sidebar.indexOf('title: "Workspace"', brandAccountStart);
    const brandAccountBlock = sidebar.slice(brandAccountStart, brandAccountEnd);
    expect(brandAccountBlock).not.toContain('label: "Billing & Invoices"');
    expect(brandAccountBlock).not.toContain('to: "/billing"');

    const palette = read("src/layout/CommandPalette.tsx");
    expect(palette).toMatch(/id:\s*"billing"[\s\S]*?adminOnly:\s*true/);

    const billing = read("src/components/pages/billing/SparkBilling.tsx");
    expect(billing).toContain("useSparkRole");
    expect(billing).toContain("CLIENT_STATUS_TABS");
    expect(billing).toContain("!readOnly");
    expect(billing).toContain("View invoice");
    expect(billing).toContain("ArrowUpRight");
  });

  it("renders both Upload photo (library) and Take photo (camera) buttons in PhotoBucketZone", () => {
    const html = renderToStaticMarkup(
      <PhotoBucketZone
        bucket={{ id: "b-display", name: "Display", min: 1, helper: "" }}
        photos={[]}
        onAdd={() => {}}
        onRemove={() => {}}
        accent="#C4D82E"
      />,
    );
    expect(html).toContain("+ Upload photo");
    expect(html).toContain("Take photo");
    expect(html).toContain('aria-label="Take photo for Display"');
    expect(html).not.toContain("(Library)");
    expect(html).not.toContain("(Camera)");
  });

  it("preserves queued recap on non-duplicate 409 conflicts and records a warning on partial photo flush", async () => {
    expect(
      classifyRecapResponse({ ok: false, status: 409, permanentConflict: true }),
    ).toBe("permanent");
    expect(classifyRecapResponse({ ok: false, status: 409 })).toBe("sent");

    const storage = new MemoryStorage();
    const photos = memoryPhotoStore();
    await enqueueRecap(
      {
        code: "P2-409",
        token: "tok",
        fieldValues: [{ customFieldId: "f1", value: "25" }],
        files: [
          {
            id: "ok",
            blobName: "blob-ok",
            category: null,
            filename: "a.jpg",
            contentType: "image/jpeg",
          },
        ],
        productSamples: [],
        totalEngagements: 25,
        nowMs: Date.now(),
      },
      storage,
      photos,
    );
    const conflictResult = await flushPendingRecap(
      {
        code: "P2-409",
        postRecap: async () => ({
          ok: false,
          status: 409,
          permanentConflict: true,
          message: "Timesheet-only workspace does not accept recaps.",
        }),
        putPhoto: async () => ({ blobName: "x" }),
      },
      storage,
      photos,
    );
    expect(conflictResult).toBe("rejected");
    expect(readPendingRecap("P2-409", storage)?.rejected?.status).toBe(409);

    // Partial photo failure after retries still files recap AND records visible warning
    const storage2 = new MemoryStorage();
    const photos2 = memoryPhotoStore();
    await enqueueRecap(
      {
        code: "P2-WARN",
        token: "tok",
        fieldValues: [],
        files: [
          {
            id: "good",
            blobName: "blob-good",
            category: null,
            filename: "good.jpg",
            contentType: "image/jpeg",
          },
          {
            id: "bad",
            blobName: null,
            category: null,
            filename: "receipt.jpg",
            contentType: "image/jpeg",
            attempts: 3,
          },
        ],
        productSamples: [],
        totalEngagements: null,
        nowMs: Date.now(),
      },
      storage2,
      photos2,
    );
    const partialResult = await flushPendingRecap(
      {
        code: "P2-WARN",
        postRecap: async () => ({ ok: true, status: 200 }),
        putPhoto: async () => {
          throw new Error("corrupt");
        },
      },
      storage2,
      photos2,
    );
    expect(partialResult).toBe("flushed");
    const warning = readPartialPhotoWarning("P2-WARN", storage2);
    expect(warning?.droppedCount).toBe(1);
    expect(warning?.filenames).toEqual(["receipt.jpg"]);
    expect(partialPhotoWarningBanner(warning!)).toContain("1 photo (receipt.jpg)");
    clearPartialPhotoWarning("P2-WARN", storage2);
    expect(readPartialPhotoWarning("P2-WARN", storage2)).toBeNull();
  });

  it("hardens check-in SW offline caches, TrainingHub offline fallback, 1-tap Maps, and check-out flush", () => {
    const sw = read("public/checkin/sw.js");
    expect(sw).toContain("spark-checkin-shell-v6");
    expect(sw).toContain("/checkin/manifest.webmanifest");
    expect(sw).toContain("spark-checkin-sync");
    expect(sw).toContain("TRAINING_CACHE");
    expect(sw).toContain("/checkin/icon-192.png");
    expect(sw).toContain("/checkin/icon-512-maskable.png");
    expect(sw).toContain('url.pathname.startsWith("/training/")');

    const training = read("src/public/training/TrainingHub.tsx");
    expect(training).toContain("TRAINING_CACHE_PREFIX");
    expect(training).toContain("Offline copy");

    const checkin = read("src/components/pages/checkin/SparkCheckin.tsx");
    expect(checkin).toContain("https://maps.google.com/?q=");
    expect(checkin).toContain("flushPendingClockOut");
    expect(checkin).toContain("partialPhotoWarningBanner");
  });
});
