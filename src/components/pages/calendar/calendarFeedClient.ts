import { executeAuthenticatedGraphQL } from "@/api/relay/environment";

export interface CalendarFeedInfo {
  icsUrl: string;
  webcalUrl: string;
  googleCalendarUrl: string;
  scope: string;
  tokenVersion: number;
}

type CalendarFeedQueryPayload = {
  calendarFeedInfo?: CalendarFeedInfo | null;
};

type RotateCalendarFeedPayload = {
  rotateCalendarFeedToken?: CalendarFeedInfo | null;
};

type EventIcsUrlPayload = {
  eventIcsUrl?: string | null;
};

const CALENDAR_FEED_INFO_QUERY = `
  query CalendarFeedInfoQuery($tenantId: ID, $scope: String!) {
    calendarFeedInfo(tenantId: $tenantId, scope: $scope) {
      icsUrl
      webcalUrl
      googleCalendarUrl
      scope
      tokenVersion
    }
  }
`;

const ROTATE_CALENDAR_FEED_MUTATION = `
  mutation RotateCalendarFeedTokenMutation($tenantId: ID, $scope: String!) {
    rotateCalendarFeedToken(tenantId: $tenantId, scope: $scope) {
      icsUrl
      webcalUrl
      googleCalendarUrl
      scope
      tokenVersion
    }
  }
`;

const EVENT_ICS_URL_QUERY = `
  query EventIcsUrlQuery($eventId: ID!) {
    eventIcsUrl(eventId: $eventId)
  }
`;

export async function fetchCalendarFeedInfo(
  tenantId: string | null,
  scope = "tenant",
): Promise<CalendarFeedInfo> {
  const res = await executeAuthenticatedGraphQL<CalendarFeedQueryPayload>(
    CALENDAR_FEED_INFO_QUERY,
    { tenantId: tenantId || null, scope },
    { operationKind: "query", bypassCache: true },
  );
  if (res.errors?.length) {
    throw new Error(res.errors[0].message || "Couldn't load calendar feed link.");
  }
  const info = res.data?.calendarFeedInfo;
  if (!info?.icsUrl) {
    throw new Error("Calendar feed isn't available for this workspace yet.");
  }
  return info;
}

export async function rotateCalendarFeedToken(
  tenantId: string | null,
  scope = "tenant",
): Promise<CalendarFeedInfo> {
  const res = await executeAuthenticatedGraphQL<RotateCalendarFeedPayload>(
    ROTATE_CALENDAR_FEED_MUTATION,
    { tenantId: tenantId || null, scope },
    { operationKind: "mutation" },
  );
  if (res.errors?.length) {
    throw new Error(res.errors[0].message || "Couldn't reset calendar feed link.");
  }
  const info = res.data?.rotateCalendarFeedToken;
  if (!info?.icsUrl) {
    throw new Error("Couldn't reset calendar feed link.");
  }
  return info;
}

export async function fetchEventIcsUrl(eventId: string): Promise<string> {
  const res = await executeAuthenticatedGraphQL<EventIcsUrlPayload>(
    EVENT_ICS_URL_QUERY,
    { eventId },
    { operationKind: "query", bypassCache: true },
  );
  if (res.errors?.length) {
    throw new Error(res.errors[0].message || "Couldn't generate calendar file.");
  }
  const url = res.data?.eventIcsUrl?.trim();
  if (!url) {
    throw new Error("Calendar download isn't available for this event.");
  }
  return url;
}

/**
 * Trigger a browser download or open for a signed `.ics` URL.
 */
export function triggerCalendarIcsDownload(url: string, filename = "spark-event.ics"): void {
  const safeUrl = url.trim();
  if (!safeUrl || typeof document === "undefined") return;
  const link = document.createElement("a");
  link.href = safeUrl;
  link.download = filename;
  link.rel = "noopener noreferrer";
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}
