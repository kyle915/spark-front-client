import { Suspense, useMemo } from "react";
import Layout from "@/layout/Layout";
import { useNavigate, useParams } from "react-router";
import { PanelSkeleton } from "@/layout/PageSkeletons";
import SparkPageHeader from "@/shared/SparkPageHeader";
import { SparkGhostLink } from "@/shared/SparkGhostButton";
import { AlertTriangle, ArrowLeft } from "lucide-react";
import RequestForm, { type RequestFormValues } from "./components/RequestForm";
import CatalogsProvider from "@shared/CatalogsProvider";
import { RequestUuidQuery } from "@api/queries/RequestUuidQuery";
import type { RequestUuidQuery as RequestUuidQueryType } from "@api/queries/__generated__/RequestUuidQuery.graphql";
import { useLazyLoadQuery, useMutation } from "react-relay/hooks";
import { UpdateRequestMutation } from "@api/mutations/UpdateRequestMutation";
import type { UpdateRequestMutation as UpdateRequestMutationType } from "@api/mutations/__generated__/UpdateRequestMutation.graphql";
import { TimezonesQuery } from "@/api/queries/TimezonesQuery";
import type { TimezonesQuery as TimezonesQueryType } from "@api/queries/__generated__/TimezonesQuery.graphql";
import { ProductTypesQuery } from "@/api/queries/ProductTypesQuery";
import { ProductsQuery } from "@/api/queries/ProductsQuery";
import type { ProductTypesQuery as ProductTypesQueryType } from "@api/queries/__generated__/ProductTypesQuery.graphql";
import type { ProductsQuery as ProductsQueryType } from "@api/queries/__generated__/ProductsQuery.graphql";
import { StatesQuery } from "@/api/queries/StatesQuery";
import type { StatesQuery as StatesQueryType } from "@api/queries/__generated__/StatesQuery.graphql";
import { RmmClientsQuery } from "@/api/queries/RmmClientsQuery";
import type { RmmClientsQuery as RmmClientsQueryType } from "@/api/queries/__generated__/RmmClientsQuery.graphql";
import { useAlertStore } from "@store/alertStore";
import { useAuthStore } from "@/store/authStore";
import { dateFormat } from "@/public/form/utils/toDate";
import {
  buildDateTimeWithOffset,
  extractDatePart,
  extractTimePart,
} from "@utils/index";

type EditRequestContentProps = {
  uuid: string;
};

const EditRequestContent = ({ uuid }: EditRequestContentProps) => {
  const data = useLazyLoadQuery<RequestUuidQueryType>(RequestUuidQuery, {
    uuid,
  });
  const request = data.request;
  const tenantId = request?.tenantId ?? "";
  const [commitUpdateRequest] = useMutation<UpdateRequestMutationType>(
    UpdateRequestMutation,
  );
  const { showAlert } = useAlertStore();
  const navigate = useNavigate();

  const rmmClientsData = useLazyLoadQuery<RmmClientsQueryType>(
    RmmClientsQuery,
    { tenantId },
    { fetchPolicy: "store-and-network" },
  );

  const timezonesData = useLazyLoadQuery<TimezonesQueryType>(
    TimezonesQuery,
    {},
    { fetchPolicy: "store-or-network" },
  );

  const productTypesData = useLazyLoadQuery<ProductTypesQueryType>(
    ProductTypesQuery,
    { filters: { tenantId } },
    { fetchPolicy: "store-or-network" },
  );

  const productsData = useLazyLoadQuery<ProductsQueryType>(
    ProductsQuery,
    { filters: { tenantId, includeArchived: true }, first: 200 },
    { fetchPolicy: "store-or-network" },
  );

  const statesData = useLazyLoadQuery<StatesQueryType>(
    StatesQuery,
    {},
    { fetchPolicy: "store-or-network" },
  );

  const states = useMemo(
    () => statesData.states?.edges.map((e) => e.node) ?? [],
    [statesData.states?.edges],
  );
  const requestTenantSlug = request?.tenant?.slug?.toLowerCase() ?? null;
  const storeTenantSlug = useAuthStore((state) => state.tenantSlug);
  const resolvedTenantSlug =
    requestTenantSlug ?? storeTenantSlug?.toLowerCase() ?? null;
  const isJeeterTenant = resolvedTenantSlug === "jeeter";
  const isCarblissTenant = resolvedTenantSlug === "carbliss";
  const californiaState = useMemo(
    () =>
      states.find(
        (state) =>
          state.name?.toLowerCase() === "california" ||
          state.code?.toLowerCase() === "ca",
      ) ?? null,
    [states],
  );
  const allowedStates = useMemo(() => {
    if (!isJeeterTenant) return states;
    return californiaState ? [californiaState] : [];
  }, [isJeeterTenant, states, californiaState]);
  const rmmClients = rmmClientsData.rmmClients?.map((c) => c) || [];

  if (!request) {
    return (
      <div className="spark-page spark-fade-in spark-scale w-full max-w-5xl space-y-5">
        <SparkPageHeader
          title="Edit Request"
          support="Review or update an existing activation request."
        />
        <div
          role="status"
          className="spark-card max-w-2xl p-6 space-y-3"
          style={{
            background: "var(--spark-surface)",
            border: "1px solid var(--spark-border)",
            color: "var(--spark-text)",
          }}
        >
          <div className="flex items-center gap-2 text-sm font-semibold">
            <AlertTriangle
              size={16}
              strokeWidth={1.75}
              style={{ color: "var(--spark-orange)" }}
              aria-hidden="true"
            />
            <span>Request not found</span>
          </div>
          <p
            className="text-sm m-0"
            style={{ color: "var(--spark-text-secondary)" }}
          >
            The specified request was not found.
          </p>
          <div>
            <SparkGhostLink
              to="/requests/list"
              className="!py-1.5 !px-3 !text-xs"
            >
              <ArrowLeft size={14} strokeWidth={1.75} aria-hidden="true" />
              <span>Back to requests</span>
            </SparkGhostLink>
          </div>
        </div>
      </div>
    );
  }

  const handleSubmit = (formData: RequestFormValues) => {
    const timezones = timezonesData.timezones?.edges.map((e) => e.node) || [];
    const timezone =
      timezones.find((tz) => tz.id === formData.timezoneId) ?? null;
    const offsetMinutes = timezone?.offset ?? null;
    const dateValue = dateFormat(formData.date);

    commitUpdateRequest({
      variables: {
        input: {
          id: request.id,
          name: formData.name,

          date: buildDateTimeWithOffset(dateValue, "00:00", offsetMinutes),
          startTime: formData.startTime
            ? buildDateTimeWithOffset(
                dateValue,
                formData.startTime,
                offsetMinutes,
              )
            : "",
          endTime: formData.endTime
            ? buildDateTimeWithOffset(
                dateValue,
                formData.endTime,
                offsetMinutes,
              )
            : "",
          address: formData.address,
          notes: formData.notes?.trim() ?? "",
          coordinates: (formData.coordinates ?? []) as readonly number[],
          timezoneId: formData.timezoneId ?? "",
          requestTypeId: formData.requestTypeId ?? "",
          distributorId: isJeeterTenant ? "" : (formData.distributorId ?? ""),
          retailerId: formData.retailerId ?? "",
          ...(isCarblissTenant
            ? { billingEntityId: formData.billingEntityId ?? null }
            : {}),
          locationId: formData.entitiesLocationId,
          stateId: formData.stateId,
          rmmAsignedId: formData.rmmAsignedId,
          storeManagerName: formData.storeManagerName ?? "",
          storeManagerPhone: formData.storeManagerPhone ?? "",
          details: [],
          products: (formData.products || []).map((id) => ({
            productId: id,
          })),
        },
      },
      onCompleted: (response) => {
        if (response.updateRequest?.success) {
          showAlert(response.updateRequest.message, "success");
          navigate(`/request/view/${request.uuid}`);
        } else {
          showAlert(
            response.updateRequest?.message ?? "Error updating request",
            "error",
          );
        }
      },
      onError: (error) => {
        showAlert(`Error updating request: ${error.message}`, "error");
      },
    });
  };

  const defaultDate = extractDatePart(request.date ?? "") ?? request.date ?? "";
  const defaultStartTime =
    extractTimePart(request.startTime ?? "") ?? request.startTime ?? undefined;
  const defaultEndTime =
    extractTimePart(request.endTime ?? "") ?? request.endTime ?? undefined;

  const defaultValues: Partial<RequestFormValues> = {
    name: request.name ?? "",
    notes: (request as { notes?: string | null }).notes ?? "",
    date: defaultDate,
    startTime: defaultStartTime,
    endTime: defaultEndTime,
    address: request.address ?? "",
    coordinates: request.coordinates?.length ? [...request.coordinates] : null,
    timezoneId: request.timezone?.id ?? null,
    rmmAsignedId: request.rmmAsigned?.id ?? undefined,
    distributorId:
      request.distributor?.id ?? request?.distributor?.id ?? undefined,
    retailerId: request.retailer?.id ?? request?.retailer?.id ?? undefined,
    billingEntityId: isCarblissTenant
      ? ((
          request as RequestUuidQueryType["response"]["request"] & {
            billingEntity?: { id?: string | null } | null;
          }
        )?.billingEntity?.id ?? undefined)
      : undefined,
    stateId: isJeeterTenant
      ? californiaState?.id
      : (request.retailer?.location?.state?.id ??
        request.distributor?.location?.state?.id ??
        undefined),
    entitiesLocationId:
      request.retailer?.location?.id ??
      request.distributor?.location?.id ??
      undefined,
    entitiesLocationName:
      request.retailer?.location?.name ??
      request.distributor?.location?.name ??
      "",
    isNationalRetailer: request.retailer?.isNational ?? true,
    distributorLocationId: request.distributor?.location?.id ?? undefined,
    retailerLocationId: request.retailer?.location?.id ?? undefined,
    distributorName: request.distributor?.name ?? request.distributorName ?? "",
    distributorEmail:
      request.distributor?.email ?? request.distributorEmail ?? "",
    retailerName: request.retailer?.name ?? request.retailerName ?? "",
    retailerAddress: request.retailer?.address ?? request.retailerAddress ?? "",
    retailerStoreContact:
      request.retailer?.storeContact ?? request.retailerStoreContact ?? "",
    storeManagerName: request.storeManagerName ?? "",
    storeManagerPhone: request.storeManagerPhone ?? "",
    requestTypeId: request.requestType?.id ?? null,
    isTableNeeded: isJeeterTenant ? false : undefined,
    tableSize: isJeeterTenant ? "" : undefined,
    // storeManagerId: request.storeManager?.id ?? null, // Falta en el query request.graphql
    products: request.products?.map((product) => product.id) ?? [],
  };

  const filters = { tenantId: request.tenantId };
  const timezones = timezonesData.timezones?.edges.map((e) => e.node) || [];
  const productTypes =
    productTypesData.productTypes?.edges.map((e) => e.node) || [];
  const attachedProductIds = new Set(
    (request.products ?? []).map((p) => p.id),
  );
  const products = (productsData.products?.edges.map((e) => e.node) || []).filter(
    (node) => !node.isArchived || attachedProductIds.has(node.id),
  );

  return (
    <>
      <CatalogsProvider
        clients
        clientsFilters={filters}
        retailers
        retailersFilters={filters}
        distributors
        distributorsFilters={filters}
        requestTypes
        requestTypesFilters={filters}
        requestStoreManagers
        requestStoreManagersFilters={filters}
      >
        {({
          clients,
          requestTypes,
          requestStoreManagers,
          loading,
          errors,
          refetch,
        }) => {
          if (Object.values(loading).some(Boolean)) {
            return <PanelSkeleton label="Loading request catalogs" />;
          }
          if (Object.values(errors).some(Boolean)) {
            return (
              <div className="spark-page spark-fade-in spark-scale w-full max-w-5xl space-y-5">
                <SparkPageHeader
                  title="Edit Request"
                  support="Review or update an existing activation request."
                />
                <div
                  role="alert"
                  className="spark-card max-w-2xl p-5 flex items-center gap-3"
                  style={{
                    background: "var(--spark-surface)",
                    border: "1px solid var(--spark-border)",
                    color: "var(--spark-text)",
                  }}
                >
                  <AlertTriangle
                    size={16}
                    strokeWidth={1.75}
                    style={{ color: "var(--spark-orange)" }}
                    aria-hidden="true"
                  />
                  <span className="text-sm">
                    Unable to load request catalogs. Please refresh and try
                    again.
                  </span>
                </div>
              </div>
            );
          }

          return (
            <RequestForm
              mode="edit"
              tenantId={request.tenantId}
              requestId={request.id}
              defaultValues={defaultValues}
              onSubmit={handleSubmit}
              clients={clients}
              states={allowedStates}
              disableStateSelect={isJeeterTenant}
              hideTableNeededFields={isJeeterTenant}
              hideDistributorFields={isJeeterTenant}
              hideEventTypeField
              showBillingEntityField={isCarblissTenant}
              userIdLoggin=""
              rmmClients={rmmClients}
              requestTypes={requestTypes}
              timezones={timezones}
              productTypes={productTypes}
              products={products}
              requestStoreManagers={requestStoreManagers}
              enableContactSection={true}
              contactMode="manual"
              onRefetch={refetch}
            />
          );
        }}
      </CatalogsProvider>
    </>
  );
};

const EditRequest = () => {
  const { uuid } = useParams<{ uuid: string }>();

  if (!uuid) {
    return (
      <Layout>
        <div className="spark-page spark-fade-in spark-scale w-full max-w-5xl space-y-5">
          <SparkPageHeader
            title="Edit Request"
            support="Review or update an existing activation request."
          />
          <div
            role="alert"
            className="spark-card max-w-2xl p-6 space-y-3"
            style={{
              background: "var(--spark-surface)",
              border: "1px solid var(--spark-border)",
              color: "var(--spark-text)",
            }}
          >
            <div className="flex items-center gap-2 text-sm font-semibold">
              <AlertTriangle
                size={16}
                strokeWidth={1.75}
                style={{ color: "var(--spark-orange)" }}
                aria-hidden="true"
              />
              <span>Missing request identifier</span>
            </div>
            <p
              className="text-sm m-0"
              style={{ color: "var(--spark-text-secondary)" }}
            >
              The request identifier is not defined.
            </p>
            <div>
              <SparkGhostLink
                to="/requests/list"
                className="!py-1.5 !px-3 !text-xs"
              >
                <ArrowLeft size={14} strokeWidth={1.75} aria-hidden="true" />
                <span>Back to requests</span>
              </SparkGhostLink>
            </div>
          </div>
        </div>
      </Layout>
    );
  }

  return (
    <Layout>
      <Suspense fallback={<PanelSkeleton label="Loading request" />}>
        <EditRequestContent uuid={uuid} />
      </Suspense>
    </Layout>
  );
};

export default EditRequest;
