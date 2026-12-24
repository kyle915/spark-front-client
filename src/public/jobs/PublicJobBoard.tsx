/**
 * Public BA job board (`/jobs/:token`) and signed self-serve shift release
 * (`/jobs/:token?release=<sig>` or `/jobs/release/:releaseToken`).
 *
 * BAs tick the gigs they can work, leave name / cell / email, and are booked
 * on the spot. Public listings never expose street addresses or other BAs'
 * details; once booked, the confirmation panel offers instant `.ics` download,
 * Google / Apple Calendar links (with `CLIENT_ORIGIN` check-in + training
 * links), and signed self-serve shift release (`>36h` instant release; `<=36h`
 * guardrail + urgent staffing ops escalation).
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, FormEvent } from "react";
import { useParams, useSearchParams } from "react-router";
import { apiOrigin } from "@/api/httpClient";
import { TenantLogo } from "@/layout/TenantLogo.tsx";
import PublicDeadLink from "@/public/PublicDeadLink";
import PublicPaperAppearanceGuard from "@/public/PublicPaperAppearanceGuard";
import { inkOnAccent, safeButtonAccent } from "@/components/pages/checkin/checkinStyles";
import {
  formatStorePlaybookBenchmark,
  normalizeStorePlaybook,
} from "@/components/pages/checkin/storePrepKit";
import {
  buildAppleCalendarHref,
  buildGoogleCalendarUrl,
  downloadShiftsIcs,
  resolveShiftCheckinUrl,
  resolveShiftTrainingUrl,
  suggestIcsFilename,
} from "./shiftCalendar";
import type { BookedShiftCalendarData } from "./shiftCalendar";
import {
  formatEstimatedPayout,
  formatHourlyRate,
  formatShiftKindLabel,
  parseReferralCodeParam,
} from "./jobBoardFormatters";

const IGNITE_HOME = "https://igniteproductions.co";
const FALLBACK_ACCENT = "#C4D82E";
const ORANGE = "#ab3a0c";
const BA_CONTACT_STORAGE_KEY = "spark_public_job_board_ba_contact";
const BA_CONTACT_TTL_MS = 14 * 24 * 60 * 60 * 1000;

type SavedBaContact = {
  name: string;
  phone: string;
  email: string;
  savedAt?: number;
};

function loadSavedBaContact(): SavedBaContact | null {
  if (typeof window === "undefined" || typeof window.localStorage === "undefined") {
    return null;
  }
  try {
    const raw = window.localStorage.getItem(BA_CONTACT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedBaContact> | null;
    if (!parsed || typeof parsed !== "object") return null;
    if (
      typeof parsed.savedAt === "number" &&
      Number.isFinite(parsed.savedAt) &&
      Date.now() - parsed.savedAt > BA_CONTACT_TTL_MS
    ) {
      window.localStorage.removeItem(BA_CONTACT_STORAGE_KEY);
      return null;
    }
    const name = typeof parsed.name === "string" ? parsed.name.trim() : "";
    const phone = typeof parsed.phone === "string" ? formatPhone(parsed.phone) : "";
    const email = typeof parsed.email === "string" ? parsed.email.trim() : "";
    if (!name && !phone && !email) return null;
    return { name, phone, email };
  } catch {
    return null;
  }
}

function persistSavedBaContact(contact: SavedBaContact): boolean {
  if (typeof window === "undefined" || typeof window.localStorage === "undefined") {
    return false;
  }
  try {
    window.localStorage.setItem(
      BA_CONTACT_STORAGE_KEY,
      JSON.stringify({ ...contact, savedAt: Date.now() }),
    );
    return true;
  } catch {
    return false;
  }
}

function clearSavedBaContact(): void {
  if (typeof window === "undefined" || typeof window.localStorage === "undefined") {
    return;
  }
  try {
    window.localStorage.removeItem(BA_CONTACT_STORAGE_KEY);
  } catch {
    // Ignore storage failures (e.g., Safari private mode).
  }
}

function resolveGigEstimatedPayout(gig: PublicGig): number | null {
  if (
    typeof gig.estimatedPayout === "number" &&
    Number.isFinite(gig.estimatedPayout) &&
    gig.estimatedPayout > 0
  ) {
    return gig.estimatedPayout;
  }
  if (
    typeof gig.hourlyRate === "number" &&
    Number.isFinite(gig.hourlyRate) &&
    gig.hourlyRate > 0 &&
    typeof gig.durationHours === "number" &&
    Number.isFinite(gig.durationHours) &&
    gig.durationHours > 0
  ) {
    return gig.hourlyRate * gig.durationHours;
  }
  return null;
}

function formatTotalEstimatedPayout(total: number): string {
  const formatted = Number.isInteger(total) ? String(total) : total.toFixed(2);
  return `Est. $${formatted} total`;
}

type Brand = {
  name: string;
  label: string;
  tagline?: string | null;
  trainingUrl?: string | null;
  primaryColor: string | null;
  image: string | null;
  logoUrl: string | null;
  requestUrlName: string | null;
};

export type PublicGig = {
  id: string;
  startsAt: string;
  dateLabel: string;
  timeLabel: string;
  market: string;
  venue: string;
  typeLabel: string;
  shiftKind?: string | null;
  sampling: string;
  skus: string[];
  brief: string;
  openShifts: number;
  spotsLeft: number;
  full: boolean;
  hourlyRate?: number | null;
  durationHours?: number | null;
  estimatedPayout?: number | null;
  waitlistCount?: number | null;
};

type Gig = PublicGig;

export type WaitlistConfirmation = {
  status: string;
  message: string;
  waitlistCount: number;
};

type BoardTrainingHub = {
  code: string;
  url: string;
  title: string;
  hasQuiz: boolean;
  enforcementMode: string;
  requiredCredentials: Array<{ docType: string; label: string }>;
};

type BoardPayload = {
  brand: Brand;
  gigs: Gig[];
  markets: string[];
  contactEmail: string;
  trainingHub?: BoardTrainingHub | null;
};

type ResultStatus =
  | "booked"
  | "already"
  | "full"
  | "conflict"
  | "unavailable"
  | "training_required"
  | "credential_required";

export type ApplyResult = {
  id: string;
  status: ResultStatus;
  message: string;
  label?: string;
  trainingUrl?: string;
  missingCredentials?: string[];
  icsDownloadUrl?: string | null;
  shift?: BookedShiftCalendarData;
};

export type ShiftReleaseStatus =
  | "can_release"
  | "urgent_window"
  | "already_released"
  | "already_started"
  | "released"
  | "escalated";

export type ShiftReleasePayload = {
  brandLabel: string;
  typeLabel: string;
  venue: string;
  dateLabel: string;
  timeLabel: string;
  startsAt: string;
  hoursUntilStart: number;
  minLeadHours: number;
  baFirstName: string;
  status: ShiftReleaseStatus;
  canSelfRelease: boolean;
  contactEmail: string;
  supportPhone: string;
  supportPhoneHref: string;
  boardToken: string | null;
  spotReopened?: boolean;
  message?: string;
};

function formatPhone(raw: string): string {
  const digits = raw.replace(/\D/g, "").replace(/^1(?=\d{10})/, "").slice(0, 10);
  if (digits.length <= 3) return digits;
  if (digits.length <= 6) return `(${digits.slice(0, 3)}) ${digits.slice(3)}`;
  return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`;
}

function validPhone(raw: string): boolean {
  const digits = raw.replace(/\D/g, "").replace(/^1(?=\d{10})/, "");
  return digits.length === 10 && !/^[01]/.test(digits) && !/^[01]/.test(digits.slice(3));
}

function spotsCopy(gig: Gig): string {
  if (gig.full) return "Full";
  return `${gig.spotsLeft} of ${gig.openShifts} open`;
}

function GigBadgesRow({ gig }: { gig: Gig }) {
  const kindLabel = formatShiftKindLabel(gig.shiftKind);
  const rateLabel = formatHourlyRate(gig.hourlyRate);
  const payoutLabel = formatEstimatedPayout(gig.estimatedPayout);
  if (!kindLabel && !rateLabel && !payoutLabel) return null;
  return (
    <span
      style={{
        display: "flex",
        flexWrap: "wrap",
        gap: 6,
        marginTop: 8,
        alignItems: "center",
      }}
    >
      {rateLabel ? (
        <span
          style={{
            ...pill,
            background: "#171a1c",
            color: "#ffffff",
            fontVariantNumeric: "tabular-nums",
          }}
        >
          {rateLabel}
        </span>
      ) : null}
      {payoutLabel ? (
        <span
          style={{
            ...pill,
            background: "#f0fdf4",
            color: "#166534",
            border: "1px solid #bbf7d0",
            fontVariantNumeric: "tabular-nums",
          }}
        >
          {payoutLabel}
        </span>
      ) : null}
      {kindLabel ? (
        <span
          style={{
            ...pill,
            background: "#f2f4f4",
            color: "#434a4e",
            border: "1px solid #e1e5e6",
          }}
        >
          {kindLabel}
        </span>
      ) : null}
    </span>
  );
}

export function PublicGigCard({
  gig,
  selected,
  accent = FALLBACK_ACCENT,
  ink = "#171a1c",
  onToggle,
  waitlistOpen = false,
  waitlistConfirmation = null,
  waitlistSubmitting = false,
  waitlistError = "",
  waitlistName = "",
  waitlistPhone = "",
  waitlistEmail = "",
  waitlistNote = "",
  onOpenWaitlist,
  onCancelWaitlist,
  onChangeWaitlistName,
  onChangeWaitlistPhone,
  onChangeWaitlistEmail,
  onChangeWaitlistNote,
  onSubmitWaitlist,
}: {
  gig: PublicGig;
  selected: boolean;
  accent?: string;
  ink?: string;
  onToggle: (gig: PublicGig) => void;
  waitlistOpen?: boolean;
  waitlistConfirmation?: WaitlistConfirmation | null;
  waitlistSubmitting?: boolean;
  waitlistError?: string;
  waitlistName?: string;
  waitlistPhone?: string;
  waitlistEmail?: string;
  waitlistNote?: string;
  onOpenWaitlist?: (gigId: string) => void;
  onCancelWaitlist?: () => void;
  onChangeWaitlistName?: (value: string) => void;
  onChangeWaitlistPhone?: (value: string) => void;
  onChangeWaitlistEmail?: (value: string) => void;
  onChangeWaitlistNote?: (value: string) => void;
  onSubmitWaitlist?: (e: FormEvent, gig: PublicGig) => void;
}) {
  const detailsBody = (
    <span style={{ flex: 1, minWidth: 0 }}>
      <span style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "baseline" }}>
        <span style={{ fontSize: 16, fontWeight: 700 }}>{gig.dateLabel}</span>
        <span
          style={{
            ...pill,
            background: gig.full ? "#f2f4f4" : "#f0fdf4",
            color: gig.full ? "#5b6469" : "#166534",
          }}
        >
          {spotsCopy(gig)}
        </span>
      </span>
      <span style={{ display: "block", fontSize: 14, color: "#434a4e", marginTop: 2 }}>
        {gig.timeLabel}
      </span>
      <span style={{ display: "block", fontSize: 15, fontWeight: 600, marginTop: 8 }}>
        {gig.venue}
      </span>
      <span style={{ display: "block", fontSize: 13, color: "#5b6469", marginTop: 2 }}>
        {[gig.market, gig.typeLabel, gig.sampling ? `${gig.sampling} samples` : ""]
          .filter(Boolean)
          .join(" · ")}
      </span>
      <GigBadgesRow gig={gig} />
      {gig.skus.length ? (
        <span style={{ display: "block", fontSize: 13, color: "#5b6469", marginTop: 6 }}>
          {gig.skus.join(", ")}
        </span>
      ) : null}
      {gig.brief ? <span style={brief}>{gig.brief}</span> : null}
    </span>
  );

  if (!gig.full) {
    return (
      <button
        type="button"
        onClick={() => onToggle(gig)}
        aria-pressed={selected}
        style={{
          ...gigCard,
          borderColor: selected ? accent : "#e1e5e6",
          boxShadow: selected ? `0 0 0 2px ${accent}` : gigCard.boxShadow,
          cursor: "pointer",
        }}
      >
        <span style={{ display: "flex", gap: 14, alignItems: "flex-start" }}>
          <span
            aria-hidden
            style={{
              ...check,
              background: selected ? accent : "#fff",
              borderColor: selected ? accent : "#d5d9da",
              color: ink,
            }}
          >
            {selected ? "✓" : ""}
          </span>
          {detailsBody}
        </span>
      </button>
    );
  }

  const effectiveWaitlistCount =
    waitlistConfirmation?.waitlistCount ?? gig.waitlistCount ?? 0;

  return (
    <div
      style={{
        ...gigCard,
        background: "#fbfcfc",
        borderColor: waitlistConfirmation ? "#86efac" : "#e1e5e6",
      }}
    >
      <div style={{ display: "flex", gap: 14, alignItems: "flex-start", opacity: 0.94 }}>
        <span
          aria-hidden
          style={{
            ...check,
            background: "#f2f4f4",
            borderColor: "#d5d9da",
            color: "#8a9397",
          }}
        >
          —
        </span>
        {detailsBody}
      </div>

      <div
        style={{
          marginTop: 12,
          paddingTop: 12,
          borderTop: "1px solid #e9eced",
        }}
      >
        {waitlistConfirmation ? (
          <div
            role="status"
            style={{
              padding: "10px 12px",
              borderRadius: "var(--spark-radius-control)",
              background: "#f0fdf4",
              border: "1px solid #86efac",
              color: "#166534",
              fontSize: 13,
              lineHeight: 1.45,
            }}
          >
            <div style={{ fontWeight: 700 }}>
              {waitlistConfirmation.status === "already_waitlisted"
                ? "Already on backup waitlist"
                : "You're on the backup waitlist"}
            </div>
            <div style={{ marginTop: 2 }}>{waitlistConfirmation.message}</div>
            {effectiveWaitlistCount > 0 ? (
              <div style={{ marginTop: 4, fontSize: 12, fontWeight: 600 }}>
                {effectiveWaitlistCount} on waitlist
              </div>
            ) : null}
          </div>
        ) : waitlistOpen ? (
          <form
            onSubmit={(e) => onSubmitWaitlist?.(e, gig)}
            noValidate
            style={{
              background: "#ffffff",
              border: "1px solid #e1e5e6",
              borderRadius: "var(--spark-radius-control)",
              padding: "12px 14px",
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 8,
              }}
            >
              <span style={{ fontSize: 13, fontWeight: 700, color: "#171a1c" }}>
                Join backup waitlist · {gig.venue}
              </span>
              {effectiveWaitlistCount > 0 ? (
                <span style={{ fontSize: 12, color: "#5b6469", fontWeight: 600 }}>
                  {effectiveWaitlistCount} waiting
                </span>
              ) : null}
            </div>
            <p style={{ fontSize: 12.5, color: "#5b6469", margin: "4px 0 0" }}>
              We&apos;ll reach out first if an ambassador releases this shift.
            </p>
            <label htmlFor={`waitlist-name-${gig.id}`} style={{ ...fieldLabel, marginTop: 10 }}>
              Full name
              <input
                id={`waitlist-name-${gig.id}`}
                style={input}
                value={waitlistName}
                onChange={(e) => onChangeWaitlistName?.(e.target.value)}
                autoComplete="name"
                placeholder="First and last name"
                required
              />
            </label>
            <label htmlFor={`waitlist-phone-${gig.id}`} style={{ ...fieldLabel, marginTop: 10 }}>
              Cell
              <input
                id={`waitlist-phone-${gig.id}`}
                style={input}
                value={waitlistPhone}
                onChange={(e) => onChangeWaitlistPhone?.(formatPhone(e.target.value))}
                inputMode="tel"
                autoComplete="tel-national"
                placeholder="(305) 555-0142"
                required
              />
            </label>
            <label htmlFor={`waitlist-email-${gig.id}`} style={{ ...fieldLabel, marginTop: 10 }}>
              Email
              <input
                id={`waitlist-email-${gig.id}`}
                style={input}
                type="email"
                value={waitlistEmail}
                onChange={(e) => onChangeWaitlistEmail?.(e.target.value)}
                autoComplete="email"
                placeholder="you@email.com"
                required
              />
            </label>
            <label htmlFor={`waitlist-note-${gig.id}`} style={{ ...fieldLabel, marginTop: 10 }}>
              Note <span style={{ fontWeight: 400, color: "#5b6469" }}>(optional)</span>
              <input
                id={`waitlist-note-${gig.id}`}
                style={input}
                value={waitlistNote}
                onChange={(e) => onChangeWaitlistNote?.(e.target.value.slice(0, 300))}
                placeholder="Availability or quick note"
              />
            </label>
            {waitlistError ? (
              <p role="alert" style={{ color: ORANGE, fontSize: 13, margin: "10px 0 0" }}>
                {waitlistError}
              </p>
            ) : null}
            <div style={{ display: "flex", gap: 8, marginTop: 12, flexWrap: "wrap" }}>
              <button
                type="submit"
                disabled={waitlistSubmitting}
                style={{
                  ...primaryBtn,
                  width: "auto",
                  flex: 1,
                  minHeight: 44,
                  padding: "10px 14px",
                  fontSize: 14,
                  background: "#171a1c",
                  color: "#ffffff",
                  opacity: waitlistSubmitting ? 0.7 : 1,
                }}
              >
                {waitlistSubmitting ? "Joining…" : "Join Backup Waitlist"}
              </button>
              <button
                type="button"
                disabled={waitlistSubmitting}
                onClick={onCancelWaitlist}
                style={{
                  ...secondaryBtn,
                  minHeight: 44,
                  padding: "10px 14px",
                  fontSize: 14,
                }}
              >
                Cancel
              </button>
            </div>
          </form>
        ) : (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 10,
              flexWrap: "wrap",
            }}
          >
            <span style={{ fontSize: 12.5, color: "#5b6469" }}>
              {effectiveWaitlistCount > 0
                ? `${effectiveWaitlistCount} on backup waitlist`
                : "Shift full — join backup waitlist if a spot opens"}
            </span>
            <button
              type="button"
              onClick={() => onOpenWaitlist?.(gig.id)}
              style={{
                ...calBtn,
                background: "#171a1c",
                color: "#ffffff",
                borderColor: "#171a1c",
                minHeight: 44,
                padding: "10px 14px",
              }}
            >
              Join Backup Waitlist
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function resultStatusLabel(status: ResultStatus): string {
  switch (status) {
    case "booked":
      return "Booked";
    case "already":
      return "Already booked";
    case "full":
      return "Full";
    case "conflict":
      return "Time conflict";
    case "unavailable":
      return "No longer open";
    case "training_required":
      return "Brand check needed";
    case "credential_required":
      return "Credential needed";
    default: {
      const never: never = status;
      return never;
    }
  }
}

function releaseStatusHeading(info: ShiftReleasePayload): {
  eyebrowText: string;
  headline: string;
  tone: "neutral" | "urgent" | "success";
} {
  switch (info.status) {
    case "can_release":
      return {
        eyebrowText: `${info.brandLabel} · Shift release`,
        headline: `Can't make ${info.venue}?`,
        tone: "neutral",
      };
    case "released":
      return {
        eyebrowText: "Shift released",
        headline: "Your spot has been re-opened.",
        tone: "success",
      };
    case "urgent_window":
      return {
        eyebrowText: `Within ${info.minLeadHours} Hours · Staffing approval required`,
        headline: `This shift starts in ${Math.max(0, Math.round(info.hoursUntilStart))}h — auto-drop is locked.`,
        tone: "urgent",
      };
    case "escalated":
      return {
        eyebrowText: "Urgent alert sent to staffing",
        headline: "Stay reachable — staffing has been paged.",
        tone: "urgent",
      };
    case "already_released":
      return {
        eyebrowText: "Shift released",
        headline: "This shift has already been released.",
        tone: "neutral",
      };
    case "already_started":
      return {
        eyebrowText: "Shift in progress",
        headline: "This shift has already started.",
        tone: "urgent",
      };
    default: {
      const never: never = info.status;
      return never;
    }
  }
}

function smsHrefFromTel(telHref: string, fallbackPhone: string): string {
  const digits = (telHref || fallbackPhone).replace(/\D/g, "");
  if (!digits) return "";
  return digits.length === 10 ? `sms:+1${digits}` : `sms:+${digits}`;
}

export function BookedShiftActionsCard({
  shift,
  icsDownloadUrl,
  accent = FALLBACK_ACCENT,
  onOpenRelease,
}: {
  shift: BookedShiftCalendarData;
  icsDownloadUrl?: string | null;
  accent?: string;
  onOpenRelease?: (releaseToken: string) => void;
}) {
  const checkin = resolveShiftCheckinUrl(shift);
  const training = resolveShiftTrainingUrl(shift);
  const googleUrl = buildGoogleCalendarUrl(shift);
  const appleHref = buildAppleCalendarHref([shift]);
  const icsName = suggestIcsFilename([shift]);
  const serverIcsUrl = (icsDownloadUrl ?? shift.icsDownloadUrl ?? "").trim();

  return (
    <div style={bookedCard}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "flex-start", flexWrap: "wrap" }}>
        <div>
          <div style={{ fontSize: 15, fontWeight: 700, color: "#171a1c" }}>
            {shift.venue}
          </div>
          <div style={{ fontSize: 13, color: "#5b6469", marginTop: 2 }}>
            {[shift.dateLabel, shift.timeLabel].filter(Boolean).join(" · ")}
          </div>
          {shift.address ? (
            <div style={{ fontSize: 13, color: "#434a4e", marginTop: 3 }}>
              {shift.address}
            </div>
          ) : null}
        </div>
        {shift.releaseToken && onOpenRelease ? (
          <button
            type="button"
            onClick={() => onOpenRelease(shift.releaseToken as string)}
            style={releaseLinkBtn}
          >
            Can&apos;t make this shift?
          </button>
        ) : shift.releaseUrl ? (
          <a href={shift.releaseUrl} style={releaseLinkBtn}>
            Can&apos;t make this shift?
          </a>
        ) : null}
      </div>

      {shift.brandReadiness?.hasQuiz && !shift.brandReadiness?.certified && training ? (
        <div
          style={{
            marginTop: 12,
            padding: "10px 12px",
            borderRadius: "var(--spark-radius-control)",
            background: "#fffbeb",
            border: "1px solid #d97706",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 10,
            flexWrap: "wrap",
          }}
        >
          <span style={{ fontSize: 13, fontWeight: 600, color: "#78350f" }}>
            {shift.brandReadiness.needsRecert
              ? "Brand guide updated — complete the quick re-check before your shift."
              : "Complete your 3-min brand readiness check before your shift."}
          </span>
          <a
            href={training}
            target="_blank"
            rel="noreferrer"
            style={{
              display: "inline-flex",
              alignItems: "center",
              padding: "7px 12px",
              borderRadius: "var(--spark-radius-control)",
              background: "var(--spark-ok-bg, #ecfccb)",
              border: "1px solid var(--spark-ok-border, #a3e635)",
              color: "var(--spark-ok-ink)",
              fontSize: 12.5,
              fontWeight: 700,
              textDecoration: "none",
            }}
          >
            Complete 3-min Brand Check →
          </a>
        </div>
      ) : null}

      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 12 }}>
        {serverIcsUrl ? (
          <a
            href={serverIcsUrl}
            download={icsName}
            style={{
              ...calBtn,
              background: "#171a1c",
              color: "#ffffff",
              borderColor: "#171a1c",
            }}
          >
            Add to Calendar (.ics)
          </a>
        ) : (
          <button
            type="button"
            onClick={() => downloadShiftsIcs([shift])}
            style={{
              ...calBtn,
              background: "#171a1c",
              color: "#ffffff",
              borderColor: "#171a1c",
            }}
          >
            Download .ics
          </button>
        )}
        <a
          href={googleUrl}
          target="_blank"
          rel="noreferrer"
          style={calBtn}
        >
          Google Calendar
        </a>
        <a
          href={appleHref}
          download={icsName}
          style={calBtn}
        >
          Apple Calendar
        </a>
      </div>

      {checkin || training ? (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 12, marginTop: 10, fontSize: 13 }}>
          {checkin ? (
            <a
              href={checkin}
              target="_blank"
              rel="noreferrer"
              style={{ color: "#171a1c", fontWeight: 600, textDecoration: "underline", textDecorationColor: safeButtonAccent(accent) }}
            >
              Check-in &amp; recap link
            </a>
          ) : null}
          {training ? (
            <a
              href={training}
              target="_blank"
              rel="noreferrer"
              style={{ color: "#5b6469", fontWeight: 600, textDecoration: "underline" }}
            >
              BA training guide
            </a>
          ) : null}
        </div>
      ) : null}

      <BookedShiftPrepKitBlock shift={shift} />
    </div>
  );
}

function BookedShiftPrepKitBlock({ shift }: { shift: BookedShiftCalendarData }) {
  const kit = shift.storePrepKit;
  const skus = (kit?.skus?.length ? kit.skus : shift.skus) || [];
  const notes = (kit?.logisticsNotes || "").trim();
  const risk = kit?.stockRisk;
  const last = kit?.lastShelfVisit;
  const playbook = normalizeStorePlaybook(kit?.storePlaybook);
  const benchmark = formatStorePlaybookBenchmark(playbook);
  const hasRisk = risk && (risk.level === "high" || risk.level === "watch") && risk.reason;
  const hasPlaybook = Boolean(
    playbook && (playbook.tips.length > 0 || playbook.topSkuSummary || benchmark),
  );
  if (!notes && !skus.length && !hasRisk && !last && !hasPlaybook) return null;

  return (
    <div
      style={{
        marginTop: 12,
        paddingTop: 12,
        borderTop: "1px solid #e1e5e6",
        display: "flex",
        flexDirection: "column",
        gap: 8,
      }}
      aria-label="Store prep kit"
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
          flexWrap: "wrap",
        }}
      >
        <span style={{ fontSize: 13, fontWeight: 700, color: "#171a1c" }}>
          {hasPlaybook ? "Store Playbook" : "Store Prep Kit"}
        </span>
        {playbook && playbook.priorVisits > 0 ? (
          <span style={{ fontSize: 12.5, color: "#5b6469", fontWeight: 600 }}>
            From {playbook.priorVisits} prior visit
            {playbook.priorVisits === 1 ? "" : "s"}
          </span>
        ) : null}
      </div>
      {hasRisk ? (
        <div
          style={{
            fontSize: 13,
            lineHeight: 1.4,
            color: "#78350f",
            background: "#fffbeb",
            border: "1px solid #b45309",
            borderRadius: "var(--spark-radius-control)",
            padding: "8px 10px",
            fontWeight: 600,
          }}
        >
          {risk.reason}
        </div>
      ) : null}
      {notes ? (
        <div style={{ fontSize: 13, color: "#171a1c", lineHeight: 1.4, fontWeight: 600, whiteSpace: "pre-wrap" }}>
          {notes}
        </div>
      ) : null}
      {playbook?.topSkuSummary ? (
        <div
          style={{
            fontSize: 13,
            lineHeight: 1.4,
            color: "#171a1c",
            background: "#f2f4f4",
            border: "1px solid rgba(23, 26, 28, 0.12)",
            borderRadius: "var(--spark-radius-control)",
            padding: "6px 9px",
            fontWeight: 700,
          }}
        >
          {playbook.topSkuSummary}
        </div>
      ) : null}
      {playbook && playbook.tips.length > 0 ? (
        <ul
          style={{
            margin: 0,
            paddingLeft: 18,
            display: "flex",
            flexDirection: "column",
            gap: 4,
            fontSize: 13,
            lineHeight: 1.4,
            color: "#2c3235",
          }}
        >
          {playbook.tips.map((tip, idx) => (
            <li key={`${idx}-${tip.slice(0, 24)}`}>{tip}</li>
          ))}
        </ul>
      ) : null}
      {benchmark ? (
        <div style={{ fontSize: 12, color: "#5b6469" }}>{benchmark}</div>
      ) : null}
      {last?.productOnShelf ? (
        <div style={{ fontSize: 13, color: "#434a4e" }}>
          Last shelf:{" "}
          {last.productOnShelf === "yes"
            ? "on shelf"
            : last.productOnShelf === "no"
              ? "not found"
              : "unclear"}
          {last.eventDate ? ` · ${last.eventDate}` : ""}
        </div>
      ) : null}
      {skus.length ? (
        <div style={{ fontSize: 13, color: "#171a1c" }}>
          <span style={{ fontWeight: 700 }}>SKUs: </span>
          {skus.join(" · ")}
        </div>
      ) : null}
    </div>
  );
}

export function ShiftReleaseCard({
  info,
  reason,
  onReasonChange,
  onSubmit,
  submitting,
  error,
  onDismiss,
  accent = FALLBACK_ACCENT,
}: {
  info: ShiftReleasePayload;
  reason: string;
  onReasonChange: (next: string) => void;
  onSubmit: (e: FormEvent) => void;
  submitting: boolean;
  error: string;
  onDismiss?: () => void;
  accent?: string;
}) {
  const { eyebrowText, headline, tone } = releaseStatusHeading(info);
  const safeReleaseAccent = safeButtonAccent(accent);
  const ink = inkOnAccent(safeReleaseAccent);
  const smsHref = smsHrefFromTel(info.supportPhoneHref, info.supportPhone);
  const telHref = info.supportPhoneHref ? `tel:${info.supportPhoneHref}` : "";

  const borderTone =
    tone === "urgent" ? ORANGE : tone === "success" ? "#16a34a" : "#e1e5e6";

  return (
    <section
      style={{
        ...panel,
        marginBottom: 20,
        borderColor: borderTone,
        borderWidth: tone === "neutral" ? 1 : 2,
      }}
      aria-live="polite"
    >
      <div style={{ display: "flex", justifyContent: "space-between", gap: 12, alignItems: "flex-start" }}>
        <p
          style={{
            ...eyebrow,
            color: tone === "urgent" ? ORANGE : tone === "success" ? "#15803d" : eyebrow.color,
          }}
        >
          {eyebrowText}
        </p>
        {onDismiss ? (
          <button type="button" onClick={onDismiss} style={dismissBtn}>
            Back to board
          </button>
        ) : null}
      </div>

      <h1 style={{ ...title, fontSize: 23, marginBottom: 8 }}>{headline}</h1>

      <div style={releaseMetaBox}>
        <div style={{ fontWeight: 700, fontSize: 15 }}>
          {info.brandLabel} · {info.venue}
        </div>
        <div style={{ fontSize: 14, color: "#434a4e", marginTop: 2 }}>
          {[info.dateLabel, info.timeLabel, info.typeLabel].filter(Boolean).join(" · ")}
        </div>
      </div>

      {info.status === "can_release" ? (
        <form onSubmit={onSubmit} style={{ marginTop: 14 }} noValidate>
          <p style={support}>
            Because this shift is more than {info.minLeadHours} hours out, you can release your spot right here.
            We&apos;ll immediately re-open the shift and alert local ambassadors + Ignite staffing.
          </p>
          <label style={fieldLabel}>
            Why can&apos;t you make this shift?
            <textarea
              style={{ ...input, minHeight: 80, resize: "vertical" }}
              value={reason}
              onChange={(e) => onReasonChange(e.target.value.slice(0, 500))}
              placeholder="Quick note for Ignite staffing (required)"
              required
            />
          </label>
          {error ? (
            <p role="alert" style={{ color: ORANGE, fontSize: 14, margin: "10px 0 0" }}>
              {error}
            </p>
          ) : null}
          <button
            type="submit"
            disabled={submitting}
            style={{
              ...primaryBtn,
              background: "#171a1c",
              color: "#ffffff",
              marginTop: 14,
              opacity: submitting ? 0.7 : 1,
            }}
          >
            {submitting ? "Releasing shift…" : "Release my shift"}
          </button>
        </form>
      ) : null}

      {info.status === "urgent_window" ? (
        <form onSubmit={onSubmit} style={{ marginTop: 14 }} noValidate>
          <div style={urgentCalloutBox}>
            <strong>Silent drops are disabled within {info.minLeadHours} hours of shift start.</strong>{" "}
            Your assignment stays active until Ignite staffing confirms coverage so the event isn&apos;t left
            short-handed. Send an urgent alert below and text or call staffing right away.
          </div>
          <label style={fieldLabel}>
            What happened?
            <textarea
              style={{ ...input, minHeight: 80, resize: "vertical" }}
              value={reason}
              onChange={(e) => onReasonChange(e.target.value.slice(0, 500))}
              placeholder="Let staffing know what came up so we can arrange emergency coverage"
              required
            />
          </label>
          {error ? (
            <p role="alert" style={{ color: ORANGE, fontSize: 14, margin: "10px 0 0" }}>
              {error}
            </p>
          ) : null}
          <button
            type="submit"
            disabled={submitting}
            style={{
              ...primaryBtn,
              background: ORANGE,
              color: "#ffffff",
              marginTop: 14,
              opacity: submitting ? 0.7 : 1,
            }}
          >
            {submitting ? "Paging staffing…" : "Send urgent alert to staffing"}
          </button>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 12 }}>
            {smsHref ? (
              <a href={smsHref} style={calBtn}>
                Text {info.supportPhone}
              </a>
            ) : null}
            {telHref ? (
              <a href={telHref} style={calBtn}>
                Call {info.supportPhone}
              </a>
            ) : null}
            <a href={`mailto:${info.contactEmail}`} style={calBtn}>
              Email {info.contactEmail}
            </a>
          </div>
        </form>
      ) : null}

      {info.status === "released" ? (
        <div style={{ marginTop: 12 }}>
          <p style={support}>
            {info.message ||
              "Your shift has been released and re-opened for another ambassador. Thanks for giving us a heads-up!"}
          </p>
          {info.boardToken && !onDismiss ? (
            <a
              href={`/jobs/${encodeURIComponent(info.boardToken)}`}
              style={{
                ...primaryBtn,
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                textDecoration: "none",
                background: safeReleaseAccent,
                color: ink,
                marginTop: 14,
              }}
            >
              Browse other open shifts
            </a>
          ) : null}
        </div>
      ) : null}

      {info.status === "escalated" ? (
        <div style={{ marginTop: 12 }}>
          <div style={urgentCalloutBox}>
            {info.message ||
              `We paged Ignite staffing with your urgent note. You are still on the roster until our team confirms coverage — please also text or call ${info.supportPhone} right now.`}
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 12 }}>
            {smsHref ? (
              <a
                href={smsHref}
                style={{ ...calBtn, background: "#171a1c", color: "#fff", borderColor: "#171a1c" }}
              >
                Text {info.supportPhone}
              </a>
            ) : null}
            {telHref ? (
              <a href={telHref} style={calBtn}>
                Call {info.supportPhone}
              </a>
            ) : null}
            <a href={`mailto:${info.contactEmail}`} style={calBtn}>
              Email {info.contactEmail}
            </a>
          </div>
        </div>
      ) : null}

      {info.status === "already_released" ? (
        <p style={{ ...support, marginTop: 12 }}>
          {info.message || "This shift was already released — no further action needed."}
        </p>
      ) : null}

      {info.status === "already_started" ? (
        <div style={{ marginTop: 12 }}>
          <p style={support}>
            Shifts that have already started can&apos;t be released online. Please reach Ignite staffing directly:
          </p>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 12 }}>
            {smsHref ? (
              <a href={smsHref} style={calBtn}>
                Text {info.supportPhone}
              </a>
            ) : null}
            {telHref ? (
              <a href={telHref} style={calBtn}>
                Call {info.supportPhone}
              </a>
            ) : null}
            <a href={`mailto:${info.contactEmail}`} style={calBtn}>
              Email {info.contactEmail}
            </a>
          </div>
        </div>
      ) : null}
    </section>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function buildTrainingHubDeepLink(
  rawUrl: string,
  enforcementMode?: string | null,
): string {
  const trimmed = (rawUrl || "").trim();
  if (!trimmed || enforcementMode !== "required_claim") return trimmed;
  try {
    const isAbsolute = /^https?:\/\//i.test(trimmed);
    const base = isAbsolute ? undefined : "https://client.igniteproductions.co";
    const parsed = new URL(trimmed, base);
    parsed.searchParams.set("tab", "readiness");
    parsed.searchParams.set("returnTo", "jobs");
    return isAbsolute
      ? parsed.toString()
      : `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    const sep = trimmed.includes("?") ? "&" : "?";
    return `${trimmed}${sep}tab=readiness&returnTo=jobs`;
  }
}

export default function PublicJobBoard() {
  const { token = "", releaseToken: routeReleaseToken = "" } = useParams<{
    token?: string;
    releaseToken?: string;
  }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const queryReleaseToken = searchParams.get("release") ?? "";
  const [inlineReleaseToken, setInlineReleaseToken] = useState("");
  const activeReleaseToken = inlineReleaseToken || routeReleaseToken || queryReleaseToken;

  const origin = useMemo(apiOrigin, []);
  const [board, setBoard] = useState<BoardPayload | null>(null);
  const [loadError, setLoadError] = useState("");
  const [loading, setLoading] = useState(Boolean(token));
  const [market, setMarket] = useState("");
  const [openOnly, setOpenOnly] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const initialSavedContact = useMemo(() => loadSavedBaContact(), []);
  const [name, setName] = useState(() => initialSavedContact?.name ?? "");
  const [phone, setPhone] = useState(() => initialSavedContact?.phone ?? "");
  const [email, setEmail] = useState(() => initialSavedContact?.email ?? "");
  const [rememberContact, setRememberContact] = useState(true);
  const [hasSavedContact, setHasSavedContact] = useState(() =>
    Boolean(initialSavedContact),
  );
  const [note, setNote] = useState("");
  const [website, setWebsite] = useState("");
  const [formError, setFormError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [results, setResults] = useState<ApplyResult[] | null>(null);
  const [bookedEmail, setBookedEmail] = useState("");
  const formRef = useRef<HTMLFormElement | null>(null);
  const gigsListRef = useRef<HTMLUListElement | null>(null);
  const nameInputRef = useRef<HTMLInputElement | null>(null);
  const phoneInputRef = useRef<HTMLInputElement | null>(null);
  const emailInputRef = useRef<HTMLInputElement | null>(null);

  const focusField = (el: HTMLElement | null) => {
    if (!el) return;
    if (typeof el.scrollIntoView === "function") {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
    }
    if (typeof el.focus === "function") {
      el.focus({ preventScroll: true });
    }
  };

  const [referralCode, setReferralCode] = useState<string>(() =>
    parseReferralCodeParam(searchParams),
  );
  useEffect(() => {
    const incoming = parseReferralCodeParam(searchParams);
    if (incoming) {
      setReferralCode(incoming);
    }
  }, [searchParams]);

  const [waitlistGigId, setWaitlistGigId] = useState<string | null>(null);
  const [waitlistError, setWaitlistError] = useState("");
  const [waitlistSubmitting, setWaitlistSubmitting] = useState(false);
  const [waitlistJoined, setWaitlistJoined] = useState<
    Record<string, WaitlistConfirmation>
  >({});

  const [releaseInfo, setReleaseInfo] = useState<ShiftReleasePayload | null>(null);
  const [releaseLoading, setReleaseLoading] = useState(false);
  const [releaseLoadError, setReleaseLoadError] = useState("");
  const [releaseReason, setReleaseReason] = useState("");
  const [releaseError, setReleaseError] = useState("");
  const [releaseSubmitting, setReleaseSubmitting] = useState(false);

  const effectiveBoardToken = token || releaseInfo?.boardToken || "";

  const load = useCallback(async () => {
    if (!effectiveBoardToken) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setLoadError("");
    try {
      const res = await fetch(`${origin}/api/public/jobs/${encodeURIComponent(effectiveBoardToken)}`);
      if (res.status === 404) {
        if (token) {
          setLoadError("This job board link isn't active. Ask Ignite for a current one.");
        }
        return;
      }
      if (!res.ok) {
        if (token) {
          setLoadError("Couldn't load open gigs. Refresh to try again.");
        }
        return;
      }
      const data = (await res.json()) as BoardPayload;
      setBoard(data);
      setSelected((prev) => new Set([...prev].filter((id) => data.gigs.some((g) => g.id === id && !g.full))));
    } catch {
      if (token) {
        setLoadError("Couldn't reach Spark. Check your connection and refresh.");
      }
    } finally {
      setLoading(false);
    }
  }, [effectiveBoardToken, origin, token]);

  useEffect(() => {
    void load();
  }, [load]);

  // Silently refresh board state (open spots + readiness requirements) when the
  // BA returns from the Brand Training Hub tab.
  useEffect(() => {
    if (!effectiveBoardToken || typeof document === "undefined") return;
    const refreshOnVisible = () => {
      if (document.visibilityState !== "visible") return;
      void fetch(`${origin}/api/public/jobs/${encodeURIComponent(effectiveBoardToken)}`)
        .then(async (res) => {
          if (!res.ok) return;
          const data = (await res.json()) as BoardPayload;
          setBoard(data);
          setSelected(
            (prev) =>
              new Set([...prev].filter((id) => data.gigs.some((g) => g.id === id && !g.full))),
          );
        })
        .catch(() => {
          /* silent background refresh — keep existing board visible */
        });
    };
    document.addEventListener("visibilitychange", refreshOnVisible);
    return () => document.removeEventListener("visibilitychange", refreshOnVisible);
  }, [effectiveBoardToken, origin]);

  useEffect(() => {
    if (!activeReleaseToken) {
      setReleaseInfo(null);
      setReleaseLoadError("");
      setReleaseLoading(false);
      return;
    }
    let cancelled = false;
    setReleaseLoading(true);
    setReleaseLoadError("");
    setReleaseError("");
    void (async () => {
      try {
        const res = await fetch(
          `${origin}/api/public/jobs/release/${encodeURIComponent(activeReleaseToken)}`,
        );
        const data = (await res.json().catch(() => ({}))) as Partial<ShiftReleasePayload> & {
          message?: string;
        };
        if (cancelled) return;
        if (!res.ok || !data.status) {
          setReleaseLoadError(data.message || "This shift release link is invalid or expired.");
          setReleaseInfo(null);
          return;
        }
        setReleaseInfo(data as ShiftReleasePayload);
      } catch {
        if (!cancelled) {
          setReleaseLoadError("Couldn't reach Spark. Check your connection and try again.");
        }
      } finally {
        if (!cancelled) {
          setReleaseLoading(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [activeReleaseToken, origin]);

  const dismissRelease = useCallback(() => {
    setInlineReleaseToken("");
    setReleaseInfo(null);
    setReleaseLoadError("");
    setReleaseReason("");
    setReleaseError("");
    if (queryReleaseToken) {
      const next = new URLSearchParams(searchParams);
      next.delete("release");
      setSearchParams(next, { replace: true });
    }
  }, [queryReleaseToken, searchParams, setSearchParams]);

  const submitRelease = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeReleaseToken) return;
    setReleaseError("");
    if (releaseReason.trim().length < 3) {
      setReleaseError("Please add a quick note on why you can't make this shift.");
      return;
    }
    setReleaseSubmitting(true);
    try {
      const res = await fetch(
        `${origin}/api/public/jobs/release/${encodeURIComponent(activeReleaseToken)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ reason: releaseReason.trim() }),
        },
      );
      const data = (await res.json().catch(() => ({}))) as Partial<ShiftReleasePayload> & {
        message?: string;
      };
      if (!res.ok || !data.status) {
        setReleaseError(data.message || "Couldn't update this shift. Please try again.");
        return;
      }
      setReleaseInfo(data as ShiftReleasePayload);
      if (data.status === "released") {
        void load();
      }
    } catch {
      setReleaseError("Couldn't reach Spark. Check your connection and try again.");
    } finally {
      setReleaseSubmitting(false);
    }
  };

  const brand = board?.brand ?? null;
  const accent = safeButtonAccent(brand?.primaryColor || FALLBACK_ACCENT);
  const ink = inkOnAccent(accent);
  const brandLabel = brand?.label || brand?.name || releaseInfo?.brandLabel || "";

  useEffect(() => {
    if (brandLabel) {
      document.title = activeReleaseToken
        ? `${brandLabel} shift release · Ignite`
        : `${brandLabel} open shifts · Ignite`;
    }
  }, [activeReleaseToken, brandLabel]);

  const openShiftsCount = useMemo(
    () => (board?.gigs ?? []).filter((g) => !g.full).length,
    [board],
  );
  const fullShiftsCount = (board?.gigs.length ?? 0) - openShiftsCount;

  const gigs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return (board?.gigs ?? []).filter((g) => {
      if (market && g.market !== market) return false;
      if (openOnly && g.full) return false;
      if (!q) return true;
      const haystack = [
        g.venue,
        g.market,
        g.dateLabel,
        g.timeLabel,
        g.typeLabel,
        g.brief,
        ...g.skus,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [board, market, openOnly, searchQuery]);

  const selectedGigs = useMemo(
    () => (board?.gigs ?? []).filter((g) => selected.has(g.id)),
    [board, selected],
  );

  const selectedPayoutTotal = useMemo(() => {
    let sum = 0;
    let count = 0;
    for (const g of selectedGigs) {
      const p = resolveGigEstimatedPayout(g);
      if (p != null) {
        sum += p;
        count += 1;
      }
    }
    if (count === 0 || sum <= 0) return null;
    return {
      total: sum,
      label: formatTotalEstimatedPayout(sum),
    };
  }, [selectedGigs]);

  const toggle = (gig: Gig) => {
    if (gig.full) return;
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(gig.id)) next.delete(gig.id);
      else next.add(gig.id);
      return next;
    });
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!effectiveBoardToken) return;
    setFormError("");
    if (selected.size === 0) {
      setFormError("Pick at least one gig above.");
      gigsListRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    if (name.trim().split(/\s+/).length < 2) {
      setFormError("Enter your first and last name.");
      focusField(nameInputRef.current);
      return;
    }
    if (!validPhone(phone)) {
      setFormError("Enter a 10-digit US cell number.");
      focusField(phoneInputRef.current);
      return;
    }
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) {
      setFormError("Enter a valid email. Your booking details are sent there.");
      focusField(emailInputRef.current);
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch(`${origin}/api/public/jobs/${encodeURIComponent(effectiveBoardToken)}/apply`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          phone,
          email: email.trim(),
          note: note.trim(),
          website,
          gigIds: [...selected],
          ...(referralCode ? { referralCode } : {}),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        results?: ApplyResult[];
        email?: string;
        message?: string;
      };
      if (!res.ok) {
        setFormError(data.message || "Couldn't book that. Try again.");
        return;
      }
      setResults(data.results ?? []);
      setBookedEmail(data.email || email.trim());
      if (rememberContact) {
        const saved = persistSavedBaContact({
          name: name.trim(),
          phone,
          email: email.trim(),
        });
        if (saved) setHasSavedContact(true);
      } else {
        clearSavedBaContact();
        setHasSavedContact(false);
      }
      setSelected(new Set());
      window.scrollTo({ top: 0, behavior: "smooth" });
      void load();
    } catch {
      setFormError("Couldn't reach Spark. Check your connection and try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const bookedCount = results?.filter((r) => r.status === "booked").length ?? 0;
  const calendarShifts = useMemo(
    () =>
      (results ?? [])
        .filter((r): r is ApplyResult & { shift: BookedShiftCalendarData } => Boolean(r.shift))
        .map((r) => ({ ...r.shift, id: r.shift.id || r.id })),
    [results],
  );

  const openInlineRelease = (nextReleaseToken: string) => {
    setReleaseReason("");
    setReleaseError("");
    setInlineReleaseToken(nextReleaseToken);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const submitWaitlist = async (e: FormEvent, gig: Gig) => {
    e.preventDefault();
    if (!effectiveBoardToken) return;
    setWaitlistError("");
    if (name.trim().split(/\s+/).length < 2) {
      setWaitlistError("Enter your first and last name.");
      focusField(document.getElementById(`waitlist-name-${gig.id}`));
      return;
    }
    if (!validPhone(phone)) {
      setWaitlistError("Enter a 10-digit US cell number.");
      focusField(document.getElementById(`waitlist-phone-${gig.id}`));
      return;
    }
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) {
      setWaitlistError("Enter a valid email so we can reach you if a spot opens.");
      focusField(document.getElementById(`waitlist-email-${gig.id}`));
      return;
    }
    setWaitlistSubmitting(true);
    try {
      const res = await fetch(
        `${origin}/api/public/jobs/${encodeURIComponent(effectiveBoardToken)}/waitlist`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            gigId: gig.id,
            name: name.trim(),
            phone,
            email: email.trim(),
            note: note.trim(),
            website,
            ...(referralCode ? { referralCode } : {}),
          }),
        },
      );
      const data = (await res.json().catch(() => ({}))) as {
        status?: string;
        message?: string;
        waitlistCount?: number;
      };
      if (!res.ok) {
        setWaitlistError(data.message || "Couldn't add you to the backup waitlist. Try again.");
        return;
      }
      const nextCount =
        typeof data.waitlistCount === "number"
          ? data.waitlistCount
          : (gig.waitlistCount ?? 0) + 1;
      setWaitlistJoined((prev) => ({
        ...prev,
        [gig.id]: {
          status: data.status || "waitlisted",
          message:
            data.message ||
            "You're on the backup waitlist. We'll reach out first if a spot opens.",
          waitlistCount: nextCount,
        },
      }));
      setBoard((prev) =>
        prev
          ? {
              ...prev,
              gigs: prev.gigs.map((g) =>
                g.id === gig.id ? { ...g, waitlistCount: nextCount } : g,
              ),
            }
          : prev,
      );
      setWaitlistGigId(null);
      if (rememberContact) {
        const saved = persistSavedBaContact({
          name: name.trim(),
          phone,
          email: email.trim(),
        });
        if (saved) setHasSavedContact(true);
      } else {
        clearSavedBaContact();
        setHasSavedContact(false);
      }
    } catch {
      setWaitlistError("Couldn't reach Spark. Check your connection and try again.");
    } finally {
      setWaitlistSubmitting(false);
    }
  };

  const contactMemoryRow = (
    <div
      style={{
        marginTop: 14,
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 10,
        flexWrap: "wrap",
      }}
    >
      <label
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: 8,
          minHeight: 44,
          fontSize: 13,
          color: "#434a4e",
          cursor: "pointer",
        }}
      >
        <input
          type="checkbox"
          checked={rememberContact}
          onChange={(e) => {
            const checked = e.target.checked;
            setRememberContact(checked);
            if (!checked) {
              clearSavedBaContact();
              setHasSavedContact(false);
            }
          }}
          style={{ width: 16, height: 16, accentColor: "#171a1c" }}
        />
        <span>Remember my info on this device</span>
      </label>
      {hasSavedContact ? (
        <button
          type="button"
          onClick={() => {
            clearSavedBaContact();
            setHasSavedContact(false);
            setName("");
            setPhone("");
            setEmail("");
          }}
          style={{
            background: "transparent",
            border: "none",
            minHeight: 44,
            padding: "8px 4px",
            fontSize: 12.5,
            fontWeight: 600,
            color: "#5b6469",
            textDecoration: "underline",
            cursor: "pointer",
          }}
        >
          Clear saved info
        </button>
      ) : null}
    </div>
  );

  if (!activeReleaseToken && ((!effectiveBoardToken) || (loadError && !board))) {
    return (
      <PublicPaperAppearanceGuard>
        <PublicDeadLink
          eyebrow="Shift board"
          title="Job board link unavailable."
          message={
            loadError ||
            "This job board link isn't active. Ask Ignite for a current one."
          }
        />
      </PublicPaperAppearanceGuard>
    );
  }

  return (
    <PublicPaperAppearanceGuard>
    <div style={wrap}>
      <div style={{ width: "100%", maxWidth: 640 }}>
        <header style={headerRow}>
          <a href={IGNITE_HOME} style={{ display: "inline-flex", alignItems: "center" }}>
            <img src="/legal/spark-logo.png" alt="Spark by Ignite" style={{ height: 38, width: "auto" }} />
          </a>
          {brand ? (
            <TenantLogo
              variant="header"
              tone="light"
              name={brand.name}
              requestUrlName={brand.requestUrlName}
              image={brand.image}
              logoUrl={brand.logoUrl}
            />
          ) : null}
        </header>

        {activeReleaseToken ? (
          releaseLoading && !releaseInfo ? (
            <div
              style={{ ...panel, marginBottom: 20 }}
              aria-busy="true"
              aria-label="Loading your shift"
              data-testid="public-job-board-release-skeleton"
            >
              <div className="skeleton-block rounded" style={{ height: 12, width: 120 }} />
              <div className="skeleton-block rounded-md" style={{ height: 24, width: "70%", marginTop: 10 }} />
              <div className="skeleton-block rounded" style={{ height: 14, width: "55%", marginTop: 8 }} />
              <div className="skeleton-block rounded-xl" style={{ height: 48, marginTop: 16 }} />
            </div>
          ) : releaseLoadError ? (
            <div style={{ ...panel, marginBottom: 20 }}>
              <p style={{ margin: 0, fontWeight: 600 }}>{releaseLoadError}</p>
              {token ? (
                <button type="button" style={{ ...secondaryBtn, marginTop: 12 }} onClick={dismissRelease}>
                  View open gigs
                </button>
              ) : null}
            </div>
          ) : releaseInfo ? (
            <ShiftReleaseCard
              info={releaseInfo}
              reason={releaseReason}
              onReasonChange={setReleaseReason}
              onSubmit={submitRelease}
              submitting={releaseSubmitting}
              error={releaseError}
              onDismiss={token ? dismissRelease : undefined}
              accent={accent}
            />
          ) : null
        ) : null}

        {!effectiveBoardToken && !activeReleaseToken ? (
          <div style={panel}>
            <p style={{ margin: 0, fontWeight: 600 }}>
              This job board link isn&apos;t active. Ask Ignite for a current one.
            </p>
          </div>
        ) : loading && !board && effectiveBoardToken ? (
          <div
            style={{ display: "grid", gap: 14 }}
            aria-busy="true"
            aria-label="Loading open gigs"
            data-testid="public-job-board-skeleton"
          >
            <div style={panel}>
              <div className="skeleton-block rounded" style={{ height: 12, width: 140 }} />
              <div className="skeleton-block rounded-md" style={{ height: 28, width: "68%", marginTop: 10 }} />
              <div className="skeleton-block rounded" style={{ height: 15, width: "86%", marginTop: 10 }} />
              <div className="skeleton-block rounded-xl" style={{ height: 44, marginTop: 16 }} />
            </div>
            {[0, 1].map((idx) => (
              <div key={idx} style={panel}>
                <div className="skeleton-block rounded" style={{ height: 18, width: "60%" }} />
                <div className="skeleton-block rounded" style={{ height: 14, width: "42%", marginTop: 8 }} />
                <div className="skeleton-block rounded" style={{ height: 14, width: "75%", marginTop: 8 }} />
              </div>
            ))}
          </div>
        ) : loadError ? (
          <div style={panel}>
            <p style={{ margin: 0, fontWeight: 600 }}>{loadError}</p>
          </div>
        ) : board ? (
          <>
            {results ? (
              <section style={{ ...panel, marginBottom: 20 }} aria-live="polite">
                <p style={eyebrow}>{bookedCount ? "You're booked" : "Not booked"}</p>
                <h1 style={{ ...title, marginBottom: 8 }}>
                  {bookedCount
                    ? `You're on ${bookedCount} gig${bookedCount === 1 ? "" : "s"}.`
                    : "Those gigs couldn't be booked."}
                </h1>
                {bookedCount ? (
                  <p style={support}>
                    Save your shift to your calendar now so you have the venue address, check-in link, and
                    training guide handy offline. We also emailed everything to <strong>{bookedEmail}</strong>.
                  </p>
                ) : null}

                {calendarShifts.length > 1 ? (
                  <button
                    type="button"
                    onClick={() => downloadShiftsIcs(calendarShifts)}
                    style={{
                      ...primaryBtn,
                      background: accent,
                      color: ink,
                      marginTop: 14,
                    }}
                  >
                    Download all {calendarShifts.length} shifts (.ics)
                  </button>
                ) : null}

                <ul style={{ listStyle: "none", padding: 0, margin: "16px 0 0" }}>
                  {results.map((r) => (
                    <li key={r.id} style={resultRow}>
                      <span style={{ fontWeight: 600 }}>{r.label || "Gig"}</span>
                      <span
                        style={{
                          ...pill,
                          background: r.status === "booked" ? accent : "#fdeee8",
                          color: r.status === "booked" ? ink : "#9a3412",
                        }}
                      >
                        {resultStatusLabel(r.status)}
                      </span>
                      {r.status !== "booked" ? (
                        <div
                          role={r.status === "conflict" ? "alert" : undefined}
                          style={
                            r.status === "conflict"
                              ? {
                                  flexBasis: "100%",
                                  marginTop: 6,
                                  padding: "9px 12px",
                                  borderRadius: "var(--spark-radius-control)",
                                  background: "#fff7ed",
                                  border: "1px solid #fdba74",
                                  fontSize: 13,
                                  fontWeight: 600,
                                  color: "#9a3412",
                                  lineHeight: 1.45,
                                }
                              : {
                                  flexBasis: "100%",
                                  fontSize: 13,
                                  color: "#5b6469",
                                  marginTop: 2,
                                  lineHeight: 1.45,
                                }
                          }
                        >
                          {r.message}
                          {(r.status === "training_required" || r.status === "credential_required") &&
                          r.trainingUrl ? (
                            <>
                              {" "}
                              <a
                                href={buildTrainingHubDeepLink(r.trainingUrl, "required_claim")}
                                target="_blank"
                                rel="noreferrer"
                                style={{
                                  color: "#171a1c",
                                  fontWeight: 700,
                                  textDecoration: "underline",
                                }}
                              >
                                Open Brand Hub to complete →
                              </a>
                            </>
                          ) : null}
                        </div>
                      ) : null}
                      {r.shift ? (
                        <div style={{ flexBasis: "100%", marginTop: 8 }}>
                          <BookedShiftActionsCard
                            shift={{
                              ...r.shift,
                              id: r.shift.id || r.id,
                              icsDownloadUrl: r.shift.icsDownloadUrl ?? r.icsDownloadUrl ?? null,
                            }}
                            icsDownloadUrl={r.icsDownloadUrl ?? r.shift.icsDownloadUrl ?? null}
                            accent={accent}
                            onOpenRelease={openInlineRelease}
                          />
                        </div>
                      ) : r.status === "booked" && r.icsDownloadUrl ? (
                        <div style={{ flexBasis: "100%", marginTop: 8 }}>
                          <a
                            href={r.icsDownloadUrl}
                            download
                            style={{
                              ...calBtn,
                              background: "#171a1c",
                              color: "#ffffff",
                              borderColor: "#171a1c",
                            }}
                          >
                            Add to Calendar (.ics)
                          </a>
                        </div>
                      ) : null}
                    </li>
                  ))}
                </ul>
                <button type="button" style={{ ...secondaryBtn, marginTop: 16 }} onClick={() => setResults(null)}>
                  Pick more gigs
                </button>
              </section>
            ) : null}

            <section style={{ ...panel, marginBottom: 16 }}>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 8,
                  flexWrap: "wrap",
                  marginBottom: 6,
                }}
              >
                <p style={{ ...eyebrow, margin: 0 }}>
                  {brandLabel} · Open shifts
                </p>
                {referralCode ? (
                  <span
                    style={{
                      ...pill,
                      background: "#f2f4f4",
                      color: "#434a4e",
                      border: "1px solid #d5d9da",
                      fontSize: 12.5,
                    }}
                  >
                    Referred by {referralCode}
                  </span>
                ) : null}
              </div>
              <h1 style={title}>Pick the gigs you can work.</h1>
              <p style={support}>
                {board.brand.tagline ||
                  "Tap every gig you can cover, add your info at the bottom, and you're booked. Spots are first come, first served."}
              </p>
              {board.trainingHub &&
              (board.trainingHub.hasQuiz || board.trainingHub.requiredCredentials.length > 0) ? (
                <div
                  style={{
                    marginTop: 12,
                    padding: "10px 12px",
                    borderRadius: "var(--spark-radius-control)",
                    background: "#f8f9f9",
                    border: "1px solid rgba(23, 26, 28, 0.12)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 10,
                    flexWrap: "wrap",
                    fontSize: 13,
                  }}
                >
                  <span style={{ color: "#2c3235" }}>
                    <strong>
                      {board.trainingHub.enforcementMode === "required_claim"
                        ? "Required before claiming:"
                        : "Brand prep:"}
                    </strong>{" "}
                    {board.trainingHub.hasQuiz ? "3-min brand check" : ""}
                    {board.trainingHub.hasQuiz && board.trainingHub.requiredCredentials.length > 0
                      ? " + "
                      : ""}
                    {board.trainingHub.requiredCredentials.map((c) => c.label).join(", ")}
                  </span>
                  <a
                    href={buildTrainingHubDeepLink(
                      board.trainingHub.url,
                      board.trainingHub.enforcementMode,
                    )}
                    target="_blank"
                    rel="noreferrer"
                    style={{
                      color: "#171a1c",
                      fontWeight: 700,
                      textDecoration: "underline",
                      whiteSpace: "nowrap",
                    }}
                  >
                    Open Brand Hub →
                  </a>
                </div>
              ) : null}
              {board.gigs.length > 0 ? (
                <div style={{ marginTop: 16, display: "flex", flexDirection: "column", gap: 10 }}>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
                    <div style={{ position: "relative", flex: "1 1 220px", minWidth: 0 }}>
                      <input
                        type="search"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Search store, city, or date…"
                        aria-label="Search shifts by store, city, or date"
                        style={{
                          ...input,
                          marginTop: 0,
                          padding: "10px 36px 10px 12px",
                          fontSize: 14,
                          minHeight: 40,
                        }}
                      />
                      {searchQuery ? (
                        <button
                          type="button"
                          onClick={() => setSearchQuery("")}
                          aria-label="Clear shift search"
                          style={{
                            position: "absolute",
                            right: 2,
                            top: "50%",
                            transform: "translateY(-50%)",
                            minWidth: 44,
                            minHeight: 44,
                            display: "inline-flex",
                            alignItems: "center",
                            justifyContent: "center",
                            border: "none",
                            background: "transparent",
                            color: "#5b6469",
                            fontSize: 16,
                            fontWeight: 700,
                            cursor: "pointer",
                            padding: 0,
                          }}
                        >
                          ×
                        </button>
                      ) : null}
                    </div>
                    <button
                      type="button"
                      aria-pressed={openOnly}
                      onClick={() => setOpenOnly((prev) => !prev)}
                      style={{
                        ...chip,
                        background: openOnly ? "#171a1c" : "#ffffff",
                        color: openOnly ? "#ffffff" : "#171a1c",
                        borderColor: openOnly ? "#171a1c" : "#d5d9da",
                        fontSize: 13,
                        minHeight: 44,
                        whiteSpace: "nowrap",
                      }}
                    >
                      Open shifts only ({openShiftsCount})
                    </button>
                  </div>
                  {board.markets.length > 1 ? (
                    <div
                      style={{ display: "flex", flexWrap: "wrap", gap: 8 }}
                      role="group"
                      aria-label="Filter by market"
                    >
                      {["", ...board.markets].map((m) => {
                        const active = market === m;
                        return (
                          <button
                            key={m || "all"}
                            type="button"
                            onClick={() => setMarket(m)}
                            aria-pressed={active}
                            style={{
                              ...chip,
                              background: active ? "#171a1c" : "#fff",
                              color: active ? "#fff" : "#171a1c",
                              borderColor: active ? "#171a1c" : "#e1e5e6",
                            }}
                          >
                            {m || "All markets"}
                          </button>
                        );
                      })}
                    </div>
                  ) : null}
                  {openOnly && fullShiftsCount > 0 ? (
                    <p style={{ margin: 0, fontSize: 12, color: "#5b6469" }}>
                      Hiding {fullShiftsCount} filled shift{fullShiftsCount === 1 ? "" : "s"}.
                    </p>
                  ) : null}
                </div>
              ) : null}
            </section>

            {gigs.length === 0 ? (
              <div style={panel}>
                {board.gigs.length > 0 && (searchQuery.trim() || openOnly || market) ? (
                  <>
                    <p style={{ margin: 0, fontWeight: 600 }}>No shifts match your filters.</p>
                    <p style={{ ...support, marginTop: 6 }}>
                      Try clearing your search or showing all shifts (including backup waitlist spots).
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setSearchQuery("");
                        setOpenOnly(false);
                        setMarket("");
                      }}
                      style={{ ...secondaryBtn, marginTop: 12 }}
                    >
                      Clear filters
                    </button>
                  </>
                ) : (
                  <>
                    <p style={{ margin: 0, fontWeight: 600 }}>No open gigs right now.</p>
                    <p style={{ ...support, marginTop: 6 }}>
                      New {brandLabel} gigs show up here as they&apos;re booked. Check back soon.
                    </p>
                  </>
                )}
              </div>
            ) : (
              <ul ref={gigsListRef} style={{ listStyle: "none", padding: 0, margin: 0, display: "grid", gap: 12 }}>
                {gigs.map((gig) => {
                  const on = selected.has(gig.id);
                  return (
                    <li key={gig.id}>
                      <PublicGigCard
                        gig={gig}
                        selected={on}
                        accent={accent}
                        ink={ink}
                        onToggle={toggle}
                        waitlistOpen={waitlistGigId === gig.id}
                        waitlistConfirmation={waitlistJoined[gig.id] ?? null}
                        waitlistSubmitting={waitlistSubmitting && waitlistGigId === gig.id}
                        waitlistError={waitlistGigId === gig.id ? waitlistError : ""}
                        waitlistName={name}
                        waitlistPhone={phone}
                        waitlistEmail={email}
                        waitlistNote={note}
                        onOpenWaitlist={(gid) => {
                          setWaitlistError("");
                          setWaitlistGigId(gid);
                        }}
                        onCancelWaitlist={() => {
                          setWaitlistError("");
                          setWaitlistGigId(null);
                        }}
                        onChangeWaitlistName={setName}
                        onChangeWaitlistPhone={setPhone}
                        onChangeWaitlistEmail={setEmail}
                        onChangeWaitlistNote={setNote}
                        onSubmitWaitlist={(e, g) => void submitWaitlist(e, g)}
                      />
                    </li>
                  );
                })}
              </ul>
            )}

            {board.gigs.some((g) => !g.full) ? (
              <form ref={formRef} onSubmit={submit} style={{ ...panel, marginTop: 20 }} noValidate>
                <p style={eyebrow}>Your info</p>
                <h2 style={{ fontSize: 20, fontWeight: 700, margin: "0 0 4px" }}>
                  {selectedGigs.length
                    ? `Book ${selectedGigs.length} gig${selectedGigs.length === 1 ? "" : "s"}${
                        selectedPayoutTotal ? ` · ${selectedPayoutTotal.label}` : ""
                      }`
                    : "Pick gigs above, then book"}
                </h2>
                {selectedGigs.length ? (
                  <p style={{ ...support, marginBottom: 4 }}>
                    {selectedGigs.map((g) => `${g.dateLabel} · ${g.venue}`).join(" / ")}
                  </p>
                ) : null}
                <label style={fieldLabel}>
                  Full name
                  <input ref={nameInputRef} style={input} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" placeholder="First and last name" required />
                </label>
                <label style={fieldLabel}>
                  Cell
                  <input
                    ref={phoneInputRef}
                    style={input}
                    value={phone}
                    onChange={(e) => setPhone(formatPhone(e.target.value))}
                    inputMode="tel"
                    autoComplete="tel-national"
                    placeholder="(305) 555-0142"
                    required
                  />
                </label>
                <label style={fieldLabel}>
                  Email
                  <input
                    ref={emailInputRef}
                    style={input}
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    autoComplete="email"
                    placeholder="you@email.com"
                    required
                  />
                  <span style={hint}>Your booking email (address, times, check-in link, BA materials) goes here.</span>
                </label>
                <label style={fieldLabel}>
                  Note <span style={{ fontWeight: 400, color: "#5b6469" }}>(optional)</span>
                  <textarea
                    style={{ ...input, minHeight: 72, resize: "vertical" }}
                    value={note}
                    onChange={(e) => setNote(e.target.value.slice(0, 500))}
                    placeholder="Anything Ignite should know"
                  />
                </label>
                {contactMemoryRow}
                <div aria-hidden style={{ position: "absolute", left: -10000, width: 1, height: 1, overflow: "hidden" }}>
                  <label>
                    Website
                    <input tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
                  </label>
                </div>
                {formError ? (
                  <p role="alert" style={{ color: ORANGE, fontSize: 14, margin: "12px 0 0" }}>
                    {formError}
                  </p>
                ) : null}
                <p style={{ fontSize: 12, lineHeight: 1.45, color: "#5b6469", margin: "14px 0 0" }}>
                  By booking, you agree to the{" "}
                  <a href="/terms-of-service" target="_blank" rel="noreferrer" style={{ color: "inherit", textDecoration: "underline" }}>
                    Terms of Service
                  </a>{" "}
                  and{" "}
                  <a href="/privacy-policy" target="_blank" rel="noreferrer" style={{ color: "inherit", textDecoration: "underline" }}>
                    Privacy Policy
                  </a>
                  , and Ignite may text you about your gigs. Msg &amp; data rates may apply. Reply STOP to opt out.
                </p>
                <button
                  type="submit"
                  disabled={submitting}
                  style={{ ...primaryBtn, background: accent, color: ink, marginTop: 16, opacity: submitting ? 0.7 : 1 }}
                >
                  {submitting
                    ? "Booking…"
                    : selectedGigs.length
                      ? `Book ${selectedGigs.length} gig${selectedGigs.length === 1 ? "" : "s"}`
                      : "Book"}
                </button>
              </form>
            ) : board.gigs.length > 0 ? (
              <section
                aria-label="Saved contact preferences"
                style={{ ...panel, marginTop: 16, padding: "14px 18px" }}
              >
                <p style={{ ...eyebrow, marginBottom: 2 }}>Waitlist contact memory</p>
                {contactMemoryRow}
              </section>
            ) : null}

            {selectedGigs.length && !results ? (
              <div style={stickyBar} data-testid="public-job-board-sticky-bar">
                <div
                  style={{
                    width: "100%",
                    maxWidth: 600,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 12,
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div
                      style={{
                        fontSize: 13,
                        fontWeight: 700,
                        color: "#171a1c",
                        fontVariantNumeric: "tabular-nums",
                      }}
                    >
                      {selectedGigs.length} shift{selectedGigs.length === 1 ? "" : "s"} selected
                    </div>
                    {selectedPayoutTotal ? (
                      <div
                        data-testid="public-job-board-payout-total"
                        style={{
                          fontSize: 13,
                          fontWeight: 700,
                          color: "#166534",
                          fontVariantNumeric: "tabular-nums",
                        }}
                      >
                        {selectedPayoutTotal.label}
                      </div>
                    ) : null}
                  </div>
                  <button
                    type="button"
                    style={{
                      ...primaryBtn,
                      width: "auto",
                      flexShrink: 0,
                      padding: "12px 20px",
                      background: accent,
                      color: ink,
                    }}
                    onClick={() => formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })}
                  >
                    Continue ↓
                  </button>
                </div>
              </div>
            ) : null}
          </>
        ) : null}

        <p style={footer}>
          Questions?{" "}
          <a
            href={`mailto:${board?.contactEmail || releaseInfo?.contactEmail || "staffing@igniteproductions.co"}`}
            style={{ color: "#434a4e" }}
          >
            {board?.contactEmail || releaseInfo?.contactEmail || "staffing@igniteproductions.co"}
          </a>
          {" · "}
          <a href={IGNITE_HOME} style={{ color: "#434a4e" }}>
            igniteproductions.co
          </a>
        </p>
      </div>
    </div>
    </PublicPaperAppearanceGuard>
  );
}

const wrap: CSSProperties = {
  minHeight: "100dvh",
  background: "#ffffff",
  color: "#171a1c",
  display: "flex",
  justifyContent: "center",
  alignItems: "flex-start",
  padding: "40px 16px 120px",
  fontFamily: "var(--font-body)",
};
const headerRow: CSSProperties = {
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between",
  gap: 12,
  marginBottom: 24,
};
const panel: CSSProperties = {
  background: "#fff",
  border: "1px solid #e1e5e6",
  borderRadius: "var(--spark-radius-control)",
  padding: "24px 20px",
  boxShadow: "0 1px 2px rgba(23, 26, 28, 0.04)",
  position: "relative",
};
const eyebrow: CSSProperties = {
  margin: "0 0 6px",
  fontSize: 12,
  fontWeight: 700,
  color: "#5b6469",
};
const title: CSSProperties = { fontSize: 26, lineHeight: 1.15, fontWeight: 800, margin: 0, letterSpacing: "-0.02em" };
const support: CSSProperties = { fontSize: 15, lineHeight: 1.5, color: "#5b6469", margin: "8px 0 0" };
const chip: CSSProperties = {
  border: "1px solid",
  borderRadius: "var(--spark-radius-control)",
  padding: "10px 14px",
  fontSize: 14,
  fontWeight: 600,
  cursor: "pointer",
  minHeight: 44,
};
const gigCard: CSSProperties = {
  width: "100%",
  textAlign: "left",
  background: "#fff",
  border: "1px solid #e1e5e6",
  borderRadius: "var(--spark-radius-control)",
  padding: 16,
  color: "#171a1c",
  font: "inherit",
  boxShadow: "0 1px 2px rgba(23, 26, 28, 0.04)",
  transition: "box-shadow 120ms ease, border-color 120ms ease",
};
const check: CSSProperties = {
  width: 24,
  height: 24,
  borderRadius: "var(--spark-radius-control)",
  border: "2px solid",
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  fontSize: 14,
  fontWeight: 800,
  flexShrink: 0,
  marginTop: 1,
};
const pill: CSSProperties = {
  display: "inline-block",
  borderRadius: "var(--spark-radius-control)",
  padding: "3px 10px",
  fontSize: 12,
  fontWeight: 700,
  whiteSpace: "nowrap",
};
const brief: CSSProperties = {
  display: "block",
  fontSize: 13,
  lineHeight: 1.45,
  color: "#5b6469",
  marginTop: 8,
  padding: "8px 10px",
  background: "#f2f4f4",
  borderRadius: "var(--spark-radius-control)",
  whiteSpace: "pre-line",
};
const fieldLabel: CSSProperties = { display: "block", fontSize: 13, fontWeight: 600, marginTop: 14, color: "#434a4e" };
const input: CSSProperties = {
  width: "100%",
  boxSizing: "border-box",
  padding: "12px 12px",
  fontSize: 16,
  borderRadius: "var(--spark-radius-control)",
  border: "1px solid rgba(0,0,0,0.15)",
  background: "#fff",
  color: "#14181a",
  marginTop: 6,
  outline: "none",
  fontFamily: "inherit",
};
const hint: CSSProperties = { display: "block", fontSize: 12, fontWeight: 400, color: "#5b6469", marginTop: 6 };
const primaryBtn: CSSProperties = {
  width: "100%",
  padding: "14px 16px",
  minHeight: 48,
  borderRadius: "var(--spark-radius-control)",
  border: "none",
  fontSize: 16,
  fontWeight: 700,
  cursor: "pointer",
};
const secondaryBtn: CSSProperties = {
  padding: "12px 16px",
  minHeight: 44,
  borderRadius: "var(--spark-radius-control)",
  border: "1px solid rgba(0,0,0,0.18)",
  background: "transparent",
  color: "#14181a",
  fontSize: 15,
  fontWeight: 600,
  cursor: "pointer",
};
const resultRow: CSSProperties = {
  display: "flex",
  flexWrap: "wrap",
  alignItems: "center",
  justifyContent: "space-between",
  gap: 8,
  padding: "10px 0",
  borderTop: "1px solid #f2f4f4",
};
const bookedCard: CSSProperties = {
  background: "#f2f4f4",
  border: "1px solid #e1e5e6",
  borderRadius: "var(--spark-radius-control)",
  padding: "14px 14px",
};
const calBtn: CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  padding: "10px 14px",
  minHeight: 44,
  borderRadius: "var(--spark-radius-control)",
  border: "1px solid #d5d9da",
  background: "#ffffff",
  color: "#171a1c",
  fontSize: 13,
  fontWeight: 600,
  textDecoration: "none",
  cursor: "pointer",
};
const releaseLinkBtn: CSSProperties = {
  background: "transparent",
  border: "none",
  padding: 0,
  fontSize: 12,
  fontWeight: 600,
  color: "#5b6469",
  textDecoration: "underline",
  cursor: "pointer",
};
const dismissBtn: CSSProperties = {
  background: "transparent",
  border: "1px solid #e1e5e6",
  borderRadius: "var(--spark-radius-control)",
  padding: "4px 10px",
  fontSize: 12,
  fontWeight: 600,
  color: "#5b6469",
  cursor: "pointer",
};
const releaseMetaBox: CSSProperties = {
  background: "#f2f4f4",
  border: "1px solid #e1e5e6",
  borderRadius: "var(--spark-radius-control)",
  padding: "10px 12px",
  marginTop: 10,
};
const urgentCalloutBox: CSSProperties = {
  background: "#fdeee8",
  border: `1px solid ${ORANGE}`,
  borderRadius: "var(--spark-radius-control)",
  padding: "12px 14px",
  fontSize: 14,
  lineHeight: 1.5,
  color: "#7c2d12",
};
const stickyBar: CSSProperties = {
  position: "fixed",
  left: 0,
  right: 0,
  bottom: 0,
  padding: "12px 16px calc(12px + env(safe-area-inset-bottom))",
  background: "rgba(255, 255, 255, 0.94)",
  borderTop: "1px solid #e1e5e6",
  display: "flex",
  justifyContent: "center",
  backdropFilter: "blur(8px)",
};
const footer: CSSProperties = { marginTop: 24, textAlign: "center", fontSize: 12, color: "#5b6469" };
