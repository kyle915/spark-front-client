import React from "react";
import { Link } from "react-router";
import { ArrowUpRight, Check, Mail, MapPin, Phone, X } from "lucide-react";
import QuickPeekQueueStepper from "@/shared/QuickPeekQueueStepper";
import AdminPunchControls from "@/components/staffing/AdminPunchControls";
import { programChangeNote } from "./walkupProgramChange";
import {
  createdStoreLink,
  storeChangeNote,
  storeChangeOverrideNote,
} from "./walkupStoreChange";
import { walkupGeofenceDisplay, walkupRecapHref } from "./walkupQueueFilters";

export interface WalkupInspectRow {
  readonly ambassadorEventUuid: string;
  readonly ambassadorUuid?: string | null;
  readonly eventUuid?: string | null;
  readonly eventName: string;
  readonly brandName: string;
  readonly ambassadorName: string;
  readonly ambassadorEmail?: string | null;
  readonly ambassadorPhone?: string | null;
  readonly isNewAccount?: boolean | null;
  readonly isApproved: boolean;
  readonly clockInAt?: string | null;
  readonly clockOutAt?: string | null;
  readonly distanceFromVenueMi?: number | null;
  readonly hasClockInGps?: boolean | null;
  readonly hasVenuePin?: boolean | null;
  readonly hasRecap?: boolean | null;
  readonly recapUuid?: string | null;
  readonly recapKind?: string | null;
  readonly programChangedFrom?: string | null;
  readonly programChangedTo?: string | null;
  readonly programChangedAt?: string | null;
  readonly storeChangedFrom?: string | null;
  readonly storeChangedTo?: string | null;
  readonly storeChangedAt?: string | null;
  readonly storeChangeDistanceKm?: number | null;
  readonly storeChangeFarOverride?: boolean | null;
  readonly storeChangeCreatedStore?: boolean | null;
  readonly storeChangeRetailerUuid?: string | null;
}

export interface WalkupQuickInspectPaneProps {
  row: WalkupInspectRow | null;
  index: number;
  total: number;
  busy: boolean;
  onPrev: () => void;
  onNext: () => void;
  onConfirmAndNext: (row: WalkupInspectRow) => void;
  onReject: (row: WalkupInspectRow) => void;
  onPunchSaved?: () => void;
  onClose: () => void;
}

function fmtTimestamp(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export const WalkupQuickInspectPane: React.FC<WalkupQuickInspectPaneProps> = ({
  row,
  index,
  total,
  busy,
  onPrev,
  onNext,
  onConfirmAndNext,
  onReject,
  onPunchSaved,
  onClose,
}) => {
  if (!row) return null;

  const recapHref = walkupRecapHref(row);
  const storeNote = storeChangeNote(row);
  const storeOverride = storeChangeOverrideNote(row);
  const newStoreHref = createdStoreLink(row);
  const programNote = programChangeNote(row);
  const farGeofence =
    row.distanceFromVenueMi != null && row.distanceFromVenueMi > 0.5;
  const geofenceDisplay = walkupGeofenceDisplay(row);

  return (
    <aside
      data-testid="walkup-docked-inspector"
      aria-label={`Inspecting ${row.ambassadorName || "walk-up"}`}
      className="spark-card p-4 xl:sticky xl:top-4 max-h-[calc(100dvh-2rem)] overflow-y-auto space-y-4"
    >
      <div
        className="flex items-start justify-between gap-2 pb-3"
        style={{ borderBottom: "1px solid var(--spark-border)" }}
      >
        <div className="min-w-0">
          <p
            className="label-mini m-0"
            style={{ color: "var(--spark-text-meta)" }}
          >
            Walk-up quick inspect
          </p>
          <h2 className="display text-base font-bold truncate m-0 mt-0.5">
            {row.ambassadorName || "(unnamed)"}
          </h2>
          <div className="flex items-center gap-1.5 flex-wrap mt-1.5">
            {row.isApproved ? (
              <span
                className="text-[11px] font-medium px-2 py-0.5 rounded-full"
                style={{
                  color: "var(--spark-ok-ink)",
                  background: "rgba(var(--spark-accent-rgb),0.1)",
                  border: "1px solid rgba(var(--spark-accent-rgb),0.28)",
                }}
              >
                Auto-approved
              </span>
            ) : (
              <span
                className="text-[11px] font-medium px-2 py-0.5 rounded-full"
                style={{
                  color: "var(--spark-flag-ink)",
                  background: "rgba(239,90,42,0.08)",
                  border: "1px solid rgba(239,90,42,0.28)",
                }}
              >
                Needs review
              </span>
            )}
            {row.isNewAccount ? (
              <span
                className="text-[11px] font-medium px-2 py-0.5 rounded-full"
                style={{
                  color: "var(--spark-text-secondary)",
                  background: "rgba(var(--spark-ink-rgb),0.05)",
                  border: "1px solid var(--spark-border)",
                }}
              >
                New BA
              </span>
            ) : null}
            {row.hasRecap && !row.clockInAt ? (
              <span
                className="text-[11px] font-medium px-2 py-0.5 rounded-full"
                style={{
                  color: "var(--spark-warn-ink)",
                  background: "var(--spark-warn-bg)",
                  border: "1px solid var(--spark-warn-border)",
                }}
              >
                Recap · no punch
              </span>
            ) : row.clockInAt && !row.clockOutAt ? (
              <span
                className="text-[11px] font-medium px-2 py-0.5 rounded-full"
                style={{
                  color: "var(--spark-warn-ink)",
                  background: "var(--spark-warn-bg)",
                  border: "1px solid var(--spark-warn-border)",
                }}
              >
                Open punch
              </span>
            ) : null}
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <QuickPeekQueueStepper
            index={index}
            total={total}
            onPrev={onPrev}
            onNext={onNext}
            prevAriaLabel="Previous walk-up"
            nextAriaLabel="Next walk-up"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close docked inspector"
            className="spark-btn-ghost !px-2 !py-1 text-xs rounded-lg cursor-pointer"
          >
            <X size={13} strokeWidth={2} />
          </button>
        </div>
      </div>

      {/* Brand, Event & Contact */}
      <div className="space-y-2">
        <div>
          <p className="label-mini m-0" style={{ color: "var(--spark-text-meta)" }}>
            Brand &amp; activation
          </p>
          <p className="text-sm font-semibold m-0 mt-0.5">{row.brandName}</p>
          {row.eventUuid ? (
            <Link
              to={`/event/view/${row.eventUuid}`}
              className="inline-flex items-center gap-1 text-xs underline underline-offset-2 mt-0.5 hover:opacity-80"
              style={{ color: "var(--spark-text-secondary)" }}
            >
              <span>{row.eventName}</span>
              <ArrowUpRight size={11} strokeWidth={2} aria-hidden />
            </Link>
          ) : (
            <p
              className="text-xs m-0 mt-0.5"
              style={{ color: "var(--spark-text-secondary)" }}
            >
              {row.eventName}
            </p>
          )}
        </div>

        {(row.ambassadorEmail || row.ambassadorPhone) ? (
          <div className="flex flex-col gap-1 pt-1">
            {row.ambassadorEmail ? (
              <a
                href={`mailto:${row.ambassadorEmail}`}
                className="inline-flex items-center gap-1.5 text-xs mono truncate hover:underline"
                style={{ color: "var(--spark-text-secondary)" }}
              >
                <Mail size={12} strokeWidth={1.75} className="shrink-0" />
                <span className="truncate">{row.ambassadorEmail}</span>
              </a>
            ) : null}
            {row.ambassadorPhone ? (
              <a
                href={`tel:${row.ambassadorPhone}`}
                className="inline-flex items-center gap-1.5 text-xs mono tab-num hover:underline"
                style={{ color: "var(--spark-text-secondary)" }}
              >
                <Phone size={12} strokeWidth={1.75} className="shrink-0" />
                <span>{row.ambassadorPhone}</span>
              </a>
            ) : null}
          </div>
        ) : null}
      </div>

      {/* Punch & Geofence Ledger */}
      <dl
        className="grid grid-cols-2 rounded-xl overflow-hidden m-0"
        style={{
          background: "var(--spark-surface-2)",
          border: "1px solid var(--spark-border)",
        }}
      >
        <div
          className="p-3"
          style={{
            borderBottom: "1px solid var(--spark-border)",
            borderRight: "1px solid var(--spark-border)",
          }}
        >
          <dt className="label-mini" style={{ color: "var(--spark-text-meta)" }}>
            Check in
          </dt>
          <dd className="m-0 mt-1 text-xs font-semibold tab-num">
            {fmtTimestamp(row.clockInAt)}
          </dd>
        </div>
        <div
          className="p-3"
          style={{ borderBottom: "1px solid var(--spark-border)" }}
        >
          <dt className="label-mini" style={{ color: "var(--spark-text-meta)" }}>
            Check out
          </dt>
          <dd className="m-0 mt-1 text-xs font-semibold tab-num">
            {fmtTimestamp(row.clockOutAt)}
          </dd>
        </div>
        <div
          className="p-3"
          style={{ borderRight: "1px solid var(--spark-border)" }}
        >
          <dt className="label-mini" style={{ color: "var(--spark-text-meta)" }}>
            Geofence
          </dt>
          <dd
            title={geofenceDisplay.title}
            className="m-0 mt-1 text-xs font-semibold tab-num inline-flex items-center gap-1"
            style={{
              color:
                row.distanceFromVenueMi == null
                  ? "var(--spark-text-meta)"
                  : farGeofence
                    ? "var(--spark-orange)"
                    : "var(--spark-ok-ink)",
            }}
          >
            <MapPin size={11} strokeWidth={2} aria-hidden />
            <span>{geofenceDisplay.label}</span>
          </dd>
        </div>
        <div className="p-3">
          <dt className="label-mini" style={{ color: "var(--spark-text-meta)" }}>
            Recap
          </dt>
          <dd className="m-0 mt-1 text-xs font-semibold">
            {recapHref ? (
              <Link
                to={recapHref}
                className="inline-flex items-center gap-0.5 underline underline-offset-2"
                style={{ color: "var(--spark-ok-ink)" }}
              >
                <span>Filed recap</span>
                <ArrowUpRight size={11} strokeWidth={2} aria-hidden />
              </Link>
            ) : (
              <span style={{ color: "var(--spark-text-meta)" }}>
                {row.hasRecap ? "Filed" : "Not filed"}
              </span>
            )}
          </dd>
        </div>
      </dl>

      {/* Manual Punch Controls — strictly guarded so SSR tests without ambassadorUuid never invoke Relay hooks */}
      {Boolean(row.eventUuid && row.ambassadorUuid) && row.eventUuid && row.ambassadorUuid ? (
        <div
          data-testid="walkup-inspector-punch-controls"
          className="rounded-xl p-3 space-y-2"
          style={{
            background: "var(--spark-surface-2)",
            border: "1px solid var(--spark-border)",
          }}
        >
          <p className="label-mini m-0" style={{ color: "var(--spark-text-meta)" }}>
            Time clock override
          </p>
          <AdminPunchControls
            eventUuid={row.eventUuid}
            ambassadorUuid={row.ambassadorUuid}
            clockInAt={row.clockInAt}
            clockOutAt={row.clockOutAt}
            onDone={onPunchSaved}
          />
        </div>
      ) : null}

      {/* Store / Program Change Notes */}
      {(storeNote || programNote) ? (
        <div
          className="rounded-xl p-3 space-y-1.5 text-xs"
          style={{
            background: "var(--spark-surface-2)",
            border: "1px solid var(--spark-border)",
            color: "var(--spark-text-secondary)",
          }}
        >
          {storeNote ? <p className="m-0">{storeNote}</p> : null}
          {storeOverride ? (
            <p className="m-0 font-medium" style={{ color: "var(--spark-orange)" }}>
              {storeOverride}
            </p>
          ) : null}
          {newStoreHref ? (
            <p className="m-0">
              New store created by the BA.{" "}
              <Link
                to={newStoreHref}
                className="underline font-medium"
                style={{ color: "var(--spark-text)" }}
              >
                Review store
              </Link>
            </p>
          ) : null}
          {programNote ? <p className="m-0">{programNote}</p> : null}
        </div>
      ) : null}

      {/* Triage Actions */}
      <div
        className="pt-3 space-y-2"
        style={{ borderTop: "1px solid var(--spark-border)" }}
      >
        <div className="flex items-center gap-2">
          {!row.isApproved ? (
            <button
              type="button"
              data-testid="walkup-inspector-confirm-next-btn"
              onClick={() => onConfirmAndNext(row)}
              disabled={busy}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold disabled:opacity-50 cursor-pointer"
              style={{
                background: "var(--spark-lime)",
                color: "var(--spark-on-accent)",
              }}
            >
              <Check size={13} strokeWidth={2.2} aria-hidden />
              <span>Confirm &amp; Next</span>
              <kbd className="mono text-[10px] opacity-75 px-1 rounded border border-current">
                C
              </kbd>
            </button>
          ) : null}
          <button
            type="button"
            data-testid="walkup-inspector-reject-btn"
            onClick={() => onReject(row)}
            disabled={busy}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold disabled:opacity-50 cursor-pointer"
            style={{
              background: "transparent",
              color: "var(--spark-text-secondary)",
              border: "1px solid var(--spark-border)",
              flex: row.isApproved ? 1 : undefined,
            }}
          >
            <X size={13} strokeWidth={2} aria-hidden />
            <span>Reject</span>
            <kbd className="mono text-[10px] opacity-70 px-1 rounded border border-current">
              R
            </kbd>
          </button>
        </div>
        <p
          className="mono text-[10px] text-center m-0"
          style={{ color: "var(--spark-text-meta)" }}
        >
          Shortcuts: j / k step · c confirm · r reject · esc close
        </p>
      </div>
    </aside>
  );
};

export default WalkupQuickInspectPane;
