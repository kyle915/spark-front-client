import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { isPublicFieldPath } from "@/utils/publicHosts";

const root = join(dirname(fileURLToPath(import.meta.url)), "../..");

function read(rel: string): string {
  return readFileSync(join(root, rel), "utf8");
}

describe("Phase 1 public routes, SwipeToConfirm, BuyerProofPackSheet, RebookTopStoresBar & P0 hotfixes", () => {
  it("registers /report/:token, /c/:slug, /invoice/:token, and /live/:token in PublicFieldApp matching isPublicFieldPath", () => {
    const publicFieldApp = read("src/public/PublicFieldApp.tsx");
    for (const [samplePath, routePattern] of [
      ["/report/abc123", 'path="/report/:token"'],
      ["/c/my-promo", 'path="/c/:slug"'],
      ["/invoice/inv-tok", 'path="/invoice/:token"'],
      ["/live/live-tok", 'path="/live/:token"'],
      ["/program/prog-tok", 'path="/program/:token"'],
      ["/store-dossier/sd-tok", 'path="/store-dossier/:token"'],
      ["/photo-album/pa-tok", 'path="/photo-album/:token"'],
    ] as const) {
      expect(isPublicFieldPath(samplePath)).toBe(true);
      expect(publicFieldApp).toContain(routePattern);
    }
    expect(read("src/components/reports/ShelfOosRadarCard.tsx")).toContain('to="/shelf-voice"');
    expect(read("src/components/reports/ShelfOosRadarCard.tsx")).not.toContain('to="/reports/shelf-voice"');
    expect(read("src/layout/mobileDockItems.ts")).toContain('"/imports"');
    expect(read("src/layout/mobileDockItems.ts")).not.toContain('"/provider-imports"');
  });

  it("uses ref-driven drag updates and WCAG contrast clamping in SwipeToConfirm + SparkCheckin", () => {
    const gestures = read("src/motion/ConfirmGestures.tsx");
    expect(gestures).toContain("draggingRef");
    expect(gestures).toContain("progressRef");
    expect(gestures).toContain("hexLuminanceForSwipe");
    expect(gestures).not.toContain("const [progress, setProgress] = useState(0);\n  const startXRef");

    const checkin = read("src/components/pages/checkin/SparkCheckin.tsx");
    expect(checkin).toContain("const swipeAccent = safeButtonAccent(accent);");
    expect(checkin).toContain("const swipeInk = inkOnAccent(swipeAccent);");
    expect(checkin).not.toContain('textColor="#0a0d09"');
  });

  it("passes $tenantId into BuyerProofPackSheet photoWall and guards drawer hydration with wasOpenRef", () => {
    const sheet = read("src/components/pages/reports/BuyerProofPackSheet.tsx");
    expect(sheet).toContain("photoWall(\n      tenantId: $tenantId");
    expect(sheet).toContain("wasOpenRef");
  });

  it("handles Torch workspaces in RebookTopStoresBar instead of bouncing through /plans", () => {
    const bar = read("src/components/charts/RebookTopStoresBar.tsx");
    expect(bar).toContain("isTorchTenant");
    expect(bar).toContain('"/field-marketing"');
  });

  it("fixes Quick-Peek Edit 404 routes, admin recap share origin, PublicRecap comments/signoffError, and .recap-doc --spark-lime", () => {
    expect(read("src/components/pages/approvals/SparkApprovals.tsx")).toContain(
      "editHref: `/request/edit/${focusedRow.uuid}`",
    );
    expect(read("src/requests/MasterTracker.tsx")).toContain(
      "editHref: canEdit ? `/request/edit/${targetRow.uuid}` : null",
    );
    const recapsList = read("src/recap/SparkRecapsList.tsx");
    expect(recapsList).toContain("recapShareOrigin()");
    expect(recapsList).not.toContain("buildPublicRecapShareUrl(\n                window.location.origin,");

    const publicRecap = read("src/public/recaps/PublicRecap.tsx");
    expect(publicRecap).toContain("setSignoffError(");
    expect(publicRecap).toContain("{recap.approved ? (\n                  <RecapComments");

    const css = read("src/index.css");
    const recapDocBlock = css.slice(css.indexOf(".recap-doc {"), css.indexOf(".recap-doc-page {"));
    expect(recapDocBlock).toContain("--spark-lime: #3f5c12;");
  });
});
