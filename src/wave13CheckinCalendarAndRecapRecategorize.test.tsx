import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("react-relay/hooks", () => ({
  useLazyLoadQuery: vi.fn(),
  useMutation: () => [vi.fn(), false],
  useRelayEnvironment: vi.fn(),
}));

import MyShiftsCard from "@/components/pages/checkin/MyShiftsCard";
import {
  buildUpcomingShiftDirectionsUrl,
  formatUpcomingShiftLocation,
  formatUpcomingShiftTimeRange,
  parseShiftHistory,
  upcomingShiftToCalendarData,
  type ShiftHistory,
  type UpcomingShift,
} from "@/components/pages/checkin/shiftHistory";
import { buildShiftsIcs } from "@/public/jobs/shiftCalendar";
import {
  buildCustomRecapCollageKpis,
  buildRecategorizeSectionOptions,
  normalizePhotoWallFileId,
} from "@/recap/RecapCustomView";

const ROOT = resolve(__dirname, "..");
const read = (rel: string) => readFileSync(resolve(ROOT, rel), "utf8");

const SAMPLE_UPCOMING_CONFIRMED: UpcomingShift = {
  eventUuid: "ev-upcoming-1",
  eventCode: "TW201",
  date: "2026-12-18",
  startTime: "2026-12-18T14:00:00-06:00",
  endTime: "2026-12-18T18:00:00-06:00",
  venueName: "Total Wine Arboretum",
  address: "10000 Research Blvd",
  city: "Austin",
  state: "TX",
  status: "confirmed",
  icsDownloadUrl: "https://api.igniteproductions.co/api/public/calendar/event/sig-123.ics",
};

const SAMPLE_UPCOMING_ASSIGNED_NO_ICS: UpcomingShift = {
  eventUuid: "ev-upcoming-2",
  eventCode: "LD-CURRENT",
  date: "2026-12-20",
  startTime: "11:30",
  endTime: "15:30",
  venueName: "Whole Foods Lamar",
  address: "525 N Lamar Blvd, Austin, TX",
  city: "Austin",
  state: "TX",
  status: "assigned",
  icsDownloadUrl: null,
};

const SAMPLE_CALENDAR_FEED = {
  icsUrl: "https://api.igniteproductions.co/api/public/calendar/feed/ba-tok.ics",
  webcalUrl: "webcal://api.igniteproductions.co/api/public/calendar/feed/ba-tok.ics",
  googleCalendarUrl:
    "https://calendar.google.com/calendar/r?cid=webcal%3A%2F%2Fapi.igniteproductions.co%2Fapi%2Fpublic%2Fcalendar%2Ffeed%2Fba-tok.ics",
};

const SAMPLE_HISTORY: ShiftHistory = {
  shifts: [
    {
      eventDate: "2026-12-10",
      name: "Sprouts Mueller",
      address: "1901 E 51st St, Austin, TX",
      clockInAt: "2026-12-10T17:00:00Z",
      clockOutAt: "2026-12-10T21:00:00Z",
      onTheClock: false,
      hours: 4,
      status: "confirmed",
      paidAt: null,
      recapFiled: true,
    },
  ],
  totalHours: 4,
  windowDays: 60,
  upcomingShifts: [SAMPLE_UPCOMING_CONFIRMED, SAMPLE_UPCOMING_ASSIGNED_NO_ICS],
  calendarFeed: SAMPLE_CALENDAR_FEED,
};

describe("Wave 13 — Track F3: BA Upcoming Shifts + Calendar Feed, Staff Photo Re-Bucketing & Custom Recap Curation", () => {
  describe("Feature #5: BA My Upcoming Shifts, 1-Tap .ics & Personal Live Calendar Feed", () => {
    it("parses upcomingShifts + calendarFeed with backwards compatibility and strips any rogue pay-rate fields", () => {
      // Older server payload without upcomingShifts or calendarFeed
      const legacy = parseShiftHistory({
        shifts: SAMPLE_HISTORY.shifts,
        totalHours: 4,
        windowDays: 60,
      });
      expect(legacy.shifts).toHaveLength(1);
      expect(legacy.upcomingShifts).toEqual([]);
      expect(legacy.calendarFeed).toBeNull();

      // Full Wave 13 payload with rogue pay/rate fields injected
      const full = parseShiftHistory({
        shifts: [
          {
            ...SAMPLE_HISTORY.shifts[0],
            payRate: 32,
            hourlyRate: "$32/hr",
            payout: "$128.00",
          },
        ],
        totalHours: 4,
        windowDays: 60,
        upcomingShifts: [
          {
            ...SAMPLE_UPCOMING_CONFIRMED,
            payRate: 35,
            hourlyRate: "$35/hr",
            rate: 35,
          },
          {
            eventUuid: "ev-bad-url",
            eventCode: "  ",
            date: "2026-12-22",
            startTime: null,
            endTime: null,
            venueName: "HEB Mueller",
            address: "1801 E 51st St",
            city: "Austin",
            state: "TX",
            status: "weird_future_status",
            icsDownloadUrl: "javascript:alert(1)",
          },
        ],
        calendarFeed: SAMPLE_CALENDAR_FEED,
      });

      expect(full.upcomingShifts).toHaveLength(2);
      expect(full.upcomingShifts[0]).toEqual(SAMPLE_UPCOMING_CONFIRMED);
      expect(full.upcomingShifts[1].status).toBe("assigned");
      expect(full.upcomingShifts[1].eventCode).toBeNull();
      expect(full.upcomingShifts[1].icsDownloadUrl).toBeNull();
      expect(full.calendarFeed).toEqual(SAMPLE_CALENDAR_FEED);

      // Strict privacy invariant: zero dollar amounts or rate keys survive parsing
      const serialized = JSON.stringify(full);
      expect(serialized).not.toContain("payRate");
      expect(serialized).not.toContain("hourlyRate");
      expect(serialized).not.toContain("payout");
      expect(serialized).not.toContain("$32");
      expect(serialized).not.toContain("$35");
      expect(serialized).not.toContain("$128");

      // Reject unsafe calendarFeed URLs
      const badFeed = parseShiftHistory({
        shifts: [],
        calendarFeed: {
          icsUrl: "javascript:alert(1)",
          webcalUrl: "webcal://example.com/feed.ics",
          googleCalendarUrl: "https://calendar.google.com/calendar/r?cid=test",
        },
      });
      expect(badFeed.calendarFeed).toBeNull();
    });

    it("formats locations, Google Maps directions, time ranges, and fallback .ics blobs without leaking pay rates", () => {
      expect(formatUpcomingShiftLocation(SAMPLE_UPCOMING_CONFIRMED)).toBe(
        "10000 Research Blvd, Austin, TX",
      );
      // Avoid duplicating city/state when already inside address
      expect(formatUpcomingShiftLocation(SAMPLE_UPCOMING_ASSIGNED_NO_ICS)).toBe(
        "525 N Lamar Blvd, Austin, TX",
      );

      const dirUrl = buildUpcomingShiftDirectionsUrl(SAMPLE_UPCOMING_CONFIRMED);
      expect(dirUrl).toBe(
        `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
          "Total Wine Arboretum, 10000 Research Blvd, Austin, TX",
        )}`,
      );
      expect(
        buildUpcomingShiftDirectionsUrl({
          venueName: "",
          address: "",
          city: "",
          state: "",
        }),
      ).toBeNull();

      expect(formatUpcomingShiftTimeRange("11:30", "15:30")).toBe("11:30 AM – 3:30 PM");
      expect(formatUpcomingShiftTimeRange("14:00", "18:00")).toBe("2 PM – 6 PM");
      expect(formatUpcomingShiftTimeRange(null, null)).toBe("");

      // Fallback .ics blob generation via shiftCalendar.ts
      const calData = upcomingShiftToCalendarData(SAMPLE_UPCOMING_ASSIGNED_NO_ICS);
      const ics = buildShiftsIcs([calData]);
      expect(ics).toContain("BEGIN:VCALENDAR");
      expect(ics).toContain("BEGIN:VEVENT");
      expect(ics).toContain("SUMMARY:Ignite Shift — Whole Foods Lamar");
      expect(ics).toContain("URL:https://client.igniteproductions.co/checkin/LD-CURRENT");
      expect(ics).not.toMatch(/\$\d/);
    });

    it("renders MyShiftsCard Upcoming tab by default with Directions, .ics, Open shift, calendar feed, and zero pay rates", () => {
      const html = renderToStaticMarkup(
        <MyShiftsCard
          code="LD-CURRENT"
          token="session-tok-1"
          initialOpen
          initialHistory={SAMPLE_HISTORY}
        />,
      );

      // Segmented pill tabs with counts
      expect(html).toContain('data-testid="my-shifts-tab-upcoming"');
      expect(html).toContain('data-testid="my-shifts-tab-past"');
      expect(html).toMatch(/data-testid="my-shifts-tab-upcoming"[^>]*aria-selected="true"/);
      expect(html).toMatch(/data-testid="my-shifts-tab-past"[^>]*aria-selected="false"/);
      expect(html).toContain("Upcoming");
      expect(html).toContain("Past &amp; hours");

      // Upcoming shift cards: venues, status pills, Directions, Add to Calendar
      expect(html).toContain('data-testid="upcoming-shift-card"');
      expect(html).toContain("Total Wine Arboretum");
      expect(html).toContain("10000 Research Blvd, Austin, TX");
      expect(html).toContain("Confirmed");
      expect(html).toContain("Whole Foods Lamar");
      expect(html).toContain("Assigned");
      expect(html).toContain("11:30 AM – 3:30 PM");

      // Directions Google Maps link
      expect(html).toContain('data-testid="upcoming-shift-directions-btn"');
      expect(html).toContain("https://www.google.com/maps/search/?api=1&amp;query=");

      // Signed .ics download anchor for shift 1 AND fallback button for shift 2
      expect(html).toContain(SAMPLE_UPCOMING_CONFIRMED.icsDownloadUrl!);
      expect(html).toContain('<button type="button" data-testid="upcoming-shift-ics-btn"');

      // Open shift link appears ONLY for eventCode !== current check-in code
      expect(html).toContain('href="/checkin/TW201"');
      expect(html).not.toContain('href="/checkin/LD-CURRENT"');

      // Personal live BA calendar feed card with Apple, Google, Copy buttons
      expect(html).toContain('data-testid="ba-calendar-feed-card"');
      expect(html).toContain("Subscribe to my shifts calendar");
      expect(html).toContain('data-testid="ba-calendar-feed-apple"');
      expect(html).toContain(SAMPLE_CALENDAR_FEED.webcalUrl);
      expect(html).toContain('data-testid="ba-calendar-feed-google"');
      expect(html).toContain('data-testid="ba-calendar-feed-copy"');
      expect(html).toContain("Apple / iPhone");
      expect(html).toContain("Google Calendar");
      expect(html).toContain("Copy feed link");

      // Thumb-friendly >=44px touch targets & tabular numerals
      expect(html).toContain("min-height:44px");
      expect(html).toContain("tab-num");

      // Privacy invariant: strictly rate-free (no dollar signs or pay rates)
      expect(html).not.toMatch(/\$\d/);
      expect(html).not.toMatch(/\/hr\b/i);
    });

    it("defaults MyShiftsCard to Past & hours when upcomingShifts is empty and preserves Past view", () => {
      const pastOnlyHtml = renderToStaticMarkup(
        <MyShiftsCard
          code="LD-CURRENT"
          token="session-tok-1"
          initialOpen
          initialHistory={{
            shifts: SAMPLE_HISTORY.shifts,
            totalHours: 4,
            windowDays: 60,
            upcomingShifts: [],
            calendarFeed: null,
          }}
        />,
      );

      expect(pastOnlyHtml).toMatch(/data-testid="my-shifts-tab-past"[^>]*aria-selected="true"/);
      expect(pastOnlyHtml).toMatch(
        /data-testid="my-shifts-tab-upcoming"[^>]*aria-selected="false"/,
      );
      expect(pastOnlyHtml).toContain("4 hr");
      expect(pastOnlyHtml).toContain("1901 E 51st St, Austin, TX");
      expect(pastOnlyHtml).not.toContain('data-testid="ba-calendar-feed-card"');
      expect(pastOnlyHtml).not.toMatch(/\$\d/);

      // Source hygiene: zero raw Unicode UI chevrons & zero dollar signs
      const cardSrc = read("src/components/pages/checkin/MyShiftsCard.tsx");
      expect(cardSrc).not.toMatch(/[▴▾⬇↗⇄✎✓✕◉★◍]/u);
      expect(cardSrc).toContain("downloadShiftsIcs");
      expect(cardSrc).toContain("No clock punch · recap filed");
    });
  });

  describe("Feature #7B: Staff In-Place Photo Re-Bucketing (RecategorizeCustomRecapFileMutation + RecapCustomView)", () => {
    it("matches DeleteCustomRecapFileMutation selection set and RecategorizeCustomRecapFileInput contract", () => {
      const mutationSrc = read("src/api/mutations/RecategorizeCustomRecapFileMutation.ts");
      const generatedSrc = read(
        "src/api/mutations/__generated__/RecategorizeCustomRecapFileMutation.graphql.ts",
      );

      expect(mutationSrc).toContain("mutation RecategorizeCustomRecapFileMutation");
      expect(mutationSrc).toContain("$input: RecategorizeCustomRecapFileInput!");
      expect(mutationSrc).toContain("recategorizeCustomRecapFile(input: $input)");
      expect(mutationSrc).toContain("success");
      expect(mutationSrc).toContain("message");
      expect(mutationSrc).toContain("customRecapFiles");
      expect(mutationSrc).toContain("displayUrl");
      expect(mutationSrc).toContain("fileRecapCategory");
      expect(mutationSrc).toContain("fileType");
      expect(generatedSrc).toContain('"name": "recategorizeCustomRecapFile"');
    });

    it("collects deduplicated section options from template layout, tenant categories, and existing recap files", () => {
      const sections = buildRecategorizeSectionOptions({
        templateLayout: JSON.stringify({
          photoBuckets: [
            { name: "Sampling photos" },
            { name: "Table Set Up" },
            "Before & After Shelf / Stock",
          ],
        }),
        categoryOptions: [
          { id: "1", name: "Sampling photos" },
          { id: "2", name: "Product Spend" },
        ],
        existingFileCategoryNames: ["table set up", "Uncategorized", "Team Shot", null],
      });

      expect(sections).toEqual([
        "Sampling photos",
        "Table Set Up",
        "Before & After Shelf / Stock",
        "Product Spend",
        "Team Shot",
      ]);
    });

    it("wires staff-only Move section button, popover menu, and confirmation toast in RecapCustomView", () => {
      const src = read("src/recap/RecapCustomView.tsx");

      expect(src).toContain("RecategorizeCustomRecapFileMutation");
      expect(src).toContain("FolderInput");
      expect(src).toContain('aria-label="Move photo to another section"');
      expect(src).toContain('data-testid="recap-move-photo-btn"');
      expect(src).toContain('data-testid="recap-move-photo-menu"');
      expect(src).toContain("Moved photo to ${cleanedTarget}");
      expect(src).toContain("recategorizeCustomRecapFile");

      // Move section control is strictly staff-only (!isClient)
      const pinIdx = src.indexOf('data-testid="recap-photo-pin-btn"');
      const moveIdx = src.indexOf('data-testid="recap-move-photo-btn"');
      expect(pinIdx).toBeGreaterThan(0);
      expect(moveIdx).toBeGreaterThan(pinIdx);
      const betweenPinAndMove = src.slice(pinIdx, moveIdx);
      expect(betweenPinAndMove).toContain("!isClient && (");
    });
  });

  describe("Feature #6C: Direct Recap Photo Curation in RecapCustomView + Wave 12 Guardrails", () => {
    it("normalizes Relay global IDs and computes honest collage KPIs (omitting conversion on Event Activation)", () => {
      const relayId = btoa("CustomRecapFile:456");
      expect(normalizePhotoWallFileId(relayId)).toBe("456");
      expect(normalizePhotoWallFileId("custom:789")).toBe("789");
      expect(normalizePhotoWallFileId("123")).toBe("123");
      expect(normalizePhotoWallFileId("")).toBeNull();
      expect(normalizePhotoWallFileId(null)).toBeNull();

      // Retail Sampling includes Conversion
      expect(
        buildCustomRecapCollageKpis({
          sampled: 120,
          sold: 36,
          recapType: "retail",
          templateName: "Retail Sampling Recap",
        }),
      ).toEqual([
        { label: "Sampled", value: "120" },
        { label: "Sold", value: "36" },
        { label: "Conversion", value: "30.0%" },
      ]);

      // Event Activation MUST NOT fabricate a retail conversion rate
      expect(
        buildCustomRecapCollageKpis({
          sampled: 240,
          sold: 40,
          peopleEngaged: 350,
          recapType: "event",
          templateName: "Event Activation Recap",
        }),
      ).toEqual([
        { label: "Sampled", value: "240" },
        { label: "Sold", value: "40" },
        { label: "Engaged", value: "350" },
      ]);
    });

    it("wires Pin for Buyer Deck, 1-click Copy 2×2 Highlight Card, multi-select collage, and Share album composer while preserving every Wave 12 guardrail", () => {
      const src = read("src/recap/RecapCustomView.tsx");

      // Feature #6C wiring matches SparkRecapView grammar
      expect(src).toContain("PitchDeckMutationsTogglePinMutation");
      expect(src).toContain("CreatePhotoAlbumShareLinkMutation");
      expect(src).toContain('data-testid="recap-photo-pin-btn"');
      expect(src).toContain("<LikeBurst");
      expect(src).toContain('data-testid="recap-copy-highlight-collage-btn"');
      expect(src).toContain("Copy 2×2 Highlight Card");
      expect(src).toContain('data-testid="recap-select-photos-toggle"');
      expect(src).toContain('data-testid="recap-photo-select-btn"');
      expect(src).toContain('data-testid="recap-photo-curation-bar"');
      expect(src).toContain('data-testid="recap-selected-collage-btn"');
      expect(src).toContain('data-testid="recap-collage-aspect-toggle"');
      expect(src).toContain('data-testid="recap-share-album-btn"');
      expect(src).toContain('data-testid="share-album-composer"');
      expect(src).toContain("Create & copy link");
      expect(src).toContain("maxLength={140}");
      expect(src).toContain("maxLength={500}");
      expect(src).toContain('kind: "photo-collage"');
      expect(src).toContain("copyOrDownloadBrandedCard");
      expect(src).toContain("downloadBrandedCard");
      expect(src).toContain("photoAlbumPublicUrl");

      // Wave 12 invariants strictly preserved
      expect(src).not.toMatch(/[⬇↗⇄✎✓✕◉★◍]/u);
      expect(src).toContain("spark-title text-2xl sm:text-[1.85rem] font-semibold");
      expect(src).not.toContain("RecapReviewerSummary");
      const staffReviewIdx = src.indexOf('data-testid="recap-staff-review-toggle"');
      const docIdx = src.indexOf('<RecapDocument status={recap.approved ? "APPROVED" : "DRAFT"}>');
      expect(staffReviewIdx).toBeGreaterThan(0);
      expect(docIdx).toBeGreaterThan(staffReviewIdx);
      expect(src).toContain('className="text-xl font-bold tab-num"');
      expect(src).toContain('className="font-bold tab-num"');
      expect(src).toContain('className="checkbox checkbox-xs"');
      expect(src).toContain('accentColor: "var(--spark-orange)"');
    });
  });
});
