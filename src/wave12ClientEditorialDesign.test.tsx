import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("react-relay/hooks", () => ({
  useLazyLoadQuery: vi.fn(),
  useMutation: () => [vi.fn(), false],
}));

import { RecapPhotoReusePanel } from "@/recap/RecapPhotoReusePanel";
import { RecapAiQaCard } from "@/recap/RecapAiQaCard";

const ROOT = resolve(__dirname, "..");
const read = (rel: string) => readFileSync(resolve(ROOT, rel), "utf8");

describe("Wave 12 — Track 2 Client-Facing Editorial Polish & Visual Hierarchy", () => {
  it("1. PublicRecap consolidates 7-button header wall into 1 primary + 1 secondary + More menu and uses 4:3 thumbnails", () => {
    const src = read("src/public/recaps/PublicRecap.tsx");
    const menuSrc = read("src/public/shared/PublicExportMenu.tsx");
    expect(src).toContain('triggerAriaLabel="More options"');
    expect(src).toContain('menuAriaLabel="Recap actions"');
    expect(menuSrc).toContain("aria-label={triggerAriaLabel}");
    expect(menuSrc).toContain("aria-label={menuAriaLabel}");
    expect(src).toContain("MoreHorizontal");
    expect(src).toContain("Download PDF");
    expect(src).toContain("Book Repeat Demo");
    expect(src).toContain("Copy Recap Brief");
    expect(src).toContain("Export CSV");
    expect(src).toContain("Photos (.zip)");
    expect(src).toContain("Print 1-Pager");
    expect(src).toContain("aspect-[4/3]");
    expect(src).not.toContain("h-32 md:h-36");
  });

  it("2. SparkRecapView & RecapCustomView strip raw Unicode glyphs, unify spark-title h1, remove duplicate status chips, and style checkboxes + tabular counts", () => {
    const legacy = read("src/recap/SparkRecapView.tsx");
    const custom = read("src/recap/RecapCustomView.tsx");

    for (const [name, src] of [
      ["SparkRecapView.tsx", legacy],
      ["RecapCustomView.tsx", custom],
    ] as const) {
      expect(src, `${name} should drop raw Unicode UI glyphs`).not.toMatch(
        /[⬇↗⇄✎✓✕◉★◍]/u,
      );
      expect(src, `${name} should use Spark app title font on h1`).toContain(
        "spark-title text-2xl sm:text-[1.85rem] font-semibold",
      );
      expect(src, `${name} should not use editorial-serif on h1`).not.toContain(
        "editorial-serif",
      );
      expect(src, `${name} must not mount RecapReviewerSummary`).not.toContain(
        "RecapReviewerSummary",
      );
    }

    // SparkRecapView header consolidated into primary + secondary + More menu & redundant pill removed
    expect(legacy).toContain('aria-label="More recap actions"');
    expect(legacy).toContain("MoreHorizontal");
    expect(legacy).not.toContain("<StatusMorph");

    // RecapCustomView: 5 staff QA panels live in collapsible Staff Review BEFORE <RecapDocument>
    const staffReviewIdx = custom.indexOf('data-testid="recap-staff-review-toggle"');
    const docIdx = custom.indexOf('<RecapDocument status={recap.approved ? "APPROVED" : "DRAFT"}>');
    expect(staffReviewIdx).toBeGreaterThan(0);
    expect(docIdx).toBeGreaterThan(staffReviewIdx);
    const staffSection = custom.slice(staffReviewIdx, docIdx);
    for (const panel of [
      "<RecapQualityPanel",
      "<RecapPhotoReusePanel",
      "<RecapAiQaCard",
      "<RecapBestPhotosPanel",
      "<RecapShelfPanel",
    ]) {
      expect(staffSection, `${panel} should live inside Staff Review above RecapDocument`).toContain(
        panel,
      );
      expect(
        custom.slice(docIdx),
        `${panel} should not be rendered inside white RecapDocument paper`,
      ).not.toContain(panel);
    }

    // Duplicate title-card status chip removed from inside RecapDocument paper
    const titleCardSlice = custom.slice(
      docIdx,
      custom.indexOf("<RecapDetailChrome>", docIdx),
    );
    expect(titleCardSlice).not.toContain("<StatusMorph");

    // Tabular numbers + styled checkboxes
    expect(custom).toContain('className="text-xl font-bold tab-num"');
    expect(custom).toContain('className="font-bold tab-num"');
    expect(custom).toContain('className="checkbox checkbox-xs"');
    expect(custom).toContain('accentColor: "var(--spark-orange)"');
  });

  it("3. RecapPhotoReusePanel uses Spark tokens & 12px radius, and RecapAiQaCard flattens nested boxes into hairline sections", () => {
    const reuseSrc = read("src/recap/RecapPhotoReusePanel.tsx");
    expect(reuseSrc).toContain("borderRadius: 12");
    expect(reuseSrc).not.toContain("borderRadius: 18");
    expect(reuseSrc).toContain("var(--spark-surface)");
    expect(reuseSrc).toContain("var(--spark-text)");
    expect(reuseSrc).toContain("var(--spark-muted)");
    expect(reuseSrc).not.toContain("#1c1917");
    expect(reuseSrc).not.toContain("#5c6154");
    expect(reuseSrc).not.toContain('"#fff"');

    const reuseHtml = renderToStaticMarkup(
      <RecapPhotoReusePanel recapId="UmVjYXA6MQ==" isCustom />,
    );
    expect(reuseHtml).toContain("Photo reuse");
    expect(reuseHtml).toContain("Check photos");
    expect(reuseHtml).toContain("border-radius:12px");

    const aiQaSrc = read("src/recap/RecapAiQaCard.tsx");
    expect(aiQaSrc).not.toContain('className="rounded-lg p-2.5');
    expect(aiQaSrc).toContain("border-t pt-2.5");

    const aiQaHtml = renderToStaticMarkup(
      <RecapAiQaCard
        recapId="Q3VzdG9tUmVjYXA6MQ=="
        isCustom
        preloadedReady
        preloadedSummary={{
          whatHappened: "Strong tasting turnout at Sprouts.",
          followUpQuestion: "Did the cooler endcap stay stocked through close?",
          cached: true,
          source: "model",
          looksOff: [],
          visualQaNotes: ["Clear shelf shot with 6 facings visible."],
        }}
      />,
    );
    expect(aiQaHtml).toContain("Strong tasting turnout at Sprouts.");
    expect(aiQaHtml).toContain("VISUAL QA ACROSS PHOTOS");
    expect(aiQaHtml).toContain("Suggested BA follow-up:");
    expect(aiQaHtml).toContain("border-t pt-2.5");
  });

  it("4. PublicPitch removes readout double-bezel, aligns Download .pptx button shape, and uses hairline divide-y top-door rows", () => {
    const src = read("src/public/pitch/PublicPitch.tsx");

    // Download .pptx button uses rounded-lg without nested rounded-full icon badge
    const pptxBtnIdx = src.indexOf("onClick={() => void handleDownloadPptx()}");
    expect(pptxBtnIdx).toBeGreaterThan(0);
    const pptxBtnSlice = src.slice(pptxBtnIdx, pptxBtnIdx + 650);
    expect(pptxBtnSlice).toContain("rounded-lg");
    expect(pptxBtnSlice).toContain("active:scale-[0.98]");
    expect(pptxBtnSlice).not.toContain("w-6 h-6 rounded-full");

    // Readout article sits directly in clean single-border rounded-xl sheet (no double-bezel wrapper)
    const readoutArticleIdx = src.indexOf('aria-label="Retail Buyer Proof Readout"');
    expect(readoutArticleIdx).toBeGreaterThan(0);
    const readoutSlice = src.slice(readoutArticleIdx - 220, readoutArticleIdx + 300);
    expect(readoutSlice).toContain('viewMode === "readout"');
    expect(readoutSlice).toContain("rounded-xl overflow-hidden");
    expect(readoutSlice).not.toContain("rounded-[1.5rem] p-1.5");

    // Top-door rows use hairline divide-y instead of boxed #fafaf6 cards
    const doorsIdx = src.indexOf("filteredSortedDoors.slice(0, 5)");
    const doorsSlice = src.slice(doorsIdx - 520, doorsIdx + 500);
    expect(doorsSlice).toContain("divide-y");
    expect(doorsSlice).not.toContain("#fafaf6");
  });

  it("5. Client Home eliminates duplicate KPI wall above ProgramPerformanceStage while keeping standalone ClientProgramSnapshot intact", () => {
    const dash = read(
      "src/components/pages/client-dashboard/SparkClientDashboard.tsx",
    );
    expect(dash).toContain("hideDuplicateKpis");

    const snap = read(
      "src/components/pages/client-dashboard/ClientProgramSnapshot.tsx",
    );
    expect(snap).toContain("hideDuplicateKpis?: boolean");
    expect(snap).toContain("hideDuplicateKpis = false");
    expect(snap).toContain('data-testid="client-snapshot-calm-brief"');
    // Standalone <dl> grid remains preserved when hideDuplicateKpis is false
    expect(snap).toContain("lg:grid-cols-5");
  });

  it("6. SparkReports unifies single sticky bar, compact Overlay popover, .spark-hub-tabs sub-tabs, and ConsumerCharts uses seriesColor(0) instead of warning-orange", () => {
    const reports = read("src/components/pages/reports/SparkReports.tsx");

    // Single slim sticky bar with segmented <LeafTabs> for Focus Lens (no -mb-[7px] double underline tabs)
    const toolbarIdx = reports.indexOf("spark-insights-range");
    const kpisIdx = reports.indexOf('id="report-kpis"');
    const toolbarSlice = reports.slice(toolbarIdx, kpisIdx);
    expect(toolbarSlice).toContain("<LeafTabs");
    expect(toolbarSlice).toContain('ariaLabel="Report focus lens"');
    expect(toolbarSlice).not.toContain("-mb-[7px]");

    // #report-kpis uses <LeafTabs> metric selector + compact Overlay popover (no orange + Overlay: chip wall)
    const briefIdx = reports.indexOf("<ProgramBriefCard");
    const kpisSlice = reports.slice(kpisIdx, briefIdx);
    expect(kpisSlice).toContain("<LeafTabs");
    expect(kpisSlice).toContain('ariaLabel="Primary weekly chart metric"');
    expect(kpisSlice).toContain('aria-label="Secondary overlay metric"');
    expect(kpisSlice).toContain('aria-label="Overlay metric options"');
    expect(kpisSlice).not.toContain("+ Overlay:");
    expect(kpisSlice).not.toContain("rgba(239, 90, 42, 0.14)");

    // Breakdown sub-tabs standardized on .spark-hub-tabs with zero -mb-[11px] hacks
    expect(reports).not.toContain("-mb-[11px]");
    const velocityIdx = reports.indexOf('id="report-velocity"');
    const velocitySlice = reports.slice(velocityIdx, velocityIdx + 3600);
    expect(velocitySlice).toContain('className="spark-hub-tabs"');
    expect(velocitySlice).toContain("spark-hub-tab");

    // ConsumerCharts secondary overlay uses calm seriesColor(0) instead of warning-orange #ef5a2a
    const charts = read("src/components/charts/ConsumerCharts.tsx");
    expect(charts).toContain("seriesColor(0)");
    expect(charts).not.toContain("#ef5a2a");
    expect(charts).not.toContain("rgba(239, 90, 42");
  });
});
