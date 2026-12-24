import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { ambassadorKey, ambassadorKeys } from "./ambassadorKey";
import { resolveCandidateConflict } from "./conflictHelpers";
import SmartBaMatchList from "./SmartBaMatchList";

/** One person, the ways the server sends them. */
const PLAIN = "104";
const GLOBAL = btoa("AmbassadorType:104");
const FROM_MATCHES = btoa("Ambassador:104");

const row = (baId: string) => ({
  baId,
  name: "Jordan Lee",
  score: 88,
  summaryReason: "",
  reasons: [],
  hasTimeConflict: true,
});

describe("ambassadorKey", () => {
  it("gives one person one key, whichever form the id comes in", () => {
    for (const id of [PLAIN, 104, GLOBAL, FROM_MATCHES, ` ${GLOBAL} `]) {
      expect(ambassadorKey(id)).toBe("104");
    }
    expect(ambassadorKey(btoa("AmbassadorType:105"))).not.toBe(ambassadorKey(PLAIN));
  });

  it("keeps an id it cannot read, so it still matches itself", () => {
    expect(ambassadorKey("ba-104")).toBe("ba-104");
    expect(ambassadorKey(null)).toBe("");
  });

  it("collects both forms in one set and leaves blanks out", () => {
    expect([...ambassadorKeys([PLAIN, GLOBAL, FROM_MATCHES, null, "", "105"])]).toEqual([
      "104",
      "105",
    ]);
  });
});

describe("the best-match list", () => {
  it.each([
    ["a plain id in the list, a global id on the shift", PLAIN, GLOBAL],
    ["a global id in the list, a plain id on the shift", FROM_MATCHES, PLAIN],
    ["two kinds of global id", FROM_MATCHES, GLOBAL],
  ])("marks somebody on the shift: %s", (_, listed, booked) => {
    const html = renderToStaticMarkup(
      <SmartBaMatchList matches={[row(listed)]} done={new Set([booked])} onToggle={() => {}} />,
    );
    expect(html).toContain("On shift");
    expect(html).not.toContain("Double-booked");
    expect(html).toContain("disabled");
  });

  it("holds a row that is being assigned under the other form", () => {
    const html = renderToStaticMarkup(
      <SmartBaMatchList matches={[row(PLAIN)]} pendingIds={new Set([GLOBAL])} onToggle={() => {}} />,
    );
    expect(html).toContain("disabled");
  });

  it("shows a tick that was given in the list below, under the other form", () => {
    const list = (selected: string[]) =>
      renderToStaticMarkup(
        <SmartBaMatchList matches={[row(PLAIN)]} selectedIds={new Set(selected)} onToggle={() => {}} />,
      );
    expect(list([GLOBAL])).toContain("checked");
    expect(list([])).not.toContain("checked");
    expect(list([])).not.toContain("disabled");
  });
});

describe("somebody with another shift that day", () => {
  it("is not called double-booked unless the shifts overlap", () => {
    expect(resolveCandidateConflict({ otherShiftThatDay: true })).toEqual({
      kind: "same_day",
      badgeLabel: "Other shift that day",
      summary: null,
    });
    expect(
      resolveCandidateConflict({ otherShiftThatDay: true, hasTimeConflict: true }).kind,
    ).toBe("double_booked");
  });
});
