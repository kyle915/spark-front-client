import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  rankMatchingStores,
  storeDistanceMiles,
  type StoreSuggestion,
} from "./storeSuggestions";

const CHANDLER_GPS = { lat: 33.3528, lng: -111.8765 };

const PHOENIX_CIRCLE_K: StoreSuggestion = {
  name: "12/9/2026 - North 40th Street, Phoenix, Arizona 85032 (Circle k)",
  address: "North 40th Street, Phoenix, Arizona 85032",
  lat: 33.6122,
  lng: -111.9955,
};

const CHANDLER_CIRCLE_K: StoreSuggestion = {
  name: "American Ice - Circle K Chandler (3033 N. Dobson Rd.)",
  address: "3033 N. Dobson Rd., Chandler, AZ 85224",
  lat: 33.3531,
  lng: -111.8762,
};

const SCOTTSDALE_CIRCLE_K: StoreSuggestion = {
  name: "American Ice - Circle K Scottsdale (6901 E. Indian School)",
  address: "6901 E. Indian School, Scottsdale, AZ 85251",
  lat: 33.4949,
  lng: -111.9324,
};

describe("walk-in store proximity ranking & guardrails", () => {
  it("ranks the nearby Chandler Circle K ahead of yesterday's 19-mile-away Phoenix Circle K when GPS is known", () => {
    const stores = [PHOENIX_CIRCLE_K, SCOTTSDALE_CIRCLE_K, CHANDLER_CIRCLE_K];
    const ranked = rankMatchingStores(stores, "Circle K", CHANDLER_GPS);
    expect(ranked[0]).toEqual(CHANDLER_CIRCLE_K);

    const chandlerDist = storeDistanceMiles(CHANDLER_CIRCLE_K, CHANDLER_GPS);
    const phoenixDist = storeDistanceMiles(PHOENIX_CIRCLE_K, CHANDLER_GPS);
    expect(chandlerDist).not.toBeNull();
    expect(phoenixDist).not.toBeNull();
    expect(chandlerDist!).toBeLessThan(0.2);
    expect(phoenixDist!).toBeGreaterThan(15);
  });

  it("preserves original order when GPS is unavailable", () => {
    const stores = [PHOENIX_CIRCLE_K, CHANDLER_CIRCLE_K];
    expect(rankMatchingStores(stores, "Circle K", null)).toEqual(stores);
    expect(storeDistanceMiles(CHANDLER_CIRCLE_K, null)).toBeNull();
  });

  it("surfaces StoreFix directly on the shift view (outside the collapsed Shift prep drawer) and offers pre-clock + geofence store switch actions", () => {
    const src = readFileSync(resolve(__dirname, "SparkCheckin.tsx"), "utf8");
    const prepSectionStart = src.indexOf('aria-label="Shift prep and resources"');
    const storeFixPos = src.indexOf("<StoreFix");
    expect(prepSectionStart).toBeGreaterThan(-1);
    expect(storeFixPos).toBeGreaterThan(-1);
    expect(storeFixPos).toBeLessThan(prepSectionStart);

    // prepItemCount must no longer include hasStoreFix.
    const prepCountBlock = src.slice(
      src.indexOf("const prepItemCount ="),
      src.indexOf("return (", src.indexOf("const prepItemCount =")),
    );
    expect(prepCountBlock).not.toContain("hasStoreFix");

    // Pre-clock and geofence dialog store-change buttons exist.
    expect(src).toContain('data-testid="checkin-preclock-change-store"');
    expect(src).toContain('data-testid="geofence-change-store-btn"');
  });

  it("keeps IdentifyStep GPS fresh, suppresses address-overwriting chain dropdowns, and forwards live GPS to /identify", () => {
    const src = readFileSync(resolve(__dirname, "IdentifyStep.tsx"), "utf8");
    expect(src).toContain("allowNameStorePicker");
    expect(src).toContain('storeSuggestField === "name" && allowNameStorePicker');
    expect(src).toContain("maximumAge: 0");
    expect(src).toContain("json.storeName");
    expect(src).toContain("gpsTrusted: true");
  });
});
