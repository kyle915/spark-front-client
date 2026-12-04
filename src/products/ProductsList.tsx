import { useMemo, useState } from "react";
import Layout from "@/layout/Layout";
import { useLazyLoadQuery } from "react-relay/hooks";
import { ProductTypesQuery } from "@api/queries/ProductTypesQuery";
import type { ProductTypesQuery as ProductTypesQueryType } from "@api/queries/__generated__/ProductTypesQuery.graphql";
import TenantProductsGrid from "@/products/TenantProductsGrid";
import { useAuthStore } from "@/store/authStore";
import SparkPageHeader from "@/shared/SparkPageHeader";
import { SparkPrimaryLink } from "@/shared/SparkPrimaryButton";
import SparkGhostButton from "@/shared/SparkGhostButton";
import { Filter, FunnelX, Plus } from "lucide-react";

type ProductTypeFilterProps = {
  tenantId: string;
  value: string;
  onChange: (value: string) => void;
};

const ProductTypeFilter = ({
  tenantId,
  value,
  onChange,
}: ProductTypeFilterProps) => {
  const productTypesData = useLazyLoadQuery<ProductTypesQueryType>(
    ProductTypesQuery,
    { filters: { tenantId } }
  );

  const options = useMemo(
    () => [
      { value: "", label: "All types" },
      ...productTypesData.productTypes.edges.map((edge) => ({
        value: edge.node.id,
        label: edge.node.name,
      })),
    ],
    [productTypesData]
  );

  return (
    <div className="w-full sm:w-64">
      <label className="label-mini block mb-1.5">Product type</label>
      <select
        className="spark-input w-full px-3 py-2 text-sm"
        style={{ borderRadius: "var(--spark-radius-control, 8px)" }}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        {options.map((opt) => (
          <option key={opt.value || "all"} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
    </div>
  );
};

const ProductsList = () => {
  const { tenantId } = useAuthStore();

  const [selectedProductTypeId, setSelectedProductTypeId] =
    useState<string>("");

  return (
    <Layout>
      <div className="space-y-6 w-full max-w-[1600px]">
        <SparkPageHeader
          eyebrow="Catalog"
          title="Products & SKUs"
          support="Manage the SKUs available for requests, field check-ins, and recap attribution."
          action={
            <SparkPrimaryLink to="/products/create-product">
              <Plus size={15} strokeWidth={1.75} />
              Add product
            </SparkPrimaryLink>
          }
        />

        <div className="spark-card p-4">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-1.5">
              <Filter size={14} strokeWidth={1.75} style={{ color: "var(--spark-text-meta)" }} />
              <h2 className="text-xs font-semibold" style={{ color: "var(--spark-text-secondary)" }}>
                Filter by category
              </h2>
            </div>

            {selectedProductTypeId ? (
              <SparkGhostButton
                className="!py-1 !px-2.5 !text-xs"
                onClick={() => setSelectedProductTypeId("")}
              >
                <FunnelX size={13} strokeWidth={1.75} />
                Clear filter
              </SparkGhostButton>
            ) : null}
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {tenantId ? (
              <ProductTypeFilter
                tenantId={tenantId}
                value={selectedProductTypeId}
                onChange={setSelectedProductTypeId}
              />
            ) : null}
          </div>
        </div>

        {!tenantId ? (
          <div
            className="spark-card p-5 text-sm"
            style={{ color: "var(--spark-text-secondary)" }}
          >
            Select a workspace in the sidebar to view its product catalog.
          </div>
        ) : (
          <TenantProductsGrid
            tenantId={tenantId}
            productTypeIdFilter={selectedProductTypeId}
            hideTypeFilter
          />
        )}
      </div>
    </Layout>
  );
};

export default ProductsList;
