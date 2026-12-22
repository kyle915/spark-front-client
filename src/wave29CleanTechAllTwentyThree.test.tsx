import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  LATEST_CLIENT_WHATS_NEW_ID,
  LATEST_STAFF_WHATS_NEW_ID,
} from "@/layout/whatsNewBadge";
import { WHATS_NEW, whatsNewFor } from "@/layout/whatsNew";

const ROOT = path.resolve(__dirname, "..");
const readRepo = (rel: string) => readFileSync(path.join(ROOT, rel), "utf8");

describe("Wave 29 — All 23 Mobbin-Grounded UI/UX & Feature Upgrades (P0/P1/P2)", () => {
  it("P0-1, P0-2, P1-1, P1-2, P1-3, P1-4 & P2-2: Public Decks, Inquiries, Light-Paper Guard, Pitch 429 & Store Rebates", () => {
    const inquiryCard = readRepo("src/public/pitch/BuyerNextStepCard.tsx");
    expect(inquiryCard).toContain('"recap"');
    expect(inquiryCard).toContain('"report"');

    const pubRecap = readRepo("src/public/recaps/PublicRecap.tsx");
    expect(pubRecap).not.toContain('kind="recap"');
    expect(pubRecap).toContain("Prefills venue &amp; SKUs in the booking form");
    expect(pubRecap).not.toContain("Sign in to prefill venue & SKUs");

    const pubReport = readRepo("src/public/reports/PublicCampaignReport.tsx");
    expect(pubReport).toContain('kind="report"');
    expect(pubReport).toContain("PublicPaperAppearanceGuard");

    for (const rel of [
      "src/public/pitch/PublicPitch.tsx",
      "src/public/photos/PublicPhotoAlbum.tsx",
      "src/public/billing/PublicInvoice.tsx",
    ]) {
      const src = readRepo(rel);
      expect(src).toContain("PublicPaperAppearanceGuard");
    }

    const pitch = readRepo("src/public/pitch/PublicPitch.tsx");
    expect(pitch).toContain("rate_limited");
    expect(pitch).toContain("pitch-passcode-toggle");
    expect(pitch).toContain("sessionStorage");
    expect(pitch).toContain("TenantBrandedRecap");

    const printCss = readRepo("src/styles/print.css");
    expect(printCss).toContain("spark-leavebehind-toolbar");

    const program = readRepo("src/public/program/PublicProgram.tsx");
    expect(program).toContain("brandMeta");

    const dossier = readRepo("src/public/store/PublicStoreDossier.tsx");
    expect(dossier).toContain("store-dossier-rebates");
    expect(dossier).not.toContain('" ▲"');
    expect(dossier).not.toContain('" ▼"');

    const campView = readRepo("src/reports/CampaignReportView.tsx");
    expect(campView).not.toContain('" ▲"');
    expect(campView).not.toContain('" ▼"');

    const invoice = readRepo("src/public/billing/PublicInvoice.tsx");
    expect(invoice).not.toContain("↓ Download PDF");
    expect(invoice).not.toContain("text-[10px]");

    const photoAlbum = readRepo("src/public/photos/PublicPhotoAlbum.tsx");
    expect(photoAlbum).toContain("brandLogoUrl={data.brandLogoUrl}");
    expect(photoAlbum).toContain("loop");
  });

  it("P0-4, P0-5, P0-6, P1-8 & P2-4: Field/BA Check-In, Express Form, Case Drop, Rebates & Public Field Parity", () => {
    const completeness = readRepo(
      "src/components/pages/checkin/checkinCompleteness.ts",
    );
    expect(completeness).toContain("highlight");
    expect(completeness).toContain("focus");

    const recapForm = readRepo("src/components/pages/checkin/RecapForm.tsx");
    expect(recapForm).toContain("focus: false");
    expect(recapForm).toContain("highlight: false");
    expect(recapForm).toContain("syncIndicator");

    const checkin = readRepo("src/components/pages/checkin/SparkCheckin.tsx");
    expect(checkin).toContain("recap-docked-sync-pill");

    const express = readRepo("src/public/form/SparkPublicExpressForm.tsx");
    expect(express).toContain("express-mobile-blocker-jump");
    expect(express).toContain("5-digit ZIP");

    const caseDrop = readRepo("src/public/drops/PublicCaseDrop.tsx");
    expect(caseDrop).toContain("safeButtonAccent");
    expect(caseDrop).toContain("case-drop-remove-photo-btn");

    const identify = readRepo("src/components/pages/checkin/IdentifyStep.tsx");
    expect(identify).toContain("checkin-place-clear-btn");

    const tsIdentify = readRepo(
      "src/components/pages/checkin/TimesheetIdentify.tsx",
    );
    expect(tsIdentify).toContain("permissions");

    const pubApprove = readRepo("src/public/approve/PublicApprove.tsx");
    expect(pubApprove).toContain("public-approve-decline-reason");

    const pubClock = readRepo("src/public/clock/PublicClock.tsx");
    expect(pubClock).toContain("PublicDeadLink");

    const pubJobs = readRepo("src/public/jobs/PublicJobBoard.tsx");
    expect(pubJobs).toContain("PublicPaperAppearanceGuard");
    expect(pubJobs).toContain("PublicDeadLink");

    const pubRescue = readRepo("src/public/rescue/PublicRescueClaim.tsx");
    expect(pubRescue).toContain("PublicPaperAppearanceGuard");
    expect(pubRescue).toContain("PublicDeadLink");
  });

  it("P1-5, P1-6, P1-7 & P2-3: Client Portal ISO Drill-Down, Approvals Parity, Ask Spark Anchors & Portaled Popovers", () => {
    const reports = readRepo("src/components/pages/reports/SparkReports.tsx");
    const reportsHelpers = readRepo(
      "src/components/pages/reports/sparkReportsHelpers.ts",
    );
    expect(reports).toContain("weekBuckets");
    expect(reportsHelpers).toContain("formatWeekAxisLabel");

    const clientApprovals = readRepo(
      "src/components/pages/approvals/SparkClientApprovals.tsx",
    );
    expect(clientApprovals).toContain("onRecapsCountSeed");

    const clientDash = readRepo(
      "src/components/pages/client-dashboard/SparkClientDashboard.tsx",
    );
    expect(clientDash).toContain('id="performance"');
    expect(clientDash).not.toContain('id="recommended-actions"');

    const workbench = readRepo(
      "src/components/pages/client-dashboard/ClientRecommendedActionsWorkbench.tsx",
    );
    expect(workbench).toContain("createPortal");
    expect(workbench).toContain('data-testid="action-row-overflow-menu"');

    for (const rel of [
      "src/components/pages/reports/ShelfVoicePage.tsx",
      "src/pilot/RetailerPosPage.tsx",
      "src/pilot/RoiPacingPage.tsx",
      "src/pilot/DemoCostsPage.tsx",
    ]) {
      expect(readRepo(rel)).toContain("SparkInfoTip");
    }

    const onboarding = readRepo(
      "src/components/pages/client-dashboard/BrandOnboardingProgressCard.tsx",
    );
    expect(onboarding).toContain("spark.brandOnboarding.completed.");

    const photos = readRepo("src/components/pages/photos/SparkPhotoGallery.tsx");
    expect(photos).toContain("useEscapeClose");

    const reqCreate = readRepo("src/requests/SparkRequestCreate.tsx");
    expect(reqCreate).toContain("pb-36 md:pb-24");
  });

  it("P1-9, P1-10, P1-11, P1-12 & P2-5: Admin Ops Caps, Fallbacks, ErrorBoundaries, Keyboard Scroll, Overlay Focus Trap & UI Tokens", () => {
    const indexCss = readRepo("src/index.css");
    expect(indexCss).toContain(".spark-skeleton");

    for (const rel of [
      "src/components/pages/billing/SparkBilling.tsx",
      "src/reports/CampaignReportAdminView.tsx",
      "src/components/ai/AskAiModal.tsx",
    ]) {
      expect(readRepo(rel)).not.toContain("spark-skeleton");
    }

    const approvals = readRepo("src/components/pages/approvals/SparkApprovals.tsx");
    expect(approvals).toContain('data-testid="approvals-cap-banner"');
    expect(approvals).toContain("scrollIntoView");
    expect(approvals).toContain("Approve next 50");

    const compliance = readRepo(
      "src/components/pages/people/SparkComplianceQueue.tsx",
    );
    expect(compliance).toContain('data-testid="compliance-cap-banner"');

    const receipts = readRepo("src/components/pages/receipts/SparkReceipts.tsx");
    expect(receipts).toContain('data-testid="receipts-cap-banner"');

    const walkups = readRepo("src/components/pages/walkups/SparkWalkups.tsx");
    expect(walkups).toContain("PanelSkeleton");
    expect(walkups).not.toContain("p-5 md:p-8");

    const wingspanPayroll = readRepo(
      "src/components/pages/wingspan/SparkPayroll.tsx",
    );
    expect(wingspanPayroll).toContain("PanelSkeleton");
    expect(wingspanPayroll).toContain("ErrorBoundary");

    const staffing = readRepo(
      "src/components/pages/staffing/SparkStaffingBoard.tsx",
    );
    expect(staffing).toContain('data-testid="staffing-mobile-cards"');

    const people = readRepo("src/components/pages/people/SparkPeople.tsx");
    expect(people).toContain('data-testid="people-mobile-cards"');

    const overlay = readRepo("src/shared/SparkOverlay.tsx");
    expect(overlay).toContain("spark-scale");
    expect(overlay).toContain("isConnected");

    const uiCalendar = readRepo("src/components/ui/calendar.tsx");
    expect(uiCalendar).not.toContain("bg-base-100");
    const uiTable = readRepo("src/components/ui/table.tsx");
    expect(uiTable).not.toContain("239,90,42");
  });

  it("Mandatory What's New 2026-12-13s67 / 2026-12-13s67o hygiene", () => {
    expect(LATEST_CLIENT_WHATS_NEW_ID >= "2026-12-13s67").toBe(true);
    expect(LATEST_STAFF_WHATS_NEW_ID >= "2026-12-13s67o").toBe(true);
    expect(WHATS_NEW.some((e) => e.id === "2026-12-13s67")).toBe(true);
    expect(WHATS_NEW.some((e) => e.id === "2026-12-13s67o" && e.staffOnly)).toBe(
      true,
    );

    const clientEntry = whatsNewFor(true).find((e) => e.id === "2026-12-13s67");
    expect(clientEntry).toBeDefined();
    const clientBlob = `${clientEntry!.title}\n${clientEntry!.items.join("\n")}`;
    expect(clientBlob).not.toMatch(/\b(OCR|BA|ambassador|walk-up|check-in|MCP|ops)\b/i);
  });
});
