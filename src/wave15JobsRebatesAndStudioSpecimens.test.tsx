import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter, Route, Routes } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";

const roleState = {
  isAdmin: true,
  isClient: false,
  canToggleRole: true,
  setRole: vi.fn(),
};

const authState: {
  user: { uuid: string } | null;
  tenantId: string | null;
  tenantUuid: string | null;
  tenantSlug: string | null;
  tenantMeta: { checkinCode?: string | null; requestUrlName?: string | null } | null;
  workspaceRole: string | null;
} = {
  user: { uuid: "user-w15-f3" },
  tenantId: null,
  tenantUuid: null,
  tenantSlug: "brew-dr-kombucha",
  tenantMeta: null,
  workspaceRole: null,
};

vi.mock("@/hooks/useSparkRole", () => ({
  default: () => roleState,
  useSparkRole: () => roleState,
}));

vi.mock("@/store/authStore", () => ({
  useAuthStore: (selector?: (s: typeof authState) => unknown) =>
    typeof selector === "function" ? selector(authState) : authState,
}));

vi.mock("@/layout/Layout", () => ({
  default: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="mock-layout">{children}</div>
  ),
}));

import BrandKitStudioPanel from "@/components/pages/brand-kit/BrandKitStudioPanel";
import BrandKitPage from "@/components/pages/brand-kit/BrandKitPage";
import CampaignUpload from "@/public/receipts/CampaignUpload";
import ReceiptUpload from "@/public/receipts/ReceiptUpload";
import { PitchSlideFilmstrip } from "@/public/pitch/PublicPitch";
import {
  SPARK_ILLUSTRATIONS,
  SPARK_STUDIO_SPECIMENS,
} from "@/shared/sparkIllustrationRegistry";

const ROOT = resolve(__dirname, "..");
const read = (rel: string) => readFileSync(resolve(ROOT, rel), "utf8");

describe("Wave 15 Track F3 — Item #5B: Jobs Detail, Jobs List & Public BA Job Board", () => {
  beforeEach(() => {
    roleState.isAdmin = true;
    roleState.isClient = false;
    authState.tenantId = null;
    authState.tenantSlug = "brew-dr-kombucha";
  });

  it("persists hourlyRate and totalHours through UpdateJobInput and Relay generated types", () => {
    const generated = read(
      "src/api/mutations/__generated__/UpdateJobMutation.graphql.ts",
    );
    expect(generated).toContain("hourlyRate?: number | null | undefined;");
    expect(generated).toContain("totalHours?: number | null | undefined;");

    const detail = read("src/components/pages/jobs/SparkJobDetail.tsx");
    expect(detail).toContain("hourlyRate: parsedHourlyRate");
    expect(detail).toContain("totalHours: parsedTotalHours");
    expect(detail).toContain("parseOptionalNonNegativeNumber");
    expect(detail).not.toContain(
      "hourly rate + total hours aren't first-class Job columns",
    );
  });

  it("wires live applicant status filter chips with All reset, active state, and counts", () => {
    const detail = read("src/components/pages/jobs/SparkJobDetail.tsx");
    expect(detail).toContain('aria-label="Filter applicants by status"');
    expect(detail).toContain("const [statusFilter, setStatusFilter] = useState<");
    expect(detail).toContain("filteredApps.map");
    expect(detail).toContain("All ${apps.length}");
    expect(detail).toContain("Applied ${counts.applied}");
    expect(detail).toContain("Accepted ${counts.accepted}");
    expect(detail).toContain("Declined ${counts.declined}");
    expect(detail).toContain("Show all applicants");
    expect(detail).toContain("aria-pressed={active}");
  });

  it("fixes the crushed 2-col mobile layout, retires localStorage-only Job Brief, and removes hardcoded TABC copy for non-alcohol brands", () => {
    const detail = read("src/components/pages/jobs/SparkJobDetail.tsx");

    // Responsive mobile stack instead of fixed 2-col inline grid
    expect(detail).not.toContain('gridTemplateColumns: "1fr 1.1fr"');
    expect(detail).toContain(
      "grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(340px,1.1fr)]",
    );

    // Retired localStorage-only Job Brief trap
    expect(detail).not.toContain("@spark.jobBrief/");
    expect(detail).not.toContain("localStorage.setItem");
    expect(detail).not.toContain("localStorage.getItem");
    expect(detail).toContain("Saved to Spark and shared with teammates");

    // Neutral default shift credentials on non-alcohol brands (no unconditional TABC)
    expect(detail).not.toContain("<li>21+ TABC certified</li>");
    expect(detail).toContain("On-site demo shift · check-in required");
    expect(detail).toContain("ALCOHOL_REQUIREMENT_PATTERN");
  });

  it("upgrades SparkJobs with clickable KPI triage tiles, Today quick filter pill, and 1-click Copy public job board link", () => {
    const jobs = read("src/components/pages/jobs/SparkJobs.tsx");

    expect(jobs).toContain('aria-label="Triage jobs by KPI summary"');
    expect(jobs).toContain("toggleKpiFilter(tile.key)");
    expect(jobs).toContain('["today", `Today (${stats.todayCount})`]');
    expect(jobs).toContain("Copy public job board link");
    expect(jobs).toContain("Public job board link copied.");
    expect(jobs).toContain("jobBoardUrl(tok)");
    expect(jobs).toContain("copiedBoardLink");
  });

  it("upgrades PublicJobBoard with Open shifts only toggle, store/city/date search, repeat-BA contact memory, and sticky payout total", () => {
    const board = read("src/public/jobs/PublicJobBoard.tsx");

    expect(board).toContain("Open shifts only ({openShiftsCount})");
    expect(board).toContain('placeholder="Search store, city, or date…"');
    expect(board).toContain('aria-label="Search shifts by store, city, or date"');
    expect(board).toContain("spark_public_job_board_ba_contact");
    expect(board).toContain("Remember my info on this device");
    expect(board).toContain("Clear saved info");
    expect(board).toContain("loadSavedBaContact");
    expect(board).toContain("persistSavedBaContact");
    expect(board).toContain("resolveGigEstimatedPayout");
    expect(board).toContain("Est. $${formatted} total");
    expect(board).toContain('data-testid="public-job-board-sticky-bar"');
    expect(board).toContain('data-testid="public-job-board-payout-total"');
  });
});

describe("Wave 15 Track F3 — Item #8: Consumer Rebates, Brand Kit Studio Specimens & Pitch Projector Mode", () => {
  beforeEach(() => {
    roleState.isAdmin = true;
    roleState.isClient = false;
    authState.tenantId = null;
  });

  it("locks CampaignUpload and ReceiptUpload onto light editorial paper, uses skeleton-block, PublicDeadLink, collapsible optional fields with needs_eyes auto-expand, and receipt/reward illustrations", () => {
    const campaignSrc = read("src/public/receipts/CampaignUpload.tsx");
    const receiptSrc = read("src/public/receipts/ReceiptUpload.tsx");

    for (const src of [campaignSrc, receiptSrc]) {
      expect(src).toContain('data-theme="light"');
      expect(src).toContain('data-spark-mode="light"');
      expect(src).toContain('colorScheme: "light"');
      expect(src).toContain('"#fafaf7"');
      expect(src).toContain("skeleton-block");
      expect(src).toContain("PublicDeadLink");
      expect(src).toContain('kind="receipts"');
      expect(src).toContain('kind="rebate-reward"');
      expect(src).toContain("Add optional details");
      expect(src).toContain("aria-expanded={detailsOpen}");
      expect(src).not.toContain('data-theme="spark-v2"');
    }

    // CampaignUpload specifically auto-expands on needs_eyes / low confidence and switches label to Edit scanned details
    expect(campaignSrc).toContain('pc.status === "needs_eyes"');
    expect(campaignSrc).toContain('pc.status === "low_confidence"');
    expect(campaignSrc).toContain("setDetailsOpen(true)");
    expect(campaignSrc).toContain("Edit scanned details");

    // SSR smoke: both render crisp skeleton-block on initial loading mount with locked light theme
    const campaignHtml = renderToStaticMarkup(
      <MemoryRouter initialEntries={["/c/demo-rebate"]}>
        <Routes>
          <Route path="/c/:slug" element={<CampaignUpload />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(campaignHtml).toContain('data-theme="light"');
    expect(campaignHtml).toContain("skeleton-block");
    expect(campaignHtml).toContain("#fafaf7");

    const receiptHtml = renderToStaticMarkup(
      <MemoryRouter initialEntries={["/receipt-upload/tok-123"]}>
        <Routes>
          <Route path="/receipt-upload/:token" element={<ReceiptUpload />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(receiptHtml).toContain('data-theme="light"');
    expect(receiptHtml).toContain("skeleton-block");
    expect(receiptHtml).toContain("#fafaf7");
  });

  it("wires receipts illustration into SparkReceipts empty states", () => {
    const receipts = read("src/components/pages/receipts/SparkReceipts.tsx");
    const matches = receipts.match(/illustration="receipts"/g) ?? [];
    expect(matches.length).toBeGreaterThanOrEqual(4);
  });

  it("renders unmistakable Example specimen plates across all 4 BrandKitStudioPanel slots before bespoke assets exist", () => {
    const html = renderToStaticMarkup(
      <BrandKitStudioPanel
        tenantId="42"
        tenantName="Sunburst Botanicals"
        targetMsrp="3.99"
        activeSkus={[
          { id: "sku-1", name: "Yuzu Ginger 12oz", category: "Sparkling", imageUrl: null },
        ]}
        onAssetUpdated={() => {}}
      />,
    );

    expect(html).toContain(SPARK_STUDIO_SPECIMENS["tasting-table"].src);
    expect(html).toContain(SPARK_STUDIO_SPECIMENS["shelf-concept"].src);
    expect(html).toContain('data-studio-specimen="tasting-table"');
    expect(html).toContain('data-studio-specimen="shelf-concept"');
    expect(html).toContain("bg-[rgba(10,13,9,0.78)] text-white");

    // All 4 tool slots display explicit "Example specimen" badges when ungenerated
    const specimenBadges = html.match(/Example specimen/g) ?? [];
    expect(specimenBadges.length).toBeGreaterThanOrEqual(4);
  });

  it("wires brand-setup illustration in BrandKitPage and talent illustration in ReadinessRosterTab", () => {
    const brandKitHtml = renderToStaticMarkup(
      <MemoryRouter>
        <BrandKitPage />
      </MemoryRouter>,
    );
    expect(brandKitHtml).toContain(SPARK_ILLUSTRATIONS["brand-setup"].src);
    expect(brandKitHtml).toContain('data-spark-illustration="brand-setup"');

    const brandKitSrc = read("src/components/pages/brand-kit/BrandKitPage.tsx");
    expect(brandKitSrc).toContain('illustration="brand-setup"');

    const rosterSrc = read("src/components/pages/brand-kit/ReadinessRosterTab.tsx");
    expect(rosterSrc).toContain('illustration="talent"');
  });

  it("flattens PublicPitch loading shell, adds pitch-folio Passcode Gate, editorial fallback cover, and dark-stage projector Presentation Mode with collapsible filmstrip", () => {
    const pitchSrc = read("src/public/pitch/PublicPitch.tsx");

    // Flattened shell (legacy double-bezel wrapper retired)
    expect(pitchSrc).not.toContain("rounded-[1.5rem] p-1.5");
    expect(pitchSrc).toContain("rounded-2xl p-5 sm:p-6 space-y-4");

    // Passcode gate with pitch-folio illustration
    expect(pitchSrc).toContain('data-testid="pitch-passcode-gate"');
    expect(pitchSrc).toContain('kind="pitch-folio"');
    expect(pitchSrc).toContain("Private Client Dossier");

    // Architectural editorial fallback cover when pitchCoverImageUrl is absent
    expect(pitchSrc).toContain(
      'data-testid="public-pitch-editorial-fallback-cover"',
    );
    expect(pitchSrc).toContain("Field Proof Dossier");
    // Preserve existing cover hero testids when cover photo exists
    expect(pitchSrc).toContain('data-testid="public-pitch-hero-cover"');
    expect(pitchSrc).toContain('data-testid="public-pitch-deck-cover-hero"');

    // True dark-stage projector Presentation Mode with collapsible filmstrip
    expect(pitchSrc).toContain('data-testid={presenting ? "pitch-projector-stage" : undefined}');
    expect(pitchSrc).toContain('background: "#0e100c"');
    expect(pitchSrc).toContain("projectorFilmstripOpen");
    expect(pitchSrc).toContain("Show filmstrip");
    expect(pitchSrc).toContain("Hide filmstrip");
    expect(pitchSrc).toContain('id={presenting ? "pitch-projector-filmstrip" : undefined}');
    expect(pitchSrc).toContain('stageTheme={presenting ? "dark" : "light"}');

    // Render PitchSlideFilmstrip in dark projector stage mode
    const darkStripHtml = renderToStaticMarkup(
      <PitchSlideFilmstrip
        slides={[
          { id: "cover", label: "Cover", title: "Executive Overview" },
          { id: "kpis", label: "KPIs", title: "Velocity Summary" },
        ]}
        activeSlide={0}
        onSelect={() => {}}
        accentHex="#2B4C08"
        presenting
        stageTheme="dark"
        onTogglePresent={() => {}}
      />,
    );
    expect(darkStripHtml).toContain("1 / 2");
    expect(darkStripHtml).toContain("Executive Overview");
    expect(darkStripHtml).toContain("Exit");
  });
});
