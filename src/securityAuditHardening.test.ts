import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  toSafeEmbedSrc,
  toSafeExternalHref,
  toSafeHref,
} from "@/utils/safeUrl";
import {
  IDENTITY_TTL_MS,
  clearIdentity,
  readIdentity,
  writeIdentity,
} from "@/components/pages/checkin/checkinHelpers";
import {
  CLOCK_PROFILE_TTL_MS,
  clearSavedProfile,
  loadDevice,
  saveProfile,
  saveSessionToken,
} from "@/public/clock/clockDevice";
import {
  PUBLIC_FORM_DRAFT_TTL_MS,
  readPublicFormDraft,
  writePublicFormDraft,
  type DraftStorage,
} from "@/public/form/publicFormDraft";
import { refreshAccessTokenSingleFlight } from "@/api/relay/environment";
import { useAuthStore } from "@/store/authStore";

function makeMemoryStorage(): Storage & DraftStorage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    key: (i: number) => [...map.keys()][i] ?? null,
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
    removeItem: (k: string) => {
      map.delete(k);
    },
  };
}

describe("safeUrl protocol guards", () => {
  it("allows safe http/https external links and rejects dangerous or relative URLs", () => {
    expect(toSafeExternalHref("https://ups.com/track?id=123")).toBe(
      "https://ups.com/track?id=123",
    );
    expect(toSafeExternalHref("http://example.com/path")).toBe(
      "http://example.com/path",
    );
    expect(toSafeExternalHref("javascript:alert(1)")).toBeNull();
    expect(toSafeExternalHref("java\nscript:alert(1)")).toBeNull();
    expect(toSafeExternalHref("vbscript:msgbox(1)")).toBeNull();
    expect(toSafeExternalHref("data:text/html,<script>alert(1)</script>")).toBeNull();
    expect(toSafeExternalHref("//evil.example/phish")).toBeNull();
    expect(toSafeExternalHref("/relative/path")).toBeNull();
    expect(toSafeExternalHref("mailto:test@example.com")).toBeNull();
    expect(toSafeExternalHref("")).toBeNull();
    expect(toSafeExternalHref(null)).toBeNull();
  });

  it("allows safe relative, http(s), mailto, and tel URLs in toSafeHref", () => {
    expect(toSafeHref("/training/ld/field-guide.html")).toBe(
      "/training/ld/field-guide.html",
    );
    expect(toSafeHref("https://storage.googleapis.com/bucket/a.pdf")).toBe(
      "https://storage.googleapis.com/bucket/a.pdf",
    );
    expect(toSafeHref("mailto:events@igniteproductions.co")).toBe(
      "mailto:events@igniteproductions.co",
    );
    expect(toSafeHref("tel:+15551234567")).toBe("tel:+15551234567");
    expect(toSafeHref("//evil.example")).toBeNull();
    expect(toSafeHref("/\\evil.example")).toBeNull();
    expect(toSafeHref("javascript:alert(1)")).toBeNull();
    expect(toSafeHref("data:image/svg+xml,<svg/>")).toBeNull();
  });

  it("restricts toSafeEmbedSrc to https and single-slash same-origin paths", () => {
    expect(toSafeEmbedSrc("/training/ld/field-guide.html")).toBe(
      "/training/ld/field-guide.html",
    );
    expect(toSafeEmbedSrc("https://www.youtube-nocookie.com/embed/abc")).toBe(
      "https://www.youtube-nocookie.com/embed/abc",
    );
    expect(toSafeEmbedSrc("http://insecure.example/embed")).toBeNull();
    expect(toSafeEmbedSrc("javascript:alert(1)")).toBeNull();
    expect(toSafeEmbedSrc("data:text/html,hi")).toBeNull();
    expect(toSafeEmbedSrc("//evil.example/embed")).toBeNull();
  });
});

describe("non-destructive refreshAccessTokenSingleFlight", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    const ls = makeMemoryStorage();
    ls.setItem("@token", "expired-jwt");
    ls.setItem("@refreshToken", "valid-refresh-token");
    vi.stubGlobal("window", { localStorage: ls });
    vi.stubGlobal("localStorage", ls);
    useAuthStore.setState({
      token: "expired-jwt",
      refreshToken: "valid-refresh-token",
    });
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.unstubAllGlobals();
  });

  it("preserves stored session tokens on network error, 503, and 429", async () => {
    const logoutSpy = vi.fn();
    useAuthStore.setState({ logout: logoutSpy });

    globalThis.fetch = vi
      .fn()
      .mockRejectedValueOnce(new TypeError("Failed to fetch")) as unknown as typeof fetch;
    expect(await refreshAccessTokenSingleFlight()).toBeNull();
    expect(logoutSpy).not.toHaveBeenCalled();
    expect(window.localStorage.getItem("@refreshToken")).toBe("valid-refresh-token");

    globalThis.fetch = vi
      .fn()
      .mockResolvedValueOnce(new Response("Service Unavailable", { status: 503 })) as unknown as typeof fetch;
    expect(await refreshAccessTokenSingleFlight()).toBeNull();
    expect(logoutSpy).not.toHaveBeenCalled();

    globalThis.fetch = vi
      .fn()
      .mockResolvedValueOnce(new Response("Too Many Requests", { status: 429 })) as unknown as typeof fetch;
    expect(await refreshAccessTokenSingleFlight()).toBeNull();
    expect(logoutSpy).not.toHaveBeenCalled();
  });

  it("logs out on definitive 401 or explicit HTTP 200 GraphQL refusal", async () => {
    const logoutSpy = vi.fn();
    useAuthStore.setState({ logout: logoutSpy });

    globalThis.fetch = vi
      .fn()
      .mockResolvedValueOnce(new Response("Unauthorized", { status: 401 })) as unknown as typeof fetch;
    expect(await refreshAccessTokenSingleFlight()).toBeNull();
    expect(logoutSpy).toHaveBeenCalledTimes(1);

    logoutSpy.mockClear();
    globalThis.fetch = vi.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({ data: { refreshToken: { success: false, token: null } } }),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
    ) as unknown as typeof fetch;
    expect(await refreshAccessTokenSingleFlight()).toBeNull();
    expect(logoutSpy).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["granted", 200, { data: { refreshToken: { success: true, token: { token: "annas-new-token" } } } }],
    ["refused", 401, {}],
  ])("leaves the next person alone when a renewal is %s too late", async (_, status, body) => {
    const logoutSpy = vi.fn();
    useAuthStore.setState({ logout: logoutSpy });
    globalThis.fetch = vi.fn().mockImplementationOnce(async () => {
      // Someone else signs in while the renewal is on its way.
      window.localStorage.setItem("@token", "berts-token");
      window.localStorage.setItem("@refreshToken", "berts-refresh-token");
      useAuthStore.setState({ token: "berts-token", refreshToken: "berts-refresh-token" });
      return new Response(JSON.stringify(body), { status });
    }) as unknown as typeof fetch;

    expect(await refreshAccessTokenSingleFlight()).toBeNull();
    expect(window.localStorage.getItem("@token")).toBe("berts-token");
    expect(useAuthStore.getState().token).toBe("berts-token");
    expect(logoutSpy).not.toHaveBeenCalled();
  });

  it("keeps the renewal when only another tab signed in again meanwhile", async () => {
    const logoutSpy = vi.fn();
    // Signed in by password: the page itself holds no renewal token.
    useAuthStore.setState({ logout: logoutSpy, refreshToken: null });
    globalThis.fetch = vi.fn().mockImplementationOnce(async () => {
      window.localStorage.setItem("@refreshToken", "from-the-other-tab");
      return new Response(
        JSON.stringify({ data: { refreshToken: { success: true, token: { token: "renewed" } } } }),
      );
    }) as unknown as typeof fetch;

    expect(await refreshAccessTokenSingleFlight()).toBe("renewed");
    expect(useAuthStore.getState().token).toBe("renewed");
    expect(logoutSpy).not.toHaveBeenCalled();
  });

  it("does not sign someone back in who left during the renewal", async () => {
    globalThis.fetch = vi.fn().mockImplementationOnce(async () => {
      window.localStorage.removeItem("@token");
      window.localStorage.removeItem("@refreshToken");
      useAuthStore.setState({ token: null, refreshToken: null });
      return new Response(
        JSON.stringify({ data: { refreshToken: { success: true, token: { token: "late" } } } }),
      );
    }) as unknown as typeof fetch;

    expect(await refreshAccessTokenSingleFlight()).toBeNull();
    expect(window.localStorage.getItem("@token")).toBeNull();
    expect(useAuthStore.getState().token).toBeNull();
  });
});

describe("14-day public PII expiry & clear helpers", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("expires and clears check-in identity after 14 days", () => {
    const ls = makeMemoryStorage();
    vi.stubGlobal("window", { localStorage: ls });
    const t0 = 1_700_000_000_000;
    writeIdentity(
      "LD-1",
      { firstName: "Alex", lastName: "Rivera", phone: "5551234567", email: "a@b.com" },
      t0,
    );
    expect(readIdentity("LD-1", t0 + 1000).firstName).toBe("Alex");
    expect(readIdentity("LD-1", t0 + IDENTITY_TTL_MS + 1).firstName).toBe("");

    writeIdentity(
      "LD-1",
      { firstName: "Alex", lastName: "Rivera", phone: "5551234567", email: "" },
      t0,
    );
    clearIdentity("LD-1");
    expect(readIdentity("LD-1", t0).firstName).toBe("");
  });

  it("expires public clock profile after 14 days while preserving active session token", () => {
    const ls = makeMemoryStorage();
    vi.stubGlobal("window", { localStorage: ls });
    const t0 = 1_700_000_000_000;
    saveSessionToken("tok-1", "sess-abc");
    saveProfile(
      "tok-1",
      {
        firstName: "Sam",
        lastName: "Lee",
        email: "sam@example.com",
        market: "LA",
        address: "123 Main",
      },
      t0,
    );
    expect(loadDevice("tok-1", t0 + 1000).profile.firstName).toBe("Sam");

    const expired = loadDevice("tok-1", t0 + CLOCK_PROFILE_TTL_MS + 1);
    expect(expired.profile.firstName).toBe("");
    expect(expired.sessionToken).toBe("sess-abc");

    saveProfile(
      "tok-1",
      {
        firstName: "Sam",
        lastName: "Lee",
        email: "sam@example.com",
        market: "LA",
        address: "123 Main",
      },
      t0,
    );
    clearSavedProfile("tok-1");
    const cleared = loadDevice("tok-1", t0);
    expect(cleared.profile.firstName).toBe("");
    expect(cleared.sessionToken).toBe("sess-abc");
  });

  it("expires public express form drafts after 14 days", () => {
    const storage = makeMemoryStorage();
    const t0 = 1_700_000_000_000;
    writePublicFormDraft(
      "liquid-death",
      {
        venue: "Whole Foods #10",
        address: "",
        latitude: null,
        longitude: null,
        storeQ: "",
        pickedStore: null,
        date: "",
        extraDates: [],
        visitSlots: [{ date: "", startTime: "12:00", endTime: "16:00" }],
        startTime: "12:00",
        endTime: "16:00",
        timezoneId: "",
        requestTypeId: "",
        productIds: [],
        productNameById: {},
        selectedProductTypeId: null,
        requestorEmail: "rep@brand.com",
        requestorName: "Taylor",
        storeContact: "",
        storeManagerName: "",
        storeManagerPhone: "",
        baCount: 1,
        distributorQ: "",
        distributorId: "",
        distributorName: "",
        notes: "",
        schedulingStatus: "",
        nonActiveProductRequired: "",
        casesToBeShipped: "",
        accountSpendAmount: "",
        eventAssetsNeeded: "",
        loadInTime: "",
        onsitePoc: "",
        additionalTeamDetails: "",
        multiBrand: null,
        coBrandSelection: {},
      },
      storage,
      t0,
    );
    expect(readPublicFormDraft("liquid-death", storage, t0 + 1000)?.venue).toBe(
      "Whole Foods #10",
    );
    expect(
      readPublicFormDraft(
        "liquid-death",
        storage,
        t0 + PUBLIC_FORM_DRAFT_TTL_MS + 1,
      ),
    ).toBeNull();
  });

  it("keeps check-in SW /assets/ cache bounded to 150 entries", () => {
    const swSrc = readFileSync(
      path.resolve(import.meta.dirname, "../public/checkin/sw.js"),
      "utf8",
    );
    expect(swSrc).toContain('const ASSETS_CACHE = "spark-checkin-assets-v1"');
    expect(swSrc).toContain("const ASSETS_CACHE_LIMIT = 150");
    expect(swSrc).toContain("trimCache(cache, ASSETS_CACHE_LIMIT)");
  });
});
