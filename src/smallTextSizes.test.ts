import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(resolve(__dirname, "./index.css"), "utf8");

/** Every font size set by a rule whose selector list names `selector`. */
function sizesFor(selector: string): string[] {
  const sizes: string[] = [];
  for (const [, selectors = "", body = ""] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (!selectors.split(",").some((s) => s.trim() === selector)) continue;
    const size = /font-size:\s*([^;!]+)/.exec(body)?.[1]?.trim();
    if (size) sizes.push(size);
  }
  return sizes;
}

describe("the smallest text on My Requests and on recap pages", () => {
  it.each([
    ".spark-filter-bar .chip",
    ".spark-filter-bar .pill-btn",
    ".spark-tracker-filters .spark-filter-bar select",
    ".spark-tracker-filters .spark-filter-bar .chip",
    ".spark-tracker-filters .spark-filter-bar .pill-btn",
    ".spark-tracker-group",
    ".recap-doc-badge",
  ])("%s is at least 12px", (selector) => {
    const sizes = sizesFor(selector);
    expect(sizes.length).toBeGreaterThan(0);
    for (const size of sizes) {
      expect(size).toMatch(/rem$/);
      expect(parseFloat(size) * 16).toBeGreaterThanOrEqual(12);
    }
  });
});
