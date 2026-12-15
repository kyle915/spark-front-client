import { Suspense, useEffect, useMemo, useRef } from "react";
import { useLazyLoadQuery, useMutation } from "react-relay/hooks";
import { useForm } from "react-hook-form";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import Layout from "@/layout/Layout";
import SparkPageHeader from "@/shared/SparkPageHeader";
import LoadingButton from "@shared/LoadingButton";
import { LocationsQuery } from "@api/queries/LocationsQuery";
import type { LocationsQuery as LocationsQueryType } from "@api/queries/__generated__/LocationsQuery.graphql";
import { LocationByIdQuery } from "@api/queries/LocationByIdQuery";
import type { LocationByIdQuery as LocationByIdQueryType } from "@api/queries/__generated__/LocationByIdQuery.graphql";
import { CreateLocationMutation } from "@api/mutations/CreateLocationMutation";
import type { CreateLocationMutation as CreateLocationMutationType } from "@api/mutations/__generated__/CreateLocationMutation.graphql";
import { UpdateLocationMutation } from "@api/mutations/UpdateLocationMutation";
import type { UpdateLocationMutation as UpdateLocationMutationType } from "@api/mutations/__generated__/UpdateLocationMutation.graphql";
import { useAlertStore } from "@store/alertStore";
import { useAuthStore } from "@/store/authStore";
import FormInputText from "@/shared/FormInputText";
import FormAutocomplete from "@shared/FormAutocomplete";
import { StatesQuery } from "@api/queries/StatesQuery";
import type { StatesQuery as StatesQueryType } from "@api/queries/__generated__/StatesQuery.graphql";
import { ArrowLeft, PlusCircle, RefreshCw, Search } from "lucide-react";
import { useRelayPagination } from "@/hooks/useRelayPagination";
import { PanelSkeleton } from "@/layout/PageSkeletons";
import { LocationsTableContent } from "./components/LocationsTableContent";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";

type LocationFormValues = {
  name: string;
  code: string;
  zip: string;
  stateId: string;
};

type LocationFormProps = {
  defaultValues: LocationFormValues;
  onSubmit: (values: LocationFormValues) => void;
  submitLabel: string;
  isSubmitting?: boolean;
  mode?: "create" | "edit";
};

const LocationForm = ({
  defaultValues,
  onSubmit,
  submitLabel,
  isSubmitting,
  mode = "create",
}: LocationFormProps) => {
  const { control, handleSubmit, reset } = useForm<LocationFormValues>({
    defaultValues,
  });

  const isEdit = mode === "edit";

  // States power the required State selector. Without a linked state, a
  // location never appears in the event form's city picker (which filters
  // by state) — the gap this field closes. ~50 rows, so one page covers it.
  const statesData = useLazyLoadQuery<StatesQueryType>(StatesQuery, {
    first: 100,
  });
  const stateOptions = useMemo(
    () =>
      (statesData.states?.edges ?? [])
        .flatMap((e) => (e?.node ? [e.node] : []))
        .map((s) => ({
          value: s.id,
          label: s.code ? `${s.name} (${s.code})` : s.name,
        })),
    [statesData],
  );

  useEffect(() => {
    reset(defaultValues);
  }, [defaultValues, reset]);

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="w-full max-w-3xl space-y-5">
      <div>
        <Link
          to="/catalogs/locations/list"
          className="inline-flex items-center gap-1.5 text-xs font-medium transition hover:opacity-100"
          style={{ color: "var(--spark-text-secondary)" }}
        >
          <ArrowLeft className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
          Back to list
        </Link>
      </div>

      <SparkPageHeader
        eyebrow="Catalogs"
        title={isEdit ? "Edit Location" : "Create Location"}
        support={
          isEdit
            ? "Update city, code, ZIP, and state metadata for this market."
            : "Add a new city/market location for scheduling and reporting."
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
              label="Location Name"
              placeholder="e.g., New York"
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
              name="code"
              label="Location Code"
              placeholder="e.g., NY"
              rules={{
                required: "Code is required",
              }}
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <FormInputText
              control={control}
              name="zip"
              label="ZIP Code"
              placeholder="e.g., 14001"
              rules={{
                required: "ZIP is required",
              }}
            />

            <FormAutocomplete<LocationFormValues>
              control={control}
              name="stateId"
              label="State"
              placeholder="Select state..."
              options={stateOptions}
              rules={{ required: "State is required" }}
            />
          </div>
        </section>

        <div className="pt-2 flex items-center justify-end">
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

export function LocationsTable({
  // tenantId,
  q,
  onRefreshReady,
}: {
  // tenantId: string;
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
  } = useRelayPagination<LocationsQueryType>({
    query: LocationsQuery,
    pageSize: PAGE_SIZE,
    initialVariables: {
      // filters: { tenantId },
      q: q || undefined,
    },
  });

  useEffect(() => {
    onRefreshReady?.(refresh);
  }, [onRefreshReady, refresh]);

  return (
    <Suspense fallback={<PanelSkeleton label="Loading locations" />}>
      {queryRef ? (
        <LocationsTableContent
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
        <PanelSkeleton label="Loading locations" />
      )}
    </Suspense>
  );
}

export function LocationsPage() {
  // const { tenantId } = useAuthStore();
  const [searchParams, setSearchParams] = useSearchParams();
  const rawQ = searchParams.get("q") ?? "";
  const q = useDebouncedValue(rawQ, 400);

  const refreshRef = useRef<null | (() => void)>(null);

  return (
    <>
      <div className="flex items-center justify-between mb-4 gap-2 flex-wrap">
        <div className="relative w-64 max-w-full">
          <Search
            size={14}
            strokeWidth={1.75}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2"
            style={{ color: "var(--spark-text-meta)" }}
            aria-hidden="true"
          />
          <input
            className="spark-input text-xs rounded-[8px] pl-8 pr-3 py-2 w-full"
            placeholder="Search locations…"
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
        </div>

        <button
          type="button"
          className="spark-btn-ghost !py-1.5 !px-3 !text-xs font-semibold"
          onClick={() => refreshRef.current?.()}
        >
          <RefreshCw className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
          Reload
        </button>
      </div>

      <LocationsTable
        key={q}
        // tenantId={tenantId ?? ""}
        q={q}
        onRefreshReady={(fn) => {
          refreshRef.current = fn;
        }}
      />
    </>
  );
}

export const LocationsList = () => {
  const navigate = useNavigate();
  const { tenantId } = useAuthStore();

  return (
    <Layout>
      <SparkPageHeader
        eyebrow="Catalogs"
        title="Locations"
        support="Manage cities, ZIP codes, and markets across your activations."
        className="mb-4"
        action={
          <button
            type="button"
            className="spark-btn-primary !py-2 !px-3.5 !text-xs"
            onClick={() => navigate("/catalogs/locations/create")}
          >
            <PlusCircle className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
            New Location
          </button>
        }
      />

      {!tenantId ? (
        <div className="spark-studio-banner is-warn">
          <span>Select a workspace to view locations.</span>
        </div>
      ) : (
        <LocationsPage />
      )}
    </Layout>
  );
};

export const CreateLocation = () => {
  const { showAlert } = useAlertStore();
  const navigate = useNavigate();
  const [commitCreate, isCreating] = useMutation<CreateLocationMutationType>(
    CreateLocationMutation,
  );

  const handleSubmit = (values: LocationFormValues) => {
    commitCreate({
      variables: {
        input: {
          name: values.name,
          code: values.code,
          zip: values.zip,
          stateId: values.stateId || null,
        },
      },
      onCompleted: (response) => {
        const payload = response.createLocation;
        if (payload?.success) {
          showAlert(payload.message, "success");
          navigate("/catalogs/locations/list");
        } else {
          showAlert(payload?.message ?? "Error creating location", "error");
        }
      },
      onError: (error) => {
        showAlert(error.message, "error");
      },
    });
  };

  return (
    <Layout>
      <LocationForm
        defaultValues={{
          name: "",
          code: "",
          zip: "",
          stateId: "",
        }}
        onSubmit={handleSubmit}
        submitLabel="Create"
        isSubmitting={isCreating}
      />
    </Layout>
  );
};

export const EditLocation = () => {
  const { uuid } = useParams();
  const navigate = useNavigate();
  const { showAlert } = useAlertStore();
  const data = useLazyLoadQuery<LocationByIdQueryType>(
    LocationByIdQuery,
    { uuid: uuid ?? "" },
    { fetchPolicy: "store-and-network" },
  );

  const location = data.location;
  const [commitUpdate, isUpdating] = useMutation<UpdateLocationMutationType>(
    UpdateLocationMutation,
  );

  const handleSubmit = (values: LocationFormValues) => {
    if (!location?.id) return;

    commitUpdate({
      variables: {
        input: {
          id: location.id,
          name: values.name,
          code: values.code,
          zip: values.zip,
          stateId: values.stateId || null,
        },
      },
      onCompleted: (response) => {
        const payload = response.updateLocation;
        if (payload?.success) {
          showAlert(payload.message, "success");
          navigate("/catalogs/locations/list");
        } else {
          showAlert(payload?.message ?? "Error updating location", "error");
        }
      },
      onError: (error) => {
        showAlert(error.message, "error");
      },
    });
  };

  if (!location) {
    return (
      <Layout>
        <div className="spark-studio-banner is-error">
          <span>Location not found.</span>
        </div>
      </Layout>
    );
  }

  return (
    <Layout>
      <LocationForm
        defaultValues={{
          name: location.name,
          code: location.code,
          zip: location.zip,
          stateId: location.state?.id ?? "",
        }}
        onSubmit={handleSubmit}
        submitLabel="Update"
        isSubmitting={isUpdating}
        mode="edit"
      />
    </Layout>
  );
};
