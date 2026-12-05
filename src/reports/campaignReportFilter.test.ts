import { describe, expect, it } from "vitest";
import {
  extractCampaignReportStates,
  filterCampaignReportEvents,
  filterCampaignReportHighlights,
  filterCampaignReportPhotos,
} from "./campaignReportFilter";

const EVENTS = [
  {
    id: "e1",
    name: "Whole Foods Lamar",
    date: "2026-12-01",
    locationName: "Whole Foods #101",
    city: "Austin",
    state: "tx",
    coordinates: "30.27,-97.75",
    recapCount: 1,
  },
  {
    id: "e2",
    name: "Erewhon Venice",
    date: "2026-12-02",
    locationName: "Erewhon",
    city: "Venice",
    state: "CA",
    coordinates: "33.99,-118.46",
    recapCount: 2,
  },
];

describe("campaignReportFilter", () => {
  it("extracts normalized uppercase sorted state codes", () => {
    expect(extractCampaignReportStates(EVENTS)).toEqual(["CA", "TX"]);
  });

  it("filters events, photos, and highlights by state and venue query", () => {
    const txEvents = filterCampaignReportEvents(EVENTS, {
      state: "TX",
      query: "",
    });
    expect(txEvents.map((e) => e.id)).toEqual(["e1"]);

    const photos = filterCampaignReportPhotos(
      [
        { url: "https://x/1.jpg", caption: "Whole Foods #101 · Austin, TX" },
        { url: "https://x/2.jpg", caption: "Erewhon · Venice, CA" },
      ],
      txEvents,
      { state: "TX", query: "" },
    );
    expect(photos).toHaveLength(1);
    expect(photos[0]?.url).toBe("https://x/1.jpg");

    const quotes = filterCampaignReportHighlights(
      [
        { text: "Sold out of Blood Orange!", source: "Whole Foods #101" },
        { text: "Loved the new flavor.", source: "Erewhon Venice" },
      ],
      txEvents,
      { state: "TX", query: "" },
    );
    expect(quotes).toHaveLength(1);
    expect(quotes[0]?.source).toBe("Whole Foods #101");
  });
});
