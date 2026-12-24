import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GraphQLResponse } from "relay-runtime";
import {
  __setQueryResponseCacheTtlForTests,
  clearGraphQLQueryCache,
  fetchWithQueryResponseCache,
  invalidateGraphQLQueryCacheForMutation,
} from "./queryResponseCache";

describe("queryResponseCache", () => {
  beforeEach(() => {
    __setQueryResponseCacheTtlForTests(30_000);
  });

  afterEach(() => {
    __setQueryResponseCacheTtlForTests(null);
  });

  it("serves repeat queries within TTL from memory and isolates mutations on returned data", async () => {
    const execute = vi.fn(async () => ({
      data: { demoCosts: { total: "1200.00" } },
    }) as unknown as GraphQLResponse);

    const first = await fetchWithQueryResponseCache({
      scopeKey: "tenant-1|tok-1",
      query: "query DemoCosts($id: ID) { demoCosts(tenantId: $id) { total } }",
      variables: { id: "1" },
      execute,
    });
    (first as unknown as { data: { demoCosts: { total: string } } }).data.demoCosts.total = "mutated";

    const second = await fetchWithQueryResponseCache({
      scopeKey: "tenant-1|tok-1",
      query: "query DemoCosts($id: ID) { demoCosts(tenantId: $id) { total } }",
      variables: { id: "1" },
      execute,
    });

    expect(execute).toHaveBeenCalledTimes(1);
    expect(second).toEqual({ data: { demoCosts: { total: "1200.00" } } });
  });

  it("coalesces concurrent identical in-flight queries into one network call", async () => {
    let resolveNet!: (val: GraphQLResponse) => void;
    const execute = vi.fn(
      () =>
        new Promise<GraphQLResponse>((resolve) => {
          resolveNet = resolve;
        }),
    );

    const p1 = fetchWithQueryResponseCache({
      scopeKey: "tenant-1|tok-1",
      query: "query RoiPacing { roiPacing { ok } }",
      variables: {},
      execute,
    });
    const p2 = fetchWithQueryResponseCache({
      scopeKey: "tenant-1|tok-1",
      query: "query RoiPacing { roiPacing { ok } }",
      variables: {},
      execute,
    });

    resolveNet({ data: { roiPacing: { ok: true } } } as unknown as GraphQLResponse);
    const [r1, r2] = await Promise.all([p1, p2]);

    expect(execute).toHaveBeenCalledTimes(1);
    expect(r1).toEqual(r2);
  });

  it("does not cache responses with GraphQL errors and clears cleanly on invalidation", async () => {
    let n = 0;
    const execute = vi.fn(async () => {
      n += 1;
      if (n === 1) {
        return {
          data: null,
          errors: [{ message: "temporary failure" }],
        } as unknown as GraphQLResponse;
      }
      return { data: { value: n } } as unknown as GraphQLResponse;
    });

    const errResp = await fetchWithQueryResponseCache({
      scopeKey: "t1",
      query: "query Q { value }",
      execute,
    });
    expect((errResp as { data: unknown }).data).toBeNull();

    const okResp = await fetchWithQueryResponseCache({
      scopeKey: "t1",
      query: "query Q { value }",
      execute,
    });
    expect(okResp).toEqual({ data: { value: 2 } });
    expect(execute).toHaveBeenCalledTimes(2);

    clearGraphQLQueryCache();
    const afterClear = await fetchWithQueryResponseCache({
      scopeKey: "t1",
      query: "query Q { value }",
      execute,
    });
    expect(afterClear).toEqual({ data: { value: 3 } });
    expect(execute).toHaveBeenCalledTimes(3);
  });

  it("evicts only matching query families on lightweight UI mutations while keeping rollups warm", async () => {
    const rollupExec = vi.fn(async () => ({
      data: { tenantSkuScorecard: { totalSkus: 8 } },
    }) as unknown as GraphQLResponse);
    const notifExec = vi.fn(async () => ({
      data: { notifications: [] },
    }) as unknown as GraphQLResponse);

    await fetchWithQueryResponseCache({
      scopeKey: "t1",
      query: "query TenantSkuScorecardQuery($id: ID!) { tenantSkuScorecard(tenantId: $id) { totalSkus } }",
      variables: { id: "1" },
      execute: rollupExec,
    });
    await fetchWithQueryResponseCache({
      scopeKey: "t1",
      query: "query NotificationsDropdownQuery { notifications { id } }",
      execute: notifExec,
    });

    // Marking a notification read evicts NotificationsDropdownQuery but keeps TenantSkuScorecardQuery warm!
    invalidateGraphQLQueryCacheForMutation(
      "mutation MarkNotificationRead($id: ID!) { markNotificationRead(id: $id) { ok } }",
      "MarkNotificationRead",
    );

    await fetchWithQueryResponseCache({
      scopeKey: "t1",
      query: "query TenantSkuScorecardQuery($id: ID!) { tenantSkuScorecard(tenantId: $id) { totalSkus } }",
      variables: { id: "1" },
      execute: rollupExec,
    });
    await fetchWithQueryResponseCache({
      scopeKey: "t1",
      query: "query NotificationsDropdownQuery { notifications { id } }",
      execute: notifExec,
    });

    expect(rollupExec).toHaveBeenCalledTimes(1);
    expect(notifExec).toHaveBeenCalledTimes(2);

    // Business mutation (ApproveRecap) clears everything including rollups.
    invalidateGraphQLQueryCacheForMutation(
      "mutation ApproveCustomRecap($id: ID!) { approveCustomRecap(id: $id) { ok } }",
      "ApproveCustomRecap",
    );
    await fetchWithQueryResponseCache({
      scopeKey: "t1",
      query: "query TenantSkuScorecardQuery($id: ID!) { tenantSkuScorecard(tenantId: $id) { totalSkus } }",
      variables: { id: "1" },
      execute: rollupExec,
    });
    expect(rollupExec).toHaveBeenCalledTimes(2);
  });

  it.each([false, true])(
    "does not keep an answer asked for before a change (force: %s)",
    async (force) => {
      const answers: Array<(n: number) => void> = [];
      const execute = vi.fn(
        () =>
          new Promise<GraphQLResponse>((resolve) => {
            answers.push((n) => resolve({ data: { waiting: n } } as unknown as GraphQLResponse));
          }),
      );
      const ask = (again = false) =>
        fetchWithQueryResponseCache({
          scopeKey: "tenant-1|tok-1",
          query: "query Waiting { waiting }",
          force: again,
          execute,
        });

      const before = ask(force);
      invalidateGraphQLQueryCacheForMutation("mutation ApproveRecap { approveRecap { ok } }");
      answers[0](3);
      expect(await before).toEqual({ data: { waiting: 3 } });

      const after = ask();
      expect(execute).toHaveBeenCalledTimes(2);
      answers[1](2);
      expect(await after).toEqual({ data: { waiting: 2 } });
      expect(await ask()).toEqual({ data: { waiting: 2 } });
      expect(execute).toHaveBeenCalledTimes(2);
    },
  );
});
