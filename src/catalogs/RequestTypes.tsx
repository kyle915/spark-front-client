import { Suspense, useEffect, useRef } from "react";
import { useLazyLoadQuery, useMutation } from "react-relay/hooks";
import { useForm } from "react-hook-form";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import Layout from "@/layout/Layout";
import SparkPageHeader from "@/shared/SparkPageHeader";
import LoadingButton from "@shared/LoadingButton";
import { RequestTypesQuery } from "@api/queries/RequestTypesQuery";
import type { RequestTypesQuery as RequestTypesQueryType } from "@api/queries/__generated__/RequestTypesQuery.graphql";
import { RequestTypeByIdQuery } from "@api/queries/RequestTypeByIdQuery";
import type { RequestTypeByIdQuery as RequestTypeByIdQueryType } from "@api/queries/__generated__/RequestTypeByIdQuery.graphql";
import { CreateRequestTypeMutation } from "@api/mutations/CreateRequestTypeMutation";
import type { CreateRequestTypeMutation as CreateRequestTypeMutationType } from "@api/mutations/__generated__/CreateRequestTypeMutation.graphql";
import { UpdateRequestTypeMutation } from "@api/mutations/UpdateRequestTypeMutation";
import type { UpdateRequestTypeMutation as UpdateRequestTypeMutationType } from "@api/mutations/__generated__/UpdateRequestTypeMutation.graphql";
import { useAlertStore } from "@store/alertStore";
import { ArrowPathIcon } from "@heroicons/react/24/outline";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { useAuthStore } from "@/store/authStore";
import { ArrowLeftIcon } from "@heroicons/react/24/solid";
import FormInputText from "@/shared/FormInputText";
import { PlusCircle } from "lucide-react";
import { useRelayPagination } from "@/hooks/useRelayPagination";
import Loading from "@/shared/Loading";
import { RequestTypesTableContent } from "./components/RequestTypesTableContent";

type RequestTypeFormValues = {
  name: string;
  tenantId: string;
};

type RequestTypeFormProps = {
  defaultValues: RequestTypeFormValues;
  onSubmit: (values: RequestTypeFormValues) => void;
  submitLabel: string;
  isSubmitting?: boolean;
  mode?: "create" | "edit";
};

const RequestTypeForm = ({
  defaultValues,
  onSubmit,
  submitLabel,
  isSubmitting,
  mode = "create",
}: RequestTypeFormProps) => {
  const { control, handleSubmit, reset } = useForm<RequestTypeFormValues>({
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
          to="/catalogs/request-types/list"
          className="inline-flex items-center gap-1.5 text-xs font-medium transition hover:opacity-100"
          style={{ color: "var(--spark-text-secondary)" }}
        >
          <ArrowLeftIcon className="w-3.5 h-3.5" />
          Back to list
        </Link>
      </div>

      <SparkPageHeader
        eyebrow="Catalogs"
        title={isEdit ? "Edit Request Type" : "Create Request Type"}
        support={
          isEdit
            ? "Update the name of this request type."
            : "Define a new request type for this workspace."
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
                label="Request Type Name"
                placeholder="e.g., Maintenance request"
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

export function RequestTypesTable({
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
  } = useRelayPagination<RequestTypesQueryType>({
    query: RequestTypesQuery,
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
        <RequestTypesTableContent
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

export function RequestTypesPage() {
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
          placeholder="Search request types…"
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
          <ArrowPathIcon className="w-3.5 h-3.5" />
          Reload
        </button>
      </div>

      <RequestTypesTable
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

export const RequestTypesList = () => {
  const navigate = useNavigate();
  const { tenantId } = useAuthStore();

  return (
    <Layout>
      <SparkPageHeader
        eyebrow="Catalogs"
        title="Request Types"
        support="Manage and organize activation request types for this workspace."
        className="mb-4"
        action={
          <button
            type="button"
            className="spark-press px-3.5 py-2 rounded-[8px] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            style={{
              background: "var(--spark-lime)",
              color: "var(--spark-on-accent)",
            }}
            onClick={() => navigate("/catalogs/request-types/create")}
          >
            <PlusCircle className="w-4 h-4" />
            New Request Type
          </button>
        }
      />

      {!tenantId ? (
        <div className="spark-studio-banner is-warn">
          <span>Select a workspace to view request types.</span>
        </div>
      ) : (
        <RequestTypesPage />
      )}
    </Layout>
  );
};

export const CreateRequestType = () => {
  const { tenantId } = useAuthStore();
  const { showAlert } = useAlertStore();
  const navigate = useNavigate();
  const [commitCreate, isCreating] = useMutation<CreateRequestTypeMutationType>(
    CreateRequestTypeMutation,
  );

  const initialTenantId = tenantId || "";

  const handleSubmit = (values: RequestTypeFormValues) => {
    commitCreate({
      variables: { input: values },
      onCompleted: (response) => {
        const payload = response.createRequestType;
        if (payload?.success) {
          showAlert(payload.message, "success");
          navigate("/catalogs/request-types/list");
        } else {
          showAlert(payload?.message ?? "Error creating request type", "error");
        }
      },
      onError: (error) => {
        showAlert(error.message, "error");
      },
    });
  };

  return (
    <Layout>
      <RequestTypeForm
        defaultValues={{ name: "", tenantId: initialTenantId }}
        onSubmit={handleSubmit}
        submitLabel="Create"
        isSubmitting={isCreating}
      />
    </Layout>
  );
};

export const EditRequestType = () => {
  const { uuid } = useParams();
  const navigate = useNavigate();
  const { showAlert } = useAlertStore();
  const data = useLazyLoadQuery<RequestTypeByIdQueryType>(
    RequestTypeByIdQuery,
    { uuid: uuid ?? "" },
    { fetchPolicy: "store-and-network" },
  );

  const requestType = data.requestType;
  const [commitUpdate, isUpdating] = useMutation<UpdateRequestTypeMutationType>(
    UpdateRequestTypeMutation,
  );

  const handleSubmit = (values: RequestTypeFormValues) => {
    if (!requestType?.id) return;

    commitUpdate({
      variables: {
        input: {
          id: requestType.id,
          name: values.name,
          tenantId: values.tenantId,
        },
      },
      onCompleted: (response) => {
        const payload = response.updateRequestType;
        if (payload?.success) {
          showAlert(payload.message, "success");
          navigate("/catalogs/request-types/list");
        } else {
          showAlert(payload?.message ?? "Error updating request type", "error");
        }
      },
      onError: (error) => {
        showAlert(error.message, "error");
      },
    });
  };

  if (!requestType) {
    return (
      <Layout>
        <div className="spark-studio-banner is-error">
          <span>Request type not found.</span>
        </div>
      </Layout>
    );
  }

  return (
    <Layout>
      <RequestTypeForm
        defaultValues={{
          name: requestType.name,
          tenantId: requestType.tenantId,
        }}
        onSubmit={handleSubmit}
        submitLabel="Update"
        isSubmitting={isUpdating}
        mode="edit"
      />
    </Layout>
  );
};
