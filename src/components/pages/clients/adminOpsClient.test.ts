import { afterEach, describe, expect, it, vi } from "vitest";
import {
  fetchFieldMarkets,
  fetchSystemOpsSummary,
  runWorkspacePreview,
  saveFieldMarkets,
} from "./adminOpsClient";

describe("adminOpsClient", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("calls workspace-preview, field-markets, and system-ops-summary endpoints", async () => {
    const mockFetch = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          ok: true,
          mode: "seed",
          apply: true,
          tenant: "acme",
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          ok: true,
          markets: [
            {
              key: "midwest",
              label: "Midwest",
              managerName: "Sam",
              managerEmail: "sam@example.com",
              managerPhone: "",
            },
          ],
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          ok: true,
          markets: [],
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          ok: true,
          photoLibrary: { tagged: 42, excluded: 5, unreadable: 2, excludedReasons: [] },
          opsQueue: {
            brandsWithPending: 3,
            approvals: 4,
            overdueApprovals72h: 1,
            recaps: 7,
            overdueRecaps24h: 2,
            walkups: 1,
            receipts: 3,
            awaitingPayoutReceipts: 1,
          },
        }),
      });
    vi.stubGlobal("fetch", mockFetch);

    const preview = await runWorkspacePreview({
      tenantId: "1",
      mode: "seed",
      apply: true,
    });
    expect(preview.tenant).toBe("acme");

    const markets = await fetchFieldMarkets("1");
    expect(markets[0]?.key).toBe("midwest");

    const saved = await saveFieldMarkets("1", []);
    expect(saved).toEqual([]);

    const summary = await fetchSystemOpsSummary();
    expect(summary.photoLibrary.unreadable).toBe(2);
    expect(summary.opsQueue.overdueRecaps24h).toBe(2);
    expect(mockFetch).toHaveBeenCalledTimes(4);
  });
});
