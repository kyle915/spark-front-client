import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  BUYER_INQUIRY_STATUS_OPTIONS,
  buyerInquiryStatusLabel,
  buyerInquiryStatusStyle,
  normalizeBuyerInquiryStatus,
} from "@/components/pages/client-dashboard/buyerInquiryHelpers";

const root = process.cwd();
const read = (rel: string) => fs.readFileSync(path.join(root, rel), "utf8");

describe("Buyer inquiry pipeline statuses & Store Dossier inquiry form", () => {
  it("normalizes and labels all four buyer inquiry pipeline statuses", () => {
    expect(BUYER_INQUIRY_STATUS_OPTIONS.map((o) => o.value)).toEqual([
      "new",
      "contacted",
      "wave_booked",
      "won",
    ]);
    expect(normalizeBuyerInquiryStatus("NEW")).toBe("new");
    expect(normalizeBuyerInquiryStatus("contacted")).toBe("contacted");
    expect(normalizeBuyerInquiryStatus("wave_booked")).toBe("wave_booked");
    expect(normalizeBuyerInquiryStatus("won")).toBe("won");
    expect(normalizeBuyerInquiryStatus("unknown")).toBe("new");
    expect(normalizeBuyerInquiryStatus(null)).toBe("new");

    expect(buyerInquiryStatusLabel("new")).toBe("New");
    expect(buyerInquiryStatusLabel("contacted")).toBe("Contacted");
    expect(buyerInquiryStatusLabel("wave_booked")).toBe("Wave Booked");
    expect(buyerInquiryStatusLabel("won")).toBe("Won");

    expect(buyerInquiryStatusStyle("won").background).toContain("--spark-ok-bg");
    expect(buyerInquiryStatusStyle("new").background).toContain(
      "--spark-surface-2",
    );
  });

  it("replaces mailto fallback in PublicStoreDossier with inline POST inquiry form and keeps copy summary", () => {
    const src = read("src/public/store/PublicStoreDossier.tsx");
    const cardSrc = read("src/public/pitch/BuyerNextStepCard.tsx");
    expect(src).not.toContain("mailto:");
    expect(src).not.toContain("staffing@igniteproductions.co");
    expect(src).toContain("/api/public/store-dossier/");
    expect(src).toContain('kind="store-dossier"');
    expect(cardSrc).toContain("/api/public/${kind}/");
    expect(cardSrc).toContain("/inquiry");
    expect(cardSrc).toContain("Copy inquiry summary");
    expect(cardSrc).toContain("storesCount");
  });

  it("queries and updates buyer inquiry pipeline statuses in dashboard strip and proof pack sheet", () => {
    const query = read("src/api/queries/PitchDeckQueries.ts");
    expect(query).toContain("statusUpdatedAt");
    expect(query).toContain("statusNote");

    const mut = read("src/api/mutations/UpdateBuyerInquiryStatusMutation.ts");
    expect(mut).toContain("updateBuyerInquiryStatus(");

    const strip = read(
      "src/components/pages/client-dashboard/SharedDeckEngagementStrip.tsx",
    );
    expect(strip).toContain("UpdateBuyerInquiryStatusMutation");
    expect(strip).toContain("BUYER_INQUIRY_STATUS_OPTIONS");

    const sheet = read("src/components/pages/reports/BuyerProofPackSheet.tsx");
    expect(sheet).toContain("updateBuyerInquiryStatus");
    expect(sheet).toContain("BUYER_INQUIRY_STATUS_OPTIONS");
  });
});

describe("Ops Clean Queue, Merge Retailers, Restock Shipment, Recap Deck Notify & 6 unwired mutations", () => {
  it("wires staff-only cross-brand Ops Clean Queue in SparkApprovals behind ErrorBoundary + Suspense", () => {
    const q = read("src/api/queries/OpsCleanRecapQueueQuery.ts");
    expect(q).toContain("opsCleanRecapQueue(");
    expect(q).toContain("oldestPendingDays");

    const page = read("src/components/pages/approvals/SparkApprovals.tsx");
    expect(page).toContain("Ops Clean Queue (All Brands)");
    expect(page).toContain("OpsCleanRecapQueueQuery");
    expect(page).toContain("BulkApproveCleanRecapsMutation");
    expect(page).toContain("<ErrorBoundary fallback={null}>");
    expect(page).toContain("<Suspense fallback={null}>");
    expect(page).toContain("<SparkConfirm");
  });

  it("wires staff-only Merge Duplicate Retailers drawer with SparkConfirm and moved counts", () => {
    const mut = read("src/api/mutations/MergeRetailersMutation.ts");
    expect(mut).toContain("mergeRetailers(");
    expect(mut).toContain("movedEvents");
    expect(mut).toContain("movedRequests");
    expect(mut).toContain("movedRecaps");

    const sheet = read("src/catalogs/components/MergeRetailersSheet.tsx");
    expect(sheet).toContain("MergeRetailersMutation");
    expect(sheet).toContain("SparkConfirm");
    expect(sheet).toContain("events moved");
    expect(sheet).toContain("requests moved");
    expect(sheet).toContain("recaps moved");

    expect(read("src/catalogs/Retailers.tsx")).toContain("MergeRetailersSheet");
    expect(read("src/catalogs/storeNames/SparkStoreNames.tsx")).toContain(
      "MergeRetailersSheet",
    );
  });

  it("wires 1-click Request Restock Shipment across admin and client inventory pages", () => {
    const mut = read("src/api/mutations/RequestRestockShipmentMutation.ts");
    expect(mut).toContain("requestRestockShipment(");

    const sheet = read("src/components/pages/inventory/RequestRestockSheet.tsx");
    expect(sheet).toContain("RequestRestockShipmentMutation");
    expect(sheet).toContain("storageAddress");
    expect(sheet).toContain("estimatedCasesNeeded");

    expect(read("src/components/pages/inventory/SparkInventory.tsx")).toContain(
      "Request Restock",
    );
    expect(
      read("src/components/pages/inventory/ClientSampleStockPage.tsx"),
    ).toContain("Request Restock");
  });

  it("supports Mark Ready & Notify Client alongside silent Mark Ready on recap decks", () => {
    const mut = read("src/api/mutations/ClientRecapDraftMutations.ts");
    expect(mut).toContain("$notifyClient: Boolean!");
    expect(mut).toContain("notifyClient: $notifyClient");

    const draft = read(
      "src/components/pages/client-recap/SparkClientRecapDraft.tsx",
    );
    expect(draft).toContain("Mark Ready & Notify Client");
    expect(draft).toContain('setStatus("ready", false)');
    expect(draft).toContain('setStatus("ready", true)');
  });

  it("wires all 6 previously unwired backend mutations cleanly into Spark UI", () => {
    // 1. acceptWorkspaceInvitation
    expect(
      read("src/api/mutations/AcceptWorkspaceInvitationMutation.ts"),
    ).toContain("acceptWorkspaceInvitation(token: $token)");
    expect(read("src/pilot/WorkspaceInviteAcceptPage.tsx")).toContain(
      "AcceptWorkspaceInvitationMutation",
    );
    expect(read("src/routes/AppRoutes.tsx")).toContain(
      "/workspace-invite/:token",
    );

    // 2. createWorkspaceSharedLink / revokeWorkspaceSharedLink
    const sharedMut = read(
      "src/api/mutations/PilotWorkspaceSharedLinkMutations.ts",
    );
    expect(sharedMut).toContain("createWorkspaceSharedLink(");
    expect(sharedMut).toContain("revokeWorkspaceSharedLink(");
    const wsPage = read("src/pilot/BrandWorkspacePage.tsx");
    expect(wsPage).toContain("Shared Workspace Links");
    expect(wsPage).toContain("workspaceSharePublicUrl");

    // 3. applyBriefingTemplate
    expect(read("src/components/pages/jobs/SparkJobDetail.tsx")).toContain(
      "ApplyBriefingTemplateMutation",
    );

    // 4. allocateSharedVisitCost
    expect(read("src/pilot/DemoCostsPage.tsx")).toContain(
      "PilotMutationsAllocateSharedCostMutation",
    );

    // 5. completeRebookStoreAction
    expect(
      read("src/api/mutations/PilotMutationsCompleteRebookMutation.ts"),
    ).toContain("completeRebookStoreAction(");
    expect(read("src/pilot/BuyerReportPage.tsx")).toContain(
      "PilotMutationsCompleteRebookMutation",
    );

    // 6. createBillingEntity / updateBillingEntity
    const beMut = read("src/api/mutations/BillingEntityMutations.ts");
    expect(beMut).toContain("createBillingEntity(");
    expect(beMut).toContain("updateBillingEntity(");
    expect(
      read("src/components/pages/clients/BillingEntitiesPanel.tsx"),
    ).toContain("CreateBillingEntityMutation");
    expect(
      read("src/components/pages/clients/SparkClientDetail.tsx"),
    ).toContain("BillingEntitiesPanel");
  });
});
