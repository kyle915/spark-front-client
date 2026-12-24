import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MOST_AT_ONCE } from "@/lib/requestTurns";
import { useAuthStore } from "@/store/authStore";
import { executeAuthenticatedGraphQL } from "./environment";
import { clearGraphQLQueryCache } from "./queryResponseCache";

type Sent = { name: string; tenant: string; membership: string; token: string; answer: () => void };

const BRAND_A = "11111111-1111-4111-8111-111111111111";
const BRAND_B = "22222222-2222-4222-8222-222222222222";

describe("reads that wait for their turn", () => {
  let sent: Sent[] = [];
  let asked: Array<Promise<unknown>> = [];

  const ask = (name: string, kind: "query" | "mutation" = "query") => {
    const request = executeAuthenticatedGraphQL(
      `${kind} ${name} { ${name.toLowerCase()} }`,
      {},
      { operationName: name, operationKind: kind },
    );
    asked.push(request);
    return request;
  };
  const names = () => sent.map((request) => request.name);

  beforeEach(() => {
    sent = [];
    asked = [];
    clearGraphQLQueryCache();
    vi.stubGlobal(
      "fetch",
      vi.fn((_url: string, init: RequestInit) => {
        const headers = init.headers as Record<string, string>;
        const name = (JSON.parse(String(init.body)) as { operationName: string }).operationName;
        return new Promise((resolve) => {
          sent.push({
            name,
            tenant: headers["X-Spark-Tenant"],
            membership: headers["X-Spark-Membership"],
            token: headers.Authorization,
            answer: () =>
              resolve({
                status: 200,
                headers: new Headers(),
                json: async () => ({ data: { of: headers["X-Spark-Tenant"] } }),
              }),
          });
        });
      }),
    );
    useAuthStore.setState({ token: "a.a.a", tenantUuid: BRAND_A, membershipUuid: "member-a" });
  });

  afterEach(async () => {
    for (let i = 0; i < 20; i += 1) {
      sent.forEach((request) => request.answer());
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    await Promise.allSettled(asked);
    vi.unstubAllGlobals();
    clearGraphQLQueryCache();
    useAuthStore.setState({ token: null, tenantUuid: null, membershipUuid: null });
  });

  it("asks for the brand that was on screen, even when the brand changes while it waits", async () => {
    for (let i = 0; i < MOST_AT_ONCE; i += 1) ask(`Open${i}`);
    const waiting = ask("Waiting");
    await vi.waitFor(() => expect(sent).toHaveLength(MOST_AT_ONCE));

    useAuthStore.setState({ token: "b.b.b", tenantUuid: BRAND_B, membershipUuid: "member-b" });
    sent[0].answer();
    await vi.waitFor(() => expect(names()).toContain("Waiting"));
    const late = sent.find((request) => request.name === "Waiting")!;
    expect(late).toMatchObject({ tenant: BRAND_A, membership: "member-a", token: "JWT a.a.a" });
    late.answer();
    expect(await waiting).toMatchObject({ data: { of: BRAND_A } });
  });

  it("never makes a change wait behind reads", async () => {
    for (let i = 0; i < MOST_AT_ONCE + 2; i += 1) ask(`Open${i}`);
    await vi.waitFor(() => expect(sent).toHaveLength(MOST_AT_ONCE));
    ask("Approve", "mutation");
    await vi.waitFor(() => expect(names()).toContain("Approve"));
    expect(sent).toHaveLength(MOST_AT_ONCE + 1);
  });
});
