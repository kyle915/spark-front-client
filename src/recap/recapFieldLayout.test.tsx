import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { isCompactRecapMetricRow } from "./recapFieldLayout";
import { RecapShareFieldSections } from "./RecapFieldRows";

describe("Recap responsive field layout", () => {
  it("stacks prose feedback, demographics, and multi-word notes instead of cramming them into side-by-side metric rows", () => {
    expect(
      isCompactRecapMetricRow("Store was really busy during the afternoon", {
        label: "Anything you'd change or do differently?",
        sectionName: "Feedback & Account Notes",
      }),
    ).toBe(false);

    expect(
      isCompactRecapMetricRow("White 30-80 year olds mixed male and female", {
        label: "Demographics (general age, sex, ethnicities of consumers)",
        sectionName: "Feedback & Account Notes",
      }),
    ).toBe(false);

    expect(
      isCompactRecapMetricRow("Great job you were able to sell a case", {
        label: "Account Feedback",
        sectionName: "Feedback & Account Notes",
      }),
    ).toBe(false);
  });

  it("keeps numeric, currency, percentage, Yes/No, and short SKU values as compact side-by-side rows", () => {
    expect(
      isCompactRecapMetricRow("142", {
        label: "Consumers sampled",
        sectionName: "Sampling Metrics",
      }),
    ).toBe(true);
    expect(
      isCompactRecapMetricRow("$96.63", {
        label: "Account Spend",
        sectionName: "Product Spend",
      }),
    ).toBe(true);
    expect(
      isCompactRecapMetricRow("Yes", {
        label: "Would store rebook?",
        sectionName: "Feedback & Account Notes",
      }),
    ).toBe(true);
    expect(
      isCompactRecapMetricRow("Mango Passionfruit", {
        label: "Top Flavor",
        sectionName: "Products",
      }),
    ).toBe(true);
  });

  it("renders Feedback & Account Notes prose items vertically without shrink-0 right-aligned clipping", () => {
    const html = renderToStaticMarkup(
      <RecapShareFieldSections
        sections={[
          {
            name: "Feedback & Account Notes",
            fields: [
              {
                name: "Anything you'd change or do differently?",
                value: "Store was really busy during the afternoon shift.",
              },
              {
                name: "Demographics (general age, sex, ethnicities of consumers)",
                value: "White 30-80 year olds mixed male and female",
              },
              {
                name: "Account Feedback",
                value: "Great job you were able to sell a full case!",
              },
            ],
          },
        ]}
      />,
    );

    expect(html).toContain("Feedback &amp; Account Notes");
    expect(html).toContain("Store was really busy during the afternoon shift.");
    expect(html).toContain("White 30-80 year olds mixed male and female");
    expect(html).toContain("Great job you were able to sell a full case!");
    expect(html).not.toContain("shrink-0");
    expect(html).toContain("whitespace-pre-wrap break-words");
  });
});
