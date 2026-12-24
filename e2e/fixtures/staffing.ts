import type { Page } from "@playwright/test";
import { seedSparkSession, TENANT_A } from "./mockGraphql";
import { installSprintR2Mocks, R2_REQUEST_DETAIL } from "./sprintR2Mocks";

/**
 * One shift with a server that remembers who is booked on it. Everybody here
 * is made up. Like the real server it writes one person's id in several ways,
 * and leaves whoever is on the shift out of its suggestions.
 */
export const REQUEST_PAGE = `/request/view/${R2_REQUEST_DETAIL.uuid}`;
export const SHIFT = "RXZlbnQ6MTAxMQ==";

export const PEOPLE = [
  { pk: "201", name: "Maya Lin", miles: 2.4, rating: 5, address: "Austin, TX 78704" },
  { pk: "202", name: "Devon Carter", miles: 3.1, rating: 5, address: "Austin, TX 78745" },
  { pk: "203", name: "Sofia Patel", miles: 4.8, rating: 4, address: "Round Rock, TX 78664" },
  { pk: "204", name: "Theo Marchetti", miles: 6.2, rating: 4, address: "Austin, TX 78758" },
  { pk: "205", name: "Priya Anand", miles: 9.7, rating: 4, address: "Cedar Park, TX 78613" },
  { pk: "206", name: "Alexandria Montgomery-Whitfield", miles: 14.3, rating: 3, address: "Georgetown, TX 78626" },
] as const;

/** Works elsewhere at the same time, and says so when asked to assign. */
export const BUSY = { pk: "202", name: "Devon Carter", with: "Overlap: Corner Market (Juniper Tonic) 12:00 PM–4:00 PM" };
/** Works elsewhere that day, but not at the same time. */
const SAME_DAY = "204";

type IdForm = "plain" | "global";
type Vars = { input?: Record<string, unknown> } & Record<string, unknown>;
const relayId = (type: string, pk: string) => Buffer.from(`${type}:${pk}`).toString("base64");
const pkOf = (id: unknown) => {
  const raw = String(id);
  return /^\d+$/.test(raw) ? raw : Buffer.from(raw, "base64").toString().split(":")[1];
};

export async function openStaffing(
  page: Page,
  url: string,
  opts: {
    /** How the suggestion lists and the booked-that-day list write an id. */
    ids?: IdForm;
    onShift?: string[];
    /** On the roster without a booking: an offer nobody answered. */
    offered?: string[];
    /** More best matches than the six people here, named Match 1, Match 2 and on. */
    moreMatches?: number;
    /** Why the server will not book somebody. */
    refused?: Record<string, string>;
    /** Requests that fail until they are taken out. */
    failing?: string[];
    width?: number;
    /** Answers for what the page itself asks, given who is booked by then. */
    also?: Record<string, (booked: Set<string>) => unknown>;
  } = {},
) {
  const booked = new Set(opts.onShift ?? ["203"]);
  const offered = () => (opts.offered ?? []).filter((pk) => !booked.has(pk));
  const failing = new Set(opts.failing ?? []);
  /** Requests that get no answer until they are let go. */
  const paused = new Map<string, Promise<void>>();
  /** The server finds no such shift. */
  const lost = { shift: false };
  const calls: { op: string; vars: Vars }[] = [];
  const idAs = (type: string, pk: string) => (opts.ids === "global" ? relayId(type, pk) : pk);
  const free = () => PEOPLE.filter((p) => !booked.has(p.pk) && !offered().includes(p.pk));

  const answers: Record<string, (vars: Vars) => unknown> = {
    EventStaffingQuery: () => ({
      eventStaffing: lost.shift
        ? null
        : {
            eventId: "ev-1011",
            assigned: booked.size + offered().length,
            confirmed: booked.size,
            needed: null,
            fillRate: null,
            suggestions: free().map((p) => ({
              id: idAs("Ambassador", p.pk),
              uuid: `ba-${p.pk}`,
              name: p.name,
              rating: p.rating,
              distanceMiles: p.miles,
              isAvailable: Number(p.pk) % 2 === 1,
              alreadyInvited: false,
              alreadyAssigned: false,
              email: null,
              phone: null,
            })),
          },
    }),
    SmartBaMatchesQuery: () => ({
      smartBaMatches: [
        ...free(),
        ...Array.from({ length: opts.moreMatches ?? 0 }, (_, i) => ({
          pk: String(900 + i), name: `Match ${i + 1}`, miles: 20 + i,
        })),
      ].map((p, i) => ({
        baId: idAs("Ambassador", p.pk),
        baUuid: `ba-${p.pk}`,
        name: p.name,
        score: 94 - i * 7,
        unitsPerHour: 11.5,
        reliabilityRate: 0.96,
        brandCertified: i % 2 === 0,
        brandGigs: 6 - i,
        distanceMiles: p.miles,
        isAvailable: true,
        isFavorited: i === 0,
        holdsBrandKit: i % 3 === 0,
        heldKitLabel: "Demo kit",
        email: null,
        phone: null,
        hasTimeConflict: p.pk === BUSY.pk,
        hasTravelWarning: false,
        travelBufferMinutes: null,
        conflictSummary: p.pk === BUSY.pk ? BUSY.with : null,
        isComplianceReady: p.pk !== "206",
        readinessMissing: p.pk === "206" ? ["Missing ICA", "No Wingspan"] : [],
        reasons: [`${p.miles} mi away`, `${6 - i} gigs for this brand`, "96% reliable"],
        summaryReason: `${6 - i} demos for this brand · close to the store`,
      })),
    }),
    StaffingSuggestionsQuery: () => ({ staffingSuggestions: [] }),
    // Offers count too, and this shift itself unless the site leaves it out.
    AmbassadorsBookedOnDateQuery: ({ exceptEventId }) => ({
      ambassadorsBookedOnDate: [
        ...new Set([BUSY.pk, SAME_DAY, ...(exceptEventId === SHIFT ? [] : [...booked, ...offered()])]),
      ].map((pk) => idAs("Ambassador", pk)),
    }),
    AmbassadorsListQuery: () => ({
      ambassadors: {
        totalCount: PEOPLE.length,
        pageInfo: { hasNextPage: false, hasPreviousPage: false, startCursor: null, endCursor: null },
        edges: PEOPLE.map((p) => ({ cursor: p.pk, node: person(p) })),
      },
    }),
    AmbassadorEventsForEventQuery: () => ({
      ambassadorEvents: {
        edges: PEOPLE.filter((p) => booked.has(p.pk) || offered().includes(p.pk)).map((p) => ({
          node: {
            id: relayId("AmbassadorEventType", p.pk),
            uuid: `ae-${p.pk}`,
            isApproved: booked.has(p.pk),
            confirmationRequestedAt: null,
            confirmedAt: null,
            createdAt: "2026-12-01T12:00:00Z",
            ambassador: person(p),
          },
        })),
      },
    }),
    InviteAmbassadorToShiftMutation: ({ input = {} }) => {
      const pk = pkOf(input.ambassadorId);
      const refuse = (message: string) => ({
        inviteAmbassadorToShift: { success: false, message, ambassadorEventUuid: null },
      });
      if (!input.approved) return refuse("Offers can no longer be sent. Assign them instead.");
      if (opts.refused?.[pk]) return refuse(opts.refused[pk]);
      if (pk === BUSY.pk && !input.forceOverlap) {
        return refuse(`Double-booking conflict: ${BUSY.with}. Pass forceOverlap to assign anyway.`);
      }
      booked.add(pk);
      return {
        inviteAmbassadorToShift: { success: true, message: "Assigned.", ambassadorEventUuid: `ae-${pk}` },
      };
    },
    // What the panel used to send. The server refuses it now.
    BulkInviteAmbassadorsToShiftMutation: () => ({
      bulkInviteAmbassadorsToShift: {
        success: false,
        message: "Offers can no longer be sent. Assign them instead.",
        invited: 0,
        skipped: 0,
      },
    }),
  };

  await page.setViewportSize({ width: opts.width ?? 1440, height: opts.width === 390 ? 844 : 900 });
  await seedSparkSession(page, { appearance: "light", authenticated: true, persona: "admin-multi" });
  await installSprintR2Mocks(page, { persona: "admin-multi" });
  const texts = new Map<string, string>();
  await page.route(/graphql/, async (route) => {
    const body = (route.request().postDataJSON() ?? {}) as {
      query?: string;
      operationName?: string;
      variables?: Vars;
      extensions?: { persistedQuery?: { sha256Hash?: string } };
    };
    const hash = body.extensions?.persistedQuery?.sha256Hash ?? "";
    if (body.query && hash) texts.set(hash, body.query);
    const text = body.query ?? texts.get(hash) ?? "";
    const op = body.operationName || (/(?:query|mutation)\s+(\w+)/.exec(text)?.[1] ?? "");
    const vars = body.variables ?? {};
    calls.push({ op, vars });
    await paused.get(op);
    if (failing.has(op)) {
      return route.fulfill({ json: { data: null, errors: [{ message: "Something went wrong" }] } });
    }
    if (opts.also?.[op]) return route.fulfill({ json: { data: opts.also[op](booked) } });
    return answers[op] ? route.fulfill({ json: { data: answers[op](vars) } }) : route.fallback();
  });
  await page.goto(url, { waitUntil: "domcontentloaded" });
  return {
    booked,
    failing,
    lost,
    /** Holds back the answers to one request. Call what it returns to let them go. */
    pause: (op: string) => {
      let go = () => {};
      paused.set(op, new Promise<void>((resolve) => (go = resolve)));
      return () => {
        paused.delete(op);
        go();
      };
    },
    asked: (op: string) => calls.filter((c) => c.op === op),
    /** What was sent to book people, in order. */
    sent: () =>
      calls
        .filter((c) => /^(BulkInvite|InviteAmbassadorsToShift|InviteAmbassadorToShift)/.test(c.op))
        .map((c) => ({ ...c.vars.input, ambassadorId: pkOf(c.vars.input?.ambassadorId) })),
  };
}

function person(p: { pk: string; name: string; rating: number; address: string }) {
  const [firstName, ...rest] = p.name.split(" ");
  return {
    id: relayId("AmbassadorType", p.pk),
    uuid: `ba-${p.pk}`,
    rating: p.rating,
    address: p.address,
    isActive: true,
    isFavorited: false,
    college: null,
    inCollege: false,
    headshotUrl: null,
    user: {
      id: relayId("SparkUserType", p.pk),
      firstName,
      lastName: rest.join(" "),
      email: `${firstName.toLowerCase()}@talent.example`,
    },
  };
}

/** The same shift, today, the way the staffing board and the dashboard read it. */
/** The first part of a long list, with nobody from PEOPLE in it. */
export const firstOfMany = (loaded: number, total: number) => ({
  ambassadors: {
    totalCount: total,
    pageInfo: { hasNextPage: true, hasPreviousPage: false, startCursor: "a", endCursor: "b" },
    edges: Array.from({ length: loaded }, (_, i) => ({
      cursor: String(i),
      node: person({ pk: String(3000 + i), name: `Person ${i + 1}`, rating: 4, address: "Dallas, TX 75201" }),
    })),
  },
});

export const shiftToday = () => {
  const date = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Los_Angeles",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  const shift = {
    eventUuid: "ev-1011",
    eventName: "Corner Market demo",
    brandName: TENANT_A.name,
    date,
    startTime: `${date}T19:00:00Z`,
    endTime: `${date}T23:00:00Z`,
    startLocal: "11:00",
    endLocal: "15:00",
    address: "1 Main St, Austin, TX",
    store: "Corner Market",
    requestUuid: null,
  };
  const on = (booked: Set<string>) => PEOPLE.filter((p) => booked.has(p.pk));
  return {
    StaffingBoardQuery: (booked: Set<string>) => ({
      staffingBoard: [
        {
          ...shift,
          eventId: SHIFT,
          tenantId: TENANT_A.id,
          isStaffed: booked.size > 0,
          assigned: on(booked).map((p) => ({
            ambassadorUuid: `ba-${p.pk}`,
            ambassadorId: relayId("AmbassadorType", p.pk),
            name: p.name,
            isApproved: true,
            brandCertified: true,
            certStatus: null,
          })),
        },
      ],
    }),
    LiveShiftBoardQuery: (booked: Set<string>) => ({
      liveShiftBoard: [
        {
          ...shift,
          localDate: date,
          lastClockInTapAt: null,
          lat: null,
          lng: null,
          locationSource: null,
          checkinCode: null,
          onClock: 0,
          noShows: 0,
          pendingApproval: 0,
          geofenceMismatchMiles: null,
          assigned: on(booked).map((p) => ({
            ambassadorUuid: `ba-${p.pk}`,
            name: p.name,
            status: "scheduled",
            pendingApproval: false,
            isComplianceReady: true,
            readinessMissing: [],
          })),
        },
      ],
    }),
    DashboardEventPeekQuery: (booked: Set<string>) => ({
      event: {
        ...shift,
        id: SHIFT,
        uuid: shift.eventUuid,
        name: shift.eventName,
        ambassadors: on(booked).map((p) => ({ uuid: `ae-${p.pk}`, name: p.name, isApproved: true })),
      },
    }),
  };
};
