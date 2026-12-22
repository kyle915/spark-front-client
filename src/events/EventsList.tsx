import {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { fetchQuery } from "react-relay";
import DataTableRelay from "@/shared/DataTableRelay";
import Layout from "@/layout/Layout";
import SparkPageHeader from "@/shared/SparkPageHeader";
import SparkFilterBar from "@/shared/SparkFilterBar";
import SparkGhostButton from "@/shared/SparkGhostButton";
import SparkConfirm from "@/shared/SparkConfirm";
import LeafTabs, { type LeafTabOption } from "@/motion/LeafTabs";
import ErrorBoundary from "@/components/ErrorBoundary";
import { EventsQuery } from "@api/queries/EventsQuery";
import type { EventsQuery as EventsQueryType } from "@api/queries/__generated__/EventsQuery.graphql";
import { StatesQuery } from "@api/queries/StatesQuery";
import type { StatesQuery as StatesQueryType } from "@api/queries/__generated__/StatesQuery.graphql";
import { RecapsListSkeleton } from "@/layout/PageSkeletons";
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
import type { EventRow } from "../types/columnsTypes";
import { eventColumns } from "@utils/columns";
import { useLocation, useNavigate } from "react-router";
import { useForm, type Control } from "react-hook-form";
import CatalogsProvider from "@shared/CatalogsProvider";
import FormAutocomplete from "@shared/FormAutocomplete";
import FormDatePicker from "@/shared/FormDatePicker";
import { useAuthStore } from "@/store/authStore";

import { RmmClientsQuery } from "@/api/queries/RmmClientsQuery";
import type { RmmClientsQuery as RmmClientsQueryType } from "@/api/queries/__generated__/RmmClientsQuery.graphql";

import { SuspendEventMutation } from "@api/mutations/SuspendEventMutation";
import type { SuspendEventMutation as SuspendEventMutationType } from "@api/mutations/__generated__/SuspendEventMutation.graphql";
import { ArchiveEventMutation } from "@api/mutations/ArchiveEventMutation";
import type { ArchiveEventMutation as ArchiveEventMutationType } from "@api/mutations/__generated__/ArchiveEventMutation.graphql";
import { ApproveEventMutation } from "@api/mutations/ApproveEventMutation";
import type { ApproveEventMutation as ApproveEventMutationType } from "@api/mutations/__generated__/ApproveEventMutation.graphql";
import { DeclineEventMutation } from "@api/mutations/DeclineEventMutation";
import type { DeclineEventMutation as DeclineEventMutationType } from "@api/mutations/__generated__/DeclineEventMutation.graphql";
import environment from "@api/relay/environment";

import {
  Archive,
  CheckCircle2,
  ChevronDown,
  Eye,
  FunnelX,
  PauseCircle,
  Pencil,
  SlidersHorizontal,
  XCircle,
} from "lucide-react";
import { useAlertStore } from "@/store/alertStore";
import type { EventStatusFilterEnum } from "@api/queries/__generated__/EventsQuery.graphql";
import { CanEdit } from "@/shared/ViewOnly";

const PAGE_SIZE = 10;

type StatusTabKey = "" | "APPROVED" | "PENDING" | "SUSPENDED" | "DECLINED";

const STATUS_TAB_OPTIONS: readonly LeafTabOption<StatusTabKey>[] = [
  { key: "", label: "All" },
  { key: "APPROVED", label: "Approved" },
  { key: "PENDING", label: "Pending" },
  { key: "SUSPENDED", label: "Suspended" },
  { key: "DECLINED", label: "Declined" },
];

type EventsTableContentProps = {
  queryReference: PreloadedQuery<EventsQueryType>;
  currentPage: number;
  pageSize: number;
  onNext: () => void;
  onPrevious: () => void;
  onNextChunk?: () => void;
  onPreviousChunk?: () => void;
  onGoToPage: (page: number) => void;
  onPageLoaded: (payload: PageLoadedPayload) => void;
  isNavigating: boolean;
  renderRowActions?: (row: EventRow) => ReactNode;
  isPageReachable: (page: number) => boolean;
  onReload?: () => void;
  isRefreshing?: boolean;
};

const EventsTableContent = ({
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
}: EventsTableContentProps) => {
  const data = usePreloadedQuery<EventsQueryType>(EventsQuery, queryReference);
  const connection = data.events;

  if (!connection) {
    return (
      <div className="spark-card p-6 text-sm text-spark-secondary border border-spark-border bg-spark-surface">
        Event data is not available right now.
      </div>
    );
  }

  return (
    <DataTableRelay<EventRow>
      connection={connection}
      columns={eventColumns}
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

type EventsListInnerProps = {
  filters?: {
    tenantId?: string;
    eventTypeId?: string;
    eventStatus?: EventStatusFilterEnum;
    requestId?: string;
    date?: string;
    stateId?: string;
    retailerStateId?: string;
    distributorStateId?: string;
    edited?: boolean;
    rmmAsigned?: string;
  };
  isArchivedView?: boolean;
  onRefreshReady?: (refreshFn: () => void) => void;
};

type PendingAction =
  | { kind: "approve"; row: EventRow }
  | { kind: "suspend"; row: EventRow }
  | { kind: "decline"; row: EventRow }
  | { kind: "archive"; row: EventRow };

const EventsListInner = ({
  filters,
  isArchivedView,
  onRefreshReady,
}: EventsListInnerProps) => {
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
  } = useRelayPagination<EventsQueryType>({
    query: EventsQuery,
    pageSize: PAGE_SIZE,
    initialVariables: { filters },
  });
  const location = useLocation();
  const navigate = useNavigate();
  const showAlert = useAlertStore((state) => state.showAlert);
  const [commitSuspend, isSuspending] =
    useMutation<SuspendEventMutationType>(SuspendEventMutation);
  const [commitArchive, isArchiving] =
    useMutation<ArchiveEventMutationType>(ArchiveEventMutation);
  const [commitApprove, isApproving] =
    useMutation<ApproveEventMutationType>(ApproveEventMutation);
  const [commitDecline, isDeclining] =
    useMutation<DeclineEventMutationType>(DeclineEventMutation);
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(
    null,
  );

  useEffect(() => {
    if (onRefreshReady) {
      onRefreshReady(refresh);
    }
  }, [onRefreshReady, refresh]);

  const handleViewEvent = useCallback(
    (dataEvent: EventRow) => {
      navigate(`/event/view/${dataEvent.uuid}`, {
        state: { from: location.pathname },
      });
    },
    [navigate, location.pathname],
  );

  const handleEditEvent = useCallback(
    (dataEvent: EventRow) => {
      navigate(`/event/edit/${dataEvent.uuid}`, {
        state: { from: location.pathname },
      });
    },
    [navigate, location.pathname],
  );

  const handleConfirmPending = useCallback(() => {
    if (!pendingAction?.row?.id) return;
    const { kind, row } = pendingAction;
    if (kind === "approve") {
      commitApprove({
        variables: { input: { id: row.id } },
        onCompleted: (response) => {
          setPendingAction(null);
          if (response.approveEvent?.success) {
            showAlert("Event approved successfully", "success");
            refresh();
          } else {
            showAlert(
              `Error: ${response.approveEvent?.message ?? "Unable to approve event"}`,
              "error",
            );
          }
        },
        onError: (error) => {
          setPendingAction(null);
          showAlert(`Error approving event: ${error.message}`, "error");
        },
      });
      return;
    }
    if (kind === "suspend") {
      commitSuspend({
        variables: { input: { id: row.id } },
        onCompleted: (response) => {
          setPendingAction(null);
          if (response.suspendEvent?.success) {
            showAlert("Event suspended successfully", "success");
            refresh();
          } else {
            showAlert(
              `Error: ${response.suspendEvent?.message ?? "Unable to suspend event"}`,
              "error",
            );
          }
        },
        onError: (error) => {
          setPendingAction(null);
          showAlert(`Error suspending event: ${error.message}`, "error");
        },
      });
      return;
    }
    if (kind === "decline") {
      commitDecline({
        variables: { input: { id: row.id } },
        onCompleted: (response) => {
          setPendingAction(null);
          if (response.declineEvent?.success) {
            showAlert("Event declined successfully", "success");
            refresh();
          } else {
            showAlert(
              `Error: ${response.declineEvent?.message ?? "Unable to decline event"}`,
              "error",
            );
          }
        },
        onError: (error) => {
          setPendingAction(null);
          showAlert(`Error declining event: ${error.message}`, "error");
        },
      });
      return;
    }
    commitArchive({
      variables: { input: { id: row.id } },
      onCompleted: (response) => {
        setPendingAction(null);
        if (response.archiveEvent?.success) {
          showAlert("Event archived successfully", "success");
          refresh();
        } else {
          showAlert(
            `Error: ${response.archiveEvent?.message ?? "Unable to archive event"}`,
            "error",
          );
        }
      },
      onError: (error) => {
        setPendingAction(null);
        showAlert(`Error archiving event: ${error.message}`, "error");
      },
    });
  }, [
    commitApprove,
    commitArchive,
    commitDecline,
    commitSuspend,
    pendingAction,
    refresh,
    showAlert,
  ]);

  const renderEventsActions = useCallback(
    (dataEvent: EventRow) => {
      const statusSlug = dataEvent.status?.slug?.toLowerCase();
      const statusName = dataEvent.status?.name?.toLowerCase();
      const isSuspended =
        statusSlug === "suspended" ||
        statusName === "suspended" ||
        statusName === "suspendido";
      const isArchived =
        statusSlug === "archived" ||
        statusName === "archived" ||
        statusName === "archivado";
      const isApproved =
        statusSlug === "approved" ||
        statusName === "approved" ||
        statusName === "aprobado";
      const isDeclined =
        statusSlug === "declined" ||
        statusName === "declined" ||
        statusName === "declinado";
      return (
        <div className="flex items-center gap-1">
          <button
            type="button"
            className="spark-btn-ghost !p-1.5"
            onClick={() => handleViewEvent(dataEvent)}
            title="View event"
            aria-label={`View ${dataEvent.name || "event"}`}
          >
            <Eye size={15} strokeWidth={1.85} aria-hidden="true" />
          </button>
          <CanEdit>
          <button
            type="button"
            className="spark-btn-ghost !p-1.5"
            onClick={() => handleEditEvent(dataEvent)}
            title="Edit event"
            aria-label={`Edit ${dataEvent.name || "event"}`}
          >
            <Pencil size={15} strokeWidth={1.85} aria-hidden="true" />
          </button>
          </CanEdit>
          {isArchivedView ? null : (
            <>
              <CanEdit>
              <button
                type="button"
                className="spark-btn-ghost !p-1.5 disabled:opacity-35"
                title={isApproved ? "Already approved" : "Approve event"}
                onClick={() =>
                  setPendingAction({ kind: "approve", row: dataEvent })
                }
                disabled={isApproved || isApproving}
                aria-label="Approve event"
                style={{ color: "var(--spark-ok-ink)" }}
              >
                <CheckCircle2 size={15} strokeWidth={1.85} aria-hidden="true" />
              </button>
              </CanEdit>
              <CanEdit>
              <button
                type="button"
                className="spark-btn-ghost !p-1.5 disabled:opacity-35"
                title={isDeclined ? "Already declined" : "Decline event"}
                onClick={() =>
                  setPendingAction({ kind: "decline", row: dataEvent })
                }
                disabled={isDeclined || isDeclining}
                aria-label="Decline event"
                style={{ color: "var(--spark-orange)" }}
              >
                <XCircle size={15} strokeWidth={1.85} aria-hidden="true" />
              </button>
              </CanEdit>
              <CanEdit>
              <button
                type="button"
                className="spark-btn-ghost !p-1.5 disabled:opacity-35"
                title={isSuspended ? "Already suspended" : "Suspend event"}
                onClick={() =>
                  setPendingAction({ kind: "suspend", row: dataEvent })
                }
                disabled={isSuspended || isSuspending}
                aria-label="Suspend event"
                style={{ color: "var(--spark-gold, var(--spark-orange))" }}
              >
                <PauseCircle size={15} strokeWidth={1.85} aria-hidden="true" />
              </button>
              </CanEdit>
              <CanEdit>
              <button
                type="button"
                className="spark-btn-ghost !p-1.5 disabled:opacity-35"
                title={isArchived ? "Already archived" : "Archive event"}
                onClick={() =>
                  setPendingAction({ kind: "archive", row: dataEvent })
                }
                disabled={isArchived || isArchiving}
                aria-label="Archive event"
                style={{ color: "var(--spark-text-meta)" }}
              >
                <Archive size={15} strokeWidth={1.85} aria-hidden="true" />
              </button>
              </CanEdit>
            </>
          )}
        </div>
      );
    },
    [
      handleEditEvent,
      handleViewEvent,
      isApproving,
      isDeclining,
      isSuspending,
      isArchiving,
      isArchivedView,
    ],
  );

  const actionMeta = useMemo(() => {
    if (!pendingAction) return null;
    const label = pendingAction.row.name || "this event";
    switch (pendingAction.kind) {
      case "approve":
        return {
          title: "Approve event?",
          body: `Approve "${label}" so it moves into the active schedule?`,
          confirmLabel: "Approve",
          tone: "default" as const,
          busy: isApproving,
        };
      case "suspend":
        return {
          title: "Suspend event?",
          body: `Suspend "${label}"? Staff will see it paused until reactivated.`,
          confirmLabel: "Suspend",
          tone: "danger" as const,
          busy: isSuspending,
        };
      case "decline":
        return {
          title: "Decline event?",
          body: `Decline "${label}"? This marks the event as declined.`,
          confirmLabel: "Decline",
          tone: "danger" as const,
          busy: isDeclining,
        };
      case "archive":
        return {
          title: "Archive event?",
          body: `Archive "${label}"? Archived events move out of the active list.`,
          confirmLabel: "Archive",
          tone: "danger" as const,
          busy: isArchiving,
        };
    }
  }, [isApproving, isArchiving, isDeclining, isSuspending, pendingAction]);

  return (
    <>
      {pendingAction && actionMeta ? (
        <SparkConfirm
          title={actionMeta.title}
          body={actionMeta.body}
          confirmLabel={actionMeta.confirmLabel}
          tone={actionMeta.tone}
          busy={actionMeta.busy}
          onConfirm={handleConfirmPending}
          onCancel={() => setPendingAction(null)}
        />
      ) : null}

      <Suspense fallback={<RecapsListSkeleton />}>
        {queryRef ? (
          <EventsTableContent
            queryReference={queryRef}
            currentPage={displayPage}
            pageSize={PAGE_SIZE}
            onNext={goNext}
            onPrevious={goPrevious}
            onNextChunk={goNextChunk}
            onPreviousChunk={goPreviousChunk}
            onGoToPage={goToPage}
            isNavigating={isNavigating}
            onPageLoaded={handlePageLoaded}
            onReload={refresh}
            isRefreshing={isRefreshing}
            renderRowActions={renderEventsActions}
            isPageReachable={isPageReachable}
          />
        ) : (
          <RecapsListSkeleton />
        )}
      </Suspense>
    </>
  );
};

type StateOption = {
  value: string;
  label: string;
  searchText?: string;
};

type StateNode = {
  id: string;
  name: string;
  code: string;
};

const buildStateOptions = (
  edges?: ReadonlyArray<{ node?: StateNode | null } | null> | null,
): StateOption[] => {
  const states =
    edges
      ?.map((edge) => edge?.node)
      .filter((node): node is StateNode => Boolean(node?.id))
      .map((state) => {
        const label = `${state.name} (${state.code})`;
        return {
          value: state.id,
          label,
          searchText: `${state.name} ${state.code}`,
        };
      }) ?? [];

  return states.sort((a, b) => a.label.localeCompare(b.label));
};

type EventsListProps = {
  fixedFilters?: {
    edited?: boolean;
    archived?: boolean;
  };
};

type EventsListFiltersForm = {
  eventType: string;
  status: StatusTabKey;
  request: string;
  date: string;
  stateId: string;
  retailerStateId: string;
  distributorStateId: string;
  rmmAsigned: string;
};

/**
 * Deferred secondary catalog loader: keeps `CatalogsProvider` (eventTypes +
 * requests), `RmmClientsQuery`, and `StatesQuery` off the cold mount of
 * `EventsList` until the user opens Advanced filters.
 */
const DeferredEventsFilterCatalogs = ({
  tenantId,
  control,
  selectedStateId,
}: {
  tenantId: string | null | undefined;
  control: Control<EventsListFiltersForm>;
  selectedStateId: string;
}) => {
  const [retailerStateOptions, setRetailerStateOptions] = useState<
    StateOption[]
  >([]);
  const [distributorStateOptions, setDistributorStateOptions] = useState<
    StateOption[]
  >([]);
  const [retailerStateSearch, setRetailerStateSearch] = useState("");
  const [distributorStateSearch, setDistributorStateSearch] = useState("");
  const [isRetailerStateLoading, setIsRetailerStateLoading] = useState(false);
  const [isDistributorStateLoading, setIsDistributorStateLoading] =
    useState(false);
  const retailerStateRequestIdRef = useRef(0);
  const distributorStateRequestIdRef = useRef(0);

  const rmmClientsData = useLazyLoadQuery<RmmClientsQueryType>(
    RmmClientsQuery,
    { tenantId: tenantId ?? "" },
    { fetchPolicy: "store-or-network" },
  );

  useEffect(() => {
    const requestId = ++retailerStateRequestIdRef.current;
    const q = retailerStateSearch.trim();
    setIsRetailerStateLoading(true);

    const subscription = fetchQuery<StatesQueryType>(
      environment,
      StatesQuery,
      { q: q || null, first: 200 },
      { fetchPolicy: "store-or-network" },
    ).subscribe({
      next: (data) => {
        if (retailerStateRequestIdRef.current !== requestId) return;
        setRetailerStateOptions(buildStateOptions(data?.states?.edges));
      },
      error: () => {
        if (retailerStateRequestIdRef.current !== requestId) return;
        setRetailerStateOptions([]);
        setIsRetailerStateLoading(false);
      },
      complete: () => {
        if (retailerStateRequestIdRef.current !== requestId) return;
        setIsRetailerStateLoading(false);
      },
    });

    return () => subscription?.unsubscribe();
  }, [retailerStateSearch]);

  useEffect(() => {
    const requestId = ++distributorStateRequestIdRef.current;
    const q = distributorStateSearch.trim();
    setIsDistributorStateLoading(true);

    const subscription = fetchQuery<StatesQueryType>(
      environment,
      StatesQuery,
      { q: q || null, first: 200 },
      { fetchPolicy: "store-or-network" },
    ).subscribe({
      next: (data) => {
        if (distributorStateRequestIdRef.current !== requestId) return;
        setDistributorStateOptions(buildStateOptions(data?.states?.edges));
      },
      error: () => {
        if (distributorStateRequestIdRef.current !== requestId) return;
        setDistributorStateOptions([]);
        setIsDistributorStateLoading(false);
      },
      complete: () => {
        if (distributorStateRequestIdRef.current !== requestId) return;
        setIsDistributorStateLoading(false);
      },
    });

    return () => subscription?.unsubscribe();
  }, [distributorStateSearch]);

  return (
    <CatalogsProvider eventTypes requests>
      {(catalogs) => (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <FormAutocomplete
            control={control}
            name="eventType"
            label="Event type"
            options={catalogs.eventTypes.map((t) => ({
              label: t.name,
              value: t.id,
            }))}
            placeholder="Search event type…"
          />
          <FormAutocomplete
            control={control}
            name="stateId"
            label="State"
            options={retailerStateOptions}
            placeholder={
              isRetailerStateLoading ? "Loading states…" : "Search state…"
            }
            onSearch={setRetailerStateSearch}
          />
          <FormAutocomplete
            control={control}
            name="request"
            label="Linked request"
            options={catalogs.requests.map((r) => ({
              label: r.name,
              value: r.id,
            }))}
            placeholder="Search request…"
          />
          <FormAutocomplete
            control={control}
            name="retailerStateId"
            label="Retailer state"
            options={retailerStateOptions}
            placeholder={
              isRetailerStateLoading ? "Loading states…" : "Search state…"
            }
            onSearch={setRetailerStateSearch}
            disabled={Boolean(selectedStateId)}
          />
          <FormAutocomplete
            control={control}
            name="distributorStateId"
            label="Distributor state"
            options={distributorStateOptions}
            placeholder={
              isDistributorStateLoading ? "Loading states…" : "Search state…"
            }
            onSearch={setDistributorStateSearch}
            disabled={Boolean(selectedStateId)}
          />
          <FormDatePicker
            control={control}
            name="date"
            label="Event date"
            placeholder="Select date"
          />
          <FormAutocomplete
            control={control}
            name="rmmAsigned"
            label="Assigned RMM"
            options={rmmClientsData.rmmClients.map((c) => ({
              label: `${c.firstName} ${c.lastName}`,
              value: c.id,
            }))}
            placeholder="Search RMM…"
          />
        </div>
      )}
    </CatalogsProvider>
  );
};

const EventsList = ({ fixedFilters }: EventsListProps) => {
  const { tenantId } = useAuthStore();

  const { control, watch, setValue, reset } = useForm<EventsListFiltersForm>({
    defaultValues: {
      eventType: "",
      status: "",
      request: "",
      date: "",
      stateId: "",
      retailerStateId: "",
      distributorStateId: "",
      rmmAsigned: "",
    },
  });

  const selectedEventType = watch("eventType");
  const selectedStatus = watch("status");
  const selectedRequest = watch("request");
  const selectedDate = watch("date");
  const selectedStateId = watch("stateId");
  const selectedRetailerStateId = watch("retailerStateId");
  const selectedDistributorStateId = watch("distributorStateId");
  const selectedRmmClient = watch("rmmAsigned");

  const [isFiltersOpen, setIsFiltersOpen] = useState(false);
  const [catalogsMounted, setCatalogsMounted] = useState(false);

  const handleToggleFilters = () => {
    setIsFiltersOpen((prev) => {
      const next = !prev;
      if (next) setCatalogsMounted(true);
      return next;
    });
  };

  const activeFilterCount = [
    selectedEventType,
    selectedRequest,
    selectedDate,
    selectedStateId,
    selectedRetailerStateId,
    selectedDistributorStateId,
    selectedRmmClient,
  ].filter(Boolean).length;

  const hasAnyFilter = activeFilterCount > 0 || Boolean(selectedStatus);

  const derivedStatus: EventStatusFilterEnum | undefined =
    fixedFilters?.archived === true
      ? "ARCHIVED"
      : selectedStatus
        ? selectedStatus
        : undefined;

  const filters = {
    tenantId: tenantId || undefined,
    eventTypeId: selectedEventType || undefined,
    eventStatus: derivedStatus,
    requestId: selectedRequest || undefined,
    date: selectedDate || undefined,
    stateId: selectedStateId || undefined,
    retailerStateId: selectedRetailerStateId || undefined,
    distributorStateId: selectedDistributorStateId || undefined,
    edited: fixedFilters?.edited || undefined,
    rmmAsigned: selectedRmmClient || undefined,
  };

  const isEditedView = fixedFilters?.edited;
  const isArchivedView = fixedFilters?.archived;

  const pageTitle = isEditedView
    ? "Edited events"
    : isArchivedView
      ? "Archived events"
      : "All events";

  const pageDescription = isEditedView
    ? "Scheduled activations that have been edited after creation."
    : isArchivedView
      ? "Archived events removed from the active schedule."
      : "Browse, filter, and moderate scheduled events across your workspace.";

  return (
    <Layout>
      <div className="spark-page spark-fade-in spark-scale w-full max-w-[1600px] space-y-4">
        <SparkPageHeader title={pageTitle} support={pageDescription} />

        <SparkFilterBar
          label="Events"
          trailing={
            <div className="flex items-center gap-2">
              {hasAnyFilter ? (
                <SparkGhostButton
                  onClick={() => reset()}
                  className="!py-1.5 !px-2.5 !text-xs"
                >
                  <FunnelX size={13} strokeWidth={1.85} aria-hidden="true" />
                  <span>Clear</span>
                </SparkGhostButton>
              ) : null}
              <SparkGhostButton
                onClick={handleToggleFilters}
                aria-expanded={isFiltersOpen}
                className="!py-1.5 !px-3 !text-xs"
              >
                <SlidersHorizontal
                  size={13}
                  strokeWidth={1.85}
                  aria-hidden="true"
                />
                <span>
                  More filters
                  {activeFilterCount > 0 ? ` (${activeFilterCount})` : ""}
                </span>
                <ChevronDown
                  size={13}
                  strokeWidth={1.85}
                  className={`transition-transform duration-200 ${
                    isFiltersOpen ? "rotate-180" : "rotate-0"
                  }`}
                  aria-hidden="true"
                />
              </SparkGhostButton>
            </div>
          }
        >
          {!isArchivedView ? (
            <LeafTabs
              size="sm"
              ariaLabel="Filter events by status"
              value={selectedStatus}
              onChange={(next) => setValue("status", next)}
              options={STATUS_TAB_OPTIONS}
            />
          ) : (
            <span className="chip chip-muted">Archived</span>
          )}
        </SparkFilterBar>

        {catalogsMounted ? (
          <div
            className={
              isFiltersOpen
                ? "spark-card bg-spark-surface border border-spark-border p-5"
                : "hidden"
            }
          >
            <ErrorBoundary fallback={null}>
              <Suspense
                fallback={
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    {[0, 1, 2].map((idx) => (
                      <div
                        key={idx}
                        className="spark-skeleton skeleton-block h-11 rounded-xl"
                      />
                    ))}
                  </div>
                }
              >
                <DeferredEventsFilterCatalogs
                  tenantId={tenantId}
                  control={control}
                  selectedStateId={selectedStateId}
                />
              </Suspense>
            </ErrorBoundary>
          </div>
        ) : null}

        <EventsListInner
          key={`${selectedEventType}-${selectedStatus}-${selectedRequest}-${selectedStateId}-${selectedRetailerStateId}-${selectedDistributorStateId}-${selectedDate}-${selectedRmmClient}`}
          filters={filters}
          isArchivedView={isArchivedView}
        />
      </div>
    </Layout>
  );
};

export default EventsList;
