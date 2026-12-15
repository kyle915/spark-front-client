import { Suspense, useMemo } from "react";
import Layout from "@/layout/Layout";
import { useNavigate, useParams } from "react-router";
import { PanelSkeleton } from "@/layout/PageSkeletons";
import SparkPageHeader from "@/shared/SparkPageHeader";
import CatalogsProvider from "@/shared/CatalogsProvider";
import EventForm from "./components/EventForm";
import type { EventFormValues } from "../types/events/formTypes";
import { EventUuidQuery } from "@/api/queries/EventUuidQuery";
import type { EventUuidQuery as EventUuidQueryType } from "@/api/queries/__generated__/EventUuidQuery.graphql";
import { useLazyLoadQuery, useMutation } from "react-relay/hooks";
import { UpdateEventMutation } from "@/api/mutations/UpdateEventMutation";
import type { UpdateEventMutation as UpdateEventMutationType } from "@/api/mutations/__generated__/UpdateEventMutation.graphql";
import { TimezonesQuery } from "@/api/queries/TimezonesQuery";
import type { TimezonesQuery as TimezonesQueryType } from "@api/queries/__generated__/TimezonesQuery.graphql";
import { StatesQuery } from "@/api/queries/StatesQuery";
import type { StatesQuery as StatesQueryType } from "@api/queries/__generated__/StatesQuery.graphql";
import { RmmClientsQuery } from "@/api/queries/RmmClientsQuery";
import type { RmmClientsQuery as RmmClientsQueryType } from "@/api/queries/__generated__/RmmClientsQuery.graphql";

import { useAlertStore } from "@/store/alertStore";
import { dateFormat } from "@/public/form/utils/toDate";
import {
  buildDateTimeWithOffset,
  extractDatePart,
  extractTimePart,
  resolveTimezoneIdByDate,
} from "@/utils";
import { useAuthStore } from "@/store/authStore";
import { SparkGhostLink } from "@/shared/SparkGhostButton";
import { AlertTriangle, ArrowLeft } from "lucide-react";

type EditEventContentProps = {
  uuid: string;
};

const EditEventContent = ({ uuid }: EditEventContentProps) => {
  const { tenantId, user } = useAuthStore();

  const navigate = useNavigate();
  const data = useLazyLoadQuery<EventUuidQueryType>(EventUuidQuery, { uuid });
  const event = data.event;

  const [commitUpdateEvent] =
    useMutation<UpdateEventMutationType>(UpdateEventMutation);
  const { showAlert } = useAlertStore();

  const rmmClientsData = useLazyLoadQuery<RmmClientsQueryType>(
    RmmClientsQuery,
    { tenantId: tenantId ?? "" },
    { fetchPolicy: "store-and-network" },
  );

  const rmmClients = rmmClientsData.rmmClients?.map((c) => c) || [];

  const eventTypeFilters = useMemo(
    () => (event?.tenantId ? { tenantId: event.tenantId } : undefined),
    [event?.tenantId],
  );

  const timezonesData = useLazyLoadQuery<TimezonesQueryType>(
    TimezonesQuery,
    {},
    { fetchPolicy: "store-or-network" },
  );

  const timeZones = timezonesData.timezones.edges.map((e) => e.node);

  const statesData = useLazyLoadQuery<StatesQueryType>(
    StatesQuery,
    {},
    { fetchPolicy: "store-or-network" },
  );

  const states = statesData.states?.edges.map((e) => e.node) || [];

  if (!event) {
    return (
      <div className="spark-page spark-fade-in spark-scale w-full max-w-5xl space-y-5">
        <SparkPageHeader
          title="Edit event"
          support="Update event details, schedule, or assigned contacts."
        />
        <div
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
            <span>Event not found</span>
          </div>
          <p
            className="text-xs m-0"
            style={{ color: "var(--spark-text-secondary)" }}
          >
            The specified event could not be loaded or may have been removed.
          </p>
          <div>
            <SparkGhostLink
              to="/events/list"
              className="!py-1.5 !px-3 !text-xs"
            >
              <ArrowLeft size={14} strokeWidth={1.75} aria-hidden="true" />
              <span>Back to events</span>
            </SparkGhostLink>
          </div>
        </div>
      </div>
    );
  }

  const handleSubmit = (formData: EventFormValues) => {
    if (!formData.eventTypeId || !formData.startTime || !formData.endTime) {
      showAlert("Missing required fields for event update", "error");
      return;
    }

    const dateValue = dateFormat(formData.date ?? event.date ?? "");
    const resolvedTzId =
      dateValue && formData.timezoneId
        ? (resolveTimezoneIdByDate(timeZones, dateValue, formData.timezoneId) ??
          formData.timezoneId)
        : formData.timezoneId;
    const timezone =
      timeZones.find((tz) => tz.id === resolvedTzId) ??
      event.timezone ??
      null;
    const offsetMinutes = timezone?.offset ?? null;
    const normalizedDate = dateValue
      ? buildDateTimeWithOffset(dateValue, "00:00", offsetMinutes)
      : "";

    commitUpdateEvent({
      variables: {
        input: {
          id: event.id,
          name: formData.name,
          eventTypeId: formData.eventTypeId,
          requestId: formData.associateRequest
            ? (formData.requestId ?? event.request?.id ?? "")
            : null,
          timezoneId: resolvedTzId,
          coordinates: formData.coordinates ?? [],
          address: formData.address,
          locationId: formData.entitiesLocationId,
          stateId: formData.stateId,
          distributorId: formData.distributorId ?? null,
          retailerId: formData.retailerId ?? null,
          notes: formData.notes ?? "",
          rmmAsignedId: formData.rmmAsignedId,
          isNational: formData.isNational ?? false,
          startTime:
            dateValue && formData.startTime
              ? buildDateTimeWithOffset(
                  dateValue,
                  formData.startTime,
                  offsetMinutes,
                )
              : "",
          endTime:
            dateValue && formData.endTime
              ? buildDateTimeWithOffset(
                  dateValue,
                  formData.endTime,
                  offsetMinutes,
                )
              : "",
          tenantId: event.tenantId,
          date: normalizedDate,
        },
      },
      onCompleted: (response) => {
        if (response.updateEvent?.success) {
          showAlert(response.updateEvent.message, "success");
          navigate(`/event/view/${event.uuid ?? uuid}`);
        } else {
          showAlert(response.updateEvent.message, "error");
        }
      },
      onError: (error) => {
        showAlert(`Error updating event: ${error}`, "error");
      },
    });
  };

  const defaultDate = extractDatePart(event.date ?? "") ?? event.date ?? "";
  const defaultStartTime =
    extractTimePart(event.startTime ?? "") ?? event.startTime ?? undefined;
  const defaultEndTime =
    extractTimePart(event.endTime ?? "") ?? event.endTime ?? undefined;

  const defaultValues: Partial<EventFormValues> = {
    name: event.name ?? "",
    address: event.address ?? "",
    startTime: defaultStartTime,
    timezoneId: event.timezone?.id ?? undefined,
    endTime: defaultEndTime,
    notes: event.notes ?? "",
    date: defaultDate,
    isNational: event.isNational ?? false,
    coordinates: event.coordinates?.map((coord) => coord) ?? undefined,
    eventTypeId: event.eventType?.id,
    requestId: event.request?.id ?? undefined,
    associateRequest: Boolean(event.request),
    rmmAsignedId: event.rmmAsigned?.id ?? null,
    stateId:
      event.state?.id ??
      event.retailer?.location?.state?.id ??
      event.distributor?.location?.state?.id ??
      event.request?.retailer?.location?.state?.id ??
      event.request?.distributor?.location?.state?.id ??
      null,
    entitiesLocationId:
      event.retailer?.location?.id ??
      event.distributor?.location?.id ??
      event.request?.retailer?.location?.id ??
      event.request?.distributor?.location?.id ??
      null,
    entitiesLocationName:
      event.retailer?.location?.name ??
      event.distributor?.location?.name ??
      event.request?.retailer?.location?.name ??
      event.request?.distributor?.location?.name ??
      "",
    isNationalRetailer:
      event.retailer?.isNational ??
      event.request?.retailer?.isNational ??
      true,
    distributorId:
      event.distributor?.id ?? event.request?.distributor?.id ?? undefined,
    distributorName:
      event.distributor?.name ?? event.request?.distributor?.name ?? "",
    retailerId: event.retailer?.id ?? event.request?.retailer?.id ?? undefined,
    retailerName: event.retailer?.name ?? event.request?.retailer?.name ?? "",
    distributorLocationId:
      event.distributor?.location?.id ??
      event.request?.distributor?.location?.id ??
      undefined,
    retailerLocationId:
      event.retailer?.location?.id ??
      event.request?.retailer?.location?.id ??
      undefined,
  };

  return (
    <>
      <CatalogsProvider eventTypes eventTypesFilters={eventTypeFilters}>
        {({ eventTypes, loading, errors, refetch }) => {
          if (loading.eventTypes) {
            return <PanelSkeleton label="Loading event catalogs" />;
          }

          if (errors.eventTypes) {
            return (
              <div className="spark-page spark-fade-in spark-scale w-full max-w-5xl space-y-5">
                <SparkPageHeader
                  title="Edit event"
                  support="Update event details, schedule, or assigned contacts."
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

          return (
            <EventForm
              mode="edit"
              eventTypes={eventTypes}
              tenantId={event.tenantId ?? ""}
              timezones={timeZones}
              showIsNational={false}
              rmmClients={rmmClients}
              userIdLoggin={user?.id ?? ""}
              onSubmit={handleSubmit}
              states={states}
              defaultValues={defaultValues}
              enableContactSection
              contactMode="manual"
              onRefetch={refetch}
              showRequestField={true}
              showAssociateRequestToggle={true}
            />
          );
        }}
      </CatalogsProvider>
    </>
  );
};

const EditEvent = () => {
  const { uuid } = useParams<{ uuid: string }>();

  if (!uuid) {
    return (
      <Layout>
        <div className="spark-page spark-fade-in spark-scale w-full max-w-5xl space-y-5">
          <SparkPageHeader
            title="Edit event"
            support="Update event details, schedule, or assigned contacts."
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
              <span>Missing event identifier</span>
            </div>
            <p
              className="text-xs m-0"
              style={{ color: "var(--spark-text-secondary)" }}
            >
              No event ID was provided in the URL.
            </p>
            <div>
              <SparkGhostLink
                to="/events/list"
                className="!py-1.5 !px-3 !text-xs"
              >
                <ArrowLeft size={14} strokeWidth={1.75} aria-hidden="true" />
                <span>Back to events</span>
              </SparkGhostLink>
            </div>
          </div>
        </div>
      </Layout>
    );
  }

  return (
    <Layout>
      <Suspense fallback={<PanelSkeleton label="Loading event" />}>
        <EditEventContent uuid={uuid} />
      </Suspense>
    </Layout>
  );
};

export default EditEvent;
