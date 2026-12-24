import React, { useMemo, useState } from "react";
import { useLazyLoadQuery, useMutation } from "react-relay/hooks";
import { CalendarOff, Clock, Plus, Trash2 } from "lucide-react";
import { useAlertStore } from "@/store/alertStore";
import { AmbassadorAvailabilityQuery } from "@/api/queries/TalentPoolsAndNotesQueries";
import type { TalentPoolsAndNotesQueriesAvailabilityQuery as AvailabilityQueryType } from "@api/queries/__generated__/TalentPoolsAndNotesQueriesAvailabilityQuery.graphql";
import {
  DeleteAmbassadorAvailabilitySlotMutation,
  SetAmbassadorWeeklyAvailabilityMutation,
  UpsertAmbassadorDateOverrideMutation,
} from "@/api/mutations/TalentPoolsAndNotesMutations";
import type { TalentPoolsAndNotesMutationsSetWeeklyAvailabilityMutation as SetWeeklyType } from "@api/mutations/__generated__/TalentPoolsAndNotesMutationsSetWeeklyAvailabilityMutation.graphql";
import type { TalentPoolsAndNotesMutationsUpsertDateOverrideMutation as UpsertOverrideType } from "@api/mutations/__generated__/TalentPoolsAndNotesMutationsUpsertDateOverrideMutation.graphql";
import type { TalentPoolsAndNotesMutationsDeleteAvailabilitySlotMutation as DeleteSlotType } from "@api/mutations/__generated__/TalentPoolsAndNotesMutationsDeleteAvailabilitySlotMutation.graphql";

const WEEKDAYS = [
  { value: 0, label: "Mon" },
  { value: 1, label: "Tue" },
  { value: 2, label: "Wed" },
  { value: 3, label: "Thu" },
  { value: 4, label: "Fri" },
  { value: 5, label: "Sat" },
  { value: 6, label: "Sun" },
];

const labelMini: React.CSSProperties = {
  fontFamily: "var(--font-mono, monospace)",
  fontSize: 12,
  color: "var(--spark-text-meta)",
};

export const BAAvailabilitySection: React.FC<{
  ambassadorId: string;
  /** Goes up with each "Try again", so the retry reaches the server. */
  attempt?: number;
}> = ({ ambassadorId, attempt = 0 }) => {
  const showAlert = useAlertStore((s) => s.showAlert);
  const [fetchKey, setFetchKey] = useState(0);

  // Add weekly window state
  const [weekday, setWeekday] = useState(5); // Saturday default
  const [weeklyStart, setWeeklyStart] = useState("10:00");
  const [weeklyEnd, setWeeklyEnd] = useState("18:00");

  // Date override / blackout state
  const [overrideDate, setOverrideDate] = useState("");
  const [isBlackout, setIsBlackout] = useState(true);
  const [overrideStart, setOverrideStart] = useState("11:00");
  const [overrideEnd, setOverrideEnd] = useState("16:00");
  const [overrideNote, setOverrideNote] = useState("");

  const data = useLazyLoadQuery<AvailabilityQueryType>(
    AmbassadorAvailabilityQuery,
    { ambassadorId },
    {
      fetchPolicy: fetchKey + attempt === 0 ? "store-and-network" : "network-only",
      fetchKey: `${attempt}.${fetchKey}`,
    },
  );

  const [commitSetWeekly, savingWeekly] = useMutation<SetWeeklyType>(
    SetAmbassadorWeeklyAvailabilityMutation,
  );
  const [commitUpsertOverride, savingOverride] = useMutation<UpsertOverrideType>(
    UpsertAmbassadorDateOverrideMutation,
  );
  const [commitDeleteSlot, deletingSlot] = useMutation<DeleteSlotType>(
    DeleteAmbassadorAvailabilitySlotMutation,
  );

  const slots = data.ambassadorAvailability;
  const recurringSlots = useMemo(
    () => slots.filter((s) => s.isRecurring),
    [slots],
  );
  const dateOverrides = useMemo(
    () => slots.filter((s) => !s.isRecurring),
    [slots],
  );

  const handleAddWeeklyWindow = (e: React.FormEvent) => {
    e.preventDefault();
    const nextSlots = [
      ...recurringSlots
        .filter((s) => s.weekday != null)
        .map((s) => ({
          weekday: s.weekday as number,
          startTime: s.startTime.slice(0, 5),
          endTime: s.endTime.slice(0, 5),
          note: s.note || null,
        })),
      {
        weekday,
        startTime: weeklyStart,
        endTime: weeklyEnd,
        note: null,
      },
    ];
    commitSetWeekly({
      variables: { ambassadorId, slots: nextSlots },
      onCompleted: (res) => {
        const out = res.setAmbassadorWeeklyAvailability;
        if (!out.success) {
          showAlert(out.message || "Could not update weekly availability.", "error");
          return;
        }
        setFetchKey((k) => k + 1);
        showAlert("Weekly availability updated.", "success");
      },
      onError: (err) => showAlert(err.message, "error"),
    });
  };

  const handleSaveDateOverride = (e: React.FormEvent) => {
    e.preventDefault();
    if (!overrideDate) return;
    commitUpsertOverride({
      variables: {
        ambassadorId,
        dateStr: overrideDate,
        isBlackout,
        startTime: isBlackout ? null : overrideStart,
        endTime: isBlackout ? null : overrideEnd,
        note: overrideNote.trim() || null,
      },
      onCompleted: (res) => {
        const out = res.upsertAmbassadorDateOverride;
        if (!out.success) {
          showAlert(out.message || "Could not save date override.", "error");
          return;
        }
        setOverrideDate("");
        setOverrideNote("");
        setFetchKey((k) => k + 1);
        showAlert(
          isBlackout ? "Blackout date saved." : "Date availability saved.",
          "success",
        );
      },
      onError: (err) => showAlert(err.message, "error"),
    });
  };

  const handleDeleteSlot = (slotId: string) => {
    commitDeleteSlot({
      variables: { slotId },
      onCompleted: (res) => {
        if (!res.deleteAmbassadorAvailabilitySlot.success) {
          showAlert(
            res.deleteAmbassadorAvailabilitySlot.message || "Could not remove slot.",
            "error",
          );
          return;
        }
        setFetchKey((k) => k + 1);
        showAlert("Availability slot removed.", "success");
      },
      onError: (err) => showAlert(err.message, "error"),
    });
  };

  return (
    <div className="mt-5 space-y-3">
      <p style={labelMini} className="inline-flex items-center gap-1.5">
        <Clock size={12} /> Availability &amp; blackouts · {slots.length}
      </p>

      {/* Weekly recurring schedule */}
      <div
        className="spark-card p-3 space-y-2.5"
        style={{ border: "1px solid var(--spark-border)" }}
      >
        <p className="text-xs font-semibold m-0">Weekly recurring windows</p>
        {recurringSlots.length === 0 ? (
          <p className="text-xs m-0" style={{ color: "var(--spark-text-meta)" }}>
            No recurring windows set (treated as open during shift matching).
          </p>
        ) : (
          <div className="flex flex-wrap gap-1.5">
            {recurringSlots.map((s) => (
              <span
                key={s.id}
                className="chip chip-sm chip-lime inline-flex items-center gap-1.5"
              >
                <span>
                  {s.weekdayLabel} {s.startTime.slice(0, 5)}–{s.endTime.slice(0, 5)}
                </span>
                <button
                  type="button"
                  disabled={deletingSlot}
                  onClick={() => handleDeleteSlot(s.id)}
                  aria-label="Remove weekly window"
                  className="opacity-70 hover:opacity-100 cursor-pointer"
                  style={{ background: "none", border: "none", padding: 0, color: "inherit" }}
                >
                  <Trash2 size={10} />
                </button>
              </span>
            ))}
          </div>
        )}

        <form onSubmit={handleAddWeeklyWindow} className="flex flex-wrap items-center gap-2 pt-1">
          <select
            value={weekday}
            onChange={(e) => setWeekday(Number(e.target.value))}
            aria-label="Day of week"
            className="rounded-lg px-2 py-1 text-xs"
            style={{
              background: "var(--spark-bg)",
              border: "1px solid var(--spark-border)",
              color: "var(--spark-text)",
            }}
          >
            {WEEKDAYS.map((w) => (
              <option key={w.value} value={w.value}>
                {w.label}
              </option>
            ))}
          </select>
          <input
            type="time"
            value={weeklyStart}
            onChange={(e) => setWeeklyStart(e.target.value)}
            aria-label="Start time"
            className="rounded-lg px-2 py-1 text-xs"
            style={{
              background: "var(--spark-bg)",
              border: "1px solid var(--spark-border)",
              color: "var(--spark-text)",
            }}
          />
          <span className="text-xs" style={{ color: "var(--spark-text-meta)" }}>
            to
          </span>
          <input
            type="time"
            value={weeklyEnd}
            onChange={(e) => setWeeklyEnd(e.target.value)}
            aria-label="End time"
            className="rounded-lg px-2 py-1 text-xs"
            style={{
              background: "var(--spark-bg)",
              border: "1px solid var(--spark-border)",
              color: "var(--spark-text)",
            }}
          />
          <button
            type="submit"
            disabled={savingWeekly}
            className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold cursor-pointer disabled:opacity-50"
            style={{
              background: "var(--spark-surface-2)",
              border: "1px solid var(--spark-border)",
              color: "var(--spark-text)",
            }}
          >
            <Plus size={11} />
            {savingWeekly ? "Saving…" : "Add window"}
          </button>
        </form>
      </div>

      {/* One-off date overrides / blackouts */}
      <div
        className="spark-card p-3 space-y-2.5"
        style={{ border: "1px solid var(--spark-border)" }}
      >
        <p className="text-xs font-semibold m-0 inline-flex items-center gap-1.5">
          <CalendarOff size={12} /> Date blackouts &amp; overrides
        </p>
        {dateOverrides.length > 0 ? (
          <div className="space-y-1.5">
            {dateOverrides.map((s) => (
              <div
                key={s.id}
                className="flex items-center justify-between gap-2 text-xs rounded-lg px-2.5 py-1.5"
                style={{
                  background: "var(--spark-surface-2)",
                  border: "1px solid var(--spark-border)",
                }}
              >
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-semibold tab-num">{s.date}</span>
                  <span
                    className={
                      s.isBlackout
                        ? "chip chip-sm chip-orange"
                        : "chip chip-sm chip-sky"
                    }
                  >
                    {s.isBlackout
                      ? "Blackout (Unavailable)"
                      : `${s.startTime.slice(0, 5)}–${s.endTime.slice(0, 5)}`}
                  </span>
                  {s.note ? (
                    <span style={{ color: "var(--spark-text-meta)" }}>{s.note}</span>
                  ) : null}
                </div>
                <button
                  type="button"
                  disabled={deletingSlot}
                  onClick={() => handleDeleteSlot(s.id)}
                  aria-label="Delete date override"
                  className="p-1 opacity-70 hover:opacity-100 cursor-pointer"
                  style={{ background: "none", border: "none", color: "var(--spark-orange)" }}
                >
                  <Trash2 size={11} />
                </button>
              </div>
            ))}
          </div>
        ) : null}

        <form onSubmit={handleSaveDateOverride} className="flex flex-wrap items-center gap-2">
          <input
            type="date"
            value={overrideDate}
            onChange={(e) => setOverrideDate(e.target.value)}
            aria-label="Override date"
            className="rounded-lg px-2 py-1 text-xs"
            style={{
              background: "var(--spark-bg)",
              border: "1px solid var(--spark-border)",
              color: "var(--spark-text)",
            }}
            required
          />
          <label className="inline-flex items-center gap-1.5 text-xs cursor-pointer">
            <input
              type="checkbox"
              checked={isBlackout}
              onChange={(e) => setIsBlackout(e.target.checked)}
            />
            <span>Full-day blackout</span>
          </label>
          {!isBlackout ? (
            <>
              <input
                type="time"
                value={overrideStart}
                onChange={(e) => setOverrideStart(e.target.value)}
                aria-label="Override start time"
                className="rounded-lg px-2 py-1 text-xs"
                style={{
                  background: "var(--spark-bg)",
                  border: "1px solid var(--spark-border)",
                  color: "var(--spark-text)",
                }}
              />
              <input
                type="time"
                value={overrideEnd}
                onChange={(e) => setOverrideEnd(e.target.value)}
                aria-label="Override end time"
                className="rounded-lg px-2 py-1 text-xs"
                style={{
                  background: "var(--spark-bg)",
                  border: "1px solid var(--spark-border)",
                  color: "var(--spark-text)",
                }}
              />
            </>
          ) : null}
          <input
            type="text"
            value={overrideNote}
            onChange={(e) => setOverrideNote(e.target.value)}
            placeholder="Reason (optional)…"
            className="flex-1 min-w-[120px] rounded-lg px-2 py-1 text-xs"
            style={{
              background: "var(--spark-bg)",
              border: "1px solid var(--spark-border)",
              color: "var(--spark-text)",
            }}
          />
          <button
            type="submit"
            disabled={savingOverride || !overrideDate}
            className="rounded-lg px-3 py-1 text-xs font-semibold cursor-pointer disabled:opacity-50"
            style={{
              background: isBlackout ? "var(--spark-orange)" : "var(--spark-lime)",
              color: isBlackout ? "#ffffff" : "var(--spark-on-accent)",
            }}
          >
            {savingOverride ? "Saving…" : isBlackout ? "Add blackout" : "Save date"}
          </button>
        </form>
      </div>
    </div>
  );
};

export default BAAvailabilitySection;
