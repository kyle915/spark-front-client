import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const { mockUseLazyLoadQuery } = vi.hoisted(() => ({ mockUseLazyLoadQuery: vi.fn() }));

vi.mock("react-relay/hooks", () => ({ useLazyLoadQuery: mockUseLazyLoadQuery }));
vi.mock("@/api/queries/VoiceIntelligenceQueries", () => ({
  TenantSentimentQuery: "sentiment",
  TenantVoiceIntelligenceBasicsQuery: "basics",
  TenantVoiceIntelligenceQuery: "voice",
}));

import VoiceIntelligencePanel from "./VoiceIntelligencePanel";

const VOICE = {
  recapsAnalyzed: 12,
  purchaseIntent: { likely: 8, mixed: 1, unlikely: 1, unknown: 2 },
  commentTone: { recapsRead: 60, praiseRecaps: 45, complaintRecaps: 12, requestRecaps: 8 },
  topObjections: [
    {
      label: "Price too high",
      count: 4,
      topMarkets: ["TX"],
      topRetailers: ["Kroger"],
      topSkus: [],
      sampleQuotes: [],
    },
  ],
  topCompetitors: [
    {
      label: "Poppi",
      count: 1,
      topMarkets: [],
      topRetailers: [],
      topSkus: [],
      sampleQuotes: [],
    },
  ],
  topThemes: [],
  bySku: [
    {
      dimension: "sku",
      label: "Mango",
      recapsCount: 5,
      likelyRecaps: 1,
      intentRecaps: 2,
      topObjections: [],
      topCompetitors: [],
    },
    {
      dimension: "sku",
      label: "Lime",
      recapsCount: 3,
      likelyRecaps: 0,
      intentRecaps: 0,
      topObjections: [],
      topCompetitors: [],
    },
  ],
  byRetailer: [],
  byMarket: [],
  verbatimQuotes: [],
  quoteClusters: [],
};

const SENTIMENT = {
  summary: "Shoppers liked the mango flavor.",
  sampleSize: 40,
  themes: [{ label: "Flavor", tone: "positive" }],
};

function text(voice: unknown, sentiment: unknown = SENTIMENT): string {
  mockUseLazyLoadQuery.mockImplementation((query: string) =>
    query === "voice"
      ? { tenantVoiceIntelligence: voice }
      : { tenantSentiment: sentiment },
  );
  const html = renderToStaticMarkup(<VoiceIntelligencePanel tenantId="1" />);
  return html
    .replace(/<!-- -->/g, "")
    .replace(/<[^>]+>/g, "|")
    .replace(/\|+/g, "|")
    .replace(/\s+/g, " ");
}

describe("Voice of the shopper states counts with their base", () => {
  beforeEach(() => mockUseLazyLoadQuery.mockReset());

  it("counts recaps with praise and recaps that lean toward buying", () => {
    const out = text(VOICE);
    expect(out).toContain("Praise in 45 of 60 recaps with shopper comments read");
    expect(out).toContain("Complaints in 12, requests in 8.");
    expect(out).toContain("Notes leaned toward buying in 8 of 10 recaps");
    expect(out).toContain("Notes do not say: 2 (left out)");
    expect(out).toContain("4 of 12 recaps");
    expect(out).toContain("|1 of 2 recaps|");
    expect(out).toContain("Counts are recaps, not shoppers.");
    // No share of shoppers anywhere: nothing here was asked of a shopper.
    expect(out).not.toContain("%");
    expect(out).not.toMatch(/positive|likely to buy|mentions?\b/i);
  });

  it("says the summary was written by AI and from what", () => {
    expect(text(VOICE)).toContain(
      "Written by AI from 40 shopper comments on approved recaps",
    );
  });

  it("leaves the praise line out when too few recaps were read", () => {
    const out = text({ ...VOICE, commentTone: null });
    expect(out).not.toContain("Praise in");
    expect(out).toContain("Notes leaned toward buying in 8 of 10 recaps");
  });

  it("tells notes that were not read from notes with nothing in them", () => {
    const nothing = {
      ...VOICE,
      topObjections: [],
      topCompetitors: [],
      bySku: [],
      purchaseIntent: { likely: 0, mixed: 0, unlikely: 0, unknown: 0 },
    };
    const unread = text({ ...nothing, recapsAnalyzed: 0 });
    expect(unread).toContain("No recap notes have been read");
    expect(unread).not.toMatch(/No objections found|No competitor brands named/);
    const read = text({ ...nothing, recapsAnalyzed: 12 });
    expect(read).toContain("No objections found in the notes read.");
    expect(read).toContain("No competitor brands named in the notes read.");
    expect(read).not.toContain("No recap notes have been read");
  });

  it("shows no buying line when no notes say", () => {
    const out = text({
      ...VOICE,
      purchaseIntent: { likely: 0, mixed: 0, unlikely: 0, unknown: 12 },
    });
    expect(out).not.toContain("Notes leaned");
  });

  it("asks an older server only for fields it has", () => {
    const source = readFileSync(
      resolve(__dirname, "../../../api/queries/VoiceIntelligenceQueries.ts"),
      "utf8",
    );
    const part = (from: string, to: string) =>
      source.slice(source.indexOf(from), source.indexOf(to));
    const older =
      part("VoiceIntelligenceBasicsFragment =", "TenantVoiceIntelligenceQuery =") +
      part("TenantVoiceIntelligenceBasicsQuery =", "TenantSentimentQuery =");
    expect(older).toContain("recapsAnalyzed");
    for (const field of ["commentTone", "likelyRecaps", "intentRecaps"]) {
      expect(source).toContain(field);
      expect(older).not.toContain(field);
    }
  });

  it("never asks for the retired figures", () => {
    const source = readFileSync(
      resolve(__dirname, "../../../api/queries/VoiceIntelligenceQueries.ts"),
      "utf8",
    );
    for (const field of ["positivePct", "likelyPct", "sharePct", "overallSentiment"]) {
      expect(source).not.toContain(field);
    }
  });
});
