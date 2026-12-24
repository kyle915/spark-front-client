import {
  lazy,
  Suspense,
  useEffect,
  useRef,
  useState,
} from "react";
import { Calendar, MapPin, X } from "lucide-react";
import { reportFieldIssue } from "./fieldIssues";
import {
  looksLikeAddress,
  newLocationNote,
  rankMatchingStores,
  storeDistanceMiles,
  storeNameForPicker,
  type StoreSuggestion,
} from "./storeSuggestions";
import {
  decideStoreProximity,
  formatMilesForConfirm,
  geocodeStoreAddress,
  haversineMiles,
  isFiniteLatLng,
  proximityConfirmCopy,
  proximityIdentifyFields,
  type LatLng,
} from "./storeProximity";
import {
  CHECKIN_MAX_FUTURE_DAYS,
  CHECKIN_MAX_PAST_DAYS,
  apiOrigin,
  clearIdentity,
  fmtDay,
  fmtTime,
  normalizePlace,
  readIdentity,
  shiftedISO,
  todayISO,
  writeIdentity,
} from "./checkinHelpers";
import { ClearSavedInfoButton, SavedPersonRow } from "./SavedPersonRow";
import { timedFetch } from "./timedFetch";
import type {
  EventTypeOption,
  StoreOption,
  UnfiledShift,
} from "./checkinTypes";
import {
  card,
  errText,
  h2,
  input,
  label,
  primaryBtn,
  safeButtonAccent,
  secondaryBtn,
} from "./checkinStyles";
import {
  readCachedContext,
} from "./offlineClock";
import {
  IDENTIFY_OFFLINE_NO_CACHE,
  IDENTIFY_OFFLINE_QUEUED,
  flushPendingIdentify,
  writePendingIdentify,
} from "./offlineIdentify";
import {
  clearChosenShiftDate,
  clearPastRecapIntent,
  eventCalendarDate,
  FORGOT_PAST_RECAP_CTA,
  FORGOT_PAST_RECAP_HINT,
  readChosenShiftDate,
  readPastRecapIntent,
  shiftDateForFindOrCreate,
  writeChosenShiftDate,
  writePastRecapIntent,
  writeSkipClockSession,
} from "./leftoverCheckin";
import {
  hasLookupPhone,
  IDENTITY_ASK_HINT,
  identityAskQuestion,
  identityConfirmHint,
  isUsCellPhone,
  PHONE_INCOMPLETE_ERROR,
  TODAY_RECAP_ELSEWHERE,
  lookupShiftsByPhone,
  resumeOpenShift,
  type OpenShift,
} from "./checkinSession";
import { PREVIEW_BUTTON_HINT, RecapPreviewButton } from "./RecapPreviewButton";
import {
  SHIFT_LATER_BACK,
  SHIFT_LATER_BODY,
  SHIFT_LATER_TITLE,
  SHIFT_TODAY_HINT,
  SHIFT_TODAY_NO,
  SHIFT_TODAY_YES,
  needsShiftTodayConfirm,
  shiftTodayQuestion,
} from "./shiftTodayConfirm";
import {
  PLAN_GIG_MISSING_ERROR,
  PLAN_GIG_NONE,
  fetchPlanGigs,
  keepPlanGigAnswer,
  pickedPlanGig,
  planGigUnanswered,
  type PlanGig,
} from "./planGigs";
import {
  eventTypeSkipsIdentifyLocation,
  eventTypesUseDescriptorPicker,
  programDescription,
  programLabel,
} from "./eventTypeDescriptor";
import {
  PROGRAM_MISSING_ERROR,
  PROGRAM_STEP_TITLE,
  STORE_NAME_REQUIRED_ERROR,
  identifyPlaceKind,
  identifySubmitLabel,
  prefersReducedMotion,
  programPickerPrompt,
  programRequiredHint,
  revealProgramPicker,
  storeNameRequired,
} from "./programPickerGate";
import { CodeShakeBox } from "@/motion/CopyMorphButton";

const PlanGigPicker = lazy(() => import("./PlanGigPicker"));
const LocationPermissionModal = lazy(
  () => import("@/shared/LocationPermissionModal"),
);


function CheckinStoreSuggestions({
  hits,
  onPick,
  typed,
  onKeepTyped,
  gps,
}: {
  hits: StoreSuggestion[];
  onPick: (store: StoreSuggestion) => void;
  /** What the person typed; with `onKeepTyped`, offered as "not listed". */
  typed?: string;
  onKeepTyped?: () => void;
  gps?: LatLng | null;
}) {
  if (hits.length === 0) return null;
  return (
    <div
      role="listbox"
      style={{
        marginTop: 6,
        border: "1px solid rgba(0,0,0,0.12)",
        borderRadius: "var(--spark-radius-control)",
        overflow: "hidden",
        background: "#fff",
        boxShadow: "0 8px 20px rgba(0,0,0,0.08)",
      }}
    >
      {hits.map((store) => {
        const label = storeNameForPicker(store) || store.address;
        const dist = storeDistanceMiles(store, gps);
        const nearby = dist !== null && dist <= 0.75;
        return (
          <button
            key={`${store.name}-${store.address}`}
            type="button"
            role="option"
            onPointerDown={(e) => {
              e.preventDefault();
              onPick(store);
            }}
            style={{
              display: "block",
              width: "100%",
              textAlign: "left",
              padding: "10px 12px",
              background: "#fff",
              border: 0,
              borderTop: "1px solid rgba(0,0,0,0.06)",
              cursor: "pointer",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
              <div style={{ fontSize: 14, fontWeight: 600, color: "#14181a", minWidth: 0 }}>{label}</div>
              {dist !== null ? (
                <span
                  style={{
                    flexShrink: 0,
                    fontSize: 12,
                    fontWeight: 700,
                    padding: "2px 7px",
                    borderRadius: "var(--spark-radius-control)",
                    background: nearby ? "rgba(23, 104, 62, 0.11)" : "rgba(239, 90, 42, 0.09)",
                    color: nearby ? "#17683e" : "#9a3412",
                    fontVariantNumeric: "tabular-nums",
                  }}
                >
                  {formatMilesForConfirm(dist)} mi
                </span>
              ) : null}
            </div>
            {label !== store.address ? (
              <div style={{ color: "#434a4e", fontSize: 12, opacity: 1, marginTop: 2 }}>{store.address}</div>
            ) : null}
          </button>
        );
      })}
      {/* The list is a shortcut, never the only way in. */}
      {typed && onKeepTyped && looksLikeAddress(typed) ? (
        <button
          type="button"
          role="option"
          aria-selected={false}
          onPointerDown={(e) => {
            e.preventDefault();
            onKeepTyped();
          }}
          style={{
            display: "block",
            width: "100%",
            textAlign: "left",
            padding: "10px 12px",
            background: "#f8f9f9",
            border: 0,
            borderTop: "1px solid rgba(0,0,0,0.06)",
            cursor: "pointer",
          }}
        >
          <div style={{ fontSize: 14, fontWeight: 600, color: "#14181a" }}>
            Not listed. Use what I typed
          </div>
          <div style={{ color: "#434a4e", fontSize: 12, marginTop: 2 }}>{typed.trim()}</div>
        </button>
      ) : null}
    </div>
  );
}

// "Is your shift today?" panel — same quiet bordered box as the store
// distance check, in neutral stone rather than warning orange: it's a
// question, not a problem.
const shiftAskBox = {
  marginTop: 12,
  padding: "14px 14px 14px",
  borderRadius: "var(--spark-radius-control)",
  border: "1px solid rgba(0,0,0,0.15)",
  background: "#f2f4f4",
} as const;
const shiftAskTitle = {
  margin: 0,
  fontSize: 16,
  fontWeight: 700,
  color: "#171a1c",
  lineHeight: 1.35,
} as const;
const shiftAskBody = {
  margin: "6px 0 0",
  fontSize: 14,
  color: "#434a4e",
  lineHeight: 1.45,
} as const;

const previewHint = {
  margin: "6px 0 0",
  fontSize: 13,
  lineHeight: 1.45,
  color: "#5b6469",
} as const;

// ── Step 1: identify ────────────────────────────────────────────────────────
export default function IdentifyStep({
  code,
  accent,
  storeKey,
  onDone,
  needsEventDetails = false,
  recapOnly = false,
  recentLocations = [],
  locationMode = "address",
  markets = [],
  eventTypes = [],
  programPickerTitle = "",
  storeNameRequiredByDefault = false,
  onPreviewRecap,
  onPastRecapModeChange,
}: {
  code: string;
  accent: string;
  storeKey: string;
  onDone: (t: string) => void;
  needsEventDetails?: boolean;
  recapOnly?: boolean;
  recentLocations?: StoreOption[];
  locationMode?: "address" | "market";
  markets?: string[];
  eventTypes?: EventTypeOption[];
  programPickerTitle?: string;
  storeNameRequiredByDefault?: boolean;
  /**
   * Opens the read-only recap preview (no identify, no clock). Absent for
   * links with no recap (time-sheet-only). Called with the picked program on
   * a multi-program link, else null.
   */
  onPreviewRecap?: (programId: string | null) => void;
  /** Keeps the outer check-in step bar synced when past-recap mode toggles. */
  onPastRecapModeChange?: (active: boolean) => void;
}) {
  // Repeat BAs are the norm on a standing link — the same crew works these
  // stores week after week. Remember who they said they were so the second
  // and twentieth check-ins are just "which store, what day".
  const isMarket = locationMode === "market" && markets.length > 0;
  const [market, setMarket] = useState("");
  // Two or more programs on this link and the BA has to say which one they're
  // working — it picks their recap form and their photo buckets. ONE program is
  // not a question, so nothing renders and nothing is sent: that's every brand
  // but Liquid Death, and they must look untouched.
  const hasPrograms = eventTypes.length > 1;
  const pickerAriaLabel = programPickerTitle || "Event type";
  // Deliberately NOT pre-selected. The default would be right most of the time
  // and silently wrong the rest, and a BA scanning a form they've filled twenty
  // times won't re-read a field that already has an answer.
  const [eventTypeId, setEventTypeId] = useState("");
  const pickerRef = useRef<HTMLDivElement>(null);
  const [pickerMissing, setPickerMissing] = useState(false);
  const pickProgram = (id: string) => {
    setEventTypeId(id);
    if (!id) return;
    setPickerMissing(false);
    setErr((e) => (e === PROGRAM_MISSING_ERROR ? null : e));
  };
  const selectedEventType = eventTypes.find((t) => t.id === eventTypeId);
  const skipWorkLocation = eventTypeSkipsIdentifyLocation(
    selectedEventType?.name,
  );
  const placeKind = identifyPlaceKind({
    recapOnly,
    programName: selectedEventType?.name,
  });
  const atVenue = placeKind === "venue";
  const typedStore = placeKind === "typedStore";
  // An Event Activation is one venue, so a roaming brand types or GPS-picks
  // it like a store instead of choosing a market.
  const marketPicker = isMarket && !atVenue;
  // Retail sampling: the store's name, not just its address, so the recap
  // counts under the store on the brand's dashboards.
  const needStoreName =
    placeKind === "store" &&
    !marketPicker &&
    storeNameRequired({
      program: selectedEventType,
      linkDefault: storeNameRequiredByDefault,
      hasPrograms,
    });

  const saved = readIdentity(code);
  const [firstName, setFirstName] = useState(saved.firstName);
  const [lastName, setLastName] = useState(saved.lastName);
  const [phone, setPhone] = useState(saved.phone);
  const [email, setEmail] = useState(saved.email);
  // Someone this phone already knows gets one line instead of four fields.
  // Only when nothing required is missing, so no error can point at a hidden box.
  const [editingPerson, setEditingPerson] = useState(
    () => !saved.firstName.trim() || (!recapOnly && !isUsCellPhone(saved.phone)),
  );
  const [storeName, setStoreName] = useState("");
  const [address, setAddress] = useState("");
  const [storeSuggestField, setStoreSuggestField] = useState<"address" | "name" | null>(null);
  // Forgotten past-day path: date starts empty so they must pick the day.
  // Otherwise default to today — the common case is checking in for the shift
  // they're standing in. A past day already picked on this visit stays that day.
  const [pastRecap, setPastRecap] = useState(() => readPastRecapIntent(code));
  const dateInputRef = useRef<HTMLInputElement>(null);
  const [eventDate, setEventDate] = useState(() => {
    const today = todayISO();
    if (readPastRecapIntent(code)) return "";
    const chosen = readChosenShiftDate(code);
    if (chosen && chosen.chosenOn === today && chosen.date !== today) return chosen.date;
    return today;
  });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const firstNameRef = useRef<HTMLInputElement>(null);
  const phoneRef = useRef<HTMLInputElement>(null);
  const marketRef = useRef<HTMLSelectElement>(null);
  const typedStoreNameRef = useRef<HTMLInputElement>(null);
  const typedAddressRef = useRef<HTMLInputElement>(null);
  const placeAddressRef = useRef<HTMLInputElement>(null);
  const placeStoreNameRef = useRef<HTMLInputElement>(null);

  const focusField = (el: HTMLElement | null) => {
    if (!el) return;
    if (typeof el.scrollIntoView === "function") {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
    }
    el.focus({ preventScroll: true });
  };
  /** The API matched this name to a BA with another number ("Is this you?"). */
  const [identityAsk, setIdentityAsk] = useState<{
    hint: string;
    overrides?: { eventDate?: string; address?: string; market?: string };
    opts?: { shiftIsToday?: boolean };
  } | null>(null);
  const identityKey = `${firstName.trim().toLowerCase()}|${lastName.trim().toLowerCase()}|${phone.replace(/\D/g, "")}`;
  /** identityKey the BA said "No, I'm new here" for. Any edit asks again. */
  const newIdentityFor = useRef<string | null>(null);
  /**
   * The API said this check-in would open a new event and asked "Is your
   * shift today?". Holds the day asked about and the tap that got us here,
   * so "Yes" can send the same check-in again with the answer.
   */
  const [shiftDayAsk, setShiftDayAsk] = useState<{
    date: string;
    overrides?: { eventDate?: string; address?: string; market?: string };
  } | null>(null);
  /** The BA said the shift is another day: nothing was created. */
  const [shiftLater, setShiftLater] = useState(false);
  const [locating, setLocating] = useState(false);
  /** GPS from "Use my current location" (or passive already-granted check). */
  const [gpsFix, setGpsFix] = useState<LatLng | null>(null);
  /** True only when the current address came from "Use my current location". */
  const [gpsCoordsTrusted, setGpsCoordsTrusted] = useState(false);
  /** Normalized address accepted unchanged from that GPS snap (never nags). */
  const [gpsTrustedKey, setGpsTrustedKey] = useState<string | null>(null);
  /** Store the BA already said "continue anyway" for this GPS session. */
  const [proximityConfirmedKey, setProximityConfirmedKey] = useState<string | null>(null);
  const [proximityMiles, setProximityMiles] = useState<number | null>(null);
  const [proximityChecking, setProximityChecking] = useState(false);
  const [pendingProximity, setPendingProximity] = useState<{
    hit: StoreSuggestion;
    miles: number;
    label: string;
  } | null>(null);

  // Quietly capture a fresh GPS fix ONLY when geolocation permission was
  // already granted on an earlier visit — zero surprise permission prompts,
  // while sorting nearby stores first and catching far-away dropdown taps.
  useEffect(() => {
    if (!needsEventDetails || recapOnly) return;
    if (
      typeof navigator === "undefined" ||
      !navigator.geolocation ||
      !navigator.permissions?.query
    ) {
      return;
    }
    let cancelled = false;
    void navigator.permissions
      .query({ name: "geolocation" as PermissionName })
      .then((perm) => {
        if (cancelled || perm.state !== "granted") return;
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            if (cancelled) return;
            const fix = {
              lat: pos.coords.latitude,
              lng: pos.coords.longitude,
            };
            if (isFiniteLatLng(fix)) {
              setGpsFix((prev) => prev ?? fix);
            }
          },
          () => {
            /* passive check — never surface an error before they tap */
          },
          { enableHighAccuracy: false, timeout: 5000, maximumAge: 0 },
        );
      })
      .catch(() => {
        /* Safari/older browsers without geolocation permissions.query */
      });
    return () => {
      cancelled = true;
    };
  }, [needsEventDetails, recapOnly]);
  const [unfiled, setUnfiled] = useState<UnfiledShift[]>([]);
  const [openShift, setOpenShift] = useState<OpenShift | null>(null);
  const [startingNewStoreShift, setStartingNewStoreShift] = useState(false);
  useEffect(() => {
    setStartingNewStoreShift(false);
  }, [phone]);
  useEffect(() => {
    onPastRecapModeChange?.(pastRecap);
  }, [onPastRecapModeChange, pastRecap]);
  const activeOpenShift = pastRecap || startingNewStoreShift ? null : openShift;
  const isPastOrNoClock =
    pastRecap || recapOnly || (Boolean(eventDate) && eventDate < todayISO());
  const [planGigs, setPlanGigs] = useState<PlanGig[]>([]);
  const [planGigAnswer, setPlanGigAnswer] = useState("");
  const [planGigMissing, setPlanGigMissing] = useState(false);
  const planGigRef = useRef<HTMLDivElement>(null);
  const pickedGig = pickedPlanGig(planGigs, planGigAnswer);
  // Gigs list per program, so a multi-program link waits for the event type.
  const planGigProgram = hasPrograms ? eventTypeId : "";
  const planGigReady =
    needsEventDetails && Boolean(eventDate) && (!hasPrograms || Boolean(eventTypeId));
  useEffect(() => {
    if (!planGigReady) {
      setPlanGigs([]);
      return;
    }
    let cancelled = false;
    void fetchPlanGigs({
      origin: apiOrigin(),
      code,
      eventDate,
      eventTypeId: planGigProgram,
    }).then((gigs) => {
      if (cancelled) return;
      setPlanGigs(gigs);
      setPlanGigAnswer((answer) => keepPlanGigAnswer(gigs, answer));
    });
    return () => {
      cancelled = true;
    };
  }, [code, eventDate, planGigProgram, planGigReady]);
  const pickPlanGig = (value: string) => {
    setPlanGigAnswer(value);
    setPlanGigMissing(false);
    setErr((e) => (e === PLAN_GIG_MISSING_ERROR ? null : e));
  };

  // Picking a known store fills BOTH fields, so the address matches an existing
  // event's exactly and this BA joins it rather than forking a near-duplicate.
  //
  // `l.name` is sometimes the walk-in event TITLE — "8/2/2026 - 1155 E State St".
  // Copying one of those into the store-name box got it appended in parentheses.
  // Only carry a name that actually names a store.
  const applyStoreSelection = (hit: StoreSuggestion) => {
    setAddress(hit.address);
    const label = storeNameForPicker(hit);
    if (label) setStoreName(label);
    setStoreSuggestField(null);
    setPendingProximity(null);
  };
  const storeCoordsOf = (hit: StoreSuggestion): LatLng | null => {
    const point = { lat: Number(hit.lat), lng: Number(hit.lng) };
    return isFiniteLatLng(point) ? point : null;
  };
  const storeLabelOf = (hit: StoreSuggestion): string =>
    storeNameForPicker(hit) || hit.name.trim() || hit.address.trim() || "this store";

  /**
   * GPS + store coords + farther than ~0.75 mi → ask before accepting.
   * Missing GPS/coords, the GPS-trusted nearest match, or a prior
   * continue-anyway for this store all pass through quietly.
   */
  const gateStoreProximity = async (hit: StoreSuggestion): Promise<"allow" | "confirm"> => {
    const key = normalizePlace(hit.address);
    let storePoint = storeCoordsOf(hit);
    if (!storePoint && gpsFix) {
      storePoint = await geocodeStoreAddress(hit.address);
    }
    const decision = decideStoreProximity({
      gps: gpsFix,
      store: storePoint,
      storeKey: key,
      trustedKey: gpsTrustedKey,
      confirmedKey: proximityConfirmedKey,
    });
    if (decision.action === "allow") {
      if (
        (decision.reason === "nearby" || decision.reason === "trusted") &&
        storePoint &&
        gpsFix
      ) {
        setProximityMiles(haversineMiles(gpsFix, storePoint));
      }
      return "allow";
    }
    setProximityMiles(decision.miles);
    setPendingProximity({
      hit,
      miles: decision.miles,
      label: storeLabelOf(hit),
    });
    return "confirm";
  };
  const chooseStore = (hit: StoreSuggestion) => {
    if (isPastOrNoClock) {
      setErr(null);
      applyStoreSelection(hit);
      return;
    }
    void (async () => {
      setErr(null);
      setProximityChecking(true);
      try {
        const gate = await gateStoreProximity(hit);
        if (gate === "allow") applyStoreSelection(hit);
      } finally {
        setProximityChecking(false);
      }
    })();
  };
  const confirmPendingStore = () => {
    if (!pendingProximity) return;
    const key = normalizePlace(pendingProximity.hit.address);
    setProximityConfirmedKey(key);
    setProximityMiles(pendingProximity.miles);
    applyStoreSelection(pendingProximity.hit);
  };
  const dismissPendingStore = () => {
    setPendingProximity(null);
    setStoreSuggestField("name");
  };
  const pickStore = (value: string) => {
    setAddress(value);
    const hit = recentLocations.find((l) => l.address === value);
    const label = hit ? storeNameForPicker(hit) : "";
    if (label && !storeName.trim()) setStoreName(label);
  };
  const addressHits = rankMatchingStores(recentLocations, address, gpsFix);
  const nameHits = rankMatchingStores(recentLocations, storeName, gpsFix);
  const nearestGpsStore = (() => {
    if (
      !gpsFix ||
      pastRecap ||
      recapOnly ||
      address.trim() ||
      marketPicker ||
      typedStore ||
      skipWorkLocation
    ) {
      return null;
    }
    let best: { hit: StoreSuggestion; miles: number } | null = null;
    for (const hit of recentLocations) {
      const miles = storeDistanceMiles(hit, gpsFix);
      if (miles !== null && miles <= 0.35 && (!best || miles < best.miles)) {
        best = { hit, miles };
      }
    }
    return best;
  })();
  // Once the BA has entered or GPS-located a street address, typing a chain
  // name like "Circle K" into Store name must name THAT store rather than pop
  // a dropdown that overwrites the address with another city's Circle K.
  const allowNameStorePicker =
    !address.trim() || (!gpsTrustedKey && !looksLikeAddress(address));
  const [locationDenied, setLocationDenied] = useState(false);
  const [showLocationGuide, setShowLocationGuide] = useState(false);

  // "Use my current location" — the phone knows where it is, so the BA
  // shouldn't have to type a street address one-handed in a parking lot.
  //
  // If the resolved address is within a hair of a store we already know, snap
  // to the KNOWN one instead. The backend keys find-or-create on the
  // normalized address, so a GPS-derived string that differs by a word from
  // the spelling the first BA used would fork a second event for the same
  // activation — the exact thing this flow exists to prevent.
  //
  // That snap (or the reverse-geocoded address) is the trusted nearest match:
  // we remember GPS + that key so a later wrong-store tap can confirm, without
  // nagging when they leave the GPS pick alone.
  const locateCurrentStore = () => {
    setErr(null);
    setLocationDenied(false);
    if (!navigator.geolocation) {
      setErr("This phone won't share its location. Type the address instead.");
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const fix = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        };
        setGpsFix(isFiniteLatLng(fix) ? fix : null);
        setProximityConfirmedKey(null);
        setPendingProximity(null);
        setProximityMiles(null);
        try {
          const res = await timedFetch(
            `${apiOrigin()}/api/public/checkin/${encodeURIComponent(code)}/where`,
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                latitude: pos.coords.latitude,
                longitude: pos.coords.longitude,
              }),
            },
          );
          const json = (await res.json()) as {
            address?: string | null;
            storeName?: string | null;
          };
          if (json.address) {
            const known = recentLocations.find(
              (l) => normalizePlace(l.address) === normalizePlace(json.address || ""),
            );
            const trustedAddress = known?.address || String(json.address);
            setGpsTrustedKey(normalizePlace(trustedAddress));
            setGpsCoordsTrusted(true);
            if (known) pickStore(known.address);
            else setAddress(json.address);
            if (
              typeof json.storeName === "string" &&
              json.storeName.trim() &&
              !storeName.trim()
            ) {
              setStoreName(json.storeName.trim());
            }
          } else {
            setGpsTrustedKey(null);
            setGpsCoordsTrusted(false);
            setErr("Couldn't name that spot — type the address instead.");
          }
        } catch {
          setGpsTrustedKey(null);
          setGpsCoordsTrusted(false);
          setErr("Couldn't look that up. Type the address instead.");
        } finally {
          setLocating(false);
        }
      },
      (geoErr) => {
        setLocating(false);
        setGpsFix(null);
        setGpsTrustedKey(null);
        setGpsCoordsTrusted(false);
        if (geoErr?.code === 1) {
          setLocationDenied(true);
          setShowLocationGuide(true);
          setErr("Location is off for this site. Type the address instead.");
        } else if (geoErr?.code === 2 || geoErr?.code === 3) {
          setErr(
            "Couldn't get a GPS signal indoors (timed out). Step near an entrance or type the store address below.",
          );
        } else {
          setErr("Location is off for this site. Type the address instead.");
        }
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 },
    );
  };

  // Keyed on the phone only: retyping a name must not re-ask the server.
  useEffect(() => {
    if (recapOnly || !needsEventDetails || !hasLookupPhone(phone)) {
      setUnfiled([]);
      setOpenShift(null);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void lookupShiftsByPhone<UnfiledShift>({
        origin: apiOrigin(),
        code,
        phone,
        eventDate: todayISO(),
      }).then(({ shifts, openShift: open }) => {
        if (cancelled) return;
        setUnfiled(shifts);
        setOpenShift(open);
      });
    }, 400);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [code, needsEventDetails, phone, recapOnly]);

  const continueShift = async () => {
    if (!openShift) return;
    setErr(null);
    setBusy(true);
    const json = await resumeOpenShift({
      origin: apiOrigin(),
      code,
      phone,
      firstName,
      lastName,
      email,
      eventDate: openShift.eventDate || todayISO(),
    });
    if (!json) {
      setErr("Couldn't reach your shift. Check your bars and tap again.");
      setBusy(false);
      return;
    }
    try {
      window.localStorage.setItem(storeKey, json.sessionToken);
    } catch {
      /* private mode — token still held in memory for this session */
    }
    writeIdentity(code, {
      firstName,
      lastName,
      phone,
      email,
      ...(openShift.address.trim() ? { lastPlace: openShift.address.trim() } : {}),
    });
    onDone(json.sessionToken);
  };

  const submit = async (
    overrides?: { eventDate?: string; address?: string; market?: string },
    opts?: { shiftIsToday?: boolean },
  ) => {
    setErr(null);
    setShiftDayAsk(null);
    setShiftLater(false);
    if (!firstName.trim()) {
      focusField(firstNameRef.current);
      return setErr("Enter your name.");
    }
    if (!recapOnly && !phone.trim()) {
      focusField(phoneRef.current);
      return setErr("Enter a phone number.");
    }
    if (!recapOnly && !isUsCellPhone(phone)) {
      focusField(phoneRef.current);
      return setErr(PHONE_INCOMPLETE_ERROR);
    }
    const today = todayISO();
    const pickedRaw = overrides?.eventDate ?? eventDate;
    // Past-recap / no-clock intent accepts today or any past day in the window,
    // refusing only blank or future dates.
    const pickedCal = eventCalendarDate(pickedRaw);
    if (pastRecap && !overrides) {
      if (!pickedCal) {
        dateInputRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
        dateInputRef.current?.focus();
        return setErr("Pick the date you worked for this recap.");
      }
      if (pickedCal > today) {
        dateInputRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
        dateInputRef.current?.focus();
        return setErr("That date hasn't happened yet — pick today or an earlier day.");
      }
    }
    const date = pastRecap && pickedCal && !overrides
      ? pickedCal
      : shiftDateForFindOrCreate({ picked: pickedRaw, today });
    const addr = overrides?.address ?? address;
    const mkt = overrides?.market ?? market;
    // Unfiled-shift taps supply an address even when Product Seeding is selected.
    const omitPlace = skipWorkLocation && !overrides?.address && !overrides?.market;
    const onGig = overrides ? null : pickedGig;
    if (needsEventDetails) {
      // Required, and asked BEFORE the store, because it decides which form the
      // BA gets. The backend falls back to the brand's default rather than
      // rejecting a request with no program, so this check is the only thing
      // standing between a distracted BA and the wrong recap.
      // A tapped "Still need a recap" shift already has its event and program.
      if (hasPrograms && !eventTypeId && !overrides) {
        setPickerMissing(true);
        revealProgramPicker(pickerRef.current, { reduceMotion: prefersReducedMotion() });
        return setErr(PROGRAM_MISSING_ERROR);
      }
      if (!overrides && planGigUnanswered(planGigs, planGigAnswer)) {
        setPlanGigMissing(true);
        planGigRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
        return setErr(PLAN_GIG_MISSING_ERROR);
      }
      if (!omitPlace && !onGig) {
        if (marketPicker) {
          if (!mkt) {
            focusField(marketRef.current);
            return setErr("Pick your market.");
          }
        } else if (typedStore) {
          if (!storeName.trim()) {
            focusField(typedStoreNameRef.current);
            return setErr("Enter the store name.");
          }
          if (!addr.trim()) {
            focusField(typedAddressRef.current);
            return setErr("Enter the store address.");
          }
        } else if (!addr.trim()) {
          focusField(placeAddressRef.current);
          return setErr(atVenue ? "Enter the event or venue address." : "Enter the store address.");
        } else if (needStoreName && !overrides && !storeName.trim()) {
          focusField(placeStoreNameRef.current);
          return setErr(STORE_NAME_REQUIRED_ERROR);
        }
      }
      if (!date) {
        focusField(dateInputRef.current);
        return setErr("Pick the date you're working.");
      }
      const cal = eventCalendarDate(date);
      if (cal && cal !== today) {
        writeChosenShiftDate(code, { date: cal, chosenOn: today });
      } else {
        clearChosenShiftDate(code);
      }
    }
    // Far-from-GPS store pick (suggestion or typed after location) must confirm
    // before identify — same gate as tapping a suggestion. Past-day and
    // no-clock recaps skip the live GPS gate so BAs filing from home are never blocked.
    if (
      needsEventDetails &&
      !isPastOrNoClock &&
      !omitPlace &&
      !onGig &&
      !marketPicker &&
      !overrides &&
      gpsFix &&
      addr.trim()
    ) {
      const known =
        recentLocations.find((l) => normalizePlace(l.address) === normalizePlace(addr)) ?? null;
      const hit: StoreSuggestion = known ?? {
        name: storeName,
        address: addr,
      };
      const key = normalizePlace(hit.address);
      if (
        key !== gpsTrustedKey &&
        key !== proximityConfirmedKey &&
        !pendingProximity
      ) {
        setBusy(false);
        setProximityChecking(true);
        const gate = await gateStoreProximity(hit);
        setProximityChecking(false);
        if (gate === "confirm") {
          setErr(null);
          return;
        }
      }
      if (pendingProximity) {
        setErr("Confirm the store below, or pick again.");
        return;
      }
    }

    const confirmedDespite =
      Boolean(proximityConfirmedKey) &&
      normalizePlace(addr) === proximityConfirmedKey;
    const identifyBody: Record<string, unknown> = needsEventDetails
      ? {
          firstName,
          lastName,
          phone,
          email,
          eventDate: date,
          // Only after the BA answered "Yes, I'm working now" or explicitly chose
          // today on the no-clock recap path.
          ...(opts?.shiftIsToday || (pastRecap && date === today) ? { shiftIsToday: true } : {}),
          // Only after "No, I'm new here" for this exact name + number.
          ...(newIdentityFor.current === identityKey ? { newIdentityConfirmed: true } : {}),
          ...(startingNewStoreShift ? { forceNewStore: true } : {}),
          ...(hasPrograms ? { eventTypeId } : {}),
          ...(onGig
            ? { planEventId: onGig.id }
            : !overrides && planGigAnswer === PLAN_GIG_NONE
              ? { planEventId: PLAN_GIG_NONE }
              : {}),
          ...(omitPlace
            ? {}
            : marketPicker
              ? { market: mkt }
              : {
                  storeName,
                  address: addr,
                  ...(gpsFix
                    ? {
                        latitude: gpsFix.lat,
                        longitude: gpsFix.lng,
                        ...(gpsCoordsTrusted &&
                        gpsTrustedKey &&
                        normalizePlace(addr) === gpsTrustedKey
                          ? { gpsTrusted: true }
                          : {}),
                      }
                    : {}),
                  ...proximityIdentifyFields({
                    miles: proximityMiles,
                    confirmedDespiteDistance: confirmedDespite,
                  }),
                }),
        }
      : {
          firstName,
          lastName,
          phone,
          email,
          ...(newIdentityFor.current === identityKey ? { newIdentityConfirmed: true } : {}),
          ...(startingNewStoreShift ? { forceNewStore: true } : {}),
        };
    setBusy(true);
    try {
      // Timed: a stalled request must fail so the offline queue below can
      // take over instead of leaving the ambassador on a spinner.
      const res = await timedFetch(`${apiOrigin()}/api/public/checkin/${encodeURIComponent(code)}/identify`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(identifyBody),
      });
      const json = await res.json();
      const hint = identityConfirmHint(res.status, json);
      if (hint) {
        // Nothing was created. Ask before making a second account.
        setIdentityAsk({ hint, overrides, opts });
        setBusy(false);
        return;
      }
      if (needsShiftTodayConfirm(res.status, json)) {
        // Nothing was created. Ask, then send again with the answer.
        setShiftDayAsk({
          date: String(json.shiftDate || date || todayISO()),
          overrides,
        });
        setBusy(false);
        return;
      }
      if (!res.ok || !json.sessionToken) {
        setErr(json.message || "Couldn't start your check-in.");
        setBusy(false);
        return;
      }
      try {
        window.localStorage.setItem(storeKey, json.sessionToken);
      } catch {
        /* private mode — token still held in memory for this session */
      }
      // Remember them for the next event on this same link — including the
      // market/store (or deferred seeding address from the API) so a lost
      // session can resume today's open punch.
      const place = omitPlace || onGig
        ? String(json.event?.address || "").trim()
        : marketPicker
          ? mkt
          : addr;
      writeIdentity(code, {
        firstName,
        lastName,
        phone,
        email,
        ...(place.trim() ? { lastPlace: place.trim() } : {}),
        ...(eventTypeId.trim()
          ? { lastEventTypeId: eventTypeId.trim() }
          : {}),
      });
      // Intent did its job — open File recap directly (no clock), including
      // when the BA forgot to clock in earlier today.
      if (pastRecap) {
        writeSkipClockSession(code, json.sessionToken);
        clearPastRecapIntent(code);
      }
      onDone(json.sessionToken);
    } catch (identifyError) {
      reportFieldIssue({
        origin: apiOrigin(),
        code,
        kind: "request_timeout",
        detail:
          identifyError instanceof Error && identifyError.name === "AbortError"
            ? "identify timed out"
            : "identify could not reach the server",
      });
      if (readCachedContext(code)) {
        writePendingIdentify(code, identifyBody);
        setErr(IDENTIFY_OFFLINE_QUEUED);
      } else {
        setErr(IDENTIFY_OFFLINE_NO_CACHE);
      }
      setBusy(false);
    }
  };

  const applyPickedDate = (next: string) => {
    setEventDate(next);
    const today = todayISO();
    const cal = eventCalendarDate(next);
    if (cal && cal !== today) writeChosenShiftDate(code, { date: cal, chosenOn: today });
    else if (cal === today) clearChosenShiftDate(code);
    if (cal && cal < today) setPendingProximity(null);
    setErr(null);
  };

  const beginPastRecap = () => {
    writePastRecapIntent(code);
    setPastRecap(true);
    onPastRecapModeChange?.(true);
    setEventDate("");
    setPendingProximity(null);
    setErr(null);
    window.setTimeout(() => {
      dateInputRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      dateInputRef.current?.focus();
    }, 50);
  };

  const exitPastRecap = () => {
    clearPastRecapIntent(code);
    clearChosenShiftDate(code);
    setPastRecap(false);
    onPastRecapModeChange?.(false);
    setEventDate(todayISO());
    setErr(null);
  };

  useEffect(() => {
    let cancelled = false;
    let inflight = false;
    const flush = () => {
      if (inflight) return;
      inflight = true;
      void flushPendingIdentify({ code, origin: apiOrigin() })
        .then((result) => {
          if (cancelled) return;
          if (result.status === "flushed" && result.sessionToken) {
            onDone(result.sessionToken);
          } else if (result.status === "rejected" && result.message) {
            setErr(result.message);
          }
        })
        .finally(() => {
          inflight = false;
        });
    };
    window.addEventListener("online", flush);
    flush();
    return () => {
      cancelled = true;
      window.removeEventListener("online", flush);
    };
  }, [code, onDone]);

  const todayDateStr = todayISO();
  const daysSinceSaturday = (new Date().getDay() + 1) % 7;
  const pastRecapQuickDates = [
    { key: "yesterday", label: "Yesterday", value: shiftedISO(-1) },
    { key: "two-days-ago", label: "2 days ago", value: shiftedISO(-2) },
    { key: "last-saturday", label: "Last Saturday", value: shiftedISO(-daysSinceSaturday) },
    { key: "today", label: "Earlier today", value: todayDateStr },
  ];

  const dateFieldSection = (
    <div style={{ marginTop: pastRecap || recapOnly ? 0 : 12 }}>
      <label htmlFor="checkin-work-date" style={{ ...label, marginTop: 0 }}>
        {pastRecap || recapOnly ? "Date of this recap" : "Date you're working"}
      </label>
      <p style={{ color: "#434a4e", fontSize: 12, opacity: 1, margin: "0 0 6px" }}>
        {pastRecap
          ? `Pick the day you worked (today or any day in the last ${CHECKIN_MAX_PAST_DAYS} days). ${TODAY_RECAP_ELSEWHERE}`
          : recapOnly
            ? `The day the sampling happened. You can pick any day in the last ${CHECKIN_MAX_PAST_DAYS} days.`
            : `Working a past shift? Change this to the day you actually worked. You can pick any day in the last ${CHECKIN_MAX_PAST_DAYS} days.`}
      </p>
      {pastRecap ? (
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            gap: 6,
            marginBottom: 8,
          }}
        >
          {pastRecapQuickDates.map((pill) => {
            const active = eventDate === pill.value;
            return (
              <button
                key={pill.key}
                type="button"
                data-testid={`past-recap-quick-date-${pill.key}`}
                aria-pressed={active}
                onClick={() => applyPickedDate(pill.value)}
                style={{
                  borderRadius: "var(--spark-radius-control)",
                  padding: "8px 14px",
                  minHeight: 44,
                  fontSize: 13,
                  fontWeight: 600,
                  cursor: "pointer",
                  border: active
                    ? `1.5px solid ${safeButtonAccent(accent)}`
                    : "1px solid rgba(23, 26, 28, 0.18)",
                  background: active ? "#171a1c" : "#f8f9f9",
                  color: active ? "#ffffff" : "#171a1c",
                }}
              >
                {pill.label}
              </button>
            );
          })}
        </div>
      ) : null}
      <div
        style={
          pastRecap && eventDate === ""
            ? {
                padding: "10px 12px 12px",
                borderRadius: "var(--spark-radius-control)",
                border: "1.5px solid #171a1c",
                background: "#f8f9f9",
                boxShadow: "0 0 0 3px rgba(23, 26, 28, 0.06)",
              }
            : undefined
        }
      >
        {pastRecap && eventDate === "" ? (
          <div
            data-testid="past-recap-date-prompt"
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 8,
              marginBottom: 8,
              fontSize: 12.5,
              fontWeight: 600,
              color: "#171a1c",
            }}
          >
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
              <Calendar size={14} strokeWidth={2} aria-hidden />
              <span>Tap below to choose the date you worked</span>
            </span>
            <span
              style={{
                flexShrink: 0,
                fontSize: 12,
                fontWeight: 700,
                padding: "2px 7px",
                borderRadius: "var(--spark-radius-control)",
                background: "#fff7ed",
                color: "#9a3412",
                border: "1px solid rgba(239, 90, 42, 0.3)",
              }}
            >
              Required
            </span>
          </div>
        ) : null}
        <input
          id="checkin-work-date"
          ref={dateInputRef}
          data-empty={eventDate === "" ? "true" : "false"}
          data-placeholder="Tap to pick shift date"
          style={{
            ...input,
            marginTop: 0,
            ...(pastRecap && eventDate !== ""
              ? { border: "2px solid #171a1c", boxShadow: "0 0 0 3px rgba(23, 26, 28,0.08)" }
              : {}),
          }}
          type="date"
          min={shiftedISO(-CHECKIN_MAX_PAST_DAYS)}
          max={pastRecap ? todayDateStr : shiftedISO(CHECKIN_MAX_FUTURE_DAYS)}
          value={eventDate}
          onClick={(e) => {
            try {
              (e.currentTarget as HTMLInputElement).showPicker?.();
            } catch {
              /* Safari fallback */
            }
          }}
          onChange={(e) => applyPickedDate(e.target.value)}
        />
      </div>
    </div>
  );

  return (
    <div style={card}>
      {pastRecap ? (
        <div style={{ marginBottom: 10 }}>
          <button
            type="button"
            data-testid="checkin-exit-past-recap"
            onClick={exitPastRecap}
            style={{
              background: "#f8f9f9",
              border: "1px solid rgba(23, 26, 28, 0.22)",
              borderRadius: "var(--spark-radius-control)",
              minHeight: 44,
              padding: "8px 14px",
              fontSize: 13,
              fontWeight: 700,
              color: "#171a1c",
              cursor: "pointer",
            }}
          >
            ← Back to today's check-in
          </button>
        </div>
      ) : startingNewStoreShift && openShift ? (
        <div style={{ marginBottom: 10 }}>
          <button
            type="button"
            data-testid="checkin-back-to-active-shift"
            onClick={() => {
              setErr(null);
              setStartingNewStoreShift(false);
            }}
            style={{
              background: "#f8f9f9",
              border: "1px solid rgba(23, 26, 28, 0.22)",
              borderRadius: "var(--spark-radius-control)",
              minHeight: 44,
              padding: "8px 14px",
              fontSize: 13,
              fontWeight: 700,
              color: "#171a1c",
              cursor: "pointer",
            }}
          >
            ← Back to active shift
          </button>
        </div>
      ) : null}
      {pastRecap || editingPerson ? (
        <>
          <h2 style={h2}>
            {pastRecap ? "File a past-day recap" : recapOnly ? "Your name" : "Who's working?"}
          </h2>
          <p style={{ color: "#434a4e", fontSize: 13, opacity: 1, margin: "0 0 14px" }}>
            {pastRecap
              ? FORGOT_PAST_RECAP_HINT
              : recapOnly
                ? "Your name on this recap. Phone is optional."
                : "Tell us who you are so your lead can confirm your hours. Already checked in? Use the same phone number to pick up your shift."}
          </p>
        </>
      ) : null}
      {onPreviewRecap && !hasPrograms && !activeOpenShift && !pastRecap ? (
        <div style={{ margin: "0 0 14px" }}>
          <RecapPreviewButton onClick={() => onPreviewRecap(null)} />
          <p style={previewHint}>{PREVIEW_BUTTON_HINT}</p>
        </div>
      ) : null}
      {!activeOpenShift && needsEventDetails && (pastRecap || recapOnly) ? (
        <div style={{ marginBottom: 14 }}>{dateFieldSection}</div>
      ) : null}
      {editingPerson ? (
        <>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
        <div style={{ flex: "1 1 140px", minWidth: 0 }}>
          <label htmlFor="checkin-first-name" style={label}>First name</label>
          <input id="checkin-first-name" ref={firstNameRef} style={{ ...input, marginTop: 0 }} autoComplete="given-name" placeholder="First name" value={firstName} onChange={(e) => setFirstName(e.target.value)} />
        </div>
        <div style={{ flex: "1 1 140px", minWidth: 0 }}>
          <label htmlFor="checkin-last-name" style={label}>Last name</label>
          <input id="checkin-last-name" style={{ ...input, marginTop: 0 }} autoComplete="family-name" placeholder="Last name" value={lastName} onChange={(e) => setLastName(e.target.value)} />
        </div>
      </div>
      <label htmlFor="checkin-phone" style={{ ...label, marginTop: 12 }}>
        {recapOnly ? "Mobile phone (optional)" : "Mobile phone (10 digits)"}
      </label>
      <input id="checkin-phone" ref={phoneRef} style={{ ...input, marginTop: 0 }} placeholder={recapOnly ? "Mobile phone (optional)" : "Mobile phone (10 digits)"} inputMode="tel" autoComplete="tel-national" value={phone} onChange={(e) => { setPhone(e.target.value); setIdentityAsk(null); setStartingNewStoreShift(false); }} />
        </>
      ) : (
        <SavedPersonRow
          firstName={firstName}
          lastName={lastName}
          phone={phone}
          onChange={() => {
            setEditingPerson(true);
            window.setTimeout(() => firstNameRef.current?.focus(), 30);
          }}
        />
      )}
      {recapOnly ? null : (
        <p style={{ fontSize: 12, lineHeight: 1.45, margin: "6px 0 0", color: "#5b6469" }}>
          Ignite may text this number about your shift and recap. Msg frequency varies; msg &amp; data rates may
          apply. Reply STOP to opt out, HELP for help. By continuing you agree to the{" "}
          <a href="/terms-of-service#sms" target="_blank" rel="noopener noreferrer" style={{ color: "inherit", textDecoration: "underline" }}>
            Terms
          </a>{" "}
          and{" "}
          <a href="/privacy-policy" target="_blank" rel="noopener noreferrer" style={{ color: "inherit", textDecoration: "underline" }}>
            Privacy Policy
          </a>
          .
        </p>
      )}
      {editingPerson ? (
        <>
      <label htmlFor="checkin-email" style={{ ...label, marginTop: 12 }}>Email (optional)</label>
      <input id="checkin-email" style={{ ...input, marginTop: 0 }} placeholder="Email (optional)" inputMode="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
      {(firstName || lastName || phone || email) ? (
        <ClearSavedInfoButton
          onClear={() => {
            clearIdentity(code);
            setFirstName("");
            setLastName("");
            setPhone("");
            setEmail("");
            setIdentityAsk(null);
            firstNameRef.current?.focus();
          }}
        />
      ) : null}
        </>
      ) : null}

      {activeOpenShift ? (
        <div
          role="status"
          style={{
            marginTop: 14,
            padding: "14px 16px",
            borderRadius: "var(--spark-radius-control)",
            border: `2px solid ${safeButtonAccent(accent)}`,
            background: "rgba(255,255,255,0.95)",
          }}
        >
          <p
            style={{
              fontSize: 12,
              fontWeight: 700,
              margin: "0 0 4px",
              color: "#5b6469",
            }}
          >
            You're checked in
          </p>
          <p style={{ fontSize: 17, fontWeight: 800, margin: "0 0 2px", color: "#171a1c" }}>
            {activeOpenShift.clockInAt
              ? `Checked in at ${fmtTime(activeOpenShift.clockInAt)}`
              : "Checked in today"}
          </p>
          {activeOpenShift.address || activeOpenShift.name ? (
            <p style={{ fontSize: 13, margin: "0 0 12px", color: "#5b6469" }}>
              {activeOpenShift.address || activeOpenShift.name}
            </p>
          ) : null}
          <button
            type="button"
            style={{ ...primaryBtn(accent), width: "100%" }}
            disabled={busy}
            onClick={() => void continueShift()}
          >
            {busy ? "Opening your shift…" : "Continue my shift"}
          </button>
          <button
            type="button"
            data-testid="checkin-open-shift-different-store"
            disabled={busy}
            onClick={() => {
              setErr(null);
              setStartingNewStoreShift(true);
            }}
            style={{
              ...secondaryBtn,
              width: "100%",
              flex: "none",
              marginTop: 10,
              minHeight: 44,
              padding: "10px 14px",
              fontSize: 13.5,
              fontWeight: 600,
              lineHeight: 1.35,
              background: "#f8f9f9",
              whiteSpace: "normal",
            }}
          >
            Working a second or different store? Start new store check-in
          </button>
          <p style={{ fontSize: 12, margin: "8px 0 0", color: "#5b6469" }}>
            Your hours are saved. No need to check in again.
          </p>
        </div>
      ) : null}

      {!activeOpenShift && needsEventDetails && hasPrograms ? (
        <>
          {/* Asked before the store, because this is the answer that picks the
              BA's recap form and their photo buckets — a retail demo and an
              activation want different fields and different shots. Same control
              as the market picker below so the page reads as one form. */}
          <div
            ref={pickerRef}
            tabIndex={-1}
            role="group"
            aria-labelledby="spark-checkin-program-title"
            aria-describedby={pickerMissing ? "spark-checkin-program-missing" : undefined}
            style={{
              margin: "22px -12px 0",
              padding: 10,
              borderRadius: "var(--spark-radius-control)",
              border: `2px solid ${pickerMissing ? "#ab3a0c" : "transparent"}`,
              background: pickerMissing ? "rgba(239,90,42,0.06)" : "transparent",
              outline: "none",
              transition: "border-color 160ms ease, background-color 160ms ease",
            }}
          >
          <h2 id="spark-checkin-program-title" style={h2}>{PROGRAM_STEP_TITLE}</h2>
          <p style={{ fontSize: 13, margin: "2px 0 14px", color: "#5b6469" }}>
            <strong style={{ color: "#171a1c" }}>{programRequiredHint({ recapOnly })}</strong>{" "}
            This sets up the right recap for your shift.
          </p>
          {pickerMissing ? (
            <p
              id="spark-checkin-program-missing"
              role="alert"
              style={{ ...errText, fontWeight: 700, margin: "-6px 0 12px" }}
            >
              {programPickerPrompt(eventTypes, { recapOnly })}
            </p>
          ) : null}
          {eventTypesUseDescriptorPicker(eventTypes) ? (
            <div
              role="radiogroup"
              aria-label={pickerAriaLabel}
              style={{ display: "flex", flexDirection: "column", gap: 10 }}
            >
              {eventTypes.map((t) => {
                const selected = eventTypeId === t.id;
                const description = programDescription(t, { roaming: isMarket });
                return (
                  <button
                    key={t.id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => pickProgram(t.id)}
                    style={{
                      display: "block",
                      width: "100%",
                      textAlign: "left",
                      padding: "12px 14px",
                      borderRadius: "var(--spark-radius-control)",
                      border: selected
                        ? `2px solid ${safeButtonAccent(accent)}`
                        : "1px solid #e1e5e6",
                      background: selected ? "rgba(255,255,255,0.95)" : "#fff",
                      boxShadow: selected
                        ? "0 0 0 1px rgba(0,0,0,0.04)"
                        : "none",
                      cursor: "pointer",
                    }}
                  >
                    <div
                      style={{
                        fontSize: 15,
                        fontWeight: 700,
                        color: "#171a1c",
                        marginBottom: description ? 4 : 0,
                      }}
                    >
                      {programLabel(t)}
                    </div>
                    {description ? (
                      <div
                        style={{
                          fontSize: 13,
                          lineHeight: 1.45,
                          color: "#5b6469",
                        }}
                      >
                        {description}
                      </div>
                    ) : null}
                  </button>
                );
              })}
            </div>
          ) : (
            <>
            <label htmlFor="checkin-program" style={label}>{pickerAriaLabel}</label>
            <select
              id="checkin-program"
              style={{ ...input, appearance: "none", marginTop: 0 }}
              value={eventTypeId}
              aria-label={pickerAriaLabel}
              onChange={(e) => pickProgram(e.target.value)}
            >
              <option value="">Select your event type…</option>
              {eventTypes.map((t) => (
                <option key={t.id} value={t.id}>
                  {programLabel(t)}
                </option>
              ))}
            </select>
            </>
          )}
          </div>
          {onPreviewRecap && eventTypeId ? (
            <div style={{ marginTop: 12 }}>
              <RecapPreviewButton onClick={() => onPreviewRecap(eventTypeId)} />
              <p style={previewHint}>{PREVIEW_BUTTON_HINT}</p>
            </div>
          ) : null}
        </>
      ) : null}

      {!activeOpenShift && needsEventDetails ? (
        <>
          {planGigs.length > 0 ? (
            <Suspense fallback={null}>
              <PlanGigPicker
                gigs={planGigs}
                value={planGigAnswer}
                onChange={pickPlanGig}
                accent={accent}
                missing={planGigMissing}
                eventDate={eventDate}
                today={todayDateStr}
                pickerRef={planGigRef}
                gps={pastRecap || recapOnly ? null : gpsFix}
              />
            </Suspense>
          ) : null}
          {pickedGig ? null : !skipWorkLocation ? (
            <>
          <h2 style={{ ...h2, marginTop: 22 }}>
            {typedStore ? "Which store?" : atVenue ? "Where's the event?" : "Where are you working?"}
          </h2>

          {/* ROAMING crews pick a market. Their whole day lands on ONE event
              per market, and the individual spots get logged as stops while
              they work — far better data than a store address they'd have to
              pick before they know where they'll end up. */}
          {marketPicker ? (
            <>
              <p style={{ color: "#434a4e", fontSize: 13, opacity: 1, margin: "0 0 14px" }}>
                Pick your market. You'll log each spot you sample as you go.
              </p>
              <label htmlFor="checkin-market" style={label}>Market</label>
              <select
                id="checkin-market"
                ref={marketRef}
                style={{ ...input, appearance: "none", marginTop: 0 }}
                value={market}
                onChange={(e) => setMarket(e.target.value)}
              >
                <option value="">Select your market…</option>
                {markets.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </>
          ) : typedStore ? (
            <>
          <p style={{ color: "#434a4e", fontSize: 13, opacity: 1, margin: "0 0 14px" }}>
            Type the store name and address. Required.
          </p>
          <label htmlFor="checkin-store-name" style={label}>Store name</label>
          <input
            id="checkin-store-name"
            ref={typedStoreNameRef}
            style={{ ...input, marginTop: 0 }}
            placeholder="Store name"
            autoComplete="off"
            value={storeName}
            onChange={(e) => setStoreName(e.target.value)}
          />
          <label htmlFor="checkin-store-address" style={{ ...label, marginTop: 12 }}>Store address</label>
          <input
            id="checkin-store-address"
            ref={typedAddressRef}
            style={{ ...input, marginTop: 0 }}
            placeholder="Store address"
            autoComplete="off"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
          />
            </>
          ) : (
            <>
          <p style={{ color: "#434a4e", fontSize: 13, opacity: 1, margin: "0 0 14px" }}>
            {atVenue
              ? "Use the venue's address — anyone else working this event today lands on the same one."
              : needStoreName
                ? "Type the store's name or address. If it shows in the list, tap it. If it doesn't, type the full address, then the store name below: new locations are fine."
                : "Type the store's name or address. If it shows in the list, tap it. If it doesn't, type the full address and continue: new locations are fine."}
          </p>
          {nearestGpsStore ? (
            <button
              type="button"
              data-testid="checkin-nearby-gps-chip"
              onClick={() => chooseStore(nearestGpsStore.hit)}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                width: "100%",
                textAlign: "left",
                padding: "10px 12px",
                marginBottom: 10,
                borderRadius: "var(--spark-radius-control)",
                border: "1px solid rgba(23, 104, 62, 0.32)",
                background: "rgba(23, 104, 62, 0.08)",
                color: "#17683e",
                fontSize: 13,
                fontWeight: 600,
                lineHeight: 1.35,
                cursor: "pointer",
              }}
            >
              <MapPin size={15} strokeWidth={2} style={{ flexShrink: 0 }} aria-hidden />
              <span>
                {`Nearby right now: ${storeLabelOf(nearestGpsStore.hit)} · ${
                  nearestGpsStore.miles < 0.1 ? "<0.1" : nearestGpsStore.miles.toFixed(1)
                } mi — Tap to use`}
              </span>
            </button>
          ) : null}
          <label htmlFor="checkin-place" style={label}>
            {atVenue ? "Event / venue name or address" : "Store name or address"}
          </label>
          <div style={{ position: "relative" }}>
            <input
              id="checkin-place"
              ref={placeAddressRef}
              style={{ ...input, marginTop: 0, paddingRight: address ? 52 : 12 }}
              placeholder={atVenue ? "Event / venue name or address" : "Store name or address"}
              autoComplete="off"
              value={address}
              onChange={(e) => pickStore(e.target.value)}
              onFocus={() => setStoreSuggestField("address")}
              onBlur={() => {
                window.setTimeout(() => {
                  setStoreSuggestField((cur) => (cur === "address" ? null : cur));
                }, 180);
              }}
            />
            {address ? (
              <button
                type="button"
                data-testid="checkin-place-clear-btn"
                aria-label="Clear location"
                onClick={() => {
                  pickStore("");
                  setStoreName("");
                  placeAddressRef.current?.focus();
                }}
                style={{
                  position: "absolute",
                  top: "50%",
                  right: 2,
                  transform: "translateY(-50%)",
                  minWidth: 44,
                  minHeight: 44,
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  borderRadius: "var(--spark-radius-control)",
                  border: "none",
                  background: "transparent",
                  color: "#5b6469",
                  cursor: "pointer",
                  touchAction: "manipulation",
                }}
              >
                <X size={16} strokeWidth={1.75} aria-hidden />
              </button>
            ) : null}
          </div>
          {storeSuggestField === "address" ? (
            <CheckinStoreSuggestions
              hits={addressHits}
              onPick={chooseStore}
              typed={address}
              onKeepTyped={() => setStoreSuggestField(null)}
              gps={gpsFix}
            />
          ) : null}
          {newLocationNote(address, addressHits) ? (
            <p style={{ color: "#17683e", fontSize: 13, margin: "6px 0 10px" }}>
              {newLocationNote(address, addressHits)}
            </p>
          ) : null}
          {/* The phone already knows where it is — typing a street address
              one-handed in a parking lot is the worst part of this form. */}
          <button
            type="button"
            onClick={locateCurrentStore}
            disabled={locating}
            style={{
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 6,
              background: "#f8f9f9",
              color: "#171a1c",
              border: "1px solid rgba(23, 26, 28, 0.16)",
              borderRadius: "var(--spark-radius-control)",
              minHeight: 44,
              padding: "9px 14px",
              fontSize: 13.5,
              fontWeight: 600,
              cursor: locating ? "default" : "pointer",
              opacity: locating ? 0.6 : 1,
              marginTop: 8,
              marginBottom: 10,
            }}
          >
            <MapPin size={14} strokeWidth={1.85} aria-hidden />
            <span>{locating ? "Finding you…" : "Use my current location"}</span>
          </button>
          <label htmlFor="checkin-place-name" style={{ ...label, marginTop: 12 }}>
            {atVenue
              ? "Event or venue name (optional)"
              : needStoreName
                ? "Store name"
                : "Store name (optional)"}
          </label>
          <input
            id="checkin-place-name"
            ref={placeStoreNameRef}
            style={{ ...input, marginTop: 0 }}
            placeholder={
              atVenue
                ? "Event or venue name (optional)"
                : needStoreName
                  ? "Store name"
                  : "Store name (optional)"
            }
            aria-label={needStoreName ? "Store name (required)" : undefined}
            aria-required={needStoreName || undefined}
            autoComplete="off"
            value={storeName}
            onChange={(e) => setStoreName(e.target.value)}
            onFocus={() => setStoreSuggestField("name")}
            onBlur={() => {
              window.setTimeout(() => {
                setStoreSuggestField((cur) => (cur === "name" ? null : cur));
              }, 180);
            }}
          />
          {storeSuggestField === "name" && allowNameStorePicker ? (
            <CheckinStoreSuggestions hits={nameHits} onPick={chooseStore} gps={gpsFix} />
          ) : null}
          {proximityChecking ? (
            <p style={{ color: "#434a4e", fontSize: 12, margin: "8px 0 0" }}>
              Checking how far that store is…
            </p>
          ) : null}
          {pendingProximity ? (
            <div
              role="alertdialog"
              aria-labelledby="store-proximity-title"
              style={{
                marginTop: 12,
                padding: "14px 14px 12px",
                borderRadius: "var(--spark-radius-control)",
                border: "1px solid rgba(239,90,42,0.45)",
                background: "rgba(239,90,42,0.06)",
              }}
            >
              <p
                id="store-proximity-title"
                style={{
                  margin: 0,
                  fontSize: 14,
                  fontWeight: 600,
                  color: "#171a1c",
                  lineHeight: 1.4,
                }}
              >
                {proximityConfirmCopy({
                  miles: pendingProximity.miles,
                  storeLabel: pendingProximity.label,
                })}
              </p>
              <p style={{ margin: "8px 0 0", fontSize: 12, color: "#434a4e", lineHeight: 1.4 }}>
                GPS put you somewhere else. Continue only if this is the right stop.
              </p>
              <div style={{ display: "flex", gap: 8, marginTop: 12, flexWrap: "wrap" }}>
                <button
                  type="button"
                  onClick={confirmPendingStore}
                  style={{
                    ...secondaryBtn,
                    borderColor: "rgba(239,90,42,0.55)",
                    color: "#c2410c",
                  }}
                >
                  Continue anyway
                </button>
                <button type="button" onClick={dismissPendingStore} style={secondaryBtn}>
                  Pick again
                </button>
              </div>
            </div>
          ) : null}
            </>
          )}
            </>
          ) : (
            <p style={{ color: "#434a4e", fontSize: 13, opacity: 1, margin: "14px 0 0" }}>
              Drop-off location and mileage are on the Product Seeding recap —
              no store step here.
            </p>
          )}

          {unfiled.length > 0 && !recapOnly ? (
            <div style={{ margin: "14px 0 8px" }}>
              <p style={{ fontSize: 13, fontWeight: 600, margin: "0 0 6px" }}>
                Still need a recap
              </p>
              <p style={{ color: "#434a4e", fontSize: 12, opacity: 1, margin: "0 0 8px" }}>
                You already checked in on these days. Tap one to file it — even if it
                was Friday.
              </p>
              {unfiled.map((s) => (
                <button
                  key={`${s.eventDate}-${s.address}-${s.name}`}
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    if (s.eventDate) setEventDate(s.eventDate);
                    if (isMarket) setMarket(s.address);
                    else setAddress(s.address);
                    void submit({
                      eventDate: s.eventDate ?? undefined,
                      address: s.address,
                      market: s.address,
                    });
                  }}
                  style={{
                    ...secondaryBtn,
                    width: "100%",
                    textAlign: "left",
                    marginBottom: 8,
                  }}
                >
                  {fmtDay(s.eventDate)}
                  {s.address ? ` · ${s.address}` : s.name ? ` · ${s.name}` : ""}
                  {s.clockOutAt ? " · checked out" : ""}
                </button>
              ))}
            </div>
          ) : null}

          {!pastRecap && !recapOnly ? dateFieldSection : null}
        </>
      ) : null}

      {err ? (
        <CodeShakeBox trigger={err}>
          <div>
            <p style={errText}>{err}</p>
            {locationDenied ? (
              <button
                type="button"
                onClick={() => setShowLocationGuide(true)}
                style={{
                  marginTop: 6,
                  background: "#ffffff",
                  border: "1px solid rgba(154, 52, 18, 0.38)",
                  color: "#9a3412",
                  borderRadius: "var(--spark-radius-control)",
                  padding: "6px 12px",
                  fontSize: 12.5,
                  fontWeight: 700,
                  cursor: "pointer",
                }}
              >
                How to allow location →
              </button>
            ) : null}
          </div>
        </CodeShakeBox>
      ) : null}
      {identityAsk ? (
        <div role="alertdialog" aria-labelledby="identity-ask-title" style={shiftAskBox}>
          <p id="identity-ask-title" style={shiftAskTitle}>
            {identityAskQuestion(identityAsk.hint)}
          </p>
          <p style={shiftAskBody}>{IDENTITY_ASK_HINT}</p>
          <button
            type="button"
            style={{ ...primaryBtn(accent), width: "100%", flex: "none", marginTop: 12 }}
            disabled={busy}
            onClick={() => {
              const hint = identityAsk.hint;
              setIdentityAsk(null);
              setPhone("");
              setEditingPerson(true);
              setErr(`Type your full cell number — the one ending in ${hint}.`);
              window.setTimeout(() => phoneRef.current?.focus(), 30);
            }}
          >
            {`Yes — use my number ending in ${identityAsk.hint}`}
          </button>
          <button
            type="button"
            style={{ ...secondaryBtn, width: "100%", flex: "none", marginTop: 8, minHeight: 48 }}
            disabled={busy}
            onClick={() => {
              const ask = identityAsk;
              setIdentityAsk(null);
              newIdentityFor.current = identityKey;
              void submit(ask.overrides, ask.opts);
            }}
          >
            No, I'm someone else
          </button>
        </div>
      ) : null}
      {shiftDayAsk ? (
        <div
          role="alertdialog"
          aria-labelledby="shift-today-title"
          aria-describedby="shift-today-hint"
          style={shiftAskBox}
        >
          <p id="shift-today-title" style={shiftAskTitle}>
            {shiftTodayQuestion(shiftDayAsk.date, todayISO())}
          </p>
          <p id="shift-today-hint" style={shiftAskBody}>
            {SHIFT_TODAY_HINT}
          </p>
          <button
            type="button"
            style={{ ...primaryBtn(accent), width: "100%", flex: "none", marginTop: 12 }}
            disabled={busy}
            onClick={() => void submit(shiftDayAsk.overrides, { shiftIsToday: true })}
          >
            {busy ? "Starting…" : SHIFT_TODAY_YES}
          </button>
          <button
            type="button"
            style={{ ...secondaryBtn, width: "100%", flex: "none", marginTop: 8, minHeight: 48 }}
            disabled={busy}
            onClick={() => {
              setShiftDayAsk(null);
              setShiftLater(true);
            }}
          >
            {SHIFT_TODAY_NO}
          </button>
        </div>
      ) : null}
      {shiftLater ? (
        <div role="status" aria-labelledby="shift-later-title" style={shiftAskBox}>
          <p id="shift-later-title" style={shiftAskTitle}>
            {SHIFT_LATER_TITLE}
          </p>
          <p style={shiftAskBody}>{SHIFT_LATER_BODY}</p>
          <button
            type="button"
            style={{ ...secondaryBtn, width: "100%", flex: "none", marginTop: 12, minHeight: 48 }}
            onClick={() => setShiftLater(false)}
          >
            {SHIFT_LATER_BACK}
          </button>
        </div>
      ) : null}
      {activeOpenShift || shiftDayAsk || shiftLater || identityAsk ? null : (
        <button
          style={{ ...primaryBtn(accent), width: "100%", marginTop: 16 }}
          disabled={busy}
          onClick={() => void submit()}
        >
          {identifySubmitLabel({
            busy,
            recapOnly,
            needsProgram: needsEventDetails && hasPrograms && !eventTypeId,
            pastRecap,
          })}
        </button>
      )}
      {/* Standing tenant links (date pickable): discoverable past-day path that
          skips hours / clock-in after identify. Hidden once that path is on,
          and on per-event codes that have no date picker. */}
      {!pastRecap && !activeOpenShift && !shiftDayAsk && !shiftLater && !identityAsk && needsEventDetails ? (
        <button
          type="button"
          style={{
            ...secondaryBtn,
            width: "100%",
            flex: "none",
            marginTop: 10,
            minHeight: 48,
            padding: "12px 16px",
            fontSize: 14,
            fontWeight: 600,
            lineHeight: 1.35,
            background: "#f8f9f9",
            border: "1px solid rgba(23, 26, 28, 0.14)",
            color: "#434a4e",
            whiteSpace: "normal",
          }}
          disabled={busy}
          onClick={beginPastRecap}
        >
          {FORGOT_PAST_RECAP_CTA}
        </button>
      ) : null}
      {pastRecap && !activeOpenShift && !shiftDayAsk && !shiftLater && !identityAsk ? (
        <button
          type="button"
          data-testid="checkin-switch-to-today"
          style={{
            ...secondaryBtn,
            width: "100%",
            flex: "none",
            marginTop: 12,
            minHeight: 48,
            padding: "12px 16px",
            fontSize: 14,
            fontWeight: 700,
            lineHeight: 1.35,
            background: "#fff",
            whiteSpace: "normal",
          }}
          disabled={busy}
          onClick={exitPastRecap}
        >
          Checking in for today's shift? Back to check-in
        </button>
      ) : null}
      {showLocationGuide ? (
        <Suspense fallback={null}>
          <LocationPermissionModal
            open={showLocationGuide}
            onClose={() => setShowLocationGuide(false)}
            accentColor={accent}
            contextNote="Allow location in 3 quick steps to fill in your store automatically, or close this to type the address."
            onGranted={() => {
              setLocationDenied(false);
              setShowLocationGuide(false);
              locateCurrentStore();
            }}
          />
        </Suspense>
      ) : null}
    </div>
  );
}
