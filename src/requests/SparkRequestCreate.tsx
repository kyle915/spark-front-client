import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, Bookmark, ChevronDown, MapPin, Package, Plus, X } from "lucide-react";
import {
  useLazyLoadQuery,
  useMutation,
  usePreloadedQuery,
  useQueryLoader,
  type PreloadedQuery,
} from "react-relay/hooks";
import { useNavigate, useSearchParams } from "react-router";
import Layout from "@/layout/Layout";
import ErrorBoundary from "@/components/ErrorBoundary";
// GooglePlacesInput powers the Address field's autocomplete and, via
// matchTimezoneOption, derives the venue's timezone from the picked
// place — mirroring the external /spark-form. This pulls the Google
// Maps loader into the Create Request chunk, which is the intended
// trade for not shipping requests with a guessed (wrong) timezone.
import { useAuthStore } from "@/store/authStore";
import { useAlertStore } from "@/store/alertStore";
import useSparkRole from "@/hooks/useSparkRole";
import {
  LAYER_PRIORITY,
  useDismissableLayer,
  useEscapeClose,
} from "@/hooks/useEscapeClose";
import { useWorkspaceEpoch } from "@/api/relay/environment";
import { MyPreferencesQuery } from "@/api/queries/MyPreferencesQuery";
import type { MyPreferencesQuery as MyPreferencesQueryType } from "@api/queries/__generated__/MyPreferencesQuery.graphql";
import { SetMyPreferencesMutation } from "@/api/mutations/SetMyPreferencesMutation";
import type { SetMyPreferencesMutation as SetMyPreferencesMutationType } from "@api/mutations/__generated__/SetMyPreferencesMutation.graphql";
import {
  REQUEST_TEMPLATES_PREFS_KEY,
  deleteSavedRequestTemplate,
  mergeSavedRequestTemplates,
  parseSavedRequestTemplates,
  readLocalRequestTemplates,
  upsertSavedRequestTemplate,
  writeLocalRequestTemplates,
  type SavedRequestTemplate,
  type SavedRequestTemplateInput,
} from "./requestTemplateHelpers";
import GooglePlacesInput from "@/components/inputs/GooglePlacesInput";
import {
  ianaFromCoordsAndState,
  matchTimezoneOption,
  resolveAddressPlace,
} from "@/components/inputs/googlePlacesHelpers";
import { AccountMapQuery } from "@/api/queries/AccountMapQuery";
import type { AccountMapQuery as AccountMapQueryType } from "@api/queries/__generated__/AccountMapQuery.graphql";
import { AccountMapStoreSignalsQuery } from "@/api/queries/AccountMapStoreSignalsQuery";
import type { AccountMapStoreSignalsQuery as AccountMapStoreSignalsQueryType } from "@api/queries/__generated__/AccountMapStoreSignalsQuery.graphql";
import { InventoryWorkspaceQuery } from "@/api/queries/InventoryQueries";
import type { InventoryQueriesWorkspaceQuery as InventoryWorkspaceQueryType } from "@api/queries/__generated__/InventoryQueriesWorkspaceQuery.graphql";
import { fetchAccountList } from "@/components/pages/map/accountListApi";
import { CoverageMark } from "@/components/pages/map/AccountMapView";
import {
  marketFromAddress,
  type ListEntry,
  type PinRow,
} from "@/components/pages/map/accountStores";
import {
  buildUnifiedVenueIndex,
  formatCoverageBadge,
  formatVenueSubMeta,
  matchUnifiedVenues,
  type PriorRequestEdgeNode,
  type UnifiedVenueSuggestion,
} from "./unifiedVenueIndex";
import TimeSlotSelect from "@/components/inputs/TimeSlotSelect";
// resolveTimezoneIdByDate maps a picked zone to its DST-correct STD/DST
// sibling for a given date. We dedupe the Time Zone dropdown to one
// option per region (Pacific/Central/…), so we re-expand the picked
// region to the right sibling for the visit date at submit time.
import { resolveTimezoneIdByDate } from "@/utils";
import { generateWeeklyRepeatDates } from "./repeatDates";
import { listedRequestTypes } from "./requestTypeChoices";
import {
  isEventActivationRequestType,
  isOnPremiseRequestType,
  isTorchRequestForm,
  selectedProductsInclude5mgOr10mg,
  torchActivationFieldsComplete,
  torchActivationGraphqlFields,
  torchActivationNoteLines,
  torchNonActiveGraphqlFields,
  torchNonActiveNoteLines,
} from "@/public/form/torchRequestForm";
import EventActivationSchedule from "@/public/form/components/EventActivationSchedule";
import {
  buildQuickDatePresets,
  computeCreateRequestBlocker,
  showsBaCountSelector,
  showsEventActivationSchedule,
  showsLegacyBulkDates,
  visitSlotIssues,
  visitSlotsForSubmit,
  type VisitSlot,
} from "@/public/form/eventActivationSchedule";
import { CreateRequestMutation } from "@/api/mutations/RequestMutation";
import type { RequestMutation } from "@api/mutations/__generated__/RequestMutation.graphql";
import { CreateRecurringRequestSeriesMutation } from "@/api/mutations/CreateRecurringRequestSeriesMutation";
import type { CreateRecurringRequestSeriesMutation as CreateRecurringSeriesMutationType } from "@api/mutations/__generated__/CreateRecurringRequestSeriesMutation.graphql";
import {
  DEFAULT_RECURRING_OCCURRENCES,
  MAX_RECURRING_OCCURRENCES,
  MIN_RECURRING_OCCURRENCES,
  computeRecurringSeriesDates,
  formatRecurringDatePreview,
  formatRecurringSuccessToast,
  type RecurringCadence,
} from "./recurringSeriesHelpers";
import { CreateDistributorMutation } from "@/api/mutations/CreateDistributorMutation";
import type { CreateDistributorMutation as CreateDistributorMutationType } from "@api/mutations/__generated__/CreateDistributorMutation.graphql";
import { RequestTypesQuery } from "@/api/queries/RequestTypesQuery";
import type { RequestTypesQuery as RequestTypesQueryType } from "@api/queries/__generated__/RequestTypesQuery.graphql";
import { TimezonesQuery } from "@/api/queries/TimezonesQuery";
import type { TimezonesQuery as TimezonesQueryType } from "@api/queries/__generated__/TimezonesQuery.graphql";
import { RmmClientsQuery } from "@/api/queries/RmmClientsQuery";
import type { RmmClientsQuery as RmmClientsQueryType } from "@api/queries/__generated__/RmmClientsQuery.graphql";
import { ProductsQuery } from "@/api/queries/ProductsQuery";
import type { ProductsQuery as ProductsQueryType } from "@api/queries/__generated__/ProductsQuery.graphql";
import { CreateFormVenueIndexQuery } from "@/api/queries/CreateFormVenueIndexQuery";
import type { CreateFormVenueIndexQuery as CreateFormVenueIndexQueryType } from "@api/queries/__generated__/CreateFormVenueIndexQuery.graphql";
import { DistributorsQuery } from "@/api/queries/DistributorsQuery";
import type { DistributorsQuery as DistributorsQueryType } from "@api/queries/__generated__/DistributorsQuery.graphql";
import CoBrandPicker from "@/public/form/components/CoBrandPicker";
import {
  coBrandBlocker,
  coBrandsPayload,
  type CoBrandSelection,
} from "@/public/form/components/coBrandPayload";
import { useTenantPublic } from "@/public/form/hooks/useTenantPublic";
import PasteDetailsPanel, {
  type ZoneState,
} from "@/requests/pasteDetails/PasteDetailsPanel";
import NaturalLanguageBulkPanel from "@/requests/pasteDetails/NaturalLanguageBulkPanel";
import {
  advanceQueue,
  draftFormValues,
  hasFullAddress,
  queueLabel,
  type PasteQueue,
  type PastedDraft,
} from "@/requests/pasteDetails/pasteDetails";
// Start/End time pickers (TimeSlotSelect) ship inline so the time is
// set at create time rather than deferred to the edit page. They still
// default to 12:00 PM – 4:00 PM via useState init.

/**
 * Spark v2 — minimal "Express" request form.
 * Wireframe: spark-demo/request-form.html Express mode (6 fields).
 *
 * A single-page form that collects only the essentials, synthesizes safe
 * defaults for the rest, and auto-assigns to the first available RMM so
 * the request lands in the right approval queue.
 *
 * The previous comprehensive form is preserved at /requests/create-detailed
 * for cases that need product/distributor/store-manager detail.
 */

const inputStyle: React.CSSProperties = {
  background: "var(--spark-bg)",
  border: "1px solid var(--spark-border)",
  borderRadius: 12,
  padding: "0.75rem 0.95rem",
  color: "var(--spark-text)",
  fontSize: "0.9rem",
  outline: "none",
  width: "100%",
  fontFamily: "Space Grotesk, sans-serif",
};

/**
 * Deferred loader for the unified Account Map + Request venue type-ahead index.
 * Rendered inside its own <Suspense fallback={null}> so it fetches in the
 * background and never blocks the form's first paint. Merges:
 *   1. `AccountMapQuery` pins (`s<pk>` request doors + `e<pk>` recap-discovered doors)
 *   2. `AccountListQuery` uploaded roster doors (`Never visited` CSV accounts)
 *   3. `CreateFormVenueIndexQuery` prior requests (carrying distributor & type defaults)
 */
const VenueIndexReader: React.FC<{
  tenantId: string | null;
  reqQueryRef: PreloadedQuery<CreateFormVenueIndexQueryType>;
  mapQueryRef: PreloadedQuery<AccountMapQueryType>;
  onLoaded: (index: UnifiedVenueSuggestion[]) => void;
}> = ({ tenantId, reqQueryRef, mapQueryRef, onLoaded }) => {
  const reqData = usePreloadedQuery<CreateFormVenueIndexQueryType>(
    CreateFormVenueIndexQuery,
    reqQueryRef,
  );
  const mapData = usePreloadedQuery<AccountMapQueryType>(
    AccountMapQuery,
    mapQueryRef,
  );
  const [accountList, setAccountList] = useState<ListEntry[]>([]);

  useEffect(() => {
    let active = true;
    if (!tenantId) {
      setAccountList([]);
      return;
    }
    fetchAccountList(tenantId)
      .then((rows) => {
        if (active) setAccountList(rows);
      })
      .catch(() => {
        if (active) setAccountList([]);
      });
    return () => {
      active = false;
    };
  }, [tenantId]);

  useEffect(() => {
    const requestNodes: PriorRequestEdgeNode[] = [];
    for (const e of reqData?.requests?.edges ?? []) {
      const n = e?.node;
      if (!n) continue;
      requestNodes.push({
        name: n.name,
        date: n.date,
        address: n.address,
        distributorId: n.distributor?.id ? String(n.distributor.id) : null,
        requestTypeId: n.requestType?.id ? String(n.requestType.id) : null,
        retailerName: n.retailer?.name ?? null,
      });
    }
    const mapPins: PinRow[] = (mapData?.accountMapPins ?? []).map((p) => ({
      name: p.name ?? "",
      address: p.address ?? "",
      lat: Number(p.lat),
      lng: Number(p.lng),
      date: p.date ?? null,
      retailerName: p.retailerName ?? "",
      locationName: p.locationName ?? "",
      stateCode: p.stateCode ?? "",
      coverageClass: p.coverageClass ?? "never_visited",
      visitCount: Number(p.visitCount ?? 0) || 0,
      planned: Boolean(p.planned),
      storeKey: p.storeKey ?? "",
      lastVisitDate: p.lastVisitDate ?? null,
    }));
    onLoaded(
      buildUnifiedVenueIndex({
        requestNodes,
        mapPins,
        accountList,
      }),
    );
  }, [accountList, mapData, onLoaded, reqData]);

  return null;
};

const VenueIndexLoader: React.FC<{
  tenantId: string | null;
  onLoaded: (index: UnifiedVenueSuggestion[]) => void;
}> = ({ tenantId, onLoaded }) => {
  const [reqQueryRef, loadReq] = useQueryLoader<CreateFormVenueIndexQueryType>(
    CreateFormVenueIndexQuery,
  );
  const [mapQueryRef, loadMap] = useQueryLoader<AccountMapQueryType>(
    AccountMapQuery,
  );

  useEffect(() => {
    loadReq(
      { first: 200, filters: tenantId ? { tenantId } : null },
      { fetchPolicy: "store-or-network" },
    );
    loadMap(
      { tenantId: tenantId || null, first: 2000, offset: 0 },
      { fetchPolicy: "store-or-network" },
    );
  }, [tenantId, loadReq, loadMap]);

  if (!reqQueryRef || !mapQueryRef) return null;
  return (
    <VenueIndexReader
      tenantId={tenantId}
      reqQueryRef={reqQueryRef}
      mapQueryRef={mapQueryRef}
      onLoaded={onLoaded}
    />
  );
};

type StoreSignalRow =
  AccountMapStoreSignalsQueryType["response"]["accountMapStoreSignals"][number];
type InventoryStockRow = NonNullable<
  InventoryWorkspaceQueryType["response"]["inventoryWorkspace"]
>["stockItems"][number];

const US_STATE_NAMES: Record<string, string> = {
  AL: "alabama", AK: "alaska", AZ: "arizona", AR: "arkansas", CA: "california",
  CO: "colorado", CT: "connecticut", DE: "delaware", DC: "district of columbia",
  FL: "florida", GA: "georgia", HI: "hawaii", ID: "idaho", IL: "illinois",
  IN: "indiana", IA: "iowa", KS: "kansas", KY: "kentucky", LA: "louisiana",
  ME: "maine", MD: "maryland", MA: "massachusetts", MI: "michigan", MN: "minnesota",
  MS: "mississippi", MO: "missouri", MT: "montana", NE: "nebraska", NV: "nevada",
  NH: "new hampshire", NJ: "new jersey", NM: "new mexico", NY: "new york",
  NC: "north carolina", ND: "north dakota", OH: "ohio", OK: "oklahoma",
  OR: "oregon", PA: "pennsylvania", RI: "rhode island", SC: "south carolina",
  SD: "south dakota", TN: "tennessee", TX: "texas", UT: "utah", VT: "vermont",
  VA: "virginia", WA: "washington", WV: "west virginia", WI: "wisconsin",
  WY: "wyoming",
};

function normContextText(value: string | null | undefined): string {
  return (value ?? "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function extractStateCodeForContext(address: string, fallbackState: string): string {
  const fromAddr = marketFromAddress(address).state;
  if (fromAddr) return fromAddr.toUpperCase();
  const m = address.match(/,\s*([A-Za-z]{2})(?:\s+\d{5}(?:-\d{4})?|\s*,|\s*$)/);
  if (m?.[1]) return m[1].toUpperCase();
  return fallbackState.trim().toUpperCase();
}

function findMatchingStoreSignal(
  signals: ReadonlyArray<StoreSignalRow>,
  venue: string,
  address: string,
  stateCode: string,
): StoreSignalRow | null {
  const normVenue = normContextText(venue);
  const normAddr = normContextText(address);
  const addrStreet = normContextText(address.split(",")[0] ?? "");
  const targetState = stateCode.trim().toUpperCase();
  if (!normVenue && !normAddr) return null;

  let best: { row: StoreSignalRow; score: number } | null = null;
  for (const row of signals) {
    const hasIntel = Boolean(
      row.stockoutRisk.trim() ||
        row.reorderOpportunity.trim() ||
        row.competitorBrand.trim() ||
        row.competitorPromo.trim() ||
        row.managerNote.trim() ||
        row.managerContact.trim(),
    );
    if (!hasIntel) continue;

    const sigState = (row.stateCode ?? "").trim().toUpperCase();
    if (targetState && sigState && targetState !== sigState) continue;

    const sigAddr = normContextText(row.address);
    const sigStreet = normContextText((row.address ?? "").split(",")[0] ?? "");
    const sigName = normContextText(row.storeName || row.chain);

    let score = 0;
    if (addrStreet.length >= 5 && sigStreet && addrStreet === sigStreet) {
      score = 100;
    } else if (
      normAddr.length >= 8 &&
      sigAddr.length >= 8 &&
      (sigAddr.includes(normAddr) || normAddr.includes(sigAddr))
    ) {
      score = 90;
    } else if (normVenue.length >= 3 && sigName && sigName === normVenue) {
      score = targetState && sigState === targetState ? 80 : 70;
    } else if (
      normVenue.length >= 4 &&
      sigName.length >= 4 &&
      (sigName.includes(normVenue) || normVenue.includes(sigName))
    ) {
      score = targetState && sigState === targetState ? 55 : 40;
    }

    if (score > 0) {
      if (
        !best ||
        score > best.score ||
        (score === best.score && (row.eventDate || "") > (best.row.eventDate || ""))
      ) {
        best = { row, score };
      }
    }
  }
  return best?.row ?? null;
}

function findLowStockGuardrails(
  stockItems: ReadonlyArray<InventoryStockRow>,
  address: string,
  stateCode: string,
  selectedProductIds: ReadonlySet<string>,
  selectedProductNames: ReadonlyArray<string>,
): InventoryStockRow[] {
  if (stockItems.length === 0) return [];
  const parsed = marketFromAddress(address);
  const cityNorm = normContextText(parsed.city);
  const stateUpper = (parsed.state || stateCode).trim().toUpperCase();
  const stateFull = stateUpper ? US_STATE_NAMES[stateUpper] ?? "" : "";

  const matchesMarket = (item: InventoryStockRow): boolean => {
    const hay = `${item.market} ${item.storageAddress}`.toLowerCase();
    const hayNorm = normContextText(hay);
    if (cityNorm.length >= 3 && hayNorm.includes(cityNorm)) return true;
    if (stateFull && hayNorm.includes(stateFull)) return true;
    if (stateUpper) {
      const stateWord = new RegExp(`\\b${stateUpper.toLowerCase()}\\b`);
      if (stateWord.test(hay)) return true;
    }
    return false;
  };

  let scoped = stockItems.filter(matchesMarket);
  if (scoped.length === 0) {
    const distinctMarkets = new Set(
      stockItems.map((i) => normContextText(i.market)).filter(Boolean),
    );
    if (distinctMarkets.size === 1) {
      scoped = [...stockItems];
    } else {
      return [];
    }
  }

  const selectedNormNames = selectedProductNames
    .map((n) => normContextText(n))
    .filter(Boolean);
  if (selectedProductIds.size > 0 || selectedNormNames.length > 0) {
    const matchedSkus = scoped.filter((item) => {
      if (item.productId && selectedProductIds.has(String(item.productId))) {
        return true;
      }
      const itemNorm = normContextText(item.productName || item.skuLabel);
      if (!itemNorm) return false;
      return selectedNormNames.some(
        (n) => itemNorm === n || itemNorm.includes(n) || n.includes(itemNorm),
      );
    });
    if (matchedSkus.length > 0) {
      scoped = matchedSkus;
    }
  }

  return scoped
    .filter(
      (item) =>
        item.quantityOnHand <= 0 ||
        item.isLowStock ||
        (item.estimatedWeeksOfSupply != null &&
          Number.isFinite(item.estimatedWeeksOfSupply) &&
          item.estimatedWeeksOfSupply < 2),
    )
    .sort((a, b) => {
      if (a.quantityOnHand <= 0 !== b.quantityOnHand <= 0) {
        return a.quantityOnHand <= 0 ? -1 : 1;
      }
      const wa = a.estimatedWeeksOfSupply ?? Number.POSITIVE_INFINITY;
      const wb = b.estimatedWeeksOfSupply ?? Number.POSITIVE_INFINITY;
      if (wa !== wb) return wa - wb;
      return a.quantityOnHand - b.quantityOnHand;
    });
}

const DoorSignalsContextReader: React.FC<{
  tenantId: string;
  onLoaded: (rows: ReadonlyArray<StoreSignalRow>) => void;
}> = ({ tenantId, onLoaded }) => {
  const data = useLazyLoadQuery<AccountMapStoreSignalsQueryType>(
    AccountMapStoreSignalsQuery,
    { tenantId },
    { fetchPolicy: "store-or-network" },
  );
  useEffect(() => {
    onLoaded(data?.accountMapStoreSignals ?? []);
  }, [data, onLoaded]);
  return null;
};

const InventoryStockContextReader: React.FC<{
  tenantId: string;
  onLoaded: (rows: ReadonlyArray<InventoryStockRow>) => void;
}> = ({ tenantId, onLoaded }) => {
  const data = useLazyLoadQuery<InventoryWorkspaceQueryType>(
    InventoryWorkspaceQuery,
    { tenantId },
    { fetchPolicy: "store-or-network" },
  );
  useEffect(() => {
    onLoaded(data?.inventoryWorkspace?.stockItems ?? []);
  }, [data, onLoaded]);
  return null;
};

const DoorAndStockContextCard: React.FC<{
  tenantId: string;
  venue: string;
  address: string;
  stateCode: string;
  selectedProductIds: ReadonlySet<string>;
  selectedProductNames: ReadonlyArray<string>;
  active?: boolean;
}> = ({
  tenantId,
  venue,
  address,
  stateCode,
  selectedProductIds,
  selectedProductNames,
  active = true,
}) => {
  const [signals, setSignals] = useState<ReadonlyArray<StoreSignalRow>>([]);
  const [stockItems, setStockItems] = useState<ReadonlyArray<InventoryStockRow>>([]);

  const handleSignals = useCallback(
    (rows: ReadonlyArray<StoreSignalRow>) => setSignals(rows),
    [],
  );
  const handleStock = useCallback(
    (rows: ReadonlyArray<InventoryStockRow>) => setStockItems(rows),
    [],
  );

  const effectiveState = useMemo(
    () => extractStateCodeForContext(address, stateCode),
    [address, stateCode],
  );
  const matchedSignal = useMemo(
    () => findMatchingStoreSignal(signals, venue, address, effectiveState),
    [signals, venue, address, effectiveState],
  );
  const lowStockItems = useMemo(
    () =>
      findLowStockGuardrails(
        stockItems,
        address,
        effectiveState,
        selectedProductIds,
        selectedProductNames,
      ),
    [stockItems, address, effectiveState, selectedProductIds, selectedProductNames],
  );

  return (
    <>
      {active ? (
        <>
          <ErrorBoundary fallback={null}>
            <Suspense fallback={null}>
              <DoorSignalsContextReader tenantId={tenantId} onLoaded={handleSignals} />
            </Suspense>
          </ErrorBoundary>
          <ErrorBoundary fallback={null}>
            <Suspense fallback={null}>
              <InventoryStockContextReader tenantId={tenantId} onLoaded={handleStock} />
            </Suspense>
          </ErrorBoundary>
        </>
      ) : null}

      {matchedSignal || lowStockItems.length > 0 ? (
        <div
          data-testid="request-create-door-stock-context"
          className="space-y-2.5 text-xs"
          style={{
            borderTop: "1px solid var(--spark-hairline, var(--spark-border))",
            paddingTop: "0.75rem",
          }}
        >
          <p
            className="text-xs font-semibold flex items-center gap-1.5"
            style={{ color: "var(--spark-text)" }}
          >
            <MapPin size={12} strokeWidth={2} aria-hidden />
            <span>Door &amp; Stock Context</span>
          </p>

          {matchedSignal ? (
            <div
              className="rounded-lg p-2.5 space-y-1.5"
              style={{
                background: "var(--spark-surface-2)",
                border: "1px solid var(--spark-border)",
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className="font-semibold truncate"
                  style={{ color: "var(--spark-text)" }}
                >
                  {matchedSignal.storeName || matchedSignal.chain || "Matched door"}
                </span>
                {matchedSignal.eventDate ? (
                  <span
                    className="tab-num shrink-0 text-xs"
                    style={{ color: "var(--spark-text-meta)" }}
                  >
                    {matchedSignal.eventDate.slice(0, 10)}
                  </span>
                ) : null}
              </div>
              {matchedSignal.stockoutRisk.trim() ? (
                <p
                  className="leading-snug font-medium"
                  style={{ color: "var(--spark-warn-badge-ink, #9a3412)" }}
                >
                  Out-of-stock alert: {matchedSignal.stockoutRisk.trim()}
                </p>
              ) : null}
              {matchedSignal.reorderOpportunity.trim() ? (
                <p
                  className="leading-snug font-medium"
                  style={{ color: "var(--spark-ok-ink)" }}
                >
                  Buyer reorder lead: {matchedSignal.reorderOpportunity.trim()}
                </p>
              ) : null}
              {matchedSignal.competitorBrand.trim() ||
              matchedSignal.competitorPromo.trim() ? (
                <p
                  className="leading-snug"
                  style={{ color: "var(--spark-text-secondary)" }}
                >
                  Competitor:{" "}
                  {[
                    matchedSignal.competitorBrand.trim(),
                    matchedSignal.competitorPromo.trim(),
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              ) : null}
              {matchedSignal.managerNote.trim() ? (
                <p
                  className="leading-snug line-clamp-2"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  Note: {matchedSignal.managerNote.trim()}
                </p>
              ) : null}
            </div>
          ) : null}

          {lowStockItems.length > 0 ? (
            <div
              role="status"
              className="rounded-lg p-2.5 space-y-1.5"
              style={{
                background: "var(--spark-warn-bg, rgba(239, 90, 42, 0.08))",
                border: "1px solid var(--spark-warn-border, rgba(239, 90, 42, 0.35))",
              }}
            >
              <p
                className="font-semibold flex items-center gap-1.5"
                style={{ color: "var(--spark-warn-badge-ink, #9a3412)" }}
              >
                <AlertTriangle size={12} strokeWidth={2} aria-hidden />
                <span>Low sample stock guardrail</span>
              </p>
              <div className="space-y-1">
                {lowStockItems.slice(0, 3).map((item) => {
                  const weeks =
                    item.estimatedWeeksOfSupply != null &&
                    Number.isFinite(item.estimatedWeeksOfSupply)
                      ? item.estimatedWeeksOfSupply < 1
                        ? "<1 wk cover"
                        : `${item.estimatedWeeksOfSupply.toFixed(1)} wks cover`
                      : item.quantityOnHand <= 0
                        ? "Out of stock"
                        : "Low stock";
                  return (
                    <div
                      key={item.id}
                      className="flex items-start justify-between gap-2 leading-snug"
                      style={{ color: "var(--spark-text)" }}
                    >
                      <span className="truncate flex items-center gap-1 min-w-0">
                        <Package size={11} strokeWidth={1.9} className="shrink-0" aria-hidden />
                        <span className="truncate">
                          {item.productName || item.skuLabel}
                          {item.market ? ` (${item.market})` : ""}
                        </span>
                      </span>
                      <span
                        className="tab-num shrink-0 font-semibold"
                        style={{ color: "var(--spark-warn-badge-ink, #9a3412)" }}
                      >
                        {item.quantityOnHand <= 0
                          ? "0 on hand"
                          : `${item.quantityOnHand} · ${weeks}`}
                      </span>
                    </div>
                  );
                })}
                {lowStockItems.length > 3 ? (
                  <p
                    className="text-xs tab-num"
                    style={{ color: "var(--spark-text-meta)" }}
                  >
                    +{lowStockItems.length - 3} more low-stock{" "}
                    {lowStockItems.length - 3 === 1 ? "SKU" : "SKUs"} in market
                  </p>
                ) : null}
              </div>
            </div>
          ) : null}
        </div>
      ) : null}
    </>
  );
};

/**
 * Suspense-isolated reader for cross-device saved request templates stored
 * under `myPreferences.prefs.requestTemplates`. Runs in the background so
 * localStorage templates render immediately on frame 1 without blocking.
 */
const RequestTemplatesRemoteSync: React.FC<{
  onRemoteLoaded: (templates: SavedRequestTemplate[]) => void;
}> = ({ onRemoteLoaded }) => {
  const workspaceEpoch = useWorkspaceEpoch();
  const data = useLazyLoadQuery<MyPreferencesQueryType>(
    MyPreferencesQuery,
    {},
    { fetchPolicy: "store-or-network", fetchKey: workspaceEpoch },
  );

  useEffect(() => {
    onRemoteLoaded(parseSavedRequestTemplates(data?.myPreferences?.prefs));
  }, [data, onRemoteLoaded]);

  return null;
};

interface RequestTemplatesBarProps {
  tenantId: string | null;
  buildSnapshot: (name: string) => SavedRequestTemplateInput;
  onApplyTemplate: (template: SavedRequestTemplate) => void;
}

const RequestTemplatesBar: React.FC<RequestTemplatesBarProps> = ({
  tenantId,
  buildSnapshot,
  onApplyTemplate,
}) => {
  const showAlert = useAlertStore((s) => s.showAlert);
  const [allTemplates, setAllTemplates] = useState<SavedRequestTemplate[]>(() =>
    readLocalRequestTemplates(null),
  );
  const deletedIdsRef = useRef<Set<string>>(new Set());
  const [menuOpen, setMenuOpen] = useState(false);
  const [savingOpen, setSavingOpen] = useState(false);
  const [draftName, setDraftName] = useState("");
  const containerRef = useRef<HTMLDivElement | null>(null);
  const nameInputRef = useRef<HTMLInputElement | null>(null);

  const [commitPrefs, isSavingPrefs] =
    useMutation<SetMyPreferencesMutationType>(SetMyPreferencesMutation);

  useDismissableLayer(menuOpen, () => setMenuOpen(false), containerRef, {
    priority: LAYER_PRIORITY.MENU,
  });

  useEffect(() => {
    if (savingOpen) {
      nameInputRef.current?.focus();
    }
  }, [savingOpen]);

  const handleRemoteLoaded = useCallback((remote: SavedRequestTemplate[]) => {
    setAllTemplates((prev) => {
      const filteredRemote = remote.filter(
        (item) => !deletedIdsRef.current.has(item.id),
      );
      const merged = mergeSavedRequestTemplates(filteredRemote, prev);
      writeLocalRequestTemplates(merged);
      return merged;
    });
  }, []);

  const tenantTemplates = useMemo(
    () => parseSavedRequestTemplates(allTemplates, tenantId),
    [allTemplates, tenantId],
  );

  const persistTemplates = useCallback(
    (nextAll: SavedRequestTemplate[]) => {
      setAllTemplates(nextAll);
      writeLocalRequestTemplates(nextAll);
      commitPrefs({
        variables: {
          input: {
            prefs: {
              [REQUEST_TEMPLATES_PREFS_KEY]: nextAll,
            },
          },
        },
        onError: (err) => showAlert(err.message, "error"),
      });
    },
    [commitPrefs, showAlert],
  );

  const handleSave = () => {
    const trimmed = draftName.trim();
    if (!trimmed) {
      showAlert("Give the template a name first.", "warning");
      return;
    }
    const snapshot = buildSnapshot(trimmed);
    const nextAll = upsertSavedRequestTemplate(allTemplates, snapshot);
    if (nextAll[0]?.id) {
      deletedIdsRef.current.delete(nextAll[0].id);
    }
    persistTemplates(nextAll);
    setDraftName("");
    setSavingOpen(false);
    showAlert(`Saved template '${trimmed}'`, "success");
  };

  const handleDelete = (tpl: SavedRequestTemplate) => {
    deletedIdsRef.current.add(tpl.id);
    const nextAll = deleteSavedRequestTemplate(allTemplates, tpl.id);
    persistTemplates(nextAll);
    showAlert(`Removed template '${tpl.name}'`, "success");
  };

  const templateSummary = (tpl: SavedRequestTemplate): string => {
    const parts: string[] = [];
    if (tpl.tacticName) parts.push(tpl.tacticName);
    if (tpl.startTime && tpl.endTime) {
      parts.push(`${tpl.startTime}–${tpl.endTime}`);
    }
    if (tpl.productIds && tpl.productIds.length > 0) {
      parts.push(
        `${tpl.productIds.length} ${tpl.productIds.length === 1 ? "SKU" : "SKUs"}`,
      );
    }
    if (typeof tpl.baCount === "number" && tpl.baCount > 0) {
      parts.push(`${tpl.baCount} ${tpl.baCount === 1 ? "BA" : "BAs"}`);
    }
    return parts.join(" · ");
  };

  return (
    <div
      ref={containerRef}
      data-testid="request-templates-strip"
      className="relative rounded-[8px] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5"
      style={{
        background: "var(--spark-surface)",
        border: "1px solid var(--spark-border)",
      }}
    >
      <ErrorBoundary fallback={null}>
        <Suspense fallback={null}>
          <RequestTemplatesRemoteSync onRemoteLoaded={handleRemoteLoaded} />
        </Suspense>
      </ErrorBoundary>

      <div className="flex items-center gap-2 flex-wrap min-w-0 flex-1">
        <div className="relative">
          <button
            type="button"
            data-testid="request-templates-trigger"
            onClick={() => setMenuOpen((o) => !o)}
            aria-expanded={menuOpen}
            aria-haspopup="menu"
            className="inline-flex items-center gap-1.5 rounded-[8px] px-2.5 py-1.5 text-xs font-semibold transition cursor-pointer whitespace-nowrap"
            style={{
              background: menuOpen
                ? "var(--spark-surface-2)"
                : "var(--spark-bg)",
              border: "1px solid var(--spark-border)",
              color: "var(--spark-text)",
            }}
          >
            <Bookmark size={12.5} strokeWidth={1.85} aria-hidden />
            <span>
              Templates
              {tenantTemplates.length > 0 ? ` (${tenantTemplates.length})` : ""}
            </span>
            <ChevronDown size={12} strokeWidth={1.85} aria-hidden />
          </button>

          {menuOpen && (
            <div
              role="menu"
              data-testid="request-templates-menu"
              className="absolute left-0 top-full z-40 mt-1.5 w-[312px] rounded-[8px] p-2"
              style={{
                background: "var(--spark-surface)",
                color: "var(--spark-text)",
                border: "1px solid var(--spark-border)",
                boxShadow: "var(--spark-elev-2)",
              }}
            >
              <div className="px-2 pb-1.5 flex items-center justify-between">
                <span
                  className="text-xs font-semibold uppercase tracking-wider"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  Saved templates
                </span>
                {tenantTemplates.length > 0 ? (
                  <span
                    className="text-xs tab-num"
                    style={{ color: "var(--spark-text-meta)" }}
                  >
                    {tenantTemplates.length}
                  </span>
                ) : null}
              </div>

              {tenantTemplates.length === 0 ? (
                <p
                  className="text-xs px-2 py-2 m-0 leading-relaxed"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  No saved templates for this client yet. Configure tactic,
                  SKUs, time window, and notes, then save as a template.
                </p>
              ) : (
                <div className="space-y-0.5 max-h-60 overflow-y-auto">
                  {tenantTemplates.map((tpl) => {
                    const summary = templateSummary(tpl);
                    return (
                      <div
                        key={tpl.id}
                        className="flex items-center justify-between gap-1.5 px-2 py-1.5 rounded-[8px] spark-row-hover"
                      >
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            onApplyTemplate(tpl);
                            setMenuOpen(false);
                          }}
                          className="text-left flex-1 min-w-0 cursor-pointer bg-transparent border-0 p-0"
                        >
                          <span
                            className="block text-xs font-medium truncate"
                            style={{ color: "var(--spark-text)" }}
                          >
                            {tpl.name}
                          </span>
                          {summary ? (
                            <span
                              className="block text-xs truncate tab-num mt-0.5"
                              style={{ color: "var(--spark-text-meta)" }}
                            >
                              {summary}
                            </span>
                          ) : null}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(tpl)}
                          title={`Delete template ${tpl.name}`}
                          aria-label={`Delete template ${tpl.name}`}
                          className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-[6px] transition hover:opacity-80 cursor-pointer bg-transparent border-0 p-0"
                          style={{ color: "var(--spark-text-meta)" }}
                        >
                          <X size={12} strokeWidth={1.9} aria-hidden />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        {tenantTemplates.length > 0 ? (
          <div className="hidden sm:flex items-center gap-1.5 flex-wrap min-w-0">
            {tenantTemplates.slice(0, 3).map((tpl) => (
              <span
                key={tpl.id}
                className="inline-flex items-center rounded-[8px] text-xs overflow-hidden"
                style={{
                  background: "var(--spark-surface-2)",
                  border: "1px solid var(--spark-border)",
                  color: "var(--spark-text)",
                }}
              >
                <button
                  type="button"
                  onClick={() => onApplyTemplate(tpl)}
                  className="px-2.5 py-1 text-xs font-medium truncate max-w-[160px] cursor-pointer bg-transparent border-0 transition hover:opacity-80"
                  style={{ color: "var(--spark-text)" }}
                  title={`Apply template '${tpl.name}' (keeps venue & date)`}
                >
                  {tpl.name}
                </button>
                <button
                  type="button"
                  onClick={() => handleDelete(tpl)}
                  title={`Delete template ${tpl.name}`}
                  aria-label={`Delete template ${tpl.name}`}
                  className="inline-flex items-center justify-center px-1.5 py-1 cursor-pointer bg-transparent border-0 transition hover:opacity-80"
                  style={{
                    color: "var(--spark-text-meta)",
                    borderLeft: "1px solid var(--spark-border)",
                  }}
                >
                  <X size={11} strokeWidth={1.9} aria-hidden />
                </button>
              </span>
            ))}
          </div>
        ) : (
          <span
            className="hidden sm:inline text-xs"
            style={{ color: "var(--spark-text-meta)" }}
          >
            Reuse tactic, SKUs, hours &amp; notes without touching venue or date
          </span>
        )}
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        {savingOpen ? (
          <div className="flex items-center gap-1.5">
            <input
              ref={nameInputRef}
              type="text"
              data-testid="request-template-name-input"
              value={draftName}
              onChange={(e) => setDraftName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  handleSave();
                } else if (e.key === "Escape") {
                  e.preventDefault();
                  setSavingOpen(false);
                }
              }}
              placeholder="Template name…"
              aria-label="Template name"
              className="rounded-[8px] px-2.5 py-1.5 text-xs outline-none w-[176px] sm:w-[210px]"
              style={{
                background: "var(--spark-bg)",
                border: "1px solid var(--spark-border)",
                color: "var(--spark-text)",
              }}
            />
            <button
              type="button"
              data-testid="request-template-save-confirm"
              disabled={isSavingPrefs}
              onClick={handleSave}
              className="rounded-[8px] px-3 py-1.5 text-xs font-semibold transition hover:opacity-90 cursor-pointer disabled:opacity-50"
              style={{
                background: "var(--spark-lime)",
                color: "var(--spark-on-accent)",
                border: "none",
              }}
            >
              Save
            </button>
            <button
              type="button"
              onClick={() => {
                setSavingOpen(false);
                setDraftName("");
              }}
              aria-label="Cancel saving template"
              className="inline-flex h-7 w-7 items-center justify-center rounded-[8px] transition hover:opacity-80 cursor-pointer"
              style={{
                background: "transparent",
                border: "1px solid var(--spark-border)",
                color: "var(--spark-text-meta)",
              }}
            >
              <X size={12} strokeWidth={1.9} aria-hidden />
            </button>
          </div>
        ) : (
          <button
            type="button"
            data-testid="request-template-save-toggle"
            onClick={() => setSavingOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-[8px] px-2.5 py-1.5 text-xs font-medium transition hover:opacity-85 cursor-pointer whitespace-nowrap"
            style={{
              background: "transparent",
              border: "1px solid var(--spark-border)",
              color: "var(--spark-text-secondary)",
            }}
          >
            <Plus size={12} strokeWidth={2} aria-hidden />
            <span>Save as template</span>
          </button>
        )}
      </div>
    </div>
  );
};

interface SparkRequestInnerProps {
  requestTypesRef: PreloadedQuery<RequestTypesQueryType>;
  timezonesRef: PreloadedQuery<TimezonesQueryType>;
  rmmRef: PreloadedQuery<RmmClientsQueryType>;
  productsRef: PreloadedQuery<ProductsQueryType>;
  distributorsRef: PreloadedQuery<DistributorsQueryType>;
}

const SparkRequestInner: React.FC<SparkRequestInnerProps> = ({
  requestTypesRef,
  timezonesRef,
  rmmRef,
  productsRef,
  distributorsRef,
}) => {
  const { user, tenantId, tenantMeta, tenantSlug } = useAuthStore();
  const isTorch = isTorchRequestForm(tenantMeta?.requestUrlName);
  const showAlert = useAlertStore((s) => s.showAlert);
  const navigate = useNavigate();
  const { isClient } = useSparkRole();
  const { tenant: publicTenant } = useTenantPublic({ slug: tenantMeta?.requestUrlName });
  const coBrandSiblings = useMemo(
    () => (publicTenant?.brandGroup?.brands ?? []).filter((b) => !b.isSelf),
    [publicTenant],
  );
  const [multiBrand, setMultiBrand] = useState<boolean | null>(null);
  const [coBrandSelection, setCoBrandSelection] = useState<CoBrandSelection>({});

  const [commit, isCommitting] = useMutation<RequestMutation>(
    CreateRequestMutation,
  );
  const [commitRecurringSeries, isCreatingSeries] =
    useMutation<CreateRecurringSeriesMutationType>(
      CreateRecurringRequestSeriesMutation,
    );
  const [commitDistributor, isCreatingDistributor] =
    useMutation<CreateDistributorMutationType>(CreateDistributorMutation);

  // Catalog queries — preloaded in parallel by SparkRequestPreloader so all 5
  // network requests fly out simultaneously instead of serial Suspense hops.
  const requestTypesData = usePreloadedQuery<RequestTypesQueryType>(
    RequestTypesQuery,
    requestTypesRef,
  );
  const timezonesData = usePreloadedQuery<TimezonesQueryType>(
    TimezonesQuery,
    timezonesRef,
  );
  const rmmData = usePreloadedQuery<RmmClientsQueryType>(
    RmmClientsQuery,
    rmmRef,
  );
  const productsData = usePreloadedQuery<ProductsQueryType>(
    ProductsQuery,
    productsRef,
  );
  const distributorsData = usePreloadedQuery<DistributorsQueryType>(
    DistributorsQuery,
    distributorsRef,
  );
  const distributors = useMemo(
    () =>
      (distributorsData?.distributors?.edges ?? [])
        .map((e) => e?.node)
        .filter((n): n is NonNullable<typeof n> => !!n),
    [distributorsData],
  );

  // Venue type-ahead index for repeat activations. This used to be loaded
  // by a blocking useLazyLoadQuery here (RequestsQuery, first: 500), which
  // pulled the full per-request payload — status, events, recaps,
  // coordinates, the retailer location tree — for hundreds of rows and
  // was the dominant "Loading form…" cost. It's now fetched by a deferred
  // <VenueIndexLoader> in its own Suspense boundary (narrow query, capped
  // rows), so the form's core fields paint immediately and the venue
  // suggestions populate a beat later. Empty until that resolves.
  const [venueIndex, setVenueIndex] = useState<UnifiedVenueSuggestion[]>([]);
  // Stable so the loader's effect doesn't re-run every render.
  const handleVenueIndexLoaded = useCallback(
    (index: UnifiedVenueSuggestion[]) => setVenueIndex(index),
    [],
  );

  const requestTypes = useMemo(
    () =>
      requestTypesData?.requestTypes?.edges
        ?.map((e) => e?.node)
        ?.filter((n): n is NonNullable<typeof n> => Boolean(n)) ?? [],
    [requestTypesData],
  );
  const listedTypes = useMemo(() => listedRequestTypes(requestTypes), [requestTypes]);
  // Full timezone list (every STD + DST row). matchTimezoneOption and
  // resolveTimezoneIdByDate need both siblings of a region to pick the
  // DST-correct one for a date, so we keep them all here and only dedupe
  // for *display* below.
  const timezones = useMemo(
    () =>
      timezonesData?.timezones?.edges
        ?.map((e) => e?.node)
        ?.filter((n): n is NonNullable<typeof n> => Boolean(n)) ?? [],
    [timezonesData],
  );

  // Dropdown options — ONE per region. The backend ships two rows per
  // zone (e.g. Pacific-PST and Pacific-PDT), both with the same display
  // `name` ("Pacific"), which made the <select> list every zone twice.
  // Dedupe by display name, keeping the first row as the region's
  // representative <option> value. The DST-correct sibling is resolved
  // from this pick at submit time (see resolveTimezoneIdByDate below), so
  // collapsing to one visible option never loses DST accuracy.
  const timezoneOptions = useMemo(() => {
    const seen = new Set<string>();
    return timezones.filter((tz) => {
      const label = tz.name ?? "";
      if (seen.has(label)) return false;
      seen.add(label);
      return true;
    });
  }, [timezones]);

  // Map any timezone id (either sibling) → the region's representative
  // option id, so the <select> highlights the right row no matter which
  // sibling autofill/duplicate-prefill stored.
  const representativeTimezoneId = useMemo(() => {
    const byName = new Map<string, string>();
    for (const opt of timezoneOptions) byName.set(opt.name ?? "", String(opt.id));
    const map = new Map<string, string>();
    for (const tz of timezones) {
      const rep = byName.get(tz.name ?? "");
      if (rep) map.set(String(tz.id), rep);
    }
    return map;
  }, [timezones, timezoneOptions]);
  const rmms = useMemo(
    () => (rmmData?.rmmClients ?? []).filter(Boolean),
    [rmmData],
  );
  const products = useMemo(
    () =>
      productsData?.products?.edges
        ?.map((e) => e?.node)
        ?.filter((n): n is NonNullable<typeof n> => Boolean(n)) ?? [],
    [productsData],
  );

  // Form state. fullName + email come from the logged-in user
  // silently (no more visible fields for them — they're duplicative
  // with auth data and confused users with editable inputs that
  // hint they could be different from the profile).
  const fullName = [user?.firstName, user?.lastName]
    .filter(Boolean)
    .join(" ");
  const [searchParams] = useSearchParams();
  // Duplicate-from-existing flow: any of these query params pre-fill
  // the form. Used by the "Duplicate" action on SparkRequestView so
  // kyle can clone an approved activation to a new date without
  // retyping everything.
  const qpStart = searchParams.get("startTime") ?? "12:00";
  const qpEnd = searchParams.get("endTime") ?? "16:00";
  const qpNotes = searchParams.get("notes") ?? "";
  const qpBaCount = parseInt(searchParams.get("baCount") ?? "1", 10);
  const qpRequestTypeId = searchParams.get("requestTypeId") ?? "";
  const qpRequestTypeName = (searchParams.get("requestTypeName") ?? "").trim();
  const qpDistributorId = searchParams.get("distributorId") ?? "";
  const qpTimezoneId = searchParams.get("timezoneId") ?? "";
  const qpProducts = (searchParams.get("productIds") ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const qpSkusRaw = searchParams.get("skus") ?? "";
  const qpSkus = useMemo(
    () =>
      qpSkusRaw
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
    [qpSkusRaw],
  );
  // Activation Plan deep-link from Plan detail / Tracker (?plan=<id>).
  const activationPlanId = searchParams.get("plan") || null;
  // Field marketing / duplicate deep-link date (YYYY-MM-DD).
  const qpDate = (searchParams.get("date") || searchParams.get("startsOn") || "")
    .trim()
    .slice(0, 10);
  const qpMode = (searchParams.get("mode") ?? "").trim().toLowerCase();
  const qpPrompt = (searchParams.get("prompt") ?? "").trim();
  const [entryMode, setEntryMode] = useState<"single" | "wave" | "paste">(() => {
    if (qpMode === "wave" || qpPrompt) return "wave";
    if (qpMode === "paste" && !isClient) return "paste";
    return "single";
  });
  useEffect(() => {
    if (qpMode === "wave" || qpPrompt) {
      setEntryMode("wave");
    } else if (qpMode === "paste" && !isClient) {
      setEntryMode("paste");
    }
  }, [qpMode, qpPrompt, isClient]);

  const email = user?.email ?? "";
  const [date, setDate] = useState(qpDate);
  const [startTime, setStartTime] = useState(qpStart);
  const [endTime, setEndTime] = useState(qpEnd);
  const [venue, setVenue] = useState(searchParams.get("venue") ?? "");
  const [address, setAddress] = useState(searchParams.get("address") ?? "");
  const qpState = (searchParams.get("state") ?? "").trim().toUpperCase();
  // coords resolved from Google Places or Account Map deep-link — avoids a geocode() round-trip at submit
  const [resolvedCoords, setResolvedCoords] = useState<ReadonlyArray<number>>(
    () => {
      const lat = Number(searchParams.get("lat"));
      const lng = Number(searchParams.get("lng"));
      return Number.isFinite(lat) &&
        Number.isFinite(lng) &&
        (lat !== 0 || lng !== 0)
        ? [lat, lng]
        : [];
    },
  );
  const [submitProgress, setSubmitProgress] = useState<{
    current: number;
    total: number;
  } | null>(null);
  const [storeNumber, setStoreNumber] = useState(
    searchParams.get("storeNumber") ?? "",
  );
  const [productQuery, setProductQuery] = useState("");
  const [requestTypeId, setRequestTypeId] = useState(qpRequestTypeId);
  const [timezoneId, setTimezoneId] = useState(qpTimezoneId);
  // Value the de-duplicated Time Zone <select> renders: normalize
  // whatever sibling is stored (autofill may pick PDT, a duplicate
  // prefill may carry PST) to its region representative option id, so the
  // right single option stays highlighted. Empty when unset/unknown.
  const displayTimezoneId =
    representativeTimezoneId.get(String(timezoneId)) ??
    (timezoneId ? String(timezoneId) : "");
  // Required scheduling choice. "already_scheduled" = the account
  // already has this visit booked; "needs_scheduling" = Ignite still
  // needs to book it. Plain metadata, no approval-flow impact.
  const [schedulingStatus, setSchedulingStatus] = useState(
    searchParams.get("schedulingStatus") ?? "",
  );
  const [nonActiveProductRequired, setNonActiveProductRequired] = useState(
    searchParams.get("isNonActiveProductRequired") ?? "",
  );
  const [casesToBeShipped, setCasesToBeShipped] = useState(
    searchParams.get("casesToBeShipped") ?? "",
  );
  const [accountSpendAmount, setAccountSpendAmount] = useState(
    searchParams.get("accountSpendAmount") ?? "",
  );
  const [eventAssetsNeeded, setEventAssetsNeeded] = useState(
    searchParams.get("eventAssetsNeeded") ?? "",
  );
  const [loadInTime, setLoadInTime] = useState(
    searchParams.get("loadInTime") ?? "",
  );
  const [onsitePoc, setOnsitePoc] = useState(
    searchParams.get("onsitePoc") ?? "",
  );
  const [additionalTeamDetails, setAdditionalTeamDetails] = useState(
    searchParams.get("additionalTeamDetails") ?? "",
  );
  const [rmmId, setRmmId] = useState("");
  // RMM picker state used to drive the inline ROUTING chip that lived
  // alongside the Address/Time block. That block is gone in Express
  // Mode (handled by defaults + Edit Request); leaving rmmId here so
  // the mutation input still includes it when set via URL param.

  // Detect "Retail Sampling" so we can require a Store Number on
  // those activations only. Falls back to false if the type list
  // hasn't loaded or the user hasn't picked yet.
  const isRetailSampling = useMemo(() => {
    const t = requestTypes.find((rt) => String(rt?.id) === requestTypeId);
    return (t?.name ?? "").toLowerCase().includes("retail");
  }, [requestTypes, requestTypeId]);
  const selectedRequestTypeName = useMemo(() => {
    const t = requestTypes.find((rt) => String(rt?.id) === requestTypeId);
    return t?.name ?? "";
  }, [requestTypes, requestTypeId]);
  const torchActivationValues = {
    accountSpendAmount,
    eventAssetsNeeded,
    loadInTime,
    onsitePoc,
    additionalTeamDetails,
  };
  const torchActivationOk =
    !isTorch ||
    torchActivationFieldsComplete(selectedRequestTypeName, torchActivationValues);
  const brandSlugs = [tenantMeta?.requestUrlName, tenantSlug];
  const multiDateEvent = showsEventActivationSchedule(
    selectedRequestTypeName,
    ...brandSlugs,
  );
  const legacyBulkDates = showsLegacyBulkDates(...brandSlugs);
  const showBaCount = showsBaCountSelector(
    selectedRequestTypeName,
    ...brandSlugs,
  );
  const torchNonActiveValues = {
    nonActiveProductRequired,
    casesToBeShipped,
  };
  const [notes, setNotes] = useState(qpNotes);
  const [selectedProducts, setSelectedProducts] = useState<Set<string>>(
    new Set(qpProducts),
  );
  const skusPrefilledRef = useRef(false);
  const [prefilledSkuCount, setPrefilledSkuCount] = useState(0);
  useEffect(() => {
    if (skusPrefilledRef.current || qpSkus.length === 0 || products.length === 0) {
      return;
    }
    skusPrefilledRef.current = true;
    const matchedIds: string[] = [];
    for (const rawSku of qpSkus) {
      const lower = rawSku.trim().toLowerCase();
      if (!lower) continue;
      const exact = products.find(
        (p) => (p.name ?? "").trim().toLowerCase() === lower,
      );
      if (exact) {
        matchedIds.push(String(exact.id));
        continue;
      }
      const needleNorm = normContextText(rawSku);
      if (!needleNorm) continue;
      const exactNorm = products.filter(
        (p) => normContextText(p.name) === needleNorm,
      );
      if (exactNorm.length === 1) {
        matchedIds.push(String(exactNorm[0].id));
        continue;
      }
      const partial = products.filter((p) => {
        const candidate = normContextText(p.name);
        return (
          candidate.length > 0 &&
          (candidate.includes(needleNorm) || needleNorm.includes(candidate))
        );
      });
      if (partial.length === 1) {
        matchedIds.push(String(partial[0].id));
      }
    }
    const uniqueMatched = Array.from(new Set(matchedIds));
    if (uniqueMatched.length > 0) {
      setSelectedProducts((prev) => {
        const next = new Set(prev);
        for (const id of uniqueMatched) next.add(id);
        return next;
      });
      setPrefilledSkuCount(uniqueMatched.length);
    }
  }, [qpSkus, products]);
  const selectedProductNames = useMemo(
    () =>
      products
        .filter((p) => selectedProducts.has(String(p.id)))
        .map((p) => p.name ?? "")
        .filter(Boolean),
    [products, selectedProducts],
  );
  const showTorchNonActiveFields = useMemo(() => {
    if (!isTorch) return false;
    return selectedProductsInclude5mgOr10mg(
      products
        .filter((p) => selectedProducts.has(String(p.id)))
        .map((p) => p.name),
    );
  }, [isTorch, products, selectedProducts]);
  // Form is now always flat (no "Add detail" expander).
  const [venueFocused, setVenueFocused] = useState(false);
  // Defer heavy venue type-ahead + door/inventory workspace queries until the
  // user engages the venue/address inputs or arrives with a URL prefill.
  const [venueContextActive, setVenueContextActive] = useState<boolean>(() =>
    Boolean(
      (searchParams.get("venue") ?? "").trim() ||
        (searchParams.get("address") ?? "").trim() ||
        (searchParams.get("retailer") ?? "").trim() ||
        (searchParams.get("state") ?? "").trim(),
    ),
  );
  // Bulk mode — add multiple dates at the same venue in one shot.
  // Other tenants share one start/end across those dates. Wook, FAMUS,
  // and Alcohol Armor Event Activation uses visitSlots instead.
  const [extraDates, setExtraDates] = useState<string[]>([]);
  const [repeatCadence, setRepeatCadence] = useState<RecurringCadence>("once");
  const [repeatOccurrences, setRepeatOccurrences] = useState<number>(
    DEFAULT_RECURRING_OCCURRENCES,
  );
  const [visitSlots, setVisitSlots] = useState<VisitSlot[]>([
    { date: qpDate, startTime: qpStart, endTime: qpEnd },
  ]);
  const wasMultiDateEvent = useRef(false);
  const visitSlotsRef = useRef(visitSlots);
  visitSlotsRef.current = visitSlots;
  useEffect(() => {
    if (multiDateEvent && !wasMultiDateEvent.current) {
      setVisitSlots((prev) => {
        if (prev[0]?.date.trim()) return prev;
        return [
          {
            date,
            startTime: startTime || "12:00",
            endTime: endTime || "16:00",
          },
          ...prev.slice(1),
        ];
      });
    } else if (!multiDateEvent && wasMultiDateEvent.current) {
      const first = visitSlotsRef.current[0];
      if (first) {
        setDate(first.date);
        setStartTime(first.startTime || "12:00");
        setEndTime(first.endTime || "16:00");
      }
    }
    wasMultiDateEvent.current = multiDateEvent;
    // Seed or copy back only when Activation Type flips in or out of
    // the multi-date Event Activation schedule.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [multiDateEvent]);
  // Events at a venue need a BA count; retail samplings usually 1-2.
  const [baCount, setBaCount] = useState<number>(
    Number.isFinite(qpBaCount) && qpBaCount > 0 ? qpBaCount : 1,
  );
  const quickDatePresets = useMemo(() => buildQuickDatePresets(), []);
  const coBrandMissing =
    coBrandSiblings.length > 0
      ? coBrandBlocker(multiBrand, coBrandSelection)
      : null;
  const submitBlocker = computeCreateRequestBlocker({
    venue,
    multiDateEvent,
    date,
    visitSlots,
    schedulingStatus,
    showTorchNonActiveFields,
    nonActiveProductRequired,
    isTorch,
    torchActivationOk,
    coBrandMissing,
  });
  // Only a pasted draft can leave a time empty (the form starts with
  // 12:00 PM to 4:00 PM). An empty time is never sent as a default.
  const timeMissing = !multiDateEvent && (!startTime || !endTime);
  const isRecurringSeries = !multiDateEvent && repeatCadence !== "once";
  const recurringDates = useMemo(
    () =>
      isRecurringSeries && date
        ? computeRecurringSeriesDates(date, repeatCadence, repeatOccurrences)
        : [],
    [isRecurringSeries, date, repeatCadence, repeatOccurrences],
  );
  const recurringPreview = useMemo(
    () => formatRecurringDatePreview(recurringDates),
    [recurringDates],
  );
  const [validationAttempted, setValidationAttempted] = useState(false);
  const focusFieldById = useCallback((fieldId: string) => {
    const container = document.getElementById(fieldId);
    if (!container) return;
    container.scrollIntoView({ behavior: "smooth", block: "center" });
    const target = container.querySelector<HTMLElement>(
      'input:not([type="hidden"]):not([disabled]), select:not([disabled]), textarea:not([disabled]), button:not([disabled])',
    );
    if (target) {
      window.setTimeout(() => target.focus({ preventScroll: true }), 180);
    }
  }, []);
  const missingFields = useMemo(() => {
    const items: Array<{ id: string; label: string; message: string }> = [];
    if (!venue.trim()) {
      items.push({
        id: "request-field-venue",
        label: "Venue",
        message: "Enter a venue or store name.",
      });
    }
    if (!address.trim()) {
      items.push({
        id: "request-field-address",
        label: "Address",
        message:
          "Address is required. Include street, city, state, and ZIP.",
      });
    } else if (!/\b\d{5}\b/.test(address)) {
      items.push({
        id: "request-field-address",
        label: "Full address (with ZIP)",
        message:
          "Enter the full street, city, state, and ZIP using a Google suggestion.",
      });
    }
    if (multiDateEvent) {
      const issue = visitSlotIssues(visitSlots);
      if (issue) {
        items.push({
          id: "request-field-schedule",
          label: "Visit dates & times",
          message: issue,
        });
      }
    } else {
      if (!date) {
        items.push({
          id: "request-field-date",
          label: "Visit date",
          message: "Pick a visit date.",
        });
      }
      if (timeMissing) {
        items.push({
          id: "request-field-time",
          label: "Start & end time",
          message: "Choose a start time and an end time.",
        });
      }
    }
    if (!timezoneId) {
      items.push({
        id: "request-field-timezone",
        label: "Time zone",
        message: "Select the venue time zone.",
      });
    }
    if (!requestTypeId) {
      items.push({
        id: "request-field-type",
        label: "Activation type",
        message: "Select an activation type.",
      });
    }
    if (!schedulingStatus) {
      items.push({
        id: "request-field-scheduling",
        label: "Scheduling status",
        message:
          "Pick a scheduling status: already scheduled or needs scheduling.",
      });
    }
    if (isTorch && !torchActivationOk) {
      items.push({
        id: "request-field-torch-activation",
        label: isOnPremiseRequestType(selectedRequestTypeName)
          ? "Account Spend Amount"
          : "Event Activation details",
        message: isOnPremiseRequestType(selectedRequestTypeName)
          ? "Enter the Account Spend Amount."
          : "Fill in the Event Activation details.",
      });
    }
    if (coBrandMissing) {
      items.push({
        id: "request-field-cobrand",
        label: "Multi-brand selection",
        message:
          multiBrand === null
            ? "Pick whether this is a multi-brand activation."
            : "Pick the other brand(s) and at least one SKU for each.",
      });
    }
    if (isTorch && showTorchNonActiveFields && !nonActiveProductRequired) {
      items.push({
        id: "request-field-torch-nonactive",
        label: "Non-active product",
        message: "Pick whether non-active product is required: Yes or No.",
      });
    }
    return items;
  }, [
    venue,
    address,
    multiDateEvent,
    visitSlots,
    date,
    timeMissing,
    timezoneId,
    requestTypeId,
    schedulingStatus,
    isTorch,
    torchActivationOk,
    selectedRequestTypeName,
    coBrandMissing,
    multiBrand,
    showTorchNonActiveFields,
    nonActiveProductRequired,
  ]);
  const isSubmittingForm =
    isCommitting || isCreatingSeries || Boolean(submitProgress);
  const canSubmit =
    !isSubmittingForm &&
    !submitBlocker &&
    !timeMissing &&
    missingFields.length === 0;
  const listedVisits = multiDateEvent
    ? visitSlots.filter((slot) => slot.date.trim()).length
    : isRecurringSeries
      ? date
        ? repeatOccurrences
        : 0
      : (date ? 1 : 0) + (legacyBulkDates ? extraDates.filter(Boolean).length : 0);
  const [distributorId, setDistributorId] = useState(qpDistributorId);
  // Distributor input is an autocomplete: type to filter the existing
  // distributor list; if nothing matches, offer to create-on-the-fly.
  // We keep the typed text + open state separate from distributorId so
  // the user can preview options without committing.
  const [distributorQuery, setDistributorQuery] = useState("");
  const [distributorOpen, setDistributorOpen] = useState(false);

  // ─── Paste details (staff only) ───────────────────────────────
  // Drafts read from a pasted email or sheet rows, loaded into this form
  // one at a time. A draft only pre-fills fields: it is submitted with the
  // same button, checks and createRequest mutation as a typed request.
  const [pasteQueue, setPasteQueue] = useState<PasteQueue | null>(null);
  const [pasteZone, setPasteZone] = useState<ZoneState>({ kind: "none" });
  // Bumped per loaded draft so a slow address lookup for the previous
  // draft cannot set the time zone of the next one.
  const pasteRun = useRef(0);
  const productCatalog = useMemo(
    () =>
      products.map((p) => ({
        id: String(p.id),
        uuid: String(p.uuid),
        name: p.name ?? "",
      })),
    [products],
  );
  const pasteValues = useMemo(
    () =>
      pasteQueue
        ? draftFormValues(pasteQueue.drafts[pasteQueue.index], productCatalog)
        : null,
    [pasteQueue, productCatalog],
  );

  const loadPastedDraft = (draft: PastedDraft) => {
    const v = draftFormValues(draft, productCatalog);
    setVenue(v.venue);
    setAddress(v.address);
    setStoreNumber(v.storeNumber);
    // A date or time the text did not give stays empty, never a default.
    setDate(v.date);
    setStartTime(v.startTime);
    setEndTime(v.endTime);
    setVisitSlots([{ date: v.date, startTime: v.startTime, endTime: v.endTime }]);
    setExtraDates([]);
    setNotes(v.notes);
    setSelectedProducts(new Set(v.productIds));
    setDraftRestored(false);
    // The time zone is never taken from the pasted text. Clear the last
    // draft's zone, then look this address up the way picking a Google
    // suggestion does; if that finds nothing, the person chooses it.
    setTimezoneId("");
    pasteRun.current += 1;
    const mine = pasteRun.current;
    if (!hasFullAddress(v.address)) {
      setPasteZone({ kind: "unset" });
      return;
    }
    setPasteZone({ kind: "looking" });
    resolveAddressPlace(v.address)
      .then((place) => {
        if (pasteRun.current !== mine) return;
        const match = place?.timezoneId
          ? matchTimezoneOption(place.timezoneId, timezones)
          : null;
        if (match) {
          setTimezoneId(String(match.id));
          setPasteZone({ kind: "set", name: match.name ?? "Set" });
        } else {
          setPasteZone({ kind: "unset" });
        }
      })
      .catch(() => {
        if (pasteRun.current === mine) setPasteZone({ kind: "unset" });
      });
  };

  const startPasteQueue = (drafts: PastedDraft[]) => {
    if (drafts.length === 0) return;
    setPasteQueue({ drafts, index: 0 });
    loadPastedDraft(drafts[0]);
    setEntryMode("single");
  };

  /** Move to the next pasted draft. Returns it, or null when none is left. */
  const nextPastedDraft = (): PasteQueue | null => {
    const next = advanceQueue(pasteQueue);
    setPasteQueue(next);
    if (next) loadPastedDraft(next.drafts[next.index]);
    else {
      pasteRun.current += 1;
      setPasteZone({ kind: "none" });
    }
    return next;
  };

  // ─── Draft autosave ───────────────────────────────────────────
  // Keep a per-user, per-tenant draft of the in-progress form in
  // localStorage. Survives accidental refresh/close. We don't restore
  // automatically when the URL has prefill params (the duplicate
  // flow): the duplicated request takes priority over a stale draft.
  const draftKey = `@spark.requestDraft.v1/${user?.uuid ?? "anon"}/${tenantId ?? "x"}`;
  const cameFromDuplicate =
    searchParams.has("venue") ||
    searchParams.has("notes") ||
    searchParams.has("requestTypeId") ||
    searchParams.has("productIds") ||
    searchParams.has("skus");
  const [draftRestored, setDraftRestored] = useState(false);

  // Restore once on mount when there's no URL prefill.
  useEffect(() => {
    if (cameFromDuplicate) return;
    try {
      const raw = localStorage.getItem(draftKey);
      if (!raw) return;
      const draft = JSON.parse(raw) as Record<string, unknown>;
      // Only restore drafts that have at least one meaningful field.
      const meaningful =
        (typeof draft.venue === "string" && draft.venue.trim().length > 0) ||
        (typeof draft.notes === "string" && draft.notes.trim().length > 0) ||
        (Array.isArray(draft.products) && draft.products.length > 0);
      if (!meaningful) return;
      if (typeof draft.venue === "string") setVenue(draft.venue);
      if (typeof draft.address === "string") setAddress(draft.address);
      if (
        (typeof draft.venue === "string" && draft.venue.trim().length > 0) ||
        (typeof draft.address === "string" && draft.address.trim().length > 0)
      ) {
        setVenueContextActive(true);
      }
      if (typeof draft.date === "string") setDate(draft.date);
      if (typeof draft.startTime === "string") setStartTime(draft.startTime);
      if (typeof draft.endTime === "string") setEndTime(draft.endTime);
      if (typeof draft.requestTypeId === "string")
        setRequestTypeId(draft.requestTypeId);
      if (typeof draft.timezoneId === "string")
        setTimezoneId(draft.timezoneId);
      if (typeof draft.schedulingStatus === "string")
        setSchedulingStatus(draft.schedulingStatus);
      if (typeof draft.nonActiveProductRequired === "string")
        setNonActiveProductRequired(draft.nonActiveProductRequired);
      if (typeof draft.casesToBeShipped === "string")
        setCasesToBeShipped(draft.casesToBeShipped);
      if (typeof draft.rmmId === "string") setRmmId(draft.rmmId);
      if (typeof draft.storeNumber === "string")
        setStoreNumber(draft.storeNumber);
      if (typeof draft.distributorId === "string")
        setDistributorId(draft.distributorId);
      if (typeof draft.notes === "string") setNotes(draft.notes);
      if (typeof draft.baCount === "number") setBaCount(draft.baCount);
      if (Array.isArray(draft.products)) {
        setSelectedProducts(new Set(draft.products as string[]));
      }
      if (Array.isArray(draft.extraDates)) {
        setExtraDates(draft.extraDates as string[]);
      }
      if (Array.isArray(draft.visitSlots)) {
        const restored = (draft.visitSlots as VisitSlot[]).filter(
          (slot) =>
            slot &&
            typeof slot.date === "string" &&
            typeof slot.startTime === "string" &&
            typeof slot.endTime === "string",
        );
        if (restored.length > 0) setVisitSlots(restored);
      }
      setDraftRestored(true);
    } catch {
      /* ignore — bad JSON, quota, etc. */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Persist on every meaningful change. 'draftDirty' set just so
  // we don't write before the restore effect has had its chance.
  useEffect(() => {
    if (!tenantId) return;
    try {
      const draft = {
        venue,
        address,
        date,
        startTime,
        endTime,
        requestTypeId,
        timezoneId,
        schedulingStatus,
        nonActiveProductRequired,
        casesToBeShipped,
        rmmId,
        distributorId,
        storeNumber,
        notes,
        baCount,
        products: Array.from(selectedProducts),
        extraDates,
        visitSlots,
        updatedAt: new Date().toISOString(),
      };
      // Skip writing a draft that's still empty — saves 1 KB and keeps
      // the storage clean if kyle bounces in & out without typing.
      const empty =
        !venue.trim() &&
        !address.trim() &&
        !notes.trim() &&
        selectedProducts.size === 0 &&
        extraDates.length === 0;
      if (empty) {
        localStorage.removeItem(draftKey);
      } else {
        localStorage.setItem(draftKey, JSON.stringify(draft));
      }
    } catch {
      /* ignore quota */
    }
  }, [
    venue,
    address,
    date,
    startTime,
    endTime,
    requestTypeId,
    timezoneId,
    schedulingStatus,
    nonActiveProductRequired,
    casesToBeShipped,
    rmmId,
    distributorId,
    storeNumber,
    notes,
    baCount,
    selectedProducts,
    extraDates,
    visitSlots,
    tenantId,
    draftKey,
  ]);

  const clearDraft = () => {
    try {
      localStorage.removeItem(draftKey);
    } catch {
      /* ignore */
    }
  };

  // ─── Saved Request Templates ──────────────────────────────────
  const buildTemplateSnapshot = useCallback(
    (name: string): SavedRequestTemplateInput => {
      const pickedDistributor = distributors.find(
        (d) => String(d.id) === distributorId,
      );
      const activeCoBrandIds = multiBrand
        ? Object.keys(coBrandSelection).filter((id) => id.trim().length > 0)
        : [];
      return {
        name,
        tenantId: tenantId ?? undefined,
        tactic: requestTypeId || undefined,
        tacticName: selectedRequestTypeName || undefined,
        productIds: Array.from(selectedProducts),
        startTime: startTime || undefined,
        endTime: endTime || undefined,
        baCount,
        distributor: distributorId || undefined,
        distributorName:
          pickedDistributor?.name || distributorQuery.trim() || undefined,
        notes,
        ...(coBrandSiblings.length > 0
          ? {
              coBrandIds: activeCoBrandIds,
              coBrandSelection:
                activeCoBrandIds.length > 0 ? coBrandSelection : undefined,
            }
          : {}),
      };
    },
    [
      baCount,
      coBrandSelection,
      coBrandSiblings.length,
      distributorId,
      distributorQuery,
      distributors,
      endTime,
      multiBrand,
      notes,
      requestTypeId,
      selectedProducts,
      selectedRequestTypeName,
      startTime,
      tenantId,
    ],
  );

  // Applies template configuration while intentionally leaving venue,
  // address, store number, timezone, and date(s) untouched.
  const handleApplyTemplate = useCallback(
    (tpl: SavedRequestTemplate) => {
      if (tpl.tactic || tpl.tacticName) {
        const byId = tpl.tactic
          ? requestTypes.find((rt) => String(rt.id) === tpl.tactic)
          : undefined;
        const byName =
          !byId && tpl.tacticName
            ? requestTypes.find(
                (rt) =>
                  (rt.name ?? "").trim().toLowerCase() ===
                  tpl.tacticName?.trim().toLowerCase(),
              )
            : undefined;
        const resolvedTactic = byId?.id ?? byName?.id ?? tpl.tactic;
        if (resolvedTactic) {
          setRequestTypeId(String(resolvedTactic));
        }
      }

      if (tpl.productIds !== undefined) {
        setSelectedProducts(new Set(tpl.productIds));
      }

      if (tpl.startTime) {
        setStartTime(tpl.startTime);
      }
      if (tpl.endTime) {
        setEndTime(tpl.endTime);
      }
      if (tpl.startTime || tpl.endTime) {
        setVisitSlots((prev) =>
          prev.map((slot) => ({
            ...slot,
            startTime: tpl.startTime || slot.startTime,
            endTime: tpl.endTime || slot.endTime,
          })),
        );
      }

      if (typeof tpl.baCount === "number" && Number.isFinite(tpl.baCount)) {
        setBaCount(Math.max(1, Math.min(20, Math.round(tpl.baCount))));
      }

      if (tpl.distributor !== undefined || tpl.distributorName !== undefined) {
        const byId = tpl.distributor
          ? distributors.find((d) => String(d.id) === tpl.distributor)
          : undefined;
        const nameLookup = (tpl.distributorName ?? tpl.distributor ?? "")
          .trim()
          .toLowerCase();
        const byName =
          !byId && nameLookup
            ? distributors.find(
                (d) => d.name.trim().toLowerCase() === nameLookup,
              )
            : undefined;
        const matched = byId ?? byName;
        if (matched) {
          setDistributorId(String(matched.id));
          setDistributorQuery(matched.name);
        } else {
          setDistributorId(tpl.distributor ?? "");
          setDistributorQuery(tpl.distributorName ?? "");
        }
      }

      if (
        coBrandSiblings.length > 0 &&
        (tpl.coBrandSelection !== undefined || tpl.coBrandIds !== undefined)
      ) {
        const validSiblingIds = new Set(
          coBrandSiblings.map((b) => String(b.pk)),
        );
        if (
          tpl.coBrandSelection &&
          Object.keys(tpl.coBrandSelection).length > 0
        ) {
          const filtered: CoBrandSelection = {};
          for (const [k, ids] of Object.entries(tpl.coBrandSelection)) {
            if (validSiblingIds.has(k)) {
              filtered[k] = ids;
            }
          }
          const hasAny = Object.keys(filtered).length > 0;
          setMultiBrand(hasAny);
          setCoBrandSelection(filtered);
        } else if (tpl.coBrandIds && tpl.coBrandIds.length > 0) {
          const filtered: CoBrandSelection = {};
          for (const id of tpl.coBrandIds) {
            if (validSiblingIds.has(id)) {
              filtered[id] = [];
            }
          }
          const hasAny = Object.keys(filtered).length > 0;
          setMultiBrand(hasAny);
          setCoBrandSelection(filtered);
        } else {
          setMultiBrand(false);
          setCoBrandSelection({});
        }
      }

      if (tpl.notes !== undefined) {
        setNotes(tpl.notes);
      }

      showAlert(`Applied template '${tpl.name}'`, "success");
    },
    [coBrandSiblings, distributors, requestTypes, showAlert],
  );

  const [activeVenueIdx, setActiveVenueIdx] = useState(0);
  const venueMatches = useMemo(
    () => matchUnifiedVenues(venueIndex, venue, 8),
    [venue, venueIndex],
  );
  useEffect(() => {
    setActiveVenueIdx(0);
  }, [venue]);

  useEscapeClose(
    venueFocused && venueMatches.length > 0,
    () => setVenueFocused(false),
    { priority: LAYER_PRIORITY.MENU },
  );

  const selectVenueSuggestion = useCallback(
    (v: UnifiedVenueSuggestion) => {
      setVenue(v.name);
      if (v.address) setAddress(v.address);
      if (v.storeNumberHint && !storeNumber) {
        setStoreNumber(v.storeNumberHint);
      }
      if (!distributorId) {
        if (v.distributorId) {
          setDistributorId(v.distributorId);
        } else if (distributors.length === 1) {
          setDistributorId(String(distributors[0].id));
        }
      }
      if (v.requestTypeId && !requestTypeId) {
        setRequestTypeId(v.requestTypeId);
      }

      const inferredState =
        v.state || marketFromAddress(v.address).state || "";
      if (
        v.position &&
        Number.isFinite(v.position.lat) &&
        Number.isFinite(v.position.lng) &&
        (v.position.lat !== 0 || v.position.lng !== 0)
      ) {
        setResolvedCoords([v.position.lat, v.position.lng]);
        const iana = ianaFromCoordsAndState(
          v.position.lat,
          v.position.lng,
          inferredState,
        );
        if (iana) {
          const match = matchTimezoneOption(iana, timezones);
          if (match) setTimezoneId(String(match.id));
        }
      } else {
        setResolvedCoords([]);
        if (inferredState) {
          const iana = ianaFromCoordsAndState(0, 0, inferredState);
          if (iana) {
            const match = matchTimezoneOption(iana, timezones);
            if (match) setTimezoneId(String(match.id));
          }
        }
        if (hasFullAddress(v.address)) {
          resolveAddressPlace(v.address)
            .then((place) => {
              if (!place) return;
              if (
                Number.isFinite(place.lat) &&
                Number.isFinite(place.lng) &&
                (place.lat !== 0 || place.lng !== 0)
              ) {
                setResolvedCoords([place.lat, place.lng]);
              }
              if (place.timezoneId) {
                const match = matchTimezoneOption(place.timezoneId, timezones);
                if (match) setTimezoneId(String(match.id));
              }
            })
            .catch(() => {});
        }
      }
      setVenueFocused(false);
    },
    [
      distributorId,
      distributors,
      requestTypeId,
      storeNumber,
      timezones,
    ],
  );

  // Pick sensible defaults once the catalog loads (including deep-link coords/state timezone).
  useEffect(() => {
    if (!requestTypeId && requestTypes.length) {
      const byName = qpRequestTypeName
        ? requestTypes.find(
            (rt) =>
              (rt?.name || "").trim().toLowerCase() ===
              qpRequestTypeName.toLowerCase(),
          )
        : null;
      const pick = byName ?? listedTypes[0];
      if (pick) setRequestTypeId(String(pick.id));
    }
    if (!timezoneId && timezones.length > 0) {
      const prefillLat = resolvedCoords.length === 2 ? resolvedCoords[0] : 0;
      const prefillLng = resolvedCoords.length === 2 ? resolvedCoords[1] : 0;
      const prefillState = qpState || marketFromAddress(address).state;
      if ((prefillLat !== 0 || prefillLng !== 0) || prefillState) {
        const iana = ianaFromCoordsAndState(prefillLat, prefillLng, prefillState);
        if (iana) {
          const match = matchTimezoneOption(iana, timezones);
          if (match) setTimezoneId(String(match.id));
        }
      }
    }
    if (!rmmId && rmms.length > 0) {
      const meAsRmm = rmms.find(
        (m) => m && String(m.id) === String(user?.id),
      );
      const target = meAsRmm ?? rmms[0];
      if (target) setRmmId(String(target.id));
    }
  }, [
    address,
    qpState,
    requestTypes,
    listedTypes,
    resolvedCoords,
    timezones,
    rmms,
    requestTypeId,
    timezoneId,
    rmmId,
    user?.id,
    qpRequestTypeName,
  ]);

  const geocode = async (
    raw: string,
  ): Promise<[number, number] | null> => {
    if (!raw.trim()) return null;
    const resolved = await resolveAddressPlace(raw);
    if (
      resolved &&
      Number.isFinite(resolved.lat) &&
      Number.isFinite(resolved.lng) &&
      (resolved.lat !== 0 || resolved.lng !== 0)
    ) {
      return [resolved.lat, resolved.lng];
    }
    return null;
  };

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (missingFields.length > 0) {
      setValidationAttempted(true);
      const first = missingFields[0];
      focusFieldById(first.id);
      showAlert(first.message, "warning");
      return;
    }
    if (!venue || !requestTypeId || !timezoneId || (!multiDateEvent && !date)) {
      setValidationAttempted(true);
      showAlert("Fill in venue, date, time, and type.", "warning");
      return;
    }
    if (!address.trim()) {
      // Catch the case where HTML required got bypassed (autofill,
      // browser extension, etc.). Backend routing relies on this
      // string to pull a state code, so an empty address would silently
      // produce an unroutable request.
      showAlert(
        "Address is required. Include street, city, state, and ZIP.",
        "warning",
      );
      return;
    }
    if (!/\b\d{5}\b/.test(address)) {
      // A bare street like "1608 Broadway St" (REQ-925) routes nowhere and
      // shows up half-blank in the request view + RMM email. Require the
      // FULL address — easiest path is picking the Google suggestion, which
      // fills street/city/state/ZIP. The 5-digit ZIP is the completeness
      // signal (same gate as the public form).
      showAlert(
        "Enter the full street, city, state, and ZIP using a Google suggestion.",
        "warning",
      );
      return;
    }
    // Store number is optional — it's helpful metadata (prepended to notes)
    // but never blocks submit. Tenants like Borjomi don't track it.
    if (!schedulingStatus) {
      showAlert(
        "Pick a scheduling status: already scheduled or needs scheduling.",
        "warning",
      );
      return;
    }
    if (isTorch && showTorchNonActiveFields && !nonActiveProductRequired) {
      showAlert("Pick whether non-active product is required: Yes or No.", "warning");
      return;
    }
    if (coBrandSiblings.length > 0 && coBrandBlocker(multiBrand, coBrandSelection)) {
      showAlert(
        multiBrand === null
          ? "Pick whether this is a multi-brand activation."
          : "Pick the other brand(s) and at least one SKU for each.",
        "warning",
      );
      return;
    }
    if (isTorch && !torchActivationOk) {
      showAlert(
        isOnPremiseRequestType(selectedRequestTypeName)
          ? "Enter the Account Spend Amount."
          : "Fill in the Event Activation details.",
        "warning",
      );
      return;
    }
    if (timeMissing) {
      showAlert("Choose a start time and an end time.", "warning");
      return;
    }
    const submitSlots: VisitSlot[] = multiDateEvent
      ? visitSlotsForSubmit(visitSlots)
      : [
          date,
          ...(legacyBulkDates && !isRecurringSeries
            ? extraDates.filter(Boolean)
            : []),
        ].map((d) => ({ date: d, startTime, endTime }));
    if (multiDateEvent) {
      const issue = visitSlotIssues(visitSlots);
      if (issue) {
        showAlert(issue, "warning");
        return;
      }
    }
    // Use coords from GooglePlacesInput if already resolved; fall back to geocode().
    const geocoded = resolvedCoords.length === 2 && (resolvedCoords[0] !== 0 || resolvedCoords[1] !== 0)
      ? resolvedCoords
      : await geocode(address);
    const coords: ReadonlyArray<number> = geocoded ?? [0, 0];
    // Store number stays in notes (no typed column). BA count is a
    // real field on Event Activation for Wook / FAMUS / Alcohol Armor;
    // other tenants still carry the notes line the detail page reads.
    const notesPlus = [
      isRetailSampling && storeNumber.trim()
        ? `Store #: ${storeNumber.trim()}`
        : null,
      notes,
      showBaCount ? `BA count: ${baCount}` : null,
      ...torchNonActiveNoteLines(showTorchNonActiveFields, torchNonActiveValues),
      ...(isTorch
        ? torchActivationNoteLines(selectedRequestTypeName, torchActivationValues)
        : []),
      submitSlots.length > 1
        ? `Bulk submission: ${submitSlots.length} visits at this venue.`
        : null,
    ]
      .filter(Boolean)
      .join("\n");

    let successes = 0;
    let firstCreatedRequestId: string | null = null;
    const failures: string[] = [];
    // Keep the actual backend reason(s) so a fully-failed batch shows *why*
    // instead of a generic "try again". First distinct message is enough.
    const failureReasons: string[] = [];

    try {
      for (let i = 0; i < submitSlots.length; i += 1) {
        setSubmitProgress({ current: i + 1, total: submitSlots.length });
        const slot = submitSlots[i];
        const d = slot.date;
      const composedName =
        submitSlots.length > 1
          ? `${venue} · ${d} (${i + 1}/${submitSlots.length})`
          : `${venue} · ${d}`;
      // The Time Zone dropdown shows one option per region; that option's
      // value is whichever sibling row (STD or DST) happens to be first.
      // Re-resolve to the correct STD/DST sibling FOR THIS DATE so a
      // summer visit stores the DST row and a winter visit the STD row —
      // and a bulk batch straddling the DST boundary gets each row right.
      const resolvedTimezoneId =
        resolveTimezoneIdByDate(timezones, d, timezoneId) ?? timezoneId;
      // We fan out N parallel mutations one after another so the user gets
      // a clean per-date error message if any fails. A batch mutation
      // would be cleaner — tracked in BACKEND-PATCH.md.
      await new Promise<void>((resolve) => {
        commit({
          variables: {
            input: {
              name: composedName,
              // No `address || venue` fallback — the field is required
              // in the UI now. Substituting the venue name (e.g.
              // "Walmart Supercenter 389") here silently corrupted
              // request.address, which is the same string the backend
              // routing path runs through extract_state_code, which
              // is what triggered REQ-925 hitting Lauren instead of
              // the right NY/CA/etc. RMM.
              address,
              coordinates: coords,
              // Backend Request.date / start_time / end_time are all
              // DateTimeField — every one needs an ISO string, not
              // bare YYYY-MM-DD or HH:MM.
              date: `${d}T${(slot.startTime || "12:00").padEnd(5, "0")}:00`,
              startTime: `${d}T${(slot.startTime || "12:00").padEnd(5, "0")}:00`,
              endTime: `${d}T${(slot.endTime || "16:00").padEnd(5, "0")}:00`,
              ...(multiDateEvent ? { baCount } : {}),
              timezoneId: resolvedTimezoneId,
              requestTypeId,
              schedulingStatus: schedulingStatus || undefined,
              ...torchNonActiveGraphqlFields(
                showTorchNonActiveFields,
                torchNonActiveValues,
              ),
              ...(isTorch
                ? torchActivationGraphqlFields(
                    selectedRequestTypeName,
                    torchActivationValues,
                  )
                : {}),
              rmmAsignedId: rmmId || undefined,
              tenantId: tenantId ?? undefined,
              clientName: fullName || undefined,
              clientEmail: email || undefined,
              requestorEmail: email || undefined,
              retailerName: venue.trim().slice(0, 50) || undefined,
              retailerAddress: address.trim() || undefined,
              storeNumber:
                isRetailSampling && storeNumber.trim()
                  ? storeNumber.trim()
                  : undefined,
              distributorId: distributorId || undefined,
              distributorName:
                distributors.find((d) => String(d.id) === distributorId)?.name ?? undefined,
              notes: notesPlus || undefined,
              notifyRequestor: true,
              details: [],
              // CreateRequestProductInput only accepts `productId` — sending
              // any extra field (we used to send `quantity: 1`) makes GraphQL
              // reject the whole operation at variable coercion, so every date
              // fell into onError and surfaced as "All submissions failed."
              products: Array.from(selectedProducts).map((productId) => ({
                productId,
              })),
              ...(coBrandSiblings.length > 0
                ? { coBrands: coBrandsPayload(!!multiBrand, coBrandSelection) }
                : {}),
              ...(activationPlanId
                ? { activationPlanId }
                : {}),
            },
          },
          onCompleted: (res) => {
            if (res.createRequest?.success) {
              successes += 1;
              if (!firstCreatedRequestId) {
                const reqObj = res.createRequest.request;
                firstCreatedRequestId =
                  (reqObj?.id ? String(reqObj.id) : null) ??
                  (reqObj?.uuid ? String(reqObj.uuid) : null);
              }
            } else {
              failures.push(d);
              const msg = res.createRequest?.message;
              if (msg && !failureReasons.includes(msg)) failureReasons.push(msg);
            }
            resolve();
          },
          onError: (err) => {
            failures.push(d);
            const msg = err?.message;
            if (msg && !failureReasons.includes(msg)) failureReasons.push(msg);
            resolve();
          },
        });
      });
      }
    } finally {
      setSubmitProgress(null);
    }

    if (failures.length === 0) {
      // Whole batch landed cleanly — the draft is no longer useful.
      clearDraft();

      // Recurring shift series: generate the follow-up occurrences from the
      // freshly created anchor request, failing gracefully if the series call
      // errors so the primary request is never lost.
      if (isRecurringSeries && firstCreatedRequestId) {
        const activeCadence = repeatCadence;
        const seriesResult = await new Promise<{
          ok: boolean;
          message: string;
        }>((resolve) => {
          commitRecurringSeries({
            variables: {
              input: {
                sourceRequestId: firstCreatedRequestId as string,
                cadence: activeCadence,
                occurrences: repeatOccurrences,
              },
            },
            onCompleted: (resp) => {
              const r = resp.createRecurringRequestSeries;
              resolve({
                ok: Boolean(r?.success),
                message: r?.message || "Could not create recurring series.",
              });
            },
            onError: (err) => {
              resolve({
                ok: false,
                message: err?.message || "Could not create recurring series.",
              });
            },
          });
        });

        const upNext = pasteQueue ? nextPastedDraft() : null;
        if (upNext) {
          showAlert(
            seriesResult.ok
              ? `${formatRecurringSuccessToast(activeCadence, repeatOccurrences)}. ${queueLabel(upNext)} is loaded for you to check.`
              : `First request submitted, but recurring series failed: ${seriesResult.message}`,
            seriesResult.ok ? "success" : "warning",
          );
          window.scrollTo({ top: 0 });
          return;
        }
        showAlert(
          seriesResult.ok
            ? formatRecurringSuccessToast(activeCadence, repeatOccurrences)
            : `First request submitted, but recurring series failed: ${seriesResult.message}`,
          seriesResult.ok ? "success" : "warning",
        );
        navigate(
          activationPlanId
            ? `/requests/list?plan=${encodeURIComponent(activationPlanId)}`
            : "/requests/list",
        );
        return;
      }

      // More pasted drafts waiting: stay here and load the next one.
      const upNext = pasteQueue ? nextPastedDraft() : null;
      if (upNext) {
        showAlert(
          `Request submitted. ${queueLabel(upNext)} is loaded for you to check.`,
          "success",
        );
        window.scrollTo({ top: 0 });
        return;
      }
      showAlert(
        successes > 1
          ? `Submitted ${successes} requests · sent to your Ignite team.`
          : "Request submitted · sent to your Ignite team.",
        "success",
      );
      navigate(
        activationPlanId
          ? `/requests/list?plan=${encodeURIComponent(activationPlanId)}`
          : "/requests/list",
      );
    } else if (successes > 0) {
      // Partial success — leave the draft alone so kyle can fix the
      // bad rows without re-entering the good ones.
      const why = failureReasons.length ? ` (${failureReasons[0]})` : "";
      showAlert(
        `Submitted ${successes} · ${failures.length} failed: ${failures.join(", ")}${why}`,
        "warning",
      );
    } else {
      const why = failureReasons.length
        ? failureReasons.join(" · ")
        : "Try again.";
      showAlert(`All submissions failed: ${why}`, "error");
    }
  };

  return (
    <form
      onSubmit={onSubmit}
      noValidate
      className={`space-y-6 max-w-5xl mx-auto px-1 sm:px-0 ${entryMode === "single" ? "pb-36 md:pb-24" : "pb-12"}`}
    >
      {/* Repeat-venue suggestions defer until the venue/address input is
          engaged or prefilled via URL — keeping 5 heavy workspace queries
          off empty initial mount. */}
      {venueContextActive ? (
        <Suspense fallback={null}>
          <VenueIndexLoader
            tenantId={tenantId ?? null}
            onLoaded={handleVenueIndexLoaded}
          />
        </Suspense>
      ) : null}

      {/* Studio Header + Mode Switch */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p
            className="text-xs font-medium"
            style={{ color: "var(--spark-text-meta)" }}
          >
            {publicTenant?.name
              ? `${publicTenant.name} · New activation`
              : "New activation"}
          </p>
          <h1
            className="display text-3xl sm:text-4xl font-semibold mt-1"
            style={{ letterSpacing: "-0.03em" }}
          >
            Schedule an activation
          </h1>
          <p
            className="text-sm mt-1.5"
            style={{ color: "var(--spark-text-meta)" }}
          >
            Routed to your regional manager for approval.
          </p>
          {activationPlanId ? (
            <p
              className="text-xs font-medium mt-2"
              style={{ color: "var(--spark-ok-ink)" }}
            >
              ● Attaches to selected plan on submit
            </p>
          ) : null}
        </div>

        <div className="pill-group" role="tablist" aria-label="Scheduling mode">
          <button
            type="button"
            role="tab"
            aria-selected={entryMode === "single"}
            onClick={() => setEntryMode("single")}
            className={`pill-btn ${entryMode === "single" ? "on" : ""}`}
          >
            Single / Repeat
          </button>
          {tenantId ? (
            <button
              type="button"
              role="tab"
              aria-selected={entryMode === "wave"}
              onClick={() => setEntryMode("wave")}
              className={`pill-btn ${entryMode === "wave" ? "on" : ""}`}
            >
              Plain-English wave
            </button>
          ) : null}
          {!isClient && tenantId ? (
            <button
              type="button"
              role="tab"
              aria-selected={entryMode === "paste"}
              onClick={() => setEntryMode("paste")}
              className={`pill-btn ${entryMode === "paste" ? "on" : ""}`}
            >
              Paste list
              {pasteQueue ? (
                <span className="mono ml-1 text-xs opacity-75">
                  {pasteQueue.index + 1}/{pasteQueue.drafts.length}
                </span>
              ) : null}
            </button>
          ) : null}
        </div>
      </div>

      {/* Restored-draft banner. Auto-dismisses when the user starts
          editing (they implicitly accept the restore by typing). */}
      {entryMode === "single" && draftRestored && (
        <div
          className="flex items-center justify-between gap-3 px-4 py-2.5 rounded-xl"
          style={{
            background: "rgba(var(--spark-ink-rgb),0.03)",
            border: "1px solid var(--spark-border)",
          }}
        >
          <span
            className="text-sm"
            style={{ color: "var(--spark-text-secondary)" }}
          >
            Picked up your unfinished draft.
          </span>
          <button
            type="button"
            onClick={() => {
              setVenue("");
              setAddress("");
              setDate("");
              setStartTime("12:00");
              setEndTime("16:00");
              setNotes("");
              setSelectedProducts(new Set());
              setExtraDates([]);
              setVisitSlots([{ date: "", startTime: "12:00", endTime: "16:00" }]);
              setBaCount(1);
              setDistributorId("");
              setStoreNumber("");
              setSchedulingStatus("");
              clearDraft();
              setDraftRestored(false);
            }}
            className="text-xs font-medium underline underline-offset-2"
            style={{ color: "var(--spark-text-secondary)" }}
          >
            Clear draft
          </button>
        </div>
      )}

      {/* Plain-English bulk scheduling across tenant Account Map stores (RMMs + clients). */}
      {entryMode === "wave" && tenantId ? (
        <div className="space-y-4">
          {requestTypes.length > 0 ? (
            <div className="spark-card p-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs font-medium" style={{ color: "var(--spark-text-meta)" }}>
                  Wave defaults
                </p>
                <p className="text-sm font-medium mt-0.5">
                  Choose the activation type applied to every visit in this wave
                </p>
              </div>
              <select
                style={{ ...inputStyle, width: "auto", minWidth: 220, padding: "0.55rem 0.85rem" }}
                value={requestTypeId}
                onChange={(e) => setRequestTypeId(e.target.value)}
                aria-label="Wave activation type"
              >
                <option value="">Select activation type</option>
                {(() => {
                  const preferred = requestTypes.filter((t) =>
                    [
                      "retail sampling",
                      "event activation",
                      "field sampling",
                      "product seeding",
                      "product seeding / case drop",
                      "case drop",
                      "on-premise sampling",
                      "on-premise",
                    ].includes((t.name ?? "").toLowerCase()),
                  );
                  const visible = preferred.length > 0 ? preferred : requestTypes;
                  return visible.map((t) => (
                    <option key={t.id} value={t.id}>
                      {(t.name ?? "").toLowerCase() === "on-premise"
                        ? "On-Premise Sampling"
                        : t.name}
                    </option>
                  ));
                })()}
              </select>
            </div>
          ) : null}
          <NaturalLanguageBulkPanel
            tenantId={tenantId}
            requestTypeId={requestTypeId}
            activationPlanId={activationPlanId}
            defaultTimezoneId={timezoneId}
            timezones={timezones}
            catalogProducts={products}
            selectedProductIds={selectedProducts}
            formNotes={notes}
            isClient={isClient}
            initialPrompt={qpPrompt}
          />
        </div>
      ) : null}

      {/* Staff only: read a pasted email or sheet rows into the form. */}
      {!isClient && tenantId && (entryMode === "paste" || pasteQueue !== null) ? (
        <PasteDetailsPanel
          tenantId={tenantId}
          queue={pasteQueue}
          currentValues={pasteValues}
          zone={pasteZone}
          onDrafts={startPasteQueue}
          onSkip={() => {
            nextPastedDraft();
          }}
          onClear={() => {
            pasteRun.current += 1;
            setPasteQueue(null);
            setPasteZone({ kind: "none" });
          }}
        />
      ) : null}

      {/* Single / Repeat Form + Live Activation Summary Rail */}
      {entryMode === "single" ? (
        <RequestTemplatesBar
          tenantId={tenantId ?? null}
          buildSnapshot={buildTemplateSnapshot}
          onApplyTemplate={handleApplyTemplate}
        />
      ) : null}

      {entryMode === "single" ? (
      <div className="grid lg:grid-cols-[minmax(0,1fr)_300px] gap-6 items-start">
      <div className="spark-card p-6 lg:p-8 space-y-6 pb-36 md:pb-24">
        {validationAttempted && missingFields.length > 0 ? (
          <div
            role="alert"
            data-testid="request-create-validation-summary"
            className="rounded-xl p-3.5 space-y-2"
            style={{
              background: "var(--spark-warn-bg, rgba(239, 90, 42, 0.08))",
              border: "1px solid var(--spark-warn-border, rgba(239, 90, 42, 0.35))",
            }}
          >
            <p
              className="text-xs font-semibold flex items-center gap-1.5 m-0"
              style={{ color: "var(--spark-warn-badge-ink, var(--spark-orange))" }}
            >
              <AlertTriangle size={13} strokeWidth={2} aria-hidden />
              <span>
                {missingFields.length === 1
                  ? "1 field needs attention before submitting:"
                  : `${missingFields.length} fields need attention before submitting:`}
              </span>
            </p>
            <div className="flex flex-wrap gap-1.5">
              {missingFields.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => focusFieldById(item.id)}
                  className="rounded-md px-2.5 py-1 text-xs font-medium transition cursor-pointer hover:opacity-85"
                  style={{
                    background: "var(--spark-surface)",
                    border: "1px solid var(--spark-warn-border, rgba(239, 90, 42, 0.4))",
                    color: "var(--spark-text)",
                  }}
                >
                  {item.label} →
                </button>
              ))}
            </div>
          </div>
        ) : null}
        {/* HERO — 3 fields visible by default. Everything else collapses. */}
        <div className="space-y-5">
          <div id="request-field-venue" className="relative">
            <label htmlFor="request-venue" className="label-mini block mb-1.5">Venue *</label>
            <input
              id="request-venue"
              style={inputStyle}
              value={venue}
              onChange={(e) => {
                setVenue(e.target.value);
                if (!venueContextActive) setVenueContextActive(true);
                if (!venueFocused) setVenueFocused(true);
              }}
              onFocus={() => {
                setVenueFocused(true);
                if (!venueContextActive) setVenueContextActive(true);
              }}
              onBlur={() =>
                // Delay so click on a suggestion lands first
                setTimeout(() => setVenueFocused(false), 150)
              }
              onKeyDown={(e) => {
                if (!venueMatches.length) return;
                if (e.key === "ArrowDown") {
                  e.preventDefault();
                  if (!venueFocused) setVenueFocused(true);
                  else
                    setActiveVenueIdx((idx) => (idx + 1) % venueMatches.length);
                } else if (e.key === "ArrowUp" && venueFocused) {
                  e.preventDefault();
                  setActiveVenueIdx(
                    (idx) =>
                      (idx - 1 + venueMatches.length) % venueMatches.length,
                  );
                } else if (
                  e.key === "Enter" &&
                  venueFocused &&
                  activeVenueIdx >= 0 &&
                  activeVenueIdx < venueMatches.length
                ) {
                  e.preventDefault();
                  selectVenueSuggestion(venueMatches[activeVenueIdx]);
                }
              }}
              placeholder="Search store, city, or address"
              required
              autoComplete="off"
              role="combobox"
              aria-expanded={venueFocused && venueMatches.length > 0}
              aria-autocomplete="list"
            />
            {venueFocused && venueMatches.length > 0 && (
              <div
                role="listbox"
                aria-label="Account Map and repeat venue suggestions"
                className="absolute z-20 left-0 right-0 mt-1 rounded-xl overflow-hidden"
                style={{
                  background: "var(--spark-surface)",
                  border: "1px solid var(--spark-border)",
                  boxShadow:
                    "0 16px 36px rgba(10, 12, 10, 0.28), inset 0 1px 0 rgba(255, 255, 255, 0.05)",
                }}
              >
                <div
                  className="px-3 py-1.5 flex items-center justify-between gap-2 text-xs font-medium"
                  style={{
                    background: "var(--spark-surface-2)",
                    borderBottom: "1px solid var(--spark-border)",
                    color: "var(--spark-text-meta)",
                  }}
                >
                  <span>
                    {venue.trim()
                      ? "Matching Account Map & past doors"
                      : "Account Map & repeat doors"}
                  </span>
                  <span className="tab-num">
                    {venueIndex.length.toLocaleString("en-US")}{" "}
                    {venueIndex.length === 1 ? "door" : "doors"} on file
                  </span>
                </div>
                <div className="max-h-[310px] overflow-y-auto">
                  {venueMatches.map((v, i) => {
                    const active = i === activeVenueIdx;
                    const pillText = formatCoverageBadge(
                      v.coverage,
                      v.visitCount,
                      v.planned,
                    );
                    const subMeta = formatVenueSubMeta(v);
                    return (
                      <button
                        key={v.key || i}
                        type="button"
                        role="option"
                        aria-selected={active}
                        onMouseDown={(e) => e.preventDefault()}
                        onMouseEnter={() => setActiveVenueIdx(i)}
                        onClick={() => selectVenueSuggestion(v)}
                        className="w-full flex items-center justify-between gap-3 px-3 py-2.5 text-left transition cursor-pointer"
                        style={{
                          background: active
                            ? "rgba(var(--spark-ink-rgb), 0.05)"
                            : "transparent",
                          borderBottom:
                            i < venueMatches.length - 1
                              ? "1px solid var(--spark-border)"
                              : undefined,
                        }}
                      >
                        <div className="min-w-0 flex-1 flex items-start gap-2.5">
                          <span className="mt-0.5 shrink-0">
                            <CoverageMark coverage={v.coverage} size={15} />
                          </span>
                          <div className="min-w-0 flex-1">
                            <p
                              className="text-sm font-semibold truncate m-0"
                              style={{ color: "var(--spark-text)" }}
                            >
                              {v.name}
                            </p>
                            {(v.address || v.market) && (
                              <p
                                className="text-xs truncate m-0 mt-0.5"
                                style={{ color: "var(--spark-text-meta)" }}
                              >
                                {v.address || v.market}
                              </p>
                            )}
                          </div>
                        </div>
                        <div className="shrink-0 text-right">
                          <span
                            className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold tab-num"
                            style={{
                              background: "var(--spark-surface-2)",
                              border: "1px solid var(--spark-border)",
                              color: "var(--spark-text)",
                            }}
                          >
                            {pillText}
                          </span>
                          <p
                            className="text-xs m-0 mt-1 tab-num"
                            style={{ color: "var(--spark-text-meta)" }}
                          >
                            {subMeta}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Address — required so backend RMM routing can pull a state
              code out of it (events/routing.py::extract_state_code).
              Pre-fills from the venue autocomplete when the user picks
              a repeat venue; editable in all cases.

              We made this required (not optional) after REQ-925, where
              an address of just "1608 Broadway St" — no city/state/zip
              — caused the routing fallback chain to give up on a
              state, route the request to Ignite-only, and skip the
              client RMM. Forcing a full address at submit time is the
              cheapest way to keep the new routing path warm. */}
          <div id="request-field-address">
            <label htmlFor="request-address" className="label-mini block mb-1.5">Address *</label>
            <GooglePlacesInput
              id="request-address"
              value={address}
              onChange={(val) => {
                setAddress(val);
                setResolvedCoords([]);
                if (val.trim() && !venueContextActive) setVenueContextActive(true);
              }}
              onResolved={(p) => {
                setAddress(p.formattedAddress);
                if (!venueContextActive) setVenueContextActive(true);
                // Capture lat/lng from Places so we skip geocode() at submit.
                if (
                  Number.isFinite(p.lat) &&
                  Number.isFinite(p.lng) &&
                  (p.lat !== 0 || p.lng !== 0)
                ) {
                  setResolvedCoords([p.lat, p.lng]);
                }
                // Derive the venue timezone from the picked place — same
                // as the external /spark-form. Replaces the old silent
                // "Chicago-or-first" guess that produced Alaska.
                if (p.timezoneId) {
                  const match = matchTimezoneOption(p.timezoneId, timezones);
                  if (match) setTimezoneId(String(match.id));
                }
              }}
              placeholder="Start typing for Google suggestions"
              style={inputStyle}
            />
            <p
              className="text-xs mt-1.5"
              style={{ color: "var(--spark-text-meta)" }}
            >
              Full street, city, state, and ZIP for manager routing and venue
              timezone.
            </p>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            {multiDateEvent ? (
              <div id="request-field-schedule" className="sm:col-span-2">
                <EventActivationSchedule
                  slots={visitSlots}
                  onChange={setVisitSlots}
                  baCount={baCount}
                  onBaCount={setBaCount}
                  inputStyle={inputStyle}
                />
              </div>
            ) : (
              <>
                <div id="request-field-date" className="sm:col-span-2">
                  <label htmlFor="request-date" className="label-mini block mb-1.5">Visit date *</label>
                  <div className="flex flex-wrap gap-2 mb-2">
                    {quickDatePresets.map((p) => {
                      const selected = date === p.iso;
                      return (
                        <button
                          key={p.label}
                          type="button"
                          onClick={() => setDate(p.iso)}
                          className="mono text-xs px-2.5 py-1.5 rounded-lg transition"
                          style={{
                            letterSpacing: "0.14em",
                            background: selected
                              ? "var(--spark-lime, #f2f3ee)"
                              : "rgba(var(--spark-ink-rgb),0.04)",
                            color: selected ? "var(--spark-on-accent)" : "rgba(var(--spark-ink-rgb),0.7)",
                            border: selected
                              ? "1px solid var(--spark-lime, #f2f3ee)"
                              : "1px solid rgba(var(--spark-ink-rgb),0.1)",
                          }}
                        >
                          {p.label}
                        </button>
                      );
                    })}
                  </div>
                  <input
                    id="request-date"
                    style={inputStyle}
                    type="date"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    required
                  />
                </div>
                <div id="request-field-time">
                  <label htmlFor="request-start-time" className="label-mini block mb-1.5">Start time *</label>
                  <TimeSlotSelect
                    id="request-start-time"
                    value={startTime}
                    onChange={setStartTime}
                    style={inputStyle}
                    placeholder="Select a start time"
                  />
                </div>
                <div>
                  <label htmlFor="request-end-time" className="label-mini block mb-1.5">End time *</label>
                  <TimeSlotSelect
                    id="request-end-time"
                    value={endTime}
                    onChange={setEndTime}
                    style={inputStyle}
                    placeholder="Select an end time"
                  />
                </div>
              </>
            )}
            <div id="request-field-timezone">
              <label htmlFor="request-timezone" className="label-mini block mb-1.5">Time zone *</label>
              <select
                id="request-timezone"
                style={inputStyle}
                value={displayTimezoneId}
                onChange={(e) => setTimezoneId(e.target.value)}
                required
              >
                <option value="">Select timezone</option>
                {timezoneOptions.map((tz) => (
                  <option key={tz.id} value={tz.id}>
                    {tz.name}
                  </option>
                ))}
              </select>
              <p
                className="text-xs mt-1.5"
                style={{ color: "var(--spark-text-meta)" }}
              >
                Auto-fills from the address in venue local time.
              </p>
            </div>
            <div id="request-field-type">
              <label htmlFor="request-type" className="label-mini block mb-1.5">Activation type *</label>
              <select
                id="request-type"
                style={inputStyle}
                value={requestTypeId}
                onChange={(e) => setRequestTypeId(e.target.value)}
                required
              >
                <option value="">Select type</option>
                {requestTypes
                  .filter((t) => listedTypes.includes(t) || String(t.id) === requestTypeId)
                  .map((t) => (
                    <option key={t.id} value={t.id}>
                      {/* Normalize backend label "On-Premise" → "On-Premise Sampling" */}
                      {(t.name ?? "").toLowerCase() === "on-premise"
                        ? "On-Premise Sampling"
                        : t.name}
                    </option>
                  ))}
              </select>
            </div>
            <div id="request-field-scheduling">
              <label htmlFor="request-scheduling" className="label-mini block mb-1.5">Scheduling *</label>
              {/* Required. Tells the captain whether this visit is
                  already on the account's calendar or Ignite still
                  needs to book it. Plain metadata — doesn't gate
                  approval. */}
              <select
                id="request-scheduling"
                style={inputStyle}
                value={schedulingStatus}
                onChange={(e) => setSchedulingStatus(e.target.value)}
                required
              >
                <option value="">Select scheduling status</option>
                <option value="already_scheduled">
                  Already scheduled with the account
                </option>
                <option value="needs_scheduling">
                  Needs scheduling by Ignite
                </option>
              </select>
            </div>
            {isTorch && isOnPremiseRequestType(selectedRequestTypeName) && (
              <div id="request-field-torch-activation">
                <label htmlFor="request-account-spend" className="label-mini block mb-1.5">
                  Account Spend Amount *
                </label>
                <input
                  id="request-account-spend"
                  style={inputStyle}
                  value={accountSpendAmount}
                  onChange={(e) => setAccountSpendAmount(e.target.value)}
                  placeholder="$0.00"
                  required
                />
              </div>
            )}
            {isTorch && isEventActivationRequestType(selectedRequestTypeName) && (
              <>
                <div id="request-field-torch-activation">
                  <label htmlFor="request-assets-needed" className="label-mini block mb-1.5">
                    What assets are needed at this event? *
                  </label>
                  <textarea
                    id="request-assets-needed"
                    style={inputStyle}
                    value={eventAssetsNeeded}
                    onChange={(e) => setEventAssetsNeeded(e.target.value)}
                    rows={3}
                    placeholder="10x10, Barrel Cooler, etc"
                    required
                  />
                </div>
                <div>
                  <label htmlFor="request-load-in" className="label-mini block mb-1.5">
                    What time is Load-In: *
                  </label>
                  <input
                    id="request-load-in"
                    style={inputStyle}
                    value={loadInTime}
                    onChange={(e) => setLoadInTime(e.target.value)}
                    placeholder="e.g. 8:00 AM"
                    required
                  />
                </div>
                <div>
                  <label htmlFor="request-onsite-poc" className="label-mini block mb-1.5">
                    Who is the onsite POC: *
                  </label>
                  <input
                    id="request-onsite-poc"
                    style={inputStyle}
                    value={onsitePoc}
                    onChange={(e) => setOnsitePoc(e.target.value)}
                    placeholder="Name and phone or email"
                    required
                  />
                </div>
                <div>
                  <label htmlFor="request-team-details" className="label-mini block mb-1.5">
                    Any additional details for the team to know? *
                  </label>
                  <textarea
                    id="request-team-details"
                    style={inputStyle}
                    value={additionalTeamDetails}
                    onChange={(e) => setAdditionalTeamDetails(e.target.value)}
                    rows={3}
                    placeholder="Anything the team should know"
                    required
                  />
                </div>
              </>
            )}
            <div className="relative">
              <label htmlFor="request-distributor" className="label-mini block mb-1.5">Distributor</label>
              {/* Autocomplete: typing filters the dropdown; selecting
                  a row sets distributorId. If the typed text doesn't
                  match anything, the last row offers "+ Create new
                  distributor: <text>" which fires CreateDistributor
                  inline and sets distributorId on success. Clicking
                  outside / blur closes the panel. */}
              {(() => {
                const picked = distributors.find(
                  (d) => String(d.id) === distributorId,
                );
                const q = distributorQuery.trim();
                const matches = distributors.filter((d) =>
                  q ? d.name.toLowerCase().includes(q.toLowerCase()) : true,
                );
                const exactMatch =
                  q &&
                  distributors.some(
                    (d) => d.name.toLowerCase() === q.toLowerCase(),
                  );
                const canCreate = q.length > 1 && !exactMatch;
                return (
                  <>
                    <input
                      id="request-distributor"
                      type="text"
                      style={inputStyle}
                      value={
                        distributorOpen
                          ? distributorQuery
                          : picked?.name ?? distributorQuery
                      }
                      placeholder={
                        picked
                          ? picked.name
                          : "Optional. Type to search or add"
                      }
                      onFocus={() => {
                        setDistributorOpen(true);
                        if (picked) setDistributorQuery(picked.name);
                      }}
                      onBlur={() => {
                        // Defer close so onMouseDown on the option list
                        // gets to fire first.
                        window.setTimeout(() => setDistributorOpen(false), 120);
                      }}
                      onChange={(e) => {
                        setDistributorQuery(e.target.value);
                        // If they're editing, treat the current
                        // selection as stale until they pick again.
                        if (distributorId) setDistributorId("");
                        if (!distributorOpen) setDistributorOpen(true);
                      }}
                    />
                    {distributorOpen &&
                      (matches.length > 0 || canCreate) && (
                        <div
                          className="absolute left-0 right-0 mt-1 rounded-xl overflow-hidden z-20"
                          style={{
                            background: "var(--spark-bg)",
                            border: "1px solid var(--spark-border)",
                            boxShadow: "0 6px 24px rgba(0,0,0,0.35)",
                            maxHeight: 240,
                            overflowY: "auto",
                          }}
                        >
                          {matches.map((d) => (
                            <button
                              type="button"
                              key={d.id}
                              onMouseDown={(e) => {
                                // Use mousedown so it beats the blur.
                                e.preventDefault();
                                setDistributorId(String(d.id));
                                setDistributorQuery(d.name);
                                setDistributorOpen(false);
                              }}
                              className="w-full text-left px-3 py-2 text-sm transition"
                              style={{
                                color: "var(--spark-text)",
                              }}
                              onMouseEnter={(e) => {
                                (e.currentTarget as HTMLButtonElement).style.background =
                                  "rgba(var(--spark-accent-rgb),0.08)";
                              }}
                              onMouseLeave={(e) => {
                                (e.currentTarget as HTMLButtonElement).style.background =
                                  "transparent";
                              }}
                            >
                              {d.name}
                            </button>
                          ))}
                          {canCreate && (
                            <button
                              type="button"
                              disabled={isCreatingDistributor}
                              onMouseDown={(e) => {
                                e.preventDefault();
                                const name = q;
                                if (!tenantId) {
                                  showAlert(
                                    "Pick a tenant before adding a distributor",
                                    "error",
                                  );
                                  return;
                                }
                                commitDistributor({
                                  variables: {
                                    input: {
                                      name,
                                      tenantId: String(tenantId),
                                      email: "",
                                      locationId: "",
                                    },
                                  },
                                  onCompleted: (resp) => {
                                    const payload = resp.createDistributor;
                                    const created =
                                      payload?.distributor ?? null;
                                    if (payload?.success && created?.id) {
                                      setDistributorId(String(created.id));
                                      setDistributorQuery(created.name);
                                      setDistributorOpen(false);
                                      showAlert(
                                        `Added distributor "${created.name}"`,
                                        "success",
                                      );
                                    } else {
                                      showAlert(
                                        payload?.message ??
                                          "Couldn't add distributor",
                                        "error",
                                      );
                                    }
                                  },
                                  onError: (err) =>
                                    showAlert(err.message, "error"),
                                });
                              }}
                              className="w-full text-left px-3 py-2 text-sm transition disabled:opacity-50"
                              style={{
                                color: "var(--spark-lime)",
                                borderTop:
                                  matches.length > 0
                                    ? "1px solid var(--spark-border)"
                                    : undefined,
                              }}
                              onMouseEnter={(e) => {
                                (e.currentTarget as HTMLButtonElement).style.background =
                                  "rgba(var(--spark-accent-rgb),0.08)";
                              }}
                              onMouseLeave={(e) => {
                                (e.currentTarget as HTMLButtonElement).style.background =
                                  "transparent";
                              }}
                            >
                              {isCreatingDistributor
                                ? `Adding "${q}"…`
                                : `+ Add distributor: "${q}"`}
                            </button>
                          )}
                        </div>
                      )}
                  </>
                );
              })()}
            </div>
          </div>

          {/* Store Number — required when activation type is Retail
              Sampling so the BA knows which specific store to walk
              into. Submitted via notes (prepended) until a typed
              column ships on the Request model. */}
          {isRetailSampling && (
            <div>
              <label htmlFor="request-store-number" className="label-mini block mb-1.5">
                Store number
              </label>
              <input
                id="request-store-number"
                style={inputStyle}
                value={storeNumber}
                onChange={(e) => setStoreNumber(e.target.value)}
                placeholder="e.g. 1247"
                inputMode="numeric"
              />
              <p
                className="text-xs mt-1"
                style={{ color: "var(--spark-text-meta)" }}
              >
                Optional. Helps the BA find the right location.
              </p>
            </div>
          )}

          {/* Recurring shift series generator (optional) */}
          {!multiDateEvent && (
            <div
              className="rounded-xl p-4 space-y-3"
              style={{
                background: "var(--spark-surface-2)",
                border: "1px solid var(--spark-border)",
              }}
            >
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div>
                  <label className="label-mini block">
                    Repeat this activation
                  </label>
                  <p
                    className="text-xs mt-0.5 m-0"
                    style={{ color: "var(--spark-text-meta)" }}
                  >
                    Optional. Schedule a weekly or biweekly series at this
                    venue with DST-safe times.
                  </p>
                </div>
              </div>
              <div
                className="grid grid-cols-3 gap-1 p-1 rounded-xl"
                role="radiogroup"
                aria-label="Repeat cadence"
                style={{
                  background: "var(--spark-surface)",
                  border: "1px solid var(--spark-border)",
                }}
              >
                {(
                  [
                    { id: "once", label: "One-time" },
                    { id: "weekly", label: "Repeat weekly" },
                    { id: "biweekly", label: "Repeat every 2 weeks" },
                  ] as const
                ).map((opt) => {
                  const active = repeatCadence === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => {
                        setRepeatCadence(opt.id);
                        if (opt.id !== "once" && extraDates.length > 0) {
                          setExtraDates([]);
                        }
                      }}
                      className="rounded-lg px-2.5 py-2 text-xs font-semibold transition cursor-pointer text-center"
                      style={{
                        background: active
                          ? "var(--spark-ok-bg)"
                          : "transparent",
                        color: active
                          ? "var(--spark-ok-ink)"
                          : "var(--spark-text-secondary)",
                        border: active
                          ? "1px solid var(--spark-ok-border)"
                          : "1px solid transparent",
                      }}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>

              {isRecurringSeries ? (
                <div className="space-y-2.5 pt-1">
                  <div className="flex items-center justify-between gap-3 flex-wrap">
                    <label
                      htmlFor="spark-recurring-occurrences"
                      className="text-xs font-semibold"
                      style={{ color: "var(--spark-text)" }}
                    >
                      Occurrences (total visits)
                    </label>
                    <select
                      id="spark-recurring-occurrences"
                      value={repeatOccurrences}
                      onChange={(e) =>
                        setRepeatOccurrences(Number(e.target.value))
                      }
                      className="rounded-lg px-3 py-1.5 text-xs font-semibold tab-num"
                      style={{
                        background: "var(--spark-surface)",
                        border: "1px solid var(--spark-border)",
                        color: "var(--spark-text)",
                        outline: "none",
                      }}
                    >
                      {Array.from(
                        {
                          length:
                            MAX_RECURRING_OCCURRENCES -
                            MIN_RECURRING_OCCURRENCES +
                            1,
                        },
                        (_, idx) => MIN_RECURRING_OCCURRENCES + idx,
                      ).map((n) => (
                        <option key={n} value={n}>
                          {n} visits
                        </option>
                      ))}
                    </select>
                  </div>
                  <div
                    className="rounded-lg px-3 py-2 text-xs font-medium tab-num"
                    data-testid="recurring-date-preview"
                    style={{
                      background: recurringPreview
                        ? "var(--spark-ok-bg)"
                        : "var(--spark-surface)",
                      border: `1px solid ${
                        recurringPreview
                          ? "var(--spark-ok-border)"
                          : "var(--spark-border)"
                      }`,
                      color: recurringPreview
                        ? "var(--spark-ok-ink)"
                        : "var(--spark-text-meta)",
                    }}
                  >
                    {recurringPreview ||
                      "Pick a visit date above to preview the series."}
                  </div>
                </div>
              ) : null}
            </div>
          )}

          {/* Bulk dates — other tenants share one start/end. The three
              brand-group Event Activation forms use per-row times above. */}
          {legacyBulkDates && !isRecurringSeries && extraDates.length > 0 && (
            <div
              className="rounded-xl p-3 space-y-2"
              style={{
                background: "rgba(var(--spark-accent-rgb),0.06)",
                border: "1px solid rgba(var(--spark-accent-rgb),0.25)",
              }}
            >
              <p
                className="mono text-xs"
                style={{
                  letterSpacing: "0.18em",
                  color: "var(--spark-lime)",
                }}
              >
                + {extraDates.length} ADDITIONAL VISIT{extraDates.length === 1 ? "" : "S"}
              </p>
              {extraDates.map((d, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <input
                    style={inputStyle}
                    type="date"
                    value={d}
                    onChange={(e) =>
                      setExtraDates((prev) =>
                        prev.map((x, i) => (i === idx ? e.target.value : x)),
                      )
                    }
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setExtraDates((prev) => prev.filter((_, i) => i !== idx))
                    }
                    aria-label={`Remove additional visit ${idx + 1}`}
                    title="Remove visit date"
                    className="spark-btn-ghost shrink-0 w-9 h-9 !p-0 rounded-full grid place-items-center text-sm cursor-pointer"
                    style={{
                      color: "var(--spark-flag-ink, var(--spark-orange))",
                    }}
                  >
                    ×
                  </button>
                </div>
              ))}
              <p
                className="mono text-xs"
                style={{
                  letterSpacing: "0.14em",
                  color: "var(--spark-text-meta)",
                }}
              >
                Each becomes its own request (same venue · same staffing).
              </p>
            </div>
          )}
          {legacyBulkDates && (
          <div className="flex items-center justify-between gap-3 flex-wrap">
            {!isRecurringSeries ? (
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => setExtraDates((d) => [...d, ""])}
                className="spark-btn-ghost rounded-full !px-3.5 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                style={{ minHeight: 36 }}
              >
                + Another visit at this venue
              </button>
              {date && (
                <button
                  type="button"
                  onClick={() => {
                    setExtraDates((prev) => [
                      ...prev,
                      ...generateWeeklyRepeatDates(date, prev, 3),
                    ]);
                  }}
                  className="spark-btn-ghost rounded-full !px-3.5 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                  style={{ minHeight: 36 }}
                >
                  + Repeat weekly ×3
                </button>
              )}
            </div>
            ) : (
              <div />
            )}
            {/* BA count selector */}
            <div className="flex items-center gap-2">
              <span className="label-mini">BAs</span>
              <div
                className="inline-flex items-center rounded-full"
                style={{
                  background: "var(--spark-bg)",
                  border: "1px solid var(--spark-border)",
                }}
              >
                <button
                  type="button"
                  aria-label="Fewer ambassadors"
                  onClick={() => setBaCount((n) => Math.max(1, n - 1))}
                  className="w-9 h-9 grid place-items-center"
                  style={{
                    color: "var(--spark-text)",
                  }}
                >
                  −
                </button>
                <span
                  className="tab-num px-3 text-base font-semibold"
                  style={{ minWidth: 28, textAlign: "center" }}
                >
                  {baCount}
                </span>
                <button
                  type="button"
                  aria-label="More ambassadors"
                  onClick={() => setBaCount((n) => Math.min(20, n + 1))}
                  className="w-9 h-9 grid place-items-center"
                  style={{
                    color: "var(--spark-lime)",
                  }}
                >
                  +
                </button>
              </div>
            </div>
          </div>
          )}

          {/* Address / start-end time / time zone / RMM routing used
              to live here as their own visible section. Removed — those
              fields are now sensibly defaulted and only surface on the
              Edit Request page when a power user wants to tweak them.

                - Address: auto-fills when Venue is picked from a
                  Google Places suggestion (handled in the Venue input
                  via onResolved). Empty otherwise — backend tolerates
                  null.
                - Start/end time: shown inline (TimeSlotSelect),
                  default 12:00 PM – 4:00 PM.
                - Time zone: shown inline; auto-set from the Google
                  Places address (matchTimezoneOption) or picked in the
                  Time Zone select. No more silent backend guess.
                - Routing: empty string means "first available RMM" —
                  the Inbox shows which one accepted.

              Keeps Express Mode at 5–6 fields. The values are still
              wired into the mutation input (see distributorId / startTime
              / endTime / timezoneId / rmmId in the submit handler). */}
        </div>

        {/* Products picker */}
        {products.length > 0 && (() => {
          const q = productQuery.trim().toLowerCase();
          const visibleProducts = q
            ? products.filter((p) => (p.name ?? "").toLowerCase().includes(q))
            : products;
          return (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2 flex-wrap">
                <label className="label-mini">
                  Products to sample · {selectedProducts.size} selected
                </label>
                {prefilledSkuCount > 0 ? (
                  <span
                    data-testid="request-create-skus-prefill-pill"
                    className="chip chip-lime tab-num"
                  >
                    {`Prefilled ${prefilledSkuCount} ${prefilledSkuCount === 1 ? "SKU" : "SKUs"} from recap`}
                  </span>
                ) : null}
              </div>
              {selectedProducts.size > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedProducts(new Set());
                    setPrefilledSkuCount(0);
                  }}
                  className="mono text-xs transition cursor-pointer"
                  style={{
                    letterSpacing: "0.14em",
                    color: "var(--spark-text-meta)",
                  }}
                >
                  × CLEAR
                </button>
              )}
            </div>
            {products.length > 8 ? (
              <input
                type="search"
                value={productQuery}
                onChange={(e) => setProductQuery(e.target.value)}
                placeholder="Filter SKUs by name…"
                aria-label="Filter products"
                style={inputStyle}
              />
            ) : null}
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
              {visibleProducts.map((p) => {
                const on = selectedProducts.has(String(p.id));
                return (
                  <button
                    key={p.id}
                    type="button"
                    aria-pressed={on}
                    onClick={() =>
                      setSelectedProducts((prev) => {
                        const next = new Set(prev);
                        const id = String(p.id);
                        if (next.has(id)) next.delete(id);
                        else next.add(id);
                        return next;
                      })
                    }
                    className="rounded-xl overflow-hidden text-left flex flex-col transition cursor-pointer"
                    style={{
                      background: on
                        ? "rgba(var(--spark-ink-rgb),0.05)"
                        : "var(--spark-surface)",
                      border: on
                        ? "2px solid var(--spark-lime)"
                        : "1px solid var(--spark-border)",
                      boxShadow: "none",
                    }}
                    title={p.name}
                  >
                    <div
                      className="aspect-[4/3] w-full relative overflow-hidden"
                      style={{
                        background: "var(--spark-surface-2, rgba(var(--spark-ink-rgb),0.025))",
                      }}
                    >
                      {p.image ? (
                        <img
                          src={p.image}
                          alt={p.name}
                          loading="lazy"
                          className="absolute inset-0 w-full h-full object-contain p-2"
                          onError={(e) => {
                            (e.currentTarget as HTMLImageElement).style.display =
                              "none";
                          }}
                        />
                      ) : (
                        <div className="absolute inset-0 grid place-items-center px-2">
                          <span
                            className="mono text-xs text-center"
                            style={{
                              letterSpacing: "0.12em",
                              color: "var(--spark-text-meta)",
                            }}
                          >
                            NO IMAGE
                          </span>
                        </div>
                      )}
                      {on && (
                        <span
                          className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full grid place-items-center font-bold"
                          style={{
                            background: "var(--spark-lime)",
                            color: "var(--spark-on-accent)",
                            fontSize: 12,
                          }}
                        >
                          ✓
                        </span>
                      )}
                    </div>
                    <div className="px-2.5 py-2 flex-1">
                      <span
                        className="block text-xs font-medium leading-snug line-clamp-2"
                        style={{ color: "var(--spark-text)" }}
                      >
                        {p.name}
                      </span>
                    </div>
                  </button>
                );
              })}
              {visibleProducts.length === 0 ? (
                <p
                  className="col-span-full text-xs py-3"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  No SKUs match “{productQuery.trim()}”.
                </p>
              ) : null}
            </div>
          </div>
          );
        })()}

        {coBrandSiblings.length > 0 && (
          <div id="request-field-cobrand">
            <label className="label-mini block mb-1.5">Multi-brand activation? *</label>
            <CoBrandPicker
              hostName={publicTenant?.name ?? "this brand"}
              siblings={coBrandSiblings}
              enabled={multiBrand}
              onEnabledChange={(next) => {
                setMultiBrand(next);
                if (!next) setCoBrandSelection({});
              }}
              selection={coBrandSelection}
              onSelectionChange={setCoBrandSelection}
            />
          </div>
        )}

        {showTorchNonActiveFields && (
          <div id="request-field-torch-nonactive" className="space-y-4">
            <div>
              <label htmlFor="request-non-active-product" className="label-mini block mb-1.5">
                Is Non-Active Product Required? *
              </label>
              <select
                id="request-non-active-product"
                style={inputStyle}
                value={nonActiveProductRequired}
                onChange={(e) => setNonActiveProductRequired(e.target.value)}
                required
              >
                <option value="">Select Yes or No</option>
                <option value="yes">Yes</option>
                <option value="no">No</option>
              </select>
            </div>
            <div>
              <label htmlFor="request-cases" className="label-mini block mb-1.5">
                How many cases to be shipped?
              </label>
              <input
                id="request-cases"
                style={inputStyle}
                type="number"
                min={0}
                step={1}
                inputMode="numeric"
                value={casesToBeShipped}
                onChange={(e) => setCasesToBeShipped(e.target.value)}
                placeholder="Optional"
              />
            </div>
          </div>
        )}

        <div>
          <label htmlFor="request-notes" className="label-mini block mb-1.5">Notes (optional)</label>
          <textarea
            id="request-notes"
            style={{ ...inputStyle, resize: "vertical", minHeight: 100 }}
            rows={4}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Anything the captain should know. Sampling cadence, store contact, special asks."
          />
        </div>

      </div>

      {/* Desktop sticky Live Activation Summary rail */}
      <aside
        aria-label="Live activation summary"
        className="hidden lg:block sticky top-6 spark-card p-5 space-y-4"
      >
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-semibold" style={{ color: "var(--spark-text)" }}>
            Live activation summary
          </p>
          <span
            className={`chip ${canSubmit ? "chip-lime" : "chip-muted"}`}
          >
            {canSubmit ? "● Ready" : "Draft"}
          </span>
        </div>

        <div className="space-y-3 text-xs" style={{ borderTop: "1px solid var(--spark-hairline, var(--spark-border))", paddingTop: "0.75rem" }}>
          <div>
            <p style={{ color: "var(--spark-text-meta)" }}>Venue & address</p>
            <p className="text-sm font-medium mt-0.5 truncate" style={{ color: "var(--spark-text)" }}>
              {venue.trim() || "No venue selected"}
            </p>
            {address.trim() ? (
              <p className="mt-0.5 leading-snug" style={{ color: "var(--spark-text-secondary)" }}>
                {address.trim()}
              </p>
            ) : null}
            <p
              className="mt-1 font-medium"
              style={{
                color: /\b\d{5}\b/.test(address)
                  ? "var(--spark-ok-ink)"
                  : "var(--spark-text-meta)",
              }}
            >
              {/\b\d{5}\b/.test(address)
                ? "✓ Territory ZIP verified"
                : "Add full street + 5-digit ZIP"}
            </p>
          </div>

          <div style={{ borderTop: "1px solid var(--spark-hairline, var(--spark-border))", paddingTop: "0.75rem" }}>
            <p style={{ color: "var(--spark-text-meta)" }}>Schedule & timezone</p>
            <p className="text-sm font-medium mt-0.5 tab-num" style={{ color: "var(--spark-text)" }}>
              {multiDateEvent
                ? listedVisits > 0
                  ? `${listedVisits} event ${listedVisits === 1 ? "slot" : "slots"}`
                  : "Pick event dates"
                : date
                  ? listedVisits > 1
                    ? `${date} + ${listedVisits - 1} more`
                    : date
                  : "Pick visit date"}
            </p>
            <p className="mt-0.5 tab-num" style={{ color: "var(--spark-text-secondary)" }}>
              {!multiDateEvent ? `${startTime || "12:00"} – ${endTime || "16:00"} · ` : ""}
              {timezoneOptions.find((tz) => String(tz.id) === displayTimezoneId)?.name ||
                "Timezone auto-fills from address"}
            </p>
          </div>

          <div style={{ borderTop: "1px solid var(--spark-hairline, var(--spark-border))", paddingTop: "0.75rem" }}>
            <p style={{ color: "var(--spark-text-meta)" }}>Format & staffing</p>
            <p className="text-sm font-medium mt-0.5" style={{ color: "var(--spark-text)" }}>
              {(selectedRequestTypeName || "").toLowerCase() === "on-premise"
                ? "On-Premise Sampling"
                : selectedRequestTypeName || "Select activation type"}
            </p>
            <p className="mt-0.5 tab-num" style={{ color: "var(--spark-text-secondary)" }}>
              {baCount} {baCount === 1 ? "Ambassador" : "Ambassadors"}
              {" · "}
              {schedulingStatus === "already_scheduled"
                ? "Booked with account"
                : schedulingStatus === "needs_scheduling"
                  ? "Ignite books visit"
                  : "Pick booking status"}
            </p>
          </div>

          {products.length > 0 ? (
            <div style={{ borderTop: "1px solid var(--spark-hairline, var(--spark-border))", paddingTop: "0.75rem" }}>
              <p className="tab-num" style={{ color: "var(--spark-text-meta)" }}>
                SKUs ({selectedProducts.size} selected)
              </p>
              {selectedProducts.size > 0 ? (
                <div className="mt-1.5 flex flex-wrap gap-1">
                  {products
                    .filter((p) => selectedProducts.has(String(p.id)))
                    .slice(0, 5)
                    .map((p) => (
                      <span key={p.id} className="chip chip-muted">
                        {p.name}
                      </span>
                    ))}
                  {selectedProducts.size > 5 ? (
                    <span className="chip chip-muted tab-num">
                      +{selectedProducts.size - 5}
                    </span>
                  ) : null}
                </div>
              ) : (
                <p className="mt-0.5" style={{ color: "var(--spark-text-meta)" }}>
                  Optional. Select featured SKUs.
                </p>
              )}
            </div>
          ) : null}

          {venueContextActive &&
          tenantId &&
          (venue.trim() || address.trim() || qpState) ? (
            <DoorAndStockContextCard
              tenantId={tenantId}
              venue={venue}
              address={address}
              stateCode={qpState}
              selectedProductIds={selectedProducts}
              selectedProductNames={selectedProductNames}
              active={venueContextActive}
            />
          ) : null}
        </div>
      </aside>
      </div>
      ) : null}

      {/* Sticky submit & mobile (< lg) live booking summary bar */}
      {entryMode === "single" ? (
      <div
        role="region"
        aria-label="Booking summary and submit"
        className="fixed left-0 right-0 bottom-14 md:bottom-0 z-40 mb-[env(safe-area-inset-bottom,0px)] md:mb-0 md:pb-[env(safe-area-inset-bottom,0px)]"
        style={{
          background: "color-mix(in srgb, var(--spark-bg) 94%, transparent)",
          backdropFilter: "blur(12px)",
          borderTop: "1px solid var(--spark-border)",
        }}
      >
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-3 flex items-center justify-between gap-3">
          <div className="min-w-0 flex-1 flex items-center gap-4">
            <button
              type="button"
              onClick={() => navigate("/requests/create-detailed")}
              className="hidden lg:inline-block text-xs font-medium transition underline underline-offset-2 shrink-0 cursor-pointer"
              style={{ color: "var(--spark-text-meta)" }}
            >
              Detailed form →
            </button>
            <div className="min-w-0 flex-1">
              <p
                className="lg:hidden text-xs font-semibold truncate"
                style={{ color: "var(--spark-text)" }}
              >
                {venue.trim() || "No venue selected"}
                {" · "}
                <span className="tab-num font-normal" style={{ color: "var(--spark-text-secondary)" }}>
                  {multiDateEvent
                    ? listedVisits > 0
                      ? `${listedVisits} ${listedVisits === 1 ? "slot" : "slots"}`
                      : "Pick dates"
                    : date
                      ? `${date}${startTime && endTime ? ` ${startTime}–${endTime}` : ""}${listedVisits > 1 ? ` +${listedVisits - 1}` : ""}`
                      : "Pick date"}
                </span>
              </p>
              <div
                className="text-xs tab-num truncate"
                style={{ color: "var(--spark-text-meta)" }}
              >
                {listedVisits > 1 ? `${listedVisits} visits · ` : ""}
                {`${selectedProducts.size} ${selectedProducts.size === 1 ? "SKU" : "SKUs"}`}
                {showBaCount ? ` · ${baCount} BAs` : ""}
                {missingFields.length > 0 ? (
                  <button
                    type="button"
                    onClick={() => {
                      setValidationAttempted(true);
                      focusFieldById(missingFields[0].id);
                    }}
                    className="inline ml-1 font-medium underline underline-offset-2 cursor-pointer bg-transparent border-0 p-0"
                    style={{ color: "var(--spark-orange, #ef5a2a)" }}
                  >
                    {`· Needs ${submitBlocker ?? missingFields[0].label.toLowerCase()}`}
                  </button>
                ) : null}
              </div>
            </div>
          </div>
          <button
            type="submit"
            disabled={isSubmittingForm}
            aria-disabled={!canSubmit || isSubmittingForm}
            className="px-4 sm:px-5 py-2.5 rounded-lg text-sm font-semibold transition shrink-0 cursor-pointer"
            style={{
              background: "var(--spark-lime)",
              color: "var(--spark-on-accent)",
              boxShadow: "none",
              opacity: !canSubmit ? 0.65 : 1,
            }}
          >
            {isCreatingSeries
              ? "Creating series…"
              : isCommitting || submitProgress
                ? submitProgress && submitProgress.total > 1
                  ? `Submitting ${submitProgress.current}/${submitProgress.total}…`
                  : "Submitting…"
                : isClient
                  ? listedVisits > 1
                    ? `Submit ${listedVisits} requests →`
                    : "Submit request →"
                  : listedVisits > 1
                    ? `Create ${listedVisits} requests →`
                    : "Create request →"}
          </button>
        </div>
      </div>
      ) : null}
    </form>
  );
};

const LOADING_FORM_FALLBACK = (
  <div
    className="max-w-5xl mx-auto space-y-6"
    aria-busy="true"
    aria-label="Loading activation form"
  >
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div className="space-y-2.5 flex-1 min-w-[220px]">
        <div className="spark-skeleton skeleton-block h-3 w-36 rounded-md" />
        <div className="spark-skeleton skeleton-block h-9 w-72 max-w-full rounded-lg" />
        <div className="spark-skeleton skeleton-block h-4 w-96 max-w-full rounded-md" />
      </div>
      <div className="spark-skeleton skeleton-block h-10 w-64 rounded-full" />
    </div>
    <div className="spark-skeleton skeleton-block h-11 w-full rounded-lg" />
    <div className="grid lg:grid-cols-[minmax(0,1fr)_300px] gap-6 items-start">
      <div className="spark-card p-6 lg:p-8 space-y-6">
        <div className="space-y-2">
          <div className="spark-skeleton skeleton-block h-3 w-20 rounded-md" />
          <div className="spark-skeleton skeleton-block h-11 w-full rounded-xl" />
        </div>
        <div className="space-y-2">
          <div className="spark-skeleton skeleton-block h-3 w-24 rounded-md" />
          <div className="spark-skeleton skeleton-block h-11 w-full rounded-xl" />
        </div>
        <div className="grid sm:grid-cols-2 gap-4">
          <div className="space-y-2">
            <div className="spark-skeleton skeleton-block h-3 w-16 rounded-md" />
            <div className="spark-skeleton skeleton-block h-11 w-full rounded-xl" />
          </div>
          <div className="space-y-2">
            <div className="spark-skeleton skeleton-block h-3 w-24 rounded-md" />
            <div className="spark-skeleton skeleton-block h-11 w-full rounded-xl" />
          </div>
        </div>
        <div className="grid sm:grid-cols-2 gap-4">
          <div className="space-y-2">
            <div className="spark-skeleton skeleton-block h-3 w-28 rounded-md" />
            <div className="spark-skeleton skeleton-block h-11 w-full rounded-xl" />
          </div>
          <div className="space-y-2">
            <div className="spark-skeleton skeleton-block h-3 w-24 rounded-md" />
            <div className="spark-skeleton skeleton-block h-11 w-full rounded-xl" />
          </div>
        </div>
        <div className="space-y-2.5">
          <div className="spark-skeleton skeleton-block h-3 w-40 rounded-md" />
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="spark-skeleton skeleton-block h-28 rounded-xl" />
            ))}
          </div>
        </div>
        <div className="space-y-2">
          <div className="spark-skeleton skeleton-block h-3 w-24 rounded-md" />
          <div className="spark-skeleton skeleton-block h-24 w-full rounded-xl" />
        </div>
      </div>
      <aside
        aria-hidden="true"
        className="hidden lg:block spark-card p-5 space-y-4"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="spark-skeleton skeleton-block h-4 w-36 rounded-md" />
          <div className="spark-skeleton skeleton-block h-5 w-14 rounded-full" />
        </div>
        {[0, 1, 2, 3].map((idx) => (
          <div
            key={idx}
            className="space-y-2 pt-3"
            style={{
              borderTop: "1px solid var(--spark-hairline, var(--spark-border))",
            }}
          >
            <div className="spark-skeleton skeleton-block h-3 w-24 rounded-md" />
            <div className="spark-skeleton skeleton-block h-4 w-44 rounded-md" />
            <div className="spark-skeleton skeleton-block h-3 w-36 rounded-md" />
          </div>
        ))}
      </aside>
    </div>
  </div>
);

const SparkRequestPreloader: React.FC = () => {
  const tenantId = useAuthStore((s) => s.tenantId) ?? "";
  const [requestTypesRef, loadRequestTypes] =
    useQueryLoader<RequestTypesQueryType>(RequestTypesQuery);
  const [timezonesRef, loadTimezones] =
    useQueryLoader<TimezonesQueryType>(TimezonesQuery);
  const [rmmRef, loadRmm] = useQueryLoader<RmmClientsQueryType>(RmmClientsQuery);
  const [productsRef, loadProducts] =
    useQueryLoader<ProductsQueryType>(ProductsQuery);
  const [distributorsRef, loadDistributors] =
    useQueryLoader<DistributorsQueryType>(DistributorsQuery);

  useEffect(() => {
    loadRequestTypes(
      { filters: { tenantId } },
      { fetchPolicy: "store-or-network" },
    );
    loadTimezones({}, { fetchPolicy: "store-or-network" });
    loadRmm({ tenantId }, { fetchPolicy: "store-or-network" });
    loadProducts(
      { first: 60, filters: { tenantId } },
      { fetchPolicy: "store-or-network" },
    );
    loadDistributors(
      { filters: { tenantId }, first: 50 },
      { fetchPolicy: "store-or-network" },
    );
  }, [
    tenantId,
    loadRequestTypes,
    loadTimezones,
    loadRmm,
    loadProducts,
    loadDistributors,
  ]);

  if (
    !requestTypesRef ||
    !timezonesRef ||
    !rmmRef ||
    !productsRef ||
    !distributorsRef
  ) {
    return LOADING_FORM_FALLBACK;
  }

  return (
    <SparkRequestInner
      requestTypesRef={requestTypesRef}
      timezonesRef={timezonesRef}
      rmmRef={rmmRef}
      productsRef={productsRef}
      distributorsRef={distributorsRef}
    />
  );
};

export default function SparkRequestCreate() {
  return (
    <Layout>
      <Suspense fallback={LOADING_FORM_FALLBACK}>
        <SparkRequestPreloader />
      </Suspense>
    </Layout>
  );
}
