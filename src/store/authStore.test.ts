import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readHydratedAuthSnapshot, useAuthStore } from "./authStore";
import { useAlertStore } from "./alertStore";

function createMemoryStorage(initial: Record<string, string> = {}) {
  const store = new Map<string, string>(Object.entries(initial));
  return {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, String(value));
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
    clear: () => {
      store.clear();
    },
    snapshot: () => Object.fromEntries(store.entries()),
  };
}

describe("useAuthStore persisted session cleanup", () => {
  beforeEach(() => {
    vi.stubGlobal("window", {
      matchMedia: () => ({ matches: false }),
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    useAuthStore.setState({
      user: null,
      token: null,
      refreshToken: null,
      tenantUuid: null,
      tenantId: null,
      tenantSlug: null,
      membershipUuid: null,
      workspaceRole: null,
      tenantMeta: null,
      isAuthenticated: false,
      loading: false,
      error: null,
    });
    useAlertStore.setState({ alerts: [] });
  });

  it("clears @token, @tenantUuid, and all persisted tenant keys when loadFromStorage() fails with { data: { me: null } }", async () => {
    const storage = createMemoryStorage({
      "@token": "expired.jwt.sig",
      "@refreshToken": "stale-refresh-jwt",
      "@userSnapshot": JSON.stringify({
        id: "UserNode:999",
        email: "demo@example.com",
      }),
      "@tenantUuid": "11111111-1111-4111-8111-111111111111",
      "@tenantId": "VGVuYW50OjEwMQ==",
      "@tenantSlug": "spark-demo-beverage",
      "@membershipUuid": "aaaa1111-1111-4111-8111-111111111111",
      "@workspaceRole": "admin",
      "@tenantLogo": "https://example.com/logo.png",
      "@tenantRequestUrlName": "Spark Demo Beverage",
      "@tenantCheckinCode": "SD-DEMO01",
    });
    vi.stubGlobal("localStorage", storage);

    const fetchMock = vi.fn(async () => ({
      status: 200,
      headers: new Headers(),
      json: async () => ({
        data: { me: null },
      }),
    }));
    vi.stubGlobal("fetch", fetchMock);

    await useAuthStore.getState().loadFromStorage();

    expect(storage.getItem("@token")).toBeNull();
    expect(storage.getItem("@refreshToken")).toBeNull();
    expect(storage.getItem("@userSnapshot")).toBeNull();
    expect(storage.getItem("@tenantUuid")).toBeNull();
    expect(storage.getItem("@tenantId")).toBeNull();
    expect(storage.getItem("@tenantSlug")).toBeNull();
    expect(storage.getItem("@membershipUuid")).toBeNull();
    expect(storage.getItem("@workspaceRole")).toBeNull();
    expect(storage.getItem("@tenantLogo")).toBeNull();
    expect(storage.getItem("@tenantRequestUrlName")).toBeNull();
    expect(storage.getItem("@tenantCheckinCode")).toBeNull();

    const state = useAuthStore.getState();
    expect(state.isAuthenticated).toBe(false);
    expect(state.token).toBeNull();
    expect(state.tenantUuid).toBeNull();
    expect(state.tenantId).toBeNull();
    expect(state.tenantSlug).toBeNull();
    expect(state.membershipUuid).toBeNull();
    expect(state.workspaceRole).toBeNull();
    expect(state.tenantMeta).toBeNull();
  });

  it("keeps the session when the profile load is interrupted", async () => {
    const storage = createMemoryStorage({
      "@token": "good.jwt.sig",
      "@refreshToken": "good-refresh-jwt",
      "@tenantUuid": "11111111-1111-4111-8111-111111111111",
    });
    vi.stubGlobal("localStorage", storage);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new TypeError("Failed to fetch");
      }),
    );

    await useAuthStore.getState().loadFromStorage();

    expect(storage.getItem("@token")).toBe("good.jwt.sig");
    expect(storage.getItem("@refreshToken")).toBe("good-refresh-jwt");
    expect(useAuthStore.getState().isAuthenticated).toBe(true);
  });

  it("keeps the session when the answer about the profile is empty", async () => {
    const storage = createMemoryStorage({ "@token": "good.jwt.sig" });
    vi.stubGlobal("localStorage", storage);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ status: 502, headers: new Headers(), json: async () => ({}) })),
    );

    await useAuthStore.getState().loadFromStorage();

    expect(storage.getItem("@token")).toBe("good.jwt.sig");
    expect(useAuthStore.getState().isAuthenticated).toBe(true);
  });

  it.each([
    ["refused", { data: null, errors: [{ message: "Signature has expired" }] }],
    ["unknown", { data: { me: null } }],
  ])("a late answer that the last person is %s leaves the next one signed in", async (_, late) => {
    const storage = createMemoryStorage({
      "@token": "first.jwt.sig",
      "@refreshToken": "first-refresh",
    });
    vi.stubGlobal("localStorage", storage);
    let answerFirst = () => {};
    const me = { id: "2", uuid: "user-2", email: "second@example.com" };
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init: RequestInit) => {
        const token = (init.headers as Record<string, string>).Authorization;
        if (token === "JWT first.jwt.sig") {
          await new Promise<void>((resolve) => {
            answerFirst = resolve;
          });
          return { status: 200, headers: new Headers(), json: async () => late };
        }
        return { status: 200, headers: new Headers(), json: async () => ({ data: { me } }) };
      }),
    );

    const loading = useAuthStore.getState().loadFromStorage();
    await vi.waitFor(() => expect(fetch).toHaveBeenCalled(), { timeout: 4000 });
    useAuthStore.getState().logout();
    await useAuthStore.getState().socialLogin("second.jwt.sig", "second-refresh");
    answerFirst();
    await loading;

    expect(storage.getItem("@token")).toBe("second.jwt.sig");
    expect(storage.getItem("@refreshToken")).toBe("second-refresh");
    expect(useAuthStore.getState()).toMatchObject({ isAuthenticated: true, token: "second.jwt.sig", user: me });
  });

  it.each([
    ["the sign-in is renewed", "user-1", () => {
      localStorage.setItem("@token", "renewed.jwt.sig");
      useAuthStore.setState({ token: "renewed.jwt.sig" });
    }],
    ["someone else is halfway through signing in", null, () => {
      localStorage.setItem("@token", "second.jwt.sig");
    }],
    ["the person signs out", null, () => useAuthStore.getState().logout()],
  ])("with the profile still on its way, %s", async (_, expected, meanwhile) => {
    vi.stubGlobal("localStorage", createMemoryStorage({
      "@token": "first.jwt.sig",
      "@refreshToken": "first-refresh",
    }));
    useAuthStore.setState({ user: null });
    const me = { id: "1", uuid: "user-1", email: "first@example.com" };
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        meanwhile();
        return { status: 200, headers: new Headers(), json: async () => ({ data: { me } }) };
      }),
    );

    await useAuthStore.getState().loadFromStorage();

    expect(useAuthStore.getState().user?.uuid ?? null).toBe(expected);
  });

  it("leaves nothing of the last person behind when someone else signs in", async () => {
    const storage = createMemoryStorage({
      "@token": "first.jwt.sig",
      "@refreshToken": "first-refresh",
      "@tenantUuid": "first-brand",
      "@tenantLogo": "https://example.com/first.png",
    });
    vi.stubGlobal("localStorage", storage);
    const me = { id: "2", uuid: "user-2", email: "second@example.com" };
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ status: 200, headers: new Headers(), json: async () => ({ data: { me } }) })),
    );

    // A sign-in that brings no refresh token, in a tab that never loaded the first person.
    await useAuthStore.getState().socialLogin("second.jwt.sig", "");

    expect(storage.getItem("@token")).toBe("second.jwt.sig");
    for (const key of ["@refreshToken", "@tenantUuid", "@tenantLogo"]) expect(storage.getItem(key)).toBeNull();
    expect(useAuthStore.getState()).toMatchObject({ isAuthenticated: true, loading: false, user: me });
  });

  it("clears orphan @tenantUuid and tenant keys in readHydratedAuthSnapshot() when @token is absent or invalid", () => {
    const storage = createMemoryStorage({
      "@token": "null",
      "@tenantUuid": "11111111-1111-4111-8111-111111111111",
      "@tenantSlug": "spark-demo-beverage",
      "@membershipUuid": "aaaa1111-1111-4111-8111-111111111111",
    });
    vi.stubGlobal("localStorage", storage);

    const snapshot = readHydratedAuthSnapshot();
    expect(snapshot.isAuthenticated).toBe(false);
    expect(snapshot.token).toBeNull();
    expect(snapshot.tenantUuid).toBeNull();
    expect(storage.getItem("@token")).toBeNull();
    expect(storage.getItem("@tenantUuid")).toBeNull();
    expect(storage.getItem("@tenantSlug")).toBeNull();
    expect(storage.getItem("@membershipUuid")).toBeNull();
  });
});

describe("remembered brand logo", () => {
  const brand = "11111111-1111-4111-8111-111111111111";
  const oldLogo = "https://api.test/api/public/media/o/s0.old.sig/logo.png";
  const newLogo = "https://api.test/api/public/media/o/s0.new.sig/logo.png";
  type Row = { uuid: string; image: string | null };

  /** Signs in from storage with `rows` as the API's brand list. */
  async function openPage(rows: Row[] | (() => Promise<Row[]>)) {
    const { resetRelayStore } = await import("@api/relay/environment");
    resetRelayStore();
    const storage = createMemoryStorage({
      "@token": "good.jwt.sig",
      "@tenantUuid": brand,
      "@tenantId": "brand-id",
      "@tenantSlug": "sample-brand",
      "@tenantLogo": oldLogo,
      "@tenantRequestUrlName": "sample-brand",
      "@tenantCheckinCode": "SB-TEST01",
    });
    vi.stubGlobal("localStorage", storage);
    const answered = vi.fn();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init: RequestInit) => {
        const isBrandList = String(init.body).includes("TenantQuery");
        const json = async () => {
          if (!isBrandList) {
            return { data: { me: { id: "me", uuid: "user-1", email: "a@example.com" } } };
          }
          const list = typeof rows === "function" ? await rows() : rows;
          return {
            data: {
              tenants: {
                totalCount: list.length,
                pageInfo: { hasNextPage: false, hasPreviousPage: false, startCursor: null, endCursor: null },
                edges: list.map((row) => ({
                  cursor: row.uuid,
                  node: {
                    id: row.uuid,
                    uuid: row.uuid,
                    name: "Sample",
                    requestUrlName: "other-name",
                    tenantSlug: "other-slug",
                    checkinCode: "OTHER",
                    image: row.image,
                  },
                })),
              },
            },
          };
        };
        if (isBrandList) answered();
        return { ok: true, status: 200, headers: new Headers(), json };
      }),
    );
    await useAuthStore.getState().loadFromStorage();
    // The code that asks loads on demand, which can take a while on a busy machine.
    await vi.waitFor(() => expect(answered).toHaveBeenCalled(), { timeout: 4000 });
    return storage;
  }
  const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

  beforeEach(() => {
    vi.stubGlobal("window", { matchMedia: () => ({ matches: false }) });
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    useAuthStore.setState({
      user: null,
      token: null,
      refreshToken: null,
      tenantUuid: null,
      tenantId: null,
      tenantSlug: null,
      tenantMeta: null,
      isAuthenticated: false,
    });
    useAlertStore.setState({ alerts: [] });
  });

  it("swaps an old logo link for the current one on page load and leaves the rest alone", async () => {
    const storage = await openPage([
      { uuid: "22222222-2222-4222-8222-222222222222", image: "https://api.test/other.png" },
      { uuid: brand, image: newLogo },
    ]);

    await vi.waitFor(() =>
      expect(useAuthStore.getState().tenantMeta).toEqual({
        logo: newLogo,
        requestUrlName: "sample-brand",
        checkinCode: "SB-TEST01",
      }),
    );
    expect(storage.getItem("@tenantLogo")).toBe(newLogo);
    expect(storage.getItem("@tenantCheckinCode")).toBe("SB-TEST01");
    expect(useAuthStore.getState().tenantSlug).toBe("sample-brand");
    expect(useAuthStore.getState().isAuthenticated).toBe(true);
  });

  it("forgets a logo the brand no longer has", async () => {
    const storage = await openPage([{ uuid: brand, image: null }]);
    await vi.waitFor(() => expect(storage.getItem("@tenantLogo")).toBeNull());
    expect(useAuthStore.getState().tenantMeta?.logo).toBeNull();
  });

  it("keeps the remembered logo when the brand is not in the list or the request fails", async () => {
    const missing = await openPage([]);
    await settle();
    expect(missing.getItem("@tenantLogo")).toBe(oldLogo);
    expect(useAuthStore.getState().tenantMeta?.logo).toBe(oldLogo);

    const failed = await openPage(async () => {
      throw new TypeError("Failed to fetch");
    });
    await settle();
    expect(failed.getItem("@tenantLogo")).toBe(oldLogo);
    expect(useAuthStore.getState().isAuthenticated).toBe(true);
  });

  it("does not put the old brand's logo on a brand picked meanwhile", async () => {
    let answer!: (rows: Row[]) => void;
    const storage = await openPage(() => new Promise((resolve) => { answer = resolve; }));
    await vi.waitFor(() => expect(answer).toBeTypeOf("function"));
    useAuthStore.getState().setTenant("other-brand", "other-id", "https://api.test/other.png");
    answer([{ uuid: brand, image: newLogo }]);
    await settle();
    expect(storage.getItem("@tenantLogo")).toBe("https://api.test/other.png");
    expect(useAuthStore.getState().tenantMeta?.logo).toBe("https://api.test/other.png");
  });
});
