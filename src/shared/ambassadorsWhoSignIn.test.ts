import { beforeEach, describe, expect, it, vi } from "vitest";

const { postGql } = vi.hoisted(() => ({ postGql: vi.fn() }));
vi.mock("@/api/httpClient", () => ({ postGql }));

import { fetchAmbassadorsWhoSignIn } from "./ambassadorsWhoSignIn";

describe("ambassadors who still sign in", () => {
  beforeEach(() => postGql.mockReset());

  it("asks the server, which decides by the same rule as sign-in", async () => {
    postGql.mockResolvedValueOnce({ ambassadorsWhoSignIn: ["a-1", "b-2"] });
    expect(await fetchAmbassadorsWhoSignIn()).toEqual(new Set(["a-1", "b-2"]));
    expect(postGql.mock.calls[0][0]).toContain("ambassadorsWhoSignIn");
  });

  it("lists nobody when the server can't say, so the page still opens", async () => {
    postGql.mockRejectedValueOnce(new Error("Cannot query field"));
    expect(await fetchAmbassadorsWhoSignIn()).toEqual(new Set());
    postGql.mockResolvedValueOnce({});
    expect(await fetchAmbassadorsWhoSignIn()).toEqual(new Set());
  });
});
