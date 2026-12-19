import { afterEach, describe, expect, it, vi } from "vitest";
import { useAuthStore } from "@/store/authStore";
import {
  apiOrigin,
  authHeader,
  parseGuardrailError,
  postGql,
  requestJson,
  requestStream,
  tenantHeaders,
} from "./httpClient";

const refreshMock = vi.hoisted(() => vi.fn<() => Promise<string | null>>());

vi.mock("@/api/relay/environment", () => ({
  refreshAccessTokenSingleFlight: refreshMock,
}));

describe("httpClient", () => {
  afterEach(() => {
    refreshMock.mockReset();
    useAuthStore.setState({
      token: null,
      refreshToken: null,
      tenantUuid: null,
      membershipUuid: null,
    });
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("extracts API origin safely from VITE_GRAPHQL_ENDPOINT", () => {
    vi.stubEnv(
      "VITE_GRAPHQL_ENDPOINT",
      "https://api.igniteproductions.co/api/v615204/graphql/clients",
    );
    expect(apiOrigin()).toBe("https://api.igniteproductions.co");

    vi.stubEnv("VITE_GRAPHQL_ENDPOINT", "not-a-url");
    expect(apiOrigin()).toBe("");
  });

  it("sends JSON GraphQL requests and maps errors consistently", async () => {
    const mockFetch = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ data: { serverInfo: { databaseOk: true } } }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ errors: [{ message: "boom" }] }),
      })
      .mockRejectedValueOnce(new TypeError("offline"));
    vi.stubGlobal("fetch", mockFetch);

    expect(authHeader()).toEqual({});
    const ok = await postGql<{ serverInfo: { databaseOk: boolean } }>(
      "{ serverInfo { databaseOk } }",
    );
    expect(ok.serverInfo.databaseOk).toBe(true);

    await expect(
      postGql("{ broken }", undefined, { mapError: (m) => `mapped:${m}` }),
    ).rejects.toThrow("mapped:boom");

    await expect(
      postGql("{ offline }", undefined, { mapError: (m) => `mapped:${m}` }),
    ).rejects.toThrow("mapped:network");
  });

  it("forwards AbortSignal, rethrows AbortError, and rejects non-OK JSON responses without errors", async () => {
    const controller = new AbortController();
    const abortErr = new DOMException("Aborted", "AbortError");
    const mockFetch = vi
      .fn()
      .mockRejectedValueOnce(abortErr)
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ detail: "Forbidden" }), {
          status: 403,
          headers: { "Content-Type": "application/json" },
        }),
      );
    vi.stubGlobal("fetch", mockFetch);

    await expect(
      postGql("{ slow }", undefined, { signal: controller.signal }),
    ).rejects.toMatchObject({ name: "AbortError" });
    expect(mockFetch.mock.calls[0][1].signal).toBe(controller.signal);

    await expect(postGql("{ forbidden }")).rejects.toThrow(
      "Request failed with HTTP 403",
    );
  });

  it("attaches X-Spark-Tenant and X-Spark-Membership and retries once on 401 when refreshToken exists", async () => {
    useAuthStore.setState({
      token: "expired-jwt",
      refreshToken: "refresh-abc",
      tenantUuid: "tenant-uuid-1",
      membershipUuid: "membership-uuid-2",
    });
    expect(tenantHeaders()).toEqual({
      "X-Spark-Tenant": "tenant-uuid-1",
      "X-Spark-Membership": "membership-uuid-2",
    });

    refreshMock.mockResolvedValueOnce("fresh-jwt");
    const mockFetch = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ message: "Expired" }), {
          status: 401,
          headers: { "Content-Type": "application/json" },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ ok: true, value: 42 }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      );
    vi.stubGlobal("fetch", mockFetch);

    const data = await requestJson<{ ok: boolean; value: number }>(
      "https://api.igniteproductions.co/api/test",
      { method: "POST", body: JSON.stringify({ hello: "world" }) },
    );
    expect(data).toEqual({ ok: true, value: 42 });
    expect(refreshMock).toHaveBeenCalledTimes(1);
    expect(mockFetch).toHaveBeenCalledTimes(2);
    const firstHeaders = mockFetch.mock.calls[0][1].headers as Record<string, string>;
    const secondHeaders = mockFetch.mock.calls[1][1].headers as Record<string, string>;
    expect(firstHeaders.Authorization).toBe("JWT expired-jwt");
    expect(firstHeaders["X-Spark-Tenant"]).toBe("tenant-uuid-1");
    expect(firstHeaders["X-Spark-Membership"]).toBe("membership-uuid-2");
    expect(secondHeaders.Authorization).toBe("JWT fresh-jwt");
  });

  it("does not trigger refresh without a refresh token and parses guardrail errors", async () => {
    const mockFetch = vi.fn().mockResolvedValueOnce(
      new Response(JSON.stringify({ reason: "Slow down." }), {
        status: 429,
        headers: { "Content-Type": "application/json", "Retry-After": "12" },
      }),
    );
    vi.stubGlobal("fetch", mockFetch);

    const streamResp = await requestStream(
      "https://api.igniteproductions.co/api/stream",
      { method: "GET" },
    );
    expect(streamResp.status).toBe(429);
    expect(refreshMock).not.toHaveBeenCalled();
    expect(await parseGuardrailError(streamResp, "Fallback")).toBe("Slow down.");

    const plain429 = new Response("Too many", {
      status: 429,
      headers: { "Content-Type": "text/plain" },
    });
    expect(await parseGuardrailError(plain429, "Fallback")).toMatch(/Too many requests/i);
  });
});
