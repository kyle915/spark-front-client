import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import QuickPeekQueueStepper from "./QuickPeekQueueStepper";
import CopyMicroButton from "./CopyMicroButton";
import CalmImg from "./CalmImg";
import { resolveQuickPeekKeyAction } from "@/requests/quickPeekNav";
import { resolveRecapQuickPeekKey } from "@/recap/recapQuickPeek";

describe("Speed & Quiet-Console QoL Overhaul", () => {
  it("renders QuickPeekQueueStepper with tabular counter and accessible prev/next controls", () => {
    const html = renderToStaticMarkup(
      <QuickPeekQueueStepper
        index={3}
        total={38}
        onPrev={vi.fn()}
        onNext={vi.fn()}
      />,
    );
    expect(html).toContain("4 of 38");
    expect(html).toContain('aria-label="Previous row (k)"');
    expect(html).toContain('aria-label="Next row (j)"');

    // Hides cleanly when there is only 1 item in the queue.
    const single = renderToStaticMarkup(
      <QuickPeekQueueStepper
        index={0}
        total={1}
        onPrev={vi.fn()}
        onNext={vi.fn()}
      />,
    );
    expect(single).toBe("");
  });

  it("supports both lowercase and uppercase J/K plus ArrowUp/ArrowDown in Quick-Peek drawers", () => {
    expect(resolveQuickPeekKeyAction("j")).toBe("next");
    expect(resolveQuickPeekKeyAction("J")).toBe("next");
    expect(resolveQuickPeekKeyAction("ArrowDown")).toBe("next");
    expect(resolveQuickPeekKeyAction("k")).toBe("prev");
    expect(resolveQuickPeekKeyAction("K")).toBe("prev");
    expect(resolveQuickPeekKeyAction("ArrowUp")).toBe("prev");

    expect(
      resolveRecapQuickPeekKey({ key: "J", canApprove: false, canShare: false }),
    ).toBe("next");
    expect(
      resolveRecapQuickPeekKey({ key: "K", canApprove: false, canShare: false }),
    ).toBe("prev");
  });

  it("renders CopyMicroButton only when value is non-empty and CalmImg with async decoding", () => {
    expect(renderToStaticMarkup(<CopyMicroButton value="   " />)).toBe("");
    const copyHtml = renderToStaticMarkup(
      <CopyMicroButton value="REQ-925" label="Copy request code" />,
    );
    expect(copyHtml).toContain('aria-label="Copy request code"');

    const imgHtml = renderToStaticMarkup(
      <CalmImg src="https://cdn.example.com/photo.webp" alt="Booth photo" />,
    );
    expect(imgHtml).toContain('decoding="async"');
    expect(imgHtml).toContain('loading="lazy"');
  });
});
