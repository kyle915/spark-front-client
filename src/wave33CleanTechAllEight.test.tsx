import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { WHATS_NEW, whatsNewFor } from "@/layout/whatsNew";
import {
  LATEST_CLIENT_WHATS_NEW_ID,
  LATEST_STAFF_WHATS_NEW_ID,
} from "@/layout/whatsNewBadge";

const readRepo = (relPath: string): string =>
  readFileSync(resolve(__dirname, "..", relPath), "utf8");

describe("Wave 33 — All 8 Shared Primitives, Mobile Analytics, Workflow & Bundle-Splitting Upgrades", () => {
  it("1. upgrades FormInputText, FormTextarea, FormCheckbox, DataTableRelay & columns onto Spark Studio", () => {
    for (const rel of [
      "src/shared/FormInputText.tsx",
      "src/shared/FormTextarea.tsx",
      "src/shared/FormCheckbox.tsx",
    ]) {
      const src = readRepo(rel);
      expect(src, `${rel} should drop DaisyUI form-control`).not.toContain(
        "form-control",
      );
      expect(src, `${rel} should drop label-text`).not.toContain("label-text");
      expect(src, `${rel} should preserve data-testid`).toContain(
        "data-testid={String(name)}",
      );
      expect(src, `${rel} should use semantic --spark-flag-ink`).toContain(
        "--spark-flag-ink",
      );
    }

    const table = readRepo("src/shared/DataTableRelay.tsx");
    expect(table).toContain("ChevronLeft");
    expect(table).toContain("ChevronRight");
    expect(table).toContain("ChevronsLeft");
    expect(table).toContain("ChevronsRight");
    expect(table).not.toContain("text-[11px] font-semibold uppercase");

    const cols = readRepo("src/utils/columns.tsx");
    expect(cols).toContain("spark-popover");
    expect(cols).toContain("chip chip-sm");
    expect(cols).not.toContain("border-base-300");
    expect(cols).not.toContain("badge-outline");
  });

  it("2. unifies Buyer Report, Retailer POS & Brand Workspace with LeafTabs, mobile cards, and Playwright E2E headings", () => {
    const buyer = readRepo("src/pilot/BuyerReportPage.tsx");
    expect(buyer).toContain("LeafTabs");
    expect(buyer).toContain('data-testid="buyer-report-mobile-cards"');
    expect(buyer).toMatch(/Store performance, recommendations & actions/i);
    expect(buyer).not.toContain("const FIELD_STYLE");
    expect(buyer).not.toContain("const PRIMARY_BTN_STYLE");

    const pos = readRepo("src/pilot/RetailerPosPage.tsx");
    expect(pos).toContain("LeafTabs");
    expect(pos).toContain('data-testid="retailer-pos-mobile-cards"');
    expect(pos).toMatch(/Retailer POS sales, lift & ROI/i);
    expect(pos).not.toContain("const FIELD_STYLE");

    const ws = readRepo("src/pilot/BrandWorkspacePage.tsx");
    expect(ws).toContain("LeafTabs");
    expect(ws).toContain("spark-kpi-band");
    expect(ws).toContain('data-testid="brand-workspace-mobile-cards"');
    expect(ws).toContain("workspace and agencies");
    expect(ws).not.toContain("max-w-6xl");
    expect(ws).not.toContain("const FIELD_STYLE");
  });

  it("3. upgrades Event P&L and Campaign Cost onto LeafTabs, margin triage, Margin Brief copy, and mobile cards", () => {
    const pnl = readRepo("src/components/pages/pnl/SparkPnl.tsx");
    expect(pnl).toContain("LeafTabs");
    expect(pnl).toContain("PanelSkeleton");
    expect(pnl).toContain('data-testid="pnl-copy-margin-brief-btn"');
    expect(pnl).toContain('data-testid="pnl-mobile-cards"');
    expect(pnl).not.toContain("const inputStyle");

    const cost = readRepo("src/components/pages/staffing/SparkCampaignCost.tsx");
    expect(cost).toContain("LeafTabs");
    expect(cost).toContain("PanelSkeleton");
    expect(cost).toContain('data-testid="campaign-cost-copy-margin-brief-btn"');
    expect(cost).toContain('data-testid="campaign-cost-mobile-cards"');
    expect(cost).not.toContain("const inputStyle");
  });

  it("4. adds live phone preview + clone workflow to Recap Template Create/Edit builders and Duplicate button on Templates", () => {
    const list = readRepo("src/recap/SparkRecapTemplates.tsx");
    expect(list).toContain('data-testid="recap-template-duplicate-btn"');
    expect(list).toContain("/recaps/templates/new?clone=");

    const studioSrc = readRepo(
      "src/components/pages/recap-templates/RecapTemplateStudio.tsx",
    );
    expect(studioSrc).toContain('data-testid="template-builder-live-preview"');
    for (const rel of [
      "src/components/pages/recap-templates/SparkRecapTemplateCreate.tsx",
      "src/components/pages/recap-templates/SparkRecapTemplateEdit.tsx",
    ]) {
      const src = readRepo(rel);
      expect(src, `${rel} should use SparkPageHeader`).toContain("SparkPageHeader");
      expect(src, `${rel} should use PanelSkeleton`).toContain("PanelSkeleton");
      expect(src, `${rel} should use InkSwitch`).toContain("InkSwitch");
      expect(src, `${rel} should use shared RecapTemplateStudio`).toContain(
        "RecapTemplateStudio",
      );
      expect(src, `${rel} should drop inline inputStyle`).not.toContain(
        "const inputStyle",
      );
    }

    const create = readRepo(
      "src/components/pages/recap-templates/SparkRecapTemplateCreate.tsx",
    );
    expect(create).toContain('searchParams.get("clone")');
  });

  it("5 & 8B. upgrades Client Recap Deck Studio with presets, search, Copy email summary, and dynamic PPTX import", () => {
    const draft = readRepo(
      "src/components/pages/client-recap/SparkClientRecapDraft.tsx",
    );
    expect(draft).toContain('data-testid="client-recap-drafts-search-input"');
    expect(draft).toContain('data-testid="client-recap-copy-email-summary-btn"');
    expect(draft).toContain('import("./clientRecapDeckPptx")');
    expect(draft).not.toMatch(
      /^\s*import\s*\{[^}]*downloadClientRecapDeckPptx[^}]*\}\s*from\s*["']\.\/clientRecapDeckPptx["']/m,
    );
    expect(draft).not.toContain("const fieldStyle");
  });

  it("6 & 7. upgrades Curated Photo Wall batch pinning/wall link and BA Training Hub sticky nav/SKU search", () => {
    const wall = readRepo("src/pilot/PhotoWallPage.tsx");
    expect(wall).toContain("LeafTabs");
    expect(wall).toContain("PanelSkeleton");
    expect(wall).toContain('data-testid="photo-wall-copy-link-btn"');
    expect(wall).toContain('data-testid="photo-wall-select-mode-btn"');
    expect(wall).toContain('data-testid="photo-wall-batch-bar"');
    expect(wall).not.toContain("const FIELD_STYLE");
    expect(wall).not.toContain("bump()");

    const training = readRepo("src/public/training/TrainingHub.tsx");
    expect(training).toContain('data-testid="training-hub-section-nav"');
    expect(training).toContain('data-testid="training-hub-sku-search-input"');
    expect(training).toContain('minHeight: "100dvh"');
    expect(training).toContain("TRAINING_CACHE_PREFIX");
    expect(training).toContain("Offline copy");
  });

  it("8A. lazy-splits EventQuickPeekSheet & MergeRetailersSheet and pre-warms 5 sub-tab Relay queries on hover", () => {
    const cal = readRepo("src/components/pages/calendar/SparkCalendar.tsx");
    expect(cal).toMatch(
      /lazy\(\s*\(\)\s*=>\s*import\("@\/components\/dashboard\/EventQuickPeekSheet"\),?\s*\)/,
    );
    expect(cal).not.toMatch(
      /^\s*import\s+EventQuickPeekSheet\s+from\s+["']@\/components\/dashboard\/EventQuickPeekSheet["']/m,
    );

    const retailers = readRepo("src/catalogs/Retailers.tsx");
    expect(retailers).toMatch(
      /lazy\(\s*\(\)\s*=>\s*import\("\.\/components\/MergeRetailersSheet"\),?\s*\)/,
    );
    const storeNames = readRepo("src/catalogs/storeNames/SparkStoreNames.tsx");
    expect(storeNames).toMatch(
      /lazy\(\s*\(\)\s*=>\s*import\("@\/catalogs\/components\/MergeRetailersSheet"\),?\s*\)/,
    );

    const prefetch = readRepo("src/lib/prefetchHotRelayData.ts");
    for (const route of [
      'path === "/buyer-report"',
      'path === "/retailer-pos"',
      'path === "/demo-costs"',
      'path === "/photo-wall"',
      'path === "/pnl"',
    ]) {
      expect(prefetch, route).toContain(route);
    }
    expect(prefetch).not.toContain('from "@/api/queries/PilotQueries"');
  });

  it("Mandatory What's New 2026-12-14s71 / 2026-12-14s71o plain-language and client hygiene", () => {
    expect(LATEST_CLIENT_WHATS_NEW_ID >= "2026-12-14s71").toBe(true);
    expect(LATEST_STAFF_WHATS_NEW_ID >= "2026-12-14s71o").toBe(true);
    expect(WHATS_NEW.some((e) => e.id === "2026-12-14s71")).toBe(true);
    expect(WHATS_NEW.some((e) => e.id === "2026-12-14s71o" && e.staffOnly)).toBe(
      true,
    );

    const clientEntry = whatsNewFor(true).find((e) => e.id === "2026-12-14s71");
    expect(clientEntry).toBeDefined();
    const clientBlob = `${clientEntry!.title}\n${clientEntry!.items.join("\n")}`;
    expect(clientBlob).not.toContain("`");
    expect(clientBlob).not.toMatch(/\b(OCR|BA|ambassador|walk-up|check-in|MCP|ops)\b/i);
  });
});
