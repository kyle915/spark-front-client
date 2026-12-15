import React, { useMemo } from "react";
import {
  ArrowLeft,
  Building2,
  Calendar,
  CheckCircle2,
  Clipboard,
  Clock,
  MapPin,
  MapPinHouseIcon,
  SquarePen,
  Tag,
  Users,
  type LucideIcon,
} from "lucide-react";
import type { EventUuidQuery$data } from "@/api/queries/__generated__/EventUuidQuery.graphql";
import LocationMap from "@/shared/LocationMap";
import SparkPageHeader from "@/shared/SparkPageHeader";
import { SparkGhostLink } from "@/shared/SparkGhostButton";
import { formatDate, formatLocalDateTime, formatTime } from "@/utils";

type InfoItemProps = {
  label: string;
  value: React.ReactNode;
  Icon: LucideIcon;
};

function InfoItem({ label, value, Icon }: InfoItemProps) {
  return (
    <div className="space-y-1">
      <p
        className="text-xs font-medium m-0"
        style={{ color: "var(--spark-text-meta)" }}
      >
        {label}
      </p>
      <p
        className="font-medium text-sm flex items-center gap-2 m-0"
        style={{ color: "var(--spark-text)" }}
      >
        <Icon
          className="w-4 h-4 shrink-0"
          style={{ color: "var(--spark-text-meta)" }}
          strokeWidth={1.75}
          aria-hidden="true"
        />
        <span className="truncate">{value}</span>
      </p>
    </div>
  );
}

type Event = NonNullable<EventUuidQuery$data["event"]>;

interface Props {
  event: Event;
  backTo?: string;
}

const EventCard: React.FC<Props> = ({ event, backTo }) => {
  const {
    uuid,
    name,
    startTime,
    endTime,
    address,
    notes,
    isNational,
    eventType,
    coordinates,
    status,
    request,
  } = event;

  const browserTimezone = useMemo(
    () => Intl.DateTimeFormat().resolvedOptions().timeZone,
    [],
  );
  const browserOffsetMinutes = useMemo(
    () => -new Date().getTimezoneOffset(),
    [],
  );

  const formatEventLocalTime = (value: string | null) =>
    formatLocalDateTime(value, { timeZone: browserTimezone });

  const formatBrowserTimezoneLabel = () => {
    const sign = browserOffsetMinutes >= 0 ? "+" : "-";
    const absOffsetMinutes = Math.abs(browserOffsetMinutes);
    const hours = String(Math.floor(absOffsetMinutes / 60)).padStart(2, "0");
    const minutes = String(absOffsetMinutes % 60).padStart(2, "0");
    return `${browserTimezone} (UTC${sign}${hours}:${minutes})`;
  };
  const isNationalRetailer = Boolean(
    (request?.retailer as { isNational?: boolean } | null)?.isNational ??
      (event.retailer as { isNational?: boolean } | null)?.isNational,
  );
  const retailerDisplayName =
    request?.retailer?.name ?? event.retailer?.name ?? "—";

  const statusName = status?.name ?? "Unknown";
  const statusChipClass =
    statusName === "Approved"
      ? "chip chip-lime"
      : statusName === "Pending" || statusName === "Cancelled"
        ? "chip chip-orange"
        : "chip chip-muted";

  return (
    <div
      className="w-full spark-card spark-fade-in spark-scale"
      style={{
        background: "var(--spark-surface)",
        border: "1px solid var(--spark-border)",
        color: "var(--spark-text)",
      }}
    >
      <div className="p-5 md:p-8 space-y-6">
        {/* ================= BACK BUTTON ================= */}
        <div>
          <SparkGhostLink
            to={backTo ?? "/events/list"}
            className="!py-1.5 !px-2.5 !text-xs"
          >
            <ArrowLeft
              className="w-3.5 h-3.5"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <span>Back to list</span>
          </SparkGhostLink>
        </div>

        {/* ================= HEADER ================= */}
        <div
          className="pb-5 space-y-3"
          style={{ borderBottom: "1px solid var(--spark-border)" }}
        >
          <SparkPageHeader
            title={name ?? "Untitled Event"}
            support={
              <>
                Scheduled for{" "}
                <span
                  className="font-semibold"
                  style={{ color: "var(--spark-text)" }}
                >
                  {request?.retailer?.name ?? "this account"}
                </span>
                .
              </>
            }
            action={
              <SparkGhostLink
                to={`/event/edit/${uuid}`}
                className="!py-1.5 !px-3 !text-xs"
              >
                <SquarePen
                  className="w-3.5 h-3.5"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <span>Edit</span>
              </SparkGhostLink>
            }
          />

          <div className="flex items-center gap-2 flex-wrap">
            {/* STATUS */}
            <span
              className={statusChipClass}
              style={
                statusName === "Cancelled"
                  ? {
                      color: "var(--spark-danger-ink)",
                      background: "var(--spark-danger-bg)",
                      borderColor: "var(--spark-danger-border)",
                    }
                  : undefined
              }
            >
              <CheckCircle2
                className="w-3.5 h-3.5"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              {statusName}
            </span>

            {/* EVENT TYPE */}
            {eventType?.name && (
              <span className="chip chip-sky">{eventType.name}</span>
            )}

            {/* SCOPE */}
            <span className="chip chip-muted">
              <MapPinHouseIcon
                className="w-3.5 h-3.5"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              {isNational ? "National" : "Local"}
            </span>
          </div>
        </div>

        {/* ================= QUICK INFO ================= */}
        <div
          className="flex flex-wrap items-center gap-6 rounded-xl px-5 py-4 text-sm"
          style={{
            background: "var(--spark-surface-2)",
            border: "1px solid var(--spark-border)",
          }}
        >
          <div className="flex items-center gap-2">
            <Calendar
              className="w-4 h-4 shrink-0"
              style={{ color: "var(--spark-text-meta)" }}
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <span className="font-medium tab-num">
              {formatDate(startTime ?? null)}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <Clock
              className="w-4 h-4 shrink-0"
              style={{ color: "var(--spark-text-meta)" }}
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <span className="font-medium tab-num">
              {formatTime(startTime ?? null)} – {formatTime(endTime ?? null)}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <Building2
              className="w-4 h-4 shrink-0"
              style={{ color: "var(--spark-text-meta)" }}
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <span className="font-medium">
              {request?.retailer?.name ?? "Unknown"}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <MapPin
              className="w-4 h-4 shrink-0"
              style={{ color: "var(--spark-text-meta)" }}
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <span className="font-medium">{address ?? "—"}</span>
          </div>
        </div>

        {/* ================= MAIN GRID ================= */}
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-12 gap-5 items-start">
          {/* BASIC INFORMATION */}
          <div className="col-span-1 md:col-span-2 xl:col-span-12">
            <div
              className="rounded-xl p-5 md:p-6 space-y-5"
              style={{
                background: "var(--spark-surface-2)",
                border: "1px solid var(--spark-border)",
              }}
            >
              <h2
                className="font-semibold text-base m-0"
                style={{ color: "var(--spark-text)" }}
              >
                Basic Information
              </h2>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <InfoItem
                  label="Account Name"
                  value={request?.retailer?.name ?? "Unknown"}
                  Icon={Building2}
                />

                <InfoItem
                  label="Distributor"
                  value={request?.distributor?.name ?? "Unknown"}
                  Icon={Users}
                />

                <InfoItem
                  label="Address"
                  value={address ?? "—"}
                  Icon={MapPin}
                />

                <div className="space-y-1">
                  <p
                    className="text-xs font-medium m-0"
                    style={{ color: "var(--spark-text-meta)" }}
                  >
                    Notes
                  </p>
                  <p
                    className="font-medium text-sm m-0"
                    style={{ color: "var(--spark-text)" }}
                  >
                    {notes ?? "—"}
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* EVENT + REQUEST DETAILS */}
          <div className="col-span-1 md:col-span-2 xl:col-span-6">
            <div
              className="rounded-xl p-5 md:p-6 space-y-5"
              style={{
                background: "var(--spark-surface-2)",
                border: "1px solid var(--spark-border)",
              }}
            >
              <h2
                className="font-semibold text-base m-0"
                style={{ color: "var(--spark-text)" }}
              >
                Event Details
              </h2>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <InfoItem
                  label="Event Type"
                  value={eventType?.name ?? "Unknown"}
                  Icon={Tag}
                />

                <InfoItem
                  label="Status"
                  value={status?.name ?? "Unknown"}
                  Icon={CheckCircle2}
                />

                <InfoItem
                  label="Scope"
                  value={isNational ? "National" : "Local"}
                  Icon={MapPinHouseIcon}
                />

                <InfoItem
                  label="Associated Request"
                  value={request?.name ?? "—"}
                  Icon={Clipboard}
                />

                <InfoItem
                  label="Request Type"
                  value={request?.requestType?.name ?? "—"}
                  Icon={Tag}
                />
              </div>
            </div>
          </div>

          {/* ================= EVENT NOTES ================= */}
          <div className="col-span-1 md:col-span-2 xl:col-span-6">
            <div
              className="rounded-xl p-5 md:p-6 space-y-4"
              style={{
                background: "var(--spark-surface-2)",
                border: "1px solid var(--spark-border)",
              }}
            >
              <h2
                className="font-semibold text-base m-0"
                style={{ color: "var(--spark-text)" }}
              >
                Event Notes
              </h2>

              <div
                className="rounded-lg p-4"
                style={{
                  background: "var(--spark-surface)",
                  border: "1px solid var(--spark-border)",
                }}
              >
                <p
                  className="text-sm leading-relaxed whitespace-pre-wrap m-0"
                  style={{ color: "var(--spark-text-secondary)" }}
                >
                  {notes ?? "No notes provided."}
                </p>
              </div>
            </div>
          </div>

          {/* TIMEZONE INFORMATION */}
          <div className="col-span-1 md:col-span-2 xl:col-span-12">
            <div
              className="rounded-xl p-5 md:p-6 space-y-4"
              style={{
                background: "var(--spark-surface-2)",
                border: "1px solid var(--spark-border)",
              }}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2
                  className="font-semibold text-base m-0"
                  style={{ color: "var(--spark-text)" }}
                >
                  Your current timezone
                </h2>
                <span
                  className="chip chip-muted max-w-full truncate"
                  style={{ textTransform: "none", fontSize: "0.75rem" }}
                >
                  {formatBrowserTimezoneLabel()}
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <InfoItem
                  label="Event Start Time"
                  value={formatEventLocalTime(event.startTime ?? null)}
                  Icon={Calendar}
                />

                <InfoItem
                  label="Event End Time"
                  value={formatEventLocalTime(event.endTime ?? null)}
                  Icon={Calendar}
                />
              </div>
            </div>
          </div>

          {/* ================= PRODUCTS ================= */}
          <div className="col-span-1 md:col-span-2 xl:col-span-12">
            <div
              className="rounded-xl p-5 md:p-6 space-y-5"
              style={{
                background: "var(--spark-surface-2)",
                border: "1px solid var(--spark-border)",
              }}
            >
              <h2
                className="font-semibold text-base m-0"
                style={{ color: "var(--spark-text)" }}
              >
                Products
              </h2>

              {request?.products && request.products.length > 0 ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {request.products.map((product) => (
                    <div
                      key={product.id}
                      className="flex items-center gap-4 rounded-xl p-4"
                      style={{
                        background: "var(--spark-surface)",
                        border: "1px solid var(--spark-border)",
                      }}
                    >
                      {/* IMAGE / PLACEHOLDER */}
                      <div
                        className="w-14 h-14 rounded-lg flex items-center justify-center shrink-0 overflow-hidden"
                        style={{
                          background: "var(--spark-surface-2)",
                          border: "1px solid var(--spark-border)",
                        }}
                      >
                        {product.image ? (
                          <img
                            src={product.image}
                            alt={product.name}
                            className="w-full h-full object-cover rounded-lg"
                          />
                        ) : (
                          <Tag
                            className="w-5 h-5"
                            style={{ color: "var(--spark-text-meta)" }}
                            strokeWidth={1.75}
                            aria-hidden="true"
                          />
                        )}
                      </div>

                      {/* INFO */}
                      <div className="flex flex-col gap-1.5 min-w-0">
                        <p
                          className="font-medium text-sm leading-tight m-0 truncate"
                          style={{ color: "var(--spark-text)" }}
                        >
                          {product.name}
                        </p>

                        {product.productType?.name && (
                          <span className="chip chip-sky w-fit">
                            {product.productType.name}
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p
                  className="text-sm m-0"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  No products associated with this request.
                </p>
              )}
            </div>
          </div>

          {/* LOCATION INFORMATION */}
          <div className="col-span-1 md:col-span-2 xl:col-span-12">
            <div
              className="rounded-xl p-5 md:p-6 space-y-5"
              style={{
                background: "var(--spark-surface-2)",
                border: "1px solid var(--spark-border)",
              }}
            >
              <h2
                className="font-semibold text-base m-0"
                style={{ color: "var(--spark-text)" }}
              >
                Location Details
              </h2>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                {isNationalRetailer ? (
                  <>
                    <InfoItem label="Is National" value="Yes" Icon={MapPin} />
                    <InfoItem
                      label="Retailer"
                      value={retailerDisplayName}
                      Icon={Building2}
                    />
                  </>
                ) : (
                  <>
                    <InfoItem
                      label="Retailer"
                      value={retailerDisplayName}
                      Icon={Building2}
                    />

                    <InfoItem
                      label="Retailer Location"
                      value={request?.retailer?.location?.name ?? "—"}
                      Icon={MapPin}
                    />

                    <InfoItem
                      label="Retailer State"
                      value={request?.retailer?.location?.state?.name ?? "—"}
                      Icon={MapPin}
                    />
                  </>
                )}

                <div className="hidden md:block md:col-span-3" />

                <InfoItem
                  label="Distributor"
                  value={request?.distributor?.name ?? "—"}
                  Icon={Users}
                />

                <InfoItem
                  label="Distributor Location"
                  value={request?.distributor?.location?.name ?? "—"}
                  Icon={MapPin}
                />

                <InfoItem
                  label="Address"
                  value={address ?? "—"}
                  Icon={MapPin}
                />
              </div>
            </div>
          </div>

          <div className="col-span-1 md:col-span-2 xl:col-span-12">
            <div
              className="rounded-xl p-5 md:p-6 space-y-4 flex flex-col justify-center"
              style={{
                background: "var(--spark-surface-2)",
                border: "1px solid var(--spark-border)",
              }}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2
                  className="font-semibold text-base m-0"
                  style={{ color: "var(--spark-text)" }}
                >
                  Location Map
                </h2>
                <span
                  className="text-xs tab-num"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  {request?.coordinates.length
                    ? `${request.coordinates[0] || ""}, ${request.coordinates[1] || ""}`
                    : "No coordinates provided"}
                </span>
              </div>

              <LocationMap
                coordinates={coordinates ?? null}
                label={name ?? "Event Location"}
                address={address ?? null}
              />

              <p
                className="text-xs text-center m-0"
                style={{ color: "var(--spark-text-meta)" }}
              >
                Tip: Use the Edit button to update event information or
                location.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default EventCard;
