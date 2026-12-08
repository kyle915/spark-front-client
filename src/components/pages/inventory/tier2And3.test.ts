import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { BUDGET_PNL_SUBTABS, HUB_PARENT_BY_PREFIX } from "@/shared/sparkHubNav";
import { routeTitleFor } from "@/layout/routeTitles";
import { COMMAND_PALETTE_ROUTES } from "@/layout/commandPaletteActions";
import { hasRouteChunkPrefetch } from "@/routes/routeChunkPrefetch";
import { activeMobileDockKey } from "@/layout/mobileDockItems";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../../..");

function read(rel: string): string {
  return readFileSync(join(root, rel), "utf8");
}

describe("Tier 2 (#4, #5, #6) & Tier 3 (#7) frontend integration guardrails", () => {
  it("mounts /inventory and /portfolio across routes, sidebar, titles, command palette, and prefetch", () => {
    const routes = read("src/routes/AppRoutes.tsx");
    const sidebar = read("src/layout/SparkSidebar.tsx");
    const picker = read("src/layout/TenantPicker.tsx");

    expect(routes).toContain('path: "/inventory"');
    expect(routes).toContain('path: "/portfolio"');
    expect(sidebar).toContain('to: "/inventory"');
    expect(sidebar).toContain('to: "/portfolio"');
    expect(sidebar).not.toContain('to: "/academy"');
    expect(picker).toContain("Open Portfolio Overview →");

    expect(routeTitleFor("/inventory")?.title).toBe("Inventory & Kits");
    expect(routeTitleFor("/portfolio")?.title).toBe("Portfolio Overview");
    expect(COMMAND_PALETTE_ROUTES.some((r) => r.to === "/inventory")).toBe(true);
    expect(COMMAND_PALETTE_ROUTES.some((r) => r.to === "/portfolio")).toBe(true);
    expect(hasRouteChunkPrefetch("/inventory")).toBe(true);
    expect(hasRouteChunkPrefetch("/portfolio")).toBe(true);
    expect(hasRouteChunkPrefetch("/campaign-cost")).toBe(true);
    expect(activeMobileDockKey("/portfolio")).toBe("home");
    expect(activeMobileDockKey("/campaign-cost")).toBe("reports");
  });

  it("redirects legacy v1 routes cleanly and mounts campaign-cost, theme, and legal acceptances", () => {
    const routes = read("src/routes/AppRoutes.tsx");
    const settings = read("src/components/pages/settings/SparkSettings.tsx");
    const jobs = read("src/components/pages/jobs/SparkJobs.tsx");
    const campaignCost = read("src/components/pages/staffing/SparkCampaignCost.tsx");

    expect(routes).toContain('<Navigate to="/reports" replace />');
    expect(routes).toContain('<Navigate to="/today" replace />');
    expect(routes).toContain('<Navigate to="/account-map" replace />');
    expect(routes).toContain('<Navigate to="/recaps/list" replace />');

    expect(BUDGET_PNL_SUBTABS.some((t) => t.to === "/campaign-cost")).toBe(true);
    const reportsParent = HUB_PARENT_BY_PREFIX.find((p) => p.hubPath === "/reports");
    expect(reportsParent?.prefixes).toContain("/campaign-cost");

    expect(campaignCost).toContain("BUDGET_PNL_SUBTABS");
    expect(campaignCost).toContain("SparkPageHeader");
    expect(settings).toContain('to="/customize-theme"');
    expect(settings).toContain('to="/legal-acceptances"');
    expect(jobs).toContain("stats.open");
    expect(jobs).toContain("stats.fillRate");
  });

  it("wires consumer rebate bulk actions, Venmo/PayPal selector, and store/campaign report ROI", () => {
    const receipts = read("src/components/pages/receipts/SparkReceipts.tsx");
    const upload = read("src/public/receipts/CampaignUpload.tsx");
    const storeProfile = read("src/components/pages/store/SparkStoreProfile.tsx");
    const campaignReport = read("src/reports/CampaignReportView.tsx");

    expect(receipts).toContain("BulkApproveCleanReceiptsMutation");
    expect(receipts).toContain("BulkMarkReceiptsPaidMutation");
    expect(receipts).toContain("ExportReceiptsPaypalMassPayCsvMutation");
    expect(receipts).toContain("Export PayPal Mass Pay CSV");

    expect(upload).toContain('form.append("payoutMethod", payoutMethod)');
    expect(upload).toContain("Venmo @handle");
    expect(upload).toContain("eventToken");

    expect(storeProfile).toContain("Consumer rebates");
    expect(campaignReport).toContain("Consumer rebate redemptions");
  });

  it("wires enterprise webhook replay, payload inspector, edit mode, failure badges, and confirm dialogs", () => {
    const webhooks = read("src/pilot/WebhooksPanel.tsx");
    expect(webhooks).toContain("ReplayWebhookDeliveryMutation");
    expect(webhooks).toContain("Auto-paused after");
    expect(webhooks).toContain("SIGNED PAYLOAD");
    expect(webhooks).toContain("SparkConfirm");
    expect(webhooks).toContain("Edit webhook endpoint");
  });

  it("enforces high-contrast --spark-on-accent on new Inventory & Portfolio accent buttons", () => {
    const inventory = read("src/components/pages/inventory/SparkInventory.tsx");
    const portfolio = read("src/components/pages/portfolio/SparkPortfolio.tsx");
    const pos = read("src/pilot/RetailerPosPage.tsx");

    expect(inventory).not.toContain("#0A0B0D");
    expect(portfolio).not.toContain("#0A0B0D");
    expect(pos).not.toContain("#0A0B0D");
    expect(inventory).toContain("--spark-on-accent");
    expect(pos).toContain("emailDropAddress");
    expect(pos).toContain("SuggestPosAliasesWithAi");
  });
});
