import { afterEach, describe, expect, it, vi } from "vitest";
import environment, { executeAuthenticatedGraphQL } from "./environment";
import {
  clearPersistedQueryHashCache,
  inferOperationName,
  isPersistedQueryNotFoundErrors,
  sha256FallbackHex,
  sha256Hex,
} from "./persistedQuery";
import { useAuthStore } from "@/store/authStore";
import { useAlertStore } from "@/store/alertStore";
import { clearGraphQLQueryCache } from "./queryResponseCache";

// Standard FIPS 180-4 SHA-256 test vectors
const EMPTY_SHA256 =
  "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";
const ABC_SHA256 =
  "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad";

describe("Relay Automatic Persisted Queries (APQ)", () => {
  afterEach(() => {
    clearPersistedQueryHashCache();
    clearGraphQLQueryCache();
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

  it("matches standard SHA-256 test vectors with WebCrypto and pure-TS fallback", async () => {
    const sampleQuery = `query DemoSnapshot($tenantId: ID!) {\n  tenant(id: $tenantId) {\n    id\n    name\n  }\n}`;

    expect(sha256FallbackHex("")).toBe(EMPTY_SHA256);
    expect(sha256FallbackHex("abc")).toBe(ABC_SHA256);

    const webEmpty = await sha256Hex("");
    const webAbc = await sha256Hex("abc");
    const webQuery = await sha256Hex(sampleQuery);
    expect(webEmpty).toBe(EMPTY_SHA256);
    expect(webAbc).toBe(ABC_SHA256);
    expect(webQuery).toBe(sha256FallbackHex(sampleQuery));
    expect(webQuery).toMatch(/^[0-9a-f]{64}$/);

    // Now disable crypto.subtle completely and ensure identical output
    clearPersistedQueryHashCache();
    vi.stubGlobal("crypto", undefined);
    expect(await sha256Hex("")).toBe(EMPTY_SHA256);
    expect(await sha256Hex("abc")).toBe(ABC_SHA256);
    expect(await sha256Hex(sampleQuery)).toBe(webQuery);

    // Also handle crypto.subtle.digest throwing (e.g., restricted sandbox)
    clearPersistedQueryHashCache();
    vi.stubGlobal("crypto", {
      subtle: {
        digest: vi.fn().mockRejectedValue(new Error("subtle disabled")),
      },
    });
    expect(await sha256Hex(sampleQuery)).toBe(webQuery);
  });

  it("detects PersistedQueryNotFound errors via extensions.code or message", () => {
    expect(
      isPersistedQueryNotFoundErrors([
        {
          message: "PersistedQueryNotFound",
          extensions: { code: "PERSISTED_QUERY_NOT_FOUND" },
        },
      ]),
    ).toBe(true);
    expect(
      isPersistedQueryNotFoundErrors([
        {
          message: "Unknown",
          extensions: { code: "PersistedQueryNotFound" },
        },
      ]),
    ).toBe(true);
    expect(
      isPersistedQueryNotFoundErrors([{ message: "persisted query not found" }]),
    ).toBe(true);
    expect(
      isPersistedQueryNotFoundErrors([{ message: "PersistedQueryNotFound" }]),
    ).toBe(true);

    expect(isPersistedQueryNotFoundErrors(null)).toBe(false);
    expect(isPersistedQueryNotFoundErrors([])).toBe(false);
    expect(
      isPersistedQueryNotFoundErrors([{ message: "Permission denied" }]),
    ).toBe(false);
  });

  it("infers GraphQL operationName cleanly", () => {
    expect(inferOperationName("query FetchTenant($id: ID!) { me { id } }")).toBe(
      "FetchTenant",
    );
    expect(inferOperationName("mutation UpdateNote { ok }")).toBe("UpdateNote");
    expect(inferOperationName("{ me { id } }")).toBeUndefined();
  });

  it("omits query on normal APQ POST and retries once with query on PersistedQueryNotFound", async () => {
    const query = "query ApqSmokeTest($id: ID!) { node(id: $id) { id } }";
    const expectedHash = await sha256Hex(query);

    const calls: Array<Record<string, unknown>> = [];
    const fetchMock = vi
      .fn()
      .mockImplementationOnce(async (_url: string, init?: RequestInit) => {
        calls.push(JSON.parse(String(init?.body ?? "{}")));
        return {
          status: 200,
          headers: new Headers(),
          json: async () => ({
            errors: [
              {
                message: "PersistedQueryNotFound",
                extensions: { code: "PERSISTED_QUERY_NOT_FOUND" },
              },
            ],
          }),
        };
      })
      .mockImplementationOnce(async (_url: string, init?: RequestInit) => {
        calls.push(JSON.parse(String(init?.body ?? "{}")));
        return {
          status: 200,
          headers: new Headers(),
          json: async () => ({
            data: { node: { id: "Node:1" } },
          }),
        };
      });
    vi.stubGlobal("fetch", fetchMock);

    const res = await executeAuthenticatedGraphQL(
      query,
      { id: "Node:1" },
      { bypassCache: true },
    );

    expect(res.data).toEqual({ node: { id: "Node:1" } });
    expect(calls).toHaveLength(2);

    // Call 1 omits `query`, includes operationName, variables, and APQ extension
    expect(calls[0].query).toBeUndefined();
    expect(calls[0].operationName).toBe("ApqSmokeTest");
    expect(calls[0].variables).toEqual({ id: "Node:1" });
    expect(calls[0].extensions).toEqual({
      persistedQuery: { version: 1, sha256Hash: expectedHash },
    });

    // Call 2 includes `query` + the same APQ extension
    expect(calls[1].query).toBe(query);
    expect(calls[1].operationName).toBe("ApqSmokeTest");
    expect(calls[1].variables).toEqual({ id: "Node:1" });
    expect(calls[1].extensions).toEqual({
      persistedQuery: { version: 1, sha256Hash: expectedHash },
    });
  });

  it("never loops infinitely if server returns PersistedQueryNotFound twice", async () => {
    const query = "query ApqFailTwice { viewer { id } }";
    const fetchMock = vi.fn(async () => ({
      status: 200,
      headers: new Headers(),
      json: async () => ({
        errors: [
          {
            message: "PersistedQueryNotFound",
            extensions: { code: "PERSISTED_QUERY_NOT_FOUND" },
          },
        ],
      }),
    }));
    vi.stubGlobal("fetch", fetchMock);

    const res = await executeAuthenticatedGraphQL(query, {}, { bypassCache: true });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(isPersistedQueryNotFoundErrors(res.errors)).toBe(true);
  });

  it("sends APQ payload without query through Relay Network execute", async () => {
    const query = "query RelayApqNetworkCheck { me { id } }";
    const expectedHash = await sha256Hex(query);
    const seenBodies: Array<Record<string, unknown>> = [];

    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      seenBodies.push(JSON.parse(String(init?.body ?? "{}")));
      return {
        status: 200,
        headers: new Headers(),
        json: async () => ({
          data: { me: { id: "UserNode:7" } },
        }),
      };
    });
    vi.stubGlobal("fetch", fetchMock);

    const observable = environment.getNetwork().execute(
      {
        id: null,
        cacheID: "RelayApqNetworkCheck",
        name: "RelayApqNetworkCheck",
        operationKind: "query",
        text: query,
        metadata: {},
      },
      {},
      { force: true },
    );
    const result = await observable.toPromise();

    expect(result).toEqual({ data: { me: { id: "UserNode:7" } } });
    expect(seenBodies).toHaveLength(1);
    expect(seenBodies[0].query).toBeUndefined();
    expect(seenBodies[0].operationName).toBe("RelayApqNetworkCheck");
    expect(seenBodies[0].extensions).toEqual({
      persistedQuery: { version: 1, sha256Hash: expectedHash },
    });
  });
});
