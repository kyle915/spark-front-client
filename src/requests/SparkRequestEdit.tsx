import { executeAuthenticatedGraphQL } from "@/api/relay/environment";
import GooglePlacesInput from "@/components/inputs/GooglePlacesInput";
import {
  matchTimezoneOption,
  resolveAddressPlace,
} from "@/components/inputs/googlePlacesHelpers";
import { resolveTimezoneIdByDate } from "@/utils";
import { Suspense, useEffect, useMemo, useState } from "react";
import { useLazyLoadQuery } from "react-relay/hooks";
import { useNavigate, useParams } from "react-router";
import {
  ArrowLeft,
  Calendar,
  Clock,
  ExternalLink,
  MapPin,
  Package,
  StickyNote,
} from "lucide-react";
import Layout from "@/layout/Layout";
import { useAlertStore } from "@/store/alertStore";
import TimeSlotSelect from "@/components/inputs/TimeSlotSelect";
import { RequestUuidQuery } from "@api/queries/RequestUuidQuery";
import type { RequestUuidQuery as RequestUuidQueryType } from "@api/queries/__generated__/RequestUuidQuery.graphql";
import { RmmClientsQuery } from "@/api/queries/RmmClientsQuery";
import type { RmmClientsQuery as RmmClientsQueryType } from "@api/queries/__generated__/RmmClientsQuery.graphql";
import { TimezonesQuery } from "@/api/queries/TimezonesQuery";
import type { TimezonesQuery as TimezonesQueryType } from "@api/queries/__generated__/TimezonesQuery.graphql";
import { useAuthStore } from "@/store/authStore";

/**
 * Spark v2 — request edit page.
 *
 * Lean replacement for the legacy /request/edit/:uuid (RequestForm,
 * 600+ lines of old chrome). Covers the 80% of edits kyle / RMMs
 * actually do day-to-day: date, times, address, notes, store number,
 * RMM assignee. Products + line-level details are read-only here —
 * clicking 'Full edit' bounces to the legacy page for anything more complex.
 *
 * Submits via the existing updateRequest mutation, filling in
 * unchanged fields from the loaded request so the all-fields-required
 * input contract stays satisfied.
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

// NOTE: the backend (`events/types.py::_serialize_dt_for_tz`) returns
// `start_time`, `end_time`, and `date` as **naive ISO strings in the
// venue's local timezone** post the May 26 DST fix. We read them
// literally rather than feeding them to `new Date()`, which would
// re-parse them as browser-local and produce the +/-1h skew that broke
// REQ-MJY (Kyle edited a Central event to 12pm, view rendered 2pm
// because PDT-CDT = 2 hours). See utils/venueTimezone.ts for full
// context.
import {
  fmtVenueTime,
  ianaForVenueTz,
  pickHourMinute,
  pickYmd,
  venueLocalToUtcIso,
} from "@/utils/venueTimezone";
// Re-export so the rest of this file's call sites keep their familiar
// names while internally delegating to the venue-tz-aware helpers.
const toLocalTime = pickHourMinute;
const toLocalDate = pickYmd;
// `fmtVenueTime` is consumed in the venue-tz banner below.
void fmtVenueTime;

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
  const [notes, setNotes] = useState(request?.notes ?? "");
  const [rmmId, setRmmId] = useState(() =>
    request?.rmmAsigned?.id ? String(request.rmmAsigned.id) : "",
  );
  const [timezoneId, setTimezoneId] = useState(() =>
    request?.timezone?.id ? String(request.timezone.id) : "",
  );
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    // Re-sync when the underlying request changes (e.g., another
    // tab updated it). Cheap because RequestUuidQuery dedupes.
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
    setNotes(request?.notes ?? "");
    setRmmId(request?.rmmAsigned?.id ? String(request.rmmAsigned.id) : "");
    setTimezoneId(request?.timezone?.id ? String(request.timezone.id) : "");
  }, [
    request?.date,
    request?.startTime,
    request?.endTime,
    request?.address,
    request?.coordinates,
    request?.storeNumber,
    request?.notes,
    request?.rmmAsigned?.id,
    request?.timezone?.id,
  ]);

  const rmmOptions = useMemo(
    () =>
      (rmmData?.rmmClients ?? []).filter(
        (r): r is NonNullable<typeof r> => Boolean(r),
      ),
    [rmmData],
  );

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
  const venue =
    request.retailer?.name ?? request.name ?? "—";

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
      // Backend UpdateRequestInput requires every field. We assemble
      // it from the loaded request + the user's edits so unchanged
      // fields stay unchanged.
      //
      // CRITICAL: interpret the time inputs as **venue-local**, not
      // browser-local. The form labels show "12:00 PM" meaning 12pm
      // at the venue's address, not 12pm wherever the admin happens
      // to be sitting. Without this, a Pacific-based admin editing a
      // Central-timezone event saved +2h off (REQ-MJY).
      // Use the *selected* timezone, not the stored one — the admin may
      // be correcting a mis-set zone (e.g. Alaska → Pacific). The typed
      // wall-clock times are interpreted as local in whichever zone is
      // chosen, and that zone is what we persist. Falls back to the
      // request's stored tz if the selection somehow isn't in the list.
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
      // Date row stays anchored to midnight in the venue's tz for
      // consistency with how the public form's date input is stored.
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
      const productInputs = (request.products ?? [])
        .filter((p): p is NonNullable<typeof p> => Boolean(p))
        .map((p) => ({ productId: String(p.id) }));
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
        storeManagerName: request.storeManagerName ?? null,
        storeManagerPhone: request.storeManagerPhone ?? null,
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
              onClick={() => navigate(`/request/view/${request.uuid}`)}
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
            Update schedule, venue, routing, or notes. For products and store
            managers, use the full form.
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

          {/* Timezone — editable; save path interprets wall-clock times in selected venue tz. */}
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

        {/* Read-only summary of products (not editable here) */}
        {request.products && request.products.length > 0 ? (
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
                  Products ({request.products.length})
                </h2>
                <span
                  className="text-xs"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  Read-only here
                </span>
              </div>
              <button
                type="button"
                onClick={() =>
                  navigate(`/request/edit-legacy/${request.uuid}`)
                }
                className="spark-btn-ghost !py-1 !px-2.5 !text-xs"
              >
                <span>Edit in full form</span>
                <ExternalLink size={12} strokeWidth={1.85} aria-hidden="true" />
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {request.products.map(
                (p) =>
                  p && (
                    <span
                      key={p.id}
                      className="text-xs px-2.5 py-1 rounded-md font-medium"
                      style={{
                        background: "var(--spark-surface-2)",
                        border: "1px solid var(--spark-hairline, var(--spark-border))",
                        color: "var(--spark-text-secondary)",
                      }}
                    >
                      {p.name}
                    </span>
                  ),
              )}
            </div>
          </section>
        ) : null}
      </div>

      {/* Sticky Save / Cancel bar */}
      <div
        className="sticky bottom-0 z-20 -mx-1 sm:mx-0 px-4 py-3 rounded-xl flex items-center justify-between gap-3 flex-wrap"
        style={{
          background: "var(--spark-surface)",
          border: "1px solid var(--spark-hairline, var(--spark-border))",
          boxShadow: "var(--spark-elev-2, 0 -4px 20px rgba(0,0,0,0.12))",
          paddingBottom: "calc(0.75rem + env(safe-area-inset-bottom, 0px))",
        }}
      >
        <button
          type="button"
          onClick={() => navigate(`/request/edit-legacy/${request.uuid}`)}
          className="spark-btn-ghost !py-2 !px-3 !text-xs"
        >
          <ExternalLink size={13} strokeWidth={1.85} aria-hidden="true" />
          <span>Full form</span>
        </button>
        <div className="flex items-center gap-2 ml-auto">
          <button
            type="button"
            disabled={submitting}
            onClick={() => navigate(`/request/view/${request.uuid}`)}
            className="spark-btn-ghost !py-2 !px-3.5 !text-xs disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="spark-btn-primary !py-2 !px-4 !text-xs disabled:opacity-50"
          >
            {submitting ? "Saving…" : "Save changes"}
          </button>
        </div>
      </div>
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
