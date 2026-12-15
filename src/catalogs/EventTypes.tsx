import { Suspense, useEffect, useRef } from "react";
import { useLazyLoadQuery, useMutation } from "react-relay/hooks";
import { useForm } from "react-hook-form";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import Layout from "@/layout/Layout";
import SparkPageHeader from "@/shared/SparkPageHeader";
import LoadingButton from "@shared/LoadingButton";
import { EventTypeQuery } from "@api/queries/EventTypeQuery";
import type { EventTypeQuery as EventTypeQueryType } from "@api/queries/__generated__/EventTypeQuery.graphql";
import { EventTypeByIdQuery } from "@api/queries/EventTypeByIdQuery";
import type { EventTypeByIdQuery as EventTypeByIdQueryType } from "@api/queries/__generated__/EventTypeByIdQuery.graphql";
import { CreateEventTypeMutation } from "@api/mutations/CreateEventTypeMutation";
import type { CreateEventTypeMutation as CreateEventTypeMutationType } from "@api/mutations/__generated__/CreateEventTypeMutation.graphql";
import { UpdateEventTypeMutation } from "@api/mutations/UpdateEventTypeMutation";
import type { UpdateEventTypeMutation as UpdateEventTypeMutationType } from "@api/mutations/__generated__/UpdateEventTypeMutation.graphql";
import { useAlertStore } from "@store/alertStore";
import { useAuthStore } from "@/store/authStore";
import FormCheckbox from "@/shared/FormCheckbox";
import FormInputText from "@/shared/FormInputText";
import { ArrowLeft, PlusCircle, RefreshCw, Search } from "lucide-react";
import { useRelayPagination } from "@/hooks/useRelayPagination";
import { PanelSkeleton } from "@/layout/PageSkeletons";
import { EventTypesTableContent } from "./components/EventTypesTableContent";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";

type EventTypeFormValues = {
  name: string;
  tenantId: string;
  isDefault: boolean;
};

type EventTypeFormProps = {
  defaultValues: EventTypeFormValues;
  onSubmit: (values: EventTypeFormValues) => void;
  submitLabel: string;
  isSubmitting?: boolean;
  mode?: "create" | "edit";
};

const EventTypeForm = ({
  defaultValues,
  onSubmit,
  submitLabel,
  isSubmitting,
  mode = "create",
}: EventTypeFormProps) => {
  const { control, handleSubmit, reset } = useForm<EventTypeFormValues>({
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
          to="/catalogs/event-types/list"
          className="inline-flex items-center gap-1.5 text-xs font-medium transition hover:opacity-100"
          style={{ color: "var(--spark-text-secondary)" }}
        >
          <ArrowLeft className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
          Back to list
        </Link>
      </div>

      <SparkPageHeader
        eyebrow="Catalogs"
        title={isEdit ? "Edit Event Type" : "Create Event Type"}
        support={
          isEdit
            ? "Update the name and default status for this event type."
            : "Define a new event type for this workspace."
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
                label="Event Type Name"
                placeholder="e.g., Conference"
                rules={{
                  required: "Name is required",
                  minLength: {
                    value: 2,
                    message: "Name must be at least 2 characters",
                  },
                }}
              />
            </div>

            {/* Toggle */}
            <div
              className="flex items-center justify-between rounded-xl p-4"
              style={{
                background: "var(--spark-surface-2)",
                border: "1px solid var(--spark-border)",
              }}
            >
              <div>
                <p className="font-medium text-sm">Default event type</p>
                <p className="text-xs" style={{ color: "var(--spark-text-meta)" }}>
                  This event type will be selected by default
                </p>
              </div>

              <FormCheckbox label="" control={control} name="isDefault" />
            </div>
          </section>

          {/* FOOTER ACTIONS */}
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

export function EventTypesTable({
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
  } = useRelayPagination<EventTypeQueryType>({
    query: EventTypeQuery,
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
    <Suspense fallback={<PanelSkeleton label="Loading event types" />}>
      {queryRef ? (
        <EventTypesTableContent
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
        <PanelSkeleton label="Loading event types" />
      )}
    </Suspense>
  );
}

export function EventTypesPage() {
  const { tenantId } = useAuthStore();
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
            placeholder="Search event types…"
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

      <EventTypesTable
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

export const EventTypesList = () => {
  const navigate = useNavigate();
  const { tenantId } = useAuthStore();

  return (
    <Layout>
      <SparkPageHeader
        eyebrow="Catalogs"
        title="Event Types"
        support="Manage and organize activation event types for this workspace."
        className="mb-4"
        action={
          <button
            type="button"
            className="spark-btn-primary !py-2 !px-3.5 !text-xs"
            onClick={() => navigate("/catalogs/event-types/create")}
          >
            <PlusCircle className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
            New Event Type
          </button>
        }
      />

      {!tenantId ? (
        <div className="spark-studio-banner is-warn">
          <span>Select a workspace to view event types.</span>
        </div>
      ) : (
        <EventTypesPage />
      )}
    </Layout>
  );
};

export const CreateEventType = () => {
  const { tenantId } = useAuthStore();
  const { showAlert } = useAlertStore();
  const navigate = useNavigate();
  const [commitCreate, isCreating] = useMutation<CreateEventTypeMutationType>(
    CreateEventTypeMutation,
  );

  const initialTenantId = tenantId || "";

  const handleSubmit = (values: EventTypeFormValues) => {
    commitCreate({
      variables: { input: values },
      onCompleted: (response) => {
        const payload = response.createEventType;
        if (payload?.success) {
          showAlert(payload.message, "success");
          navigate("/catalogs/event-types/list");
        } else {
          showAlert(payload?.message ?? "Error creating event type", "error");
        }
      },
      onError: (error) => {
        showAlert(error.message, "error");
      },
    });
  };

  return (
    <Layout>
      <EventTypeForm
        defaultValues={{
          name: "",
          tenantId: initialTenantId,
          isDefault: false,
        }}
        onSubmit={handleSubmit}
        submitLabel="Create"
        isSubmitting={isCreating}
        mode="create"
      />
    </Layout>
  );
};

export const EditEventType = () => {
  const { uuid } = useParams();
  const navigate = useNavigate();
  const { showAlert } = useAlertStore();
  const data = useLazyLoadQuery<EventTypeByIdQueryType>(
    EventTypeByIdQuery,
    { uuid: uuid ?? "" },
    { fetchPolicy: "store-and-network" },
  );

  const eventType = data.eventType;
  const [commitUpdate, isUpdating] = useMutation<UpdateEventTypeMutationType>(
    UpdateEventTypeMutation,
  );

  const handleSubmit = (values: EventTypeFormValues) => {
    if (!eventType?.id) return;

    commitUpdate({
      variables: {
        input: {
          id: eventType.id,
          name: values.name,
          isDefault: values.isDefault,
          tenantId: values.tenantId,
        },
      },
      onCompleted: (response) => {
        const payload = response.updateEventType;
        if (payload?.success) {
          showAlert(payload.message, "success");
          navigate("/catalogs/event-types/list");
        } else {
          showAlert(payload?.message ?? "Error updating event type", "error");
        }
      },
      onError: (error) => {
        showAlert(error.message, "error");
      },
    });
  };

  if (!eventType) {
    return (
      <Layout>
        <div className="spark-studio-banner is-error">
          <span>Event type not found.</span>
        </div>
      </Layout>
    );
  }

  return (
    <Layout>
      <EventTypeForm
        defaultValues={{
          name: eventType.name,
          isDefault: eventType.isDefault ?? false,
          tenantId: eventType.tenantId,
        }}
        onSubmit={handleSubmit}
        submitLabel="Update"
        isSubmitting={isUpdating}
        mode="edit"
      />
    </Layout>
  );
};
