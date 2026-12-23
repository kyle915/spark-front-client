import { describe, expect, it } from "vitest";
import {
  CONVERSION_TIP,
  PURCHASE_INTENT_TIP,
  approvedRecapsLabel,
  countedForConversion,
  soldOfCounted,
} from "./resultLabels";

describe("result labels", () => {
  it("prints units sold beside the base the percent divides by", () => {
    expect(soldOfCounted(701, 3393)).toBe("701 sold of 3,393 counted for conversion");
    expect(soldOfCounted(0, 500)).toBe("0 sold of 500 counted for conversion");
  });

  it("prints nothing when the base is not known", () => {
    expect(countedForConversion(0)).toBeNull();
    expect(countedForConversion(null)).toBeNull();
    expect(soldOfCounted(701, undefined)).toBeNull();
    expect(soldOfCounted(null, 3393)).toBeNull();
  });

  it("counts recaps in the singular and plural", () => {
    expect(approvedRecapsLabel(1)).toBe("1 approved recap");
    expect(approvedRecapsLabel(1070)).toBe("1,070 approved recaps");
  });

  it("never says people were asked", () => {
    expect(`${CONVERSION_TIP} ${PURCHASE_INTENT_TIP}`).not.toMatch(/asked/i);
  });
});
