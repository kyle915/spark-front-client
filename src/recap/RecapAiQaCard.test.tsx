import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("react-relay/hooks", () => ({
  useMutation: () => [vi.fn(), false],
  useLazyLoadQuery: vi.fn(),
}));

import { problemAfterRun, RecapAiQaCard, type QaData } from "./RecapAiQaCard";

const facts: QaData = {
  whatHappened: "Demo at Sprouts. Engagements: 40.",
  followUpQuestion: "Anything else from this stop?",
  cached: false,
  source: "rules",
  looksOff: [],
};
const note: QaData = {
  ...facts,
  whatHappened: "Shoppers liked the mango flavor.",
  cached: true,
  source: "model",
};
const notSeen = {
  code: "not_seen_in_photos",
  label: "Not seen in photos: Mango",
  severity: "low",
};

const show = (summary: QaData | null) =>
  renderToStaticMarkup(
    <RecapAiQaCard recapId="1" isCustom preloadedReady preloadedSummary={summary} />,
  );

describe("RecapAiQaCard", () => {
  it("offers the button until a current AI note exists", () => {
    expect(show(null)).toContain("Run AI QA");
    const changed = show(facts);
    expect(changed).toContain("Engagements: 40");
    expect(changed).toContain("Run AI QA");
    expect(show(note)).not.toContain("Run AI QA");
  });

  it("says plainly when the note could not be written", () => {
    expect(problemAfterRun(note)).toBeNull();
    expect(problemAfterRun(facts)).toContain("isn't available right now");
    expect(problemAfterRun(null)).toContain("Could not generate");
  });

  it("shows a product not seen in photos as a plain line, not a warning", () => {
    const only = show({ ...note, looksOff: [notSeen] });
    expect(only).toContain("Not seen in photos: Mango. It may still have been there.");
    expect(only).not.toContain("chip-gold");
    expect(only).not.toContain("No AI anomalies flagged.");

    const both = show({
      ...note,
      looksOff: [{ code: "x", label: "Engagements look high", severity: "low" }, notSeen],
    });
    expect(both.match(/chip-gold/g)).toHaveLength(1);
    expect(both).toContain("Engagements look high");
    expect(both).toContain("Not seen in photos: Mango.");
  });
});
