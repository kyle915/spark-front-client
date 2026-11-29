import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  buildProposalDiffSummary,
  formatMsrpDisplay,
  formatPrepKindLabel,
  isValidPrepUrl,
  MAX_PREP_LINKS,
  MAX_SHOPPER_FAQS,
  parseAndNormalizeMsrp,
  validateBrandKitProposalDraft,
  validatePrepLinks,
  validateShopperFaqs,
  validateTargetMsrp,
} from "./brandKitHelpers";

const readSrc = (rel: string) => readFileSync(resolve(__dirname, rel), "utf8");

describe("R11 Brand Kit helpers", () => {
  it("parses and validates target MSRP values and clear conflicts", () => {
    expect(parseAndNormalizeMsrp("$4.99")).toBe("4.99");
    expect(parseAndNormalizeMsrp("12")).toBe("12.00");
    expect(parseAndNormalizeMsrp("1,299.5")).toBe("1299.50");
    expect(parseAndNormalizeMsrp("-1.00")).toBeNull();
    expect(parseAndNormalizeMsrp("abc")).toBeNull();

    expect(validateTargetMsrp("4.99", false)).toBeNull();
    expect(validateTargetMsrp("", true)).toBeNull();
    expect(validateTargetMsrp("4.99", true)).toContain("Cannot both");
    expect(validateTargetMsrp("100000.00", false)).toContain("between");

    expect(formatMsrpDisplay("4.99")).toBe("$4.99");
    expect(formatMsrpDisplay(null)).toBe("Not set");
  });

  it("validates BA prep link URLs, kinds, and max item count", () => {
    expect(isValidPrepUrl("https://example.com/playbook.pdf")).toBe(true);
    expect(isValidPrepUrl("/files/sell-sheet.pdf")).toBe(true);
    expect(isValidPrepUrl("//evil.example/a.pdf")).toBe(false);
    expect(isValidPrepUrl("/\\evil")).toBe(false);
    expect(isValidPrepUrl("https://example.com/with space.pdf")).toBe(false);
    expect(isValidPrepUrl("javascript:alert(1)")).toBe(false);
    expect(isValidPrepUrl(`https://example.com/${"a".repeat(500)}`)).toBe(false);

    expect(
      validatePrepLinks([
        {
          label: "Sell Sheet",
          kind: "pdf",
          url: "https://example.com/sell-sheet.pdf",
        },
      ]),
    ).toBeNull();
    expect(
      validatePrepLinks([
        { label: "", kind: "pdf", url: "https://example.com/a.pdf" },
      ]),
    ).toContain("needs a label");
    expect(
      validatePrepLinks(
        Array.from({ length: MAX_PREP_LINKS + 1 }, (_, i) => ({
          label: `Doc ${i}`,
          kind: "pdf",
          url: "https://example.com/doc.pdf",
        })),
      ),
    ).toContain(String(MAX_PREP_LINKS));

    expect(formatPrepKindLabel("pdf")).toBe("PDF");
    expect(formatPrepKindLabel("image")).toBe("Image");
    expect(formatPrepKindLabel("link")).toBe("Link");
  });

  it("validates shopper FAQs and full proposal draft bounds", () => {
    expect(
      validateShopperFaqs([{ question: "Sugar?", answer: "Zero added." }]),
    ).toBeNull();
    expect(validateShopperFaqs([{ question: "Q", answer: "  " }])).toContain(
      "requires both",
    );
    expect(
      validateShopperFaqs(
        Array.from({ length: MAX_SHOPPER_FAQS + 1 }, (_, i) => ({
          question: `Q${i}`,
          answer: "A",
        })),
      ),
    ).toContain(String(MAX_SHOPPER_FAQS));

    expect(
      validateBrandKitProposalDraft({
        talkingPoints: "x".repeat(8001),
        targetMsrp: "",
        clearTargetMsrp: false,
        shopperFaqs: [],
        prepLinks: [],
        summaryNote: "",
      }),
    ).toContain("8,000");
    expect(
      validateBrandKitProposalDraft({
        talkingPoints: "Crisp citrus notes",
        targetMsrp: "4.99",
        clearTargetMsrp: false,
        shopperFaqs: [],
        prepLinks: [],
        summaryNote: "y".repeat(501),
      }),
    ).toContain("500");
  });

  it("builds accurate diff summary rows between live Brand Kit and proposal", () => {
    const kit = {
      targetMsrp: "4.99",
      talkingPoints: "Original talking points",
      shopperFaqs: [{ question: "Calories?", answer: "15 cal" }],
      prepLinks: [
        {
          label: "Playbook",
          kind: "pdf",
          url: "https://example.com/a.pdf",
          note: "",
        },
      ],
    };
    const diffs = buildProposalDiffSummary(kit, {
      id: "p1",
      uuid: "u1",
      status: "pending",
      proposedTargetMsrp: "3.99",
      clearTargetMsrp: false,
      proposedTalkingPoints: "Updated holiday promo callouts",
      proposedShopperFaqs: [
        { question: "Calories?", answer: "15 cal" },
        { question: "Caffeine?", answer: "None" },
      ],
      proposedPrepLinks: kit.prepLinks,
      summaryNote: "Holiday pricing",
    });

    expect(diffs.map((d) => d.field)).toEqual([
      "Target MSRP",
      "Talking points",
      "Shopper FAQs",
    ]);
    expect(diffs[0]).toEqual({
      field: "Target MSRP",
      liveValue: "$4.99",
      proposedValue: "$3.99",
    });
  });

  it("wires /brand-kit cleanly across router, titles, prefetch, CommandPalette, and avoids hardcoded hexes", () => {
    const routes = readSrc("../../../routes/AppRoutes.tsx");
    expect(routes).toContain('path: "/brand-kit"');
    expect(readSrc("../../../layout/routeTitles.ts")).toContain('"/brand-kit"');
    expect(readSrc("../../../routes/routeChunkPrefetch.ts")).toContain(
      '"/brand-kit"',
    );
    expect(readSrc("../../../layout/CommandPalette.tsx")).toContain(
      '"/brand-kit"',
    );
    expect(readSrc("../../../layout/commandPaletteActions.ts")).toContain(
      '"/brand-kit"',
    );
    expect(readSrc("../../ai/routeAskSparkPrompts.ts")).toContain(
      '"/brand-kit"',
    );

    for (const rel of [
      "./brandKitHelpers.ts",
      "./ProposeBrandKitSheet.tsx",
      "./BrandKitReviewQueue.tsx",
      "./BrandKitPage.tsx",
    ]) {
      const code = readSrc(rel);
      expect(code, rel).not.toContain("#c5f546");
      expect(code, rel).not.toContain("#fde047");
      expect(code, rel).not.toContain("#7dd3fc");
    }
  });
});
