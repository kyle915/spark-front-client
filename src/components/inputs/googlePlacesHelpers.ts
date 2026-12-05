/// <reference types="google.maps" />

export type ResolvedPlace = {
  /** Google's `displayName` on a Place (e.g. "Whole Foods Market", "7-Eleven"). */
  placeName?: string;
  /** Canonical retailer / chain name with location suffixes stripped. */
  retailerName?: string;
  formattedAddress: string;
  lat: number;
  lng: number;
  city?: string;
  state?: string;
  zip?: string;
  /** IANA tz id, e.g. "America/Chicago". Empty if lookup could not determine. */
  timezoneId?: string;
};

/**
 * Normalize a Google establishment name to a clean retailer brand.
 *   "Whole Foods Market - Brentwood"  → "Whole Foods Market"
 *   "Target Store T-1234"              → "Target"
 *   "7-Eleven #25448"                  → "7-Eleven"
 *   "Costco Wholesale (La Quinta)"     → "Costco Wholesale"
 */
export const canonicalRetailerName = (raw: string): string => {
  let s = raw.trim();
  s = s.split(/\s+[-–—]\s+/)[0];
  s = s.replace(/\s*\([^)]+\)\s*$/g, "");
  s = s.replace(/\s*[#№]\s*\d+.*$/i, "");
  s = s.replace(/\s*\b(store|location|unit)\s+[\w-]+.*$/i, "");
  return s.replace(/[\s,]+$/, "").trim();
};

export const normalizeForMatch = (s: string): string =>
  s
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

export const shouldAutoResolveTyped = (
  typed: string,
  predictionMain: string,
  threshold = 0.7,
): boolean => {
  const a = normalizeForMatch(typed);
  const b = normalizeForMatch(predictionMain);
  if (!a || !b) return false;
  if (a === b) return true;
  if (b.startsWith(a) && a.length >= 8) return true;
  if (a.startsWith(b) && b.length / a.length >= threshold) return true;

  let shared = 0;
  const minLen = Math.min(a.length, b.length);
  for (let i = 0; i < minLen; i++) {
    if (a[i] === b[i]) shared += 1;
    else break;
  }
  return shared / Math.max(a.length, b.length) >= threshold;
};

declare global {
  interface Window {
    __sparkPlacesLibLoading?: Promise<google.maps.PlacesLibrary>;
  }
}

export const loadPlacesLibrary = async (): Promise<google.maps.PlacesLibrary> => {
  if (typeof window === "undefined") {
    throw new Error("Browser window unavailable");
  }
  if (typeof window.google?.maps?.importLibrary === "function") {
    return (await window.google.maps.importLibrary(
      "places",
    )) as google.maps.PlacesLibrary;
  }
  if (window.__sparkPlacesLibLoading) {
    return window.__sparkPlacesLibLoading;
  }
  const key = (import.meta as { env?: Record<string, string> }).env
    ?.VITE_GOOGLE_MAPS_API_KEY;
  if (!key) {
    return Promise.reject(new Error("VITE_GOOGLE_MAPS_API_KEY missing"));
  }
  window.__sparkPlacesLibLoading = new Promise<google.maps.PlacesLibrary>(
    (resolve, reject) => {
      const existing = document.querySelector<HTMLScriptElement>(
        'script[src*="maps.googleapis.com/maps/api/js"]',
      );
      const finish = () => {
        if (typeof window.google?.maps?.importLibrary === "function") {
          (window.google.maps.importLibrary("places") as Promise<google.maps.PlacesLibrary>)
            .then(resolve)
            .catch(reject);
        } else if (window.google?.maps?.places) {
          resolve(window.google.maps.places as unknown as google.maps.PlacesLibrary);
        } else {
          reject(new Error("Google Maps Places library unavailable"));
        }
      };
      if (existing) {
        if (window.google?.maps) {
          finish();
        } else {
          existing.addEventListener("load", finish, { once: true });
          existing.addEventListener(
            "error",
            () => reject(new Error("Failed to load Google Maps JS SDK")),
            { once: true },
          );
        }
        return;
      }
      const script = document.createElement("script");
      script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(key)}&v=weekly&libraries=places`;
      script.async = true;
      script.defer = true;
      script.onload = finish;
      script.onerror = () => reject(new Error("Failed to load Google Maps JS SDK"));
      document.head.appendChild(script);
    },
  );
  return window.__sparkPlacesLibLoading;
};

const STATE_DEFAULT_IANA: Record<string, string> = {
  AL: "America/Chicago",
  AK: "America/Anchorage",
  AZ: "America/Phoenix",
  AR: "America/Chicago",
  CA: "America/Los_Angeles",
  CO: "America/Denver",
  CT: "America/New_York",
  DC: "America/New_York",
  DE: "America/New_York",
  FL: "America/New_York",
  GA: "America/New_York",
  HI: "Pacific/Honolulu",
  IA: "America/Chicago",
  ID: "America/Boise",
  IL: "America/Chicago",
  IN: "America/Indiana/Indianapolis",
  KS: "America/Chicago",
  KY: "America/New_York",
  LA: "America/Chicago",
  MA: "America/New_York",
  MD: "America/New_York",
  ME: "America/New_York",
  MI: "America/Detroit",
  MN: "America/Chicago",
  MO: "America/Chicago",
  MS: "America/Chicago",
  MT: "America/Denver",
  NC: "America/New_York",
  ND: "America/Chicago",
  NE: "America/Chicago",
  NH: "America/New_York",
  NJ: "America/New_York",
  NM: "America/Denver",
  NV: "America/Los_Angeles",
  NY: "America/New_York",
  OH: "America/New_York",
  OK: "America/Chicago",
  OR: "America/Los_Angeles",
  PA: "America/New_York",
  RI: "America/New_York",
  SC: "America/New_York",
  SD: "America/Chicago",
  TN: "America/Chicago",
  TX: "America/Chicago",
  UT: "America/Denver",
  VA: "America/New_York",
  VT: "America/New_York",
  WA: "America/Los_Angeles",
  WI: "America/Chicago",
  WV: "America/New_York",
  WY: "America/Denver",
};

/**
 * Instant, zero-CORS IANA timezone resolution from coordinates + US state
 * (handling split-timezone states like FL Panhandle, East TN, El Paso TX,
 * Northern ID, Western ND/SD/NE/KS, NW/SW Indiana, and Upper Peninsula MI).
 */
export const ianaFromCoordsAndState = (
  lat: number,
  lng: number,
  stateCode?: string,
): string | null => {
  const st = (stateCode ?? "").trim().toUpperCase();
  if (st === "FL" && lng < -85.0) return "America/Chicago";
  if (st === "TN" && lng > -85.3) return "America/New_York";
  if (st === "TX" && lng < -104.85) return "America/Denver";
  if (st === "ID" && lat >= 45.55) return "America/Los_Angeles";
  if (st === "OR" && lng >= -117.5 && lat >= 43.2) return "America/Boise";
  if (st === "KY" && lng < -86.1) return "America/Chicago";
  if (st === "IN" && ((lat >= 41.1 && lng < -86.8) || (lat < 38.4 && lng < -87.1))) {
    return "America/Chicago";
  }
  if (st === "MI" && lat >= 45.1 && lng < -87.4) return "America/Chicago";
  if (st === "ND" && lng <= -101.5 && lat < 47.5) return "America/Denver";
  if (st === "SD" && lng <= -100.8) return "America/Denver";
  if (st === "NE" && lng <= -101.5) return "America/Denver";
  if (st === "KS" && lng <= -101.5) return "America/Denver";
  if (st && STATE_DEFAULT_IANA[st]) return STATE_DEFAULT_IANA[st];

  if (!Number.isFinite(lat) || !Number.isFinite(lng) || (lat === 0 && lng === 0)) {
    return null;
  }
  if (lng <= -150) return "Pacific/Honolulu";
  if (lng <= -130) return "America/Anchorage";
  if (lng <= -114.5) return "America/Los_Angeles";
  if (lng <= -102.0) return "America/Denver";
  if (lng <= -85.5) return "America/Chicago";
  return "America/New_York";
};

export const ADDRESS_PRIMARY_TYPES = ["street_address", "premise", "subpremise", "route"];

/** Resolve a known full address to coordinates + IANA timezone via Places API (New). */
export const resolveAddressPlace = async (
  address: string,
): Promise<{ lat: number; lng: number; timezoneId: string | null } | null> => {
  if (!address.trim()) return null;
  let placesLib: google.maps.PlacesLibrary;
  try {
    placesLib = await loadPlacesLibrary();
  } catch {
    return null;
  }
  try {
    const { AutocompleteSessionToken, AutocompleteSuggestion } = placesLib;
    const sessionToken = new AutocompleteSessionToken();
    const { suggestions } =
      await AutocompleteSuggestion.fetchAutocompleteSuggestions({
        input: address.trim(),
        includedPrimaryTypes: ADDRESS_PRIMARY_TYPES,
        region: "us",
        sessionToken,
      });
    const pred = suggestions?.[0]?.placePrediction;
    if (!pred) return null;
    const place = pred.toPlace();
    await place.fetchFields({ fields: ["location", "addressComponents"] });
    const loc = place.location;
    if (!loc) return null;
    const lat = loc.lat();
    const lng = loc.lng();
    const state = place.addressComponents?.find((c) =>
      c.types.includes("administrative_area_level_1"),
    )?.shortText ?? undefined;
    return {
      lat,
      lng,
      timezoneId: ianaFromCoordsAndState(lat, lng, state),
    };
  } catch {
    return null;
  }
};

export const matchTimezoneOption = <
  T extends { id: string; name: string | null; code?: string | null },
>(
  ianaId: string,
  options: ReadonlyArray<T | null | undefined>,
): T | null => {
  const isDst = (() => {
    try {
      const now = new Date();
      const jan = new Date(now.getFullYear(), 0, 1).toLocaleString("en-US", {
        timeZone: ianaId,
        timeZoneName: "short",
      });
      const jul = new Date(now.getFullYear(), 6, 1).toLocaleString("en-US", {
        timeZone: ianaId,
        timeZoneName: "short",
      });
      const cur = now.toLocaleString("en-US", {
        timeZone: ianaId,
        timeZoneName: "short",
      });
      const curAbbr = cur.split(" ").pop();
      const janAbbr = jan.split(" ").pop();
      const julAbbr = jul.split(" ").pop();
      return curAbbr === julAbbr && julAbbr !== janAbbr;
    } catch {
      return false;
    }
  })();

  const map: Record<string, [string, string]> = {
    "America/Los_Angeles": ["PDT", "PST"],
    "America/Tijuana": ["PDT", "PST"],
    "America/Denver": ["MDT", "MST"],
    "America/Boise": ["MDT", "MST"],
    "America/Phoenix": ["MST", "MST"],
    "America/Chicago": ["CDT", "CST"],
    "America/Indiana/Indianapolis": ["EDT", "EST"],
    "America/Detroit": ["EDT", "EST"],
    "America/New_York": ["EDT", "EST"],
    "America/Anchorage": ["AKDT", "AKST"],
    "America/Juneau": ["AKDT", "AKST"],
    "Pacific/Honolulu": ["HST", "HST"],
    "America/Adak": ["HDT", "HST"],
  };
  const target = map[ianaId];
  if (!target) return null;
  const want = (isDst ? target[0] : target[1]).toUpperCase();
  const byCode = options.find(
    (o) => o && (o.code ?? "").trim().toUpperCase() === want,
  );
  if (byCode) return byCode as T;
  const byName = options.find((o) => {
    if (!o) return false;
    const upper = (o.name ?? "").toUpperCase();
    return (
      upper.includes(`-${want} `) ||
      upper.includes(`-${want}(`) ||
      upper.includes(` ${want} `) ||
      upper.endsWith(want)
    );
  });
  return (byName as T | undefined) ?? null;
};
