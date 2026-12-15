import { Suspense, useMemo, useState } from "react";
import Layout from "@/layout/Layout";
import { useLazyLoadQuery } from "react-relay/hooks";
import { ProductTypesQuery } from "@api/queries/ProductTypesQuery";
import type { ProductTypesQuery as ProductTypesQueryType } from "@api/queries/__generated__/ProductTypesQuery.graphql";
import TenantProductsGrid, {
  type ProductArchiveFilter,
  type ProductsViewMode,
} from "@/products/TenantProductsGrid";
import { useAuthStore } from "@/store/authStore";
import SparkPageHeader from "@/shared/SparkPageHeader";
import { SparkPrimaryLink } from "@/shared/SparkPrimaryButton";
import SparkGhostButton, { SparkGhostLink } from "@/shared/SparkGhostButton";
import { LeafTabs, type LeafTabOption } from "@/motion/LeafTabs";
import {
  Archive,
  ArrowUpRight,
  FunnelX,
  ImageOff,
  ImagePlus,
  LayoutGrid,
  Plus,
  Search,
  Table2,
} from "lucide-react";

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
    <div className="w-full sm:w-56">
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

const ARCHIVE_TAB_OPTIONS: readonly LeafTabOption<ProductArchiveFilter>[] = [
  { key: "active", label: "Active" },
  {
    key: "archived",
    label: (
      <span className="inline-flex items-center gap-1.5">
        <Archive size={13} strokeWidth={1.75} aria-hidden="true" />
        Archived
      </span>
    ),
  },
  { key: "all", label: "All SKUs" },
];

const VIEW_MODE_OPTIONS: readonly LeafTabOption<ProductsViewMode>[] = [
  {
    key: "grid",
    label: (
      <span className="inline-flex items-center gap-1.5">
        <LayoutGrid size={13} strokeWidth={1.75} aria-hidden="true" />
        Grid
      </span>
    ),
    title: "Card grid view",
  },
  {
    key: "table",
    label: (
      <span className="inline-flex items-center gap-1.5">
        <Table2 size={13} strokeWidth={1.75} aria-hidden="true" />
        Table
      </span>
    ),
    title: "Compact table view",
  },
];

const ProductsList = () => {
  const { tenantId } = useAuthStore();

  const [selectedProductTypeId, setSelectedProductTypeId] =
    useState<string>("");
  const [statusFilter, setStatusFilter] =
    useState<ProductArchiveFilter>("active");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [missingImageOnly, setMissingImageOnly] = useState<boolean>(false);
  const [viewMode, setViewMode] = useState<ProductsViewMode>("grid");

  const hasCustomFilters =
    Boolean(selectedProductTypeId) ||
    Boolean(searchQuery.trim()) ||
    statusFilter !== "active" ||
    missingImageOnly;

  return (
    <Layout>
      <div className="space-y-6 w-full max-w-[1600px]">
        <SparkPageHeader
          eyebrow="Catalog"
          title="Products & SKUs"
          support="Active SKUs appear in Request and BA Check-In pickers. Archiving a discontinued or seasonal SKU hides it from new dropdowns while keeping all historical recap attribution intact."
          action={
            <div className="flex items-center gap-2 flex-wrap">
              <SparkGhostLink
                to="/brand-kit?tab=studio"
                className="!py-2 !px-3 !text-xs font-semibold"
                title="Clean up raw photos or generate studio packshots in Brand Kit Visual Studio"
              >
                <ImagePlus size={14} strokeWidth={1.75} aria-hidden="true" />
                Visual Studio
              </SparkGhostLink>
              <SparkPrimaryLink to="/products/create-product">
                <Plus size={15} strokeWidth={1.75} aria-hidden="true" />
                Add product
              </SparkPrimaryLink>
            </div>
          }
        />

        <div className="spark-card p-4">
          <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-4">
            <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-end gap-4 flex-1">
              <div aria-label="Filter SKUs by archive status">
                <span className="label-mini block mb-1.5">Picker status</span>
                <LeafTabs<ProductArchiveFilter>
                  size="sm"
                  ariaLabel="Filter SKUs by archive status"
                  value={statusFilter}
                  onChange={setStatusFilter}
                  options={ARCHIVE_TAB_OPTIONS}
                />
              </div>

              {tenantId ? (
                <Suspense
                  fallback={
                    <div className="w-full sm:w-56">
                      <span className="label-mini block mb-1.5">Category</span>
                      <div
                        className="skeleton-block h-[38px] w-full"
                        style={{
                          borderRadius: "var(--spark-radius-control, 8px)",
                        }}
                      />
                    </div>
                  }
                >
                  <ProductTypeFilter
                    tenantId={tenantId}
                    value={selectedProductTypeId}
                    onChange={setSelectedProductTypeId}
                  />
                </Suspense>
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
                    aria-hidden="true"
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

              <div>
                <span className="label-mini block mb-1.5">Packshot</span>
                <button
                  type="button"
                  aria-pressed={missingImageOnly}
                  onClick={() => setMissingImageOnly((prev) => !prev)}
                  className="spark-btn-ghost !py-2 !px-3 !text-xs font-semibold"
                  style={
                    missingImageOnly
                      ? {
                          background: "var(--spark-warn-bg)",
                          borderColor: "var(--spark-warn-border)",
                          color: "var(--spark-text)",
                        }
                      : undefined
                  }
                >
                  <ImageOff
                    size={13}
                    strokeWidth={1.75}
                    style={
                      missingImageOnly
                        ? { color: "var(--spark-orange)" }
                        : undefined
                    }
                    aria-hidden="true"
                  />
                  Missing image
                </button>
              </div>
            </div>

            <div className="flex items-center gap-2.5 flex-wrap self-start xl:self-end">
              {hasCustomFilters ? (
                <SparkGhostButton
                  className="!py-1.5 !px-3 !text-xs font-semibold"
                  onClick={() => {
                    setSelectedProductTypeId("");
                    setSearchQuery("");
                    setStatusFilter("active");
                    setMissingImageOnly(false);
                  }}
                >
                  <FunnelX size={13} strokeWidth={1.75} aria-hidden="true" />
                  Reset filters
                </SparkGhostButton>
              ) : null}

              <LeafTabs<ProductsViewMode>
                size="sm"
                ariaLabel="Switch products layout"
                value={viewMode}
                onChange={setViewMode}
                options={VIEW_MODE_OPTIONS}
              />
            </div>
          </div>

          {missingImageOnly ? (
            <div
              className="mt-4 pt-3 flex flex-wrap items-center justify-between gap-2 text-xs"
              style={{
                borderTop: "1px solid var(--spark-hairline, var(--spark-border))",
                color: "var(--spark-text-secondary)",
              }}
            >
              <span>
                Showing SKUs without a studio packshot. Upload clean imagery or
                remove backgrounds in Brand Kit Visual Studio.
              </span>
              <SparkGhostLink
                to="/brand-kit?tab=studio"
                className="!py-1 !px-2.5 !text-xs font-semibold"
              >
                Open Visual Studio
                <ArrowUpRight size={13} strokeWidth={1.75} aria-hidden="true" />
              </SparkGhostLink>
            </div>
          ) : null}
        </div>

        {!tenantId ? (
          <div className="spark-studio-banner is-warn">
            <span>Select a workspace in the sidebar to view its product catalog.</span>
          </div>
        ) : (
          <TenantProductsGrid
            tenantId={tenantId}
            productTypeIdFilter={selectedProductTypeId}
            statusFilter={statusFilter}
            onStatusFilterChange={setStatusFilter}
            searchQuery={searchQuery}
            viewMode={viewMode}
            missingImageOnly={missingImageOnly}
            onMissingImageOnlyChange={setMissingImageOnly}
            hideTypeFilter
            hideStatusFilter
          />
        )}
      </div>
    </Layout>
  );
};

export default ProductsList;
