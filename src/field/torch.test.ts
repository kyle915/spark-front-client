import { describe, expect, it } from "vitest";
import {
  fieldMarketingCsvFilename,
  hasFieldMarketingProgram,
  isPreviewRecord,
  isStrictTorchTenant,
  isTorchTenant,
  TORCH_FALLBACK_MANAGERS,
} from "./torch";

describe("field marketing brand eligibility", () => {
  it("enables Field Marketing for both Torch and Real American Beer", () => {
    expect(isTorchTenant("torch-thc", null)).toBe(true);
    expect(isTorchTenant(null, "keee-torch-thc")).toBe(true);
    expect(isTorchTenant("real-american-beer", null)).toBe(true);
    expect(isTorchTenant(null, "real-american-beer")).toBe(true);
    expect(hasFieldMarketingProgram("real-american-beer")).toBe(true);

    expect(isTorchTenant("liquid-death", "liquid-death")).toBe(false);
    expect(isTorchTenant(null, null)).toBe(false);
  });

  it("keeps strict Torch checks scoped to Torch slugs only", () => {
    expect(isStrictTorchTenant("torch", null)).toBe(true);
    expect(isStrictTorchTenant("torch-thc", null)).toBe(true);
    expect(isStrictTorchTenant(null, "keee-torch-thc")).toBe(true);

    expect(isStrictTorchTenant("real-american-beer", "real-american-beer")).toBe(
      false,
    );
    expect(isStrictTorchTenant("liquid-death", null)).toBe(false);
  });

  it("exports tenant-scoped CSV filenames without leaking Torch", () => {
    expect(fieldMarketingCsvFilename("real-american-beer", "2026-12")).toBe(
      "real-american-beer-field-marketing-2026-12.csv",
    );
    expect(fieldMarketingCsvFilename("keee-torch-thc", "2026-Q4")).toBe(
      "keee-torch-thc-field-marketing-2026-Q4.csv",
    );
    expect(fieldMarketingCsvFilename(null, "")).toBe(
      "brand-field-marketing-all.csv",
    );
    expect(TORCH_FALLBACK_MANAGERS.length).toBeGreaterThanOrEqual(4);
  });

  it("detects outbound-suppressed preview tags cleanly", () => {
    expect(isPreviewRecord("[spark-preview] Sample event")).toBe(true);
    expect(isPreviewRecord("[rab-preview] Winter wave")).toBe(true);
    expect(isPreviewRecord("Regular client recap")).toBe(false);
    expect(isPreviewRecord(null)).toBe(false);
  });
});
