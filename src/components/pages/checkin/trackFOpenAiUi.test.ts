import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { supportsRealtimeWebRtc } from "./useRealtimeVoice";
import { EMPTY_LIBRARY_FILTERS, toFilterInput } from "@/components/pages/photos/photoLibrary";

describe("Track F OpenAI voice, TTS, onboarding & semantic search helpers", () => {
  it("reports WebRTC support safely in non-browser environments", () => {
    expect(typeof supportsRealtimeWebRtc()).toBe("boolean");
  });

  it("threads semantic flag cleanly into PhotoLibraryFilterInput", () => {
    const off = toFilterInput(EMPTY_LIBRARY_FILTERS, {
      approvedOnly: true,
      picksOnly: false,
      startDate: null,
      endDate: null,
    });
    expect(off.semantic).toBe(false);

    const on = toFilterInput(
      { ...EMPTY_LIBRARY_FILTERS, text: "busy endcap display", semantic: true },
      {
        approvedOnly: true,
        picksOnly: false,
        startDate: null,
        endDate: null,
      },
    );
    expect(on.semantic).toBe(true);
    expect(on.text).toBe("busy endcap display");
  });

  it("keeps StorePrepKitCard free of removed Store Manager and Demo Kit blocks while adding audio brief", () => {
    const src = readFileSync(
      resolve(__dirname, "StorePrepKitCard.tsx"),
      "utf-8",
    );
    expect(src).toContain("/prep-audio");
    expect(src).not.toContain("Onsite Store Manager");
    expect(src).not.toContain("Confirm kit received");
    expect(src).not.toContain("/demo-kit/confirm");
    expect(src).not.toContain("storeManagerFallback");
  });

  it("allows https://api.openai.com in firebase.json CSP connect-src for Realtime WebRTC", () => {
    const fb = readFileSync(
      resolve(__dirname, "../../../../firebase.json"),
      "utf-8",
    );
    expect(fb).toContain("https://api.openai.com");
  });

  it("keeps WeeklySummaryCard free of the removed 60-second audio brief player", () => {
    const src = readFileSync(
      resolve(__dirname, "../../ai/WeeklySummaryCard.tsx"),
      "utf-8",
    );
    expect(src).not.toContain("weeklyBriefAudio");
    expect(src).not.toContain("Listen (60s)");
  });
});
