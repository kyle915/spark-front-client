import { describe, expect, it } from "vitest";
import {
  displayContact,
  displayPersonName,
  displayPhone,
  roleLabel,
} from "./personDisplay";

const PLACEHOLDER = "checkin-3127719621@walkup.spark";

describe("displayPersonName", () => {
  it("shows an ALL CAPS name in normal case", () => {
    expect(displayPersonName("MARIA LOPEZ")).toBe("Maria Lopez");
    expect(displayPersonName("SEAN O'BRIEN")).toBe("Sean O'Brien");
    expect(displayPersonName("ANN-MARIE MCDONALD")).toBe("Ann-Marie McDonald");
    expect(displayPersonName("AMY LI")).toBe("Amy Li");
  });
  it("keeps initials, suffixes and names already in normal case", () => {
    expect(displayPersonName("JT SMITH III")).toBe("JT Smith III");
    expect(displayPersonName("JOHN KING JR")).toBe("John King Jr");
    expect(displayPersonName("Jada McKenzie")).toBe("Jada McKenzie");
    expect(displayPersonName(null)).toBe("");
  });
  it("never shows a walk-up placeholder", () => {
    expect(displayPersonName(PLACEHOLDER)).toBe("(312) 771-9621");
    expect(displayPersonName("checkin-1@walkup.spark")).toBe("Walk-up");
  });
});

describe("contact details", () => {
  it("prefers a real email and falls back to the phone", () => {
    expect(displayContact("ba@example.com", "3125550100")).toBe("ba@example.com");
    expect(displayContact(PLACEHOLDER)).toBe("(312) 771-9621");
    expect(displayContact(PLACEHOLDER, "+1 312 555 0100")).toBe("(312) 555-0100");
    expect(displayContact(null, null)).toBe("");
    expect(displayPhone("", PLACEHOLDER)).toBe("(312) 771-9621");
  });
});

describe("roleLabel", () => {
  it("reads in sentence case", () => {
    expect(roleLabel("spark-admin")).toBe("Spark admin");
    expect(roleLabel("AMBASSADOR")).toBe("Ambassador");
    expect(roleLabel("")).toBe("");
  });
});
