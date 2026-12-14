import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { Controller, useForm, useWatch } from "react-hook-form";
import { useNavigate } from "react-router";
import SparkPageHeader from "@/shared/SparkPageHeader";
import SparkPrimaryButton from "@/shared/SparkPrimaryButton";
import SparkGhostButton, { SparkGhostLink } from "@/shared/SparkGhostButton";

import type {
  EventFormValues,
  EventFormProps,
} from "../../types/events/formTypes";

import { fetchQuery, useMutation } from "react-relay";
import environment from "@api/relay/environment";

import FormInputText from "@shared/FormInputText";
import FormInputTime from "@shared/FormInputTime";
import FormAutocomplete from "@shared/FormAutocomplete";
import FormDatePicker from "@shared/FormDatePicker";
import EditableLocationMap from "@shared/EditableLocationMap";
import FormAddressSearch from "@shared/FormAddressSearch";
import FormCheckbox from "@shared/FormCheckbox";
import FormTextarea from "@shared/FormTextarea";

import { ArrowLeft, Check, SaveIcon, XCircle } from "lucide-react";

import { LocationsQuery } from "@api/queries/LocationsQuery";
import type { LocationsQuery as LocationsQueryType } from "@api/queries/__generated__/LocationsQuery.graphql";

import { DistributorsQuery } from "@api/queries/DistributorsQuery";
import type { DistributorsQuery as DistributorsQueryType } from "@api/queries/__generated__/DistributorsQuery.graphql";
import { RetailersQuery } from "@api/queries/RetailersQuery";
import type { RetailersQuery as RetailersQueryType } from "@api/queries/__generated__/RetailersQuery.graphql";

import { CreateDistributorMutation } from "@api/mutations/CreateDistributorMutation";
import type { CreateDistributorMutation as CreateDistributorMutationType } from "@api/mutations/__generated__/CreateDistributorMutation.graphql";

import { RequestsQuery } from "@api/queries/RequestsQuery";
import type { RequestsQuery as RequestsQueryType } from "@api/queries/__generated__/RequestsQuery.graphql";
import { RequestUuidQuery } from "@api/queries/RequestUuidQuery";
import type { RequestUuidQuery as RequestUuidQueryType } from "@api/queries/__generated__/RequestUuidQuery.graphql";

import { CreateRetailerMutation } from "@api/mutations/CreateRetailerMutation";
import type { CreateRetailerMutation as CreateRetailerMutationType } from "@api/mutations/__generated__/CreateRetailerMutation.graphql";

import { useEntitiesByLocation } from "@/requests/hooks/useEntitiesByLocation";
import { useAlertStore } from "@/store/alertStore";
import { useLocationsByState } from "@/requests/hooks/useLocationsByState";
import { useSearchQuery } from "@/requests/hooks/useSearchQuery";
import { RmmClientsQuery } from "@/api/queries/RmmClientsQuery";
import type { RmmClientsQuery as RmmClientsQueryType } from "@/api/queries/__generated__/RmmClientsQuery.graphql";
import {
  extractDatePart,
  extractTimePart,
  resolveTimezoneIdByCityAndDate,
  resolveTimezoneIdByCoordinates,
  resolveTimezoneIdByDate,
  getCoordinatesByCity,
} from "@/utils";

interface CatalogItem {
  id: string;
  name: string;
  email?: string | null;
  address?: string | null;
  storeContact?: string | null;
  code?: string | null;
}

export default function EventForm({
  mode,
  eventTypes,
  tenantId,
  rmmClients = [],
  timezones = [],
  showRequestField = false,
  showAssociateRequestToggle = true,
  states = [],
  userIdLoggin = "",
  userUuidLoggin = "",
  requestContactInfo,
  contactMode,
  onSubmit,
  defaultValues = {},
  showIsNational = true,
  disableStateSelect = false,
  hideDistributorFields = false,
  onRefetch,
}: EventFormProps) {
  const renderCountRef = useRef(0);
  renderCountRef.current++;

  const safeDefaultValues: EventFormValues = {
    name: "",
    address: "",
    tenant: tenantId || "",
    eventTypeId: null,
    requestId: null,
    date: "",
    startTime: "",
    endTime: "",
    notes: "",
    isNational: false,
    rmmAsignedId: userIdLoggin,
    coordinates: null,
    timezoneId: null,
    distributorId: null,
    retailerId: null,
    distributorName: "",
    distributorEmail: "",
    retailerName: "",
    retailerAddress: "",
    retailerStoreContact: "",
    distributorLocationId: null,
    retailerLocationId: null,
    stateId: null,
    entitiesLocationId: null,
    entitiesLocationName: "",
    isNationalRetailer: true,
    ...defaultValues,
  };
  if (!safeDefaultValues.eventTypeId && eventTypes.length === 1) {
    safeDefaultValues.eventTypeId = eventTypes[0].id;
  }

  const navigate = useNavigate();

  const { showAlert } = useAlertStore();

  const [requestSearchTerm, setRequestSearchTerm] = useState("");
  const [requests, setRequests] = useState<
    Array<{ id: string; uuid: string; title: string }>
  >([]);
  const [requestLoading, setRequestLoading] = useState(false);
  const [requestDetailsLoading, setRequestDetailsLoading] = useState(false);

  const effectiveSearchTerm = showRequestField ? requestSearchTerm : "";
  useEffect(() => {
    if (!showRequestField) return;

    const q = effectiveSearchTerm.trim();
    setRequestLoading(true);

    const subscription = fetchQuery<RequestsQueryType>(
      environment,
      RequestsQuery,
      {
        first: 50,
        q: q || null,
      },
      { fetchPolicy: "network-only" },
    ).subscribe({
      next: (response) => {
        const parsed =
          response.requests?.edges?.flatMap((edge) =>
            edge?.node
              ? [
                  {
                    id: edge.node.id,
                    uuid: edge.node.uuid,
                    title: edge.node.name,
                  },
                ]
              : [],
          ) ?? [];

        setRequests(parsed);
      },
      error: (err: unknown) => {
        const error = err instanceof Error ? err : new Error(String(err));
        console.error("Error fetching requests:", error);
        setRequests([]);
        setRequestLoading(false);
      },
      complete: () => setRequestLoading(false),
    });

    return () => {
      subscription.unsubscribe();
    };
  }, [showRequestField, effectiveSearchTerm]);

  const requestOptions = useMemo(
    () =>
      requests.map((request) => ({
        value: request.id,
        label: request.title,
      })),
    [requests],
  );

  // ========================
  // INITIALIZE FORM AND FORM STATE
  // ========================
  const { handleSubmit, control, setValue, formState, watch } =
    useForm<EventFormValues>({
      defaultValues: safeDefaultValues,
    });

  const isDirty = formState.isDirty;

  // ========================
  // WATCHERS FOR COORDINATES & TIMEZONE AND HOOK
  // ========================
  const selectedTimezoneId = watch("timezoneId");
  const selectedCoordinates = watch("coordinates");
  const associateRequest = watch("associateRequest");
  const selectedRequestId = watch("requestId");

  useEffect(() => {
    if (mode !== "create") return;
    if (!userIdLoggin && !userUuidLoggin) return;
    if (!rmmClients.length) return;

    const selectedRmm =
      rmmClients.find((c) => c.id === userIdLoggin) ??
      rmmClients.find((c) => c.uuid === userUuidLoggin);

    if (selectedRmm) {
      setValue("rmmAsignedId", selectedRmm.id, {
        shouldDirty: false,
        shouldTouch: false,
      });
    }
  }, [mode, userIdLoggin, userUuidLoggin, rmmClients, setValue]);

  useEffect(() => {
    if (eventTypes.length !== 1) return;
    const current = watch("eventTypeId");
    if (current) return;
    setValue("eventTypeId", eventTypes[0].id, {
      shouldDirty: false,
      shouldTouch: false,
    });
  }, [eventTypes, setValue, watch]);

  const extractRmmClients = useCallback(
    (data: RmmClientsQueryType["response"]) =>
      data.rmmClients?.flatMap((e) => (e ? [e] : [])) ?? [],
    [],
  );
  const rmmSearchVariables = useMemo(() => ({ tenantId }), [tenantId]);

  const rmmSearchHook = useSearchQuery<
    { id: string; uuid: string; firstName: string; lastName: string },
    RmmClientsQueryType
  >({
    queryDocument: RmmClientsQuery,
    extractNodes: extractRmmClients,
    variables: rmmSearchVariables,
    minLength: 1,
  });

  const rmmOptions = useMemo(() => {
    const source =
      rmmSearchHook.searchTerm.trim().length >= 1
        ? rmmSearchHook.items
        : rmmClients;

    return source.map((c) => ({
      value: c.id,
      label: `${c.firstName} ${c.lastName}`,
    }));
  }, [rmmSearchHook.searchTerm, rmmSearchHook.items, rmmClients]);

  useEffect(() => {
    if (!showRequestField) return;
    if (associateRequest) return;
    setValue("requestId", null, {
      shouldDirty: true,
      shouldValidate: true,
    });
  }, [associateRequest, setValue, showRequestField]);

  useEffect(() => {
    if (!showRequestField) return;
    if (!associateRequest) return;
    if (!selectedRequestId) return;

    const selectedRequest = requests.find(
      (request) => request.id === selectedRequestId,
    );
    if (!selectedRequest?.uuid) return;

    const isInitialEditLoad =
      mode === "edit" && !hasSkippedInitialRequestInheritRef.current;

    if (isInitialEditLoad) {
      hasSkippedInitialRequestInheritRef.current = true;
      return;
    }

    let isCancelled = false;
    setRequestDetailsLoading(true);

    fetchQuery<RequestUuidQueryType>(
      environment,
      RequestUuidQuery,
      { uuid: selectedRequest.uuid },
      { fetchPolicy: "network-only" },
    )
      .toPromise()
      .then((response) => {
        if (isCancelled) return;

        const request = response?.request;
        if (!request) return;

        const requestDate =
          extractDatePart(request.date ?? "") ?? request.date ?? "";
        const requestStartTime =
          extractTimePart(request.startTime ?? "") ?? request.startTime ?? "";
        const requestEndTime =
          extractTimePart(request.endTime ?? "") ?? request.endTime ?? "";

        const stateId =
          request.retailer?.location?.state?.id ??
          request.distributor?.location?.state?.id ??
          null;
        const locationId =
          request.retailer?.location?.id ??
          request.distributor?.location?.id ??
          null;
        const isNationalRetailer = request.retailer?.isNational ?? true;

        setValue("name", request.name ?? "", {
          shouldDirty: true,
          shouldTouch: true,
        });
        setValue("address", request.address ?? "", {
          shouldDirty: true,
          shouldTouch: true,
        });
        setValue("date", requestDate, { shouldDirty: true, shouldTouch: true });
        setValue("startTime", requestStartTime, {
          shouldDirty: true,
          shouldTouch: true,
        });
        setValue("endTime", requestEndTime, {
          shouldDirty: true,
          shouldTouch: true,
        });
        setValue("timezoneId", request.timezone?.id ?? null, {
          shouldDirty: true,
          shouldTouch: true,
        });
        setValue(
          "coordinates",
          request.coordinates?.length ? [...request.coordinates] : null,
          {
            shouldDirty: true,
            shouldTouch: true,
          },
        );
        setValue("rmmAsignedId", request.rmmAsigned?.id ?? null, {
          shouldDirty: true,
          shouldTouch: true,
        });

        setValue("stateId", stateId, { shouldDirty: true, shouldTouch: true });
        setValue("isNationalRetailer", isNationalRetailer, {
          shouldDirty: true,
          shouldTouch: true,
        });
        setValue("entitiesLocationId", locationId, {
          shouldDirty: true,
          shouldTouch: true,
        });
        setValue(
          "distributorLocationId",
          request.distributor?.location?.id ?? locationId,
          {
            shouldDirty: true,
            shouldTouch: true,
          },
        );
        setValue(
          "retailerLocationId",
          request.retailer?.location?.id ?? locationId,
          {
            shouldDirty: true,
            shouldTouch: true,
          },
        );
        setValue("distributorId", request.distributor?.id ?? null, {
          shouldDirty: true,
          shouldTouch: true,
        });
        setValue("retailerId", request.retailer?.id ?? null, {
          shouldDirty: true,
          shouldTouch: true,
        });

        setValue("distributorName", request.distributorName ?? "", {
          shouldDirty: true,
          shouldTouch: true,
        });
        setValue("distributorEmail", request.distributorEmail ?? "", {
          shouldDirty: true,
          shouldTouch: true,
        });
        setValue("retailerName", request.retailerName ?? "", {
          shouldDirty: true,
          shouldTouch: true,
        });
        setValue("retailerAddress", request.retailerAddress ?? "", {
          shouldDirty: true,
          shouldTouch: true,
        });
        setValue("retailerStoreContact", request.retailerStoreContact ?? "", {
          shouldDirty: true,
          shouldTouch: true,
        });
      })
      .catch((error: unknown) => {
        if (isCancelled) return;
        const message =
          error instanceof Error
            ? error.message
            : "Unable to inherit fields from request";
        showAlert(message, "error");
      })
      .finally(() => {
        if (isCancelled) return;
        setRequestDetailsLoading(false);
      });

    return () => {
      isCancelled = true;
    };
  }, [
    mode,
    showRequestField,
    associateRequest,
    selectedRequestId,
    requests,
    setValue,
    showAlert,
  ]);

  // ========================
  // WATCH FOR SECTION ENTITIES
  // ========================
  const distributorId = watch("distributorId");
  const retailerId = watch("retailerId");
  const selectedStateId = watch("stateId");
  const selectedEntitiesLocationId = watch("entitiesLocationId");
  const isEntitiesLocationSelected = Boolean(selectedEntitiesLocationId);
  const isStateSelected = Boolean(selectedStateId);
  const isNationalRetailer = watch("isNationalRetailer") ?? true;
  const distributorLocationId = watch("distributorLocationId");
  const retailerLocationId = watch("retailerLocationId");
  const notesValue = watch("notes") || "";
  const prevStateIdRef = useRef<string | null | undefined>(undefined);
  const prevEntitiesLocationIdRef = useRef<string | null | undefined>(
    undefined,
  );
  const prevIsNationalRetailerRef = useRef<boolean | undefined>(undefined);
  const hasSkippedInitialRequestInheritRef = useRef(false);

  // ========================
  // DISTRIBUTORS AND RETAILERS
  // ========================
  useEffect(() => {
    if (prevStateIdRef.current === undefined) {
      prevStateIdRef.current = selectedStateId;
      return;
    }

    if (prevStateIdRef.current === (selectedStateId ?? null)) return;

    const isInitialEditLoad =
      mode === "edit" && !prevStateIdRef.current && selectedStateId;

    prevStateIdRef.current = selectedStateId ?? null;

    if (isInitialEditLoad) return;

    // =========================
    // RESET
    // =========================
    setValue("entitiesLocationId", null, {
      shouldDirty: true,
      shouldTouch: true,
    });

    setValue("distributorId", null, { shouldDirty: true, shouldTouch: true });
    setValue("retailerId", null, { shouldDirty: true, shouldTouch: true });

    setValue("distributorLocationId", null, {
      shouldDirty: true,
      shouldTouch: true,
    });
    setValue("retailerLocationId", null, {
      shouldDirty: true,
      shouldTouch: true,
    });

    setValue("distributorName", "", { shouldDirty: true, shouldTouch: true });
    setValue("distributorEmail", "", { shouldDirty: true, shouldTouch: true });
    setValue("retailerName", "", { shouldDirty: true, shouldTouch: true });
    setValue("retailerAddress", "", { shouldDirty: true, shouldTouch: true });
    setValue("retailerStoreContact", "", {
      shouldDirty: true,
      shouldTouch: true,
    });
  }, [mode, selectedStateId, setValue]);

  const stateOptions = useMemo(
    () =>
      states.map((state) => ({
        value: state.id,
        label: state.code ? `${state.name} (${state.code})` : state.name,
        searchText: state.code ? `${state.name} ${state.code}` : state.name,
      })),
    [states],
  );

  const extractLocations = useCallback(
    (data: LocationsQueryType["response"]) =>
      data.locations?.edges?.flatMap((e) => (e?.node ? [e.node] : [])) ?? [],
    [],
  );

  const locationsHook = useLocationsByState<
    { id: string; name: string },
    LocationsQueryType
  >({
    stateId: selectedStateId ?? null,
    queryDocument: LocationsQuery,
    extractNodes: extractLocations,
    initialItems: defaultValues?.entitiesLocationId
      ? [
          {
            id: defaultValues.entitiesLocationId,
            name:
              (defaultValues as { entitiesLocationName?: string })
                .entitiesLocationName || "",
          },
        ]
      : [],
  });

  const selectedDate = watch("date");
  const previousCityRef = useRef<string | null | undefined>(undefined);
  const previousDateRef = useRef<string | null | undefined>(undefined);
  const previousCoordinatesRef = useRef<string | null | undefined>(undefined);
  const isInitialMountRef = useRef(true);

  useEffect(() => {
    const handleTimezoneAndMap = async () => {
      if (!timezones.length) return;

      const currentCity =
        locationsHook.items.find((l) => l.id === selectedEntitiesLocationId)
          ?.name ?? null;
      const currentState =
        states.find((s) => s.id === selectedStateId)?.name ?? null;
      const currentDate = selectedDate ?? null;
      const coords = selectedCoordinates;

      const coordsStr = coords ? `${coords[0]},${coords[1]}` : null;

      const isInitial = isInitialMountRef.current;
      if (isInitial) {
        // Initialize refs without triggering updates
        previousCityRef.current = currentCity;
        previousDateRef.current = currentDate;
        previousCoordinatesRef.current = coordsStr;
        isInitialMountRef.current = false;
        return;
      }

      const cityChanged = currentCity !== previousCityRef.current;
      const dateChanged = currentDate !== previousDateRef.current;
      const coordsChanged = coordsStr !== previousCoordinatesRef.current;

      if (!cityChanged && !dateChanged && !coordsChanged) return;

      previousCityRef.current = currentCity;
      previousDateRef.current = currentDate;
      previousCoordinatesRef.current = coordsStr;

      // 1) City changed -> Update Map Coordinates & Timezone
      if (cityChanged && currentCity) {
        const newCoords = await getCoordinatesByCity(currentCity, currentState);
        if (newCoords) {
          setValue("coordinates", [newCoords.lat, newCoords.lng], {
            shouldDirty: true,
            shouldTouch: true,
          });
          previousCoordinatesRef.current = `${newCoords.lat},${newCoords.lng}`;

          let tzId = await resolveTimezoneIdByCoordinates(
            timezones,
            newCoords.lat,
            newCoords.lng,
          );
          if (tzId) {
            tzId =
              resolveTimezoneIdByDate(timezones, currentDate, tzId) ?? tzId;
            setValue("timezoneId", tzId, {
              shouldDirty: true,
              shouldTouch: true,
            });
          }
        } else {
          // Fallback if no coords found
          const result = await resolveTimezoneIdByCityAndDate(
            timezones,
            currentCity,
            currentState,
            currentDate,
            selectedTimezoneId,
          );
          if (result) {
            setValue("timezoneId", result, {
              shouldDirty: true,
              shouldTouch: true,
            });
          }
        }
        return;
      }

      // 2) Coordinates changed (from map click or address search) -> Update Timezone
      if (coordsChanged && coords && coords.length === 2) {
        let tzId = await resolveTimezoneIdByCoordinates(
          timezones,
          coords[0],
          coords[1],
        );
        if (tzId) {
          tzId = resolveTimezoneIdByDate(timezones, currentDate, tzId) ?? tzId;
          setValue("timezoneId", tzId, {
            shouldDirty: true,
            shouldTouch: true,
          });
        }
        return;
      }

      // 3) Only Date changed -> Recalculate DST without re-fetching coords if possible
      if (dateChanged && currentDate) {
        if (selectedTimezoneId) {
          const tzId = resolveTimezoneIdByDate(
            timezones,
            currentDate,
            selectedTimezoneId,
          );
          if (tzId && tzId !== selectedTimezoneId) {
            setValue("timezoneId", tzId, {
              shouldDirty: true,
              shouldTouch: true,
            });
          }
        } else if (coords && coords.length === 2) {
          let tzId = await resolveTimezoneIdByCoordinates(
            timezones,
            coords[0],
            coords[1],
          );
          if (tzId) {
            tzId =
              resolveTimezoneIdByDate(timezones, currentDate, tzId) ?? tzId;
            setValue("timezoneId", tzId, {
              shouldDirty: true,
              shouldTouch: true,
            });
          }
        } else if (currentCity) {
          const result = await resolveTimezoneIdByCityAndDate(
            timezones,
            currentCity,
            currentState,
            currentDate,
            selectedTimezoneId,
          );
          if (result) {
            setValue("timezoneId", result, {
              shouldDirty: true,
              shouldTouch: true,
            });
          }
        }
      }
    };

    handleTimezoneAndMap();
  }, [
    selectedEntitiesLocationId,
    selectedStateId,
    selectedDate,
    selectedCoordinates,
    timezones,
    locationsHook.items,
    states,
    selectedTimezoneId,
    setValue,
  ]);

  const extractDistributors = useCallback(
    (data: DistributorsQueryType["response"]) =>
      data.distributors?.edges?.flatMap((e) => (e?.node ? [e.node] : [])) ?? [],
    [],
  );

  const distributorsHook = useEntitiesByLocation<
    CatalogItem,
    DistributorsQueryType
  >({
    tenantId,
    entitiesLocationId:
      selectedEntitiesLocationId ?? defaultValues.entitiesLocationId ?? null,
    stateId: selectedStateId ?? null,
    filterByStateOnly: true,
    initialItems: defaultValues?.distributorId
      ? [
          {
            id: defaultValues.distributorId,
            name:
              (defaultValues as { distributorName?: string }).distributorName ||
              "",
          },
        ]
      : [],
    queryDocument: DistributorsQuery,
    extractNodes: extractDistributors,
  });

  const distributorOptions = useMemo(() => {
    const options = distributorsHook.items.map((d) => ({
      value: d.id,
      label: d.name,
    }));

    if (!distributorId) return options;
    if (options.some((o) => o.value === distributorId)) return options;

    const fallbackLabel =
      defaultValues.distributorName?.toString().trim() ||
      "Selected distributor";

    return [{ value: distributorId, label: fallbackLabel }, ...options];
  }, [distributorsHook.items, distributorId, defaultValues.distributorName]);

  const extractRetailers = useCallback(
    (data: RetailersQueryType["response"]) =>
      data.retailers?.edges?.flatMap((e) => (e?.node ? [e.node] : [])) ?? [],
    [],
  );

  const retailerAdditionalFilters = useMemo(
    () => ({ isNational: isNationalRetailer }),
    [isNationalRetailer],
  );

  const retailersHook = useEntitiesByLocation<CatalogItem, RetailersQueryType>({
    tenantId,
    entitiesLocationId:
      selectedEntitiesLocationId ?? defaultValues.entitiesLocationId ?? null,
    locationIdRequired: !isNationalRetailer,
    additionalFilters: retailerAdditionalFilters,
    initialItems: defaultValues?.retailerId
      ? [
          {
            id: defaultValues.retailerId,
            name:
              (defaultValues as { retailerName?: string }).retailerName || "",
          },
        ]
      : [],
    queryDocument: RetailersQuery,
    extractNodes: extractRetailers,
  });

  const retailerOptions = useMemo(() => {
    const options = retailersHook.items.map((r) => ({
      value: r.id,
      label: r.name,
    }));

    if (!retailerId) return options;
    if (options.some((o) => o.value === retailerId)) return options;

    const fallbackLabel =
      defaultValues.retailerName?.toString().trim() || "Selected retailer";

    return [{ value: retailerId, label: fallbackLabel }, ...options];
  }, [retailersHook.items, retailerId, defaultValues.retailerName]);

  /* ================= UI STATE ================= */
  const [showDistributorLocation, setShowDistributorLocation] = useState(false);
  const [showRetailerLocation, setShowRetailerLocation] = useState(false);

  const [commitCreateDistributor, isCreatingDistributor] =
    useMutation<CreateDistributorMutationType>(CreateDistributorMutation);

  const [commitCreateRetailer, isCreatingRetailer] =
    useMutation<CreateRetailerMutationType>(CreateRetailerMutation);

  const manualFields = useWatch({ control });

  const effectiveContactMode = useMemo(
    () => contactMode ?? (requestContactInfo ? "request" : "manual"),
    [contactMode, requestContactInfo],
  );

  const contactInfo = useMemo(() => {
    if (effectiveContactMode === "request") return requestContactInfo ?? {};
    return {
      distributorName: manualFields.distributorName ?? null,
      distributorEmail: manualFields.distributorEmail ?? null,
      retailerName: manualFields.retailerName ?? null,
      retailerAddress: manualFields.retailerAddress ?? null,
      retailerStoreContact: manualFields.retailerStoreContact ?? null,
    };
  }, [effectiveContactMode, manualFields, requestContactInfo]);

  const handleCreateDistributor = () => {
    const { distributorName, distributorEmail } = contactInfo;

    if (!tenantId) {
      showAlert("Missing tenantId", "error");
      return;
    }

    if (!distributorName || !distributorEmail || !distributorLocationId) {
      showAlert("Missing distributor data.", "error");
      return;
    }

    commitCreateDistributor({
      variables: {
        input: {
          tenantId,
          name: distributorName,
          email: distributorEmail,
          locationId: distributorLocationId,
        },
      },
      onCompleted: (res) => {
        const distributor = res.createDistributor?.distributor;
        if (res.createDistributor?.success && distributor) {
          setValue("distributorId", distributor.id, {
            shouldDirty: true,
            shouldTouch: true,
          });
          setShowDistributorLocation(false);
          onRefetch?.("distributors");
          showAlert(res.createDistributor.message, "success");
        } else {
          showAlert(res.createDistributor?.message ?? "Error", "error");
        }
      },
      onError: (e) => showAlert(e.message, "error"),
    });
  };

  const handleCreateRetailer = () => {
    const { retailerName, retailerAddress, retailerStoreContact } = contactInfo;

    if (!tenantId) {
      showAlert("Missing tenantId", "error");
      return;
    }

    if (!retailerName || !retailerAddress || !retailerLocationId) {
      showAlert("Missing retailer data.", "error");
      return;
    }

    commitCreateRetailer({
      variables: {
        input: {
          tenantId,
          name: retailerName,
          address: retailerAddress,
          storeContact: retailerStoreContact ?? "",
          locationId: retailerLocationId,
        },
      },
      onCompleted: (res) => {
        const retailer = res.createRetailer?.retailer;
        if (res.createRetailer?.success && retailer) {
          setValue("retailerId", retailer.id, {
            shouldDirty: true,
            shouldTouch: true,
          });
          setShowRetailerLocation(false);
          onRefetch?.("retailers");
          showAlert(res.createRetailer.message, "success");
        } else {
          showAlert(res.createRetailer?.message ?? "Error", "error");
        }
      },
      onError: (e) => showAlert(e.message, "error"),
    });
  };

  useEffect(() => {
    if (mode !== "create") return;

    if (!selectedEntitiesLocationId) return;

    if (!distributorLocationId) {
      setValue("distributorLocationId", selectedEntitiesLocationId, {
        shouldDirty: true,
        shouldTouch: true,
      });
    }

    if (!retailerLocationId) {
      setValue("retailerLocationId", selectedEntitiesLocationId, {
        shouldDirty: true,
        shouldTouch: true,
      });
    }
  }, [
    mode,
    selectedEntitiesLocationId,
    distributorLocationId,
    retailerLocationId,
    setValue,
  ]);

  useEffect(() => {
    const previousLocationId = prevEntitiesLocationIdRef.current;
    const currentLocationId = selectedEntitiesLocationId ?? null;

    if (previousLocationId === undefined) {
      prevEntitiesLocationIdRef.current = currentLocationId;
      return;
    }

    if (previousLocationId === (currentLocationId ?? null)) return;

    const isInitialEditLoad =
      mode === "edit" && !previousLocationId && currentLocationId;

    prevEntitiesLocationIdRef.current = currentLocationId;

    if (isInitialEditLoad) return;

    // =========================
    // RESET
    // =========================
    setValue("distributorId", null, { shouldDirty: true, shouldTouch: true });
    setValue("retailerId", null, { shouldDirty: true, shouldTouch: true });

    // Resetear términos de búsqueda en hooks
    distributorsHook.setSearchTerm("");
    retailersHook.setSearchTerm("");
  }, [mode, selectedEntitiesLocationId, setValue, distributorsHook, retailersHook]);

  useEffect(() => {
    if (prevIsNationalRetailerRef.current === undefined) {
      prevIsNationalRetailerRef.current = isNationalRetailer;
      return;
    }

    if (prevIsNationalRetailerRef.current === isNationalRetailer) return;

    prevIsNationalRetailerRef.current = isNationalRetailer;

    setValue("retailerId", null, {
      shouldDirty: true,
      shouldTouch: true,
    });
    retailersHook.setSearchTerm("");
  }, [isNationalRetailer, retailersHook, setValue]);

  useEffect(() => {
    if (!hideDistributorFields) return;

    setShowDistributorLocation(false);
    setValue("distributorId", null, {
      shouldDirty: true,
      shouldTouch: true,
    });
    setValue("distributorName", "", {
      shouldDirty: true,
      shouldTouch: true,
    });
    setValue("distributorEmail", "", {
      shouldDirty: true,
      shouldTouch: true,
    });
    setValue("distributorLocationId", null, {
      shouldDirty: true,
      shouldTouch: true,
    });
  }, [hideDistributorFields, setValue]);

  /* ================= RENDER ================= */
  return (
    <form
      onSubmit={handleSubmit(onSubmit)}
      className="spark-page spark-fade-in spark-scale w-full max-w-5xl space-y-5"
    >
      {/* ================= HEADER ================= */}
      <div className="space-y-2.5 pb-4 border-b border-spark-border">
        <div>
          <SparkGhostButton
            onClick={() => navigate(-1)}
            className="!py-1 !px-2 !text-xs"
          >
            <ArrowLeft className="w-3.5 h-3.5" strokeWidth={1.85} aria-hidden="true" />
            <span>Back</span>
          </SparkGhostButton>
        </div>
        <SparkPageHeader
          title={
            mode === "edit"
              ? (defaultValues?.name ?? "Edit event")
              : "Create event"
          }
          support={
            mode === "edit"
              ? "Update event details. Changes apply immediately after saving."
              : "Fill out the details below to schedule a new event."
          }
          action={
            <div className="flex items-center gap-2">
              <SparkGhostButton
                onClick={() => navigate(-1)}
                className="!py-2 !px-3 !text-xs"
              >
                <XCircle className="w-3.5 h-3.5" strokeWidth={1.85} aria-hidden="true" />
                <span>Cancel</span>
              </SparkGhostButton>
              <SparkPrimaryButton
                type="submit"
                disabled={!isDirty}
                className="!py-2 !px-3.5 !text-xs disabled:opacity-50"
              >
                <SaveIcon className="w-3.5 h-3.5" strokeWidth={1.9} aria-hidden="true" />
                <span>{mode === "edit" ? "Save changes" : "Create event"}</span>
              </SparkPrimaryButton>
            </div>
          }
        />
      </div>

      {/* ================= BASIC INFORMATION ================= */}
      <section className="spark-card bg-spark-surface border border-spark-border p-5 md:p-6 space-y-5">
        {showRequestField ? (
          <div className="rounded-xl bg-spark-surface-2 border border-spark-border p-4 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="font-semibold text-sm text-spark-text m-0">
                  Associate request
                </p>
                <p className="text-xs text-spark-secondary m-0 mt-0.5">
                  Link this event to an existing request.
                </p>
              </div>

              {showAssociateRequestToggle && (
                <FormCheckbox<EventFormValues>
                  name="associateRequest"
                  control={control}
                  label="Enable"
                />
              )}
            </div>

            <div
              className={`transition-opacity duration-200 ${
                showAssociateRequestToggle && !associateRequest
                  ? "opacity-50 pointer-events-none"
                  : "opacity-100"
              }`}
            >
              <FormAutocomplete<EventFormValues>
                name="requestId"
                control={control}
                label="Request"
                placeholder="Search request..."
                options={requestOptions}
                loading={requestLoading || requestDetailsLoading}
                onSearch={setRequestSearchTerm}
                disabled={
                  showAssociateRequestToggle ? !associateRequest : false
                }
              />

              {associateRequest && defaultValues?.requestId && (
                <div
                  className="inline-flex items-center gap-1 text-xs mt-1.5 font-medium"
                  style={{ color: "var(--spark-ok-ink)" }}
                >
                  <Check size={12} strokeWidth={2.2} aria-hidden="true" />
                  <span>This event is linked to an existing request</span>
                </div>
              )}
            </div>
          </div>
        ) : null}

        <div className="flex items-center justify-between gap-2">
          <h2 className="font-semibold text-sm text-spark-text m-0">
            Basic information
          </h2>
          <span className="text-xs text-spark-meta">Required fields</span>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <FormInputText
            name="name"
            control={control}
            label="Name"
            placeholder="Event name"
            rules={{ required: "Name is required" }}
          />

          {eventTypes.length > 1 ? (
            <FormAutocomplete
              name="eventTypeId"
              control={control}
              label="Event Type"
              placeholder="Search event type..."
              options={eventTypes.map((e) => ({
                value: e.id,
                label: e.name,
              }))}
              rules={{ required: "Event Type is required" }}
            />
          ) : null}

          <FormDatePicker
            name="date"
            placeholder="Select date"
            control={control}
            label="Date"
            rules={{
              required: "Date is required",
            }}
          />

          <FormAutocomplete
            name="timezoneId"
            control={control}
            label="Timezone"
            placeholder="Select location in map"
            disabled
            options={timezones.map((tz) => {
              const sign = tz.offset >= 0 ? "+" : "-";
              const abs = Math.abs(tz.offset);
              const hours = String(Math.floor(abs / 60)).padStart(2, "0");
              const minutes = String(abs % 60).padStart(2, "0");

              return {
                value: tz.id,
                label: `${tz.name} - ${tz.code} (UTC${sign}${hours}:${minutes})`,
              };
            })}
            rules={{ required: "Timezone is required" }}
          />

          <FormInputTime
            name="startTime"
            control={control}
            label="Start Time"
            rules={{ required: "Start Time is required" }}
          />

          <FormInputTime
            name="endTime"
            control={control}
            label="End Time"
            rules={{ required: "End Time is required" }}
          />

          <FormAutocomplete
            name="rmmAsignedId"
            control={control}
            label="RMM Assigned"
            placeholder="Search RMM..."
            options={rmmOptions}
            onSearch={rmmSearchHook.setSearchTerm}
            loading={rmmSearchHook.isLoading}
          />

          <div className="md:col-span-2">
            <FormAddressSearch<EventFormValues>
              name="address"
              control={control}
              label="Address"
              placeholder="Event address"
              rules={{ required: "Address is required" }}
              onSelect={(result) => {
                setValue("coordinates", [result.lat, result.lng], {
                  shouldDirty: true,
                  shouldTouch: true,
                });
              }}
            />
          </div>
        </div>
      </section>

      {/* ================= ENTITIES ================= */}
      <section className="spark-card bg-spark-surface border border-spark-border p-5 md:p-6 space-y-5">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div>
            <h2 className="font-semibold text-sm text-spark-text m-0">
              Event entities
            </h2>
            <p className="text-xs text-spark-secondary m-0 mt-0.5">
              Select existing records or create new ones if needed.
            </p>
          </div>
          <span className="text-xs text-spark-meta">
            Retailer &amp; distributor
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 w-full items-end">
          <FormAutocomplete<EventFormValues>
            name="stateId"
            control={control}
            label="State"
            placeholder="Select state..."
            options={stateOptions}
            disabled={!tenantId || disableStateSelect}
            rules={{ required: "State is required" }}
          />

          <Controller
            name="isNationalRetailer"
            control={control}
            render={({ field }) => (
              <div className="w-full space-y-1.5">
                <span className="block text-xs font-medium text-spark-meta">
                  Retailer scope
                </span>
                <label className="spark-input cursor-pointer flex items-center justify-between gap-3 rounded-xl min-h-11 px-3.5 bg-spark-surface-2 border border-spark-border w-full">
                  <span className="font-medium text-xs text-spark-text">
                    National retailer
                  </span>
                  <input
                    type="checkbox"
                    className="h-4 w-4 rounded border border-spark-border accent-[var(--spark-lime)] cursor-pointer"
                    checked={!!field.value}
                    onChange={(e) => field.onChange(e.target.checked)}
                    disabled={!tenantId}
                  />
                </label>
              </div>
            )}
          />

          <FormAutocomplete<EventFormValues>
            name="entitiesLocationId"
            control={control}
            label="City"
            placeholder="Select city..."
            options={locationsHook.items.map((l) => ({
              value: l.id,
              label: l.name,
            }))}
            loading={locationsHook.isLoading}
            onSearch={locationsHook.setSearchTerm}
            disabled={!tenantId || !selectedStateId}
            rules={{ required: "City is required" }}
          />
        </div>

        {!isStateSelected && (
          <p
            className="text-xs font-medium m-0"
            style={{ color: "var(--spark-orange)" }}
          >
            {hideDistributorFields
              ? "Select a state first to enable retailer."
              : "Select a state first to enable distributor."}
          </p>
        )}

        {isStateSelected &&
          !isNationalRetailer &&
          !isEntitiesLocationSelected && (
            <p
              className="text-xs font-medium m-0"
              style={{ color: "var(--spark-orange)" }}
            >
              Select a city first to enable retailer.
            </p>
          )}

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {!hideDistributorFields && (
            <div className="space-y-4 rounded-xl bg-spark-surface-2 border border-spark-border p-4">
              <p className="font-semibold text-sm text-spark-text m-0">
                Distributor
              </p>

              <FormAutocomplete
                name="distributorId"
                control={control}
                label="Select distributor"
                placeholder="Search distributor..."
                options={distributorOptions}
                onSearch={distributorsHook.setSearchTerm}
                disabled={!isStateSelected}
              />

              {!distributorId && (
                <div className="space-y-3">
                  <p className="text-xs text-spark-meta m-0">or</p>
                  {!showDistributorLocation ? (
                    <SparkGhostButton
                      className="!py-1.5 !px-3 !text-xs"
                      onClick={() => {
                        setShowDistributorLocation(true);

                        if (selectedEntitiesLocationId) {
                          setValue(
                            "distributorLocationId",
                            selectedEntitiesLocationId,
                            {
                              shouldDirty: true,
                              shouldTouch: true,
                            },
                          );
                        }
                      }}
                      disabled={!isStateSelected}
                    >
                      Create new distributor
                    </SparkGhostButton>
                  ) : (
                    <div className="space-y-3 border-t border-spark-border pt-4">
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <FormInputText
                          name="distributorName"
                          control={control}
                          label="Distributor name"
                          placeholder="Enter distributor name"
                        />
                        <FormInputText
                          name="distributorEmail"
                          control={control}
                          label="Distributor email"
                          placeholder="Enter distributor email"
                        />
                      </div>

                      <FormAutocomplete
                        name="distributorLocationId"
                        control={control}
                        label="Distributor location"
                        placeholder="Select location"
                        options={locationsHook.items.map((l) => ({
                          value: l.id,
                          label: l.name,
                        }))}
                        loading={locationsHook.isLoading}
                        onSearch={locationsHook.setSearchTerm}
                      />

                      <div className="flex gap-2">
                        <SparkPrimaryButton
                          className="!py-1.5 !px-3 !text-xs"
                          onClick={handleCreateDistributor}
                          disabled={
                            isCreatingDistributor || !isStateSelected
                          }
                        >
                          Confirm distributor
                        </SparkPrimaryButton>
                        <SparkGhostButton
                          className="!py-1.5 !px-3 !text-xs"
                          onClick={() => {
                            setShowDistributorLocation(false);
                            setValue("distributorLocationId", null);
                          }}
                        >
                          Cancel
                        </SparkGhostButton>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          <div className="space-y-4 rounded-xl bg-spark-surface-2 border border-spark-border p-4">
            <p className="font-semibold text-sm text-spark-text m-0">
              Retailer
            </p>

            <FormAutocomplete
              name="retailerId"
              control={control}
              label="Select retailer"
              placeholder="Search retailer..."
              options={retailerOptions}
              onSearch={retailersHook.setSearchTerm}
              disabled={
                !isNationalRetailer &&
                (!isStateSelected || !isEntitiesLocationSelected)
              }
            />

            {!retailerId && (
              <div className="space-y-3">
                <p className="text-xs text-spark-meta m-0">or</p>
                {!showRetailerLocation ? (
                  <SparkGhostButton
                    className="!py-1.5 !px-3 !text-xs"
                    onClick={() => {
                      setShowRetailerLocation(true);

                      if (selectedEntitiesLocationId) {
                        setValue(
                          "retailerLocationId",
                          selectedEntitiesLocationId,
                          {
                            shouldDirty: true,
                            shouldTouch: true,
                          },
                        );
                      }
                    }}
                    disabled={!isEntitiesLocationSelected}
                  >
                    Create new retailer
                  </SparkGhostButton>
                ) : (
                  <div className="space-y-3 border-t border-spark-border pt-4">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <FormInputText
                        name="retailerName"
                        control={control}
                        label="Retailer name"
                        placeholder="Enter retailer name"
                      />
                      <FormInputText
                        name="retailerAddress"
                        control={control}
                        label="Retailer address"
                        placeholder="Enter retailer address"
                      />
                      <FormInputText
                        name="retailerStoreContact"
                        control={control}
                        label="Store contact"
                        placeholder="Enter store contact"
                      />
                    </div>

                    <FormAutocomplete
                      name="retailerLocationId"
                      control={control}
                      label="Retailer location"
                      placeholder="Select location"
                      options={locationsHook.items.map((l) => ({
                        value: l.id,
                        label: l.name,
                      }))}
                      loading={locationsHook.isLoading}
                      onSearch={locationsHook.setSearchTerm}
                    />

                    <div className="flex gap-2">
                      <SparkPrimaryButton
                        className="!py-1.5 !px-3 !text-xs"
                        onClick={handleCreateRetailer}
                        disabled={
                          isCreatingRetailer || !isEntitiesLocationSelected
                        }
                      >
                        Confirm retailer
                      </SparkPrimaryButton>
                      <SparkGhostButton
                        className="!py-1.5 !px-3 !text-xs"
                        onClick={() => {
                          setShowRetailerLocation(false);
                          setValue("retailerLocationId", null);
                        }}
                      >
                        Cancel
                      </SparkGhostButton>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* ================= EVENT DETAILS ================= */}
      <section className="spark-card bg-spark-surface border border-spark-border p-5 md:p-6 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-semibold text-sm text-spark-text m-0">
            Event details
          </h2>
          <span
            className="text-xs tab-num"
            style={{
              color:
                notesValue.length > 480
                  ? "var(--spark-orange)"
                  : "var(--spark-text-meta)",
            }}
          >
            {notesValue.length}/500
          </span>
        </div>

        <FormTextarea
          name="notes"
          control={control}
          label="Additional Notes"
          placeholder="Enter any additional details or instructions..."
          rules={{
            maxLength: {
              value: 500,
              message: "Notes cannot exceed 500 characters",
            },
          }}
        />

        {showIsNational && (
          <FormCheckbox
            name="isNational"
            control={control}
            label="Is National?"
          />
        )}
      </section>

      {/* ================= LOCATION ================= */}
      <section className="spark-card bg-spark-surface border border-spark-border p-5 md:p-6 space-y-4">
        <h2 className="font-semibold text-sm text-spark-text m-0">Location</h2>

        <Controller
          name="coordinates"
          control={control}
          render={({ field }) => (
            <EditableLocationMap
              coordinates={field.value}
              onChange={field.onChange}
            />
          )}
        />
      </section>

      {/* ================= FOOTER ================= */}
      <div className="pt-2 flex items-center justify-end gap-2">
        <SparkGhostLink to="/events/list" className="!py-2 !px-3.5 !text-xs">
          <XCircle className="w-3.5 h-3.5" strokeWidth={1.85} aria-hidden="true" />
          <span>Cancel</span>
        </SparkGhostLink>
        <SparkPrimaryButton
          type="submit"
          disabled={!isDirty}
          className="!py-2 !px-4 !text-xs disabled:opacity-50"
        >
          <SaveIcon className="w-3.5 h-3.5" strokeWidth={1.9} aria-hidden="true" />
          <span>{mode === "edit" ? "Save changes" : "Create event"}</span>
        </SparkPrimaryButton>
      </div>
    </form>
  );
}
