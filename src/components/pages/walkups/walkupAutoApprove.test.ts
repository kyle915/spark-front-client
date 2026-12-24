import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const walkupsSrc = readFileSync(
  resolve(__dirname, "SparkWalkups.tsx"),
  "utf8",
);

describe("SparkWalkups auto-approve UI", () => {
  it("defaults the Walk-ups tab filter to 'all' and explains auto-approval", () => {
    expect(walkupsSrc).toContain('useState<Filter>("all")');
    expect(walkupsSrc).toContain(
      "Walk-ups are approved right away, so their hours count. Reject one that is a mistake.",
    );
    expect(walkupsSrc).toContain(
      "All walk-ups are auto-approved — nothing waiting on review.",
    );
  });

  it("renders calm Auto-approved status pills and keeps Reject available for approved rows", () => {
    expect(walkupsSrc).toContain("Auto-approved");
    expect(walkupsSrc).not.toContain("✓ CONFIRMED");
    expect(walkupsSrc).not.toContain("⏳ PENDING");
    expect(walkupsSrc).toContain("onClick={() => onReject(r)}");
    // Reject button is rendered unconditionally for every row, not gated behind !r.isApproved.
    const actionsBlock = walkupsSrc.slice(
      walkupsSrc.indexOf('<div className="flex items-center gap-2 shrink-0">'),
      walkupsSrc.indexOf("{rejectPrompt ? ("),
    );
    const rejectIdx = actionsBlock.indexOf("onClick={() => onReject(r)}");
    const confirmGateIdx = actionsBlock.indexOf("{!r.isApproved && (\n                <button");
    expect(rejectIdx).toBeGreaterThan(0);
    expect(confirmGateIdx).toBeGreaterThan(rejectIdx);
  });
});
