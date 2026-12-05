import { describe, expect, it } from "vitest";
import {
  buildClientRecapDeckPptxZip,
  buildClientRecapPptxFilename,
  planClientRecapSlides,
  type ClientRecapDeckPptxData,
} from "./clientRecapDeckPptx";

const SAMPLE_DECK: ClientRecapDeckPptxData = {
  title: "November Retail Program Recap",
  tenantName: "Girl Beer",
  period: "Nov 1 – Nov 30, 2026",
  summary:
    "Strong autumn velocity across Texas and California grocery accounts with high repeat interest.",
  takeaways: [
    "Cold-box placement lifted conversion by 18%.",
    "Citrus Crisp led first-time trial in Austin.",
  ],
  deckNumbers: [
    { label: "Demos completed", value: 42 },
    { label: "Consumers sampled", value: 3180 },
    { label: "Units sold", value: 940 },
    { label: "Active stores", value: 26 },
  ],
  noProductNote: "2 visits omitted due to store out-of-stock.",
  weeks: [
    { label: "Nov 3", value: 720 },
    { label: "Nov 10", value: 810 },
    { label: "Nov 17", value: 890 },
    { label: "Nov 24", value: 760 },
  ],
  stores: [
    { label: "Whole Foods Lamar", value: 240 },
    { label: "Central Market North", value: 195 },
  ],
  states: [
    { label: "TX", value: 1980 },
    { label: "CA", value: 1200 },
  ],
  quotes: [
    "Cleanest crisp lager I have tried all season!",
    "Picked up two 6-packs for Thanksgiving.",
  ],
  photos: [
    {
      url: "https://cdn.example.com/photo1.jpg",
      caption: "Endcap display",
      category: "Display",
      store: "Whole Foods Lamar",
      state: "TX",
      eventDate: "2026-11-14",
    },
  ],
  nextSteps: [
    "Expand weekend sampling cadence into Houston H-E-B doors.",
    "Lock holiday endcap reorders with regional buyers.",
  ],
};

describe("clientRecapDeckPptx", () => {
  it("builds clean kebab-case .pptx filenames", () => {
    expect(
      buildClientRecapPptxFilename({
        tenantName: "Girl Beer",
        title: "November Retail Program Recap",
      }),
    ).toBe("girl-beer-november-retail-program-recap.pptx");
  });

  it("plans slides dynamically and generates valid OOXML parts", async () => {
    const plan = planClientRecapSlides(SAMPLE_DECK);
    expect(plan.map((s) => s.kind)).toEqual([
      "cover",
      "summary",
      "footprint",
      "weekly",
      "quotes",
      "photos",
      "nextSteps",
    ]);

    const { zip, slideCount } = await buildClientRecapDeckPptxZip(SAMPLE_DECK, {
      fetchPhotos: false,
    });
    expect(slideCount).toBe(7);

    const contentTypes = await zip.file("[Content_Types].xml")?.async("string");
    expect(contentTypes).toContain("/ppt/presentation.xml");
    expect(contentTypes).toContain("/ppt/slides/slide7.xml");

    const slide1 = await zip.file("ppt/slides/slide1.xml")?.async("string");
    expect(slide1).toContain("November Retail Program Recap");
    expect(slide1).toContain("3,180");

    const slide3 = await zip.file("ppt/slides/slide3.xml")?.async("string");
    expect(slide3).toContain("Whole Foods Lamar");
    expect(slide3).toContain("TX");

    const slide5 = await zip.file("ppt/slides/slide5.xml")?.async("string");
    expect(slide5).toContain("Cleanest crisp lager");

    const slide7 = await zip.file("ppt/slides/slide7.xml")?.async("string");
    expect(slide7).toContain("Expand weekend sampling cadence");
  });
});
