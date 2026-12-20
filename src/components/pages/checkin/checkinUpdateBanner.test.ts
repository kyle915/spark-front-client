import { describe, expect, it } from "vitest";
import {
  extractEntryBundleFromHtml,
  formatQueuedRecapRefusalDetail,
  isNewerBundleAvailable,
} from "./checkinUpdateBanner";

describe("checkinUpdateBanner", () => {
  it("extracts module entry bundle URLs and detects newer deploys", () => {
    const oldHtml =
      '<html><head><script type="module" crossorigin src="/assets/index-AAA111.js"></script></head></html>';
    const newHtml =
      '<html><head><script type="module" crossorigin src="/assets/index-BBB222.js"></script></head></html>';
    expect(extractEntryBundleFromHtml(oldHtml)).toBe("/assets/index-AAA111.js");
    expect(isNewerBundleAvailable("/assets/index-AAA111.js", oldHtml)).toBe(false);
    expect(isNewerBundleAvailable("/assets/index-AAA111.js", newHtml)).toBe(true);
    expect(isNewerBundleAvailable(null, newHtml)).toBe(false);
  });

  it("formats queued recap refusal details while scrubbing PII and capping length", () => {
    expect(formatQueuedRecapRefusalDetail(400, undefined)).toBe(
      "queued recap refused (400)",
    );
    const detail = formatQueuedRecapRefusalDetail(
      400,
      "Account Spend Amount invalid for irena@example.com or (502) 797-5329  \n  please retry",
    );
    expect(detail).toContain("queued recap refused (400): Account Spend Amount invalid");
    expect(detail).toContain("[email]");
    expect(detail).toContain("[phone]");
    expect(detail).not.toContain("irena@example.com");
    expect(detail).not.toContain("797-5329");
    expect(formatQueuedRecapRefusalDetail(400, "x".repeat(400))).toHaveLength(200);
  });
});
