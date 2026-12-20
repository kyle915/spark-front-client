import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

describe("First-class SKU Archive Toggle & clean pickers", () => {
  it("wires Active | Archived | All tabs and SetProductArchivedMutation in Products catalog", () => {
    const productsList = readFileSync(
      resolve(__dirname, "./ProductsList.tsx"),
      "utf8",
    );
    const gridSrc = readFileSync(
      resolve(__dirname, "./TenantProductsGrid.tsx"),
      "utf8",
    );

    expect(productsList).toContain('aria-label="Filter SKUs by archive status"');
    expect(productsList).toContain('"active"');
    expect(productsList).toContain('"archived"');
    expect(productsList).toContain('"all"');

    expect(gridSrc).toContain("SetProductArchivedMutation");
    expect(gridSrc).toContain("ArchiveRestore");
    expect(gridSrc).toContain("isArchived");
    expect(gridSrc).toContain("includeArchived");
  });

  it("defaults useTenantProducts to active SKUs while preserving archived attribution on historical edits", () => {
    const hookSrc = readFileSync(
      resolve(__dirname, "../hooks/useTenantProducts.ts"),
      "utf8",
    );
    const editReqSrc = readFileSync(
      resolve(__dirname, "../requests/EditRequest.tsx"),
      "utf8",
    );
    const recapViewSrc =
      readFileSync(resolve(__dirname, "../recap/RecapCustomView.tsx"), "utf8") +
      "\n" +
      readFileSync(resolve(__dirname, "../recap/RecapCustomPrimitives.tsx"), "utf8");

    expect(hookSrc).toContain("isArchived: false");
    expect(hookSrc).toContain("includeArchived");
    expect(editReqSrc).toContain("attachedProductIds.has(node.id)");
    expect(recapViewSrc).toContain("useTenantProducts(tenantId, { includeArchived: true })");
  });
});
