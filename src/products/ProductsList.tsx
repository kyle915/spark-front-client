import { useMemo, useState } from "react";
import Layout from "@/layout/Layout";
import { useLazyLoadQuery } from "react-relay/hooks";
import { ProductTypesQuery } from "@api/queries/ProductTypesQuery";
import type { ProductTypesQuery as ProductTypesQueryType } from "@api/queries/__generated__/ProductTypesQuery.graphql";
import TenantProductsGrid, {
  type ProductArchiveFilter,
} from "@/products/TenantProductsGrid";
import { useAuthStore } from "@/store/authStore";
import SparkPageHeader from "@/shared/SparkPageHeader";
import { SparkPrimaryLink } from "@/shared/SparkPrimaryButton";
import SparkGhostButton from "@/shared/SparkGhostButton";
import { Archive, FunnelX, Plus, Search } from "lucide-react";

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
      { value: "", label: "All categories" },
      ...productTypesData.productTypes.edges.map((edge) => ({
        value: edge.node.id,
        label: edge.node.name,
      })),
    ],
    [productTypesData]
  );

  return (
    <div className="w-full sm:w-60">
      <label className="label-mini block mb-1.5">Category</label>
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
  const [statusFilter, setStatusFilter] =
    useState<ProductArchiveFilter>("active");
  const [searchQuery, setSearchQuery] = useState<string>("");

  const hasCustomFilters =
    Boolean(selectedProductTypeId) ||
    Boolean(searchQuery.trim()) ||
    statusFilter !== "active";

  return (
    <Layout>
      <div className="space-y-6 w-full max-w-[1600px]">
        <SparkPageHeader
          eyebrow="Catalog"
          title="Products & SKUs"
          support="Active SKUs appear in Request and BA Check-In pickers. Archiving a discontinued or seasonal SKU hides it from new dropdowns while keeping all historical recap attribution intact."
          action={
            <SparkPrimaryLink to="/products/create-product">
              <Plus size={15} strokeWidth={1.75} />
              Add product
            </SparkPrimaryLink>
          }
        />

        <div className="spark-card p-4">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
            <div className="flex flex-col sm:flex-row sm:items-end gap-4 flex-1">
              <div>
                <span className="label-mini block mb-1.5">Picker status</span>
                <div
                  role="tablist"
                  aria-label="Filter SKUs by archive status"
                  className="inline-flex items-center p-1 gap-1"
                  style={{
                    background: "var(--spark-surface-2)",
                    border: "1px solid var(--spark-border)",
                    borderRadius: "var(--spark-radius-control, 8px)",
                  }}
                >
                  {(
                    [
                      { id: "active", label: "Active" },
                      { id: "archived", label: "Archived" },
                      { id: "all", label: "All SKUs" },
                    ] as const
                  ).map((tab) => {
                    const selected = statusFilter === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        role="tab"
                        aria-selected={selected}
                        onClick={() => setStatusFilter(tab.id)}
                        className="px-3 py-1.5 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                        style={{
                          borderRadius: "6px",
                          background: selected
                            ? "var(--spark-surface)"
                            : "transparent",
                          color: selected
                            ? "var(--spark-text-primary)"
                            : "var(--spark-text-secondary)",
                          boxShadow: selected
                            ? "0 1px 2px rgba(0,0,0,0.08)"
                            : "none",
                        }}
                      >
                        {tab.id === "archived" ? (
                          <Archive size={13} strokeWidth={1.75} />
                        ) : null}
                        {tab.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {tenantId ? (
                <ProductTypeFilter
                  tenantId={tenantId}
                  value={selectedProductTypeId}
                  onChange={setSelectedProductTypeId}
                />
              ) : null}

              <div className="w-full sm:w-64">
                <label
                  htmlFor="products-sku-search"
                  className="label-mini block mb-1.5"
                >
                  Search SKU
                </label>
                <div className="relative">
                  <Search
                    size={14}
                    strokeWidth={1.75}
                    className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2"
                    style={{ color: "var(--spark-text-meta)" }}
                  />
                  <input
                    id="products-sku-search"
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Filter by SKU name…"
                    className="spark-input w-full pl-8 pr-3 py-2 text-sm"
                    style={{ borderRadius: "var(--spark-radius-control, 8px)" }}
                  />
                </div>
              </div>
            </div>

            {hasCustomFilters ? (
              <SparkGhostButton
                className="!py-1.5 !px-3 !text-xs self-start lg:self-end"
                onClick={() => {
                  setSelectedProductTypeId("");
                  setSearchQuery("");
                  setStatusFilter("active");
                }}
              >
                <FunnelX size={13} strokeWidth={1.75} />
                Reset filters
              </SparkGhostButton>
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
            statusFilter={statusFilter}
            onStatusFilterChange={setStatusFilter}
            searchQuery={searchQuery}
            hideTypeFilter
            hideStatusFilter
          />
        )}
      </div>
    </Layout>
  );
};

export default ProductsList;
