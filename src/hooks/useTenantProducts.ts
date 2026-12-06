import { useMemo } from "react";
import { ProductsQuery } from "@/api/queries/ProductsQuery";
import type { ProductsQuery as ProductsQueryType } from "@/api/queries/__generated__/ProductsQuery.graphql";
import { useAllConnectionPages } from "@/hooks/useAllConnectionPages";

/** Product pickers show a brand's whole catalog, up to this many SKUs. */
export const PRODUCT_PICKER_MAX = 1000;

type ProductsConnection = ProductsQueryType["response"]["products"];
export type TenantProduct = NonNullable<
  NonNullable<ProductsConnection["edges"][number]>["node"]
>;

/**
 * A brand's product catalog for the recap & scheduling pickers.
 * Defaults to active SKUs only (`isArchived: false`); pass `{ includeArchived: true }`
 * when editing a historical recap that may already attribute samples to an archived SKU.
 */
export function useTenantProducts(
  tenantId: string | null,
  options?: { includeArchived?: boolean },
): TenantProduct[] {
  const includeArchived = Boolean(options?.includeArchived);
  const filters = useMemo(
    () =>
      tenantId
        ? includeArchived
          ? { tenantId, includeArchived: true }
          : { tenantId, isArchived: false }
        : includeArchived
          ? { includeArchived: true }
          : { isArchived: false },
    [tenantId, includeArchived],
  );
  const { nodes } = useAllConnectionPages<ProductsQueryType, TenantProduct>(
    ProductsQuery,
    { first: PRODUCT_PICKER_MAX, filters },
    (response) => response.products,
  );
  return useMemo(
    () => (includeArchived ? nodes : nodes.filter((n) => !n.isArchived)),
    [includeArchived, nodes],
  );
}
