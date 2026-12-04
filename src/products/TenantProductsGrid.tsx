import SparkOverlay from "@/shared/SparkOverlay";
import { useEffect, useMemo, useState } from "react";
import { useLazyLoadQuery, useMutation } from "react-relay/hooks";
import { motion } from "framer-motion";
import type { Variants } from "framer-motion";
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
import {
  Archive,
  ArchiveRestore,
  Edit,
  ImageOff,
  Trash2Icon,
} from "lucide-react";

export type ProductArchiveFilter = "active" | "archived" | "all";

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
        className="btn btn-ghost btn-sm text-error"
        onClick={() => setIsConfirmOpen(true)}
        disabled={isDeleting}
        title={`Delete ${productName}`}
      >
        {isDeleting ? (
          <span className="loading loading-spinner loading-sm" />
        ) : (
          <Trash2Icon size={15} strokeWidth={1.75} />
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
          ? "px-2.5 py-1.5 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
          : "px-3 py-1.5 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
      }
      style={{
        borderRadius: "var(--spark-radius-control, 8px)",
        border: "1px solid var(--spark-border)",
        background: archived ? "var(--spark-surface)" : "var(--spark-surface-2)",
        color: archived
          ? "var(--spark-text-primary)"
          : "var(--spark-text-secondary)",
      }}
      title={
        archived
          ? `Restore ${product.name} to Request & BA Check-In pickers`
          : `Archive ${product.name} (hide from new pickers, keep historical recaps)`
      }
    >
      {archived ? (
        <>
          <ArchiveRestore size={14} strokeWidth={1.75} />
          {isArchiving ? "Restoring…" : "Restore"}
        </>
      ) : (
        <>
          <Archive size={14} strokeWidth={1.75} />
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
          <div className="form-control">
            <label className="label">
              <span className="label-text">Name</span>
            </label>
            <input
              className={`input input-bordered w-full ${
                errors.name ? "input-error" : ""
              }`}
              {...register("name", {
                required: "Name is required",
                minLength: { value: 2, message: "Min 2 characters" },
              })}
            />
            {errors.name && (
              <label className="label">
                <span className="label-text-alt text-error">
                  {errors.name.message}
                </span>
              </label>
            )}
          </div>

          <div className="form-control">
            <label className="label">
              <span className="label-text">Product type</span>
            </label>
            <select
              className={`select select-bordered w-full ${
                errors.productTypeId ? "select-error" : ""
              }`}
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
            {errors.productTypeId && (
              <label className="label">
                <span className="label-text-alt text-error">
                  {errors.productTypeId.message}
                </span>
              </label>
            )}
          </div>

          <div className="form-control">
            <label className="label">
              <span className="label-text">Description</span>
            </label>
            <textarea
              rows={3}
              className="textarea textarea-bordered w-full"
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
                style={{ color: "var(--spark-text-primary)" }}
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
              className="px-3 py-1.5 text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-50"
              style={{
                borderRadius: "var(--spark-radius-control, 8px)",
                border: "1px solid var(--spark-border)",
                background: "var(--spark-surface)",
                color: "var(--spark-text-primary)",
              }}
            >
              {localArchived ? (
                <>
                  <ArchiveRestore size={14} strokeWidth={1.75} />
                  {isArchiving ? "Restoring…" : "Restore SKU"}
                </>
              ) : (
                <>
                  <Archive size={14} strokeWidth={1.75} />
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

const TenantProductsGrid = ({
  tenantId,
  onDeleted,
  refreshKey = 0,
  onUpdated,
  productTypeIdFilter,
  statusFilter,
  onStatusFilterChange,
  searchQuery = "",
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
  }, [tenantId, productTypeIdFilter, effectiveStatusFilter, searchQuery]);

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
      first: pagination.first,
      after: pagination.after,
      last: pagination.last,
      before: pagination.before,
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
      `${combinedFetchKey}-${effectiveStatusFilter}-${trimmedQ}-${currentPage}-${
        pagination.after ?? ""
      }-${pagination.before ?? ""}`,
    [
      combinedFetchKey,
      currentPage,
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

  const products: ProductNode[] =
    data?.products?.edges?.flatMap(
      (edge: { node?: ProductNode | null } | null) =>
        edge?.node ? [edge.node] : []
    ) ?? [];

  const pageInfo = data?.products?.pageInfo;
  const totalCount = data?.products?.totalCount ?? 0;
  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));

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

  const gridVariants = {
    hidden: { opacity: 0 },
    visible: {
      opacity: 1,
      transition: {
        staggerChildren: 0.06,
        delayChildren: 0.03,
      },
    },
  };

  const cardVariants: Variants = {
    hidden: { opacity: 0, y: 14 },
    visible: {
      opacity: 1,
      y: 0,
      transition: {
        duration: 0.2,
        ease: [0.16, 1, 0.3, 1],
      },
    },
  };

  return (
    <div className="mt-4">
      {(!hideTypeFilter || !hideStatusFilter) && (
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between mb-4">
          <div className="flex flex-wrap items-end gap-4">
            {!hideStatusFilter && (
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
                      { id: "active", label: "Active", count: activeCount },
                      {
                        id: "archived",
                        label: "Archived",
                        count: archivedCount,
                      },
                      {
                        id: "all",
                        label: "All",
                        count: activeCount + archivedCount,
                      },
                    ] as const
                  ).map((tab) => {
                    const selected = effectiveStatusFilter === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        role="tab"
                        aria-selected={selected}
                        onClick={() => handleStatusChange(tab.id)}
                        className="px-3 py-1.5 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer tabular-nums"
                        style={{
                          borderRadius: "6px",
                          background: selected
                            ? "var(--spark-surface)"
                            : "transparent",
                          color: selected
                            ? "var(--spark-text-primary)"
                            : "var(--spark-text-secondary)",
                        }}
                      >
                        {tab.label}
                        <span
                          className="text-[11px] opacity-70 tabular-nums"
                        >
                          {tab.count}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {!hideTypeFilter && (
              <label className="form-control w-full sm:w-60">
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

      <div className="flex flex-wrap items-center justify-between gap-2 mb-3 text-xs tabular-nums">
        <div
          className="flex items-center gap-3"
          style={{ color: "var(--spark-text-secondary)" }}
        >
          <span>
            <strong style={{ color: "var(--spark-text-primary)" }}>
              {activeCount}
            </strong>{" "}
            active in pickers
          </span>
          {archivedCount > 0 || effectiveStatusFilter !== "active" ? (
            <>
              <span style={{ color: "var(--spark-border)" }}>·</span>
              <button
                type="button"
                onClick={() =>
                  handleStatusChange(
                    effectiveStatusFilter === "archived" ? "active" : "archived"
                  )
                }
                className="underline-offset-2 hover:underline cursor-pointer"
                style={{ color: "var(--spark-text-secondary)" }}
              >
                <strong style={{ color: "var(--spark-text-primary)" }}>
                  {archivedCount}
                </strong>{" "}
                archived
              </button>
            </>
          ) : null}
        </div>
        <span style={{ color: "var(--spark-text-meta)" }}>
          Showing {products.length} of {totalCount}
        </span>
      </div>

      {products.length === 0 ? (
        <div
          className="spark-card p-6 text-sm flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
          style={{ color: "var(--spark-text-secondary)" }}
        >
          <span>
            {effectiveStatusFilter === "archived"
              ? "No archived SKUs. Archive discontinued or seasonal products from the Active view to hide them from Request and BA Check-In dropdowns."
              : trimmedQ
                ? `No SKUs match "${trimmedQ}".`
                : "No active SKUs found for this filter."}
          </span>
          {effectiveStatusFilter !== "all" && archivedCount > 0 ? (
            <button
              type="button"
              onClick={() => handleStatusChange("archived")}
              className="px-3 py-1.5 text-xs font-semibold shrink-0 cursor-pointer"
              style={{
                borderRadius: "var(--spark-radius-control, 8px)",
                border: "1px solid var(--spark-border)",
                background: "var(--spark-surface-2)",
                color: "var(--spark-text-primary)",
              }}
            >
              View {archivedCount} archived
            </button>
          ) : null}
        </div>
      ) : (
        <motion.div
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5 mt-2"
          variants={gridVariants}
          initial="hidden"
          animate="visible"
        >
          {products.map((product) => {
            const archived = Boolean(product.isArchived);
            return (
              <motion.div
                key={product.id}
                variants={cardVariants}
                className="spark-card p-4 flex flex-col transition-all duration-150"
                style={{
                  borderRadius: "var(--spark-radius-card, 12px)",
                  opacity: archived ? 0.78 : 1,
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
                  <div className="aspect-square w-full flex items-center justify-center">
                    {product.image ? (
                      <img
                        src={product.image}
                        alt={product.name}
                        className="w-full h-full object-cover"
                        style={{ filter: archived ? "grayscale(0.35)" : "none" }}
                      />
                    ) : (
                      <ImageOff
                        size={36}
                        strokeWidth={1.5}
                        style={{ color: "var(--spark-text-meta)", opacity: 0.45 }}
                      />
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
                      <Archive size={11} strokeWidth={1.75} />
                      Archived
                    </span>
                  ) : null}
                </div>

                <div className="mt-3 flex-1 flex flex-col">
                  <div
                    className="font-semibold text-sm leading-snug line-clamp-2"
                    style={{ color: "var(--spark-text-primary)" }}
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
                        className="px-2.5 py-1.5 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                        style={{
                          borderRadius: "var(--spark-radius-control, 8px)",
                          border: "1px solid var(--spark-border)",
                          background: "var(--spark-surface)",
                          color: "var(--spark-text-primary)",
                        }}
                      >
                        <Edit size={13} strokeWidth={1.75} />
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
              </motion.div>
            );
          })}
        </motion.div>
      )}

      {totalPages > 1 || pageInfo?.hasNextPage || pageInfo?.hasPreviousPage ? (
        <div className="flex items-center justify-center gap-4 mt-6 mb-6 tabular-nums">
          <button
            type="button"
            className="btn btn-ghost btn-sm border border-base-300"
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
            className="btn btn-ghost btn-sm border border-base-300"
            onClick={handleNextPage}
            disabled={!pageInfo?.hasNextPage}
          >
            Next
          </button>
        </div>
      ) : null}

      {editingProduct && (
        <EditProductModal
          product={editingProduct}
          tenantId={tenantId}
          onClose={() => setEditingProduct(null)}
          onUpdated={handleUpdated}
        />
      )}
    </div>
  );
};

export default TenantProductsGrid;
