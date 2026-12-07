import { describe, expect, it } from "vitest";
import { autolinkEntitiesInMarkdown } from "./aiMarkdownEntityLinks";

describe("autolinkEntitiesInMarkdown", () => {
  it("links the first unlinked mention of each internal store, SKU, and recap entity", () => {
    const md =
      "Top door was Whole Foods Market Austin with 48 units of Mango Chainsaw. Whole Foods Market Austin led again on Saturday (Recap #7712).";
    const result = autolinkEntitiesInMarkdown(md, [
      { label: "Whole Foods Market Austin", url: "/stores/wfm-austin" },
      { label: "Mango Chainsaw", url: "/reports/sku-scorecard?sku=Mango+Chainsaw" },
      { label: "Recap #7712", url: "/recaps/view/abc-123" },
    ]);

    expect(result).toBe(
      "Top door was [Whole Foods Market Austin](/stores/wfm-austin) with 48 units of [Mango Chainsaw](/reports/sku-scorecard?sku=Mango+Chainsaw). Whole Foods Market Austin led again on Saturday ([Recap #7712](/recaps/view/abc-123)).",
    );
  });

  it("prioritizes longer names and never corrupts existing links or code spans", () => {
    const md =
      "Compare `Whole Foods` in code, [Whole Foods](/stores/existing) already linked, and Whole Foods Market Austin in prose.";
    const result = autolinkEntitiesInMarkdown(md, [
      { label: "Whole Foods", url: "/stores/short" },
      { label: "Whole Foods Market Austin", url: "/stores/long" },
    ]);

    expect(result).toBe(
      "Compare `Whole Foods` in code, [Whole Foods](/stores/existing) already linked, and [Whole Foods Market Austin](/stores/long) in prose.",
    );
  });

  it("ignores external or protocol-relative URLs", () => {
    const md = "Check EvilCorp and SafeStore.";
    const result = autolinkEntitiesInMarkdown(md, [
      { label: "EvilCorp", url: "https://evil.example/phish" },
      { label: "SafeStore", url: "//evil.example/phish" },
    ]);

    expect(result).toBe(md);
  });
});
