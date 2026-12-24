import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import CampaignPhotoHighlights from "@/reports/CampaignPhotoHighlights";
import {
  computeRebateFunnelBenchmarks,
  filterRebateRows,
  rebateRowApprovalPct,
} from "@/components/pages/reports/clientRebatesHelpers";

const ROOT = resolve(__dirname, "..");
const read = (rel: string) => readFileSync(resolve(ROOT, rel), "utf8");

function collectProductionSourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) {
      if (entry === "__generated__" || entry === "auth") continue;
      out.push(...collectProductionSourceFiles(full));
    } else if (
      (entry.endsWith(".ts") || entry.endsWith(".tsx")) &&
      !entry.includes(".test.") &&
      !entry.startsWith("whatsNew")
    ) {
      out.push(full);
    }
  }
  return out;
}

describe("Anti-AI Design & Client/Buyer UX Upgrades", () => {
  it("1. Self-hosts valid WOFF2 Geist and Newsreader fonts with Geist as the one family for headings and words", () => {
    for (const fontFile of [
      "public/fonts/geist-latin-wght-normal.woff2",
      "public/fonts/newsreader-latin-wght-normal.woff2",
      "public/fonts/newsreader-latin-wght-italic.woff2",
    ]) {
      const bytes = readFileSync(resolve(ROOT, fontFile));
      expect(bytes.length, `${fontFile} should be non-empty`).toBeGreaterThan(
        10_000,
      );
      expect(bytes.subarray(0, 4).toString("ascii")).toBe("wOF2");
    }

    const fontsCss = read("public/fonts/fonts.css");
    expect(fontsCss).toContain("font-family: 'Space Grotesk Fallback'");
    expect(fontsCss).toContain("size-adjust: 109.69%");
    expect(fontsCss).toContain("font-family: 'JetBrains Mono Fallback'");
    expect(fontsCss).toContain("size-adjust: 99.98%");
    expect(fontsCss).toContain("font-family: 'Geist'");
    expect(fontsCss).toContain("font-family: 'Newsreader'");
    expect(fontsCss).toContain("geist-latin-wght-normal.woff2");
    expect(fontsCss).toContain("newsreader-latin-wght-normal.woff2");
    expect(fontsCss).toContain("newsreader-latin-wght-italic.woff2");

    const indexCss = read("src/index.css");
    expect(indexCss).toContain("'Geist', 'Geist Fallback'");
    expect(indexCss).toContain("'Newsreader', 'Newsreader Fallback'");
    // One family for headings and words: Space Grotesk is no longer in the app's tokens.
    expect(indexCss).toContain("--font-display: var(--font-body)");
    expect(indexCss).not.toContain("Space Grotesk");
    expect(indexCss).toContain(".editorial-serif");
    expect(indexCss).toContain(".editorial-photo-frame");
    expect(indexCss).not.toContain("#f8f7f2");
  });

  it("2. Eliminates every remaining Sparkles icon and AI-Powered Insights label across non-test production files", () => {
    const prodFiles = collectProductionSourceFiles(resolve(ROOT, "src"));
    expect(prodFiles.length).toBeGreaterThan(100);

    const sparklesHits: string[] = [];
    const aiPoweredHits: string[] = [];
    for (const file of prodFiles) {
      const src = readFileSync(file, "utf8");
      if (/\bSparkles\b/.test(src)) sparklesHits.push(file);
      if (/AI-Powered/.test(src)) aiPoweredHits.push(file);
    }

    expect(sparklesHits).toEqual([]);
    expect(aiPoweredHits).toEqual([]);

    const aiInsights = read("src/components/ai-insights/AiInsightsSection.tsx");
    expect(aiInsights).toContain("Customer Feedback Synthesis");
    const retailDash = read(
      "src/components/pages/dashboard-retail/DashboardRetail.tsx",
    );
    expect(retailDash).toContain("Refresh Feedback Synthesis");
  });

  it("3. Upgrades Visual Studio to human art-direction labels, studio paper mat default, and lookbook plates", () => {
    const studio = read(
      "src/components/pages/brand-kit/BrandKitStudioPanel.tsx",
    );
    expect(studio).toContain("Specialty Grocer · Matte Charcoal");
    expect(studio).toContain("Limestone Studio · Daylight");
    expect(studio).toContain("Natural Grocer · Eye-Level Cold-Box");
    expect(studio).toContain("STUDIO_MAT_BG");
    expect(studio).toContain("showAlphaGrid");
    expect(studio).toContain("Alpha grid");
    expect(studio).toContain("Tasting Table Blueprint");
    expect(studio).toContain("Buyer Cover Plate (16:9)");
    expect(studio).toContain("Retail Fixture Schematic (16:9)");
    expect(studio).not.toContain("Fig. 01 ·");
    expect(studio).not.toContain("Fig. 02 ·");
    expect(studio).not.toContain("Fig. 03 ·");
    expect(studio).toContain("studio-packshot-compare-slider");
    expect(studio).toContain("studio-batch-polish-panel");
    expect(studio).toContain("studio-pitch-cover-card");
    expect(studio).toContain("studio-shelf-concept-card");
    expect(studio).toContain("download-brand-visual-pack-btn");

    const sandbox = read("src/public/sandbox/SandboxBrandPage.tsx");
    expect(sandbox).toContain("STUDIO_PAPER_MAT_BG");
    expect(sandbox).not.toContain("STUDIO_CHECKER_BG");
    expect(sandbox).toContain("Sample workspace");
    expect(sandbox).not.toContain("Live Demo · Sandbox");
  });

  it("4. Consolidates Client Home field signals into one 3-tab ClientFieldSignalsLedger", () => {
    const ledger = read(
      "src/components/pages/client-dashboard/ClientFieldSignalsLedger.tsx",
    );
    expect(ledger).toContain('data-testid="client-field-signals-ledger"');
    expect(ledger).toContain("Restock & OOS");
    expect(ledger).toContain("Reorder & Promo Leads");
    expect(ledger).toContain("Buyer Deck Activity");

    const dash = read(
      "src/components/pages/client-dashboard/SparkClientDashboard.tsx",
    );
    expect(dash).toContain('viewOnly ? "Open items" : "Needs your decision"');
    expect(dash).not.toContain("ClientRecommendedActionsWorkbench");
    const results = read(
      "src/components/pages/dashboard-event/ProgramDashboard.tsx",
    );
    expect(results).toContain('data-testid="client-home-plain-summary"');
    expect(results).not.toContain("ClientRecommendedActionsWorkbench");
    expect(results).toContain("<ClientProgramSnapshot");
  });

  it("5. Computes Client Rebates funnel & retail basket ROI benchmarks and wires inline store/SKU search", () => {
    const b = computeRebateFunnelBenchmarks({
      submitted: 100,
      validated: 84,
      paid: 63,
      rebatePaid: 315,
      receiptPurchaseTotal: 1512,
    });
    expect(b.submittedToVerifiedPct).toBe(84);
    expect(b.verifiedToPaidPct).toBe(75);
    expect(b.avgVerifiedBasket).toBeCloseTo(18, 2);
    expect(b.basketPerRebateDollar).toBeCloseTo(4.8, 2);

    const empty = computeRebateFunnelBenchmarks({
      submitted: 0,
      validated: 0,
      paid: 0,
      rebatePaid: 0,
      receiptPurchaseTotal: 0,
    });
    expect(empty).toEqual({
      submittedToVerifiedPct: null,
      verifiedToPaidPct: null,
      avgVerifiedBasket: null,
      basketPerRebateDollar: null,
    });

    expect(rebateRowApprovalPct(17, 20)).toBe(85);
    expect(rebateRowApprovalPct(0, 0)).toBeNull();

    const stores = [
      { storeName: "Erewhon Santa Monica" },
      { storeName: "Whole Foods Lamar" },
    ];
    expect(filterRebateRows(stores, "erew", (r) => r.storeName)).toEqual([
      { storeName: "Erewhon Santa Monica" },
    ]);
    expect(filterRebateRows(stores, "   ", (r) => r.storeName)).toHaveLength(2);

    const rebatesPage = read(
      "src/components/pages/reports/ClientRebatesPage.tsx",
    );
    expect(rebatesPage).toContain('data-testid="rebates-kpi-band"');
    expect(rebatesPage).toContain('data-testid="rebates-funnel-benchmark"');
    expect(rebatesPage).toContain('data-testid="rebates-table-search"');
    expect(rebatesPage).toContain("Retail Basket per $1 Rebate");
  });

  it("6. Applies editorial-serif and editorial-photo-frame across buyer leave-behinds without breaking guardrails", () => {
    const recap = read("src/public/recaps/PublicRecap.tsx");
    expect(recap).toContain("editorial-serif");
    expect(recap).toContain("editorial-photo-frame");
    expect(recap).toContain('aspectRatio: "3 / 4"');

    const pitch = read("src/public/pitch/PublicPitch.tsx");
    expect(pitch).toContain("editorial-serif");
    expect(pitch).toContain("editorial-photo-frame");
    expect(pitch).not.toContain("borderLeft");

    const reportView = read("src/reports/CampaignReportView.tsx");
    expect(reportView).toContain("editorial-serif");
    expect(reportView).not.toContain("borderLeft");

    const photoHtml = renderToStaticMarkup(
      <CampaignPhotoHighlights
        photos={[
          { url: "https://cdn.example.com/a.jpg", caption: "Front table" },
          { url: "https://cdn.example.com/b.jpg", caption: "Endcap" },
        ]}
      />,
    );
    expect(photoHtml).toContain("spark-photo-grid");

    const dossier = read("src/public/store/PublicStoreDossier.tsx");
    expect(dossier).toContain("editorial-serif");
    expect(dossier).toContain("editorial-photo-frame");
    expect(dossier).not.toContain("mailto:");
  });
});
