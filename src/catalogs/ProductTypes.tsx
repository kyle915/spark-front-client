import { Suspense, useEffect, useRef } from "react";
import { useLazyLoadQuery, useMutation } from "react-relay/hooks";
import { useForm } from "react-hook-form";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import Layout from "@/layout/Layout";
import SparkPageHeader from "@/shared/SparkPageHeader";
import LoadingButton from "@shared/LoadingButton";
import { ProductTypesQuery } from "@api/queries/ProductTypesQuery";
import type { ProductTypesQuery as ProductTypesQueryType } from "@api/queries/__generated__/ProductTypesQuery.graphql";
import { ProductTypeByIdQuery } from "@api/queries/ProductTypeByIdQuery";
import type { ProductTypeByIdQuery as ProductTypeByIdQueryType } from "@api/queries/__generated__/ProductTypeByIdQuery.graphql";
import { CreateProductTypeMutation } from "@api/mutations/CreateProductTypeMutation";
import type { CreateProductTypeMutation as CreateProductTypeMutationType } from "@api/mutations/__generated__/CreateProductTypeMutation.graphql";
import { UpdateProductTypeMutation } from "@api/mutations/UpdateProductTypeMutation";
import type { UpdateProductTypeMutation as UpdateProductTypeMutationType } from "@api/mutations/__generated__/UpdateProductTypeMutation.graphql";
import { RenameCatalogLabelMutation } from "@api/mutations/RenameCatalogLabelMutation";
import type { RenameCatalogLabelMutation as RenameCatalogLabelMutationType } from "@api/mutations/__generated__/RenameCatalogLabelMutation.graphql";
import { useAlertStore } from "@store/alertStore";
import { useAuthStore } from "@/store/authStore";
import { ArrowLeft, PlusCircle, RefreshCw } from "lucide-react";
import FormInputText from "@/shared/FormInputText";
import { useRelayPagination } from "@/hooks/useRelayPagination";
import Loading from "@/shared/Loading";
import { ProductTypesTableContent } from "./components/ProductTypesTableContent";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";

type ProductTypeFormValues = {
  name: string;
  tenantId: string;
};

type ProductTypeFormProps = {
  defaultValues: ProductTypeFormValues;
  onSubmit: (values: ProductTypeFormValues) => void;
  onRename?: (values: ProductTypeFormValues) => void;
  submitLabel: string;
  isSubmitting?: boolean;
  mode?: "create" | "edit";
};

const ProductTypeForm = ({
  defaultValues,
  onSubmit,
  onRename,
  submitLabel,
  isSubmitting,
  mode = "create",
}: ProductTypeFormProps) => {
  const { control, handleSubmit, reset } = useForm<ProductTypeFormValues>({
    defaultValues,
  });

  const isEdit = mode === "edit";

  useEffect(() => {
    reset(defaultValues);
  }, [defaultValues, reset]);

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="w-full max-w-3xl space-y-5">
      <div>
        <Link
          to="/catalogs/product-types/list"
          className="inline-flex items-center gap-1.5 text-xs font-medium transition hover:opacity-100"
          style={{ color: "var(--spark-text-secondary)" }}
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to list
        </Link>
      </div>

      <SparkPageHeader
        eyebrow="Catalogs"
        title={isEdit ? "Edit Product Type" : "Create Product Type"}
        support={
          isEdit
            ? "Update the name of this product type across your catalog."
            : "Define a new product category for this workspace."
        }
      />

      <div className="spark-card p-6 sm:p-8 space-y-6">
          <section className="space-y-4">
            <div className="flex items-center justify-between">
              <p className="font-semibold text-base">Basic Information</p>
              <span className="text-xs" style={{ color: "var(--spark-text-meta)" }}>
                Required fields
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <FormInputText
                control={control}
                name="name"
                label="Product Type Name"
                placeholder="e.g., Electronics"
                rules={{
                  required: "Name is required",
                  minLength: {
                    value: 2,
                    message: "Name must be at least 2 characters",
                  },
                }}
              />
            </div>
          </section>

          {/* FOOTER ACTIONS */}
          <div className="pt-2 flex items-center justify-end gap-2">
            {onRename ? (
              <button
                type="button"
                disabled={isSubmitting}
                onClick={handleSubmit(onRename)}
                className="spark-press px-3.5 py-2 rounded-[8px] text-xs font-semibold cursor-pointer disabled:opacity-50"
                style={{
                  background: "var(--spark-surface)",
                  border: "1px solid var(--spark-border)",
                  color: "var(--spark-text)",
                }}
              >
                Rename and update recaps
              </button>
            ) : null}
            <LoadingButton
              type="submit"
              loading={isSubmitting}
              text={submitLabel}
            />
          </div>
      </div>
    </form>
  );
};

const PAGE_SIZE = 10;

export function ProductTypesTable({
  tenantId,
  q,
  onRefreshReady,
}: {
  tenantId: string;
  q: string;
  onRefreshReady?: (fn: () => void) => void;
}) {
  const {
    queryRef,
    displayPage,
    isNavigating,
    handlePageLoaded,
    goNext,
    goPrevious,
    goToPage,
    refresh,
  } = useRelayPagination<ProductTypesQueryType>({
    query: ProductTypesQuery,
    pageSize: PAGE_SIZE,
    initialVariables: {
      filters: { tenantId },
      q: q || undefined,
    },
  });

  useEffect(() => {
    onRefreshReady?.(refresh);
  }, [onRefreshReady, refresh]);

  return (
    <Suspense fallback={<Loading />}>
      {queryRef && (
        <ProductTypesTableContent
          queryRef={queryRef}
          currentPage={displayPage}
          pageSize={PAGE_SIZE}
          onNext={goNext}
          onPrevious={goPrevious}
          onGoToPage={goToPage}
          onPageLoaded={handlePageLoaded}
          isNavigating={isNavigating}
        />
      )}
    </Suspense>
  );
}

export function ProductTypesPage() {
  const { tenantId } = useAuthStore();
  const [searchParams, setSearchParams] = useSearchParams();
  const rawQ = searchParams.get("q") ?? "";
  const q = useDebouncedValue(rawQ, 400);

  const refreshRef = useRef<null | (() => void)>(null);

  return (
    <>
      <div className="flex items-center justify-between mb-4 gap-2 flex-wrap">
        <input
          className="spark-input text-xs rounded-[8px] px-3 py-2 w-64"
          placeholder="Search product types…"
          value={rawQ}
          onChange={(e) => {
            const value = e.target.value;
            setSearchParams((prev) => {
              const next = new URLSearchParams(prev);
              if (value) next.set("q", value);
              else next.delete("q");
              return next;
            });
          }}
        />

        <button
          type="button"
          className="spark-press px-3 py-1.5 rounded-[8px] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          style={{
            background: "var(--spark-surface)",
            border: "1px solid var(--spark-border)",
            color: "var(--spark-text)",
          }}
          onClick={() => refreshRef.current?.()}
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Reload
        </button>
      </div>

      <ProductTypesTable
        key={q}
        tenantId={tenantId ?? ""}
        q={q}
        onRefreshReady={(fn) => {
          refreshRef.current = fn;
        }}
      />
    </>
  );
}

export const ProductTypesList = () => {
  const navigate = useNavigate();
  const { tenantId } = useAuthStore();

  return (
    <Layout>
      <SparkPageHeader
        eyebrow="Catalogs"
        title="Product Types"
        support="Manage and organize SKU categories for this workspace."
        className="mb-4"
        action={
          <button
            type="button"
            className="spark-press px-3.5 py-2 rounded-[8px] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            style={{
              background: "var(--spark-lime)",
              color: "var(--spark-on-accent)",
            }}
            onClick={() => navigate("/catalogs/product-types/create")}
          >
            <PlusCircle className="w-4 h-4" />
            New Product Type
          </button>
        }
      />

      {!tenantId ? (
        <div className="spark-studio-banner is-warn">
          <span>Select a workspace to view product types.</span>
        </div>
      ) : (
        <ProductTypesPage />
      )}
    </Layout>
  );
};

export const CreateProductType = () => {
  const { tenantId } = useAuthStore();
  const { showAlert } = useAlertStore();
  const navigate = useNavigate();

  const [commitCreate, isCreating] = useMutation<CreateProductTypeMutationType>(
    CreateProductTypeMutation,
  );

  const initialTenantId = tenantId || "";

  const handleSubmit = (values: ProductTypeFormValues) => {
    commitCreate({
      variables: { input: values },
      onCompleted: (response) => {
        const payload = response.createProductType;
        if (payload?.success) {
          showAlert(payload.message, "success");
          navigate("/catalogs/product-types/list");
        } else {
          showAlert(payload?.message ?? "Error creating product type", "error");
        }
      },
      onError: (error) => {
        showAlert(error.message, "error");
      },
    });
  };

  return (
    <Layout>
      <ProductTypeForm
        defaultValues={{ name: "", tenantId: initialTenantId }}
        onSubmit={handleSubmit}
        submitLabel="Create"
        isSubmitting={isCreating}
      />
    </Layout>
  );
};

export const EditProductType = () => {
  const { uuid } = useParams();
  const navigate = useNavigate();
  const { showAlert } = useAlertStore();
  const data = useLazyLoadQuery<ProductTypeByIdQueryType>(
    ProductTypeByIdQuery,
    { uuid: uuid ?? "" },
    { fetchPolicy: "store-and-network" },
  );

  const productType = data.productType;

  const [commitUpdate, isUpdating] = useMutation<UpdateProductTypeMutationType>(
    UpdateProductTypeMutation,
  );
  const [commitRename, isRenaming] = useMutation<RenameCatalogLabelMutationType>(
    RenameCatalogLabelMutation,
  );

  const handleRename = (values: ProductTypeFormValues) => {
    if (!productType?.id) return;
    if (values.name.trim() === productType.name.trim()) {
      showAlert("Change the name, then rename so filed recaps update.", "info");
      return;
    }
    commitRename({
      variables: {
        input: {
          productTypeId: productType.id,
          name: values.name.trim(),
        },
      },
      onCompleted: (response) => {
        const payload = response.renameCatalogLabel;
        if (payload?.success) {
          showAlert(
            payload.message ||
              `Renamed. ${payload.recapsUpdated} recaps updated.`,
            "success",
          );
          navigate("/catalogs/product-types/list");
        } else {
          showAlert(payload?.message ?? "Couldn't rename this product type.", "error");
        }
      },
      onError: (error) => showAlert(error.message, "error"),
    });
  };

  const handleSubmit = (values: ProductTypeFormValues) => {
    if (!productType?.id) return;

    commitUpdate({
      variables: {
        input: {
          id: productType.id,
          name: values.name,
          tenantId: values.tenantId,
        },
      },
      onCompleted: (response) => {
        const payload = response.updateProductType;
        if (payload?.success) {
          showAlert(payload.message, "success");
          navigate("/catalogs/product-types/list");
        } else {
          showAlert(payload?.message ?? "Error updating product type", "error");
        }
      },
      onError: (error) => {
        showAlert(error.message, "error");
      },
    });
  };

  if (!productType) {
    return (
      <Layout>
        <div className="spark-studio-banner is-error">
          <span>Product type not found.</span>
        </div>
      </Layout>
    );
  }

  return (
    <Layout>
      <ProductTypeForm
        defaultValues={{
          name: productType.name,
          tenantId: productType.tenantId,
        }}
        onSubmit={handleSubmit}
        onRename={handleRename}
        submitLabel="Update"
        isSubmitting={isUpdating || isRenaming}
        mode="edit"
      />
    </Layout>
  );
};
