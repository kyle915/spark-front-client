import { describe, expect, it } from "vitest";
import { placeListNote, stagePlaceList, type StagePlaceRow } from "./stageLists";

const row = (
  label: string,
  consumers: number,
  events: number,
  approvedEvents = events,
  kind = "named",
): StagePlaceRow => ({ label, kind, consumers, recaps: events, events, approvedEvents });

const STORES = [
  row("Kroger #562", 90, 1),
  row("Whole Foods #104", 800, 20, 22),
  row("Sprouts #218", 300, 6),
  row("Other stores", 120, 4, 4, "other"),
  row("No store recorded", 40, 1, 2, "missing"),
];
const sampled = { metric: "sampled", mode: "total", noun: "demo" } as const;

describe("ranked lists under the main chart", () => {
  it("ranks by total, and never draws the other and missing rows as places", () => {
    const list = stagePlaceList(STORES, sampled);
    expect(list.rows.map((r) => r.label)).toEqual([
      "Whole Foods #104",
      "Sprouts #218",
      "Kroger #562",
    ]);
    expect(list).toMatchObject({ total: 1350, beyond: 120, missing: 40 });
  });

  it("keeps that order for Per demo, so one good demo is not the top store", () => {
    const list = stagePlaceList(STORES, { ...sampled, mode: "perDemo" });
    expect(list.rows.map((r) => [r.label, r.value, r.secondaryText])).toEqual([
      ["Whole Foods #104", 800, "40 per demo"],
      ["Sprouts #218", 300, "50 per demo"],
      ["Kroger #562", 90, "90 per demo"],
    ]);
  });

  it("counts every event with an approved recap, not only those with a sample count", () => {
    const list = stagePlaceList(STORES, { ...sampled, metric: "events" });
    expect(list.rows[0]).toMatchObject({ label: "Whole Foods #104", value: 22 });
  });

  it("says what the rows leave out", () => {
    const note = (metric: "sampled" | "events", approvedEvents: number) =>
      placeListNote({
        list: stagePlaceList(STORES, { ...sampled, metric }),
        metric,
        places: "stores",
        missingText: "with no store on the event",
        approvedEvents,
      });
    expect(note("sampled", 35)).toBe(
      "120 sampled at other stores. 40 sampled with no store on the event.",
    );
    expect(note("events", 36)).toBe(
      "4 events at other stores. 2 events with no store on the event. 1 event has no sample count and is not placed here.",
    );
  });

  it("shows the server's chain rows as they come, a store called Bar - Grill included", () => {
    const list = stagePlaceList(
      [row("Total Wine & More", 150, 3, 4), row("Bar - Grill", 20, 1), row("", 5, 1, 1, "missing")],
      sampled,
    );
    expect(list.rows.map((r) => [r.label, r.value])).toEqual([
      ["Total Wine & More", 150],
      ["Bar - Grill", 20],
    ]);
    expect(list.missing).toBe(5);
  });
});
