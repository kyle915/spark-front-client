import { useMemo, useState } from "react";
import { useMutation } from "react-relay/hooks";
import { Calendar, CheckCircle2, X } from "lucide-react";
import { BulkRescheduleEventsMutation } from "@/api/mutations/BulkRescheduleEventsMutation";
import type { BulkRescheduleEventsMutation as BulkRescheduleMutationType } from "@api/mutations/__generated__/BulkRescheduleEventsMutation.graphql";
import SparkOverlay from "@/shared/SparkOverlay";
import { useAlertStore } from "@/store/alertStore";
import {
  MAX_BULK_DELTA_DAYS,
  MAX_BULK_RESCHEDULE_EVENTS,
  MIN_BULK_DELTA_DAYS,
  formatBulkRescheduleSummary,
  validateBulkDeltaDays,
  validateBulkTargetDate,
} from "./bulkRescheduleHelpers";

type Mode = "delta" | "target";

type ResultSummary = {
  success: boolean;
  movedCount: number;
  skippedCount: number;
  skippedReasons: ReadonlyArray<string>;
  headline: string;
};

const QUICK_SHIFTS: ReadonlyArray<{ label: string; days: number }> = [
  { label: "+7 days (1 week)", days: 7 },
  { label: "+14 days", days: 14 },
  { label: "-7 days", days: -7 },
];

export type BulkRescheduleModalProps = {
  eventIds: ReadonlyArray<string>;
  onClose: () => void;
  onMoved: () => void;
};

export const BulkRescheduleModal: React.FC<BulkRescheduleModalProps> = ({
  eventIds,
  onClose,
  onMoved,
}) => {
  const showAlert = useAlertStore((s) => s.showAlert);
  const [commitReschedule, inFlight] =
    useMutation<BulkRescheduleMutationType>(BulkRescheduleEventsMutation);

  const uniqueEventIds = useMemo(
    () => Array.from(new Set(eventIds.map((id) => id.trim()).filter(Boolean))),
    [eventIds],
  );
  const count = uniqueEventIds.length;
  const overLimit = count > MAX_BULK_RESCHEDULE_EVENTS;

  const [mode, setMode] = useState<Mode>("delta");
  const [deltaInput, setDeltaInput] = useState<string>("7");
  const [targetDate, setTargetDate] = useState<string>("");
  const [reason, setReason] = useState<string>("");
  const [formError, setFormError] = useState<string | null>(null);
  const [resultSummary, setResultSummary] = useState<ResultSummary | null>(null);

  const handleClose = () => {
    if (inFlight) return;
    if (resultSummary && resultSummary.movedCount > 0) {
      onMoved();
    }
    onClose();
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (inFlight || count === 0 || overLimit) return;
    setFormError(null);

    let deltaDays: number | null = null;
    let resolvedTargetDate: string | null = null;

    if (mode === "delta") {
      const check = validateBulkDeltaDays(deltaInput);
      if (!check.ok) {
        setFormError(check.error);
        return;
      }
      deltaDays = check.value;
    } else {
      const check = validateBulkTargetDate(targetDate);
      if (!check.ok) {
        setFormError(check.error);
        return;
      }
      resolvedTargetDate = check.value;
    }

    commitReschedule({
      variables: {
        input: {
          eventIds: uniqueEventIds,
          deltaDays,
          targetDate: resolvedTargetDate,
          reason: reason.trim() || null,
        },
      },
      onCompleted: (resp) => {
        const payload = resp.bulkRescheduleEvents;
        const movedCount = payload?.movedCount ?? 0;
        const skippedCount = payload?.skippedCount ?? 0;
        const skippedReasons = (payload?.skippedReasons ?? []).filter(
          (line): line is string => Boolean(line && line.trim()),
        );
        const headline = formatBulkRescheduleSummary({
          movedCount,
          skippedCount,
          message: payload?.message,
        });

        if (payload?.success && skippedReasons.length === 0) {
          showAlert(headline, "success");
          onMoved();
          onClose();
          return;
        }

        if (movedCount > 0) {
          showAlert(headline, "warning");
        } else if (!payload?.success && skippedReasons.length === 0) {
          setFormError(payload?.message || "Could not reschedule selected events.");
          return;
        }

        setResultSummary({
          success: Boolean(payload?.success),
          movedCount,
          skippedCount,
          skippedReasons,
          headline,
        });
      },
      onError: (err) => {
        setFormError(err.message || "Could not reschedule selected events.");
      },
    });
  };

  return (
    <SparkOverlay
      onClose={handleClose}
      saving={inFlight}
      size="md"
      label="Shift event dates"
    >
      <div
        className="spark-card overflow-hidden"
        style={{
          background: "var(--spark-surface)",
          border: "none",
          boxShadow: "none",
        }}
      >
        <div
          className="flex items-start justify-between gap-3 px-5 py-4"
          style={{ borderBottom: "1px solid var(--spark-border)" }}
        >
          <div>
            <p
              className="mono text-[10px] mb-1 uppercase"
              style={{
                letterSpacing: "0.16em",
                color: "var(--spark-text-meta)",
              }}
            >
              Bulk reschedule
            </p>
            <h2
              className="display text-lg font-bold m-0"
              style={{ color: "var(--spark-text)" }}
            >
              Shift dates for{" "}
              <span className="tab-num">
                {count} {count === 1 ? "event" : "events"}
              </span>
            </h2>
            <p
              className="text-xs mt-1 m-0"
              style={{ color: "var(--spark-text-secondary)" }}
            >
              Preserves each venue&apos;s local start and end times across time zones.
            </p>
          </div>
          <button
            type="button"
            disabled={inFlight}
            onClick={handleClose}
            aria-label="Close bulk reschedule dialog"
            className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-transparent border-0 cursor-pointer disabled:opacity-50"
            style={{ color: "var(--spark-text-meta)" }}
          >
            <X size={16} strokeWidth={2} aria-hidden />
          </button>
        </div>

        {resultSummary ? (
          <div className="p-5 space-y-4">
            <div
              className="rounded-xl p-4 space-y-2"
              style={{
                background:
                  resultSummary.movedCount > 0
                    ? "var(--spark-warn-bg)"
                    : "var(--spark-danger-bg)",
                border: `1px solid ${
                  resultSummary.movedCount > 0
                    ? "var(--spark-warn-border)"
                    : "var(--spark-danger-border)"
                }`,
              }}
            >
              <div className="flex items-center gap-2">
                <CheckCircle2
                  size={16}
                  strokeWidth={2}
                  style={{
                    color:
                      resultSummary.movedCount > 0
                        ? "var(--spark-warn-badge-ink)"
                        : "var(--spark-danger-ink)",
                    flexShrink: 0,
                  }}
                  aria-hidden
                />
                <p
                  className="text-sm font-semibold m-0 tab-num"
                  style={{
                    color:
                      resultSummary.movedCount > 0
                        ? "var(--spark-warn-badge-ink)"
                        : "var(--spark-danger-ink)",
                  }}
                >
                  {resultSummary.headline}
                </p>
              </div>
              {resultSummary.skippedReasons.length > 0 ? (
                <ul
                  className="m-0 pl-5 space-y-1 text-xs"
                  style={{ color: "var(--spark-text-secondary)" }}
                >
                  {resultSummary.skippedReasons.map((item, idx) => (
                    <li key={idx}>{item}</li>
                  ))}
                </ul>
              ) : null}
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={handleClose}
                className="spark-btn-primary px-4 py-2 rounded-xl text-sm font-semibold cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="p-5 space-y-4">
            {overLimit ? (
              <div
                role="alert"
                className="rounded-xl p-3 text-xs font-medium"
                style={{
                  background: "var(--spark-danger-bg)",
                  border: "1px solid var(--spark-danger-border)",
                  color: "var(--spark-danger-ink)",
                }}
              >
                Bulk reschedule supports up to {MAX_BULK_RESCHEDULE_EVENTS} events
                at once. Deselect {count - MAX_BULK_RESCHEDULE_EVENTS} to continue.
              </div>
            ) : null}

            <div
              className="flex items-center gap-1 p-1 rounded-xl"
              role="tablist"
              aria-label="Reschedule mode"
              style={{
                background: "var(--spark-surface-2)",
                border: "1px solid var(--spark-border)",
              }}
            >
              {(
                [
                  { id: "delta", label: "Shift by days" },
                  { id: "target", label: "Move all to one date" },
                ] as const
              ).map((tab) => {
                const active = mode === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => {
                      setMode(tab.id);
                      setFormError(null);
                    }}
                    className="flex-1 rounded-lg px-3 py-2 text-xs font-semibold transition cursor-pointer"
                    style={{
                      background: active ? "var(--spark-surface)" : "transparent",
                      color: active
                        ? "var(--spark-text)"
                        : "var(--spark-text-meta)",
                      border: active
                        ? "1px solid var(--spark-border)"
                        : "1px solid transparent",
                    }}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {mode === "delta" ? (
              <div className="space-y-3">
                <div className="flex flex-wrap gap-2">
                  {QUICK_SHIFTS.map((preset) => {
                    const selected =
                      deltaInput.trim() === String(preset.days) ||
                      deltaInput.trim() === `+${preset.days}`;
                    return (
                      <button
                        key={preset.days}
                        type="button"
                        onClick={() => {
                          setDeltaInput(String(preset.days));
                          setFormError(null);
                        }}
                        className="px-3 py-1.5 rounded-lg text-xs font-semibold tab-num cursor-pointer transition"
                        style={{
                          background: selected
                            ? "var(--spark-ok-bg)"
                            : "var(--spark-surface-2)",
                          color: selected
                            ? "var(--spark-ok-ink)"
                            : "var(--spark-text)",
                          border: `1px solid ${
                            selected
                              ? "var(--spark-ok-border)"
                              : "var(--spark-border)"
                          }`,
                        }}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>
                <div>
                  <label
                    htmlFor="bulk-reschedule-delta"
                    className="mono text-[10px] uppercase block mb-1.5"
                    style={{
                      letterSpacing: "0.14em",
                      color: "var(--spark-text-meta)",
                    }}
                  >
                    Days to shift ({MIN_BULK_DELTA_DAYS} to +{MAX_BULK_DELTA_DAYS})
                  </label>
                  <input
                    id="bulk-reschedule-delta"
                    type="number"
                    min={MIN_BULK_DELTA_DAYS}
                    max={MAX_BULK_DELTA_DAYS}
                    step={1}
                    value={deltaInput}
                    onChange={(e) => {
                      setDeltaInput(e.target.value);
                      setFormError(null);
                    }}
                    placeholder="e.g. 7 or -7"
                    className="w-full rounded-xl px-3.5 py-2.5 text-sm tab-num"
                    style={{
                      background: "var(--spark-surface-2)",
                      border: "1px solid var(--spark-border)",
                      color: "var(--spark-text)",
                      outline: "none",
                    }}
                  />
                  <p
                    className="text-xs mt-1 m-0"
                    style={{ color: "var(--spark-text-meta)" }}
                  >
                    Positive numbers move dates forward; negative numbers move dates earlier.
                  </p>
                </div>
              </div>
            ) : (
              <div>
                <label
                  htmlFor="bulk-reschedule-target-date"
                  className="mono text-[10px] uppercase block mb-1.5"
                  style={{
                    letterSpacing: "0.14em",
                    color: "var(--spark-text-meta)",
                  }}
                >
                  Target date
                </label>
                <input
                  id="bulk-reschedule-target-date"
                  type="date"
                  value={targetDate}
                  onClick={(e) => {
                    try {
                      e.currentTarget.showPicker?.();
                    } catch {
                      /* browser disallows programmatic showPicker */
                    }
                  }}
                  onChange={(e) => {
                    setTargetDate(e.target.value);
                    setFormError(null);
                  }}
                  className="w-full rounded-xl px-3.5 py-2.5 text-sm tab-num"
                  style={{
                    background: "var(--spark-surface-2)",
                    border: "1px solid var(--spark-border)",
                    color: "var(--spark-text)",
                    outline: "none",
                  }}
                />
                <p
                  className="text-xs mt-1 m-0"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  All selected events move onto this calendar date while keeping their scheduled hours.
                </p>
              </div>
            )}

            <div>
              <label
                htmlFor="bulk-reschedule-reason"
                className="mono text-[10px] uppercase block mb-1.5"
                style={{
                  letterSpacing: "0.14em",
                  color: "var(--spark-text-meta)",
                }}
              >
                Reason (optional)
              </label>
              <input
                id="bulk-reschedule-reason"
                type="text"
                maxLength={500}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Store requested new weekend"
                className="w-full rounded-xl px-3.5 py-2.5 text-sm"
                style={{
                  background: "var(--spark-surface-2)",
                  border: "1px solid var(--spark-border)",
                  color: "var(--spark-text)",
                  outline: "none",
                }}
              />
            </div>

            {formError ? (
              <p
                role="alert"
                className="text-xs font-medium m-0 rounded-lg px-3 py-2"
                style={{
                  background: "var(--spark-danger-bg)",
                  border: "1px solid var(--spark-danger-border)",
                  color: "var(--spark-danger-ink)",
                }}
              >
                {formError}
              </p>
            ) : null}

            <div
              className="pt-3 flex items-center justify-end gap-2"
              style={{ borderTop: "1px solid var(--spark-hairline)" }}
            >
              <button
                type="button"
                disabled={inFlight}
                onClick={handleClose}
                className="spark-btn-ghost px-4 py-2 rounded-xl text-sm font-semibold cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={inFlight || count === 0 || overLimit}
                className="spark-btn-primary px-4 py-2 rounded-xl text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Calendar size={14} strokeWidth={2} aria-hidden />
                <span className="tab-num">
                  {inFlight
                    ? "Shifting…"
                    : `Shift ${count} ${count === 1 ? "event" : "events"}`}
                </span>
              </button>
            </div>
          </form>
        )}
      </div>
    </SparkOverlay>
  );
};

export default BulkRescheduleModal;
