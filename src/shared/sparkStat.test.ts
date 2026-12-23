import { describe, expect, it } from "vitest";
import {
  aggregateRows,
  conversionBase,
  conversionSplitNote,
  padIndex,
  recapConversion,
  recapConversionChip,
  recapListKpis,
  sumConversionBases,
  attentionSnapshotKpis,
  todayGroundKpis,
  todayShowsGroundTiles,
} from "./sparkStat";

describe("sumConversionBases", () => {
  it("excludes Event activations from both sides of CONV", () => {
    expect(
      sumConversionBases([
        {
          requestType: "Retail Sampling",
          engagements: 100,
          productsSold: 20,
        },
        {
          requestType: "On-Premise Sampling",
          engagements: 50,
          productsSold: 10,
        },
        {
          requestType: "Event Activation",
          engagements: 10_000,
          productsSold: 5,
        },
      ]),
    ).toEqual({ engagements: 150, sold: 30, dryDemos: 0 });
  });

  it("uses consumers sampled as the base when a row has one", () => {
    expect(
      sumConversionBases([
        {
          requestType: "Torch THC-Retail Sampling",
          engagements: 300,
          consumersSampled: 80,
          productsSold: 20,
        },
        { requestType: "Retail Sampling", engagements: 50, productsSold: 5 },
      ]),
    ).toEqual({ engagements: 130, sold: 25, dryDemos: 0 });
  });

  it("uses people engaged for dry demos and consumers sampled for product retail", () => {
    const product = {
      requestType: "Torch THC-Retail Sampling",
      engagements: 40,
      consumersSampled: 18,
      productsSold: 4,
      isDryDemo: false,
      peopleEngaged: 40,
    };
    const dry = {
      ...product,
      consumersSampled: 0,
      isDryDemo: true,
      peopleEngaged: 22,
    };
    expect(conversionBase(product)).toBe(18);
    expect(conversionBase(dry)).toBe(22);
    expect(sumConversionBases([product, dry])).toEqual({
      engagements: 40,
      sold: 8,
      dryDemos: 1,
    });
  });

  it("leaves a dry demo with no people engaged out and ignores people engaged on product retail", () => {
    expect(
      sumConversionBases([
        {
          requestType: "Torch THC-Retail Sampling",
          engagements: 30,
          consumersSampled: 0,
          productsSold: 6,
          isDryDemo: true,
          peopleEngaged: 0,
        },
        {
          requestType: "Torch THC-Retail Sampling",
          engagements: 25,
          consumersSampled: 25,
          productsSold: 5,
          isDryDemo: true,
          peopleEngaged: null,
        },
        {
          requestType: "Torch THC-Retail Sampling",
          engagements: 40,
          consumersSampled: 18,
          productsSold: 4,
          isDryDemo: false,
          peopleEngaged: 40,
        },
        {
          requestType: "Event Activation",
          engagements: 0,
          productsSold: 9,
          isDryDemo: true,
          peopleEngaged: 40,
        },
      ]),
    ).toEqual({ engagements: 18, sold: 4, dryDemos: 0 });
  });

  it("ignores unclassified / null request types", () => {
    expect(
      sumConversionBases([
        { requestType: null, engagements: 80, productsSold: 8 },
        {
          requestType: "Demo Table",
          engagements: 40,
          productsSold: 4,
        },
      ]),
    ).toEqual({ engagements: 0, sold: 0, dryDemos: 0 });
  });
});

describe("recapListKpis", () => {
  it("notes dry demos inside CONV", () => {
    expect(
      recapListKpis({
        filteredTotal: 3,
        loaded: 3,
        total: 3,
        engagements: 80,
        sold: 16,
        conversionEngagements: 80,
        conversionSold: 16,
        conversionDryDemos: 1,
      }).find((k) => k.label === "Conv")?.hint,
    ).toBe("16 of 80, retail and on-premise · incl. 1 dry demo vs people engaged");
  });

  it("builds in-view / eng / sold / conv from loaded numbers", () => {
    expect(
      recapListKpis({
        filteredTotal: 12,
        loaded: 50,
        total: 80,
        engagements: 200,
        sold: 40,
        conversionEngagements: 200,
        conversionSold: 40,
      }),
    ).toEqual([
      { label: "In view", value: "12", hint: "50 loaded" },
      { label: "Engagements", value: "200" },
      { label: "Sold", value: "40" },
      {
        label: "Conv",
        value: "20%",
        hint: "40 of 200, retail and on-premise",
        tone: "lime",
      },
    ]);
  });

  it("computes CONV from retail/on-prem only while ENG/SOLD stay all-program", () => {
    const kpis = recapListKpis({
      filteredTotal: 43,
      loaded: 43,
      total: 43,
      // All programs (events inflate eng)
      engagements: 31_485,
      sold: 224,
      // Retail + on-prem only
      conversionEngagements: 1_000,
      conversionSold: 200,
    });
    expect(kpis.find((k) => k.label === "Engagements")?.value).toBe("31,485");
    expect(kpis.find((k) => k.label === "Sold")?.value).toBe("224");
    expect(kpis.find((k) => k.label === "Conv")).toEqual({
      label: "Conv",
      value: "20%",
      hint: "200 of 1,000, retail and on-premise",
      tone: "lime",
    });
  });

  it("never invents conv when retail/on-prem engagements are zero", () => {
    const conv = recapListKpis({
      filteredTotal: 3,
      loaded: 3,
      total: 3,
      engagements: 500,
      sold: 8,
      conversionEngagements: 0,
      conversionSold: 8,
    }).find((k) => k.label === "Conv");
    expect(conv).toEqual({
      label: "Conv",
      value: "—",
      hint: "Retail and on-premise",
      tone: "default",
    });
  });
});

describe("recap type on the list strip", () => {
  const base = {
    filteredTotal: 4,
    loaded: 4,
    total: 4,
    engagements: 400,
    sold: 30,
    conversionEngagements: 0,
    conversionSold: 0,
  };

  it("server recap type decides CONV, not the template name", () => {
    expect(
      sumConversionBases([
        {
          requestType: "Feel Free · Sampling Recap",
          recapType: "retail",
          engagements: 100,
          productsSold: 10,
        },
        {
          requestType: "Torch THC-Retail Sampling",
          recapType: "guerilla",
          engagements: 300,
          productsSold: 20,
        },
      ]),
    ).toEqual({ engagements: 100, sold: 10, dryDemos: 0 });
  });

  it.each(["event", "guerilla"] as const)(
    "%s shows Conv as n/a, keeps Engagements / Sold",
    (recapType) => {
      const kpis = recapListKpis({ ...base, recapType });
      expect(kpis.find((k) => k.label === "Conv")).toEqual({
        label: "Conv",
        value: "—",
        hint: "n/a · Retail and on-premise only",
        tone: "default",
      });
      expect(kpis.find((k) => k.label === "Engagements")?.value).toBe("400");
      expect(kpis.find((k) => k.label === "Sold")?.value).toBe("30");
    },
  );

  it("seeding never reads dropped cases as sampled or sold", () => {
    const kpis = recapListKpis({
      ...base,
      engagements: 0,
      sold: 0,
      recapType: "seeding",
    });
    expect(kpis.find((k) => k.label === "Engagements")).toMatchObject({
      value: "—",
      hint: "Drop-offs, not sampling",
    });
    expect(kpis.find((k) => k.label === "Sold")).toMatchObject({
      value: "—",
      hint: "Cases dropped aren't sales",
    });
    expect(kpis.find((k) => k.label === "Conv")?.value).toBe("—");
  });

  it("retail keeps the Retail + on-prem CONV", () => {
    const conv = recapListKpis({
      ...base,
      conversionEngagements: 200,
      conversionSold: 30,
      recapType: "retail",
    }).find((k) => k.label === "Conv");
    expect(conv).toMatchObject({ value: "15%", hint: "30 of 200, retail and on-premise" });
  });
});

describe("3rd-party recaps stay out of totals", () => {
  const rows = [
    { requestType: "Retail Sampling", engagements: 100, consumersSampled: 100, productsSold: 20 },
    {
      requestType: "Retail Sampling",
      engagements: 50,
      consumersSampled: 50,
      productsSold: 25,
      excludeFromAggregates: true,
    },
  ];

  it("aggregateRows drops flagged rows", () => {
    expect(aggregateRows(rows)).toHaveLength(1);
  });

  it("sumConversionBases skips flagged rows on both sides", () => {
    expect(sumConversionBases(rows)).toEqual({ engagements: 100, sold: 20, dryDemos: 0 });
  });

  it("recapListKpis notes the 3rd-party rows left out", () => {
    const kpis = recapListKpis({
      filteredTotal: 2,
      loaded: 2,
      total: 2,
      engagements: 100,
      sold: 20,
      conversionEngagements: 100,
      conversionSold: 20,
      notInTotals: 1,
    });
    expect(kpis.find((k) => k.label === "Engagements")?.hint).toBe("excl. 1 3rd-party");
    expect(kpis.find((k) => k.label === "Sold")?.hint).toBe("excl. 1 3rd-party");
    expect(kpis.find((k) => k.label === "Conv")?.hint).toBe("20 of 100, retail and on-premise · excl. 1 3rd-party");
  });
});


describe("attentionSnapshotKpis", () => {
  it("prioritizes approvals, recaps due, unread alerts, and upcoming while omitting raw tracker volume", () => {
    const tiles = attentionSnapshotKpis({
      approvals: 2,
      approvalsSlaBreach: 1,
      recapsDue: 3,
      upcoming: 12,
      alertsUnread: 4,
      tracker: 1068,
    });
    expect(tiles.map((t) => t.label)).toEqual([
      "Need your call",
      "Recaps due",
      "Unread alerts",
      "Upcoming · 14d",
    ]);
    expect(tiles.some((t) => t.label === "Active requests")).toBe(false);
  });

  it("can hide the Recaps due tile for gated tenants", () => {
    const tiles = attentionSnapshotKpis({
      approvals: 0,
      approvalsSlaBreach: 0,
      recapsDue: 32,
      upcoming: 0,
      alertsUnread: 0,
      tracker: 9,
      showMissingRecaps: false,
    });
    expect(tiles).toEqual([]);
  });

  it("oranges SLA / due details and keeps alerts & upcoming neutral", () => {
    const tiles = attentionSnapshotKpis({
      approvals: 2,
      approvalsSlaBreach: 1,
      recapsDue: 3,
      upcoming: 6,
      alertsUnread: 2,
      tracker: 1068,
    });
    expect(tiles[0]).toMatchObject({
      count: 2,
      tone: "orange",
      deltaAttention: true,
      to: "/approvals",
    });
    expect(tiles[1]).toMatchObject({
      count: 3,
      tone: "orange",
      delta: "Due",
      to: "/recaps/missing",
    });
    expect(tiles[2]).toMatchObject({
      label: "Unread alerts",
      count: 2,
      to: "/inbox?tab=activity",
    });
    expect(tiles[3]).toMatchObject({
      label: "Upcoming · 14d",
      count: 6,
      to: "/upcoming",
    });
  });
});

describe("todayGroundKpis", () => {
  it("names the three tiles and oranges only a real gap", () => {
    expect(todayGroundKpis({ events: 4, onClock: 2, notClockedIn: 1 })).toEqual([
      { label: "Events", value: "4", count: 4 },
      { label: "Checked in", value: "2", count: 2 },
      { label: "Not checked in yet", value: "1", count: 1, tone: "orange" },
    ]);
  });

  it("shows a plain zero when everyone due is in", () => {
    expect(todayGroundKpis({ events: 4, onClock: 3, notClockedIn: 0 })[2]).toEqual({
      label: "Not checked in yet",
      value: "0",
      count: 0,
      tone: "default",
    });
  });

  it("drops the tiles only when every count is zero", () => {
    expect(todayShowsGroundTiles({ events: 0, onClock: 0, notClockedIn: 0 })).toBe(false);
    expect(todayShowsGroundTiles({ events: 4, onClock: 0, notClockedIn: 0 })).toBe(true);
  });
});

describe("padIndex", () => {
  it("zero-pads Jump row numbers", () => {
    expect(padIndex(1)).toBe("01");
    expect(padIndex(12)).toBe("12");
  });
});

describe("conversionSplitNote", () => {
  it("is empty with no dry demos", () => {
    expect(conversionSplitNote({ sold: 10, engagements: 50 })).toBe("");
  });

  it("splits live sampled vs dry demos and flags unpaired", () => {
    expect(
      conversionSplitNote({
        sold: 16,
        engagements: 80,
        drySold: 6,
        dryEngagements: 30,
        dryRecaps: 1,
        unpairedDryRecaps: 2,
      }),
    ).toBe(
      " · live sampled 20% (10/50) · dry demos 20% (6/30 people engaged) · 2 dry demos with no people engaged left out",
    );
  });
});

describe("recapConversion", () => {
  const retail = {
    requestType: null,
    recapType: "retail" as const,
    engagements: 40,
    productsSold: 4,
  };

  it("dry demo is sold over people engaged even when consumers sampled is empty", () => {
    const dry = recapConversion({
      ...retail,
      consumersSampled: 0,
      isDryDemo: true,
      peopleEngaged: 22,
    });
    expect(dry).toMatchObject({
      applies: true,
      pct: 18,
      sold: 4,
      base: 22,
      baseNoun: "engaged",
      ok: false,
    });
    expect(
      recapConversionChip({
        ...retail,
        consumersSampled: null,
        isDryDemo: true,
        peopleEngaged: 22,
      }).label,
    ).toBe("Conv 18% · 4 sold / 22 engaged");
  });

  it("product retail ignores a higher people engaged count", () => {
    const conv = recapConversion({
      ...retail,
      consumersSampled: 18,
      isDryDemo: false,
      peopleEngaged: 40,
    });
    expect(conv).toMatchObject({
      applies: true,
      pct: 22,
      sold: 4,
      base: 18,
      baseNoun: "sampled",
      ok: true,
    });
    expect(
      recapConversionChip({
        ...retail,
        consumersSampled: 18,
        peopleEngaged: 40,
      }).label,
    ).toBe("Conv 22% · 4 sold / 18 sampled");
  });

  it("classifies 20% as ok and below 20% as a warning", () => {
    expect(
      recapConversionChip({ ...retail, consumersSampled: 20 }).status,
    ).toBe("pass");
    expect(
      recapConversionChip({ ...retail, consumersSampled: 22 }).status,
    ).toBe("flag");
    expect(recapConversionChip({ ...retail, consumersSampled: 22 }).label).toBe(
      "Conv 18% · 4 sold / 22 sampled",
    );
  });

  it("does not give event types a retail conversion", () => {
    expect(
      recapConversion({
        ...retail,
        recapType: "event",
        consumersSampled: 18,
      }),
    ).toEqual({
      applies: false,
      reason: "Conversion does not apply · retail and on-premise only",
    });
    expect(
      recapConversionChip({
        ...retail,
        recapType: "event",
        consumersSampled: 18,
      }).status,
    ).toBe("na");
  });

  it("does not invent a percent when people engaged is missing on a dry demo", () => {
    expect(
      recapConversion({
        ...retail,
        consumersSampled: 18,
        isDryDemo: true,
        peopleEngaged: 0,
      }),
    ).toEqual({
      applies: false,
      reason: "No conversion — people engaged is missing",
    });
    expect(
      recapConversion({
        ...retail,
        consumersSampled: 18,
        isDryDemo: true,
        peopleEngaged: null,
      }),
    ).toEqual({
      applies: false,
      reason: "No conversion — people engaged is missing",
    });
  });
});
