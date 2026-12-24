import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { PhotoUnavailable } from "./PhotoUnavailable";

describe("PhotoUnavailable", () => {
  it("offers another try, and says what is wrong, whatever its own words are", () => {
    for (const label of [undefined, "Credential preview unavailable"]) {
      const html = renderToStaticMarkup(<PhotoUnavailable alt="Receipt 2" label={label} onRetry={vi.fn()} />);
      expect(html).toContain('role="group" aria-label="Receipt 2. Photo unavailable"');
      expect(html).toContain(`>${label ?? "Photo unavailable"}</span>`);
      expect(html).toMatch(/role="button"[^>]*aria-label="Retry the photo"[^>]*>Retry<\/span>/);
    }
  });

  it("keeps initials as they are where nothing can be tried", () => {
    const html = renderToStaticMarkup(<PhotoUnavailable alt="" label="CS" />);
    expect(html).toMatch(/>CS<\/div>$/);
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
