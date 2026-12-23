import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  executeAuthenticatedGraphQL,
  isAuthErrorMessage,
  isAuthErrors,
  sessionEndMessage,
} from "./environment";
import { readHydratedAuthSnapshot, useAuthStore } from "@/store/authStore";
import { useAlertStore } from "@/store/alertStore";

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

describe("Relay auth error detection & stale session cleanup", () => {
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
      isAuthenticated: false,
      tenantUuid: null,
      tenantId: null,
      tenantSlug: null,
      membershipUuid: null,
      workspaceRole: null,
      tenantMeta: null,
      error: null,
    });
    useAlertStore.setState({ alerts: [] });
  });

  it("recognizes GraphQL authentication and token expiry error messages", () => {
    expect(isAuthErrorMessage("Authentication required")).toBe(true);
    expect(isAuthErrorMessage("User is not authenticated")).toBe(true);
    expect(isAuthErrorMessage("Invalid token")).toBe(true);
    expect(isAuthErrorMessage("Token has expired")).toBe(true);
    expect(isAuthErrorMessage("Token is invalid")).toBe(true);
    expect(isAuthErrorMessage("Signature has expired")).toBe(true);
    expect(isAuthErrorMessage("Error decoding signature")).toBe(true);
    expect(isAuthErrorMessage("Permission denied for field")).toBe(false);
    expect(
      isAuthErrors([{ message: "Authentication required" }]),
    ).toBe(true);
    expect(isAuthErrors([])).toBe(false);
  });

  it("rejects bogus @token strings during hydration", () => {
    for (const bogus of ["", "   ", "null", "undefined"]) {
      const storage = createMemoryStorage({
        "@token": bogus,
        "@refreshToken": "stale-refresh",
        "@userSnapshot": '{"id":"UserNode:1"}',
      });
      vi.stubGlobal("localStorage", storage);

      const snap = readHydratedAuthSnapshot();
      expect(snap.isAuthenticated).toBe(false);
      expect(snap.token).toBeNull();
      expect(storage.getItem("@token")).toBeNull();
      expect(storage.getItem("@refreshToken")).toBeNull();
      expect(storage.getItem("@userSnapshot")).toBeNull();
    }
  });

  it('clears stale @token and logs out on GraphQL "Authentication required"', async () => {
    const storage = createMemoryStorage({
      "@token": "stale-jwt-token",
      "@userSnapshot": '{"id":"UserNode:42"}',
      "@tenantUuid": "tenant-1",
    });
    vi.stubGlobal("localStorage", storage);
    useAuthStore.setState({
      token: "stale-jwt-token",
      refreshToken: null,
      isAuthenticated: true,
      tenantUuid: "tenant-1",
    });

    const fetchMock = vi.fn(async () => ({
      status: 200,
      headers: new Headers(),
      json: async () => ({
        data: null,
        errors: [{ message: "Authentication required" }],
      }),
    }));
    vi.stubGlobal("fetch", fetchMock);

    const res = await executeAuthenticatedGraphQL(
      "query ClientDashboardCheck { me { id } }",
      {},
    );

    expect(res.errors?.[0]?.message).toBe("Authentication required");
    expect(storage.getItem("@token")).toBeNull();
    expect(storage.getItem("@userSnapshot")).toBeNull();
    expect(storage.getItem("@tenantUuid")).toBeNull();
    expect(useAuthStore.getState().isAuthenticated).toBe(false);
    expect(useAuthStore.getState().token).toBeNull();
  });

  it("gives the server's reason, once, when sign-in is off for this person", async () => {
    const reason =
      "Ambassadors no longer sign in to Spark. Check in and send your recap in your web browser, using the link for your event.";
    const storage = createMemoryStorage({
      "@token": "good-jwt-token",
      "@refreshToken": "good-refresh-token",
    });
    vi.stubGlobal("localStorage", storage);
    useAuthStore.setState({
      token: "good-jwt-token",
      refreshToken: "good-refresh-token",
      isAuthenticated: true,
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init: { body: string }) => ({
        ok: true,
        status: 200,
        headers: new Headers(),
        json: async () =>
          init.body.includes("RefreshToken")
            ? { data: { refreshToken: { success: false, token: null } } }
            : {
                data: null,
                errors: [{ message: `Authentication required. ${reason}` }],
              },
      })),
    );

    await Promise.all([
      executeAuthenticatedGraphQL("query A { me { id } }", {}),
      executeAuthenticatedGraphQL("query B { me { id } }", {}),
    ]);

    expect(useAuthStore.getState().isAuthenticated).toBe(false);
    expect(useAlertStore.getState().alerts.map((a) => a.message)).toEqual([
      reason,
    ]);
  });

  it("keeps the usual wording when the server gives no reason", () => {
    for (const errors of [
      undefined,
      [],
      [{ message: "Authentication required" }],
      [{ message: "Authentication required." }],
      [{ message: "Signature has expired" }],
    ]) {
      expect(sessionEndMessage(errors)).toBe(
        "Session expired. Please login again.",
      );
    }
  });

  it("handles bare HTTP 401 responses without throwing JSON SyntaxError and clears stale session", async () => {
    const storage = createMemoryStorage({
      "@token": "stale-jwt-token",
      "@refreshToken": "stale-refresh-token",
    });
    vi.stubGlobal("localStorage", storage);
    useAuthStore.setState({
      token: "stale-jwt-token",
      refreshToken: "stale-refresh-token",
      isAuthenticated: true,
    });

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        status: 401,
        headers: new Headers(),
        json: async () => {
          throw new SyntaxError("Unexpected end of JSON input");
        },
      })
      .mockResolvedValueOnce({
        status: 401,
        headers: new Headers(),
        json: async () => ({
          data: { refreshToken: { success: false } },
        }),
      });
    vi.stubGlobal("fetch", fetchMock);

    const res = await executeAuthenticatedGraphQL(
      "query HomeSummary { me { id } }",
      {},
    );

    expect(res.errors?.[0]?.message).toBe("Authentication required");
    expect(storage.getItem("@token")).toBeNull();
    expect(storage.getItem("@refreshToken")).toBeNull();
    expect(useAuthStore.getState().isAuthenticated).toBe(false);
    expect(useAuthStore.getState().token).toBeNull();
  });
});
