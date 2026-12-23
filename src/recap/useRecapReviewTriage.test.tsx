import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { countRecapTriage, isRecapExplicitlyClean } from "./recapTriage";
import { useRecapReviewTriage } from "./useRecapReviewTriage";

type Asked = {
  ids: string[];
  isCustom: boolean;
  /** Answers with a label for each recap; one left out gets no score. */
  answer: (label?: (id: string) => string | null) => Promise<void>;
  fail: () => Promise<void>;
};
const asked: Asked[] = [];

vi.mock("react-relay/hooks", async (importOriginal) => {
  const environment = {};
  return {
    ...(await importOriginal<typeof import("react-relay/hooks")>()),
    useRelayEnvironment: () => environment,
  };
});

vi.mock("relay-runtime", async (importOriginal) => ({
  ...(await importOriginal<typeof import("relay-runtime")>()),
  fetchQuery: (
    _environment: unknown,
    _query: unknown,
    { recapIds, isCustom }: { recapIds: string[]; isCustom: boolean },
  ) => ({
    toPromise: () =>
      new Promise((resolve, reject) => {
        asked.push({
          ids: recapIds,
          isCustom,
          answer: (label = () => "clean") =>
            act(async () =>
              resolve({
                recapReviewTriage: recapIds.flatMap((recapId) => {
                  const value = label(recapId);
                  return value ? [{ recapId, label: value, reasons: [] }] : [];
                }),
              }),
            ),
          fail: () => act(async () => reject(new Error("offline"))),
        });
      }),
  }),
}));

/** Enough of an element for React to mount a component that draws nothing. */
function bareContainer(): Element {
  const events = { addEventListener: () => {}, removeEventListener: () => {} };
  const doc = { nodeType: 9, activeElement: null, ...events };
  vi.stubGlobal("document", doc);
  vi.stubGlobal("window", { document: doc, HTMLIFrameElement: class {}, ...events });
  return {
    nodeType: 1,
    nodeName: "DIV",
    tagName: "DIV",
    namespaceURI: "http://www.w3.org/1999/xhtml",
    ownerDocument: doc,
    textContent: "",
    ...events,
  } as unknown as Element;
}

const recaps = (from: number, to: number, kind: "legacy" | "custom" = "custom") =>
  Array.from({ length: to - from + 1 }, (_, i) => ({ id: `${kind}-${from + i}`, kind }));

describe("useRecapReviewTriage", () => {
  let root: Root;
  let hook: ReturnType<typeof useRecapReviewTriage>;
  function Probe({ targets, on = true }: { targets: ReturnType<typeof recaps>; on?: boolean }) {
    hook = useRecapReviewTriage(targets, on);
    return null;
  }
  const show = (targets: ReturnType<typeof recaps>, on = true) =>
    act(async () => root.render(<Probe targets={targets} on={on} />));
  const counts = (targets: ReturnType<typeof recaps>) =>
    countRecapTriage(targets.map((t) => t.id), hook.byId);

  beforeEach(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    asked.length = 0;
    root = createRoot(bareContainer());
  });
  afterEach(async () => {
    await act(async () => root.unmount());
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("asks about every recap, 50 to a request and one kind at a time", async () => {
    const targets = [...recaps(1, 120), ...recaps(1, 30, "legacy")];
    await show(targets);
    expect(asked.map((a) => [a.isCustom, a.ids.length])).toEqual([
      [false, 30],
      [true, 50],
      [true, 50],
      [true, 20],
    ]);
    expect(new Set(asked.flatMap((a) => a.ids)).size).toBe(150);
    for (const a of asked) {
      expect(hook.settled).toBe(false);
      await a.answer((id) => (id === "custom-120" ? "needs_eyes" : "clean"));
    }
    expect(hook.settled).toBe(true);
    expect(hook.failed).toBe(false);
    expect(counts(targets)).toEqual({ clean: 149, needsEyes: 1, pending: 0, complete: true });
  });

  it("asks only about the new recaps when the list grows, and keeps the scores it has", async () => {
    await show(recaps(1, 50));
    await asked[0].answer();
    await show(recaps(1, 80));
    expect(asked).toHaveLength(2);
    expect(asked[1].ids).toEqual(recaps(51, 80).map((t) => t.id));
    expect(counts(recaps(1, 80))).toMatchObject({ clean: 50, pending: 30, complete: false });
    // It grows again before that answer is in.
    await show(recaps(1, 90));
    expect(asked[2].ids).toEqual(recaps(81, 90).map((t) => t.id));
    await asked[2].answer();
    expect(hook.settled).toBe(false);
    await asked[1].answer();
    expect(hook.settled).toBe(true);
    expect(counts(recaps(1, 90))).toMatchObject({ clean: 90, complete: true });
    // A shorter list, or the same one drawn again, asks nothing.
    await show(recaps(1, 40));
    await show(recaps(1, 90));
    expect(asked).toHaveLength(3);
  });

  it("asks again only about the recaps whose request failed", async () => {
    const targets = recaps(1, 100);
    await show(targets);
    await asked[0].answer();
    await asked[1].fail();
    expect(hook.settled).toBe(true);
    expect(hook.failed).toBe(true);
    expect(counts(targets)).toMatchObject({ clean: 50, pending: 50, complete: false });
    expect(isRecapExplicitlyClean(hook.byId, "custom-51")).toBe(false);
    await act(async () => hook.retry());
    expect(hook.failed).toBe(false);
    expect(asked).toHaveLength(3);
    expect(asked[2].ids).toEqual(recaps(51, 100).map((t) => t.id));
    await asked[2].answer();
    expect(counts(targets)).toMatchObject({ clean: 100, complete: true });
  });

  it("never counts a recap the answer leaves out as clean", async () => {
    await show(recaps(1, 60));
    await asked[0].answer((id) => (id === "custom-7" ? null : "clean"));
    await asked[1].answer();
    expect(isRecapExplicitlyClean(hook.byId, "custom-7")).toBe(false);
    expect(counts(recaps(1, 60))).toMatchObject({ clean: 59, pending: 1, complete: false });
  });

  it("checks one recap again after a change, and the newer answer wins", async () => {
    await show(recaps(1, 60));
    await asked[0].answer();
    await act(async () => hook.retry(["custom-3", "custom-55"]));
    expect(asked[2].ids).toEqual(["custom-3", "custom-55"]);
    expect(isRecapExplicitlyClean(hook.byId, "custom-3")).toBe(true);
    await asked[2].answer(() => "needs_eyes");
    // The first answer about 55 comes in late.
    await asked[1].answer();
    expect(counts(recaps(1, 60))).toMatchObject({ clean: 58, needsEyes: 2, complete: true });
  });

  it("gives up on a slow request, and a late answer changes nothing", async () => {
    vi.useFakeTimers();
    await show(recaps(1, 50));
    await act(async () => vi.advanceTimersByTimeAsync(20_000));
    expect(hook.settled).toBe(true);
    expect(hook.failed).toBe(true);
    await asked[0].answer();
    expect(counts(recaps(1, 50))).toMatchObject({ pending: 50, complete: false });
  });

  it("starts over when scoring is turned off and on", async () => {
    await show(recaps(1, 50));
    await show(recaps(1, 50), false);
    expect(hook.settled).toBe(true);
    await asked[0].answer();
    expect(hook.byId.size).toBe(0);
    await show(recaps(1, 50));
    expect(asked).toHaveLength(2);
  });
});
