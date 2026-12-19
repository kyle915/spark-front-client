import { useContext, useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import { useParams, useSearchParams } from "react-router";
import SparkFormLayout from "./layout/FormLayout";
import SparkOverlay from "@/shared/SparkOverlay";
import { SparkIllustration } from "@/shared/SparkIllustration";
import { channelIllustrationForActivationType } from "@/plans/planChannels";
import { PublicFormTenantContext } from "./layout/publicFormTenantContext";
import {
  usePublicProducts,
  usePublicProductTypes,
  usePublicRequestTypes,
  usePublicTimeZones,
  usePublicDistributors,
} from "./hooks";
import { useCreateRequest } from "./hooks/useCreateRequest";
import {
  usePublicRetailerMix,
  usePublicStoreAccountSearch,
} from "./hooks/usePublicRetailer";
import { retailerOptionLabel } from "@/utils/retailerOptionLabel";
import SharedTimeSlotSelect from "@/components/inputs/TimeSlotSelect";
import CoBrandPicker from "./components/CoBrandPicker";
import {
  coBrandBlocker,
  coBrandsPayload,
  type CoBrandSelection,
} from "./components/coBrandPayload";
import type { CreateRequestInput } from "./types/CreateRequestByUrl";
import GooglePlacesInput from "@/components/inputs/GooglePlacesInput";
import {
  matchTimezoneOption,
  resolveAddressPlace,
} from "@/components/inputs/googlePlacesHelpers";
import { buildRequestDateTimes } from "./utils/buildPayload";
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
} from "./torchRequestForm";
import EventActivationSchedule from "./components/EventActivationSchedule";
import {
  clearPublicFormDraft,
  hasPublicFormDraftContent,
  readPublicFormDraft,
  writePublicFormDraft,
  type PublicFormDraft,
} from "./publicFormDraft";
import {
  showsBaCountSelector,
  showsEventActivationSchedule,
  showsLegacyBulkDates,
  visitSlotIssues,
  visitSlotsAfterPartialSuccess,
  visitSlotsForSubmit,
  type VisitSlot,
} from "./eventActivationSchedule";
import {
  computeRecurringSeriesDates,
  formatRecurringDatePreview,
  type ActiveRecurringCadence,
} from "@/requests/recurringSeriesHelpers";

export function ExpressConfirmationChannelSpot({
  requestTypeName,
  casesToBeShipped,
}: {
  requestTypeName?: string | null;
  casesToBeShipped?: string | null;
}) {
  return (
    <SparkIllustration
      kind={channelIllustrationForActivationType(requestTypeName, casesToBeShipped)}
      size="xs"
      className="shrink-0"
    />
  );
}

const EXPRESS_CONTACT_STORAGE_KEY = "@spark.expressContact.v1";
const EXPRESS_REPEAT_COUNTS = [2, 3, 4, 6] as const;

type ExpressRepeatCadence = "none" | ActiveRecurringCadence;
type ExpressRepeatCount = (typeof EXPRESS_REPEAT_COUNTS)[number];

interface RememberedExpressContact {
  name?: string;
  email?: string;
  phone?: string;
  distributorId?: string;
  distributorName?: string;
}

interface SubmittedSetupSnapshot {
  venue: string;
  address: string;
  latitude: number | null;
  longitude: number | null;
  storeQ: string;
  pickedStore: { id: string; address: string } | null;
  storeContact: string;
  storeManagerName: string;
  storeManagerPhone: string;
  timezoneId: string;
  requestTypeId: string;
  productIds: string[];
  productNameById: Record<string, string>;
  selectedProductTypeId: string | null;
  baCount: number;
  startTime: string;
  endTime: string;
  notes: string;
  schedulingStatus: string;
  multiBrand: boolean | null;
  coBrandSelection: CoBrandSelection;
  nonActiveProductRequired: string;
  casesToBeShipped: string;
  accountSpendAmount: string;
  eventAssetsNeeded: string;
  loadInTime: string;
  onsitePoc: string;
  additionalTeamDetails: string;
  requestorName: string;
  requestorEmail: string;
  requestorPhone: string;
  distributorQ: string;
  distributorId: string;
  distributorName: string;
}

const EXPRESS_CONTACT_TTL_MS = 14 * 24 * 60 * 60 * 1000;

function readRememberedExpressContact(): RememberedExpressContact | null {
  try {
    if (typeof window === "undefined" || !window.localStorage) return null;
    const raw = window.localStorage.getItem(EXPRESS_CONTACT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return null;
    }
    if (
      typeof parsed.savedAt === "number" &&
      Number.isFinite(parsed.savedAt) &&
      Date.now() - parsed.savedAt > EXPRESS_CONTACT_TTL_MS
    ) {
      window.localStorage.removeItem(EXPRESS_CONTACT_STORAGE_KEY);
      return null;
    }
    const contact: RememberedExpressContact = {
      name: typeof parsed.name === "string" ? parsed.name.trim() : "",
      email: typeof parsed.email === "string" ? parsed.email.trim() : "",
      phone: typeof parsed.phone === "string" ? parsed.phone.trim() : "",
      distributorId:
        typeof parsed.distributorId === "string"
          ? parsed.distributorId.trim()
          : "",
      distributorName:
        typeof parsed.distributorName === "string"
          ? parsed.distributorName.trim()
          : "",
    };
    const hasAny = Boolean(
      contact.name ||
        contact.email ||
        contact.phone ||
        contact.distributorId ||
        contact.distributorName,
    );
    return hasAny ? contact : null;
  } catch {
    return null;
  }
}

function writeRememberedExpressContact(contact: RememberedExpressContact): void {
  try {
    if (typeof window === "undefined" || !window.localStorage) return;
    window.localStorage.setItem(
      EXPRESS_CONTACT_STORAGE_KEY,
      JSON.stringify({
        name: (contact.name ?? "").trim(),
        email: (contact.email ?? "").trim(),
        phone: (contact.phone ?? "").trim(),
        distributorId: (contact.distributorId ?? "").trim(),
        distributorName: (contact.distributorName ?? "").trim(),
        savedAt: Date.now(),
      }),
    );
  } catch {
    /* ignore storage quota / private mode */
  }
}

function clearRememberedExpressContact(): void {
  try {
    if (typeof window === "undefined" || !window.localStorage) return;
    window.localStorage.removeItem(EXPRESS_CONTACT_STORAGE_KEY);
  } catch {
    /* ignore private mode */
  }
}

function buildExpressRepeatExtraDates(
  primaryDate: string,
  cadence: ActiveRecurringCadence,
  count: ExpressRepeatCount,
): string[] {
  const anchor = primaryDate.trim();
  if (!anchor) return [];
  const generated = computeRecurringSeriesDates(anchor, cadence, count);
  if (generated.length <= 1) return [];
  const seen = new Set<string>([anchor]);
  const extras: string[] = [];
  for (const d of generated.slice(1)) {
    const trimmed = d.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    extras.push(trimmed);
  }
  return extras;
}

/**
 * Spark v2 — public Express request form.
 *
 * Mobile-first, single-screen mirror of the internal `/requests/create`
 * Express form. Supports product image picker, multi-date bulk submit,
 * BA count selector, and deep-link prefill of venue/address. Auth-gated
 * bits (RMM/internal notes) are stripped — clients submitting via the
 * public link only see what's relevant to them.
 */
// Per-tenant page titles. The default is "<Brand> BA Request Form"; a brand
// whose form covers something more specific gets its exact wording here rather
// than changing the heading for every other client's live public form.
const FORM_TITLE_OVERRIDES: Record<string, string> = {
  "keee-torch-thc": "TORCH THC Retail Sampling + BA Request Form",
};

function ExpressFormBody() {
  const { tenantSlug } = useParams();
  const slug = tenantSlug ?? "";
  const [searchParams] = useSearchParams();
  // Real brand name from tenantPublic — never parse the URL slug. A 4-char
  // slug token ("girl" in girl-beer, "keee" in keee-torch-thc) is not a
  // brand name, and stripping it left Girl Beer titled "Beer".
  const tenant = useContext(PublicFormTenantContext);
  const brandName = tenant?.name?.trim() || "Brand";
  const isTorch = isTorchRequestForm(slug);

  const [selectedProductTypeId, setSelectedProductTypeId] = useState<string | null>(null);
  const { products, loading: productsLoading, hasMore, loadMore } = usePublicProducts(
    slug,
    selectedProductTypeId,
  );
  const { productTypes } = usePublicProductTypes(slug);
  const { requestTypes } = usePublicRequestTypes(slug);
  const { timeZones } = usePublicTimeZones();
  const { distributors } = usePublicDistributors(slug);
  const { submit, loading: submitting } = useCreateRequest({ slug });

  // Form state
  const [venue, setVenue] = useState(searchParams.get("venue") ?? "");
  const [address, setAddress] = useState(searchParams.get("address") ?? "");
  // Real lat/lng captured when the requestor picks a Google place for the
  // venue or address. Null until a place resolves — we never fabricate a
  // coordinate. Mirrors the wizard form's `latitude`/`longitude` form
  // values (set by FormAddressSearch.onSelect in Step1Basic), which
  // `buildPayload` turns into `coordinates`. Without this the Event lands
  // at [0,0] and the "new gig nearby" distance push fails its haversine
  // gate.
  const [latitude, setLatitude] = useState<number | null>(null);
  const [longitude, setLongitude] = useState<number | null>(null);
  // Brand's saved store accounts (preloaded roster). Picking one fills the
  // venue + address and links the request to that account for as long as
  // the address is left as-is; any other venue is still typed below.
  const storeMix = usePublicRetailerMix(slug);
  const hasStoreAccounts = (storeMix?.regional ?? 0) > 0;
  const [storeQ, setStoreQ] = useState("");
  const [pickedStore, setPickedStore] = useState<{
    id: string;
    address: string;
  } | null>(null);
  const pickedStoreRef = useRef<string | null>(null);
  const { matches: storeMatches, searching: storeSearching } = usePublicStoreAccountSearch(
    slug,
    storeQ,
    hasStoreAccounts && !pickedStore,
  );
  const retailerId =
    pickedStore && address.trim() === pickedStore.address.trim() ? pickedStore.id : "";
  const [date, setDate] = useState("");
  const [extraDates, setExtraDates] = useState<string[]>([]);
  const [repeatCadence, setRepeatCadence] = useState<ExpressRepeatCadence>("none");
  const [repeatCount, setRepeatCount] = useState<ExpressRepeatCount>(4);
  const [visitSlots, setVisitSlots] = useState<VisitSlot[]>([
    { date: "", startTime: "12:00", endTime: "16:00" },
  ]);
  const [startTime, setStartTime] = useState("12:00");
  const [endTime, setEndTime] = useState("16:00");
  const [timezoneId, setTimezoneId] = useState("");
  const [requestTypeId, setRequestTypeId] = useState("");
  const [productIds, setProductIds] = useState<string[]>([]);
  const [brokenProductImages, setBrokenProductImages] = useState<string[]>([]);
  const coBrandSiblings = useMemo(
    () => (tenant?.brandGroup?.brands ?? []).filter((b) => !b.isSelf),
    [tenant],
  );
  // null until answered — only asked when this brand has a brand group.
  const [multiBrand, setMultiBrand] = useState<boolean | null>(null);
  const [coBrandSelection, setCoBrandSelection] = useState<CoBrandSelection>({});
  const coBrandMissing =
    coBrandSiblings.length > 0 ? coBrandBlocker(multiBrand, coBrandSelection) : "";

  // Remembered contact & distributor from `@spark.expressContact.v1` — pre-fills
  // only fields not already supplied in the URL query string.
  const initialRememberedContact = useMemo(() => readRememberedExpressContact(), []);
  const urlRequestorName = (
    searchParams.get("name") ||
    searchParams.get("requestorName") ||
    ""
  ).trim();
  const urlRequestorEmail = (
    searchParams.get("email") ||
    searchParams.get("requestorEmail") ||
    ""
  ).trim();
  const urlRequestorPhone = (
    searchParams.get("phone") ||
    searchParams.get("requestorPhone") ||
    ""
  ).trim();
  const urlDistributorName = (
    searchParams.get("distributor") ||
    searchParams.get("distributorName") ||
    ""
  ).trim();
  const urlDistributorId = (searchParams.get("distributorId") || "").trim();

  const [rememberContact, setRememberContact] = useState<boolean>(() =>
    Boolean(initialRememberedContact),
  );
  const [requestorEmail, setRequestorEmail] = useState(
    () => urlRequestorEmail || initialRememberedContact?.email || "",
  );
  const [requestorName, setRequestorName] = useState(
    () => urlRequestorName || initialRememberedContact?.name || "",
  );
  const [requestorPhone, setRequestorPhone] = useState(
    () => urlRequestorPhone || initialRememberedContact?.phone || "",
  );
  const [storeContact, setStoreContact] = useState("");
  const [storeManagerName, setStoreManagerName] = useState("");
  const [storeManagerPhone, setStoreManagerPhone] = useState("");
  const [baCount, setBaCount] = useState(1);
  const [distributorQ, setDistributorQ] = useState(
    () => urlDistributorName || initialRememberedContact?.distributorName || "",
  );
  const [distributorId, setDistributorId] = useState(
    () =>
      urlDistributorId ||
      (!urlDistributorName
        ? (initialRememberedContact?.distributorId ?? "")
        : ""),
  );
  const [distributorName, setDistributorName] = useState(
    () => urlDistributorName || initialRememberedContact?.distributorName || "",
  );
  const rememberMountedRef = useRef(false);
  useEffect(() => {
    if (!rememberMountedRef.current) {
      rememberMountedRef.current = true;
      return;
    }
    if (!rememberContact) {
      clearRememberedExpressContact();
      return;
    }
    writeRememberedExpressContact({
      name: requestorName,
      email: requestorEmail,
      phone: requestorPhone,
      distributorId,
      distributorName: distributorName || distributorQ,
    });
  }, [
    rememberContact,
    requestorName,
    requestorEmail,
    requestorPhone,
    distributorId,
    distributorName,
    distributorQ,
  ]);
  // Filter the public distributor list by typed query (case-insensitive
  // prefix match). Cap to 8 visible suggestions so the field doesn't
  // dominate the form on a long list.
  const distributorMatches = useMemo(() => {
    const q = distributorQ.toLowerCase().trim();
    if (!q || q.length < 2) return [];
    return (distributors ?? [])
      .filter((d): d is NonNullable<typeof d> => !!d?.name)
      .filter((d) => d.name.toLowerCase().includes(q))
      .slice(0, 8);
  }, [distributorQ, distributors]);
  const [notes, setNotes] = useState(searchParams.get("notes") ?? "");
  // Required scheduling choice — whether the visit is already on the
  // account's books or Ignite still needs to book it. Plain metadata,
  // no approval-flow impact. "" until the requestor picks one.
  const [schedulingStatus, setSchedulingStatus] = useState<string>("");
  // Torch-only: "Is Non-Active Product Required?" Yes/No. "" until picked.
  // Shown when any selected SKU is 5MG or 10MG (not both families required).
  const [nonActiveProductRequired, setNonActiveProductRequired] = useState<string>("");
  const [casesToBeShipped, setCasesToBeShipped] = useState("");
  // Names for selected product IDs survive product-type filters / pagination.
  const [productNameById, setProductNameById] = useState<Record<string, string>>({});
  const [productQuery, setProductQuery] = useState("");
  // Torch-only extras gated by the existing Request Type picker.
  const [accountSpendAmount, setAccountSpendAmount] = useState("");
  const [eventAssetsNeeded, setEventAssetsNeeded] = useState("");
  const [loadInTime, setLoadInTime] = useState("");
  const [onsitePoc, setOnsitePoc] = useState("");
  const [additionalTeamDetails, setAdditionalTeamDetails] = useState("");
  const [error, setError] = useState<string | null>(null);
  // Modal-popup payload shown on successful submit (per Kyle's spec,
  // external form only). Surfaces the RMM the request was routed to so
  // the requestor knows who's approving.
  const [confirmation, setConfirmation] = useState<{
    count: number;
    routedTo: string | null;
    requestorName: string;
    approved: boolean;
    requestTypeName: string;
    submittedSetup: SubmittedSetupSnapshot;
  } | null>(null);

  // On-device draft (localStorage, keyed by tenant slug) + same-tab reload
  // recovery (sessionStorage, auto-restored with a "Draft restored · Clear"
  // banner). Neither ever stores files or submits on its own.
  const sessionDraftKey = (s: string) =>
    `@spark.public-form.session-draft/${encodeURIComponent(s.trim())}`;
  type SessionExpressDraft = PublicFormDraft & { requestorPhone?: string };
  const readSessionDraft = (s: string): SessionExpressDraft | null => {
    if (!s.trim() || typeof window === "undefined") return null;
    try {
      const raw = window.sessionStorage.getItem(sessionDraftKey(s));
      if (!raw) return null;
      const parsed = JSON.parse(raw) as Partial<SessionExpressDraft>;
      if (!parsed || parsed.v !== 1 || parsed.slug !== s) return null;
      const restored: SessionExpressDraft = {
        v: 1,
        slug: s,
        savedAt: typeof parsed.savedAt === "number" ? parsed.savedAt : Date.now(),
        venue: parsed.venue ?? "",
        address: parsed.address ?? "",
        latitude: typeof parsed.latitude === "number" ? parsed.latitude : null,
        longitude: typeof parsed.longitude === "number" ? parsed.longitude : null,
        storeQ: parsed.storeQ ?? "",
        pickedStore:
          parsed.pickedStore && typeof parsed.pickedStore.id === "string"
            ? { id: parsed.pickedStore.id, address: parsed.pickedStore.address ?? "" }
            : null,
        date: parsed.date ?? "",
        extraDates: Array.isArray(parsed.extraDates) ? parsed.extraDates : [],
        visitSlots:
          Array.isArray(parsed.visitSlots) && parsed.visitSlots.length > 0
            ? parsed.visitSlots
            : [{ date: "", startTime: "12:00", endTime: "16:00" }],
        startTime: parsed.startTime ?? "12:00",
        endTime: parsed.endTime ?? "16:00",
        timezoneId: parsed.timezoneId ?? "",
        requestTypeId: parsed.requestTypeId ?? "",
        productIds: Array.isArray(parsed.productIds) ? parsed.productIds : [],
        productNameById:
          parsed.productNameById && typeof parsed.productNameById === "object"
            ? parsed.productNameById
            : {},
        selectedProductTypeId:
          typeof parsed.selectedProductTypeId === "string"
            ? parsed.selectedProductTypeId
            : null,
        requestorEmail: parsed.requestorEmail ?? "",
        requestorName: parsed.requestorName ?? "",
        requestorPhone:
          typeof parsed.requestorPhone === "string" ? parsed.requestorPhone : "",
        storeContact: parsed.storeContact ?? "",
        storeManagerName: parsed.storeManagerName ?? "",
        storeManagerPhone: parsed.storeManagerPhone ?? "",
        baCount:
          typeof parsed.baCount === "number" && Number.isFinite(parsed.baCount)
            ? parsed.baCount
            : 1,
        distributorQ: parsed.distributorQ ?? "",
        distributorId: parsed.distributorId ?? "",
        distributorName: parsed.distributorName ?? "",
        notes: parsed.notes ?? "",
        schedulingStatus: parsed.schedulingStatus ?? "",
        nonActiveProductRequired: parsed.nonActiveProductRequired ?? "",
        casesToBeShipped: parsed.casesToBeShipped ?? "",
        accountSpendAmount: parsed.accountSpendAmount ?? "",
        eventAssetsNeeded: parsed.eventAssetsNeeded ?? "",
        loadInTime: parsed.loadInTime ?? "",
        onsitePoc: parsed.onsitePoc ?? "",
        additionalTeamDetails: parsed.additionalTeamDetails ?? "",
        multiBrand: typeof parsed.multiBrand === "boolean" ? parsed.multiBrand : null,
        coBrandSelection:
          parsed.coBrandSelection && typeof parsed.coBrandSelection === "object"
            ? parsed.coBrandSelection
            : {},
      };
      const hasAny =
        hasPublicFormDraftContent(restored) ||
        Boolean((restored.requestorPhone ?? "").trim());
      return hasAny ? restored : null;
    } catch {
      return null;
    }
  };
  const writeSessionDraft = (
    s: string,
    snap: Omit<PublicFormDraft, "v" | "slug" | "savedAt"> & {
      requestorPhone?: string;
    },
  ) => {
    if (!s.trim() || typeof window === "undefined") return;
    try {
      const payload: SessionExpressDraft = {
        v: 1,
        slug: s,
        savedAt: Date.now(),
        ...snap,
      };
      window.sessionStorage.setItem(sessionDraftKey(s), JSON.stringify(payload));
    } catch {
      /* ignore private-mode / quota errors */
    }
  };
  const clearSessionDraft = (s: string) => {
    if (!s.trim() || typeof window === "undefined") return;
    try {
      window.sessionStorage.removeItem(sessionDraftKey(s));
    } catch {
      /* disposable */
    }
  };

  const applyDraftFields = (d: SessionExpressDraft) => {
    setVenue(d.venue);
    setAddress(d.address);
    setLatitude(d.latitude);
    setLongitude(d.longitude);
    setStoreQ(d.storeQ);
    pickedStoreRef.current = d.pickedStore?.id ?? null;
    setPickedStore(d.pickedStore);
    setDate(d.date);
    setExtraDates(d.extraDates);
    setVisitSlots(d.visitSlots);
    setStartTime(d.startTime);
    setEndTime(d.endTime);
    setTimezoneId(d.timezoneId);
    setRequestTypeId(d.requestTypeId);
    setProductIds(d.productIds);
    setProductNameById(d.productNameById);
    setSelectedProductTypeId(d.selectedProductTypeId);
    setRequestorEmail(d.requestorEmail);
    setRequestorName(d.requestorName);
    if (typeof d.requestorPhone === "string" && d.requestorPhone) {
      setRequestorPhone(d.requestorPhone);
    }
    setStoreContact(d.storeContact);
    setStoreManagerName(d.storeManagerName);
    setStoreManagerPhone(d.storeManagerPhone);
    setBaCount(d.baCount);
    setDistributorQ(d.distributorQ);
    setDistributorId(d.distributorId);
    setDistributorName(d.distributorName);
    setNotes(d.notes);
    setSchedulingStatus(d.schedulingStatus);
    setNonActiveProductRequired(d.nonActiveProductRequired);
    setCasesToBeShipped(d.casesToBeShipped);
    setAccountSpendAmount(d.accountSpendAmount);
    setEventAssetsNeeded(d.eventAssetsNeeded);
    setLoadInTime(d.loadInTime);
    setOnsitePoc(d.onsitePoc);
    setAdditionalTeamDetails(d.additionalTeamDetails);
    setMultiBrand(d.multiBrand);
    setCoBrandSelection(d.coBrandSelection);
    if (
      d.storeContact.trim() ||
      d.storeManagerName.trim() ||
      d.storeManagerPhone.trim() ||
      d.notes.trim()
    ) {
      setOptionalOpen(true);
    }
  };

  const [pendingDraft, setPendingDraft] = useState<PublicFormDraft | null>(null);
  const [sessionDraftRestored, setSessionDraftRestored] = useState(false);
  const [optionalOpen, setOptionalOpen] = useState(() =>
    Boolean((searchParams.get("notes") ?? "").trim()),
  );
  const [draftGateOpen, setDraftGateOpen] = useState(false);
  useEffect(() => {
    const sessionSaved = slug ? readSessionDraft(slug) : null;
    if (sessionSaved) {
      applyDraftFields(sessionSaved);
      setSessionDraftRestored(true);
      setDraftGateOpen(true);
      return;
    }
    const saved = slug ? readPublicFormDraft(slug) : null;
    if (saved) setPendingDraft(saved);
    else setDraftGateOpen(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const draftSnapshot = (): Omit<PublicFormDraft, "v" | "slug" | "savedAt"> => ({
    venue,
    address,
    latitude,
    longitude,
    storeQ,
    pickedStore,
    date,
    extraDates,
    visitSlots,
    startTime,
    endTime,
    timezoneId,
    requestTypeId,
    productIds,
    productNameById,
    selectedProductTypeId,
    requestorEmail,
    requestorName,
    storeContact,
    storeManagerName,
    storeManagerPhone,
    baCount,
    distributorQ,
    distributorId,
    distributorName,
    notes,
    schedulingStatus,
    nonActiveProductRequired,
    casesToBeShipped,
    accountSpendAmount,
    eventAssetsNeeded,
    loadInTime,
    onsitePoc,
    additionalTeamDetails,
    multiBrand,
    coBrandSelection,
  });

  useEffect(() => {
    if (!slug || !draftGateOpen) return;
    const timer = window.setTimeout(() => {
      const snapshot = draftSnapshot();
      const hasContent =
        hasPublicFormDraftContent(snapshot) || Boolean(requestorPhone.trim());
      if (hasPublicFormDraftContent(snapshot)) writePublicFormDraft(slug, snapshot);
      else clearPublicFormDraft(slug);
      if (hasContent) writeSessionDraft(slug, { ...snapshot, requestorPhone });
      else clearSessionDraft(slug);
    }, 350);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    slug,
    draftGateOpen,
    venue,
    address,
    latitude,
    longitude,
    storeQ,
    pickedStore,
    date,
    extraDates,
    visitSlots,
    startTime,
    endTime,
    timezoneId,
    requestTypeId,
    productIds,
    productNameById,
    selectedProductTypeId,
    requestorEmail,
    requestorName,
    requestorPhone,
    storeContact,
    storeManagerName,
    storeManagerPhone,
    baCount,
    distributorQ,
    distributorId,
    distributorName,
    notes,
    schedulingStatus,
    nonActiveProductRequired,
    casesToBeShipped,
    accountSpendAmount,
    eventAssetsNeeded,
    loadInTime,
    onsitePoc,
    additionalTeamDetails,
    multiBrand,
    coBrandSelection,
  ]);

  const resumeDraft = () => {
    if (!pendingDraft) return;
    applyDraftFields(pendingDraft);
    setPendingDraft(null);
    setDraftGateOpen(true);
  };

  const discardDraft = () => {
    if (slug) {
      clearPublicFormDraft(slug);
      clearSessionDraft(slug);
    }
    setPendingDraft(null);
    setSessionDraftRestored(false);
    setDraftGateOpen(true);
  };

  const clearRestoredSessionDraft = () => {
    if (slug) {
      clearPublicFormDraft(slug);
      clearSessionDraft(slug);
    }
    setVenue("");
    setAddress("");
    clearStoreAccount();
    setLatitude(null);
    setLongitude(null);
    setDate("");
    setExtraDates([]);
    setRepeatCadence("none");
    setVisitSlots([{ date: "", startTime: "12:00", endTime: "16:00" }]);
    setStartTime("12:00");
    setEndTime("16:00");
    setTimezoneId("");
    setRequestTypeId("");
    setProductIds([]);
    setProductNameById({});
    setSelectedProductTypeId(null);
    setRequestorEmail("");
    setRequestorName("");
    setRequestorPhone("");
    setStoreContact("");
    setStoreManagerName("");
    setStoreManagerPhone("");
    setBaCount(1);
    setDistributorQ("");
    setDistributorId("");
    setDistributorName("");
    setNotes("");
    setSchedulingStatus("");
    setNonActiveProductRequired("");
    setCasesToBeShipped("");
    setAccountSpendAmount("");
    setEventAssetsNeeded("");
    setLoadInTime("");
    setOnsitePoc("");
    setAdditionalTeamDetails("");
    setMultiBrand(null);
    setCoBrandSelection({});
    setOptionalOpen(false);
    setSessionDraftRestored(false);
  };

  const pickStoreAccount = (store: { id: string; name: string; address?: string | null }) => {
    const storeAddress = store.address ?? "";
    pickedStoreRef.current = store.id;
    setPickedStore({ id: store.id, address: storeAddress });
    setStoreQ(retailerOptionLabel(store));
    setVenue(store.name);
    setAddress(storeAddress);
    setLatitude(null);
    setLongitude(null);
    void resolveAddressPlace(storeAddress).then((place) => {
      if (!place || pickedStoreRef.current !== store.id) return;
      setLatitude(place.lat);
      setLongitude(place.lng);
      const tz = place.timezoneId ? matchTimezoneOption(place.timezoneId, timeZones) : null;
      if (tz) setTimezoneId(String(tz.id));
    });
  };

  const clearStoreAccount = () => {
    pickedStoreRef.current = null;
    setPickedStore(null);
    setStoreQ("");
  };

  const toggleProduct = (id: string) => {
    const product = products.find((p) => p.id === id);
    if (product?.name) {
      setProductNameById((prev) =>
        prev[id] === product.name ? prev : { ...prev, [id]: product.name },
      );
    }
    setProductIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  useEffect(() => {
    if (products.length === 0) return;
    setProductNameById((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const p of products) {
        if (p.id && p.name && next[p.id] !== p.name) {
          next[p.id] = p.name;
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [products]);

  const allDates = useMemo(
    () =>
      Array.from(
        new Set([date, ...extraDates].map((d) => d.trim()).filter(Boolean)),
      ),
    [date, extraDates],
  );

  const handlePrimaryDateChange = (nextDate: string) => {
    setDate(nextDate);
    if (repeatCadence !== "none") {
      setExtraDates(
        nextDate.trim()
          ? buildExpressRepeatExtraDates(nextDate, repeatCadence, repeatCount)
          : [],
      );
    }
  };

  const applyRepeatCadence = (
    cadence: ActiveRecurringCadence,
    count: ExpressRepeatCount = repeatCount,
  ) => {
    setRepeatCadence(cadence);
    setRepeatCount(count);
    if (date.trim()) {
      setExtraDates(buildExpressRepeatExtraDates(date, cadence, count));
    }
  };

  const clearRepeatCadence = () => {
    setRepeatCadence("none");
    setExtraDates([]);
  };

  const repeatPreviewText = useMemo(
    () => (allDates.length > 1 ? formatRecurringDatePreview(allDates) : ""),
    [allDates],
  );

  const selectedRequestTypeName = useMemo(
    () => requestTypes.find((rt) => rt.id === requestTypeId)?.name ?? "",
    [requestTypes, requestTypeId],
  );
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
  const multiDateEvent = showsEventActivationSchedule(
    selectedRequestTypeName,
    slug,
  );
  const legacyBulkDates = showsLegacyBulkDates(slug);
  const showBaCount = showsBaCountSelector(selectedRequestTypeName, slug);
  const listedVisits = multiDateEvent
    ? visitSlots.filter((slot) => slot.date.trim()).length
    : allDates.length;
  const scheduleIssue = multiDateEvent ? visitSlotIssues(visitSlots) : null;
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [multiDateEvent]);
  const torchNonActiveValues = {
    nonActiveProductRequired,
    casesToBeShipped,
  };
  const showTorchNonActiveFields = useMemo(() => {
    if (!isTorch) return false;
    return selectedProductsInclude5mgOr10mg(
      productIds.map((id) => productNameById[id]),
    );
  }, [isTorch, productIds, productNameById]);

  // Require a FULL address — street, city, state, ZIP — not just a street
  // line. Google Places' formattedAddress always carries a 5-digit ZIP; a
  // free-typed "1608 Broadway St" (REQ-925) doesn't. Requiring a ZIP is a
  // cheap, robust "is this the full address?" gate so the request + the RMM
  // approval email carry the complete address instead of a bare street.
  const addressComplete = /\b\d{5}\b/.test(address || "");

  const scheduleReady = multiDateEvent
    ? !scheduleIssue
    : !!date && !!startTime && !!endTime;

  const canSubmit =
    !!venue &&
    !!address &&
    addressComplete &&
    scheduleReady &&
    !!timezoneId &&
    !!requestTypeId &&
    productIds.length > 0 &&
    !!requestorName.trim() &&
    !!requestorEmail.trim() &&
    !!schedulingStatus &&
    (!showTorchNonActiveFields || !!nonActiveProductRequired) &&
    torchActivationOk &&
    !coBrandMissing &&
    !submitting;

  const submitBlocker =
    !venue || !address || !addressComplete || !scheduleReady || !timezoneId
      ? "Venue"
      : productIds.length === 0
        ? "Products"
        : !requestorName.trim() || !requestorEmail.trim() || !requestTypeId || !schedulingStatus
          ? "Client"
          : showTorchNonActiveFields && !nonActiveProductRequired
            ? "Products"
            : isTorch && !torchActivationOk
              ? "Request"
              : coBrandMissing || null;

  const [submitAttempted, setSubmitAttempted] = useState(false);

  const focusExpressTarget = (targetId: string) => {
    if (typeof document === "undefined") return;
    const el = document.getElementById(targetId);
    if (!el) return;
    if (typeof el.scrollIntoView === "function") {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
    }
    const focusable = el.matches("input, select, textarea, button")
      ? el
      : el.querySelector<HTMLElement>(
          'input:not([type="hidden"]):not([disabled]), select:not([disabled]), textarea:not([disabled]), button:not([disabled])',
        );
    focusable?.focus({ preventScroll: true });
  };

  const firstBlockerTarget = (): { targetId: string; message: string } | null => {
    if (!venue.trim()) {
      return { targetId: "express-field-venue", message: "Enter an Account / Venue Name." };
    }
    if (!address.trim()) {
      return {
        targetId: "express-field-address",
        message: "Full address must include a 5-digit ZIP code.",
      };
    }
    if (!addressComplete) {
      return {
        targetId: "express-field-address",
        message: "Full address must include a 5-digit ZIP code.",
      };
    }
    if (!scheduleReady) {
      return {
        targetId: "express-section-dates",
        message: scheduleIssue || "Choose a date, start time, and end time.",
      };
    }
    if (!timezoneId) {
      return { targetId: "express-section-dates", message: "Select a time zone." };
    }
    if (!schedulingStatus) {
      return { targetId: "express-section-scheduling", message: "Select a scheduling status." };
    }
    if (!requestTypeId) {
      return { targetId: "express-section-request", message: "Select a request type." };
    }
    if (isTorch && !torchActivationOk) {
      return {
        targetId: "express-section-request",
        message: "Complete the required event activation fields.",
      };
    }
    if (productIds.length === 0) {
      return { targetId: "express-section-products", message: "Pick at least one product." };
    }
    if (coBrandMissing) {
      return { targetId: "express-section-cobrand", message: coBrandMissing };
    }
    if (showTorchNonActiveFields && !nonActiveProductRequired) {
      return {
        targetId: "express-section-nonactive",
        message: "Select whether non-active product is required.",
      };
    }
    if (!requestorName.trim()) {
      return { targetId: "express-field-requestor-name", message: "Enter your name." };
    }
    if (!requestorEmail.trim()) {
      return { targetId: "express-field-requestor-email", message: "Enter your email address." };
    }
    return null;
  };

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!canSubmit) {
      setSubmitAttempted(true);
      const blocker = firstBlockerTarget();
      setError(
        blocker?.message ||
          "Please fill in all required fields and pick at least one product.",
      );
      if (blocker) focusExpressTarget(blocker.targetId);
      return;
    }

    const submitSlots: VisitSlot[] = multiDateEvent
      ? visitSlotsForSubmit(visitSlots)
      : Array.from(
          new Set(
            [date, ...(legacyBulkDates ? extraDates : [])]
              .map((d) => d.trim())
              .filter(Boolean),
          ),
        ).map((d) => ({ date: d, startTime, endTime }));
    if (multiDateEvent && scheduleIssue) {
      setError(scheduleIssue);
      return;
    }

    const notesPlus = [
      notes,
      requestorPhone.trim() ? `Requestor phone: ${requestorPhone.trim()}` : null,
      showBaCount ? `BA count: ${baCount}` : null,
      ...torchNonActiveNoteLines(showTorchNonActiveFields, torchNonActiveValues),
      ...(isTorch
        ? torchActivationNoteLines(selectedRequestTypeName, torchActivationValues)
        : []),
      submitSlots.length > 1
        ? `Bulk submission — ${submitSlots.length} visits at this venue.`
        : null,
    ]
      .filter(Boolean)
      .join("\n");

    // Build the request coordinates from the geocode captured when the
    // requestor picked a venue/address (see the GooglePlacesInput
    // onResolved handlers). Mirrors the wizard form's buildPayload, which
    // emits `[Number(values.latitude), Number(values.longitude)]`.
    //
    // GUARD: only send real coordinates. If no place ever resolved
    // (latitude/longitude null), or the captured pair is non-finite, or it
    // degenerates to the [0,0] null-island, fall back to [0, 0] — the
    // sentinel the backend already accepts for an unknown geocode (it's
    // what this form sent unconditionally before). The win: when the
    // requestor picked an address (the common case) the real coordinates
    // now flow through instead of being overwritten with [0,0], so the
    // Event geocodes correctly and the "new gig nearby" haversine push
    // works.
    let finalLat = latitude;
    let finalLng = longitude;
    if ((finalLat == null || finalLng == null) && address.trim()) {
      const resolvedFallback = await resolveAddressPlace(address);
      if (resolvedFallback) {
        finalLat = resolvedFallback.lat;
        finalLng = resolvedFallback.lng;
      }
    }
    const hasRealGeocode =
      finalLat != null &&
      finalLng != null &&
      Number.isFinite(finalLat) &&
      Number.isFinite(finalLng) &&
      !(finalLat === 0 && finalLng === 0);
    const coordinates: [number, number] = hasRealGeocode
      ? [Number(finalLat), Number(finalLng)]
      : [0, 0];

    let successes = 0;
    let allApproved = true;
    let lastRouted: string | null = null;
    const failures: string[] = [];
    const succeededSlots: VisitSlot[] = [];

    for (const slot of submitSlots) {
      const d = slot.date;
      // Backend Request.date, start_time, and end_time are ALL
      // DateTimeFields on the Django model — they each need to be ISO
      // strings, not bare YYYY-MM-DD or HH:MM. Combine date + time on
      // every field before posting so Django's validator accepts.
      //
      // CRITICAL: bake the selected timezone's DST-aware offset (for
      // THIS date) into each timestamp — otherwise a naive `...T11:00:00`
      // gets stored as 11:00 UTC and reads back shifted (the B4 bug).
      // We resolve per-date inside the loop so a bulk submission that
      // straddles the DST boundary gets the right offset on each row.
      // `buildRequestDateTimes` is the same helper the wizard form's
      // `buildPayload` uses, so both forms emit the identical UTC instant.
      const dateTimes = buildRequestDateTimes(
        timeZones,
        timezoneId,
        d,
        normalizeHourMinute(slot.startTime),
        normalizeHourMinute(slot.endTime),
      );
      const input: CreateRequestInput = {
        name:
          multiDateEvent && submitSlots.length > 1 ? `${venue} · ${d}` : venue,
        date: dateTimes.date,
        startTime: dateTimes.startTime,
        endTime: dateTimes.endTime,
        address,
        coordinates,
        requestorEmail,
        clientName: requestorName || requestorEmail,
        clientEmail: requestorEmail,
        distributorId: distributorId || null,
        distributorName: distributorName,
        distributorEmail: "",
        retailerId: retailerId || null,
        retailerName: venue,
        retailerAddress: address,
        retailerStoreContact: storeContact,
        storeManagerName,
        storeManagerPhone,
        requestTypeId,
        timezoneId,
        schedulingStatus,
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
        products: productIds.map((productId) => ({ productId })),
        ...(coBrandSiblings.length > 0
          ? { coBrands: coBrandsPayload(!!multiBrand, coBrandSelection) }
          : {}),
        details: [{ isTableNeeded: false, tableSize: null }],
        notes: notesPlus,
        ...(multiDateEvent ? { baCount } : {}),
      };
      try {
        const result = await submit(input);
        successes += 1;
        succeededSlots.push(slot);
        if (result?.status?.slug !== "approved") allApproved = false;
        // Grab the RMM the *first* successful submission was routed
        // to. With bulk dates the routing is identical for every row
        // since it's keyed on tenant + product, so one is enough.
        if (!lastRouted && result?.rmmAsigned) {
          const first = (result.rmmAsigned.firstName || "").trim();
          const last = (result.rmmAsigned.lastName || "").trim();
          lastRouted =
            [first, last].filter(Boolean).join(" ") ||
            result.rmmAsigned.email ||
            null;
        }
      } catch (err) {
        failures.push(`${d}: ${(err as Error).message}`);
      }
    }

    if (failures.length === 0) {
      // Filed — the on-device draft has served its purpose. Close the gate
      // so the partial reset below doesn't immediately re-save one.
      if (slug) {
        clearPublicFormDraft(slug);
        clearSessionDraft(slug);
      }
      setSessionDraftRestored(false);
      setDraftGateOpen(false);
      if (rememberContact) {
        writeRememberedExpressContact({
          name: requestorName,
          email: requestorEmail,
          phone: requestorPhone,
          distributorId,
          distributorName: distributorName || distributorQ,
        });
      }
      const submittedSetup: SubmittedSetupSnapshot = {
        venue,
        address,
        latitude,
        longitude,
        storeQ,
        pickedStore,
        storeContact,
        storeManagerName,
        storeManagerPhone,
        timezoneId,
        requestTypeId,
        productIds: [...productIds],
        productNameById: { ...productNameById },
        selectedProductTypeId,
        baCount,
        startTime,
        endTime,
        notes,
        schedulingStatus,
        multiBrand,
        coBrandSelection: { ...coBrandSelection },
        nonActiveProductRequired,
        casesToBeShipped,
        accountSpendAmount,
        eventAssetsNeeded,
        loadInTime,
        onsitePoc,
        additionalTeamDetails,
        requestorName,
        requestorEmail,
        requestorPhone,
        distributorQ,
        distributorId,
        distributorName,
      };
      setConfirmation({
        count: successes,
        routedTo: lastRouted,
        requestorName: requestorName || requestorEmail.split("@")[0],
        approved: successes > 0 && allApproved,
        requestTypeName: selectedRequestTypeName,
        submittedSetup,
      });
      setVenue("");
      setAddress("");
      setLatitude(null);
      setLongitude(null);
      setDate("");
      setExtraDates([]);
      setRepeatCadence("none");
      setVisitSlots([{ date: "", startTime: "12:00", endTime: "16:00" }]);
      setBaCount(1);
      setProductIds([]);
      setMultiBrand(null);
      setCoBrandSelection({});
      setNotes("");
      setSchedulingStatus("");
      setNonActiveProductRequired("");
      setCasesToBeShipped("");
    } else {
      const remaining = visitSlotsAfterPartialSuccess(
        multiDateEvent ? visitSlots : submitSlots,
        succeededSlots,
      );
      if (multiDateEvent) {
        setVisitSlots(
          remaining.length > 0
            ? remaining
            : [{ date: "", startTime: "12:00", endTime: "16:00" }],
        );
      } else if (remaining.length > 0) {
        setDate(remaining[0].date);
        setStartTime(remaining[0].startTime);
        setEndTime(remaining[0].endTime);
        setExtraDates(remaining.slice(1).map((slot) => slot.date));
      }
      setError(
        `Submitted ${successes} of ${submitSlots.length}. Failed: ${failures.join("; ")}`,
      );
    }
  };

  const selectedTimezoneName = useMemo(
    () =>
      timeZones.find((tz) => String(tz.id) === String(timezoneId))?.name ?? "",
    [timeZones, timezoneId],
  );
  const selectedProductLabels = useMemo(
    () =>
      productIds.map(
        (id) =>
          productNameById[id] ||
          products.find((p) => p.id === id)?.name ||
          "Selected SKU",
      ),
    [productIds, productNameById, products],
  );

  return (
    <>
      <div className="w-full max-w-5xl mx-auto px-1 sm:px-0 lg:grid lg:grid-cols-[minmax(0,1fr)_300px] lg:gap-6 lg:items-start">
      <form
        onSubmit={onSubmit}
        noValidate
        className="w-full min-w-0 space-y-3.5"
      >
        {/* Header */}
        <div className="py-2">
          <p
            className="mono text-[10px] font-semibold"
            style={{
              letterSpacing: "0.2em",
              color: "var(--spark-text-meta, rgba(20, 22, 15, 0.62))",
            }}
          >
            REQUEST A TEAM
          </p>
          <h1
            className="display text-2xl sm:text-3xl font-bold mt-1"
            style={{
              letterSpacing: "-0.025em",
              lineHeight: 1.1,
              color: "var(--spark-text, #14160f)",
            }}
          >
            {FORM_TITLE_OVERRIDES[slug] ?? `${brandName} BA Request Form`}
          </h1>
          <p
            className="text-[13px] mt-2 leading-relaxed"
            style={{ color: "var(--spark-text-secondary, rgba(20, 22, 15, 0.74))" }}
          >
            Tell us where you'd like a sample team.{" "}
            {tenant?.autoApproveRequests
              ? "Submissions are approved automatically and confirmed by email."
              : `Submissions are routed to the applicable ${brandName} RMM for approval.`}
          </p>
        </div>

        {sessionDraftRestored && (
          <div
            data-testid="express-session-draft-banner"
            role="status"
            className="rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs"
            style={{
              background: "#ffffff",
              border: "1px solid var(--spark-border, #dcddd5)",
              color: "var(--spark-text-secondary, rgba(20, 22, 15, 0.8))",
            }}
          >
            <span className="font-medium">
              Draft restored from this session.
            </span>
            <button
              type="button"
              onClick={clearRestoredSessionDraft}
              className="font-semibold underline underline-offset-2 cursor-pointer bg-transparent border-0 px-1 py-0.5 shrink-0"
              style={{ color: "var(--spark-text, #14160f)" }}
            >
              Clear
            </button>
          </div>
        )}

        {/* Compact section progress indicator */}
        {(() => {
          const steps = [
            {
              label: "Venue",
              target: "express-field-venue",
              done: Boolean(venue.trim() && addressComplete),
            },
            {
              label: "Date & time",
              target: "express-section-dates",
              done: multiDateEvent
                ? listedVisits > 0
                : Boolean(date && startTime && endTime),
            },
            {
              label: "Products",
              target: "express-section-products",
              done: productIds.length > 0,
            },
            {
              label: "Your info",
              target: "express-section-your-info",
              done: Boolean(
                requestorName.trim() && requestorEmail.trim().includes("@"),
              ),
            },
          ];
          const doneCount = steps.filter((s) => s.done).length;
          return (
            <nav
              aria-label="Request form progress"
              data-testid="express-section-progress"
              className="rounded-xl p-2.5 space-y-2"
              style={{
                background: "#ffffff",
                border: "1px solid var(--spark-border, #dcddd5)",
              }}
            >
              <div className="flex items-center justify-between gap-2 overflow-x-auto">
                <div className="flex items-center gap-1.5 min-w-0">
                  {steps.map((step, idx) => (
                    <button
                      key={step.target}
                      type="button"
                      onClick={() => focusExpressTarget(step.target)}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-full text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer transition"
                      style={{
                        background: step.done
                          ? "var(--spark-ok-bg, rgba(63, 92, 18, 0.11))"
                          : "var(--spark-surface-2, #f1f1ec)",
                        color: step.done
                          ? "var(--spark-ok-ink, #2b4c08)"
                          : "var(--spark-text-secondary, rgba(20, 22, 15, 0.78))",
                        border: step.done
                          ? "1px solid var(--spark-ok-border, rgba(63, 92, 18, 0.28))"
                          : "1px solid var(--spark-border, #dcddd5)",
                      }}
                    >
                      {step.done ? (
                        <Check size={11} strokeWidth={2.2} aria-hidden="true" />
                      ) : (
                        <span className="tab-num">{idx + 1}.</span>
                      )}
                      <span>{step.label}</span>
                    </button>
                  ))}
                </div>
                <span
                  className="mono text-[10px] font-semibold tab-num whitespace-nowrap shrink-0"
                  style={{ color: "var(--spark-text-meta, rgba(20, 22, 15, 0.62))" }}
                >
                  {doneCount}/4
                </span>
              </div>
              <div
                className="h-[2px] w-full rounded-full overflow-hidden"
                style={{ background: "rgba(20, 22, 15, 0.08)" }}
              >
                <div
                  className="h-full w-full origin-left transition-transform duration-200"
                  style={{
                    background:
                      doneCount === 4
                        ? "var(--spark-ok-ink, #2b4c08)"
                        : "var(--spark-text, #14160f)",
                    transform: `scaleX(${doneCount / 4})`,
                  }}
                />
              </div>
            </nav>
          );
        })()}

        {pendingDraft && (
          <div
            className="rounded-xl p-4 flex flex-wrap items-center gap-3"
            style={{
              background: "#ffffff",
              border: "1px solid var(--spark-border, #dcddd5)",
              boxShadow: "0 6px 20px rgba(20, 22, 15, 0.06)",
            }}
            role="status"
          >
            <div className="flex-1 min-w-[200px]">
              <p className="text-sm font-semibold" style={{ color: "var(--spark-text, #14160f)" }}>
                Resume your request?
              </p>
              <p className="text-[12px] mt-0.5" style={{ color: "var(--spark-text-secondary, rgba(20, 22, 15, 0.7))" }}>
                We saved your progress on this device
                {pendingDraft.savedAt
                  ? ` on ${new Date(pendingDraft.savedAt).toLocaleDateString(undefined, {
                      month: "short",
                      day: "numeric",
                    })}`
                  : ""}
                . Nothing has been submitted yet.
              </p>
            </div>
            <button
              type="button"
              onClick={resumeDraft}
              className="px-4 py-2 rounded-lg text-sm font-semibold"
              style={{
                background: "var(--spark-lime, #14160f)",
                color: "var(--spark-on-accent, #ffffff)",
              }}
            >
              Resume
            </button>
            <button
              type="button"
              onClick={discardDraft}
              className="px-4 py-2 rounded-lg text-sm font-semibold"
              style={{
                background: "#ffffff",
                color: "var(--spark-text, #14160f)",
                border: "1px solid var(--spark-border, #dcddd5)",
              }}
            >
              Discard
            </button>
          </div>
        )}

        {/* Venue + Address */}
        <Card title="Venue">
          {hasStoreAccounts && (
            <Field label={`Your ${brandName} stores`}>
              <div className="relative">
                <input
                  value={storeQ}
                  onChange={(e) => {
                    setStoreQ(e.target.value);
                    pickedStoreRef.current = null;
                    setPickedStore(null);
                  }}
                  className={inputCls}
                  placeholder="Search by store, street or city"
                  autoComplete="off"
                  aria-label={`Search ${brandName} stores`}
                />
                {storeMatches.length > 0 && !pickedStore && (
                  <div
                    className="absolute left-0 right-0 z-30 mt-1 rounded-xl overflow-hidden"
                    style={{
                      background: "#ffffff",
                      border: "1px solid var(--spark-border, #dcddd5)",
                      boxShadow: "0 12px 28px rgba(20, 22, 15, 0.12)",
                    }}
                  >
                    {storeMatches.map((s) => (
                      <button
                        type="button"
                        key={s.id}
                        onMouseDown={(e) => {
                          e.preventDefault();
                          pickStoreAccount(s);
                        }}
                        className="block w-full text-left px-3 py-2.5 hover:bg-black/[0.03]"
                        style={{
                          color: "var(--spark-text, #14160f)",
                          borderTop: "1px solid var(--spark-hairline, rgba(20, 22, 15, 0.08))",
                        }}
                      >
                        <div className="text-sm font-semibold">{s.name}</div>
                        {s.address && (
                          <div
                            className="text-[12px] mt-0.5"
                            style={{ color: "var(--spark-text-secondary, rgba(20, 22, 15, 0.68))" }}
                          >
                            {s.address}
                          </div>
                        )}
                      </button>
                    ))}
                  </div>
                )}
                <p
                  className="mono text-[10px] mt-1"
                  style={{
                    letterSpacing: "0.14em",
                    color: retailerId
                      ? "var(--spark-ok-ink, #2b4c08)"
                      : "var(--spark-text-meta, rgba(20, 22, 15, 0.58))",
                  }}
                >
                  {retailerId
                    ? "STORE ON FILE — VENUE AND ADDRESS FILLED IN BELOW."
                    : storeSearching
                      ? "SEARCHING YOUR STORES…"
                      : storeQ.trim().length >= 2 && storeMatches.length === 0 && !pickedStore
                        ? "NOT ON FILE — ADD THE NEW STORE BELOW."
                        : "PICK A SAVED STORE, OR ADD A NEW ONE BELOW."}
                </p>
              </div>
            </Field>
          )}
          <div id="express-field-venue" className="scroll-mt-24">
          <Field label="Account / Venue Name *">
            <GooglePlacesInput
              value={venue}
              onChange={setVenue}
              bias="establishment"
              suggestionTheme="light"
              onResolved={(p) => {
                // Only set the canonical retailer / banner name here. Because
                // `bias="establishment"` collapses all branches of a chain into
                // one suggestion, `p.lat`/`p.lng` belong to whichever branch
                // Google ranked first nationwide (e.g. Minot, ND instead of
                // Menomonie, WI) — never copy those onto the request!
                setVenue(p.retailerName || p.placeName || "");
              }}
              placeholder="e.g., Whole Foods - Brentwood"
              className={inputCls}
            />
          </Field>
          </div>
          <div id="express-field-address" className="scroll-mt-24">
          <Field label="Full Address *">
            <GooglePlacesInput
              value={address}
              onChange={(val) => {
                setAddress(val);
                setLatitude(null);
                setLongitude(null);
              }}
              suggestionTheme="light"
              onResolved={(p) => {
                setAddress(p.formattedAddress);
                // The address is the precise visit location — prefer its
                // geocode for the request's coordinates.
                if (Number.isFinite(p.lat) && Number.isFinite(p.lng)) {
                  setLatitude(p.lat);
                  setLongitude(p.lng);
                }
                if (p.timezoneId) {
                  const match = matchTimezoneOption(p.timezoneId, timeZones);
                  if (match) setTimezoneId(String(match.id));
                }
              }}
              placeholder="Start typing — Google suggestions appear"
              className={inputCls}
            />
          </Field>
          {((address.trim().length > 0 && !addressComplete) ||
            (submitAttempted && !addressComplete)) && (
            <p
              role="alert"
              data-testid="express-address-zip-error"
              className="text-xs font-medium mt-1.5"
              style={{ color: "var(--spark-flag-ink, #a8340f)" }}
            >
              Full address must include a 5-digit ZIP code
            </p>
          )}
          </div>
        </Card>

        {/* Dates */}
        <Card id="express-section-dates" title="Dates & times">
          {multiDateEvent ? (
            <EventActivationSchedule
              slots={visitSlots}
              onChange={setVisitSlots}
              baCount={baCount}
              onBaCount={setBaCount}
              inputClassName={inputCls}
            />
          ) : (
            <>
          <Field label="Primary Date *">
            {/* Quick-pick chips for common BA scheduling windows.
                Saves clicks on mobile vs. spinning the calendar wheel.
                Selected chip glows lime. */}
            <div className="flex flex-wrap gap-2 mb-2">
              {(() => {
                const today = new Date();
                today.setHours(0, 0, 0, 0);
                const fmt = (d: Date) =>
                  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
                const addDays = (n: number) => {
                  const d = new Date(today);
                  d.setDate(d.getDate() + n);
                  return d;
                };
                const nextDow = (target: number) => {
                  // 0 = Sun ... 6 = Sat. Picks the *next* one, not today.
                  const d = new Date(today);
                  const diff = (target - d.getDay() + 7) % 7 || 7;
                  d.setDate(d.getDate() + diff);
                  return d;
                };
                const fmtChip = (d: Date) =>
                  d.toLocaleDateString("en-US", {
                    month: "short",
                    day: "numeric",
                  });
                const presets = [
                  { label: "TODAY", d: today },
                  { label: "TOMORROW", d: addDays(1) },
                  { label: `FRI · ${fmtChip(nextDow(5))}`, d: nextDow(5) },
                  { label: `SAT · ${fmtChip(nextDow(6))}`, d: nextDow(6) },
                  { label: `+7D · ${fmtChip(addDays(7))}`, d: addDays(7) },
                ];
                return presets.map((p) => {
                  const iso = fmt(p.d);
                  const selected = date === iso;
                  return (
                    <button
                      key={p.label}
                      type="button"
                      onClick={() => handlePrimaryDateChange(iso)}
                      className="mono text-[11px] font-semibold px-3 py-2 min-h-[44px] rounded-lg transition cursor-pointer"
                      style={{
                        letterSpacing: "0.14em",
                        background: selected
                          ? "var(--spark-lime, #14160f)"
                          : "var(--spark-surface-2, #f1f1ec)",
                        color: selected
                          ? "var(--spark-on-accent, #ffffff)"
                          : "var(--spark-text-secondary, rgba(20, 22, 15, 0.8))",
                        border: selected
                          ? "1px solid var(--spark-lime, #14160f)"
                          : "1px solid var(--spark-border, #dcddd5)",
                      }}
                    >
                      {p.label}
                    </button>
                  );
                });
              })()}
            </div>
            <input
              type="date"
              value={date}
              onChange={(e) => handlePrimaryDateChange(e.target.value)}
              className={inputCls}
            />
          </Field>
          {legacyBulkDates && (
            <div
              data-testid="express-repeat-controls"
              className="rounded-lg px-3 py-2.5 space-y-2"
              style={{
                background: "var(--spark-surface-2, #f6f6f2)",
                border: "1px solid var(--spark-border, #dcddd5)",
              }}
            >
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span
                  className="mono text-[10px] font-semibold"
                  style={{
                    letterSpacing: "0.16em",
                    color: "var(--spark-text-meta, rgba(20, 22, 15, 0.62))",
                  }}
                >
                  REPEAT CADENCE (OPTIONAL)
                </span>
                {(repeatCadence !== "none" || extraDates.length > 0) && (
                  <button
                    type="button"
                    data-testid="express-repeat-clear"
                    onClick={clearRepeatCadence}
                    className="text-xs font-semibold underline underline-offset-2 cursor-pointer bg-transparent border-0 min-h-[44px] px-2 inline-flex items-center"
                    style={{
                      color: "var(--spark-flag-ink, #a8340f)",
                    }}
                  >
                    Clear repeat
                  </button>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: "weekly", label: "Weekly" },
                    { id: "biweekly", label: "Every 2 weeks" },
                  ] as const
                ).map((opt) => {
                  const active = repeatCadence === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      data-testid={`express-repeat-${opt.id}`}
                      aria-pressed={active}
                      onClick={() => applyRepeatCadence(opt.id, repeatCount)}
                      className="text-xs font-semibold px-3 py-2 min-h-[44px] rounded-lg transition cursor-pointer"
                      style={{
                        background: active
                          ? "var(--spark-lime, #14160f)"
                          : "#ffffff",
                        color: active
                          ? "var(--spark-on-accent, #ffffff)"
                          : "var(--spark-text, #14160f)",
                        border: active
                          ? "1px solid var(--spark-lime, #14160f)"
                          : "1px solid var(--spark-border, #dcddd5)",
                      }}
                    >
                      {opt.label}
                    </button>
                  );
                })}
                <div
                  className="inline-flex items-center gap-1 pl-1.5 ml-0.5"
                  role="group"
                  aria-label="Repeat occurrence count"
                  style={{
                    borderLeft: "1px solid var(--spark-border, #dcddd5)",
                  }}
                >
                  {EXPRESS_REPEAT_COUNTS.map((n) => {
                    const active = repeatCadence !== "none" && repeatCount === n;
                    return (
                      <button
                        key={n}
                        type="button"
                        data-testid={`express-repeat-count-${n}`}
                        aria-pressed={active}
                        onClick={() =>
                          applyRepeatCadence(
                            repeatCadence === "none" ? "weekly" : repeatCadence,
                            n,
                          )
                        }
                        className="mono text-xs font-semibold px-3 py-2 min-h-[44px] min-w-[44px] rounded-md transition cursor-pointer tab-num"
                        style={{
                          background: active
                            ? "var(--spark-ok-bg, rgba(63, 92, 18, 0.12))"
                            : "#ffffff",
                          color: active
                            ? "var(--spark-ok-ink, #2b4c08)"
                            : "var(--spark-text-secondary, rgba(20, 22, 15, 0.78))",
                          border: active
                            ? "1px solid var(--spark-ok-border, rgba(63, 92, 18, 0.32))"
                            : "1px solid var(--spark-border, #dcddd5)",
                        }}
                      >
                        {n}×
                      </button>
                    );
                  })}
                </div>
              </div>
              {(repeatPreviewText || (repeatCadence !== "none" && !date)) && (
                <p
                  data-testid="express-repeat-preview"
                  className="text-xs font-medium m-0 tab-num"
                  style={{
                    color: repeatPreviewText
                      ? "var(--spark-ok-ink, #2b4c08)"
                      : "var(--spark-text-meta, rgba(20, 22, 15, 0.62))",
                  }}
                >
                  {repeatPreviewText ||
                    "Pick a primary date above to populate repeat dates."}
                </p>
              )}
            </div>
          )}
          {legacyBulkDates && extraDates.map((d, i) => (
            <div key={i} className="flex gap-2">
              <input
                type="date"
                value={d}
                onChange={(e) => {
                  const next = [...extraDates];
                  next[i] = e.target.value;
                  setExtraDates(next);
                }}
                className={inputCls}
              />
              <button
                type="button"
                onClick={() => setExtraDates(extraDates.filter((_, j) => j !== i))}
                className="px-3 rounded-lg text-sm font-medium"
                style={{
                  background: "rgba(210, 72, 27, 0.08)",
                  color: "var(--spark-flag-ink, #a8340f)",
                  border: "1px solid rgba(210, 72, 27, 0.28)",
                }}
              >
                Remove
              </button>
            </div>
          ))}
          {legacyBulkDates && (
          <button
            type="button"
            onClick={() => setExtraDates([...extraDates, ""])}
            className="text-xs font-medium px-3.5 rounded-full inline-flex items-center gap-1.5 cursor-pointer transition"
            style={{
              minHeight: 36,
              background: "var(--spark-surface-2, #f1f1ec)",
              color: "var(--spark-text, #14160f)",
              border: "1px solid var(--spark-border, #c8cac0)",
            }}
          >
            + Another visit at this venue
          </button>
          )}

          <div className="grid grid-cols-2 gap-3">
            <Field label="Start Time *">
              <TimeSlotSelect value={startTime} onChange={setStartTime} />
            </Field>
            <Field label="End Time *">
              <TimeSlotSelect value={endTime} onChange={setEndTime} />
            </Field>
          </div>
            </>
          )}
          <Field label="Time Zone *">
            <select value={timezoneId} onChange={(e) => setTimezoneId(e.target.value)} className={inputCls}>
              <option value="">— Select —</option>
              {timeZones.map((tz) => (
                <option key={tz.id} value={tz.id}>{tz.name}</option>
              ))}
            </select>
          </Field>
        </Card>

        {/* Scheduling — required choice. Tells the Ignite team whether
            this visit is already on the account's calendar or still
            needs to be booked. Pure metadata; doesn't change approval. */}
        <Card id="express-section-scheduling" title="Scheduling *">
          <Field label="Is this already scheduled with the account? *">
            <div className="grid grid-cols-1 gap-2">
              {[
                {
                  value: "already_scheduled",
                  label: "Already scheduled with the account",
                },
                {
                  value: "needs_scheduling",
                  label: "Schedule it for me",
                },
              ].map((opt) => {
                const selected = schedulingStatus === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setSchedulingStatus(opt.value)}
                    className="flex items-center gap-3 px-3 py-2.5 rounded-lg text-left transition"
                    style={{
                      background: selected
                        ? "rgba(20, 22, 15, 0.04)"
                        : "#ffffff",
                      border: selected
                        ? "2px solid var(--spark-lime, #14160f)"
                        : "1px solid var(--spark-border, #dcddd5)",
                    }}
                  >
                    <span
                      className="shrink-0 rounded-full"
                      style={{
                        width: 16,
                        height: 16,
                        border: selected
                          ? "5px solid var(--spark-lime, #14160f)"
                          : "2px solid rgba(20, 22, 15, 0.28)",
                        background: selected ? "#ffffff" : "transparent",
                      }}
                    />
                    <span
                      className="text-sm font-medium"
                      style={{
                        color: selected
                          ? "var(--spark-text, #14160f)"
                          : "var(--spark-text-secondary, rgba(20, 22, 15, 0.82))",
                      }}
                    >
                      {opt.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </Field>
        </Card>

        {/* Request Type + BA count */}
        <Card id="express-section-request" title="Request">
          <Field label="Request Type *">
            <select value={requestTypeId} onChange={(e) => setRequestTypeId(e.target.value)} className={inputCls}>
              <option value="">— Select —</option>
              {requestTypes
                .filter((rt) =>
                  [
                    "retail sampling",
                    "event activation",
                    "on-premise sampling",
                    "on-premise",
                  ].includes((rt.name ?? "").toLowerCase()),
                )
                .map((rt) => (
                  <option key={rt.id} value={rt.id}>
                    {(rt.name ?? "").toLowerCase() === "on-premise"
                      ? "On-Premise Sampling"
                      : rt.name}
                  </option>
                ))}
            </select>
          </Field>
          {isTorch && isOnPremiseRequestType(selectedRequestTypeName) && (
            <Field label="Account Spend Amount *">
              <input
                value={accountSpendAmount}
                onChange={(e) => setAccountSpendAmount(e.target.value)}
                className={inputCls}
                placeholder="$0.00"
                required
              />
            </Field>
          )}
          {isTorch && isEventActivationRequestType(selectedRequestTypeName) && (
            <>
              <Field label="What assets are needed at this event? *">
                <textarea
                  value={eventAssetsNeeded}
                  onChange={(e) => setEventAssetsNeeded(e.target.value)}
                  className={inputCls}
                  rows={3}
                  placeholder="10x10, Barrel Cooler, etc"
                  required
                />
              </Field>
              <Field label="What time is Load-In: *">
                <input
                  value={loadInTime}
                  onChange={(e) => setLoadInTime(e.target.value)}
                  className={inputCls}
                  placeholder="e.g. 8:00 AM"
                  required
                />
              </Field>
              <Field label="Who is the onsite POC: *">
                <input
                  value={onsitePoc}
                  onChange={(e) => setOnsitePoc(e.target.value)}
                  className={inputCls}
                  placeholder="Name and phone or email"
                  required
                />
              </Field>
              <Field label="Any additional details for the team to know? *">
                <textarea
                  value={additionalTeamDetails}
                  onChange={(e) => setAdditionalTeamDetails(e.target.value)}
                  className={inputCls}
                  rows={3}
                  placeholder="Anything the team should know"
                  required
                />
              </Field>
            </>
          )}
          {showBaCount && !multiDateEvent && (
          <Field label="Brand Ambassadors Needed">
            <div className="flex items-center gap-3">
              <button type="button" onClick={() => setBaCount(Math.max(1, baCount - 1))} className="min-h-[44px] min-w-[44px] rounded-lg text-lg font-medium cursor-pointer" style={{ background: "var(--spark-surface-2, #f1f1ec)", border: "1px solid var(--spark-border, #dcddd5)", color: "var(--spark-text, #14160f)" }}>−</button>
              <span className="display text-2xl font-bold tab-num" style={{ minWidth: 40, textAlign: "center", color: "var(--spark-text, #14160f)" }}>{baCount}</span>
              <button type="button" onClick={() => setBaCount(Math.min(20, baCount + 1))} className="min-h-[44px] min-w-[44px] rounded-lg text-lg font-medium cursor-pointer" style={{ background: "var(--spark-surface-2, #f1f1ec)", border: "1px solid var(--spark-border, #dcddd5)", color: "var(--spark-text, #14160f)" }}>+</button>
              <span className="mono text-[10px]" style={{ letterSpacing: "0.18em", color: "var(--spark-text-meta, rgba(20, 22, 15, 0.6))" }}>BAs</span>
            </div>
          </Field>
          )}
        </Card>

        {/* Products */}
        <Card id="express-section-products" title="Products *">
          {productTypes.length > 0 && (
            <div className="flex gap-1.5 flex-wrap mb-2">
              <button
                type="button"
                onClick={() => setSelectedProductTypeId(null)}
                className="mono text-[11px] font-semibold px-3 py-2 min-h-[44px] rounded-md transition cursor-pointer"
                style={{
                  letterSpacing: "0.16em",
                  background: selectedProductTypeId === null ? "var(--spark-lime, #14160f)" : "var(--spark-surface-2, #f1f1ec)",
                  color: selectedProductTypeId === null ? "var(--spark-on-accent, #ffffff)" : "var(--spark-text-secondary, rgba(20, 22, 15, 0.78))",
                  border: selectedProductTypeId === null ? "1px solid var(--spark-lime, #14160f)" : "1px solid var(--spark-border, #dcddd5)",
                }}
              >
                ALL
              </button>
              {productTypes.map((pt) => (
                <button
                  key={pt.id}
                  type="button"
                  onClick={() => setSelectedProductTypeId(pt.id)}
                  className="mono text-[11px] font-semibold px-3 py-2 min-h-[44px] rounded-md transition cursor-pointer"
                  style={{
                    letterSpacing: "0.16em",
                    background: selectedProductTypeId === pt.id ? "var(--spark-lime, #14160f)" : "var(--spark-surface-2, #f1f1ec)",
                    color: selectedProductTypeId === pt.id ? "var(--spark-on-accent, #ffffff)" : "var(--spark-text-secondary, rgba(20, 22, 15, 0.78))",
                    border: selectedProductTypeId === pt.id ? "1px solid var(--spark-lime, #14160f)" : "1px solid var(--spark-border, #dcddd5)",
                  }}
                >
                  {pt.name.toUpperCase()}
                </button>
              ))}
            </div>
          )}
          {products.length > 8 && (
            <input
              type="search"
              value={productQuery}
              onChange={(e) => setProductQuery(e.target.value)}
              placeholder="Filter SKUs by name…"
              aria-label="Filter products"
              className={`${inputCls} mb-2`}
            />
          )}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {(productQuery.trim()
              ? products.filter((p) =>
                  (p.name ?? "")
                    .toLowerCase()
                    .includes(productQuery.trim().toLowerCase()),
                )
              : products
            ).map((p) => {
              const selected = productIds.includes(p.id);
              return (
                <button
                  type="button"
                  key={p.id}
                  aria-pressed={selected}
                  onClick={() => toggleProduct(p.id)}
                  className="rounded-xl overflow-hidden text-left transition cursor-pointer"
                  style={{
                    background: "#ffffff",
                    border: selected ? "2px solid var(--spark-lime, #14160f)" : "1px solid var(--spark-border, #dcddd5)",
                  }}
                >
                  <div className="relative w-full aspect-square" style={{ background: "#f6f6f2" }}>
                    {selected ? (
                      <span
                        aria-hidden
                        className="absolute top-2 right-2 z-10 w-5 h-5 rounded-md flex items-center justify-center text-[11px] font-bold"
                        style={{
                          background: "var(--spark-lime, #14160f)",
                          color: "var(--spark-on-accent, #ffffff)",
                        }}
                      >
                        ✓
                      </span>
                    ) : null}
                    {p.image && !brokenProductImages.includes(p.id) ? (
                      <img
                        src={p.image}
                        alt={p.name}
                        className="absolute inset-0 w-full h-full object-contain p-1.5"
                        onError={() => setBrokenProductImages((cur) => [...cur, p.id])}
                      />
                    ) : (
                      <div className="absolute inset-0 flex items-center justify-center">
                        <span className="text-[11px] font-medium" style={{ color: "var(--spark-text-meta, rgba(20, 22, 15, 0.52))" }}>No image</span>
                      </div>
                    )}
                  </div>
                  <div className="p-2.5">
                    <p className="text-xs font-semibold leading-tight line-clamp-2" style={{ color: "var(--spark-text, #14160f)" }}>{p.name}</p>
                    {p.productType?.name ? (
                      <p className="text-[11.5px] font-medium mt-1" style={{ color: "var(--spark-text-meta, rgba(20, 22, 15, 0.58))" }}>
                        {p.productType.name}
                      </p>
                    ) : null}
                  </div>
                </button>
              );
            })}
          </div>
          {productsLoading && (
            <div
              aria-busy="true"
              aria-label="Loading products"
              className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 mt-2"
            >
              {[0, 1, 2].map((idx) => (
                <div
                  key={idx}
                  className="rounded-xl p-2.5 space-y-2"
                  style={{
                    background: "#fafaf7",
                    border: "1px solid var(--spark-border, #dcddd5)",
                  }}
                >
                  <div
                    className="w-full aspect-square rounded-lg animate-pulse"
                    style={{ background: "#ecece6" }}
                  />
                  <div
                    className="h-3 w-4/5 rounded animate-pulse"
                    style={{ background: "#e4e4dc" }}
                  />
                  <div
                    className="h-2.5 w-1/2 rounded animate-pulse"
                    style={{ background: "#ecece6" }}
                  />
                </div>
              ))}
            </div>
          )}
          {hasMore && !productsLoading && (
            <button
              type="button"
              onClick={loadMore}
              className="text-xs font-semibold px-3 py-2 rounded-lg mt-2 cursor-pointer"
              style={{ background: "var(--spark-surface-2, #f1f1ec)", color: "var(--spark-text, #14160f)", border: "1px solid var(--spark-border, #dcddd5)" }}
            >
              Load more
            </button>
          )}
        </Card>

        {coBrandSiblings.length > 0 && (
          <Card id="express-section-cobrand" title="Multi-brand activation *">
            <CoBrandPicker
              hostName={brandName}
              siblings={coBrandSiblings}
              enabled={multiBrand}
              onEnabledChange={(next) => {
                setMultiBrand(next);
                if (!next) setCoBrandSelection({});
              }}
              selection={coBrandSelection}
              onSelectionChange={setCoBrandSelection}
            />
          </Card>
        )}

        {showTorchNonActiveFields && (
          <Card id="express-section-nonactive" title="Non-active product *">
            <Field label="Is Non-Active Product Required? *">
              <div className="grid grid-cols-1 gap-2">
                {[
                  { value: "yes", label: "Yes" },
                  { value: "no", label: "No" },
                ].map((opt) => {
                  const selected = nonActiveProductRequired === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setNonActiveProductRequired(opt.value)}
                      className="flex items-center gap-3 px-3 py-2.5 rounded-lg text-left transition"
                      style={{
                        background: selected
                          ? "rgba(20, 22, 15, 0.04)"
                          : "#ffffff",
                        border: selected
                          ? "2px solid var(--spark-lime, #14160f)"
                          : "1px solid var(--spark-border, #dcddd5)",
                      }}
                    >
                      <span
                        className="shrink-0 rounded-full"
                        style={{
                          width: 16,
                          height: 16,
                          border: selected
                            ? "5px solid var(--spark-lime, #14160f)"
                            : "2px solid rgba(20, 22, 15, 0.28)",
                          background: selected ? "#ffffff" : "transparent",
                        }}
                      />
                      <span
                        className="text-sm font-medium"
                        style={{
                          color: selected
                            ? "var(--spark-text, #14160f)"
                            : "var(--spark-text-secondary, rgba(20, 22, 15, 0.82))",
                        }}
                      >
                        {opt.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </Field>
            <Field label="How many cases to be shipped?">
              <input
                type="number"
                min={0}
                step={1}
                inputMode="numeric"
                value={casesToBeShipped}
                onChange={(e) => setCasesToBeShipped(e.target.value)}
                className={inputCls}
                placeholder="Optional"
              />
            </Field>
          </Card>
        )}

        {/* Requestor */}
        <Card id="express-section-your-info" title="Your info">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div id="express-field-requestor-name" className="scroll-mt-24">
            <Field label="Your Name *">
              <input
                value={requestorName}
                onChange={(e) => setRequestorName(e.target.value)}
                className={inputCls}
                placeholder="Full name"
                autoComplete="name"
                required
              />
            </Field>
            </div>
            <div id="express-field-requestor-email" className="scroll-mt-24">
            <Field label="Your Email *">
              <input
                type="email"
                value={requestorEmail}
                onChange={(e) => setRequestorEmail(e.target.value)}
                className={inputCls}
                placeholder="you@distributor.com"
                autoComplete="email"
                required
              />
            </Field>
            </div>
          </div>
          <Field label="Your Phone (optional)">
            <input
              type="tel"
              value={requestorPhone}
              onChange={(e) => setRequestorPhone(e.target.value)}
              className={inputCls}
              placeholder="(555) 123-4567"
              autoComplete="tel"
            />
          </Field>
          <Field label="Distributor (optional)">
            <div className="relative">
              <input
                value={distributorQ}
                onChange={(e) => {
                  setDistributorQ(e.target.value);
                  // Treat any typed text as a free-form name so we still
                  // capture independents — backend dedupes by id where
                  // it matches.
                  setDistributorName(e.target.value);
                  setDistributorId("");
                }}
                className={inputCls}
                placeholder="Start typing — RNDC, Southern Glazer's, Breakthru…"
                autoComplete="off"
              />
              {distributorMatches.length > 0 && distributorQ && !distributorId && (
                <div
                  className="absolute left-0 right-0 z-30 mt-1 rounded-xl overflow-hidden"
                  style={{
                    background: "#ffffff",
                    border: "1px solid var(--spark-border, #dcddd5)",
                    boxShadow: "0 12px 28px rgba(20, 22, 15, 0.12)",
                  }}
                >
                  {distributorMatches.map((d) => (
                    <button
                      type="button"
                      key={d.id}
                      onMouseDown={(e) => {
                        e.preventDefault();
                        setDistributorId(String(d.id));
                        setDistributorName(d.name);
                        setDistributorQ(d.name);
                      }}
                      className="block w-full text-left px-3 py-2.5 hover:bg-black/[0.03]"
                      style={{
                        color: "var(--spark-text, #14160f)",
                        borderTop: "1px solid var(--spark-hairline, rgba(20, 22, 15, 0.08))",
                      }}
                    >
                      <div className="text-sm font-semibold">{d.name}</div>
                      {d.location?.state?.name && (
                        <div
                          className="mono text-[10px] mt-0.5"
                          style={{
                            letterSpacing: "0.12em",
                            color: "var(--spark-text-meta, rgba(20, 22, 15, 0.58))",
                          }}
                        >
                          {d.location.state.name.toUpperCase()}
                        </div>
                      )}
                    </button>
                  ))}
                </div>
              )}
              {distributorQ &&
                distributorMatches.length === 0 &&
                !distributorId && (
                  <p
                    className="mono text-[10px] mt-1"
                    style={{
                      letterSpacing: "0.14em",
                      color: "var(--spark-text-meta, rgba(20, 22, 15, 0.6))",
                    }}
                  >
                    NO MATCH — we'll save "{distributorQ}" as typed.
                  </p>
                )}
            </div>
          </Field>
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <label className="flex items-center gap-2.5 cursor-pointer select-none">
              <input
                type="checkbox"
                data-testid="express-remember-contact"
                checked={rememberContact}
                onChange={(e) => setRememberContact(e.target.checked)}
                className="h-4 w-4 rounded cursor-pointer"
                style={{ accentColor: "var(--spark-lime, #14160f)" }}
              />
              <span
                className="text-xs font-medium"
                style={{
                  color: "var(--spark-text-secondary, rgba(20, 22, 15, 0.78))",
                }}
              >
                Remember my contact &amp; distributor on this device
              </span>
            </label>
            {(rememberContact ||
              requestorName ||
              requestorEmail ||
              requestorPhone) ? (
              <button
                type="button"
                onClick={() => {
                  clearRememberedExpressContact();
                  setRememberContact(false);
                  setRequestorName("");
                  setRequestorEmail("");
                  setRequestorPhone("");
                  setDistributorId("");
                  setDistributorName("");
                  setDistributorQ("");
                }}
                className="text-xs font-semibold underline cursor-pointer bg-transparent border-0 p-1"
                style={{
                  color: "var(--spark-text-meta, rgba(20, 22, 15, 0.65))",
                }}
              >
                Clear saved info
              </button>
            ) : null}
          </div>
        </Card>

        {/* Collapsible optional store contacts & notes */}
        {(() => {
          const filledOptionalCount = [
            storeContact,
            storeManagerName,
            storeManagerPhone,
            notes,
          ].filter((v) => v.trim().length > 0).length;
          return (
            <div
              className="rounded-xl overflow-hidden"
              style={{
                background: "var(--spark-surface, #ffffff)",
                border: "1px solid var(--spark-border, #dcddd5)",
              }}
            >
              <button
                type="button"
                data-testid="express-optional-section-toggle"
                aria-expanded={optionalOpen}
                onClick={() => setOptionalOpen((prev) => !prev)}
                className="w-full px-4 py-3 flex items-center justify-between gap-2 text-left cursor-pointer bg-transparent border-0"
              >
                <span className="flex items-center gap-2 min-w-0">
                  <span
                    className="text-xs font-medium"
                    style={{ color: "var(--spark-text-meta, rgba(20, 22, 15, 0.68))" }}
                  >
                    Optional logistics, store contacts &amp; notes
                  </span>
                  {filledOptionalCount > 0 ? (
                    <span
                      className="text-[11px] font-semibold px-2 py-0.5 rounded-full tab-num"
                      style={{
                        background: "var(--spark-ok-bg, rgba(63, 92, 18, 0.11))",
                        color: "var(--spark-ok-ink, #2b4c08)",
                      }}
                    >
                      {filledOptionalCount} added
                    </span>
                  ) : null}
                </span>
                <ChevronDown
                  size={15}
                  strokeWidth={1.75}
                  aria-hidden="true"
                  className={`shrink-0 transition-transform duration-150 ${optionalOpen ? "rotate-180" : ""}`}
                  style={{ color: "var(--spark-text-meta, rgba(20, 22, 15, 0.6))" }}
                />
              </button>
              {optionalOpen ? (
                <div
                  className="px-4 pb-4 pt-2 space-y-2.5"
                  style={{ borderTop: "1px solid var(--spark-hairline, rgba(20, 22, 15, 0.08))" }}
                >
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <Field label="Store Contact (optional)">
                      <input
                        value={storeContact}
                        onChange={(e) => setStoreContact(e.target.value)}
                        className={inputCls}
                      />
                    </Field>
                    <Field label="Store Manager (optional)">
                      <input
                        value={storeManagerName}
                        onChange={(e) => setStoreManagerName(e.target.value)}
                        className={inputCls}
                      />
                    </Field>
                  </div>
                  <Field label="Store Manager Phone (optional)">
                    <input
                      value={storeManagerPhone}
                      onChange={(e) => setStoreManagerPhone(e.target.value)}
                      className={inputCls}
                    />
                  </Field>
                  <Field label="Notes (optional)">
                    <textarea
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      className={inputCls}
                      rows={3}
                      placeholder="Anything our team should know? (PO #, parking, dock access)"
                    />
                  </Field>
                </div>
              ) : null}
            </div>
          );
        })()}

        {error && (
          <div
            className="rounded-xl p-3 text-sm font-medium"
            style={{
              background: "rgba(210, 72, 27, 0.08)",
              border: "1px solid rgba(210, 72, 27, 0.3)",
              color: "var(--spark-flag-ink, #a8340f)",
            }}
          >
            {error}
          </div>
        )}
        {/* Sticky submit & mobile (< lg) live booking summary */}
        <div
          role="region"
          aria-label="Booking summary and submit"
          className="sticky bottom-0 -mx-1 sm:mx-0 px-3 pt-3 flex items-center justify-between gap-3"
          style={{
            background: "rgba(246, 246, 242, 0.94)",
            backdropFilter: "blur(12px)",
            WebkitBackdropFilter: "blur(12px)",
            borderTop: "1px solid var(--spark-border, #dcddd5)",
            paddingBottom: "calc(0.75rem + env(safe-area-inset-bottom, 0px))",
          }}
        >
          <div className="min-w-0 flex-1">
            <p
              className="lg:hidden text-xs font-semibold truncate"
              style={{ color: "var(--spark-text, #14160f)" }}
            >
              {venue.trim() || "Select a venue"}
              {" · "}
              <span
                className="font-normal tab-num"
                style={{ color: "var(--spark-text-secondary, rgba(20, 22, 15, 0.72))" }}
              >
                {multiDateEvent
                  ? listedVisits > 0
                    ? `${listedVisits} ${listedVisits === 1 ? "date" : "dates"}`
                    : "Pick dates"
                  : date
                    ? `${date}${startTime && endTime ? ` ${startTime}–${endTime}` : ""}${allDates.length > 1 ? ` +${allDates.length - 1}` : ""}`
                    : "Pick date"}
              </span>
            </p>
            <div
              className="mono text-[10px] font-medium flex flex-wrap items-center gap-x-1.5 gap-y-0.5 tab-num"
              style={{
                letterSpacing: "0.14em",
                color: "var(--spark-text-meta, rgba(20, 22, 15, 0.66))",
              }}
            >
              <span>
                {listedVisits > 1 ? `${listedVisits} VISITS · ` : ""}
                {`${productIds.length} ${productIds.length === 1 ? "SKU" : "SKUs"}`}
                {showBaCount ? ` · ${baCount} BAs` : ""}
              </span>
              {submitBlocker ? (
                <button
                  type="button"
                  data-testid="express-mobile-blocker-jump"
                  onClick={() => {
                    setSubmitAttempted(true);
                    const blocker = firstBlockerTarget();
                    if (blocker) {
                      setError(blocker.message);
                      focusExpressTarget(blocker.targetId);
                    }
                  }}
                  className="inline-flex items-center min-h-[44px] -my-3 px-1.5 underline underline-offset-2 font-semibold cursor-pointer bg-transparent border-0"
                  style={{
                    letterSpacing: "0.12em",
                    color: "var(--spark-flag-ink, #a8340f)",
                  }}
                >
                  Needs {submitBlocker}
                </button>
              ) : null}
            </div>
          </div>
          <button
            type="submit"
            disabled={submitting}
            className="px-4 sm:px-5 py-2.5 min-h-[44px] rounded-lg text-sm font-semibold transition shrink-0 whitespace-nowrap cursor-pointer"
            style={{
              background: "var(--spark-lime, #14160f)",
              color: "var(--spark-on-accent, #ffffff)",
              opacity: submitting ? 0.5 : canSubmit ? 1 : 0.84,
            }}
          >
            {submitting ? "Submitting…" : listedVisits > 1 ? `Submit ${listedVisits} Requests` : "Submit Request"}
          </button>
        </div>
      </form>

      {/* Desktop sticky live activation summary rail */}
      <aside
        aria-label="Live activation summary"
        className="hidden lg:block sticky top-24 rounded-xl p-5 space-y-4"
        style={{
          background: "#ffffff",
          border: "1px solid var(--spark-border, #dcddd5)",
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5">
          <p
            className="mono text-[10px] font-semibold min-w-0 leading-snug"
            style={{
              letterSpacing: "0.12em",
              color: "var(--spark-text-meta, rgba(20, 22, 15, 0.64))",
            }}
          >
            LIVE ACTIVATION SUMMARY
          </p>
          <span
            className="text-[10px] font-semibold px-2 py-0.5 rounded-md whitespace-nowrap shrink-0"
            style={{
              background: canSubmit
                ? "var(--spark-ok-bg, rgba(63, 92, 18, 0.11))"
                : "var(--spark-surface-2, #f1f1ec)",
              color: canSubmit
                ? "var(--spark-ok-ink, #2b4c08)"
                : "var(--spark-text-secondary, rgba(20, 22, 15, 0.76))",
              border: canSubmit
                ? "1px solid var(--spark-ok-border, rgba(63, 92, 18, 0.28))"
                : "1px solid var(--spark-border, #dcddd5)",
            }}
          >
            {canSubmit ? "Ready" : submitBlocker ? `Needs ${submitBlocker}` : "Draft"}
          </span>
        </div>

        <div className="space-y-3 text-xs">
          <div
            className="pb-3 space-y-1"
            style={{ borderBottom: "1px solid var(--spark-hairline, rgba(20, 22, 15, 0.09))" }}
          >
            <p className="text-[11px]" style={{ color: "var(--spark-text-meta, rgba(20, 22, 15, 0.58))" }}>
              Venue & address
            </p>
            <p className="font-semibold text-sm" style={{ color: "var(--spark-text, #14160f)" }}>
              {venue.trim() || "Select or enter a venue"}
            </p>
            <p className="leading-snug" style={{ color: "var(--spark-text-secondary, rgba(20, 22, 15, 0.72))" }}>
              {address.trim() || "Full street, city, state & 5-digit ZIP"}
            </p>
            {address.trim() ? (
              <p
                className="text-[11px] font-medium pt-0.5"
                style={{
                  color: addressComplete
                    ? "var(--spark-ok-ink, #2b4c08)"
                    : "var(--spark-flag-ink, #a8340f)",
                }}
              >
                {addressComplete
                  ? "✓ 5-digit ZIP verified"
                  : "Include 5-digit ZIP code"}
              </p>
            ) : null}
          </div>

          <div
            className="pb-3 space-y-1"
            style={{ borderBottom: "1px solid var(--spark-hairline, rgba(20, 22, 15, 0.09))" }}
          >
            <p className="text-[11px]" style={{ color: "var(--spark-text-meta, rgba(20, 22, 15, 0.58))" }}>
              Schedule & timezone
            </p>
            <p className="font-semibold tab-num" style={{ color: "var(--spark-text, #14160f)" }}>
              {multiDateEvent
                ? listedVisits > 0
                  ? `${listedVisits} activation date${listedVisits === 1 ? "" : "s"}`
                  : "Add activation date(s)"
                : allDates.length > 1
                  ? `${allDates.length} dates (${allDates[0]} +${allDates.length - 1})`
                  : date || "Pick visit date"}
            </p>
            {!multiDateEvent && startTime && endTime ? (
              <p className="tab-num" style={{ color: "var(--spark-text-secondary, rgba(20, 22, 15, 0.72))" }}>
                {startTime} – {endTime}
              </p>
            ) : null}
            <p className="text-[11px]" style={{ color: "var(--spark-text-meta, rgba(20, 22, 15, 0.6))" }}>
              {selectedTimezoneName || "Timezone auto-detects from address"}
            </p>
          </div>

          <div
            className="pb-3 space-y-1"
            style={{ borderBottom: "1px solid var(--spark-hairline, rgba(20, 22, 15, 0.09))" }}
          >
            <p className="text-[11px]" style={{ color: "var(--spark-text-meta, rgba(20, 22, 15, 0.58))" }}>
              Format & staffing
            </p>
            <p className="font-semibold" style={{ color: "var(--spark-text, #14160f)" }}>
              {selectedRequestTypeName || "Choose request format"}
            </p>
            <p className="tab-num" style={{ color: "var(--spark-text-secondary, rgba(20, 22, 15, 0.72))" }}>
              {showBaCount ? `${baCount} brand ambassador${baCount === 1 ? "" : "s"}` : "Standard team"}
              {schedulingStatus
                ? schedulingStatus === "already_scheduled"
                  ? " · Booked with store"
                  : " · Ignite books store"
                : ""}
            </p>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <p className="text-[11px]" style={{ color: "var(--spark-text-meta, rgba(20, 22, 15, 0.58))" }}>
                Selected SKUs
              </p>
              <span className="tab-num font-semibold" style={{ color: "var(--spark-text, #14160f)" }}>
                {productIds.length}
              </span>
            </div>
            {selectedProductLabels.length > 0 ? (
              <div className="flex flex-wrap gap-1.5 pt-0.5">
                {selectedProductLabels.slice(0, 6).map((name, idx) => (
                  <span
                    key={`${name}-${idx}`}
                    className="px-2 py-0.5 rounded-md text-[11px] font-medium truncate max-w-full"
                    style={{
                      background: "var(--spark-surface-2, #f1f1ec)",
                      border: "1px solid var(--spark-border, #dcddd5)",
                      color: "var(--spark-text, #14160f)",
                    }}
                  >
                    {name}
                  </span>
                ))}
                {selectedProductLabels.length > 6 ? (
                  <span className="text-[11px] tab-num" style={{ color: "var(--spark-text-meta, rgba(20, 22, 15, 0.6))" }}>
                    +{selectedProductLabels.length - 6} more
                  </span>
                ) : null}
              </div>
            ) : (
              <p style={{ color: "var(--spark-text-meta, rgba(20, 22, 15, 0.6))" }}>
                Pick at least 1 product to sample
              </p>
            )}
          </div>
        </div>
      </aside>
      </div>

      {/* Submission-success modal. Routed-to RMM name pulled from the
          createRequestByUrl response. */}
      {confirmation && (
        <SparkOverlay
          open
          onClose={() => setConfirmation(null)}
          size="md"
          label="Request confirmation"
        >
          <div className="overflow-hidden -m-6 rounded-xl" style={{ background: "#ffffff" }}>
            {/* Status band */}
            <div
              style={{
                padding: "14px 22px",
                background: "var(--spark-ok-bg, rgba(63, 92, 18, 0.1))",
                borderBottom: "1px solid var(--spark-ok-border, rgba(63, 92, 18, 0.24))",
                display: "flex",
                alignItems: "center",
                gap: 10,
              }}
            >
              <span
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: 999,
                  background: "var(--spark-ok-ink, #2b4c08)",
                }}
              />
              <span
                className="mono text-[10px] font-semibold"
                style={{
                  letterSpacing: "0.2em",
                  color: "var(--spark-ok-ink, #2b4c08)",
                }}
              >
                {confirmation.approved
                  ? "REQUEST RECEIVED · APPROVED"
                  : "REQUEST RECEIVED · PENDING APPROVAL"}
              </span>
            </div>

            <div className="p-6">
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <h2
                    className="display text-2xl font-bold"
                    style={{
                      letterSpacing: "-0.02em",
                      lineHeight: 1.1,
                      color: "var(--spark-text, #14160f)",
                    }}
                  >
                    Thanks, {confirmation.requestorName}.
                  </h2>
                  <p
                    className="text-sm mt-3"
                    style={{
                      color: "var(--spark-text-secondary, rgba(20, 22, 15, 0.78))",
                      lineHeight: 1.55,
                    }}
                  >
                    {confirmation.approved ? (
                      confirmation.count === 1 ? (
                        "Your request is approved. A confirmation email is on its way."
                      ) : (
                        `${confirmation.count} requests are approved. Confirmation emails are on their way.`
                      )
                    ) : (
                      <>
                        {confirmation.count === 1
                          ? "Your request has been submitted."
                          : `${confirmation.count} requests have been submitted.`}{" "}
                        {confirmation.routedTo ? (
                          <>
                            They've been routed to{" "}
                            <strong style={{ color: "var(--spark-text, #14160f)" }}>
                              {confirmation.routedTo}
                            </strong>{" "}
                            for review.
                          </>
                        ) : (
                          <>It's been routed to the {brandName} RMM for review.</>
                        )}
                      </>
                    )}
                  </p>
                </div>
                <ExpressConfirmationChannelSpot
                  requestTypeName={confirmation.requestTypeName}
                  casesToBeShipped={confirmation.submittedSetup.casesToBeShipped}
                />
              </div>

              <div
                className="mt-5 rounded-xl p-4 space-y-1.5"
                style={{
                  background: "var(--spark-surface-2, #f6f6f2)",
                  border: "1px solid var(--spark-border, #dcddd5)",
                }}
              >
                <p
                  className="mono text-[10px] font-semibold"
                  style={{
                    letterSpacing: "0.18em",
                    color: "var(--spark-text-meta, rgba(20, 22, 15, 0.62))",
                  }}
                >
                  WHAT HAPPENS NEXT
                </p>
                <ol
                  className="text-sm space-y-1.5 mt-2"
                  style={{
                    paddingLeft: 18,
                    color: "var(--spark-text-secondary, rgba(20, 22, 15, 0.84))",
                    lineHeight: 1.55,
                  }}
                >
                  {confirmation.approved ? (
                    <>
                      <li>Ignite staffs a brand ambassador for the activation.</li>
                      <li>A calendar invite goes to you and the brand POC.</li>
                    </>
                  ) : (
                    <>
                      <li>The brand reviews and approves or declines.</li>
                      <li>You'll get an email the moment a decision is made.</li>
                      <li>
                        If approved, a calendar invite goes to you and the brand
                        POC automatically.
                      </li>
                    </>
                  )}
                </ol>
              </div>

              {!confirmation.approved && (
                <p
                  className="mono text-[10px] mt-4 text-center"
                  style={{
                    letterSpacing: "0.16em",
                    color: "var(--spark-text-meta, rgba(20, 22, 15, 0.58))",
                  }}
                >
                  MOST APPROVALS COME THROUGH WITHIN 24–48 HOURS
                </p>
              )}

              {/* Next-step paths. Submitting more from the public link is a
                  common pattern — distributor reps often have 5–10 venues to
                  schedule in one sitting with the same SKUs and shift setup. */}
              <div className="mt-5 space-y-2">
                <button
                  type="button"
                  data-testid="express-next-venue-keep-setup"
                  onClick={() => {
                    const snap = confirmation.submittedSetup;
                    // Reset venue, store, address, coords, and dates
                    setVenue("");
                    setAddress("");
                    clearStoreAccount();
                    setLatitude(null);
                    setLongitude(null);
                    setStoreContact("");
                    setStoreManagerName("");
                    setStoreManagerPhone("");
                    setTimezoneId("");
                    setDate("");
                    setExtraDates([]);
                    setRepeatCadence("none");
                    setVisitSlots([
                      {
                        date: "",
                        startTime: snap.startTime || "12:00",
                        endTime: snap.endTime || "16:00",
                      },
                    ]);
                    // Preserve SKUs, staffing, time window, notes, scheduling, contact & distributor
                    setProductIds(snap.productIds);
                    setProductNameById(snap.productNameById);
                    setSelectedProductTypeId(snap.selectedProductTypeId);
                    setBaCount(snap.baCount);
                    setStartTime(snap.startTime);
                    setEndTime(snap.endTime);
                    setRequestTypeId(snap.requestTypeId);
                    setNotes(snap.notes);
                    setSchedulingStatus(snap.schedulingStatus);
                    setMultiBrand(snap.multiBrand);
                    setCoBrandSelection(snap.coBrandSelection);
                    setNonActiveProductRequired(snap.nonActiveProductRequired);
                    setCasesToBeShipped(snap.casesToBeShipped);
                    setAccountSpendAmount(snap.accountSpendAmount);
                    setEventAssetsNeeded(snap.eventAssetsNeeded);
                    setLoadInTime(snap.loadInTime);
                    setOnsitePoc(snap.onsitePoc);
                    setAdditionalTeamDetails(snap.additionalTeamDetails);
                    setRequestorName(snap.requestorName);
                    setRequestorEmail(snap.requestorEmail);
                    setRequestorPhone(snap.requestorPhone);
                    setDistributorQ(snap.distributorQ);
                    setDistributorId(snap.distributorId);
                    setDistributorName(snap.distributorName);
                    setDraftGateOpen(true);
                    setConfirmation(null);
                    window.scrollTo({ top: 0, behavior: "smooth" });
                  }}
                  className="w-full px-4 py-2.5 rounded-lg text-sm font-semibold cursor-pointer transition hover:opacity-90"
                  style={{
                    background: "var(--spark-lime, #14160f)",
                    color: "var(--spark-on-accent, #ffffff)",
                  }}
                >
                  + Next venue (keep SKUs &amp; setup)
                </button>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const snap = confirmation.submittedSetup;
                      setVenue(snap.venue);
                      setAddress(snap.address);
                      setLatitude(snap.latitude);
                      setLongitude(snap.longitude);
                      setStoreQ(snap.storeQ);
                      pickedStoreRef.current = snap.pickedStore?.id ?? null;
                      setPickedStore(snap.pickedStore);
                      setStoreContact(snap.storeContact);
                      setStoreManagerName(snap.storeManagerName);
                      setStoreManagerPhone(snap.storeManagerPhone);
                      setTimezoneId(snap.timezoneId);
                      setDate("");
                      setExtraDates([]);
                      setRepeatCadence("none");
                      setVisitSlots([
                        {
                          date: "",
                          startTime: snap.startTime || "12:00",
                          endTime: snap.endTime || "16:00",
                        },
                      ]);
                      setProductIds(snap.productIds);
                      setProductNameById(snap.productNameById);
                      setSelectedProductTypeId(snap.selectedProductTypeId);
                      setBaCount(snap.baCount);
                      setStartTime(snap.startTime);
                      setEndTime(snap.endTime);
                      setRequestTypeId(snap.requestTypeId);
                      setNotes(snap.notes);
                      setSchedulingStatus(snap.schedulingStatus);
                      setMultiBrand(snap.multiBrand);
                      setCoBrandSelection(snap.coBrandSelection);
                      setNonActiveProductRequired(snap.nonActiveProductRequired);
                      setCasesToBeShipped(snap.casesToBeShipped);
                      setDraftGateOpen(true);
                      setConfirmation(null);
                      window.scrollTo({ top: 0, behavior: "smooth" });
                    }}
                    className="px-4 py-2.5 rounded-lg text-sm font-semibold cursor-pointer"
                    style={{
                      background: "#ffffff",
                      color: "var(--spark-text, #14160f)",
                      border: "1px solid var(--spark-border, #dcddd5)",
                    }}
                  >
                    + Add another visit (same venue)
                  </button>
                  <button
                    type="button"
                    data-testid="express-start-fresh"
                    onClick={() => {
                      setVenue("");
                      setAddress("");
                      clearStoreAccount();
                      setLatitude(null);
                      setLongitude(null);
                      setTimezoneId("");
                      setDate("");
                      setExtraDates([]);
                      setRepeatCadence("none");
                      setVisitSlots([
                        { date: "", startTime: "12:00", endTime: "16:00" },
                      ]);
                      setStartTime("12:00");
                      setEndTime("16:00");
                      setStoreContact("");
                      setStoreManagerName("");
                      setStoreManagerPhone("");
                      setProductIds([]);
                      setSelectedProductTypeId(null);
                      setBaCount(1);
                      setMultiBrand(null);
                      setCoBrandSelection({});
                      setNotes("");
                      setSchedulingStatus("");
                      setNonActiveProductRequired("");
                      setCasesToBeShipped("");
                      setAccountSpendAmount("");
                      setEventAssetsNeeded("");
                      setLoadInTime("");
                      setOnsitePoc("");
                      setAdditionalTeamDetails("");
                      setDraftGateOpen(true);
                      setConfirmation(null);
                      window.scrollTo({ top: 0, behavior: "smooth" });
                    }}
                    className="px-4 py-2.5 rounded-lg text-sm font-semibold cursor-pointer"
                    style={{
                      background: "#ffffff",
                      color: "var(--spark-text, #14160f)",
                      border: "1px solid var(--spark-border, #dcddd5)",
                    }}
                  >
                    Start fresh request
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => setConfirmation(null)}
                  className="w-full px-5 py-2 rounded-lg text-xs font-semibold cursor-pointer"
                  style={{
                    background: "var(--spark-surface-2, #f1f1ec)",
                    color: "var(--spark-text-secondary, rgba(20, 22, 15, 0.78))",
                    border: "1px solid var(--spark-border, #dcddd5)",
                  }}
                >
                  Done — close this
                </button>
              </div>
            </div>
          </div>
        </SparkOverlay>
      )}
    </>
  );
}

export default function SparkPublicExpressForm() {
  const { tenantSlug } = useParams();
  return (
    <SparkFormLayout slug={tenantSlug ?? ""}>
      <ExpressFormBody />
    </SparkFormLayout>
  );
}

const inputCls =
  "w-full rounded-lg px-3 py-2 text-[15px] focus:outline-none focus:ring-2 spark-input";

/**
 * Normalize a "H:MM"/"HH:MM" time to a zero-padded "HH:MM".
 *
 * Replaces the old `(hhmm || "12:00").padEnd(5, "0")`, which padded the
 * wrong end: a single-digit-hour value like "9:30" became "9:300"
 * (length 4 → 5 by appending a trailing "0") — a corrupt time. Padding
 * the HOUR keeps "9:30" → "09:30" and leaves "11:00" untouched. Falls
 * back to noon for blank/garbage so a missing slot can't poison the
 * timestamp.
 */
const normalizeHourMinute = (hhmm: string): string => {
  const match = (hhmm || "").trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return "12:00";
  return `${match[1].padStart(2, "0")}:${match[2]}`;
};

// Time-slot picker moved to a shared component used here + on the
// internal /requests/create form. Local thin wrapper keeps the
// inputCls binding so the visual styling stays in sync with the rest
// of this form.
const TimeSlotSelect: React.FC<{
  value: string;
  onChange: (v: string) => void;
}> = ({ value, onChange }) => (
  <SharedTimeSlotSelect
    value={value}
    onChange={onChange}
    className={inputCls}
  />
);

const Field: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <label className="block">
    <span
      className="text-[13px] font-medium block mb-1.5"
      style={{
        letterSpacing: "-0.005em",
        color: "#14160f",
      }}
    >
      {label}
    </span>
    {children}
  </label>
);

const Card: React.FC<{ id?: string; title: string; children: React.ReactNode }> = ({
  id,
  title,
  children,
}) => (
  <div
    id={id}
    className="rounded-xl px-4 py-4 space-y-2.5 scroll-mt-24"
    style={{
      background: "var(--spark-surface, #ffffff)",
      border: "1px solid var(--spark-border, #dcddd5)",
    }}
  >
    <p
      className="text-xs font-medium"
      style={{
        color: "var(--spark-text-meta, rgba(20, 22, 15, 0.62))",
      }}
    >
      {title}
    </p>
    {children}
  </div>
);
