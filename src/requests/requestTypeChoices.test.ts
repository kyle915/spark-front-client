import { describe, expect, it } from "vitest";
import { isOfferedRequestType, listedRequestTypes } from "./requestTypeChoices";

describe("isOfferedRequestType", () => {
  it("offers the four types the request form lists", () => {
    for (const name of [
      "Retail Sampling",
      "Event Activation",
      "On-Premise Sampling",
      "On-Premise",
    ]) {
      expect(isOfferedRequestType(name)).toBe(true);
    }
  });

  it("does not offer any other type the brand has on file", () => {
    for (const name of ["Mystery Shop", "Default", "", null, undefined]) {
      expect(isOfferedRequestType(name)).toBe(false);
    }
  });
});

describe("listedRequestTypes", () => {
  const types = (...names: string[]) => names.map((name) => ({ name }));

  it("lists only the offered types when the brand has any", () => {
    expect(listedRequestTypes(types("Mystery Shop", "Retail Sampling", "Default"))).toEqual(
      types("Retail Sampling"),
    );
  });

  it("lists the brand's own types when it has none of the offered ones", () => {
    expect(listedRequestTypes(types("Bar Night", "Brand Training"))).toEqual(
      types("Bar Night", "Brand Training"),
    );
    expect(listedRequestTypes([])).toEqual([]);
  });
});
