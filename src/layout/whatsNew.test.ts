import { afterEach, describe, expect, it, vi } from "vitest";
import {
  FEEDBACK_RECIPIENTS,
  WHATS_NEW,
  feedbackMailto,
  hasUnseenWhatsNew,
  markWhatsNewSeen,
  whatsNewFor,
  whatsNewSeenKey,
} from "./whatsNew";
import {
  LATEST_CLIENT_WHATS_NEW_ID,
  LATEST_STAFF_WHATS_NEW_ID,
  hasUnseenWhatsNewBadge,
  markWhatsNewBadgeSeen,
} from "./whatsNewBadge";
import { RECENT_CLIENT_WHATS_NEW } from "./whatsNewClientRecent";
import { RECENT_STAFF_WHATS_NEW, recentWhatsNewFor } from "./whatsNewRecent";
import { humanizeWhatsNewTitle, parseWhatsNewBullet } from "./whatsNewFormat";

afterEach(() => {
  vi.unstubAllGlobals();
});

/** Staff notes from the new look on: a newer note does not move these. */
const sinceNewLook = () => {
  const notes = recentWhatsNewFor(false);
  return notes.slice(notes.findIndex((e) => e.id === "2026-12-24s132"));
};

describe("feedbackMailto", () => {
  it("addresses events@igniteproductions.co and carries the page", () => {
    const href = feedbackMailto({
      pageTitle: "Staffing Board",
      pageUrl: "https://client.igniteproductions.co/schedule",
      clientName: "Pivot Energy Drink",
    });
    expect(FEEDBACK_RECIPIENTS).toEqual(["events@igniteproductions.co"]);
    expect(href.startsWith("mailto:events@igniteproductions.co?")).toBe(true);
    const decoded = decodeURIComponent(href);
    expect(decoded.match(/[\w.+-]+@[\w.-]+\.\w+/g)).toEqual([
      "events@igniteproductions.co",
    ]);
    expect(decoded).toContain("Spark feedback — Staffing Board");
    expect(decoded).toContain("Link: https://client.igniteproductions.co/schedule");
    expect(decoded).toContain("Client: Pivot Energy Drink");
  });
  it("omits the client line when unknown", () => {
    const decoded = decodeURIComponent(
      feedbackMailto({ pageTitle: "Recaps", pageUrl: "https://x/recaps/list" }),
    );
    expect(decoded).not.toContain("Client:");
  });
});

describe("whatsNewFor", () => {
  it("keeps staff-only notes out of client view", () => {
    expect(whatsNewFor(false)).toEqual(WHATS_NEW);
    const client = whatsNewFor(true);
    expect(client.some((e) => e.staffOnly)).toBe(false);
    expect(client.length).toBe(WHATS_NEW.filter((e) => !e.staffOnly).length);
    expect(WHATS_NEW.find((e) => e.id === "2026-11-20r")?.staffOnly).toBe(true);
  });

  it("has unique non-empty ids and items across all release notes", () => {
    const ids = WHATS_NEW.map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const entry of WHATS_NEW) {
      expect(entry.id.trim().length).toBeGreaterThan(0);
      expect(entry.date.trim().length).toBeGreaterThan(0);
      expect(entry.title.trim().length).toBeGreaterThan(0);
      expect(entry.items.length).toBeGreaterThan(0);
    }
  });

  it("routes November 22 workflow updates to matching client and staff audiences", () => {
    const clientIds = new Set(whatsNewFor(true).map((e) => e.id));
    const staffIds = new Set(whatsNewFor(false).map((e) => e.id));

    // Client-facing portal + navigation updates appear in both client and staff feeds
    expect(clientIds.has("2026-11-22w")).toBe(true);
    expect(clientIds.has("2026-11-22j")).toBe(true);
    expect(staffIds.has("2026-11-22w")).toBe(true);
    expect(staffIds.has("2026-11-22j")).toBe(true);

    // Field BA check-in / clock / job-board updates stay staff-scoped
    expect(clientIds.has("2026-11-22r")).toBe(false);
    expect(clientIds.has("2026-11-22c")).toBe(false);
    expect(staffIds.has("2026-11-22r")).toBe(true);
    expect(staffIds.has("2026-11-22c")).toBe(true);
  });

  it("routes November 23 landed ship notes to matching client and staff audiences", () => {
    const clientIds = new Set(whatsNewFor(true).map((e) => e.id));
    const staffIds = new Set(whatsNewFor(false).map((e) => e.id));

    // Program brief plus notes already on main: deck captions, field-fill, email links, KPI strip,
    // Ask Spark, Photo Wall / pitch decks, POS + digests, Schedule Calendar
    for (const id of [
      "2026-11-23b",
      "2026-11-23v",
      "2026-11-23ab",
      "2026-11-23t",
      "2026-11-23k",
      "2026-11-23q",
      "2026-11-23p",
      "2026-11-23r",
      "2026-11-23c",
    ] as const) {
      expect(clientIds.has(id)).toBe(true);
      expect(staffIds.has(id)).toBe(true);
    }

    // Client + staff: upcoming activations excluded from recaps due
    expect(clientIds.has("2026-11-23h")).toBe(true);
    expect(staffIds.has("2026-11-23h")).toBe(true);
    expect(WHATS_NEW.find((e) => e.id === "2026-11-23h")?.staffOnly).toBeFalsy();

    // Staff-only: operating screens, brand-specific sign-off, Check-In Studio, Needs Eyes/CSV,
    // Send, walk-up attach, nudge-all-overdue, denser attention, route lock, finance queue,
    // map-this-store, triage, shelf coach, attention, UTMs
    for (const id of [
      "2026-11-24sb",
      "2026-11-23af",
      "2026-11-23ae",
      "2026-11-23x",
      "2026-11-23aa",
      "2026-11-23z",
      "2026-11-23y",
      "2026-11-23o",
      "2026-11-23n",
      "2026-11-23d",
      "2026-11-23g",
      "2026-11-23f",
      "2026-11-23m",
      "2026-11-23e",
      "2026-11-23s",
      "2026-11-23a",
      "2026-11-23u",
      "2026-11-23ad",
    ] as const) {
      expect(clientIds.has(id)).toBe(false);
      expect(staffIds.has(id)).toBe(true);
      expect(WHATS_NEW.find((e) => e.id === id)?.staffOnly).toBe(true);
    }

    // Newest November 23 tips: queue chrome above brand-specific sign-off (both staff-only).
    expect(WHATS_NEW.findIndex((e) => e.id === "2026-11-23af")).toBeLessThan(
      WHATS_NEW.findIndex((e) => e.id === "2026-11-23ae"),
    );
    // Trust-fix batch: the staff half sits above the client half.
    expect(WHATS_NEW.findIndex((e) => e.id === "2026-11-24ta")).toBeLessThan(
      WHATS_NEW.findIndex((e) => e.id === "2026-11-24tb"),
    );
    expect(WHATS_NEW.find((e) => e.id === "2026-11-24ta")?.staffOnly).toBe(true);
    expect(WHATS_NEW.find((e) => e.id === "2026-11-24tb")?.staffOnly).toBeFalsy();
    // Mobile + layout cleanup is a client-visible tip above the trust batch.
    expect(WHATS_NEW.find((e) => e.id === "2026-11-24ui")?.staffOnly).toBeFalsy();
    expect(WHATS_NEW.findIndex((e) => e.id === "2026-11-24ui")).toBeLessThan(
      WHATS_NEW.findIndex((e) => e.id === "2026-11-24ta"),
    );
    // Account map note is client-visible and sits above the UI cleanup note.
    expect(WHATS_NEW.find((e) => e.id === "2026-11-24am")?.staffOnly).toBeFalsy();
    expect(WHATS_NEW.findIndex((e) => e.id === "2026-11-24am")).toBeLessThan(
      WHATS_NEW.findIndex((e) => e.id === "2026-11-24ui"),
    );
    // Staffing Board default is staff-only and sits above the recap answer check note.
    expect(WHATS_NEW.find((e) => e.id === "2026-11-24sb")?.staffOnly).toBe(true);
    expect(whatsNewFor(true).some((e) => e.id === "2026-11-24sb")).toBe(false);
    expect(WHATS_NEW.findIndex((e) => e.id === "2026-11-24sb")).toBeLessThan(
      WHATS_NEW.findIndex((e) => e.id === "2026-11-24rc"),
    );
    // Recap answer check is staff-only and sits above the Account map note.
    expect(WHATS_NEW.find((e) => e.id === "2026-11-24rc")?.staffOnly).toBe(true);
    expect(whatsNewFor(true).some((e) => e.id === "2026-11-24rc")).toBe(false);
    expect(WHATS_NEW.findIndex((e) => e.id === "2026-11-24rc")).toBeLessThan(
      WHATS_NEW.findIndex((e) => e.id === "2026-11-24am"),
    );
    expect(WHATS_NEW.find((e) => e.id === "2026-11-23ae")?.staffOnly).toBe(true);
    expect(WHATS_NEW.find((e) => e.id === "2026-11-23ad")?.staffOnly).toBe(true);
  });

  it("keeps every client-visible What's New entry strictly client-facing", () => {
    const clientEntries = whatsNewFor(true);
    expect(clientEntries.length).toBeGreaterThan(20);

    // BA check-in, payroll, timesheet, client-launch, and brand-specific notes stay staff-only
    for (const staffId of [
      "2026-11-23ae",
      "2026-11-20o",
      "2026-11-19t",
      "2026-11-19a",
      "2026-11-18b-1-2",
      "2026-11-18b-1-1",
      "2026-11-18b",
      "2026-11-18a",
      "2026-11-17i",
      "2026-11-17d",
    ] as const) {
      expect(clientEntries.some((e) => e.id === staffId)).toBe(false);
    }

    const forbiddenPatterns: RegExp[] = [
      /\bStaff:/i,
      /\bAmbassadors:/i,
      /\bMaster Tracker\b/i,
      /\bStaffing Board\b/i,
      /\bShifts Board\b/i,
      /\bPayroll\b/i,
      /\bTimesheet\b/i,
      /\bWingspan\b/i,
      /\bWalk-ups?\b/i,
      /\bStanding codes?\b/i,
      /\bMissing Recaps\b/i,
      /\bClean triage\b/i,
      /\bNeeds Eyes\b/i,
      /\bSystem Health\b/i,
      /\bLegal acceptances\b/i,
      /\bClient summaries\b/i,
      /\bFamus\b/i,
      /\bHMAC-SHA256\b/i,
      /\bDST-accurate\b/i,
      /\bPhotoLightbox\b/,
      /\bStoreSheet\b/,
      /\bSpace Grotesk\b/i,
      /\bBrandChat\b/,
      /\bOCR\b/,
      /Admin\/Client/i,
      /\b\d+px\b/i,
      /\/(?:shelf-voice|buyer-report|photo-wall|ai-connector|setup-guide|spark-form|sandbox)\b/i,
    ];

    for (const entry of clientEntries) {
      const text = `${entry.title}\n${entry.items.join("\n")}`;
      for (const pattern of forbiddenPatterns) {
        expect(text, `Client entry ${entry.id} matched ${pattern}`).not.toMatch(pattern);
      }
    }
  });

  it("routes the KPI explanation notes: client note on top, template check staff-only", () => {
    expect(WHATS_NEW.find((e) => e.id === "2026-11-24b")?.staffOnly).toBeFalsy();
    expect(whatsNewFor(true).some((e) => e.id === "2026-11-24b")).toBe(true);
    expect(WHATS_NEW.findIndex((e) => e.id === "2026-11-24b")).toBeLessThan(
      WHATS_NEW.findIndex((e) => e.id === "2026-11-24a"),
    );
    expect(whatsNewFor(true).some((e) => e.id === "2026-11-24a")).toBe(false);
    expect(WHATS_NEW.find((e) => e.id === "2026-11-24a")?.staffOnly).toBe(true);
  });

  it("routes November 26 scheduling, approvals, and ops notes to matching audiences", () => {
    const clientIds = new Set(whatsNewFor(true).map((e) => e.id));
    const staffIds = new Set(whatsNewFor(false).map((e) => e.id));

    for (const id of [
      "2026-11-26ux",
      "2026-11-26nl",
      "2026-11-26wp",
      "2026-11-26ha",
      "2026-11-26cal",
      "2026-11-26req",
      "2026-11-26up",
      "2026-11-26app",
    ] as const) {
      expect(clientIds.has(id)).toBe(true);
      expect(staffIds.has(id)).toBe(true);
      expect(WHATS_NEW.find((e) => e.id === id)?.staffOnly).toBeFalsy();
    }

    for (const id of [
      "2026-11-26oh",
      "2026-11-26sc",
      "2026-11-26qa",
      "2026-11-26ops",
    ] as const) {
      expect(clientIds.has(id)).toBe(false);
      expect(staffIds.has(id)).toBe(true);
      expect(WHATS_NEW.find((e) => e.id === id)?.staffOnly).toBe(true);
    }
  });

  it("includes November 27 releases for both brand and staff audiences", () => {
    const clientIds = new Set(whatsNewFor(true).map((e) => e.id));
    const staffIds = new Set(whatsNewFor(false).map((e) => e.id));

    for (const id of [
      "2026-11-27er",
      "2026-11-27ah",
      "2026-11-27sg",
      "2026-11-27sv",
      "2026-11-27sh",
      "2026-11-27qb",
      "2026-11-27pr",
      "2026-11-27pl",
    ] as const) {
      expect(clientIds.has(id)).toBe(true);
      expect(staffIds.has(id)).toBe(true);
      expect(WHATS_NEW.find((e) => e.id === id)?.staffOnly).toBeFalsy();
    }
    expect(WHATS_NEW.findIndex((e) => e.id === "2026-11-27hk")).toBeLessThan(
      WHATS_NEW.findIndex((e) => e.id === "2026-11-27er"),
    );
    // Admin-only Help Knowledge & Sandbox preview stay hidden from brand clients
    for (const adminId of ["2026-11-27hk", "2026-11-27sb"] as const) {
      expect(clientIds.has(adminId)).toBe(false);
      expect(staffIds.has(adminId)).toBe(true);
      expect(WHATS_NEW.find((e) => e.id === adminId)?.staffOnly).toBe(true);
    }
  });

  it("includes November 28 Account Map, performance, dashboard, and ops releases at the top", () => {
    const clientIds = new Set(whatsNewFor(true).map((e) => e.id));
    const staffIds = new Set(whatsNewFor(false).map((e) => e.id));

    for (const id of [
      "2026-11-28am",
      "2026-11-28pf",
      "2026-11-28cd",
      "2026-11-28af",
    ] as const) {
      expect(clientIds.has(id)).toBe(true);
      expect(staffIds.has(id)).toBe(true);
      expect(WHATS_NEW.find((e) => e.id === id)?.staffOnly).toBeFalsy();
    }

    expect(WHATS_NEW.findIndex((e) => e.id === "2026-11-29op")).toBeLessThan(
      WHATS_NEW.findIndex((e) => e.id === "2026-11-28am"),
    );

    expect(clientIds.has("2026-11-28fc")).toBe(false);
    expect(staffIds.has("2026-11-28fc")).toBe(true);
    expect(WHATS_NEW.find((e) => e.id === "2026-11-28fc")?.staffOnly).toBe(true);
  });

  it("includes November 29 live sprint releases at the top with staffOnly separation and zero dropped R1 mentions", () => {
    const clientIds = new Set(whatsNewFor(true).map((e) => e.id));
    const staffIds = new Set(whatsNewFor(false).map((e) => e.id));

    for (const id of [
      "2026-11-29mp",
      "2026-11-29cp",
      "2026-11-29ws",
      "2026-11-29ce",
      "2026-11-29bk",
      "2026-11-29ui",
    ] as const) {
      expect(clientIds.has(id)).toBe(true);
      expect(staffIds.has(id)).toBe(true);
      expect(WHATS_NEW.find((e) => e.id === id)?.staffOnly).toBeFalsy();
    }

    for (const adminId of ["2026-11-29eo", "2026-11-29op"] as const) {
      expect(clientIds.has(adminId)).toBe(false);
      expect(staffIds.has(adminId)).toBe(true);
      expect(WHATS_NEW.find((e) => e.id === adminId)?.staffOnly).toBe(true);
    }

    expect(WHATS_NEW.findIndex((e) => e.id === "2026-11-29mp")).toBeLessThan(
      WHATS_NEW.findIndex((e) => e.id === "2026-11-29cp"),
    );
    expect(WHATS_NEW.findIndex((e) => e.id === "2026-11-29cp")).toBeLessThan(
      WHATS_NEW.findIndex((e) => e.id === "2026-11-29ws"),
    );

    expect(WHATS_NEW.findIndex((e) => e.id === "2026-11-29ws")).toBeLessThan(
      WHATS_NEW.findIndex((e) => e.id === "2026-11-29eo"),
    );
    expect(WHATS_NEW.findIndex((e) => e.id === "2026-11-29eo")).toBeLessThan(
      WHATS_NEW.findIndex((e) => e.id === "2026-11-29ce"),
    );

    expect(WHATS_NEW.findIndex((e) => e.id === "2026-11-29ce")).toBeLessThan(
      WHATS_NEW.findIndex((e) => e.id === "2026-11-29bk"),
    );
    expect(WHATS_NEW.findIndex((e) => e.id === "2026-11-29bk")).toBeLessThan(
      WHATS_NEW.findIndex((e) => e.id === "2026-11-29ui"),
    );
    expect(WHATS_NEW.findIndex((e) => e.id === "2026-11-29ui")).toBeLessThan(
      WHATS_NEW.findIndex((e) => e.id === "2026-11-29op"),
    );
    expect(WHATS_NEW.findIndex((e) => e.id === "2026-11-29op")).toBeLessThan(
      WHATS_NEW.findIndex((e) => e.id === "2026-11-28am"),
    );

    for (const entry of WHATS_NEW) {
      const text = `${entry.title}\n${entry.items.join("\n")}`;
      expect(text).not.toMatch(
        /double-bezel|SparkLoginCreative|fantajia|bijinesu|og\.svg/i,
      );
    }
  });

  it("includes December 2-4 Buyer Proof Pack, SKU Archive, studio UX, scorecard, and ops releases at the top", () => {
    const clientIds = new Set(whatsNewFor(true).map((e) => e.id));
    const staffIds = new Set(whatsNewFor(false).map((e) => e.id));

    for (const id of [
      "2026-12-06p1",
      "2026-12-06pr",
      "2026-12-06ba",
      "2026-12-06in",
      "2026-12-06pl",
      "2026-12-06ch",
      "2026-12-05ux",
      "2026-12-05ds",
      "2026-12-05lv",
      "2026-12-04cb",
      "2026-12-04ex",
      "2026-12-04pdf",
      "2026-12-04p2",
      "2026-12-04pf",
      "2026-12-04bp",
      "2026-12-04ux",
      "2026-12-03sc",
      "2026-12-02rc",
    ] as const) {
      expect(clientIds.has(id)).toBe(true);
      expect(staffIds.has(id)).toBe(true);
      expect(WHATS_NEW.find((e) => e.id === id)?.staffOnly).toBeFalsy();
    }

    for (const staffId of ["2026-12-06mr", "2026-12-06p3o", "2026-12-06p2o", "2026-12-06p1o", "2026-12-06rs", "2026-12-06op", "2026-12-05ops", "2026-12-05gpo", "2026-12-05dso", "2026-12-05lvo", "2026-12-04cbo", "2026-12-04exo", "2026-12-04pdfo", "2026-12-04p2o", "2026-12-04po", "2026-12-04op"] as const) {
      expect(clientIds.has(staffId)).toBe(false);
      expect(staffIds.has(staffId)).toBe(true);
      expect(WHATS_NEW.find((e) => e.id === staffId)?.staffOnly).toBe(true);
    }

    expect(whatsNewFor(true)[0]?.id).toBe("2026-12-24s136");
    expect(WHATS_NEW[0]?.id).toBe("2026-12-24s139o");
    expect(RECENT_CLIENT_WHATS_NEW[0]?.id).toBe("2026-12-24s136");
    expect(recentWhatsNewFor(false)[0]?.id).toBe("2026-12-24s139o");
    expect(recentWhatsNewFor(true)[0]?.id).toBe("2026-12-24s136");
    expect(LATEST_CLIENT_WHATS_NEW_ID).toBe(whatsNewFor(true)[0]?.id);
    expect(LATEST_STAFF_WHATS_NEW_ID).toBe(whatsNewFor(false)[0]?.id);
    expect(WHATS_NEW.findIndex((e) => e.id === "2026-12-06p1")).toBeLessThan(
      WHATS_NEW.findIndex((e) => e.id === "2026-12-06p1o"),
    );
    expect(WHATS_NEW.findIndex((e) => e.id === "2026-12-06p1o")).toBeLessThan(
      WHATS_NEW.findIndex((e) => e.id === "2026-12-06rs"),
    );
    expect(WHATS_NEW.findIndex((e) => e.id === "2026-12-06rs")).toBeLessThan(
      WHATS_NEW.findIndex((e) => e.id === "2026-12-06pr"),
    );
    expect(WHATS_NEW.findIndex((e) => e.id === "2026-12-06pr")).toBeLessThan(
      WHATS_NEW.findIndex((e) => e.id === "2026-12-06ba"),
    );
    expect(WHATS_NEW.findIndex((e) => e.id === "2026-12-06ba")).toBeLessThan(
      WHATS_NEW.findIndex((e) => e.id === "2026-12-06op"),
    );
    expect(WHATS_NEW.findIndex((e) => e.id === "2026-12-06op")).toBeLessThan(
      WHATS_NEW.findIndex((e) => e.id === "2026-12-06in"),
    );
    expect(WHATS_NEW.findIndex((e) => e.id === "2026-12-06in")).toBeLessThan(
      WHATS_NEW.findIndex((e) => e.id === "2026-12-06pl"),
    );
    expect(WHATS_NEW.findIndex((e) => e.id === "2026-12-06pl")).toBeLessThan(
      WHATS_NEW.findIndex((e) => e.id === "2026-12-06ch"),
    );
    expect(WHATS_NEW.findIndex((e) => e.id === "2026-12-06ch")).toBeLessThan(
      WHATS_NEW.findIndex((e) => e.id === "2026-12-05ux"),
    );
    expect(WHATS_NEW.findIndex((e) => e.id === "2026-12-05ux")).toBeLessThan(
      WHATS_NEW.findIndex((e) => e.id === "2026-12-05ops"),
    );
    expect(WHATS_NEW.findIndex((e) => e.id === "2026-12-05ops")).toBeLessThan(
      WHATS_NEW.findIndex((e) => e.id === "2026-12-05gpo"),
    );
    expect(WHATS_NEW.findIndex((e) => e.id === "2026-12-05gpo")).toBeLessThan(
      WHATS_NEW.findIndex((e) => e.id === "2026-12-05ds"),
    );
    expect(WHATS_NEW.findIndex((e) => e.id === "2026-12-05ds")).toBeLessThan(
      WHATS_NEW.findIndex((e) => e.id === "2026-12-05dso"),
    );
    expect(WHATS_NEW.findIndex((e) => e.id === "2026-12-05dso")).toBeLessThan(
      WHATS_NEW.findIndex((e) => e.id === "2026-12-05lv"),
    );
    expect(WHATS_NEW.findIndex((e) => e.id === "2026-12-05lv")).toBeLessThan(
      WHATS_NEW.findIndex((e) => e.id === "2026-12-05lvo"),
    );
    expect(WHATS_NEW.findIndex((e) => e.id === "2026-12-05lvo")).toBeLessThan(
      WHATS_NEW.findIndex((e) => e.id === "2026-12-04cb"),
    );
    expect(WHATS_NEW.findIndex((e) => e.id === "2026-12-04cb")).toBeLessThan(
      WHATS_NEW.findIndex((e) => e.id === "2026-12-04cbo"),
    );
    expect(WHATS_NEW.findIndex((e) => e.id === "2026-12-04cbo")).toBeLessThan(
      WHATS_NEW.findIndex((e) => e.id === "2026-12-04ex"),
    );
    expect(WHATS_NEW.findIndex((e) => e.id === "2026-12-04ex")).toBeLessThan(
      WHATS_NEW.findIndex((e) => e.id === "2026-12-04exo"),
    );
    expect(WHATS_NEW.findIndex((e) => e.id === "2026-12-04exo")).toBeLessThan(
      WHATS_NEW.findIndex((e) => e.id === "2026-12-04pdf"),
    );
    expect(WHATS_NEW.findIndex((e) => e.id === "2026-12-04pdf")).toBeLessThan(
      WHATS_NEW.findIndex((e) => e.id === "2026-12-04pdfo"),
    );
    expect(WHATS_NEW.findIndex((e) => e.id === "2026-12-04pdfo")).toBeLessThan(
      WHATS_NEW.findIndex((e) => e.id === "2026-12-04p2"),
    );
    expect(WHATS_NEW.findIndex((e) => e.id === "2026-12-04p2")).toBeLessThan(
      WHATS_NEW.findIndex((e) => e.id === "2026-12-04p2o"),
    );
    expect(WHATS_NEW.findIndex((e) => e.id === "2026-12-04p2o")).toBeLessThan(
      WHATS_NEW.findIndex((e) => e.id === "2026-12-04pf"),
    );
    expect(WHATS_NEW.findIndex((e) => e.id === "2026-12-04pf")).toBeLessThan(
      WHATS_NEW.findIndex((e) => e.id === "2026-12-04po"),
    );
    expect(WHATS_NEW.findIndex((e) => e.id === "2026-12-04po")).toBeLessThan(
      WHATS_NEW.findIndex((e) => e.id === "2026-12-04bp"),
    );
    expect(WHATS_NEW.findIndex((e) => e.id === "2026-12-02rc")).toBeLessThan(
      WHATS_NEW.findIndex((e) => e.id === "2026-11-29mp"),
    );
  });

  it("tracks unseen state per audience so staff and client tips stay independent", () => {
    const store = new Map<string, string>();
    vi.stubGlobal("window", {
      localStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => {
          store.set(k, v);
        },
      },
    });

    expect(hasUnseenWhatsNew(false)).toBe(true);
    expect(hasUnseenWhatsNew(true)).toBe(true);

    // Tips come from the data so a new release note does not break this test.
    const clientTip = whatsNewFor(true)[0]?.id;
    const staffTip = whatsNewFor(false)[0]?.id;

    markWhatsNewSeen(true);
    expect(hasUnseenWhatsNew(true)).toBe(false);
    expect(hasUnseenWhatsNew(false)).toBe(true);
    expect(store.get(whatsNewSeenKey(true))).toBe(clientTip);
    expect(store.get(whatsNewSeenKey(false))).toBeUndefined();

    markWhatsNewSeen(false);
    expect(hasUnseenWhatsNew(false)).toBe(false);
    expect(hasUnseenWhatsNew(true)).toBe(false);
    expect(hasUnseenWhatsNewBadge(false)).toBe(false);
    expect(hasUnseenWhatsNewBadge(true)).toBe(false);
    store.clear();
    expect(hasUnseenWhatsNewBadge(true)).toBe(true);
    markWhatsNewBadgeSeen(true);
    expect(hasUnseenWhatsNewBadge(true)).toBe(false);
    markWhatsNewSeen(true);
    markWhatsNewSeen(false);
    expect(store.get(whatsNewSeenKey(false))).toBe(staffTip);
    expect(store.get(whatsNewSeenKey(true))).toBe(clientTip);
  });

  it("routes Phase 2 and Phase 3 client and staff release notes to matching audiences", () => {
    const clientIds = new Set(whatsNewFor(true).map((e) => e.id));
    const staffIds = new Set(whatsNewFor(false).map((e) => e.id));

    expect(clientIds.has("2026-12-06p2")).toBe(true);
    expect(staffIds.has("2026-12-06p2")).toBe(true);
    expect(clientIds.has("2026-12-06p2o")).toBe(false);
    expect(staffIds.has("2026-12-06p2o")).toBe(true);
    expect(clientIds.has("2026-12-06p3")).toBe(true);
    expect(staffIds.has("2026-12-06p3")).toBe(true);
    expect(clientIds.has("2026-12-06p3o")).toBe(false);
    expect(staffIds.has("2026-12-06p3o")).toBe(true);
    expect(clientIds.has("2026-12-07ai")).toBe(true);
    expect(staffIds.has("2026-12-07ai")).toBe(true);
    expect(clientIds.has("2026-12-07aio")).toBe(false);
    expect(staffIds.has("2026-12-07aio")).toBe(true);
    expect(clientIds.has("2026-12-07sku")).toBe(true);
    expect(staffIds.has("2026-12-07sku")).toBe(true);
    expect(clientIds.has("2026-12-07skuo")).toBe(false);
    expect(staffIds.has("2026-12-07skuo")).toBe(true);
    expect(clientIds.has("2026-12-07r2")).toBe(true);
    expect(staffIds.has("2026-12-07r2")).toBe(true);
    expect(clientIds.has("2026-12-07r2o")).toBe(false);
    expect(staffIds.has("2026-12-07r2o")).toBe(true);
    expect(clientIds.has("2026-12-07r3o")).toBe(false);
    expect(staffIds.has("2026-12-07r3o")).toBe(true);
    expect(clientIds.has("2026-12-07tr")).toBe(true);
    expect(staffIds.has("2026-12-07tr")).toBe(true);
    expect(clientIds.has("2026-12-07tro")).toBe(false);
    expect(staffIds.has("2026-12-07tro")).toBe(true);
    expect(clientIds.has("2026-12-07tr2")).toBe(true);
    expect(staffIds.has("2026-12-07tr2")).toBe(true);
    expect(clientIds.has("2026-12-07tr2o")).toBe(false);
    expect(staffIds.has("2026-12-07tr2o")).toBe(true);
    expect(clientIds.has("2026-12-07t2")).toBe(true);
    expect(staffIds.has("2026-12-07t2")).toBe(true);
    expect(clientIds.has("2026-12-07t2o")).toBe(false);
    expect(staffIds.has("2026-12-07t2o")).toBe(true);
    expect(clientIds.has("2026-12-07t2p")).toBe(false);
    expect(staffIds.has("2026-12-07t2p")).toBe(true);
    expect(clientIds.has("2026-12-07cd")).toBe(true);
    expect(staffIds.has("2026-12-07cd")).toBe(true);
    expect(clientIds.has("2026-12-07cdo")).toBe(false);
    expect(staffIds.has("2026-12-07cdo")).toBe(true);
    expect(clientIds.has("2026-12-07hf")).toBe(true);
    expect(staffIds.has("2026-12-07hf")).toBe(true);
    expect(clientIds.has("2026-12-07hfo")).toBe(false);
    expect(staffIds.has("2026-12-07hfo")).toBe(true);
    expect(clientIds.has("2026-12-07tb")).toBe(true);
    expect(staffIds.has("2026-12-07tb")).toBe(true);
    expect(clientIds.has("2026-12-07tbo")).toBe(false);
    expect(staffIds.has("2026-12-07tbo")).toBe(true);
    expect(clientIds.has("2026-12-07rh")).toBe(true);
    expect(staffIds.has("2026-12-07rh")).toBe(true);
    expect(clientIds.has("2026-12-07rho")).toBe(false);
    expect(staffIds.has("2026-12-07rho")).toBe(true);
    expect(clientIds.has("2026-12-07tc")).toBe(true);
    expect(staffIds.has("2026-12-07tc")).toBe(true);
    expect(clientIds.has("2026-12-07tco")).toBe(false);
    expect(staffIds.has("2026-12-07tco")).toBe(true);
    expect(clientIds.has("2026-12-07td")).toBe(true);
    expect(staffIds.has("2026-12-07td")).toBe(true);
    expect(clientIds.has("2026-12-07tdo")).toBe(false);
    expect(staffIds.has("2026-12-07tdo")).toBe(true);
    expect(clientIds.has("2026-12-07tdr")).toBe(false);
    expect(staffIds.has("2026-12-07tdr")).toBe(true);
    expect(clientIds.has("2026-12-07te")).toBe(true);
    expect(staffIds.has("2026-12-07te")).toBe(true);
    expect(clientIds.has("2026-12-07teo")).toBe(false);
    expect(staffIds.has("2026-12-07teo")).toBe(true);
    expect(clientIds.has("2026-12-07tf")).toBe(true);
    expect(staffIds.has("2026-12-07tf")).toBe(true);
    expect(clientIds.has("2026-12-07tfo")).toBe(false);
    expect(staffIds.has("2026-12-07tfo")).toBe(true);
    expect(clientIds.has("2026-12-07ph")).toBe(true);
    expect(staffIds.has("2026-12-07ph")).toBe(true);
    expect(clientIds.has("2026-12-07wao")).toBe(false);
    expect(staffIds.has("2026-12-07wao")).toBe(true);
    expect(clientIds.has("2026-12-08mr")).toBe(false);
    expect(staffIds.has("2026-12-08mr")).toBe(true);
    expect(clientIds.has("2026-12-08pd")).toBe(true);
    expect(staffIds.has("2026-12-08pd")).toBe(true);
    expect(clientIds.has("2026-12-08pdo")).toBe(false);
    expect(staffIds.has("2026-12-08pdo")).toBe(true);
    expect(clientIds.has("2026-12-08mb")).toBe(true);
    expect(staffIds.has("2026-12-08mb")).toBe(true);
    expect(clientIds.has("2026-12-08mbo")).toBe(false);
    expect(staffIds.has("2026-12-08mbo")).toBe(true);
    expect(clientIds.has("2026-12-08upo")).toBe(false);
    expect(staffIds.has("2026-12-08upo")).toBe(true);
    expect(clientIds.has("2026-12-08cl")).toBe(true);
    expect(staffIds.has("2026-12-08cl")).toBe(true);
    expect(clientIds.has("2026-12-08clo")).toBe(false);
    expect(staffIds.has("2026-12-08clo")).toBe(true);
    expect(clientIds.has("2026-12-08wdo")).toBe(false);
    expect(staffIds.has("2026-12-08wdo")).toBe(true);
    expect(clientIds.has("2026-12-08ux")).toBe(true);
    expect(staffIds.has("2026-12-08ux")).toBe(true);
    expect(clientIds.has("2026-12-08uxo")).toBe(false);
    expect(staffIds.has("2026-12-08uxo")).toBe(true);
    expect(clientIds.has("2026-12-08op")).toBe(true);
    expect(staffIds.has("2026-12-08op")).toBe(true);
    expect(clientIds.has("2026-12-08opo")).toBe(false);
    expect(staffIds.has("2026-12-08opo")).toBe(true);
    expect(clientIds.has("2026-12-08fm")).toBe(true);
    expect(staffIds.has("2026-12-08fm")).toBe(true);
    expect(clientIds.has("2026-12-08s2")).toBe(true);
    expect(staffIds.has("2026-12-08s2")).toBe(true);
    expect(clientIds.has("2026-12-08s3o")).toBe(false);
    expect(staffIds.has("2026-12-08s3o")).toBe(true);
    expect(clientIds.has("2026-12-08s4")).toBe(true);
    expect(staffIds.has("2026-12-08s4")).toBe(true);
    expect(clientIds.has("2026-12-08s4o")).toBe(false);
    expect(staffIds.has("2026-12-08s4o")).toBe(true);
    expect(clientIds.has("2026-12-09s5")).toBe(true);
    expect(staffIds.has("2026-12-09s5")).toBe(true);
    expect(clientIds.has("2026-12-09s5o")).toBe(false);
    expect(staffIds.has("2026-12-09s5o")).toBe(true);
    expect(clientIds.has("2026-12-09s6")).toBe(true);
    expect(staffIds.has("2026-12-09s6")).toBe(true);
    expect(clientIds.has("2026-12-09s6o")).toBe(false);
    expect(staffIds.has("2026-12-09s6o")).toBe(true);
    expect(clientIds.has("2026-12-09s7")).toBe(true);
    expect(staffIds.has("2026-12-09s7")).toBe(true);
    expect(clientIds.has("2026-12-09s8o")).toBe(false);
    expect(staffIds.has("2026-12-09s8o")).toBe(true);
    expect(clientIds.has("2026-12-09s9o")).toBe(false);
    expect(staffIds.has("2026-12-09s9o")).toBe(true);
    expect(clientIds.has("2026-12-09s10")).toBe(true);
    expect(staffIds.has("2026-12-09s10")).toBe(true);
    expect(clientIds.has("2026-12-09s10o")).toBe(false);
    expect(staffIds.has("2026-12-09s10o")).toBe(true);
    expect(clientIds.has("2026-12-09s11o")).toBe(false);
    expect(staffIds.has("2026-12-09s11o")).toBe(true);
    expect(clientIds.has("2026-12-09s12o")).toBe(false);
    expect(staffIds.has("2026-12-09s12o")).toBe(true);
    expect(clientIds.has("2026-12-09s13")).toBe(true);
    expect(staffIds.has("2026-12-09s13")).toBe(true);
    expect(clientIds.has("2026-12-09s13o")).toBe(false);
    expect(staffIds.has("2026-12-09s13o")).toBe(true);
    expect(clientIds.has("2026-12-09s14")).toBe(true);
    expect(staffIds.has("2026-12-09s14")).toBe(true);
    expect(clientIds.has("2026-12-09s14o")).toBe(false);
    expect(staffIds.has("2026-12-09s14o")).toBe(true);
    expect(clientIds.has("2026-12-09s15")).toBe(true);
    expect(staffIds.has("2026-12-09s15")).toBe(true);
    expect(clientIds.has("2026-12-09s15o")).toBe(false);
    expect(staffIds.has("2026-12-09s15o")).toBe(true);
    expect(clientIds.has("2026-12-09s16")).toBe(true);
    expect(staffIds.has("2026-12-09s16")).toBe(true);
    expect(clientIds.has("2026-12-09s16o")).toBe(false);
    expect(staffIds.has("2026-12-09s16o")).toBe(true);
    expect(clientIds.has("2026-12-09s17")).toBe(true);
    expect(staffIds.has("2026-12-09s17")).toBe(true);
    expect(clientIds.has("2026-12-09s17o")).toBe(false);
    expect(staffIds.has("2026-12-09s17o")).toBe(true);
    expect(clientIds.has("2026-12-10s18")).toBe(true);
    expect(staffIds.has("2026-12-10s18")).toBe(true);
    expect(clientIds.has("2026-12-10s18o")).toBe(false);
    expect(staffIds.has("2026-12-10s18o")).toBe(true);
    expect(clientIds.has("2026-12-10s19")).toBe(true);
    expect(staffIds.has("2026-12-10s19")).toBe(true);
    expect(clientIds.has("2026-12-10s19o")).toBe(false);
    expect(staffIds.has("2026-12-10s19o")).toBe(true);
    expect(clientIds.has("2026-12-10s20")).toBe(true);
    expect(staffIds.has("2026-12-10s20")).toBe(true);
    expect(clientIds.has("2026-12-10s20o")).toBe(false);
    expect(staffIds.has("2026-12-10s20o")).toBe(true);
    expect(clientIds.has("2026-12-10s21")).toBe(true);
    expect(staffIds.has("2026-12-10s21")).toBe(true);
    expect(clientIds.has("2026-12-10s21o")).toBe(false);
    expect(staffIds.has("2026-12-10s21o")).toBe(true);
    expect(clientIds.has("2026-12-10s22")).toBe(true);
    expect(staffIds.has("2026-12-10s22")).toBe(true);
    expect(clientIds.has("2026-12-10s22o")).toBe(false);
    expect(staffIds.has("2026-12-10s22o")).toBe(true);
    expect(clientIds.has("2026-12-10s23")).toBe(true);
    expect(staffIds.has("2026-12-10s23")).toBe(true);
    expect(clientIds.has("2026-12-10s23o")).toBe(false);
    expect(staffIds.has("2026-12-10s23o")).toBe(true);
    expect(clientIds.has("2026-12-10s24")).toBe(true);
    expect(staffIds.has("2026-12-10s24")).toBe(true);
    expect(clientIds.has("2026-12-10s24o")).toBe(false);
    expect(staffIds.has("2026-12-10s24o")).toBe(true);
    expect(clientIds.has("2026-12-10s25")).toBe(true);
    expect(staffIds.has("2026-12-10s25")).toBe(true);
    expect(clientIds.has("2026-12-10s25o")).toBe(false);
    expect(staffIds.has("2026-12-10s25o")).toBe(true);
    expect(clientIds.has("2026-12-10s26")).toBe(true);
    expect(staffIds.has("2026-12-10s26")).toBe(true);
    expect(clientIds.has("2026-12-10s26o")).toBe(false);
    expect(staffIds.has("2026-12-10s26o")).toBe(true);
    expect(clientIds.has("2026-12-10s27")).toBe(true);
    expect(staffIds.has("2026-12-10s27")).toBe(true);
    expect(clientIds.has("2026-12-10s27o")).toBe(false);
    expect(staffIds.has("2026-12-10s27o")).toBe(true);
    expect(clientIds.has("2026-12-10s28o")).toBe(false);
    expect(staffIds.has("2026-12-10s28o")).toBe(true);
    expect(clientIds.has("2026-12-10s29")).toBe(true);
    expect(staffIds.has("2026-12-10s29")).toBe(true);
    expect(clientIds.has("2026-12-10s29o")).toBe(false);
    expect(staffIds.has("2026-12-10s29o")).toBe(true);
    expect(clientIds.has("2026-12-10s30")).toBe(true);
    expect(staffIds.has("2026-12-10s30")).toBe(true);
    expect(clientIds.has("2026-12-10s30o")).toBe(false);
    expect(staffIds.has("2026-12-10s30o")).toBe(true);
    expect(clientIds.has("2026-12-10s31")).toBe(true);
    expect(staffIds.has("2026-12-10s31")).toBe(true);
    expect(clientIds.has("2026-12-10s31o")).toBe(false);
    expect(staffIds.has("2026-12-10s31o")).toBe(true);
    expect(clientIds.has("2026-12-10s32")).toBe(true);
    expect(staffIds.has("2026-12-10s32")).toBe(true);
    expect(clientIds.has("2026-12-10s32o")).toBe(false);
    expect(staffIds.has("2026-12-10s32o")).toBe(true);
    expect(clientIds.has("2026-12-10s33")).toBe(true);
    expect(staffIds.has("2026-12-10s33")).toBe(true);
    expect(clientIds.has("2026-12-10s33o")).toBe(false);
    expect(staffIds.has("2026-12-10s33o")).toBe(true);
    expect(clientIds.has("2026-12-10s34")).toBe(true);
    expect(staffIds.has("2026-12-10s34")).toBe(true);
    expect(clientIds.has("2026-12-10s34o")).toBe(false);
    expect(staffIds.has("2026-12-10s34o")).toBe(true);
    expect(clientIds.has("2026-12-10s35")).toBe(true);
    expect(staffIds.has("2026-12-10s35")).toBe(true);
    expect(clientIds.has("2026-12-10s35o")).toBe(false);
    expect(staffIds.has("2026-12-10s35o")).toBe(true);
    expect(clientIds.has("2026-12-11s36")).toBe(true);
    expect(staffIds.has("2026-12-11s36")).toBe(true);
    expect(clientIds.has("2026-12-11s36o")).toBe(false);
    expect(staffIds.has("2026-12-11s36o")).toBe(true);
    expect(clientIds.has("2026-12-11s37o")).toBe(false);
    expect(staffIds.has("2026-12-11s37o")).toBe(true);
    expect(clientIds.has("2026-12-11s38o")).toBe(false);
    expect(staffIds.has("2026-12-11s38o")).toBe(true);
    expect(clientIds.has("2026-12-11s39o")).toBe(false);
    expect(staffIds.has("2026-12-11s39o")).toBe(true);
    expect(clientIds.has("2026-12-11s40o")).toBe(false);
    expect(staffIds.has("2026-12-11s40o")).toBe(true);
    expect(clientIds.has("2026-12-11s41")).toBe(true);
    expect(staffIds.has("2026-12-11s41")).toBe(true);
    expect(clientIds.has("2026-12-11s41o")).toBe(false);
    expect(staffIds.has("2026-12-11s41o")).toBe(true);
    expect(clientIds.has("2026-12-11s42")).toBe(true);
    expect(staffIds.has("2026-12-11s42")).toBe(true);
    expect(clientIds.has("2026-12-11s42o")).toBe(false);
    expect(staffIds.has("2026-12-11s42o")).toBe(true);
    expect(clientIds.has("2026-12-11s43")).toBe(true);
    expect(staffIds.has("2026-12-11s43")).toBe(true);
    expect(clientIds.has("2026-12-11s43o")).toBe(false);
    expect(staffIds.has("2026-12-11s43o")).toBe(true);
    expect(clientIds.has("2026-12-11s44")).toBe(true);
    expect(staffIds.has("2026-12-11s44")).toBe(true);
    expect(clientIds.has("2026-12-11s44o")).toBe(false);
    expect(staffIds.has("2026-12-11s44o")).toBe(true);
    expect(clientIds.has("2026-12-11s45")).toBe(true);
    expect(staffIds.has("2026-12-11s45")).toBe(true);
    expect(clientIds.has("2026-12-11s45o")).toBe(false);
    expect(staffIds.has("2026-12-11s45o")).toBe(true);
    expect(clientIds.has("2026-12-11s46")).toBe(true);
    expect(staffIds.has("2026-12-11s46")).toBe(true);
    expect(clientIds.has("2026-12-11s46o")).toBe(false);
    expect(staffIds.has("2026-12-11s46o")).toBe(true);
    expect(clientIds.has("2026-12-11s47")).toBe(true);
    expect(staffIds.has("2026-12-11s47")).toBe(true);
    expect(clientIds.has("2026-12-11s47o")).toBe(false);
    expect(staffIds.has("2026-12-11s47o")).toBe(true);
    expect(clientIds.has("2026-12-11s48")).toBe(true);
    expect(staffIds.has("2026-12-11s48")).toBe(true);
    expect(clientIds.has("2026-12-11s48o")).toBe(false);
    expect(staffIds.has("2026-12-11s48o")).toBe(true);
    expect(clientIds.has("2026-12-11s49o")).toBe(false);
    expect(staffIds.has("2026-12-11s49o")).toBe(true);
    expect(clientIds.has("2026-12-11s50o")).toBe(false);
    expect(staffIds.has("2026-12-11s50o")).toBe(true);
    expect(clientIds.has("2026-12-11s51o")).toBe(false);
    expect(staffIds.has("2026-12-11s51o")).toBe(true);
    expect(clientIds.has("2026-12-11s52")).toBe(true);
    expect(staffIds.has("2026-12-11s52")).toBe(true);
    expect(clientIds.has("2026-12-12s53o")).toBe(false);
    expect(staffIds.has("2026-12-12s53o")).toBe(true);
    expect(clientIds.has("2026-12-12s54")).toBe(true);
    expect(staffIds.has("2026-12-12s54")).toBe(true);
    expect(clientIds.has("2026-12-12s54o")).toBe(false);
    expect(staffIds.has("2026-12-12s54o")).toBe(true);
    expect(clientIds.has("2026-12-12s55")).toBe(true);
    expect(staffIds.has("2026-12-12s55")).toBe(true);
    expect(clientIds.has("2026-12-12s55o")).toBe(false);
    expect(staffIds.has("2026-12-12s55o")).toBe(true);
    expect(clientIds.has("2026-12-12s56")).toBe(true);
    expect(staffIds.has("2026-12-12s56")).toBe(true);
    expect(clientIds.has("2026-12-12s56o")).toBe(false);
    expect(staffIds.has("2026-12-12s56o")).toBe(true);
    expect(clientIds.has("2026-12-12s57")).toBe(true);
    expect(staffIds.has("2026-12-12s57")).toBe(true);
    expect(clientIds.has("2026-12-12s57o")).toBe(false);
    expect(staffIds.has("2026-12-12s57o")).toBe(true);
    expect(clientIds.has("2026-12-13s60")).toBe(true);
    expect(staffIds.has("2026-12-13s60")).toBe(true);
    expect(clientIds.has("2026-12-13s60o")).toBe(false);
    expect(staffIds.has("2026-12-13s60o")).toBe(true);
    expect(clientIds.has("2026-12-13s61")).toBe(true);
    expect(staffIds.has("2026-12-13s61")).toBe(true);
    expect(clientIds.has("2026-12-13s61o")).toBe(false);
    expect(staffIds.has("2026-12-13s61o")).toBe(true);
    expect(clientIds.has("2026-12-13s62")).toBe(true);
    expect(staffIds.has("2026-12-13s62")).toBe(true);
    expect(clientIds.has("2026-12-13s62o")).toBe(false);
    expect(staffIds.has("2026-12-13s62o")).toBe(true);
    expect(clientIds.has("2026-12-13s63")).toBe(true);
    expect(staffIds.has("2026-12-13s63")).toBe(true);
    expect(clientIds.has("2026-12-13s63o")).toBe(false);
    expect(staffIds.has("2026-12-13s63o")).toBe(true);
    expect(clientIds.has("2026-12-13s64")).toBe(true);
    expect(staffIds.has("2026-12-13s64")).toBe(true);
    expect(clientIds.has("2026-12-13s64o")).toBe(false);
    expect(staffIds.has("2026-12-13s64o")).toBe(true);
    expect(clientIds.has("2026-12-13s65")).toBe(true);
    expect(staffIds.has("2026-12-13s65")).toBe(true);
    expect(clientIds.has("2026-12-13s65o")).toBe(false);
    expect(staffIds.has("2026-12-13s65o")).toBe(true);
    expect(clientIds.has("2026-12-13s66")).toBe(true);
    expect(staffIds.has("2026-12-13s66")).toBe(true);
    expect(clientIds.has("2026-12-13s66o")).toBe(false);
    expect(staffIds.has("2026-12-13s66o")).toBe(true);
    expect(clientIds.has("2026-12-13s67")).toBe(true);
    expect(staffIds.has("2026-12-13s67")).toBe(true);
    expect(clientIds.has("2026-12-13s67o")).toBe(false);
    expect(staffIds.has("2026-12-13s67o")).toBe(true);
    expect(clientIds.has("2026-12-14s68")).toBe(true);
    expect(staffIds.has("2026-12-14s68")).toBe(true);
    expect(clientIds.has("2026-12-14s68o")).toBe(false);
    expect(staffIds.has("2026-12-14s68o")).toBe(true);
    expect(clientIds.has("2026-12-14s69")).toBe(true);
    expect(staffIds.has("2026-12-14s69")).toBe(true);
    expect(clientIds.has("2026-12-14s69o")).toBe(false);
    expect(staffIds.has("2026-12-14s69o")).toBe(true);
    expect(clientIds.has("2026-12-14s70")).toBe(true);
    expect(staffIds.has("2026-12-14s70")).toBe(true);
    expect(clientIds.has("2026-12-14s70o")).toBe(false);
    expect(staffIds.has("2026-12-14s70o")).toBe(true);
    expect(clientIds.has("2026-12-14s71")).toBe(true);
    expect(staffIds.has("2026-12-14s71")).toBe(true);
    expect(clientIds.has("2026-12-14s71o")).toBe(false);
    expect(staffIds.has("2026-12-14s71o")).toBe(true);
    expect(clientIds.has("2026-12-14s72")).toBe(true);
    expect(staffIds.has("2026-12-14s72")).toBe(true);
    expect(clientIds.has("2026-12-14s72o")).toBe(false);
    expect(staffIds.has("2026-12-14s72o")).toBe(true);
    expect(clientIds.has("2026-12-15s73o")).toBe(false);
    expect(staffIds.has("2026-12-15s73o")).toBe(true);
    expect(clientIds.has("2026-12-15s74o")).toBe(false);
    expect(staffIds.has("2026-12-15s74o")).toBe(true);
    expect(clientIds.has("2026-12-16s75o")).toBe(false);
    expect(staffIds.has("2026-12-16s75o")).toBe(true);
    expect(clientIds.has("2026-12-17s76o")).toBe(false);
    expect(staffIds.has("2026-12-17s76o")).toBe(true);
    expect(clientIds.has("2026-12-17s77")).toBe(true);
    expect(staffIds.has("2026-12-17s77")).toBe(true);
    expect(clientIds.has("2026-12-17s77o")).toBe(false);
    expect(staffIds.has("2026-12-17s77o")).toBe(true);
    expect(clientIds.has("2026-12-18s78")).toBe(true);
    expect(staffIds.has("2026-12-18s78")).toBe(true);
    expect(clientIds.has("2026-12-18s78o")).toBe(false);
    expect(staffIds.has("2026-12-18s78o")).toBe(true);
    expect(clientIds.has("2026-12-18s79")).toBe(true);
    expect(staffIds.has("2026-12-18s79")).toBe(true);
    expect(clientIds.has("2026-12-18s79o")).toBe(false);
    expect(staffIds.has("2026-12-18s79o")).toBe(true);
    expect(clientIds.has("2026-12-18s80")).toBe(true);
    expect(staffIds.has("2026-12-18s80")).toBe(true);
    expect(clientIds.has("2026-12-18s80o")).toBe(false);
    expect(staffIds.has("2026-12-18s80o")).toBe(true);
    expect(clientIds.has("2026-12-18s81")).toBe(true);
    expect(staffIds.has("2026-12-18s81")).toBe(true);
    expect(clientIds.has("2026-12-18s81o")).toBe(false);
    expect(staffIds.has("2026-12-18s81o")).toBe(true);
    expect(clientIds.has("2026-12-18s82")).toBe(true);
    expect(staffIds.has("2026-12-18s82")).toBe(true);
    expect(clientIds.has("2026-12-18s82o")).toBe(false);
    expect(staffIds.has("2026-12-18s82o")).toBe(true);
    expect(clientIds.has("2026-12-18s83")).toBe(true);
    expect(staffIds.has("2026-12-18s83")).toBe(true);
    expect(clientIds.has("2026-12-18s83o")).toBe(false);
    expect(staffIds.has("2026-12-18s83o")).toBe(true);
    expect(clientIds.has("2026-12-18s84o")).toBe(false);
    expect(staffIds.has("2026-12-18s84o")).toBe(true);
    expect(clientIds.has("2026-12-19s84")).toBe(true);
    expect(staffIds.has("2026-12-19s84")).toBe(true);
    expect(clientIds.has("2026-12-19s84o")).toBe(false);
    expect(staffIds.has("2026-12-19s84o")).toBe(true);
    expect(clientIds.has("2026-12-19s85")).toBe(true);
    expect(staffIds.has("2026-12-19s85")).toBe(true);
    expect(clientIds.has("2026-12-19s85o")).toBe(false);
    expect(staffIds.has("2026-12-19s85o")).toBe(true);
    expect(clientIds.has("2026-12-19s86")).toBe(true);
    expect(staffIds.has("2026-12-19s86")).toBe(true);
    expect(clientIds.has("2026-12-19s86o")).toBe(false);
    expect(staffIds.has("2026-12-19s86o")).toBe(true);
    expect(clientIds.has("2026-12-19s87o")).toBe(false);
    expect(staffIds.has("2026-12-19s87o")).toBe(true);
    expect(clientIds.has("2026-12-19s88o")).toBe(false);
    expect(staffIds.has("2026-12-19s88o")).toBe(true);
    expect(clientIds.has("2026-12-19s89o")).toBe(false);
    expect(staffIds.has("2026-12-19s89o")).toBe(true);
    expect(clientIds.has("2026-12-20s90")).toBe(true);
    expect(staffIds.has("2026-12-20s90")).toBe(true);
    expect(clientIds.has("2026-12-20s90o")).toBe(false);
    expect(staffIds.has("2026-12-20s90o")).toBe(true);
    expect(clientIds.has("2026-12-20s91o")).toBe(false);
    expect(staffIds.has("2026-12-20s91o")).toBe(true);
    expect(clientIds.has("2026-12-20s92o")).toBe(false);
    expect(staffIds.has("2026-12-20s92o")).toBe(true);
    expect(clientIds.has("2026-12-20s93")).toBe(true);
    expect(staffIds.has("2026-12-20s93")).toBe(true);
    expect(clientIds.has("2026-12-20s93o")).toBe(false);
    expect(staffIds.has("2026-12-20s93o")).toBe(true);
    expect(clientIds.has("2026-12-20s94")).toBe(true);
    expect(staffIds.has("2026-12-20s94")).toBe(true);
    expect(clientIds.has("2026-12-20s94o")).toBe(false);
    expect(staffIds.has("2026-12-20s94o")).toBe(true);
    expect(clientIds.has("2026-12-20s95")).toBe(true);
    expect(staffIds.has("2026-12-20s95")).toBe(true);
    expect(clientIds.has("2026-12-20s95o")).toBe(false);
    expect(staffIds.has("2026-12-20s95o")).toBe(true);
    expect(clientIds.has("2026-12-21s96")).toBe(true);
    expect(staffIds.has("2026-12-21s96")).toBe(true);
    expect(clientIds.has("2026-12-21s96o")).toBe(false);
    expect(staffIds.has("2026-12-21s96o")).toBe(true);
    expect(clientIds.has("2026-12-21s97")).toBe(true);
    expect(staffIds.has("2026-12-21s97")).toBe(true);
    expect(clientIds.has("2026-12-21s97o")).toBe(false);
    expect(staffIds.has("2026-12-21s97o")).toBe(true);
    expect(clientIds.has("2026-12-21s98")).toBe(true);
    expect(staffIds.has("2026-12-21s98")).toBe(true);
    expect(clientIds.has("2026-12-21s99")).toBe(true);
    expect(staffIds.has("2026-12-21s99")).toBe(true);
    expect(clientIds.has("2026-12-21s100o")).toBe(false);
    expect(staffIds.has("2026-12-21s100o")).toBe(true);
    expect(clientIds.has("2026-12-21s101")).toBe(true);
    expect(staffIds.has("2026-12-21s101")).toBe(true);
    expect(clientIds.has("2026-12-21s102")).toBe(true);
    expect(staffIds.has("2026-12-21s102")).toBe(true);
    expect(clientIds.has("2026-12-21s102o")).toBe(false);
    expect(staffIds.has("2026-12-21s102o")).toBe(true);
    expect(clientIds.has("2026-12-21s103o")).toBe(false);
    expect(staffIds.has("2026-12-21s103o")).toBe(true);
    expect(clientIds.has("2026-12-21s104")).toBe(true);
    expect(staffIds.has("2026-12-21s104")).toBe(true);
    expect(clientIds.has("2026-12-21s104o")).toBe(false);
    expect(staffIds.has("2026-12-21s104o")).toBe(true);
    expect(clientIds.has("2026-12-21s105o")).toBe(false);
    expect(staffIds.has("2026-12-21s105o")).toBe(true);
    expect(clientIds.has("2026-12-21s106")).toBe(true);
    expect(staffIds.has("2026-12-21s106")).toBe(true);
    expect(clientIds.has("2026-12-21s108")).toBe(true);
    expect(staffIds.has("2026-12-21s108")).toBe(true);
    expect(LATEST_CLIENT_WHATS_NEW_ID).toBe("2026-12-24s136");
    expect(LATEST_STAFF_WHATS_NEW_ID).toBe("2026-12-24s139o");
    for (const entry of whatsNewFor(true)) {
      const text = `${entry.title}\n${entry.items.join("\n")}`;
      expect(text).not.toMatch(/Listen \(60s\)|Weekly Audio Brief/i);
    }
  });

  it("splits the December 23 daily-work notes between clients and staff", () => {
    const top = sinceNewLook().slice(0, 19).map((e) => [e.id, Boolean(e.staffOnly)]);
    expect(top).toEqual([
      ["2026-12-24s132", false],
      ["2026-12-24s132o", true],
      ["2026-12-24s130", false],
      ["2026-12-24s130o", true],
      ["2026-12-24s131o", true],
      ["2026-12-24s131", false],
      ["2026-12-23s125", false],
      ["2026-12-23s125o", true],
      ["2026-12-23s124o", true],
      ["2026-12-23s123o", true],
      ["2026-12-23s122", false],
      ["2026-12-23s122e", true],
      ["2026-12-23s122o", true],
      ["2026-12-23s121", false],
      ["2026-12-23s121o", true],
      ["2026-12-23s120", false],
      ["2026-12-23s120o", true],
      ["2026-12-23s119o", true],
      ["2026-12-23s119", false],
    ]);
    // The note on photos follows, then the December 22 one on ambassador sign-in, for staff only.
    expect(sinceNewLook()[19]?.id).toBe("2026-12-23s118");
    expect(whatsNewFor(true).some((e) => e.id === "2026-12-23s118")).toBe(true);
    expect(sinceNewLook()[20]?.id).toBe("2026-12-22s119o");
    expect(whatsNewFor(true).some((e) => e.id === "2026-12-22s119o")).toBe(false);
    const forClients = recentWhatsNewFor(true).slice(1, 9);
    expect(forClients.map((e) => e.id)).toEqual([
      "2026-12-24s132",
      "2026-12-24s130",
      "2026-12-24s131",
      "2026-12-23s125",
      "2026-12-23s122",
      "2026-12-23s121",
      "2026-12-23s120",
      "2026-12-23s119",
    ]);
    // Check-in, review tools and chasing are for staff.
    for (const { title, items } of forClients) {
      expect([title, ...items].join("\n")).not.toMatch(
        /ambassador|check-?in|check-?out|staff|approve clean|needs you|missing recap|chase|nudge/i,
      );
    }
    // Conversion rates have two notes of their own, between the newest notes and these.
    const besideRates = [...sinceNewLook().slice(0, 6), ...sinceNewLook().slice(12, 18)];
    for (const { title, items } of besideRates) {
      expect([title, ...items].join("\n")).not.toMatch(/conversion|—/i);
    }
  });

  it("says the dashboard fills in faster, and keeps the work queue for staff", () => {
    const forStaff = sinceNewLook().slice(2, 6).map((e) => [e.id, Boolean(e.staffOnly)]);
    expect(forStaff).toEqual([
      ["2026-12-24s130", false],
      ["2026-12-24s130o", true],
      ["2026-12-24s131o", true],
      ["2026-12-24s131", false],
    ]);
    const faster = whatsNewFor(true)[3];
    expect(faster?.items.join("\n")).toContain("Every section and every number is the same as before.");
    expect([faster?.title, ...(faster?.items ?? [])].join("\n")).not.toMatch(/needs you|staff|admin/i);
    for (const item of sinceNewLook().slice(0, 6).flatMap((e) => e.items)) {
      expect(item.length).toBeLessThanOrEqual(280);
    }
  });

  it("tells staff about fewer false store flags, and keeps that from clients", () => {
    const flags = recentWhatsNewFor(false).find((e) => e.id === "2026-12-24s133o");
    expect(flags?.staffOnly).toBe(true);
    expect(flags?.items.join("\n")).toContain("Another store number, town or chain is still flagged.");
    expect(whatsNewFor(true).some((e) => e.id === flags?.id || /another store/i.test(e.title))).toBe(false);
    for (const item of flags?.items ?? []) expect(item.length).toBeLessThanOrEqual(280);
  });

  it("tells staff about reminder times, quiet hours and job alerts, and keeps that from clients", () => {
    const [jobs] = recentWhatsNewFor(false);
    const words = jobs?.items.join("\n") ?? "";
    expect(jobs?.id).toBe("2026-12-24s139o");
    expect(jobs?.staffOnly).toBe(true);
    expect(words).toContain("from 9 PM to 8 AM where the shift is");
    expect(words).toContain("starts within three hours is still offered");
    expect(words).toContain("does not contact backups or the client");
    expect(words).toContain("no second email comes");
    expect(whatsNewFor(true).some((e) => e.id === jobs?.id)).toBe(false);
    for (const item of jobs?.items ?? []) expect(item.length).toBeLessThanOrEqual(280);
  });

  it("tells staff that recap emails are tried again, and keeps that from clients", () => {
    const emails = recentWhatsNewFor(false).find((e) => e.id === "2026-12-24s138o");
    expect(emails?.id).toBe("2026-12-24s138o");
    expect(emails?.staffOnly).toBe(true);
    expect(emails?.items.join("\n")).toContain("10 minutes, 1, 4 and 12 hours");
    expect(whatsNewFor(true).some((e) => e.id === emails?.id || /tried again/i.test(e.title))).toBe(false);
    for (const item of emails?.items ?? []) expect(item.length).toBeLessThanOrEqual(280);
  });

  it("tells staff who is booked and who fits, and keeps that from clients", () => {
    const staffing = recentWhatsNewFor(false).find((e) => e.id === "2026-12-24s137o");
    expect(staffing?.id).toBe("2026-12-24s137o");
    expect(staffing?.staffOnly).toBe(true);
    expect(staffing?.items.join("\n")).toContain("assigned right away");
    expect(whatsNewFor(true).some((e) => e.id === staffing?.id || /who fits/i.test(e.title))).toBe(false);
    for (const item of staffing?.items ?? []) expect(item.length).toBeLessThanOrEqual(280);
  });

  it("tells clients and staff that recaps need no client approval", () => {
    const forStaff = recentWhatsNewFor(false).find((e) => e.id === "2026-12-24s136");
    const [forClients] = recentWhatsNewFor(true);
    expect(forClients?.id).toBe("2026-12-24s136");
    expect(forStaff).toEqual(forClients);
    expect(forClients?.staffOnly).toBeFalsy();
    expect(forClients?.items).toHaveLength(3);
    const text = [forClients?.title, ...(forClients?.items ?? [])].join("\n");
    expect(text).toContain("activation requests that wait for a decision");
    expect(text).toContain("Leave feedback");
    // Some brands get no recap emails, so the note may not promise one.
    expect(text).not.toMatch(/e-?mail/i);
    expect(recentWhatsNewFor(true).some((e) => e.staffOnly)).toBe(false);
  });

  it("shows the new-item dot to someone who has seen the note before it", () => {
    const store = new Map<string, string>([
      [whatsNewSeenKey(true), "2026-12-24s132"],
      [whatsNewSeenKey(false), "2026-12-24s135o"],
    ]);
    vi.stubGlobal("window", {
      localStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => {
          store.set(k, v);
        },
      },
    });
    for (const isClient of [true, false]) {
      expect(hasUnseenWhatsNewBadge(isClient)).toBe(true);
      expect(hasUnseenWhatsNew(isClient)).toBe(true);
      markWhatsNewBadgeSeen(isClient);
      expect(hasUnseenWhatsNewBadge(isClient)).toBe(false);
    }
  });

  it("tells staff that ambassador profiles open again, and keeps that from clients", () => {
    const profiles = recentWhatsNewFor(false).find((e) => e.id === "2026-12-24s135o");
    expect(profiles?.staffOnly).toBe(true);
    expect(whatsNewFor(true).some((e) => e.id === profiles?.id || /notes and reviews/i.test(e.title))).toBe(false);
    for (const item of profiles?.items ?? []) expect(item.length).toBeLessThanOrEqual(280);
  });

  it("tells staff that errors on a page are now reported, and keeps that from clients", () => {
    const errors = recentWhatsNewFor(false).find((e) => e.id === "2026-12-24s134o");
    expect(errors?.staffOnly).toBe(true);
    expect(whatsNewFor(true).some((e) => e.id === errors?.id || /page breaks/i.test(e.title))).toBe(false);
    for (const item of errors?.items ?? []) expect(item.length).toBeLessThanOrEqual(280);
  });

  it("tells clients and staff about the new look, and says that no number changed", () => {
    const [forClients, forStaff] = sinceNewLook();
    expect(forClients?.staffOnly).toBeFalsy();
    expect(forStaff?.staffOnly).toBe(true);
    expect(whatsNewFor(true).some((e) => e.id === forStaff?.id)).toBe(false);
    for (const note of [forClients, forStaff]) {
      expect(note?.items.join("\n")).toContain("No number changed");
    }
  });

  it("tells clients about conversion rates and keeps the sheet keys for staff", () => {
    const rates = whatsNewFor(true).find((e) => e.id === "2026-12-23s122");
    const words = rates?.items.join("\n") ?? "";
    expect(rates?.date).toBe("December 23, 2026");
    expect(words).toContain("a blank in tables");
    expect(words).toContain("themes from shopper comments");
    // Product rates leave out field events, plan rates do not, and small gaps are named.
    expect(words).toContain("no longer in product rates");
    expect(words).toContain("Plan rates still count every demo in the plan, field events included");
    expect(words).toContain("Small gaps can remain");
    expect(words).not.toMatch(/match(es)? the (main )?dashboard|always|every (product|rate)|sheet|key\b/i);

    // Clients hear that shared flavor names are counted apart; the check-in part is for staff.
    const flavors = whatsNewFor(true).find((e) => e.id === "2026-12-23s125");
    expect(flavors?.items.join("\n")).toContain("Brand totals stay the same");
    expect(WHATS_NEW.find((e) => e.id === "2026-12-23s125o")?.staffOnly).toBe(true);
    expect(whatsNewFor(true).some((e) => e.id === "2026-12-23s125o")).toBe(false);

    // The retailer editor is for staff, and says that it can be undone.
    const names = WHATS_NEW.find((e) => e.id === "2026-12-23s124o");
    expect(names?.staffOnly).toBe(true);
    expect(names?.items.join("\n")).toContain("undo it");
    expect(whatsNewFor(true).some((e) => e.id === "2026-12-23s124o")).toBe(false);

    const keys = WHATS_NEW.find((e) => e.id === "2026-12-23s122o");
    expect(keys?.staffOnly).toBe(true);
    expect(keys?.date).toBe("December 23, 2026");
    expect(whatsNewFor(true).some((e) => e.id === "2026-12-23s122o")).toBe(false);
    const email = WHATS_NEW.find((e) => e.id === "2026-12-23s122e");
    expect(email?.staffOnly).toBe(true);
    expect(email?.items[0]).toContain("weekly summary email");
    expect(whatsNewFor(true).some((e) => e.id === "2026-12-23s122e")).toBe(false);
    for (const item of [...(rates?.items ?? []), ...(email?.items ?? []), ...(keys?.items ?? [])]) {
      expect(item.length).toBeLessThanOrEqual(280);
    }
  });

  it("only honors the legacy shared key when it matches that audience tip", () => {
    const store = new Map<string, string>([["@spark.whatsNew.seen", "2026-11-23t"]]);
    vi.stubGlobal("window", {
      localStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => {
          store.set(k, v);
        },
      },
    });

    // Newest tips come from the data: staff and client feeds each have their own head.
    // An older shared key matches neither, so it clears neither feed.
    expect(hasUnseenWhatsNew(true)).toBe(true);
    expect(hasUnseenWhatsNew(false)).toBe(true);

    store.set("@spark.whatsNew.seen", "2026-11-23p");
    expect(hasUnseenWhatsNew(true)).toBe(true);
    expect(hasUnseenWhatsNew(false)).toBe(true);
  });

  it("keeps recent admin and client release notes in plain, human-readable English with zero code dumps", () => {
    for (const entry of [...RECENT_STAFF_WHATS_NEW, ...RECENT_CLIENT_WHATS_NEW]) {
      const text = `${entry.title}\n${entry.items.join("\n")}`;
      expect(text, `Entry ${entry.id} contains raw backticks`).not.toContain("`");
      expect(text, `Entry ${entry.id} contains source filenames`).not.toMatch(
        /\b[\w-]+\.(?:tsx|ts|py|css|graphql|yml|json)\b/i,
      );
      expect(entry.title, `Entry ${entry.id} title contains Wave NN`).not.toMatch(
        /\bWave\s+\d+\b/i,
      );
    }

    for (const entry of RECENT_STAFF_WHATS_NEW) {
      for (const item of entry.items) {
        expect(
          item.length,
          `Staff entry ${entry.id} bullet too long (${item.length} chars)`,
        ).toBeLessThanOrEqual(340);
      }
    }
  });

  it("humanizes legacy titles and strips code file lists while highlighting topic leads", () => {
    expect(
      humanizeWhatsNewTitle("Wave 29 Sweep (All 23 Upgrades): Faster Check-In"),
    ).toBe("Faster Check-In");
    expect(humanizeWhatsNewTitle("Track D: Field Check-In `PWA` Upgrades")).toBe(
      "Field Check-In PWA Upgrades",
    );

    const parsed = parseWhatsNewBullet(
      "Shared decks (`PublicPitch.tsx`, `recaps/share_views.py`) — Faster loads (last 30 days).",
    );
    expect(parsed.lead).toBe("Shared decks");
    expect(parsed.body).toBe("Faster loads (last 30 days).");
    expect(parsed.body).not.toContain("`");
    expect(parsed.body).not.toContain(".tsx");
  });
});
