import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useLazyLoadQuery, useMutation } from "react-relay/hooks";
import { useForm, type Control } from "react-hook-form";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import Layout from "@/layout/Layout";
import SparkPageHeader from "@/shared/SparkPageHeader";
import LoadingButton from "@/shared/LoadingButton";
import { RetailersQuery } from "@/api/queries/RetailersQuery";
import type { RetailersQuery as RetailersQueryType } from "@/api/queries/__generated__/RetailersQuery.graphql";
import { RetailerByIdQuery } from "@/api/queries/RetailerByIdQuery";
import type { RetailerByIdQuery as RetailerByIdQueryType } from "@/api/queries/__generated__/RetailerByIdQuery.graphql";
import { LocationsQuery } from "@/api/queries/LocationsQuery";
import type { LocationsQuery as LocationsQueryType } from "@/api/queries/__generated__/LocationsQuery.graphql";
import { StatesQuery } from "@/api/queries/StatesQuery";
import type { StatesQuery as StatesQueryType } from "@/api/queries/__generated__/StatesQuery.graphql";
import { CreateRetailerMutation } from "@/api/mutations/CreateRetailerMutation";
import type { CreateRetailerMutation as CreateRetailerMutationType } from "@/api/mutations/__generated__/CreateRetailerMutation.graphql";
import { UpdateRetailerMutation } from "@/api/mutations/UpdateRetailerMutation";
import type { UpdateRetailerMutation as UpdateRetailerMutationType } from "@/api/mutations/__generated__/UpdateRetailerMutation.graphql";
import { useAlertStore } from "@/store/alertStore";
import { useAuthStore } from "@/store/authStore";
import FormAutocomplete from "@/shared/FormAutocomplete";
import FormInputText from "@/shared/FormInputText";
import { useLocationsByState } from "@/requests/hooks/useLocationsByState";
import { ArrowLeft, GitMerge, PlusCircle, RefreshCw, X } from "lucide-react";
import { useRelayPagination } from "@/hooks/useRelayPagination";
import useSparkRole from "@/hooks/useSparkRole";
import Loading from "@/shared/Loading";
import { RetailersTableContent } from "./components/RetailersTableContent";
import { MergeRetailersSheet } from "./components/MergeRetailersSheet";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";

type RetailerFormValues = {
  name: string;
  address: string;
  storeContact: string;
  stateId: string;
  locationId: string;
  tenantId: string;
};

type TenantLocationSelectProps = {
  control: Control<RetailerFormValues>;
  stateId?: string;
  // The retailer's current location (on edit), so its label renders before
  // any search and survives the server-search result swaps below.
  defaultLocation?: { id: string; name: string } | null;
};

const TenantLocationSelect = ({
  control,
  stateId,
  defaultLocation,
}: TenantLocationSelectProps) => {
  // Search locations SERVER-SIDE as the user types (same hook the event
  // form uses). The old approach loaded only the first page for the state
  // and filtered it client-side, so any city past that page (e.g.
  // Jacksonville — ~380th of 946 FL cities) could never be found even
  // though it exists and is correctly linked to the state.
  const { items, setSearchTerm, isLoading } = useLocationsByState<
    { id: string; name: string },
    LocationsQueryType
  >({
    stateId: stateId ?? null,
    queryDocument: LocationsQuery,
    extractNodes: (data) =>
      data.locations?.edges?.flatMap((edge) =>
        edge?.node ? [{ id: edge.node.id, name: edge.node.name }] : [],
      ) ?? [],
    initialItems: defaultLocation ? [defaultLocation] : undefined,
  });

  const locationOptions = useMemo(() => {
    const opts = items.map((l) => ({ label: l.name, value: l.id }));
    // Keep the currently-selected location selectable/visible even when
    // it isn't part of the latest search results.
    if (
      defaultLocation &&
      !opts.some((o) => String(o.value) === String(defaultLocation.id))
    ) {
      opts.unshift({ label: defaultLocation.name, value: defaultLocation.id });
    }
    return opts;
  }, [items, defaultLocation]);

  return (
    <FormAutocomplete
      control={control}
      name="locationId"
      label="Location"
      placeholder="Select a location"
      options={locationOptions}
      onSearch={setSearchTerm}
      loading={isLoading}
      disabled={!stateId}
      rules={{
        required: "Location is required",
      }}
    />
  );
};

export default TenantLocationSelect;

type RetailerFormProps = {
  defaultValues: RetailerFormValues;
  onSubmit: (values: RetailerFormValues) => void;
  submitLabel: string;
  isSubmitting?: boolean;
  mode?: "create" | "edit";
  defaultLocation?: { id: string; name: string } | null;
};

const RetailerForm = ({
  defaultValues,
  onSubmit,
  submitLabel,
  isSubmitting,
  mode = "create",
  defaultLocation,
}: RetailerFormProps) => {
  const { tenantSlug } = useAuthStore();
  const { handleSubmit, watch, reset, setValue, control } =
    useForm<RetailerFormValues>({
      defaultValues,
    });

  const isEdit = mode === "edit";
  const isJeeterTenant = tenantSlug?.toLowerCase() === "jeeter";
  const shouldForceCaliforniaState = mode === "create" && isJeeterTenant;
  const statesData = useLazyLoadQuery<StatesQueryType>(
    StatesQuery,
    { first: 100 },
    { fetchPolicy: "store-and-network" },
  );

  const tenantId = watch("tenantId");
  const stateId = watch("stateId");
  const lastTenantIdRef = useRef(defaultValues.tenantId);
  const lastStateIdRef = useRef(defaultValues.stateId);
  const stateOptions = useMemo(
    () =>
      statesData.states.edges.map((edge) => ({
        label: edge.node.code
          ? `${edge.node.name} (${edge.node.code})`
          : edge.node.name,
        value: edge.node.id,
      })),
    [statesData],
  );
  const californiaStateId = useMemo(
    () =>
      statesData.states.edges.find(
        (edge) =>
          edge.node.name?.toLowerCase() === "california" ||
          edge.node.code?.toLowerCase() === "ca",
      )?.node.id ?? "",
    [statesData],
  );
  const visibleStateOptions = useMemo(() => {
    if (!shouldForceCaliforniaState || !californiaStateId) return stateOptions;
    return stateOptions.filter(
      (stateOption) => stateOption.value === californiaStateId,
    );
  }, [californiaStateId, shouldForceCaliforniaState, stateOptions]);

  useEffect(() => {
    reset(defaultValues);
  }, [defaultValues, reset]);

  useEffect(() => {
    if (tenantId && tenantId !== lastTenantIdRef.current) {
      setValue("locationId", "");
      lastTenantIdRef.current = tenantId;
    }
  }, [tenantId, setValue]);

  useEffect(() => {
    if (stateId !== lastStateIdRef.current) {
      setValue("locationId", "");
      lastStateIdRef.current = stateId;
    }
  }, [stateId, setValue]);

  useEffect(() => {
    if (
      shouldForceCaliforniaState &&
      californiaStateId &&
      stateId !== californiaStateId
    ) {
      setValue("stateId", californiaStateId);
    }
  }, [californiaStateId, setValue, shouldForceCaliforniaState, stateId]);

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="w-full max-w-3xl space-y-5">
      <div>
        <Link
          to="/catalogs/retailers/list"
          className="inline-flex items-center gap-1.5 text-xs font-medium transition hover:opacity-100"
          style={{ color: "var(--spark-text-secondary)" }}
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to list
        </Link>
      </div>

      <SparkPageHeader
        eyebrow="Catalogs"
        title={isEdit ? "Edit Retailer" : "Create Retailer"}
        support={
          isEdit
            ? "Update store address, contact, and market assignment for this retailer."
            : "Add a new retail store account to this workspace."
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

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <FormInputText
              control={control}
              name="name"
              label="Name"
              placeholder="e.g., Retailer Central"
              rules={{
                required: "Name is required",
                minLength: {
                  value: 2,
                  message: "Name must be at least 2 characters",
                },
              }}
            />

            <FormInputText
              control={control}
              name="storeContact"
              label="Store contact"
              placeholder="e.g., +1 555-1234"
              rules={{
                required: "Store contact is required",
                minLength: {
                  value: 2,
                  message: "Store contact must be at least 2 characters",
                },
              }}
            />
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <FormInputText
              control={control}
              name="address"
              label="Address"
              placeholder="e.g., 123 Main St, City, Country"
              rules={{
                required: "Address is required",
                minLength: {
                  value: 4,
                  message: "Address must be at least 4 characters",
                },
              }}
            />

            <FormAutocomplete
              control={control}
              name="stateId"
              label="State"
              placeholder="Select a state"
              options={visibleStateOptions}
              disabled={shouldForceCaliforniaState && !!californiaStateId}
            />
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <TenantLocationSelect
              control={control}
              stateId={stateId}
              defaultLocation={defaultLocation}
            />
          </div>
        </section>

        <div className="pt-2 flex items-center justify-end gap-2">
          <Link
            className="spark-press px-3.5 py-2 rounded-[8px] text-xs font-semibold inline-flex items-center gap-1.5"
            style={{
              background: "var(--spark-surface)",
              border: "1px solid var(--spark-border)",
              color: "var(--spark-text)",
            }}
            to="/catalogs/retailers/list"
          >
            <X className="w-3.5 h-3.5" />
            Cancel
          </Link>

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

export function RetailersTable({
  tenantId,
  q,
  onRefreshReady,
}: {
  tenantId: string;
  q: string;
  onRefreshReady?: (refreshFn: () => void) => void;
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
  } = useRelayPagination<RetailersQueryType>({
    query: RetailersQuery,
    pageSize: PAGE_SIZE,
    initialVariables: {
      filters: { tenantId },
      q: q || undefined,
    },
  });

  // 🔑 Exponer refresh al padre
  useEffect(() => {
    onRefreshReady?.(refresh);
  }, [onRefreshReady, refresh]);

  return (
    <Suspense fallback={<Loading />}>
      {queryRef ? (
        <RetailersTableContent
          queryRef={queryRef}
          currentPage={displayPage}
          pageSize={PAGE_SIZE}
          onNext={goNext}
          onPrevious={goPrevious}
          onGoToPage={goToPage}
          onPageLoaded={handlePageLoaded}
          isNavigating={isNavigating}
        />
      ) : (
        <Loading />
      )}
    </Suspense>
  );
}

export function RetailersPage({
  onRefreshRefReady,
}: {
  onRefreshRefReady?: (refreshFn: () => void) => void;
} = {}) {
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
          placeholder="Search retailers…"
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

      <RetailersTable
        key={q}
        tenantId={tenantId ?? ""}
        q={q}
        onRefreshReady={(fn) => {
          refreshRef.current = fn;
          onRefreshRefReady?.(fn);
        }}
      />
    </>
  );
}

export const RetailersList = () => {
  const navigate = useNavigate();
  const { tenantId } = useAuthStore();
  const { isAdmin } = useSparkRole();
  const [mergeOpen, setMergeOpen] = useState(false);
  const tableRefreshRef = useRef<null | (() => void)>(null);

  return (
    <Layout>
      <SparkPageHeader
        eyebrow="Catalogs"
        title="Retailers"
        support="Manage retail store accounts, contacts, and addresses for this workspace."
        className="mb-4"
        action={
          <div className="flex items-center gap-2 flex-wrap">
            {isAdmin && tenantId ? (
              <button
                type="button"
                className="spark-press px-3 py-2 rounded-[8px] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                style={{
                  background: "var(--spark-surface)",
                  border: "1px solid var(--spark-border)",
                  color: "var(--spark-text)",
                }}
                onClick={() => setMergeOpen(true)}
              >
                <GitMerge className="w-3.5 h-3.5" />
                Merge Duplicate Retailers
              </button>
            ) : null}
            <button
              type="button"
              className="spark-press px-3.5 py-2 rounded-[8px] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              style={{
                background: "var(--spark-lime)",
                color: "var(--spark-on-accent)",
              }}
              onClick={() => navigate("/catalogs/retailers/create")}
            >
              <PlusCircle className="w-4 h-4" />
              New Retailer
            </button>
          </div>
        }
      />

      {!tenantId ? (
        <div className="spark-studio-banner is-warn">
          <span>Select a workspace to view retailers.</span>
        </div>
      ) : (
        <RetailersPage
          onRefreshRefReady={(fn) => {
            tableRefreshRef.current = fn;
          }}
        />
      )}

      {isAdmin ? (
        <MergeRetailersSheet
          open={mergeOpen}
          onOpenChange={setMergeOpen}
          tenantId={tenantId}
          onMerged={() => tableRefreshRef.current?.()}
        />
      ) : null}
    </Layout>
  );
};

export const CreateRetailer = () => {
  const { tenantId } = useAuthStore();
  const { showAlert } = useAlertStore();
  const navigate = useNavigate();
  const [commitCreate, isCreating] = useMutation<CreateRetailerMutationType>(
    CreateRetailerMutation,
  );

  const initialTenantId = tenantId || "";

  const handleSubmit = (values: RetailerFormValues) => {
    const { name, address, storeContact, tenantId, locationId } = values;

    commitCreate({
      variables: {
        input: {
          name,
          address,
          storeContact,
          tenantId,
          locationId,
        },
      },
      onCompleted: (response) => {
        const payload = response.createRetailer;
        if (payload?.success) {
          showAlert(payload.message, "success");
          navigate("/catalogs/retailers/list");
        } else {
          showAlert(payload?.message ?? "Error creating retailer", "error");
        }
      },
      onError: (error) => {
        showAlert(error.message, "error");
      },
    });
  };

  return (
    <Layout>
      <RetailerForm
        defaultValues={{
          name: "",
          address: "",
          storeContact: "",
          stateId: "",
          tenantId: initialTenantId,
          locationId: "",
        }}
        onSubmit={handleSubmit}
        submitLabel="Create"
        isSubmitting={isCreating}
      />
    </Layout>
  );
};

export const EditRetailer = () => {
  const { uuid } = useParams();
  const navigate = useNavigate();
  const { showAlert } = useAlertStore();
  const data = useLazyLoadQuery<RetailerByIdQueryType>(
    RetailerByIdQuery,
    { uuid: uuid ?? "" },
    { fetchPolicy: "store-and-network" },
  );

  const retailer = data.retailer;
  const [commitUpdate, isUpdating] = useMutation<UpdateRetailerMutationType>(
    UpdateRetailerMutation,
  );

  const handleSubmit = (values: RetailerFormValues) => {
    if (!retailer?.id) return;

    commitUpdate({
      variables: {
        input: {
          id: retailer.id,
          name: values.name,
          address: values.address,
          storeContact: values.storeContact,
          tenantId: values.tenantId,
          locationId: values.locationId,
        },
      },
      onCompleted: (response) => {
        const payload = response.updateRetailer;
        if (payload?.success) {
          showAlert(payload.message, "success");
          navigate("/catalogs/retailers/list");
        } else {
          showAlert(payload?.message ?? "Error updating retailer", "error");
        }
      },
      onError: (error) => {
        showAlert(error.message, "error");
      },
    });
  };

  if (!retailer) {
    return (
      <Layout>
        <div className="spark-studio-banner is-error">
          <span>Retailer not found.</span>
        </div>
      </Layout>
    );
  }

  return (
    <Layout>
      <RetailerForm
        defaultValues={{
          name: retailer.name,
          address: retailer.address ?? "",
          storeContact: retailer.storeContact ?? "",
          stateId: "",
          tenantId: retailer.tenantId,
          locationId: retailer.location?.id ?? "",
        }}
        onSubmit={handleSubmit}
        submitLabel="Update"
        isSubmitting={isUpdating}
        mode="edit"
        defaultLocation={
          retailer.location
            ? { id: retailer.location.id, name: retailer.location.name }
            : null
        }
      />
    </Layout>
  );
};
