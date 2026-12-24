import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAuthStore } from "@/store/authStore";
import { useAlertStore } from "@/store/alertStore";
import { executeAuthenticatedGraphQL } from "./environment";
import { clearGraphQLQueryCache } from "./queryResponseCache";
import { signInHasEnded } from "./signInEnd";

const HOUR = 3_600_000;
const stamp = (time: number) => {
  const [day, clock] = new Date(time).toISOString().split("T");
  return `${day}-${clock.slice(0, 8).replace(/:/g, "-")}-+0000`;
};
let serial = 0;
/** As the server makes them: the times are text inside text. */
const tokenThatEnds = (inMs: number, lasts = 24 * HOUR) => {
  const end = Date.now() + inMs;
  const payload = JSON.stringify({ username: `someone${(serial += 1)}`, exp: stamp(end), origIat: stamp(end - lasts) });
  return `head.${btoa(JSON.stringify({ payload })).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")}.sign`;
};

describe("when a sign-in ends", () => {
  it("reads it from the token, a minute early", () => {
    expect(signInHasEnded(tokenThatEnds(HOUR))).toBe(false);
    expect(signInHasEnded(tokenThatEnds(30_000))).toBe(true);
    expect(signInHasEnded(tokenThatEnds(-HOUR))).toBe(true);
    const seconds = `h.${btoa(JSON.stringify({ exp: Math.floor(Date.now() / 1000) - 5 }))}.s`;
    expect(signInHasEnded(seconds)).toBe(true);
  });

  it.each(["", "a.a.a", "playwright-mock-jwt-token", `h.${btoa("{}")}.s`, `h.${btoa('{"payload":"{}"}')}.s`])(
    "never counts a token that does not say so as ended: %s",
    (token) => expect(signInHasEnded(token)).toBe(false),
  );
});

describe("asking with a sign-in that has ended", () => {
  let sent: Array<{ name: string; token: string | null }> = [];
  let renewal: () => Response | Promise<Response> = () => new Response("{}");
  const renewedTo = (token: string) => () =>
    new Response(JSON.stringify({ data: { refreshToken: { success: true, token: { token } } } }));
  const ask = (name: string, operationKind: "query" | "mutation" = "query") =>
    executeAuthenticatedGraphQL(`${operationKind} ${name} { x }`, {}, { operationName: name, operationKind });
  const asked = () => sent.filter((s) => s.name !== "RefreshToken");
  const renewals = () => sent.length - asked().length;
  const signIn = (token: string, refreshToken: string | null = "refresh") =>
    useAuthStore.setState({ token, refreshToken });

  beforeEach(() => {
    sent = [];
    clearGraphQLQueryCache();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init: RequestInit) => {
        const body = JSON.parse(String(init.body)) as { query?: string; operationName?: string };
        const token = (init.headers as Record<string, string>).Authorization ?? null;
        if (/mutation RefreshToken/.test(body.query ?? "")) {
          sent.push({ name: "RefreshToken", token });
          return renewal();
        }
        sent.push({ name: body.operationName ?? "", token });
        return new Response(JSON.stringify({ data: { x: 1 } }));
      }),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
    useAuthStore.setState({ token: null, refreshToken: null });
  });

  it("renews once first, for everything asked together, and asks nothing with the old one", async () => {
    signIn(tokenThatEnds(-HOUR));
    const fresh = tokenThatEnds(24 * HOUR);
    renewal = renewedTo(fresh);
    await Promise.all([...Array.from({ length: 30 }, (_, i) => ask(`Section${i}`)), ask("Approve", "mutation")]);
    expect(renewals()).toBe(1);
    expect(sent[0].name).toBe("RefreshToken");
    expect(asked()).toHaveLength(31);
    expect(new Set(asked().map((s) => s.token))).toEqual(new Set([`JWT ${fresh}`]));
  });

  it("does not renew a sign-in that still holds", async () => {
    const token = tokenThatEnds(HOUR);
    signIn(token);
    await ask("Section");
    expect(sent).toEqual([{ name: "Section", token: `JWT ${token}` }]);
  });

  it("renews once, not for every request, on a device whose clock is days ahead", async () => {
    signIn(tokenThatEnds(-72 * HOUR));
    renewal = renewedTo(tokenThatEnds(-48 * HOUR));
    for (const name of ["One", "Two", "Three"]) await ask(name);
    expect(renewals()).toBe(1);
    expect(asked()).toHaveLength(3);
  });

  it("renews again a day later in a page that stays open", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    signIn(tokenThatEnds(-HOUR));
    renewal = renewedTo(tokenThatEnds(24 * HOUR));
    await ask("Morning");
    vi.setSystemTime(Date.now() + 25 * HOUR);
    renewal = renewedTo(tokenThatEnds(24 * HOUR));
    await ask("NextMorning");
    expect(renewals()).toBe(2);
  });

  it("leaves it to the server when there is nothing to renew with", async () => {
    const token = tokenThatEnds(-HOUR);
    signIn(token, null);
    await ask("Section");
    expect(sent).toEqual([{ name: "Section", token: `JWT ${token}` }]);
    expect(useAuthStore.getState().token).toBe(token);
  });

  it("still asks when the renewal does not get through", async () => {
    const token = tokenThatEnds(-HOUR);
    signIn(token);
    renewal = () => Promise.reject(new TypeError("Failed to fetch"));
    expect(await ask("Section")).toMatchObject({ data: { x: 1 } });
    expect(asked()).toEqual([{ name: "Section", token: `JWT ${token}` }]);
    expect(useAuthStore.getState().token).toBe(token);
  });

  it("tells someone whose change was not sent that they are signed out, and nothing else", async () => {
    useAlertStore.setState({ alerts: [], showAlert: vi.fn() });
    signIn(tokenThatEnds(-HOUR));
    renewal = () => new Response("{}", { status: 401 });
    expect(await ask("Approve", "mutation")).toMatchObject({
      data: null,
      errors: [{ message: "Authentication required." }],
    });
    expect(asked()).toEqual([]);
  });

  it("asks as the person who just signed in, also on a device whose clock is days ahead", async () => {
    const kept = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => kept.get(key) ?? null,
      setItem: (key: string, value: string) => void kept.set(key, value),
      removeItem: (key: string) => void kept.delete(key),
    });
    signIn(tokenThatEnds(24 * HOUR), "first-refresh");
    const second = tokenThatEnds(-24 * HOUR);
    await useAuthStore.getState().socialLogin(second, "second-refresh");
    expect(asked().map((s) => s.token)).toEqual([`JWT ${second}`]);
    expect(renewals()).toBe(0);
  });

  it("sends nothing more when the renewal is refused, and says so once", async () => {
    const showAlert = vi.fn();
    useAlertStore.setState({ alerts: [], showAlert });
    signIn(tokenThatEnds(-HOUR));
    renewal = () => new Response("{}", { status: 401 });
    void ask("One");
    void ask("Two");
    await vi.waitFor(() => expect(useAuthStore.getState().token).toBeNull());
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(asked()).toEqual([]);
    expect(renewals()).toBe(1);
    expect(showAlert).toHaveBeenCalledTimes(1);
  });
});
