import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { PhotoBucketZone, PhotoGrid } from "./RecapPhotoStep";
import {
  inkAccentOnLight,
  inkOnAccent,
  primaryBtn,
  safeButtonAccent,
} from "./checkinStyles";

describe("BA Check-In photo library visibility & contrast guards", () => {
  it("never renders invisible white-on-cream Library upload buttons when brand primaryColor is white or lime", () => {
    for (const lightAccent of ["#ffffff", "#faf9f5", "#f4f4f0", "#C4D82E"]) {
      const html = renderToStaticMarkup(
        <PhotoBucketZone
          bucket={{ id: "b-swag", name: "Swag", min: 0, helper: "" }}
          photos={[]}
          onAdd={() => {}}
          onRemove={() => {}}
          accent={lightAccent}
        />,
      );
      expect(html).toContain("+ Upload photo");
      expect(html).toContain('aria-label="+ Swag"');
      expect(html).not.toContain("(Library)");
      expect(html).not.toContain("(Camera)");
      // Upload tile must never carry white/cream text or border on cream background.
      expect(html.toLowerCase()).not.toContain(`color:${lightAccent.toLowerCase()}`);
      expect(html.toLowerCase()).not.toContain(`dashed ${lightAccent.toLowerCase()}`);

      // Library input has multiple + no capture; camera input has capture="environment".
      const inputs = [...html.matchAll(/<input\b[^>]*>/g)].map((m) => m[0]);
      expect(inputs).toHaveLength(2);
      const libInput = inputs.find((tag) => !tag.includes("capture="));
      const camInput = inputs.find((tag) => tag.includes('capture="environment"'));
      expect(libInput).toBeDefined();
      expect(libInput).toContain("multiple");
      expect(camInput).toBeDefined();
      // Uses off-screen visually-hidden positioning rather than display:none so iOS WebViews fire .click()
      expect(libInput).not.toContain("display:none");
    }
  });

  it("routes quick-slot buttons to onAdd (Photo Library + Camera sheet) instead of camera-only onTake", () => {
    const onAdd = vi.fn();
    const onTake = vi.fn();
    const tree = PhotoGrid({
      photos: [],
      onAdd,
      onTake,
      onRemove: () => {},
      accent: "#ffffff",
      showQuickSlots: true,
    });
    const serialized = JSON.stringify(tree, (_k, v) =>
      typeof v === "function" ? (v === onAdd ? "__ON_ADD__" : v === onTake ? "__ON_TAKE__" : "__FN__") : v,
    );
    // Quick slots + main Library button route to __ON_ADD__; only the dedicated Camera button routes to __ON_TAKE__.
    const addCount = (serialized.match(/__ON_ADD__/g) ?? []).length;
    const takeCount = (serialized.match(/__ON_TAKE__/g) ?? []).length;
    expect(addCount).toBe(4); // 3 quick slots + 1 Upload photos (Library) button
    expect(takeCount).toBe(1); // 1 Take photo (Camera) button
  });

  it("clamps white/cream primaryBtn backgrounds to crisp dark ink and computes readable text contrast", () => {
    expect(safeButtonAccent("#ffffff")).toBe("#1c1917");
    expect(safeButtonAccent("#faf7f1")).toBe("#1c1917");
    expect(primaryBtn("#ffffff")).toMatchObject({
      background: "#1c1917",
      color: "#ffffff",
    });
    // Vivid Spark lime keeps its background with dark ink
    expect(primaryBtn("#C4D82E")).toMatchObject({
      background: "#C4D82E",
      color: "#0a0d09",
    });
    // Dark navy/forest brand accent gets white ink instead of black-on-dark
    expect(primaryBtn("#14160f")).toMatchObject({
      background: "#14160f",
      color: "#ffffff",
    });
    expect(inkAccentOnLight("#ffffff")).toBe("#1c1917");
    expect(inkAccentOnLight("#C4D82E")).toBe("#1c1917");
    expect(inkAccentOnLight("#1e3a8a")).toBe("#1e3a8a");
    expect(inkOnAccent("#1c1917")).toBe("#ffffff");
  });
});
