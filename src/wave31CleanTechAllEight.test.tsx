import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { buildApprovalCalendarLinks } from "@/public/approve/PublicApprove";
import {
  buildRecapViewShareUrl,
  clientStarterRecapPresets,
} from "@/recap/recapViewUrl";
import { PresentModeControl } from "@/shared/PresentModeControl";
import { WHATS_NEW, whatsNewFor } from "@/layout/whatsNew";
import {
  LATEST_CLIENT_WHATS_NEW_ID,
  LATEST_STAFF_WHATS_NEW_ID,
} from "@/layout/whatsNewBadge";

const readRepo = (relPath: string): string =>
  readFileSync(resolve(__dirname, "..", relPath), "utf8");

describe("Wave 31 — All 8 Clean-Tech Design & Product Workflow Upgrades", () => {
  it("1. unifies FormAutocomplete, FormMultiAutocomplete, ImageUpload, and LoadingButton onto Spark Studio", () => {
    const auto = readRepo("src/shared/FormAutocomplete.tsx");
    expect(auto).toContain("spark-input");
    expect(auto).toContain("spark-popover");
    expect(auto).toContain("LAYER_PRIORITY.POPOVER");
    expect(auto).not.toContain("input-bordered");
    expect(auto).not.toContain("loading-spinner");

    const multi = readRepo("src/shared/FormMultiAutocomplete.tsx");
    expect(multi).toContain("spark-input");
    expect(multi).toContain("spark-popover");
    expect(multi).not.toContain("input-bordered");
    expect(multi).not.toContain("badge-primary");

    const upload = readRepo("src/shared/ImageUpload.tsx");
    expect(upload).toContain("UploadCloud");
    expect(upload).toContain("spark-btn-primary");
    expect(upload).not.toContain("btn-circle btn-error");

    const btn = readRepo("src/shared/LoadingButton.tsx");
    expect(btn).toContain("spark-btn-primary");
    expect(btn).toContain("Loader2");
    expect(btn).not.toContain("loading-spinner");
  });

  it("2. polishes Products & SKUs (--spark-text, KPI band, LeafTabs, Grid/Table) and migrates all 6 Catalogs onto PanelSkeleton", () => {
    const productsList = readRepo("src/products/ProductsList.tsx");
    const grid = readRepo("src/products/TenantProductsGrid.tsx");
    expect(productsList).toContain("LeafTabs");
    expect(productsList).toContain('aria-label="Filter SKUs by archive status"');
    expect(productsList).toContain("/brand-kit?tab=studio");
    expect(productsList).not.toContain("--spark-text-primary");
    expect(grid).toContain("spark-kpi-band");
    expect(grid).toContain("PanelSkeleton");
    expect(grid).not.toContain("--spark-text-primary");
    expect(grid).not.toContain("border-base-300");

    for (const rel of [
      "src/products/CreateProduct.tsx",
      "src/goals/CreateGoals.tsx",
      "src/catalogs/Retailers.tsx",
      "src/catalogs/Locations.tsx",
      "src/catalogs/Distributors.tsx",
      "src/catalogs/ProductTypes.tsx",
      "src/catalogs/EventTypes.tsx",
      "src/catalogs/RequestTypes.tsx",
    ]) {
      const src = readRepo(rel);
      expect(src, `${rel} should use PanelSkeleton`).toContain("PanelSkeleton");
      expect(src, `${rel} should drop legacy Loading`).not.toMatch(
        /from ["']@\/?shared\/Loading["']/,
      );
    }
  });

  it("3. locks /s/:token onto light paper with conversion readout and adds .ics + Google Calendar + decline chips to /approve/:token", () => {
    const shareSrc = readRepo("src/pilot/WorkspaceSharePublicPage.tsx");
    expect(shareSrc).toContain("PublicPaperAppearanceGuard");
    expect(shareSrc).toContain("TenantBrandedRecap");
    expect(shareSrc).toContain("spark-kpi-band");
    expect(shareSrc).not.toContain("text-[10px]");

    const cal = buildApprovalCalendarLinks({
      accountName: "H-E-B Mueller",
      address: "1801 E 51st St, Austin, TX 78723",
      date: "2026-12-20",
      startTime: "11:00 AM",
      endTime: "3:00 PM",
      tenantName: "Liquid Death",
    });
    expect(cal.icsContent).toContain("BEGIN:VCALENDAR");
    expect(cal.icsContent).toContain("BEGIN:VEVENT");
    expect(cal.icsContent).toContain("H-E-B Mueller");
    expect(cal.googleCalendarUrl).toContain("calendar.google.com/calendar/render");
    expect(cal.filename).toMatch(/\.ics$/);

    const approveSrc = readRepo("src/public/approve/PublicApprove.tsx");
    expect(approveSrc).toContain('data-testid="public-approve-calendar-strip"');
    expect(approveSrc).toContain('data-testid="public-approve-decline-presets"');
  });

  it("4. standardizes Team, Favorites, Announcements, Academy, and Legal Acceptances onto KPI bands, LeafTabs, and PanelSkeleton", () => {
    const legal = readRepo(
      "src/components/pages/legal-acceptances/SparkLegalAcceptances.tsx",
    );
    expect(legal).toContain("spark-kpi-band");
    expect(legal).toContain("LeafTabs");
    expect(legal).toContain("PanelSkeleton");
    expect(legal).toContain('data-testid="legal-copy-pending-emails"');

    const team = readRepo("src/components/pages/team/SparkTeam.tsx");
    expect(team).toContain("spark-kpi-band");
    expect(team).toContain("LeafTabs");
    expect(team).toContain("PanelSkeleton");

    const fav = readRepo("src/components/pages/favorites/SparkFavorites.tsx");
    expect(fav).toContain("spark-kpi-band");
    expect(fav).toContain("PanelSkeleton");

    const ann = readRepo(
      "src/components/pages/announcements/SparkAnnouncements.tsx",
    );
    expect(ann).toContain("spark-kpi-band");
    expect(ann).toContain("LeafTabs");
    expect(ann).toContain("PanelSkeleton");

    const academy = readRepo("src/components/pages/academy/SparkAcademy.tsx");
    expect(academy).toContain("LeafTabs");
    expect(academy).toContain("PanelSkeleton");
    expect(academy).not.toContain("text-[10px]");
  });

  it("5. upgrades Jump CommandPalette with Tab-cycled scope pills, utility actions, and desktop shortcut legend", () => {
    const palette = readRepo("src/layout/CommandPalette.tsx");
    expect(palette).toContain('data-testid="cmd-palette-scopes"');
    expect(palette).toContain('data-testid="cmd-palette-footer"');
    expect(palette).toContain("togglePresentMode");
    expect(palette).toContain("setAppearance");
  });

  it("6. wires singleton-guarded QBR PresentModeControl onto Client Home and desktop Reports", () => {
    const html = renderToStaticMarkup(<PresentModeControl />);
    expect(html).toContain("Present");

    const presentSrc = readRepo("src/shared/PresentModeControl.tsx");
    expect(presentSrc).toContain("activeShortcutMounts");
    expect(presentSrc).toContain('data-testid="spark-present-dock"');

    expect(
      readRepo("src/components/pages/dashboard-event/ProgramDashboard.tsx"),
    ).toContain("<PresentModeControl");
    // Decisions and staff results are left out of a presentation
    for (const rel of [
      "src/components/pages/client-dashboard/SparkClientDashboard.tsx",
      "src/components/pages/dashboard-event/StaffResults.tsx",
    ]) {
      expect(readRepo(rel), rel).toContain('data-present-hide="true"');
    }

    const reportsSrc = readRepo("src/components/pages/reports/SparkReports.tsx");
    expect(reportsSrc).toContain("PresentModeControl");
    expect(reportsSrc).toContain("renderDock={false}");
  });

  it("7. wires client-safe shareable recap deep-links, starter presets, and workspace-scoped inline photo saved views", () => {
    const clientUrl = buildRecapViewShareUrl({
      isClient: true,
      origin: "https://admin.igniteproductions.co",
      search: "HEB",
      retailerFilter: "H-E-B",
      stateFilter: "TX",
      baName: "Internal Staff Filter",
      statusFilter: "approved",
      activationFilter: "retail",
      dateFrom: "2026-11-15",
      dateTo: "2026-12-14",
    });
    expect(clientUrl.startsWith("https://client.igniteproductions.co/recaps/list?")).toBe(
      true,
    );
    expect(clientUrl).toContain("activation=retail");
    expect(clientUrl).toContain("state=TX");
    expect(clientUrl).not.toContain("ba=");

    const presets = clientStarterRecapPresets(new Date("2026-12-14T12:00:00Z"));
    expect(presets).toHaveLength(2);
    expect(presets[0]?.name).toContain("Retail");
    expect(presets[1]?.name).toContain("Events");

    const recapsSrc = readRepo("src/recap/SparkRecapsList.tsx");
    expect(recapsSrc).toContain('data-testid="recaps-copy-view-link"');
    expect(recapsSrc).toContain("buildRecapViewShareUrl");

    const gallerySrc = readRepo("src/components/pages/photos/SparkPhotoGallery.tsx");
    // Saved views sit in the one filter row, in their own menu.
    expect(gallerySrc).toContain("savedViewsSlot={");
    expect(gallerySrc).toContain("InkSwitch");
    expect(gallerySrc).toContain("fallbackPrefsKey=");
  });

  it("8. upgrades Multi-Brand Portfolio and BrandCompare with triage tabs, leadership brief copy, and mobile cards", () => {
    const portfolio = readRepo("src/components/pages/portfolio/SparkPortfolio.tsx");
    expect(portfolio).toContain("LeafTabs");
    expect(portfolio).toContain('data-testid="portfolio-copy-leadership-brief"');
    expect(portfolio).toContain('data-testid="portfolio-mobile-cards"');
    expect(portfolio).not.toContain("#0A0B0D");

    const compare = readRepo("src/components/brandGroup/BrandCompare.tsx");
    expect(compare).toContain("LeafTabs");
    expect(compare).toContain('data-testid="brand-compare-mobile-cards"');
    expect(compare).toContain('data-testid="portfolio-copy-qbr-brief-btn"');
  });

  it("Mandatory What's New 2026-12-14s69 / 2026-12-14s69o plain-language and client hygiene", () => {
    expect(LATEST_CLIENT_WHATS_NEW_ID >= "2026-12-14s69").toBe(true);
    expect(LATEST_STAFF_WHATS_NEW_ID >= "2026-12-14s69o").toBe(true);
    expect(WHATS_NEW.some((e) => e.id === "2026-12-14s69")).toBe(true);
    expect(WHATS_NEW.some((e) => e.id === "2026-12-14s69o" && e.staffOnly)).toBe(
      true,
    );

    const clientEntry = whatsNewFor(true).find((e) => e.id === "2026-12-14s69");
    expect(clientEntry).toBeDefined();
    const clientBlob = `${clientEntry!.title}\n${clientEntry!.items.join("\n")}`;
    expect(clientBlob).not.toContain("`");
    expect(clientBlob).not.toMatch(/\b(OCR|BA|ambassador|walk-up|check-in|MCP|ops)\b/i);
  });
});
