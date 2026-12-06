import { useSparkForm } from "../hooks/useSparkForm";
import { useEffect, useState } from "react";
import FormWizard from "./FormWizard";
import SideSummary from "./SideSummary";
import { Step1Basic, Step2Products, Step4Details, Step3Clients } from "./steps";
import { calculateProgress } from "../utils/calculateProgress";
import { stepFields } from "../utils/stepValidation";
import { useSparkSubmit } from "../hooks";

interface SparkFormProps {
  requestTypes: {
    id: string;
    name: string;
  }[];
  billingEntities: {
    id: string;
    name: string;
  }[];
  onBillingEntitySearch: (value: string) => void;
  states: {
    id: string;
    name: string;
  }[];
  onStateSearch: (value: string) => void;
  onStateChange: (value: string) => void;
  onRetailerSearch: (value: string) => void;
  onNationalRetailerChange: (value: boolean) => void;
  distributors: {
    id: string;
    name: string;
    location?: {
      id: string;
      name: string;
    } | null;
  }[];
  retailers: {
    id: string;
    name: string;
    address?: string | null;
    location?: {
      id: string;
      name: string;
    } | null;
  }[];
  prefersRegionalRetailers?: boolean;
  products: {
    id: string;
    name: string;
    image?: string | null;
    productType: {
      id: string;
      name: string;
    };
  }[];
  productsLoading?: boolean;
  productsHasMore?: boolean;
  productsTotalCount?: number;
  onLoadMoreProducts?: () => void;
  selectedProductTypeId?: string | null;
  onProductTypeChange?: (productTypeId: string | null) => void;
  productTypes: {
    id: string;
    name: string;
  }[];
  tenantId: string;
  requestUrlName: string;
  timeZones: {
    id: string;
    name: string;
    code: string;
    offset: number;
  }[];
}

export default function SparkForm(props: SparkFormProps) {
  const {
    requestTypes,
    billingEntities,
    onBillingEntitySearch,
    states,
    onStateSearch,
    onStateChange,
    onRetailerSearch,
    onNationalRetailerChange,
    products,
    productsLoading = false,
    productsHasMore = false,
    productsTotalCount = 0,
    onLoadMoreProducts,
    selectedProductTypeId = null,
    onProductTypeChange,
    productTypes,
    distributors,
    retailers,
    prefersRegionalRetailers = false,
    tenantId,
    requestUrlName,
    timeZones,
  } = props;

  const { control, watch, reset, trigger, setValue } = useSparkForm();
  const values = watch();
  const [resetSignal, setResetSignal] = useState(0);

  useEffect(() => {
    if (prefersRegionalRetailers) setValue("isNationalRetailer", false);
  }, [prefersRegionalRetailers, resetSignal, setValue]);

  const { handleSubmit, loading } = useSparkSubmit(
    tenantId,
    () => {
      reset();
      setResetSignal(Math.random());
    },
    timeZones,
  );

  const steps = [
    {
      title: "Basic Information",
      description: "Tell us about the visit",
      validate: () => trigger(stepFields.step1),
      content: (
        <Step1Basic
          control={control}
          timeZones={timeZones}
          setValue={setValue}
          requestUrlName={requestUrlName}
          billingEntities={billingEntities}
          onBillingEntitySearch={onBillingEntitySearch}
        />
      ),
    },
    {
      title: "Products",
      description: "Choose SKUs",
      validate: () => trigger(stepFields.step2),
      content: (
        <Step2Products
          control={control}
          products={products}
          productsLoading={productsLoading}
          productsHasMore={productsHasMore}
          productsTotalCount={productsTotalCount}
          onLoadMoreProducts={onLoadMoreProducts}
          selectedProductTypeId={selectedProductTypeId}
          onProductTypeChange={onProductTypeChange}
          productTypes={productTypes}
        />
      ),
    },
    {
      title: "Client Details",
      description: "Select distributor, and retailer",
      validate: () => trigger(stepFields.step3),
      content: (
        <Step3Clients
          control={control}
          setValue={setValue}
          requestTypes={requestTypes}
          states={states}
          onStateSearch={onStateSearch}
          onStateChange={onStateChange}
          onRetailerSearch={onRetailerSearch}
          onNationalRetailerChange={onNationalRetailerChange}
          distributors={distributors}
          retailers={retailers}
          requestUrlName={requestUrlName}
        />
      ),
    },
    {
      title: "Extra Details",
      description: "Optional details",
      validate: () => trigger(stepFields.step4),
      content: (
        <Step4Details
          control={control}
          setValue={setValue}
          requestUrlName={requestUrlName}
          values={values}
        />
      ),
    },
  ];

  const mobileSkuCount = Array.isArray(values.skus) ? values.skus.length : 0;

  return (
    <div className="flex flex-col md:flex-row gap-8 w-full max-w-6xl pb-20 md:pb-0">
      <div className="flex-1">
        <FormWizard
          steps={steps}
          onSubmit={() => handleSubmit(values)}
          resetSignal={resetSignal}
          loadingSubmit={loading}
        />
      </div>

      <SideSummary
        values={values}
        progress={calculateProgress(values)}
        productsFull={products}
        timeZones={timeZones}
      />

      {/* Sticky mobile (< md) booking summary bar when SideSummary is below/hidden */}
      <div
        role="region"
        aria-label="Mobile booking summary"
        className="md:hidden fixed bottom-0 left-0 right-0 z-30 px-4 py-3 flex items-center justify-between gap-3 bg-base-100/95 backdrop-blur-md border-t border-base-300/60"
        style={{ paddingBottom: "calc(0.75rem + env(safe-area-inset-bottom, 0px))" }}
      >
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold truncate">
            {values.name || values.retailer || "Activation request"}
          </p>
          <p className="text-[11px] opacity-75 truncate tab-num">
            {values.date ? String(values.date).slice(0, 10) : "Pick date"}
            {values.start_time && values.end_time
              ? ` · ${values.start_time}–${values.end_time}`
              : ""}
            {` · ${mobileSkuCount} ${mobileSkuCount === 1 ? "SKU" : "SKUs"}`}
          </p>
        </div>
        <span className="badge badge-sm badge-outline tab-num shrink-0">
          {Math.round(calculateProgress(values))}% ready
        </span>
      </div>
    </div>
  );
}
