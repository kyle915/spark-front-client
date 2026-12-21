import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  computeSnapshotHorizon,
  formatPriorCount,
  formatPriorRate,
  horizonComparisonShortLabel,
  lookaheadDaysForHorizon,
  retailerBarFillPct,
  SNAPSHOT_HORIZON_OPTIONS,
} from "./clientSnapshotHelpers";
import { splitDeltaLabel } from "@/motion/sparklineMath";
import {
  buildClientProofQuickPeekItem,
  loadLocalPinnedUrls,
  saveLocalPinnedUrls,
} from "./clientProofHelpers";
import {
  buildWeeklySummaryAskPrompt,
  formatWeeklySummaryForShare,
  mergeSummaryArchive,
} from "@/components/ai/weeklySummaryShare";

const here = dirname(fileURLToPath(import.meta.url));
const SRC_ROOT = join(here, "../../..");

describe("Brand Client Dashboard Upgrades", () => {
  it("computes 30d, 90d, and YTD horizons with equal-length prior comparison windows", () => {
    expect(SNAPSHOT_HORIZON_OPTIONS.map((o) => o.key)).toEqual([
      "30d",
      "90d",
      "ytd",
    ]);

    const ref = new Date(2026, 10, 28); // Nov 28, 2026
    const w30 = computeSnapshotHorizon("30d", ref);
    expect(w30.heading).toBe("Last 30 days");
    expect(w30.startDate).toBe("2026-10-30");
    expect(w30.endDate).toBe("2026-11-28");
    expect(w30.spanDays).toBe(30);
    expect(w30.priorLabel).toBe("prior 30d");

    const w90 = computeSnapshotHorizon("90d", ref);
    expect(w90.heading).toBe("Last 90 days");
    expect(w90.startDate).toBe("2026-08-31");
    expect(w90.endDate).toBe("2026-11-28");
    expect(w90.spanDays).toBe(90);
    expect(w90.priorLabel).toBe("prior 90d");

    const wYtd = computeSnapshotHorizon("ytd", ref);
    expect(wYtd.heading).toBe("Year to date");
    expect(wYtd.startDate).toBe("2026-01-01");
    expect(wYtd.endDate).toBe("2026-11-28");
    expect(wYtd.priorEnd).toBe("2025-12-31");
    expect(w30.priorRangeDisplay.length).toBeGreaterThan(0);

    // Delta badges split figure from comparison context so pills never truncate "vs pri..."
    expect(splitDeltaLabel("+489% vs prior 30d")).toEqual({
      figure: "+489%",
      context: "vs prior 30d",
    });
    expect(splitDeltaLabel("-40.8 pts vs prior 30d")).toEqual({
      figure: "-40.8 pts",
      context: "vs prior 30d",
    });
    expect(formatPriorCount(1814)).toBe("prior 1,814");
    expect(formatPriorRate(23.34)).toBe("prior 23.3%");
  });

  it("persists local deck pins and builds RecapQuickPeekItem payloads for ClientFieldProofStrip", () => {
    const mem = new Map<string, string>();
    const storage = {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => {
        mem.set(k, v);
      },
    };

    expect(loadLocalPinnedUrls("42", storage).size).toBe(0);
    saveLocalPinnedUrls(
      "42",
      new Set(["https://img.example/a.jpg", "https://img.example/b.jpg"]),
      storage,
    );
    const loaded = loadLocalPinnedUrls("42", storage);
    expect(loaded.has("https://img.example/a.jpg")).toBe(true);
    expect(loaded.size).toBe(2);

    const peek = buildClientProofQuickPeekItem(
      {
        recapId: "CustomRecapNode:12",
        uuid: "uuid-12",
        url: "https://img.example/a.jpg",
        retailerName: "H-E-B Mueller",
        stateCode: "TX",
        rawDate: "2026-11-21",
        fileCount: 3,
      },
      {
        totalEngagements: 120,
        consumersSampled: 95,
        soldUnits: 34,
        customRecapFilesCount: 4,
        shareToken: "tok_abc",
      },
    );

    expect(peek).toMatchObject({
      kind: "custom",
      uuid: "uuid-12",
      retailerName: "H-E-B Mueller",
      stateCode: "TX",
      engagements: 120,
      consumersSampled: 95,
      productsSold: 34,
      fileCount: 4,
      shareToken: "tok_abc",
    });
  });

  it("formats Slack/email WeeklySummaryCard updates, Ask Spark prompts, and reviewed-only archive lists", () => {
    const share = formatWeeklySummaryForShare({
      brandName: "Liquid Death",
      weekStart: "2026-11-16",
      weekEnd: "2026-11-22",
      text: "Ran 14 events across Texas.\n\nShoppers loved Severed Lime.",
    });
    expect(share).toContain(
      "Weekly Field Update — Liquid Death (Nov 16 to 22, 2026)",
    );
    expect(share).toContain("Ran 14 events across Texas.");
    expect(share).toContain("Shoppers loved Severed Lime.");
    expect(share).toContain("Compiled from approved recaps on Spark");

    const prompt = buildWeeklySummaryAskPrompt({
      weekStart: "2026-11-16",
      weekEnd: "2026-11-22",
    });
    expect(prompt).toContain("Nov 16 to 22, 2026");
    expect(prompt).toContain("2026-11-16 to 2026-11-22");

    const archive = mergeSummaryArchive(
      {
        weekStart: "2026-11-23",
        weekEnd: "2026-11-29",
        text: "Draft week",
        isDraft: true,
      },
      [
        {
          weekStart: "2026-11-09",
          weekEnd: "2026-11-15",
          text: "Older week",
          isDraft: false,
        },
        {
          weekStart: "2026-11-16",
          weekEnd: "2026-11-22",
          text: "Recent week",
          isDraft: false,
        },
      ],
      true,
    );

    // Client archive excludes drafts and sorts newest-first.
    expect(archive.map((a) => a.weekStart)).toEqual([
      "2026-11-16",
      "2026-11-09",
    ]);
  });

  it("wires LeafTabs + Units Sold + Launch card in ClientProgramSnapshot, Lightbox/LikeBurst/QuickPeek in ClientFieldProofStrip, and Copy/Stepper/Ask in WeeklySummaryCard", () => {
    const snapSrc = readFileSync(
      join(
        SRC_ROOT,
        "components/pages/client-dashboard/ClientProgramSnapshot.tsx",
      ),
      "utf8",
    );
    expect(snapSrc).toContain("LeafTabs");
    expect(snapSrc).toContain("TenantConversionKpisQuery");
    expect(snapSrc).toContain("Units sold");
    expect(snapSrc).toContain("Conversion");
    expect(snapSrc).toContain("KpiDeltaBadge");
    expect(snapSrc).toContain("Launch in progress");

    const proofSrc = readFileSync(
      join(
        SRC_ROOT,
        "components/pages/client-dashboard/ClientFieldProofStrip.tsx",
      ),
      "utf8",
    );
    expect(proofSrc).toContain("PhotoLightbox");
    expect(proofSrc).toContain("LikeBurst");
    expect(proofSrc).toContain("RecapQuickPeekSheet");
    expect(proofSrc).toContain("Quick peek");

    const summarySrc = readFileSync(
      join(SRC_ROOT, "components/ai/WeeklySummaryCard.tsx"),
      "utf8",
    );
    expect(summarySrc).toContain("CopyMorphButton");
    expect(summarySrc).toContain("Copy update");
    expect(summarySrc).toContain("Previous week summary");
    expect(summarySrc).toContain("Ask Spark follow-up");
    expect(summarySrc).toContain("dispatchOpenAskSpark");
  });

  it("unifies Client Home horizon switcher, flattens KPI strip, pairs WeekAhead with Seline retailer bars, and moves FieldProof controls to always-visible footers", () => {
    expect(lookaheadDaysForHorizon("30d")).toBe(30);
    expect(lookaheadDaysForHorizon("90d")).toBe(90);
    expect(lookaheadDaysForHorizon("ytd")).toBe(90);

    expect(horizonComparisonShortLabel("30d")).toBe("vs prior 30d");
    expect(horizonComparisonShortLabel("90d")).toBe("vs prior 90d");
    expect(horizonComparisonShortLabel("ytd")).toBe("vs prior YTD");

    expect(retailerBarFillPct(10, 10)).toBe(100);
    expect(retailerBarFillPct(5, 10)).toBe(50);
    expect(retailerBarFillPct(1, 50)).toBe(8);
    expect(retailerBarFillPct(0, 10)).toBe(0);
    expect(retailerBarFillPct(5, 0)).toBe(0);

    const dashSrc = readFileSync(
      join(
        SRC_ROOT,
        "components/pages/client-dashboard/SparkClientDashboard.tsx",
      ),
      "utf8",
    );
    expect(dashSrc).toContain('aria-label="Overview date horizon"');
    expect(dashSrc).toContain("horizonComparisonShortLabel(horizon)");
    expect(dashSrc).toContain("horizon={horizon}");
    expect(dashSrc).toContain("startDate={horizonWindow.startDate}");
    expect(dashSrc).toContain("endDate={horizonWindow.endDate}");
    expect(dashSrc).not.toContain('aria-label="Schedule horizon"');
    expect(dashSrc).toContain("lg:grid-cols-2");
    expect(dashSrc).toContain("retailerBarFillPct(row.count, maxRetailerCount)");
    expect(dashSrc).toContain('background: "var(--spark-surface-2)"');

    const snapSrc = readFileSync(
      join(
        SRC_ROOT,
        "components/pages/client-dashboard/ClientProgramSnapshot.tsx",
      ),
      "utf8",
    );
    expect(snapSrc).toContain("horizon?: ClientSnapshotHorizon");
    expect(snapSrc).toContain("!isControlled");
    const dlBlock = snapSrc.slice(snapSrc.indexOf("<dl"), snapSrc.indexOf("</dl>"));
    expect(dlBlock).toContain("lg:grid-cols-5");
    expect(dlBlock).toContain("var(--spark-hairline");
    expect(dlBlock).not.toContain("var(--spark-surface-2)");

    const proofSrc = readFileSync(
      join(
        SRC_ROOT,
        "components/pages/client-dashboard/ClientFieldProofStrip.tsx",
      ),
      "utf8",
    );
    expect(proofSrc).toContain("group-hover:opacity-100 group-focus-within:opacity-100");
    expect(proofSrc).not.toContain(
      "Click to enlarge · Quick peek or pin to Buyer Deck",
    );
    expect(proofSrc).not.toContain("end.getDate() - 90");
    expect(proofSrc).toContain("startDate?: string");
    expect(proofSrc).toContain("endDate?: string");
    expect(proofSrc).toContain('variant="compact"');
    expect(proofSrc).toContain(
      "aria-label={`Quick peek recap from ${frame.storeLabel}`}",
    );
    expect(proofSrc).not.toContain("cursor-zoom-in");
  });
});
