import React, { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  Building2,
  Calendar,
  CheckCircle2,
  Clock,
  MapPin,
  SquarePen,
  Tag,
  Users,
  type LucideIcon,
} from "lucide-react";
import type { RequestUuidQuery$data } from "@api/queries/__generated__/RequestUuidQuery.graphql";
import LocationMap from "@shared/LocationMap";
import SparkPageHeader from "@/shared/SparkPageHeader";
import SparkGhostButton, { SparkGhostLink } from "@/shared/SparkGhostButton";
import { useAuthStore } from "@/store/authStore";
import { formatDate, formatTime } from "@utils/index";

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
        className="font-medium text-sm flex items-start gap-2 m-0"
        style={{ color: "var(--spark-text)" }}
      >
        <Icon
          className="w-4 h-4 shrink-0 mt-0.5"
          style={{ color: "var(--spark-text-meta)" }}
          strokeWidth={1.75}
          aria-hidden="true"
        />
        <span className="break-words whitespace-normal">{value}</span>
      </p>
    </div>
  );
}

type Request = NonNullable<RequestUuidQuery$data["request"]>;

interface Props {
  request: Request;
  backTo?: string;
}

const RequestCard: React.FC<Props> = ({ request, backTo }) => {
  const tenantSlugFromStore = useAuthStore((state) => state.tenantSlug);
  const [productTypeFilter, setProductTypeFilter] = useState<string>("all");
  const [currentPage, setCurrentPage] = useState(1);
  const browserTimezone = useMemo(
    () => Intl.DateTimeFormat().resolvedOptions().timeZone,
    [],
  );
  const browserOffsetMinutes = useMemo(
    () => -new Date().getTimezoneOffset(),
    [],
  );

  const ITEMS_PER_PAGE = 8;

  const productTypes = useMemo(() => {
    const types = request.products
      ?.map((p) => p.productType?.name)
      .filter(Boolean) as string[];

    return Array.from(new Set(types));
  }, [request.products]);

  const filteredProducts = React.useMemo(() => {
    if (productTypeFilter === "all") return request.products ?? [];

    return (request.products ?? []).filter(
      (p) => p.productType?.name === productTypeFilter,
    );
  }, [request.products, productTypeFilter]);

  const totalPages = Math.ceil(filteredProducts.length / ITEMS_PER_PAGE);

  const paginatedProducts = React.useMemo(() => {
    const start = (currentPage - 1) * ITEMS_PER_PAGE;
    return filteredProducts.slice(start, start + ITEMS_PER_PAGE);
  }, [filteredProducts, currentPage]);

  useEffect(() => {
    setCurrentPage(1);
  }, [productTypeFilter]);

  const formatLocalDate = (value: string | null) => {
    if (!value) return "-";
    const dateObj = new Date(value);
    if (Number.isNaN(dateObj.getTime())) return value;
    return new Intl.DateTimeFormat(undefined, {
      timeZone: browserTimezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(dateObj);
  };

  const formatLocalTime = (value: string | null) => {
    if (!value) return "-";
    const dateObj = new Date(value);
    if (Number.isNaN(dateObj.getTime())) return value;
    return new Intl.DateTimeFormat(undefined, {
      timeZone: browserTimezone,
      hour: "2-digit",
      minute: "2-digit",
    }).format(dateObj);
  };

  const formatBrowserTimezoneLabel = () => {
    const sign = browserOffsetMinutes >= 0 ? "+" : "-";
    const absOffsetMinutes = Math.abs(browserOffsetMinutes);
    const hours = String(Math.floor(absOffsetMinutes / 60)).padStart(2, "0");
    const minutes = String(absOffsetMinutes % 60).padStart(2, "0");
    return `${browserTimezone} (UTC${sign}${hours}:${minutes})`;
  };

  const getUserLabel = (
    user:
      | { firstName?: string | null; lastName?: string | null }
      | null
      | undefined,
    fallback?: string | null,
  ) => {
    const first = user?.firstName?.trim();
    const last = user?.lastName?.trim();
    const fullName = [first, last].filter(Boolean).join(" ");
    return fullName || fallback || "Unknown";
  };

  const createdByLabel = useMemo(() => {
    return getUserLabel(request.createdBy, request.requestorEmail);
  }, [request.createdBy, request.requestorEmail]);

  const approvedByLabel = useMemo(() => {
    if (!request.approvedBy) return "N/A";
    return getUserLabel(request.approvedBy);
  }, [request.approvedBy]);
  const rmmAssignedLabel = useMemo(() => {
    if (!request.rmmAsigned) return "No RMM assigned";
    return getUserLabel(request.rmmAsigned);
  }, [request.rmmAsigned]);
  const resolvedTenantSlug =
    request.tenant?.slug?.toLowerCase() ?? tenantSlugFromStore?.toLowerCase();
  const isCarblissTenant = resolvedTenantSlug === "carbliss";
  const isNationalRetailer = Boolean(
    (request.retailer as { isNational?: boolean } | null)?.isNational,
  );
  const retailerDisplayName = request.retailer?.name ?? request.retailerName ?? "—";
  const billingEntityName = (
    request as Request & {
      billingEntity?: { name?: string | null } | null;
    }
  ).billingEntity?.name;

  const statusName = request.status?.name ?? "Unknown";
  const statusChipClass =
    statusName === "Approved"
      ? "chip chip-lime"
      : statusName === "Pending" || statusName === "Declined"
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
            to={backTo ?? "/requests/list"}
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
            title={request.name ?? "Untitled Request"}
            support={
              <>
                Review the request information for{" "}
                <span
                  className="font-semibold"
                  style={{ color: "var(--spark-text)" }}
                >
                  {request.retailer?.name ?? "this account"}
                </span>
                .
              </>
            }
            action={
              <SparkGhostLink
                to={`/request/edit/${request.uuid}`}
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
                statusName === "Declined"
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

            {/* REQUEST TYPE */}
            {request.requestType?.name && (
              <span className="chip chip-sky">{request.requestType.name}</span>
            )}
          </div>
        </div>

        {/* ================= QUICK INFO ================= */}
        <div
          className="rounded-xl px-5 py-4 text-sm space-y-3"
          style={{
            background: "var(--spark-surface-2)",
            border: "1px solid var(--spark-border)",
          }}
        >
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
            <div className="flex items-center gap-2">
              <Calendar
                className="w-4 h-4 shrink-0"
                style={{ color: "var(--spark-text-meta)" }}
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <span className="font-medium tab-num">
                {formatDate(request.date ?? null)}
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
                {formatTime(request.startTime ?? null)} –{" "}
                {formatTime(request.endTime ?? null)}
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
                {request.retailer?.name ?? "Unknown"}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <MapPin
                className="w-4 h-4 shrink-0"
                style={{ color: "var(--spark-text-meta)" }}
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <span className="font-medium">{request.address ?? "—"}</span>
            </div>
          </div>

          <div
            className="pt-3 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4"
            style={{ borderTop: "1px solid var(--spark-hairline)" }}
          >
            <div className="flex items-center gap-2.5">
              {request.createdBy?.image ? (
                <img
                  src={request.createdBy?.image.url}
                  alt={createdByLabel}
                  className="w-7 h-7 rounded-full object-cover"
                />
              ) : (
                <div
                  className="w-7 h-7 rounded-full flex items-center justify-center shrink-0"
                  style={{
                    background: "var(--spark-surface)",
                    border: "1px solid var(--spark-border)",
                  }}
                >
                  <Users
                    className="w-3.5 h-3.5"
                    style={{ color: "var(--spark-text-meta)" }}
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                </div>
              )}
              <span
                className="whitespace-nowrap text-xs"
                style={{ color: "var(--spark-text-meta)" }}
              >
                Created by{" "}
                <span
                  className="font-medium"
                  style={{ color: "var(--spark-text)" }}
                >
                  {createdByLabel}
                </span>
              </span>
            </div>

            <div className="flex items-center gap-2.5">
              {request.approvedBy?.image ? (
                <img
                  src={request.approvedBy?.image.url}
                  alt={approvedByLabel}
                  className="w-7 h-7 rounded-full object-cover"
                />
              ) : (
                <div
                  className="w-7 h-7 rounded-full flex items-center justify-center shrink-0"
                  style={{
                    background: "var(--spark-surface)",
                    border: "1px solid var(--spark-border)",
                  }}
                >
                  <Users
                    className="w-3.5 h-3.5"
                    style={{ color: "var(--spark-text-meta)" }}
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                </div>
              )}
              <span
                className="whitespace-nowrap text-xs"
                style={{ color: "var(--spark-text-meta)" }}
              >
                Approved by{" "}
                <span
                  className="font-medium"
                  style={{ color: "var(--spark-text)" }}
                >
                  {approvedByLabel}
                </span>
              </span>
            </div>

            <div className="flex items-center gap-2">
              {request.rmmAsigned ? (
                <span
                  className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  <Users
                    className="w-3.5 h-3.5 shrink-0"
                    style={{ color: "var(--spark-text-meta)" }}
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  Assigned RMM:{" "}
                  <span
                    className="font-medium"
                    style={{ color: "var(--spark-text)" }}
                  >
                    {rmmAssignedLabel}
                  </span>
                </span>
              ) : (
                <span
                  className="font-medium text-xs"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  No RMM assigned
                </span>
              )}
            </div>
          </div>
        </div>

        {/* ================= MAIN GRID ================= */}
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-12 gap-5 items-start">
          {/* BASIC INFORMATION */}
          <div className="xl:col-span-6">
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
                  label="Distributor"
                  value={request.distributor?.name ?? "Unknown"}
                  Icon={Users}
                />

                {isCarblissTenant && (
                  <InfoItem
                    label="Billing Entity"
                    value={billingEntityName ?? "—"}
                    Icon={Building2}
                  />
                )}

                <InfoItem
                  label="Request Timezone"
                  value={
                    request.timezone
                      ? `${request.timezone.name} (${request.timezone.code})`
                      : "No timezone"
                  }
                  Icon={Clock}
                />

                <InfoItem
                  label="Created by"
                  value={createdByLabel}
                  Icon={Users}
                />

                <InfoItem
                  label="Requestor email"
                  value={request.requestorEmail ?? "—"}
                  Icon={Users}
                />
              </div>
            </div>
          </div>

          {/* LOCATION INFORMATION */}
          <div className="xl:col-span-6">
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
                Location Information
              </h2>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                {isNationalRetailer ? (
                  <>
                    <InfoItem label="Is National" value="Yes" Icon={MapPin} />
                    <InfoItem
                      label="Retailer"
                      value={retailerDisplayName}
                      Icon={MapPin}
                    />
                  </>
                ) : (
                  <>
                    <InfoItem
                      label="Retailer State"
                      value={request.retailer?.location?.state?.name ?? "—"}
                      Icon={MapPin}
                    />
                    <InfoItem
                      label="Retailer Location"
                      value={request.retailer?.location?.name ?? "—"}
                      Icon={MapPin}
                    />

                    <InfoItem
                      label="Retailer Zip"
                      value={request.retailer?.location?.zip ?? "—"}
                      Icon={MapPin}
                    />
                  </>
                )}

                <div className="md:col-start-1">
                  <InfoItem
                    label="Distributor State"
                    value={request.distributor?.location?.state?.name ?? "—"}
                    Icon={MapPin}
                  />
                </div>
                <InfoItem
                  label="Distributor Location"
                  value={request.distributor?.location?.name ?? "—"}
                  Icon={MapPin}
                />

                <InfoItem
                  label="Distributor Zip"
                  value={request.distributor?.location?.zip ?? "—"}
                  Icon={MapPin}
                />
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
                  label="Request Date"
                  value={formatLocalDate(request.date ?? null)}
                  Icon={Calendar}
                />

                <InfoItem
                  label="Request Time"
                  value={`${formatLocalTime(request.startTime ?? null)} – ${formatLocalTime(
                    request.endTime ?? null,
                  )}`}
                  Icon={Clock}
                />
              </div>
            </div>
          </div>

          {/* REQUEST DETAILS */}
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
                Request Details
              </h2>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <InfoItem
                  label="Request Type"
                  value={request.requestType?.name ?? "Unknown"}
                  Icon={Tag}
                />
                <InfoItem
                  label="Status"
                  value={request.status?.name ?? "Unknown"}
                  Icon={CheckCircle2}
                />
              </div>
            </div>
          </div>

          {/* ================= EVENT NOTES ================= */}
          <div className="col-span-1 md:col-span-2 xl:col-span-12">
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
                  {request.notes ?? "No notes provided."}
                </p>
              </div>

              {request.declineReason?.trim() && (
                <div className="space-y-1">
                  <p
                    className="text-xs font-medium m-0"
                    style={{ color: "var(--spark-orange)" }}
                  >
                    Decline Reason
                  </p>
                  <p
                    className="font-medium text-sm whitespace-pre-wrap m-0"
                    style={{ color: "var(--spark-text)" }}
                  >
                    {request.declineReason}
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* PRODUCTS */}
          <div className="col-span-1 md:col-span-2 xl:col-span-12">
            <div
              className="rounded-xl p-5 md:p-6 space-y-5"
              style={{
                background: "var(--spark-surface-2)",
                border: "1px solid var(--spark-border)",
              }}
            >
              <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
                <h2
                  className="font-semibold text-base m-0"
                  style={{ color: "var(--spark-text)" }}
                >
                  Request Products
                </h2>

                <div className="flex items-center gap-3">
                  {/* FILTER */}
                  <select
                    className="spark-input rounded-lg px-3 py-1.5 text-xs outline-none"
                    aria-label="Filter request products by type"
                    value={productTypeFilter}
                    onChange={(e) => setProductTypeFilter(e.target.value)}
                  >
                    <option value="all">All Types</option>
                    {productTypes.map((type) => (
                      <option key={type} value={type}>
                        {type}
                      </option>
                    ))}
                  </select>

                  {/* COUNT */}
                  <span
                    className="chip chip-muted tab-num whitespace-nowrap"
                    style={{ textTransform: "none", fontSize: "0.75rem" }}
                  >
                    {request.products?.length ?? 0} products
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {paginatedProducts.map((p) => (
                  <div
                    key={p.id}
                    className="rounded-xl p-4 flex gap-4 items-center"
                    style={{
                      background: "var(--spark-surface)",
                      border: "1px solid var(--spark-border)",
                    }}
                  >
                    <div
                      className="w-16 h-16 rounded-lg flex items-center justify-center text-xs shrink-0 overflow-hidden"
                      style={{
                        background: "var(--spark-surface-2)",
                        border: "1px solid var(--spark-border)",
                        color: "var(--spark-text-meta)",
                      }}
                    >
                      {p.image ? (
                        <img
                          src={p.image}
                          alt={p.name}
                          className="w-full h-full object-cover rounded-lg"
                        />
                      ) : (
                        "No img"
                      )}
                    </div>

                    <div className="min-w-0">
                      <p
                        className="font-medium text-sm m-0 truncate"
                        style={{ color: "var(--spark-text)" }}
                      >
                        {p.name}
                      </p>
                      {p.productType?.name && (
                        <p
                          className="text-xs m-0 mt-1"
                          style={{ color: "var(--spark-text-meta)" }}
                        >
                          {p.productType.name}
                        </p>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              {totalPages > 1 && (
                <div className="flex items-center justify-center gap-3 pt-2">
                  <SparkGhostButton
                    className="!py-1.5 !px-3 !text-xs disabled:opacity-40"
                    disabled={currentPage === 1}
                    onClick={() => setCurrentPage((p) => p - 1)}
                  >
                    Prev
                  </SparkGhostButton>

                  <span
                    className="text-xs tab-num"
                    style={{ color: "var(--spark-text-meta)" }}
                  >
                    Page {currentPage} of {totalPages}
                  </span>

                  <SparkGhostButton
                    className="!py-1.5 !px-3 !text-xs disabled:opacity-40"
                    disabled={currentPage === totalPages}
                    onClick={() => setCurrentPage((p) => p + 1)}
                  >
                    Next
                  </SparkGhostButton>
                </div>
              )}
            </div>
          </div>

          {/* MAP SECTION */}
          <div className="col-span-1 md:col-span-2 xl:col-span-12">
            <div
              className="rounded-xl p-5 md:p-6 space-y-4 sticky top-6"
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
                  Location
                </h2>
                <span
                  className="text-xs tab-num"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  {request.coordinates.length
                    ? `${request.coordinates[0]}, ${request.coordinates[1]}`
                    : "No coordinates provided"}
                </span>
              </div>

              <LocationMap
                coordinates={request.coordinates ?? null}
                label={request.name ?? "Request Location"}
                address={request.address ?? null}
              />

              <p
                className="text-xs text-center m-0"
                style={{ color: "var(--spark-text-meta)" }}
              >
                Tip: Use the Edit button to update schedule, account or
                location.
              </p>
              <p
                className="text-xs m-0 tab-num"
                style={{ color: "var(--spark-text-secondary)" }}
              >
                Last updated:{" "}
                {new Date(request.updatedAt).toLocaleString(undefined, {
                  dateStyle: "medium",
                  timeStyle: "short",
                })}
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default RequestCard;
