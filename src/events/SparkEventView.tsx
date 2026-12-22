/**
 * Spark v2 — Event detail view.
 *
 * Aligns with SparkRequestView's `.spark-scale` 2-column workspace:
 *   - SparkPageHeader masthead with back link, status/type/scope/scheduling
 *     chips, clickable StoreSheet trigger on the venue, .ics / Google Calendar
 *     export, and disciplined staff/client actions.
 *   - Left main column: cancellation banner, notes/brief, products & co-brands,
 *     roster, recaps, and staff-only GPS replay / attendance / mileage / activity.
 *   - Sticky 340px right rail: sentence-case 12px `<dl>` Account & venue
 *     properties, Contacts, and Event reference metadata.
 */

import RequestActivityTimeline from "@/requests/RequestActivityTimeline";
import { useViewOnly } from "@/hooks/useViewOnly";
import { clientSafeBaName } from "@/utils/clientSafeBaName";
import React, { lazy, Suspense, useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowUpRight,
  Calendar,
  CalendarCheck,
  CalendarPlus,
  Check,
  Clock,
  Download,
  ExternalLink,
  FileText,
  Globe,
  Image as ImageIcon,
  MapPin,
  Package,
  Pencil,
  Store,
  UserPlus,
  X,
} from "lucide-react";
import { subscribeRecapApprovalChanged } from "@/recap/recapApprovalSync";
import { displayBaCount } from "@/public/form/eventActivationSchedule";
import { useAdoptRecordTenant } from "@/hooks/useAdoptRecordTenant";
import { useLazyLoadQuery } from "react-relay/hooks";
import { Link, useLocation, useNavigate, useParams } from "react-router";
import Layout from "@/layout/Layout";
import AskAiButton from "@/components/ai/AskAiButton";
import SparkPageHeader from "@/shared/SparkPageHeader";
import SparkPrimaryButton from "@/shared/SparkPrimaryButton";
import SparkGhostButton, { SparkGhostLink } from "@/shared/SparkGhostButton";
import useSparkRole from "@/hooks/useSparkRole";
import { useAuthStore } from "@/store/authStore";
import { useAlertStore } from "@/store/alertStore";
import { useStoreSheetStore } from "@/store/storeSheetStore";
import { LAYER_PRIORITY, useDismissableLayer } from "@/hooks/useEscapeClose";
import {
  buildGoogleCalendarUrl,
  downloadShiftsIcs,
  type BookedShiftCalendarData,
} from "@/public/jobs/shiftCalendar";
import {
  ianaForVenueTz,
  pickHourMinute,
  pickYmd,
  venueLocalToUtcIso,
} from "@/utils/venueTimezone";

import { EventUuidQuery } from "@/api/queries/EventUuidQuery";
import type { EventUuidQuery as EventUuidQueryType } from "@api/queries/__generated__/EventUuidQuery.graphql";
import EventAttendanceTable from "@/requests/EventAttendanceTable";
import EventMileagePanel from "@/requests/EventMileagePanel";
import ChangeEventDateDialog from "@/events/ChangeEventDateDialog";
import { pickHeroImage } from "@/utils/recapFileUrl";
import { RecapPhotoImg } from "@/recap/RecapPhotoImg";

const ShiftReplayPanel = lazy(() => import("@/requests/ShiftReplayPanel"));
const InviteBAModal = lazy(() => import("@/requests/InviteBAModal"));
const CancelDemoDialog = lazy(() => import("@/requests/CancelDemoDialog"));

// Element id the header recap chip scrolls to when an event has >1 recap.
const RECAPS_SECTION_ID = "event-recaps";
const HAIRLINE = "1px solid var(--spark-hairline, var(--spark-border))";

type Event = NonNullable<EventUuidQueryType["response"]["event"]>;

const STATUS_CHIP: Record<string, string> = {
  pending: "chip chip-orange",
  queue: "chip chip-gold",
  approved: "chip chip-lime",
  scheduled: "chip chip-sky",
  done: "chip chip-lime",
  declined: "chip chip-muted",
  cancelled: "chip chip-muted",
  canceled: "chip chip-muted",
};

const KNOWN_ACRONYMS = new Set([
  "BP",
  "KSP",
  "LLC",
  "USA",
  "IGA",
  "HEB",
  "ABC",
  "THC",
  "CBD",
]);

const cleanVenueTitle = (raw: string | null | undefined): string => {
  const stripped = (raw ?? "")
    .trim()
    .replace(/\s*[·•-]\s*\d{4}-\d{2}-\d{2}(?:\s*\(\d+\/\d+\))?\s*$/, "")
    .trim();
  if (!stripped) return "";
  return stripped
    .split(/(\s+)/)
    .map((token) => {
      if (/^\s+$/.test(token)) return token;
      const core = token.replace(/^[^a-zA-Z0-9]+|[^a-zA-Z0-9]+$/g, "");
      if (core && KNOWN_ACRONYMS.has(core.toUpperCase())) {
        return token.replace(core, core.toUpperCase());
      }
      if (token === token.toLowerCase() && /[a-z]/.test(token)) {
        return token.replace(/[a-z]/, (c) => c.toUpperCase());
      }
      return token;
    })
    .join("");
};

const cleanDisplayNotes = (raw: string | null | undefined): string =>
  (raw ?? "")
    .replace(/(?:^|\n)\s*BA count:\s*\d+\s*(?=\n|$)/gi, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

const parseCalendarDate = (iso: string | null | undefined): Date | null => {
  if (!iso) return null;
  const m = iso.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) {
    return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12, 0, 0);
  }
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
};

const fmtDate = (raw: string | null | undefined) => {
  if (!raw) return "—";
  const d = parseCalendarDate(raw);
  if (!d) return raw;
  return d.toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
  });
};

const fmtTime = (raw: string | null | undefined) => {
  if (!raw) return "—";
  const m = raw.match(/(?:^|T)(\d{2}):(\d{2})/);
  if (m) {
    const h = parseInt(m[1], 10);
    if (Number.isFinite(h)) {
      const meridiem = h >= 12 ? "PM" : "AM";
      const h12 = h === 0 ? 12 : h > 12 ? h - 12 : h;
      return `${h12}:${m[2]} ${meridiem}`;
    }
  }
  try {
    return new Date(raw).toLocaleTimeString("en-US", {
      hour: "numeric",
      minute: "2-digit",
    });
  } catch {
    return raw;
  }
};

const initials = (label: string) => {
  const parts = label.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
};

// A recap can be a legacy `Recap` or a custom-template `CustomRecap`.
type RecapCard = {
  uuid: string;
  viewPath: string;
  name: string | null;
  approved: boolean;
  createdAt: string | null;
  baName: string | null;
  totalEngagements: number | null;
  productsSold: number | null;
  hero: string | null;
  fileCount: number;
};

type LegacyRecap = NonNullable<NonNullable<Event["recaps"]>[number]>;
type CustomRecap = NonNullable<NonNullable<Event["customRecaps"]>[number]>;

const baNameFrom = (
  user: { firstName?: string | null; lastName?: string | null } | null | undefined,
): string | null =>
  [user?.firstName, user?.lastName].filter(Boolean).join(" ") || null;

const normalizeLegacyRecap = (recap: LegacyRecap): RecapCard => ({
  uuid: String(recap.uuid),
  viewPath: `/recap/view/${recap.uuid}`,
  name: recap.name ?? null,
  approved: Boolean(recap.approved),
  createdAt: recap.createdAt ?? null,
  baName: baNameFrom(recap.ambassador?.user),
  totalEngagements: recap.totalEngagements ?? null,
  productsSold: recap.productsSold ?? null,
  hero: pickHeroImage(recap.recapFiles ?? []),
  fileCount: (recap.recapFiles ?? []).filter(
    (f) => f && (f.file?.toString() || "").length > 0,
  ).length,
});

const normalizeCustomRecap = (recap: CustomRecap): RecapCard => ({
  uuid: String(recap.uuid),
  viewPath: `/recap/view-custom/${recap.uuid}`,
  name: recap.name ?? null,
  approved: Boolean(recap.approved),
  createdAt: recap.createdAt ?? null,
  baName: baNameFrom(recap.ambassador?.user),
  totalEngagements: recap.totalEngagements ?? null,
  productsSold: recap.soldUnits ?? null,
  hero: recap.heroImageUrl ?? null,
  fileCount: recap.customRecapFilesCount ?? 0,
});

const Inner: React.FC<{
  uuid: string;
  backTo: string;
  backLabel?: string;
}> = ({ uuid, backTo, backLabel }) => {
  const role = useSparkRole();
  const viewOnly = useViewOnly();
  const { tenantSlug } = useAuthStore();
  const showAlert = useAlertStore((s) => s.showAlert);
  const navigate = useNavigate();
  const location = useLocation();
  const [refreshKey, setRefreshKey] = useState(0);
  const load = () => setRefreshKey((k) => k + 1);
  useEffect(
    () => subscribeRecapApprovalChanged(() => setRefreshKey((k) => k + 1)),
    [],
  );
  const data = useLazyLoadQuery<EventUuidQueryType>(
    EventUuidQuery,
    { uuid },
    {
      fetchPolicy: refreshKey > 0 ? "network-only" : "store-and-network",
      fetchKey: refreshKey,
    },
  );
  const event = data.event as Event | null;
  // Deep link opened under another client → switch to the event's own.
  useAdoptRecordTenant(data.event?.tenant, "event");
  const [showAssign, setShowAssign] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [changeDateOpen, setChangeDateOpen] = useState(false);
  const [calendarMenuOpen, setCalendarMenuOpen] = useState(false);
  const calendarMenuRef = useRef<HTMLDivElement | null>(null);

  useDismissableLayer(
    calendarMenuOpen,
    () => setCalendarMenuOpen(false),
    calendarMenuRef,
    { priority: LAYER_PRIORITY.MENU },
  );

  if (!event) {
    return (
      <div
        className="spark-card p-10 text-center max-w-3xl"
        style={{ color: "var(--spark-text-meta)" }}
      >
        Event not found.
      </div>
    );
  }

  const req = event.request;
  const slug = (event.status?.name ?? req?.status?.name ?? "").toLowerCase();
  const reqSlug = (req?.status?.slug ?? req?.status?.name ?? "").toLowerCase();
  const chipClass = STATUS_CHIP[slug] ?? "chip chip-muted";
  const statusLabel = event.status?.name ?? req?.status?.name ?? "Event";
  const venue =
    cleanVenueTitle(
      req?.retailer?.name ||
        event.retailer?.name ||
        req?.retailerName ||
        req?.name ||
        event.name,
    ) || "—";
  const displayTitle =
    cleanVenueTitle(event.name || req?.name) || venue || "Untitled event";
  const distributor =
    req?.distributor?.name?.trim() ||
    event.distributor?.name?.trim() ||
    req?.distributorName?.trim() ||
    null;
  const products = req?.products ?? [];
  const coBrands = req?.coBrands ?? [];
  const requestUuid = req?.uuid;
  const requestName = cleanVenueTitle(req?.name) || null;
  const eventTypeName =
    event.eventType?.name ?? req?.requestType?.name ?? "—";
  const scope = event.isNational ? "National" : "Local";
  const rawNotes = event.notes?.trim() || req?.notes?.trim() || "";
  const baCount = displayBaCount(req?.baCount, rawNotes);
  const notesText = cleanDisplayNotes(rawNotes);
  const hasNotes = Boolean(notesText);
  const market = req?.market?.trim() || null;
  const storeNumber = req?.storeNumber?.trim() || null;
  const billingEntityName = req?.billingEntity?.name?.trim() || null;
  const schedulingStatus = req?.schedulingStatus ?? null;
  const tz = event.timezone ?? req?.timezone ?? null;
  const rmmUser = event.rmmAsigned ?? req?.rmmAsigned ?? null;
  const rmmName = rmmUser
    ? [rmmUser.firstName, rmmUser.lastName].filter(Boolean).join(" ").trim()
    : "";
  const rmmEmail = req?.rmmAsigned?.email?.trim() || null;
  const requestorName =
    req?.client?.name?.trim() ||
    req?.clientName?.trim() ||
    [req?.createdBy?.firstName, req?.createdBy?.lastName]
      .filter(Boolean)
      .join(" ")
      .trim() ||
    req?.requestorEmail?.trim() ||
    req?.clientEmail?.trim() ||
    "—";
  const requestorEmail =
    req?.requestorEmail?.trim() ||
    req?.clientEmail?.trim() ||
    req?.client?.email?.trim() ||
    req?.createdBy?.email?.trim() ||
    null;
  const approvedByName = req?.approvedBy
    ? [req.approvedBy.firstName, req.approvedBy.lastName]
        .filter(Boolean)
        .join(" ")
        .trim() ||
      req.approvedBy.email?.trim() ||
      null
    : null;
  const approvedByEmail = req?.approvedBy?.email?.trim() || null;

  const norm = (s: string | null | undefined) => (s ?? "").trim().toLowerCase();
  const samePerson = (
    nameA: string | null | undefined,
    emailA: string | null | undefined,
    nameB: string | null | undefined,
    emailB: string | null | undefined,
  ): boolean => {
    if (emailA && emailB && norm(emailA) === norm(emailB)) return true;
    if (
      nameA &&
      nameB &&
      nameA !== "—" &&
      nameB !== "—" &&
      norm(nameA) === norm(nameB)
    ) {
      return true;
    }
    return false;
  };
  const rmmSameAsRequestor = samePerson(
    requestorName,
    requestorEmail,
    rmmName,
    rmmEmail,
  );
  const approverSameAsRequestor = samePerson(
    requestorName,
    requestorEmail,
    approvedByName,
    approvedByEmail,
  );
  const approverSameAsRmm =
    !rmmSameAsRequestor &&
    samePerson(rmmName, rmmEmail, approvedByName, approvedByEmail);

  const firstStoreManager = (req?.storeManagers ?? [])[0] ?? null;
  const storeManagerName =
    req?.storeManagerName?.trim() || firstStoreManager?.name?.trim() || null;
  const storeManagerPhone =
    req?.storeManagerPhone?.trim() ||
    firstStoreManager?.phone?.trim() ||
    req?.retailerStoreContact?.trim() ||
    req?.retailer?.storeContact?.trim() ||
    null;
  const hasStoreManager = Boolean(storeManagerName || storeManagerPhone);
  const distributorEmail =
    req?.distributor?.email?.trim() || req?.distributorEmail?.trim() || null;
  const addressText = (
    event.address ??
    req?.address ??
    req?.retailerAddress ??
    ""
  ).trim();
  const stateCode =
    event.retailer?.location?.state?.code ??
    req?.retailer?.location?.state?.code ??
    null;
  const primaryDateIso =
    event.startTime ?? req?.startTime ?? event.date ?? req?.date ?? null;
  const primaryDateLabel = fmtDate(primaryDateIso);
  const startRaw = event.startTime ?? req?.startTime ?? null;
  const endRaw = event.endTime ?? req?.endTime ?? null;
  const timeRangeLabel =
    startRaw && endRaw
      ? `${fmtTime(startRaw)} – ${fmtTime(endRaw)}`
      : startRaw
        ? fmtTime(startRaw)
        : null;

  const ambassadors = event.ambassadors ?? [];
  const confirmedCount = ambassadors.filter((a) => a.isApproved).length;
  const recaps: RecapCard[] = [
    ...(event.recaps ?? [])
      .filter((r): r is NonNullable<typeof r> => Boolean(r))
      .map((r) => normalizeLegacyRecap(r)),
    ...(event.customRecaps ?? [])
      .filter((r): r is NonNullable<typeof r> => Boolean(r))
      .map((r) => normalizeCustomRecap(r)),
  ];

  const isCancelledOrDeclined =
    ["cancelled", "canceled", "declined", "suspended"].includes(slug) ||
    ["cancelled", "canceled", "declined", "suspended"].includes(reqSlug);
  const hasApprovedRecap = recaps.some((r) => r.approved);
  const cancelTargetId = req?.id || req?.uuid || event.uuid;
  const canCancelEvent =
    !viewOnly &&
    Boolean(cancelTargetId) &&
    !isCancelledOrDeclined &&
    !hasApprovedRecap;
  const canChangeDate =
    role.isClient &&
    !viewOnly &&
    !isCancelledOrDeclined &&
    recaps.length === 0;
  const brandName =
    billingEntityName ||
    (tenantSlug ? cleanVenueTitle(tenantSlug.replace(/-/g, " ")) : null);

  const mapsHref = addressText
    ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(addressText)}`
    : null;
  const headerMeta = [
    primaryDateLabel !== "—" ? primaryDateLabel : null,
    timeRangeLabel,
    market,
    addressText && norm(addressText) !== norm(market ?? "") ? addressText : null,
  ]
    .filter(Boolean)
    .join(" · ");

  const openVenueStoreSheet = () => {
    const storeName = venue !== "—" ? venue : displayTitle;
    if (!storeName) return;
    useStoreSheetStore.getState().openStoreSheet({
      requestId: req?.id ?? undefined,
      storeName,
      address: addressText || undefined,
      state: stateCode ?? undefined,
      fallbackTitle: storeName,
    });
  };

  // Build RFC 5545 / Google Calendar payload using venue-local timezone.
  const calendarShiftData: BookedShiftCalendarData | null = (() => {
    const ymd = pickYmd(event.date ?? startRaw ?? req?.date);
    if (!ymd) return null;
    const iana = ianaForVenueTz(tz);
    const startHm = startRaw ? pickHourMinute(startRaw) : "12:00";
    const endHm = endRaw ? pickHourMinute(endRaw) : null;
    const startsAt = venueLocalToUtcIso(ymd, startHm, iana);
    const endsAt = endHm ? venueLocalToUtcIso(ymd, endHm, iana) : undefined;
    return {
      id: String(event.uuid || event.id),
      title: `${brandName ? `${brandName} · ` : ""}${displayTitle}`,
      brandLabel: brandName ?? undefined,
      typeLabel: eventTypeName !== "—" ? eventTypeName : undefined,
      venue: venue !== "—" ? venue : displayTitle,
      address: addressText || undefined,
      startsAt,
      endsAt,
      timezone: iana ?? tz?.name ?? undefined,
      brief: notesText || undefined,
    };
  })();

  const propertyRows: {
    key: string;
    label: string;
    value: React.ReactNode;
  }[] = [];
  if (primaryDateLabel !== "—") {
    propertyRows.push({
      key: "date",
      label: "Date",
      value: <span className="tab-num font-medium">{primaryDateLabel}</span>,
    });
  }
  if (timeRangeLabel) {
    propertyRows.push({
      key: "time",
      label: "Time",
      value: (
        <span className="tab-num font-medium">
          {timeRangeLabel}
          {tz?.code ? ` ${tz.code}` : ""}
        </span>
      ),
    });
  }
  if (market) {
    propertyRows.push({ key: "market", label: "Market", value: market });
  }
  if (venue !== "—") {
    propertyRows.push({
      key: "retailer",
      label: "Venue",
      value: (
        <button
          type="button"
          onClick={openVenueStoreSheet}
          className="inline-flex items-center gap-1 font-medium underline underline-offset-2 text-left cursor-pointer bg-transparent border-0 p-0"
          style={{ color: "var(--spark-text)" }}
        >
          <span>{venue}</span>
          <Store size={11.5} strokeWidth={1.85} aria-hidden="true" />
        </button>
      ),
    });
  }
  if (addressText) {
    propertyRows.push({
      key: "address",
      label: "Address",
      value: (
        <span className="break-words">
          {addressText}
          {mapsHref ? (
            <>
              {" "}
              <a
                href={mapsHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-0.5 text-xs underline underline-offset-2"
                style={{ color: "var(--spark-text-secondary)" }}
              >
                <span>Maps</span>
                <ExternalLink size={11} strokeWidth={1.85} aria-hidden="true" />
              </a>
            </>
          ) : null}
        </span>
      ),
    });
  }
  if (storeNumber) {
    propertyRows.push({
      key: "store",
      label: "Store #",
      value: <span className="tab-num">{storeNumber}</span>,
    });
  }
  if (distributor) {
    propertyRows.push({
      key: "distributor",
      label: "Distributor",
      value: distributor,
    });
  }
  if (billingEntityName) {
    propertyRows.push({
      key: "billing",
      label: "Billing entity",
      value: billingEntityName,
    });
  }
  if (tz?.name) {
    propertyRows.push({
      key: "tz",
      label: "Timezone",
      value: `${tz.name}${tz.code ? ` · ${tz.code}` : ""}`,
    });
  }
  if (baCount) {
    propertyRows.push({
      key: "ba",
      label: "BA count",
      value: <span className="tab-num">{baCount}</span>,
    });
  }
  if (
    req?.isNonActiveProductRequired !== null &&
    req?.isNonActiveProductRequired !== undefined
  ) {
    propertyRows.push({
      key: "nonactive",
      label: "Non-active SKU",
      value: req.isNonActiveProductRequired ? "Required" : "No",
    });
  }
  if (req?.casesToBeShipped?.trim()) {
    propertyRows.push({
      key: "cases",
      label: "Cases to ship",
      value: <span className="tab-num">{req.casesToBeShipped.trim()}</span>,
    });
  }
  if (req?.accountSpendAmount?.trim()) {
    propertyRows.push({
      key: "spend",
      label: "Account spend",
      value: <span className="tab-num">{req.accountSpendAmount.trim()}</span>,
    });
  }
  if (req?.loadInTime?.trim()) {
    propertyRows.push({
      key: "loadin",
      label: "Load-in",
      value: req.loadInTime.trim(),
    });
  }
  if (req?.onsitePoc?.trim()) {
    propertyRows.push({
      key: "poc",
      label: "Onsite POC",
      value: req.onsitePoc.trim(),
    });
  }
  if (requestUuid) {
    propertyRows.push({
      key: "request",
      label: "Request",
      value: (
        <Link
          to={`/request/view/${requestUuid}`}
          className="inline-flex items-center gap-1 font-medium underline underline-offset-2"
          style={{ color: "var(--spark-text)" }}
        >
          <span className="truncate">{requestName ?? "View request"}</span>
          <ArrowUpRight size={12} strokeWidth={1.85} aria-hidden="true" />
        </Link>
      ),
    });
  }
  if (req?.createdAt) {
    propertyRows.push({
      key: "submitted",
      label: "Submitted",
      value: (
        <span className="tab-num">
          {fmtDate(req.createdAt)} · {fmtTime(req.createdAt)}
        </span>
      ),
    });
  }

  const contactLines: {
    key: string;
    role: string;
    name: string;
    detail: string | null;
  }[] = [];
  if ((requestorName && requestorName !== "—") || requestorEmail) {
    const roles = [
      "Requestor",
      rmmSameAsRequestor ? "Assigned RMM" : null,
      approverSameAsRequestor ? "Auto-approved" : null,
    ].filter((r): r is string => Boolean(r));
    contactLines.push({
      key: "requestor",
      role: roles.join(" · "),
      name: requestorName !== "—" ? requestorName : (requestorEmail ?? "—"),
      detail:
        requestorEmail && requestorEmail !== requestorName
          ? requestorEmail
          : null,
    });
  }
  if (!rmmSameAsRequestor && (rmmName || rmmEmail)) {
    contactLines.push({
      key: "rmm",
      role: approverSameAsRmm ? "Assigned RMM · Approved" : "Assigned RMM",
      name: rmmName || rmmEmail || "—",
      detail: rmmEmail && rmmEmail !== rmmName ? rmmEmail : null,
    });
  }
  if (approvedByName && !approverSameAsRequestor && !approverSameAsRmm) {
    contactLines.push({
      key: "approver",
      role: "Approved by",
      name: approvedByName,
      detail:
        approvedByEmail && approvedByEmail !== approvedByName
          ? approvedByEmail
          : null,
    });
  }
  if (hasStoreManager) {
    contactLines.push({
      key: "store-manager",
      role: "Store manager",
      name: storeManagerName || storeManagerPhone || "Store manager",
      detail:
        storeManagerPhone && storeManagerPhone !== storeManagerName
          ? storeManagerPhone
          : null,
    });
  }
  if (distributorEmail) {
    contactLines.push({
      key: "distributor-contact",
      role: "Distributor",
      name: distributorEmail,
      detail: null,
    });
  }

  const filedElsewhere = event.request?.recapsFiledCount ?? 0;
  const siblingEventUuid = event.request?.recapEventUuid ?? null;
  const recapLivesOnSibling =
    filedElsewhere > 0 &&
    Boolean(siblingEventUuid) &&
    siblingEventUuid !== event.uuid;

  const recapReturnState = {
    from: `${location.pathname}${location.search}`,
    fromLabel: "Event",
  };

  const onRecapChip = () => {
    if (recaps.length === 1) {
      navigate(recaps[0].viewPath, { state: recapReturnState });
      return;
    }
    document
      .getElementById(RECAPS_SECTION_ID)
      ?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const hasBriefSection = Boolean(
    hasNotes ||
      req?.eventAssetsNeeded?.trim() ||
      req?.additionalTeamDetails?.trim(),
  );

  return (
    <div className="spark-page spark-fade-in spark-scale w-full max-w-[1440px] space-y-5">
      {/* Studio masthead */}
      <div className="pb-4 space-y-2.5" style={{ borderBottom: HAIRLINE }}>
        <div className="flex items-center gap-2 flex-wrap">
          <SparkGhostLink to={backTo} className="!py-1 !px-2 !text-xs">
            <ArrowLeft size={13} strokeWidth={1.85} aria-hidden="true" />
            <span>{backLabel || "Back"}</span>
          </SparkGhostLink>
          <span className={chipClass}>{statusLabel}</span>
          {eventTypeName !== "—" ? (
            <span className="chip chip-muted">{eventTypeName}</span>
          ) : null}
          <span className="chip chip-muted inline-flex items-center gap-1">
            {scope === "National" ? (
              <Globe size={11.5} strokeWidth={1.85} aria-hidden="true" />
            ) : (
              <MapPin size={11.5} strokeWidth={1.85} aria-hidden="true" />
            )}
            <span>{scope}</span>
          </span>
          {schedulingStatus === "already_scheduled" ? (
            <span className="chip chip-lime inline-flex items-center gap-1">
              <CalendarCheck size={11.5} strokeWidth={1.9} aria-hidden="true" />
              <span>Scheduled with account</span>
            </span>
          ) : schedulingStatus === "needs_scheduling" ? (
            <span className="chip chip-gold inline-flex items-center gap-1">
              <Clock size={11.5} strokeWidth={1.9} aria-hidden="true" />
              <span>Needs scheduling</span>
            </span>
          ) : null}
          {recaps.length > 0 ? (
            <button
              type="button"
              onClick={onRecapChip}
              className="chip chip-lime inline-flex items-center gap-1 cursor-pointer border-0"
              title={
                recaps.length === 1
                  ? "View recap"
                  : `View ${recaps.length} recaps`
              }
            >
              <FileText size={11.5} strokeWidth={1.9} aria-hidden="true" />
              <span className="tab-num">
                {recaps.length} {recaps.length === 1 ? "recap" : "recaps"}
              </span>
            </button>
          ) : null}
          {recaps.length === 0 && recapLivesOnSibling && siblingEventUuid ? (
            <button
              type="button"
              onClick={() =>
                navigate(`/event/view/${siblingEventUuid}`, {
                  state: { from: location.pathname },
                })
              }
              className="chip chip-lime inline-flex items-center gap-1 cursor-pointer border-0"
              title="Recap filed on a linked shift for this request"
            >
              <FileText size={11.5} strokeWidth={1.9} aria-hidden="true" />
              <span className="tab-num">
                {filedElsewhere} {filedElsewhere === 1 ? "recap" : "recaps"} on
                linked shift
              </span>
            </button>
          ) : null}
        </div>

        <SparkPageHeader
          title={
            <button
              type="button"
              onClick={openVenueStoreSheet}
              className="inline-flex items-center gap-2 text-left bg-transparent border-0 p-0 cursor-pointer hover:underline underline-offset-4"
              style={{ color: "var(--spark-text)" }}
              title="Open store profile drawer"
            >
              <span>{displayTitle}</span>
            </button>
          }
          support={headerMeta || undefined}
          action={
            <div className="flex flex-wrap items-center gap-2">
              {role.isAdmin && event.tenantId ? (
                <AskAiButton
                  tenantId={String(event.tenantId)}
                  scope="event"
                  eventId={String(event.id)}
                  subjectLabel={event.name ?? undefined}
                />
              ) : null}

              {calendarShiftData ? (
                <div ref={calendarMenuRef} className="relative">
                  <SparkGhostButton
                    onClick={() => setCalendarMenuOpen((v) => !v)}
                    aria-haspopup="menu"
                    aria-expanded={calendarMenuOpen}
                    className="!py-2 !px-3 !text-xs"
                  >
                    <CalendarPlus
                      size={13.5}
                      strokeWidth={1.85}
                      aria-hidden="true"
                    />
                    <span>Calendar</span>
                  </SparkGhostButton>
                  {calendarMenuOpen ? (
                    <div
                      role="menu"
                      aria-label="Add event to calendar"
                      className="absolute right-0 top-full mt-1.5 w-48 rounded-xl p-1.5 z-30 flex flex-col gap-0.5"
                      style={{
                        background: "var(--spark-surface)",
                        border: "1px solid var(--spark-border)",
                        boxShadow:
                          "var(--spark-elev-2, 0 12px 28px rgba(0,0,0,0.16))",
                      }}
                    >
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setCalendarMenuOpen(false);
                          downloadShiftsIcs([calendarShiftData]);
                          showAlert(
                            "Calendar invite (.ics) downloaded.",
                            "success",
                          );
                        }}
                        className="flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-left spark-row-hover cursor-pointer bg-transparent border-0"
                        style={{ color: "var(--spark-text)" }}
                      >
                        <Download
                          size={13}
                          strokeWidth={1.8}
                          aria-hidden="true"
                        />
                        <span>Download .ics</span>
                      </button>
                      <a
                        role="menuitem"
                        href={buildGoogleCalendarUrl(calendarShiftData)}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => setCalendarMenuOpen(false)}
                        className="flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium no-underline spark-row-hover"
                        style={{ color: "var(--spark-text)" }}
                      >
                        <Calendar
                          size={13}
                          strokeWidth={1.8}
                          aria-hidden="true"
                        />
                        <span>Google Calendar</span>
                        <ExternalLink
                          size={11}
                          strokeWidth={1.8}
                          className="ml-auto opacity-70"
                          aria-hidden="true"
                        />
                      </a>
                    </div>
                  ) : null}
                </div>
              ) : null}

              {venue !== "—" ? (
                <SparkGhostButton
                  onClick={openVenueStoreSheet}
                  className="!py-2 !px-3 !text-xs"
                >
                  <Store size={13.5} strokeWidth={1.85} aria-hidden="true" />
                  <span>Store details</span>
                </SparkGhostButton>
              ) : null}

              {role.isAdmin ? (
                <>
                  <SparkPrimaryButton
                    onClick={() => setShowAssign(true)}
                    className="!py-2 !px-3.5 !text-xs"
                  >
                    <UserPlus
                      size={13.5}
                      strokeWidth={2}
                      aria-hidden="true"
                    />
                    <span>Assign BA</span>
                  </SparkPrimaryButton>
                  <SparkGhostLink
                    to={`/event/edit/${event.uuid}`}
                    className="!py-2 !px-3 !text-xs"
                  >
                    <Pencil size={13} strokeWidth={1.85} aria-hidden="true" />
                    <span>Edit</span>
                  </SparkGhostLink>
                </>
              ) : null}

              {canChangeDate ? (
                <SparkGhostButton
                  onClick={() => setChangeDateOpen(true)}
                  className="!py-2 !px-3 !text-xs"
                >
                  <Calendar size={13} strokeWidth={1.85} aria-hidden="true" />
                  <span>Change date</span>
                </SparkGhostButton>
              ) : null}

              {canCancelEvent ? (
                <SparkGhostButton
                  onClick={() => setCancelOpen(true)}
                  className="!py-2 !px-3 !text-xs"
                  style={{
                    color: "var(--spark-orange)",
                    borderColor: "rgba(239,90,42,0.4)",
                  }}
                >
                  <X size={13.5} strokeWidth={2} aria-hidden="true" />
                  <span>Cancel event</span>
                </SparkGhostButton>
              ) : null}
            </div>
          }
        />
      </div>

      {/* 2-Column Workspace */}
      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_340px] gap-6 items-start">
        {/* Left Main Column */}
        <div className="min-w-0 space-y-5">
          {/* Cancellation / decline reason banner */}
          {isCancelledOrDeclined && req?.declineReason ? (
            <div
              className="spark-card p-4 space-y-1.5"
              style={{
                borderColor: "rgba(239,90,42,0.4)",
                background: "rgba(239,90,42,0.06)",
              }}
            >
              <p
                className="text-xs font-semibold m-0"
                style={{ color: "var(--spark-orange)" }}
              >
                Cancellation / decline reason
              </p>
              <p
                className="text-sm italic m-0"
                style={{ color: "var(--spark-text)", lineHeight: 1.55 }}
              >
                “{req.declineReason}”
              </p>
            </div>
          ) : null}

          {/* Notes & activation brief */}
          {hasBriefSection ? (
            <section
              className="spark-card p-5 space-y-4"
              aria-label="Event notes"
            >
              <h2
                className="text-sm font-semibold m-0"
                style={{ color: "var(--spark-text)" }}
              >
                Notes
              </h2>
              {hasNotes ? (
                <p
                  className="text-sm leading-relaxed whitespace-pre-wrap m-0"
                  style={{ color: "var(--spark-text)" }}
                >
                  {notesText}
                </p>
              ) : null}
              {req?.eventAssetsNeeded?.trim() ? (
                <div className="pt-3" style={{ borderTop: HAIRLINE }}>
                  <p
                    className="text-xs font-medium m-0 mb-1"
                    style={{ color: "var(--spark-text-meta)" }}
                  >
                    Assets needed
                  </p>
                  <p
                    className="text-sm whitespace-pre-wrap m-0"
                    style={{ color: "var(--spark-text)" }}
                  >
                    {req.eventAssetsNeeded.trim()}
                  </p>
                </div>
              ) : null}
              {req?.additionalTeamDetails?.trim() ? (
                <div className="pt-3" style={{ borderTop: HAIRLINE }}>
                  <p
                    className="text-xs font-medium m-0 mb-1"
                    style={{ color: "var(--spark-text-meta)" }}
                  >
                    Additional team details
                  </p>
                  <p
                    className="text-sm whitespace-pre-wrap m-0"
                    style={{ color: "var(--spark-text)" }}
                  >
                    {req.additionalTeamDetails.trim()}
                  </p>
                </div>
              ) : null}
            </section>
          ) : null}

          {/* Products & multi-brand co-activations */}
          {products.length > 0 || coBrands.length > 0 ? (
            <section
              className="spark-card p-5 space-y-4"
              aria-label="Products"
            >
              {products.length > 0 ? (
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h2
                      className="text-sm font-semibold m-0"
                      style={{ color: "var(--spark-text)" }}
                    >
                      Products
                    </h2>
                    <span
                      className="text-xs tab-num"
                      style={{ color: "var(--spark-text-meta)" }}
                    >
                      {products.length}{" "}
                      {products.length === 1 ? "SKU" : "SKUs"}
                    </span>
                  </div>
                  <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {products.map((p) =>
                      p ? (
                        <div
                          key={p.id}
                          className="flex items-center gap-3 rounded-xl p-3"
                          style={{
                            background: "var(--spark-surface-2)",
                            border: "1px solid var(--spark-border)",
                          }}
                        >
                          {p.image ? (
                            <img
                              src={p.image}
                              alt={p.name ?? ""}
                              loading="lazy"
                              decoding="async"
                              className="w-11 h-11 rounded-lg object-cover shrink-0"
                            />
                          ) : (
                            <div
                              className="w-11 h-11 rounded-lg grid place-items-center shrink-0"
                              style={{
                                background: "rgba(var(--spark-ink-rgb),0.04)",
                                color: "var(--spark-text-meta)",
                              }}
                            >
                              <Package
                                size={18}
                                strokeWidth={1.65}
                                aria-hidden="true"
                              />
                            </div>
                          )}
                          <div className="flex-1 min-w-0">
                            <p
                              className="text-sm font-semibold truncate m-0"
                              style={{ color: "var(--spark-text)" }}
                            >
                              {p.name}
                            </p>
                            {p.productType?.name ? (
                              <p
                                className="text-xs truncate m-0 mt-0.5"
                                style={{ color: "var(--spark-text-meta)" }}
                              >
                                {p.productType.name}
                              </p>
                            ) : null}
                          </div>
                        </div>
                      ) : null,
                    )}
                  </div>
                </div>
              ) : null}

              {coBrands.length > 0 ? (
                <div
                  className={
                    products.length > 0 ? "pt-4 space-y-2.5" : "space-y-2.5"
                  }
                  style={products.length > 0 ? { borderTop: HAIRLINE } : undefined}
                >
                  <h3
                    className="text-sm font-semibold m-0"
                    style={{ color: "var(--spark-text)" }}
                  >
                    Multi-brand activation (+{coBrands.length})
                  </h3>
                  <div className="space-y-2">
                    {coBrands.map((cb) => (
                      <div
                        key={cb.tenantPk}
                        className="rounded-xl px-3.5 py-2.5"
                        style={{
                          background: "var(--spark-surface-2)",
                          border: "1px solid var(--spark-border)",
                        }}
                      >
                        <p
                          className="text-sm font-semibold m-0"
                          style={{ color: "var(--spark-text)" }}
                        >
                          {cb.tenantName}
                        </p>
                        {cb.products.length > 0 ? (
                          <p
                            className="text-xs mt-1 m-0"
                            style={{ color: "var(--spark-text-secondary)" }}
                          >
                            {cb.products.map((p) => p.name).join(", ")}
                          </p>
                        ) : null}
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}
            </section>
          ) : null}

          {/* Roster */}
          <section className="spark-card p-5 space-y-3" aria-label="Roster">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div className="flex items-center gap-2">
                <h2
                  className="text-sm font-semibold m-0"
                  style={{ color: "var(--spark-text)" }}
                >
                  Roster
                </h2>
                <span
                  className="text-xs tab-num"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  {ambassadors.length}
                </span>
              </div>
              {ambassadors.length > 0 ? (
                <span
                  className="text-xs tab-num"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  {confirmedCount} confirmed ·{" "}
                  {ambassadors.length - confirmedCount} invited
                </span>
              ) : role.isAdmin ? (
                <SparkGhostButton
                  onClick={() => setShowAssign(true)}
                  className="!py-1 !px-2.5 !text-xs"
                >
                  <UserPlus size={12.5} strokeWidth={1.9} aria-hidden="true" />
                  <span>Assign BA</span>
                </SparkGhostButton>
              ) : null}
            </div>

            {ambassadors.length === 0 ? (
              <p
                className="text-sm m-0"
                style={{ color: "var(--spark-text-meta)" }}
              >
                No brand ambassadors assigned yet.
              </p>
            ) : (
              <div className="grid sm:grid-cols-2 gap-3">
                {ambassadors.map((a) => (
                  <div
                    key={a.uuid}
                    className="flex items-center gap-3 rounded-xl p-3"
                    style={{
                      background: "var(--spark-surface-2)",
                      border: "1px solid var(--spark-border)",
                    }}
                  >
                    <div
                      aria-hidden="true"
                      className="w-9 h-9 rounded-full grid place-items-center text-xs font-semibold shrink-0"
                      style={{
                        background: a.isApproved
                          ? "var(--spark-ok-bg)"
                          : "rgba(var(--spark-ink-rgb),0.06)",
                        color: a.isApproved
                          ? "var(--spark-ok-ink)"
                          : "var(--spark-text-secondary)",
                      }}
                    >
                      {initials(
                        role.isClient
                          ? clientSafeBaName(a.name) || "Ambassador"
                          : a.name || a.email,
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p
                        className="text-sm font-semibold truncate m-0"
                        style={{ color: "var(--spark-text)" }}
                      >
                        {role.isClient
                          ? clientSafeBaName(a.name) || "Ambassador"
                          : a.name || a.email || "Unnamed BA"}
                      </p>
                      {role.isAdmin && a.email ? (
                        <p
                          className="text-xs truncate m-0 mt-0.5"
                          style={{ color: "var(--spark-text-meta)" }}
                        >
                          {a.email}
                        </p>
                      ) : null}
                    </div>
                    <span
                      className={`${
                        a.isApproved ? "chip chip-lime" : "chip chip-muted"
                      } inline-flex items-center gap-1`}
                    >
                      {a.isApproved ? (
                        <>
                          <Check size={11.5} strokeWidth={2.2} aria-hidden="true" />
                          <span>Confirmed</span>
                        </>
                      ) : (
                        <>
                          <Clock size={11.5} strokeWidth={1.9} aria-hidden="true" />
                          <span>Invited</span>
                        </>
                      )}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Recaps */}
          <section
            id={RECAPS_SECTION_ID}
            className="spark-card p-5 space-y-4"
            aria-label="Recaps"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h2
                  className="text-sm font-semibold m-0"
                  style={{ color: "var(--spark-text)" }}
                >
                  Recaps
                </h2>
                <span
                  className="text-xs tab-num"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  {recaps.length}
                </span>
              </div>
              {recaps.length === 0 && recapLivesOnSibling && siblingEventUuid ? (
                <SparkGhostButton
                  onClick={() =>
                    navigate(`/event/view/${siblingEventUuid}`, {
                      state: { from: location.pathname },
                    })
                  }
                  className="!py-1 !px-2.5 !text-xs"
                >
                  <span>
                    {filedElsewhere}{" "}
                    {filedElsewhere === 1 ? "recap" : "recaps"} on linked shift
                  </span>
                  <ArrowUpRight size={12} strokeWidth={1.85} aria-hidden="true" />
                </SparkGhostButton>
              ) : recaps.length === 0 && requestUuid ? (
                <SparkGhostButton
                  onClick={() =>
                    navigate(`/request/view/${requestUuid}`, {
                      state: { from: location.pathname },
                    })
                  }
                  className="!py-1 !px-2.5 !text-xs"
                >
                  <span>Open request field reports</span>
                  <ArrowUpRight size={12} strokeWidth={1.85} aria-hidden="true" />
                </SparkGhostButton>
              ) : null}
            </div>

            {recaps.length === 0 ? (
              <p
                className="text-sm m-0"
                style={{ color: "var(--spark-text-meta)" }}
              >
                No recap filed on this event yet.
              </p>
            ) : (
              <div className="grid sm:grid-cols-2 gap-4">
                {recaps.map((recap) => {
                  const { hero, baName, fileCount } = recap;
                  return (
                    <button
                      key={recap.uuid}
                      type="button"
                      onClick={() =>
                        navigate(recap.viewPath, { state: recapReturnState })
                      }
                      className="text-left rounded-xl border border-spark-border bg-spark-surface-2 hover:border-[rgba(var(--spark-ink-rgb),0.26)] transition overflow-hidden cursor-pointer p-0"
                    >
                      <div className="h-32 relative overflow-hidden bg-spark-surface">
                        {hero ? (
                          <RecapPhotoImg
                            displayUrl={hero}
                            rawUrl={hero}
                            width={400}
                            alt={recap.name ?? displayTitle}
                            className="absolute inset-0 w-full h-full"
                          />
                        ) : (
                          <div className="absolute inset-0 grid place-items-center">
                            <span
                              className="text-xs font-medium inline-flex items-center gap-1.5"
                              style={{ color: "var(--spark-text-meta)" }}
                            >
                              <ImageIcon
                                size={14}
                                strokeWidth={1.7}
                                aria-hidden="true"
                              />
                              <span>No photo</span>
                            </span>
                          </div>
                        )}
                      </div>
                      <div className="p-4 space-y-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <p
                              className="font-semibold text-sm truncate m-0"
                              style={{ color: "var(--spark-text)" }}
                              title={recap.name ?? displayTitle}
                            >
                              {cleanVenueTitle(recap.name) || displayTitle}
                            </p>
                            <p
                              className="text-xs mt-0.5 truncate m-0"
                              style={{ color: "var(--spark-text-meta)" }}
                            >
                              {baName
                                ? `${role.isClient ? clientSafeBaName(baName) : baName} · `
                                : ""}
                              {fmtDate(recap.createdAt ?? primaryDateIso)}
                            </p>
                          </div>
                          <span
                            className={`chip text-xs shrink-0 ${
                              recap.approved ? "chip-lime" : "chip-orange"
                            }`}
                          >
                            {recap.approved ? "Approved" : "Needs review"}
                          </span>
                        </div>
                        <div
                          className="pt-2.5 flex items-center justify-between gap-3 text-xs"
                          style={{ borderTop: HAIRLINE }}
                        >
                          <div className="flex items-center gap-4">
                            <div>
                              <span
                                className="tab-num font-semibold text-sm"
                                style={{ color: "var(--spark-ok-ink)" }}
                              >
                                {recap.totalEngagements != null
                                  ? recap.totalEngagements.toLocaleString()
                                  : "—"}
                              </span>{" "}
                              <span style={{ color: "var(--spark-text-meta)" }}>
                                engaged
                              </span>
                            </div>
                            <div>
                              <span
                                className="tab-num font-semibold text-sm"
                                style={{ color: "var(--spark-text)" }}
                              >
                                {recap.productsSold != null
                                  ? recap.productsSold.toLocaleString()
                                  : "—"}
                              </span>{" "}
                              <span style={{ color: "var(--spark-text-meta)" }}>
                                sold
                              </span>
                            </div>
                          </div>
                          {fileCount > 0 ? (
                            <span
                              className="inline-flex items-center gap-1 tab-num text-xs"
                              style={{ color: "var(--spark-text-meta)" }}
                            >
                              <ImageIcon
                                size={12}
                                strokeWidth={1.8}
                                aria-hidden="true"
                              />
                              <span>
                                {fileCount} {fileCount === 1 ? "file" : "files"}
                              </span>
                            </span>
                          ) : null}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          {/* GPS trail, punches, mileage & activity: Ignite staff only. */}
          {role.isClient ? null : (
            <>
              <Suspense fallback={null}>
                <ShiftReplayPanel eventUuid={String(event.uuid)} />
              </Suspense>
              <EventAttendanceTable eventUuid={String(event.uuid)} />
            </>
          )}
          {role.isAdmin ? (
            <EventMileagePanel eventUuid={String(event.uuid)} />
          ) : null}
          {role.isAdmin && requestUuid ? (
            <RequestActivityTimeline requestUuid={String(requestUuid)} />
          ) : null}
        </div>

        {/* Sticky Right Rail (340px) */}
        <aside
          className="min-w-0 space-y-4 xl:sticky xl:top-4"
          aria-label="Event properties and context"
        >
          {/* Account & venue properties */}
          {propertyRows.length > 0 ? (
            <section
              className="spark-card p-4 space-y-2"
              aria-label="Account & venue"
            >
              <h2
                className="text-sm font-semibold m-0"
                style={{ color: "var(--spark-text)" }}
              >
                Account &amp; venue
              </h2>
              <dl className="m-0 text-xs" style={{ borderTop: HAIRLINE }}>
                {propertyRows.map((row) => (
                  <div
                    key={row.key}
                    className="grid grid-cols-[100px_minmax(0,1fr)] gap-2.5 py-2 items-start"
                    style={{ borderBottom: HAIRLINE }}
                  >
                    <dt
                      className="font-medium"
                      style={{ color: "var(--spark-text-meta)" }}
                    >
                      {row.label}
                    </dt>
                    <dd
                      className="min-w-0 m-0"
                      style={{ color: "var(--spark-text)" }}
                    >
                      {row.value}
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          ) : null}

          {/* Contacts */}
          {contactLines.length > 0 ? (
            <section className="spark-card p-4 space-y-2" aria-label="Contacts">
              <h2
                className="text-sm font-semibold m-0"
                style={{ color: "var(--spark-text)" }}
              >
                Contacts
              </h2>
              <ul
                className="m-0 p-0 list-none divide-y"
                style={{
                  borderTop: HAIRLINE,
                  borderColor: "var(--spark-hairline, var(--spark-border))",
                }}
              >
                {contactLines.map((line) => (
                  <li key={line.key} className="py-2 last:pb-0 space-y-0.5">
                    <p
                      className="text-xs font-medium m-0"
                      style={{ color: "var(--spark-text-meta)" }}
                    >
                      {line.role}
                    </p>
                    <p
                      className="text-sm font-medium m-0 truncate"
                      style={{ color: "var(--spark-text)" }}
                    >
                      {line.name}
                    </p>
                    {line.detail ? (
                      <p
                        className="text-xs m-0 truncate"
                        style={{ color: "var(--spark-text-secondary)" }}
                      >
                        {line.detail}
                      </p>
                    ) : null}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {/* Reference / Audit */}
          <section
            className="spark-card p-4 space-y-2"
            aria-label="Event reference"
          >
            <h2
              className="text-sm font-semibold m-0"
              style={{ color: "var(--spark-text)" }}
            >
              Reference
            </h2>
            <dl className="m-0 text-xs" style={{ borderTop: HAIRLINE }}>
              <div
                className="grid grid-cols-[100px_minmax(0,1fr)] gap-2.5 py-2 items-start"
                style={{ borderBottom: HAIRLINE }}
              >
                <dt
                  className="font-medium"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  Event ID
                </dt>
                <dd
                  className="min-w-0 m-0 mono text-xs break-all"
                  style={{ color: "var(--spark-text-secondary)" }}
                >
                  {event.uuid}
                </dd>
              </div>
              {event.coordinates && event.coordinates.length === 2 ? (
                <div className="grid grid-cols-[100px_minmax(0,1fr)] gap-2.5 pt-2 items-start">
                  <dt
                    className="font-medium"
                    style={{ color: "var(--spark-text-meta)" }}
                  >
                    Coordinates
                  </dt>
                  <dd className="min-w-0 m-0">
                    <a
                      href={`https://www.google.com/maps?q=${event.coordinates[0]},${event.coordinates[1]}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 mono text-xs underline underline-offset-2 tab-num"
                      style={{ color: "var(--spark-text-secondary)" }}
                    >
                      <span>
                        {event.coordinates[0].toFixed(4)},{" "}
                        {event.coordinates[1].toFixed(4)}
                      </span>
                      <ExternalLink
                        size={11}
                        strokeWidth={1.85}
                        aria-hidden="true"
                      />
                    </a>
                  </dd>
                </div>
              ) : null}
            </dl>
          </section>
        </aside>
      </div>

      {/* Assign-BA modal */}
      {showAssign ? (
        <Suspense fallback={null}>
          <InviteBAModal
            eventId={String(event.id)}
            eventDate={event.date ?? event.startTime ?? null}
            eventAddress={event.address ?? null}
            onClose={() => setShowAssign(false)}
            onInvited={() => {
              setShowAssign(false);
              load();
            }}
          />
        </Suspense>
      ) : null}

      {/* Change date modal (brand users) */}
      {canChangeDate ? (
        <ChangeEventDateDialog
          open={changeDateOpen}
          onClose={() => setChangeDateOpen(false)}
          eventUuid={String(event.uuid)}
          startTime={startRaw}
          endTime={endRaw}
          date={event.date ?? req?.date ?? null}
          storeName={displayTitle}
          timezoneLabel={tz?.name ?? null}
          onChanged={() => load()}
        />
      ) : null}

      {/* Cancel event modal */}
      {cancelOpen ? (
        <Suspense fallback={null}>
          <CancelDemoDialog
            open={cancelOpen}
            onClose={() => setCancelOpen(false)}
            requestId={cancelTargetId ? String(cancelTargetId) : null}
            storeName={displayTitle}
            dateLabel={primaryDateLabel !== "—" ? primaryDateLabel : null}
            brandName={brandName}
            onSent={() => load()}
          />
        </Suspense>
      ) : null}
    </div>
  );
};

export default function SparkEventView() {
  const { uuid } = useParams<{ uuid: string }>();
  const location = useLocation();
  const navState = location.state as {
    from?: string;
    fromLabel?: string;
  } | null;
  const backTo = navState?.from ?? "/requests/list";
  const backLabel =
    typeof navState?.fromLabel === "string"
      ? navState.fromLabel.replace(/^←\s*/, "").trim()
      : undefined;

  if (!uuid) {
    return (
      <Layout>
        <div
          className="spark-card p-10 text-center max-w-3xl"
          style={{ color: "var(--spark-text-meta)" }}
        >
          Event not found.
        </div>
      </Layout>
    );
  }

  return (
    <Layout>
      <Suspense
        fallback={
          <div
            className="text-xs py-12"
            style={{ color: "var(--spark-text-meta)" }}
          >
            Loading event…
          </div>
        }
      >
        <Inner uuid={uuid} backTo={backTo} backLabel={backLabel} />
      </Suspense>
    </Layout>
  );
}
