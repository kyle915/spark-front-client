import {
  createOperationDescriptor,
  Environment,
  fetchQuery,
  getRequest,
  Network,
  RecordSource,
  Store,
} from "relay-runtime";
import { beforeEach, describe, expect, it } from "vitest";
import { RetailerNamesQuery } from "@/api/queries/RetailerNamesQuery";
import { StoreNameSuggestionsQuery } from "@/api/queries/StoreNameSuggestionsQuery";
import { refreshLiveQueries, trackLiveQueries } from "./liveQueries";

const names = (retailer: string) => ({
  retailerNames: {
    retailer,
    events: 2,
    recaps: 2,
    movesAsOne: false,
    typedNames: [],
    combined: [],
    retailers: [],
  },
});

let asked: string[];
let failing: string | null;
let shown: string;

function makeEnvironment() {
  const environment = new Environment({
    network: Network.create((request) => {
      asked.push(request.name);
      if (request.name === failing) return Promise.reject(new Error("away"));
      return Promise.resolve({
        data:
          request.name === "RetailerNamesQuery"
            ? names(shown)
            : { storeNameSuggestions: { maxGroupSize: 8, groups: [], accepted: [] } },
      });
    }),
    store: new Store(new RecordSource()),
  });
  trackLiveQueries(environment);
  return environment;
}

const namesOf = (retailer: string) =>
  createOperationDescriptor(getRequest(RetailerNamesQuery), { tenantId: "t1", retailer });
const suggestions = () =>
  createOperationDescriptor(getRequest(StoreNameSuggestionsQuery), { tenantId: "t1" });

describe("refreshing what is on screen", () => {
  beforeEach(() => {
    asked = [];
    failing = null;
    shown = "Total Vine";
  });

  it("asks again for each query on screen, once however many parts show it", async () => {
    const environment = makeEnvironment();
    environment.retain(namesOf("Total Vine"));
    environment.retain(namesOf("Total Vine"));
    environment.retain(suggestions());
    await expect(refreshLiveQueries(environment)).resolves.toBe(true);
    expect(asked.sort()).toEqual(["RetailerNamesQuery", "StoreNameSuggestionsQuery"]);
  });

  it("puts the new answer where the page reads it", async () => {
    const environment = makeEnvironment();
    const operation = namesOf("Total Vine");
    environment.retain(operation);
    await fetchQuery(environment, RetailerNamesQuery, { tenantId: "t1", retailer: "Total Vine" }).toPromise();
    const read = () =>
      (environment.lookup(operation.fragment).data as { retailerNames: { retailer: string } })
        .retailerNames.retailer;
    expect(read()).toBe("Total Vine");
    shown = "Total Wine & More";
    await refreshLiveQueries(environment);
    expect(read()).toBe("Total Wine & More");
  });

  it("leaves out what has left the screen", async () => {
    const environment = makeEnvironment();
    const first = environment.retain(namesOf("Total Vine"));
    const second = environment.retain(namesOf("Total Vine"));
    first.dispose();
    first.dispose(); // twice is still one holder gone
    await refreshLiveQueries(environment);
    expect(asked).toEqual(["RetailerNamesQuery"]);
    second.dispose();
    await refreshLiveQueries(environment);
    expect(asked).toHaveLength(1);
  });

  it("marks earlier answers old, so the next page opened asks too", async () => {
    const environment = makeEnvironment();
    const operation = namesOf("Total Vine");
    await fetchQuery(environment, RetailerNamesQuery, { tenantId: "t1", retailer: "Total Vine" }).toPromise();
    environment.retain(operation);
    expect(environment.check(operation).status).toBe("available");
    failing = "RetailerNamesQuery";
    await refreshLiveQueries(environment);
    expect(environment.check(operation).status).toBe("stale");
  });

  it("says when a part could not be read, and still reads the others", async () => {
    const environment = makeEnvironment();
    environment.retain(namesOf("Total Vine"));
    environment.retain(suggestions());
    await refreshLiveQueries(environment);
    failing = "RetailerNamesQuery";
    await expect(refreshLiveQueries(environment)).resolves.toBe(false);
    expect(asked).toHaveLength(4);
  });

  it("does not blame a part that never loaded", async () => {
    const environment = makeEnvironment();
    environment.retain(namesOf("Total Vine"));
    failing = "RetailerNamesQuery";
    await expect(refreshLiveQueries(environment)).resolves.toBe(true);
    expect(asked).toHaveLength(1);
  });

  it("counts each part once when it is set up twice", async () => {
    const environment = makeEnvironment();
    trackLiveQueries(environment);
    environment.retain(namesOf("Total Vine")).dispose();
    await refreshLiveQueries(environment);
    expect(asked).toEqual([]);
  });
});
