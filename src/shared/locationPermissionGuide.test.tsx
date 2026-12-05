import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { GpsNotice } from "@/public/clock/PublicClock";
import LocationPermissionModal from "./LocationPermissionModal";
import {
  LOCATION_GUIDE_SPECS,
  detectLocationGuidePlatform,
  isInAppWebview,
} from "./locationPermissionGuide";

const ROOT = resolve(__dirname, "../..");
const read = (rel: string) => readFileSync(resolve(ROOT, rel), "utf8");

describe("locationPermissionGuide & LocationPermissionModal", () => {
  it("detects Android Chrome, iPhone Safari, iPadOS Safari, iPhone Chrome, and Desktop accurately", () => {
    expect(
      detectLocationGuidePlatform(
        "Mozilla/5.0 (Linux; Android 14; SM-S918U) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
      ),
    ).toBe("android_chrome");

    expect(
      detectLocationGuidePlatform(
        "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1",
      ),
    ).toBe("ios_safari");

    expect(
      detectLocationGuidePlatform(
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15",
        5,
      ),
    ).toBe("ios_safari");

    expect(
      detectLocationGuidePlatform(
        "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1",
      ),
    ).toBe("ios_chrome");

    expect(
      detectLocationGuidePlatform(
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        0,
      ),
    ).toBe("desktop");
  });

  it("flags embedded in-app webviews without false-positives on Safari or Chrome", () => {
    expect(
      isInAppWebview(
        "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Instagram 358.0.0",
      ),
    ).toBe(true);
    expect(
      isInAppWebview(
        "Mozilla/5.0 (Linux; Android 14; Pixel 8 Build/AP2A; wv) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36",
      ),
    ).toBe(true);
    expect(
      isInAppWebview(
        "Mozilla/5.0 (Linux; Android 14; SM-S918U) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36",
      ),
    ).toBe(false);
  });

  it("provides 3 clear steps and OS-level fallback guidance for every platform", () => {
    for (const spec of Object.values(LOCATION_GUIDE_SPECS)) {
      expect(spec.steps).toHaveLength(3);
      expect(spec.osFallbackTitle.length).toBeGreaterThan(5);
      expect(spec.osFallbackDetail.length).toBeGreaterThan(20);
    }
  });

  it("renders LocationPermissionModal when open and returns empty when closed", () => {
    expect(
      renderToStaticMarkup(
        <LocationPermissionModal open={false} onClose={() => {}} />,
      ),
    ).toBe("");

    const html = renderToStaticMarkup(
      <LocationPermissionModal
        open={true}
        onClose={() => {}}
        contextNote="Your clock-in is already saved without GPS."
      />,
    );
    expect(html).toContain('role="dialog"');
    expect(html).toContain("Location blocked");
    expect(html).toContain("Your clock-in is already saved without GPS.");
    expect(html).toContain("Test location now");
    expect(html).toContain("Continue without GPS");
    expect(html).toContain("iPhone Safari");
    expect(html).toContain("Android");
  });

  it("renders How to allow location CTA on PublicClock GpsNotice when status is denied", () => {
    const deniedHtml = renderToStaticMarkup(
      <GpsNotice status="denied" onOpenGuide={() => {}} />,
    );
    expect(deniedHtml).toContain("Location was blocked, so this punch is saved without GPS.");
    expect(deniedHtml).toContain("How to allow location →");

    const timeoutHtml = renderToStaticMarkup(
      <GpsNotice status="timeout" onOpenGuide={() => {}} />,
    );
    expect(timeoutHtml).toContain("took too long");
    expect(timeoutHtml).not.toContain("How to allow location");
  });

  it("wires LocationPermissionModal across Standing Timeclock and all BA Check-In location steps", () => {
    for (const rel of [
      "src/public/clock/PublicClock.tsx",
      "src/components/pages/checkin/SparkCheckin.tsx",
      "src/components/pages/checkin/IdentifyStep.tsx",
      "src/components/pages/checkin/TimesheetIdentify.tsx",
      "src/components/pages/checkin/StoreFix.tsx",
    ]) {
      const src = read(rel);
      expect(src, `${rel} should mount LocationPermissionModal`).toContain(
        "LocationPermissionModal",
      );
      expect(src, `${rel} should expose How to allow location button`).toContain(
        "How to allow location →",
      );
    }
  });
});
