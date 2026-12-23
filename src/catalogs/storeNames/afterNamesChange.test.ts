import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const refreshLiveQueries = vi.hoisted(() => vi.fn());
const undoRetailerNames = vi.hoisted(() => vi.fn());
vi.mock("@/api/relay/environment", () => ({ default: {} }));
vi.mock("@/api/relay/liveQueries", () => ({ refreshLiveQueries }));
vi.mock("./storeNamesApi", () => ({ undoRetailerNames }));

import { useAlertStore } from "@/store/alertStore";
import { useAuthStore } from "@/store/authStore";
import { useTerritoryStore } from "@/store/territoryStore";
import { CATCH_UP_MS, finishRetailerSave, NAMES_UNDO_MS } from "./afterNamesChange";

const saved = {
  message: "Total Vine now counts under Total Wine & More.",
  retailer: "Total Wine & More",
  undoId: "u1",
};
const finish = (over: Partial<Parameters<typeof finishRetailerSave>[0]> = {}) =>
  finishRetailerSave({ tenantId: "t1", from: "Total Vine", whole: true, saved, ...over });
const messages = () => useAlertStore.getState().alerts.map((a) => a.message);
const undo = async () => {
  const toast = useAlertStore.getState().alerts.find((a) => a.undoable);
  useAlertStore.getState().undo(toast!.id);
  await vi.advanceTimersByTimeAsync(0);
};
const chains = () => useTerritoryStore.getState().territory.chains;
const choose = (list: string[]) =>
  useTerritoryStore.getState().setTerritory({ states: ["TX"], chains: list, mode: "territory" });

describe("after a retailer is saved under another name", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    refreshLiveQueries.mockReset().mockResolvedValue(true);
    undoRetailerNames
      .mockReset()
      .mockResolvedValue({ ok: true, message: "Undone. Reports show the names as they were before." });
    useAlertStore.setState({ alerts: [] });
    useAuthStore.setState({ token: "made-up" });
    choose([]);
  });

  afterEach(async () => {
    await vi.runAllTimersAsync();
    vi.useRealTimers();
    useAuthStore.setState({ token: null });
    choose([]);
  });

  it("reads the page again at once, and once more when every server copy has caught up", async () => {
    finish();
    expect(refreshLiveQueries).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(CATCH_UP_MS);
    expect(refreshLiveQueries).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(refreshLiveQueries).toHaveBeenCalledTimes(2);
  });

  it("two saves in a row share one later read", async () => {
    finish();
    await vi.advanceTimersByTimeAsync(1_000);
    finish();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(refreshLiveQueries).toHaveBeenCalledTimes(3);
  });

  it("says so when the page could not be read again", async () => {
    refreshLiveQueries.mockResolvedValue(false);
    finish();
    await vi.advanceTimersByTimeAsync(0);
    expect(messages()).toEqual([saved.message]);
    await vi.advanceTimersByTimeAsync(CATCH_UP_MS);
    expect(messages().at(-1)).toMatch(/^The names are saved, but part of this page/);
  });

  it("does not ask after somebody signed out", async () => {
    finish();
    useAuthStore.setState({ token: null });
    await vi.advanceTimersByTimeAsync(CATCH_UP_MS);
    expect(refreshLiveQueries).toHaveBeenCalledTimes(1);
  });

  it("Undo puts back this save, tells the page, and reads it again", async () => {
    const onChanged = vi.fn();
    finish({ onChanged });
    expect(onChanged).toHaveBeenCalledTimes(1);
    await undo();
    expect(undoRetailerNames).toHaveBeenCalledWith("t1", "u1");
    expect(messages()).toEqual(["Undone. Reports show the names as they were before."]);
    expect(onChanged).toHaveBeenCalledTimes(2);
    expect(refreshLiveQueries).toHaveBeenCalledTimes(2);
  });

  it("nothing is undone when the message runs out", async () => {
    finish();
    await vi.advanceTimersByTimeAsync(NAMES_UNDO_MS + 1);
    expect(messages()).not.toContain(saved.message);
    expect(undoRetailerNames).not.toHaveBeenCalled();
  });

  it("an Undo that is refused or fails says why", async () => {
    undoRetailerNames.mockResolvedValueOnce({ ok: false, message: "That was already undone." });
    finish();
    await undo();
    expect(messages()).toEqual(["That was already undone."]);
    undoRetailerNames.mockRejectedValueOnce(new Error("The server is away."));
    finish();
    await undo();
    expect(messages().at(-1)).toMatch(/^That could not be undone: The server is away\./);
  });

  it("offers no Undo when there is nothing to undo", () => {
    finish({ saved: { ...saved, undoId: "" } });
    expect(useAlertStore.getState().alerts).toMatchObject([
      { message: saved.message, type: "success" },
    ]);
  });

  it("a filter on the old name follows it, and Undo puts it back", async () => {
    choose(["H-E-B", "Total Vine"]);
    finish();
    expect(chains()).toEqual(["H-E-B", "Total Wine & More"]);
    expect(useTerritoryStore.getState().territory).toMatchObject({
      states: ["TX"],
      mode: "territory",
    });
    await undo();
    expect(chains()).toEqual(["H-E-B", "Total Vine"]);
  });

  it("Undo leaves a filter somebody changed since", async () => {
    choose(["Total Vine"]);
    finish();
    choose(["H-E-B"]);
    await undo();
    expect(chains()).toEqual(["H-E-B"]);
  });

  it("the filter stays when only some of the names moved", () => {
    choose(["Total Vine"]);
    finish({ whole: false });
    expect(chains()).toEqual(["Total Vine"]);
  });
});
