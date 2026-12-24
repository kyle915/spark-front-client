import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import LegalDocumentView from "@/legal/LegalDocumentView";
import { privacyPolicy } from "@/legal/privacyPolicy";
import IndependentContractorAgreementPage from "@/utils/IndependentContractorAgreement";
import { ThemeLivePreview } from "@/theme/ThemeLivePreview";
import { RecommendedActionsSkeleton } from "@/layout/PageSkeletons";
import { WHATS_NEW, whatsNewFor } from "@/layout/whatsNew";
import {
  LATEST_CLIENT_WHATS_NEW_ID,
  LATEST_STAFF_WHATS_NEW_ID,
} from "@/layout/whatsNewBadge";

const readRepo = (relPath: string): string =>
  readFileSync(resolve(__dirname, "..", relPath), "utf8");

describe("Wave 30 — All 8 Clean-Tech Design & Look/Feel Upgrades", () => {
  it("1. upgrades Email Preferences onto InkSwitch, LeafTabs, PanelSkeleton, sentence-case eyebrow, and Studio actions", () => {
    const src = readRepo(
      "src/components/pages/email-preferences/SparkEmailPreferences.tsx",
    );
    expect(src).toContain("InkSwitch");
    expect(src).toContain("LeafTabs");
    expect(src).toContain("PanelSkeleton");
    // The breadcrumb over the title already names the section.
    expect(src).not.toMatch(/eyebrow="Account"/i);
    expect(src).not.toContain('eyebrow="ACCOUNT"');
    expect(src).not.toContain('accentColor: "var(--spark-lime)"');
    expect(src).toContain("spark-btn-ghost");
  });

  it("2. migrates LegalDocumentView and IndependentContractorAgreement onto editorial Spark tokens with SSR TOC anchors", () => {
    const legalSrc = readRepo("src/legal/LegalDocumentView.tsx");
    const icaSrc = readRepo("src/utils/IndependentContractorAgreement.tsx");

    for (const [label, src] of [
      ["LegalDocumentView.tsx", legalSrc],
      ["IndependentContractorAgreement.tsx", icaSrc],
    ] as const) {
      expect(src, `${label} should call holdAppearance`).toContain("holdAppearance");
      expect(src, `${label} should use editorial-serif`).toContain("editorial-serif");
      for (const legacy of [
        "border-base-300",
        "bg-base-200",
        "bg-base-100",
        "text-base-content",
        "link-primary",
        "backdrop-blur",
      ]) {
        expect(src, `${label} should drop ${legacy}`).not.toContain(legacy);
      }
    }

    const privacyHtml = renderToStaticMarkup(
      <MemoryRouter initialEntries={["/privacy-policy"]}>
        <LegalDocumentView doc={privacyPolicy} />
      </MemoryRouter>,
    );
    expect(privacyHtml).toContain(privacyPolicy.title);
    expect(privacyHtml).toContain("editorial-serif");
    expect(privacyHtml).toContain(`#${privacyPolicy.parts[0]!.sections[0]!.id}`);

    const icaHtml = renderToStaticMarkup(
      <MemoryRouter initialEntries={["/independent-contractor-agreement"]}>
        <IndependentContractorAgreementPage />
      </MemoryRouter>,
    );
    expect(icaHtml).toContain("Independent Contractor Agreement");
    expect(icaHtml).toContain('id="services"');
    expect(icaHtml).toContain('id="contact"');
    expect(icaHtml).not.toContain("border-base-300");
  });

  it("3. upgrades Theme Studio Live Brand Specimen, ThemePage, ThemeVariableRow, and WorkspaceInviteAcceptPage", () => {
    const previewSrc = readRepo("src/theme/ThemeLivePreview.tsx");
    expect(previewSrc).toContain("wcagContrast");
    expect(previewSrc).toContain("spark-kpi-band");
    expect(previewSrc).toContain("LeafTabs");
    for (const legacy of ["alert-info", "badge-primary", "text-base-content"]) {
      expect(previewSrc).not.toContain(legacy);
    }

    const previewHtml = renderToStaticMarkup(
      <ThemeLivePreview
        brandName="Spark Demo Brand"
        colorScheme="light"
        draft={{ "--color-primary": "#1F4708", "--color-primary-content": "#FFFFFF" }}
      />,
    );
    expect(previewHtml).toContain("Spark Demo Brand");
    expect(previewHtml).toContain(":1");

    const themePageSrc = readRepo("src/theme/ThemePage.tsx");
    expect(themePageSrc).toContain("PanelSkeleton");
    expect(themePageSrc).toContain("Upload");
    expect(themePageSrc).not.toContain("@shared/Loading");

    const rowSrc = readRepo("src/theme/ThemeVariableRow.tsx");
    expect(rowSrc).toContain("spark-input");
    expect(rowSrc).toContain("spark-btn-ghost");
    expect(rowSrc).not.toContain("input-bordered");

    const inviteSrc = readRepo("src/pilot/WorkspaceInviteAcceptPage.tsx");
    expect(inviteSrc).toContain("holdAppearance");
    expect(inviteSrc).toContain("AcceptWorkspaceInvitationMutation");
    expect(inviteSrc).not.toContain("text-[10px]");
  });

  it("4. adds RecommendedActionsSkeleton, GPU-safe deeper insights disclosure, and flat cards", () => {
    const skeletonHtml = renderToStaticMarkup(<RecommendedActionsSkeleton />);
    expect(skeletonHtml).toContain('aria-label="Loading recommended actions"');
    expect(skeletonHtml).toContain("skeleton-block");

    const dashSrc = readRepo(
      "src/components/pages/client-dashboard/SparkClientDashboard.tsx",
    );
    expect(dashSrc).not.toContain("RecommendedActionsSkeleton");
    expect(dashSrc).not.toContain("hasOpenedDeeperInsights");
    expect(dashSrc).not.toContain('id="client-deeper-insights-panel"');

    const css = readRepo("src/index.css");
    expect(css).toContain(".spark-disclosure-grid");
    // Cards are flat: a hairline and no shine along the top
    expect(css).not.toContain("inset 0 1px 0 rgba(255, 255, 255");
  });

  it("5. adds stale-while-revalidate workspace cache to NotificationBellPopover while keeping existing contracts", () => {
    const bellSrc = readRepo("src/layout/NotificationBellPopover.tsx");
    expect(bellSrc).toContain("BELL_SNAPSHOT_CACHE");
    expect(bellSrc).toContain("const load = useCallback");
    expect(bellSrc).toContain("}, [isAdmin, tenantId]);");
    expect(bellSrc).toContain("spark-popover");
    expect(bellSrc).toContain("skeleton-block");
  });

  it("6. upgrades System Health onto 5-cell spark-kpi-band, 4 LeafTabs, PanelSkeleton, and 2px scaleX spend meters", () => {
    const sysSrc = readRepo(
      "src/components/pages/system-health/SparkSystemHealth.tsx",
    );
    expect(sysSrc).toContain("spark-kpi-band");
    expect(sysSrc).toContain("LeafTabs");
    expect(sysSrc).toContain("PanelSkeleton");
    expect(sysSrc).toContain("scaleX(");
    expect(sysSrc).toContain("fetchAdminAiTelemetry");
    expect(sysSrc).toContain("suppressedEmails");
    expect(sysSrc).toContain("emailDeliveryConfigHealth");
    expect(sysSrc).toContain("unsuppressEmail");
    expect(sysSrc).toContain("Email Delivery");
  });

  it("7. polishes SparkSettings, DataSyncPanel LeafTabs, and BrandOnboardingWizard live WCAG preview", () => {
    const settingsSrc = readRepo("src/components/pages/settings/SparkSettings.tsx");
    expect(settingsSrc).toContain("PanelSkeleton");
    expect(settingsSrc).toContain("ArrowUpRight");
    expect(settingsSrc).not.toContain("Open ↗");

    const syncSrc = readRepo("src/components/pages/ai-connector/DataSyncPanel.tsx");
    expect(syncSrc).toContain("LeafTabs");
    expect(syncSrc).toContain("PanelSkeleton");
    expect(syncSrc).toContain("spark-input");
    expect(syncSrc).toContain("spark-btn-primary");
    expect(syncSrc).toContain("cfg.availableTabs.length");
    expect(syncSrc).toContain("cfg.datasets.length");

    const wizardSrc = readRepo("src/components/pages/help/BrandOnboardingWizard.tsx");
    expect(wizardSrc).toContain("wcagContrast");
    expect(wizardSrc).toContain('to="/brand-kit?tab=studio"');
  });

  it("8. retires legacy DaisyUI controls across Users, CreateUser, Goals, Weekly Summaries, and Store Names", () => {
    const usersSrc = readRepo("src/users/UsersList.tsx");
    const createUserSrc = readRepo("src/users/CreateUser.tsx");
    const goalsSrc = readRepo("src/goals/GoalsList.tsx");
    const summariesSrc = readRepo(
      "src/components/pages/weekly-summaries/SparkWeeklySummaries.tsx",
    );
    const storeNamesSrc = readRepo("src/catalogs/storeNames/SparkStoreNames.tsx");

    expect(usersSrc).toContain("SparkPageHeader");
    expect(usersSrc).toContain("PanelSkeleton");
    expect(usersSrc).not.toContain("alert-warning");
    expect(usersSrc).not.toContain("btn-xs");
    expect(usersSrc).not.toContain("tooltip");

    expect(createUserSrc).toContain("SparkPageHeader");
    expect(createUserSrc).toContain("spark-btn-primary");
    expect(createUserSrc).not.toContain("loading-spinner");
    expect(createUserSrc).not.toContain("backdrop-blur");

    expect(goalsSrc).toContain("PanelSkeleton");
    expect(goalsSrc).not.toContain("btn-xs");

    expect(summariesSrc).toContain("spark-kpi-band");
    expect(summariesSrc).toContain("LeafTabs");
    expect(summariesSrc).toContain("PanelSkeleton");
    expect(summariesSrc).toContain("Export Status CSV");

    expect(storeNamesSrc).toContain("spark-kpi-band");
    expect(storeNamesSrc).toContain("PanelSkeleton");
    expect(storeNamesSrc).toContain("MergeRetailersSheet");
  });

  it("Mandatory What's New 2026-12-14s68 / 2026-12-14s68o plain-language and client hygiene", () => {
    expect(LATEST_CLIENT_WHATS_NEW_ID >= "2026-12-14s68").toBe(true);
    expect(LATEST_STAFF_WHATS_NEW_ID >= "2026-12-14s68o").toBe(true);
    expect(WHATS_NEW.some((e) => e.id === "2026-12-14s68")).toBe(true);
    expect(WHATS_NEW.some((e) => e.id === "2026-12-14s68o" && e.staffOnly)).toBe(
      true,
    );

    const clientEntry = whatsNewFor(true).find((e) => e.id === "2026-12-14s68");
    expect(clientEntry).toBeDefined();
    const clientBlob = `${clientEntry!.title}\n${clientEntry!.items.join("\n")}`;
    expect(clientBlob).not.toContain("`");
    expect(clientBlob).not.toMatch(/\b(OCR|BA|ambassador|walk-up|check-in|MCP|ops)\b/i);
  });
});
