import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { PaceToGoalHeroView } from "@/components/insights/PaceToGoalHero";
import { ActivationBreakdownView } from "@/components/pages/dashboard-event/ActivationBreakdown";
import { photosByRecap } from "@/components/pages/client-dashboard/clientProofHelpers";
import { EmptySection } from "@/shared/EmptySection";
import { pickFieldPhoto } from "@/utils/fieldPhoto";

const read = (path: string) => readFileSync(join(process.cwd(), "src", path), "utf8");

describe("one look for every section on the dashboard and client Home", () => {
  it("gives every section title on both views the same class", () => {
    const own = /<h[1-6]\b(?![^>]*spark-section-(?:title|subtitle))[^>]*>/g;
    for (const path of [
      "components/dashboard/AdminWorkQueue.tsx",
      "components/dashboard/TodayAttentionPanels.tsx",
      "components/dashboard/DemoCompletionCard.tsx",
      "components/dashboard/ClockSummaryCard.tsx",
      "components/pages/client-dashboard/SparkClientDashboard.tsx",
      "components/pages/client-dashboard/ClientFieldProofStrip.tsx",
      "components/charts/ProgramPerformanceStage.tsx",
      "components/charts/StageRankedLists.tsx",
      "components/charts/FeedbackThemes.tsx",
      "components/charts/CommentInsights.tsx",
      "components/charts/MentionTrends.tsx",
      "components/charts/OnShelfSummary.tsx",
      "components/explain/MonthHighlight.tsx",
      "components/insights/PaceToGoalHero.tsx",
      "components/ai/GeoHeatmapView.tsx",
      "components/ai/TenantInsightsPanel.tsx",
      "components/ai/TenantKpiCharts.tsx",
      "components/ai/TenantKpiComparison.tsx",
      "components/ai/WeeklySummaryCard.tsx",
      "components/pages/dashboard-event/ActivationBreakdown.tsx",
      "components/pages/dashboard-event/MetroBreakdownCard.tsx",
      "components/pages/dashboard-event/ProgramTimeline.tsx",
      "components/pages/dashboard-event/StaffResults.tsx",
      "components/pages/dashboard-event/WeekAheadPanel.tsx",
      "components/pages/dashboard-event/WhatToDoNext.tsx",
      "components/pages/reports/CohortAndRepeatSection.tsx",
      "components/pages/reports/ProgramBriefCard.tsx",
      "components/pages/reports/ProgramInsightsPanels.tsx",
      "components/pages/reports/RecapFieldTotalsSection.tsx",
      "components/pages/reports/VoiceIntelligencePanel.tsx",
    ]) {
      expect(read(path).match(own) ?? [], path).toEqual([]);
    }
  });

  it("writes labels in sentence case", () => {
    const insights = read("components/ai/TenantInsightsPanel.tsx");
    expect(insights).not.toContain("toUpperCase");
    expect(insights).not.toContain("uppercase");
    expect(insights).not.toContain("borderRadius");
    expect(read("components/pages/dashboard-event/WhatToDoNext.tsx")).not.toContain("uppercase");
    expect(read("components/pages/reports/VoiceIntelligencePanel.tsx")).not.toContain("uppercase");
  });

  it("says a section has nothing in one line, with no card and its controls kept", () => {
    const html = renderToStaticMarkup(
      <EmptySection title="Program KPIs" controls={<select aria-label="Year" />}>
        No activity yet.
      </EmptySection>,
    );
    expect(html).toContain("Program KPIs");
    expect(html).toContain("No activity yet.");
    expect(html).toContain("<select");
    expect(html).not.toContain("spark-card");
  });
});

describe("orange only where someone must act", () => {
  it("marks a program behind its goal once", () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <PaceToGoalHeroView
          year={2026}
          label="Consumers sampled"
          current={2000}
          target={10000}
          paceStatus="behind"
          expectedPacePct={90}
        />
      </MemoryRouter>,
    );
    expect(html).toContain("Behind");
    const coloured = html.match(/style="[^"]*(?:spark-orange|spark-flag-ink)[^"]*"/g) ?? [];
    expect(coloured).toHaveLength(1);
  });

  it("asks for a goal in one line when none is set, and invents no gap", () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <PaceToGoalHeroView
          year={2026}
          label="Consumers sampled"
          current={6120}
          target={0}
          onEditTarget={() => {}}
        />
      </MemoryRouter>,
    );
    expect(html).toContain("No goal is set for 2026. Consumers sampled so far: 6,120.");
    expect(html).toContain("Set a target");
    expect(html).not.toContain("spark-card");
    expect(html).not.toContain("Weekly need");
  });

  it("does not colour an activation type as if it were a task", () => {
    const html = renderToStaticMarkup(
      <ActivationBreakdownView
        rangeLabel="30d"
        buckets={[
          { key: "retail", label: "Retail", count: 3 },
          { key: "onprem", label: "On-premise", count: 1 },
        ]}
      />,
    );
    expect(html).not.toContain("spark-orange");
  });
});

describe("one answer about photos", () => {
  const photo = (recapUuid: string, url: string, over = {}) => ({
    url,
    category: "Sampling",
    recapUuid,
    store: "Whole Foods #104",
    state: "TX",
    eventDate: "2026-12-10",
    leadLast: false,
    ...over,
  });

  it("gathers the gallery by recap, newest first, and picks a photo from each", () => {
    const recaps = photosByRecap([
      photo("a", "https://x.test/a1.jpg", { leadLast: true }),
      photo("b", "https://x.test/b1.jpg", { store: "Sprouts #218", state: "CO" }),
      photo("a", "https://x.test/a2.jpg"),
    ]);
    expect(recaps.map((r) => [r.uuid, r.store, r.state, r.files.length])).toEqual([
      ["a", "Whole Foods #104", "TX", 2],
      ["b", "Sprouts #218", "CO", 1],
    ]);
    expect(pickFieldPhoto(recaps[0].files)).toBe("https://x.test/a2.jpg");
    expect(photosByRecap([])).toEqual([]);
  });

  it("asks the same question in both photo sections", () => {
    for (const path of [
      "components/pages/client-dashboard/ClientFieldProofStrip.tsx",
      "components/pages/reports/SparkReports.tsx",
    ]) {
      const src = read(path);
      const at = src.indexOf("    TenantPhotoGalleryQuery,\n");
      expect(at, path).toBeGreaterThan(0);
      const asked = src.slice(at, src.indexOf("}", at));
      expect(asked).toContain("first: FIELD_PHOTO_PAGE");
      expect(asked).toContain("picksOnly: false");
      expect(asked).toMatch(/\.\.\.territory(Args)?/);
    }
  });
});
