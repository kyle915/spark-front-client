import { afterEach, describe, expect, it, vi } from "vitest";
import { apiOrigin, authHeader, postGql } from "./httpClient";

describe("httpClient", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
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
});
