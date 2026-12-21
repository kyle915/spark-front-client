import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = join(dirname(fileURLToPath(import.meta.url)), "../..");

describe("recap paper selected program chip", () => {
  const view = readFileSync(join(root, "src/recap/RecapCustomView.tsx"), "utf8");
  const css = readFileSync(join(root, "src/index.css"), "utf8");

  it("omits the selected lime template chip on recap detail paper", () => {
    expect(view).not.toContain('className="chip recap-program-chip is-selected"');
    expect(view).not.toContain("formatTemplatePillName");
  });

  it("uses a green selected treatment scoped to recap paper", () => {
    expect(css).toContain(".recap-doc .recap-program-chip.is-selected");
    expect(css).toContain("background: #d9efb8");
    expect(css).not.toMatch(/\.spark-sidebar \.recap-program-chip/);
  });
});
