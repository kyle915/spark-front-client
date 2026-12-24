import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { PhotoUnavailable } from "./PhotoUnavailable";

describe("PhotoUnavailable", () => {
  it("offers another try on a small tile and on a large one", () => {
    const html = renderToStaticMarkup(<PhotoUnavailable alt="Receipt 2" onRetry={vi.fn()} />);
    // The small tile is the button itself, with words for a screen reader.
    expect(html).toMatch(/role="button"[^>]*aria-label="Photo unavailable\. Try again"[^>]*class="spark-photo-missing-sign is-button"/);
    expect(html).toContain(">Retry</span>");
    expect(html).toContain('role="group"');
  });

  it("is only a sign where nothing can be tried", () => {
    const html = renderToStaticMarkup(<PhotoUnavailable alt="Receipt 2" />);
    expect(html).not.toContain('role="button"');
    expect(html).toContain('role="img"');
  });
});

describe("the staffing board's day layout", () => {
  it("marks each of its three choices when it is on", () => {
    const board = readFileSync("src/components/pages/staffing/SparkStaffingBoard.tsx", "utf8");
    for (const mode of ["week", "active", "agenda"]) {
      expect(board).toContain(`className={\`pill-btn \${gridMode === "${mode}" ? "on" : ""}\`}`);
    }
  });
});
