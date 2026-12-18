import { describe, expect, it } from "vitest";
import {
  hasFieldMarketingProgram,
  isStrictTorchTenant,
  isTorchTenant,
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
});
