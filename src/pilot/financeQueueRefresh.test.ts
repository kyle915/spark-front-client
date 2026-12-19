import { describe, expect, it } from "vitest";
import {
  formatRefreshFinanceQueueError,
  formatRefreshFinanceQueueSuccess,
  resolveRefreshFinanceQueueBanner,
} from "./financeQueueRefresh";

describe("financeQueueRefresh helpers", () => {
  it("formats evaluated counts with singular and plural grammar", () => {
    expect(formatRefreshFinanceQueueSuccess("evaluated:1")).toBe(
      "Finance queue refreshed — 1 active exception evaluated.",
    );
    expect(formatRefreshFinanceQueueSuccess("evaluated:4")).toBe(
      "Finance queue refreshed — 4 active exceptions evaluated.",
    );
    expect(formatRefreshFinanceQueueSuccess("evaluated:0")).toBe(
      "Finance queue refreshed — 0 active exceptions evaluated.",
    );
  });

  it("falls back cleanly when status format is unknown or empty", () => {
    expect(formatRefreshFinanceQueueSuccess(null)).toBe("Finance queue refreshed.");
    expect(formatRefreshFinanceQueueSuccess("ok")).toBe("Finance queue refreshed.");
  });

  it("formats error outcomes and resolves banner tone", () => {
    expect(formatRefreshFinanceQueueError("Plan upgrade required.")).toBe(
      "Plan upgrade required.",
    );
    expect(formatRefreshFinanceQueueError("")).toBe(
      "Could not refresh the finance review queue right now.",
    );
    expect(
      resolveRefreshFinanceQueueBanner({ ok: true, status: "evaluated:2" }),
    ).toEqual({
      text: "Finance queue refreshed — 2 active exceptions evaluated.",
      tone: "ok",
    });
    expect(
      resolveRefreshFinanceQueueBanner({ ok: false, error: "Forbidden" }),
    ).toEqual({
      text: "Forbidden",
      tone: "error",
    });
    expect(resolveRefreshFinanceQueueBanner(undefined)).toEqual({
      text: "Could not refresh the finance review queue right now.",
      tone: "error",
    });
  });
});
