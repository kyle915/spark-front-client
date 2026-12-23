/// <reference types="google.maps" />
import { useEffect, useId, useRef, useState } from "react";
import {
  ADDRESS_PRIMARY_TYPES,
  canonicalRetailerName,
  ianaFromCoordsAndState,
  loadPlacesLibrary,
  shouldAutoResolveTyped,
  type ResolvedPlace,
} from "./googlePlacesHelpers";

export type { ResolvedPlace } from "./googlePlacesHelpers";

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

type Props = {
  value: string;
  onChange: (v: string) => void;
  onResolved?: (place: ResolvedPlace) => void;
  /** Lets a label outside point at the box. */
  id?: string;
  placeholder?: string;
  className?: string;
  style?: React.CSSProperties;
  bias?: "address" | "establishment" | "place";
  allowFreeText?: boolean;
  suggestionTheme?: "dark" | "light";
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
  id,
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
  const ownId = useId();
  const inputId = id ?? ownId;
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
                className="mono text-xs"
                style={{ letterSpacing: "0.18em" }}
              >
                + USE “{value}” AS TYPED
              </div>
              <div
                className="text-xs mt-0.5"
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
