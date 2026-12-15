import { Suspense, useMemo } from "react";
import { useParams, useNavigate } from "react-router";
import { useLazyLoadQuery, useMutation } from "react-relay/hooks";

import Layout from "@/layout/Layout";
import { PanelSkeleton } from "@/layout/PageSkeletons";
import SparkPageHeader from "@/shared/SparkPageHeader";
import { SparkGhostLink } from "@/shared/SparkGhostButton";
import { AlertTriangle, ArrowLeft } from "lucide-react";
import CatalogsProvider from "@shared/CatalogsProvider";
import EventForm from "./components/EventForm";

import { useAlertStore } from "@store/alertStore";
import { TimezonesQuery } from "@/api/queries/TimezonesQuery";
import type { TimezonesQuery as TimezonesQueryType } from "@api/queries/__generated__/TimezonesQuery.graphql";

import { RequestUuidQuery } from "@api/queries/RequestUuidQuery";
import type { RequestUuidQuery as RequestUuidQueryType } from "@api/queries/__generated__/RequestUuidQuery.graphql";

import { CreateEventMutation } from "@api/mutations/CreateEventMutation";
import type { CreateEventMutation as CreateEventMutationType } from "@api/mutations/__generated__/CreateEventMutation.graphql";

import { ApproveRequestMutation } from "@api/mutations/ApproveRequestMutation";
import type { ApproveRequestMutation as ApproveRequestMutationType } from "@api/mutations/__generated__/ApproveRequestMutation.graphql";

import { UpdateRequestMutation } from "@api/mutations/UpdateRequestMutation";
import type { UpdateRequestMutation as UpdateRequestMutationType } from "@api/mutations/__generated__/UpdateRequestMutation.graphql";

import type { EventFormValues } from "../types/events/formTypes";
import { dateFormat } from "@/public/form/utils/toDate";
import {
  buildDateTimeWithOffset,
  extractDatePart,
  extractTimePart,
} from "@/utils";
import { useAuthStore } from "@/store/authStore";
import { RmmClientsQuery } from "@/api/queries/RmmClientsQuery";
import type { RmmClientsQuery as RmmClientsQueryType } from "@/api/queries/__generated__/RmmClientsQuery.graphql";

/* ================= Page ================= */
const CreateEventPage = () => {
  const { uuid } = useParams<{ uuid: string }>();
  const { user, tenantSlug } = useAuthStore();

  if (!uuid) {
    return (
      <Layout>
        <div className="spark-page spark-fade-in spark-scale w-full max-w-5xl space-y-5">
          <SparkPageHeader
            title="Create event"
            support="Schedule an event from an existing activation request."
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
      <Suspense fallback={<PanelSkeleton label="Loading event form" />}>
        <CreateEventContent
          uuid={uuid}
          tenantSlug={tenantSlug}
          userId={user?.id ?? ""}
          userUuid={user?.uuid ?? ""}
        />
      </Suspense>
    </Layout>
  );
};

/* ================= Content only load ================= */
const CreateEventContent = ({
  uuid,
  tenantSlug,
  userId,
  userUuid,
}: {
  uuid: string;
  tenantSlug?: string | null;
  userId: string;
  userUuid: string;
}) => {
  const data = useLazyLoadQuery<RequestUuidQueryType>(RequestUuidQuery, {
    uuid,
  });

  if (!data.request) {
    return (
      <div className="spark-page spark-fade-in spark-scale w-full max-w-5xl space-y-5">
        <SparkPageHeader
          title="Create event"
          support="Schedule an event from an existing activation request."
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

  return (
    <CreateEventForm
      request={data.request}
      tenantSlug={tenantSlug}
      userId={userId}
      userUuid={userUuid}
    />
  );
};

/* ================= Form ================= */
type FormProps = {
  request: NonNullable<RequestUuidQueryType["response"]["request"]>;
  tenantSlug?: string | null;
  userId: string;
  userUuid: string;
};

const CreateEventForm = ({
  request,
  tenantSlug,
  userId,
  userUuid,
}: FormProps) => {
  const navigate = useNavigate();
  const { showAlert } = useAlertStore();
  const isJeeterTenant = tenantSlug?.toLowerCase() === "jeeter";

  // ========================
  // QUERIES
  // ========================
  const rmmClientsData = useLazyLoadQuery<RmmClientsQueryType>(
    RmmClientsQuery,
    { tenantId: request.tenantId },
    { fetchPolicy: "store-and-network" },
  );

  const rmmClients = rmmClientsData.rmmClients?.map((c) => c) || [];

  const timezonesData = useLazyLoadQuery<TimezonesQueryType>(
    TimezonesQuery,
    {},
    { fetchPolicy: "store-and-network" },
  );

  const timeZones = timezonesData.timezones.edges.map((e) => e.node);

  // ========================
  // MUTATIONS
  // ========================
  const [commitCreateEvent] =
    useMutation<CreateEventMutationType>(CreateEventMutation);

  const [commitApproveRequest] = useMutation<ApproveRequestMutationType>(
    ApproveRequestMutation,
  );

  const [commitUpdateRequest] = useMutation<UpdateRequestMutationType>(
    UpdateRequestMutation,
  );

  const eventTypeFilters = useMemo(
    () => ({ tenantId: request.tenantId }),
    [request.tenantId],
  );

  const shouldUpdateRequest = (data: EventFormValues) => {
    return Boolean(data.storeManagerName || data.storeManagerPhone);
  };

  /* ================= Mutation ================= */
  const runCreateEvent = (data: EventFormValues) => {
    if (!data.eventTypeId || !data.startTime || !data.endTime || !data.date) {
      showAlert("Missing required fields", "error");
      return;
    }

    const timezone = timeZones.find((tz) => tz.id === data.timezoneId) ?? null;
    const offsetMinutes = timezone?.offset ?? null;
    const dateValue = dateFormat(data.date);
    const normalizedDate = dateValue
      ? buildDateTimeWithOffset(dateValue, "00:00", offsetMinutes)
      : "";

    commitCreateEvent({
      variables: {
        input: {
          name: data.name,
          date: normalizedDate,
          eventTypeId: data.eventTypeId,
          requestId: request.id,
          address: data.address,
          notes: data.notes ?? "",
          isNational: data.isNational ?? false,
          timezoneId: data.timezoneId ?? request.timezone?.id ?? null,
          rmmAsignedId: data.rmmAsignedId,
          locationId: data.entitiesLocationId,
          stateId: data.stateId,
          distributorId: isJeeterTenant ? null : (request.distributor?.id ?? null),
          retailerId: request.retailer?.id ?? null,
          startTime: dateValue
            ? buildDateTimeWithOffset(dateValue, data.startTime, offsetMinutes)
            : "",
          endTime: dateValue
            ? buildDateTimeWithOffset(dateValue, data.endTime, offsetMinutes)
            : "",
          coordinates: data.coordinates ?? request.coordinates ?? undefined,
          tenantId: request.tenantId,
        },
      },
      onCompleted: ({ createEvent }) => {
        if (!createEvent?.success) {
          showAlert(createEvent?.message ?? "Error creating event", "error");
          return;
        }

        commitApproveRequest({
          variables: { input: { id: request.id } },
          onCompleted: ({ approveRequest }) => {
            if (approveRequest?.success) {
              navigate(`/event/view/${createEvent.event?.uuid}`);
            } else {
              showAlert(
                approveRequest?.message ?? "Error approving request",
                "error",
              );
            }
          },
        });
      },
      onError: (e) => showAlert(e.message, "error"),
    });
  };

  /* ================= Submit ================= */
  const handleSubmit = (data: EventFormValues) => {
    if (!shouldUpdateRequest(data)) {
      runCreateEvent(data);
      return;
    }

    if (!request.timezone?.id || !request.requestType?.id) {
      showAlert("Request missing required data", "error");
      return;
    }

    const timezone =
      timeZones.find((tz) => tz.id === data.timezoneId) ??
      request.timezone ??
      null;
    const offsetMinutes = timezone?.offset ?? null;
    const dateValue = dateFormat(data.date ?? request.date ?? "");
    const normalizedDate = dateValue
      ? buildDateTimeWithOffset(dateValue, "00:00", offsetMinutes)
      : "";

    commitUpdateRequest({
      variables: {
        input: {
          id: request.id,
          address: data.address ?? request.address,
          coordinates: data.coordinates ?? request.coordinates ?? [],
          date: normalizedDate,
          name: data.name ?? request.name,
          startTime:
            dateValue && data.startTime
              ? buildDateTimeWithOffset(
                  dateValue,
                  data.startTime,
                  offsetMinutes,
                )
              : "",
          endTime:
            dateValue && data.endTime
              ? buildDateTimeWithOffset(dateValue, data.endTime, offsetMinutes)
              : "",
          timezoneId: data.timezoneId ?? request.timezone.id,
          requestTypeId: request.requestType.id,
          distributorId: isJeeterTenant ? "" : (request.distributor?.id ?? ""),
          retailerId: request.retailer?.id ?? "",
          storeManagerName: request.storeManagerName ?? "",
          storeManagerPhone: request.storeManagerPhone ?? "",
          rmmAsignedId: request.rmmAsigned?.id ?? "",
          details: [], // faltan en el request.
          products: [], // faltan en el request.
        },
      },
      onCompleted: ({ updateRequest }) => {
        if (updateRequest?.success) runCreateEvent(data);
        else showAlert(updateRequest?.message ?? "Update failed", "error");
      },
    });
  };

  /* ================= Default Values ================= */
  const defaultDate = extractDatePart(request.date ?? "") ?? request.date ?? "";
  const defaultStartTime =
    extractTimePart(request.startTime ?? "") ?? request.startTime ?? undefined;
  const defaultEndTime =
    extractTimePart(request.endTime ?? "") ?? request.endTime ?? undefined;

  const defaultValues: Partial<EventFormValues> = {
    name: request.name ?? "",
    address: request.address ?? "",
    tenant: request.tenantId,
    eventTypeId: request.requestType?.id ?? "",
    date: defaultDate,
    startTime: defaultStartTime,
    endTime: defaultEndTime,
    notes: "",
    coordinates: request.coordinates.map((coord) => coord) ?? undefined,
    isNational: false,
    isNationalRetailer: true,
    timezoneId: request.timezone?.id ?? null,
    distributorId: isJeeterTenant ? null : (request.distributor?.id ?? null),
    retailerId: request.retailer?.id ?? null,
    rmmAsignedId: request.rmmAsigned?.id ?? "",
    // storeManagerName:
    //   requestContactInfo.storeManagerName ??
    //   requestContactInfo.retailerStoreContact ??
    //   undefined,
    // storeManagerPhone: requestContactInfo.storeManagerPhone ?? undefined,
  };

  return (
    <CatalogsProvider
      eventTypes
      eventTypesFilters={eventTypeFilters}
      states
      requestStoreManagers
      requestStoreManagersFilters={{ tenantId: request.tenantId }}
    >
      {({
        eventTypes,
        // distributors,
        // retailers,
        states,
        requestStoreManagers,
        loading,
        errors,
        // refetch,
      }) => {
        if (Object.values(loading).some(Boolean)) {
          return <PanelSkeleton label="Loading event catalogs" />;
        }
        if (Object.values(errors).some(Boolean)) {
          return (
            <div className="spark-page spark-fade-in spark-scale w-full max-w-5xl space-y-5">
              <SparkPageHeader
                title="Create event"
                support="Schedule an event from an existing activation request."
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
                  Unable to load event catalogs. Please refresh and try again.
                </span>
              </div>
            </div>
          );
        }

        const californiaState =
          states.find(
            (state) =>
              state.name?.toLowerCase() === "california" ||
              state.code?.toLowerCase() === "ca",
          ) ?? null;
        const allowedStates =
          isJeeterTenant && californiaState ? [californiaState] : states;
        const formDefaultValues =
          isJeeterTenant && californiaState
            ? { ...defaultValues, stateId: californiaState.id }
            : defaultValues;

        return (
          <EventForm
            mode="create"
            eventTypes={eventTypes}
            tenantId={request.tenantId}
            rmmClients={rmmClients}
            userIdLoggin={userId ? userId : ""}
            userUuidLoggin={userUuid ? userUuid : ""}
            // requestId={request.id}
            // distributors={distributors}
            // retailers={retailers}
            timezones={timeZones}
            states={allowedStates}
            disableStateSelect={isJeeterTenant}
            hideDistributorFields={isJeeterTenant}
            requestStoreManagers={requestStoreManagers}
            // requestContactInfo={requestContactInfo}
            // locations={locations}
            showIsNational={false}
            defaultValues={formDefaultValues}
            onSubmit={handleSubmit}
            // onRefetch={refetch}
          />
        );
      }}
    </CatalogsProvider>
  );
};

export default CreateEventPage;
