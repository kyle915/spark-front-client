import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { parseStorePrepKit, storePrepKitHasContent } from "./storePrepKit";
import { StorePrepKitCard } from "./StorePrepKitCard";
import { BrandReadinessCard } from "./BrandReadinessCard";

describe("StorePrepKit shopperFaqs & BrandReadinessCard", () => {
  it("parses shopperFaqs and renders Shopper FAQs inside StorePrepKitCard when expanded", () => {
    const parsed = parseStorePrepKit({
      logisticsNotes: "",
      skus: ["Lime", "Berry"],
      resources: [],
      stockRisk: { level: "watch", reason: "Check shelf set before demo." },
      shopperFaqs: [
        { question: "Is it sugar free?", answer: "Yes, zero grams of sugar." },
        { question: "How much caffeine?", answer: "0mg caffeine." },
        { question: "Is it vegan?", answer: "Yes, 100% plant based." },
        { question: "Where is it made?", answer: "Canned in the USA." },
      ],
    });
    expect(parsed?.shopperFaqs).toHaveLength(4);
    expect(storePrepKitHasContent(parsed)).toBe(true);

    const html = renderToStaticMarkup(
      <StorePrepKitCard kit={parsed} accent="#C4D82E" />,
    );
    expect(html).toContain('data-testid="store-prep-shopper-faqs"');
    expect(html).toContain("Shopper FAQs (4)");
    expect(html).toContain("Is it sugar free?");
    expect(html).toContain("Filter shopper FAQs");
  });

  it("renders certified pill when certified and readiness CTA when uncertified or missing credential", () => {
    const certHtml = renderToStaticMarkup(
      <BrandReadinessCard
        code="RDY-1"
        sessionToken="tok"
        readiness={{
          hasHub: true,
          hasQuiz: true,
          trainingCode: "RDY-1",
          trainingUrl: "https://client.igniteproductions.co/training/RDY-1",
          enforcementMode: "soft_nudge",
          requiredCredentials: [],
          missingCredentials: [],
          certified: true,
          needsRecert: false,
          status: "certified",
          certifiedAt: "2026-12-07T12:00:00Z",
          expiresAt: null,
          quizVersion: 2,
          currentVersion: 2,
        }}
      />,
    );
    expect(certHtml).toContain('data-testid="checkin-brand-certified-pill"');
    expect(certHtml).toContain("Brand certified");

    const actionHtml = renderToStaticMarkup(
      <BrandReadinessCard
        code="RDY-1"
        sessionToken="tok"
        readiness={{
          hasHub: true,
          hasQuiz: true,
          trainingCode: "RDY-1",
          trainingUrl: "https://client.igniteproductions.co/training/RDY-1",
          enforcementMode: "required_checkin",
          requiredCredentials: ["alcohol_cert"],
          missingCredentials: ["alcohol_cert"],
          certified: false,
          needsRecert: false,
          status: "uncertified",
          certifiedAt: null,
          expiresAt: null,
          quizVersion: null,
          currentVersion: 2,
        }}
      />,
    );
    expect(actionHtml).toContain('data-testid="checkin-brand-readiness-card"');
    expect(actionHtml).toContain("Complete Brand Check");
    expect(actionHtml).toContain("Alcohol Server Cert");
  });
});
