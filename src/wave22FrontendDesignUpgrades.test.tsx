import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const readSrc = (rel: string) => readFileSync(resolve(__dirname, rel), "utf8");

describe("Wave 22 — All 8 Front-End Design System & Visual Craft Upgrades", () => {
  it("1. rolls .spark-scale globally across Layout, seals neutral selection/delta tokens, and fixes TenantPicker active highlight", () => {
    const layoutSrc = readSrc("layout/Layout.tsx");
    expect(layoutSrc).toContain("spark-main-scroll spark-scale");

    const css = readSrc("index.css");
    expect(css).toContain("--spark-selected-row: rgba(242, 243, 238, 0.08)");
    expect(css).toContain("--spark-selected-row: rgba(20, 22, 15, 0.06)");
    expect(css).toContain(".spark-subbar-sticky");
    expect(css).toMatch(/@media \(min-width: 1280px\)[\s\S]*\.spark-dash/);

    const pickerSrc = readSrc("layout/TenantPicker.tsx");
    expect(pickerSrc).toContain("var(--spark-selected-bg");
    expect(pickerSrc).not.toContain("var(--spark-selection-bg");

    const deltaSrc = readSrc("motion/StudioKpiCard.tsx");
    expect(deltaSrc).not.toContain("rgba(239, 90, 42, 0.12)");
  });

  it("2. compacts Account Map StoreRow to ~76px with preserved Store details accessibility and demotes Field Signals CTAs", () => {
    const mapSrc = readSrc("components/pages/map/SparkAccountMap.tsx");
    expect(mapSrc).toContain("ESTIMATED_RAIL_ROW_HEIGHT = 76");
    expect(mapSrc).toContain('aria-label="Store details"');
    expect(mapSrc).not.toContain("checkbox checkbox-xs");

    const signalsSrc = readSrc("components/pages/map/StoreSignalsCard.tsx");
    expect(signalsSrc).not.toContain("bg-[var(--spark-lime)]");
    expect(signalsSrc).toContain("<ul");
  });

  it("3. seals .recap-doc light-paper contrast tokens, upgrades recap galleries to editorial contact sheets, and streamlines Photo Wall", () => {
    const css = readSrc("index.css");
    const recapStart = css.indexOf(".recap-doc {");
    const recapBlock = css.slice(recapStart, css.indexOf("}", recapStart));
    expect(recapBlock).toContain("--spark-ok-ink: #2b4c08");
    expect(recapBlock).toContain("--spark-text-secondary: #454a3e");
    expect(recapBlock).toContain("--spark-bg-rgb: 248, 247, 242");

    const customRecapSrc = readSrc("recap/RecapCustomView.tsx");
    expect(customRecapSrc).toContain("aspect-[4/3]");
    expect(customRecapSrc).not.toContain("file(s) across");

    const lightboxSrc = readSrc("shared/PhotoLightbox.tsx");
    expect(lightboxSrc).toContain("ChevronLeft");
    expect(lightboxSrc).toContain("ChevronRight");

    const photoSrc = readSrc("components/pages/photos/SparkPhotoGallery.tsx");
    expect(photoSrc).toContain("opacity-0 group-hover:opacity-100");
  });

  it("4. aligns FusedKpiHeaderBand numerals, gates canvas Benchmark overlays, and locks Chart.js typography & bar focus", () => {
    const bandSrc = readSrc("components/charts/FusedKpiHeaderBand.tsx");
    expect(bandSrc).toContain("min-h-[20px]");

    const stageSrc = readSrc("components/charts/ProgramPerformanceStage.tsx");
    expect(stageSrc).toContain("showBenchmark={showBenchmark}");
    expect(stageSrc).not.toContain("note={benchmarkSummary.noteText}");

    const registerSrc = readSrc("lib/sparkChartRegister.ts");
    expect(registerSrc).toContain("ChartJS.defaults.font.family");

    const barsSrc = readSrc("components/charts/LazyReportBars.tsx");
    expect(barsSrc).not.toContain("void hoveredIndex;");
  });

  it("5. fixes mobile sticky subbars, clears mobile toasts above dock, and collapses Client Home deeper insights", () => {
    const alertSrc = readSrc("shared/Alert.tsx");
    expect(alertSrc).toContain("bottom-[calc(4.5rem+env(safe-area-inset-bottom,0px))] md:bottom-4");

    const clientDashSrc = readSrc(
      "components/pages/client-dashboard/SparkClientDashboard.tsx",
    );
    expect(clientDashSrc).not.toContain('data-testid="client-home-deeper-insights-disclosure"');
    expect(clientDashSrc).not.toContain("Deeper performance breakdown");

    const proofStripSrc = readSrc(
      "components/pages/client-dashboard/ClientFieldProofStrip.tsx",
    );
    expect(proofStripSrc).toContain('"/photos"');
    expect(proofStripSrc).not.toContain('"/photo-wall"');

    const recapsListSrc = readSrc("recap/SparkRecapsList.tsx");
    expect(recapsListSrc).toContain("spark-subbar-sticky");
  });

  it("6. unifies FormSelect/FormInputTime onto .spark-input and upgrades Bulk Upload & Express Request Form typography", () => {
    const selectSrc = readSrc("shared/FormSelect.tsx");
    expect(selectSrc).toContain("spark-input");
    expect(selectSrc).not.toContain("select-bordered w-full rounded-full");

    const timeSrc = readSrc("shared/FormInputTime.tsx");
    expect(timeSrc).toContain("spark-input");
    expect(timeSrc).toContain("spark-popover");
    expect(timeSrc).not.toContain("z-[9999999]");
    expect(timeSrc).not.toContain("⚠");

    const bulkSrc = readSrc("requests/SparkBulkUpload.tsx");
    expect(bulkSrc).toContain("spark-table");
    expect(bulkSrc).not.toContain("borderRadius: 20");
    expect(bulkSrc).not.toContain("Loading bulk upload…");

    const expressSrc = readSrc("public/form/SparkPublicExpressForm.tsx");
    expect(expressSrc).not.toContain("label.toUpperCase()");
  });

  it("7. refines shell popovers, fixed What's New modal layout, and balanced Ask Spark user prompt bubbles", () => {
    const topbarSrc = readSrc("layout/SparkTopbar.tsx");
    expect(topbarSrc).toContain("spark-popover");

    const bellSrc = readSrc("layout/NotificationBellPopover.tsx");
    expect(bellSrc).toContain("spark-popover");
    expect(bellSrc).toContain("skeleton-block");

    const infoModalSrc = readSrc("layout/TopbarInfoModal.tsx");
    expect(infoModalSrc).toContain("flex-1 overflow-y-auto");
    expect(infoModalSrc).toContain("divide-y");

    const chatSrc = readSrc("components/ai/BrandChatPanel.tsx");
    expect(chatSrc).toContain("var(--spark-surface-2)");
    expect(readSrc("components/ai/AskSparkMenu.tsx")).toContain("spark-popover");
  });

  it("8. brings Staffing Board, Inbox, Brand Kit, Workspace, Settings, AI Connector & Receipts to full visual parity", () => {
    const staffBoardSrc = readSrc("components/pages/staffing/SparkStaffingBoard.tsx");
    expect(staffBoardSrc).toContain("Find available BAs");
    expect(staffBoardSrc).toContain("SparkSheet");

    const overflowSrc = readSrc("components/staffing/IgniteStaffingQueuePanel.tsx");
    expect(overflowSrc).toContain("return null");

    const brandKitSrc = readSrc("components/pages/brand-kit/BrandKitPage.tsx");
    expect(brandKitSrc).toContain("spark-hub-tabs");

    const readinessSrc = readSrc("components/pages/brand-kit/ReadinessRosterTab.tsx");
    expect(readinessSrc).toContain("FusedKpiHeaderBand");

    const workspaceSrc = readSrc("pilot/BrandWorkspacePage.tsx");
    expect(workspaceSrc).toContain("SparkPageHeader");
    expect(workspaceSrc).toContain("SparkConfirm");
    expect(workspaceSrc).not.toContain("Loading workspace…");

    const receiptsSrc = readSrc("components/pages/receipts/SparkReceipts.tsx");
    expect(receiptsSrc).toContain("showNoteBox");
    expect(receiptsSrc).toContain("Hide note");
    expect(receiptsSrc).not.toContain("accent-lime-400");

    const receiptChecksSrc = readSrc(
      "components/pages/receiptChecks/SparkReceiptChecks.tsx",
    );
    expect(receiptChecksSrc).toContain("FusedKpiHeaderBand");

    const talentSrc = readSrc("components/pages/talent/TalentDirectoryTable.tsx");
    expect(talentSrc).not.toContain('" ▲"');
    expect(talentSrc).not.toContain('" ▼"');

    const dupSrc = readSrc("requests/DuplicateEventsButton.tsx");
    expect(dupSrc).not.toContain("⧉");
  });
});
