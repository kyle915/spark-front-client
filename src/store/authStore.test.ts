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
