import SparkOverlay from "@/shared/SparkOverlay";
import { Suspense, useEffect, useMemo, useState } from "react";
import { Link } from "react-router";
import { useLazyLoadQuery, useMutation } from "react-relay/hooks";
import { fetchQuery, graphql } from "react-relay";
import { useForm } from "react-hook-form";
import { ProductsQuery } from "@api/queries/ProductsQuery";
import { DeleteProductMutation } from "@api/mutations/DeleteProductMutation";
import { UpdateProductMutation } from "@api/mutations/UpdateProductMutation";
import { SetProductArchivedMutation } from "@api/mutations/SetProductArchivedMutation";
import { RenameCatalogLabelMutation } from "@api/mutations/RenameCatalogLabelMutation";
import { ProductTypesQuery } from "@api/queries/ProductTypesQuery";
import type { ProductTypesQuery as ProductTypesQueryType } from "@api/queries/__generated__/ProductTypesQuery.graphql";
import type { DeleteProductMutation as DeleteProductMutationType } from "@api/mutations/__generated__/DeleteProductMutation.graphql";
import type { UpdateProductMutation as UpdateProductMutationType } from "@api/mutations/__generated__/UpdateProductMutation.graphql";
import type { SetProductArchivedMutation as SetProductArchivedMutationType } from "@api/mutations/__generated__/SetProductArchivedMutation.graphql";
import type { RenameCatalogLabelMutation as RenameCatalogLabelMutationType } from "@api/mutations/__generated__/RenameCatalogLabelMutation.graphql";
import type { TenantProductsGridCountsQuery as TenantProductsGridCountsQueryType } from "./__generated__/TenantProductsGridCountsQuery.graphql";
import { useAlertStore } from "@store/alertStore";
import ConfirmationModal from "../shared/ConfirmationModal";
import ImageUpload from "../shared/ImageUpload";
import environment from "@api/relay/environment";
import { PanelSkeleton } from "@/layout/PageSkeletons";
import { LeafTabs, type LeafTabOption } from "@/motion/LeafTabs";
import {
  Archive,
  ArchiveRestore,
  ArrowUpRight,
  Edit,
  ImageOff,
  Loader2,
  Trash2,
} from "lucide-react";

export type ProductArchiveFilter = "active" | "archived" | "all";
export type ProductsViewMode = "grid" | "table";

type ProductNode = {
  id: string;
  name: string;
  description?: string | null;
  image?: string | null;
  isArchived?: boolean | null;
  archivedAt?: string | null;
  productType?: {
    id: string;
    name: string;
  } | null;
};

type ProductsQueryType = {
  response: {
    products?: {
      totalCount?: number | null;
      pageInfo?: {
        hasNextPage?: boolean | null;
        hasPreviousPage?: boolean | null;
        startCursor?: string | null;
        endCursor?: string | null;
      } | null;
      edges?: ({ node?: ProductNode | null } | null)[] | null;
    } | null;
  };
  variables: {
    first?: number | null;
    after?: string | null;
    last?: number | null;
    before?: string | null;
    q?: string | null;
    filters?: {
      tenantId?: string | null;
      tenantUuid?: string | null;
      clientMutationId?: string | null;
      productTypeId?: string | null;
      isArchived?: boolean | null;
      includeArchived?: boolean | null;
    } | null;
  };
};

type TenantProductsGridProps = {
  tenantId: string;
  onDeleted?: () => void;
  refreshKey?: number;
  onUpdated?: () => void;
  productTypeIdFilter?: string;
  statusFilter?: ProductArchiveFilter;
  onStatusFilterChange?: (next: ProductArchiveFilter) => void;
  searchQuery?: string;
  viewMode?: ProductsViewMode;
  missingImageOnly?: boolean;
  onMissingImageOnlyChange?: (next: boolean) => void;
  hideTypeFilter?: boolean;
  hideStatusFilter?: boolean;
};

type DeleteProductProps = {
  productId: string;
  productName: string;
  onDeleted: () => void;
};

const PAGE_SIZE = 9;

const CountsQuery = graphql`
  query TenantProductsGridCountsQuery($tenantId: ID!) {
    activeProducts: products(
      first: 1
      filters: { tenantId: $tenantId, isArchived: false }
    ) {
      totalCount
    }
    archivedProducts: products(
      first: 1
      filters: { tenantId: $tenantId, isArchived: true }
    ) {
      totalCount
    }
  }
`;

const DeleteProductButton = ({
  productId,
  productName,
  onDeleted,
}: DeleteProductProps) => {
  const { showAlert } = useAlertStore();
  const [commitDelete, isDeleting] = useMutation<DeleteProductMutationType>(
    DeleteProductMutation
  );
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);

  const handleDelete = () => {
    commitDelete({
      variables: { input: { id: productId } },
      onCompleted: (response) => {
        const deleteResp = response.deleteProduct;
        if (deleteResp?.success) {
          showAlert(deleteResp.message, "success");
          onDeleted();
        } else {
          showAlert(deleteResp?.message ?? "Failed to delete product", "error");
        }
      },
      onError: (error) => {
        showAlert(`Error deleting product: ${error.message}`, "error");
      },
    });
  };

  return (
    <>
      <button
        type="button"
        className="spark-btn-ghost !p-1.5 disabled:opacity-50 disabled:cursor-not-allowed"
        style={{ color: "var(--spark-danger-ink, #ef5a2a)" }}
        onClick={() => setIsConfirmOpen(true)}
        disabled={isDeleting}
        title={`Delete ${productName}`}
        aria-label={`Delete ${productName}`}
      >
        {isDeleting ? (
          <Loader2
            size={15}
            strokeWidth={1.75}
            className="animate-spin"
            aria-hidden="true"
          />
        ) : (
          <Trash2 size={15} strokeWidth={1.75} aria-hidden="true" />
        )}
      </button>
      <ConfirmationModal
        isOpen={isConfirmOpen}
        onClose={() => setIsConfirmOpen(false)}
        onConfirm={handleDelete}
        title="Delete product"
        message={`Permanently delete "${productName}"? If historical requests or recaps reference this SKU, archive it instead to keep attribution intact.`}
        confirmText="Delete"
        cancelText="Cancel"
        confirmButtonClass="btn-error"
      />
    </>
  );
};

const ArchiveProductButton = ({
  product,
  onChanged,
  compact = false,
}: {
  product: ProductNode;
  onChanged: () => void;
  compact?: boolean;
}) => {
  const { showAlert } = useAlertStore();
  const [commitArchive, isArchiving] =
    useMutation<SetProductArchivedMutationType>(SetProductArchivedMutation);
  const archived = Boolean(product.isArchived);

  const toggleArchive = () => {
    commitArchive({
      variables: {
        input: {
          id: product.id,
          archived: !archived,
        },
      },
      onCompleted: (response) => {
        const resp = response.setProductArchived;
        if (resp?.success) {
          showAlert(
            resp.message ||
              (!archived
                ? "SKU archived — hidden from new pickers."
                : "SKU restored to active pickers."),
            "success"
          );
          onChanged();
        } else {
          showAlert(resp?.message ?? "Unable to update SKU archive state.", "error");
        }
      },
      onError: (err) => {
        showAlert(err.message || "Unable to update SKU archive state.", "error");
      },
    });
  };

  return (
    <button
      type="button"
      onClick={toggleArchive}
      disabled={isArchiving}
      className={
        compact
          ? "spark-btn-ghost !px-2.5 !py-1.5 !text-xs font-semibold disabled:opacity-50"
          : "spark-btn-ghost !px-3 !py-1.5 !text-xs font-semibold disabled:opacity-50"
      }
      style={{
        background: archived ? "var(--spark-surface)" : "var(--spark-surface-2)",
        color: archived ? "var(--spark-text)" : "var(--spark-text-secondary)",
      }}
      title={
        archived
          ? `Restore ${product.name} to Request & BA Check-In pickers`
          : `Archive ${product.name} (hide from new pickers, keep historical recaps)`
      }
    >
      {archived ? (
        <>
          <ArchiveRestore size={14} strokeWidth={1.75} aria-hidden="true" />
          {isArchiving ? "Restoring…" : "Restore"}
        </>
      ) : (
        <>
          <Archive size={14} strokeWidth={1.75} aria-hidden="true" />
          {isArchiving ? "Archiving…" : "Archive"}
        </>
      )}
    </button>
  );
};

type EditProductFormValues = {
  name: string;
  productTypeId: string;
  description: string;
};

type GetUploadUrlQueryType = {
  response: {
    getUploadUrl?: {
      uploadUrl: string;
      blobName: string;
    } | null;
  };
  variables: {
    filePath: string;
    contentType: string;
  };
};

const GetUploadUrlQuery = graphql`
  query TenantProductsGrid_GetUploadUrlQuery(
    $filePath: String!
    $contentType: String!
  ) {
    getUploadUrl(filePath: $filePath, contentType: $contentType) {
      uploadUrl
      blobName
    }
  }
`;

type EditProductModalProps = {
  product: ProductNode;
  tenantId: string;
  onClose: () => void;
  onUpdated: () => void;
};

const EditProductModal = ({
  product,
  tenantId,
  onClose,
  onUpdated,
}: EditProductModalProps) => {
  const { showAlert } = useAlertStore();
  const [commitUpdate, isUpdating] = useMutation<UpdateProductMutationType>(
    UpdateProductMutation
  );
  const [commitArchive, isArchiving] =
    useMutation<SetProductArchivedMutationType>(SetProductArchivedMutation);
  const [commitRename, isRenaming] = useMutation<RenameCatalogLabelMutationType>(
    RenameCatalogLabelMutation
  );
  const [loading, setLoading] = useState(false);
  const [selectedImageFile, setSelectedImageFile] = useState<File | null>(null);
  const [removeImage, setRemoveImage] = useState(false);
  const [localArchived, setLocalArchived] = useState(
    Boolean(product.isArchived)
  );
  const {
    register,
    handleSubmit,
    getValues,
    formState: { errors },
  } = useForm<EditProductFormValues>({
    defaultValues: {
      name: product.name,
      productTypeId: product.productType?.id ?? "",
      description: product.description ?? "",
    },
  });

  const productTypesData = useLazyLoadQuery<ProductTypesQueryType>(
    ProductTypesQuery,
    { filters: { tenantId } },
    { fetchPolicy: "store-and-network" }
  );

  const productTypeOptions = useMemo(
    () =>
      productTypesData.productTypes.edges.map((edge) => ({
        value: edge.node.id,
        label: edge.node.name,
      })),
    [productTypesData]
  );

  const isBusy = loading || isUpdating || isRenaming || isArchiving;

  const handleToggleArchivedInModal = () => {
    const nextArchived = !localArchived;
    commitArchive({
      variables: {
        input: {
          id: product.id,
          archived: nextArchived,
        },
      },
      onCompleted: (resp) => {
        const res = resp.setProductArchived;
        if (res?.success) {
          setLocalArchived(nextArchived);
          showAlert(
            res.message ||
              (nextArchived
                ? "SKU archived — hidden from new pickers."
                : "SKU restored to active pickers."),
            "success"
          );
          onUpdated();
        } else {
          showAlert(res?.message ?? "Unable to update archive status.", "error");
        }
      },
      onError: (err) => showAlert(err.message, "error"),
    });
  };

  const onRename = () => {
    const nextName = getValues("name").trim();
    if (nextName.length < 2) {
      showAlert("Name must be at least 2 characters.", "error");
      return;
    }
    if (nextName === product.name.trim()) {
      showAlert("Change the name, then rename so filed recaps update.", "info");
      return;
    }
    commitRename({
      variables: { input: { productId: product.id, name: nextName } },
      onCompleted: (response) => {
        const payload = response.renameCatalogLabel;
        if (payload?.success) {
          showAlert(
            payload.message ||
              `Renamed. ${payload.recapsUpdated} recaps updated.`,
            "success"
          );
          onUpdated();
          onClose();
        } else {
          showAlert(payload?.message ?? "Couldn't rename this product.", "error");
        }
      },
      onError: (error) => showAlert(error.message, "error"),
    });
  };

  const onSubmit = (values: EditProductFormValues) => {
    setLoading(true);
    const uploadImageIfNeeded = async (): Promise<string | null> => {
      if (selectedImageFile) {
        const timestamp = Date.now();
        const fileName = `products/${timestamp}_${selectedImageFile.name}`;
        const uploadData = await fetchQuery<GetUploadUrlQueryType>(
          environment,
          GetUploadUrlQuery,
          {
            filePath: fileName,
            contentType: selectedImageFile.type,
          }
        ).toPromise();

        const uploadUrl = uploadData?.getUploadUrl?.uploadUrl;
        const blobName = uploadData?.getUploadUrl?.blobName;

        if (!uploadUrl || !blobName) {
          throw new Error("Unable to get upload URL.");
        }

        const uploadResponse = await fetch(uploadUrl, {
          method: "PUT",
          headers: { "Content-Type": selectedImageFile.type },
          body: selectedImageFile,
        });

        if (!uploadResponse.ok) {
          throw new Error("Failed to upload image to storage.");
        }

        return blobName;
      }

      if (removeImage) {
        return null;
      }

      return product.image ?? null;
    };

    uploadImageIfNeeded()
      .then((imageBlob) => {
        commitUpdate({
          variables: {
            input: {
              id: product.id,
              name: values.name,
              productTypeId: values.productTypeId,
              description: values.description.trim() || null,
              tenantId,
              image: imageBlob,
            },
          },
          onCompleted: (response) => {
            const updateResp = response.updateProduct;
            if (updateResp?.success) {
              showAlert(updateResp.message, "success");
              onUpdated();
              onClose();
            } else {
              showAlert(
                updateResp?.message ?? "Failed to update product",
                "error"
              );
            }
            setLoading(false);
          },
          onError: (error) => {
            showAlert(`Error updating product: ${error.message}`, "error");
            setLoading(false);
          },
        });
      })
      .catch((error: unknown) => {
        const message =
          error instanceof Error ? error.message : "Error uploading image.";
        showAlert(message, "error");
        setLoading(false);
      });
  };

  return (
    <SparkOverlay
      onClose={() => {
        if (!isBusy) onClose();
      }}
      saving={isBusy}
      size="md"
      label="Edit product"
    >
      <div>
        <h3 className="font-bold text-lg">Edit product</h3>
        <form className="space-y-4 mt-4" onSubmit={handleSubmit(onSubmit)}>
          <div className="w-full">
            <label className="block mb-1.5">
              <span
                className="text-xs font-medium"
                style={{ color: "var(--spark-text-secondary)" }}
              >
                Name
              </span>
            </label>
            <input
              className="spark-input w-full min-h-10 px-3 py-2 text-sm outline-none"
              style={{
                borderRadius: "var(--spark-radius-control, 8px)",
                ...(errors.name
                  ? { borderColor: "var(--spark-danger-ink, #ef5a2a)" }
                  : undefined),
              }}
              {...register("name", {
                required: "Name is required",
                minLength: { value: 2, message: "Min 2 characters" },
              })}
            />
            {errors.name?.message ? (
              <p
                className="mt-1.5 text-xs font-medium"
                style={{ color: "var(--spark-danger-ink, #ef5a2a)" }}
              >
                {errors.name.message}
              </p>
            ) : null}
          </div>

          <div className="w-full">
            <label className="block mb-1.5">
              <span
                className="text-xs font-medium"
                style={{ color: "var(--spark-text-secondary)" }}
              >
                Product type
              </span>
            </label>
            <select
              className="spark-input w-full min-h-10 px-3 py-2 text-sm outline-none"
              style={{
                borderRadius: "var(--spark-radius-control, 8px)",
                ...(errors.productTypeId
                  ? { borderColor: "var(--spark-danger-ink, #ef5a2a)" }
                  : undefined),
              }}
              {...register("productTypeId", {
                required: "Product type is required",
              })}
            >
              <option value="">Select a type</option>
              {productTypeOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
            {errors.productTypeId?.message ? (
              <p
                className="mt-1.5 text-xs font-medium"
                style={{ color: "var(--spark-danger-ink, #ef5a2a)" }}
              >
                {errors.productTypeId.message}
              </p>
            ) : null}
          </div>

          <div className="w-full">
            <label className="block mb-1.5">
              <span
                className="text-xs font-medium"
                style={{ color: "var(--spark-text-secondary)" }}
              >
                Description
              </span>
            </label>
            <textarea
              rows={3}
              className="spark-input w-full px-3 py-2 text-sm outline-none"
              style={{ borderRadius: "var(--spark-radius-control, 8px)" }}
              placeholder="Short description shown with this product…"
              {...register("description")}
            />
          </div>

          <div
            className="p-3.5 flex items-center justify-between gap-3"
            style={{
              borderRadius: "var(--spark-radius-control, 8px)",
              background: "var(--spark-surface-2)",
              border: "1px solid var(--spark-border)",
            }}
          >
            <div className="min-w-0">
              <p
                className="text-xs font-semibold"
                style={{ color: "var(--spark-text)" }}
              >
                {localArchived
                  ? "Archived SKU — hidden from new pickers"
                  : "Active in Request & Check-In pickers"}
              </p>
              <p
                className="text-xs mt-0.5"
                style={{ color: "var(--spark-text-secondary)" }}
              >
                {localArchived
                  ? "Historical recaps and analytics keep full attribution."
                  : "Archive discontinued or seasonal SKUs instead of renaming."}
              </p>
            </div>
            <button
              type="button"
              disabled={isBusy}
              onClick={handleToggleArchivedInModal}
              className="spark-btn-ghost !px-3 !py-1.5 !text-xs font-semibold shrink-0 disabled:opacity-50"
              style={{
                background: "var(--spark-surface)",
                color: "var(--spark-text)",
              }}
            >
              {localArchived ? (
                <>
                  <ArchiveRestore size={14} strokeWidth={1.75} aria-hidden="true" />
                  {isArchiving ? "Restoring…" : "Restore SKU"}
                </>
              ) : (
                <>
                  <Archive size={14} strokeWidth={1.75} aria-hidden="true" />
                  {isArchiving ? "Archiving…" : "Archive SKU"}
                </>
              )}
            </button>
          </div>

          <ImageUpload
            currentImage={product.image ?? null}
            onImageSelected={(file) => {
              setSelectedImageFile(file);
              setRemoveImage(file === null);
            }}
            onError={(err) => showAlert(err, "error")}
          />

          <div className="spark-overlay-actions">
            <button
              type="button"
              disabled={isBusy}
              onClick={onRename}
              className="spark-overlay-action spark-overlay-action-primary"
            >
              {isRenaming ? "Renaming…" : "Rename and update recaps"}
            </button>
            <button
              type="submit"
              disabled={isBusy}
              className="spark-overlay-action spark-overlay-action-cancel"
            >
              {isBusy && !isRenaming && !isArchiving ? "Saving…" : "Save"}
            </button>
            <button
              type="button"
              disabled={isBusy}
              className="spark-overlay-action spark-overlay-action-cancel disabled:opacity-50"
              onClick={onClose}
            >
              Cancel
            </button>
          </div>
        </form>
      </div>
    </SparkOverlay>
  );
};

const TenantProductsGridInner = ({
  tenantId,
  onDeleted,
  refreshKey = 0,
  onUpdated,
  productTypeIdFilter,
  statusFilter,
  onStatusFilterChange,
  searchQuery = "",
  viewMode = "grid",
  missingImageOnly,
  onMissingImageOnlyChange,
  hideTypeFilter = false,
  hideStatusFilter = false,
}: TenantProductsGridProps) => {
  const [fetchKey, setFetchKey] = useState(0);
  const [editingProduct, setEditingProduct] = useState<ProductNode | null>(
    null
  );
  const [selectedProductTypeId, setSelectedProductTypeId] = useState<string>(
    productTypeIdFilter ?? ""
  );
  const [internalStatusFilter, setInternalStatusFilter] =
    useState<ProductArchiveFilter>(statusFilter ?? "active");
  const effectiveStatusFilter = statusFilter ?? internalStatusFilter;
  const [internalMissingImageOnly, setInternalMissingImageOnly] =
    useState<boolean>(Boolean(missingImageOnly));
  const effectiveMissingImageOnly =
    missingImageOnly ?? internalMissingImageOnly;

  const [currentPage, setCurrentPage] = useState(1);
  const [pagination, setPagination] = useState<{
    first: number | null;
    after: string | null;
    last: number | null;
    before: string | null;
  }>({
    first: PAGE_SIZE,
    after: null,
    last: null,
    before: null,
  });
  const combinedFetchKey = fetchKey + refreshKey;

  useEffect(() => {
    setSelectedProductTypeId(productTypeIdFilter ?? "");
    setPagination({
      first: PAGE_SIZE,
      after: null,
      last: null,
      before: null,
    });
    setCurrentPage(1);
  }, [
    tenantId,
    productTypeIdFilter,
    effectiveStatusFilter,
    searchQuery,
    effectiveMissingImageOnly,
  ]);

  const productTypesData = useLazyLoadQuery<ProductTypesQueryType>(
    ProductTypesQuery,
    { filters: { tenantId } },
    { fetchPolicy: "store-and-network" }
  );

  const countsData = useLazyLoadQuery<TenantProductsGridCountsQueryType>(
    CountsQuery,
    { tenantId },
    { fetchPolicy: "store-and-network", fetchKey: combinedFetchKey }
  );
  const activeCount = countsData?.activeProducts?.totalCount ?? 0;
  const archivedCount = countsData?.archivedProducts?.totalCount ?? 0;

  const productTypeOptions = useMemo(() => {
    const edges = productTypesData?.productTypes?.edges ?? [];
    return [
      { value: "", label: "All categories" },
      ...edges.map((edge) => ({
        value: edge.node.id,
        label: edge.node.name,
      })),
    ];
  }, [productTypesData]);

  const trimmedQ = searchQuery.trim();
  const variables = useMemo(
    () => ({
      first: effectiveMissingImageOnly ? 100 : pagination.first,
      after: effectiveMissingImageOnly ? null : pagination.after,
      last: effectiveMissingImageOnly ? null : pagination.last,
      before: effectiveMissingImageOnly ? null : pagination.before,
      ...(trimmedQ ? { q: trimmedQ } : {}),
      filters: {
        tenantId,
        ...(selectedProductTypeId
          ? { productTypeId: selectedProductTypeId }
          : {}),
        ...(effectiveStatusFilter === "active"
          ? { isArchived: false }
          : effectiveStatusFilter === "archived"
            ? { isArchived: true }
            : { includeArchived: true }),
      },
    }),
    [
      effectiveMissingImageOnly,
      effectiveStatusFilter,
      pagination.after,
      pagination.before,
      pagination.first,
      pagination.last,
      selectedProductTypeId,
      tenantId,
      trimmedQ,
    ]
  );

  const fetchKeyWithPage = useMemo(
    () =>
      `${combinedFetchKey}-${effectiveStatusFilter}-${trimmedQ}-${effectiveMissingImageOnly ? "missing" : "all"}-${currentPage}-${
        pagination.after ?? ""
      }-${pagination.before ?? ""}`,
    [
      combinedFetchKey,
      currentPage,
      effectiveMissingImageOnly,
      effectiveStatusFilter,
      pagination.after,
      pagination.before,
      trimmedQ,
    ]
  );

  const data = useLazyLoadQuery<ProductsQueryType>(ProductsQuery, variables, {
    fetchPolicy: "store-and-network",
    fetchKey: fetchKeyWithPage,
  });

  const products: ProductNode[] = useMemo(
    () =>
      data?.products?.edges?.flatMap(
        (edge: { node?: ProductNode | null } | null) =>
          edge?.node ? [edge.node] : []
      ) ?? [],
    [data]
  );

  const withPackshotCount = useMemo(
    () => products.filter((p) => Boolean(p.image?.trim())).length,
    [products]
  );
  const missingImageCount = products.length - withPackshotCount;

  const visibleProducts = useMemo(
    () =>
      effectiveMissingImageOnly
        ? products.filter((p) => !p.image?.trim())
        : products,
    [effectiveMissingImageOnly, products]
  );

  const pageInfo = data?.products?.pageInfo;
  const totalCount = data?.products?.totalCount ?? 0;
  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));

  const statusTabOptions = useMemo<readonly LeafTabOption<ProductArchiveFilter>[]>(
    () => [
      { key: "active", label: "Active", count: activeCount },
      { key: "archived", label: "Archived", count: archivedCount },
      { key: "all", label: "All", count: activeCount + archivedCount },
    ],
    [activeCount, archivedCount]
  );

  const handleDeleted = () => {
    setFetchKey((prev) => prev + 1);
    onDeleted?.();
  };

  const handleUpdated = () => {
    setFetchKey((prev) => prev + 1);
    onUpdated?.();
  };

  const handleStatusChange = (next: ProductArchiveFilter) => {
    setInternalStatusFilter(next);
    onStatusFilterChange?.(next);
  };

  const handleMissingImageChange = (next: boolean) => {
    setInternalMissingImageOnly(next);
    onMissingImageOnlyChange?.(next);
  };

  const handleNextPage = () => {
    if (!pageInfo?.hasNextPage || !pageInfo.endCursor) {
      return;
    }
    setPagination({
      first: PAGE_SIZE,
      after: pageInfo.endCursor,
      last: null,
      before: null,
    });
    setCurrentPage((prev) => prev + 1);
  };

  const handlePreviousPage = () => {
    if (!pageInfo?.hasPreviousPage || !pageInfo.startCursor) {
      return;
    }
    setPagination({
      first: null,
      after: null,
      last: PAGE_SIZE,
      before: pageInfo.startCursor,
    });
    setCurrentPage((prev) => Math.max(1, prev - 1));
  };

  const handleFilterChange = (value: string) => {
    setSelectedProductTypeId(value);
    setPagination({
      first: PAGE_SIZE,
      after: null,
      last: null,
      before: null,
    });
    setCurrentPage(1);
  };

  const inViewLabel =
    totalCount > products.length
      ? `of ${products.length} on page`
      : `of ${products.length} in view`;

  return (
    <div className="space-y-4">
      {(!hideTypeFilter || !hideStatusFilter) && (
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="flex flex-wrap items-end gap-4">
            {!hideStatusFilter && (
              <div>
                <span className="label-mini block mb-1.5">Picker status</span>
                <LeafTabs<ProductArchiveFilter>
                  size="sm"
                  ariaLabel="Filter SKUs by archive status"
                  value={effectiveStatusFilter}
                  onChange={handleStatusChange}
                  options={statusTabOptions}
                />
              </div>
            )}

            {!hideTypeFilter && (
              <label className="w-full sm:w-60 block">
                <span className="label-mini block mb-1.5">Category</span>
                <select
                  className="spark-input w-full px-3 py-2 text-sm"
                  style={{ borderRadius: "var(--spark-radius-control, 8px)" }}
                  value={selectedProductTypeId}
                  onChange={(e) => handleFilterChange(e.target.value)}
                >
                  {productTypeOptions.map((option) => (
                    <option key={option.value || "all"} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
        </div>
      )}

      {/* 4-cell fused catalog KPI band */}
      <div className="spark-kpi-band">
        <div
          className="grid grid-cols-2 lg:grid-cols-4 gap-px"
          style={{ background: "var(--spark-hairline, var(--spark-border))" }}
        >
          <button
            type="button"
            onClick={() => {
              handleMissingImageChange(false);
              handleStatusChange("active");
            }}
            className="text-left px-4 py-3.5 transition-colors cursor-pointer hover:bg-spark-surface-2"
            style={{ background: "var(--spark-surface)" }}
          >
            <p
              className="text-xs font-medium m-0"
              style={{ color: "var(--spark-text-meta)" }}
            >
              Active SKUs
            </p>
            <p
              className="display tab-num text-xl font-bold mt-1 mb-0"
              style={{ color: "var(--spark-text)", letterSpacing: "-0.02em" }}
            >
              {activeCount.toLocaleString()}
            </p>
            <p
              className="text-xs mt-1 mb-0"
              style={{ color: "var(--spark-text-meta)" }}
            >
              Live in pickers
            </p>
          </button>

          <div
            className="px-4 py-3.5"
            style={{ background: "var(--spark-surface)" }}
          >
            <p
              className="text-xs font-medium m-0"
              style={{ color: "var(--spark-text-meta)" }}
            >
              With packshot
            </p>
            <p
              className="display tab-num text-xl font-bold mt-1 mb-0"
              style={{ color: "var(--spark-ok-ink)", letterSpacing: "-0.02em" }}
            >
              {withPackshotCount.toLocaleString()}
            </p>
            <p
              className="text-xs mt-1 mb-0 tab-num"
              style={{ color: "var(--spark-text-meta)" }}
            >
              {products.length > 0
                ? `${Math.round((withPackshotCount / products.length) * 100)}% ${inViewLabel}`
                : "No SKUs in view"}
            </p>
          </div>

          <div
            className="px-4 py-3.5 flex flex-col justify-between"
            style={{ background: "var(--spark-surface)" }}
          >
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => handleMissingImageChange(!effectiveMissingImageOnly)}
                className="text-xs font-medium m-0 cursor-pointer hover:underline text-left"
                style={{ color: "var(--spark-text-meta)" }}
              >
                Missing image
              </button>
              {missingImageCount > 0 ? (
                <Link
                  to="/brand-kit?tab=studio"
                  className="text-[11px] font-semibold inline-flex items-center gap-0.5 hover:underline shrink-0"
                  style={{ color: "var(--spark-link)" }}
                >
                  Visual Studio
                  <ArrowUpRight size={11} strokeWidth={1.75} aria-hidden="true" />
                </Link>
              ) : null}
            </div>
            <p
              className="display tab-num text-xl font-bold mt-1 mb-0"
              style={{
                color:
                  missingImageCount > 0
                    ? "var(--spark-orange)"
                    : "var(--spark-text)",
                letterSpacing: "-0.02em",
              }}
            >
              {missingImageCount.toLocaleString()}
            </p>
            <p
              className="text-xs mt-1 mb-0"
              style={{ color: "var(--spark-text-meta)" }}
            >
              {missingImageCount > 0
                ? effectiveMissingImageOnly
                  ? "Filter active"
                  : "Click to filter missing"
                : "All in-view SKUs covered"}
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              handleMissingImageChange(false);
              handleStatusChange(
                effectiveStatusFilter === "archived" ? "active" : "archived"
              );
            }}
            className="text-left px-4 py-3.5 transition-colors cursor-pointer hover:bg-spark-surface-2"
            style={{ background: "var(--spark-surface)" }}
          >
            <p
              className="text-xs font-medium m-0"
              style={{ color: "var(--spark-text-meta)" }}
            >
              Archived
            </p>
            <p
              className="display tab-num text-xl font-bold mt-1 mb-0"
              style={{ color: "var(--spark-text)", letterSpacing: "-0.02em" }}
            >
              {archivedCount.toLocaleString()}
            </p>
            <p
              className="text-xs mt-1 mb-0"
              style={{ color: "var(--spark-text-meta)" }}
            >
              Hidden from new pickers
            </p>
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs tab-num">
        <span style={{ color: "var(--spark-text-meta)" }}>
          {effectiveMissingImageOnly
            ? `Showing ${visibleProducts.length} SKU${visibleProducts.length === 1 ? "" : "s"} missing a packshot`
            : `Showing ${visibleProducts.length} of ${totalCount}`}
        </span>
        {effectiveMissingImageOnly ? (
          <button
            type="button"
            onClick={() => handleMissingImageChange(false)}
            className="text-xs font-medium hover:underline cursor-pointer"
            style={{ color: "var(--spark-text-secondary)" }}
          >
            Show all packshot states
          </button>
        ) : null}
      </div>

      {visibleProducts.length === 0 ? (
        <div
          className="spark-card p-6 text-sm flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
          style={{ color: "var(--spark-text-secondary)" }}
        >
          <span>
            {effectiveMissingImageOnly
              ? "Every SKU in this view already has a packshot."
              : effectiveStatusFilter === "archived"
                ? "No archived SKUs. Archive discontinued or seasonal products from the Active view to hide them from Request and BA Check-In dropdowns."
                : trimmedQ
                  ? `No SKUs match "${trimmedQ}".`
                  : "No active SKUs found for this filter."}
          </span>
          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            {effectiveMissingImageOnly ? (
              <button
                type="button"
                onClick={() => handleMissingImageChange(false)}
                className="spark-btn-ghost !px-3 !py-1.5 !text-xs font-semibold"
              >
                Show all SKUs
              </button>
            ) : null}
            {!effectiveMissingImageOnly &&
            effectiveStatusFilter !== "all" &&
            archivedCount > 0 ? (
              <button
                type="button"
                onClick={() => handleStatusChange("archived")}
                className="spark-btn-ghost !px-3 !py-1.5 !text-xs font-semibold"
              >
                View {archivedCount} archived
              </button>
            ) : null}
          </div>
        </div>
      ) : viewMode === "table" ? (
        <div className="spark-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr
                  style={{
                    background: "var(--spark-surface-2)",
                    borderBottom: "1px solid var(--spark-hairline, var(--spark-border))",
                  }}
                >
                  <th
                    className="py-2.5 px-4 text-[11px] font-semibold uppercase tracking-wider"
                    style={{ color: "var(--spark-text-meta)" }}
                  >
                    SKU
                  </th>
                  <th
                    className="py-2.5 px-4 text-[11px] font-semibold uppercase tracking-wider"
                    style={{ color: "var(--spark-text-meta)" }}
                  >
                    Category
                  </th>
                  <th
                    className="py-2.5 px-4 text-[11px] font-semibold uppercase tracking-wider"
                    style={{ color: "var(--spark-text-meta)" }}
                  >
                    Packshot
                  </th>
                  <th
                    className="py-2.5 px-4 text-[11px] font-semibold uppercase tracking-wider"
                    style={{ color: "var(--spark-text-meta)" }}
                  >
                    Status
                  </th>
                  <th
                    className="py-2.5 px-4 text-right text-[11px] font-semibold uppercase tracking-wider"
                    style={{ color: "var(--spark-text-meta)" }}
                  >
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-spark-hairline">
                {visibleProducts.map((product) => {
                  const archived = Boolean(product.isArchived);
                  const hasImage = Boolean(product.image?.trim());
                  return (
                    <tr
                      key={product.id}
                      className="spark-row-hover transition-colors"
                      style={{ opacity: archived ? 0.78 : 1 }}
                    >
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-3 min-w-[200px]">
                          <div
                            className="w-10 h-10 shrink-0 overflow-hidden flex items-center justify-center"
                            style={{
                              borderRadius: "var(--spark-radius-control, 8px)",
                              border: "1px solid var(--spark-border)",
                              background: "var(--spark-surface-2)",
                            }}
                          >
                            {hasImage && product.image ? (
                              <img
                                src={product.image}
                                alt={product.name}
                                className="w-full h-full object-cover"
                                style={{
                                  filter: archived ? "grayscale(0.35)" : "none",
                                }}
                              />
                            ) : (
                              <ImageOff
                                size={16}
                                strokeWidth={1.75}
                                style={{
                                  color: "var(--spark-text-meta)",
                                  opacity: 0.55,
                                }}
                                aria-hidden="true"
                              />
                            )}
                          </div>
                          <div className="min-w-0">
                            <p
                              className="font-semibold text-sm leading-snug truncate m-0"
                              style={{ color: "var(--spark-text)" }}
                            >
                              {product.name}
                            </p>
                            {product.description ? (
                              <p
                                className="text-xs truncate max-w-[320px] m-0 mt-0.5"
                                style={{ color: "var(--spark-text-meta)" }}
                              >
                                {product.description}
                              </p>
                            ) : null}
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className="chip chip-sm normal-case tracking-normal"
                          style={{
                            background: "var(--spark-surface-2)",
                            borderColor: "var(--spark-border)",
                            color: "var(--spark-text-secondary)",
                          }}
                        >
                          {product.productType?.name ?? "Uncategorized"}
                        </span>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        {hasImage ? (
                          <span
                            className="chip chip-sm"
                            style={{
                              background: "var(--spark-ok-bg)",
                              borderColor: "var(--spark-ok-border)",
                              color: "var(--spark-ok-ink)",
                            }}
                          >
                            Packshot ready
                          </span>
                        ) : (
                          <div className="inline-flex items-center gap-2">
                            <span className="chip chip-sm chip-orange">
                              Missing
                            </span>
                            <Link
                              to="/brand-kit?tab=studio"
                              className="text-xs font-medium inline-flex items-center gap-0.5 hover:underline"
                              style={{ color: "var(--spark-link)" }}
                            >
                              Studio
                              <ArrowUpRight
                                size={12}
                                strokeWidth={1.75}
                                aria-hidden="true"
                              />
                            </Link>
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        {archived ? (
                          <span className="chip chip-sm chip-muted">
                            Archived
                          </span>
                        ) : (
                          <span
                            className="chip chip-sm"
                            style={{
                              background: "var(--spark-surface-2)",
                              borderColor: "var(--spark-border)",
                              color: "var(--spark-text)",
                            }}
                          >
                            Active
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setEditingProduct(product)}
                            className="spark-btn-ghost !px-2.5 !py-1.5 !text-xs font-semibold"
                            style={{
                              background: "var(--spark-surface)",
                              color: "var(--spark-text)",
                            }}
                          >
                            <Edit size={13} strokeWidth={1.75} aria-hidden="true" />
                            Edit
                          </button>
                          <ArchiveProductButton
                            product={product}
                            onChanged={handleUpdated}
                            compact
                          />
                          <DeleteProductButton
                            productId={product.id}
                            productName={product.name}
                            onDeleted={handleDeleted}
                          />
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
          {visibleProducts.map((product, idx) => {
            const archived = Boolean(product.isArchived);
            const hasImage = Boolean(product.image?.trim());
            return (
              <div
                key={product.id}
                className="spark-card spark-stagger-card p-4 flex flex-col transition-opacity duration-150"
                style={{
                  borderRadius: "var(--spark-radius-card, 12px)",
                  opacity: archived ? 0.78 : 1,
                  animationDelay: `${Math.min(idx, 11) * 35}ms`,
                }}
              >
                <div
                  className="relative overflow-hidden"
                  style={{
                    borderRadius: "var(--spark-radius-control, 8px)",
                    border: "1px solid var(--spark-border)",
                    background: "var(--spark-surface-2)",
                  }}
                >
                  <div className="aspect-square w-full flex flex-col items-center justify-center gap-2">
                    {hasImage && product.image ? (
                      <img
                        src={product.image}
                        alt={product.name}
                        className="w-full h-full object-cover"
                        style={{ filter: archived ? "grayscale(0.35)" : "none" }}
                      />
                    ) : (
                      <>
                        <ImageOff
                          size={32}
                          strokeWidth={1.75}
                          style={{ color: "var(--spark-text-meta)", opacity: 0.45 }}
                          aria-hidden="true"
                        />
                        <Link
                          to="/brand-kit?tab=studio"
                          className="text-xs font-semibold inline-flex items-center gap-1 hover:underline"
                          style={{ color: "var(--spark-link)" }}
                        >
                          Add in Visual Studio
                          <ArrowUpRight size={12} strokeWidth={1.75} aria-hidden="true" />
                        </Link>
                      </>
                    )}
                  </div>
                  {archived ? (
                    <span
                      className="absolute top-2.5 right-2.5 px-2 py-0.5 text-[11px] font-semibold inline-flex items-center gap-1"
                      style={{
                        borderRadius: "6px",
                        background: "var(--spark-surface)",
                        border: "1px solid var(--spark-border)",
                        color: "var(--spark-text-secondary)",
                      }}
                    >
                      <Archive size={11} strokeWidth={1.75} aria-hidden="true" />
                      Archived
                    </span>
                  ) : null}
                </div>

                <div className="mt-3 flex-1 flex flex-col">
                  <div
                    className="font-semibold text-sm leading-snug line-clamp-2"
                    style={{ color: "var(--spark-text)" }}
                  >
                    {product.name}
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                    <span
                      className="px-2 py-0.5 text-[11px] font-medium max-w-full truncate"
                      style={{
                        borderRadius: "6px",
                        background: "var(--spark-surface-2)",
                        border: "1px solid var(--spark-border)",
                        color: "var(--spark-text-secondary)",
                      }}
                      title={product.productType?.name ?? "Uncategorized"}
                    >
                      {product.productType?.name ?? "Uncategorized"}
                    </span>
                  </div>
                  {product.description ? (
                    <p
                      className="mt-2 text-xs line-clamp-2"
                      style={{ color: "var(--spark-text-secondary)" }}
                    >
                      {product.description}
                    </p>
                  ) : null}

                  <div
                    className="mt-auto pt-3.5 flex items-center justify-between gap-2"
                    style={{
                      borderTop: "1px solid var(--spark-border)",
                      marginTop: "14px",
                    }}
                  >
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setEditingProduct(product)}
                        className="spark-btn-ghost !px-2.5 !py-1.5 !text-xs font-semibold"
                        style={{
                          background: "var(--spark-surface)",
                          color: "var(--spark-text)",
                        }}
                      >
                        <Edit size={13} strokeWidth={1.75} aria-hidden="true" />
                        Edit
                      </button>

                      <ArchiveProductButton
                        product={product}
                        onChanged={handleUpdated}
                        compact
                      />
                    </div>

                    <DeleteProductButton
                      productId={product.id}
                      productName={product.name}
                      onDeleted={handleDeleted}
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {!effectiveMissingImageOnly &&
      (totalPages > 1 || pageInfo?.hasNextPage || pageInfo?.hasPreviousPage) ? (
        <div className="flex items-center justify-center gap-4 pt-2 pb-4 tab-num">
          <button
            type="button"
            className="spark-btn-ghost !py-1.5 !px-3 !text-xs font-semibold disabled:opacity-45 disabled:cursor-not-allowed"
            onClick={handlePreviousPage}
            disabled={!pageInfo?.hasPreviousPage}
          >
            Previous
          </button>
          <span
            className="text-xs font-medium"
            style={{ color: "var(--spark-text-secondary)" }}
          >
            Page {currentPage} of {Math.max(totalPages, currentPage)}
          </span>
          <button
            type="button"
            className="spark-btn-ghost !py-1.5 !px-3 !text-xs font-semibold disabled:opacity-45 disabled:cursor-not-allowed"
            onClick={handleNextPage}
            disabled={!pageInfo?.hasNextPage}
          >
            Next
          </button>
        </div>
      ) : null}

      {editingProduct ? (
        <EditProductModal
          product={editingProduct}
          tenantId={tenantId}
          onClose={() => setEditingProduct(null)}
          onUpdated={handleUpdated}
        />
      ) : null}
    </div>
  );
};

const TenantProductsGrid = (props: TenantProductsGridProps) => {
  return (
    <Suspense fallback={<PanelSkeleton label="Loading products" />}>
      <TenantProductsGridInner {...props} />
    </Suspense>
  );
};

export default TenantProductsGrid;
