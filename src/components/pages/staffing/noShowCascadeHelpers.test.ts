import { describe, expect, it } from "vitest";
import {
  filterActiveCascadeAlerts,
  formatCascadeStatusLabel,
  formatCascadeTriggerReason,
  isActiveCascadeAlert,
  summarizeCascadeAlert,
} from "./noShowCascadeHelpers";

describe("noShowCascadeHelpers", () => {
  it("treats only open and dispatched alerts as active", () => {
    expect(isActiveCascadeAlert({ status: "open" })).toBe(true);
    expect(isActiveCascadeAlert({ status: "dispatched" })).toBe(true);
    expect(isActiveCascadeAlert({ status: "DISPATCHED" })).toBe(true);
    expect(isActiveCascadeAlert({ status: "covered" })).toBe(false);
    expect(isActiveCascadeAlert({ status: "resolved" })).toBe(false);
    expect(isActiveCascadeAlert({ status: "dismissed" })).toBe(false);
    expect(isActiveCascadeAlert(null)).toBe(false);
  });

  it("filters active cascade alerts safely", () => {
    const filtered = filterActiveCascadeAlerts([
      null,
      { uuid: "a1", status: "open", eventName: "Store A" },
      { uuid: "a2", status: "covered", eventName: "Store B" },
      { uuid: "a3", status: "dispatched", eventName: "Store C" },
      { uuid: "a4", status: "dismissed", eventName: "Store D" },
    ]);
    expect(filtered.map((a) => a.uuid)).toEqual(["a1", "a3"]);
  });

  it("summarizes rescue link counts and claimed ambassador name", () => {
    expect(
      summarizeCascadeAlert({
        uuid: "a1",
        status: "dispatched",
        notifiedBackupBas: [
          { name: "Alex", rescueUrl: "https://client.igniteproductions.co/r/1" },
          { name: "Sam" },
          { name: "Jordan", rescueUrl: "https://client.igniteproductions.co/r/2" },
        ],
        deliveryAudit: { claimedByName: "  Taylor R.  " },
      }),
    ).toEqual({
      status: "dispatched",
      notifiedCount: 3,
      rescueCount: 2,
      claimedByName: "Taylor R.",
    });

    expect(
      summarizeCascadeAlert({
        uuid: "a2",
        status: "open",
        notifiedBackupBas: null,
        deliveryAudit: null,
      }),
    ).toEqual({
      status: "open",
      notifiedCount: 0,
      rescueCount: 0,
      claimedByName: null,
    });
  });

  it("formats status labels and trigger reasons cleanly", () => {
    expect(formatCascadeStatusLabel("open")).toBe("Open");
    expect(formatCascadeStatusLabel("dispatched")).toBe("Dispatched");
    expect(formatCascadeStatusLabel("covered")).toBe("Covered");
    expect(formatCascadeStatusLabel("dismissed")).toBe("Dismissed");
    expect(formatCascadeTriggerReason("manual_ops_trigger")).toBe(
      "Manual ops trigger",
    );
    expect(formatCascadeTriggerReason("")).toBe("No-show backup cascade");
  });
});
