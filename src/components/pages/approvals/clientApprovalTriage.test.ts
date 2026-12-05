import { describe, expect, it } from "vitest";
import {
  resolveApprovalListKey,
  runBoundedConcurrentApprovals,
  selectWithPhotosKeys,
} from "./clientApprovalTriage";

describe("clientApprovalTriage helpers", () => {
  it("resolves J/K, arrows, X, A, and Enter while ignoring typing targets and overlays", () => {
    expect(
      resolveApprovalListKey({
        key: "j",
        isTypingTarget: false,
        hasRows: true,
      }),
    ).toBe("next");
    expect(
      resolveApprovalListKey({
        key: "k",
        isTypingTarget: false,
        hasRows: true,
      }),
    ).toBe("prev");
    expect(
      resolveApprovalListKey({
        key: "x",
        isTypingTarget: false,
        hasRows: true,
      }),
    ).toBe("toggle_select");
    expect(
      resolveApprovalListKey({
        key: "a",
        isTypingTarget: false,
        hasRows: true,
      }),
    ).toBe("approve");
    expect(
      resolveApprovalListKey({
        key: "Enter",
        isTypingTarget: false,
        hasRows: true,
      }),
    ).toBe("open_peek");
    expect(
      resolveApprovalListKey({
        key: "a",
        isTypingTarget: true,
        hasRows: true,
      }),
    ).toBeNull();
    expect(
      resolveApprovalListKey({
        key: "j",
        isTypingTarget: false,
        hasRows: true,
        overlayOpen: true,
      }),
    ).toBeNull();
  });

  it("caps bulk approval concurrency at 4 and separates succeeded vs failed items", async () => {
    let active = 0;
    let peak = 0;
    const items = Array.from({ length: 12 }, (_, i) => `req-${i}`);

    const { succeeded, failed } = await runBoundedConcurrentApprovals(
      items,
      async (id) => {
        active += 1;
        peak = Math.max(peak, active);
        await new Promise((r) => setTimeout(r, 8));
        active -= 1;
        return id !== "req-5" && id !== "req-9";
      },
      4,
    );

    expect(peak).toBeLessThanOrEqual(4);
    expect(peak).toBeGreaterThan(1);
    expect(succeeded).toHaveLength(10);
    expect(failed).toEqual(["req-5", "req-9"]);
  });

  it("selects only pending recaps that carry at least one photo", () => {
    const picked = selectWithPhotosKeys([
      { kind: "custom", id: "1", heroImage: "https://x/a.jpg", fileCount: 3 },
      { kind: "custom", id: "2", heroImage: null, fileCount: 0 },
      { kind: "legacy", id: "3", heroImage: null, fileCount: 2 },
    ]);
    expect([...picked]).toEqual(["custom:1", "legacy:3"]);
  });
});
