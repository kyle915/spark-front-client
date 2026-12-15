import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { WHATS_NEW, whatsNewFor } from "@/layout/whatsNew";
import {
  LATEST_CLIENT_WHATS_NEW_ID,
  LATEST_STAFF_WHATS_NEW_ID,
} from "@/layout/whatsNewBadge";
import { hasRouteChunkPrefetch } from "@/routes/routeChunkPrefetch";

const readRepo = (relPath: string): string =>
  readFileSync(resolve(__dirname, "..", relPath), "utf8");

describe("Wave 32 — All 8 Clean-Tech UI, Workflow, Lazy SparkSheet & Prefetch Upgrades", () => {
  it("1. retires pre-Studio DaisyUI markup and legacy Loading across Request, Event, and RecapView surfaces", () => {
    for (const rel of [
      "src/requests/components/RequestForm.tsx",
      "src/requests/EditRequest.tsx",
      "src/requests/CreateRequest.tsx",
      "src/requests/RequestsList.tsx",
      "src/requests/components/RequestCard.tsx",
      "src/events/CreateEvent.tsx",
      "src/events/EditEvent.tsx",
      "src/events/CreateEventWithoutRequest.tsx",
      "src/events/components/EventCard.tsx",
      "src/recap/RecapView.tsx",
    ]) {
      const src = readRepo(rel);
      expect(src, `${rel} should drop bg-base-300`).not.toContain("bg-base-300");
      expect(src, `${rel} should drop alert-warning`).not.toContain("alert-warning");
      expect(src, `${rel} should drop loading-spinner`).not.toContain("loading-spinner");
      expect(src, `${rel} should drop legacy Loading import`).not.toMatch(
        /from ["']@\/?shared\/Loading["']/,
      );
    }

    const recapView = readRepo("src/recap/RecapView.tsx");
    expect(recapView).not.toContain("hover-3d");
    expect(recapView).toContain("Loader2");
    expect(recapView).toContain("SparkPageHeader");

    // Preserve Playwright E2E Escape-layering contract on /requests/edited
    const reqList = readRepo("src/requests/RequestsList.tsx");
    expect(reqList).toContain("RecapsListSkeleton");
    expect(reqList).toContain("LAYER_PRIORITY.FILTER");
    expect(reqList).toContain("Search state...");
    expect(reqList).toContain("maxHeight");
  });

  it("2. unifies Demo Costs, ROI Pacing, Finance Queue, Provider Imports & Plans/Billing with LeafTabs, InkSwitch, and mobile cards", () => {
    const demoCosts = readRepo("src/pilot/DemoCostsPage.tsx");
    expect(demoCosts).toContain("LeafTabs");
    expect(demoCosts).toContain('data-testid="demo-costs-mobile-cards"');
    expect(demoCosts).not.toContain("const FIELD_STYLE");
    expect(demoCosts).not.toContain("const PRIMARY_BTN_STYLE");

    const roi = readRepo("src/pilot/RoiPacingPage.tsx");
    expect(roi).toContain("LeafTabs");
    expect(roi).toContain('data-testid="roi-pacing-mobile-cards"');
    expect(roi).not.toContain("const FIELD_STYLE");

    const finance = readRepo("src/pilot/FinanceQueuePage.tsx");
    expect(finance).toContain("LeafTabs");
    expect(finance).toContain('data-testid="finance-queue-mobile-cards"');
    expect(finance).not.toContain("const FIELD_STYLE");

    const imports = readRepo("src/pilot/ProviderImportsPage.tsx");
    expect(imports).toContain("InkSwitch");
    expect(imports).toContain("spark-kpi-band");
    expect(imports).toContain('data-testid="provider-imports-mobile-cards"');
    expect(imports).not.toContain("const FIELD_STYLE");
  });

  it("3 & 6. upgrades Help Center (diagnostics switch + queue search), Knowledge Base, Setup Guide & Receipt Checks", () => {
    const help = readRepo("src/components/pages/help/SparkHelp.tsx");
    expect(help).toContain("LeafTabs");
    expect(help).toContain("InkSwitch");
    expect(help).toContain('data-testid="help-include-diagnostics-switch"');
    expect(help).toContain("PanelSkeleton");
    expect(help).not.toContain("const inputStyle");

    const queue = readRepo("src/components/pages/help/SupportTicketQueuePanel.tsx");
    expect(queue).toContain("LeafTabs");
    expect(queue).toContain('data-testid="support-queue-search-input"');

    const knowledge = readRepo(
      "src/components/pages/help/SparkHelpKnowledgePage.tsx",
    );
    expect(knowledge).toContain("LeafTabs");
    expect(knowledge).toContain("InkSwitch");
    expect(knowledge).toContain("LazyAiMarkdown");
    expect(knowledge).toContain("PanelSkeleton");

    const setup = readRepo("src/components/pages/help/SparkSetupGuide.tsx");
    expect(setup).toContain("LeafTabs");
    expect(setup).not.toContain("const FIELD =");

    const checks = readRepo(
      "src/components/pages/receiptChecks/SparkReceiptChecks.tsx",
    );
    expect(checks).toContain("LeafTabs");
    expect(checks).toContain("InkSwitch");
    expect(checks).not.toContain("const inputStyle");
  });

  it("4. upgrades Recap Templates with KPI band, instant search/filter, and mobile BA field preview", () => {
    const src = readRepo("src/recap/SparkRecapTemplates.tsx");
    expect(src).toContain("SparkPageHeader");
    expect(src).toContain("spark-kpi-band");
    expect(src).toContain("LeafTabs");
    expect(src).toContain("PanelSkeleton");
    expect(src).toContain('data-testid="recap-templates-search-input"');
    expect(src).toContain('data-testid="recap-template-preview-btn"');
    expect(src).toContain('data-testid="recap-template-field-preview"');
    expect(src).not.toContain("const fieldInputStyle");
  });

  it("5. upgrades Missing Recaps with KPI band, LeafTabs, CSV export, and Copy chase list while preserving Wave 5 invariants", () => {
    const src = readRepo("src/recap/SparkRecapsMissing.tsx");
    expect(src).toContain("SparkPageHeader");
    expect(src).toContain("spark-kpi-band");
    expect(src).toContain("LeafTabs");
    expect(src).toContain("PanelSkeleton");
    expect(src).toContain('data-testid="missing-recaps-export-csv-btn"');
    expect(src).toContain('data-testid="missing-recaps-copy-all-chase-btn"');
    expect(src).toContain('data-testid="missing-recaps-search-input"');
    expect(src).toContain('data-testid="missing-recap-copy-chase-btn"');
    expect(src).toContain('lazy(() => import("./DismissedRecapsList"))');
    expect(src).toContain('lazy(() => import("./ImportConnecteamButton"))');
  });

  it("8. lazy-loads SparkSheet across charts, inventory, and finance routes and expands route + Relay prefetch coverage", () => {
    for (const rel of [
      "src/components/charts/ConsumerCharts.tsx",
      "src/components/pages/inventory/SparkInventory.tsx",
      "src/components/pages/inventory/ClientSampleStockPage.tsx",
      "src/pilot/FinanceQueuePage.tsx",
      "src/pilot/PlansAndBillingPage.tsx",
    ]) {
      const src = readRepo(rel);
      expect(src, `${rel} should lazy-load SparkSheet`).toContain(
        'lazy(() => import("@/shared/SparkSheet"))',
      );
      expect(src, `${rel} should not eagerly import SparkSheet`).not.toMatch(
        /^\s*import\s+SparkSheet\s+from\s+["']@\/shared\/SparkSheet["']/m,
      );
    }

    for (const route of [
      "/help-knowledge",
      "/legal-acceptances",
      "/people/pending",
      "/catalogs/store-names",
      "/products/products-list",
      "/users/list",
      "/goals/list",
      "/email-preferences",
      "/recent",
      "/reports/client-recap",
      "/requests/edited",
      "/events/list",
      "/events/edited",
    ]) {
      expect(hasRouteChunkPrefetch(route), route).toBe(true);
    }

    const prefetchRelay = readRepo("src/lib/prefetchHotRelayData.ts");
    expect(prefetchRelay).toContain('path === "/recaps/missing"');
    expect(prefetchRelay).toContain('path === "/recaps/templates"');
    expect(prefetchRelay).toContain('path === "/roi-pacing"');
  });

  it("Mandatory What's New 2026-12-14s70 / 2026-12-14s70o plain-language and client hygiene", () => {
    expect(LATEST_CLIENT_WHATS_NEW_ID >= "2026-12-14s70").toBe(true);
    expect(LATEST_STAFF_WHATS_NEW_ID >= "2026-12-14s70o").toBe(true);
    expect(WHATS_NEW.some((e) => e.id === "2026-12-14s70")).toBe(true);
    expect(WHATS_NEW.some((e) => e.id === "2026-12-14s70o" && e.staffOnly)).toBe(
      true,
    );

    const clientEntry = whatsNewFor(true).find((e) => e.id === "2026-12-14s70");
    expect(clientEntry).toBeDefined();
    const clientBlob = `${clientEntry!.title}\n${clientEntry!.items.join("\n")}`;
    expect(clientBlob).not.toContain("`");
    expect(clientBlob).not.toMatch(/\b(OCR|BA|ambassador|walk-up|check-in|MCP|ops)\b/i);
  });
});
