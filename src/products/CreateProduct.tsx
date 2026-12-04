import { useMemo, useState, Suspense } from "react";
import Layout from "@/layout/Layout";
import { useMutation } from "react-relay/hooks";
import { useLazyLoadQuery } from "react-relay/hooks";
import { fetchQuery, graphql } from "react-relay";
import { CreateProductMutation } from "@api/mutations/CreateProductMutation";
import { ProductTypesQuery } from "@api/queries/ProductTypesQuery";
import type { CreateProductMutation as CreateProductMutationType } from "@api/mutations/__generated__/CreateProductMutation.graphql";
import type { ProductTypesQuery as ProductTypesQueryType } from "@api/queries/__generated__/ProductTypesQuery.graphql";
import type { GraphQLTaggedNode } from "react-relay";
import { useAlertStore } from "@store/alertStore";
import { useForm } from "react-hook-form";
import type { Control } from "react-hook-form";
import FormInputText from "@shared/FormInputText";
import FormTextarea from "@shared/FormTextarea";
import FormAutocomplete from "@shared/FormAutocomplete";
import ImageUpload from "@shared/ImageUpload";
import Loading from "@shared/Loading";
import environment from "@api/relay/environment";
import { useAuthStore } from "@/store/authStore";
import SparkPageHeader from "@/shared/SparkPageHeader";
import SparkPrimaryButton from "@/shared/SparkPrimaryButton";
import { SparkGhostLink } from "@/shared/SparkGhostButton";
import { ArrowLeft, Save } from "lucide-react";

type ProductFormValues = {
  name: string;
  tenantId: string;
  productTypeId: string;
  description: string;
};

type ProductTypeSelectProps = {
  tenantId: string;
  control: Control<ProductFormValues>;
};

const ProductTypeSelect = ({ tenantId, control }: ProductTypeSelectProps) => {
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

  return (
    <FormAutocomplete
      control={control}
      name="productTypeId"
      label="Product Type (optional)"
      placeholder="Leave blank to use the default"
      options={productTypeOptions}
    />
  );
};

const ProductForm = () => {
  const { tenantId } = useAuthStore();
  const [commitCreateProduct, isInFlight] =
    useMutation<CreateProductMutationType>(CreateProductMutation);
  const [loading, setLoading] = useState(false);
  const { showAlert } = useAlertStore();
  const [selectedImageFile, setSelectedImageFile] = useState<File | null>(null);
  const [imageResetKey, setImageResetKey] = useState(0);

  const { control, handleSubmit, reset } = useForm<ProductFormValues>({
    defaultValues: {
      name: "",
      tenantId: tenantId || "",
      productTypeId: "",
      description: "",
    },
  });

  const GetUploadUrlQuery: GraphQLTaggedNode = graphql`
    query CreateProduct_GetUploadUrlQuery(
      $filePath: String!
      $contentType: String!
    ) {
      getUploadUrl(filePath: $filePath, contentType: $contentType) {
        uploadUrl
        blobName
      }
    }
  `;

  type GetUploadUrlQueryType = {
    response: {
      getUploadUrl: {
        uploadUrl: string;
        blobName: string;
      } | null;
    };
    variables: {
      filePath: string;
      contentType: string;
    };
  };

  const uploadImageIfNeeded = async (): Promise<string | null> => {
    if (!selectedImageFile) return null;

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
  };

  const onSubmit = async (formData: ProductFormValues) => {
    setLoading(true);
    let uploadedBlobName: string | null = null;

    try {
      uploadedBlobName = await uploadImageIfNeeded();
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Error uploading image.";
      showAlert(message, "error");
      return;
    }

    commitCreateProduct({
      variables: {
        input: {
          name: formData.name,
          tenantId: tenantId || "",
          // Optional — blank falls back to the tenant's default product type
          // (resolved server-side), so a product can be added with just a name.
          productTypeId: formData.productTypeId || null,
          description: formData.description.trim() || null,
          image: uploadedBlobName,
        },
      },
      onCompleted: (response) => {
        const createProductResponse = response.createProduct;

        if (createProductResponse?.success) {
          showAlert(createProductResponse.message, "success");
          reset({
            name: "",
            tenantId: formData.tenantId,
            productTypeId: "",
            description: "",
          });
          setSelectedImageFile(null);
          setImageResetKey((prev) => prev + 1);
        } else {
          showAlert(
            createProductResponse?.message ?? "Error creating product",
            "error"
          );
        }
      },
      onError: (error) => {
        showAlert(`Error creating product: ${error.message}`, "error");
      },
    });
    setLoading(false);
  };

  const handleImageError = (error: string) => {
    showAlert(error, "error");
  };

  return (
    <Layout>
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-6 max-w-4xl">
        <SparkPageHeader
          eyebrow="Catalog"
          title="Create product"
          support="Add a SKU so it can be selected on requests, field check-ins, and recaps."
          action={
            <SparkGhostLink to="/products/products-list">
              <ArrowLeft size={14} strokeWidth={1.75} />
              Back to products
            </SparkGhostLink>
          }
        />

        <section className="spark-card p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between">
            <p className="font-semibold text-base">Basic information</p>
            <span className="text-xs" style={{ color: "var(--spark-text-meta)" }}>
              Required fields
            </span>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <FormInputText
              control={control}
              name="name"
              placeholder=""
              label="Product Name"
              rules={{
                required: "Product name is required",
                minLength: {
                  value: 2,
                  message: "Product name must be at least 2 characters",
                },
              }}
            />

            {tenantId ? (
              <Suspense fallback={<Loading />}>
                <ProductTypeSelect
                  key={tenantId}
                  tenantId={tenantId}
                  control={control}
                />
              </Suspense>
            ) : (
              <FormAutocomplete
                control={control}
                name="productTypeId"
                label="Product Type"
                options={[]}
                placeholder="Select a tenant first"
                disabled
              />
            )}
          </div>

          <FormTextarea
            control={control}
            name="description"
            label="Description (optional)"
            rows={3}
            placeholder="Short description shown with this product…"
          />
        </section>

        <section className="spark-card p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between">
            <p className="font-semibold text-base">Product image</p>
            <span className="text-xs" style={{ color: "var(--spark-text-meta)" }}>
              Optional
            </span>
          </div>

          <div className="grid grid-cols-1">
            <ImageUpload
              showHelperText={false}
              key={imageResetKey}
              onImageSelected={setSelectedImageFile}
              onError={handleImageError}
            />
          </div>
        </section>

        <div className="flex items-center justify-end gap-2">
          <SparkGhostLink to="/products/products-list">
            Cancel
          </SparkGhostLink>
          <SparkPrimaryButton
            type="submit"
            disabled={isInFlight && loading}
          >
            {loading ? (
              <span>Saving…</span>
            ) : (
              <>
                <Save size={14} strokeWidth={1.75} />
                Create product
              </>
            )}
          </SparkPrimaryButton>
        </div>
      </form>

      {/* <div className="mt-6">
        <h2 className="text-xl font-semibold mb-2">
          Products for selected tenant
        </h2>
        {!tenantId ? (
          <div className="alert alert-warning">
            <span>Select a tenant to view its products.</span>
          </div>
        ) : (
          // <Suspense fallback={<Loading />}>
          <TenantProductsGrid
            tenantId={tenantId}
            refreshKey={productsRefreshKey}
            productTypeIdFilter={selectedProductTypeId}
            hideTypeFilter
          />
          // </Suspense>
        )}
      </div> */}
    </Layout>
  );
};

const CreateProduct = () => {
  return (
    // <Suspense fallback={<Layout><Loading /></Layout>}>
    <ProductForm />
    // </Suspense>
  );
};

export default CreateProduct;
