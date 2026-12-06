import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  hasActiveItemInSection,
  navSectionStorageKey,
  resolveNavSectionOpen,
  summarizeCollapsedSectionChip,
} from "./sidebarSections";

const root = join(dirname(fileURLToPath(import.meta.url)), "../..");

function read(rel: string): string {
  return readFileSync(join(root, rel), "utf8");
}

describe("Part 1 — Design, Look/Feel & IA Craft", () => {
  it("keeps core sidebar sections pinned and auto-expands secondary disclosure groups when active", () => {
    expect(navSectionStorageKey("Operations")).toBe(
      "@spark.nav.v2.open.Operations",
    );

    // Pinned core sections always stay open
    expect(
      resolveNavSectionOpen({
        pinned: true,
        activeInSection: false,
        persistedValue: "0",
      }),
    ).toBe(true);

    // Secondary sections default closed, honor saved state, and auto-open when active
    expect(
      resolveNavSectionOpen({
        pinned: false,
        activeInSection: false,
        persistedValue: null,
        defaultOpen: false,
      }),
    ).toBe(false);
    expect(
      resolveNavSectionOpen({
        pinned: false,
        activeInSection: false,
        persistedValue: "1",
        defaultOpen: false,
      }),
    ).toBe(true);
    expect(
      resolveNavSectionOpen({
        pinned: false,
        activeInSection: true,
        persistedValue: "0",
        defaultOpen: false,
      }),
    ).toBe(true);

    // 64px collapsed icon rail hides inactive secondary sections
    expect(
      resolveNavSectionOpen({
        pinned: false,
        collapsedRail: true,
        activeInSection: false,
        persistedValue: "1",
      }),
    ).toBe(false);

    const workspaceSection = {
      title: "Workspace",
      items: [
        { to: "/brand-kit" },
        { to: "/", clientTo: "/client-dashboard" },
      ],
    };
    expect(
      hasActiveItemInSection(workspaceSection, "/brand-kit", true),
    ).toBe(true);
    expect(
      hasActiveItemInSection(workspaceSection, "/client-dashboard", true),
    ).toBe(true);
    expect(
      hasActiveItemInSection(workspaceSection, "/reports", true),
    ).toBe(false);

    // Collapsed badge rollup ignores quiet catalog counts and aggregates unread badges
    expect(
      summarizeCollapsedSectionChip({
        title: "Communication",
        items: [
          { to: "/requests/list", chip: { text: "420", tone: "muted", quiet: true } },
          { to: "/chat", chip: { text: "3", tone: "lime" } },
          { to: "/alerts", chip: { text: "2", tone: "orange" } },
        ],
      }),
    ).toEqual({
      text: "5",
      tone: "orange",
      label: "5 unread in Communication",
    });
  });

  it("unifies legacy v1 screens onto SparkPageHeader and removes dead controls / @heroicons", () => {
    const unifiedScreens = [
      "src/components/pages/jobs/SparkJobs.tsx",
      "src/components/pages/talent/SparkTalent.tsx",
      "src/components/pages/team/SparkTeam.tsx",
      "src/components/pages/announcements/SparkAnnouncements.tsx",
      "src/components/pages/favorites/SparkFavorites.tsx",
      "src/components/pages/alerts/SparkAlerts.tsx",
      "src/components/pages/help/SparkHelp.tsx",
      "src/components/pages/wingspan/SparkPayroll.tsx",
      "src/components/pages/wingspan/SparkPayments.tsx",
      "src/products/ProductsList.tsx",
      "src/products/CreateProduct.tsx",
      "src/requests/SparkBulkUpload.tsx",
      "src/components/pages/ai-connector/SparkAiConnector.tsx",
      "src/components/pages/system-health/SparkSystemHealth.tsx",
      "src/components/pages/settings/SparkSettings.tsx",
      "src/components/pages/academy/SparkAcademy.tsx",
      "src/recap/SparkRecapTemplates.tsx",
      "src/components/pages/builder/SparkFormBuilder.tsx",
    ];

    for (const rel of unifiedScreens) {
      const src = read(rel);
      expect(src, `${rel} should use SparkPageHeader`).toContain("SparkPageHeader");
      expect(src, `${rel} should drop display text-4xl`).not.toContain(
        "display text-4xl",
      );
    }

    const jobsSrc = read("src/components/pages/jobs/SparkJobs.tsx");
    expect(jobsSrc).toContain('navigate("/forms/builder")');

    const productsListSrc = read("src/products/ProductsList.tsx");
    const createProductSrc = read("src/products/CreateProduct.tsx");
    expect(productsListSrc).not.toContain("@heroicons/react");
    expect(createProductSrc).not.toContain("@heroicons/react");
    expect(createProductSrc).not.toContain("bg-base-300");
    expect(createProductSrc).not.toContain('to="/product/products-list"');
    expect(createProductSrc).toContain('to="/products/products-list"');
  });

  it("consolidates Client Home executive header, auto-collapses welcome banner, and expands to full width", () => {
    const clientDash = read(
      "src/components/pages/client-dashboard/SparkClientDashboard.tsx",
    );
    const welcomeBanner = read(
      "src/components/pages/client-dashboard/ClientWelcomeBanner.tsx",
    );
    const insights = read("src/components/pages/insights/SparkInsights.tsx");

    expect(clientDash).toContain("space-y-5 w-full");
    expect(clientDash).not.toContain("max-w-[1600px]");
    expect(clientDash).toContain("hasLiveProgram={hasLiveProgram}");
    expect(clientDash).not.toContain("hover:bg-base-300/40");
    expect(welcomeBanner).toContain("if (!isClient || dismissed || hasLiveProgram) return null;");
    expect(insights).toContain("space-y-6 lg:space-y-8 w-full");
    expect(insights).not.toContain("max-w-[1600px]");
  });

  it("enriches RequestQuickPeekSheet with BA staffing, store history, linked recaps, and tactile table CSS", () => {
    const peekSheet = read("src/requests/RequestQuickPeekSheet.tsx");
    const tracker = read("src/requests/MasterTracker.tsx");
    const css = read("src/index.css");

    expect(peekSheet).toContain("REQUEST_PEEK_DETAIL_QUERY");
    expect(peekSheet).toContain("REQUEST_PEEK_ROSTER_QUERY");
    expect(peekSheet).toContain("clientSafeBaName");
    expect(peekSheet).toContain("Store history");
    expect(peekSheet).toContain("Invite BA");
    expect(peekSheet).toContain("Post to board");
    expect(peekSheet).toContain("Linked recap");

    expect(tracker).toContain("onInviteBa=");
    expect(tracker).toContain("onPostBoard=");
    expect(tracker).toContain("PanelRightOpen");

    expect(css).toContain("transform: scale(0.985)");
    expect(css).toContain("border-radius: var(--spark-radius-card, 12px)");
    expect(css).toContain("font-variant-numeric: tabular-nums");
  });
});
