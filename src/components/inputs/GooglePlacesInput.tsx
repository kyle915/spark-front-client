/// <reference types="google.maps" />
import { useEffect, useId, useRef, useState } from "react";

/**
 * Spark v2 — Google Places API (New) autocomplete input.
 *
 * Uses the modern, promise-based Places API (New) JS SDK (`importLibrary("places")`,
 * `AutocompleteSuggestion.fetchAutocompleteSuggestions`, `AutocompleteSessionToken`,
 * and `Place.fetchFields`) — zero legacy `AutocompleteService` or `PlacesService`.
 *
 * Session tokens bundle all keystrokes in a typing session with the resulting
 * `Place.fetchFields` call into a single session, then reset automatically.
 */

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

type Props = {
  value: string;
  onChange: (v: string) => void;
  onResolved?: (place: ResolvedPlace) => void;
  placeholder?: string;
  className?: string;
  style?: React.CSSProperties;
  bias?: "address" | "establishment" | "place";
  allowFreeText?: boolean;
  suggestionTheme?: "dark" | "light";
};

declare global {
  interface Window {
    __sparkPlacesLibLoading?: Promise<google.maps.PlacesLibrary>;
  }
}

const loadPlacesLibrary = async (): Promise<google.maps.PlacesLibrary> => {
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

const ADDRESS_PRIMARY_TYPES = ["street_address", "premise", "subpremise", "route"];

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

type SuggestionItem = {
  placeId: string;
  main: string;
  sub: string;
  prediction: google.maps.places.PlacePrediction;
};

export default function GooglePlacesInput({
  value,
  onChange,
  onResolved,
  placeholder,
  className,
  style,
  bias = "address",
  allowFreeText = true,
  suggestionTheme = "dark",
}: Props) {
  const [suggestions, setSuggestions] = useState<SuggestionItem[]>([]);
  const [open, setOpen] = useState(false);
  const [placesLib, setPlacesLib] = useState<google.maps.PlacesLibrary | null>(null);
  const debounceRef = useRef<number | null>(null);
  const sessionTokenRef = useRef<google.maps.places.AutocompleteSessionToken | null>(
    null,
  );
  const inputId = useId();
  const freeTextChosenRef = useRef(false);

  useEffect(() => {
    let active = true;
    loadPlacesLibrary()
      .then((lib) => {
        if (active) setPlacesLib(lib);
      })
      .catch(() => {
        if (active) setPlacesLib(null);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!placesLib) return;
    if (debounceRef.current) window.clearTimeout(debounceRef.current);
    if (!value || value.length < 3) {
      setSuggestions([]);
      return;
    }
    debounceRef.current = window.setTimeout(() => {
      const { AutocompleteSessionToken, AutocompleteSuggestion } = placesLib;
      if (!sessionTokenRef.current) {
        sessionTokenRef.current = new AutocompleteSessionToken();
      }
      const req: google.maps.places.AutocompleteRequest = {
        input: value,
        region: "us",
        sessionToken: sessionTokenRef.current,
      };
      if (bias === "address") {
        req.includedPrimaryTypes = ADDRESS_PRIMARY_TYPES;
      }
      AutocompleteSuggestion.fetchAutocompleteSuggestions(req)
        .then(({ suggestions: raw }) => {
          const mapped: SuggestionItem[] = [];
          for (const item of raw ?? []) {
            const pred = item.placePrediction;
            if (!pred) continue;
            mapped.push({
              placeId: pred.placeId,
              main: pred.mainText?.text ?? pred.text.text,
              sub: pred.secondaryText?.text ?? "",
              prediction: pred,
            });
          }
          if (bias === "establishment") {
            const seen: Record<string, SuggestionItem> = {};
            const deduped: SuggestionItem[] = [];
            for (const s of mapped) {
              const canon = canonicalRetailerName(s.main).toLowerCase();
              if (!canon || seen[canon]) continue;
              const entry: SuggestionItem = {
                ...s,
                main: canonicalRetailerName(s.main),
                sub: "",
              };
              seen[canon] = entry;
              deduped.push(entry);
            }
            setSuggestions(deduped);
          } else {
            setSuggestions(mapped);
          }
        })
        .catch(() => {
          setSuggestions([]);
        });
    }, 200);
  }, [value, placesLib, bias]);

  const pick = async (prediction: google.maps.places.PlacePrediction, fallbackLabel: string) => {
    if (!placesLib) return;
    try {
      const place = prediction.toPlace();
      await place.fetchFields({
        fields: ["displayName", "formattedAddress", "location", "addressComponents"],
      });
      // Reset session token immediately after Place.fetchFields consumes it.
      sessionTokenRef.current = null;

      const fa = place.formattedAddress ?? fallbackLabel;
      const placeName = place.displayName ?? "";
      const retailerName = canonicalRetailerName(
        placeName || fa.split(",")[0] || "",
      );
      const loc = place.location;
      const lat = loc?.lat() ?? 0;
      const lng = loc?.lng() ?? 0;
      const comp = (type: string) =>
        place.addressComponents?.find((c) => c.types.includes(type));
      const city =
        comp("locality")?.longText ??
        comp("sublocality")?.longText ??
        comp("postal_town")?.longText ??
        undefined;
      const state = comp("administrative_area_level_1")?.shortText ?? undefined;
      const zip = comp("postal_code")?.longText ?? undefined;
      const tz = ianaFromCoordsAndState(lat, lng, state);

      if (bias === "establishment") {
        onChange(retailerName || fa);
      } else if (bias === "place") {
        const composed = placeName && placeName !== fa ? `${placeName} — ${fa}` : fa;
        onChange(composed);
      } else {
        onChange(fa);
      }
      setOpen(false);
      setSuggestions([]);
      onResolved?.({
        placeName,
        retailerName,
        formattedAddress: fa,
        lat,
        lng,
        city,
        state,
        zip,
        timezoneId: tz ?? undefined,
      });
    } catch {
      sessionTokenRef.current = null;
    }
  };

  const resolveTyped = (raw: string) => {
    if (!placesLib || !raw || raw.length < 4) return;
    if (freeTextChosenRef.current) return;
    if (bias === "establishment") return;
    const { AutocompleteSessionToken, AutocompleteSuggestion } = placesLib;
    if (!sessionTokenRef.current) {
      sessionTokenRef.current = new AutocompleteSessionToken();
    }
    AutocompleteSuggestion.fetchAutocompleteSuggestions({
      input: raw,
      includedPrimaryTypes: ADDRESS_PRIMARY_TYPES,
      region: "us",
      sessionToken: sessionTokenRef.current,
    })
      .then(({ suggestions: preds }) => {
        const best = preds?.[0]?.placePrediction;
        if (!best) return;
        const main = best.mainText?.text ?? best.text.text;
        if (!shouldAutoResolveTyped(raw, main)) return;
        void pick(best, best.text.text);
      })
      .catch(() => undefined);
  };

  const light = suggestionTheme === "light";
  const showPanel =
    open &&
    (suggestions.length > 0 ||
      (allowFreeText && value.trim().length >= 3) ||
      (!allowFreeText && value.trim().length >= 3 && suggestions.length === 0));

  return (
    <div className="relative" style={{ width: "100%" }}>
      <input
        id={inputId}
        value={value}
        onChange={(e) => {
          freeTextChosenRef.current = false;
          onChange(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => {
          window.setTimeout(() => setOpen(false), 120);
          resolveTyped(value);
        }}
        placeholder={placeholder}
        className={className}
        style={style}
        autoComplete="off"
      />
      {showPanel ? (
        <div
          className="absolute left-0 right-0 z-30 mt-1 rounded-xl overflow-hidden"
          style={{
            background: light ? "#fff" : "var(--spark-surface, #11140e)",
            border: light
              ? "1px solid #e5e7eb"
              : "1px solid var(--spark-border, #1f2418)",
            boxShadow: light
              ? "0 10px 28px rgba(15,23,42,0.12)"
              : "0 8px 24px rgba(0,0,0,0.4)",
          }}
        >
          {suggestions.map((s) => (
            <button
              type="button"
              key={s.placeId}
              onMouseDown={(e) => {
                e.preventDefault();
                freeTextChosenRef.current = false;
                void pick(s.prediction, `${s.main}${s.sub ? ", " + s.sub : ""}`);
              }}
              className="block w-full text-left px-3 py-2.5 transition"
              style={{
                color: light ? "#111827" : "var(--spark-text, #f2f3ee)",
                borderTop: light
                  ? "1px solid #f3f4f6"
                  : "1px solid rgba(var(--spark-ink-rgb),0.04)",
                background: "transparent",
              }}
              onMouseEnter={(e) =>
                (e.currentTarget.style.background = light
                  ? "#f3f4f6"
                  : "rgba(var(--spark-accent-rgb),0.06)")
              }
              onMouseLeave={(e) =>
                (e.currentTarget.style.background = "transparent")
              }
            >
              <div className="text-sm font-semibold">{s.main}</div>
              {s.sub ? (
                <div
                  className="text-[12px] mt-0.5"
                  style={{
                    color: light ? "#4b5563" : "rgba(var(--spark-ink-rgb),0.55)",
                    lineHeight: 1.35,
                  }}
                >
                  {s.sub}
                </div>
              ) : null}
            </button>
          ))}
          {!allowFreeText &&
          suggestions.length === 0 &&
          value.trim().length >= 3 ? (
            <div
              className="px-3 py-2.5 text-[12px]"
              style={{ color: light ? "#6b7280" : "rgba(var(--spark-ink-rgb),0.55)" }}
            >
              Keep typing, then pick a suggestion so we can map the miles.
            </div>
          ) : null}
          {allowFreeText ? (
            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                freeTextChosenRef.current = true;
                sessionTokenRef.current = null;
                onChange(value);
                setOpen(false);
                setSuggestions([]);
              }}
              className="block w-full text-left px-3 py-2.5"
              style={{
                background: light ? "#f9fafb" : "rgba(var(--spark-ink-rgb),0.02)",
                borderTop: light
                  ? "1px solid #e5e7eb"
                  : "1px solid rgba(var(--spark-ink-rgb),0.06)",
                color: light ? "#166534" : "var(--spark-lime, #f2f3ee)",
              }}
              onMouseEnter={(e) =>
                (e.currentTarget.style.background = light
                  ? "#ecfdf5"
                  : "rgba(var(--spark-accent-rgb),0.08)")
              }
              onMouseLeave={(e) =>
                (e.currentTarget.style.background = light
                  ? "#f9fafb"
                  : "rgba(var(--spark-ink-rgb),0.02)")
              }
            >
              <div
                className="mono text-[10px]"
                style={{ letterSpacing: "0.18em" }}
              >
                + USE “{value}” AS TYPED
              </div>
              <div
                className="text-[11px] mt-0.5"
                style={{ color: light ? "#6b7280" : "rgba(var(--spark-ink-rgb),0.55)" }}
              >
                Don&apos;t see your account? We&apos;ll save it exactly as you
                wrote it.
              </div>
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
