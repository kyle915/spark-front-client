import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const relay = vi.hoisted(() => ({ answer: {} as unknown, options: {} as unknown }));

vi.mock("react-relay/hooks", async (load) => ({
  ...(await load<typeof import("react-relay/hooks")>()),
  useLazyLoadQuery: (_query: unknown, _variables: unknown, options: unknown) => {
    relay.options = options;
    return relay.answer;
  },
}));

import ProgramTotals from "./ProgramTotals";

/** The server's answer for a brand with no recaps in the dates. */
const period = {
  events: 0,
  recaps: 0,
  consumersReached: 0,
  samplesDistributed: 0,
  productsSold: 0,
  totalEngagements: 0,
  firstTimeConsumers: 0,
  brandAwareConsumers: 0,
  willingToPurchase: 0,
  program: null,
};
const show = (tenantKpiComparison: unknown, attempt?: number) => {
  relay.answer = { tenantKpiComparison };
  return renderToStaticMarkup(
    <ProgramTotals
      tenantId="t1"
      startDate="2026-11-23"
      endDate="2026-12-22"
      attempt={attempt}
      onRetry={() => {}}
    />,
  );
};

describe("program totals", () => {
  it("say they did not load, with a retry and no number, when the server sends none", () => {
    const text = show(null).replace(/<[^>]+>/g, "");
    expect(text).toBe("Program totals did not load. Try again");
  });

  it("go back to the server on a retry", () => {
    show(null);
    expect(relay.options).toEqual({ fetchPolicy: "store-or-network", fetchKey: 0 });
    show(null, 2);
    expect(relay.options).toEqual({ fetchPolicy: "network-only", fetchKey: 2 });
  });

  it("stay out of the way, with no error, when there is nothing to add up", () => {
    expect(
      show({ currentLabel: "", previousLabel: "", months: [], current: period, previous: period }),
    ).toBe("");
  });
});
