import { executeAuthenticatedGraphQL } from "@/api/relay/environment";
import GooglePlacesInput from "@/components/inputs/GooglePlacesInput";
import {
  matchTimezoneOption,
  resolveAddressPlace,
} from "@/components/inputs/googlePlacesHelpers";
import { resolveTimezoneIdByDate } from "@/utils";
import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useLazyLoadQuery } from "react-relay/hooks";
import { useNavigate, useParams } from "react-router";
import {
  ArrowLeft,
  Calendar,
  Check,
  Clock,
  ExternalLink,
  MapPin,
  Package,
  StickyNote,
  UserRound,
} from "lucide-react";
import Layout from "@/layout/Layout";
import ErrorBoundary from "@/components/ErrorBoundary";
import SparkConfirm from "@/shared/SparkConfirm";
import { useAlertStore } from "@/store/alertStore";
import TimeSlotSelect from "@/components/inputs/TimeSlotSelect";
import { RequestUuidQuery } from "@api/queries/RequestUuidQuery";
import type { RequestUuidQuery as RequestUuidQueryType } from "@api/queries/__generated__/RequestUuidQuery.graphql";
import { RmmClientsQuery } from "@/api/queries/RmmClientsQuery";
import type { RmmClientsQuery as RmmClientsQueryType } from "@api/queries/__generated__/RmmClientsQuery.graphql";
import { TimezonesQuery } from "@/api/queries/TimezonesQuery";
import type { TimezonesQuery as TimezonesQueryType } from "@api/queries/__generated__/TimezonesQuery.graphql";
import { ProductsQuery } from "@/api/queries/ProductsQuery";
import type { ProductsQuery as ProductsQueryType } from "@api/queries/__generated__/ProductsQuery.graphql";
import { useAuthStore } from "@/store/authStore";
import {
  fmtVenueTime,
  ianaForVenueTz,
  pickHourMinute,
  pickYmd,
  venueLocalToUtcIso,
} from "@/utils/venueTimezone";

/**
 * Spark v2 — request edit page.
 *
 * Covers the everyday edits ops & RMMs make: date, times, timezone, address,
 * store number, on-site contact (store manager name & phone), RMM assignee,
 * SKUs, and notes — with an unsaved-changes (`isDirty` + `beforeunload`) guard.
 */

async function gqlPost<T>(
  query: string,
  variables: Record<string, unknown>,
): Promise<T> {
  const json = await executeAuthenticatedGraphQL<T>(query, variables);
  if (json.errors?.length) {
    throw new Error(
      json.errors.map((e: { message: string }) => e.message).join("; "),
    );
  }
  return json.data as T;
}

const toLocalTime = pickHourMinute;
const toLocalDate = pickYmd;
void fmtVenueTime;

type CatalogProduct = {
  id: string;
  name: string;
};

const TenantProductsCatalogLoader: React.FC<{
  tenantId: string;
  onLoaded: (items: CatalogProduct[]) => void;
}> = ({ tenantId, onLoaded }) => {
  const data = useLazyLoadQuery<ProductsQueryType>(
    ProductsQuery,
    { first: 100, filters: { tenantId } },
    { fetchPolicy: "store-or-network" },
  );
  useEffect(() => {
    const items: CatalogProduct[] = (data?.products?.edges ?? [])
      .map((e) => e?.node)
      .filter((n): n is NonNullable<typeof n> => Boolean(n?.id))
      .map((n) => ({ id: String(n.id), name: n.name ?? "Unnamed SKU" }));
    onLoaded(items);
  }, [data, onLoaded]);
  return null;
};

const serializeIdSet = (ids: ReadonlySet<string>): string =>
  Array.from(ids).sort().join(",");

const Inner: React.FC<{ uuid: string }> = ({ uuid }) => {
  const navigate = useNavigate();
  const { tenantId } = useAuthStore();
  const showAlert = useAlertStore((s) => s.showAlert);

  const data = useLazyLoadQuery<RequestUuidQueryType>(
    RequestUuidQuery,
    { uuid },
    { fetchPolicy: "store-and-network" },
  );
  const rmmData = useLazyLoadQuery<RmmClientsQueryType>(
    RmmClientsQuery,
    { tenantId: tenantId ?? "" },
    { fetchPolicy: "store-or-network" },
  );
  const timezonesData = useLazyLoadQuery<TimezonesQueryType>(
    TimezonesQuery,
    {},
    { fetchPolicy: "store-or-network" },
  );
  const timezones = useMemo(
    () =>
      timezonesData?.timezones?.edges
        ?.map((e) => e?.node)
        ?.filter((n): n is NonNullable<typeof n> => Boolean(n)) ?? [],
    [timezonesData],
  );

  const request = data.request;
  const effectiveTenantId = request?.tenant?.id
    ? String(request.tenant.id)
    : request?.tenantId
      ? String(request.tenantId)
      : (tenantId ?? "");

  const initialProductIds = useMemo(
    () =>
      new Set(
        (request?.products ?? [])
          .filter((p): p is NonNullable<typeof p> => Boolean(p?.id))
          .map((p) => String(p.id)),
      ),
    [request?.products],
  );

  const [date, setDate] = useState(() => toLocalDate(request?.date));
  const [startTime, setStartTime] = useState(() =>
    toLocalTime(request?.startTime),
  );
  const [endTime, setEndTime] = useState(() => toLocalTime(request?.endTime));
  const [address, setAddress] = useState(request?.address ?? "");
  const [coords, setCoords] = useState<[number, number] | null>(() =>
    Array.isArray(request?.coordinates) && request.coordinates.length >= 2
      ? [Number(request.coordinates[0]), Number(request.coordinates[1])]
      : null,
  );
  const [storeNumber, setStoreNumber] = useState(request?.storeNumber ?? "");
  const [storeManagerName, setStoreManagerName] = useState(
    request?.storeManagerName ?? "",
  );
  const [storeManagerPhone, setStoreManagerPhone] = useState(
    request?.storeManagerPhone ?? "",
  );
  const [notes, setNotes] = useState(request?.notes ?? "");
  const [rmmId, setRmmId] = useState(() =>
    request?.rmmAsigned?.id ? String(request.rmmAsigned.id) : "",
  );
  const [timezoneId, setTimezoneId] = useState(() =>
    request?.timezone?.id ? String(request.timezone.id) : "",
  );
  const [selectedProductIds, setSelectedProductIds] = useState<Set<string>>(
    () => new Set(initialProductIds),
  );
  const [catalogProducts, setCatalogProducts] = useState<CatalogProduct[]>([]);
  const [skuQuery, setSkuQuery] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [pendingLeaveTo, setPendingLeaveTo] = useState<string | null>(null);

  const handleCatalogLoaded = useCallback((items: CatalogProduct[]) => {
    setCatalogProducts(items);
  }, []);

  useEffect(() => {
    setDate(toLocalDate(request?.date));
    setStartTime(toLocalTime(request?.startTime));
    setEndTime(toLocalTime(request?.endTime));
    setAddress(request?.address ?? "");
    setCoords(
      Array.isArray(request?.coordinates) && request.coordinates.length >= 2
        ? [Number(request.coordinates[0]), Number(request.coordinates[1])]
        : null,
    );
    setStoreNumber(request?.storeNumber ?? "");
    setStoreManagerName(request?.storeManagerName ?? "");
    setStoreManagerPhone(request?.storeManagerPhone ?? "");
    setNotes(request?.notes ?? "");
    setRmmId(request?.rmmAsigned?.id ? String(request.rmmAsigned.id) : "");
    setTimezoneId(request?.timezone?.id ? String(request.timezone.id) : "");
    setSelectedProductIds(new Set(initialProductIds));
  }, [
    request?.date,
    request?.startTime,
    request?.endTime,
    request?.address,
    request?.coordinates,
    request?.storeNumber,
    request?.storeManagerName,
    request?.storeManagerPhone,
    request?.notes,
    request?.rmmAsigned?.id,
    request?.timezone?.id,
    initialProductIds,
  ]);

  const rmmOptions = useMemo(
    () =>
      (rmmData?.rmmClients ?? []).filter(
        (r): r is NonNullable<typeof r> => Boolean(r),
      ),
    [rmmData],
  );

  // Merge tenant catalog products with any already-attached request products
  // so archived or cross-catalog SKUs remain visible and toggleable.
  const allProducts = useMemo<CatalogProduct[]>(() => {
    const byId = new Map<string, CatalogProduct>();
    for (const p of catalogProducts) {
      byId.set(p.id, p);
    }
    for (const p of request?.products ?? []) {
      if (p?.id && !byId.has(String(p.id))) {
        byId.set(String(p.id), {
          id: String(p.id),
          name: p.name ?? "Unnamed SKU",
        });
      }
    }
    return Array.from(byId.values());
  }, [catalogProducts, request?.products]);

  const visibleProducts = useMemo(() => {
    const q = skuQuery.trim().toLowerCase();
    if (!q) return allProducts;
    return allProducts.filter((p) => p.name.toLowerCase().includes(q));
  }, [allProducts, skuQuery]);

  const isDirty = useMemo(() => {
    if (!request) return false;
    return (
      date !== toLocalDate(request.date) ||
      startTime !== toLocalTime(request.startTime) ||
      endTime !== toLocalTime(request.endTime) ||
      address.trim() !== (request.address ?? "").trim() ||
      storeNumber.trim() !== (request.storeNumber ?? "").trim() ||
      storeManagerName.trim() !== (request.storeManagerName ?? "").trim() ||
      storeManagerPhone.trim() !== (request.storeManagerPhone ?? "").trim() ||
      notes.trim() !== (request.notes ?? "").trim() ||
      rmmId !== (request.rmmAsigned?.id ? String(request.rmmAsigned.id) : "") ||
      timezoneId !==
        (request.timezone?.id ? String(request.timezone.id) : "") ||
      serializeIdSet(selectedProductIds) !== serializeIdSet(initialProductIds)
    );
  }, [
    request,
    date,
    startTime,
    endTime,
    address,
    storeNumber,
    storeManagerName,
    storeManagerPhone,
    notes,
    rmmId,
    timezoneId,
    selectedProductIds,
    initialProductIds,
  ]);

  // Browser tab / refresh unsaved-changes guard.
  useEffect(() => {
    if (!isDirty || submitting) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [isDirty, submitting]);

  const guardedNavigate = (to: string) => {
    if (isDirty && !submitting) {
      setPendingLeaveTo(to);
      return;
    }
    navigate(to);
  };

  if (!request) {
    return (
      <div
        className="spark-card p-10 text-center max-w-3xl"
        style={{ color: "var(--spark-text-meta)" }}
      >
        Request not found.
      </div>
    );
  }

  const reqId = `REQ-${String(request.id).slice(-4).toUpperCase()}`;
  const venue = request.retailer?.name ?? request.name ?? "—";

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    if (!date || !startTime || !endTime || !address.trim()) {
      showAlert(
        "Date, start time, end time, and address are required.",
        "warning",
      );
      return;
    }
    setSubmitting(true);
    try {
      const effectiveTimezoneId =
        (resolveTimezoneIdByDate(
          timezones,
          date,
          timezoneId || String(request.timezone?.id ?? ""),
        ) ??
          timezoneId) ||
        request.timezone?.id;
      const selectedTz =
        timezones.find((t) => String(t.id) === String(effectiveTimezoneId)) ??
        request.timezone;
      const ianaTz = ianaForVenueTz(selectedTz);
      const startIso = venueLocalToUtcIso(date, startTime, ianaTz);
      const endIso = venueLocalToUtcIso(date, endTime, ianaTz);
      const dateIso = venueLocalToUtcIso(date, "00:00", ianaTz);
      const trimmedAddress = address.trim();
      const addressChanged = trimmedAddress !== (request.address ?? "").trim();
      let nextCoords = coords;
      if (addressChanged && nextCoords == null) {
        const resolved = await resolveAddressPlace(trimmedAddress);
        if (resolved) {
          nextCoords = [resolved.lat, resolved.lng];
        }
      }
      const productInputs = Array.from(selectedProductIds).map((productId) => ({
        productId,
      }));
      const input: Record<string, unknown> = {
        id: request.id,
        name: request.name ?? "Request",
        date: dateIso,
        startTime: startIso,
        endTime: endIso,
        address: trimmedAddress,
        storeNumber: storeNumber.trim() || null,
        notes: notes.trim() || null,
        coordinates:
          nextCoords && nextCoords.length >= 2
            ? nextCoords
            : Array.isArray(request.coordinates) && !addressChanged
              ? [...request.coordinates]
              : [0, 0],
        timezoneId: effectiveTimezoneId,
        requestTypeId: request.requestType?.id,
        distributorId: request.distributor?.id ?? null,
        retailerId: request.retailer?.id ?? null,
        billingEntityId: request.billingEntity?.id ?? null,
        rmmAsignedId: rmmId || null,
        requestorEmail: request.requestorEmail ?? null,
        storeManagerName: storeManagerName.trim() || null,
        storeManagerPhone: storeManagerPhone.trim() || null,
        details: [],
        products: productInputs,
      };
      const res = await gqlPost<{
        updateRequest: { success: boolean; message: string };
      }>(
        `
          mutation Update($input: UpdateRequestInput!) {
            updateRequest(input: $input) { success message }
          }
        `,
        { input },
      );
      const r = res.updateRequest;
      if (!r?.success) {
        throw new Error(r?.message || "Update failed.");
      }
      showAlert(`${reqId} saved.`, "success");
      navigate(`/request/view/${request.uuid}`);
    } catch (err) {
      showAlert(`Couldn't save: ${(err as Error).message}`, "error");
    } finally {
      setSubmitting(false);
    }
  };

  const inputStyle: React.CSSProperties = {
    background: "var(--spark-bg)",
    border: "1px solid var(--spark-border)",
    color: "var(--spark-text)",
  };

  return (
    <form
      onSubmit={onSubmit}
      className="spark-page spark-fade-in spark-scale w-full max-w-3xl space-y-5"
    >
      {effectiveTenantId ? (
        <ErrorBoundary fallback={null}>
          <Suspense fallback={null}>
            <TenantProductsCatalogLoader
              tenantId={effectiveTenantId}
              onLoaded={handleCatalogLoaded}
            />
          </Suspense>
        </ErrorBoundary>
      ) : null}

      {/* Header */}
      <header
        className="pb-4 flex items-end justify-between flex-wrap gap-3"
        style={{
          borderBottom: "1px solid var(--spark-hairline, var(--spark-border))",
        }}
      >
        <div className="min-w-0 space-y-1.5">
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => guardedNavigate(`/request/view/${request.uuid}`)}
              className="spark-btn-ghost !py-1 !px-2 !text-xs"
            >
              <ArrowLeft size={13} strokeWidth={1.85} aria-hidden="true" />
              <span>Back to request</span>
            </button>
            <span
              className="mono text-xs tab-num"
              style={{ color: "var(--spark-text-meta)" }}
            >
              {reqId}
            </span>
            {isDirty ? (
              <span className="chip chip-sm chip-orange">Unsaved changes</span>
            ) : null}
          </div>
          <h1
            className="text-xl sm:text-2xl font-semibold tracking-tight m-0"
            style={{ color: "var(--spark-text)" }}
          >
            Edit {venue}
          </h1>
          <p
            className="text-sm m-0"
            style={{ color: "var(--spark-text-meta)" }}
          >
            Update schedule, venue, on-site contact, SKUs, routing, or notes.
          </p>
        </div>
      </header>

      {/* Unified studio form */}
      <div
        className="spark-card divide-y"
        style={{
          borderColor: "var(--spark-hairline, var(--spark-border))",
        }}
      >
        {/* Schedule */}
        <section className="p-5 sm:p-6 space-y-4" aria-label="Schedule">
          <div className="flex items-center gap-2">
            <Calendar
              size={15}
              strokeWidth={1.85}
              style={{ color: "var(--spark-text-meta)" }}
              aria-hidden="true"
            />
            <h2
              className="text-sm font-semibold m-0"
              style={{ color: "var(--spark-text)" }}
            >
              Schedule
            </h2>
          </div>

          <div className="grid sm:grid-cols-3 gap-3.5">
            <div>
              <label
                htmlFor="edit-req-date"
                className="block text-xs font-medium mb-1.5"
                style={{ color: "var(--spark-text-secondary)" }}
              >
                Date *
              </label>
              <input
                id="edit-req-date"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                required
                className="w-full rounded-lg px-3 py-2 text-sm spark-input"
                style={inputStyle}
              />
            </div>
            <div>
              <label
                className="block text-xs font-medium mb-1.5"
                style={{ color: "var(--spark-text-secondary)" }}
              >
                Start time *
              </label>
              <TimeSlotSelect
                value={startTime}
                onChange={setStartTime}
                className="w-full rounded-lg px-3 py-2 text-sm spark-input"
                style={inputStyle}
              />
            </div>
            <div>
              <label
                className="block text-xs font-medium mb-1.5"
                style={{ color: "var(--spark-text-secondary)" }}
              >
                End time *
              </label>
              <TimeSlotSelect
                value={endTime}
                onChange={setEndTime}
                className="w-full rounded-lg px-3 py-2 text-sm spark-input"
                style={inputStyle}
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="edit-req-timezone"
              className="block text-xs font-medium mb-1.5"
              style={{ color: "var(--spark-text-secondary)" }}
            >
              Time zone *
            </label>
            <select
              id="edit-req-timezone"
              value={timezoneId}
              onChange={(e) => setTimezoneId(e.target.value)}
              className="w-full rounded-lg px-3 py-2 text-sm spark-input"
              style={inputStyle}
            >
              <option value="">— Select —</option>
              {timezones.map((tz) => (
                <option key={tz.id} value={tz.id}>
                  {tz.name}
                </option>
              ))}
            </select>
            <p
              className="text-xs mt-1.5 inline-flex items-center gap-1.5 m-0"
              style={{ color: "var(--spark-text-meta)" }}
            >
              <Clock size={12} strokeWidth={1.85} aria-hidden="true" />
              <span>
                Venue local time, not your browser — change to fix a mis-set zone
              </span>
            </p>
          </div>
        </section>

        {/* Venue & routing */}
        <section
          className="p-5 sm:p-6 space-y-4"
          style={{
            borderColor: "var(--spark-hairline, var(--spark-border))",
          }}
          aria-label="Venue and routing"
        >
          <div className="flex items-center gap-2">
            <MapPin
              size={15}
              strokeWidth={1.85}
              style={{ color: "var(--spark-text-meta)" }}
              aria-hidden="true"
            />
            <h2
              className="text-sm font-semibold m-0"
              style={{ color: "var(--spark-text)" }}
            >
              Venue &amp; routing
            </h2>
          </div>

          <div>
            <label
              className="block text-xs font-medium mb-1.5"
              style={{ color: "var(--spark-text-secondary)" }}
            >
              Address *
            </label>
            <GooglePlacesInput
              value={address}
              onChange={(next) => {
                setAddress(next);
                setCoords(null);
              }}
              onResolved={(p) => {
                setAddress(p.formattedAddress);
                setCoords([p.lat, p.lng]);
                if (p.timezoneId) {
                  const match = matchTimezoneOption(p.timezoneId, timezones);
                  if (match) setTimezoneId(String(match.id));
                }
              }}
              placeholder="Start typing — Google suggestions appear"
              className="w-full rounded-lg px-3 py-2 text-sm spark-input"
              style={inputStyle}
            />
          </div>

          <div className="grid sm:grid-cols-2 gap-3.5">
            <div>
              <label
                htmlFor="edit-req-store-number"
                className="block text-xs font-medium mb-1.5"
                style={{ color: "var(--spark-text-secondary)" }}
              >
                Store number
              </label>
              <input
                id="edit-req-store-number"
                type="text"
                value={storeNumber}
                onChange={(e) => setStoreNumber(e.target.value)}
                placeholder="Optional (e.g. 1247)"
                className="w-full rounded-lg px-3 py-2 text-sm spark-input"
                style={inputStyle}
              />
            </div>

            {rmmOptions.length > 0 ? (
              <div>
                <label
                  htmlFor="edit-req-rmm"
                  className="block text-xs font-medium mb-1.5"
                  style={{ color: "var(--spark-text-secondary)" }}
                >
                  Routed to (RMM)
                </label>
                <select
                  id="edit-req-rmm"
                  value={rmmId}
                  onChange={(e) => setRmmId(e.target.value)}
                  className="w-full rounded-lg px-3 py-2 text-sm spark-input"
                  style={inputStyle}
                >
                  <option value="">— Unassigned —</option>
                  {rmmOptions.map((r) => (
                    <option key={r.id} value={r.id}>
                      {[r.firstName, r.lastName].filter(Boolean).join(" ") ||
                        r.username ||
                        "User"}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}
          </div>
        </section>

        {/* On-site contact */}
        <section
          className="p-5 sm:p-6 space-y-4"
          style={{
            borderColor: "var(--spark-hairline, var(--spark-border))",
          }}
          aria-label="On-site contact"
        >
          <div className="flex items-center gap-2">
            <UserRound
              size={15}
              strokeWidth={1.85}
              style={{ color: "var(--spark-text-meta)" }}
              aria-hidden="true"
            />
            <h2
              className="text-sm font-semibold m-0"
              style={{ color: "var(--spark-text)" }}
            >
              On-site contact
            </h2>
          </div>

          <div className="grid sm:grid-cols-2 gap-3.5">
            <div>
              <label
                htmlFor="edit-req-contact-name"
                className="block text-xs font-medium mb-1.5"
                style={{ color: "var(--spark-text-secondary)" }}
              >
                Store manager / on-site POC
              </label>
              <input
                id="edit-req-contact-name"
                type="text"
                value={storeManagerName}
                onChange={(e) => setStoreManagerName(e.target.value)}
                placeholder="e.g. Jordan Reyes"
                className="w-full rounded-lg px-3 py-2 text-sm spark-input"
                style={inputStyle}
              />
            </div>
            <div>
              <label
                htmlFor="edit-req-contact-phone"
                className="block text-xs font-medium mb-1.5"
                style={{ color: "var(--spark-text-secondary)" }}
              >
                Contact phone or email
              </label>
              <input
                id="edit-req-contact-phone"
                type="text"
                value={storeManagerPhone}
                onChange={(e) => setStoreManagerPhone(e.target.value)}
                placeholder="e.g. (512) 555-0148"
                className="w-full rounded-lg px-3 py-2 text-sm spark-input"
                style={inputStyle}
              />
            </div>
          </div>
        </section>

        {/* Inline SKU selector */}
        {allProducts.length > 0 ? (
          <section
            className="p-5 sm:p-6 space-y-3"
            style={{
              borderColor: "var(--spark-hairline, var(--spark-border))",
            }}
            aria-label="Products"
          >
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div className="flex items-center gap-2">
                <Package
                  size={15}
                  strokeWidth={1.85}
                  style={{ color: "var(--spark-text-meta)" }}
                  aria-hidden="true"
                />
                <h2
                  className="text-sm font-semibold m-0"
                  style={{ color: "var(--spark-text)" }}
                >
                  Featured SKUs
                </h2>
                <span
                  className="text-xs tab-num"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  {selectedProductIds.size} selected
                </span>
              </div>
              {selectedProductIds.size > 0 ? (
                <button
                  type="button"
                  onClick={() => setSelectedProductIds(new Set())}
                  className="text-xs underline underline-offset-2 cursor-pointer bg-transparent border-0 p-0"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  Clear SKUs
                </button>
              ) : null}
            </div>

            {allProducts.length > 8 ? (
              <input
                type="search"
                value={skuQuery}
                onChange={(e) => setSkuQuery(e.target.value)}
                placeholder="Filter SKUs by name…"
                aria-label="Filter SKUs"
                className="w-full rounded-lg px-3 py-2 text-xs spark-input"
                style={inputStyle}
              />
            ) : null}

            <div className="flex flex-wrap gap-1.5">
              {visibleProducts.map((p) => {
                const active = selectedProductIds.has(p.id);
                return (
                  <button
                    key={p.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() =>
                      setSelectedProductIds((prev) => {
                        const next = new Set(prev);
                        if (next.has(p.id)) next.delete(p.id);
                        else next.add(p.id);
                        return next;
                      })
                    }
                    className="inline-flex items-center gap-1.5 text-xs px-2.5 py-1.5 rounded-lg font-medium transition cursor-pointer"
                    style={{
                      background: active
                        ? "var(--spark-ok-bg)"
                        : "var(--spark-surface-2)",
                      border: `1px solid ${
                        active
                          ? "var(--spark-ok-border)"
                          : "var(--spark-hairline, var(--spark-border))"
                      }`,
                      color: active
                        ? "var(--spark-ok-ink)"
                        : "var(--spark-text-secondary)",
                    }}
                  >
                    {active ? (
                      <Check size={12} strokeWidth={2.2} aria-hidden="true" />
                    ) : null}
                    <span>{p.name}</span>
                  </button>
                );
              })}
              {visibleProducts.length === 0 ? (
                <p
                  className="text-xs m-0 py-1"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  No SKUs match “{skuQuery.trim()}”.
                </p>
              ) : null}
            </div>
          </section>
        ) : null}

        {/* Notes */}
        <section
          className="p-5 sm:p-6 space-y-3"
          style={{
            borderColor: "var(--spark-hairline, var(--spark-border))",
          }}
          aria-label="Notes"
        >
          <div className="flex items-center gap-2">
            <StickyNote
              size={15}
              strokeWidth={1.85}
              style={{ color: "var(--spark-text-meta)" }}
              aria-hidden="true"
            />
            <h2
              className="text-sm font-semibold m-0"
              style={{ color: "var(--spark-text)" }}
            >
              Notes
            </h2>
          </div>
          <textarea
            aria-label="Activation notes"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            rows={4}
            placeholder="Anything ops should know — parking, dock entrance, time-window quirks, etc."
            className="w-full rounded-lg px-3 py-2 text-sm spark-input resize-y"
            style={inputStyle}
          />
        </section>
      </div>

      {/* Sticky Save / Cancel bar */}
      <div
        className="sticky bottom-14 md:bottom-0 z-20 -mx-1 sm:mx-0 px-4 py-3 rounded-xl flex items-center justify-between gap-3 flex-wrap"
        style={{
          background: "var(--spark-surface)",
          border: "1px solid var(--spark-hairline, var(--spark-border))",
          boxShadow: "var(--spark-elev-2, 0 -4px 20px rgba(0,0,0,0.12))",
          paddingBottom: "calc(0.75rem + env(safe-area-inset-bottom, 0px))",
        }}
      >
        <button
          type="button"
          onClick={() => guardedNavigate(`/request/edit-legacy/${request.uuid}`)}
          className="spark-btn-ghost !py-2 !px-3 !text-xs"
        >
          <ExternalLink size={13} strokeWidth={1.85} aria-hidden="true" />
          <span>Full form</span>
        </button>
        <div className="flex items-center gap-2 ml-auto">
          <button
            type="button"
            disabled={submitting}
            onClick={() => guardedNavigate(`/request/view/${request.uuid}`)}
            className="spark-btn-ghost !py-2 !px-3.5 !text-xs disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting || !isDirty}
            className="spark-btn-primary !py-2 !px-4 !text-xs disabled:opacity-50"
          >
            {submitting ? "Saving…" : "Save changes"}
          </button>
        </div>
      </div>

      {pendingLeaveTo ? (
        <SparkConfirm
          tone="danger"
          kicker="Unsaved changes"
          title="Discard unsaved edits?"
          body="You have unsaved changes on this request. Leaving now will discard them."
          confirmLabel="Discard changes"
          cancelLabel="Keep editing"
          onConfirm={() => {
            const dest = pendingLeaveTo;
            setPendingLeaveTo(null);
            navigate(dest);
          }}
          onCancel={() => setPendingLeaveTo(null)}
        />
      ) : null}
    </form>
  );
};

export default function SparkRequestEdit() {
  const { uuid } = useParams<{ uuid: string }>();
  if (!uuid) {
    return (
      <Layout>
        <div
          className="spark-card p-10 text-center max-w-3xl"
          style={{ color: "var(--spark-text-meta)" }}
        >
          Request not found.
        </div>
      </Layout>
    );
  }
  return (
    <Layout>
      <Suspense
        fallback={
          <div
            className="spark-card p-8 text-center text-sm max-w-3xl"
            style={{ color: "var(--spark-text-meta)" }}
          >
            Loading…
          </div>
        }
      >
        <Inner uuid={uuid} />
      </Suspense>
    </Layout>
  );
}
