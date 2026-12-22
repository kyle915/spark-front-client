import {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useNavigate, useLocation } from "react-router";
import type { ReactNode } from "react";
import Layout from "@/layout/Layout";
import DataTableRelay from "@/shared/DataTableRelay";
import { RequestsQuery } from "@/api/queries/RequestsQuery";
import type { RequestsQuery as RequestsQueryType } from "@api/queries/__generated__/RequestsQuery.graphql";
import { requestColumns } from "@/utils/columns";
import { RecapsListSkeleton } from "@/layout/PageSkeletons";
import SparkPageHeader from "@/shared/SparkPageHeader";
import SparkPrimaryButton from "@/shared/SparkPrimaryButton";
import SparkGhostButton from "@/shared/SparkGhostButton";
import type { RequestRow } from "@/types/columnsTypes";
import {
  useRelayPagination,
  type PageLoadedPayload,
} from "@/hooks/useRelayPagination";
import {
  useLazyLoadQuery,
  useMutation,
  usePreloadedQuery,
} from "react-relay/hooks";
import type { PreloadedQuery } from "react-relay";
import { useForm } from "react-hook-form";
import CatalogsProvider, { type CatalogsState } from "@shared/CatalogsProvider";

import { fetchQuery } from "relay-runtime";
import environment from "@/api/relay/environment";

import { RmmClientsQuery } from "@/api/queries/RmmClientsQuery";
import type { RmmClientsQuery as RmmClientsQueryType } from "@/api/queries/__generated__/RmmClientsQuery.graphql";

import { LocationsQuery } from "@api/queries/LocationsQuery";
import type { LocationsQuery as LocationsQueryType } from "@api/queries/__generated__/LocationsQuery.graphql";

//Icons
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  Eye,
  Funnel,
  FunnelXIcon,
  Pencil,
  XCircle,
} from "lucide-react";
import FormAutocomplete from "@/shared/FormAutocomplete";
import type { DeclineRequestMutation as DeclineRequestMutationType } from "@api/mutations/__generated__/DeclineRequestMutation.graphql";
import type { ApproveRequestMutation as ApproveRequestMutationType } from "@api/mutations/__generated__/ApproveRequestMutation.graphql";
import ConfirmationModal from "@/shared/ConfirmationModal";
import { useAlertStore } from "@/store/alertStore";
import { useAuthStore } from "@/store/authStore";
import { DeclineRequestMutation } from "@/api/mutations/DeclineRequestMutation";
import { ApproveRequestMutation } from "@/api/mutations/ApproveRequestMutation";
import FormDatePicker from "@/shared/FormDatePicker";
import { cn } from "@/lib/utils";
import { LAYER_PRIORITY, useEscapeClose } from "@/hooks/useEscapeClose";
import { CanEdit } from "@/shared/ViewOnly";

const PAGE_SIZE = 10;

type RequestsTableContentProps = {
  queryReference: PreloadedQuery<RequestsQueryType>;
  currentPage: number;
  pageSize: number;
  onNext: () => void;
  onPrevious: () => void;
  onNextChunk?: () => void;
  onPreviousChunk?: () => void;
  onGoToPage?: (page: number) => void;
  onPageLoaded: (payload: PageLoadedPayload) => void;
  isNavigating: boolean;
  renderRowActions?: (row: RequestRow) => ReactNode;
  isPageReachable: (page: number) => boolean;
  onReload?: () => void;
  isRefreshing?: boolean;
};

const RequestsTableContent = ({
  queryReference,
  currentPage,
  pageSize,
  onNext,
  onPrevious,
  onNextChunk,
  onPreviousChunk,
  onGoToPage,
  onPageLoaded,
  isNavigating,
  renderRowActions,
  isPageReachable,
  onReload,
  isRefreshing,
}: RequestsTableContentProps) => {
  const data = usePreloadedQuery<RequestsQueryType>(
    RequestsQuery,
    queryReference,
  );
  const connection = data.requests;

  if (!connection) {
    return (
      <div
        role="status"
        className="spark-card p-5 flex items-center gap-3 text-sm"
        style={{
          background: "var(--spark-surface)",
          border: "1px solid var(--spark-border)",
          color: "var(--spark-text-secondary)",
        }}
      >
        <AlertTriangle
          size={16}
          strokeWidth={1.75}
          style={{ color: "var(--spark-orange)" }}
          aria-hidden="true"
        />
        <span>Request data is not available.</span>
      </div>
    );
  }

  return (
    <DataTableRelay<RequestRow>
      connection={connection}
      columns={requestColumns}
      currentPage={currentPage}
      pageSize={pageSize}
      onNext={onNext}
      onPrevious={onPrevious}
      onNextChunk={onNextChunk}
      onPreviousChunk={onPreviousChunk}
      isPageReachable={isPageReachable}
      onGoToPage={onGoToPage}
      onRefresh={onReload}
      isRefreshing={isRefreshing}
      isNavigating={isNavigating}
      onPageLoaded={onPageLoaded}
      customActions={
        renderRowActions
          ? {
              headerLabel: "Actions",
              render: renderRowActions,
            }
          : undefined
      }
    />
  );
};

type RequestsListInnerProps = {
  filters?: {
    tenantId?: string;
    clientId?: string;
    retailerId?: string;
    distributorId?: string;
    statusId?: string;
    stateId?: string;
    date?: string;
    edited?: boolean;
    rmmClientId?: string;
  };
};

const RequestsListInner = ({ filters }: RequestsListInnerProps) => {
  const location = useLocation();
  const navigate = useNavigate();
  const showAlert = useAlertStore((state) => state.showAlert);
  const [commitDecline, isDeclineInFlight] =
    useMutation<DeclineRequestMutationType>(DeclineRequestMutation);
  // approveRequest is idempotent: for an already-approved request it
  // (re)creates the approved Event server-side and returns it, so it
  // doubles as our escape hatch for approved-but-eventless rows.
  const [commitApprove, isApproveInFlight] =
    useMutation<ApproveRequestMutationType>(ApproveRequestMutation);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [requestToDecline, setRequestToDecline] = useState<RequestRow | null>(
    null,
  );
  const [declineReason, setDeclineReason] = useState("");

  const {
    queryRef,
    displayPage,
    isNavigating,
    handlePageLoaded,
    isRefreshing,
    refresh,
    goNext,
    goPrevious,
    goNextChunk,
    goPreviousChunk,
    goToPage,
    isPageReachable,
  } = useRelayPagination<RequestsQueryType>({
    query: RequestsQuery,
    pageSize: PAGE_SIZE,
    initialVariables: { filters },
  });

  const handleViewRequest = useCallback(
    (request: RequestRow) => {
      navigate(`/request/view/${request.uuid}`, {
        state: {
          from: location.pathname,
        },
      });
    },
    [navigate, location.pathname],
  );

  const handleApproveRequest = useCallback(
    (request: RequestRow) => {
      navigate(`/event/create/${request.uuid}`);
    },
    [navigate],
  );

  const handleCreateEvent = useCallback(
    (request: RequestRow) => {
      navigate(`/event/create/${request.uuid}`);
    },
    [navigate],
  );

  // Escape hatch for approved-but-eventless rows: a backend bug used to
  // auto-approve client-created requests without ever creating the event,
  // leaving the row a dead-end (can't re-approve, can't open the create
  // form). approveRequest is idempotent and (re)creates the approved Event
  // server-side, so we replay it here and refresh the row to surface the
  // freshly-created event (and its recap surfaces).
  const handleCreateMissingEvent = useCallback(
    (request: RequestRow) => {
      if (!request.id) {
        console.error("Request ID is missing");
        return;
      }
      commitApprove({
        variables: { input: { id: request.id } },
        onCompleted: (response) => {
          if (response.approveRequest?.success) {
            showAlert("Missing event created", "success");
            refresh();
          } else {
            showAlert(
              `Error: ${response.approveRequest?.message ?? "Could not create the event"}`,
              "error",
            );
          }
        },
        onError: (error) => {
          showAlert(`Error creating event: ${error.message}`, "error");
        },
      });
    },
    [commitApprove, showAlert, refresh],
  );

  const handleEditRequest = useCallback(
    (request: RequestRow) => {
      navigate(`/request/edit/${request.uuid}`);
    },
    [navigate],
  );

  const handleDeclineClick = useCallback((request: RequestRow) => {
    setRequestToDecline(request);
    setIsModalOpen(true);
  }, []);

  const handleConfirmDecline = useCallback(() => {
    if (!requestToDecline?.id) {
      console.error("Request ID is missing");
      return;
    }
    const normalizedDeclineReason = declineReason.trim() || null;

    commitDecline({
      variables: {
        input: {
          id: requestToDecline.id,
          declineReason: normalizedDeclineReason,
        },
      },
      onCompleted: (response) => {
        if (response.declineRequest.success) {
          showAlert("Request declined successfully", "success");
          refresh();
        } else {
          showAlert(`Error: ${response.declineRequest.message}`, "error");
        }
      },
      onError: (error) => {
        showAlert(`Error declining request: ${error.message}`, "error");
      },
    });
  }, [requestToDecline, declineReason, commitDecline, showAlert, refresh]);

  const handleCloseModal = useCallback(() => {
    setIsModalOpen(false);
    setRequestToDecline(null);
    setDeclineReason("");
  }, []);

  const renderRequestActions = useCallback(
    (request: RequestRow) => {
      const statusSlug = request.status?.slug?.toLowerCase();
      const statusName = request.status?.name?.toLowerCase();
      const isApproved = statusName === "approved";
      const isDeclined = statusSlug === "declined";
      const hasEvent = Boolean(request.event?.id);
      // An approved request with no event is a dead-end the admin must be
      // able to recover from (legacy auto-approve bug). Treat it as its own
      // case so the Create-Event control fires the idempotent approveRequest
      // replay instead of the create form.
      const isApprovedEventless = isApproved && !hasEvent;
      // Enabled for normal pending rows AND the approved-but-eventless
      // recovery case; still blocked once an event exists or it's declined.
      const canCreateEvent =
        (!hasEvent && !isApproved && !isDeclined) || isApprovedEventless;

      const createEventLabel = hasEvent
        ? "Event already created"
        : isApprovedEventless
          ? "Create the missing event"
          : isDeclined
            ? "Cannot create event from declined request"
            : "Create Event from Request";

      return (
        <div className="flex items-center gap-1">
          <button
            type="button"
            className="spark-btn-ghost !p-1.5"
            title="View request"
            aria-label={`View ${request.name || "request"}`}
            onClick={() => handleViewRequest(request)}
          >
            <Eye size={15} strokeWidth={1.75} aria-hidden="true" />
          </button>

          <CanEdit>
          <button
            type="button"
            className="spark-btn-ghost !p-1.5"
            title="Edit request"
            aria-label={`Edit ${request.name || "request"}`}
            onClick={() => handleEditRequest(request)}
          >
            <Pencil size={15} strokeWidth={1.75} aria-hidden="true" />
          </button>
          </CanEdit>

          <CanEdit>
          <button
            type="button"
            className="spark-btn-ghost !p-1.5 disabled:opacity-35"
            title={createEventLabel}
            aria-label={createEventLabel}
            style={{ color: "var(--spark-sky)" }}
            onClick={() =>
              isApprovedEventless
                ? handleCreateMissingEvent(request)
                : handleCreateEvent(request)
            }
            disabled={!canCreateEvent || isApproveInFlight}
          >
            <CalendarDays size={15} strokeWidth={1.75} aria-hidden="true" />
          </button>
          </CanEdit>

          <CanEdit>
          <button
            type="button"
            className="spark-btn-ghost !p-1.5 disabled:opacity-35"
            title={isApproved ? "Already approved" : "Approve Request"}
            aria-label={isApproved ? "Already approved" : "Approve Request"}
            style={{ color: "var(--spark-ok-ink)" }}
            onClick={() => handleApproveRequest(request)}
            disabled={isApproved}
          >
            <CheckCircle2 size={15} strokeWidth={1.75} aria-hidden="true" />
          </button>
          </CanEdit>

          <CanEdit>
          <button
            type="button"
            className="spark-btn-ghost !p-1.5 disabled:opacity-35"
            title={isDeclined ? "Already declined" : "Decline Request"}
            aria-label={isDeclined ? "Already declined" : "Decline Request"}
            style={{ color: "var(--spark-orange)" }}
            onClick={() => handleDeclineClick(request)}
            disabled={isDeclined || isDeclineInFlight}
          >
            <XCircle size={15} strokeWidth={1.75} aria-hidden="true" />
          </button>
          </CanEdit>
        </div>
      );
    },
    [
      handleApproveRequest,
      handleViewRequest,
      handleCreateEvent,
      handleCreateMissingEvent,
      handleEditRequest,
      handleDeclineClick,
      isDeclineInFlight,
      isApproveInFlight,
    ],
  );

  return (
    <>
      <ConfirmationModal
        isOpen={isModalOpen}
        onClose={handleCloseModal}
        onConfirm={handleConfirmDecline}
        busy={isDeclineInFlight}
        title="Decline Request"
        message={`Are you sure you want to decline the request "${
          requestToDecline?.name || ""
        }"?`}
        confirmText="Decline"
        cancelText="Cancel"
        confirmButtonClass="danger"
      >
        <div className="pb-4 space-y-1.5">
          <label
            htmlFor="request-decline-reason"
            className="block text-xs font-medium"
            style={{ color: "var(--spark-text-meta)" }}
          >
            Decline reason
          </label>
          <textarea
            id="request-decline-reason"
            className="spark-input w-full rounded-lg px-3 py-2 text-sm outline-none"
            rows={4}
            value={declineReason}
            onChange={(event) => setDeclineReason(event.target.value)}
            placeholder="Write the reason for declining this request..."
          />
        </div>
      </ConfirmationModal>

      <Suspense fallback={<RecapsListSkeleton />}>
        {queryRef ? (
          <RequestsTableContent
            queryReference={queryRef}
            currentPage={displayPage}
            pageSize={PAGE_SIZE}
            onNext={goNext}
            onPrevious={goPrevious}
            onNextChunk={goNextChunk}
            onPreviousChunk={goPreviousChunk}
            isPageReachable={isPageReachable}
            onGoToPage={goToPage}
            isNavigating={isNavigating}
            onPageLoaded={handlePageLoaded}
            onReload={refresh}
            isRefreshing={isRefreshing}
            renderRowActions={renderRequestActions}
          />
        ) : (
          <RecapsListSkeleton />
        )}
      </Suspense>
    </>
  );
};

type RequestsListProps = {
  fixedFilters?: {
    edited?: boolean;
  };
};

const RequestsList = ({ fixedFilters }: RequestsListProps) => {
  const { tenantId } = useAuthStore();
  const navigate = useNavigate();
  const [isFiltersOpen, setIsFiltersOpen] = useState(false);
  const [filtersOverflow, setFiltersOverflow] = useState<"hidden" | "visible">(
    "hidden",
  );
  const filtersTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEscapeClose(
    isFiltersOpen,
    () => {
      if (filtersTimerRef.current) clearTimeout(filtersTimerRef.current);
      setFiltersOverflow("hidden");
      setIsFiltersOpen(false);
    },
    { priority: LAYER_PRIORITY.FILTER },
  );

  // Quick date-filter chips + Date sort, per the tracker-findability fix.
  // Default: no date filter ("all") + OLDEST-first ("asc"), so the board
  // reads chronologically top-to-bottom. This deliberately surfaces
  // recently-wrapped events (e.g. last week's Girl Beer bulk batch) near
  // the top instead of burying them ~100 rows down beneath future-dated
  // placeholders — the recurring "my bulk upload is missing" confusion.
  // Users can flip to newest-first via the Date sort toggle anytime.
  const [dateChip, setDateChip] = useState<
    "all" | "this_week" | "upcoming" | "past"
  >("all");
  const [dateSort, setDateSort] = useState<"asc" | "desc">("asc");

  // Translate the active chip into an inclusive YYYY-MM-DD range the
  // backend understands (RequestFiltersInput.start_date / end_date).
  const { startDate, endDate } = useMemo(() => {
    const iso = (d: Date) => d.toISOString().slice(0, 10);
    const today = new Date();
    const todayIso = iso(today);
    if (dateChip === "this_week") {
      const wk = new Date(today);
      wk.setDate(wk.getDate() + 7);
      return { startDate: todayIso, endDate: iso(wk) };
    }
    if (dateChip === "upcoming") {
      return { startDate: todayIso, endDate: undefined as string | undefined };
    }
    if (dateChip === "past") {
      const yest = new Date(today);
      yest.setDate(yest.getDate() - 1);
      return {
        startDate: undefined as string | undefined,
        endDate: iso(yest),
      };
    }
    return {
      startDate: undefined as string | undefined,
      endDate: undefined as string | undefined,
    };
  }, [dateChip]);

  const handleToggleFilters = () => {
    if (filtersTimerRef.current) clearTimeout(filtersTimerRef.current);
    if (isFiltersOpen) {
      setFiltersOverflow("hidden");
      setIsFiltersOpen(false);
    } else {
      setIsFiltersOpen(true);
      filtersTimerRef.current = setTimeout(
        () => setFiltersOverflow("visible"),
        320,
      );
    }
  };

  // Reailer States
  const [retailerLocationSearchTerm, setRetailerLocationSearchTerm] =
    useState("");
  const [retailerLocations, setRetailerLocations] = useState<
    Array<{ id: string; name: string }>
  >([]);
  const [isRetailerLocationsLoading, setIsRetailerLocationsLoading] =
    useState(false);
  const [retailerSearchTerm, setRetailerSearchTerm] = useState("");
  // Distributor states
  const [distributorLocationSearchTerm, setDistributorLocationSearchTerm] =
    useState("");
  const [distributorLocations, setDistributorLocations] = useState<
    Array<{ id: string; name: string }>
  >([]);
  const [isDistributorLocationsLoading, setIsDistributorLocationsLoading] =
    useState(false);
  const [distributorSearchTerm, setDistributorSearchTerm] = useState("");

  const { control, watch, reset, setValue } = useForm({
    defaultValues: {
      // tenant: "",
      client: "",
      retailerState: "",
      retailerLocation: "",
      distributorState: "",
      distributorLocation: "",
      rmmAsigned: "",
      retailer: "",
      distributor: "",
      requestType: "",
      status: "",
      state: "",
      date: "",
    },
  });
  // const selectedTenant = watch("tenant");
  //   const selectedClient = watch("client");
  const selectedRetailerState = watch("retailerState");
  const selectedRetailerLocation = watch("retailerLocation");
  const selectedRetailer = watch("retailer");

  const selectedDistributorState = watch("distributorState");
  const selectedDistributorLocation = watch("distributorLocation");
  const selectedDistributor = watch("distributor");
  const selectedStatus = watch("status");
  const selectedState = watch("state");
  const selectedRequestType = watch("requestType");
  const selectedDate = watch("date");
  const selectedRmmClient = watch("rmmAsigned");

  // rmm clients query (for filters)
  const rmmClientsData = useLazyLoadQuery<RmmClientsQueryType>(
    RmmClientsQuery,
    { tenantId: tenantId ?? "" },
    { fetchPolicy: "store-and-network" },
  );

  // Construct filters object for the query, excluding empty values
  const filters = useMemo(
    () => ({
      tenantId: tenantId || undefined,
      retailerId: selectedRetailer || undefined,
      retailerStateId: selectedRetailerState || undefined,
      distributorId: selectedDistributor || undefined,
      distributorStateId: selectedDistributorState || undefined,
      requestTypeId: selectedRequestType || undefined,
      statusId: selectedStatus || undefined,
      stateId: selectedState || undefined,
      date: selectedDate || undefined,
      // Quick-chip date range + Date column sort (backend PR #616).
      startDate,
      endDate,
      dateSort,
      rmmAsigned: selectedRmmClient || undefined,
      ...fixedFilters,
    }),
    [
      selectedDistributor,
      selectedDistributorState,
      selectedRequestType,
      selectedRetailer,
      selectedRetailerState,
      selectedState,
      selectedStatus,
      tenantId,
      fixedFilters,
      selectedDate,
      selectedRmmClient,
      startDate,
      endDate,
      dateSort,
    ],
  );

  const catalogFilters = useMemo(
    () => ({
      tenantId: tenantId || undefined,
    }),
    [tenantId],
  );

  const retailerCatalogFilters = useMemo(
    () => ({
      ...(selectedRetailerState ? { stateId: selectedRetailerState } : {}),
      ...(selectedRetailerLocation
        ? { locationId: selectedRetailerLocation }
        : {}),
    }),
    [selectedRetailerState, selectedRetailerLocation],
  );

  useEffect(() => {
    setValue("retailerLocation", "");
    setValue("retailer", "");
    setRetailerLocationSearchTerm("");
    setRetailerSearchTerm("");
  }, [selectedRetailerState, setValue]);

  useEffect(() => {
    setRetailerSearchTerm("");
    setValue("retailer", "");
  }, [selectedRetailerLocation, setValue]);

  useEffect(() => {
    if (!selectedRetailerState) {
      setRetailerLocations([]);
      setIsRetailerLocationsLoading(false);
      return;
    }

    let isCurrent = true;
    setIsRetailerLocationsLoading(true);

    fetchQuery<LocationsQueryType>(environment, LocationsQuery, {
      filters: {
        ...(selectedRetailerState ? { stateId: selectedRetailerState } : {}),
      },
      q: retailerLocationSearchTerm || null,
    })
      .toPromise()
      .then((data) => {
        if (!isCurrent) return;
        const nextLocations =
          data?.locations?.edges?.flatMap((edge) =>
            edge?.node ? [{ id: edge.node.id, name: edge.node.name }] : [],
          ) ?? [];
        setRetailerLocations(nextLocations);
        setIsRetailerLocationsLoading(false);
      })
      .catch(() => {
        if (!isCurrent) return;
        setRetailerLocations([]);
        setIsRetailerLocationsLoading(false);
      });

    return () => {
      isCurrent = false;
    };
  }, [retailerLocationSearchTerm, selectedRetailerState]);

  // Distributor locations effect
  const distributorCatalogFilters = useMemo(
    () => ({
      ...(selectedDistributorState
        ? { stateId: selectedDistributorState }
        : {}),
      ...(selectedDistributorLocation
        ? { locationId: selectedDistributorLocation }
        : {}),
    }),
    [selectedDistributorLocation, selectedDistributorState],
  );

  useEffect(() => {
    setValue("distributorLocation", "");
    setValue("distributor", "");
    setDistributorLocationSearchTerm("");
    setDistributorSearchTerm("");
  }, [selectedDistributorState, setValue]);

  useEffect(() => {
    setDistributorSearchTerm("");
    setValue("distributor", "");
  }, [selectedDistributorLocation, setValue]);

  useEffect(() => {
    if (!selectedDistributorState) {
      setDistributorLocations([]);
      setIsDistributorLocationsLoading(false);
      return;
    }

    let isCurrent = true;
    setIsDistributorLocationsLoading(true);

    fetchQuery<LocationsQueryType>(environment, LocationsQuery, {
      filters: {
        ...(selectedDistributorState
          ? { stateId: selectedDistributorState }
          : {}),
      },
      q: distributorLocationSearchTerm || null,
    })
      .toPromise()
      .then((data) => {
        if (!isCurrent) return;
        const nextLocations =
          data?.locations?.edges?.flatMap((edge) =>
            edge?.node ? [{ id: edge.node.id, name: edge.node.name }] : [],
          ) ?? [];
        setDistributorLocations(nextLocations);
        setIsDistributorLocationsLoading(false);
      })
      .catch(() => {
        if (!isCurrent) return;
        setDistributorLocations([]);
        setIsDistributorLocationsLoading(false);
      });

    return () => {
      isCurrent = false;
    };
  }, [distributorLocationSearchTerm, selectedDistributorState, tenantId]);

  const handleResetFilters = useCallback(() => {
    reset({
      client: "",
      retailerState: "",
      retailerLocation: "",
      distributorState: "",
      distributorLocation: "",
      retailer: "",
      distributor: "",
      requestType: "",
      status: "",
      state: "",
      date: "",
    });
    setRetailerSearchTerm("");
    setDistributorSearchTerm("");
    setRetailerLocationSearchTerm("");
    setDistributorLocationSearchTerm("");
  }, [reset]);

  const activeFiltersCount = Object.values(watch()).filter(Boolean).length;

  return (
    <Layout>
      <div className="spark-page spark-page-wide spark-fade-in spark-scale w-full space-y-5">
        <SparkPageHeader
          title={fixedFilters?.edited ? "Edited Requests" : "All Requests"}
          support={
            fixedFilters?.edited
              ? "Manage and review all edited requests submitted within the system."
              : "Manage and review all requests submitted within the system."
          }
          action={
            <CanEdit>
            <SparkPrimaryButton
              onClick={() => navigate("/event/create")}
              className="!py-2 !px-3.5 !text-xs"
            >
              <CalendarDays
                className="w-4 h-4"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <span>Create Event</span>
            </SparkPrimaryButton>
            </CanEdit>
          }
        />

        <CatalogsProvider
          clients={true}
          retailers={true}
          distributors={true}
          requestTypes={true}
          requestStatuses={true}
          clientsFilters={catalogFilters}
          requestTypesFilters={catalogFilters}
          retailersFilters={retailerCatalogFilters}
          retailersQuery={retailerSearchTerm.trim() || null}
          distributorsFilters={distributorCatalogFilters}
          distributorsQuery={distributorSearchTerm.trim() || null}
          requestStatusesFilters={catalogFilters}
          states={true}
        >
          {(catalogs) => {
            const isLoading = (key: keyof CatalogsState["loading"]) =>
              catalogs.loading[key];

            return (
              <div className="flex flex-col gap-4">
                <div
                  className="spark-card"
                  style={{
                    background: "var(--spark-surface)",
                    border: "1px solid var(--spark-border)",
                  }}
                >
                  <div
                    className="flex items-center justify-between cursor-pointer px-5 py-3.5 select-none"
                    onClick={handleToggleFilters}
                  >
                    <div className="flex items-center justify-between w-full gap-3">
                      <div className="flex items-center gap-2.5">
                        <div
                          className="p-2 rounded-lg"
                          style={{
                            background: "var(--spark-surface-2)",
                            border: "1px solid var(--spark-border)",
                            color: "var(--spark-text)",
                          }}
                        >
                          <Funnel
                            size={16}
                            strokeWidth={1.75}
                            aria-hidden="true"
                          />
                        </div>
                        <h3
                          className="text-base font-semibold m-0"
                          style={{ color: "var(--spark-text)" }}
                        >
                          Filters
                        </h3>
                        {activeFiltersCount > 0 && (
                          <span className="chip chip-muted tab-num">
                            {activeFiltersCount}
                          </span>
                        )}
                      </div>

                      {/* Right Side */}
                      <div className="flex items-center justify-between gap-3">
                        {activeFiltersCount > 0 && (
                          <SparkGhostButton
                            className="!py-1 !px-2.5 !text-xs"
                            onClick={(event) => {
                              event.stopPropagation();
                              handleResetFilters();
                            }}
                          >
                            <FunnelXIcon
                              className="w-3.5 h-3.5"
                              strokeWidth={1.75}
                              aria-hidden="true"
                            />
                            <span>Clear</span>
                          </SparkGhostButton>
                        )}

                        <span
                          className="text-xs font-medium"
                          style={{ color: "var(--spark-text-meta)" }}
                        >
                          {isFiltersOpen ? "Hide" : "Show"}
                        </span>

                        <ChevronDown
                          size={18}
                          strokeWidth={1.75}
                          style={{ color: "var(--spark-text-meta)" }}
                          className={cn(
                            "transition-transform duration-300",
                            isFiltersOpen ? "rotate-180" : "rotate-0",
                          )}
                          aria-hidden="true"
                        />
                      </div>
                    </div>
                  </div>

                  <div
                    style={{
                      maxHeight: isFiltersOpen ? "900px" : "0px",
                      overflow: filtersOverflow,
                      transition: "max-height 0.3s ease",
                    }}
                  >
                    <div
                      className="px-5 pb-5 pt-4 flex flex-col gap-4"
                      style={{
                        borderTop: "1px solid var(--spark-hairline)",
                      }}
                    >
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
                        <FormAutocomplete
                          control={control}
                          name="state"
                          label="State"
                          options={catalogs.states.map((state) => ({
                            label: state.code
                              ? `${state.name} (${state.code})`
                              : state.name,
                            value: state.id,
                            searchText: state.code
                              ? `${state.name} ${state.code}`
                              : state.name,
                          }))}
                          loading={isLoading("states")}
                          placeholder="Search state..."
                        />

                        <FormAutocomplete
                          control={control}
                          name="status"
                          label="Status"
                          options={catalogs.requestStatuses.map((s) => ({
                            label: s.name,
                            value: s.id,
                          }))}
                          loading={isLoading("requestStatuses")}
                          placeholder="Search status..."
                        />

                        <FormDatePicker
                          control={control}
                          name="date"
                          label="Filter by Date"
                          placeholder="Select date"
                        />

                        <FormAutocomplete
                          control={control}
                          name="requestType"
                          label="Request Type"
                          options={catalogs.requestTypes.map((s) => ({
                            label: s.name,
                            value: s.id,
                          }))}
                          loading={isLoading("requestTypes")}
                          placeholder="Search request type..."
                        />

                        <FormAutocomplete
                          control={control}
                          name="rmmAsigned"
                          label="RMM Client"
                          options={rmmClientsData.rmmClients.map((c) => ({
                            label: `${c.firstName} ${c.lastName}`,
                            value: c.id,
                          }))}
                          loading={isLoading("clients")}
                          placeholder="Search client..."
                        />
                        {/** Retailer control filter */}
                        <FormAutocomplete
                          control={control}
                          name="retailerState"
                          label="Retailer State"
                          options={catalogs.states.map((state) => ({
                            label: state.code
                              ? `${state.name} (${state.code})`
                              : state.name,
                            value: state.id,
                          }))}
                          placeholder="Search state..."
                          loading={isLoading("states")}
                          disabled={Boolean(selectedState)}
                        />
                        <FormAutocomplete
                          control={control}
                          name="retailerLocation"
                          label="Retailer Location"
                          options={retailerLocations.map((location) => ({
                            label: location.name,
                            value: location.id,
                          }))}
                          placeholder={
                            selectedRetailerState
                              ? "Search location..."
                              : "Select a state first"
                          }
                          loading={isRetailerLocationsLoading}
                          disabled={!selectedRetailerState}
                          onSearch={setRetailerLocationSearchTerm}
                        />
                        <FormAutocomplete
                          control={control}
                          name="retailer"
                          label="Filter by Retailer"
                          options={catalogs.retailers.map((r) => ({
                            label: r.name,
                            value: r.id,
                          }))}
                          placeholder={
                            selectedRetailerLocation
                              ? "Search retailer..."
                              : "Select a location first"
                          }
                          loading={isLoading("retailers")}
                          onSearch={setRetailerSearchTerm}
                          disabled={!selectedRetailerLocation}
                        />

                        {/** Distributor control filter */}
                        <FormAutocomplete
                          control={control}
                          name="distributorState"
                          label="Distributor State"
                          options={catalogs.states.map((state) => ({
                            label: state.code
                              ? `${state.name} (${state.code})`
                              : state.name,
                            value: state.id,
                            searchText: state.code
                              ? `${state.name} ${state.code}`
                              : state.name,
                          }))}
                          placeholder="Search state..."
                          loading={isLoading("states")}
                          disabled={Boolean(selectedState)}
                        />

                        <FormAutocomplete
                          control={control}
                          name="distributorLocation"
                          label="Distributor Location"
                          options={distributorLocations.map((location) => ({
                            label: location.name,
                            value: location.id,
                          }))}
                          placeholder={
                            selectedDistributorState
                              ? "Search location..."
                              : "Select a state first"
                          }
                          loading={isDistributorLocationsLoading}
                          disabled={!selectedDistributorState}
                          onSearch={setDistributorLocationSearchTerm}
                        />

                        <FormAutocomplete
                          control={control}
                          name="distributor"
                          label="Distributor"
                          options={catalogs.distributors.map((d) => ({
                            label: d.name,
                            value: d.id,
                          }))}
                          loading={isLoading("distributors")}
                          placeholder={
                            selectedDistributorLocation
                              ? "Search distributor..."
                              : "Select a location first"
                          }
                          onSearch={setDistributorSearchTerm}
                          disabled={!selectedDistributorLocation}
                        />
                      </div>
                    </div>
                  </div>
                </div>

                {/* Quick date-filter chips + Date sort toggle. Lets ops jump
                    to Past (wrapped events owing recaps) / This week /
                    Upcoming without digging through the Filters panel, and
                    flip the date order so soonest-first is one click away. */}
                <div className="flex flex-wrap items-center gap-2">
                  {(
                    [
                      ["all", "All"],
                      ["this_week", "This week"],
                      ["upcoming", "Upcoming"],
                      ["past", "Past"],
                    ] as const
                  ).map(([key, label]) => {
                    const active = dateChip === key;
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setDateChip(key)}
                        className="px-3 py-1.5 rounded-full text-xs font-semibold transition cursor-pointer"
                        style={{
                          background: active
                            ? "var(--spark-lime)"
                            : "transparent",
                          color: active
                            ? "var(--spark-on-accent)"
                            : "var(--spark-text)",
                          border: `1px solid ${
                            active ? "var(--spark-lime)" : "var(--spark-border)"
                          }`,
                        }}
                      >
                        {label}
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() =>
                      setDateSort((s) => (s === "desc" ? "asc" : "desc"))
                    }
                    className="ml-auto px-3 py-1.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 transition cursor-pointer"
                    style={{
                      background: "transparent",
                      color: "var(--spark-text)",
                      border: "1px solid var(--spark-border)",
                    }}
                    title="Toggle event-date sort"
                  >
                    <span>Date</span>
                    {dateSort === "desc" ? (
                      <>
                        <ArrowDown
                          size={13}
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
                        <span>Latest first</span>
                      </>
                    ) : (
                      <>
                        <ArrowUp
                          size={13}
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
                        <span>Soonest first</span>
                      </>
                    )}
                  </button>
                </div>

                <div>
                  <RequestsListInner
                    key={`${selectedRetailer}-${selectedDistributor}-${selectedStatus}-${selectedState}-${selectedDate}-${selectedRequestType}-${selectedRmmClient}-${dateChip}-${dateSort}-${JSON.stringify(fixedFilters)}`}
                    filters={filters}
                  />
                </div>
              </div>
            );
          }}
        </CatalogsProvider>
      </div>
    </Layout>
  );
};

export default RequestsList;
