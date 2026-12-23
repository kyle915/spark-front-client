import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { resolveRecapQuickPeekKey } from "@/recap/recapQuickPeek";

const root = resolve(__dirname, "../..");
const readRepoFile = (rel: string) => readFileSync(resolve(root, rel), "utf8");

describe("layout-shift (CLS) guardrails", () => {
  it("defines metric-matched Space Grotesk & JetBrains Mono fallback @font-face rules", () => {
    const fontsCss = readRepoFile("public/fonts/fonts.css");
    expect(fontsCss).toContain("font-family: 'Space Grotesk Fallback'");
    expect(fontsCss).toContain("size-adjust: 109.69%");
    expect(fontsCss).toContain("font-family: 'JetBrains Mono Fallback'");
    expect(fontsCss).toContain("size-adjust: 99.98%");

    const indexCss = readRepoFile("src/index.css");
    expect(indexCss).toContain("'Space Grotesk', 'Space Grotesk Fallback'");
    expect(indexCss).toContain("'JetBrains Mono', 'JetBrains Mono Fallback'");
  });

  it("reserves scrollbar-gutter on html and the signed-in main scroll container", () => {
    const indexCss = readRepoFile("src/index.css");
    expect(indexCss).toMatch(/html\s*\{[^}]*scrollbar-gutter:\s*stable/s);
    expect(indexCss).toMatch(/\.spark-main-scroll\s*\{[^}]*scrollbar-gutter:\s*stable/s);

    const layoutTsx = readRepoFile("src/layout/Layout.tsx");
    expect(layoutTsx).toContain("spark-main-scroll");
  });

  it("uses RecapsCardGridSkeleton and non-null RmmFilterDropdown Suspense fallback on /recaps", () => {
    const recapsList = readRepoFile("src/recap/SparkRecapsList.tsx");
    expect(recapsList).toContain("RecapsCardGridSkeleton");
    expect(recapsList).not.toMatch(
      /<Suspense\s+fallback=\{null\}>\s*<RmmFilterDropdown/s,
    );
  });

  it("reserves 4:3 hero aspect-ratio and structured loading skeleton on public /r/:token recaps", () => {
    const publicRecap = readRepoFile("src/public/recaps/PublicRecap.tsx");
    expect(publicRecap).toContain('aspectRatio: "4 / 3"');
    expect(publicRecap).toContain('aria-label="Loading recap"');
    expect(publicRecap).not.toContain("Loading recap…");
  });

  it("expands wide ops, finance, visual, and spatial hub pages to w-full max-w-[1600px]", () => {
    for (const rel of [
      "src/components/pages/approvals/SparkApprovals.tsx",
      "src/components/pages/wingspan/SparkPayroll.tsx",
      "src/components/pages/wingspan/SparkPayments.tsx",
      "src/components/pages/people/SparkPendingAmbassadors.tsx",
      "src/components/pages/receipts/SparkReceipts.tsx",
      "src/components/pages/pnl/SparkPnl.tsx",
      "src/components/pages/field-sampling-report/SparkFieldSamplingReport.tsx",
      "src/components/pages/photos/SparkPhotoGallery.tsx",
      "src/components/pages/map/SparkAccountMap.tsx",
      "src/recap/SparkRecapsList.tsx",
      "src/components/pages/jobs/SparkJobs.tsx",
      "src/components/pages/talent/SparkTalent.tsx",
      "src/layout/PageSkeletons.tsx",
    ]) {
      expect(readRepoFile(rel), rel).toContain("w-full max-w-[1600px]");
    }
  });

  it("wires 1-click PDF (P shortcut) and Photos .zip inside RecapQuickPeekSheet", () => {
    expect(
      resolveRecapQuickPeekKey({
        key: "p",
        canApprove: false,
        canShare: false,
        canDownloadPdf: true,
      }),
    ).toBe("download_pdf");
    expect(
      resolveRecapQuickPeekKey({
        key: "P",
        canApprove: false,
        canShare: false,
        canDownloadPdf: false,
      }),
    ).toBeNull();

    const quickPeekSrc = readRepoFile("src/recap/RecapQuickPeekSheet.tsx");
    expect(quickPeekSrc).toContain("openOrDownloadRecapPdf");
    expect(quickPeekSrc).toContain("downloadRecapPhotosZip");
    expect(quickPeekSrc).toContain("Download recap PDF (P)");
  });

  it("lazy-loads xlsx/papaparse on file drop and lazy-splits MasterTracker modals", () => {
    const accountUploader = readRepoFile(
      "src/components/pages/map/AccountUploader.tsx",
    );
    expect(accountUploader).not.toMatch(/from\s+["'](?:xlsx|papaparse)["']/);
    expect(accountUploader).toContain('import("papaparse")');
    expect(accountUploader).toContain('import("xlsx")');

    const bulkUpload = readRepoFile("src/requests/SparkBulkUpload.tsx");
    expect(bulkUpload).not.toMatch(/from\s+["']xlsx["']/);
    expect(bulkUpload).toContain('import("xlsx")');

    const masterTracker = readRepoFile("src/requests/MasterTracker.tsx");
    for (const modal of [
      "InternalNotesPanel",
      "BulkCloneModal",
      "InviteBAModal",
      "PostToBoardModal",
      "DeleteRequestModal",
      "CancelDemoDialog",
    ]) {
      expect(masterTracker, modal).toContain(`lazy(() => import("./${modal}"))`);
    }
  });

  it("severs PilotQueries/PilotMutations barrels from Layout & ClientDashboard and drops @heroicons in TenantPicker", () => {
    const picker = readRepoFile("src/layout/TenantPicker.tsx");
    expect(picker).not.toContain("@heroicons");
    expect(picker).not.toContain('from "@/api/queries/PilotQueries"');
    expect(picker).not.toContain('from "@/api/mutations/PilotMutations"');

    const guard = readRepoFile("src/layout/TenantGuard.tsx");
    expect(guard).not.toContain('from "@/api/queries/PilotQueries"');

    const storeDecision = readRepoFile("src/components/pages/dashboard-event/StoreDecisionForm.tsx");
    expect(storeDecision).not.toContain('from "@/api/mutations/PilotMutations"');

    for (const pilotPage of [
      "src/pilot/BuyerReportPage.tsx",
      "src/pilot/DemoCostsPage.tsx",
      "src/pilot/RetailerPosPage.tsx",
      "src/pilot/FinanceQueuePage.tsx",
      "src/pilot/SelfServeOnboardingPage.tsx",
      "src/pilot/ProviderImportsPage.tsx",
      "src/pilot/PlansAndBillingPage.tsx",
      "src/pilot/BrandWorkspacePage.tsx",
    ]) {
      expect(readRepoFile(pilotPage), pilotPage).not.toContain(
        'from "@/api/mutations/PilotMutations"',
      );
    }
  });

  it("lazy-splits secondary post-identify cards in SparkCheckin", () => {
    const checkin = readRepoFile("src/components/pages/checkin/SparkCheckin.tsx");
    for (const mod of [
      "TimesheetIdentify",
      "StorePrepKitCard",
      "ProductQuestionsBox",
      "MyShiftsCard",
      "PayableMileageStep",
      "LiveShiftCounterCard",
      "ProgramSwitch",
      "StoreFix",
    ]) {
      expect(checkin, mod).toContain(`import("./${mod}")`);
    }
  });
});
