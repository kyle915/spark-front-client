import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import CampaignPhotoHighlights from "@/reports/CampaignPhotoHighlights";
import { RecapDocument } from "@/recap/RecapDocument";

const ROOT = resolve(__dirname, "../..");
const read = (rel: string) => readFileSync(resolve(ROOT, rel), "utf8");

describe("Studio Design Wave — Public co-branding, Client Home rhythm, Photo Bento, v2 Chrome & 100dvh", () => {
  it("adds co-branded logo plates, layout skeletons, and live pulse on public client links", () => {
    const publicReport = read("src/public/reports/PublicCampaignReport.tsx");
    expect(publicReport).toContain("TenantBrandedRecap");
    expect(publicReport).toContain("tenantLogoCandidates");
    expect(publicReport).toContain("skeleton-block");
    expect(publicReport).not.toContain("Loading report…");

    const clientLive = read("src/components/pages/staffing/SparkClientLive.tsx");
    expect(clientLive).toContain("tenantLogoCandidates");
    expect(clientLive).toContain("SparkMark");
    expect(clientLive).toContain("skeleton-block");
    expect(clientLive).toContain("spark-live-pulse");
    expect(clientLive).toContain('minHeight: "100dvh"');
    expect(clientLive).not.toContain('minHeight: "100vh"');

    const darkPlateDoc = renderToStaticMarkup(
      <RecapDocument
        brandName="Luckin Coffee"
        brandLogoUrl="/brands/luckin-coffee-logo.png"
        brandLogoPlate="dark"
        status="APPROVED"
      >
        <p>Body</p>
      </RecapDocument>,
    );
    expect(darkPlateDoc).toContain("background:#0A0B0D");
    expect(darkPlateDoc).toContain("/brands/luckin-coffee-logo.png");
  });

  it("surfaces unboxed typographic triage above ClientProgramSnapshot without AI alert chrome or uppercase section rules", () => {
    const dash = read(
      "src/components/pages/client-dashboard/SparkClientDashboard.tsx",
    );
    const triageIdx = dash.indexOf('aria-label="Items needing your attention"');
    const snapshotIdx = dash.indexOf("<ClientProgramSnapshot");
    expect(triageIdx).toBeGreaterThan(0);
    expect(snapshotIdx).toBeGreaterThan(triageIdx);
    expect(dash).not.toContain("spark-live-pulse");
    expect(dash).not.toContain("spark-editorial-divider");
    expect(dash).not.toContain("color-mix(in srgb, var(--spark-orange)");

    const oosCard = read("src/components/reports/ShelfOosRadarCard.tsx");
    expect(oosCard).not.toContain("SHELF OOS RADAR");
    expect(oosCard).not.toContain("borderLeft");

    const buyerReport = read("src/pilot/BuyerReportPage.tsx");
    expect(buyerReport).toContain('<PanelSkeleton label="Loading buyer report" />');
  });

  it("renders asymmetric 1+4 Hero Bento with +N overflow pill in CampaignPhotoHighlights and SparkEmptyState on PhotoWallPage", () => {
    const samplePhotos = Array.from({ length: 8 }, (_, idx) => ({
      url: `https://cdn.example.com/photo-${idx + 1}.jpg`,
      caption: `Activation shot ${idx + 1}`,
    }));
    const html = renderToStaticMarkup(
      <CampaignPhotoHighlights photos={samplePhotos} />,
    );
    expect(html).toContain("Photo highlights · 8");
    expect(html).toContain("+3 more");
    expect(html).toContain("Show all 8 photos");

    const photoWall = read("src/pilot/PhotoWallPage.tsx");
    expect(photoWall).toContain("<SparkEmptyState");
    expect(photoWall).toContain("Reset filters");
  });

  it("migrates remaining legacy DaisyUI admin and catalog screens onto SparkPageHeader and studio banners", () => {
    for (const rel of [
      "src/recap/RecapCustomList.tsx",
      "src/goals/GoalsList.tsx",
      "src/goals/CreateGoals.tsx",
      "src/catalogs/EventTypes.tsx",
      "src/catalogs/RequestTypes.tsx",
      "src/catalogs/ProductTypes.tsx",
      "src/theme/ThemePage.tsx",
    ]) {
      const src = read(rel);
      expect(src, `${rel} should use SparkPageHeader`).toContain(
        "SparkPageHeader",
      );
      expect(src, `${rel} should drop text-shadow-2xs`).not.toContain(
        "text-shadow-2xs",
      );
      expect(src, `${rel} should drop raw DaisyUI alert-*`).not.toMatch(
        /\balert alert-(?:warning|error|info|success)\b/,
      );
    }
  });

  it("standardizes mobile-first shells and chat split panes onto 100dvh", () => {
    expect(read("src/layout/SparkSidebar.tsx")).toContain("h-dvh");
    expect(read("src/chat/SparkChatPage.tsx")).toContain("calc(100dvh - 255px)");
    expect(read("src/chat/ChatConversation.tsx")).toContain("calc(100dvh - 180px)");
    expect(read("src/public/form/layout/FormLayout.tsx")).toContain("min-h-dvh");
    expect(read("src/public/training/TrainingHub.tsx")).toContain('minHeight: "100dvh"');
    expect(read("src/public/approve/PublicApprove.tsx")).toContain("min-h-dvh");
    expect(read("src/public/receipts/ReceiptUpload.tsx")).toContain("min-h-dvh");
    expect(read("src/public/receipts/CampaignUpload.tsx")).toContain("min-h-dvh");
  });
});
