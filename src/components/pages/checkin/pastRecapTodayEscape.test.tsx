import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";
import IdentifyStep from "./IdentifyStep";
import { todayISO } from "./checkinHelpers";
import {
  clearPastRecapIntent,
  clearSkipClockSession,
  FORGOT_PAST_RECAP_CTA,
  readPastRecapIntent,
  readSkipClockSession,
  writePastRecapIntent,
  writeSkipClockSession,
} from "./leftoverCheckin";

const MAB_CODE = "MAB-V696HM";

const mabProps = {
  code: MAB_CODE,
  accent: "#C4D82E",
  storeKey: `spark.checkin.${MAB_CODE}`,
  onDone: () => {},
  needsEventDetails: true,
  storeNameRequiredByDefault: true,
  eventTypes: [
    { id: "117", name: "Retail Sampling", storeNameRequired: true },
    { id: "120", name: "Event Activation", storeNameRequired: false },
    { id: "123", name: "On-Premise", storeNameRequired: false },
  ],
};

function makeStorage() {
  const bag = new Map<string, string>();
  return {
    getItem: (key: string) => bag.get(key) ?? null,
    setItem: (key: string, value: string) => {
      bag.set(key, value);
    },
    removeItem: (key: string) => {
      bag.delete(key);
    },
  };
}

afterEach(() => {
  clearPastRecapIntent(MAB_CODE);
  clearSkipClockSession(MAB_CODE, "tok-today-recap");
  clearSkipClockSession(MAB_CODE, "tok-other");
});

describe("walk-up past-recap escape and same-day no-clock recap", () => {
  it("tracks per-session skip-clock state cleanly across read, write, and clear", () => {
    const store = makeStorage();
    expect(readSkipClockSession(MAB_CODE, "tok-today-recap", store)).toBe(false);

    writeSkipClockSession(MAB_CODE, "tok-today-recap", store);
    expect(readSkipClockSession(MAB_CODE, "tok-today-recap", store)).toBe(true);
    expect(readSkipClockSession(MAB_CODE, "tok-other", store)).toBe(false);

    clearSkipClockSession(MAB_CODE, "tok-today-recap", store);
    expect(readSkipClockSession(MAB_CODE, "tok-today-recap", store)).toBe(false);
  });

  it("renders top and bottom back-to-today controls and allows today in the date picker when stuck in past-recap mode", () => {
    writePastRecapIntent(MAB_CODE);
    expect(readPastRecapIntent(MAB_CODE)).toBe(true);

    const html = renderToStaticMarkup(<IdentifyStep {...mabProps} />);
    expect(html).toContain("File a past-day recap");
    expect(html).toContain('data-testid="checkin-exit-past-recap"');
    expect(html).toContain("Back to today&#x27;s check-in");
    expect(html).toContain('data-testid="checkin-switch-to-today"');
    expect(html).toContain("Clocking in for today&#x27;s shift? Back to check-in");
    expect(html).toContain(`max="${todayISO()}"`);
    expect(html).not.toContain("(not today)");
  });

  it("returns to normal today check-in once past-recap intent is cleared", () => {
    clearPastRecapIntent(MAB_CODE);
    const html = renderToStaticMarkup(<IdentifyStep {...mabProps} />);
    expect(html).toContain("Who&#x27;s working?");
    expect(html).toContain(FORGOT_PAST_RECAP_CTA);
    expect(html).not.toContain('data-testid="checkin-exit-past-recap"');
  });

  it("allows today on the no-clock recap path while still refusing future dates and writing skipClockSession", () => {
    const src = readFileSync(resolve(__dirname, "IdentifyStep.tsx"), "utf8");
    expect(src).not.toContain("Pick a day before today — this path skips clock-in.");
    expect(src).toContain("if (pickedCal > today)");
    expect(src).toContain("That date hasn't happened yet — pick today or an earlier day.");
    expect(src).toContain("opts?.shiftIsToday || (pastRecap && date === today)");
    expect(src).toContain("writeSkipClockSession(code, json.sessionToken)");
    expect(src).toContain("const exitPastRecap = () =>");
    expect(src).toContain("clearPastRecapIntent(code);");
    expect(src).toContain("setEventDate(todayISO());");
  });

  it("boots RecapForm directly for same-day skip-clock sessions and offers a post-shift missed-clock-in recap link on Step 2", () => {
    const src = readFileSync(resolve(__dirname, "SparkCheckin.tsx"), "utf8");
    expect(src).toContain("const skipClockToday = !pastDay && readSkipClockSession(code, token);");
    expect(src).toContain("const bootPastRecap = !ts && (pastDay || skipClockToday) && !hasRecap && !leftover;");
    expect(src).toContain("if (token) clearSkipClockSession(code, token);");
    expect(src).toContain('data-testid="checkin-skip-clock-file-recap"');
    expect(src).toContain("Shift already ended and forgot to clock in? File recap");
  });
});
