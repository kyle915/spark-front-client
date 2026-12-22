import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import IdentifyStep from "./IdentifyStep";
import TimesheetIdentify from "./TimesheetIdentify";
import { IDENTITY_KEY, shortPersonName } from "./checkinHelpers";

const props = { code: "EV-BSC984", accent: "#1c1917", storeKey: "k", onDone: () => {} };
const eventTypes = [
  { id: "a", name: "Costco Roadshow" },
  { id: "b", name: "Other shift" },
];

function remember(who: Record<string, string>) {
  const raw = JSON.stringify({ ...who, savedAt: Date.now() });
  const localStorage = {
    getItem: (key: string) => (key === IDENTITY_KEY(props.code) ? raw : null),
    setItem: () => {},
    removeItem: () => {},
  };
  vi.stubGlobal("window", { localStorage });
  vi.stubGlobal("localStorage", localStorage);
}

afterEach(() => vi.unstubAllGlobals());

describe("a returning ambassador on the check-in screen", () => {
  it("shortens the name", () => {
    expect(shortPersonName(" Kyle ", "christiansen")).toBe("Kyle C.");
    expect(shortPersonName("Kyle", "")).toBe("Kyle");
  });

  it("shows one line, keeps the texting consent, and has no second step number", () => {
    remember({ firstName: "Kyle", lastName: "Christiansen", phone: "5125550134", email: "" });
    const html = renderToStaticMarkup(
      <IdentifyStep {...props} needsEventDetails eventTypes={eventTypes} />,
    );
    expect(html).toContain("Kyle C.");
    expect(html).toContain("phone ending 0134");
    expect(html).not.toContain("5125550134");
    expect(html).not.toContain("checkin-first-name");
    expect(html).toContain("Reply STOP to opt out");
    expect(html).toContain(">Select your event type</h2>");
    expect(html).not.toMatch(/Step \d/);
  });

  it("shows the fields when a needed detail is missing", () => {
    remember({ firstName: "Kyle", lastName: "Christiansen", phone: "", email: "" });
    const html = renderToStaticMarkup(<IdentifyStep {...props} needsEventDetails />);
    expect(html).toContain("checkin-first-name");
    expect(html).not.toContain("checkin-saved-person");
  });

  it("does the same on a time-sheet link", () => {
    remember({ firstName: "Kyle", lastName: "Christiansen", phone: "5125550134", email: "" });
    const html = renderToStaticMarkup(<TimesheetIdentify {...props} />);
    expect(html).toContain("Kyle C.");
    expect(html).toContain("phone ending 0134");
    expect(html).not.toContain("5125550134");
    expect(html).not.toContain("timesheet-first-name");
    expect(html).toContain("Reply STOP to opt out");
  });
});
