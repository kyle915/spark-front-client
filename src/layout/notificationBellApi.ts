import { storeHref } from "@/lib/storeProfile";

/**
 * Lightweight GraphQL, routing, and localStorage helpers shared by
 * `NotificationBell` (always mounted in the topbar) and its lazy-loaded
 * `NotificationBellPopover`.
 */

export interface NotificationFeedItem {
  uuid: string;
  title: string;
  body: string;
  kind: string;
  dataJson?: string | null;
  createdAt: string;
  read: boolean;
}

export async function postNotificationGql<T>(
  query: string,
  variables: Record<string, unknown> = {},
): Promise<T> {
  const res = await fetch(import.meta.env.VITE_GRAPHQL_ENDPOINT, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `JWT ${localStorage.getItem("@token") ?? ""}`,
    },
    body: JSON.stringify({ query, variables }),
  });
  const json = await res.json();
  if (json.errors?.length) {
    throw new Error(
      json.errors.map((e: { message: string }) => e.message).join("; "),
    );
  }
  return json.data as T;
}

function seenAnnouncementsKey(tenantId: string | null | undefined): string {
  return `spark.announcements.seen:${tenantId || "global"}`;
}

export function readSeenAnnouncementsTimestamp(
  tenantId: string | null | undefined,
): string | null {
  try {
    return localStorage.getItem(seenAnnouncementsKey(tenantId));
  } catch {
    return null;
  }
}

export function writeSeenAnnouncementsTimestamp(
  tenantId: string | null | undefined,
): void {
  try {
    localStorage.setItem(
      seenAnnouncementsKey(tenantId),
      new Date().toISOString(),
    );
  } catch {
    /* ignore storage errors */
  }
}

export function parseNotificationData(
  dataJson: string | null | undefined,
): Record<string, unknown> {
  if (!dataJson || typeof dataJson !== "string") return {};
  const trimmed = dataJson.trim();
  if (!trimmed) return {};
  try {
    const parsed: unknown = JSON.parse(trimmed);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
    return {};
  } catch {
    return {};
  }
}

function isSafeInternalHref(raw: unknown): raw is string {
  if (typeof raw !== "string") return false;
  const trimmed = raw.trim();
  return trimmed.startsWith("/") && !trimmed.startsWith("//");
}

function pickString(
  data: Record<string, unknown>,
  ...keys: string[]
): string | null {
  for (const key of keys) {
    const val = data[key];
    if (typeof val === "string" && val.trim()) {
      return val.trim();
    }
    if (typeof val === "number" && Number.isFinite(val)) {
      return String(val);
    }
  }
  return null;
}

const ACTION_NEEDED_KINDS = new Set([
  "brand_kit_proposal",
  "brand_kit_faq_draft",
  "buyer_inquiry",
  "pos_alias_review",
  "staffing_request",
  "shift_extension",
  "shift_extension_requested",
  "noshow_cascade",
  "recap_ready_for_review",
  "approval_needed",
  "action_needed",
  "invoice_overdue",
  "compliance_expiring",
]);

/**
 * Returns true when a notification represents an item that expects user review
 * or follow-up action (used by the "Action needed" triage tab).
 */
export function isActionNeededNotification(
  item: Pick<NotificationFeedItem, "kind">,
): boolean {
  const kind = (item.kind ?? "").trim().toLowerCase();
  if (!kind) return false;
  if (ACTION_NEEDED_KINDS.has(kind)) return true;
  return (
    kind.includes("action_needed") ||
    kind.includes("approval_needed") ||
    kind.includes("extension_request") ||
    kind.includes("noshow")
  );
}

/**
 * Maps a notification's `dataJson` payload and `kind` to a safe in-app route
 * for 1-click deep-link navigation from the Notification Bell drawer.
 */
export function resolveNotificationHref(
  item: Pick<NotificationFeedItem, "kind" | "dataJson">,
  options: { isAdmin?: boolean } = {},
): string | null {
  const isAdmin = Boolean(options.isAdmin);
  const kind = (item.kind ?? "").trim().toLowerCase();
  const data = parseNotificationData(item.dataJson);

  // 1. Explicit internal url / path / route in dataJson
  for (const key of ["url", "path", "route"] as const) {
    if (isSafeInternalHref(data[key])) {
      return data[key].trim();
    }
  }

  // 2. Entity-specific identifiers in dataJson
  const storeKey = pickString(data, "storeKey", "store_key");
  if (storeKey) {
    return storeHref(storeKey) ?? `/store/${encodeURIComponent(storeKey)}`;
  }

  const recapUuid = pickString(data, "recapUuid", "recap_uuid");
  if (recapUuid) {
    const recapKind = (
      pickString(data, "recapKind", "recap_kind") ?? ""
    ).toLowerCase();
    return recapKind === "legacy"
      ? `/recap/view/${encodeURIComponent(recapUuid)}`
      : `/recap/view-custom/${encodeURIComponent(recapUuid)}`;
  }

  const eventUuid = pickString(data, "eventUuid", "event_uuid");
  if (eventUuid) {
    return `/event/view/${encodeURIComponent(eventUuid)}`;
  }

  const requestUuid = pickString(data, "requestUuid", "request_uuid");
  if (requestUuid) {
    return `/request/view/${encodeURIComponent(requestUuid)}`;
  }

  const proposalUuid = pickString(data, "proposalUuid", "proposal_uuid");
  if (proposalUuid) {
    return `/brand-kit?proposal=${encodeURIComponent(proposalUuid)}`;
  }

  const deckUuid = pickString(data, "deckUuid", "deck_uuid");
  if (deckUuid) {
    if (kind === "buyer_deck_opened" || kind === "buyer_inquiry") {
      return `/buyer-report?deck=${encodeURIComponent(deckUuid)}`;
    }
    return `/reports?deck=${encodeURIComponent(deckUuid)}`;
  }

  const screen = (pickString(data, "screen") ?? "")
    .replace(/^\/+/, "")
    .toLowerCase();

  const campaignSlug = pickString(data, "campaignSlug", "campaign_slug");
  if (campaignSlug) {
    if (isAdmin && screen === "receipts") {
      return `/receipts?campaign=${encodeURIComponent(campaignSlug)}`;
    }
    return `/reports/rebates?campaign=${encodeURIComponent(campaignSlug)}`;
  }

  // 3. Screen key fallback in dataJson
  if (screen) {
    switch (screen) {
      case "reports":
      case "program-reports":
        return "/reports";
      case "buyer-report":
      case "pitch-decks":
        return "/buyer-report";
      case "brand-kit":
      case "brand_kit":
        return "/brand-kit";
      case "client-dashboard":
      case "dashboard":
      case "home":
        return isAdmin ? "/" : "/client-dashboard";
      case "tracker":
      case "requests":
      case "master-tracker":
        return "/requests/list";
      case "recaps":
        return "/recaps/list";
      case "approvals":
        return isAdmin ? "/approvals" : "/my-approvals";
      case "calendar":
      case "schedule":
        return "/calendar";
      case "upcoming":
        return "/upcoming";
      case "today":
        return "/today";
      case "live-board":
      case "live":
        return isAdmin ? "/live-board" : "/today";
      case "account-map":
      case "map":
        return "/account-map";
      case "inbox":
      case "activity":
        return "/inbox";
      case "shelf-voice":
        return "/shelf-voice";
      case "retailer-pos":
      case "pos":
        return "/retailer-pos";
      case "roi-pacing":
        return "/roi-pacing";
      case "demo-costs":
        return "/demo-costs";
      case "billing":
      case "invoices":
        return "/billing";
      case "receipts":
        return isAdmin ? "/receipts" : "/reports/rebates";
      case "rebates":
        return "/reports/rebates";
      case "sample-stock":
        return "/sample-stock";
      case "inventory":
        return isAdmin ? "/inventory" : "/sample-stock";
      case "walkups":
        return isAdmin ? "/walkups" : "/recaps/list";
      case "people":
      case "compliance":
        return isAdmin ? "/people/compliance" : "/settings";
      case "settings":
        return "/settings";
      case "announcements":
        return isAdmin ? "/announcements" : "/inbox";
      case "field-marketing":
        return "/field-marketing";
      case "photos":
      case "photo-wall":
        return "/photos";
      case "weekly-summaries":
        return isAdmin ? "/weekly-summaries" : "/reports";
      case "ai-connector":
        return "/ai-connector";
      case "setup-guide":
        return "/setup-guide";
      case "staffing":
      case "staffing-board":
        return isAdmin ? "/schedule" : "/calendar";
      case "timesheet":
        return isAdmin ? "/timesheet" : "/recaps/list";
      case "payroll":
        return isAdmin ? "/payroll" : "/billing";
      case "chat":
        return isAdmin ? "/chat" : "/inbox";
      case "portfolio":
        return "/portfolio";
      default:
        break;
    }
  }

  // 4. Notification kind fallback
  switch (kind) {
    case "recap_deck_ready":
      return "/reports";
    case "buyer_inquiry":
    case "buyer_deck_opened":
      return "/buyer-report";
    case "brand_kit_proposal":
    case "brand_kit_proposal_reviewed":
    case "brand_kit_faq_draft":
      return "/brand-kit";
    case "pos_alias_review":
      return "/retailer-pos";
    case "staffing_request":
    case "staffing_request_update":
      return isAdmin ? "/schedule" : "/requests/list";
    case "shift_extension":
    case "shift_extension_requested":
    case "shift_status":
    case "noshow_cascade":
      return isAdmin ? "/live-board" : "/today";
    case "recap_approved":
    case "recap_submitted":
    case "recap_ready_for_review":
      return "/recaps/list";
    case "request_approved":
    case "request_submitted":
    case "request_updated":
      return "/requests/list";
    case "invoice_ready":
    case "invoice_overdue":
      return "/billing";
    case "rebate_submitted":
    case "rebate_validated":
    case "rebate_paid":
      return isAdmin ? "/receipts" : "/reports/rebates";
    default:
      return null;
  }
}
