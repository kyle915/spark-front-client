import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = join(dirname(fileURLToPath(import.meta.url)), "../..");

describe("light-paper selected Sample format / SKU chips", () => {
  const css = readFileSync(join(root, "src/index.css"), "utf8");
  const view = readFileSync(join(root, "src/recap/RecapCustomView.tsx"), "utf8");
  const recapForm = readFileSync(
    join(root, "src/components/pages/checkin/RecapForm.tsx"),
    "utf8",
  );
  const fieldRows = readFileSync(
    join(root, "src/recap/RecapFieldRows.tsx"),
    "utf8",
  );

  it("fills a chosen answer with ink and prints its words in white", () => {
    expect(css).toContain(".recap-choice-chip");
    expect(css).toContain(".recap-option-chip.is-selected");
    expect(css).toMatch(
      /\.recap-choice-chip,\s*\n\.recap-option-chip\.is-selected\s*\{[\s\S]*?background:\s*#171a1c/,
    );
    expect(css).toMatch(
      /\.recap-choice-chip,\s*\n\.recap-option-chip\.is-selected\s*\{\s*color:\s*#ffffff/,
    );
    expect(css).not.toMatch(
      /\.recap-choice-chip\s*\{[\s\S]*?background:\s*#ffffff/,
    );
  });

  it("toggles edit-mode options with recap-option-chip, not washed spark-lime", () => {
    expect(view).toContain("recap-option-chip");
    expect(view).toContain("is-selected");
    expect(view).not.toMatch(
      /style=\{isOn \? limeBtn : ghostBtn\}/,
    );
  });

  it("uses green selected classes on walk-up multiselect chips", () => {
    expect(recapForm).toContain("recap-option-chip");
    expect(recapForm).toContain("is-selected");
    expect(recapForm).not.toMatch(
      /background:\s*on\s*\?\s*accent\s*:\s*"transparent"/,
    );
  });

  it("reads chosen products as plain text, not chips", () => {
    expect(fieldRows).toContain("RecapChoiceList");
    expect(fieldRows).not.toContain("recap-choice-chip");
  });
});
