import { describe, expect, it } from "vitest";
import {
  brandOnboardingDismissKey,
  computeBrandOnboardingSummary,
  extractPrimaryColorFromTheme,
  isCustomBrandAccent,
  normalizeHexColor,
  shouldShowClientOnboardingCard,
  type BrandOnboardingSnapshot,
} from "./brandOnboardingHelpers";

const EMPTY_SNAPSHOT: BrandOnboardingSnapshot = {
  tenantName: "Meadowlark",
  logoUrl: null,
  primaryColor: "#12439B",
  darkCssVariables: {},
  lightCssVariables: {},
  skuCount: 0,
  skuNames: [],
  faqCount: 0,
  hasTalkingPoints: false,
  talkingPoints: "",
  existingFaqs: [],
  memberCount: 1,
  pendingInviteCount: 0,
  isBrandAdmin: true,
  canInviteTeam: true,
};

describe("brandOnboardingHelpers", () => {
  it("normalizes 3-digit and 6-digit hex colors and detects customized accents", () => {
    expect(normalizeHexColor("#ef5a2a")).toBe("#EF5A2A");
    expect(normalizeHexColor("abc")).toBe("#AABBCC");
    expect(normalizeHexColor("not-a-color")).toBeNull();
    expect(isCustomBrandAccent("#12439B")).toBe(false);
    expect(isCustomBrandAccent("#EF5A2A")).toBe(true);
    expect(
      extractPrimaryColorFromTheme(
        { "--color-primary": "#c5f546" },
        { "--color-primary": "#111111" },
      ),
    ).toBe("#C5F546");
  });

  it("computes live 4-step progress accurately across empty, partial, and complete workspaces", () => {
    const zero = computeBrandOnboardingSummary(EMPTY_SNAPSHOT);
    expect(zero.doneCount).toBe(0);
    expect(zero.totalCount).toBe(4);
    expect(zero.pct).toBe(0);
    expect(zero.isComplete).toBe(false);

    const partial = computeBrandOnboardingSummary({
      ...EMPTY_SNAPSHOT,
      logoUrl: "https://cdn.example/logo.png",
      skuCount: 3,
      skuNames: ["Citrus", "Berry", "Lime"],
    });
    expect(partial.doneCount).toBe(2);
    expect(partial.pct).toBe(50);
    expect(partial.steps.find((s) => s.id === "identity")?.done).toBe(true);
    expect(partial.steps.find((s) => s.id === "products")?.done).toBe(true);
    expect(partial.steps.find((s) => s.id === "faqs")?.done).toBe(false);
    expect(partial.steps.find((s) => s.id === "team")?.done).toBe(false);

    const full = computeBrandOnboardingSummary({
      ...EMPTY_SNAPSHOT,
      primaryColor: "#EF5A2A",
      skuCount: 2,
      faqCount: 1,
      pendingInviteCount: 1,
    });
    expect(full.doneCount).toBe(4);
    expect(full.pct).toBe(100);
    expect(full.isComplete).toBe(true);
  });

  it("gates the Client Home onboarding card strictly to brand admins with incomplete setup", () => {
    expect(brandOnboardingDismissKey(55)).toBe("spark.brandOnboarding.dismissed.55");
    expect(
      shouldShowClientOnboardingCard({
        isBrandAdmin: true,
        dismissed: false,
        doneCount: 2,
        totalCount: 4,
      }),
    ).toBe(true);
    expect(
      shouldShowClientOnboardingCard({
        isBrandAdmin: false,
        dismissed: false,
        doneCount: 1,
        totalCount: 4,
      }),
    ).toBe(false);
    expect(
      shouldShowClientOnboardingCard({
        isBrandAdmin: true,
        dismissed: true,
        doneCount: 1,
        totalCount: 4,
      }),
    ).toBe(false);
    expect(
      shouldShowClientOnboardingCard({
        isBrandAdmin: true,
        dismissed: false,
        doneCount: 4,
        totalCount: 4,
      }),
    ).toBe(false);
  });
});
